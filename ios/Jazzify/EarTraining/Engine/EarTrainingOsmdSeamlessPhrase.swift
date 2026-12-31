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

    /// 可聴開始時刻から出力遅延を引き、初回 `play(at:)` と同じレンダー予約時刻にする。
    static func chainRenderHostTime(audibleHostTime: UInt64, outputLatencySec: Double) -> UInt64 {
        let latency = outputLatencySec.isFinite ? max(0, outputLatencySec) : 0
        guard latency > 0 else { return audibleHostTime }
        let latencyHost = AVAudioTime.hostTime(forSeconds: latency)
        return audibleHostTime > latencyHost ? audibleHostTime &- latencyHost : audibleHostTime
    }

    static func isChainRenderHostTimeSchedulable(renderHostTime: UInt64, nowHostTime: UInt64) -> Bool {
        renderHostTime > nowHostTime
    }

    /// 連結ハンドオフ後の終了処理では、既に鳴っている次フレーズを止めない。
    static func shouldRestartPhraseAfterFinish(seamless: Bool, didChainHandoff: Bool) -> Bool {
        !(seamless && didChainHandoff)
    }

    /// ライブラリ連結中は、音の時間軸に前フレーズの音楽尺を足して判定する。
    static func libraryJudgmentTimelineSec(audioTimelineSec: Double, judgmentOffsetSec: Double) -> Double {
        audioTimelineSec + max(0, judgmentOffsetSec)
    }

    static func shouldFinalizeLibraryPendingGrade(
        judgmentTimeSec: Double,
        pendingJudgmentEndSec: Double
    ) -> Bool {
        judgmentTimeSec.isFinite
            && pendingJudgmentEndSec.isFinite
            && judgmentTimeSec + 1e-9 >= pendingJudgmentEndSec
    }

    static func shouldSkipPhraseLeadInOnRestart(phraseIndex: Int, libraryLap: Int) -> Bool {
        phraseIndex > 0 || libraryLap > 1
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

    /// フレーズ切替直前のターゲット状態。消す円と、着弾処理を付け替えるハンマーの判定に使う。
    struct HandoffTargetState: Equatable {
        let completed: Bool
        let failed: Bool
        let osuCircleEffectId: Int?
        let hammerEffectId: Int?
    }

    struct HandoffCleanup: Equatable {
        /// まだ判定されていないターゲット。切替時にミス確定する。
        let failTargetIndices: [Int]
        let dismissCircleEffectIds: [Int]
        /// 未完了ターゲットのハンマー。切替後は旧フレーズの番号で着弾させない。
        let retargetHammerEffectIds: [Int]
    }

    /// 連結切替でターゲット配列を差し替える前に、残っている円と飛行中ハンマーを拾う。
    /// 完了済みは対象外。ミス確定済みで着弾前ならハンマーだけを対象にする。
    static func collectHandoffCleanup(_ targets: [HandoffTargetState]) -> HandoffCleanup {
        var failTargetIndices: [Int] = []
        var dismissCircleEffectIds: [Int] = []
        var retargetHammerEffectIds: [Int] = []
        for (index, target) in targets.enumerated() {
            if target.completed { continue }
            if !target.failed {
                failTargetIndices.append(index)
            }
            if let circleId = target.osuCircleEffectId {
                dismissCircleEffectIds.append(circleId)
            }
            if let hammerId = target.hammerEffectId {
                retargetHammerEffectIds.append(hammerId)
            }
        }
        return HandoffCleanup(
            failTargetIndices: failTargetIndices,
            dismissCircleEffectIds: dismissCircleEffectIds,
            retargetHammerEffectIds: retargetHammerEffectIds
        )
    }
}