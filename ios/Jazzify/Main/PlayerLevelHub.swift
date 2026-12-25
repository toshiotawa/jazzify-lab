import Foundation
import SwiftUI

/// Web 版のトーストに相当。`award_player_xp` の結果でトップバー用スナップショットも更新する。
@MainActor
final class PlayerLevelHub: ObservableObject {
    static let shared = PlayerLevelHub()

    struct LevelSnapshot: Equatable {
        var level: Int
        var totalXp: Int64
        var inLevelXp: Int
        var nextLevelXp: Int
    }

    struct ToastItem: Identifiable, Equatable {
        let id = UUID()
        let title: String
        let subtitle: String
    }

    @Published private(set) var snapshot: LevelSnapshot?
    @Published private(set) var toasts: [ToastItem] = []

    private var toastTimers: [UUID: Task<Void, Never>] = [:]

    private init() {}

    func applyLevelPayload(_ dto: SupabaseService.PlayerXpLevelPayload) {
        snapshot = LevelSnapshot(
            level: dto.level,
            totalXp: dto.totalXp,
            inLevelXp: dto.inLevelXp,
            nextLevelXp: dto.nextLevelXp
        )
    }

    func refreshFromServer() async {
        do {
            let dto = try await SupabaseService.shared.fetchPlayerLevelState()
            applyLevelPayload(dto)
        } catch {
            /* 非致命 */
        }
    }

    /// - Parameter usesEnglishUi: アプリ設定の表示言語（`AppLocale.en` のとき英語文言）。端末ロケールは使わない。
    func ingestAwardResponse(_ raw: SupabaseService.PlayerXpAwardPayload, usesEnglishUi: Bool) {
        applyLevelPayload(
            SupabaseService.PlayerXpLevelPayload(
                level: raw.newLevel,
                totalXp: raw.totalXp,
                inLevelXp: raw.inLevelXp,
                nextLevelXp: raw.nextLevelXp
            )
        )

        guard !raw.duplicate, raw.gainedXp > 0 else { return }

        let loc = L10n.resolveFallbackLocale(isEnglishCopy: usesEnglishUi)
        let gainTitle = L10n.t("xp.gainedTitle", locale: loc, namespace: "common")
        let gainBody = L10n.t("xp.gainedBody", locale: loc, namespace: "common", params: ["xp": String(raw.gainedXp)])
        enqueueToast(ToastItem(title: gainTitle, subtitle: gainBody))

        if raw.leveledUp {
            let upTitle = L10n.t("xp.levelUpTitle", locale: loc, namespace: "common")
            let upBody = L10n.t("xp.levelUpBody", locale: loc, namespace: "common", params: ["level": String(raw.newLevel)])
            enqueueToast(ToastItem(title: upTitle, subtitle: upBody))
        }
    }

    func ingestAchievementBadges(_ badges: [SupabaseService.UserBadgeRow], locale: AppLocale) {
        guard !badges.isEmpty else { return }
        AchievementBadgeStore.shared.ingestGranted(badges)
        for badge in badges {
            guard let definition = AchievementBadgeCatalog.definition(id: badge.badgeId) else { continue }
            let name = definition.localizedName(locale)
            enqueueToast(
                ToastItem(
                    title: L10n.t("badge.earnedTitle", locale: locale, namespace: "common"),
                    subtitle: L10n.t("badge.earnedBody", locale: locale, namespace: "common", params: ["name": name])
                )
            )
        }
    }

    private func enqueueToast(_ item: ToastItem) {
        toasts.append(item)
        let id = item.id
        toastTimers[id]?.cancel()
        toastTimers[id] = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 3_800_000_000)
            await MainActor.run {
                self?.toasts.removeAll { $0.id == id }
                self?.toastTimers[id] = nil
            }
        }
    }
}

/// `MainTabView` の ZStack に 1 つだけ載せる。子画面に重ねると同一トーストが二重表示になる。
struct PlayerXpToastOverlay: View {
    @ObservedObject private var hub = PlayerLevelHub.shared

    var body: some View {
        VStack(spacing: 10) {
            ForEach(hub.toasts) { item in
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.title)
                        .font(.caption.bold())
                        .foregroundStyle(.cyan)
                    Text(item.subtitle)
                        .font(.subheadline.bold())
                        .foregroundStyle(.white)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(hex: "1e293b").opacity(0.98))
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Color.cyan.opacity(0.35), lineWidth: 1)
                )
                .cornerRadius(12)
                .shadow(color: .black.opacity(0.35), radius: 10, y: 4)
                .padding(.horizontal, 16)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .padding(.top, 12)
        .allowsHitTesting(false)
        .animation(.spring(response: 0.45, dampingFraction: 0.85), value: hub.toasts)
    }
}
