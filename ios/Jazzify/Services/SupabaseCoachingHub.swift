import Foundation
import Supabase

extension SupabaseService {
    func fetchCoachingDashboardBanner(
        platform: String,
        locale: AppLocale,
        audienceState: String
    ) async throws -> CoachingDashboardBannerRow? {
        let rows: [CoachingDashboardBannerRow] = try await client
            .from("coaching_dashboard_banners")
            .select()
            .eq("platform", value: platform)
            .eq("locale", value: locale == .ja ? "ja" : "en")
            .eq("audience_state", value: audienceState)
            .eq("is_published", value: true)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func fetchCoachingCycles(userId: UUID) async throws -> [CoachingCycleRow] {
        try await client
            .from("coaching_cycles")
            .select()
            .eq("user_id", value: userId.uuidString)
            .order("cycle_number", ascending: true)
            .execute()
            .value
    }

    func fetchCoachingDays(cycleId: UUID, userId: UUID) async throws -> [CoachingDayRow] {
        try await client
            .from("coaching_days")
            .select()
            .eq("cycle_id", value: cycleId.uuidString)
            .eq("user_id", value: userId.uuidString)
            .order("day_number", ascending: true)
            .execute()
            .value
    }

    func fetchAllCoachingDays(userId: UUID) async throws -> [CoachingDayRow] {
        try await client
            .from("coaching_days")
            .select()
            .eq("user_id", value: userId.uuidString)
            .order("day_number", ascending: true)
            .execute()
            .value
    }

    func fetchCoachingDayTasks(dayId: UUID, userId: UUID) async throws -> [CoachingDayTaskRow] {
        var rows: [CoachingDayTaskRow]
        do {
            rows = try await client
                .from("coaching_day_tasks")
                .select("*, slide:coaching_slides(title, title_en, i18n, course:coaching_slide_courses(slug))")
                .eq("day_id", value: dayId.uuidString)
                .eq("user_id", value: userId.uuidString)
                .order("order_index", ascending: true)
                .execute()
                .value
        } catch {
            do {
                rows = try await client
                    .from("coaching_day_tasks")
                    .select("*, slide:coaching_slides(title, title_en, i18n)")
                    .eq("day_id", value: dayId.uuidString)
                    .eq("user_id", value: userId.uuidString)
                    .order("order_index", ascending: true)
                    .execute()
                    .value
            } catch {
                rows = try await client
                    .from("coaching_day_tasks")
                    .select()
                    .eq("day_id", value: dayId.uuidString)
                    .eq("user_id", value: userId.uuidString)
                    .order("order_index", ascending: true)
                    .execute()
                    .value
            }
        }
        return await enrichCoachingDayTasksMeta(rows)
    }

    private func enrichCoachingDayTasksMeta(_ rows: [CoachingDayTaskRow]) async -> [CoachingDayTaskRow] {
        guard !rows.isEmpty else { return rows }

        var earStageIds: Set<String> = []
        var goalSetIds: Set<String> = []
        for row in rows {
            if row.taskType == "ear_training" {
                let stageId = (row.launchConfig["stageId"]?.stringValue ?? row.targetRefId ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if UUID(uuidString: stageId) != nil {
                    earStageIds.insert(stageId.lowercased())
                }
            } else if row.taskType == "training_goal_set" {
                let goalSetId = (row.launchConfig["goalSetId"]?.stringValue ?? row.targetRefId ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if UUID(uuidString: goalSetId) != nil {
                    goalSetIds.insert(goalSetId.lowercased())
                }
            }
        }

        struct StageModeRow: Decodable {
            let id: UUID
            let mode: String?
        }
        struct GoalItemRankRow: Decodable {
            let goalSetId: UUID
            let targetRank: String?
            enum CodingKeys: String, CodingKey {
                case goalSetId = "goal_set_id"
                case targetRank = "target_rank"
            }
        }

        var earModeById: [String: String] = [:]
        if !earStageIds.isEmpty {
            if let stageRows: [StageModeRow] = try? await client
                .from("ear_training_stages")
                .select("id, mode")
                .in("id", values: Array(earStageIds))
                .execute()
                .value {
                for stage in stageRows {
                    if let mode = stage.mode {
                        earModeById[stage.id.uuidString.lowercased()] = mode
                    }
                }
            }
        }

        var goalRanksById: [String: [String]] = [:]
        if !goalSetIds.isEmpty {
            if let itemRows: [GoalItemRankRow] = try? await client
                .from("training_goal_set_items")
                .select("goal_set_id, target_rank")
                .in("goal_set_id", values: Array(goalSetIds))
                .execute()
                .value {
                for item in itemRows {
                    if let rank = item.targetRank {
                        goalRanksById[item.goalSetId.uuidString.lowercased(), default: []].append(rank)
                    }
                }
            }
        }

        return rows.map { row in
            var copy = row
            if row.taskType == "ear_training" {
                let stageId = (row.launchConfig["stageId"]?.stringValue ?? row.targetRefId ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                    .lowercased()
                copy.earTrainingMode = earModeById[stageId]
            } else if row.taskType == "training_goal_set" {
                let goalSetId = (row.launchConfig["goalSetId"]?.stringValue ?? row.targetRefId ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                    .lowercased()
                copy.goalSetTargetRankSummary = CoachingTargetRank.summarizeGoalSetRanks(goalRanksById[goalSetId] ?? [])
            }
            return copy
        }
    }

    func fetchCoachingDayTaskContext(taskId: UUID, userId: UUID) async throws -> CoachingDayTaskContextRow? {
        let rows: [CoachingDayTaskContextRow] = try await client
            .from("coaching_day_tasks")
            .select("id, day_id, slide_id, is_completed, clear_source, day:coaching_days(scheduled_date, day_number)")
            .eq("id", value: taskId.uuidString)
            .eq("user_id", value: userId.uuidString)
            .limit(1)
            .execute()
            .value
        return rows.first
    }

    func ensureCoachingOnboarding() async {
        _ = try? await client.rpc("ensure_coaching_onboarding").execute()
    }

    @discardableResult
    func recordCoachingDayTaskClear(
        taskId: UUID,
        rank: String,
        note: String? = nil
    ) async throws -> CoachingDayTaskActionResult {
        struct Params: Encodable {
            let p_task_id: UUID
            let p_rank: String
            let p_metadata: [String: String]
        }
        var metadata: [String: String] = [:]
        if let trimmed = note?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty {
            metadata["note"] = trimmed
        }
        let result: CoachingDayTaskActionResult = try await client
            .rpc(
                "record_coaching_day_task_clear",
                params: Params(p_task_id: taskId, p_rank: rank, p_metadata: metadata)
            )
            .execute()
            .value
        if !result.ok {
            throw SupabaseServiceError.invalidResponse
        }
        return result
    }

    func recordCoachingTaskAttempt(payload: CoachingTaskAttemptPayload) async throws {
        struct Params: Encodable {
            let p_scope: String
            let p_coaching_task_id: UUID?
            let p_slide_id: UUID?
            let p_block_id: String?
            let p_cycle_id: UUID?
            let p_review_item_key: String?
            let p_task_type: String
            let p_outcome: String
            let p_achieved_rank: String?
            let p_score: Int?
            let p_metrics: [String: CoachingJSONValue]
        }
        _ = try await client
            .rpc(
                "record_coaching_task_attempt",
                params: Params(
                    p_scope: payload.scope.rawValue,
                    p_coaching_task_id: payload.coachingTaskId,
                    p_slide_id: payload.slideId,
                    p_block_id: payload.blockId,
                    p_cycle_id: payload.cycleId,
                    p_review_item_key: payload.reviewItemKey,
                    p_task_type: payload.taskType,
                    p_outcome: payload.outcome.rawValue,
                    p_achieved_rank: payload.achievedRank,
                    p_score: payload.score,
                    p_metrics: payload.metrics
                )
            )
            .execute()
    }

    func skipCoachingDayTask(taskId: UUID) async throws -> CoachingDayTaskActionResult {
        struct Params: Encodable {
            let p_task_id: UUID
        }
        let result: CoachingDayTaskActionResult = try await client
            .rpc("skip_coaching_day_task", params: Params(p_task_id: taskId))
            .execute()
            .value
        if !result.ok {
            throw SupabaseServiceError.invalidResponse
        }
        return result
    }

    func skipCoachingSlideEmbeddedTask(
        slideId: UUID,
        blockId: String,
        coachingTaskId: UUID?
    ) async throws -> CoachingSlideEmbeddedTaskClearResult {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_block_id: String
            let p_coaching_task_id: UUID?
        }
        return try await client
            .rpc(
                "skip_coaching_slide_embedded_task",
                params: Params(
                    p_slide_id: slideId,
                    p_block_id: blockId,
                    p_coaching_task_id: coachingTaskId
                )
            )
            .execute()
            .value
    }

    func getOrInitCoachingReviewState(cycleId: UUID) async throws -> CoachingBlockReviewStateRow {
        struct Params: Encodable {
            let p_cycle_id: UUID
        }
        return try await client
            .rpc("get_or_init_coaching_review_state", params: Params(p_cycle_id: cycleId))
            .execute()
            .value
    }

    func advanceCoachingReviewItem(
        cycleId: UUID,
        expectedItemKey: String,
        action: String,
        rank: String = "S",
        playId: UUID? = nil
    ) async throws -> CoachingReviewAdvanceResult {
        let params = CoachingReviewAdvanceParams(
            cycleId: cycleId,
            expectedItemKey: expectedItemKey,
            action: action,
            rank: rank,
            playId: playId
        )
        do {
            return try await client
                .rpc("advance_coaching_review_item", params: params)
                .execute()
                .value
        } catch {
            // p_play_id 未対応の DB（マイグレーション適用前）では従来の 4 引数で再試行する
            guard playId != nil, CoachingRpcCompatibility.isMissingFunctionSignature(error) else {
                throw error
            }
            return try await client
                .rpc("advance_coaching_review_item", params: params.withoutPlayId())
                .execute()
                .value
        }
    }

    func fetchCoachingLaunchModalEnabled() async -> Bool {
        struct Row: Decodable {
            let enabled: Bool
        }
        do {
            let rows: [Row] = try await client
                .from("coaching_settings")
                .select("enabled")
                .eq("key", value: "launch_modal")
                .limit(1)
                .execute()
                .value
            return rows.first?.enabled == true
        } catch {
            return false
        }
    }

    func fetchCoachingReadOnly(english: Bool) async throws -> CoachingReadOnly {
        struct Params: Encodable { let p_english: Bool }
        return try await client.rpc("fetch_coaching_read_only", params: Params(p_english: english))
            .execute().value
    }

    func fetchCoachingFreePreviewSlide(slideId: UUID) async throws -> CoachingFreePreviewSlideDTO {
        struct Params: Encodable { let p_slide_id: UUID }
        return try await client
            .rpc("fetch_coaching_free_preview_slide", params: Params(p_slide_id: slideId))
            .execute()
            .value
    }

    func fetchCoachingSlideCatalogAudience() async throws -> String {
        try await client.rpc("fetch_coaching_slide_effective_audience").execute().value
    }

    private func fetchGlobalCoachingSlideAudience() async throws -> String {
        struct Row: Decodable {
            let audience: String
        }
        let rows: [Row] = try await client
            .from("coaching_settings")
            .select("audience")
            .eq("key", value: "slide_courses_audience")
            .limit(1)
            .execute()
            .value
        let audience = rows.first?.audience ?? "admins_only"
        if audience == "subscribers" || audience == "admins_only" {
            return audience
        }
        return "admins_only"
    }

    func fetchCoachingSlideCatalog(userId: UUID) async throws -> [CoachingSlideCourseWithSlides] {
        struct SlideRow: Decodable {
            let id: UUID
            let courseId: UUID
            let orderIndex: Int
            let title: String
            let titleEn: String
            let i18n: L10n.LocalizedI18nMap?
            enum CodingKeys: String, CodingKey {
                case id, title, i18n
                case courseId = "course_id"
                case orderIndex = "order_index"
                case titleEn = "title_en"
            }

            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                id = try c.decode(UUID.self, forKey: .id)
                courseId = try c.decode(UUID.self, forKey: .courseId)
                orderIndex = try c.decode(Int.self, forKey: .orderIndex)
                title = try c.decode(String.self, forKey: .title)
                titleEn = try c.decode(String.self, forKey: .titleEn)
                i18n = L10n.decodeI18n(from: c, forKey: .i18n)
            }
        }
        struct UnlockRow: Decodable {
            let courseId: UUID
            let maxUnlockedOrder: Int
            enum CodingKeys: String, CodingKey {
                case courseId = "course_id"
                case maxUnlockedOrder = "max_unlocked_order"
            }
        }
        struct ProgressRow: Decodable {
            let slideId: UUID
            let isCleared: Bool
            let completionStatus: String?
            enum CodingKeys: String, CodingKey {
                case slideId = "slide_id"
                case isCleared = "is_cleared"
                case completionStatus = "completion_status"
            }
        }
        struct DirectUnlockRow: Decodable {
            let slideId: UUID
            enum CodingKeys: String, CodingKey {
                case slideId = "slide_id"
            }
        }

        let courses: [CoachingSlideCourseRow]
        do {
            courses = try await client
                .from("coaching_slide_courses")
                .select("id, slug, title, title_en, description, description_en, category, category_en, i18n, order_index, audience")
                .eq("is_published", value: true)
                .order("order_index", ascending: true)
                .execute()
                .value
        } catch {
            let desc = String(describing: error)
            if desc.contains("category") || desc.contains("42703") {
                courses = try await client
                    .from("coaching_slide_courses")
                    .select("id, slug, title, title_en, description, description_en, i18n, order_index, audience")
                    .eq("is_published", value: true)
                    .order("order_index", ascending: true)
                    .execute()
                    .value
            } else {
                throw error
            }
        }

        let slideRows: [SlideRow] = try await client
            .from("coaching_slides")
            .select("id, course_id, order_index, title, title_en, i18n")
            .eq("is_published", value: true)
            .order("order_index", ascending: true)
            .execute()
            .value

        let unlockRows: [UnlockRow] = (try? await client
            .from("coaching_user_slide_unlocks")
            .select("course_id, max_unlocked_order")
            .eq("user_id", value: userId.uuidString)
            .execute()
            .value) ?? []

        let progressRows: [ProgressRow] = (try? await client
            .from("coaching_user_slide_progress")
            .select("slide_id, is_cleared, completion_status")
            .eq("user_id", value: userId.uuidString)
            .execute()
            .value) ?? []

        let directUnlockRows: [DirectUnlockRow] = (try? await client
            .from("coaching_user_slide_direct_unlocks")
            .select("slide_id")
            .eq("user_id", value: userId.uuidString)
            .execute()
            .value) ?? []

        let unlockByCourse = Dictionary(
            uniqueKeysWithValues: unlockRows.map { ($0.courseId, $0.maxUnlockedOrder) }
        )
        let progressBySlide = Dictionary(
            uniqueKeysWithValues: progressRows.map { row -> (UUID, (Bool, CoachingCompletionStatus)) in
                let status: CoachingCompletionStatus
                if let raw = row.completionStatus, let parsed = CoachingCompletionStatus(rawValue: raw) {
                    status = parsed
                } else {
                    status = row.isCleared ? .full : .incomplete
                }
                return (row.slideId, (row.isCleared, status))
            }
        )
        let directUnlockSet = Set(directUnlockRows.map(\.slideId))
        let slugByCourse = Dictionary(uniqueKeysWithValues: courses.map { ($0.id, $0.slug) })
        let grouped = Dictionary(grouping: slideRows, by: \.courseId)
        // The onboarding course is visible even when the regular catalog is restricted.
        let needsInheritedOnboardingAudience = courses.contains { course in
            course.slug == "onboarding-questionnaire" && course.audience == nil &&
                (grouped[course.id]?.contains { (2...5).contains($0.orderIndex) } ?? false)
        }
        let inheritedOnboardingAudience: String?
        if needsInheritedOnboardingAudience {
            inheritedOnboardingAudience = try? await fetchGlobalCoachingSlideAudience()
        } else {
            inheritedOnboardingAudience = nil
        }

        return courses.map { course in
            let maxOrder = unlockByCourse[course.id] ?? 0
            let isOnboardingCourse = slugByCourse[course.id] == "onboarding-questionnaire"
            let slides = (grouped[course.id] ?? []).map { slide in
                let progress = progressBySlide[slide.id]
                return CoachingSlideListRow(
                    id: slide.id,
                    courseId: slide.courseId,
                    orderIndex: slide.orderIndex,
                    title: slide.title,
                    titleEn: slide.titleEn,
                    isCleared: progress?.0 ?? false,
                    completionStatus: progress?.1 ?? .incomplete,
                    isDirectlyUnlocked: directUnlockSet.contains(slide.id),
                    isOnboardingDefault: isOnboardingCourse && slide.orderIndex == 1,
                    maxUnlockedOrder: maxOrder,
                    i18n: slide.i18n
                )
            }
            return CoachingSlideCourseWithSlides(
                course: course,
                maxUnlockedOrder: maxOrder,
                slides: slides,
                allowsDefaultUnlock: isOnboardingCourse
                    ? (course.audience ?? inheritedOnboardingAudience) == "subscribers"
                    : course.audience != "admins_only"
            )
        }
    }

    func fetchCoachingSlideDetail(slideId: UUID, coachingTaskId: UUID? = nil) async throws -> CoachingSlideDetailDTO {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_coaching_task_id: UUID?
        }
        return try await client
            .rpc("fetch_coaching_slide_detail", params: Params(p_slide_id: slideId, p_coaching_task_id: coachingTaskId))
            .execute()
            .value
    }

    func submitCoachingSlideQuestionnaire(
        slideId: UUID,
        answers: [String: CoachingQuestionnaireAnswerValue],
        coachingTaskId: UUID?
    ) async throws -> CoachingSlideQuestionnaireSubmitResult {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_answers: [String: CoachingQuestionnaireAnswerValue]
            let p_coaching_task_id: UUID?
        }
        return try await client
            .rpc(
                "submit_coaching_slide_questionnaire",
                params: Params(
                    p_slide_id: slideId,
                    p_answers: answers,
                    p_coaching_task_id: coachingTaskId
                )
            )
            .execute()
            .value
    }

    func completeCoachingSlide(
        slideId: UUID,
        coachingTaskId: UUID?
    ) async throws -> CoachingSlideCompleteResult {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_coaching_task_id: UUID?
        }
        return try await client
            .rpc(
                "complete_coaching_slide",
                params: Params(
                    p_slide_id: slideId,
                    p_coaching_task_id: coachingTaskId
                )
            )
            .execute()
            .value
    }

