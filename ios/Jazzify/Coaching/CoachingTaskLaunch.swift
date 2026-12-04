import Foundation

enum CoachingTaskLaunch {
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

    private static func buildHash(base: String, params: [String: String]) -> String {
        let query = params
            .map { key, value in
                let encoded = value.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? value
                return "\(key)=\(encoded)"
            }
            .sorted()
            .joined(separator: "&")
        return "\(base)?\(query)"
    }

    private static func appendCoachingQuery(to hash: String, taskId: UUID) -> String {
        let parts = hash.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let path = String(parts[0])
        var params = URLComponents(string: "?\(parts.count > 1 ? parts[1] : "")")?.queryItems ?? []
        params.append(URLQueryItem(name: "coachingTaskId", value: taskId.uuidString.lowercased()))
        params.append(URLQueryItem(name: "returnTo", value: "coaching"))
        let query = params
            .map { "\($0.name)=\($0.value ?? "")" }
            .joined(separator: "&")
        return "\(path)?\(query)"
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
        guard !lessonId.isEmpty, !lessonSongId.isEmpty else {
            return "coaching?coachingTaskId=\(task.id.uuidString.lowercased())&returnTo=coaching"
        }

        var params: [String: String] = [
            "lessonId": lessonId,
            "lessonSongId": lessonSongId,
        ]
        if let encoded = encodeClearConditions(task.clearConditions) {
            params["clearConditions"] = encoded
        }

        let base: String?
        switch task.taskType {
        case "defense":
            guard let stageId = config["stageId"]?.stringValue else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "defense-lesson", params: params)
        case "ear_training":
            guard let stageId = config["stageId"]?.stringValue else { return nil }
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
            guard let trainingId = config["trainingId"]?.stringValue else { return nil }
            params["trainingId"] = trainingId
            base = buildHash(base: "training-lesson", params: params)
        case "training_goal_set":
            guard let goalSetId = config["goalSetId"]?.stringValue else { return nil }
            params.removeAll()
            params["view"] = "goal"
            params["goalSetId"] = goalSetId
            params["lessonId"] = lessonId
            base = buildHash(base: "training", params: params)
        case "balloon_rush":
            guard let stageId = config["stageId"]?.stringValue else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "balloon-rush-lesson", params: params)
        case "video_lesson":
            guard let stageId = config["stageId"]?.stringValue else { return nil }
            params["stageId"] = stageId
            base = buildHash(base: "video-lesson", params: params)
        case "fantasy":
            guard let stageId = config["stageId"]?.stringValue else { return nil }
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