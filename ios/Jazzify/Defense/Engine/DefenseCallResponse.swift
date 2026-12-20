import Foundation

struct DefenseCallResponseConfig: Equatable, Sendable {
    let audioLoopBars: Int
    let callBars: Int
    let responseBars: Int
    let cycleBars: Int
}

enum DefenseCallResponsePhase: Equatable, Sendable {
    case call
    case response
    case transitionWait
}

enum DefenseEnemyBehavior: Equatable, Sendable {
    case approach
    case dance
    case pause
}

enum DefenseCallResponseCue: Equatable, Sendable {
    case listen
    case play
}

struct DefenseCallResponsePendingSwitch: Equatable, Sendable {
    let targetPhraseIndex: Int
    var switchAtHostSec: Double?
    var audioSwitched: Bool
}

struct DefenseCallResponseSnapshot: Equatable, Sendable {
    let enabled: Bool
    let phase: DefenseCallResponsePhase
    let judgeActive: Bool
    let enemyBehavior: DefenseEnemyBehavior
    let cue: DefenseCallResponseCue?
    let barIndexInLoop: Int
    let loopIndex: Int
    let danceBeatPhase: Double
}

struct DefenseCallResponsePresentation: Equatable, Sendable {
    let cue: DefenseCallResponseCue
    let listeningMeasure: Int?
    /// 1-based count-up beat (`1...beatsPerBar`) during the final Listen bar.
    let listenBeat: Int?
}

enum DefenseCallResponse {
    static let leadSec = 0.03

    private static let disabledSnapshot = DefenseCallResponseSnapshot(
        enabled: false,
        phase: .response,
        judgeActive: true,
        enemyBehavior: .approach,
        cue: nil,
        barIndexInLoop: 0,
        loopIndex: 0,
        danceBeatPhase: 0
    )

    static func config(for stage: DefenseStageDefinition) -> DefenseCallResponseConfig? {
        guard let callBars = stage.callResponseBars,
              let audioLoopBars = stage.audioLoopBars,
              callBars >= 1,
              audioLoopBars >= 1
        else { return nil }

        let responseBars = stage.callResponseResponseBars ?? callBars
        let cycleBars = callBars + responseBars

        if stage.callResponseResponseBars == nil {
            guard audioLoopBars >= callBars * 2,
                  audioLoopBars % (callBars * 2) == 0
            else { return nil }
        } else {
            guard audioLoopBars >= cycleBars,
                  audioLoopBars % cycleBars == 0
            else { return nil }
        }

        return DefenseCallResponseConfig(
            audioLoopBars: audioLoopBars,
            callBars: callBars,
            responseBars: responseBars,
            cycleBars: cycleBars
        )
    }

    static func beginPendingSwitch(
        targetPhraseIndex: Int,
        switchAtHostSec: Double?,
        audioSwitched: Bool = false
    ) -> DefenseCallResponsePendingSwitch {
        DefenseCallResponsePendingSwitch(
            targetPhraseIndex: targetPhraseIndex,
            switchAtHostSec: switchAtHostSec,
            audioSwitched: audioSwitched
        )
    }

    static func schedulePendingSwitch(
        _ pending: DefenseCallResponsePendingSwitch?,
        targetPhraseIndex: Int,
        switchAtHostSec: Double
    ) -> DefenseCallResponsePendingSwitch? {
        guard var current = pending, current.targetPhraseIndex == targetPhraseIndex else {
            return pending
        }
        current.switchAtHostSec = switchAtHostSec
        return current
    }

    static func markAudioSwitched(
        _ pending: DefenseCallResponsePendingSwitch?,
        switchedPhraseIndex: Int,
        fallbackSwitchAtHostSec: Double? = nil
    ) -> DefenseCallResponsePendingSwitch? {
        guard var current = pending, current.targetPhraseIndex == switchedPhraseIndex else {
            return pending
        }
        current.audioSwitched = true
        if current.switchAtHostSec == nil, let fallbackSwitchAtHostSec, fallbackSwitchAtHostSec > 0 {
            current.switchAtHostSec = fallbackSwitchAtHostSec
        }
        return current
    }

    static func shouldCommitPendingSwitch(
        _ pending: DefenseCallResponsePendingSwitch?,
        outputTime: Double
    ) -> Bool {
        guard let pending,
              pending.audioSwitched,
              let switchAtHostSec = pending.switchAtHostSec
        else { return false }
        return outputTime >= switchAtHostSec
    }

