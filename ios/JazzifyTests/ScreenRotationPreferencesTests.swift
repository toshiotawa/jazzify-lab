import XCTest
@testable import Jazzify

final class ScreenRotationPreferencesTests: XCTestCase {
    private let storageKey = ScreenRotationPreferences.storageKey

    override func tearDown() {
        UserDefaults.standard.removeObject(forKey: storageKey)
        super.tearDown()
    }

    func testLoadDefaultsToFalseWhenUnset() {
        UserDefaults.standard.removeObject(forKey: storageKey)
        XCTAssertFalse(ScreenRotationPreferences.load())
    }

    func testSaveAndLoadTrue() {
        ScreenRotationPreferences.save(true)
        XCTAssertTrue(ScreenRotationPreferences.load())
    }

    func testSaveAndLoadFalse() {
        ScreenRotationPreferences.save(true)
        ScreenRotationPreferences.save(false)
        XCTAssertFalse(ScreenRotationPreferences.load())
    }

    @MainActor
    func testDefaultOrientationMaskMatchesDevice() {
        if UIDevice.current.userInterfaceIdiom == .pad {
            XCTAssertEqual(OrientationManager.defaultMask, .landscape)
            XCTAssertEqual(JazzifyDeviceLayout.fixedFontScale, 1.2)
        } else {
            XCTAssertEqual(OrientationManager.defaultMask, .portrait)
            XCTAssertEqual(JazzifyDeviceLayout.fixedFontScale, 1)
        }
    }
}
