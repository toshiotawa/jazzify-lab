import CoreGraphics
import UIKit

/// Pure helpers for coaching-slide pinch zoom (testable without UIKit hosting).
enum CoachingZoomableScrollGeometry {
    static let minimumZoomScale: CGFloat = 1
    static let maximumZoomScale: CGFloat = 4
    static let doubleTapZoomScale: CGFloat = 2.5

    static func clampedZoomScale(_ scale: CGFloat) -> CGFloat {
        min(max(scale, minimumZoomScale), maximumZoomScale)
    }

    /// Whether a double-tap should zoom in (vs reset to 1x).
    static func shouldZoomInOnDoubleTap(currentScale: CGFloat) -> Bool {
        currentScale <= minimumZoomScale + 0.01
    }

    /// Content-space rect passed to `UIScrollView.zoom(to:animated:)` for a double-tap zoom-in.
    static func doubleTapZoomRect(
        tapInContent: CGPoint,
        viewportSize: CGSize,
        targetScale: CGFloat
    ) -> CGRect {
        let scale = max(targetScale, 0.01)
        let width = viewportSize.width / scale
        let height = viewportSize.height / scale
        return CGRect(
            x: tapInContent.x - width / 2,
            y: tapInContent.y - height / 2,
            width: width,
            height: height
        )
    }

    /// Keeps a zoomed-out (or short) content view visually centered in the viewport.
    static func contentInsets(
        contentSize: CGSize,
        viewportSize: CGSize,
        zoomScale: CGFloat
    ) -> UIEdgeInsets {
        let scaledWidth = contentSize.width * zoomScale
        let scaledHeight = contentSize.height * zoomScale
        let horizontal = max(0, (viewportSize.width - scaledWidth) / 2)
        let vertical = max(0, (viewportSize.height - scaledHeight) / 2)
        return UIEdgeInsets(top: vertical, left: horizontal, bottom: vertical, right: horizontal)
    }
}
