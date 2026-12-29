import Foundation

enum CoachingTargetRank {
    private static let scoreMap: [String: Int] = [
        "SS": 7, "S": 6, "A": 5, "B": 4, "C": 3, "D": 2, "E": 1, "F": 0,
    ]
    private static let precisionRanks: Set<String> = ["S", "A", "B", "C"]

    static func normalize(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let token = raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return scoreMap[token] != nil ? token : nil
    }

    static func meetsTarget(achieved: String?, required: String?) -> Bool {
        guard let req = normalize(required), let reqScore = scoreMap[req] else {
            return true
        }
        guard let ach = normalize(achieved), let achScore = scoreMap[ach] else {
            return false
        }
        return achScore >= reqScore
    }

    static func summarizeGoalSetRanks(_ ranks: [String]) -> String? {
        let valid = ranks.compactMap { normalize($0) }
        guard let first = valid.first else { return nil }
        var minRank = first
        var maxRank = first
        for rank in valid {
            if (scoreMap[rank] ?? 0) < (scoreMap[minRank] ?? 0) {
                minRank = rank
            }
            if (scoreMap[rank] ?? 0) > (scoreMap[maxRank] ?? 0) {
                maxRank = rank
            }
        }
        return minRank == maxRank ? minRank : "\(minRank)〜\(maxRank)"
    }

    static func resolve(
        taskType: String,
        clearConditions: [String: CoachingJSONValue]?,
        launchConfig: [String: CoachingJSONValue]?,
        earTrainingMode: String? = nil,
        resolvedTargetRank: String? = nil,
        goalSetRankSummary: String? = nil
    ) -> String? {
        let rawRank = normalize(clearConditions?["rank"]?.stringValue)

        if taskType == "training" {
            if launchConfig?["miniGame"]?.stringValue == "balloon_long_tone" { return nil }
            return normalize(resolvedTargetRank) ?? rawRank ?? "C"
        }

        if taskType == "training_goal_set" {
            if let pre = resolvedTargetRank?.trimmingCharacters(in: .whitespacesAndNewlines), !pre.isEmpty {
                return pre
            }
            if let summary = goalSetRankSummary?.trimmingCharacters(in: .whitespacesAndNewlines), !summary.isEmpty {
                return summary
            }
            return rawRank ?? "GOAL_SET"
        }

        if taskType == "ear_training" {
            let configMode = launchConfig?["earTrainingMode"]?.stringValue ?? launchConfig?["mode"]?.stringValue
            let mode = (earTrainingMode ?? configMode ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard mode == "chord_precision" else {
                return nil
            }
            if let pre = normalize(resolvedTargetRank), precisionRanks.contains(pre) {
                return pre
            }
            if let rawRank, precisionRanks.contains(rawRank) {
                return rawRank
            }
            return "B"
        }

        // Phrase Defense (`defense`) and all other modes have no target rank
        return nil
    }

    static func badgeText(targetRank: String?, locale: AppLocale) -> String? {
        guard let targetRank, !targetRank.isEmpty else { return nil }
        if targetRank == "GOAL_SET" {
            return L10n.t("targetRank.multiple", locale: locale, namespace: "coaching")
        }
        return L10n.t("targetRank.single", locale: locale, namespace: "coaching", params: ["rank": targetRank])
    }
}

enum CoachingClearConditionsParser {
    static func parse(_ raw: [String: CoachingJSONValue]) -> LessonClearConditions? {
        let hasValue = raw["key"] != nil
            || raw["speed"] != nil
            || raw["rank"] != nil
            || raw["count"] != nil
            || raw["notation_setting"] != nil
            || raw["requires_days"] != nil
            || raw["daily_count"] != nil
        guard hasValue else { return nil }
        return LessonClearConditions(
            key: raw["key"]?.intValue,
            speed: raw["speed"]?.doubleValue,
            rank: raw["rank"]?.stringValue,
            count: raw["count"]?.intValue,
            notationSetting: raw["notation_setting"]?.stringValue,
            requiresDays: raw["requires_days"]?.boolValue,
            dailyCount: raw["daily_count"]?.intValue
        )
    }
}

enum CoachingTaskLaunch {
    static func supportsNativeLaunch(_ taskType: String) -> Bool {
        switch taskType {
        case "defense", "ear_training", "survival", "training", "training_goal_set",
             "balloon_rush", "video_lesson", "input_tutorial":
            return true
        default:
            return false
        }
    }

