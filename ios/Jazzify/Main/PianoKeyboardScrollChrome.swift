import SwiftUI

/// 88 鍵ピアノ（A0–C8）の横スクロール幾何。
enum PianoKeyboardScrollGeometry {
    static let firstMidi = 21
    static let lastMidi = 108
    static let dragBarHeight: CGFloat = 22
    static let earTrainingScrollBarHeight: CGFloat = 30
    static let whiteKeysPerScrollStep = 5
    static let fallbackCenterMidi = 60

    static func isBlackKey(_ midi: Int) -> Bool {
        switch ((midi % 12) + 12) % 12 {
        case 1, 3, 6, 8, 10:
            return true
        default:
            return false
        }
    }

    static func whiteMidiNotes(first: Int = firstMidi, last: Int = lastMidi) -> [Int] {
        (first...last).filter { !isBlackKey($0) }
    }

    static func buildWhiteMidiIndexByMidi(_ notes: [Int]) -> [Int: Int] {
        var indexByMidi: [Int: Int] = [:]
        indexByMidi.reserveCapacity(notes.count)
        for (index, midi) in notes.enumerated() {
            indexByMidi[midi] = index
        }
        return indexByMidi
    }

    static func maxScrollOffset(contentWidth: CGFloat, viewportWidth: CGFloat) -> CGFloat {
        max(0, contentWidth - viewportWidth)
    }

    /// ボタン 1 回あたりの横スクロール量（白鍵 `whiteKeysPerStep` 分）。`direction` は -1=左（低音側）、+1=右（高音側）。
    static func steppedScrollOffsetX(
        current: CGFloat,
        direction: Int,
        whiteKeyWidth: CGFloat,
        maxScrollOffsetX: CGFloat,
        whiteKeysPerStep: Int = whiteKeysPerScrollStep
    ) -> CGFloat {
        let stepCount = max(0, whiteKeysPerStep)
        let delta = whiteKeyWidth * CGFloat(stepCount) * CGFloat(direction)
        return max(0, min(maxScrollOffsetX, current + delta))
    }

    /// サバイバル `ScrollViewReader.scrollTo(anchor: .trailing)` 相当。
    static func trailingScrollOffsetX(
        anchorWhiteMidi: Int,
        whiteKeyWidth: CGFloat,
        viewportWidth: CGFloat,
        contentWidth: CGFloat,
        whiteMidiIndexByMidi: [Int: Int]
    ) -> CGFloat {
        let maxOffset = maxScrollOffset(contentWidth: contentWidth, viewportWidth: viewportWidth)
        guard let index = whiteMidiIndexByMidi[anchorWhiteMidi] else {
            return centerScrollOffsetX(
                anchorMidi: anchorWhiteMidi,
                whiteKeyWidth: whiteKeyWidth,
                viewportWidth: viewportWidth,
                contentWidth: contentWidth,
                whiteMidiIndexByMidi: whiteMidiIndexByMidi
            )
        }
        let trailingEdge = CGFloat(index + 1) * whiteKeyWidth
        return max(0, min(maxOffset, trailingEdge - viewportWidth))
    }

    static func centerScrollOffsetX(
        anchorMidi: Int,
        whiteKeyWidth: CGFloat,
        viewportWidth: CGFloat,
        contentWidth: CGFloat,
        whiteMidiIndexByMidi: [Int: Int]
    ) -> CGFloat {
        let maxOffset = maxScrollOffset(contentWidth: contentWidth, viewportWidth: viewportWidth)
        guard let index = whiteMidiIndexByMidi[anchorMidi] else { return 0 }
        let centerX = (CGFloat(index) + 0.5) * whiteKeyWidth
        return max(0, min(maxOffset, centerX - viewportWidth / 2))
    }

