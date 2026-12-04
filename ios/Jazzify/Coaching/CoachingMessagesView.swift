import SwiftUI
import PhotosUI

struct CoachingMessagesView: View {
    @EnvironmentObject var appState: AppState
    @State private var messages: [CoachingMessageRow] = []
    @State private var draft = ""
    @State private var sending = false
    @State private var selectedPhoto: PhotosPickerItem?

    private var locale: AppLocale { appState.locale }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    ForEach(messages.filter { !$0.isDeleted }) { message in
                        messageBubble(message)
                    }
                }
                .padding()
            }
            HStack(spacing: 8) {
                PhotosPicker(selection: $selectedPhoto, matching: .images) {
                    Image(systemName: "photo")
                }
                TextField(locale == .ja ? "メッセージ" : "Message", text: $draft, axis: .vertical)
                    .textFieldStyle(.roundedBorder)
                Button(sending ? "…" : (locale == .ja ? "送信" : "Send")) {
                    Task { await sendText() }
                }
                .disabled(sending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding()
        }
        .task { await reload() }
        .onChange(of: selectedPhoto) { item in
            guard let item else { return }
            Task { await sendImage(item: item) }
        }
    }

    @ViewBuilder
    private func messageBubble(_ message: CoachingMessageRow) -> some View {
        let isMine = message.senderId == appState.profile?.id
        VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
            if !message.body.isEmpty {
                ExternalHttpsText(text: message.body)
                    .padding(10)
                    .background(isMine ? Color.green.opacity(0.25) : Color.white.opacity(0.08))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            if message.attachmentType == "image", let path = message.attachmentPath {
                CoachingMessageAttachmentImage(path: path)
            }
            if isMine, !message.isDeleted {
                Button(locale == .ja ? "取り消し" : "Unsend") {
                    Task { await unsend(message.id) }
                }
                .font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, alignment: isMine ? .trailing : .leading)
    }

    private func reload() async {
        guard let userId = appState.profile?.id else { return }
        messages = (try? await SupabaseService.shared.fetchCoachingMessages(userId: userId)) ?? []
    }

    private func sendText() async {
        guard let userId = appState.profile?.id else { return }
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        sending = true
        defer { sending = false }
        try? await SupabaseService.shared.sendCoachingMessage(userId: userId, body: text)
        draft = ""
        await reload()
    }

    private func unsend(_ id: UUID) async {
        try? await SupabaseService.shared.unsendCoachingMessage(messageId: id)
        await reload()
    }

    private func sendImage(item: PhotosPickerItem) async {
        guard let userId = appState.profile?.id else { return }
        guard let data = try? await item.loadTransferable(type: Data.self) else { return }
        let messageId = UUID()
        let path = "\(userId.uuidString.lowercased())/\(messageId.uuidString.lowercased())/upload.jpg"
        do {
            try await SupabaseService.shared.uploadCoachingMessageImage(path: path, data: data)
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
            try await SupabaseService.shared.client
                .from("coaching_messages")
                .insert(
                    Insert(
                        id: messageId,
                        user_id: userId,
                        sender_id: userId,
                        sender_role: "student",
                        body: "",
                        attachment_type: "image",
                        attachment_path: path,
                        attachment_name: "upload.jpg"
                    )
                )
                .execute()
            selectedPhoto = nil
            await reload()
        } catch {
            selectedPhoto = nil
        }
    }
}

private struct CoachingMessageAttachmentImage: View {
    let path: String
    @State private var url: URL?

    var body: some View {
        Group {
            if let url {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFit()
                } placeholder: {
                    ProgressView()
                }
            } else {
                ProgressView()
            }
        }
        .task {
            url = try? await SupabaseService.shared.coachingMessageSignedUrl(path: path)
        }
    }
}