import Foundation

struct PitchOnsetTrackerConfig: Equatable {
    var onsetLevelDb: Double = -35
    var releaseLevelDb: Double = -45
    var minConfidence: Double = 0.5
    var pitchStableFrames: Int = 4
    var releaseFrames: Int = 4
    var minNoteFrames: Int = 6
    var attackRiseDb: Double = 6
    var retriggerGuardFrames: Int = 6
    var repeatRetriggerGuardMs: Double = 0
    var releaseRawDropDb: Double = 30
    var legatoReturnGuardMs: Double = 0
    var retriggerLookbackFrames: Int = 4
    var repeatDipDb: Double = 3
    var repeatRiseDb: Double = 6
    var repeatAttackWindowMs: Double = 40
    var repeatPeakRecoveryMaxDropDb: Double = 6
    var centsTolerance: Double = 50
    /// 1 フレーム目でも confidence がこの値以上なら即 noteOn（高確信 = 5ms）。
    var onsetImmediateConfidence: Double = 0.85
    /// 高速反応 ON のとき、この confidence 以上ならレガートを 1 フレームで切る。
    var fastLegatoConfidence: Double = 0.8
    /// Phrase Defense の期待音を 1 フレームで採用する confidence。
    var expectedAssistConfidence: Double = 0.38
    /// 高速反応。ON のときだけ fastLegatoConfidence の 1 フレーム遷移を許す。
    var fastResponse: Bool = false
    /// 1 観測あたりの原音時間 (ms)。q=1 は 5、q=2 は 10。
    var frameDurationMs: Double = 5
    /// false のとき 1 観測だけでは即 noteOn しない（+12 実験用）。
    var allowImmediateFirstFrame: Bool = true
    /// 楽器特性。sustained ではビブラート誤発火を防ぐため周期乱れ閾値を厳格化。
    var instrumentFamily: InstrumentFamily = .piano

    enum InstrumentFamily: String, Equatable {
        case piano
        case plucked
        case sustained
    }
}

struct PitchPeriodicitySnapshot {
    let midi: Double
    let clarity: Double
    let upperHarmonicsDominate: Bool
}

struct PitchFrame {
    let prediction: Double
    let confidence: Double
    let volume: Double
    let attackDb: Double?
    let rawLevelDb: Double?
    let transientRiseDb: Double?
    let mklOnsetAgeMs: Double
    let attackMidi: Int?
    let periodicity: PestoPeriodicity?
    /// テスト用。本番は periodicity.clarity を使う。
    let periodicityClarity: Double?

    init(
        prediction: Double,
        confidence: Double,
        volume: Double,
        attackDb: Double? = nil,
        rawLevelDb: Double? = nil,
        transientRiseDb: Double? = nil,
        mklOnsetAgeMs: Double = .infinity,
        attackMidi: Int? = nil,
        periodicity: PestoPeriodicity? = nil,
        periodicityClarity: Double? = nil
    ) {
        self.prediction = prediction
        self.confidence = confidence
        self.volume = volume
        self.attackDb = attackDb
        self.rawLevelDb = rawLevelDb
        self.transientRiseDb = transientRiseDb
        self.mklOnsetAgeMs = mklOnsetAgeMs
        self.attackMidi = attackMidi
        self.periodicity = periodicity
        self.periodicityClarity = periodicityClarity
    }
}

enum PitchInputEvent: Equatable {
    case noteOn(note: Int, frameIndex: Int, onsetFrameIndex: Int)
    case noteOff(note: Int, frameIndex: Int)
}

final class PitchOnsetTracker {
    private var config: PitchOnsetTrackerConfig
    private var currentNote = -1
    private var noteOnFrame = -1
    private var lastNoteOnFrame = -1
    private var lastNoteOnsetFrame = -1
    private var pitchStableCount = 0
    private var pitchStableStartFrame = -1
    private var attackMidi = -1
    private var periodFrame = -1
    private var lastClearFrame = -1
    private var lastBreakFrame = -1
    private var minBreakClarity = 1.0
    private var modelSupportFrame = -1
    private var rawTroughDb = 0.0
    private var rawTroughFrame = -1
    private var rawAttackFrame = -1
    private var lastJumpFrame = -1
    private var slowRecovery = false
    private var previousRawDb = 0.0
    private var rawLevelRing = [Double](repeating: -120, count: 8)
    private var rawLevelRingPos = 0
    private var rawLevelRingFilled = 0
    private var smoothedRawDb = 0.0
    private var levelVariationDb = 0.0
    private var riseThresholdDb = 0.0
    private var riseFrame = -1
    /// ホップ立ち上がりとは別に、緩やかな音量上昇だけを記録する。
    private var slowRiseFrame = -1
    /// 音量上昇が始まったフレーム。確定判定ではなく発音時刻の遡及に使う。
    private var attackRiseStartFrame = -1
    /// 緩やかな立ち上がり用。上昇中は追従しない背景フロア。
    private var attackFloorDb = 0.0
    /// 保持音のピークから実際に下がったあとだけ、同音の再アタックを許す。
    private var periodicDipSeen = false
    /// 直前に離した音の生ピーク。減衰尾の小さな戻りを新しい緩やかな発音と区別する。
    private var lastReleasedRawPeakDb = -Double.infinity
    private var lowestPeriodMidi = 0.0
    private var highestPeriodMidi = 0.0
    private var clearestPeriodMidi = 0.0
    private var peakClarity = 0.0
    private var previousPeriodMidi = 0.0
    /// 同じ音程候補が続き始めたフレーム。restart では消さない。
    private var candidateStartFrame = -1
    private var candidateNote = -1
    private var candidateStartConfidence = 0.0
    private var candidateLowestMidi = 0.0
    private var candidateHighestMidi = 0.0
    private var previousConfidence = 0.0
    /// 保持音から隣の半音へ、予測がはっきり移ってからの開始フレーム。
    private var adjacentSettleFrame = -1
    /// 保持音の予測がはっきり乗っていた最後のフレーム。
    private var clearCurrentFrame = -1
    /// 周期が隣の半音へ移ってからの開始フレーム。
    private var adjacentPeriodFrame = -1
    /// 期待音経路で、信頼度待ちの前から続いている候補の開始フレーム。
    private var guidedCandidateStartFrame = -1
    private var guidedCandidateNote = -1
    private var guidedCandidateStartConfidence = 0.0
    private var guidedPreviousConfidence = 0.0
    private var guidedAttackFloorDb = 0.0
    private var guidedSlowRiseFrame = -1
    private var guidedAttackRiseStartFrame = -1
    private var steadyPeriodSteps = 0
    private var risePeakDb = -Double.infinity
    private var steadyBackground = true
    /// 期待音経路で周期が乱れた直近フレーム。周期情報が無いときは -1。
    private var guidedBreakFrame = -1
    /// 期待音経路で声のブレーク（無声・confidence低下）が起きた直近フレーム。
    private var guidedVoicingBreakFrame = -1
    /// 期待音経路で直前に処理した frameIndex。PCM欠落ギャップ判定用。
    private var guidedLastProcessedFrame = -1
    private var mklBlockedFrame = -1
    private var mklSnappedFrames = 0
    private var guidedPeriodicitySeen = false
    private var guidedPrevRawDb: Double?
    private var guidedRiseFrame = -1
    // Free 5 ms PESTO input. Keep in sync with pitchOnsetTracker.ts.
    private static let attackPeakMs = 25.0
    private static let startWindowMs = 60.0
    private static let backgroundContrastDb = 12.0
    private static let reattackRiseDb = 4.0
    private static let onsetBackdateMaxMs = 100.0
    private static let consistentPitchMs = 20.0
    /// Slow attacks climb several dB in 20 ms. Speech and room tone usually do not.
    private static let consistentRiseDb = 4.0
    private static let rawLevelRingSize = 8
    /// Once the model is this sure, an octave-high prediction beats a subharmonic period.
    private static let subharmonicStartConfidence = 0.82
    /// Held singing can sit on the rounding boundary. Keep the current note unless the neighbour settles.
    private static let adjacentHoldMs = 40.0
    private static let adjacentHoldCents = 80.0
    /// Prediction this close means the sounding note was clearly in tune, not sitting on the boundary.
    private static let adjacentClearCents = 40.0
    private static let adjacentClearMs = 120.0
    private static let adjacentAttackMs = 80.0
    /// Period this close to the neighbour, and farther from the sounding note, is a real step.
    private static let adjacentPeriodCents = 30.0
    private static let adjacentPeriodLeaveCents = 50.0
    /// 期待音の同音再発音。周期の乱れがあるときだけ、緩和した立ち上がり条件を使う。
    private static let guidedRepeatRiseDb = 3.8
    private static let guidedRepeatPeakRecoveryMaxDropDb = 12.0
    private static let guidedRepeatBreakMs = 55.0
    private static let guidedRepeatDipDb = 2.5
    private static let guidedRepeatClarity = 0.95
    private static let guidedRepeatDeepDipDb = 8.0
    private static let guidedRepeatDeepDipClarity = 0.97
    private static let transientBreakRiseDb = 6.0
    private static let transientBreakMaxClarity = 0.985
    private static let weakRepeatDipDb = 8.0
    private static let weakRepeatRiseDb = 6.0
    private static let weakRepeatMaxDropDb = 12.0
    private static let weakRepeatMinBreakClarity = 0.90
    private static let sustainedRepeatClarity = 0.90
    private static let sustainedRepeatDeepDipClarity = 0.92
    private static let guidedRepeatLatchMaxMs = 135.0
    private static let guidedRepeatBreakAttackWindowMs = 120.0
    private static let guidedMaxContinuousFrameGapMs = 25.0
    private static let vocalRepeatDipDb = 1.8
    private static let vocalRepeatRiseDb = 1.8
    private static let vocalRepeatPeakRecoveryMaxDropDb = 12.0
    private static let vocalBreakConfidenceFloor = 0.35
    private static let vocalBreakConfidenceDrop = 0.35
    private static let vocalBreakMinPeakConfidence = 0.55
    private static let vocalRevoicingMinConfidence = 0.45
    private var lastStableNote = -1
    private var releaseCount = 0
    private var recentLevels: [(db: Double, frame: Int)] = []
    private var pendingOff = false
    private var pendingOffFrame = -1
    private var legatoHitNotes: [Int] = [-1, -1, -1]
    private var legatoHitIndex = 0
    private var expectedPitchMask = 0
    private var expectedPitchMidis: [Int] = []
    private var suspendedNote = -1
    private var suspendedNoteOffFrame = -1
    private var unvoicedAfterOffFrames = 0
    private var repeatPitchClassMask = 0
    private var notePeakDb = -Double.infinity
    private var dippedFromPeak = false
    private var guidedDippedFromPeak = false
    private var vocalDippedFromPeak = false
    private var notePeakConfidence = 0.0
    private var noteTroughDb = Double.infinity
    private var noteTroughFrame = -1
    private var notePeakAttackDb = -Double.infinity
    private var noteTroughAttackDb = Double.infinity
    private var noteTroughAttackFrame = -1
    private var recentAttackDbRing: [Double] = []
    private var noteRawPeakDb = -Double.infinity
    private var processingFrameIndex = 0
    private var legatoFromNote = -1
    private var recentReleasedNotes: [Int] = [-1, -1, -1]
    private var recentReleasedFrames: [Int] = [-1, -1, -1]
    private var recentReleasedExpectedAtOnset: [Bool] = [false, false, false]
    /// 現在音が noteOn 時に期待ピッチクラスだったか（無音復帰のみの音は false）。
    private var currentNoteExpectedAtOnset = false
    private var suspendedNoteExpectedAtOnset = false
    private var legatoFromNoteExpectedAtOnset = false

    init(config: PitchOnsetTrackerConfig = PitchOnsetTrackerConfig()) {
        self.config = config
    }

    func setConfig(_ config: PitchOnsetTrackerConfig) {
        self.config = config
    }

    /// Phrase Defense 以外は 0。通常の自由演奏には使わない。
    func setExpectedPitchMask(_ mask: Int) {
        setExpectedPitchCandidates(mask: mask, midis: [])
    }

    func setExpectedPitchCandidates(mask: Int, midis: [Int], repeatPitchClassMask: Int = 0) {
        expectedPitchMask = mask & 0xFFF
        expectedPitchMidis = midis
        self.repeatPitchClassMask = repeatPitchClassMask & 0xFFF
    }

