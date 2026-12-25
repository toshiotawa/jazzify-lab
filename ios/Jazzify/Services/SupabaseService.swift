import Foundation
import os
import Supabase

enum PlayLaunchTiming {
    private static let poster = OSSignposter(subsystem: "jp.jazzify.app", category: "PlayLaunch")
    private static let lock = NSLock()
    private static var intervals: [String: OSSignpostIntervalState] = [:]

    static func begin(_ name: StaticString) {
        let state = poster.beginInterval(name)
        lock.lock()
        intervals[key(name)] = state
        lock.unlock()
    }

    static func end(_ name: StaticString) {
        lock.lock()
        let state = intervals.removeValue(forKey: key(name))
        lock.unlock()
        guard let state else { return }
        poster.endInterval(name, state)
    }

    private static func key(_ name: StaticString) -> String {
        String(decoding: UnsafeBufferPointer(start: name.utf8Start, count: name.utf8CodeUnitCount), as: UTF8.self)
    }
}

final class SupabaseService: Sendable {
    static let shared = SupabaseService()

    let client: SupabaseClient
    private let defenseLaunchCache = DefenseLaunchCache()
    private let survivalLaunchCache = SurvivalLaunchCache()

    private final class DefenseLaunchCache: @unchecked Sendable {
        var stages: [String: DefenseStageDefinition] = [:]
        var difficulties: [String: DefenseDifficultyDefinition] = [:]
        let lock = NSLock()
    }

    private final class SurvivalLaunchCache: @unchecked Sendable {
        var phrases: [String: SurvivalPhraseDefinition] = [:]
        var configs: [String: SurvivalStageConfig] = [:]
        let lock = NSLock()
    }

    private init() {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
        client = SupabaseClient(
            supabaseURL: Config.supabaseURL,
            supabaseKey: Config.supabaseAnonKey,
            options: .init(
                auth: .init(
                    flowType: .pkce,
                    emitLocalSessionAsInitialSession: true
                ),
                global: .init(headers: ["X-Client-Info": "jazzify-ios/\(version)"])
            )
        )
    }

    // MARK: - Auth

    func sendOTP(email: String, shouldCreateUser: Bool) async throws {
        try await client.auth.signInWithOTP(
            email: email,
            shouldCreateUser: shouldCreateUser
        )
    }

    func verifyOTP(email: String, token: String) async throws {
        try await client.auth.verifyOTP(
            email: email,
            token: token,
            type: .email
        )
    }

    func signInWithPassword(email: String, password: String) async throws {
        try await client.auth.signIn(
            email: email,
            password: password
        )
    }

    func signOut() async throws {
        try await client.auth.signOut()
    }

    func currentUserId() async throws -> UUID {
        #if DEBUG
        if QAHarness.isActive {
            return QAHarness.dummyUserId
        }
        #endif
        let session = try await client.auth.session
        return session.user.id
    }

    func accessToken() async throws -> String {
        let session = try await client.auth.session
        return session.accessToken
    }

    // MARK: - Profile

    func fetchProfile(userId: UUID) async throws -> Profile {
        let response: Profile = try await client
            .from("profiles")
            .select()
            .eq("id", value: userId.uuidString)
            .single()
            .execute()
            .value
        return response
    }

    func fetchProfileIfExists(userId: UUID) async throws -> Profile? {
        let response: [Profile] = try await client
            .from("profiles")
            .select()
            .eq("id", value: userId.uuidString)
            .limit(1)
            .execute()
            .value
        return response.first
    }

    func createProfile(
        userId: UUID,
        email: String,
        nickname: String,
        locale: AppLocale,
        marketingEmailOptIn: Bool,
        marketingEmailOptInText: String?,
        instrument: String
    ) async throws {
        struct NewProfile: Encodable {
            let id: UUID
            let email: String
            let nickname: String
            let rank: String = "free"
            let xp: Int = 0
            let level: Int = 1
            let preferred_locale: String
            let is_admin: Bool = false
            let signup_platform: String = "ios"
            let signup_device_category: String
            let signup_os: String
            let country: String?
            let ga_client_id: String
            let marketing_email_opt_in: Bool
            let marketing_email_opt_in_at: String?
            let marketing_email_opt_in_source: String?
            let marketing_email_opt_in_text: String?
            let instrument: String
            let notation_instrument: String
            let first_touch_utm_source: String?
            let first_touch_utm_medium: String?
            let first_touch_utm_campaign: String?
            let first_touch_referrer: String?
            let first_touch_landing_path: String?
            let first_touch_captured_at: String?
        }

        let device = SignupMetadata.resolveSignupDeviceContext()
        let capturedAt = ISO8601DateFormatter().string(from: Date())
        try await client
            .from("profiles")
            .insert(NewProfile(
                id: userId,
                email: email,
                nickname: nickname,
                preferred_locale: locale.rawValue,
                signup_device_category: device.category,
                signup_os: device.os,
                country: SignupMetadata.resolveSignupCountry(),
                ga_client_id: AnalyticsClientID.current(),
                marketing_email_opt_in: marketingEmailOptIn,
                marketing_email_opt_in_at: marketingEmailOptIn ? capturedAt : nil,
                marketing_email_opt_in_source: marketingEmailOptIn ? MarketingEmailOptIn.source : nil,
                marketing_email_opt_in_text: marketingEmailOptIn ? marketingEmailOptInText : nil,
                instrument: instrument,
                notation_instrument: instrument,
                first_touch_utm_source: "app_store",
                first_touch_utm_medium: "organic",
                first_touch_utm_campaign: nil,
                first_touch_referrer: nil,
                first_touch_landing_path: "ios://signup",
                first_touch_captured_at: capturedAt
            ))
            .execute()
    }

