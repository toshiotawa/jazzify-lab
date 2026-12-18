import SwiftUI
import UIKit

private struct CoachingZoomContentHeightKey: PreferenceKey {
    static var defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

private struct CoachingZoomHostedRoot<Content: View>: View {
    let content: Content
    let onHeightChange: (CGFloat) -> Void

    var body: some View {
        content
            .fixedSize(horizontal: false, vertical: true)
            .background(
                GeometryReader { proxy in
                    Color.clear
                        .preference(
                            key: CoachingZoomContentHeightKey.self,
                            value: proxy.size.height
                        )
                }
            )
            .onPreferenceChange(CoachingZoomContentHeightKey.self, perform: onHeightChange)
    }
}

private final class CoachingZoomHeightRelay {
    var onChange: ((CGFloat) -> Void)?
}

private final class CoachingZoomHostScrollView: UIScrollView {
    var onViewportSizeChange: (() -> Void)?
    private var lastNotifiedViewportSize: CGSize = .zero

    override func layoutSubviews() {
        super.layoutSubviews()
        let currentSize = bounds.size
        guard currentSize.width > 1, currentSize.height > 1 else { return }
        if abs(currentSize.width - lastNotifiedViewportSize.width) > 0.5
            || abs(currentSize.height - lastNotifiedViewportSize.height) > 0.5 {
            lastNotifiedViewportSize = currentSize
            onViewportSizeChange?()
        }
    }
}

/// Pinch-to-zoom + pan wrapper for coaching slide content.
/// At 1x it behaves like a normal vertical scroll; when zoomed, both axes pan.
/// Interactive SwiftUI controls remain tappable (`delaysContentTouches = false`).
struct CoachingZoomableScrollView<Content: View>: UIViewRepresentable {
    /// Changing this resets zoom/offset (e.g. when navigating to another slide).
    var resetID: AnyHashable
    @ViewBuilder var content: () -> Content

    func makeCoordinator() -> Coordinator {
        Coordinator(content: content())
    }

    func sizeThatFits(
        _ proposal: ProposedViewSize,
        uiView: UIScrollView,
        context: Context
    ) -> CGSize? {
        let fallback = uiView.bounds.size
        let rawWidth = proposal.width ?? (fallback.width > 1 ? fallback.width : 320)
        let rawHeight = proposal.height ?? (fallback.height > 1 ? fallback.height : 320)
        guard rawWidth.isFinite, rawHeight.isFinite else { return nil }
        return CGSize(width: max(rawWidth, 0), height: max(rawHeight, 0))
    }

    func makeUIView(context: Context) -> UIScrollView {
        let scrollView = CoachingZoomHostScrollView()
        scrollView.delegate = context.coordinator
        scrollView.backgroundColor = .clear
        scrollView.minimumZoomScale = CoachingZoomableScrollGeometry.minimumZoomScale
        scrollView.maximumZoomScale = CoachingZoomableScrollGeometry.maximumZoomScale
        scrollView.bouncesZoom = true
        scrollView.alwaysBounceVertical = true
        scrollView.showsVerticalScrollIndicator = true
        scrollView.showsHorizontalScrollIndicator = true
        scrollView.contentInsetAdjustmentBehavior = .never
        // Keep buttons / sliders responsive; pan still cancels a press when dragging.
        scrollView.delaysContentTouches = false
        scrollView.canCancelContentTouches = true
        scrollView.onViewportSizeChange = { [weak coordinator = context.coordinator] in
            coordinator?.relayoutContentIfNeeded(force: false)
        }

        let host = context.coordinator.hostingController
        host.view.backgroundColor = .clear
        host.view.frame = .zero
        scrollView.addSubview(host.view)

        context.coordinator.scrollView = scrollView
        context.coordinator.resetID = resetID

        let doubleTap = UITapGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleDoubleTap(_:))
        )
        doubleTap.numberOfTapsRequired = 2
        // Allow SwiftUI buttons to receive the first tap of a possible double-tap.
        doubleTap.cancelsTouchesInView = false
        scrollView.addGestureRecognizer(doubleTap)
        context.coordinator.doubleTapRecognizer = doubleTap