    func reset() {
        resetPeriodEvidence()
        attackMidi = -1
        currentNote = -1
        noteOnFrame = -1
        lastNoteOnFrame = -1
        lastNoteOnsetFrame = -1
        releaseCount = 0
        recentLevels.removeAll(keepingCapacity: true)
        pendingOff = false
        pendingOffFrame = -1
        legatoHitNotes = [-1, -1, -1]
        legatoHitIndex = 0
        suspendedNote = -1
        suspendedNoteOffFrame = -1
        unvoicedAfterOffFrames = 0
        resetRepeatPeakState()
        rawLevelRingPos = 0
        rawLevelRingFilled = 0
        noteRawPeakDb = -.infinity
        lastReleasedRawPeakDb = -.infinity
        periodicDipSeen = false
        legatoFromNote = -1
        recentReleasedNotes = [-1, -1, -1]
        recentReleasedFrames = [-1, -1, -1]
        recentReleasedExpectedAtOnset = [false, false, false]
        currentNoteExpectedAtOnset = false
        suspendedNoteExpectedAtOnset = false
        legatoFromNoteExpectedAtOnset = false
        guidedBreakFrame = -1
        guidedVoicingBreakFrame = -1
        guidedLastProcessedFrame = -1
        mklBlockedFrame = -1
        mklSnappedFrames = 0
        guidedPeriodicitySeen = false
        guidedPrevRawDb = nil
        guidedRiseFrame = -1
        resetCandidateEvidence()
    }

    private func resetCandidateEvidence() {
        candidateStartFrame = -1
        candidateNote = -1
        candidateStartConfidence = 0
        candidateLowestMidi = 0
        candidateHighestMidi = 0
        previousConfidence = 0
        adjacentSettleFrame = -1
        clearCurrentFrame = -1
        adjacentPeriodFrame = -1
        guidedCandidateStartFrame = -1
        guidedCandidateNote = -1
        guidedCandidateStartConfidence = 0
        guidedPreviousConfidence = 0
        guidedAttackFloorDb = 0
        guidedSlowRiseFrame = -1
        guidedAttackRiseStartFrame = -1
    }

    private func resetRepeatPeakState() {
        notePeakDb = -.infinity
        dippedFromPeak = false
        guidedDippedFromPeak = false
        vocalDippedFromPeak = false
        notePeakConfidence = 0.0
        guidedBreakFrame = -1
        guidedVoicingBreakFrame = -1
        noteTroughDb = .infinity
        noteTroughFrame = -1
        notePeakAttackDb = -.infinity
        noteTroughAttackDb = .infinity
        noteTroughAttackFrame = -1
        recentAttackDbRing.removeAll(keepingCapacity: true)
    }

    private func resolveAttackLevelDb(frame: PitchFrame, levelDb: Double) -> Double {
        if let attackDb = frame.attackDb, attackDb.isFinite {
            return attackDb
        }
        return levelDb
    }

    func flushActiveNote(frameIndex: Int, preserveRepeatGate: Bool = false) -> [PitchInputEvent] {
        let note = currentNote >= 0 ? currentNote : suspendedNote
        let keepRepeatNote = preserveRepeatGate && isRepeatPitchClassActive(note: note)
        let events: [PitchInputEvent] = currentNote >= 0
            ? [.noteOff(note: currentNote, frameIndex: frameIndex)] : []
        reset()
        // 音声欠落は発音ではない。フレーム時計を捨てても同音待ちは残す。
        if keepRepeatNote {
            suspendedNote = note
            suspendedNoteExpectedAtOnset = true
        }
        return events
    }

    /// MIDI ノート番号として扱える prediction か（非有限・範囲外は除外して Int 変換トラップを防ぐ）。
    private static func quantizePrediction(_ prediction: Double) -> Int? {
        guard prediction.isFinite,
              prediction > 0,
              prediction < 128 else { return nil }
        return Int(prediction.rounded())
    }

    var usesMkl: Bool {
        config.frameDurationMs == 5 && config.instrumentFamily != .sustained
            && repeatPitchClassMask != 0
    }

    func processPestoFrame(
        prediction: Double, confidence: Double, volume: Double,
        envelope: PitchAttackEnvelope, periodicity: PestoPeriodicity?, frameIndex: Int
    ) -> [PitchInputEvent] {
        let reference = currentNote >= 0 ? currentNote : suspendedNote
        let frame = PitchFrame(
            prediction: prediction, confidence: confidence, volume: volume,
            attackDb: envelope.computeAttackDb(referenceMidi: reference),
            rawLevelDb: envelope.computeBroadbandDb(),
            transientRiseDb: envelope.computeTransientRiseDb(),
            mklOnsetAgeMs: envelope.computeMklOnsetAgeMs(),
            attackMidi: reference, periodicity: periodicity
        )
        return processFrame(frame, frameIndex: frameIndex)
    }

    func observeAudioHop(
        rawLevelDb: Double,
        periodicity: PestoPeriodicity?,
        transientRiseDb: Double,
        frameIndex: Int
    ) {
        guard rawLevelDb.isFinite, config.frameDurationMs == 5 else { return }
        if currentNote >= 0, rawLevelDb > noteRawPeakDb {
            noteRawPeakDb = rawLevelDb
        }
        if expectedPitchMask != 0 || repeatPitchClassMask != 0 {
            if let prev = guidedPrevRawDb, rawLevelDb - prev >= 3 {
                guidedRiseFrame = frameIndex
            }
            guidedPrevRawDb = rawLevelDb
            guidedPeriodicitySeen = periodicity != nil
            let clarity = periodicity?.clarity ?? 1.0
            let deepDip = noteRawPeakDb - rawLevelDb >= Self.weakRepeatDipDb
            let breakThreshold = breakClarityThreshold(deepDip: deepDip)
            let transientBreak = transientRiseDb.isFinite
                && transientRiseDb >= Self.transientBreakRiseDb
                && clarity < Self.transientBreakMaxClarity
            let repeatActive = isRepeatPitchClassActive(note: getAttackReferenceNote())
            let repeatGuardFrames = repeatActive
                ? max(7, config.minNoteFrames, config.retriggerGuardFrames, repeatRetriggerGuardFrames())
                : 0
            let withinRepeatGuard = repeatActive && frameIndex - lastNoteOnFrame < repeatGuardFrames
            if (clarity < breakThreshold || transientBreak), !withinRepeatGuard {
                guidedBreakFrame = frameIndex
            }
            // 復元できた欠落ホップは連続観測として扱い、候補開始を捨てない。
            guidedLastProcessedFrame = frameIndex
            return
        }
        let first = periodFrame < 0 || periodFrame != frameIndex - 1
        if first { resetPeriodEvidence() }
        periodFrame = frameIndex
        trackPeriodicAttack(rawLevelDb, frameIndex: frameIndex, first: first)
        updatePeriodicBreakAndAttack(
            rawDb: rawLevelDb,
            clarity: periodicity?.clarity ?? 1.0,
            transientRiseDb: transientRiseDb,
            frameIndex: frameIndex
        )
    }

