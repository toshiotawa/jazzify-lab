import Foundation

struct DefenseSwitchPlan: Equatable {
    let switchAt: Double
    let immediate: Bool
    let cutAt: Double
}

enum DefenseTransport {
    static func barSeconds(bpm: Double, beatsPerBar: Int) -> Double {
        let safeBpm = max(1.0, bpm)
        let safeBeats = max(1, beatsPerBar)
        return (60.0 / safeBpm) * Double(safeBeats)
    }

    static func beatSeconds(bpm: Double, playbackRatio: Double = 1) -> Double {
        let safeBpm = max(1.0, bpm)
        let safeRatio = max(0.0001, playbackRatio)
        return 60.0 / safeBpm / safeRatio
    }

    static func barSecondsFromLoop(loopStartSec: Double, loopEndSec: Double, barCount: Int) -> Double {
        let duration = max(1e-6, loopEndSec - loopStartSec)
        return duration / Double(max(1, barCount))
    }

    /// Keep the current bar-phase when tempo changes, so the next bar head
    /// stays musically aligned instead of being recomputed from t=0.
    static func rebaseTransportStart(
        now: Double,
        transportStart: Double,
        oldBarSec: Double,
        newBarSec: Double
    ) -> Double {
        guard oldBarSec > 0, newBarSec > 0 else { return now }
        let elapsed = max(0, now - transportStart)
        let barIndex = floor(elapsed / oldBarSec)
        let phase = elapsed - barIndex * oldBarSec
        let fraction = phase / oldBarSec
        return now - fraction * newBarSec
    }

    private static let scheduleMinQuantumSec = 0.001

    static func planSwitch(
        now: Double,
        transportStart: Double,
        cutIntervalSec: Double,
        beatSec: Double
    ) -> DefenseSwitchPlan {
        guard cutIntervalSec > 0 else {
            return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: now)
        }

        let safeBeat = max(1e-9, beatSec)
        let epsilon = 1e-9
        let elapsed = max(0, now - transportStart)
        let cutIndex = Int(floor(elapsed / cutIntervalSec + epsilon))
        let recentCutAt = transportStart + Double(cutIndex) * cutIntervalSec
        let upcomingCutAt = recentCutAt + cutIntervalSec