    /// Mini-games that are authored as coaching/slide/review tasks but are played on Web only.
    static func isWebOnlyMiniGame(taskType: String, launchConfig: [String: CoachingJSONValue]?) -> Bool {
        taskType == "training" && launchConfig?["miniGame"]?.stringValue == "balloon_long_tone"
    }

    static func resolveLessonIds(_ task: CoachingDayTaskRow) -> (UUID, UUID) {
        let config = task.launchConfig
        if let lessonId = config["lessonId"]?.stringValue.flatMap(UUID.init(uuidString:)),
           let lessonSongId = config["lessonSongId"]?.stringValue.flatMap(UUID.init(uuidString:)) {
            return (lessonId, lessonSongId)
        }
        return (task.userId, task.id)
    }

    static func coachingTarget(for task: CoachingDayTaskRow) -> AssignmentClearTarget {
        .coachingTask(taskId: task.id)
    }

    static func virtualTaskRow(
        from block: CoachingSlideBlockDTO,
        slideId: UUID,
        userId: UUID
    ) -> CoachingDayTaskRow? {
        guard block.type == "game_task",
              let taskType = block.taskType,
              !taskType.isEmpty else {
            return nil
        }
        return CoachingDayTaskRow(
            id: UUID(),
            dayId: slideId,
            userId: userId,
            orderIndex: 0,
            taskType: taskType,
            title: block.title ?? "",
            titleEn: block.titleEn ?? "",
            description: block.description ?? "",
            descriptionEn: block.descriptionEn ?? "",
            slideId: slideId,
            targetRefId: block.targetRefId,
            launchConfig: block.launchConfig ?? [:],
            clearConditions: block.clearConditions ?? [:],
            isRequired: true,
            isCompleted: false,
            completionNote: "",
            earTrainingMode: block.earTrainingMode,
            goalSetTargetRankSummary: block.resolvedTargetRank
        )
    }

    static func webGameHashForEmbeddedBlock(
        slideId: UUID,
        block: CoachingSlideBlockDTO,
        coachingTaskId: UUID?,
        userId: UUID
    ) -> String? {
        guard let blockId = block.id, !blockId.isEmpty,
              let virtualTask = virtualTaskRow(from: block, slideId: slideId, userId: userId),
              let base = webGameHash(for: virtualTask) else {
            return nil
        }
        let parts = base.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let path = String(parts[0])
        var params = (URLComponents(string: "?\(parts.count > 1 ? parts[1] : "")")?.queryItems ?? [])
            .filter { $0.name != "coachingTaskId" && $0.name != "returnTo" }
        params.append(URLQueryItem(name: "slideId", value: slideId.uuidString.lowercased()))
        params.append(URLQueryItem(name: "slideBlockId", value: blockId))
        params.append(URLQueryItem(name: "returnTo", value: "coaching-slide"))
        if let coachingTaskId {
            params.append(URLQueryItem(name: "coachingTaskId", value: coachingTaskId.uuidString.lowercased()))
        }
        let query = encodeQueryItems(params)
        return "\(path)?\(query)"
    }

