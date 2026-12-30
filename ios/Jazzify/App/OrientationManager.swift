import SwiftUI
import UIKit

@MainActor
final class OrientationManager: ObservableObject {
    static let shared = OrientationManager()

    @Published var allowedOrientations: UIInterfaceOrientationMask = OrientationManager.defaultMask

    private init() {}

    static var defaultMask: UIInterfaceOrientationMask {
        UIDevice.current.userInterfaceIdiom == .pad ? .landscape : .portrait
    }

    func lockDefault() {
        lock(Self.defaultMask)
    }

    func lock(_ orientations: UIInterfaceOrientationMask) {
        allowedOrientations = orientations
        if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
           let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController
               ?? scene.windows.first?.rootViewController {
            root.setNeedsUpdateOfSupportedInterfaceOrientations()
        }
        rotateIfNeeded(orientations)
    }

    func unlock() {
        lockDefault()
    }

    private func rotateIfNeeded(_ mask: UIInterfaceOrientationMask) {
        guard let windowScene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first else { return }

        let target: UIInterfaceOrientationMask
        if mask.contains(.landscapeRight) {
            target = .landscapeRight
        } else if mask.contains(.landscapeLeft) {
            target = .landscapeLeft
        } else if mask == .portrait {
            target = .portrait
        } else {
            return
        }
        let geometryPreferences = UIWindowScene.GeometryPreferences.iOS(interfaceOrientations: target)
        windowScene.requestGeometryUpdate(geometryPreferences) { _ in }
    }
}

enum JazzifyDeviceLayout {
    static var isPhone: Bool {
        UIDevice.current.userInterfaceIdiom == .phone
    }

    static var isPad: Bool {
        UIDevice.current.userInterfaceIdiom == .pad
    }

    static var fixedFontScale: CGFloat {
        isPad ? 1.2 : 1
    }
}

extension Font {
    static func jazzifySystem(
        size: CGFloat,
        weight: Font.Weight = .regular,
        design: Font.Design = .default
    ) -> Font {
        .system(size: size * JazzifyDeviceLayout.fixedFontScale, weight: weight, design: design)
    }
}

struct IPadDynamicTypeBoost: ViewModifier {
    @ViewBuilder
    func body(content: Content) -> some View {
        if JazzifyDeviceLayout.isPad {
            content.dynamicTypeSize(.xxLarge...)
        } else {
            content
        }
    }
}

extension View {
    func jazzifyPadReadableWidth(_ maxWidth: CGFloat = 760) -> some View {
        frame(maxWidth: JazzifyDeviceLayout.isPad ? maxWidth : .infinity)
            .frame(maxWidth: .infinity)
    }
}

struct PhoneLandscapeRotationModifier: ViewModifier {
    let enabled: Bool
    let portraitSize: CGSize

    @ViewBuilder
    func body(content: Content) -> some View {
        if enabled {
            content
                .rotationEffect(.degrees(90))
                .frame(width: portraitSize.width, height: portraitSize.height)
                .position(x: portraitSize.width / 2, y: portraitSize.height / 2)
        } else {
            content
        }
    }
}