    func recordCoachingSlideEmbeddedTaskClear(
        slideId: UUID,
        blockId: String,
        coachingTaskId: UUID?,
        rank: String = "S"
    ) async throws -> CoachingSlideEmbeddedTaskClearResult {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_block_id: String
            let p_coaching_task_id: UUID?
            let p_rank: String
        }
        return try await client
            .rpc(
                "record_coaching_slide_embedded_task_clear",
                params: Params(
                    p_slide_id: slideId,
                    p_block_id: blockId,
                    p_coaching_task_id: coachingTaskId,
                    p_rank: rank
                )
            )
            .execute()
            .value
    }

    func submitCoachingSlideQuiz(
        slideId: UUID,
        answers: [String: String],
        coachingTaskId: UUID?,
        markCleared: Bool = false
    ) async throws -> CoachingSlideQuizSubmitResult {
        struct Params: Encodable {
            let p_slide_id: UUID
            let p_answers: [String: String]
            let p_coaching_task_id: UUID?
            let p_mark_cleared: Bool
        }
        return try await client
            .rpc(
                "submit_coaching_slide_quiz",
                params: Params(
                    p_slide_id: slideId,
                    p_answers: answers,
                    p_coaching_task_id: coachingTaskId,
                    p_mark_cleared: markCleared
                )
            )
            .execute()
            .value
    }

    func fetchCoachingMessages(userId: UUID) async throws -> [CoachingMessageRow] {
        try await client
            .from("coaching_messages")
            .select()
            .eq("user_id", value: userId.uuidString)
            .order("created_at", ascending: true)
            .execute()
            .value
    }

    func sendCoachingMessage(userId: UUID, body: String) async throws {
        struct Insert: Encodable {
            let user_id: UUID
            let sender_id: UUID
            let sender_role: String
            let body: String
        }
        try await client
            .from("coaching_messages")
            .insert(Insert(user_id: userId, sender_id: userId, sender_role: "student", body: body))
            .execute()
    }

    func unsendCoachingMessage(messageId: UUID) async throws {
        struct Params: Encodable { let p_message_id: UUID }
        try await client.rpc("unsend_coaching_message", params: Params(p_message_id: messageId)).execute()
    }

    func coachingMessageSignedUrl(path: String) async throws -> URL {
        let response = try await client.storage
            .from("coaching-messages")
            .createSignedURL(path: path, expiresIn: 3600)
        return response
    }

    func uploadCoachingMessageAttachment(path: String, data: Data, contentType: String) async throws {
        try await client.storage
            .from("coaching-messages")
            .upload(path, data: data, options: FileOptions(contentType: contentType))
    }

    func uploadCoachingMessageImage(path: String, data: Data) async throws {
        let contentType = CoachingMessageAttachmentHelper.detectImageContentType(data: data) ?? "image/jpeg"
        try await uploadCoachingMessageAttachment(path: path, data: data, contentType: contentType)
    }

    func insertCoachingMessageAttachment(
        id: UUID,
        userId: UUID,
        attachmentType: String,
        path: String,
        name: String
    ) async throws {
        struct Insert: Encodable {
            let id: UUID
            let user_id: UUID
            let sender_id: UUID
            let sender_role: String
            let body: String
            let attachment_type: String
            let attachment_path: String
            let attachment_name: String
        }
        try await client
            .from("coaching_messages")
            .insert(
                Insert(
                    id: id,
                    user_id: userId,
                    sender_id: userId,
                    sender_role: "student",
                    body: "",
                    attachment_type: attachmentType,
                    attachment_path: path,
                    attachment_name: name
                )
            )
            .execute()
    }
}