    /// 現在のビューポート中心に最も近い白鍵 MIDI（`centerScrollOffsetX` の逆算）。
    static func centerAnchorWhiteMidi(
        scrollOffsetX: CGFloat,
        viewportWidth: CGFloat,
        whiteKeyWidth: CGFloat,
        whiteMidiIndexByMidi: [Int: Int]
    ) -> Int {
        let whites = whiteMidiNotes()
        guard whiteKeyWidth > 0, !whites.isEmpty else {
            return fallbackCenterMidi
        }
        let centerX = scrollOffsetX + viewportWidth / 2
        let approximateIndex = centerX / whiteKeyWidth - 0.5
        let index = max(0, min(whites.count - 1, Int(round(approximateIndex))))
        let midi = whites[index]
        if whiteMidiIndexByMidi[midi] != nil {
            return midi
        }
        return fallbackCenterMidi
    }

    /// 鍵盤ズーム後もビューポート中心の音域を維持するスクロール位置。
    static func preservedScrollOffsetXOnZoom(
        currentScrollOffsetX: CGFloat,
        viewportWidth: CGFloat,
        whiteKeyWidth: CGFloat,
        contentWidth: CGFloat,
        whiteMidiIndexByMidi: [Int: Int]
    ) -> CGFloat {
        let anchorMidi = centerAnchorWhiteMidi(
            scrollOffsetX: currentScrollOffsetX,
            viewportWidth: viewportWidth,
            whiteKeyWidth: whiteKeyWidth,
            whiteMidiIndexByMidi: whiteMidiIndexByMidi
        )
        return centerScrollOffsetX(
            anchorMidi: anchorMidi,
            whiteKeyWidth: whiteKeyWidth,
            viewportWidth: viewportWidth,
            contentWidth: contentWidth,
            whiteMidiIndexByMidi: whiteMidiIndexByMidi
        )
    }

    private static let whiteKeyInset = 1

    /// 出題音域フィット時に確保する最低表示幅（2オクターブ）。
    static let minDisplaySpanSemitones = 24

    static func whiteKeyIndexAtOrBelow(_ midi: Int, whites: [Int]) -> Int {
        var index = 0
        for (candidateIndex, whiteMidi) in whites.enumerated() where whiteMidi <= midi {
            index = candidateIndex
        }
        return index
    }

    static func whiteKeyIndexAtOrAbove(_ midi: Int, whites: [Int]) -> Int {
        for (candidateIndex, whiteMidi) in whites.enumerated() where whiteMidi >= midi {
            return candidateIndex
        }
        return max(0, whites.count - 1)
    }

    static func whiteStrictlyBelow(_ midi: Int, whites: [Int]) -> Int? {
        for white in whites.reversed() where white < midi {
            return white
        }
        return nil
    }

    static func whiteStrictlyAbove(_ midi: Int, whites: [Int]) -> Int? {
        for white in whites where white > midi {
            return white
        }
        return nil
    }

    /// 最低音より厳密に低い直近白鍵、最高音より厳密に高い直近白鍵を表示端にする。
    static func expandMidiRangeWithWhiteKeyPadding(
        minNoteMidi: Int,
        maxNoteMidi: Int,
        insetWhiteKeys: Int = whiteKeyInset,
        rangeFirstMidi: Int = firstMidi,
        rangeLastMidi: Int = lastMidi
    ) -> PianoStagePitchRange {
        let whites = whiteMidiNotes(first: rangeFirstMidi, last: rangeLastMidi)
        guard !whites.isEmpty else {
            return PianoStagePitchRange(
                minMidi: max(rangeFirstMidi, minNoteMidi),
                maxMidi: min(rangeLastMidi, maxNoteMidi)
            )
        }

        let minMidi = whiteStrictlyBelow(minNoteMidi, whites: whites)
            ?? whites[whiteKeyIndexAtOrBelow(minNoteMidi, whites: whites)]
        let maxMidi = whiteStrictlyAbove(maxNoteMidi, whites: whites)
            ?? whites[whiteKeyIndexAtOrAbove(maxNoteMidi, whites: whites)]

        return PianoStagePitchRange(
            minMidi: max(rangeFirstMidi, minMidi),
            maxMidi: min(rangeLastMidi, maxMidi)
        )
    }

