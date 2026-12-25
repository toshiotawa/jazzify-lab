import AVFoundation
import PhotosUI
import Realtime
import Supabase
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct CoachingMessagesView: View {
    @EnvironmentObject var appState: AppState
    let onboardingReady: Bool
    let readOnly: Bool
    @State private var messages: [CoachingMessageRow] = []

    init(onboardingReady: Bool = true, readOnly: Bool = false) {
        self.readOnly = readOnly
        self.onboardingReady = onboardingReady
    }
    @State private var attachmentUrls: [UUID: URL] = [:]
    @State private var draft = ""
    @State private var sending = false
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var showAudioImporter = false
    @State private var alertMessage: String?
    @State private var isLoading = false
    @State private var loadError: String?

    private var locale: AppLocale { appState.locale }

    var body: some View {
        VStack(spacing: 0) {
            if readOnly && isLoading && messages.isEmpty {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if readOnly, let loadError {
                VStack(spacing: 12) {
                    Text(loadError)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                    Button(L10n.t("common.retry", locale: locale, namespace: "coaching")) {
                        Task { await bootstrapMessages() }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "047857"))
                }
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 10) {
                            ForEach(messages) { message in
                                messageRow(message)
                                    .id(message.id)
                            }
                        }
                        .padding()
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onChange(of: messages.count) { _ in
                        scrollToBottom(proxy: proxy)
                    }
                }
            }
            if !readOnly {
                HStack(spacing: 8) {
                    PhotosPicker(selection: $selectedPhoto, matching: .images) {
                        Image(systemName: "photo")
                    }
                    .disabled(sending)
                    Button {
                        showAudioImporter = true
                    } label: {
                        Image(systemName: "waveform")
                    }
                    .disabled(sending)
                    TextField(L10n.t("messages.placeholder", locale: locale, namespace: "coaching"), text: $draft, axis: .vertical)
                        .textFieldStyle(.roundedBorder)
                    Button(sending ? "…" : L10n.t("messages.send", locale: locale, namespace: "coaching")) {
                        Task { await sendText() }
                    }
                    .disabled(sending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding()
            }
        }
        .task(id: "\(appState.profile?.id.uuidString ?? "")-\(onboardingReady)") {
            guard onboardingReady else { return }
            await bootstrapMessages()
        }
        .onChange(of: selectedPhoto) { item in
            guard let item = item else { return }
            Task { await sendImage(item: item) }
        }
        .fileImporter(
            isPresented: $showAudioImporter,
            allowedContentTypes: [.mp3, .mpeg4Audio, .wav, .audio],
            allowsMultipleSelection: false
        ) { result in
            switch result {
            case .success(let urls):
                guard let url = urls.first else { return }
                Task { await sendAudio(url: url) }
            case .failure:
                alertMessage = L10n.t("messages.audioOpenFailed", locale: locale, namespace: "coaching")
            }
        }
        .alert(
            L10n.t("common.notice", locale: locale, namespace: "coaching"),
            isPresented: Binding(
                get: { alertMessage != nil },
                set: { if !$0 { alertMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) { alertMessage = nil }
        } message: {
            Text(alertMessage ?? "")
        }
    }

    @ViewBuilder
    private func messageRow(_ message: CoachingMessageRow) -> some View {
        if message.isDeleted {
            Text(L10n.t("messages.removed", locale: locale, namespace: "coaching"))
                .font(.caption2)
                .foregroundStyle(.secondary)
                .italic()
                .frame(maxWidth: .infinity, alignment: .center)
        } else {
            messageBubble(message)
        }
    }

    @ViewBuilder
    private func messageBubble(_ message: CoachingMessageRow) -> some View {
        let isMine = message.senderRole == "student"
        let senderLabel = message.senderRole == "ai"
            ? L10n.t("messages.coach", locale: locale, namespace: "coaching")
            : L10n.t("messages.coach", locale: locale, namespace: "coaching")
        VStack(alignment: isMine ? .trailing : .leading, spacing: 4) {
            if !isMine {
                Text(senderLabel)
                    .font(.caption2.bold())
                    .foregroundStyle(Color(hex: "c4b5fd"))
            }
            if !message.body.isEmpty {
                ExternalHttpsText(text: message.body)
                    .padding(10)
                    .background(isMine ? Color.green.opacity(0.25) : Color.white.opacity(0.08))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            if message.attachmentType == "image", let path = message.attachmentPath {
                CoachingMessageAttachmentImage(url: attachmentUrls[message.id])
                    .task { await cacheAttachmentURL(messageId: message.id, path: path) }
            }
            if message.attachmentType == "audio",
               message.attachmentPath != nil,
               let url = attachmentUrls[message.id] {
                CoachingMessageAttachmentAudio(
                    url: url,
                    fileName: message.attachmentName ?? ""
                )
            } else if message.attachmentType == "audio", let path = message.attachmentPath {
                ProgressView()
                    .task { await cacheAttachmentURL(messageId: message.id, path: path) }
            }
            if let sentAt = messageSentAt(message.createdAt) {
                Text(sentAt)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if isMine && !readOnly {
                Button(L10n.t("messages.unsend", locale: locale, namespace: "coaching")) {
                    Task { await unsend(message.id) }
                }
                .font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, alignment: isMine ? .trailing : .leading)
    }

    private func messageSentAt(_ raw: String) -> String? {
        guard let date = TrainingActivity.parseInternetDate(raw) else { return nil }
        let timezone = CoachingPlanLayout.resolveCoachingTimezone(profile: appState.profile)
        return TrainingActivity.formatLocalDateTime(date, timezone: timezone)
    }

    @MainActor
    private func bootstrapMessages() async {
        guard let userId = appState.profile?.id else { return }
        await reloadMessages(userId: userId)
        if !readOnly { await subscribeToRealtime(userId: userId) }
    }

    @MainActor
    private func reloadMessages(userId: UUID) async {
        isLoading = true
        defer { isLoading = false }
        do {
            let rows = try await SupabaseService.shared.fetchCoachingMessages(userId: userId)
            loadError = nil
            messages = rows
            await refreshAttachmentUrls(for: rows)
        } catch {
            if readOnly {
                loadError = L10n.t("messages.loadFailed", locale: locale, namespace: "coaching")
            }
        }
    }

    @MainActor
    private func refreshAttachmentUrls(for rows: [CoachingMessageRow]) async {
        for row in rows where !row.isDeleted {
            guard let path = row.attachmentPath, attachmentUrls[row.id] == nil else { continue }
            await cacheAttachmentURL(messageId: row.id, path: path)
        }
    }

    @MainActor
    private func cacheAttachmentURL(messageId: UUID, path: String) async {
        guard attachmentUrls[messageId] == nil else { return }
        if let url = try? await SupabaseService.shared.coachingMessageSignedUrl(path: path) {
            attachmentUrls[messageId] = url
        }
    }

    private func subscribeToRealtime(userId: UUID) async {
        let client = SupabaseService.shared.client
        let channel = client.realtimeV2.channel("coaching-messages-\(userId.uuidString.lowercased())")
        let changes = channel.postgresChange(
            AnyAction.self,
            schema: "public",
            table: "coaching_messages",
            filter: .eq("user_id", value: userId.uuidString.lowercased())
        )
        do {
            try await channel.subscribeWithError()
        } catch {
            await client.removeChannel(channel)
            return
        }
        defer {
            Task { await client.removeChannel(channel) }
        }
        for await _ in changes {
            guard !Task.isCancelled else { break }
            await reloadMessages(userId: userId)
        }
    }

    private func scrollToBottom(proxy: ScrollViewProxy) {
        guard let lastId = messages.last?.id else { return }
        withAnimation(.easeOut(duration: 0.2)) {
            proxy.scrollTo(lastId, anchor: .bottom)
        }
    }

    @MainActor
    private func sendText() async {
        guard let userId = appState.profile?.id else { return }
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        sending = true
        defer { sending = false }
        do {
            try await SupabaseService.shared.sendCoachingMessage(userId: userId, body: text)
            draft = ""
            await reloadMessages(userId: userId)
        } catch {
            alertMessage = L10n.t("messages.sendFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func unsend(_ id: UUID) async {
        guard let userId = appState.profile?.id else { return }
        try? await SupabaseService.shared.unsendCoachingMessage(messageId: id)
        await reloadMessages(userId: userId)
    }

    @MainActor
    private func sendImage(item: PhotosPickerItem) async {
        defer { selectedPhoto = nil }
        guard let userId = appState.profile?.id else { return }
        guard let rawData = try? await item.loadTransferable(type: Data.self) else {
            return
        }
        let uploadData: Data
        let contentType: String
        if let detected = CoachingMessageAttachmentHelper.detectImageContentType(data: rawData) {
            uploadData = rawData
            contentType = detected
        } else if let uiImage = UIImage(data: rawData),
                  let jpegData = uiImage.jpegData(compressionQuality: 0.85) {
            uploadData = jpegData
            contentType = "image/jpeg"
        } else {
            alertMessage = L10n.t("messages.unsupportedImage", locale: locale, namespace: "coaching")
            return
        }
        guard CoachingMessageAttachmentHelper.validateByteCount(uploadData) else {
            alertMessage = L10n.t("messages.imageTooLarge", locale: locale, namespace: "coaching")
            return
        }
        await uploadAttachment(
            userId: userId,
            data: uploadData,
            contentType: contentType,
            originalName: CoachingMessageAttachmentHelper.defaultFileName(contentType: contentType)
        )
    }

    @MainActor
    private func sendAudio(url: URL) async {
        guard let userId = appState.profile?.id else { return }
        let accessed = url.startAccessingSecurityScopedResource()
        defer {
            if accessed { url.stopAccessingSecurityScopedResource() }
        }
        guard let contentType = CoachingMessageAttachmentHelper.contentTypeForAudio(url: url) else {
            await MainActor.run {
                alertMessage = L10n.t("messages.unsupportedAudio", locale: locale, namespace: "coaching")
            }
            return
        }
        guard let data = try? Data(contentsOf: url) else {
            await MainActor.run {
                alertMessage = L10n.t("messages.audioReadFailed", locale: locale, namespace: "coaching")
            }
            return
        }
        guard CoachingMessageAttachmentHelper.validateByteCount(data) else {
            await MainActor.run {
                alertMessage = L10n.t("messages.audioTooLarge", locale: locale, namespace: "coaching")
            }
            return
        }
        await uploadAttachment(
            userId: userId,
            data: data,
            contentType: contentType,
            originalName: url.lastPathComponent
        )
    }

    private func uploadAttachment(
        userId: UUID,
        data: Data,
        contentType: String,
        originalName: String
    ) async {
        guard let kind = CoachingMessageAttachmentHelper.attachmentKind(contentType: contentType) else {
            await MainActor.run {
                alertMessage = L10n.t("messages.fileNotAttachable", locale: locale, namespace: "coaching")
            }
            return
        }
        await MainActor.run { sending = true }
        defer {
            Task { @MainActor in sending = false }
        }
        let messageId = UUID()
        let safeName = CoachingMessageAttachmentHelper.sanitizeFileName(originalName)
        let path = CoachingMessageAttachmentHelper.storagePath(
            userId: userId,
            messageId: messageId,
            fileName: safeName
        )
        do {
            try await SupabaseService.shared.uploadCoachingMessageAttachment(
                path: path,
                data: data,
                contentType: contentType
            )
            try await SupabaseService.shared.insertCoachingMessageAttachment(
                id: messageId,
                userId: userId,
                attachmentType: kind.rawValue,
                path: path,
                name: safeName
            )
            await reloadMessages(userId: userId)
        } catch {
            await MainActor.run {
                alertMessage = L10n.t("messages.uploadFailed", locale: locale, namespace: "coaching")
            }
        }
    }
}

private struct CoachingMessageAttachmentImage: View {
    let url: URL?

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
    }
}

private struct CoachingMessageAttachmentAudio: View {
    let url: URL
    let fileName: String

    @State private var player: AVPlayer?
    @State private var isPlaying = false
    @State private var isScrubbing = false
    @State private var progress: Double = 0
    @State private var duration: Double = 0
    @State private var timeObserver: Any?
    @State private var endObserver: NSObjectProtocol?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !fileName.isEmpty {
                Text(fileName)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            HStack(spacing: 12) {
                Button {
                    togglePlayback()
                } label: {
                    Image(systemName: isPlaying ? "pause.circle.fill" : "play.circle.fill")
                        .font(.title2)
                        .foregroundStyle(.green)
                }
                .buttonStyle(.plain)

                Slider(
                    value: Binding(
                        get: { progress },
                        set: { progress = $0 }
                    ),
                    in: 0...max(duration, 0.01),
                    onEditingChanged: { editing in
                        isScrubbing = editing
                        if !editing {
                            seek(to: progress)
                        }
                    }
                )

                Text("\(formatTime(progress)) / \(formatTime(duration))")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .padding(12)
        .background(Color.white.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .onAppear {
            preparePlayer()
        }
        .onDisappear {
            tearDownPlayer()
        }
    }

    private func preparePlayer() {
        let item = AVPlayerItem(url: url)
        let avPlayer = AVPlayer(playerItem: item)
        player = avPlayer
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        Task {
            if let loaded = try? await item.asset.load(.duration) {
                let sec = loaded.seconds
                if sec.isFinite, sec > 0 {
                    await MainActor.run { duration = sec }
                }
            }
        }
        endObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: item,
            queue: .main
        ) { _ in
            isPlaying = false
            if duration > 0 {
                progress = duration
            }
        }
        timeObserver = avPlayer.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.25, preferredTimescale: 600),
            queue: .main
        ) { time in
            if !isScrubbing, time.seconds.isFinite {
                progress = time.seconds
            }
            if let currentItem = avPlayer.currentItem {
                let itemDuration = currentItem.duration.seconds
                if itemDuration.isFinite, itemDuration > 0 {
                    duration = itemDuration
                }
            }
        }
    }

    private func tearDownPlayer() {
        if let endObserver {
            NotificationCenter.default.removeObserver(endObserver)
        }
        endObserver = nil
        if let timeObserver, let player {
            player.removeTimeObserver(timeObserver)
        }
        timeObserver = nil
        player?.pause()
        player = nil
        isPlaying = false
    }

    private func togglePlayback() {
        guard let player else { return }
        if isPlaying {
            player.pause()
            isPlaying = false
        } else {
            if progress >= duration, duration > 0 {
                player.seek(to: .zero)
                progress = 0
            }
            player.play()
            isPlaying = true
        }
    }

    private func seek(to seconds: Double) {
        guard let player else { return }
        let clamped = min(max(0, seconds), max(duration, 0))
        progress = clamped
        player.seek(to: CMTime(seconds: clamped, preferredTimescale: 600))
    }

    private func formatTime(_ seconds: Double) -> String {
        guard seconds.isFinite, seconds >= 0 else { return "0:00" }
        let total = Int(seconds.rounded(.down))
        let minutes = total / 60
        let remain = total % 60
        return String(format: "%d:%02d", minutes, remain)
    }
}