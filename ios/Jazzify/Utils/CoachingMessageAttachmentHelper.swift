import Foundation
import UniformTypeIdentifiers

enum CoachingMessageAttachmentKind: String, Sendable {
    case image
    case audio
}

enum CoachingMessageAttachmentHelper {
    static let maxByteCount = 20 * 1024 * 1024

    static func sanitizeFileName(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "upload.bin" }
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-")
        let scalars = trimmed.unicodeScalars.map { allowed.contains($0) ? Character($0) : "_" }
        let safe = String(scalars)
        return safe.isEmpty ? "upload.bin" : safe
    }

    static func validateByteCount(_ data: Data) -> Bool {
        data.count <= maxByteCount
    }

    static func detectImageContentType(data: Data) -> String? {
        guard data.count >= 3 else { return nil }
        let bytes = [UInt8](data.prefix(12))
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) { return "image/jpeg" }
        if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) { return "image/png" }
        if bytes.starts(with: [0x47, 0x49, 0x46, 0x38]) { return "image/gif" }
        if bytes.count >= 12,
           bytes[0] == 0x52, bytes[1] == 0x49, bytes[2] == 0x46, bytes[3] == 0x46,
           bytes[8] == 0x57, bytes[9] == 0x45, bytes[10] == 0x42, bytes[11] == 0x50 {
            return "image/webp"
        }
        return nil
    }

    static func contentTypeForAudio(url: URL) -> String? {
        if let type = UTType(filenameExtension: url.pathExtension) {
            if type.conforms(to: .mpeg4Audio) { return "audio/mp4" }
            if type.conforms(to: .mp3) { return "audio/mpeg" }
            if type.conforms(to: .wav) { return "audio/wav" }
        }
        switch url.pathExtension.lowercased() {
        case "m4a": return "audio/x-m4a"
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        case "mp4", "aac": return "audio/mp4"
        default: return nil
        }
    }

    static func attachmentKind(contentType: String) -> CoachingMessageAttachmentKind? {
        if contentType.hasPrefix("image/") { return .image }
        if contentType.hasPrefix("audio/") { return .audio }
        return nil
    }

    static func defaultFileName(contentType: String) -> String {
        switch contentType {
        case "image/jpeg": return "upload.jpg"
        case "image/png": return "upload.png"
        case "image/gif": return "upload.gif"
        case "image/webp": return "upload.webp"
        case "audio/mpeg": return "upload.mp3"
        case "audio/mp4": return "upload.m4a"
        case "audio/x-m4a": return "upload.m4a"
        case "audio/wav": return "upload.wav"
        default: return "upload.bin"
        }
    }

    static func storagePath(userId: UUID, messageId: UUID, fileName: String) -> String {
        "\(userId.uuidString.lowercased())/\(messageId.uuidString.lowercased())/\(sanitizeFileName(fileName))"
    }
}