    private static func alignRangeEndsToWhiteKeys(
        minMidi: Int,
        maxMidi: Int,
        whites: [Int],
        rangeFirstMidi: Int,
        rangeLastMidi: Int
    ) -> PianoStagePitchRange {
        var alignedMin = minMidi
        var alignedMax = maxMidi

        if isBlackKey(alignedMin) {
            alignedMin = whiteStrictlyBelow(alignedMin, whites: whites)
                ?? whites[whiteKeyIndexAtOrBelow(alignedMin, whites: whites)]
        }
        if isBlackKey(alignedMax) {
            alignedMax = whiteStrictlyAbove(alignedMax, whites: whites)
                ?? whites[whiteKeyIndexAtOrAbove(alignedMax, whites: whites)]
        }

        return PianoStagePitchRange(
            minMidi: Swift.max(rangeFirstMidi, alignedMin),
            maxMidi: Swift.min(rangeLastMidi, alignedMax)
        )
    }

    /// 表示レンジが最低幅未満なら出題中心で対称拡大し、88鍵端でクランプする。
    static func ensureMinimumDisplaySpan(
        _ range: PianoStagePitchRange,
        minSpanSemitones: Int = minDisplaySpanSemitones,
        rangeFirstMidi: Int = firstMidi,
        rangeLastMidi: Int = lastMidi
    ) -> PianoStagePitchRange {
        if range.maxMidi - range.minMidi >= minSpanSemitones {
            return range
        }

        let whites = whiteMidiNotes(first: rangeFirstMidi, last: rangeLastMidi)
        let center = Double(range.minMidi + range.maxMidi) / 2
        var targetMin = Int(round(center - Double(minSpanSemitones) / 2))
        var targetMax = targetMin + minSpanSemitones

        if targetMin < rangeFirstMidi {
            let shift = rangeFirstMidi - targetMin
            targetMin = rangeFirstMidi
            targetMax = min(rangeLastMidi, targetMax + shift)
        }
        if targetMax > rangeLastMidi {
            let shift = targetMax - rangeLastMidi
            targetMax = rangeLastMidi
            targetMin = max(rangeFirstMidi, targetMin - shift)
        }

        var aligned = alignRangeEndsToWhiteKeys(
            minMidi: targetMin,
            maxMidi: targetMax,
            whites: whites,
            rangeFirstMidi: rangeFirstMidi,
            rangeLastMidi: rangeLastMidi
        )
        if aligned.maxMidi - aligned.minMidi >= minSpanSemitones {
            return aligned
        }

        let deficit = minSpanSemitones - (aligned.maxMidi - aligned.minMidi)
        var extraMin = 0
        var extraMax = 0
        var remaining = deficit
        let roomBelow = aligned.minMidi - rangeFirstMidi
        let roomAbove = rangeLastMidi - aligned.maxMidi

        func tryExpandBelow(_ amount: Int) {
            let can = min(roomBelow - extraMin, amount)
            extraMin += can
            remaining -= can
        }

        func tryExpandAbove(_ amount: Int) {
            let can = min(roomAbove - extraMax, amount)
            extraMax += can
            remaining -= can
        }

        tryExpandBelow(remaining / 2)
        tryExpandAbove(remaining)
        tryExpandBelow(remaining)

        targetMin = aligned.minMidi - extraMin
        targetMax = aligned.maxMidi + extraMax

        aligned = alignRangeEndsToWhiteKeys(
            minMidi: targetMin,
            maxMidi: targetMax,
            whites: whites,
            rangeFirstMidi: rangeFirstMidi,
            rangeLastMidi: rangeLastMidi
        )
        return aligned
    }

