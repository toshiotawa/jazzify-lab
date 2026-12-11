import Foundation

/// 復習キュー状態をユーザー単位のローカル JSON ファイルへ保存・復元する。
/// 保存・読み込み失敗はサイレントにフォールバックし、アプリ進行を妨げない。
struct TrainingReviewStore: Sendable {
    static let shared = TrainingReviewStore()

    #if DEBUG
    static var qaDirectoryURL: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("JazzifyQAReview", isDirectory: true)
    }
    #endif

    private let baseDirectoryURL: URL?

    init(baseDirectoryURL: URL? = nil) {
        self.baseDirectoryURL = baseDirectoryURL
    }

    func fileURL(for userId: UUID?) -> URL {
        let userKey = userId?.uuidString.lowercased() ?? "guest"
        return resolvedDirectoryURL().appendingPathComponent("training_review_\(userKey).json", isDirectory: false)
    }

    func load(userId: UUID?) -> TrainingReviewQueue {
        let url = fileURL(for: userId)
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(TrainingReviewQueue.self, from: data) else {
            return TrainingReviewQueue()
        }
        return decoded
    }

    func save(_ queue: TrainingReviewQueue, userId: UUID?) {
        let directory = resolvedDirectoryURL()
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let data = try JSONEncoder().encode(queue)
            try data.write(to: fileURL(for: userId), options: .atomic)
        } catch {
            // 要件通りサイレントに失敗させる
        }
    }

    func reset(userId: UUID?) {
        try? FileManager.default.removeItem(at: fileURL(for: userId))
    }

    private func resolvedDirectoryURL() -> URL {
        if let baseDirectoryURL {
            return baseDirectoryURL
        }
        #if DEBUG
        if QAHarness.isActive {
            return Self.qaDirectoryURL
        }
        #endif
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return appSupport.appendingPathComponent("Jazzify", isDirectory: true)
    }
}
