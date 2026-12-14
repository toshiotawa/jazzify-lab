#!/bin/bash
# Offline fallback when an iOS device or SwiftPM dependencies are unavailable.
# Compile the same Foundation-only sources for the simulator SDK and run their
# XCTest cases on macOS. This does not build the app or exercise native ORT.
set -euo pipefail
cd "$(dirname "$0")/../.."
developer="${DEVELOPER_DIR:-$(xcode-select -p)}"
dir="$PWD/.build-derived/mono/xctest"
bundle="$dir/MonoTests.xctest"
mkdir -p "$dir/simulator" "$bundle/Contents/MacOS" "$bundle/Contents/Resources"
cp src/utils/pitchInput/__fixtures__/onsetGolden.json "$bundle/Contents/Resources/"
# The app also puts pure functions in files importing AVAudioSession or ORT.
# Compile those declarations verbatim, without mocks or generated predictions.
sed '/^final class VoiceSpeakerBleedCoordinator/,$d' ios/Jazzify/Audio/VoiceSpeakerBleedControl.swift > "$dir/VoicePolicy.swift"
{
  echo 'enum PitchInputEngine {'
  sed -n '/^    static func trackerPitch(/,/^    }/p; /^    static func prepareModelInput(/,/^    }/p' ios/Jazzify/Audio/PitchInputEngine.swift
  echo '}'
} > "$dir/EngineFunctions.swift"
{
  echo 'import XCTest'
  echo '@testable import Jazzify'
  echo 'final class DriftTests: XCTestCase {'
  sed -n '/^    func testSameMidiDriftDoesNotRetrigger()/,/^    private func originalRun(/{ /^    private func originalRun(/!p; }' ios/JazzifyPestoTests/PestoNativeModelTests.swift
  echo '}'
} > "$dir/DriftTests.swift"
test "$(grep -c '^    func test' "$dir/DriftTests.swift")" -eq 4
sources=(
  ios/Jazzify/Audio/{PitchOnsetTracker,PitchAttackEnvelope,PestoPeriodicity,PestoDecimatorState,PolyPitchPleaseSensitivity}.swift
  "$dir/VoicePolicy.swift" "$dir/EngineFunctions.swift"
)
tests=(
  ios/JazzifyTests/{PitchOnsetTrackerTests,PolyPitchPleaseSensitivityTests,VoiceSpeakerBleedControlTests}.swift
  ios/JazzifyPestoTests/{PestoPeriodicityTests,PestoDecimatorTests}.swift
  "$dir/DriftTests.swift"
)
module=(-enable-testing -module-name Jazzify -emit-module -module-cache-path "$dir/cache")
sim=(-sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" -target arm64-apple-ios16.0-simulator)
simdev="$developer/Platforms/iPhoneSimulator.platform/Developer"
xcrun swiftc "${sim[@]}" "${module[@]}" -emit-module-path "$dir/simulator/Jazzify.swiftmodule" "${sources[@]}"
xcrun swiftc "${sim[@]}" -module-cache-path "$dir/cache" -typecheck -I "$dir/simulator" \
  -I "$simdev/usr/lib" -F "$simdev/Library/Frameworks" "${tests[@]}"

macdev="$developer/Platforms/MacOSX.platform/Developer"
frameworks="$macdev/Library/Frameworks"
lib="$macdev/usr/lib"
xcrun swiftc "${module[@]}" -emit-library -emit-module-path "$dir/Jazzify.swiftmodule" \
  -o "$dir/libJazzify.dylib" -Xlinker -install_name -Xlinker "$dir/libJazzify.dylib" "${sources[@]}"
xcrun swiftc -module-cache-path "$dir/cache" -I "$dir" -I "$lib" -F "$frameworks" \
  -framework XCTest -L "$lib" -Xlinker -rpath -Xlinker "$frameworks" -Xlinker -rpath -Xlinker "$lib" \
  -L "$dir" -lJazzify -emit-library -module-name MonoTests -o "$bundle/Contents/MacOS/MonoTests" "${tests[@]}"
xcrun xctest "$bundle"
