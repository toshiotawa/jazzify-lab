import AVFoundation
import Foundation

enum EarTrainingOsmdSeamlessPhrase {
    struct Eligibility {
        let phraseCount: Int
        let selfPaced: Bool
        let tutorial: Bool
        let timingCalibrationMode: Bool
    }

    static let preScheduleLeadSec: Double = 1.25

    static func shouldUseMultiPhraseSeamlessPlayback(_ eligibility: Eligibility) -> Bool {
        eligibility.phraseCount > 1
            && !eligibility.selfPaced
            && !eligibility.tutorial
            && !eligibility.timingCalibrationMode
    }

    static func safeLoopDurationSec(
        loopDurationSec: Double,
        bpm: Int,
        beatsPerMeasure: Int,
        loopMeasures: Int
    ) -> Double {
        if loopDurationSec > 0 {
            return loopDurationSec
        }
        let measureDuration = 60.0 / Double(max(1, bpm)) * Double(max(1, beatsPerMeasure))
        return measureDuration * Double(max(1, loopMeasures))
    }

    static func musicalDurationSec(loopDurationSec: Double, speedPercent: Int) -> Double {
        EarTrainingPracticeSpeed.scalePracticePhraseLoopEndSec(
            max(0, loopDurationSec),
            speedPercent: speedPercent
        )
    }

    private static func snapToBeatGrid(offsetSec: Double, beatDurationSec: Double) -> Double {
        guard beatDurationSec > 0 else { return offsetSec }
        let beats = (offsetSec / beatDurationSec).rounded()
        return max(0, beats * beatDurationSec)
    }

    static func nextPhraseOffsetSec(
        priorPhraseMusicalDurationsSec: [Double],
        beatDurationSec: Double
    ) -> Double {
        let sum = priorPhraseMusicalDurationsSec.reduce(0) { $0 + max(0, $1) }
        return snapToBeatGrid(offsetSec: sum, beatDurationSec: beatDurationSec)
    }

    static func phraseStartHostTime(
        sessionAnchorHostTime: UInt64,
        priorPhraseMusicalDurationsSec: [Double],
        beatDurationSec: Double
    ) -> UInt64 {
        let offset = nextPhraseOffsetSec(
            priorPhraseMusicalDurationsSec: priorPhraseMusicalDurationsSec,
            beatDurationSec: beatDurationSec
        )
        return sessionAnchorHostTime &+ AVAudioTime.hostTime(forSeconds: offset)
    }

    static func shouldBeginPreSchedule(
        phraseTimelineSec: Double,
        musicalDurationSec: Double,
        leadSec: Double = preScheduleLeadSec
    ) -> Bool {
        musicalDurationSec > 0
            && phraseTimelineSec + leadSec + 1e-9 >= musicalDurationSec
    }

    static func countInBeatsForPhrase(
        seamless: Bool,
        phraseIndex: Int,
        stageCountInBeats: Int
    ) -> Int {
        let beats = max(0, min(32, stageCountInBeats))
        if !seamless {
            return beats
        }
        if phraseIndex > 0 {
            return 0
        }
        return beats
    }
}