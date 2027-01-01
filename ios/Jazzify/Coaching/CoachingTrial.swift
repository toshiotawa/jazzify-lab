import Foundation

enum CoachingTodayCardKind: Equatable {
    case subscribed
    case trialBefore
    case trialDone
    case archive
    case open
}

struct CoachingTodayCardPresentation: Equatable {
    let kind: CoachingTodayCardKind
    let showIntro: Bool
}

enum CoachingTrial {
    static let pendingStamp = "pending"

    static func isEligible(
        isAdmin: Bool,
        rank: MembershipRank?,
        entitlementState: String?,
        archive: Bool
    ) -> Bool {
        if archive { return false }
        return !CoachingAccess.canAccessCoaching(
            isAdmin: isAdmin,
            rank: rank,
            entitlementState: entitlementState
        )
    }

    static func shouldShowIntroSlides(
        eligible: Bool,
        isPremium: Bool,
        introSeenAt: String?
    ) -> Bool {
        eligible && !isPremium && introSeenAt == nil
    }

    static func shouldAutoOpenInput(
        startImmediately: Bool,
        alreadyApplied: Bool,
        completed: Bool
    ) -> Bool {
        startImmediately && !alreadyApplied && !completed
    }

    static func todayCardKind(
        canOpenCoaching: Bool,
        archive: Bool,
        completedAt: String?
    ) -> CoachingTodayCardKind {
        if canOpenCoaching { return .subscribed }
        if archive { return .archive }
        if completedAt != nil { return .trialDone }
        return .trialBefore
    }

    static func todayCardPresentation(
        entitlementFailed: Bool,
        canOpenCoaching: Bool,
        archiveLoaded: Bool,
        archive: Bool,
        progressLoaded: Bool,
        completedAt: String?,
        introSeenAt: String?,
        isAdmin: Bool,
        rank: MembershipRank?,
        entitlementState: String?,
        isPremium: Bool
    ) -> CoachingTodayCardPresentation {
        if entitlementFailed {
            return CoachingTodayCardPresentation(kind: .open, showIntro: false)
        }
        if canOpenCoaching {
            return CoachingTodayCardPresentation(kind: .subscribed, showIntro: false)
        }
        if !archiveLoaded || !progressLoaded {
            return CoachingTodayCardPresentation(
                kind: completedAt != nil ? .trialDone : .open,
                showIntro: false
            )
        }
        return CoachingTodayCardPresentation(
            kind: todayCardKind(
                canOpenCoaching: false,
                archive: archive,
                completedAt: completedAt
            ),
            showIntro: shouldShowIntroSlides(
                eligible: isEligible(
                    isAdmin: isAdmin,
                    rank: rank,
                    entitlementState: entitlementState,
                    archive: archive
                ),
                isPremium: isPremium,
                introSeenAt: introSeenAt
            )
        )
    }

    static func mergeProgress(
        _ progress: CoachingTrialProgress,
        pendingIntroSeen: Bool,
        pendingCompleted: Bool,
        pendingIosIntroSeen: Bool = false
    ) -> CoachingTrialProgress {
        CoachingTrialProgress(
            introSeenAt: progress.introSeenAt ?? ((pendingIntroSeen || pendingCompleted) ? pendingStamp : nil),
            completedAt: progress.completedAt ?? (pendingCompleted ? pendingStamp : nil),
            iosIntroSeenAt: progress.iosIntroSeenAt ?? (pendingIosIntroSeen ? pendingStamp : nil)
        )
    }

    static func loadProgress(userId: UUID) async -> (progress: CoachingTrialProgress, loaded: Bool) {
        var loaded = false
        var progress = CoachingTrialProgress.empty
        do {
            progress = try await SupabaseService.shared.fetchCoachingTrialProgress(userId: userId)
            loaded = true
        } catch {
            progress = .empty
        }

        let pending = CoachingTrialPendingStore.pending(userId: userId)
        if pending.completed && progress.completedAt == nil {
            do {
                progress = try await persistEvent(userId: userId, event: .completed)
                loaded = true
            } catch {
                /* keep the local pending stamp */
            }
        } else if pending.introSeen && progress.introSeenAt == nil {
            do {
                progress = try await persistEvent(userId: userId, event: .introSeen)
                loaded = true
            } catch {
                /* keep the local pending stamp */
            }
        }
        let afterWebPending = CoachingTrialPendingStore.pending(userId: userId)
        if afterWebPending.iosIntroSeen && progress.iosIntroSeenAt == nil {
            do {
                progress = try await persistEvent(userId: userId, event: .iosIntroSeen)
                loaded = true
            } catch {
                /* keep the local pending stamp */
            }
        }

        let remaining = CoachingTrialPendingStore.pending(userId: userId)
        return (
            mergeProgress(
                progress,
                pendingIntroSeen: remaining.introSeen,
                pendingCompleted: remaining.completed,
                pendingIosIntroSeen: remaining.iosIntroSeen
            ),
            loaded
        )
    }

