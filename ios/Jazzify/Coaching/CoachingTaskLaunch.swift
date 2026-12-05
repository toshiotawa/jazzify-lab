import Foundation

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
            completionNote: ""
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
    private static func encodeClearConditions(_ raw: [String: CoachingJSONValue]) -> String? {
        var dict: [String: Any] = [
            "key": raw["key"]?.intValue ?? 0,
            "speed": raw["speed"]?.doubleValue ?? 1,
            "rank": raw["rank"]?.stringValue ?? "S",
            "count": raw["count"]?.intValue ?? 1,
            "notation_setting": raw["notation_setting"]?.stringValue ?? "default",
        ]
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
        if let encoded = encodeClearConditions(task.clearConditions) {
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