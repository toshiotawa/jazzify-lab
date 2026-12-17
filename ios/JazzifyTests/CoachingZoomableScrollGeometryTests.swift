import XCTest
@testable import Jazzify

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
}
