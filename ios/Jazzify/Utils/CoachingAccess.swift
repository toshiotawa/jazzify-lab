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

    static func canViewCoachingCourses(
        isAdmin: Bool,
        country: String?,
        rank: MembershipRank?,
        entitlementState: String?
    ) -> Bool {
        if isAdmin { return true }
        guard isJapanCountry(country) else { return false }
        if rank == .coaching { return true }
        guard let entitlementState else { return false }
        return activeEntitlementStates.contains(entitlementState)
    }

    static func shouldShowForceClear(coachingOnly: Bool, alreadyCompleted: Bool) -> Bool {
        coachingOnly && !alreadyCompleted
    }
}

struct CoachingEntitlementLookup: Equatable {
    let failed: Bool
    let entitlementState: String?
}
