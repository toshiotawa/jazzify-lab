import Foundation

/// OSMD 譜面バトルで、フレーズ出力確認前の音声失敗をゲームオーバーにしないための判定。
enum EarTrainingOsmdAudioStartRecovery {
    static let maxAutoRetries = 1

    static func shouldTreatAsPrePlaybackFailure(gameState: EarTrainingGameState) -> Bool {
        gameState == .countIn
    }

    static func canAutoRetry(autoRetryCount: Int) -> Bool {
        autoRetryCount < maxAutoRetries
    }

    static func shouldUseExtendedOutputConfirmationTimeout(hasConfirmedOsmdOutputOnce: Bool) -> Bool {
        !hasConfirmedOsmdOutputOnce
    }
}

/// OSMD 初回出力確認のタイムアウト判定（単体テスト可能）。
enum EarTrainingOsmdOutputStartDiagnostics {
    static let coldStartConfirmationTimeoutSec = 2.0
    static let confirmedConfirmationTimeoutSec = 1.0
    static let pipelineReadyMaxWaitSec = 0.5

    static func outputConfirmationTimeoutSec(hasConfirmedOsmdOutputOnce: Bool) -> Double {
        hasConfirmedOsmdOutputOnce
            ? confirmedConfirmationTimeoutSec
            : coldStartConfirmationTimeoutSec
    }

    /// 出力のレンダー開始がまだ確認できていないとき、失敗とみなすか。
    static func shouldFailOutputConfirmation(
        engineIsRunning: Bool,
        nowSec: Double,
        scheduledSec: Double,
        timeoutSec: Double,
        hasAudibleStart: Bool
    ) -> Bool {
        if hasAudibleStart {
            return false
        }
        if !engineIsRunning {
            return true
        }
        return nowSec - scheduledSec >= timeoutSec
    }
}