        return scrollView
    }

    func updateUIView(_ scrollView: UIScrollView, context: Context) {
        let coordinator = context.coordinator
        coordinator.scrollView = scrollView
        if let hostScroll = scrollView as? CoachingZoomHostScrollView {
            hostScroll.onViewportSizeChange = { [weak coordinator] in
                coordinator?.relayoutContentIfNeeded(force: false)
            }
        }

        let didReset = coordinator.resetID != resetID
        if didReset {
            coordinator.resetID = resetID
            if abs(scrollView.zoomScale - 1) > 0.001 {
                scrollView.setZoomScale(1, animated: false)
            }
            scrollView.contentOffset = .zero
            coordinator.lastLaidOutWidth = 0
            coordinator.lastContentHeight = 0
            coordinator.pendingMeasuredHeight = nil
        }

        coordinator.pendingMeasuredHeight = nil
        let relay = coordinator.heightRelay
        let wrappedRoot = CoachingZoomHostedRoot(
            content: content(),
            onHeightChange: { relay.onChange?($0) }
        )

        UIView.performWithoutAnimation {
            coordinator.hostingController.rootView = wrappedRoot
            coordinator.hostingController.view.setNeedsLayout()
            if scrollView.bounds.width > 1 {
                coordinator.hostingController.view.layoutIfNeeded()
            }
        }

        coordinator.relayoutContentIfNeeded(force: didReset)
    }

    final class Coordinator: NSObject, UIScrollViewDelegate {
        fileprivate let heightRelay: CoachingZoomHeightRelay
        fileprivate let hostingController: UIHostingController<CoachingZoomHostedRoot<Content>>
        weak var scrollView: UIScrollView?
        var resetID: AnyHashable?
        var doubleTapRecognizer: UITapGestureRecognizer?
        var lastLaidOutWidth: CGFloat = 0
        var lastContentHeight: CGFloat = 0
        var pendingMeasuredHeight: CGFloat?
        private var relayoutScheduled = false

        init(content: Content) {
            let relay = CoachingZoomHeightRelay()
            self.heightRelay = relay
            self.hostingController = UIHostingController(
                rootView: CoachingZoomHostedRoot(
                    content: content,
                    onHeightChange: { relay.onChange?($0) }
                )
            )
            super.init()
            relay.onChange = { [weak self] height in
                self?.handleMeasuredContentHeight(height)
            }
            hostingController.view.backgroundColor = .clear
            if #available(iOS 16.4, *) {
                hostingController.safeAreaRegions = []
            }
        }

        func viewForZooming(in scrollView: UIScrollView) -> UIView? {
            hostingController.view
        }

        func scrollViewDidZoom(_ scrollView: UIScrollView) {
            applyCenteredInsets(on: scrollView)
        }

        func scrollViewDidEndZooming(_ scrollView: UIScrollView, with view: UIView?, atScale scale: CGFloat) {
            let clamped = CoachingZoomableScrollGeometry.clampedZoomScale(scale)
            if abs(clamped - scale) > 0.001 {
                scrollView.setZoomScale(clamped, animated: true)
            }
            applyCenteredInsets(on: scrollView)
        }

        private func handleMeasuredContentHeight(_ newHeight: CGFloat) {
            guard newHeight > 1, abs(newHeight - lastContentHeight) > 0.5 else { return }
            pendingMeasuredHeight = newHeight
            guard !relayoutScheduled else { return }
            relayoutScheduled = true
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.relayoutScheduled = false
                self.relayoutContentIfNeeded(force: false)
            }
        }

        func relayoutContentIfNeeded(force: Bool) {
            guard let scrollView else { return }
            let width = scrollView.bounds.width
            guard width > 1 else { return }

            let widthChanged = abs(lastLaidOutWidth - width) > 0.5
            let measuredHeight: CGFloat? = widthChanged ? nil : pendingMeasuredHeight
            pendingMeasuredHeight = nil

            let resolvedHeight: CGFloat
            if let measuredHeight, measuredHeight > 1 {
                resolvedHeight = measuredHeight
            } else {
                let fitting = hostingController.sizeThatFits(
                    in: CGSize(width: width, height: CGFloat.greatestFiniteMagnitude)
                )
                resolvedHeight = max(fitting.height, 1)
            }

            let heightChanged = abs(lastContentHeight - resolvedHeight) > 0.5
            guard force || widthChanged || heightChanged else {
                applyCenteredInsets(on: scrollView)
                return
            }

            let zoomScale = scrollView.zoomScale
            let offset = scrollView.contentOffset
            let normalizedOffset = CGPoint(
                x: zoomScale > 0 ? offset.x / zoomScale : 0,
                y: zoomScale > 0 ? offset.y / zoomScale : 0
            )

            // Relayout in unscaled space, then restore zoom so dynamic SwiftUI updates
            // (quiz taps, AsyncImage load) do not fight UIScrollView's zoom transform.
            if abs(zoomScale - 1) > 0.001 {
                scrollView.setZoomScale(1, animated: false)
            }
            UIView.performWithoutAnimation {
                hostingController.view.frame = CGRect(x: 0, y: 0, width: width, height: resolvedHeight)
                hostingController.view.setNeedsLayout()
                hostingController.view.layoutIfNeeded()
            }
            scrollView.contentSize = CGSize(width: width, height: resolvedHeight)
            lastLaidOutWidth = width
            lastContentHeight = resolvedHeight

            if abs(zoomScale - 1) > 0.001 {
                scrollView.setZoomScale(zoomScale, animated: false)
                scrollView.contentOffset = CGPoint(
                    x: normalizedOffset.x * zoomScale,
                    y: normalizedOffset.y * zoomScale
                )
            }
            applyCenteredInsets(on: scrollView)
        }

        private func applyCenteredInsets(on scrollView: UIScrollView) {
            let insets = CoachingZoomableScrollGeometry.contentInsets(
                contentSize: CGSize(width: lastLaidOutWidth, height: lastContentHeight),
                viewportSize: scrollView.bounds.size,
                zoomScale: scrollView.zoomScale
            )
            if scrollView.contentInset != insets {
                scrollView.contentInset = insets
            }
        }

        @objc
        func handleDoubleTap(_ gesture: UITapGestureRecognizer) {
            guard let scrollView else { return }
            if CoachingZoomableScrollGeometry.shouldZoomInOnDoubleTap(currentScale: scrollView.zoomScale) {
                let point = gesture.location(in: hostingController.view)
                let rect = CoachingZoomableScrollGeometry.doubleTapZoomRect(
                    tapInContent: point,
                    viewportSize: scrollView.bounds.size,
                    targetScale: CoachingZoomableScrollGeometry.doubleTapZoomScale
                )
                scrollView.zoom(to: rect, animated: true)
            } else {
                scrollView.setZoomScale(
                    CoachingZoomableScrollGeometry.minimumZoomScale,
                    animated: true
                )
            }
        }
    }
}