    static func resolve(
        config: DefenseCallResponseConfig?,
        elapsedFromPhraseStartSec: Double,
        barSec: Double,
        beatsPerBar: Int,
        transitionWaitUntilElapsedSec: Double?,
        forceTransitionWait: Bool = false
    ) -> DefenseCallResponseSnapshot {
        guard let config else { return disabledSnapshot }

        let safeBarSec = max(1e-6, barSec)

        let isWithinWaitUntil = transitionWaitUntilElapsedSec.map { elapsedFromPhraseStartSec < $0 } ?? false
        if forceTransitionWait || isWithinWaitUntil {
            let tWait = max(0, elapsedFromPhraseStartSec)
            let barIndex = Int(floor(tWait / safeBarSec))
            return DefenseCallResponseSnapshot(
                enabled: true,
                phase: .transitionWait,
                judgeActive: false,
                enemyBehavior: .pause,
                cue: nil,
                barIndexInLoop: barIndex % config.audioLoopBars,
                loopIndex: barIndex / config.audioLoopBars,
                danceBeatPhase: 0
            )
        }

        if elapsedFromPhraseStartSec < 0 {
            return DefenseCallResponseSnapshot(
                enabled: true,
                phase: .call,
                judgeActive: false,
                enemyBehavior: .dance,
                cue: .listen,
                barIndexInLoop: 0,
                loopIndex: 0,
                danceBeatPhase: 0
            )
        }

        let t = max(0, elapsedFromPhraseStartSec)
        let barIndex = Int(floor(t / safeBarSec))
        let barIndexInLoop = barIndex % config.audioLoopBars
        let loopIndex = barIndex / config.audioLoopBars
        let posInCycle = barIndex % config.cycleBars
        let isCall = posInCycle < config.callBars
        let phase: DefenseCallResponsePhase = isCall ? .call : .response
        let enemyBehavior: DefenseEnemyBehavior = isCall ? .dance : .approach
        let cue: DefenseCallResponseCue? = isCall ? .listen : .play

        var judgeActive = false
        if !isCall {
            judgeActive = true
        } else if posInCycle == config.callBars - 1,
                  Double(barIndex + 1) * safeBarSec - t <= leadSec + 1e-9 {
            judgeActive = true
        }

        let danceBeatPhase = (t / safeBarSec) * Double(max(1, beatsPerBar))

        return DefenseCallResponseSnapshot(
            enabled: true,
            phase: phase,
            judgeActive: judgeActive,
            enemyBehavior: enemyBehavior,
            cue: cue,
            barIndexInLoop: barIndexInLoop,
            loopIndex: loopIndex,
            danceBeatPhase: danceBeatPhase
        )
    }

    /// Presentation uses transport time only; the judge's early entry window remains unchanged.
    static func presentation(
        snapshot: DefenseCallResponseSnapshot,
        config: DefenseCallResponseConfig,
        audibleElapsedSec: Double?,
        barSec: Double,
        beatsPerBar: Int
    ) -> DefenseCallResponsePresentation? {
        guard let cue = snapshot.cue else { return nil }
        guard snapshot.phase == .call, let elapsed = audibleElapsedSec,
              elapsed.isFinite, elapsed >= 0, barSec.isFinite, barSec > 0,
              config.cycleBars > 0 else {
            return .init(cue: cue, listeningMeasure: nil, listenBeat: nil)
        }
        let measure = snapshot.barIndexInLoop % config.cycleBars + 1
        let listenBeat: Int?
        if measure == config.callBars {
            let meter = max(1, beatsPerBar)
            let absoluteBar = floor(elapsed / barSec)
            let barElapsedSec = max(0, elapsed - absoluteBar * barSec)
            let beatIndex = Int(floor((barElapsedSec / barSec) * Double(meter) + 1e-9))
            listenBeat = min(meter, max(1, beatIndex + 1))
        } else {
            listenBeat = nil
        }
        return .init(cue: cue, listeningMeasure: measure, listenBeat: listenBeat)
    }

    static func transitionEndBarIndex(elapsedFromPhraseStartSec: Double, barSec: Double) -> Int {
        let safeBarSec = max(1e-6, barSec)
        return Int(floor(max(0, elapsedFromPhraseStartSec) / safeBarSec)) + 1
    }
}