import SwiftUI
import UIKit
import XCTest
@testable import Jazzify

private final class SimulatedAsyncImageTrigger: ObservableObject {
    @Published var loadedImage: UIImage?
}

private struct SimulatedAsyncImageSlideBlock: View {
    @ObservedObject var trigger: SimulatedAsyncImageTrigger

    var body: some View {
        if let uiImage = trigger.loadedImage {
            Image(uiImage: uiImage)
                .resizable()
                .scaledToFit()
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .frame(maxWidth: .infinity)
        } else {
            ProgressView()
                .frame(maxWidth: .infinity, minHeight: 120)
        }
    }
}

final class CoachingZoomableScrollGeometryTests: XCTestCase {
    func testClampedZoomScale() {
        XCTAssertEqual(CoachingZoomableScrollGeometry.clampedZoomScale(0.5), 1)
        XCTAssertEqual(CoachingZoomableScrollGeometry.clampedZoomScale(1), 1)
        XCTAssertEqual(CoachingZoomableScrollGeometry.clampedZoomScale(2.5), 2.5)
        XCTAssertEqual(CoachingZoomableScrollGeometry.clampedZoomScale(8), 4)
    }

    func testShouldZoomInOnDoubleTap() {
        XCTAssertTrue(CoachingZoomableScrollGeometry.shouldZoomInOnDoubleTap(currentScale: 1))
        XCTAssertTrue(CoachingZoomableScrollGeometry.shouldZoomInOnDoubleTap(currentScale: 1.005))
        XCTAssertFalse(CoachingZoomableScrollGeometry.shouldZoomInOnDoubleTap(currentScale: 1.5))
        XCTAssertFalse(CoachingZoomableScrollGeometry.shouldZoomInOnDoubleTap(currentScale: 2.5))
    }

    func testDoubleTapZoomRectCentersOnTap() {
        let rect = CoachingZoomableScrollGeometry.doubleTapZoomRect(
            tapInContent: CGPoint(x: 100, y: 200),
            viewportSize: CGSize(width: 300, height: 600),
            targetScale: 2.5
        )
        XCTAssertEqual(rect.width, 120, accuracy: 0.001)
        XCTAssertEqual(rect.height, 240, accuracy: 0.001)
        XCTAssertEqual(rect.midX, 100, accuracy: 0.001)
        XCTAssertEqual(rect.midY, 200, accuracy: 0.001)
    }

    func testContentInsetsCenterWhenContentSmallerThanViewport() {
        let insets = CoachingZoomableScrollGeometry.contentInsets(
            contentSize: CGSize(width: 100, height: 100),
            viewportSize: CGSize(width: 300, height: 500),
            zoomScale: 1
        )
        XCTAssertEqual(insets.left, 100, accuracy: 0.001)
        XCTAssertEqual(insets.right, 100, accuracy: 0.001)
        XCTAssertEqual(insets.top, 200, accuracy: 0.001)
        XCTAssertEqual(insets.bottom, 200, accuracy: 0.001)
    }

    func testContentInsetsZeroWhenContentFillsViewport() {
        let insets = CoachingZoomableScrollGeometry.contentInsets(
            contentSize: CGSize(width: 300, height: 800),
            viewportSize: CGSize(width: 300, height: 500),
            zoomScale: 1
        )
        XCTAssertEqual(insets.left, 0, accuracy: 0.001)
        XCTAssertEqual(insets.right, 0, accuracy: 0.001)
        XCTAssertEqual(insets.top, 0, accuracy: 0.001)
        XCTAssertEqual(insets.bottom, 0, accuracy: 0.001)
    }

    @MainActor
    func testZoomableScrollViewLaysOutFullWidthOnInitialMountAndPadResize() {
        let root = VStack(spacing: 0) {
            Divider()
            CoachingZoomableScrollView(resetID: "deep-link-slide") {
                VStack(alignment: .leading, spacing: 16) {
                    Text("4小節ループアドリブコース 1.1625")
                        .font(.title3.bold())
                    Text("練習プランから直接遷移しても全幅でレイアウトされることを検証します。")
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }

        let host = UIHostingController(rootView: root)
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        window.rootViewController = host
        window.makeKeyAndVisible()
        host.view.frame = window.bounds
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        window.layoutIfNeeded()

        guard let scrollView = Self.findScrollView(in: host.view),
              let zoomView = scrollView.delegate?.viewForZooming?(in: scrollView) else {
            XCTFail("Expected UIScrollView and zoom target view")
            return
        }

        XCTAssertEqual(scrollView.bounds.width, 390, accuracy: 1)
        XCTAssertEqual(zoomView.frame.width, 390, accuracy: 1)
        XCTAssertEqual(scrollView.contentSize.width, 390, accuracy: 1)
        XCTAssertGreaterThan(zoomView.frame.height, 40)

        // Simulate iPad viewport width
        window.frame = CGRect(x: 0, y: 0, width: 820, height: 1180)
        host.view.frame = window.bounds
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        window.layoutIfNeeded()

        XCTAssertEqual(scrollView.bounds.width, 820, accuracy: 1)
        XCTAssertEqual(zoomView.frame.width, 820, accuracy: 1)
        XCTAssertEqual(scrollView.contentSize.width, 820, accuracy: 1)
    }

    @MainActor
    func testZoomableScrollViewExpandsWhenChildImageLoadsWithoutParentUpdate() {
        let trigger = SimulatedAsyncImageTrigger()
        let root = VStack(spacing: 0) {
            CoachingZoomableScrollView(resetID: "image-slide") {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Slide title")
                    SimulatedAsyncImageSlideBlock(trigger: trigger)
                    Text("Footer text")
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }

        let host = UIHostingController(rootView: root)
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        window.rootViewController = host
        window.makeKeyAndVisible()
        host.view.frame = window.bounds
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        window.layoutIfNeeded()

        guard let scrollView = Self.findScrollView(in: host.view),
              let zoomView = scrollView.delegate?.viewForZooming?(in: scrollView) else {
            XCTFail("Expected UIScrollView and zoom target view")
            return
        }

        let placeholderHeight = scrollView.contentSize.height
        XCTAssertGreaterThan(placeholderHeight, 120)

        // Simulate AsyncImage finishing download internally (1:1 square image -> 358pt tall vs 120pt placeholder).
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 400))
        trigger.loadedImage = renderer.image { ctx in
            UIColor.systemPurple.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 400, height: 400))
        }

        RunLoop.main.run(until: Date().addingTimeInterval(0.1))
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))

        let loadedHeight = scrollView.contentSize.height
        // Expected growth is ~(358 - 120) = +238pt when image expands to full column width.
        XCTAssertGreaterThan(loadedHeight - placeholderHeight, 200)
        XCTAssertEqual(zoomView.frame.height, loadedHeight, accuracy: 1)
    }

    private static func findScrollView(in view: UIView) -> UIScrollView? {
        if let scrollView = view as? UIScrollView {
            return scrollView
        }
        for subview in view.subviews {
            if let found = findScrollView(in: subview) {
                return found
            }
        }
        return nil
    }
}