        if now >= recentCutAt - epsilon {
            let overshoot = now - recentCutAt
            if overshoot <= safeBeat + epsilon {
                return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: recentCutAt)
            }
        }

        if now < upcomingCutAt - epsilon {
            let remaining = upcomingCutAt - now
            if remaining < scheduleMinQuantumSec {
                return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: upcomingCutAt)
            }
            return DefenseSwitchPlan(switchAt: upcomingCutAt, immediate: false, cutAt: upcomingCutAt)
        }

        return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: upcomingCutAt)
    }

    static func nextSwitchTime(
        now: Double,
        transportStart: Double,
        barSec: Double,
        deadlineSec: Double,
        beatSec: Double? = nil
    ) -> Double {
        _ = deadlineSec
        let resolvedBeatSec = beatSec ?? (barSec / 4.0)
        return planSwitch(
            now: now,
            transportStart: transportStart,
            cutIntervalSec: barSec,
            beatSec: resolvedBeatSec
        ).switchAt
    }

    /// Always schedules at the next bar line (no immediate switch within one beat).
    static func planNextBarSwitch(
        now: Double,
        transportStart: Double,
        barSec: Double,
        minLeadSec: Double = 0
    ) -> Double {
        guard barSec > 0 else { return now + scheduleMinQuantumSec }
        let elapsed = max(0, now - transportStart)
        let barIndex = floor(elapsed / barSec + 1e-9)
        var switchAt = transportStart + (barIndex + 1) * barSec
        if minLeadSec > 0, switchAt - now < minLeadSec {
            switchAt += barSec
        }
        return switchAt
    }

    struct CallResponsePhraseSwitchSample: Equatable {
        let playerSample: Int64
        let immediate: Bool
    }

    /// Phrase advance must not be scheduled inside the next cycle's call.
    /// Missing the response boundary by the scheduling lead used to replay the
    /// same phrase's call, then start the next phrase's call when that call ended.
    static func planCallResponsePhraseSwitch(
        now: Double,
        transportStart: Double,
        barSec: Double,
        cycleBars: Int,
        callBars: Int,
        minLeadSec: Double = 0
    ) -> DefenseSwitchPlan {
        guard barSec > 0, cycleBars >= 1, callBars >= 1 else {
            let switchAt = planNextBarSwitch(
                now: now,
                transportStart: transportStart,
                barSec: barSec,
                minLeadSec: minLeadSec
            )
            return DefenseSwitchPlan(switchAt: switchAt, immediate: false, cutAt: switchAt)
        }

        let elapsed = max(0, now - transportStart)
        let cycleSec = barSec * Double(cycleBars)
        let callSec = barSec * Double(callBars)
        let posInCycle = elapsed.truncatingRemainder(dividingBy: cycleSec)
        let wrappedIntoCall = posInCycle < callSec && elapsed >= callSec - 1e-9
        if wrappedIntoCall {
            return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: now)
        }

        let callRestartAt = now + (cycleSec - posInCycle)
        let barSwitchAt = planNextBarSwitch(
            now: now,
            transportStart: transportStart,
            barSec: barSec,
            minLeadSec: minLeadSec
        )
        if barSwitchAt <= callRestartAt + 1e-6 {
            return DefenseSwitchPlan(switchAt: barSwitchAt, immediate: false, cutAt: barSwitchAt)
        }
        if callRestartAt - now >= minLeadSec {
            return DefenseSwitchPlan(switchAt: callRestartAt, immediate: false, cutAt: callRestartAt)
        }
        return DefenseSwitchPlan(switchAt: now, immediate: true, cutAt: now)
    }

    static func callResponsePhraseSwitchPlayerSample(
        currentPlayerSample: Int64,
        startOffsetFrames: Int64,
        barFrames: Int64,
        cycleBars: Int,
        callBars: Int,
        minLeadFrames: Int64
    ) -> CallResponsePhraseSwitchSample {
        guard barFrames > 0, cycleBars >= 1, callBars >= 1 else {
            let sample = nextBarTargetPlayerSample(
                currentPlayerSample: currentPlayerSample,
                startOffsetFrames: startOffsetFrames,
                barFrames: barFrames,
                minLeadFrames: minLeadFrames
            )
            return CallResponsePhraseSwitchSample(playerSample: sample, immediate: false)
        }

        let safeCurrent = max(Int64(0), currentPlayerSample)
        let timeline = startOffsetFrames + safeCurrent
        let cycleFrames = barFrames * Int64(cycleBars)
        let callFrames = barFrames * Int64(callBars)
        let pos = timeline % cycleFrames
        let wrappedIntoCall = pos < callFrames && timeline >= callFrames
        if wrappedIntoCall {
            return CallResponsePhraseSwitchSample(playerSample: safeCurrent, immediate: true)
        }

        let untilCall = cycleFrames - pos
        let callRestartSample = safeCurrent + untilCall
        let barTarget = nextBarTargetPlayerSample(
            currentPlayerSample: safeCurrent,
            startOffsetFrames: startOffsetFrames,
            barFrames: barFrames,
            minLeadFrames: minLeadFrames
        )
        if barTarget <= callRestartSample {
            return CallResponsePhraseSwitchSample(playerSample: barTarget, immediate: false)
        }
        if untilCall >= max(Int64(0), minLeadFrames) {
            return CallResponsePhraseSwitchSample(playerSample: callRestartSample, immediate: false)
        }
        return CallResponsePhraseSwitchSample(playerSample: safeCurrent, immediate: true)
    }

    static func barSamples(sampleRate: Double, bpm: Double, beatsPerBar: Int) -> Int64 {
        let safeBpm = max(1.0, bpm)
        let safeBeats = max(1, beatsPerBar)
        let barSeconds = (60.0 / safeBpm) * Double(safeBeats)
        return Int64((barSeconds * sampleRate).rounded())
    }

    static func nextSwitchSample(
        transportSample: Int64,
        barSamples: Int64,
        deadlineSamples: Int64
    ) -> Int64 {
        guard barSamples > 0 else { return transportSample }
        let barIndex = transportSample / barSamples
        var switchAt = (barIndex + 1) * barSamples
        if switchAt - transportSample < deadlineSamples {
            switchAt += barSamples
        }
        return switchAt
    }

    static func deadlineSamples(sampleRate: Double, renderQuantum: Int = 512) -> Int64 {
        Int64((0.05 * sampleRate).rounded()) + Int64(renderQuantum * 2)
    }

    /// Next bar boundary on the player sample timeline (includes `startOffsetFrames` and optional lead).
    static func nextBarTargetPlayerSample(
        currentPlayerSample: Int64,
        startOffsetFrames: Int64,
        barFrames: Int64,
        minLeadFrames: Int64 = 0
    ) -> Int64 {
        guard barFrames > 0 else { return max(0, currentPlayerSample) }
        let safeCurrent = max(0, currentPlayerSample)
        let floorTotal = startOffsetFrames + safeCurrent + minLeadFrames
        let nextBarIndex = floor(Double(floorTotal) / Double(barFrames)) + 1
        let targetTotal = Int64((nextBarIndex * Double(barFrames)).rounded())
        return targetTotal - startOffsetFrames
    }

    /// Audible elapsed time since transport start (matches Listen/Play bar math).
    static func elapsedFromTransport(
        hostNow: Double,
        presentationLatency: Double,
        transportStart: Double
    ) -> Double {
        guard transportStart > 0 else { return 0 }
        return max(0, hostNow - presentationLatency - transportStart)
    }

    /// Transport origin so audible elapsed stays `pausedElapsedSec` when playback resumes at `resumeAt`.
    static func transportStartForResume(resumeAt: Double, pausedElapsedSec: Double) -> Double {
        resumeAt - pausedElapsedSec
    }

    /// Shift absolute host-time deadlines by how long playback was paused.
    static func shiftHostDeadline(deadline: Double, pauseDeltaHostSec: Double) -> Double {
        deadline + pauseDeltaHostSec
    }

    static func barIndex(elapsedFromTransportSec: Double, barSec: Double) -> Int {
        let safeBarSec = max(1e-6, barSec)
        return Int(floor(max(0, elapsedFromTransportSec) / safeBarSec))
    }

    /// Audible phrase position from `AVAudioPlayerNode.playerTime` (loop timeline includes `startOffsetSec`).
    static func elapsedFromPlayerSample(
        sampleTime: Int64,
        sampleRate: Double,
        playbackRate: Double,
        startOffsetSec: Double,
        hostDeltaSec: Double,
        presentationLatency: Double
    ) -> Double {
        if sampleTime < 0 {
            return max(0, startOffsetSec)
        }
        let safeRate = max(0.1, playbackRate)
        let safeSampleRate = max(1.0, sampleRate)
        let renderedSec = Double(sampleTime) / (safeSampleRate * safeRate)
        let delta = max(-0.1, min(0.1, hostDeltaSec))
        return max(0, startOffsetSec + renderedSec + delta - max(0, presentationLatency))
    }

    /// Reconstruct transport origin from audible elapsed at `hostNow` (bar-head scheduling).
    static func transportStartFromAudibleElapsed(hostNow: Double, audibleElapsedSec: Double) -> Double {
        hostNow - max(0, audibleElapsedSec)
    }
}
