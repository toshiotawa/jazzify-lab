import Foundation

enum AnalyticsTracker {
    private static let session = URLSession.shared

    static func trackFirstOpenIfNeeded() {
        guard AnalyticsClientID.consumeFirstOpenIfNeeded() else { return }
        sendGa4Event(name: "first_open", params: ["platform": "ios"])
    }

    static func trackAppleAdsAttribution(_ payload: AppleAdsAttributionPayload) {
        var params: [String: Any] = [
            "attribution": payload.attribution,
            "platform": "ios",
        ]
        if let campaignId = payload.campaignId { params["campaign_id"] = campaignId }
        if let adGroupId = payload.adGroupId { params["ad_group_id"] = adGroupId }
        if let keywordId = payload.keywordId { params["keyword_id"] = keywordId }
        if let adId = payload.adId { params["ad_id"] = adId }
        if let conversionType = payload.conversionType { params["conversion_type"] = conversionType }
        if let claimType = payload.claimType { params["claim_type"] = claimType }
        if let country = payload.countryOrRegion { params["country"] = country }
        sendGa4Event(name: "apple_ads_attribution", params: params)
    }

    static func trackSignUpClick() {
        sendGa4Event(name: "sign_up_click", params: ["method": "email_otp", "platform": "ios"])
    }

    static func trackSignUp() {
        sendGa4Event(name: "sign_up", params: ["method": "email_otp", "platform": "ios"])
    }

    static func trackTutorialBegin(userId: UUID, tutorialName: String) {
        sendGa4Event(name: "tutorial_begin", params: [
            "tutorial_name": tutorialName,
            "platform": "ios",
        ])
        recordMilestone(userId: userId, milestone: "first_play")
    }

    static func trackTutorialComplete(userId: UUID, tutorialName: String) {
        sendGa4Event(name: "tutorial_complete", params: [
            "tutorial_name": tutorialName,
            "platform": "ios",
        ])
        recordMilestone(userId: userId, milestone: "first_success")
    }

    static func trackPaywallView(userId: UUID, source: String) {
        sendGa4Event(name: "paywall_view", params: [
            "source": source,
            "platform": "ios",
        ])
        recordMilestone(userId: userId, milestone: "free_tier_wall_view", source: source)
    }

    static func trackPaywallDismiss(source: String) {
        sendGa4Event(name: "paywall_dismiss", params: [
            "source": source,
            "platform": "ios",
        ])
    }

    static func trackBeginCheckout(userId: UUID, source: String) {
        sendGa4Event(name: "begin_checkout", params: [
            "source": source,
            "platform": "ios",
        ])
        recordMilestone(userId: userId, milestone: "checkout_click", source: source)
    }

    static func trackPurchase(
        userId: UUID,
        transactionId: String,
        value: Double,
        currency: String
    ) {
        sendGa4Event(name: "purchase", params: [
            "transaction_id": transactionId,
            "value": value,
            "currency": currency,
            "platform": "ios",
        ])
        recordMilestone(userId: userId, milestone: "paid")
    }

    @MainActor
    static func trackAssignmentStart(
        userId: UUID,
        lessonId: UUID,
        lessonSongId: UUID,
        isPractice: Bool
    ) {
        let inputSnapshot = AssignmentInputSnapshot.current()
        sendGa4Event(name: "assignment_start", params: [
            "lesson_id": lessonId.uuidString,
            "lesson_song_id": lessonSongId.uuidString,
            "platform": "ios",
            "is_practice": isPractice,
            "input_method": inputSnapshot.inputMethod,
            "midi_api_available": inputSnapshot.midiApiAvailable,
            "midi_device_count": inputSnapshot.midiDeviceCount,
            "midi_connected": inputSnapshot.midiConnected,
        ])
        Task {
            try? await SupabaseService.shared.recordAssignmentStart(
                userId: userId,
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                isPractice: isPractice,
                inputSnapshot: inputSnapshot
            )
        }
    }

    static func trackSoftLandingOfferViewed(
        userId: UUID,
        courseId: UUID,
        entry: String,
        sequenceIndex: Int
    ) {
        sendGa4Event(name: "soft_landing_offer_viewed", params: softLandingOfferParams(
            courseId: courseId,
            entry: entry,
            sequenceIndex: sequenceIndex
        ))
    }

    static func trackSoftLandingOfferAccepted(
        userId: UUID,
        courseId: UUID,
        entry: String,
        sequenceIndex: Int
    ) {
        sendGa4Event(name: "soft_landing_offer_accepted", params: softLandingOfferParams(
            courseId: courseId,
            entry: entry,
            sequenceIndex: sequenceIndex
        ))
    }

    static func trackSoftLandingOfferDismissed(
        userId: UUID,
        courseId: UUID,
        entry: String,
        sequenceIndex: Int
    ) {
        sendGa4Event(name: "soft_landing_offer_dismissed", params: softLandingOfferParams(
            courseId: courseId,
            entry: entry,
            sequenceIndex: sequenceIndex
        ))
    }

    private static func softLandingOfferParams(
        courseId: UUID,
        entry: String,
        sequenceIndex: Int
    ) -> [String: Any] {
        [
            "course_id": courseId.uuidString,
            "entry": entry,
            "sequence_index": sequenceIndex,
            "platform": "ios",
        ]
    }

    private static func sendGa4Event(name: String, params: [String: Any] = [:]) {
        let url = Config.iosAnalyticsEventURL
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        var payload: [String: Any] = [
            "client_id": AnalyticsClientID.current(),
            "event_name": name,
        ]
        if !params.isEmpty {
            payload["params"] = params
        }

        guard let body = try? JSONSerialization.data(withJSONObject: payload) else {
            return
        }
        request.httpBody = body

        Task {
            _ = try? await session.data(for: request)
        }
    }

    private static func recordMilestone(userId: UUID, milestone: String, source: String? = nil) {
        Task {
            try? await SupabaseService.shared.recordUserMilestone(
                userId: userId,
                milestone: milestone,
                source: source
            )
        }
    }
}