    func processFrame(_ frame: PitchFrame, frameIndex: Int) -> [PitchInputEvent] {
        processingFrameIndex = frameIndex
        var events: [PitchInputEvent] = []
        guard frame.confidence.isFinite,
              frame.volume.isFinite,
              frame.volume >= 0 else {
            resetPeriodEvidence()
            guidedCandidateStartFrame = -1
            guidedCandidateNote = -1
            guidedSlowRiseFrame = -1
            guidedAttackRiseStartFrame = -1
            rawLevelRingFilled = 0
            rawLevelRingPos = 0
            flushPendingOff(&events, frameIndex: frameIndex)
            return events
        }
        if let rawLevelDb = frame.rawLevelDb, rawLevelDb.isFinite {
            rememberRawLevel(rawLevelDb)
        }

        let levelDb = volumeToDb(frame.volume)
        if let rawLevelDb = frame.rawLevelDb, rawLevelDb.isFinite, currentNote >= 0, rawLevelDb > noteRawPeakDb {
            noteRawPeakDb = rawLevelDb
        }
        if let rawDb = frame.rawLevelDb, rawDb.isFinite,
           config.frameDurationMs == 5, expectedPitchMask == 0, repeatPitchClassMask == 0 {
            let periodSnapshot: PitchPeriodicitySnapshot?
            if let period = frame.periodicity {
                periodSnapshot = PitchPeriodicitySnapshot(
                    midi: period.midi,
                    clarity: period.clarity,
                    upperHarmonicsDominate: period.upperHarmonicsDominate
                )
            } else if let clarity = frame.periodicityClarity, clarity.isFinite {
                periodSnapshot = PitchPeriodicitySnapshot(
                    midi: frame.prediction,
                    clarity: clarity,
                    upperHarmonicsDominate: false
                )
            } else {
                periodSnapshot = nil
            }
            if let periodSnapshot {
                processPeriodicFrame(
                    &events,
                    frame: frame,
                    frameIndex: frameIndex,
                    period: periodSnapshot,
                    rawDb: rawDb,
                    levelDb: levelDb
                )
                flushPendingOff(&events, frameIndex: frameIndex)
                return events
            }
        }
        if periodFrame >= 0 { resetPeriodEvidence() }
        if guidedLastProcessedFrame >= 0,
           Double(frameIndex - guidedLastProcessedFrame) * config.frameDurationMs > Self.guidedMaxContinuousFrameGapMs {
            guidedBreakFrame = -1
            guidedVoicingBreakFrame = -1
            guidedCandidateStartFrame = -1
            guidedCandidateNote = -1
            guidedSlowRiseFrame = -1
            guidedAttackRiseStartFrame = -1
        }
        var quantized = Self.quantizePrediction(frame.prediction)
        var snappedToHeld = false
        if expectedPitchMask != 0, config.frameDurationMs == 5,
           let rounded = quantized, rounded != currentNote,
           frame.confidence >= config.expectedAssistConfidence,
           let period = frame.periodicity, period.clarity >= 0.7 {
            let target = rounded + (frame.prediction > Double(rounded) ? 1 : -1)
            let range = (Double(target) - 0.7)...(Double(target) + 0.7)
            if range.contains(frame.prediction), range.contains(period.midi),
               expectedPitchMidis.isEmpty
                ? !isExpectedPitchClass(rounded) && isExpectedPitchClass(target)
                : !expectedPitchMidis.contains(rounded) && expectedPitchMidis.contains(target) {
                quantized = target
                snappedToHeld = target == currentNote
            }
        }
        let referenceNote = getAttackReferenceNote()
        if guidedLastProcessedFrame >= 0, frameIndex != guidedLastProcessedFrame + 1 {
            guidedCandidateStartFrame = -1
            guidedCandidateNote = -1
            guidedSlowRiseFrame = -1
            guidedAttackRiseStartFrame = -1
        }
        if frameIndex != guidedLastProcessedFrame + 1
            || (frame.confidence >= config.minConfidence && frame.prediction > 0 && quantized != referenceNote
                && !isMklPitchWobble(predicted: quantized, reference: referenceNote, period: frame.periodicity)) {
            mklBlockedFrame = frameIndex
        }
        guidedLastProcessedFrame = frameIndex
        trackGuidedSlowRise(rawDb: frame.rawLevelDb, frameIndex: frameIndex)
        trackGuidedPeriodBreak(frame: frame, frameIndex: frameIndex)
        trackGuidedCandidate(frame: frame, frameIndex: frameIndex, levelDb: levelDb)
        let attackLevelDb = resolveAttackLevelDb(frame: frame, levelDb: levelDb)
        let belowRawRelease = isBelowRawRelease(rawLevelDb: frame.rawLevelDb)
        if let reference = frame.attackMidi, reference != attackMidi {
            attackMidi = reference
            resetRepeatPeakState()
            notePeakAttackDb = attackLevelDb
            noteTroughAttackDb = attackLevelDb
            recentLevels.removeAll(keepingCapacity: true)
        }
        if isSuspendedRepeatWaitActive(), !notePeakAttackDb.isFinite {
            notePeakAttackDb = attackLevelDb
            noteTroughAttackDb = attackLevelDb
        }
        let expectedAssist = isExpectedAssist(
            quantized: quantized,
            confidence: frame.confidence,
            levelDb: levelDb
        )
        let periodicExpectedNote = resolvePeriodicExpectedAssistNote(frame: frame, frameIndex: frameIndex, levelDb: levelDb)
        // 従来の周期補正でも保持音に戻る場合は再打鍵を許可する。
        let bonusOnly = snappedToHeld && periodicExpectedNote != currentNote
        mklSnappedFrames = (mklSnappedFrames << 1) | (bonusOnly ? 1 : 0)
        let periodicExpectedAssist = periodicExpectedNote >= 0
        if periodicExpectedAssist, !expectedAssist {
            quantized = periodicExpectedNote
        }
        let confidenceVoiced = levelDb > config.onsetLevelDb
            && frame.confidence >= config.minConfidence
            && quantized != nil
        let sustainingSameNote = currentNote >= 0
            && quantized != nil
            && levelDb >= config.releaseLevelDb
            && !belowRawRelease
            && pitchMatch(frame.prediction, Double(currentNote), config.centsTolerance)
        let voiced = expectedAssist || periodicExpectedAssist || confidenceVoiced || sustainingSameNote
        trackGuidedVoicingBreak(frame: frame, attackLevelDb: attackLevelDb, voiced: voiced, frameIndex: frameIndex)
        pushLegatoHit(voiced ? quantized ?? -1 : -1)

        if voiced, let quantized {
            unvoicedAfterOffFrames = 0
            if currentNote >= 0,
               quantized == currentNote || isSamePitchClass(quantized, currentNote),
               frame.confidence > notePeakConfidence {
                notePeakConfidence = frame.confidence
            }
            if lastStableNote == quantized {
                pitchStableCount += 1
            } else {
                pitchStableCount = 1
                pitchStableStartFrame = frameIndex
                lastStableNote = quantized
            }

            releaseCount = 0
            pendingOff = false

            if currentNote < 0 {
                let withinRetriggerGuard = suspendedNoteOffFrame >= 0
                    && frameIndex - suspendedNoteOffFrame < config.retriggerGuardFrames
                if isSamePitchClass(quantized, suspendedNote),
                   isSuspendedRepeatWaitActive() {
                    let withinRepeatRetriggerGuard = frameIndex - lastNoteOnFrame < repeatRetriggerGuardFrames()
                    if !withinRepeatRetriggerGuard,
                       hasRepeatModeAttack(
                        attackLevelDb: attackLevelDb,
                        requirePeakRecovery: false,
                        frameConfidence: frame.confidence
                       ) {
                        suspendedNote = -1
                        emitNoteOn(
                            &events,
                            note: quantized,
                            frameIndex: frameIndex,
                            onsetFrameIndex: resolveRepeatModeOnsetFrameIndex(frameIndex: frameIndex),
                            levelDb: levelDb,
                            attackLevelDb: attackLevelDb,
                            rawLevelDb: frame.rawLevelDb,
                            frameConfidence: frame.confidence
                        )
                    } else {
                        resumeSuspendedNote(note: suspendedNote, frameIndex: frameIndex)
                    }
                } else if quantized == suspendedNote,
                          withinRetriggerGuard,
                          recentLevelRise(levelDb: levelDb) < config.attackRiseDb,
                          expectedPitchMask == 0 || suspendedNoteExpectedAtOnset {
                    resumeSuspendedNote(note: quantized, frameIndex: frameIndex)
                } else if shouldStartNoteOn(
                    expectedAssist: expectedAssist,
                    periodicExpectedAssist: periodicExpectedAssist,
                    confidence: frame.confidence,
                    quantized: quantized
                ) {
                    suspendedNote = -1
                    emitNoteOn(
                        &events,
                        note: quantized,
                        frameIndex: frameIndex,
                        onsetFrameIndex: resolveGuidedOnsetFrame(frameIndex: frameIndex),
                        levelDb: levelDb,
                        attackLevelDb: attackLevelDb,
                        rawLevelDb: frame.rawLevelDb,
                        frameConfidence: frame.confidence
                    )
                }
            } else if quantized != currentNote
                && !pitchMatch(frame.prediction, Double(currentNote), config.centsTolerance) {
                if shouldTreatRepeatModePitchWobble(quantized: quantized) {
                    if quantized == currentNote || isSamePitchClass(quantized, currentNote) {
                        updateRepeatPeakAndDip(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                        recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                        if allowsRepeatRetrigger(confidenceVoiced: confidenceVoiced, expectedAssist: expectedAssist) {
                            tryRetrigger(&events, levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex, frame: frame)
                        }
                    } else {
                        updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                        recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                    }
                } else if shouldHoldRepeatModeUnexpectedPitch(quantized: quantized) {
                    updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                    recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                } else if shouldSuppressLegatoReturnToRecentNote(quantized: quantized, frameIndex: frameIndex),
                          !allowsGuidedReturnAttack(
                            quantized: quantized,
                            frame: frame,
                            attackLevelDb: attackLevelDb
                          ) {
                    let wobbleReturn = quantized == legatoFromNote
                        && abs(quantized - currentNote) == 1
                    if wobbleReturn, !isExpectedReturnNote(quantized) {
                        let wobbleNote = currentNote
                        legatoFromNoteExpectedAtOnset = currentNoteExpectedAtOnset
                        emitNoteOff(&events, note: wobbleNote, frameIndex: frameIndex)
                        legatoFromNote = wobbleNote
                        resumeSuspendedNote(note: quantized, frameIndex: frameIndex, restoreExpectedAtOnset: false)
                    } else {
                        updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                        recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                    }
                } else {
                    let octaveRelated = isOctaveRelatedJump(quantized: quantized)
                    if octaveRelated, isLikelyOctaveJump(
                        quantized: quantized,
                        levelDb: levelDb,
                        attackLevelDb: attackLevelDb,
                        confidence: frame.confidence
                    ) {
                        // 倍音由来の ±12/±24 セミトーン飛びは PC 判定に影響しないため無視。
                    } else if shouldCommitPitchChange(
                        quantized: quantized,
                        levelDb: levelDb,
                        attackLevelDb: attackLevelDb,
                        confidence: frame.confidence,
                        octaveRelated: octaveRelated
                    ) {
                        suspendedNote = -1
                        legatoFromNoteExpectedAtOnset = currentNoteExpectedAtOnset
                        legatoFromNote = currentNote
                        emitNoteOff(&events, note: currentNote, frameIndex: frameIndex)
                        emitNoteOn(
                            &events,
                            note: quantized,
                            frameIndex: frameIndex,
                            onsetFrameIndex: pitchStableStartFrame,
                            levelDb: levelDb,
                            attackLevelDb: attackLevelDb,
                            rawLevelDb: frame.rawLevelDb,
                            frameConfidence: frame.confidence
                        )
                    }
                }
            } else {
                if isRepeatPitchClassActive(note: currentNote) {
                    if bonusOnly {
                        updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                    } else {
                        updateRepeatPeakAndDip(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                    }
                    recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                }
                if !bonusOnly, allowsRepeatRetrigger(confidenceVoiced: confidenceVoiced, expectedAssist: expectedAssist) {
                    tryRetrigger(&events, levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex, frame: frame)
                }
            }
        } else {
            pitchStableCount = 0
            lastStableNote = -1
            if currentNote >= 0 || suspendedNote >= 0 {
                recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
            }
            let repeatNote = currentNote >= 0 ? currentNote : suspendedNote
            if repeatNote >= 0, isRepeatPitchClassActive(note: repeatNote) {
                updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
            }

            if currentNote >= 0 {
                let belowRelease = levelDb < config.releaseLevelDb || belowRawRelease
                if belowRelease {
                    releaseCount += 1
                    if releaseCount >= config.releaseFrames {
                        scheduleNoteOff(&events, note: currentNote, frameIndex: frameIndex)
                    }
                } else {
                    releaseCount = 0
                }
            } else if suspendedNote >= 0 {
                unvoicedAfterOffFrames += 1
                if Double(unvoicedAfterOffFrames) * config.frameDurationMs >= 80 {
                    suspendedNote = -1
                    suspendedNoteOffFrame = -1
                    suspendedNoteExpectedAtOnset = false
                    resetRepeatPeakState()
                    noteRawPeakDb = -.infinity
                    unvoicedAfterOffFrames = 0
                }
            }
        }

        flushPendingOff(&events, frameIndex: frameIndex)
        return events
    }

    func getCurrentNote() -> Int { currentNote }

    /// 正解待ちの音やオクターブ誤検出が変わっても測定帯域を保持する。
    func getAttackReferenceNote() -> Int {
        currentNote >= 0 ? currentNote : suspendedNote
    }

    /// 期待音あり経路の加算的（OR）周期アシスト。極小音量打鍵を救済する。
    private func resolvePeriodicExpectedAssistNote(
        frame: PitchFrame,
        frameIndex: Int,
        levelDb: Double
    ) -> Int {
        guard expectedPitchMask != 0, config.frameDurationMs == 5 else { return -1 }
        guard let rawDb = frame.rawLevelDb, rawDb.isFinite else { return -1 }
        let periodMidi: Double
        let periodClarity: Double
        if let period = frame.periodicity {
            periodMidi = period.midi
            periodClarity = period.clarity
        } else if let clarity = frame.periodicityClarity, clarity.isFinite {
            periodMidi = frame.prediction
            periodClarity = clarity
        } else {
            return -1
        }
        guard levelDb > config.onsetLevelDb, rawDb > config.onsetLevelDb - 30 else { return -1 }
        guard frame.prediction > 0, frame.prediction < 127.5, frame.confidence > 0 else { return -1 }
        guard periodClarity >= 0.85, periodMidi > 0, periodMidi < 127.5 else { return -1 }
        guard let periodNote = Self.quantizePrediction(periodMidi), isExpectedPitchClass(periodNote) else { return -1 }
        let distance = abs(Double(periodNote) - frame.prediction)
        guard distance <= 0.9 || abs(distance - 12) <= 0.9 else { return -1 }
        if currentNote < 0 {
            let hopMs = config.frameDurationMs
            let riseAgeMs = guidedRiseFrame >= 0
                ? Double(frameIndex - guidedRiseFrame) * hopMs : Double.infinity
            let hasRecentRise = guidedRiseFrame >= 0 && riseAgeMs <= 180
            let agreeMs = guidedCandidateStartFrame >= 0
                ? Double(frameIndex - guidedCandidateStartFrame) * hopMs : 0
            let slowAgeMs = guidedSlowRiseFrame >= 0
                ? Double(frameIndex - guidedSlowRiseFrame) * hopMs : Double.infinity
            let slowRise = guidedSlowRiseFrame >= 0 && slowAgeMs <= 180
                && rawDb >= guidedAttackFloorDb + config.attackRiseDb - 2
            let rising = frame.confidence >= guidedCandidateStartConfidence + 0.05
                || (frame.confidence + 0.02 >= guidedPreviousConfidence
                    && frame.confidence > guidedCandidateStartConfidence)
            let consistent = agreeMs >= Self.consistentPitchMs
                && pitchMatch(periodMidi, frame.prediction, config.centsTolerance)
                && (hasRecentRise || slowRise)
                && rawLevelRiseDb(rawDb, windowMs: Self.consistentPitchMs) >= Self.consistentRiseDb
                && (rising || frame.confidence >= config.minConfidence)
            if !hasRecentRise && !slowRise && frame.confidence < config.minConfidence && !consistent {
                return -1
            }
        }
        return periodNote
    }

    private func trackGuidedCandidate(frame: PitchFrame, frameIndex: Int, levelDb: Double) {
        guard expectedPitchMask != 0, config.frameDurationMs == 5,
              let period = frame.periodicity,
              levelDb > config.onsetLevelDb,
              frame.prediction > 0, frame.prediction < 127.5, frame.confidence > 0 else {
            guidedCandidateNote = -1
            guidedCandidateStartFrame = -1
            return
        }
        let periodClear = period.clarity >= 0.85 && period.midi > 0 && period.midi < 127.5
        guard let periodNote = Self.quantizePrediction(periodClear ? period.midi : frame.prediction) else {
            guidedCandidateNote = -1
            guidedCandidateStartFrame = -1
            return
        }
        let distance = abs(Double(periodNote) - frame.prediction)
        let agrees = distance <= 0.9 || abs(distance - 12) <= 0.9
        if !agrees || !isExpectedPitchClass(periodNote) {
            guidedCandidateNote = -1
            guidedCandidateStartFrame = -1
            return
        }
        if guidedCandidateNote != periodNote {
            guidedCandidateNote = periodNote
            guidedCandidateStartFrame = frameIndex
            guidedCandidateStartConfidence = frame.confidence
        }
        guidedPreviousConfidence = frame.confidence
    }

    private func trackGuidedSlowRise(rawDb: Double?, frameIndex: Int) {
        guard let rawDb, rawDb.isFinite, currentNote < 0 else { return }
        guard let previous = guidedPrevRawDb else {
            guidedAttackFloorDb = rawDb
            guidedAttackRiseStartFrame = -1
            return
        }
        let rise = config.attackRiseDb
        if rawDb >= guidedAttackFloorDb + 1.5, rawDb >= previous + 0.15 {
            if guidedAttackRiseStartFrame < 0 { guidedAttackRiseStartFrame = frameIndex }
        } else if guidedAttackRiseStartFrame >= 0, rawDb <= guidedAttackFloorDb + 1 {
            guidedAttackRiseStartFrame = -1
        }
        if rawDb >= guidedAttackFloorDb + rise, rawDb >= previous + 0.25,
           guidedSlowRiseFrame < 0
            || Double(frameIndex - guidedSlowRiseFrame) * config.frameDurationMs > Self.onsetBackdateMaxMs {
            guidedSlowRiseFrame = frameIndex
        }
        if rawDb <= previous + 0.5 {
            guidedAttackFloorDb += (rawDb - guidedAttackFloorDb) * 0.05
        }
    }

    private func resolveGuidedOnsetFrame(frameIndex: Int) -> Int {
        let hopMs = max(1.0, config.frameDurationMs)
        let earliest = frameIndex - Int((Self.onsetBackdateMaxMs / hopMs).rounded())
        let floor = max(lastNoteOnFrame + 1, earliest)
        let candidate = guidedCandidateStartFrame >= 0 ? guidedCandidateStartFrame : pitchStableStartFrame
        let hopRise = guidedRiseFrame
        let slowRise = guidedSlowRiseFrame
        let climb = guidedAttackRiseStartFrame
        let rise = climb >= 0 && (slowRise >= 0 || hopRise < 0)
            ? climb
            : hopRise >= 0 && slowRise >= 0
                ? max(hopRise, slowRise)
                : hopRise >= 0 ? hopRise : slowRise >= 0 ? slowRise : candidate
        return max(candidate, rise, floor)
    }

    /// 期待音がある 5ms / 10ms(low24k) 経路でも、自由演奏と同じ周期の乱れを記録する。
    private func trackGuidedPeriodBreak(frame: PitchFrame, frameIndex: Int) {
        if let rawDb = frame.rawLevelDb, rawDb.isFinite {
            if let prev = guidedPrevRawDb, rawDb - prev >= 3 {
                guidedRiseFrame = frameIndex
            }
            guidedPrevRawDb = rawDb
        }
        let clarity = frame.periodicity?.clarity ?? frame.periodicityClarity
        guard let clarity, clarity.isFinite else {
            guidedPeriodicitySeen = false
            return
        }
        guidedPeriodicitySeen = true
        let deepDip: Bool
        if let rawDb = frame.rawLevelDb, rawDb.isFinite, noteRawPeakDb.isFinite {
            deepDip = noteRawPeakDb - rawDb >= Self.guidedRepeatDeepDipDb
        } else {
            deepDip = false
        }
        let breakThreshold = breakClarityThreshold(deepDip: deepDip)
        let transientRiseDb = frame.transientRiseDb ?? 0
        let transientBreak = transientRiseDb.isFinite
            && transientRiseDb >= Self.transientBreakRiseDb
            && clarity < Self.transientBreakMaxClarity
        let repeatActive = isRepeatPitchClassActive(note: getAttackReferenceNote())
        let repeatGuardFrames = repeatActive
            ? max(7, config.minNoteFrames, config.retriggerGuardFrames, repeatRetriggerGuardFrames())
            : 0
        let withinRepeatGuard = repeatActive && frameIndex - lastNoteOnFrame < repeatGuardFrames
        if (clarity < breakThreshold || transientBreak), !withinRepeatGuard {
            guidedBreakFrame = frameIndex
        }
    }

    private func trackGuidedVoicingBreak(
        frame: PitchFrame,
        attackLevelDb: Double,
        voiced: Bool,
        frameIndex: Int
    ) {
        let refNote = getAttackReferenceNote()
        guard isRepeatPitchClassActive(note: refNote),
              notePeakConfidence >= Self.vocalBreakMinPeakConfidence else { return }
        let repeatGuardFrames = max(
            7,
            config.minNoteFrames,
            config.retriggerGuardFrames,
            repeatRetriggerGuardFrames()
        )
        guard frameIndex - lastNoteOnFrame >= repeatGuardFrames else { return }
        let lowConfidence = frame.confidence < min(Self.vocalBreakConfidenceFloor, config.minConfidence)
        let confidenceDropWithDip = notePeakConfidence - frame.confidence >= Self.vocalBreakConfidenceDrop
            && notePeakAttackDb.isFinite
            && notePeakAttackDb - attackLevelDb >= Self.vocalRepeatDipDb
        if !voiced || lowConfidence || confidenceDropWithDip {
            guidedVoicingBreakFrame = frameIndex
        }
    }

    private func hasRecentGuidedPeriodBreak() -> Bool {
        guard guidedPeriodicitySeen, guidedBreakFrame >= 0 else { return false }
        let hopMs = config.frameDurationMs
        if Double(processingFrameIndex - guidedBreakFrame) * hopMs <= Self.guidedRepeatBreakMs {
            return true
        }
        let preTroughFrames = Int((30.0 / max(1.0, hopMs)).rounded())
        return (guidedDippedFromPeak || dippedFromPeak)
            && noteTroughAttackFrame >= 0
            && Double(processingFrameIndex - noteTroughAttackFrame) * hopMs <= Self.guidedRepeatLatchMaxMs
            && guidedBreakFrame >= noteTroughAttackFrame - preTroughFrames
    }

    private func hasRecentGuidedVoicingBreak(frameConfidence: Double) -> Bool {
        guard guidedVoicingBreakFrame >= 0 else { return false }
        guard frameConfidence >= max(config.expectedAssistConfidence, Self.vocalRevoicingMinConfidence) else {
            return false
        }
        let hopMs = config.frameDurationMs
        if Double(processingFrameIndex - guidedVoicingBreakFrame) * hopMs <= Self.guidedRepeatBreakMs {
            return true
        }
        let preTroughFrames = Int((30.0 / max(1.0, hopMs)).rounded())
        return vocalDippedFromPeak
            && noteTroughAttackFrame >= 0
            && Double(processingFrameIndex - noteTroughAttackFrame) * hopMs <= Self.guidedRepeatLatchMaxMs
            && guidedVoicingBreakFrame >= noteTroughAttackFrame - preTroughFrames
    }

    private func resetPeriodEvidence() {
        periodFrame = -1
        lastClearFrame = -1
        lastBreakFrame = -1
        minBreakClarity = 1.0
        modelSupportFrame = -1
        rawTroughFrame = -1
        rawAttackFrame = -1
        lastJumpFrame = -1
        slowRecovery = false
        riseFrame = -1
        slowRiseFrame = -1
        attackRiseStartFrame = -1
        attackFloorDb = 0
        pitchStableCount = 0
        lastStableNote = -1
        pitchStableStartFrame = -1
        candidateStartFrame = -1
        candidateNote = -1
        candidateStartConfidence = 0
        candidateLowestMidi = 0
        candidateHighestMidi = 0
        previousConfidence = 0
        adjacentSettleFrame = -1
        clearCurrentFrame = -1
        adjacentPeriodFrame = -1
    }

    private func breakClarityThreshold(deepDip: Bool) -> Double {
        if config.instrumentFamily == .sustained {
            return deepDip ? Self.sustainedRepeatDeepDipClarity : Self.sustainedRepeatClarity
        }
        return deepDip ? Self.guidedRepeatDeepDipClarity : Self.guidedRepeatClarity
    }

    private func updatePeriodicBreakAndAttack(
        rawDb: Double,
        clarity: Double,
        transientRiseDb: Double,
        frameIndex: Int
    ) {
        let hopMs = config.frameDurationMs
        let previous = getAttackReferenceNote()
        let repeatActive = isRepeatPitchClassActive(note: previous)
        let baseGuardFrames = max(7, config.minNoteFrames, config.retriggerGuardFrames)
        let repeatGuardFrames = repeatActive
            ? max(baseGuardFrames, repeatRetriggerGuardFrames())
            : baseGuardFrames
        let pastAttackGuard = frameIndex - lastNoteOnFrame >= repeatGuardFrames

        let deepDip = noteRawPeakDb - rawDb >= Self.weakRepeatDipDb
        let breakThreshold = breakClarityThreshold(deepDip: deepDip)
        let transientBreak = transientRiseDb.isFinite
            && transientRiseDb >= Self.transientBreakRiseDb
            && clarity < Self.transientBreakMaxClarity
        if (clarity < breakThreshold || transientBreak), (!repeatActive || pastAttackGuard) {
            if lastBreakFrame < 0 || Double(frameIndex - lastBreakFrame) * hopMs > Self.guidedRepeatBreakMs {
                minBreakClarity = clarity
            } else {
                minBreakClarity = min(minBreakClarity, clarity)
            }
            lastBreakFrame = frameIndex
        }

        if rawTroughFrame < 0 || rawDb <= rawTroughDb
            || Double(frameIndex - rawTroughFrame) * hopMs > config.repeatAttackWindowMs {
            rawTroughDb = rawDb
            rawTroughFrame = frameIndex
        }
        let riseDb = rawDb - rawTroughDb
        let hasBreak = lastBreakFrame >= 0 && Double(frameIndex - lastBreakFrame) * hopMs <= Self.guidedRepeatBreakMs
        if previous >= 0, rawDb <= noteRawPeakDb - config.repeatDipDb {
            periodicDipSeen = true
        }
        if previous < 0 {
            if riseDb >= config.attackRiseDb { rawAttackFrame = frameIndex }
        } else if pastAttackGuard, hasBreak, periodicDipSeen,
           noteRawPeakDb - rawTroughDb >= config.repeatDipDb,
           rawAttackFrame < 0 || Double(frameIndex - rawAttackFrame) * hopMs >= 50 {
            let standardRecovery = riseDb >= Self.reattackRiseDb
                && ((currentNote < 0 && riseFrame == frameIndex)
                    || rawDb >= noteRawPeakDb - config.repeatPeakRecoveryMaxDropDb)
            let weakRecovery = isRepeatPitchClassActive(note: previous)
                && minBreakClarity < Self.weakRepeatMinBreakClarity
                && noteRawPeakDb - rawTroughDb >= Self.weakRepeatDipDb
                && riseDb >= Self.weakRepeatRiseDb
                && rawDb >= noteRawPeakDb - Self.weakRepeatMaxDropDb
            if standardRecovery || weakRecovery {
                slowRecovery = lastJumpFrame < rawTroughFrame && Double(frameIndex - rawTroughFrame) * hopMs > 15
                rawAttackFrame = frameIndex
            }
        }
    }

    /// Freeze the pre-attack reference for one 25 ms window (5 ms hops).
    private func trackPeriodicAttack(_ rawDb: Double, frameIndex: Int, first: Bool) {
        let hopMs = config.frameDurationMs
        if first {
            smoothedRawDb = rawDb
            levelVariationDb = 0
            attackFloorDb = rawDb
            attackRiseStartFrame = -1
        } else {
            let delta = rawDb - previousRawDb
            if delta >= Self.reattackRiseDb { lastJumpFrame = frameIndex }
            let steadyBackgroundNow = levelVariationDb <= 0.5
            let rise = config.attackRiseDb
            if getAttackReferenceNote() < 0 {
                if rawDb >= attackFloorDb + 1.5, rawDb >= previousRawDb + 0.15 {
                    if attackRiseStartFrame < 0 { attackRiseStartFrame = frameIndex }
                } else if attackRiseStartFrame >= 0, rawDb <= attackFloorDb + 1 {
                    attackRiseStartFrame = -1
                }
            }
            if delta >= (steadyBackgroundNow ? rise / 2 : 5),
               riseFrame < 0 || Double(frameIndex - riseFrame) * hopMs > Self.attackPeakMs {
                riseFrame = frameIndex
                steadyBackground = steadyBackgroundNow
                risePeakDb = rawDb
                // Require more contrast in a fluctuating background. Limit
                // carry-over from a loud preceding note after a rest.
                let baseline = min(smoothedRawDb, previousRawDb + rise)
                riseThresholdDb = steadyBackgroundNow ? previousRawDb + rise : baseline + Self.backgroundContrastDb
            } else if getAttackReferenceNote() < 0,
                      rawDb >= attackFloorDb + rise,
                      rawDb >= previousRawDb + 0.25,
                      slowRiseFrame < 0 || Double(frameIndex - slowRiseFrame) * hopMs > Self.onsetBackdateMaxMs {
                // Slow attacks can climb by less than 5 dB per hop. Keep this off the
                // hop-rise path so a quiet recovering tail cannot use the old gates.
                slowRiseFrame = frameIndex
            }
            if getAttackReferenceNote() < 0, rawDb <= previousRawDb + 0.5 {
                attackFloorDb += (rawDb - attackFloorDb) * 0.05
            }
            levelVariationDb += (abs(delta) - levelVariationDb) * 0.125
            let weight = rawDb > smoothedRawDb ? 0.1 : 0.025
            smoothedRawDb += (rawDb - smoothedRawDb) * weight
        }
        if riseFrame >= 0, Double(frameIndex - riseFrame) * hopMs <= Self.attackPeakMs {
            risePeakDb = max(risePeakDb, rawDb)
        }
        previousRawDb = rawDb
    }

    /// Free PESTO input at 5 ms. Keep parameter values aligned with pitchOnsetTracker.ts.
    private func processPeriodicFrame(
        _ events: inout [PitchInputEvent], frame: PitchFrame, frameIndex: Int,
        period: PitchPeriodicitySnapshot, rawDb: Double, levelDb: Double
    ) {
        let first = periodFrame < 0 || periodFrame != frameIndex - 1
        if first { resetPeriodEvidence() }
        periodFrame = frameIndex
        trackPeriodicAttack(rawDb, frameIndex: frameIndex, first: first)
        let hopMs = config.frameDurationMs
        // Raw Hann RMS and model volume have different reference levels.
        let rawFloorDb = config.onsetLevelDb - 30
        let previous = currentNote >= 0 ? currentNote : suspendedNote
        // The 25 ms window needs two new 5 ms hops clear of the last strike.
        let guardFrames = max(7, config.minNoteFrames, config.retriggerGuardFrames)
        let pastGuard = frameIndex - lastNoteOnFrame >= guardFrames
        let pastRepeatGuard = frameIndex - lastNoteOnFrame >= max(guardFrames, repeatRetriggerGuardFrames())

        updatePeriodicBreakAndAttack(
            rawDb: rawDb,
            clarity: period.clarity,
            transientRiseDb: frame.transientRiseDb ?? 0,
            frameIndex: frameIndex
        )

        // Accept a noisier period only after a corroborated re-attack,
        // allowing 20 ms for the new pitch to displace the previous one.
        let attackAgeMs = Double(frameIndex - rawAttackFrame) * hopMs
        let fresh = rawAttackFrame >= 0 && attackAgeMs >= 20 && attackAgeMs <= 60
        let clarityFloor = previous >= 0 && fresh ? 0.75 : 0.8
        let clear = period.clarity >= clarityFloor && period.midi > 0 && period.midi < 127.5
        if clear { lastClearFrame = frameIndex }

        // Require a valid model pitch even when the period confirms a weak key.
        let validModel = frame.prediction > 0 && frame.prediction < 127.5 && frame.confidence > 0
        let modelVoiced = validModel && frame.confidence >= config.minConfidence
        let noRecentPeriod = lastClearFrame < 0 || Double(frameIndex - lastClearFrame) * hopMs >= 35
        let modelOnly = period.clarity < 0.5 && modelVoiced && noRecentPeriod
        // Require an actual attack before accepting a weak initial pitch (fan hum, late resonances).
        let canStart = previous >= 0 || modelVoiced
            || (rawAttackFrame >= 0 && attackAgeMs <= 80)
        let audible = canStart && validModel && rawDb > rawFloorDb && levelDb > config.onsetLevelDb
        let voiceModelMatch = modelVoiced
            && frame.confidence >= max(0.65, config.minConfidence)
            && ((period.clarity < 0.5 && noRecentPeriod)
                || (period.midi > 0 && pitchMatch(period.midi, frame.prediction, 75)))
        let note = audible && (clear || modelOnly || voiceModelMatch)
            ? Self.quantizePrediction(clear ? period.midi : frame.prediction) ?? -1 : -1
        // A new attack must not inherit a stable candidate from a fading tail.
        // Keep short dropouts on the legato/repeat path.
        let starting = previous < 0 || (currentNote < 0 && Double(frameIndex - suspendedNoteOffFrame) * hopMs >= 80)
        let allowLongSustain = modelVoiced && frame.confidence >= max(0.75, config.minConfidence)
        let startWindowLimitMs = allowLongSustain ? 100.0 : Self.startWindowMs
        let restart = starting && (riseFrame == frameIndex || Double(pitchStableCount) * hopMs >= startWindowLimitMs)
        if note != lastStableNote || note <= 0 || restart {
            pitchStableCount = 0
            pitchStableStartFrame = frameIndex
            lastStableNote = note
            modelSupportFrame = -1
            lowestPeriodMidi = period.midi
            highestPeriodMidi = period.midi
            clearestPeriodMidi = period.midi
            peakClarity = period.clarity
            steadyPeriodSteps = 0
        } else if starting && clear {
            if period.clarity > peakClarity {
                clearestPeriodMidi = period.midi
                peakClarity = period.clarity
            }
            lowestPeriodMidi = min(lowestPeriodMidi, period.midi)
            highestPeriodMidi = max(highestPeriodMidi, period.midi)
            steadyPeriodSteps = abs(period.midi - previousPeriodMidi) <= 0.05 ? steadyPeriodSteps + 1 : 0
        }
        previousPeriodMidi = period.midi
        let distance = abs(Double(note) - frame.prediction)
        let agrees = distance <= 0.9 || abs(distance - 12) <= 0.9
        // Keep the pitch candidate even before the start gate opens, so a slow
        // attack can backdate to the first agreeing observation.
        let periodNote = clear ? (Self.quantizePrediction(period.midi) ?? -1) : -1
        let periodDistance = abs(Double(periodNote) - frame.prediction)
        let periodAgrees = periodNote > 0 && validModel
            && (periodDistance <= 0.9 || abs(periodDistance - 12) <= 0.9)
        if note > 0, agrees { modelSupportFrame = frameIndex }
        let modelNote = validModel ? (Self.quantizePrediction(frame.prediction) ?? -1) : -1
        // Period clarity often lags a slow attack. Keep the model candidate until
        // the period is clear enough to confirm or reject the same pitch.
        let agreedNote: Int
        if note > 0, agrees {
            agreedNote = note
        } else if periodAgrees {
            agreedNote = periodNote
        } else if !clear, modelNote > 0 {
            agreedNote = modelNote
        } else {
            agreedNote = -1
        }
        if agreedNote > 0 {
            if candidateNote != agreedNote {
                candidateNote = agreedNote
                candidateStartFrame = frameIndex
                candidateStartConfidence = frame.confidence
                candidateLowestMidi = period.midi
                candidateHighestMidi = period.midi
            } else {
                candidateLowestMidi = min(candidateLowestMidi, period.midi)
                candidateHighestMidi = max(candidateHighestMidi, period.midi)
            }
        } else {
            candidateNote = -1
            candidateStartFrame = -1
        }
        pitchStableCount += 1
        // A click can give one or two confident predictions without a period.
        // Retain immediate recovery for isolated observations following gaps.
        let immediate = first && modelOnly && currentNote < 0 && config.allowImmediateFirstFrame
            && frame.confidence >= config.onsetImmediateConfidence
        let strong = agrees && modelVoiced && period.clarity >= 0.9
        let required = strong ? max(2, config.pitchStableFrames - 1) : max(4, config.pitchStableFrames)
        let same = isSamePitchClass(note, previous)
        let repeatActive = isRepeatPitchClassActive(note: previous)
        let repeatHold = currentNote >= 0
            && note > 0
            && note != currentNote
            && !isSamePitchClass(note, currentNote)
            && isRepeatWaitActive(note: currentNote)
            && (shouldTreatRepeatModePitchWobble(quantized: note) || shouldHoldRepeatModeUnexpectedPitch(quantized: note))
        let fastLegatoSwitch = config.fastResponse
            && !same
            && !repeatHold
            && currentNote >= 0
            && frame.confidence >= config.fastLegatoConfidence
            && agrees
            && isExpectedPitchClass(note)
        let fastGuidedRepeat = same && repeatActive && fresh && agrees
        let confirmed = note > 0 && note < 128 && modelSupportFrame >= 0
            && Double(frameIndex - modelSupportFrame) * hopMs <= 20
            && (immediate || fastGuidedRepeat || fastLegatoSwitch || pitchStableCount >= required)
        let riseAgeMs = riseFrame < 0 ? Double.infinity : Double(frameIndex - riseFrame) * hopMs
        let passesGuard = previous < 0 || (same && repeatActive ? pastRepeatGuard : pastGuard)
        let adjacent = previous >= 0
            && currentNote >= 0
            && note > 0
            && abs(note - currentNote) == 1
        if currentNote >= 0 && frame.prediction > 0
            && pitchMatch(frame.prediction, Double(currentNote), Self.adjacentClearCents) {
            clearCurrentFrame = frameIndex
        }
        if !adjacent || pitchMatch(frame.prediction, Double(currentNote), Self.adjacentHoldCents)
            || !pitchMatch(frame.prediction, Double(note), config.centsTolerance) {
            adjacentSettleFrame = -1
        } else if adjacentSettleFrame < 0 {
            adjacentSettleFrame = frameIndex
        }
        let clearCurrentAgeMs = clearCurrentFrame < 0
            ? Double.infinity : Double(frameIndex - clearCurrentFrame) * hopMs
        let recentAttack = rawAttackFrame >= 0 && attackAgeMs <= Self.adjacentAttackMs
        // A new key can land 30 cents sharp of the neighbour. Held singing on the
        // same boundary has not just been clearly on the current note.
        let attackedAdjacentStep = adjacent
            && (recentAttack || riseAgeMs <= Self.adjacentAttackMs)
            && clearCurrentAgeMs <= Self.adjacentClearMs
            && abs(frame.prediction - Double(note)) < abs(frame.prediction - Double(currentNote))
        let periodOnNeighbor = adjacent
            && period.midi > 0
            && pitchMatch(period.midi, Double(note), Self.adjacentPeriodCents)
            && abs(period.midi - Double(currentNote)) * 100 > Self.adjacentPeriodLeaveCents
        if !periodOnNeighbor { adjacentPeriodFrame = -1 }
        else if adjacentPeriodFrame < 0 { adjacentPeriodFrame = frameIndex }
        let periodNeighborReady = adjacentPeriodFrame >= 0
            && Double(frameIndex - adjacentPeriodFrame) * hopMs >= Self.adjacentHoldMs
        let adjacentDrift = adjacent && !attackedAdjacentStep && !periodNeighborReady
            && (adjacentSettleFrame < 0
                || Double(frameIndex - adjacentSettleFrame) * hopMs < Self.adjacentHoldMs)
        // Reject transient semitones and drift on a fading tail without new evidence.
        if confirmed, passesGuard, !repeatHold, !adjacentDrift,
           previous < 0 || rawAttackFrame < 0 || attackAgeMs >= 20 || period.clarity >= 0.9,
           starting || fresh || modelVoiced || rawDb >= noteRawPeakDb - 12 || riseAgeMs <= Self.startWindowMs,
           !starting || immediate || canStartPeriodicNote(
            period, rawDb: rawDb, riseAgeMs: riseAgeMs, modelVoiced: modelVoiced,
            confidence: frame.confidence, agrees: agrees, frameIndex: frameIndex,
            prediction: frame.prediction
           ),
           // Beating can recover slowly to an almost perfectly periodic waveform.
           !same || !slowRecovery || period.clarity < 0.98,
           fresh || (!same && !isRecentlyReleased(quantized: note, frameIndex: frameIndex)) {
            // Never backdate a newly corroborated pitch through a long disagreement.
            let onset = resolveCorroboratedOnsetFrame(frameIndex: frameIndex, same: same, required: required)
            if currentNote >= 0 { emitNoteOff(&events, note: currentNote, frameIndex: frameIndex) }
            emitNoteOn(
                &events, note: note, frameIndex: frameIndex, onsetFrameIndex: onset,
                levelDb: levelDb, attackLevelDb: frame.attackDb, rawLevelDb: rawDb,
                frameConfidence: frame.confidence
            )
            previousConfidence = frame.confidence
            rawAttackFrame = -1
            rawTroughFrame = -1
            minBreakClarity = 1.0
            return
        }

        let fading = rawDb <= rawFloorDb || isBelowRawRelease(rawLevelDb: rawDb) || levelDb < config.releaseLevelDb
        let lost = !modelVoiced && noRecentPeriod
        if fading || lost {
            releaseCount += 1
            if currentNote >= 0, releaseCount >= config.releaseFrames {
                scheduleNoteOff(&events, note: currentNote, frameIndex: frameIndex)
            }
            if currentNote < 0, suspendedNote >= 0, Double(releaseCount) * hopMs >= 80 {
                suspendedNote = -1
                rawAttackFrame = -1
                noteRawPeakDb = -.infinity
            }
        } else {
            releaseCount = 0
            pendingOff = false
        }
        previousConfidence = frame.confidence
    }

    private func canStartPeriodicNote(
        _ period: PitchPeriodicitySnapshot, rawDb: Double, riseAgeMs: Double, modelVoiced: Bool,
        confidence: Double, agrees: Bool, frameIndex: Int, prediction: Double
    ) -> Bool {
        let durationMs = Double(pitchStableCount) * config.frameDurationMs
        let clarity = period.clarity
        // A confident model pitch is more trustworthy than a subharmonic period.
        // While confidence is still climbing, a quiet key may follow the period.
        if confidence >= Self.subharmonicStartConfidence,
           prediction - period.midi >= 11.1, prediction - period.midi <= 12.9 {
            return false
        }
        // A sustained model-only pitch can recover without a new rise.
        if clarity < 0.5 { return durationMs >= (riseAgeMs <= 80 ? 40 : Self.startWindowMs) }
        let spreadCents = (highestPeriodMidi - lowestPeriodMidi) * 100
        let steady = clarity >= 0.95 && spreadCents <= 10
        let centered = pitchMatch(clearestPeriodMidi, Double(lastStableNote), 30)
        // The initial peak may already have decayed when the pitch settles.
        if riseAgeMs <= Self.startWindowMs, risePeakDb >= riseThresholdDb, rawDb >= riseThresholdDb - 4 {
            if steadyBackground {
                if pitchMatch(period.midi, Double(lastStableNote), config.centsTolerance),
                   steady || steadyPeriodSteps >= 2,
                   spreadCents <= config.centsTolerance || (clarity >= 0.95 && steadyPeriodSteps >= 3) { return true }
            } else {
                // Wait two hops past the peak window and reject a swelling vowel
                // or a glide hidden by rounding to the same MIDI note.
                let strongRise = risePeakDb - riseThresholdDb >= Self.backgroundContrastDb
                if riseAgeMs >= 35, rawDb <= risePeakDb + 1, pitchStableCount >= (strongRise ? 3 : 5),
                   steadyPeriodSteps >= 2, centered, pitchMatch(period.midi, Double(lastStableNote), 30),
                   pitchMatch(period.midi, clearestPeriodMidi, 10), !period.upperHarmonicsDominate { return true }
            }
        }
        if hasConsistentPitchEvidence(
            period, rawDb: rawDb, confidence: confidence, agrees: agrees,
            frameIndex: frameIndex, riseAgeMs: riseAgeMs, prediction: prediction
        ) {
            return true
        }
        // Sustained singing / slow attack route (high model confidence with modest vibrato).
        if modelVoiced,
           agrees,
           confidence >= max(0.82, config.minConfidence),
           durationMs >= 75,
           spreadCents <= 45,
           pitchMatch(period.midi, Double(lastStableNote), config.centsTolerance) {
            return true
        }
        // A slow attack or an already sounding key needs independent voicing.
        return modelVoiced && steady && centered && durationMs >= Self.startWindowMs
    }

    /// Pitch agreement can confirm a slow attack before voicing confidence peaks.
    private func hasConsistentPitchEvidence(
        _ period: PitchPeriodicitySnapshot, rawDb: Double, confidence: Double, agrees: Bool,
        frameIndex: Int, riseAgeMs: Double, prediction: Double
    ) -> Bool {
        guard agrees, candidateStartFrame >= 0, candidateNote == lastStableNote else { return false }
        let hopMs = config.frameDurationMs
        if Double(frameIndex - candidateStartFrame) * hopMs < Self.consistentPitchMs { return false }
        if period.clarity < 0.9 || period.midi <= 0 || period.midi >= 127.5 { return false }
        // High-confidence vowels already have the older gates. This path is only
        // for a slow attack whose pitch is clear before voicing confidence peaks.
        if confidence < 0.2 || confidence >= config.minConfidence { return false }
        let spreadCents = (candidateHighestMidi - candidateLowestMidi) * 100
        // Early settling can exceed the cents gate; a glide keeps moving every hop.
        if spreadCents > config.centsTolerance && steadyPeriodSteps < 2 { return false }
        if period.upperHarmonicsDominate && confidence < config.minConfidence { return false }
        if !pitchMatch(period.midi, Double(lastStableNote), config.centsTolerance) { return false }
        // Octave agreement can start a subharmonic. The fast path needs the same pitch.
        if !pitchMatch(period.midi, prediction, config.centsTolerance) { return false }
        // A slow swell keeps rising after the first hop, so the attack stays open
        // while the level remains above the pre-onset background.
        let hopRise = riseFrame >= 0
            && risePeakDb >= riseThresholdDb
            && rawDb >= riseThresholdDb - 6
            && (riseAgeMs <= Self.onsetBackdateMaxMs || rawDb >= risePeakDb - 3)
        let slowAgeMs = slowRiseFrame < 0 ? Double.infinity : Double(frameIndex - slowRiseFrame) * hopMs
        let slowRise = slowRiseFrame >= 0
            && rawDb >= attackFloorDb + config.attackRiseDb - 2
            && (slowAgeMs <= Self.onsetBackdateMaxMs || rawDb >= attackFloorDb + config.attackRiseDb)
        if !hopRise && !slowRise { return false }
        if rawLevelRiseDb(rawDb, windowMs: Self.consistentPitchMs) < Self.consistentRiseDb { return false }
        if hopRise && rawDb < risePeakDb - 8 { return false }
        // 減衰尾の小さな戻りは、直前ピークから十分離れていれば新しい緩やかな発音にしない。
        if !hopRise, lastReleasedRawPeakDb.isFinite,
           rawDb < lastReleasedRawPeakDb - 12,
           confidence < config.minConfidence {
            return false
        }
        let rising = confidence >= candidateStartConfidence + 0.05
            || (confidence + 0.02 >= previousConfidence && confidence > candidateStartConfidence)
        return rising || confidence >= config.minConfidence
    }

    private func rememberRawLevel(_ rawDb: Double) {
        rawLevelRing[rawLevelRingPos] = rawDb
        rawLevelRingPos = (rawLevelRingPos + 1) % Self.rawLevelRingSize
        if rawLevelRingFilled < Self.rawLevelRingSize { rawLevelRingFilled += 1 }
    }

    private func rawLevelRiseDb(_ rawDb: Double, windowMs: Double) -> Double {
        let frames = max(1, Int((windowMs / config.frameDurationMs).rounded()))
        if rawLevelRingFilled <= frames { return -.infinity }
        let index = (rawLevelRingPos - 1 - frames + Self.rawLevelRingSize * 2) % Self.rawLevelRingSize
        return rawDb - rawLevelRing[index]
    }

    private func resolveCorroboratedOnsetFrame(frameIndex: Int, same: Bool, required: Int) -> Int {
        let hopMs = max(1.0, config.frameDurationMs)
        let earliest = frameIndex - Int((Self.onsetBackdateMaxMs / hopMs).rounded())
        let floor = max(lastNoteOnFrame + 1, earliest)
        if same, rawAttackFrame >= 0 {
            return max(rawAttackFrame, floor)
        }
        let candidate = candidateStartFrame >= 0
            ? candidateStartFrame
            : max(pitchStableStartFrame, frameIndex - required + 1)
        let hopRise = riseFrame
        let slowRise = slowRiseFrame
        let climb = attackRiseStartFrame
        // Fast hop rises keep the existing onset. Slow climbs backdate to the
        // first lift above the floor, still no earlier than the pitch candidate.
        let rise = climb >= 0 && slowRise >= 0 && hopRise < 0
            ? climb
            : hopRise >= 0 && slowRise >= 0
                ? max(hopRise, slowRise)
                : hopRise >= 0 ? hopRise : slowRise >= 0 ? slowRise : candidate
        return max(candidate, rise, floor)
    }

    private func shouldStartNoteOn(
        expectedAssist: Bool,
        periodicExpectedAssist: Bool,
        confidence: Double,
        quantized: Int
    ) -> Bool {
        if expectedAssist {
            return legatoHitCount(quantized) >= 2
        }
        if periodicExpectedAssist {
            return pitchStableCount >= 3
        }
        return shouldEmitNoteOn(
            pitchStableCount: pitchStableCount,
            confidence: confidence,
            allowImmediate: true
        )
    }

    private func shouldEmitNoteOn(
        pitchStableCount: Int,
        confidence: Double,
        allowImmediate: Bool
    ) -> Bool {
        if pitchStableCount >= config.pitchStableFrames { return true }
        if allowImmediate,
           config.allowImmediateFirstFrame,
           pitchStableCount == 1,
           confidence >= config.onsetImmediateConfidence { return true }
        return false
    }

    private func isOctaveRelatedJump(quantized: Int) -> Bool {
        guard currentNote >= 0 else { return false }
        let diff = abs(quantized - currentNote)
        return diff == 12 || diff == 24
    }

    private func shouldCommitPitchChange(
        quantized: Int,
        levelDb: Double,
        attackLevelDb: Double,
        confidence: Double,
        octaveRelated: Bool
    ) -> Bool {
        if octaveRelated {
            if isSamePitchClass(quantized, currentNote),
               isRepeatPitchClassActive(note: currentNote) {
                if processingFrameIndex - lastNoteOnFrame < repeatRetriggerGuardFrames() {
                    return false
                }
                return hasRepeatModeAttack(
                    attackLevelDb: attackLevelDb,
                    requirePeakRecovery: quantized == currentNote,
                    frameConfidence: confidence
                )
            }
            if expectedPitchMidis.contains(quantized) {
                if recentLevelRise(levelDb: levelDb) >= config.attackRiseDb { return true }
                return legatoHitCount(quantized) >= 2
            }
        }
        return shouldEmitLegatoSwitch(quantized: quantized, confidence: confidence)
    }

    /// 高速反応かつ超高確信は 1 フレーム。それ以外は直近 3 フレーム中 2 ヒット。
    private func shouldEmitLegatoSwitch(quantized: Int, confidence: Double) -> Bool {
        if expectedPitchMask != 0, !isExpectedPitchClass(quantized) {
            return pitchStableCount >= max(2, config.pitchStableFrames)
        }
        if !isOctaveRelatedJump(quantized: quantized),
           config.fastResponse,
           confidence >= config.fastLegatoConfidence { return true }
        return legatoHitCount(quantized) >= 2
    }

    private func isExpectedAssist(quantized: Int?, confidence: Double, levelDb: Double) -> Bool {
        guard expectedPitchMask != 0, let quantized, quantized >= 0 else { return false }
        guard levelDb > config.onsetLevelDb else { return false }
        guard confidence >= config.expectedAssistConfidence else { return false }
        let pitchClass = ((quantized % 12) + 12) % 12
        return (expectedPitchMask & (1 << pitchClass)) != 0
    }

    private func pushLegatoHit(_ note: Int) {
        legatoHitNotes[legatoHitIndex] = note
        legatoHitIndex = (legatoHitIndex + 1) % 3
    }

    private func legatoHitCount(_ note: Int) -> Int {
        var count = 0
        if legatoHitNotes[0] == note { count += 1 }
        if legatoHitNotes[1] == note { count += 1 }
        if legatoHitNotes[2] == note { count += 1 }
        return count
    }

    var pitchStableDurationMs: Double {
        Double(config.pitchStableFrames) * config.frameDurationMs
    }

    private func isLikelyOctaveJump(
        quantized: Int,
        levelDb: Double,
        attackLevelDb: Double,
        confidence: Double
    ) -> Bool {
        guard currentNote >= 0 else { return false }
        let diff = abs(quantized - currentNote)
        guard diff == 12 || diff == 24 else { return false }

        let rise = recentLevelRise(levelDb: levelDb)
        if isSamePitchClass(quantized, currentNote),
           isRepeatPitchClassActive(note: currentNote) {
            if processingFrameIndex - lastNoteOnFrame < repeatRetriggerGuardFrames() {
                return true
            }
            if quantized > currentNote, !expectedPitchMidis.contains(quantized) {
                return true
            }
            return !hasRepeatModeAttack(attackLevelDb: attackLevelDb, requirePeakRecovery: false, frameConfidence: confidence)
        }

        if expectedPitchMidis.contains(quantized) {
            if rise >= config.attackRiseDb { return false }
            if shouldEmitLegatoSwitch(quantized: quantized, confidence: confidence) { return false }
            return true
        }

        return rise < config.attackRiseDb
    }

    private func resumeSuspendedNote(
        note: Int,
        frameIndex: Int,
        restoreExpectedAtOnset: Bool = true
    ) {
        currentNote = note
        noteOnFrame = frameIndex
        releaseCount = 0
        pendingOff = false
        suspendedNote = -1
        unvoicedAfterOffFrames = 0
        if restoreExpectedAtOnset {
            currentNoteExpectedAtOnset = suspendedNoteExpectedAtOnset
            suspendedNoteExpectedAtOnset = false
        } else {
            currentNoteExpectedAtOnset = false
        }
    }

    private func allowsRepeatRetrigger(confidenceVoiced: Bool, expectedAssist: Bool) -> Bool {
        confidenceVoiced || expectedAssist
    }

    private func volumeToDb(_ volume: Double) -> Double {
        10 * log10(max(volume, 1e-12))
    }

    private func pitchMatch(_ a: Double, _ b: Double, _ centsTolerance: Double) -> Bool {
        abs(a - b) * 100 <= centsTolerance
    }

    private func emitNoteOn(
        _ events: inout [PitchInputEvent],
        note: Int,
        frameIndex: Int,
        onsetFrameIndex: Int,
        levelDb: Double? = nil,
        attackLevelDb: Double? = nil,
        preserveAttackPeakReference: Bool = false,
        rawLevelDb: Double? = nil,
        frameConfidence: Double? = nil
    ) {
        let prevPeakAttackDb = notePeakAttackDb
        let pitchClass = ((note % 12) + 12) % 12
        currentNoteExpectedAtOnset = expectedPitchMask != 0
            && (expectedPitchMask & (1 << pitchClass)) != 0
        currentNote = note
        noteOnFrame = frameIndex
        lastNoteOnFrame = frameIndex
        lastNoteOnsetFrame = onsetFrameIndex
        releaseCount = 0
        pendingOff = false
        recentLevels.removeAll(keepingCapacity: true)
        suspendedNote = -1
        suspendedNoteOffFrame = -1
        unvoicedAfterOffFrames = 0
        resetRepeatPeakState()
        if let frameConfidence, frameConfidence.isFinite, frameConfidence > 0 {
            notePeakConfidence = frameConfidence
        }
        if let levelDb, levelDb.isFinite {
            notePeakDb = levelDb
            noteTroughDb = levelDb
        }
        if let attackLevelDb, attackLevelDb.isFinite {
            if preserveAttackPeakReference, prevPeakAttackDb.isFinite {
                let floor = prevPeakAttackDb - config.repeatPeakRecoveryMaxDropDb
                notePeakAttackDb = max(attackLevelDb, floor)
            } else {
                notePeakAttackDb = attackLevelDb
            }
            noteTroughAttackDb = attackLevelDb
        }
        if let rawLevelDb, rawLevelDb.isFinite {
            noteRawPeakDb = rawLevelDb
        } else {
            noteRawPeakDb = -.infinity
        }
        periodicDipSeen = false
        events.append(.noteOn(note: note, frameIndex: frameIndex, onsetFrameIndex: onsetFrameIndex))
    }

    private func isBelowRawRelease(rawLevelDb: Double?) -> Bool {
        guard let rawLevelDb, rawLevelDb.isFinite, noteRawPeakDb.isFinite else { return false }
        return rawLevelDb < noteRawPeakDb - config.releaseRawDropDb
    }

    private func repeatRetriggerGuardFrames() -> Int {
        let frameMs = max(1, config.frameDurationMs)
        return max(config.retriggerGuardFrames, Int((config.repeatRetriggerGuardMs / frameMs).rounded()))
    }

    private func legatoReturnGuardFrames() -> Int {
        let frameMs = max(1, config.frameDurationMs)
        guard config.legatoReturnGuardMs > 0 else { return 0 }
        return Int((config.legatoReturnGuardMs / frameMs).rounded())
    }

    private func pushRecentRelease(note: Int, frameIndex: Int, expectedAtOnset: Bool) {
        recentReleasedNotes[0] = recentReleasedNotes[1]
        recentReleasedNotes[1] = recentReleasedNotes[2]
        recentReleasedNotes[2] = note
        recentReleasedFrames[0] = recentReleasedFrames[1]
        recentReleasedFrames[1] = recentReleasedFrames[2]
        recentReleasedFrames[2] = frameIndex
        recentReleasedExpectedAtOnset[0] = recentReleasedExpectedAtOnset[1]
        recentReleasedExpectedAtOnset[1] = recentReleasedExpectedAtOnset[2]
        recentReleasedExpectedAtOnset[2] = expectedAtOnset
    }

    private func isExpectedPitchClass(_ note: Int) -> Bool {
        guard note >= 0, expectedPitchMask != 0 else { return false }
        let pitchClass = ((note % 12) + 12) % 12
        return (expectedPitchMask & (1 << pitchClass)) != 0
    }

    private func isRecentlyReleased(quantized: Int, frameIndex: Int) -> Bool {
        let guardFrames = legatoReturnGuardFrames()
        guard guardFrames > 0 else { return false }
        for index in 0..<recentReleasedNotes.count {
            let releasedNote = recentReleasedNotes[index]
            let releasedFrame = recentReleasedFrames[index]
            guard releasedNote == quantized, releasedFrame >= 0 else { continue }
            guard frameIndex - releasedFrame < guardFrames else { continue }
            if !recentReleasedExpectedAtOnset[index], isExpectedPitchClass(quantized) {
                continue
            }
            return true
        }
        return false
    }

    private func shouldSuppressLegatoReturnToRecentNote(quantized: Int, frameIndex: Int) -> Bool {
        guard currentNote >= 0 else { return false }
        return isRecentlyReleased(quantized: quantized, frameIndex: frameIndex)
    }

    private func isExpectedReturnNote(_ quantized: Int) -> Bool {
        guard expectedPitchMask != 0, quantized >= 0 else { return false }
        return expectedPitchMidis.isEmpty
            ? isExpectedPitchClass(quantized)
            : expectedPitchMidis.contains(quantized)
    }

    /// 譜面が求める折り返しは、残響ではなく新しい打鍵があるときだけ通す。
    private func allowsGuidedReturnAttack(
        quantized: Int,
        frame: PitchFrame,
        attackLevelDb: Double
    ) -> Bool {
        guard isExpectedReturnNote(quantized) else { return false }
        let transientRiseDb = frame.transientRiseDb ?? 0
        if transientRiseDb.isFinite, transientRiseDb >= Self.transientBreakRiseDb {
            return true
        }
        if hasRecentGuidedPeriodBreak() {
            return true
        }
        return recentAttackRiseWithinLookback(
            attackLevelDb: attackLevelDb,
            lookbackFrames: repeatAttackLookbackFrames()
        ) >= Self.guidedRepeatRiseDb
    }

    private func isSamePitchClass(_ a: Int, _ b: Int) -> Bool {
        guard a >= 0, b >= 0 else { return false }
        return ((a % 12) + 12) % 12 == ((b % 12) + 12) % 12
    }

    private func isRepeatPitchClassActive(note: Int) -> Bool {
        guard note >= 0 else { return false }
        let pitchClass = ((note % 12) + 12) % 12
        let mask = repeatPitchClassMask | (expectedPitchMidis.isEmpty ? 0 : expectedPitchMask)
        guard mask != 0 else { return false }
        return (mask & (1 << pitchClass)) != 0
    }

    /// 休符・お手本音後の誤ブロックを防ぐため、期待音あり時は期待音由来のみ同音待ちとする。
    private func isSuspendedRepeatWaitActive() -> Bool {
        isRepeatPitchClassActive(note: suspendedNote)
            && (expectedPitchMask == 0 || suspendedNoteExpectedAtOnset)
    }

    /// 受理済み同音待ちまたは repeat マスクのみでホールド・半音揺れ抑制を有効化。
    private func isRepeatWaitActive(note: Int) -> Bool {
        guard isRepeatPitchClassActive(note: note) else { return false }
        let pitchClass = ((note % 12) + 12) % 12
        if (repeatPitchClassMask & (1 << pitchClass)) != 0 {
            return true
        }
        return currentNoteExpectedAtOnset
    }

    /// 同音待ち中に期待実音以外へ逸れた誤検出はレガート切替しない。
    private func shouldHoldRepeatModeUnexpectedPitch(quantized: Int) -> Bool {
        guard currentNote >= 0, isRepeatWaitActive(note: currentNote) else { return false }
        if shouldTreatRepeatModePitchWobble(quantized: quantized) { return false }
        if isOctaveRelatedJump(quantized: quantized) { return false }
        if expectedPitchMidis.contains(quantized) { return false }
        if expectedPitchMask != 0 {
            let pitchClass = ((quantized % 12) + 12) % 12
            if (expectedPitchMask & (1 << pitchClass)) != 0 { return false }
        }
        return true
    }

    /// 同音連打待ち中の半音以内揺れは再発音にしない（音量リトリガのみ）。
    private func shouldTreatRepeatModePitchWobble(quantized: Int) -> Bool {
        guard currentNote >= 0, isRepeatPitchClassActive(note: currentNote) else { return false }
        if quantized == currentNote { return true }
        if isSamePitchClass(quantized, currentNote) {
            if isOctaveRelatedJump(quantized: quantized) {
                if quantized > currentNote, !expectedPitchMidis.contains(quantized) {
                    return true
                }
                return false
            }
            return true
        }
        guard isRepeatWaitActive(note: currentNote) else { return false }
        let nextPc = ((quantized % 12) + 12) % 12
        if expectedPitchMask != 0, (expectedPitchMask & (1 << nextPc)) != 0 { return false }
        return abs(quantized - currentNote) == 1
    }

    private func updateRepeatPeakAndDip(levelDb: Double, attackLevelDb: Double, frameIndex: Int) {
        if levelDb > notePeakDb {
            notePeakDb = levelDb
        }
        if attackLevelDb > notePeakAttackDb {
            notePeakAttackDb = attackLevelDb
        }
        updateRepeatTroughOnly(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
    }

    private func updateRepeatTroughOnly(levelDb: Double, attackLevelDb: Double, frameIndex: Int) {
        let dipDb = notePeakAttackDb - attackLevelDb
        if dipDb >= Self.vocalRepeatDipDb {
            vocalDippedFromPeak = true
        }
        if dipDb >= min(config.repeatDipDb, Self.guidedRepeatDipDb) {
            guidedDippedFromPeak = true
        }
        if dipDb >= config.repeatDipDb {
            dippedFromPeak = true
        }
        if dippedFromPeak || guidedDippedFromPeak || vocalDippedFromPeak, attackLevelDb <= noteTroughAttackDb {
            noteTroughAttackDb = attackLevelDb
            noteTroughAttackFrame = frameIndex
        }
    }

    private func repeatAttackLookbackFrames() -> Int {
        let frameMs = max(1, config.frameDurationMs)
        return max(
            config.retriggerLookbackFrames,
            Int((config.repeatAttackWindowMs / frameMs).rounded())
        )
    }

    private func guidedBreakAttackLookbackFrames() -> Int {
        max(
            repeatAttackLookbackFrames(),
            Int((Self.guidedRepeatBreakAttackWindowMs / max(1.0, config.frameDurationMs)).rounded())
        )
    }

    private func hasRepeatModeAttack(
        attackLevelDb: Double,
        requirePeakRecovery: Bool = false,
        frameConfidence: Double = 0.0
    ) -> Bool {
        let periodBreak = hasRecentGuidedPeriodBreak()
        let vocalBreak = hasRecentGuidedVoicingBreak(frameConfidence: frameConfidence)
        // 周期情報がある同音待ちでは、音量だけの揺れを再発音にしない。
        if guidedPeriodicitySeen, !periodBreak, !vocalBreak { return false }
        let hasDip = vocalBreak
            ? vocalDippedFromPeak
            : periodBreak
                ? guidedDippedFromPeak
                : dippedFromPeak
        guard hasDip else { return false }
        let riseDb = vocalBreak
            ? Self.vocalRepeatRiseDb
            : periodBreak
                ? Self.guidedRepeatRiseDb
                : config.repeatRiseDb
        let peakDropDb = vocalBreak
            ? Self.vocalRepeatPeakRecoveryMaxDropDb
            : periodBreak
                ? Self.guidedRepeatPeakRecoveryMaxDropDb
                : config.repeatPeakRecoveryMaxDropDb
        guard attackLevelDb - noteTroughAttackDb >= riseDb else { return false }
        if requirePeakRecovery,
           notePeakAttackDb.isFinite,
           attackLevelDb < notePeakAttackDb - peakDropDb {
            return false
        }
        let lookbackFrames = (periodBreak || vocalBreak)
            ? guidedBreakAttackLookbackFrames()
            : repeatAttackLookbackFrames()
        return recentAttackRiseWithinLookback(
            attackLevelDb: attackLevelDb,
            lookbackFrames: lookbackFrames
        ) >= riseDb
    }

    private func recentLookbackStart(_ frames: Int) -> Int {
        let earliest = processingFrameIndex - frames + 1
        var start = 0
        while start < recentLevels.count, recentLevels[start].frame < earliest { start += 1 }
        return start
    }

    private func recentAttackRiseWithinLookback(attackLevelDb: Double, lookbackFrames: Int) -> Double {
        let start = recentLookbackStart(lookbackFrames)
        var minRecent = attackLevelDb
        if start < recentAttackDbRing.count {
            for index in start..<recentAttackDbRing.count {
                minRecent = min(minRecent, recentAttackDbRing[index])
            }
        }
        return attackLevelDb - minRecent
    }

    private func emitNoteOff(_ events: inout [PitchInputEvent], note: Int, frameIndex: Int) {
        guard currentNote == note else { return }
        suspendedNoteExpectedAtOnset = currentNoteExpectedAtOnset
        suspendedNote = note
        suspendedNoteOffFrame = frameIndex
        lastReleasedRawPeakDb = noteRawPeakDb
        unvoicedAfterOffFrames = 0
        currentNote = -1
        noteOnFrame = -1
        releaseCount = 0
        pendingOff = false
        pushRecentRelease(note: note, frameIndex: frameIndex, expectedAtOnset: currentNoteExpectedAtOnset)
        events.append(.noteOff(note: note, frameIndex: frameIndex))
    }

    private func scheduleNoteOff(_ events: inout [PitchInputEvent], note: Int, frameIndex: Int) {
        let noteDuration = frameIndex - noteOnFrame
        if noteDuration < config.minNoteFrames {
            pendingOff = true
            pendingOffFrame = frameIndex
            return
        }
        emitNoteOff(&events, note: note, frameIndex: frameIndex)
    }

    private func flushPendingOff(_ events: inout [PitchInputEvent], frameIndex: Int) {
        guard pendingOff, currentNote >= 0 else { return }
        let noteDuration = frameIndex - noteOnFrame
        if noteDuration >= config.minNoteFrames {
            emitNoteOff(&events, note: currentNote, frameIndex: frameIndex)
        }
    }

    private func recordLevels(levelDb: Double, attackLevelDb: Double, frameIndex: Int) {
        recentLevels.append((levelDb, frameIndex))
        recentAttackDbRing.append(attackLevelDb)
        let maxRing = max(
            config.retriggerLookbackFrames,
            config.retriggerGuardFrames,
            repeatRetriggerGuardFrames(),
            repeatAttackLookbackFrames(),
            guidedBreakAttackLookbackFrames()
        )
        if recentLevels.count > maxRing {
            recentLevels.removeFirst()
        }
        if recentAttackDbRing.count > maxRing {
            recentAttackDbRing.removeFirst()
        }
    }

    private func recentTrough() -> (db: Double, frame: Int)? {
        let start = recentLookbackStart(config.retriggerLookbackFrames)
        guard start < recentLevels.count else { return nil }
        var trough = recentLevels[start]
        for index in start..<recentLevels.count where recentLevels[index].db <= trough.db {
            trough = recentLevels[index]
        }
        return trough
    }

    private func recentLevelRise(levelDb: Double) -> Double {
        guard let trough = recentTrough() else { return 0 }
        return max(0, levelDb - trough.db)
    }

    private func resolveRepeatModeOnsetFrameIndex(frameIndex: Int) -> Int {
        let lookbackStart = frameIndex - repeatAttackLookbackFrames()
        var onsetFrameIndex = max(lastNoteOnFrame + 1, lookbackStart)
        let troughFrame = noteTroughAttackFrame >= 0 ? noteTroughAttackFrame : noteTroughFrame
        if troughFrame >= 0 {
            onsetFrameIndex = max(onsetFrameIndex, troughFrame + 1)
        }
        return onsetFrameIndex
    }

    /// 一時的な半音揺れでは候補だけを維持する。確定には PESTO の同音復帰も必要。
    private func isMklPitchWobble(predicted: Int?, reference: Int, period: PestoPeriodicity?) -> Bool {
        guard let predicted, abs(predicted - reference) == 1, let period else { return false }
        return Self.quantizePrediction(period.midi) == reference
            && (lastStableNote != predicted || pitchStableCount < 2)
            && !isExpectedPitchClass(predicted)
    }

    /// 同音待ちで音高と包絡が独立に裏付ける場合だけ、通常の連打ガードを短縮する。
    private func mklRepeatOnset(frame: PitchFrame, frameIndex: Int, attackLevelDb: Double) -> Int? {
        let age = frame.mklOnsetAgeMs
        guard config.frameDurationMs == 5, config.instrumentFamily != .sustained,
              frameIndex - lastNoteOnFrame >= 10, age >= 10, age <= 40,
              frame.attackMidi == currentNote, frame.attackDb?.isFinite == true,
              frame.confidence >= config.minConfidence,
              Self.quantizePrediction(frame.prediction) == currentNote,
              let period = frame.periodicity, period.clarity >= 0.85,
              Self.quantizePrediction(period.midi) == currentNote else { return nil }
        let onset = frameIndex - Int((age / 5).rounded())
        guard mklSnappedFrames & (1 << (frameIndex - onset)) == 0 else { return nil }
        let dip = notePeakAttackDb - noteTroughAttackDb
        let minRise = dip >= 8 && period.clarity >= 0.9 && frame.confidence >= 0.85 ? 1.5 : 2.5
        guard onset > mklBlockedFrame, onset > lastNoteOnFrame, onset - lastNoteOnsetFrame >= 6,
              dip >= 3,
              notePeakAttackDb - attackLevelDb <= 15,
              recentAttackRiseWithinLookback(attackLevelDb: attackLevelDb, lookbackFrames: 7) >= minRise
        else { return nil }
        return onset
    }

    private func tryRetrigger(
        _ events: inout [PitchInputEvent],
        levelDb: Double,
        attackLevelDb: Double,
        frameIndex: Int,
        frame: PitchFrame
    ) {
        guard currentNote >= 0 else { return }
        if frameIndex - lastNoteOnFrame < config.retriggerGuardFrames {
            if !isRepeatPitchClassActive(note: currentNote) {
                recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
            }
            return
        }

        if isRepeatWaitActive(note: currentNote) {
            let mklOnset = mklRepeatOnset(frame: frame, frameIndex: frameIndex, attackLevelDb: attackLevelDb)
            if mklOnset == nil, frameIndex - lastNoteOnFrame < repeatRetriggerGuardFrames() {
                recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
                return
            }
            if mklOnset != nil || hasRepeatModeAttack(attackLevelDb: attackLevelDb, requirePeakRecovery: true, frameConfidence: frame.confidence) {
                let note = currentNote
                let onsetFrameIndex = mklOnset ?? resolveRepeatModeOnsetFrameIndex(frameIndex: frameIndex)
                emitNoteOff(&events, note: note, frameIndex: frameIndex)
                emitNoteOn(
                    &events,
                    note: note,
                    frameIndex: frameIndex,
                    onsetFrameIndex: onsetFrameIndex,
                    levelDb: levelDb,
                    attackLevelDb: attackLevelDb,
                    preserveAttackPeakReference: true,
                    rawLevelDb: mklOnset == nil ? nil : frame.rawLevelDb,
                    frameConfidence: frame.confidence
                )
            }
            return
        }

        recordLevels(levelDb: levelDb, attackLevelDb: attackLevelDb, frameIndex: frameIndex)
        if guidedPeriodicitySeen, !hasRecentGuidedPeriodBreak() {
            return
        }
        if let trough = recentTrough(), levelDb - trough.db >= config.attackRiseDb {
            let note = currentNote
            let onsetFrameIndex = max(lastNoteOnFrame + 1, min(frameIndex, trough.frame + 1))
            emitNoteOff(&events, note: note, frameIndex: frameIndex)
            emitNoteOn(
                &events,
                note: note,
                frameIndex: frameIndex,
                onsetFrameIndex: onsetFrameIndex,
                levelDb: levelDb,
                attackLevelDb: attackLevelDb,
                frameConfidence: frame.confidence
            )
        }
    }
}

enum PitchOnsetSensitivity {
    enum Scale: Sendable {
        case ui5
        case mono10
    }

    private static func minConfidence(for level: Double) -> Double {
        if level >= 12 { return 0.24 }
        if level == 11 { return 0.26 }
        if level == 10 { return 0.28 }
        if level == 9 { return 0.30 }
        if level >= 5 { return 0.5 - (level - 5) * 0.03 }
        return 0.5 + (5 - level) * 0.0375
    }

    static let maxMonoLevel = 12

    /// UI 1..5 -> 旧10段階レベル 2/4/6/8/12（Web の UI5_TO_MONO_LEVEL と同一）。
    static let ui5ToMonoLevel: [Double] = [2, 4, 6, 8, 12]

    static func monoLevel(forUI ui: Int) -> Double {
        ui5ToMonoLevel[max(1, min(5, ui)) - 1]
    }

    static func scaleConfig(
        sensitivity: Int, scale: Scale = .ui5, base: PitchOnsetTrackerConfig = PitchOnsetTrackerConfig()
    ) -> PitchOnsetTrackerConfig {
        let level: Double
        switch scale {
        case .ui5:
            // UI 1..5 -> 旧10段階レベル 2/4/6/8/12（Web の monoLevelForUiSensitivity と同一）。
            level = monoLevel(forUI: sensitivity)
        case .mono10:
            // 旧10段階 + 高感度拡張 11/12（Web の MONO_SENSITIVITY_MAX と同一）。
            level = Double(max(1, min(maxMonoLevel, sensitivity)))
        }
        let deltaDb = (5 - level) * 1.7
        var config = base
        config.onsetLevelDb += deltaDb
        config.releaseLevelDb += deltaDb
        config.minConfidence = minConfidence(for: level)
        config.expectedAssistConfidence = min(base.expectedAssistConfidence, config.minConfidence)
        return config
    }
}