struct CoachingDiaryDestination: Decodable, Sendable {
    let server: String
    let channelId: String
    let channelName: String
}

enum CoachingDiaryStatus: String, Decodable, Sendable {
    case posted
    case notPosted = "not_posted"
    case unconfirmed
}

extension SupabaseService {
    private struct CoachingDiaryRequest: Encodable {
        let action: String
        var destination: String? = nil
        var expected_channel_id: String? = nil
        var include_practice_tasks: Bool? = nil
        var task_id: UUID? = nil
        var note: String? = nil
    }

    private struct CoachingDiaryResponse: Decodable {
        let destination: CoachingDiaryDestination?
        let status: CoachingDiaryStatus?
    }

    private func coachingDiaryRequest(_ body: CoachingDiaryRequest) async throws -> CoachingDiaryResponse {
        let token = try await accessToken()
        let url = Config.supabaseURL
            .appendingPathComponent("functions")
            .appendingPathComponent("v1")
            .appendingPathComponent("coaching-discord-diary")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw SupabaseServiceError.invalidResponse
        }
        return try JSONDecoder().decode(CoachingDiaryResponse.self, from: data)
    }

    func fetchCoachingDiaryDestination() async -> CoachingDiaryDestination? {
        let response = try? await coachingDiaryRequest(CoachingDiaryRequest(action: "destination"))
        return response?.destination
    }

    func shareCoachingPracticeNote(taskId: UUID, note: String, destination: CoachingDiaryDestination, includePracticeTasks: Bool) async -> CoachingDiaryStatus {
        let request = CoachingDiaryRequest(action: "share", destination: destination.server, expected_channel_id: destination.channelId, include_practice_tasks: includePracticeTasks, task_id: taskId, note: note)
        let response = try? await coachingDiaryRequest(request)
        return response?.status ?? .unconfirmed
    }
}

struct LongTonePreset: Decodable, Identifiable {
    let id: String
    let category: String
    let notes: [String]
    let note_order: String
    let duration_seconds: Int
    let allow_octaves: Bool
    let transpose: Int
}

extension SupabaseService {
    func fetchLongTonePresets() async throws -> [LongTonePreset] {
        try await client.from("balloon_long_tone_presets")
            .select("id,category,notes,note_order,duration_seconds,allow_octaves,transpose")
            .execute().value
    }
}