    static func virtualTaskRow(
        from reviewItem: CoachingReviewItemRow,
        cycleId: UUID,
        userId: UUID
    ) -> CoachingDayTaskRow {
        CoachingDayTaskRow(
            id: reviewItem.sourceTaskId ?? UUID(),
            dayId: cycleId,
            userId: userId,
            orderIndex: 0,
            taskType: reviewItem.taskType,
            title: reviewItem.title,
            titleEn: reviewItem.titleEn,
            description: reviewItem.description,
            descriptionEn: reviewItem.descriptionEn,
            slideId: reviewItem.slideId,
            targetRefId: reviewItem.targetRefId,
            launchConfig: reviewItem.launchConfig,
            clearConditions: reviewItem.clearConditions,
            isRequired: true,
            isCompleted: false,
            completionNote: "",
            earTrainingMode: reviewItem.earTrainingMode,
            goalSetTargetRankSummary: reviewItem.resolvedTargetRank
        )
    }

    static func webGameHash(
        for reviewItem: CoachingReviewItemRow,
        cycleId: UUID,
        userId: UUID
    ) -> String? {
        let virtualTask = virtualTaskRow(from: reviewItem, cycleId: cycleId, userId: userId)
        guard let base = webGameHash(for: virtualTask) else {
            return nil
        }
        let parts = base.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let path = String(parts[0])
        var params = (URLComponents(string: "?\(parts.count > 1 ? parts[1] : "")")?.queryItems ?? [])
            .filter { $0.name != "coachingTaskId" && $0.name != "returnTo" }
        params.append(URLQueryItem(name: "coachingReviewCycleId", value: cycleId.uuidString.lowercased()))
        params.append(URLQueryItem(name: "coachingReviewItemKey", value: reviewItem.itemKey))
        params.append(URLQueryItem(name: "returnTo", value: "coaching-review"))
        return "\(path)?\(encodeQueryItems(params))"
    }

    static func uuid(from config: [String: CoachingJSONValue], key: String, fallbackRef: String? = nil) -> UUID? {
        if let value = config[key]?.stringValue.flatMap(UUID.init(uuidString:)) {
            return value
        }
        return fallbackRef.flatMap(UUID.init(uuidString:))
    }

    static func stageUUID(task: CoachingDayTaskRow) -> UUID? {
        let config = task.launchConfig
        if let stageId = config["stageId"]?.stringValue.flatMap(UUID.init(uuidString:)) {
            return stageId
        }
        if let ref = task.targetRefId.flatMap(UUID.init(uuidString:)) {
            return ref
        }
        return nil
    }

    static func isSurvivalTutorial(_ task: CoachingDayTaskRow) -> Bool {
        task.launchConfig["is_survival_tutorial"]?.boolValue == true
    }
    private static func encodeClearConditions(
        _ raw: [String: CoachingJSONValue],
        resolvedTargetRank: String?
    ) -> String? {
        var dict: [String: Any] = [
            "key": raw["key"]?.intValue ?? 0,
            "speed": raw["speed"]?.doubleValue ?? 1,
            "count": raw["count"]?.intValue ?? 1,
            "notation_setting": raw["notation_setting"]?.stringValue ?? "default",
        ]
        if let rank = CoachingTargetRank.normalize(resolvedTargetRank) {
            dict["rank"] = rank
        }
        if let requiresDays = raw["requires_days"]?.boolValue {
            dict["requires_days"] = requiresDays
        }
        if let dailyCount = raw["daily_count"]?.intValue {
            dict["daily_count"] = dailyCount
        }
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }
        return string
    }

    private static let queryValueAllowed: CharacterSet = {
        var set = CharacterSet.urlQueryAllowed
        set.remove(charactersIn: "&=+#")
        return set
    }()

    private static func encodeQueryItems(_ items: [URLQueryItem]) -> String {
        items.map { item in
            let name = item.name.addingPercentEncoding(withAllowedCharacters: queryValueAllowed) ?? item.name
            let value = (item.value ?? "").addingPercentEncoding(withAllowedCharacters: queryValueAllowed) ?? (item.value ?? "")
            return "\(name)=\(value)"
        }.joined(separator: "&")
    }

