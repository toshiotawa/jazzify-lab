import SwiftUI
import UIKit

private final class CoachingZoomHostScrollView: UIScrollView {
    var onBoundsChange: (() -> Void)?

    override var bounds: CGRect {
        didSet {
            if bounds.size != oldValue.size {
                onBoundsChange?()
            }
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
        scrollView.onBoundsChange = { [weak coordinator = context.coordinator] in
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
            hostScroll.onBoundsChange = { [weak coordinator] in
                coordinator?.relayoutContentIfNeeded(force: false)
            }
        }

        UIView.performWithoutAnimation {
            coordinator.hostingController.rootView = content()
            coordinator.hostingController.view.setNeedsLayout()
            coordinator.hostingController.view.layoutIfNeeded()
        }

        if coordinator.resetID != resetID {
            coordinator.resetID = resetID
            if abs(scrollView.zoomScale - 1) > 0.001 {
                scrollView.setZoomScale(1, animated: false)
            }
            scrollView.contentOffset = .zero
            coordinator.lastLaidOutWidth = 0
            coordinator.lastContentHeight = 0
        }

        coordinator.relayoutContentIfNeeded(force: false)
    }

    final class Coordinator: NSObject, UIScrollViewDelegate {
        let hostingController: UIHostingController<Content>
        weak var scrollView: UIScrollView?
        var resetID: AnyHashable?
        var doubleTapRecognizer: UITapGestureRecognizer?
        var lastLaidOutWidth: CGFloat = 0
        var lastContentHeight: CGFloat = 0

        init(content: Content) {
            hostingController = UIHostingController(rootView: content)
            super.init()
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

        func relayoutContentIfNeeded(force: Bool) {
            guard let scrollView else { return }
            let width = scrollView.bounds.width
            guard width > 1 else { return }

            let fitting = hostingController.sizeThatFits(
                in: CGSize(width: width, height: CGFloat.greatestFiniteMagnitude)
            )
            let height = max(fitting.height, 1)

            let widthChanged = abs(lastLaidOutWidth - width) > 0.5
            let heightChanged = abs(lastContentHeight - height) > 0.5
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
            hostingController.view.frame = CGRect(x: 0, y: 0, width: width, height: height)
            scrollView.contentSize = CGSize(width: width, height: height)
            lastLaidOutWidth = width
            lastContentHeight = height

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
