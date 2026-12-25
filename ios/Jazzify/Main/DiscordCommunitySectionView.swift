import SwiftUI

struct DiscordCommunitySectionView: View {
    @Environment(\.openURL) private var openURL

    let locale: AppLocale
    let userId: UUID

    @State private var eligibleUserId: UUID?
    @State private var membership: DiscordMembership?
    @State private var isLoading = true
    @State private var isLinking = false
    @State private var alertMessage: String?
    @State private var toast: DiscordLinkToast?

    private var isEnglishCopy: Bool { locale != .ja }

    var body: some View {
        Group {
            if eligibleUserId == userId { communityBody }
        }
        .task(id: userId) {
            eligibleUserId = nil
            membership = nil
            let eligible = await SupabaseService.shared.fetchMyDiscordAccess()
            guard !Task.isCancelled, eligible else { return }
            eligibleUserId = userId
            await reloadMembership()
        }
    }

    private var communityBody: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "bubble.left.and.bubble.right.fill")
                    .foregroundStyle(.indigo)
                Text(L10n.t("discord.title", locale: locale, namespace: "community"))
                    .font(.headline)
                    .foregroundStyle(.white)
            }

            Text(L10n.t("discord.body", locale: locale, namespace: "community"))
                .font(.subheadline)
                .foregroundStyle(.gray)
                .fixedSize(horizontal: false, vertical: true)

            if isLoading {
                Text(L10n.t("discord.loadingStatus", locale: locale, namespace: "community"))
                    .font(.caption)
                    .foregroundStyle(.gray)
            } else if let membership {
                Button {
                    if let url = URL(string: "https://discord.com/channels/\(membership.guildId)") {
                        openURL(url)
                    }
                } label: {
                    Label(
                        L10n.t("discord.open", locale: locale, namespace: "community"),
                        systemImage: "arrow.up.right.square"
                    )
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Color.indigo)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
            } else {
                Button {
                    Task { await handleJoin() }
                } label: {
                    Label(
                        isLinking
                            ? (L10n.t("discord.connecting", locale: locale, namespace: "community"))
                            : (L10n.t("discord.join", locale: locale, namespace: "community")),
                        systemImage: "bubble.left.and.bubble.right.fill"
                    )
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Color.indigo.opacity(isLinking ? 0.6 : 1))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
                .disabled(isLinking)
            }

            Text(L10n.t("discord.leaveNote", locale: locale, namespace: "community"))
                .font(.caption2)
                .foregroundStyle(.gray)
        }
        .padding(16)
        .background(Color(hex: "1e293b"))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.indigo.opacity(0.35), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(alignment: .top) {
            if let toast {
                VStack(alignment: .leading, spacing: 4) {
                    Text(toast.title)
                        .font(.caption.bold())
                        .foregroundStyle(toast.isError ? Color.red.opacity(0.9) : Color.cyan)
                    Text(toast.message)
                        .font(.subheadline.bold())
                        .foregroundStyle(.white)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(hex: "1e293b").opacity(0.98))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke((toast.isError ? Color.red : Color.cyan).opacity(0.35), lineWidth: 1)
                )
                .cornerRadius(12)
                .shadow(color: .black.opacity(0.35), radius: 10, y: 4)
                .padding(.horizontal, 8)
                .padding(.top, 8)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.spring(response: 0.45, dampingFraction: 0.85), value: toast)
        .alert(
            L10n.t("discord.errorTitle", locale: locale, namespace: "community"),
            isPresented: Binding(
                get: { alertMessage != nil },
                set: { if !$0 { alertMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(alertMessage ?? "")
        }
    }

    private func reloadMembership() async {
        isLoading = true
        defer { isLoading = false }
        do {
            membership = try await SupabaseService.shared.fetchMyDiscordMembership(userId: userId)
        } catch {
            alertMessage = L10n.t("discord.statusLoadFailed", locale: locale, namespace: "community", params: ["message": error.localizedDescription])
        }
    }

    private func handleJoin() async {
        isLinking = true
        defer { isLinking = false }
        do {
            let authorizeUrl = try await SupabaseService.shared.startDiscordLink(locale: locale)
            let authenticator = DiscordOAuthAuthenticator()
            let status = await authenticator.authenticate(url: authorizeUrl)
            switch status {
            case .joined:
                showToast(isError: false)
                await reloadMembership()
            case .error:
                showToast(isError: true)
            case .cancelled:
                break
            }
        } catch {
            alertMessage = L10n.t("discord.startFailed", locale: locale, namespace: "community", params: ["message": error.localizedDescription])
        }
    }

    private func showToast(isError: Bool) {
        toast = DiscordLinkToast(
            isError: isError,
            title: isError
                ? (L10n.t("discord.errorTitle", locale: locale, namespace: "community"))
                : (L10n.t("discord.connectedTitle", locale: locale, namespace: "community")),
            message: isError
                ? (L10n.t("discord.linkFailed", locale: locale, namespace: "community"))
                : (L10n.t("discord.joinedBody", locale: locale, namespace: "community"))
        )
        Task {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            await MainActor.run {
                toast = nil
            }
        }
    }
}

private struct DiscordLinkToast: Equatable {
    let isError: Bool
    let title: String
    let message: String
}

struct DiscordMembership: Decodable, Sendable {
    let userId: UUID
    let discordUserId: String
    let guildId: String

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case discordUserId = "discord_user_id"
        case guildId = "guild_id"
    }
}
