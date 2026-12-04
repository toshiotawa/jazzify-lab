import Foundation

enum CoachingAccess {
    static let activeEntitlementStates: Set<String> = [
        "active",
        "payment_issue_with_access",
        "cancelled_but_active_until_end",
    ]

    static func isJapanCountry(_ country: String?) -> Bool {
        let normalized = country?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() ?? ""
        return normalized == "JP" || normalized == "JPN" || normalized == "JAPAN"
    }

    /// コーチングへの遷移。`admins_only` のあいだは管理者だけ。
    static func canShowCoachingMenu(isAdmin: Bool, audience: String?) -> Bool {
        if isAdmin { return true }
        return audience == "subscribers"
    }

    /// 起動時モーダル。DB の enabled が true で、コーチングを開けるときだけ出す。
    static func shouldShowLaunchModal(enabled: Bool, canOpenCoaching: Bool, alreadyShown: Bool) -> Bool {
        enabled && canOpenCoaching && !alreadyShown
    }

    static func canAccessCoaching(
        isAdmin: Bool,
        rank: MembershipRank?,
        entitlementState: String?
    ) -> Bool {
        if isAdmin { return true }
        if rank == .coaching { return true }
        guard let entitlementState else { return false }
        return activeEntitlementStates.contains(entitlementState)
    }

    static func canViewCoachingCourses(
        isAdmin: Bool,
        country: String?,
        rank: MembershipRank?,
        entitlementState: String?
    ) -> Bool {
        _ = country
        return canAccessCoaching(isAdmin: isAdmin, rank: rank, entitlementState: entitlementState)
    }

    static func shouldShowForceClear(coachingOnly: Bool, alreadyCompleted: Bool) -> Bool {
        coachingOnly && !alreadyCompleted
    }
}

enum CoachingLaunchModalPreferences {
    private static let lastShownAtKey = "coachingLaunchModalLastShownAt"
    private static let cooldownSeconds: TimeInterval = 3 * 60 * 60

    static func alreadyShown(now: Date = Date()) -> Bool {
        guard let lastShownAt = UserDefaults.standard.object(forKey: lastShownAtKey) as? TimeInterval else {
            return false
        }
        return now.timeIntervalSince(Date(timeIntervalSince1970: lastShownAt)) < cooldownSeconds
    }

    static func markShown(now: Date = Date()) {
        UserDefaults.standard.set(now.timeIntervalSince1970, forKey: lastShownAtKey)
    }
}

struct CoachingEntitlementLookup: Equatable {
    let failed: Bool
    let entitlementState: String?
}