    /// 表示鍵盤にない MIDI を、同じピッチクラスの最も近い可視鍵へ折り返す。
    static func mapMidiToVisibleKeyboard(_ midi: Int, range: PianoStagePitchRange) -> Int {
        if midi >= range.minMidi && midi <= range.maxMidi {
            return midi
        }
        let pitchClass = ((midi % 12) + 12) % 12
        var best: Int?
        var bestDist = Int.max
        guard range.minMidi <= range.maxMidi else { return midi }
        for candidate in range.minMidi...range.maxMidi {
            if ((candidate % 12) + 12) % 12 != pitchClass { continue }
            let dist = abs(candidate - midi)
            if dist < bestDist {
                best = candidate
                bestDist = dist
            }
        }
        return best ?? midi
    }

    static func visibleHeldKeys(_ held: Set<Int>, range: PianoStagePitchRange) -> Set<Int> {
        Set(held.map { mapMidiToVisibleKeyboard($0, range: range) })
    }

    static func resolveDisplayKeyboardRange(
        noteMidis: [Int],
        displayMode: PianoKeyboardDisplayMode
    ) -> PianoStagePitchRange {
        if displayMode == .full88Keys {
            return .full88
        }
        guard !noteMidis.isEmpty else {
            return .full88
        }
        var minNote = noteMidis[0]
        var maxNote = noteMidis[0]
        for midi in noteMidis.dropFirst() {
            if midi < minNote { minNote = midi }
            if midi > maxNote { maxNote = midi }
        }
        return expandMidiRangeWithWhiteKeyPadding(minNoteMidi: minNote, maxNoteMidi: maxNote)
    }
}

/// 鍵盤直上の音域スクロールバー（左右ボタンで横スクロール）。
struct PianoRangeScrollBar: View {
    let barHeight: CGFloat
    let scrollOffsetX: CGFloat
    let maxScrollOffsetX: CGFloat
    let whiteKeyWidth: CGFloat
    let onScrollOffsetXChange: (CGFloat) -> Void

    private static let buttonHitSize: CGFloat = 44

    private var canScrollLeft: Bool {
        scrollOffsetX > 0.5
    }

    private var canScrollRight: Bool {
        maxScrollOffsetX > 0.5 && scrollOffsetX < maxScrollOffsetX - 0.5
    }

    var body: some View {
        HStack(spacing: 0) {
            scrollButton(
                systemName: "chevron.left",
                isEnabled: canScrollLeft,
                accessibilityLabel: "鍵盤を5鍵左へ / Scroll keyboard 5 keys left"
            ) {
                let next = PianoKeyboardScrollGeometry.steppedScrollOffsetX(
                    current: scrollOffsetX,
                    direction: -1,
                    whiteKeyWidth: whiteKeyWidth,
                    maxScrollOffsetX: maxScrollOffsetX
                )
                if next != scrollOffsetX {
                    onScrollOffsetXChange(next)
                }
            }

            RoundedRectangle(cornerRadius: 2)
                .fill(Color.white.opacity(0.12))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .allowsHitTesting(false)

            scrollButton(
                systemName: "chevron.right",
                isEnabled: canScrollRight,
                accessibilityLabel: "鍵盤を5鍵右へ / Scroll keyboard 5 keys right"
            ) {
                let next = PianoKeyboardScrollGeometry.steppedScrollOffsetX(
                    current: scrollOffsetX,
                    direction: 1,
                    whiteKeyWidth: whiteKeyWidth,
                    maxScrollOffsetX: maxScrollOffsetX
                )
                if next != scrollOffsetX {
                    onScrollOffsetXChange(next)
                }
            }
        }
        .frame(height: barHeight)
        .accessibilityElement(children: .contain)
    }

    private func scrollButton(
        systemName: String,
        isEnabled: Bool,
        accessibilityLabel: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.jazzifySystem(size: 13, weight: .bold))
                .foregroundStyle(.white.opacity(isEnabled ? 0.9 : 0.35))
                .frame(width: Self.buttonHitSize, height: Self.buttonHitSize)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!isEnabled)
        .accessibilityLabel(accessibilityLabel)
    }
}