    static func persistEvent(userId: UUID, event: CoachingTrialEvent) async throws -> CoachingTrialProgress {
        do {
            let progress = try await SupabaseService.shared.recordCoachingTrialEvent(event)
            CoachingTrialPendingStore.clear(userId: userId, event: event)
            if event == .completed {
                CoachingTrialPendingStore.clear(userId: userId, event: .introSeen)
            }
            return progress
        } catch {
            CoachingTrialPendingStore.remember(userId: userId, event: event)
            throw error
        }
    }
}

enum CoachingTrialPendingStore {
    private static func key(userId: UUID, event: CoachingTrialEvent) -> String {
        "coaching_trial_pending_\(event.rawValue)_\(userId.uuidString)"
    }

    static func remember(userId: UUID, event: CoachingTrialEvent, defaults: UserDefaults = .standard) {
        defaults.set(true, forKey: key(userId: userId, event: event))
        if event == .completed {
            defaults.set(true, forKey: key(userId: userId, event: .introSeen))
        }
    }

    static func clear(userId: UUID, event: CoachingTrialEvent, defaults: UserDefaults = .standard) {
        defaults.removeObject(forKey: key(userId: userId, event: event))
    }

    static func pending(
        userId: UUID,
        defaults: UserDefaults = .standard
    ) -> (introSeen: Bool, completed: Bool, iosIntroSeen: Bool) {
        (
            defaults.bool(forKey: key(userId: userId, event: .introSeen)),
            defaults.bool(forKey: key(userId: userId, event: .completed)),
            defaults.bool(forKey: key(userId: userId, event: .iosIntroSeen))
        )
    }
}

/// 未ログイン（ゲスト）の体験レッスン完了をローカルに保持する。ログイン時は会員の保留イベントへ引き継ぐ。
enum CoachingTrialGuestStore {
    private static let completedKey = "coaching_trial_guest_completed_v1"

    static func isCompleted(defaults: UserDefaults = .standard) -> Bool {
        defaults.bool(forKey: completedKey)
    }

    static func markCompleted(defaults: UserDefaults = .standard) {
        defaults.set(true, forKey: completedKey)
    }

    static func clear(defaults: UserDefaults = .standard) {
        defaults.removeObject(forKey: completedKey)
    }

    static func migrateGuestCompletionToPendingIfNeeded(userId: UUID, defaults: UserDefaults = .standard) {
        guard isCompleted(defaults: defaults) else { return }
        CoachingTrialPendingStore.remember(userId: userId, event: .completed, defaults: defaults)
        clear(defaults: defaults)
    }
}

struct CoachingTrialProgress: Codable, Equatable, Sendable {
    let introSeenAt: String?
    let completedAt: String?
    let iosIntroSeenAt: String?

    enum CodingKeys: String, CodingKey {
        case introSeenAt = "intro_seen_at"
        case completedAt = "completed_at"
        case iosIntroSeenAt = "ios_intro_seen_at"
    }

    static let empty = CoachingTrialProgress(introSeenAt: nil, completedAt: nil, iosIntroSeenAt: nil)

    init(introSeenAt: String?, completedAt: String?, iosIntroSeenAt: String? = nil) {
        self.introSeenAt = introSeenAt
        self.completedAt = completedAt
        self.iosIntroSeenAt = iosIntroSeenAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        introSeenAt = try container.decodeIfPresent(String.self, forKey: .introSeenAt)
        completedAt = try container.decodeIfPresent(String.self, forKey: .completedAt)
        iosIntroSeenAt = try container.decodeIfPresent(String.self, forKey: .iosIntroSeenAt)
    }
}

enum CoachingTrialEvent: String, Sendable {
    case introSeen = "intro_seen"
    case completed
    case iosIntroSeen = "ios_intro_seen"
}