    private static func buildHash(base: String, params: [String: String]) -> String {
        let items = params
            .sorted { $0.key < $1.key }
            .map { URLQueryItem(name: $0.key, value: $0.value) }
        return "\(base)?\(encodeQueryItems(items))"
    }

    private static func appendCoachingQuery(to hash: String, taskId: UUID) -> String {
        let parts = hash.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let path = String(parts[0])
        var params = URLComponents(string: "?\(parts.count > 1 ? parts[1] : "")")?.queryItems ?? []
        params.append(URLQueryItem(name: "coachingTaskId", value: taskId.uuidString.lowercased()))
        params.append(URLQueryItem(name: "returnTo", value: "coaching"))
        return "\(path)?\(encodeQueryItems(params))"
    }

    static func webGameHash(for task: CoachingDayTaskRow) -> String? {
        if task.taskType == "text_report" {
            return nil
        }
        if task.taskType == "slide", let slideId = task.slideId {
            let query =
                "tab=slides&slideId=\(slideId.uuidString.lowercased())&coachingTaskId=\(task.id.uuidString.lowercased())"
            return "coaching?\(query)"
        }

        let config = task.launchConfig
        let lessonId = config["lessonId"]?.stringValue ?? ""
        let lessonSongId = config["lessonSongId"]?.stringValue ?? ""
        let fallbackStageId = config["stageId"]?.stringValue ?? task.targetRefId

        var params: [String: String] = [:]
        if !lessonId.isEmpty {
            params["lessonId"] = lessonId
        }
        if !lessonSongId.isEmpty {
            params["lessonSongId"] = lessonSongId
        }
        let resolvedTargetRank = CoachingTargetRank.resolve(
            taskType: task.taskType,
            clearConditions: task.clearConditions,
            launchConfig: task.launchConfig,
            earTrainingMode: task.earTrainingMode,
            goalSetRankSummary: task.goalSetTargetRankSummary
        )
        if let encoded = encodeClearConditions(task.clearConditions, resolvedTargetRank: resolvedTargetRank) {
            params["clearConditions"] = encoded
        }

        let base: String?
        switch task.taskType {
        case "defense":
            guard let stageId = fallbackStageId, !stageId.isEmpty else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "defense-lesson", params: params)
        case "ear_training":
            guard let stageId = fallbackStageId, !stageId.isEmpty else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "ear-training-lesson", params: params)
        case "survival":
            if let stageNumber = config["stageNumber"]?.intValue {
                params["stageNumber"] = String(stageNumber)
            }
            if let category = config["mapCategory"]?.stringValue {
                params["mapCategory"] = category
            }
            base = buildHash(base: "survival-lesson", params: params)
        case "training":
            guard let trainingId = config["trainingId"]?.stringValue ?? task.targetRefId, !trainingId.isEmpty else { return nil }
            params["trainingId"] = trainingId
            base = buildHash(base: "training-lesson", params: params)
        case "training_goal_set":
            guard let goalSetId = config["goalSetId"]?.stringValue ?? task.targetRefId, !goalSetId.isEmpty else { return nil }
            params.removeAll()
            params["view"] = "goal"
            params["goalSetId"] = goalSetId
            if !lessonId.isEmpty {
                params["lessonId"] = lessonId
            }
            base = buildHash(base: "training", params: params)
        case "balloon_rush":
            guard let stageId = fallbackStageId, !stageId.isEmpty else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "balloon-rush-lesson", params: params)
        case "video_lesson":
            guard let stageId = fallbackStageId, !stageId.isEmpty else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "video-lesson", params: params)
        case "fantasy":
            guard let stageId = fallbackStageId, !stageId.isEmpty else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "fantasy", params: params)
        case "input_tutorial":
            base = buildHash(base: "defense-tutorial-lesson", params: params)
        default:
            base = nil
        }

        guard let base else { return nil }
        return appendCoachingQuery(to: base, taskId: task.id)
    }
}