    /// 既存ユーザーがトップ画面のバナーからメルマガを購読するときの更新。
    /// Web の `MarketingOptInBanner` と同じ列・同じ証跡を書く。
    func enableMarketingEmailOptIn(userId: UUID, consentText: String) async throws {
        struct OptInUpdate: Encodable {
            let marketing_email_opt_in: Bool
            let marketing_email_opt_in_at: String
            let marketing_email_opt_in_source: String
            let marketing_email_opt_in_text: String
        }

        try await client
            .from("profiles")
            .update(OptInUpdate(
                marketing_email_opt_in: true,
                marketing_email_opt_in_at: ISO8601DateFormatter().string(from: Date()),
                marketing_email_opt_in_source: MarketingEmailOptIn.bannerSource,
                marketing_email_opt_in_text: consentText
            ))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    /// 登録直後メール（day0・PDF配布）送信をfire-and-forgetで依頼。
    /// 失敗しても marketingDripCron が1時間以内に day0 を拾うためベストエフォートでよい。
    func sendMarketingWelcomeEmail() async {
        guard let token = try? await accessToken() else { return }

        var request = URLRequest(url: Config.sendMarketingWelcomeURL)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        _ = try? await URLSession.shared.data(for: request)
    }

    func recordUserMilestone(userId: UUID, milestone: String, source: String? = nil) async throws {
        // p_source は nil でも明示 null で送る（encodeIfPresent だとキー欠落し PostgREST オーバーロード衝突しうる）
        struct MilestoneParams: Encodable {
            let p_user_id: UUID
            let p_milestone: String
            let p_source: String?

            enum CodingKeys: String, CodingKey {
                case p_user_id
                case p_milestone
                case p_source
            }

            func encode(to encoder: Encoder) throws {
                var container = encoder.container(keyedBy: CodingKeys.self)
                try container.encode(p_user_id, forKey: .p_user_id)
                try container.encode(p_milestone, forKey: .p_milestone)
                try container.encode(p_source, forKey: .p_source)
            }
        }

        try await client
            .rpc("record_user_milestone", params: MilestoneParams(
                p_user_id: userId,
                p_milestone: milestone,
                p_source: source
            ))
            .execute()
    }

    func recordAssignmentStart(
        userId: UUID,
        lessonId: UUID,
        lessonSongId: UUID,
        isPractice: Bool,
        inputSnapshot: AssignmentInputSnapshot.Values
    ) async throws {
        struct AssignmentStartParams: Encodable {
            let p_user_id: UUID
            let p_lesson_song_id: UUID
            let p_lesson_id: UUID
            let p_platform: String
            let p_is_practice: Bool
            let p_input_method: String
            let p_midi_api_available: Bool
            let p_midi_device_count: Int
            let p_midi_connected: Bool
        }

        try await client
            .rpc("record_assignment_start", params: AssignmentStartParams(
                p_user_id: userId,
                p_lesson_song_id: lessonSongId,
                p_lesson_id: lessonId,
                p_platform: "ios",
                p_is_practice: isPractice,
                p_input_method: inputSnapshot.inputMethod,
                p_midi_api_available: inputSnapshot.midiApiAvailable,
                p_midi_device_count: inputSnapshot.midiDeviceCount,
                p_midi_connected: inputSnapshot.midiConnected
            ))
            .execute()
    }

    func updatePreferredLocale(userId: UUID, locale: AppLocale) async throws {
        struct LocaleUpdate: Encodable {
            let preferred_locale: String
        }

        try await client
            .from("profiles")
            .update(LocaleUpdate(preferred_locale: locale.rawValue))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    func updateProfileTimezone(userId: UUID, timezone: String) async throws {
        struct TimezoneUpdate: Encodable {
            let timezone: String
        }

        try await client
            .from("profiles")
            .update(TimezoneUpdate(timezone: timezone))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    func syncProfileTimezoneIfMissing(userId: UUID, timezone: String) async throws {
        struct TimezoneUpdate: Encodable {
            let timezone: String
        }

        try await client
            .from("profiles")
            .update(TimezoneUpdate(timezone: timezone))
            .eq("id", value: userId.uuidString)
            .is("timezone", value: nil)
            .execute()
    }

    func updateSimpleEnharmonicDisplay(userId: UUID, enabled: Bool) async throws {
        struct SimpleEnharmonicDisplayUpdate: Encodable {
            let simple_enharmonic_display: Bool
        }

        try await client
            .from("profiles")
            .update(SimpleEnharmonicDisplayUpdate(simple_enharmonic_display: enabled))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    func updateNotationInstrument(userId: UUID, instrumentId: String) async throws {
        struct NotationInstrumentUpdate: Encodable {
            let notation_instrument: String
        }

        try await client
            .from("profiles")
            .update(NotationInstrumentUpdate(notation_instrument: instrumentId))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    /// Web の `profiles.update({ nickname })` と同じ経路
    func updateProfileNickname(userId: UUID, nickname: String) async throws {
        let trimmed = nickname.trimmingCharacters(in: .whitespacesAndNewlines)
        struct NicknameUpdate: Encodable {
            let nickname: String
        }

        try await client
            .from("profiles")
            .update(NicknameUpdate(nickname: trimmed))
            .eq("id", value: userId.uuidString)
            .execute()
    }

    // MARK: - MIDI Connection Guide

    struct IOSMidiDeviceModelRow: Codable, Sendable {
        let modelIdentifier: String
        let deviceFamily: String
        let marketingName: String
        let connectorType: String
        let isDefault: Bool

        enum CodingKeys: String, CodingKey {
            case modelIdentifier = "model_identifier"
            case deviceFamily = "device_family"
            case marketingName = "marketing_name"
            case connectorType = "connector_type"
            case isDefault = "is_default"
        }
    }

    func fetchIosMidiDeviceModel(
        modelIdentifier: String,
        deviceFamily: String
    ) async throws -> IOSMidiDeviceModelRow? {
        let selectColumns = "model_identifier, device_family, marketing_name, connector_type, is_default"
        let exactRows: [IOSMidiDeviceModelRow] = try await client
            .from("ios_midi_device_models")
            .select(selectColumns)
            .eq("model_identifier", value: modelIdentifier)
            .eq("is_active", value: true)
            .limit(1)
            .execute()
            .value

        if let exact = exactRows.first {
            return exact
        }

        let defaultIdentifier = "__default_\(deviceFamily)__"
        let defaultRows: [IOSMidiDeviceModelRow] = try await client
            .from("ios_midi_device_models")
            .select(selectColumns)
            .eq("model_identifier", value: defaultIdentifier)
            .eq("is_active", value: true)
            .limit(1)
            .execute()
            .value

        return defaultRows.first
    }

    /// Web の `supabase.auth.updateUser({ email })` と同じ経路（確認コード送信。テンプレートに `{{ .Token }}` が必要）
    func requestEmailChange(newEmail: String) async throws {
        let trimmed = newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        _ = try await client.auth.update(user: .init(email: trimmed))
    }

    /// メール変更の OTP 検証（`verifyOtp` type `email_change`）
    func verifyEmailChangeOtp(newEmail: String, token: String) async throws {
        let trimmedEmail = newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedToken = token.trimmingCharacters(in: .whitespacesAndNewlines)
            .filter { $0.isNumber }
        _ = try await client.auth.verifyOTP(
            email: trimmedEmail,
            token: trimmedToken,
            type: .emailChange
        )
    }

    /// ウェブの `USER_UPDATED` 後と同じ Netlify 関数で Stripe / Lemon / profiles を同期
    func syncBillingEmailAfterChange(newEmail: String) async throws {
        let trimmed = newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        let token = try await accessToken()
        let base = Config.webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: base + "/.netlify/functions/updateCustomerEmail") else {
            throw SupabaseServiceError.invalidResponse
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        struct Body: Encodable {
            let email: String
        }
        request.httpBody = try JSONEncoder().encode(Body(email: trimmed))

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw SupabaseServiceError.invalidResponse
        }
        if httpResponse.statusCode != 200 {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw SupabaseServiceError.serverError(statusCode: httpResponse.statusCode, message: body)
        }
    }

    // MARK: - Lessons

    func fetchCourses() async throws -> [Course] {
        if Config.includeDeveloperLessonCourses {
            return try await client
                .from("courses")
                .select()
                .eq("is_visible", value: true)
                .order("order_index")
                .execute()
                .value
        }
        return try await client
            .from("courses")
            .select()
            .eq("is_visible", value: true)
            .eq("is_developer_only", value: false)
            .order("order_index")
            .execute()
            .value
    }

    /// 単体コース取得（`fetchCourses` と同じ可視性フィルター）
    func fetchCourseVisible(id: UUID) async throws -> Course? {
        if Config.includeDeveloperLessonCourses {
            let rows: [Course] = try await client
                .from("courses")
                .select()
                .eq("id", value: id.uuidString)
                .eq("is_visible", value: true)
                .limit(1)
                .execute()
                .value
            return rows.first
        }
        let rows: [Course] = try await client
            .from("courses")
            .select()
            .eq("id", value: id.uuidString)
            .eq("is_visible", value: true)
            .eq("is_developer_only", value: false)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func fetchLesson(lessonId: UUID) async throws -> Lesson? {
        let rows: [Lesson] = try await client
            .from("lessons")
            .select()
            .eq("id", value: lessonId.uuidString)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func fetchLessons(courseId: UUID) async throws -> [Lesson] {
        try await client
            .from("lessons")
            .select()
            .eq("course_id", value: courseId.uuidString)
            .order("order_index")
            .execute()
            .value
    }

    func fetchLessonDetail(lessonId: UUID) async throws -> LessonDetail {
        try await client
            .from("lessons")
            .select("""
            *,
            lesson_songs (
                *,
                fantasyStage:fantasy_stages (
                    id,
                    stage_number,
                    name,
                    name_en,
                    description,
                    description_en,
                    i18n,
                    stage_tier
                ),
                balloonRushStage:balloon_rush_stages (
                    id,
                    slug,
                    title,
                    title_en,
                    i18n,
                    stage_type,
                    time_limit_sec,
                    pop_quota,
                    production_staff_hint_mode,
                    production_keyboard_hint_mode,
                    hide_chord_names_in_battle
                ),
                videoLessonStage:video_lesson_stages (
                    id,
                    slug,
                    title,
                    title_en,
                    i18n,
                    video_url,
                    video_url_en,
                    duration_sec,
                    duration_en_sec,
                    thumbnail_url,
                    thumbnail_url_en,
                    required_watch_ratio
                ),
                defenseStage:defense_stages (
                    id,
                    slug,
                    title,
                    title_en,
                    i18n,
                    survive_seconds,
                    difficulty_level,
                    call_response_laps
                ),
                training:trainings (
                    id,
                    slug,
                    title_ja,
                    title_en,
                    i18n
                ),
                trainingGoalSet:training_goal_sets (
                    id,
                    slug,
                    title_ja,
                    title_en,
                    i18n,
                    training_goal_set_items (training_id, target_rank, sort_order)
                ),
                earTrainingStage:ear_training_stages (*)
            )
            """)
            .eq("id", value: lessonId.uuidString)
            .single()
            .execute()
            .value
    }

    func fetchLessonVideos(lessonId: UUID) async throws -> [LessonVideoResource] {
        try await client
            .from("lesson_videos")
            .select()
            .eq("lesson_id", value: lessonId.uuidString)
            .order("order_index")
            .execute()
            .value
    }

    func fetchLessonAttachments(lessonId: UUID) async throws -> [LessonAttachmentResource] {
        try await client
            .from("lesson_attachments")
            .select()
            .eq("lesson_id", value: lessonId.uuidString)
            .order("order_index")
            .execute()
            .value
    }

    func fetchLessonRequirementProgress(lessonId: UUID, userId: UUID) async throws -> [LessonRequirementProgressRow] {
        try await client
            .from("user_lesson_requirements_progress")
            .select()
            .eq("lesson_id", value: lessonId.uuidString)
            .eq("user_id", value: userId.uuidString)
            .execute()
            .value
    }

    func updateLessonProgress(
        lessonId: UUID,
        courseId: UUID,
        userId: UUID,
        completed: Bool
    ) async throws {
        struct Payload: Encodable {
            let user_id: UUID
            let lesson_id: UUID
            let course_id: UUID
            let completed: Bool
            let completion_date: String?
            let updated_at: String
        }

        let timestamp = ISO8601DateFormatter().string(from: Date())

        try await client
            .from("user_lesson_progress")
            .upsert(
                Payload(
                    user_id: userId,
                    lesson_id: lessonId,
                    course_id: courseId,
                    completed: completed,
                    completion_date: completed ? timestamp : nil,
                    updated_at: timestamp
                ),
                onConflict: "user_id,lesson_id"
            )
            .execute()
    }

    // MARK: - Main Quest Progress

    struct MainQuestProgressResult: Sendable {
        let courseId: UUID
        let totalLessons: Int
        let completedLessons: Int
        let nextLesson: Lesson?
        let lastPlayedAt: Date?
    }

    func fetchMainQuestProgress(
        userId: UUID,
        instrument: MainQuestInstrument = .piano
    ) async throws -> MainQuestProgressResult? {
        let courses: [Course] = try await client
            .from("courses")
            .select()
            .eq("is_main_course", value: true)
            .eq("is_visible", value: true)
            .eq("is_developer_only", value: false)
            .eq("main_quest_instrument", value: instrument.rawValue)
            .order("order_index")
            .limit(1)
            .execute()
            .value

        guard let course = courses.first else { return nil }

        let lessons: [Lesson] = try await client
            .from("lessons")
            .select()
            .eq("course_id", value: course.id.uuidString)
            .order("order_index")
            .execute()
            .value

        let progressRows: [LessonProgressRow] = try await client
            .from("user_lesson_progress")
            .select()
            .eq("user_id", value: userId.uuidString)
            .eq("course_id", value: course.id.uuidString)
            .eq("completed", value: true)
            .execute()
            .value

        let completedIds = Set(progressRows.map(\.lessonId))
        let nextLesson = LessonNavigationHelpers.sortLessonsByOrder(lessons)
            .first { !completedIds.contains($0.id) }

        let lessonIds = lessons.map(\.id)

        var lastPlayedAt: Date?
        if !lessonIds.isEmpty {
            struct ProgressTimestampRow: Decodable {
                let updatedAt: Date
                enum CodingKeys: String, CodingKey {
                    case updatedAt = "updated_at"
                }
            }
            let timestampRows: [ProgressTimestampRow] = try await client
                .from("user_lesson_requirements_progress")
                .select("updated_at")
                .eq("user_id", value: userId.uuidString)
                .in("lesson_id", values: lessonIds.map(\.uuidString))
                .order("updated_at", ascending: false)
                .limit(1)
                .execute()
                .value
            lastPlayedAt = timestampRows.first?.updatedAt
        }

        return MainQuestProgressResult(
            courseId: course.id,
            totalLessons: lessons.count,
            completedLessons: completedIds.count,
            nextLesson: nextLesson,
            lastPlayedAt: lastPlayedAt
        )
    }

    // MARK: - Play Map

    func fetchPlayMapBlocks(mode: PlayMapMode) async throws -> [PlayMapBlock] {
        try await client
            .from("play_map_blocks")
            .select("id, mode, tier, block_key, label, label_en, i18n, sort_order")
            .eq("mode", value: mode.rawValue)
            .eq("is_active", value: true)
            .order("tier")
            .order("sort_order")
            .execute()
            .value
    }

    func fetchPlayMapNodes(mode: PlayMapMode) async throws -> [PlayMapNode] {
        struct NodeRow: Decodable {
            let id: UUID
            let block_id: UUID
            let sort_order: Int
            let node_kind: String
            let tutorial_key: String?
            let survival_map_category: String?
            let survival_stage_number: Int?
            let defense_stage_id: String?
            let call_response_defense_stage_id: String?
            let lesson_id: UUID?
            let title: String
            let title_en: String
            let i18n: L10n.LocalizedI18nMap?
            let required_rank: String
            let difficulty_level: Int?
            let call_response_difficulty_level: Int?
            let play_map_blocks: BlockModeRow

            struct BlockModeRow: Decodable {
                let mode: PlayMapMode
            }

            private enum CodingKeys: String, CodingKey {
                case id, block_id, sort_order, node_kind, tutorial_key
                case survival_map_category, survival_stage_number
                case defense_stage_id, call_response_defense_stage_id, lesson_id
                case title, title_en, i18n, required_rank, difficulty_level, call_response_difficulty_level
                case play_map_blocks
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(UUID.self, forKey: .id)
                block_id = try c.decode(UUID.self, forKey: .block_id)
                sort_order = try c.decode(Int.self, forKey: .sort_order)
                node_kind = try c.decode(String.self, forKey: .node_kind)
                tutorial_key = try c.decodeIfPresent(String.self, forKey: .tutorial_key)
                survival_map_category = try c.decodeIfPresent(String.self, forKey: .survival_map_category)
                survival_stage_number = try c.decodeIfPresent(Int.self, forKey: .survival_stage_number)
                defense_stage_id = try c.decodeIfPresent(String.self, forKey: .defense_stage_id)
                call_response_defense_stage_id = try c.decodeIfPresent(String.self, forKey: .call_response_defense_stage_id)
                lesson_id = try c.decodeIfPresent(UUID.self, forKey: .lesson_id)
                title = try c.decode(String.self, forKey: .title)
                title_en = try c.decode(String.self, forKey: .title_en)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
                required_rank = try c.decode(String.self, forKey: .required_rank)
                difficulty_level = try c.decodeIfPresent(Int.self, forKey: .difficulty_level)
                call_response_difficulty_level = try c.decodeIfPresent(Int.self, forKey: .call_response_difficulty_level)
                play_map_blocks = try c.decode(BlockModeRow.self, forKey: .play_map_blocks)
            }
        }

        let rows: [NodeRow] = try await client
            .from("play_map_nodes")
            .select("""
                id, block_id, sort_order, node_kind, tutorial_key,
                survival_map_category, survival_stage_number,
                defense_stage_id, call_response_defense_stage_id, lesson_id,
                title, title_en, i18n, required_rank, difficulty_level, call_response_difficulty_level,
                play_map_blocks!inner(mode)
            """)
            .eq("play_map_blocks.mode", value: mode.rawValue)
            .eq("is_active", value: true)
            .order("sort_order")
            .execute()
            .value

        let marketingVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"

        return rows.compactMap { row -> PlayMapNode? in
            guard let nodeKind = PlayMapNodeKind(rawValue: row.node_kind) else {
                return nil
            }
            let defenseStageId = PlayMapDefenseStageResolve.resolvedDefenseStageId(
                legacyStageId: row.defense_stage_id,
                callResponseStageId: row.call_response_defense_stage_id,
                marketingVersion: marketingVersion
            )
            let difficultyLevel = PlayMapDefenseStageResolve.resolvedDifficultyLevel(
                legacyLevel: row.difficulty_level,
                callResponseLevel: row.call_response_difficulty_level,
                marketingVersion: marketingVersion
            )
            return PlayMapNode(
                id: row.id,
                blockId: row.block_id,
                sortOrder: row.sort_order,
                nodeKind: nodeKind,
                survivalMapCategory: row.survival_map_category,
                survivalStageNumber: row.survival_stage_number,
                defenseStageId: defenseStageId,
                lessonId: row.lesson_id,
                title: row.title,
                titleEn: row.title_en,
                requiredRank: CodeRunLetterRank(rawValue: row.required_rank) ?? .C,
                difficultyLevel: difficultyLevel,
                tutorialKey: row.tutorial_key,
                i18n: row.i18n
            )
        }
    }

    func fetchPlayMapNodeClears(mode: PlayMapMode) async throws -> [PlayMapNodeClear] {
        let userId = try await currentUserId()
        struct ClearRow: Decodable {
            let node_id: UUID
            let best_time_sec: Double?
            let best_rank: String?
            let best_survive_sec: Int?
            let best_star_rank: Int?
            let best_endless_enemies_defeated: Int?
            let clear_count: Int
        }

        let rows: [ClearRow] = try await client
            .from("play_map_node_clears")
            .select("""
                node_id, best_time_sec, best_rank, best_survive_sec,
                best_star_rank, best_endless_enemies_defeated, clear_count,
                play_map_nodes!inner(
                    play_map_blocks!inner(mode)
                )
            """)
            .eq("user_id", value: userId.uuidString)
            .eq("play_map_nodes.play_map_blocks.mode", value: mode.rawValue)
            .execute()
            .value

        return rows.map { row in
            PlayMapNodeClear(
                nodeId: row.node_id,
                bestTimeSec: row.best_time_sec,
                bestRank: row.best_rank.flatMap { CodeRunLetterRank(rawValue: $0) },
                bestSurviveSec: row.best_survive_sec,
                bestStarRank: row.best_star_rank,
                bestEndlessEnemiesDefeated: row.best_endless_enemies_defeated,
                clearCount: row.clear_count
            )
        }
    }

    func recordDefenseStageClearV2(
        stageId: UUID,
        starRank: Int,
        surviveSec: Int,
        enemiesDefeated: Int
    ) async throws -> RecordDefenseStageClearV2Result {
        #if DEBUG
        if QAHarness.isActive {
            let recordId = QAHarness.shared.record("recordDefenseStageClearV2")
            return RecordDefenseStageClearV2Result(
                isFirstClear: false,
                recordId: recordId,
                stageId: stageId,
                error: nil
            )
        }
        #endif
        struct Params: Encodable {
            let p_stage_id: UUID
            let p_star_rank: Int
            let p_survive_sec: Int
            let p_enemies_defeated: Int
        }
        struct Payload: Decodable {
            let is_first_clear: Bool?
            let record_id: String?
            let stage_id: UUID?
            let error: String?
        }
        let payload: Payload = try await client
            .rpc(
                "rpc_record_defense_stage_clear_v2",
                params: Params(
                    p_stage_id: stageId,
                    p_star_rank: starRank,
                    p_survive_sec: surviveSec,
                    p_enemies_defeated: enemiesDefeated
                )
            )
            .execute()
            .value
        if let error = payload.error {
            return RecordDefenseStageClearV2Result(
                isFirstClear: false,
                recordId: nil,
                stageId: nil,
                error: error
            )
        }
        return RecordDefenseStageClearV2Result(
            isFirstClear: payload.is_first_clear ?? false,
            recordId: payload.record_id,
            stageId: payload.stage_id,
            error: nil
        )
    }

    func fetchDefenseStageClears(stageIds: [UUID]) async throws -> [DefenseStageClearSummary] {
        guard !stageIds.isEmpty else { return [] }
        let userId = try await currentUserId()
        struct Row: Decodable {
            let stage_id: UUID
            let best_star_rank: Int?
            let best_endless_enemies_defeated: Int?
        }
        let rows: [Row] = try await client
            .from("defense_stage_clears")
            .select("stage_id, best_star_rank, best_endless_enemies_defeated")
            .eq("user_id", value: userId.uuidString)
            .in("stage_id", values: stageIds.map(\.uuidString))
            .execute()
            .value
        return rows.map { row in
            DefenseStageClearSummary(
                stageId: row.stage_id,
                bestStarRank: row.best_star_rank,
                bestEndlessEnemiesDefeated: row.best_endless_enemies_defeated
            )
        }
    }

    func recordDefenseClearV2(
        nodeId: UUID,
        stageId: String,
        starRank: Int,
        surviveSec: Int,
        enemiesDefeated: Int
    ) async throws -> RecordDefenseClearV2Result {
        #if DEBUG
        if QAHarness.isActive {
            let recordId = QAHarness.shared.record("recordDefenseClearV2")
            return RecordDefenseClearV2Result(
                isFirstClear: false,
                recordId: recordId,
                nodeId: nodeId,
                error: nil
            )
        }
        #endif
        struct Params: Encodable {
            let p_node_id: UUID
            let p_stage_id: String
            let p_star_rank: Int
            let p_survive_sec: Int
            let p_enemies_defeated: Int
        }
        struct Payload: Decodable {
            let is_first_clear: Bool?
            let record_id: String?
            let node_id: UUID?
            let error: String?
        }
        let payload: Payload = try await client
            .rpc(
                "rpc_record_defense_clear_v2",
                params: Params(
                    p_node_id: nodeId,
                    p_stage_id: stageId,
                    p_star_rank: starRank,
                    p_survive_sec: surviveSec,
                    p_enemies_defeated: enemiesDefeated
                )
            )
            .execute()
            .value
        if let error = payload.error {
            return RecordDefenseClearV2Result(
                isFirstClear: false,
                recordId: nil,
                nodeId: nil,
                error: error
            )
        }
        return RecordDefenseClearV2Result(
            isFirstClear: payload.is_first_clear ?? false,
            recordId: payload.record_id,
            nodeId: payload.node_id,
            error: nil
        )
    }

    func finalizeDefenseEndlessRecord(
        recordId: String,
        enemiesDefeated: Int,
        surviveSec: Int? = nil
    ) async throws -> FinalizeDefenseEndlessRecordResult {
        #if DEBUG
        if QAHarness.isActive {
            _ = QAHarness.shared.record("finalizeDefenseEndlessRecord")
            return FinalizeDefenseEndlessRecordResult(
                recordId: recordId,
                nodeId: nil,
                stageId: nil,
                improvedEndlessBest: true,
                enemiesDefeated: enemiesDefeated,
                error: nil
            )
        }
        #endif
        struct Params: Encodable {
            let p_record_id: String
            let p_enemies_defeated: Int
            let p_survive_sec: Int?
        }
        struct Payload: Decodable {
            let record_id: String?
            let node_id: UUID?
            let stage_id: UUID?
            let improved_endless_best: Bool?
            let enemies_defeated: Int?
            let error: String?
        }
        let payload: Payload = try await client
            .rpc(
                "rpc_finalize_defense_endless_record",
                params: Params(
                    p_record_id: recordId,
                    p_enemies_defeated: enemiesDefeated,
                    p_survive_sec: surviveSec
                )
            )
            .execute()
            .value
        if let error = payload.error {
            return FinalizeDefenseEndlessRecordResult(
                recordId: recordId,
                nodeId: payload.node_id,
                stageId: payload.stage_id,
                improvedEndlessBest: false,
                enemiesDefeated: enemiesDefeated,
                error: error
            )
        }
        return FinalizeDefenseEndlessRecordResult(
            recordId: payload.record_id ?? recordId,
            nodeId: payload.node_id,
            stageId: payload.stage_id,
            improvedEndlessBest: payload.improved_endless_best ?? false,
            enemiesDefeated: payload.enemies_defeated ?? enemiesDefeated,
            error: nil
        )
    }

    func recordDefensePhraseLoopLogs(
        stageId: UUID,
        nodeId: UUID?,
        playRecordId: UUID?,
        result: String,
        phraseLogs: [DefensePhraseLoopLogPayload]
    ) async throws {
        guard !phraseLogs.isEmpty else { return }
        let truncated = Array(phraseLogs.prefix(DefenseWeakPhrases.maxLogItems))
        #if DEBUG
        if QAHarness.isActive {
            _ = QAHarness.shared.record("recordDefensePhraseLoopLogs")
            QAHarness.shared.recordDefensePhraseLoopLogsCount(truncated.count)
            return
        }
        #endif
        struct Params: Encodable {
            let p_stage_id: UUID
            let p_result: String
            let p_phrase_logs: [DefensePhraseLoopLogPayload]
            let p_node_id: UUID?
            let p_play_record_id: UUID?
        }
        _ = try await client
            .rpc(
                "rpc_record_defense_phrase_loop_logs",
                params: Params(
                    p_stage_id: stageId,
                    p_result: result,
                    p_phrase_logs: truncated,
                    p_node_id: nodeId,
                    p_play_record_id: playRecordId
                )
            )
            .execute()
    }

    func fetchDefenseEndlessRanking(nodeId: UUID, limit: Int = 100) async throws -> [DefenseEndlessRankingEntry] {
        struct Params: Encodable {
            let p_node_id: UUID
            let limit_count: Int
        }
        struct Row: Decodable {
            let rank_position: Int?
            let user_id: UUID
            let nickname: String?
            let avatar_url: String?
            let player_level: Int?
            let enemies_defeated: Int?
            let star_rank: Int?
        }
        let rows: [Row] = try await client
            .rpc(
                "rpc_get_defense_endless_ranking",
                params: Params(p_node_id: nodeId, limit_count: limit)
            )
            .execute()
            .value
        return rows.map { row in
            DefenseEndlessRankingEntry(
                id: "\(row.user_id.uuidString)-\(row.rank_position ?? 0)",
                rankPosition: row.rank_position ?? 0,
                userId: row.user_id,
                nickname: row.nickname ?? "",
                avatarUrl: row.avatar_url,
                playerLevel: row.player_level ?? 0,
                enemiesDefeated: row.enemies_defeated ?? 0,
                starRank: row.star_rank
            )
        }
    }

    func fetchMyDefenseEndlessSummary() async throws -> [DefenseEndlessSummaryRow] {
        struct Row: Decodable {
            let node_id: UUID
            let enemies_defeated: Int?
            let star_rank: Int?
            let rank_position: Int?
        }
        let rows: [Row] = try await client
            .rpc("rpc_get_my_defense_endless_summary")
            .execute()
            .value
        return rows.map { row in
            DefenseEndlessSummaryRow(
                nodeId: row.node_id,
                enemiesDefeated: row.enemies_defeated ?? 0,
                starRank: row.star_rank,
                rankPosition: row.rank_position
            )
        }
    }

    func fetchDefenseLastPlayedAt() async throws -> Date? {
        let userId = try await currentUserId()
        struct ClearTimestampRow: Decodable {
            let cleared_at: Date
        }

        let rows: [ClearTimestampRow] = try await client
            .from("play_map_node_clears")
            .select("""
                cleared_at,
                play_map_nodes!inner(
                    play_map_blocks!inner(mode)
                )
            """)
            .eq("user_id", value: userId.uuidString)
            .eq("play_map_nodes.play_map_blocks.mode", value: PlayMapMode.defense.rawValue)
            .order("cleared_at", ascending: false)
            .limit(1)
            .execute()
            .value

        return rows.first?.cleared_at
    }

    func hasPlayMapNodeClear(nodeId: UUID) async throws -> Bool {
        let userId = try await currentUserId()
        struct ClearIdRow: Decodable {
            let node_id: UUID
        }

        let rows: [ClearIdRow] = try await client
            .from("play_map_node_clears")
            .select("node_id")
            .eq("user_id", value: userId.uuidString)
            .eq("node_id", value: nodeId.uuidString)
            .limit(1)
            .execute()
            .value

        return !rows.isEmpty
    }

    func fetchCodeRunRankThresholds() async throws -> [CodeRunRankThreshold] {
        try await client
            .from("code_run_rank_thresholds")
            .select("rank, max_seconds, sort_order")
            .order("sort_order")
            .execute()
            .value
    }

    func recordPlayMapNodeClear(
        nodeId: UUID,
        timeSec: Double? = nil,
        rank: CodeRunLetterRank? = nil,
        surviveSec: Int? = nil
    ) async throws -> RecordPlayMapNodeClearResult {
        struct Params: Encodable {
            let p_node_id: UUID
            let p_time_sec: Double?
            let p_rank: String?
            let p_survive_sec: Int?
        }

        struct Payload: Decodable {
            let is_first_clear: Bool?
            let node_id: UUID?
            let mode: String?
            let error: String?
        }

        let payload: Payload = try await client
            .rpc(
                "rpc_record_play_map_node_clear",
                params: Params(
                    p_node_id: nodeId,
                    p_time_sec: timeSec,
                    p_rank: rank?.rawValue,
                    p_survive_sec: surviveSec
                )
            )
            .execute()
            .value

        if let error = payload.error {
            return RecordPlayMapNodeClearResult(
                isFirstClear: false,
                nodeId: nodeId,
                mode: PlayMapMode(rawValue: payload.mode ?? "") ?? .codeRun,
                error: error
            )
        }

        return RecordPlayMapNodeClearResult(
            isFirstClear: payload.is_first_clear ?? false,
            nodeId: payload.node_id ?? nodeId,
            mode: PlayMapMode(rawValue: payload.mode ?? "") ?? .codeRun,
            error: nil
        )
    }

    // MARK: - Announcements

    func fetchActiveAnnouncements(locale: AppLocale) async throws -> [AnnouncementRow] {
        let publishColumn = locale == .ja ? "publish_ja" : "publish_en"
        let rows: [AnnouncementRow] = try await client
            .from("announcements")
            .select()
            .eq("is_active", value: true)
            .eq(publishColumn, value: true)
            .order("priority")
            .order("created_at", ascending: false)
            .limit(5)
            .execute()
            .value
        return rows
    }

    func fetchAllActiveAnnouncements(locale: AppLocale) async throws -> [AnnouncementRow] {
        let publishColumn = locale == .ja ? "publish_ja" : "publish_en"
        let rows: [AnnouncementRow] = try await client
            .from("announcements")
            .select()
            .eq("is_active", value: true)
            .eq(publishColumn, value: true)
            .order("priority")
            .order("created_at", ascending: false)
            .execute()
            .value
        return rows
    }

    // MARK: - Dashboard Notices

    func fetchPublishedDashboardNotice(locale: AppLocale) async throws -> DashboardNoticeRow? {
        let localeKey = locale == .ja ? "ja" : "en"
        let rows: [DashboardNoticeRow] = try await client
            .from("dashboard_notices")
            .select()
            .eq("platform", value: "ios")
            .eq("locale", value: localeKey)
            .eq("is_published", value: true)
            .order("sort_order")
            .order("created_at", ascending: false)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    // MARK: - App Release Versions

    func fetchActiveAppReleaseVersion(platform: String) async throws -> AppReleaseVersionRow? {
        let rows: [AppReleaseVersionRow] = try await client
            .from("app_release_versions")
            .select()
            .eq("platform", value: platform)
            .eq("is_active", value: true)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    // MARK: - User Stats

    func fetchUserStats(userId: UUID) async throws -> UserStats {
        let lessonCount: Int = try await {
            let response = try await client
                .from("user_lesson_progress")
                .select("id", head: false, count: .exact)
                .eq("user_id", value: userId.uuidString)
                .eq("completed", value: true)
                .execute()
            return response.count ?? 0
        }()

        let challengeDays: Int = try await {
            let response = try await client
                .from("daily_challenge_records")
                .select("played_on", head: false, count: .exact)
                .eq("user_id", value: userId.uuidString)
                .execute()
            return response.count ?? 0
        }()

        let defenseClears: Int = try await {
            let response = try await client
                .from("play_map_node_clears")
                .select("""
                    node_id,
                    play_map_nodes!inner(
                        play_map_blocks!inner(mode)
                    )
                """, head: false, count: .exact)
                .eq("user_id", value: userId.uuidString)
                .eq("play_map_nodes.play_map_blocks.mode", value: PlayMapMode.defense.rawValue)
                .execute()
            return response.count ?? 0
        }()

        let trainingGoalClears = (try? await fetchMyTrainingGoalClearCount()) ?? 0

        return UserStats(
            lessonCompletedCount: lessonCount,
            dailyChallengeParticipationDays: challengeDays,
            defenseClearCount: defenseClears,
            trainingGoalClearCount: trainingGoalClears
        )
    }

    // MARK: - Lesson Progress

    func fetchLessonProgress(courseId: UUID, userId: UUID) async throws -> [LessonProgressRow] {
        try await client
            .from("user_lesson_progress")
            .select()
            .eq("course_id", value: courseId.uuidString)
            .eq("user_id", value: userId.uuidString)
            .execute()
            .value
    }

    // MARK: - Fantasy Stages

    func fetchFantasyStages() async throws -> [FantasyStage] {
        try await client
            .from("fantasy_stages")
            .select("id, stage_number, name, name_en, description, description_en, i18n, stage_tier")
            .order("stage_number")
            .execute()
            .value
    }

    // MARK: - Survival

    /// `survival_stages` テーブル全件を Web 版 `fetchAllStages()` と同様に取得する。
    /// `map_category` → `stage_number` で並べ、`stage_number` だけの ORDER だと行の欠落順序になるのを避ける。
    func fetchSurvivalStages() async throws -> [SurvivalStageRow] {
        try await client
            .from("survival_stages")
            .select()
            .order("map_category")
            .order("stage_number")
            .execute()
            .value
    }

    /// サバイバルチュートリアル台本（`survival_tutorial_scripts`）。RLS: 全員 SELECT 可。
    func fetchSurvivalTutorialScript(id: String) async throws -> SurvivalTutorialScriptRow {
        try await client
            .from("survival_tutorial_scripts")
            .select("id, title, title_en, i18n, script")
            .eq("id", value: id)
            .eq("is_active", value: true)
            .single()
            .execute()
            .value
    }

    /// 耳コピバトルチュートリアル台本（`ear_training_tutorial_scripts`）。RLS: 全員 SELECT 可。
    func fetchEarTrainingTutorialScript(id: String) async throws -> EarTrainingTutorialScriptRow {
        try await client
            .from("ear_training_tutorial_scripts")
            .select("id, title, title_en, i18n, script")
            .eq("id", value: id)
            .eq("is_active", value: true)
            .single()
            .execute()
            .value
    }

    /// 降下マップ ステージ1 のタイムドセリフ（`survival_stage_intro_scripts`）。RLS: 全員 SELECT 可。
    func fetchSurvivalStageIntroScript(mapCategory: SurvivalMapCategory) async -> SurvivalStageIntroScriptPayload {
        struct Row: Decodable {
            let script: SurvivalStageIntroScriptPayload
        }
        guard SurvivalMapCategory.descentDisplayCategories.contains(mapCategory) else {
            return SurvivalStageIntroBundledPayloads.payload(for: mapCategory)
        }
        do {
            let rows: [Row] = try await client
                .from("survival_stage_intro_scripts")
                .select("script")
                .eq("map_category", value: mapCategory.rawValue)
                .eq("is_active", value: true)
                .limit(1)
                .execute()
                .value
            if let first = rows.first {
                return first.script
            }
        } catch {
            /* use bundled fallback */
        }
        return SurvivalStageIntroBundledPayloads.payload(for: mapCategory)
    }

    /// 第一ブロック末尾ボスのタイムドセリフ（`survival_block_boss_intro_scripts`）。RLS: 全員 SELECT 可。
    func fetchSurvivalBlockBossIntroScript(mapCategory: SurvivalMapCategory) async -> SurvivalStageIntroScriptPayload {
        struct Row: Decodable {
            let script: SurvivalStageIntroScriptPayload
        }
        guard SurvivalMapCategory.descentDisplayCategories.contains(mapCategory) else {
            return SurvivalBlockBossIntroBundledPayloads.sharedPayload()
        }
        do {
            let rows: [Row] = try await client
                .from("survival_block_boss_intro_scripts")
                .select("script")
                .eq("map_category", value: mapCategory.rawValue)
                .eq("is_active", value: true)
                .limit(1)
                .execute()
                .value
            if let first = rows.first {
                return first.script
            }
        } catch {
            /* use bundled fallback */
        }
        return SurvivalBlockBossIntroBundledPayloads.sharedPayload()
    }

    /// 任意ステージのタイムドセリフ（`survival_stage_play_dialogues`）。無ければ nil。
    func fetchSurvivalStagePlayDialogue(
        mapCategory: SurvivalMapCategory,
        stageNumber: Int
    ) async -> SurvivalStageIntroScriptPayload? {
        struct Row: Decodable {
            let script: SurvivalStageIntroScriptPayload
        }
        do {
            let rows: [Row] = try await client
                .from("survival_stage_play_dialogues")
                .select("script")
                .eq("map_category", value: mapCategory.rawValue)
                .eq("stage_number", value: stageNumber)
                .eq("is_active", value: true)
                .limit(1)
                .execute()
                .value
            if let first = rows.first {
                return first.script
            }
        } catch {
            /* bundled fallback */
        }
        return SurvivalStagePlayDialogueBundledPayloads.payload(
            mapCategory: mapCategory,
            stageNumber: stageNumber
        )
    }

    /// 降下マップのブロック表示名（ja/en）。RLS: 全員 SELECT 可。
    func fetchSurvivalStageBlocks() async throws -> [SurvivalStageBlockRow] {
        try await client
            .from("survival_stage_blocks")
            .select()
            .order("map_category")
            .order("sort_order")
            .execute()
            .value
    }

    func fetchSurvivalCompositePhraseStages() async throws -> [SurvivalCompositePhraseStageRow] {
        try await client
            .from("survival_composite_phrase_stages")
            .select("id, map_category, stage_number, boss_type, key_fifths, bgm_url")
            .execute()
            .value
    }

    func fetchSurvivalCompositePhraseSources() async throws -> [SurvivalCompositePhraseSourceRow] {
        try await client
            .from("survival_composite_phrase_sources")
            .select("composite_id, source_stage_number, sort_order")
            .execute()
            .value
    }

    /// Phrases モード用フレーズ定義（ステージ 1 件につき 1 フレーズ）。
    func fetchSurvivalPhrase(mapCategory: SurvivalMapCategory, stageNumber: Int) async throws -> SurvivalPhraseDefinition? {
        let cacheKey = "\(mapCategory.rawValue):\(stageNumber)"
        survivalLaunchCache.lock.lock()
        let cachedPhrase = survivalLaunchCache.phrases[cacheKey]
        survivalLaunchCache.lock.unlock()
        if let cachedPhrase { return cachedPhrase }
        struct PhraseRow: Decodable {
            let id: String
            let map_category: String
            let stage_number: Int
            let title: String
            let bgm_url: String?
            let key_fifths: Int
        }
        struct ChordRow: Decodable {
            let id: String
            let phrase_id: String
            let order_index: Int
            let chord_name: String
            let measure_number: Int
        }
        struct NoteRow: Decodable {
            let chord_id: String
            let order_index: Int
            let pitch_midi: Int
            let pitch_class: Int
            let note_name: String
            let staff: Int
            let step_index: Int?
        }

        let phrases: [PhraseRow] = try await client
            .from("survival_phrases")
            .select("id, map_category, stage_number, title, bgm_url, key_fifths")
            .eq("map_category", value: mapCategory.rawValue)
            .eq("stage_number", value: stageNumber)
            .limit(1)
            .execute()
            .value
        guard let phrase = phrases.first else { return nil }

        let chords: [ChordRow] = try await client
            .from("survival_phrase_chords")
            .select("id, phrase_id, order_index, chord_name, measure_number")
            .eq("phrase_id", value: phrase.id)
            .order("order_index")
            .execute()
            .value
        guard !chords.isEmpty else { return nil }

        let chordIds = chords.map(\.id)
        let notes: [NoteRow] = try await client
            .from("survival_phrase_chord_notes")
            .select("chord_id, order_index, pitch_midi, pitch_class, note_name, staff, step_index")
            .in("chord_id", values: chordIds)
            .order("order_index")
            .execute()
            .value

        var notesByChord: [String: [SurvivalPhraseChordNote]] = [:]
        for row in notes {
            let note = SurvivalPhraseChordNote(
                orderIndex: row.order_index,
                pitchMidi: row.pitch_midi,
                pitchClass: row.pitch_class,
                noteName: row.note_name,
                staff: row.staff,
                stepIndex: row.step_index
            )
            notesByChord[row.chord_id, default: []].append(note)
        }

        let builtChords = chords.map { chord in
            SurvivalPhraseChord(
                id: chord.id,
                orderIndex: chord.order_index,
                chordName: chord.chord_name,
                measureNumber: chord.measure_number,
                notes: notesByChord[chord.id] ?? []
            )
        }

        let definition = SurvivalPhraseDefinition(
            id: phrase.id,
            mapCategory: phrase.map_category,
            stageNumber: phrase.stage_number,
            title: phrase.title,
            bgmUrl: phrase.bgm_url,
            keyFifths: phrase.key_fifths,
            chords: builtChords
        )
        survivalLaunchCache.lock.lock()
        survivalLaunchCache.phrases[cacheKey] = definition
        survivalLaunchCache.lock.unlock()
        return definition
    }

    /// Phrases マップ試聴用: `survival_phrases.bgm_url` のみ取得。
    func fetchSurvivalPhraseBgmUrl(mapCategory: SurvivalMapCategory, stageNumber: Int) async throws -> String? {
        struct Row: Decodable {
            let bgm_url: String?
        }
        let rows: [Row] = try await client
            .from("survival_phrases")
            .select("bgm_url")
            .eq("map_category", value: mapCategory.rawValue)
            .eq("stage_number", value: stageNumber)
            .limit(1)
            .execute()
            .value
        return rows.first?.bgm_url
    }

    /// `survival_bgm_settings` の Phrases 行 URL（試聴のフォールバック 2 段目）。
    func fetchSurvivalPhrasesBgmSettingUrlString() async throws -> String? {
        let rows: [SurvivalBgmSettingRow] = try await client
            .from("survival_bgm_settings")
            .select("stage_type, bgm_url")
            .eq("stage_type", value: SurvivalStageType.phrases.rawValue)
            .limit(1)
            .execute()
            .value
        return rows.first?.bgmUrl
    }

    func fetchSurvivalCharacters() async throws -> [SurvivalCharacterRow] {
        try await client
            .from("survival_characters")
            .select("id, name, name_en, avatar_url, sort_order, description, description_en")
            .order("sort_order")
            .execute()
            .value
    }

    func fetchSurvivalDifficulties() async throws -> [SurvivalDifficultyRow] {
        try await client
            .from("survival_difficulty_settings")
            .select("id, difficulty, display_name, description, description_en")
            .order("difficulty")
            .execute()
            .value
    }

    /// 全カラムを取得して `SurvivalStageConfig` を構築する。
    /// ステージモードでは倍率系は難易度、BGM はステージ種別 (`random` / `progression`) を参照する。
    func fetchSurvivalStageConfigs() async throws -> [SurvivalStageConfig] {
        let rows: [SurvivalDifficultyDetailRow] = try await client
            .from("survival_difficulty_settings")
            .select("*")
            .order("difficulty")
            .execute()
            .value
        let bgmUrl = try? await fetchSurvivalBgmUrl(stageType: .random)
        return rows.map { $0.toConfig(stageType: .random, bgmUrl: bgmUrl) }
    }

    /// 指定難易度 + ステージ種別の `SurvivalStageConfig` を取得。見つからなければ `nil`。
    func fetchSurvivalStageConfig(difficulty: String, stageType: SurvivalStageType) async throws -> SurvivalStageConfig? {
        let cacheKey = "\(difficulty):\(stageType.rawValue)"
        survivalLaunchCache.lock.lock()
        let cachedConfig = survivalLaunchCache.configs[cacheKey]
        survivalLaunchCache.lock.unlock()
        if let cachedConfig { return cachedConfig }
        async let difficultyRowsTask: [SurvivalDifficultyDetailRow] = client
            .from("survival_difficulty_settings")
            .select("*")
            .eq("difficulty", value: difficulty)
            .limit(1)
            .execute()
            .value
        async let bgmUrlTask: URL? = fetchSurvivalBgmUrl(stageType: stageType)

        let difficultyRows = try await difficultyRowsTask
        let bgmUrl = try? await bgmUrlTask
        guard let config = difficultyRows.first?.toConfig(stageType: stageType, bgmUrl: bgmUrl) else {
            return nil
        }
        survivalLaunchCache.lock.lock()
        survivalLaunchCache.configs[cacheKey] = config
        survivalLaunchCache.lock.unlock()
        return config
    }

    private func fetchSurvivalBgmUrl(stageType: SurvivalStageType) async throws -> URL? {
        let rows: [SurvivalBgmSettingRow] = try await client
            .from("survival_bgm_settings")
            .select("stage_type, bgm_url")
            .eq("stage_type", value: stageType.rawValue)
            .limit(1)
            .execute()
            .value
        return rows.first?.url()
    }

    /// 全カラムを取得して `SurvivalCharacterProfile` を構築する。
    func fetchSurvivalCharacterProfiles() async throws -> [SurvivalCharacterProfile] {
        let rows: [SurvivalCharacterDetailRow] = try await client
            .from("survival_characters")
            .select("*")
            .order("sort_order")
            .execute()
            .value
        return rows.map { $0.toProfile() }
    }

    /// 主人公ファイのプロフィールを取得 (見つからない場合は `defaultFai`)
    func fetchFaiProfile() async throws -> SurvivalCharacterProfile {
        let rows: [SurvivalCharacterDetailRow] = try await client
            .from("survival_characters")
            .select("*")
            .eq("id", value: "fai")
            .limit(1)
            .execute()
            .value
        return rows.first?.toProfile() ?? SurvivalCharacterProfile.defaultFai
    }

    // MARK: - Survival Stage Clears

    func fetchSurvivalStageClears(
        userId: UUID,
        mapCategory: SurvivalMapCategory = .basic
    ) async throws -> [SurvivalStageClearRow] {
        try await client
            .from("survival_stage_clears")
            .select("map_category, stage_number, character_id, cleared_at, clear_count")
            .eq("user_id", value: userId.uuidString)
            .eq("map_category", value: mapCategory.rawValue)
            .execute()
            .value
    }

    /// Web 版 `fetchSurvivalStageProgress` と同じデータを返す。行が無い場合は `(current: 1, cleared: 0)` を使用するよう呼び出し側で扱う。
    func fetchSurvivalStageProgress(
        userId: UUID,
        mapCategory: SurvivalMapCategory = .basic
    ) async throws -> SurvivalStageProgressRow? {
        let rows: [SurvivalStageProgressRow] = try await client
            .from("survival_stage_progress")
            .select("current_stage_number, total_cleared_stages")
            .eq("user_id", value: userId.uuidString)
            .eq("map_category", value: mapCategory.rawValue)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    // MARK: - Survival Stage Clear Upsert

    /// Web 版 `upsertSurvivalStageClear` (`src/platform/supabaseSurvival.ts` L444-503) を移植。
    /// - 既存行の有無を確認して初回クリアかどうかを判定
    /// - `survival_stage_clears` に upsert (user_id + stage_number の複合ユニーク)
    /// - 初回クリア時のみ `survival_stage_progress` を進行させる
    func upsertSurvivalStageClear(
        userId: UUID,
        stageNumber: Int,
        survivalTimeSeconds: Int,
        finalLevel: Int,
        enemiesDefeated: Int,
        characterId: String?,
        totalStages: Int,
        mapCategory: SurvivalMapCategory = .basic
    ) async throws -> Bool {
        struct ExistingClearRow: Decodable {
            let id: UUID
            let clear_count: Int?
        }
        struct ClearUpsert: Encodable {
            let user_id: UUID
            let map_category: String
            let stage_number: Int
            let character_id: String?
            let survival_time_seconds: Int
            let final_level: Int
            let enemies_defeated: Int
            let cleared_at: String
            let clear_count: Int
        }
        struct ProgressRow: Decodable {
            let current_stage_number: Int
            let total_cleared_stages: Int
        }
        struct ProgressUpsert: Encodable {
            let user_id: UUID
            let map_category: String
            let current_stage_number: Int
            let total_cleared_stages: Int
            let updated_at: String
        }

        let existing: [ExistingClearRow] = try await client
            .from("survival_stage_clears")
            .select("id, clear_count")
            .eq("user_id", value: userId.uuidString)
            .eq("map_category", value: mapCategory.rawValue)
            .eq("stage_number", value: stageNumber)
            .limit(1)
            .execute()
            .value
        let isFirstClear = existing.isEmpty
        let priorClearCount: Int = {
            guard let row = existing.first, let c = row.clear_count, c >= 1 else { return 1 }
            return c
        }()
        let nextClearCount = isFirstClear ? 1 : priorClearCount + 1
        let nowIso = ISO8601DateFormatter().string(from: Date())

        try await client
            .from("survival_stage_clears")
            .upsert(
                ClearUpsert(
                    user_id: userId,
                    map_category: mapCategory.rawValue,
                    stage_number: stageNumber,
                    character_id: characterId,
                    survival_time_seconds: survivalTimeSeconds,
                    final_level: finalLevel,
                    enemies_defeated: enemiesDefeated,
                    cleared_at: nowIso,
                    clear_count: nextClearCount
                ),
                onConflict: "user_id,map_category,stage_number"
            )
            .execute()

        guard isFirstClear else { return false }

        let progressRows: [ProgressRow] = try await client
            .from("survival_stage_progress")
            .select("current_stage_number, total_cleared_stages")
            .eq("user_id", value: userId.uuidString)
            .eq("map_category", value: mapCategory.rawValue)
            .limit(1)
            .execute()
            .value
        let currentMax = progressRows.first?.current_stage_number ?? 1
        let currentTotal = progressRows.first?.total_cleared_stages ?? 0
        let nextStage = stageNumber + 1
        let newTotal = max(stageNumber, 0)
        let updatedCurrent = min(max(nextStage, currentMax), totalStages)
        let updatedTotal = max(newTotal, currentTotal)

        try await client
            .from("survival_stage_progress")
            .upsert(
                ProgressUpsert(
                    user_id: userId,
                    map_category: mapCategory.rawValue,
                    current_stage_number: updatedCurrent,
                    total_cleared_stages: updatedTotal,
                    updated_at: nowIso
                ),
                onConflict: "user_id,map_category"
            )
            .execute()

        return true
    }

    // MARK: - Daily Challenge Records

    func fetchDailyChallengeRecords(userId: UUID, difficulty: String, since: String) async throws -> [DailyChallengeRecordRow] {
        try await client
            .from("daily_challenge_records")
            .select("played_on, score, difficulty")
            .eq("user_id", value: userId.uuidString)
            .eq("difficulty", value: difficulty)
            .gte("played_on", value: since)
            .order("played_on")
            .execute()
            .value
    }

    // MARK: - Ear Training

    /// 耳コピバトル ステージの詳細 (フレーズ + ノート + コード + デモループ) を取得する。
    /// Web 版 [supabaseEarTraining.ts:fetchEarTrainingStageById](src/platform/supabaseEarTraining.ts) と同等。
    func fetchEarTrainingStageDetail(stageId: UUID) async throws -> EarTrainingStageDetail {
        let raw: EarTrainingStageDetail = try await client
            .from("ear_training_stages")
            .select(Self.earTrainingStageDetailSelect)
            .eq("id", value: stageId.uuidString)
            .single()
            .execute()
            .value
        let normalized = Self.normalizeStageDetail(raw)
        return try await Self.enrichEarTrainingPhrasePairAdlibIfNeeded(
            try await Self.enrichEarTrainingCompositeIfNeeded(normalized)
        )
    }

    /// 耳コピバトル ステージの詳細を slug で取得する (ログイン画面のデモ起動用)。
    func fetchEarTrainingStageDetailBySlug(slug: String) async throws -> EarTrainingStageDetail {
        let raw: EarTrainingStageDetail = try await client
            .from("ear_training_stages")
            .select(Self.earTrainingStageDetailSelect)
            .eq("slug", value: slug)
            .single()
            .execute()
            .value
        let normalized = Self.normalizeStageDetail(raw)
        return try await Self.enrichEarTrainingPhrasePairAdlibIfNeeded(
            try await Self.enrichEarTrainingCompositeIfNeeded(normalized)
        )
    }

    private static let earTrainingStageDetailSelect = """
    *,
    phrases:ear_training_phrases (
        *,
        notes:ear_training_phrase_notes (*),
        chords:ear_training_phrase_chords (
            *,
            quote:ear_training_phrase_chord_quotes (*)
        ),
        demo_loops:ear_training_phrase_demo_loops (*)
    ),
    chord_quiz_items:ear_training_chord_quiz_items (*)
    """

    static func normalizeStageDetail(_ raw: EarTrainingStageDetail) -> EarTrainingStageDetail {
        EarTrainingStageDetail(
            id: raw.id,
            slug: raw.slug,
            title: raw.title,
            titleEn: raw.titleEn,
            description: raw.description,
            descriptionEn: raw.descriptionEn,
            bpm: raw.bpm,
            beatsPerMeasure: raw.beatsPerMeasure,
            beatType: raw.beatType,
            loopMeasures: raw.loopMeasures,
            maxLoopsPerPhrase: raw.maxLoopsPerPhrase,
            countInBeats: raw.countInBeats,
            timeLimitSec: raw.timeLimitSec,
            playerHp: raw.playerHp,
            enemyHp: raw.enemyHp,
            perCorrectNoteDamage: raw.perCorrectNoteDamage,
            goodCompletionDamage: raw.goodCompletionDamage,
            greatCompletionDamage: raw.greatCompletionDamage,
            perfectCompletionDamage: raw.perfectCompletionDamage,
            missDamage: raw.missDamage,
            failDamage: raw.failDamage,
            perfectMaxMisses: raw.perfectMaxMisses,
            greatMaxMisses: raw.greatMaxMisses,
            backgroundTheme: raw.backgroundTheme,
            isActive: raw.isActive,
            mode: raw.mode,
            keyFifths: raw.keyFifths,
            phrases: raw.sortedPhrases(),
            chordVoicingSelfPaced: raw.chordVoicingSelfPaced,
            quizDurationSeconds: raw.quizDurationSeconds,
            quizQuestionOrder: raw.quizQuestionOrder,
            quizShowNotationInBattle: raw.quizShowNotationInBattle,
            hideChordNamesInBattle: raw.hideChordNamesInBattle,
            quizRequiredCorrectCount: raw.quizRequiredCorrectCount,
            showKeyboardHintsInBattle: raw.showKeyboardHintsInBattle,
            osmdTargetsFromScore: raw.osmdTargetsFromScore,
            practiceTranspose: raw.practiceTranspose,
            showScoreLyricsInBattle: raw.showScoreLyricsInBattle,
            isSwing: raw.isSwing,
            hammerLeadMeasures: raw.hammerLeadMeasures,
            osmdHpPasses: raw.osmdHpPasses,
            chordQuizItems: raw.sortedChordQuizItems(),
            chordVoicingCompositePhrase: raw.chordVoicingCompositePhrase,
            compositePhraseBootstrap: raw.compositePhraseBootstrap,
            phrasePairAdlibBootstrap: raw.phrasePairAdlibBootstrap,
            i18n: raw.i18n
        )
    }

    private struct EarTrainingCompositePhraseConfigRow: Decodable {
        let id: UUID
        let bgmUrl: String
        let keyFifths: Int

        enum CodingKeys: String, CodingKey {
            case id
            case bgmUrl = "bgm_url"
            case keyFifths = "key_fifths"
        }
    }

    private struct EarTrainingCompositePhraseSourceRow: Decodable {
        let sourcePhraseId: UUID

        enum CodingKeys: String, CodingKey {
            case sourcePhraseId = "source_phrase_id"
        }
    }

    private static func enrichEarTrainingCompositeIfNeeded(_ detail: EarTrainingStageDetail) async throws -> EarTrainingStageDetail {
        guard detail.chordVoicingCompositePhrase == true,
              detail.resolvedMode == .chordVoicing
        else {
            return detail
        }
        guard detail.compositePhraseBootstrap == nil else {
            return detail
        }

        let client = SupabaseService.shared.client

        let cfgRows: [EarTrainingCompositePhraseConfigRow] = try await client
            .from("ear_training_composite_phrase_config")
            .select("id,bgm_url,key_fifths")
            .eq("stage_id", value: detail.id.uuidString)
            .limit(1)
            .execute()
            .value
        guard let cfg = cfgRows.first else {
            return detail
        }

        let sourceRows: [EarTrainingCompositePhraseSourceRow] = try await client
            .from("ear_training_composite_phrase_sources")
            .select("source_phrase_id")
            .eq("config_id", value: cfg.id.uuidString)
            .order("sort_order")
            .execute()
            .value
        guard !sourceRows.isEmpty else {
            return detail
        }

        let orderedPhraseIds = sourceRows.map(\.sourcePhraseId)
        let bootstrap = EarTrainingCompositePhraseAdapter.buildBootstrap(
            stagePhrases: detail.sortedPhrases(),
            bgmUrl: cfg.bgmUrl,
            keyFifths: cfg.keyFifths,
            sourcePhraseIdsOrdered: orderedPhraseIds
        )

        return EarTrainingStageDetail(
            id: detail.id,
            slug: detail.slug,
            title: detail.title,
            titleEn: detail.titleEn,
            description: detail.description,
            descriptionEn: detail.descriptionEn,
            bpm: detail.bpm,
            beatsPerMeasure: detail.beatsPerMeasure,
            beatType: detail.beatType,
            loopMeasures: detail.loopMeasures,
            maxLoopsPerPhrase: detail.maxLoopsPerPhrase,
            countInBeats: detail.countInBeats,
            timeLimitSec: detail.timeLimitSec,
            playerHp: detail.playerHp,
            enemyHp: detail.enemyHp,
            perCorrectNoteDamage: detail.perCorrectNoteDamage,
            goodCompletionDamage: detail.goodCompletionDamage,
            greatCompletionDamage: detail.greatCompletionDamage,
            perfectCompletionDamage: detail.perfectCompletionDamage,
            missDamage: detail.missDamage,
            failDamage: detail.failDamage,
            perfectMaxMisses: detail.perfectMaxMisses,
            greatMaxMisses: detail.greatMaxMisses,
            backgroundTheme: detail.backgroundTheme,
            isActive: detail.isActive,
            mode: detail.mode,
            keyFifths: detail.keyFifths,
            phrases: detail.phrases,
            chordVoicingSelfPaced: detail.chordVoicingSelfPaced,
            quizDurationSeconds: detail.quizDurationSeconds,
            quizQuestionOrder: detail.quizQuestionOrder,
            quizShowNotationInBattle: detail.quizShowNotationInBattle,
            hideChordNamesInBattle: detail.hideChordNamesInBattle,
            quizRequiredCorrectCount: detail.quizRequiredCorrectCount,
            showKeyboardHintsInBattle: detail.showKeyboardHintsInBattle,
            osmdTargetsFromScore: detail.osmdTargetsFromScore,
            practiceTranspose: detail.practiceTranspose,
            showScoreLyricsInBattle: detail.showScoreLyricsInBattle,
            isSwing: detail.isSwing,
            hammerLeadMeasures: detail.hammerLeadMeasures,
            osmdHpPasses: detail.osmdHpPasses,
            chordQuizItems: detail.chordQuizItems,
            chordVoicingCompositePhrase: detail.chordVoicingCompositePhrase,
            compositePhraseBootstrap: bootstrap,
            phrasePairAdlibBootstrap: detail.phrasePairAdlibBootstrap,
            i18n: detail.i18n
        )
    }

    private struct EarTrainingPhrasePairAdlibConfigRow: Decodable {
        let id: UUID
        let bgmUrl: String
        let keyFifths: Int
        let loopDurationSec: Double

        enum CodingKeys: String, CodingKey {
            case id
            case bgmUrl = "bgm_url"
            case keyFifths = "key_fifths"
            case loopDurationSec = "loop_duration_sec"
        }
    }

    private struct EarTrainingPhrasePairAdlibStepRow: Decodable {
        let id: UUID
        let orderIndex: Int
        let chordName: String
        let patternGroupId: UUID
        let measureNumber: Int?
        let startTimeSec: Double
        let endTimeSec: Double
        let quote: String?
        let inputDisabled: Bool

        enum CodingKeys: String, CodingKey {
            case id
            case orderIndex = "order_index"
            case chordName = "chord_name"
            case patternGroupId = "pattern_group_id"
            case measureNumber = "measure_number"
            case startTimeSec = "start_time_sec"
            case endTimeSec = "end_time_sec"
            case quote
            case inputDisabled = "input_disabled"
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(UUID.self, forKey: .id)
            orderIndex = try c.decode(Int.self, forKey: .orderIndex)
            chordName = try c.decode(String.self, forKey: .chordName)
            patternGroupId = try c.decode(UUID.self, forKey: .patternGroupId)
            measureNumber = try c.decodeIfPresent(Int.self, forKey: .measureNumber)
            startTimeSec = try c.decode(Double.self, forKey: .startTimeSec)
            endTimeSec = try c.decode(Double.self, forKey: .endTimeSec)
            quote = try c.decodeIfPresent(String.self, forKey: .quote)
            inputDisabled = try c.decodeIfPresent(Bool.self, forKey: .inputDisabled) ?? false
        }
    }

    private struct EarTrainingAdlibPatternRow: Decodable {
        let id: UUID
        let groupId: UUID
        let label: String
        let pcs: [Int]
        let familyId: String
        let carryTailLength: Int
        let priority: Int
        let sortOrder: Int
        let voicing: [String]?
        let voicingStaves: [Int]?

        enum CodingKeys: String, CodingKey {
            case id
            case groupId = "group_id"
            case label
            case pcs
            case familyId = "family_id"
            case carryTailLength = "carry_tail_length"
            case priority
            case sortOrder = "sort_order"
            case voicing
            case voicingStaves = "voicing_staves"
        }
    }

    private static func enrichEarTrainingPhrasePairAdlibIfNeeded(_ detail: EarTrainingStageDetail) async throws -> EarTrainingStageDetail {
        guard detail.resolvedMode == .phrasePairAdlib else {
            return detail
        }
        guard detail.phrasePairAdlibBootstrap == nil else {
            return detail
        }

        let client = SupabaseService.shared.client

        let cfgRows: [EarTrainingPhrasePairAdlibConfigRow] = try await client
            .from("ear_training_phrase_pair_adlib_config")
            .select("id,bgm_url,key_fifths,loop_duration_sec")
            .eq("stage_id", value: detail.id.uuidString)
            .limit(1)
            .execute()
            .value
        guard let cfg = cfgRows.first else {
            return detail
        }

        let stepRows: [EarTrainingPhrasePairAdlibStepRow] = try await client
            .from("ear_training_phrase_pair_adlib_steps")
            .select("id,order_index,chord_name,pattern_group_id,measure_number,start_time_sec,end_time_sec,quote,input_disabled")
            .eq("config_id", value: cfg.id.uuidString)
            .order("order_index")
            .execute()
            .value
        guard !stepRows.isEmpty else {
            return detail
        }

        let groupIds = Array(Set(stepRows.map(\.patternGroupId)))
        let patternRows: [EarTrainingAdlibPatternRow] = try await client
            .from("ear_training_adlib_patterns")
            .select("id,group_id,label,pcs,family_id,carry_tail_length,priority,sort_order,voicing,voicing_staves")
            .in("group_id", values: groupIds.map(\.uuidString))
            .order("sort_order")
            .execute()
            .value
        guard !patternRows.isEmpty else {
            return detail
        }

        var patternsByGroupId: [UUID: [EarTrainingPhrasePairEngine.Pattern]] = [:]
        for row in patternRows.sorted(by: { $0.sortOrder < $1.sortOrder }) {
            let pattern = EarTrainingPhrasePairEngine.Pattern(
                id: row.id.uuidString,
                label: row.label,
                pcs: row.pcs.map { (($0 % 12) + 12) % 12 },
                familyId: row.familyId,
                carryTailLength: row.carryTailLength,
                priority: row.priority,
                voicing: row.voicing?.isEmpty == false ? row.voicing : nil,
                voicingStaves: row.voicingStaves?.isEmpty == false ? row.voicingStaves : nil
            )
            patternsByGroupId[row.groupId, default: []].append(pattern)
        }

        let steps = stepRows.map {
            let quoteTrimmed = ($0.quote ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return EarTrainingPhrasePairAdlibStep(
                id: $0.id,
                orderIndex: $0.orderIndex,
                chordName: $0.chordName,
                patternGroupId: $0.patternGroupId,
                measureNumber: $0.measureNumber,
                startTimeSec: $0.startTimeSec,
                endTimeSec: $0.endTimeSec,
                quote: quoteTrimmed.isEmpty ? nil : quoteTrimmed,
                inputDisabled: $0.inputDisabled
            )
        }

        let bootstrap = EarTrainingPhrasePairAdlibBootstrap(
            bgmUrl: cfg.bgmUrl,
            keyFifths: cfg.keyFifths,
            loopDurationSec: cfg.loopDurationSec,
            steps: steps,
            patternsByGroupId: patternsByGroupId
        )

        return EarTrainingStageDetail(
            id: detail.id,
            slug: detail.slug,
            title: detail.title,
            titleEn: detail.titleEn,
            description: detail.description,
            descriptionEn: detail.descriptionEn,
            bpm: detail.bpm,
            beatsPerMeasure: detail.beatsPerMeasure,
            beatType: detail.beatType,
            loopMeasures: detail.loopMeasures,
            maxLoopsPerPhrase: detail.maxLoopsPerPhrase,
            countInBeats: detail.countInBeats,
            timeLimitSec: detail.timeLimitSec,
            playerHp: detail.playerHp,
            enemyHp: detail.enemyHp,
            perCorrectNoteDamage: detail.perCorrectNoteDamage,
            goodCompletionDamage: detail.goodCompletionDamage,
            greatCompletionDamage: detail.greatCompletionDamage,
            perfectCompletionDamage: detail.perfectCompletionDamage,
            missDamage: detail.missDamage,
            failDamage: detail.failDamage,
            perfectMaxMisses: detail.perfectMaxMisses,
            greatMaxMisses: detail.greatMaxMisses,
            backgroundTheme: detail.backgroundTheme,
            isActive: detail.isActive,
            mode: detail.mode,
            keyFifths: detail.keyFifths,
            phrases: detail.phrases,
            chordVoicingSelfPaced: detail.chordVoicingSelfPaced,
            quizDurationSeconds: detail.quizDurationSeconds,
            quizQuestionOrder: detail.quizQuestionOrder,
            quizShowNotationInBattle: detail.quizShowNotationInBattle,
            hideChordNamesInBattle: detail.hideChordNamesInBattle,
            quizRequiredCorrectCount: detail.quizRequiredCorrectCount,
            showKeyboardHintsInBattle: detail.showKeyboardHintsInBattle,
            osmdTargetsFromScore: detail.osmdTargetsFromScore,
            practiceTranspose: detail.practiceTranspose,
            showScoreLyricsInBattle: detail.showScoreLyricsInBattle,
            isSwing: detail.isSwing,
            hammerLeadMeasures: detail.hammerLeadMeasures,
            osmdHpPasses: detail.osmdHpPasses,
            chordQuizItems: detail.chordQuizItems,
            chordVoicingCompositePhrase: detail.chordVoicingCompositePhrase,
            compositePhraseBootstrap: detail.compositePhraseBootstrap,
            phrasePairAdlibBootstrap: bootstrap,
            i18n: detail.i18n
        )
    }

    /// 耳コピバトルでクリアした際にレッスン要件進捗を更新する。
    /// Web 版 [supabaseLessonRequirements.ts:updateLessonRequirementProgress](src/platform/supabaseLessonRequirements.ts) の
    /// `sourceType: 'ear_training'` パスと等価。`p_song_id` には `lesson_songs.id` (= lessonSongId) を渡す。
    @discardableResult
    func recordEarTrainingLessonProgress(
        lessonId: UUID,
        lessonSongId: UUID,
        rank: String,
        clearConditions: LessonClearConditions?
    ) async throws -> Bool {
        let userId = try await currentUserId()

        struct RpcParams: Encodable {
            let p_user_id: UUID
            let p_lesson_id: UUID
            let p_song_id: UUID
            let p_rank: String
            let p_clear_conditions: LessonClearConditions
        }

        let conditions = clearConditions ?? LessonClearConditions(
            key: nil, speed: nil, rank: rank, count: 1,
            notationSetting: nil, requiresDays: false, dailyCount: nil
        )

        let params = RpcParams(
            p_user_id: userId,
            p_lesson_id: lessonId,
            p_song_id: lessonSongId,
            p_rank: rank,
            p_clear_conditions: conditions
        )

        let result: Bool = try await client
            .rpc("update_lesson_requirement_progress", params: params)
            .execute()
            .value
        return result
    }

    /// コーチングの目標セット課題を、この lesson_song 行だけクリアする。
    func recordCoachingGoalSetLessonClear(lessonSongId: UUID) async throws -> Bool {
        struct RpcParams: Encodable {
            let p_lesson_song_id: UUID
        }
        let result: Bool = try await client
            .rpc("record_coaching_goal_set_lesson_clear", params: RpcParams(p_lesson_song_id: lessonSongId))
            .execute()
            .value
        return result
    }

    func fetchCoachingEntitlement() async -> CoachingEntitlementLookup {
        do {
            let state: String = try await client.rpc("fetch_own_coaching_entitlement").execute().value
            return CoachingEntitlementLookup(failed: false, entitlementState: state)
        } catch {
            return CoachingEntitlementLookup(failed: true, entitlementState: nil)
        }
    }

    func forceClearCoachingLesson(targetUserId: UUID, lessonId: UUID) async throws {
        struct Params: Encodable {
            let p_target_user_id: UUID
            let p_lesson_id: UUID
        }
        struct Result: Decodable {
            let ok: Bool
        }
        let result: Result = try await client
            .rpc(
                "force_clear_coaching_lesson",
                params: Params(p_target_user_id: targetUserId, p_lesson_id: lessonId)
            )
            .execute()
            .value
        if !result.ok {
            throw SupabaseServiceError.invalidResponse
        }
    }

    func unlockFollowingContentAfterLessonClear(userId: UUID, courseId: UUID, blockNumber: Int) async {
        struct CheckParams: Encodable {
            let p_user_id: UUID
            let p_course_id: UUID
            let p_block_number: Int
        }
        struct UnlockParams: Encodable {
            let p_user_id: UUID
            let p_course_id: UUID
            let p_completed_block: Int
        }
        let blockComplete: Bool = (try? await client
            .rpc(
                "check_block_completion",
                params: CheckParams(
                    p_user_id: userId,
                    p_course_id: courseId,
                    p_block_number: blockNumber
                )
            )
            .execute()
            .value) ?? false
        if blockComplete {
            _ = try? await client
                .rpc(
                    "unlock_next_block",
                    params: UnlockParams(
                        p_user_id: userId,
                        p_course_id: courseId,
                        p_completed_block: blockNumber
                    )
                )
                .execute()
        }
        struct DependentParams: Encodable {
            let p_user_id: UUID
        }
        _ = try? await client
            .rpc("unlock_dependent_courses", params: DependentParams(p_user_id: userId))
            .execute()
    }

    struct AdminProfileHit: Decodable, Identifiable, Sendable {
        let id: UUID
        let nickname: String
        let email: String
    }

    func searchProfilesForAdmin(query: String) async throws -> [AdminProfileHit] {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 2 else { return [] }
        let safe = trimmed
            .replacingOccurrences(of: "%", with: "")
            .replacingOccurrences(of: "_", with: "")
            .replacingOccurrences(of: ",", with: "")
            .replacingOccurrences(of: "(", with: "")
            .replacingOccurrences(of: ")", with: "")
        guard safe.count >= 2 else { return [] }
        return try await client
            .from("profiles")
            .select("id,nickname,email")
            .or("nickname.ilike.%\(safe)%,email.ilike.%\(safe)%")
            .limit(20)
            .execute()
            .value
    }

    /// 動画視聴課題クリア時のレッスン要件進捗更新。
    /// Web `sourceType: 'video_lesson'` と等価。`p_rank` は常に `"S"`。
    @discardableResult
    func recordVideoLessonProgress(
        lessonId: UUID,
        lessonSongId: UUID,
        clearConditions: LessonClearConditions?
    ) async throws -> Bool {
        try await recordEarTrainingLessonProgress(
            lessonId: lessonId,
            lessonSongId: lessonSongId,
            rank: "S",
            clearConditions: clearConditions
        )
    }

    func recordEarTrainingTutorialOsmdSceneResult(
        lessonSongId: UUID,
        scriptId: String,
        sceneIndex: Int,
        requiredLoops: Int,
        noteHitRatio: Double
    ) async throws {
        let userId = try await currentUserId()

        struct RpcParams: Encodable {
            let p_user_id: UUID
            let p_lesson_song_id: UUID
            let p_script_id: String
            let p_scene_index: Int
            let p_required_loops: Int
            let p_note_hit_ratio: Double
        }

        let params = RpcParams(
            p_user_id: userId,
            p_lesson_song_id: lessonSongId,
            p_script_id: scriptId,
            p_scene_index: sceneIndex,
            p_required_loops: requiredLoops,
            p_note_hit_ratio: noteHitRatio
        )

        try await client
            .rpc("record_ear_training_tutorial_osmd_scene_result", params: params)
            .execute()
    }

    func fetchVideoLessonStage(id: UUID) async throws -> VideoLessonStageSummary? {
        let rows: [VideoLessonStageSummary] = try await client
            .from("video_lesson_stages")
            .select(
                """
                id,
                slug,
                title,
                title_en,
                i18n,
                video_url,
                video_url_en,
                duration_sec,
                duration_en_sec,
                thumbnail_url,
                thumbnail_url_en,
                required_watch_ratio
                """
            )
            .eq("id", value: id.uuidString)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func fetchBalloonRushStageById(_ id: UUID) async throws -> BalloonRushStageDefinition? {
        let row: BalloonRushStageRow = try await client
            .from("balloon_rush_stages")
            .select()
            .eq("id", value: id.uuidString)
            .single()
            .execute()
            .value
        return row.toDefinition()
    }

    func fetchBalloonRushPlayDialogue(stageId: UUID) async -> SurvivalStageIntroScriptPayload? {
        struct Row: Decodable {
            let script: SurvivalStageIntroScriptPayload
        }
        do {
            let rows: [Row] = try await client
                .from("balloon_rush_play_dialogues")
                .select("script")
                .eq("stage_id", value: stageId.uuidString)
                .eq("is_active", value: true)
                .limit(1)
                .execute()
                .value
            return rows.first?.script
        } catch {
            return nil
        }
    }

    // MARK: - Player track XP (separate from diary `profiles.xp` / `profiles.level`)

    struct PlayerXpLevelPayload: Equatable {
        let level: Int
        let totalXp: Int64
        let inLevelXp: Int
        let nextLevelXp: Int
    }

    private struct PlayerXpStateRaw: Decodable {
        let error: String?
        let total_xp: Int64?
        let level: Int?
        let in_level_xp: Int?
        let next_level_xp: Int?
    }

    private struct PlayerXpAwardRaw: Decodable {
        let error: String?
        let gained_xp: Int?
        let duplicate: Bool?
        let previous_level: Int?
        let new_level: Int?
        let leveled_up: Bool?
        let total_xp: Int64?
        let in_level_xp: Int?
        let next_level_xp: Int?
    }

    private struct AwardPlayerXpParams: Encodable {
        let p_reason: String
        let p_source_id: String
        let p_amount: Int
    }

    private struct EmptyRpcParams: Encodable {}

    func fetchPlayerLevelState() async throws -> PlayerXpLevelPayload {
        let raw: PlayerXpStateRaw = try await client
            .rpc("get_player_level_state", params: EmptyRpcParams())
            .execute()
            .value

        if let err = raw.error, !err.isEmpty {
            throw SupabaseServiceError.serverError(statusCode: 400, message: err)
        }
        guard let level = raw.level, let total = raw.total_xp, let inLv = raw.in_level_xp, let next = raw.next_level_xp else {
            throw SupabaseServiceError.invalidResponse
        }
        return PlayerXpLevelPayload(level: level, totalXp: total, inLevelXp: inLv, nextLevelXp: next)
    }

    func awardPlayerXp(reason: String, sourceId: String, amount: Int) async throws -> PlayerXpAwardPayload {
        let params = AwardPlayerXpParams(
            p_reason: reason,
            p_source_id: sourceId.trimmingCharacters(in: .whitespacesAndNewlines),
            p_amount: amount
        )
        let raw: PlayerXpAwardRaw = try await client
            .rpc("award_player_xp", params: params)
            .execute()
            .value

        if let err = raw.error, !err.isEmpty {
            throw SupabaseServiceError.serverError(statusCode: 400, message: err)
        }
        guard
            let gained = raw.gained_xp,
            let prev = raw.previous_level,
            let newLv = raw.new_level,
            let total = raw.total_xp,
            let inLv = raw.in_level_xp,
            let next = raw.next_level_xp
        else {
            throw SupabaseServiceError.invalidResponse
        }
        return PlayerXpAwardPayload(
            gainedXp: gained,
            duplicate: raw.duplicate ?? false,
            previousLevel: prev,
            newLevel: newLv,
            leveledUp: raw.leveled_up ?? false,
            totalXp: total,
            inLevelXp: inLv,
            nextLevelXp: next
        )
    }

    /// Award payload already validated (no `error` field).
    struct PlayerXpAwardPayload: Equatable {
        let gainedXp: Int
        let duplicate: Bool
        let previousLevel: Int
        let newLevel: Int
        let leveledUp: Bool
        let totalXp: Int64
        let inLevelXp: Int
        let nextLevelXp: Int
    }

    // MARK: - Achievement Badges

    struct UserBadgeRow: Codable, Equatable, Sendable {
        let badgeId: String
        let earnedAt: String

        enum CodingKeys: String, CodingKey {
            case badgeId = "badge_id"
            case earnedAt = "earned_at"
        }
    }

    struct BadgeI18nRow: Decodable, Sendable {
        let id: String
        let i18n: L10n.LocalizedI18nMap?

        enum CodingKeys: String, CodingKey {
            case id, i18n
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            id = try container.decode(String.self, forKey: .id)
            i18n = L10n.decodeI18n(from: container, forKey: .i18n)
        }
    }

    func fetchBadgeI18nCatalog() async throws -> [BadgeI18nRow] {
        try await client
            .from("badges")
            .select("id, i18n")
            .execute()
            .value
    }

    private struct BadgeGrantParams: Encodable {
        let p_event: String
        let p_map_category: String?
        let p_stage_number: Int?
        let p_player_level: Int?
        let p_mode: String?
        let p_tier: String?
    }

    func fetchUserBadges(userId: UUID) async throws -> [UserBadgeRow] {
        try await client
            .from("user_badges")
            .select("badge_id, earned_at")
            .eq("user_id", value: userId.uuidString)
            .order("earned_at")
            .execute()
            .value
    }

    func grantUserBadgesForEvent(
        event: String,
        mapCategory: String? = nil,
        stageNumber: Int? = nil,
        playerLevel: Int? = nil,
        mode: String? = nil,
        tier: String? = nil
    ) async throws -> [UserBadgeRow] {
        #if DEBUG
        if QAHarness.isActive {
            return []
        }
        #endif
        let params = BadgeGrantParams(
            p_event: event,
            p_map_category: mapCategory,
            p_stage_number: stageNumber,
            p_player_level: playerLevel,
            p_mode: mode,
            p_tier: tier
        )
        return try await client
            .rpc("grant_user_badges_for_event", params: params)
            .execute()
            .value
    }

    func syncUserBadges() async throws -> [UserBadgeRow] {
        try await grantUserBadgesForEvent(event: "sync")
    }

    // MARK: - Discord

    func fetchMyDiscordMembership(userId: UUID) async throws -> DiscordMembership? {
        let rows: [DiscordMembership] = try await client
            .from("discord_memberships")
            .select("user_id, discord_user_id, guild_id")
            .eq("user_id", value: userId.uuidString)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func fetchMyDiscordAccess() async -> Bool {
        do {
            return try await client.rpc("caller_can_access_discord").execute().value
        } catch {
            return false
        }
    }

    func startDiscordLink(locale: AppLocale) async throws -> URL {
        let token = try await accessToken()
        let url = Config.supabaseURL
            .appendingPathComponent("functions")
            .appendingPathComponent("v1")
            .appendingPathComponent("discord-link-start")

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        struct Body: Encodable {
            let locale: String
            let client: String
        }
        request.httpBody = try JSONEncoder().encode(Body(locale: locale.rawValue, client: "ios"))

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw SupabaseServiceError.invalidResponse
        }
        if httpResponse.statusCode != 200 {
            struct ErrorBody: Decodable { let error: String? }
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
                ?? String(data: data, encoding: .utf8)
                ?? "Unknown error"
            throw SupabaseServiceError.serverError(statusCode: httpResponse.statusCode, message: message)
        }

        struct LinkResponse: Decodable {
            let authorize_url: String
        }
        let payload = try JSONDecoder().decode(LinkResponse.self, from: data)
        guard let authorizeUrl = URL(string: payload.authorize_url) else {
            throw SupabaseServiceError.invalidResponse
        }
        return authorizeUrl
    }

    // MARK: - Account Deletion

    func deleteAccount() async throws {
        let token = try await accessToken()

        let url = Config.supabaseURL
            .appendingPathComponent("functions")
            .appendingPathComponent("v1")
            .appendingPathComponent("delete-account")

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let (data, response) = try await URLSession.shared.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw SupabaseServiceError.invalidResponse
        }

        if httpResponse.statusCode != 200 {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw SupabaseServiceError.serverError(statusCode: httpResponse.statusCode, message: body)
        }
    }

    // MARK: - Defense mode

    func invalidateDefenseStageCache() {
        defenseLaunchCache.lock.lock()
        defenseLaunchCache.stages.removeAll(keepingCapacity: false)
        defenseLaunchCache.lock.unlock()
    }

    func invalidateSurvivalLaunchCache() {
        survivalLaunchCache.lock.lock()
        survivalLaunchCache.phrases.removeAll(keepingCapacity: false)
        survivalLaunchCache.configs.removeAll(keepingCapacity: false)
        survivalLaunchCache.lock.unlock()
    }

    func preloadDefenseDifficultyTable() async {
        defenseLaunchCache.lock.lock()
        let alreadyLoaded = !defenseLaunchCache.difficulties.isEmpty
        defenseLaunchCache.lock.unlock()
        if alreadyLoaded { return }
        struct Row: Decodable {
            let attack_trigger: String
            let level: Int
            let enemy_hp: Int
            let spawn_interval_sec: Double
            let max_enemies: Int
            let enemy_speed_px_per_sec: Double
            let enemy_damage: Int
            let attack_interval_sec: Double
            let attack_range_px: Double
        }
        guard let rows: [Row] = try? await client
            .from("defense_difficulty_levels")
            .select("""
                attack_trigger, level, enemy_hp, spawn_interval_sec, max_enemies,
                enemy_speed_px_per_sec, enemy_damage, attack_interval_sec, attack_range_px
            """)
            .execute()
            .value
        else { return }
        defenseLaunchCache.lock.lock()
        for row in rows {
            defenseLaunchCache.difficulties["\(row.attack_trigger):\(row.level)"] = DefenseDifficultyDefinition(
                level: row.level,
                enemyHp: row.enemy_hp,
                spawnIntervalSec: row.spawn_interval_sec,
                maxEnemies: row.max_enemies,
                enemySpeedPxPerSec: row.enemy_speed_px_per_sec,
                enemyDamage: row.enemy_damage,
                attackIntervalSec: row.attack_interval_sec,
                attackRangePx: row.attack_range_px
            )
        }
        defenseLaunchCache.lock.unlock()
    }

    func preloadDefenseStage(stageId: String) async {
        guard let stage = try? await fetchDefenseStageDetail(stageId: stageId) else { return }
        let urls = stage.phrases.prefix(2).compactMap { URL(string: $0.audioUrl) }.filter { !$0.absoluteString.isEmpty }
        guard !urls.isEmpty else { return }
        try? await DefenseBackingAudio.shared.preload(urls: Array(urls))
    }

    func fetchDefenseStageDetail(stageId: String) async throws -> DefenseStageDefinition? {
        defenseLaunchCache.lock.lock()
        let cachedStage = defenseLaunchCache.stages[stageId]
        defenseLaunchCache.lock.unlock()
        if let cachedStage { return cachedStage }
        let loaded = try await loadDefenseStageDetail(stageId: stageId)
        if let loaded {
            defenseLaunchCache.lock.lock()
            defenseLaunchCache.stages[stageId] = loaded
            defenseLaunchCache.lock.unlock()
        }
        return loaded
    }

    private func loadDefenseStageDetail(stageId: String) async throws -> DefenseStageDefinition? {
        struct StageRow: Decodable {
            let id: String
            let slug: String
            let stage_number: Int
            let title: String
            let title_en: String
            let i18n: L10n.LocalizedI18nMap?
            let bpm: Double
            let beats_per_bar: Int
            let phrase_bars: Int
            let audio_loop_bars: Int?
            let call_response_bars: Int?
            let call_response_response_bars: Int?
            let call_response_laps: Int?
            let progression_bars: Int?
            let audio_registration_mode: String
            let audio_url: String?
            let melody_audio_url: String?
            let staff_layout: String
            let attack_trigger: String
            let key_fifths: Int
            let required_completion_count: Int
            let difficulty_level: Int
            let survive_seconds: Int
            let player_hp: Int
            let production_staff_hint_mode: String
            let production_keyboard_hint_mode: String
            let play_style: String?
            let voicing_key_mode: String?
            let voicing_drill: DefenseVoicingDrill?
            let question_drill: DefenseQuestionDrill?
            let answer_layout: DefenseAnswerLayout?
            let voicing_lowest_key: String?
            let voicing_start_key: String?
            let voicing_min_lowest_note: String?
            let play_root_on_chord_change: Bool?
        }
        struct PhraseRow: Decodable {
            let id: String
            let order_index: Int
            let title: String
            let audio_url: String?
            let loop_start_measure: Int?
            let loop_end_measure: Int?
            let key_fifths: Int?
            let required_completion_count: Int?
        }
        struct ChordRow: Decodable {
            let id: String
            let phrase_id: String
            let order_index: Int
            let chord_name: String
            let measure_number: Int
        }
        struct NoteRow: Decodable {
            let chord_id: String
            let order_index: Int
            let pitch_midi: Int
            let pitch_class: Int
            let note_name: String
            let staff: Int
            let step_index: Int?
            let staff_chord_name: String?
        }
        struct ProgressionChordRow: Decodable {
            let order_index: Int
            let chord_name: String
            let measure_number: Int
            let beat_offset: Int
            let duration_beats: Int
        }
        struct NestedChordRow: Decodable {
            let id: String
            let order_index: Int
            let chord_name: String
            let measure_number: Int
            let defense_phrase_chord_notes: [NoteRow]
        }
        struct NestedPhraseRow: Decodable {
            let id: String
            let order_index: Int
            let title: String
            let audio_url: String?
            let loop_start_measure: Int?
            let loop_end_measure: Int?
            let key_fifths: Int?
            let required_completion_count: Int?
            let defense_phrase_chords: [NestedChordRow]
        }
        struct NestedStageRow: Decodable {
            let id: String
            let slug: String
            let stage_number: Int
            let title: String
            let title_en: String
            let i18n: L10n.LocalizedI18nMap?
            let bpm: Double
            let beats_per_bar: Int
            let phrase_bars: Int
            let audio_loop_bars: Int?
            let call_response_bars: Int?
            let call_response_response_bars: Int?
            let call_response_laps: Int?
            let progression_bars: Int?
            let audio_registration_mode: String
            let audio_url: String?
            let melody_audio_url: String?
            let staff_layout: String
            let attack_trigger: String
            let key_fifths: Int
            let required_completion_count: Int
            let difficulty_level: Int
            let survive_seconds: Int
            let player_hp: Int
            let production_staff_hint_mode: String
            let production_keyboard_hint_mode: String
            let play_style: String?
            let voicing_key_mode: String?
            let voicing_drill: DefenseVoicingDrill?
            let question_drill: DefenseQuestionDrill?
            let answer_layout: DefenseAnswerLayout?
            let voicing_lowest_key: String?
            let voicing_start_key: String?
            let voicing_min_lowest_note: String?
            let play_root_on_chord_change: Bool?
            let defense_phrases: [NestedPhraseRow]
            let defense_stage_progression_chords: [ProgressionChordRow]

            enum CodingKeys: String, CodingKey {
                case id, slug, stage_number, title, title_en, i18n, bpm, beats_per_bar, phrase_bars
                case audio_loop_bars, call_response_bars, call_response_response_bars, call_response_laps
                case progression_bars, audio_registration_mode, audio_url, melody_audio_url
                case staff_layout, attack_trigger, key_fifths, required_completion_count, difficulty_level
                case survive_seconds, player_hp, production_staff_hint_mode, production_keyboard_hint_mode
                case play_style, voicing_key_mode, voicing_drill, question_drill, answer_layout
                case voicing_lowest_key, voicing_start_key, voicing_min_lowest_note, play_root_on_chord_change
                case defense_phrases, defense_stage_progression_chords
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(String.self, forKey: .id)
                slug = try c.decode(String.self, forKey: .slug)
                stage_number = try c.decode(Int.self, forKey: .stage_number)
                title = try c.decode(String.self, forKey: .title)
                title_en = try c.decode(String.self, forKey: .title_en)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
                bpm = try c.decode(Double.self, forKey: .bpm)
                beats_per_bar = try c.decode(Int.self, forKey: .beats_per_bar)
                phrase_bars = try c.decode(Int.self, forKey: .phrase_bars)
                audio_loop_bars = try c.decodeIfPresent(Int.self, forKey: .audio_loop_bars)
                call_response_bars = try c.decodeIfPresent(Int.self, forKey: .call_response_bars)
                call_response_response_bars = try c.decodeIfPresent(Int.self, forKey: .call_response_response_bars)
                call_response_laps = try c.decodeIfPresent(Int.self, forKey: .call_response_laps)
                progression_bars = try c.decodeIfPresent(Int.self, forKey: .progression_bars)
                audio_registration_mode = try c.decode(String.self, forKey: .audio_registration_mode)
                audio_url = try c.decodeIfPresent(String.self, forKey: .audio_url)
                melody_audio_url = try c.decodeIfPresent(String.self, forKey: .melody_audio_url)
                staff_layout = try c.decode(String.self, forKey: .staff_layout)
                attack_trigger = try c.decode(String.self, forKey: .attack_trigger)
                key_fifths = try c.decode(Int.self, forKey: .key_fifths)
                required_completion_count = try c.decode(Int.self, forKey: .required_completion_count)
                difficulty_level = try c.decode(Int.self, forKey: .difficulty_level)
                survive_seconds = try c.decode(Int.self, forKey: .survive_seconds)
                player_hp = try c.decode(Int.self, forKey: .player_hp)
                production_staff_hint_mode = try c.decode(String.self, forKey: .production_staff_hint_mode)
                production_keyboard_hint_mode = try c.decode(String.self, forKey: .production_keyboard_hint_mode)
                play_style = try c.decodeIfPresent(String.self, forKey: .play_style)
                voicing_key_mode = try c.decodeIfPresent(String.self, forKey: .voicing_key_mode)
                voicing_drill = try c.decodeIfPresent(DefenseVoicingDrill.self, forKey: .voicing_drill)
                question_drill = try c.decodeIfPresent(DefenseQuestionDrill.self, forKey: .question_drill)
                answer_layout = try c.decodeIfPresent(DefenseAnswerLayout.self, forKey: .answer_layout)
                voicing_lowest_key = try c.decodeIfPresent(String.self, forKey: .voicing_lowest_key)
                voicing_start_key = try c.decodeIfPresent(String.self, forKey: .voicing_start_key)
                voicing_min_lowest_note = try c.decodeIfPresent(String.self, forKey: .voicing_min_lowest_note)
                play_root_on_chord_change = try c.decodeIfPresent(Bool.self, forKey: .play_root_on_chord_change)
                defense_phrases = try c.decode([NestedPhraseRow].self, forKey: .defense_phrases)
                defense_stage_progression_chords = try c.decode([ProgressionChordRow].self, forKey: .defense_stage_progression_chords)
            }
        }

        let legacyProjection = """
                id, slug, stage_number, title, title_en, i18n, bpm, beats_per_bar, phrase_bars,
                audio_loop_bars, call_response_bars, call_response_response_bars, call_response_laps,
                progression_bars, audio_registration_mode, audio_url, melody_audio_url,
                staff_layout, attack_trigger, key_fifths, required_completion_count, difficulty_level,
                survive_seconds, player_hp, production_staff_hint_mode, production_keyboard_hint_mode,
                play_style, voicing_key_mode, voicing_lowest_key, voicing_start_key,
                voicing_min_lowest_note, play_root_on_chord_change,
                defense_phrases (
                    id, order_index, title, audio_url,
                    loop_start_measure, loop_end_measure,
                    key_fifths, required_completion_count,
                    defense_phrase_chords (
                        id, order_index, chord_name, measure_number,
                        defense_phrase_chord_notes (
                            chord_id, order_index, pitch_midi, pitch_class, note_name, staff, step_index, staff_chord_name
                        )
                    )
                ),
                defense_stage_progression_chords (
                    order_index, chord_name, measure_number, beat_offset, duration_beats
                )
            """
        let voicingProjection = legacyProjection.replacingOccurrences(
            of: "play_style, voicing_key_mode,",
            with: "play_style, voicing_key_mode, voicing_drill,"
        )
        let projection = voicingProjection.replacingOccurrences(
            of: "voicing_drill,",
            with: "voicing_drill, question_drill, answer_layout,"
        )
        func fetchStages(_ columns: String) async throws -> [NestedStageRow] {
            try await client.from("defense_stages").select(columns)
                .eq("id", value: stageId).limit(1).execute().value
        }
        let stages: [NestedStageRow]
        do {
            stages = try await fetchStages(projection)
        } catch {
            let details = String(describing: error)
            guard details.contains("42703") else { throw error }
            if details.contains("question_drill") || details.contains("answer_layout") {
                do {
                    stages = try await fetchStages(voicingProjection)
                } catch {
                    let olderDetails = String(describing: error)
                    guard olderDetails.contains("42703"), olderDetails.contains("voicing_drill") else { throw error }
                    stages = try await fetchStages(legacyProjection)
                }
            } else if details.contains("voicing_drill") {
                stages = try await fetchStages(legacyProjection)
            } else {
                throw error
            }
        }
        guard let nestedStage = stages.first else { return nil }
        let stage = StageRow(
            id: nestedStage.id,
            slug: nestedStage.slug,
            stage_number: nestedStage.stage_number,
            title: nestedStage.title,
            title_en: nestedStage.title_en,
            i18n: nestedStage.i18n,
            bpm: nestedStage.bpm,
            beats_per_bar: nestedStage.beats_per_bar,
            phrase_bars: nestedStage.phrase_bars,
            audio_loop_bars: nestedStage.audio_loop_bars,
            call_response_bars: nestedStage.call_response_bars,
            call_response_response_bars: nestedStage.call_response_response_bars,
            call_response_laps: nestedStage.call_response_laps,
            progression_bars: nestedStage.progression_bars,
            audio_registration_mode: nestedStage.audio_registration_mode,
            audio_url: nestedStage.audio_url,
            melody_audio_url: nestedStage.melody_audio_url,
            staff_layout: nestedStage.staff_layout,
            attack_trigger: nestedStage.attack_trigger,
            key_fifths: nestedStage.key_fifths,
            required_completion_count: nestedStage.required_completion_count,
            difficulty_level: nestedStage.difficulty_level,
            survive_seconds: nestedStage.survive_seconds,
            player_hp: nestedStage.player_hp,
            production_staff_hint_mode: nestedStage.production_staff_hint_mode,
            production_keyboard_hint_mode: nestedStage.production_keyboard_hint_mode,
            play_style: nestedStage.play_style,
            voicing_key_mode: nestedStage.voicing_key_mode,
            voicing_drill: nestedStage.voicing_drill,
            question_drill: nestedStage.question_drill,
            answer_layout: nestedStage.answer_layout,
            voicing_lowest_key: nestedStage.voicing_lowest_key,
            voicing_start_key: nestedStage.voicing_start_key,
            voicing_min_lowest_note: nestedStage.voicing_min_lowest_note,
            play_root_on_chord_change: nestedStage.play_root_on_chord_change
        )
        let phraseRows = nestedStage.defense_phrases
            .sorted { $0.order_index < $1.order_index }
            .map { row in
                PhraseRow(
                    id: row.id,
                    order_index: row.order_index,
                    title: row.title,
                    audio_url: row.audio_url,
                    loop_start_measure: row.loop_start_measure,
                    loop_end_measure: row.loop_end_measure,
                    key_fifths: row.key_fifths,
                    required_completion_count: row.required_completion_count
                )
            }
        guard !phraseRows.isEmpty || stage.question_drill?.mode == .tension else { return nil }
        let chordRows = nestedStage.defense_phrases.flatMap { phrase in
            phrase.defense_phrase_chords
                .sorted { $0.order_index < $1.order_index }
                .map { chord in
                    ChordRow(
                        id: chord.id,
                        phrase_id: phrase.id,
                        order_index: chord.order_index,
                        chord_name: chord.chord_name,
                        measure_number: chord.measure_number
                    )
                }
        }
        let noteRows = nestedStage.defense_phrases.flatMap { phrase in
            phrase.defense_phrase_chords.flatMap { chord in
                chord.defense_phrase_chord_notes.sorted { $0.order_index < $1.order_index }
            }
        }
        let progressionRows = nestedStage.defense_stage_progression_chords
            .sorted { $0.order_index < $1.order_index }

        var notesByChord: [String: [SurvivalPhraseChordNote]] = [:]
        for row in noteRows {
            let trimmedStaffLabel = row.staff_chord_name?.trimmingCharacters(in: .whitespacesAndNewlines)
            let note = SurvivalPhraseChordNote(
                orderIndex: row.order_index,
                pitchMidi: row.pitch_midi,
                pitchClass: row.pitch_class,
                noteName: row.note_name,
                staff: row.staff,
                stepIndex: row.step_index,
                staffChordName: trimmedStaffLabel.flatMap { $0.isEmpty ? nil : $0 }
            )
            notesByChord[row.chord_id, default: []].append(note)
        }

        var chordsByPhrase: [String: [SurvivalPhraseChord]] = [:]
        for row in chordRows {
            let chord = SurvivalPhraseChord(
                id: row.id,
                orderIndex: row.order_index,
                chordName: row.chord_name,
                measureNumber: row.measure_number,
                notes: notesByChord[row.id] ?? []
            )
            chordsByPhrase[row.phrase_id, default: []].append(chord)
        }

        let progressionChords = progressionRows.map { row in
            DefenseStageProgressionChord(
                orderIndex: row.order_index,
                chordName: row.chord_name,
                measureNumber: row.measure_number,
                beatOffset: row.beat_offset,
                durationBeats: row.duration_beats
            )
        }

        guard let audioRegistrationMode = DefenseAudioRegistrationModeParser.parse(stage.audio_registration_mode) else {
            return nil
        }
        let stageAudioUrl = stage.audio_url

        let phrases = phraseRows.map { row in
            let resolvedAudioUrl = audioRegistrationMode == .singleSource
                ? (stageAudioUrl ?? "")
                : (row.audio_url ?? "")
            return DefensePhraseDefinition(
                id: row.id,
                orderIndex: row.order_index,
                title: row.title,
                audioUrl: resolvedAudioUrl,
                loopStartMeasure: row.loop_start_measure,
                loopEndMeasure: row.loop_end_measure,
                keyFifths: row.key_fifths,
                requiredCompletionCount: row.required_completion_count,
                chords: chordsByPhrase[row.id] ?? []
            )
        }

        let playStyle: DefensePlayStyle = stage.play_style == "chord_voicing" ? .chordVoicing : .phrase
        let voicingKeyMode = stage.voicing_key_mode.flatMap { DefenseVoicingKeyMode(rawValue: $0) }

        let mappedStage = DefenseStageDefinition(
            id: stage.id,
            slug: stage.slug,
            stageNumber: stage.stage_number,
            title: stage.title,
            titleEn: stage.title_en,
            i18n: stage.i18n,
            bpm: stage.bpm,
            beatsPerBar: stage.beats_per_bar,
            audioRegistrationMode: audioRegistrationMode,
            audioUrl: stageAudioUrl,
            melodyAudioUrl: stage.melody_audio_url,
            progressionBars: stage.progression_bars,
            phraseBars: stage.phrase_bars,
            audioLoopBars: stage.audio_loop_bars,
            callResponseBars: stage.call_response_bars,
            callResponseResponseBars: stage.call_response_response_bars,
            callResponseLaps: stage.call_response_laps,
            staffLayout: stage.staff_layout == "grand" ? .grand : .treble,
            attackTrigger: stage.attack_trigger == "measure" ? .measure : .note,
            keyFifths: stage.key_fifths,
            requiredCompletionCount: stage.required_completion_count,
            difficultyLevel: stage.difficulty_level,
            surviveSeconds: stage.survive_seconds,
            playerHp: stage.player_hp,
            productionStaffHintMode: stage.production_staff_hint_mode,
            productionKeyboardHintMode: stage.production_keyboard_hint_mode,
            playStyle: playStyle,
            voicingKeyMode: voicingKeyMode,
            voicingLowestKey: stage.voicing_lowest_key,
            voicingStartKey: stage.voicing_start_key,
            voicingMinLowestNote: stage.voicing_min_lowest_note,
            playRootOnChordChange: stage.play_root_on_chord_change ?? false,
            phrases: phrases,
            progressionChords: progressionChords,
            voicingDrill: stage.voicing_drill,
            questionDrill: stage.question_drill,
            answerLayout: stage.answer_layout
        )

        if mappedStage.questionDrill != nil || mappedStage.answerLayout != nil {
            guard mappedStage.playStyle == .chordVoicing,
                  mappedStage.audioRegistrationMode == .singleSource,
                  mappedStage.attackTrigger == .measure,
                  let audioUrl = mappedStage.audioUrl,
                  !audioUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  mappedStage.callResponseBars == nil,
                  mappedStage.callResponseResponseBars == nil,
                  mappedStage.melodyAudioUrl == nil
            else { return nil }
        }
        if mappedStage.questionDrill != nil {
            guard mappedStage.voicingDrill == nil,
                  DefenseQuestionPool.candidates(stage: mappedStage) != nil
            else { return nil }
        }

        if mappedStage.answerLayout != nil {
            let phrases = mappedStage.questionDrill == nil ? mappedStage.phrases : Array(mappedStage.phrases.prefix(1))
            guard !phrases.isEmpty, phrases.allSatisfy({ phrase in
                !phrase.chords.isEmpty && phrase.chords.allSatisfy({ chord in
                    let steps = SurvivalPhraseChordSteps.getSteps(notes: chord.notes)
                    return !chord.notes.isEmpty
                        && (mappedStage.answerLayout != .horizontalUnordered || steps.count == 1)
                        && steps.allSatisfy { step in
                            Set(step.noteIndices.map { chord.notes[$0].pitchClass }).count == step.noteIndices.count
                        }
                })
            }) else { return nil }
        }

        if let drill = mappedStage.voicingDrill {
            guard mappedStage.playStyle == .chordVoicing,
                  mappedStage.audioRegistrationMode == .singleSource,
                  mappedStage.attackTrigger == .measure,
                  let audioUrl = mappedStage.audioUrl,
                  !audioUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  mappedStage.callResponseBars == nil,
                  mappedStage.callResponseResponseBars == nil,
                  mappedStage.melodyAudioUrl == nil,
                  (1...20).contains(drill.rounds),
                  let phrase = mappedStage.phrases.first,
                  !phrase.chords.isEmpty,
                  phrase.chords.allSatisfy({ !$0.notes.isEmpty && SurvivalPhraseChordSteps.getSteps(notes: $0.notes).count == 1 }),
                  (phrase.requiredCompletionCount ?? mappedStage.requiredCompletionCount) > 0
            else { return nil }
            if drill.mode == .chords, drill.keys != nil { return nil }
            if drill.mode == .keys {
                guard let keys = drill.keys, !keys.isEmpty,
                      Set(keys).count == keys.count,
                      keys.allSatisfy({ TrainingTwoHandVoicingTables.allMajorKeys.contains($0) }),
                      mappedStage.voicingLowestKey != nil,
                      mappedStage.voicingMinLowestNote != nil
                else { return nil }
            }
        }
        if DefenseSharedProgressionValidation.validate(stage: mappedStage) != nil {
            return nil
        }
        if DefenseSeparateTracksValidation.validate(stage: mappedStage) != nil {
            return nil
        }

        return mappedStage
    }

    func fetchDefenseDifficultyLevel(
        level: Int,
        attackTrigger: DefenseAttackTrigger
    ) async throws -> DefenseDifficultyDefinition? {
        let cacheKey = "\(attackTrigger.rawValue):\(level)"
        defenseLaunchCache.lock.lock()
        let cached = defenseLaunchCache.difficulties[cacheKey]
        defenseLaunchCache.lock.unlock()
        if let cached { return cached }
        struct Row: Decodable {
            let level: Int
            let enemy_hp: Int
            let spawn_interval_sec: Double
            let max_enemies: Int
            let enemy_speed_px_per_sec: Double
            let enemy_damage: Int
            let attack_interval_sec: Double
            let attack_range_px: Double
        }
        let rows: [Row] = try await client
            .from("defense_difficulty_levels")
            .select("""
                level, enemy_hp, spawn_interval_sec, max_enemies,
                enemy_speed_px_per_sec, enemy_damage, attack_interval_sec, attack_range_px
            """)
            .eq("attack_trigger", value: attackTrigger.rawValue)
            .eq("level", value: level)
            .limit(1)
            .execute()
            .value
        guard let row = rows.first else { return nil }
        let definition = DefenseDifficultyDefinition(
            level: row.level,
            enemyHp: row.enemy_hp,
            spawnIntervalSec: row.spawn_interval_sec,
            maxEnemies: row.max_enemies,
            enemySpeedPxPerSec: row.enemy_speed_px_per_sec,
            enemyDamage: row.enemy_damage,
            attackIntervalSec: row.attack_interval_sec,
            attackRangePx: row.attack_range_px
        )
        defenseLaunchCache.lock.lock()
        defenseLaunchCache.difficulties[cacheKey] = definition
        defenseLaunchCache.lock.unlock()
        return definition
    }

    func upsertDefenseStageClear(
        userId: UUID,
        stageId: String,
        surviveSec: Int,
        enemiesDefeated: Int
    ) async throws -> Bool {
        #if DEBUG
        if QAHarness.isActive {
            _ = QAHarness.shared.record("upsertDefenseStageClear")
            return false
        }
        #endif
        struct Existing: Decodable { let id: String; let clear_count: Int? }
        struct ClearUpsert: Encodable {
            let user_id: UUID
            let stage_id: String
            let best_survive_sec: Int
            let best_enemies_defeated: Int
            let cleared_at: String
            let clear_count: Int
        }

        let existing: [Existing] = try await client
            .from("defense_stage_clears")
            .select("id, clear_count")
            .eq("user_id", value: userId.uuidString)
            .eq("stage_id", value: stageId)
            .limit(1)
            .execute()
            .value
        let isFirst = existing.isEmpty
        let priorClearCount = existing.first?.clear_count ?? 1
        let nextClearCount = isFirst ? 1 : max(2, priorClearCount + 1)
        try await client
            .from("defense_stage_clears")
            .upsert(
                ClearUpsert(
                    user_id: userId,
                    stage_id: stageId,
                    best_survive_sec: surviveSec,
                    best_enemies_defeated: enemiesDefeated,
                    cleared_at: ISO8601DateFormatter().string(from: Date()),
                    clear_count: nextClearCount
                ),
                onConflict: "user_id,stage_id"
            )
            .execute()
        return isFirst
    }

    // MARK: - Training mode

    private struct TrainingCatalogTrainingRow: Decodable {
        let id: UUID
        let category_id: UUID
        let slug: String
        let title_ja: String
        let title_en: String
        let sort_order: Int
        let kind: TrainingKind
        let clef_mode: TrainingClefMode
        let use_key_signature: Bool
        let play_root_on_correct: Bool
        let bgm_url: String
        let config: TrainingConfig
        let is_active: Bool
        let lesson_only: Bool
        let i18n: L10n.LocalizedI18nMap?

        private enum CodingKeys: String, CodingKey {
            case id, category_id, slug, title_ja, title_en, i18n, sort_order, kind
            case clef_mode, use_key_signature, play_root_on_correct, bgm_url, config, is_active, lesson_only
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(UUID.self, forKey: .id)
            category_id = try c.decode(UUID.self, forKey: .category_id)
            slug = try c.decode(String.self, forKey: .slug)
            title_ja = try c.decode(String.self, forKey: .title_ja)
            title_en = try c.decode(String.self, forKey: .title_en)
            i18n = L10n.decodeI18n(from: c, forKey: .i18n)
            sort_order = try c.decode(Int.self, forKey: .sort_order)
            kind = try c.decode(TrainingKind.self, forKey: .kind)
            clef_mode = try c.decode(TrainingClefMode.self, forKey: .clef_mode)
            use_key_signature = try c.decode(Bool.self, forKey: .use_key_signature)
            play_root_on_correct = try c.decode(Bool.self, forKey: .play_root_on_correct)
            bgm_url = try c.decode(String.self, forKey: .bgm_url)
            config = try c.decode(TrainingConfig.self, forKey: .config)
            is_active = try c.decode(Bool.self, forKey: .is_active)
            lesson_only = try c.decode(Bool.self, forKey: .lesson_only)
        }

        func toTrainingRow() -> TrainingRow {
            TrainingRow(
                id: id,
                categoryId: category_id,
                slug: slug,
                titleJa: title_ja,
                titleEn: title_en,
                sortOrder: sort_order,
                kind: kind,
                clefMode: clef_mode,
                useKeySignature: use_key_signature,
                playRootOnCorrect: play_root_on_correct,
                bgmUrl: bgm_url,
                config: config,
                isActive: is_active,
                i18n: i18n
            )
        }
    }

    func fetchTraining(id: UUID) async throws -> TrainingRow? {
        let rows: [TrainingCatalogTrainingRow] = try await client
            .from("trainings")
            .select("""
                id, category_id, slug, title_ja, title_en, i18n, sort_order, kind,
                clef_mode, use_key_signature, play_root_on_correct, bgm_url, config, is_active, lesson_only
            """)
            .eq("id", value: id.uuidString.lowercased())
            .limit(1)
            .execute()
            .value
        return rows.first?.toTrainingRow()
    }

    func fetchTrainingCatalog() async throws -> [TrainingCategoryWithTrainings] {
        struct CategoryRow: Decodable {
            let id: UUID
            let slug: String
            let title_ja: String
            let title_en: String
            let description_ja: String?
            let description_en: String?
            let i18n: L10n.LocalizedI18nMap?
            let sort_order: Int
            let is_free: Bool
            let is_active: Bool
            let trainings: [TrainingCatalogTrainingRow]?

            private enum CodingKeys: String, CodingKey {
                case id, slug, title_ja, title_en, description_ja, description_en, i18n
                case sort_order, is_free, is_active, trainings
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(UUID.self, forKey: .id)
                slug = try c.decode(String.self, forKey: .slug)
                title_ja = try c.decode(String.self, forKey: .title_ja)
                title_en = try c.decode(String.self, forKey: .title_en)
                description_ja = try c.decodeIfPresent(String.self, forKey: .description_ja)
                description_en = try c.decodeIfPresent(String.self, forKey: .description_en)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
                sort_order = try c.decode(Int.self, forKey: .sort_order)
                is_free = try c.decode(Bool.self, forKey: .is_free)
                is_active = try c.decode(Bool.self, forKey: .is_active)
                trainings = try c.decodeIfPresent([TrainingCatalogTrainingRow].self, forKey: .trainings)
            }
        }

        let rows: [CategoryRow] = try await client
            .from("training_categories")
            .select("""
                id, slug, title_ja, title_en, description_ja, description_en, i18n, sort_order, is_free, is_active,
                trainings (
                    id, category_id, slug, title_ja, title_en, i18n, sort_order, kind,
                    clef_mode, use_key_signature, play_root_on_correct, bgm_url, config, is_active, lesson_only
                )
            """)
            .eq("is_active", value: true)
            .order("sort_order")
            .execute()
            .value

        return rows.map { row in
            let category = TrainingCategoryRow(
                id: row.id,
                slug: row.slug,
                titleJa: row.title_ja,
                titleEn: row.title_en,
                descriptionJa: row.description_ja ?? "",
                descriptionEn: row.description_en ?? "",
                sortOrder: row.sort_order,
                isFree: row.is_free,
                isActive: row.is_active,
                i18n: row.i18n
            )
            let trainings = (row.trainings ?? [])
                .filter { $0.is_active && !$0.lesson_only }
                .sorted { $0.sort_order < $1.sort_order }
                .map { $0.toTrainingRow() }
            return TrainingCategoryWithTrainings(category: category, trainings: trainings)
        }
    }

    func fetchMyTrainingSummary() async throws -> [TrainingScoreSummary] {
        #if DEBUG
        if QAHarness.isActive {
            return []
        }
        #endif
        struct SummaryRow: Decodable {
            let training_id: UUID
            let best_score: Int
            let best_rank: String
            let rank_position: Int?
        }

        let rows: [SummaryRow] = try await client
            .rpc("rpc_get_my_training_summary")
            .execute()
            .value

        return rows.map { row in
            TrainingScoreSummary(
                trainingId: row.training_id,
                bestScore: row.best_score,
                bestRank: TrainingRank.parseLetterRank(row.best_rank),
                rankPosition: row.rank_position
            )
        }
    }

    func fetchTrainingRanking(trainingId: UUID, limit: Int = 100) async throws -> [TrainingRankingEntry] {
        #if DEBUG
        if QAHarness.isActive {
            return []
        }
        #endif
        struct RankingRow: Decodable {
            let rank_position: Int
            let user_id: UUID
            let nickname: String
            let avatar_url: String?
            let player_level: Int
            let best_score: Int
            let best_rank: String
        }

        struct RpcParams: Encodable {
            let p_training_id: UUID
            let limit_count: Int
        }

        let rows: [RankingRow] = try await client
            .rpc("rpc_get_training_ranking", params: RpcParams(p_training_id: trainingId, limit_count: limit))
            .execute()
            .value

        return rows.map { row in
            TrainingRankingEntry(
                rankPosition: row.rank_position,
                userId: row.user_id,
                nickname: row.nickname,
                avatarUrl: row.avatar_url,
                playerLevel: row.player_level,
                bestScore: row.best_score,
                bestRank: TrainingRank.parseLetterRank(row.best_rank)
            )
        }
    }

    func upsertTrainingScore(
        trainingId: UUID,
        score: Int,
        answerLogs: [TrainingAnswerLogPayload]? = nil
    ) async throws -> TrainingUpsertResult {
        #if DEBUG
        if QAHarness.isActive {
            _ = QAHarness.shared.record("upsertTrainingScore")
            if let answerLogs {
                QAHarness.shared.recordTrainingAnswerLogsCount(answerLogs.count)
            }
            return TrainingUpsertResult(
                bestScore: score,
                bestRank: TrainingRank.scoreToRank(score, kind: .noteReading),
                isNewBest: score > 0
            )
        }
        #endif
        struct RpcParams: Encodable {
            let p_training_id: UUID
            let p_score: Int
        }

        struct RpcParamsV2: Encodable {
            let p_training_id: UUID
            let p_score: Int
            let p_answer_logs: [TrainingAnswerLogPayload]?
        }

        struct UpsertRow: Decodable {
            let best_score: Int
            let best_rank: String
            let is_new_best: Bool
        }

        let rows: [UpsertRow]
        if let answerLogs {
            do {
                rows = try await client
                    .rpc(
                        "rpc_upsert_training_score_v2",
                        params: RpcParamsV2(
                            p_training_id: trainingId,
                            p_score: score,
                            p_answer_logs: answerLogs
                        )
                    )
                    .execute()
                    .value
            } catch {
                let message = String(describing: error) + " " + error.localizedDescription
                let shouldFallback = message.contains("PGRST202")
                    || message.contains("rpc_upsert_training_score_v2")
                    || message.contains("Could not find the function")
                if shouldFallback {
                    rows = try await client
                        .rpc("rpc_upsert_training_score", params: RpcParams(p_training_id: trainingId, p_score: score))
                        .execute()
                        .value
                } else {
                    throw error
                }
            }
        } else {
            rows = try await client
                .rpc("rpc_upsert_training_score", params: RpcParams(p_training_id: trainingId, p_score: score))
                .execute()
                .value
        }

        let row = rows.first
        return TrainingUpsertResult(
            bestScore: row?.best_score ?? score,
            bestRank: TrainingRank.parseLetterRank(row?.best_rank ?? TrainingRank.scoreToRank(score, kind: .chord).rawValue),
            isNewBest: row?.is_new_best ?? false
        )
    }

    // MARK: - Training Goals / Activity

    func fetchTrainingGoalSets() async throws -> [TrainingGoalSet] {
        struct ItemRow: Decodable {
            let training_id: UUID
            let target_rank: String
            let sort_order: Int
        }

        struct GoalSetRow: Decodable {
            let id: UUID
            let slug: String
            let title_ja: String
            let title_en: String
            let description_ja: String
            let description_en: String
            let i18n: L10n.LocalizedI18nMap?
            let target_instrument: String
            let target_level: String
            let sort_order: Int
            let training_goal_set_items: [ItemRow]?

            private enum CodingKeys: String, CodingKey {
                case id, slug, title_ja, title_en, description_ja, description_en, i18n
                case target_instrument, target_level, sort_order, training_goal_set_items
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(UUID.self, forKey: .id)
                slug = try c.decode(String.self, forKey: .slug)
                title_ja = try c.decode(String.self, forKey: .title_ja)
                title_en = try c.decode(String.self, forKey: .title_en)
                description_ja = try c.decode(String.self, forKey: .description_ja)
                description_en = try c.decode(String.self, forKey: .description_en)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
                target_instrument = try c.decode(String.self, forKey: .target_instrument)
                target_level = try c.decode(String.self, forKey: .target_level)
                sort_order = try c.decode(Int.self, forKey: .sort_order)
                training_goal_set_items = try c.decodeIfPresent([ItemRow].self, forKey: .training_goal_set_items)
            }
        }

        let rows: [GoalSetRow] = try await client
            .from("training_goal_sets")
            .select("""
                id, slug, title_ja, title_en, description_ja, description_en, i18n,
                target_instrument, target_level, sort_order, is_active,
                training_goal_set_items (training_id, target_rank, sort_order)
            """)
            .eq("is_active", value: true)
            .order("sort_order")
            .execute()
            .value

        return rows.map { row in
            let items = (row.training_goal_set_items ?? [])
                .sorted { $0.sort_order < $1.sort_order }
                .map { item in
                    TrainingGoalSetItem(
                        trainingId: item.training_id,
                        targetRank: TrainingLetterRank(rawValue: item.target_rank) ?? .C,
                        sortOrder: item.sort_order
                    )
                }
            return TrainingGoalSet(
                id: row.id,
                slug: row.slug,
                titleJa: row.title_ja,
                titleEn: row.title_en,
                descriptionJa: row.description_ja,
                descriptionEn: row.description_en,
                targetInstrument: TrainingGoalTargetInstrument(rawValue: row.target_instrument) ?? .all,
                targetLevel: TrainingGoalTargetLevel(rawValue: row.target_level) ?? .beginner,
                sortOrder: row.sort_order,
                items: items,
                i18n: row.i18n
            )
        }
    }

    func fetchTrainingUiTexts() async throws -> [TrainingUiText] {
        struct Row: Decodable {
            let key: String
            let text_ja: String
            let text_en: String
            let i18n: L10n.LocalizedI18nMap?

            private enum CodingKeys: String, CodingKey {
                case key, text_ja, text_en, i18n
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                key = try c.decode(String.self, forKey: .key)
                text_ja = try c.decode(String.self, forKey: .text_ja)
                text_en = try c.decode(String.self, forKey: .text_en)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
            }
        }

        let rows: [Row] = try await client
            .from("training_ui_texts")
            .select("key, text_ja, text_en, i18n")
            .execute()
            .value

        return rows.map {
            TrainingUiText(key: $0.key, textJa: $0.text_ja, textEn: $0.text_en, i18n: $0.i18n)
        }
    }

    func fetchMyTrainingGoalId() async throws -> UUID? {
        struct Row: Decodable {
            let goal_set_id: UUID
        }

        let rows: [Row] = try await client
            .from("user_training_goals")
            .select("goal_set_id")
            .limit(1)
            .execute()
            .value
        return rows.first?.goal_set_id
    }

    func setMyTrainingGoal(goalSetId: UUID) async throws {
        struct Upsert: Encodable {
            let user_id: UUID
            let goal_set_id: UUID
            let updated_at: String
        }

        let userId = try await currentUserId()
        try await client
            .from("user_training_goals")
            .upsert(Upsert(
                user_id: userId,
                goal_set_id: goalSetId,
                updated_at: ISO8601DateFormatter().string(from: Date())
            ))
            .execute()
    }

    func fetchMyTrainingGoalClearCount() async throws -> Int {
        let count: Int = try await client
            .rpc("rpc_get_my_training_goal_clear_count")
            .execute()
            .value
        return count
    }

    /// 本番プレイした日付キー（`yyyy-MM-dd`、`timezone` 基準）
    func fetchTrainingActivityDays(timezone: String) async throws -> [String] {
        struct Row: Decodable {
            let day: String
        }

        struct RpcParams: Encodable {
            let p_tz: String
        }

        let rows: [Row] = try await client
            .rpc("rpc_get_training_activity_days", params: RpcParams(p_tz: timezone))
            .execute()
            .value
        return rows.map(\.day)
    }

    func fetchTrainingDailyBests(
        timezone: String,
        from: String,
        to: String,
        trainingId: UUID?
    ) async throws -> [TrainingDailyBest] {
        struct Row: Decodable {
            let day: String
            let training_id: UUID
            let best_score: Int
            let best_rank: String
        }

        struct RpcParams: Encodable {
            let p_tz: String
            let p_from: String
            let p_to: String
            let p_training_id: UUID?
        }

        let rows: [Row] = try await client
            .rpc(
                "rpc_get_training_daily_bests",
                params: RpcParams(p_tz: timezone, p_from: from, p_to: to, p_training_id: trainingId)
            )
            .execute()
            .value
        return rows.map { row in
            TrainingDailyBest(
                day: row.day,
                trainingId: row.training_id,
                bestScore: row.best_score,
                bestRank: TrainingRank.parseLetterRank(row.best_rank)
            )
        }
    }

    /// 記録が存在する月キー（`yyyy-MM`、新しい順）
    func fetchTrainingRecordMonths(timezone: String, trainingId: UUID) async throws -> [String] {
        struct Row: Decodable {
            let month_key: String
        }

        struct RpcParams: Encodable {
            let p_tz: String
            let p_training_id: UUID
        }

        let rows: [Row] = try await client
            .rpc("rpc_get_training_record_months", params: RpcParams(p_tz: timezone, p_training_id: trainingId))
            .execute()
            .value
        return rows.map(\.month_key)
    }

    @discardableResult
    func recordTrainingLessonProgress(
        lessonId: UUID,
        lessonSongId: UUID,
        rank: String,
        clearConditions: LessonClearConditions?
    ) async throws -> Bool {
        try await recordEarTrainingLessonProgress(
            lessonId: lessonId,
            lessonSongId: lessonSongId,
            rank: rank,
            clearConditions: clearConditions
        )
    }
}

enum SupabaseServiceError: LocalizedError {
    case invalidResponse
    case serverError(statusCode: Int, message: String)

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "Invalid server response"
        case .serverError(let code, let message):
            return "Server error (\(code)): \(message)"
        }
    }
}
