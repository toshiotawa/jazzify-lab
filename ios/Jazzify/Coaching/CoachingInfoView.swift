import SwiftUI

/// App Store–compliant coaching overview (no external purchase links or checkout CTAs).
struct CoachingInfoView: View {
    let locale: AppLocale
    var isArchive: Bool = false
    var onCoachingPurchased: (() -> Void)? = nil

    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @State private var showSubscription = false

    /// 講師の記載は日本向けのみ（海外向けは講師を明記しない中立表現に揃える）。
    private var coachingInJapan: Bool {
        CoachingAccess.isJapanCoachingCopyRegion(profileCountry: appState.profile?.country)
    }


    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(L10n.t("info.iosTitle", locale: locale, namespace: "coaching"))
                        .font(.title2.bold())
                    Text(
                        coachingInJapan
                            ? L10n.t("info.iosBodyJapan", locale: locale, namespace: "coaching")
                            : L10n.t("info.iosBodyGlobal", locale: locale, namespace: "coaching")
                    )
                    .font(.body)
                    .foregroundStyle(.secondary)
                }

                infoCard(
                    title: L10n.t("info.pillar1Title", locale: locale, namespace: "coaching"),
                    body: L10n.t("info.pillar1Body", locale: locale, namespace: "coaching")
                )

                infoCard(
                    title: L10n.t("info.pillar2Title", locale: locale, namespace: "coaching"),
                    body: L10n.t("info.pillar2Body", locale: locale, namespace: "coaching")
                )

                infoCard(
                    title: L10n.t("info.pillar3Title", locale: locale, namespace: "coaching"),
                    body: L10n.t("info.pillar3Body", locale: locale, namespace: "coaching")
                )

                infoCard(
                    title: L10n.t(coachingInJapan ? "info.pillar4TitleJapan" : "info.pillar4TitleGlobal", locale: locale, namespace: "coaching"),
                    body: L10n.t(coachingInJapan ? "info.pillar4BodyJapan" : "info.pillar4BodyGlobal", locale: locale, namespace: "coaching")
                )

                if appState.isCoachingSubscribed {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                        Text(L10n.t("info.iosActive", locale: locale, namespace: "coaching"))
                            .font(.subheadline.bold())
                            .foregroundStyle(.white)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.green.opacity(0.14))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                } else if appState.billingStatus == nil {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(alignment: .top, spacing: 8) {
                            if appState.billingStatusLoadFailed {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .foregroundStyle(.orange)
                                Text(
                                    L10n.t("info.iosCheckFailed", locale: locale, namespace: "coaching")
                                )
                                .font(.footnote)
                                .foregroundStyle(.white.opacity(0.88))
                            } else {
                                ProgressView()
                                    .tint(.white)
                                Text(L10n.t("info.iosChecking", locale: locale, namespace: "coaching"))
                                    .font(.footnote)
                                    .foregroundStyle(.white.opacity(0.88))
                            }
                        }
                        if appState.billingStatusLoadFailed {
                            Button {
                                Task { await appState.refreshBillingStatus() }
                            } label: {
                                Text(L10n.t("info.iosRetryCheck", locale: locale, namespace: "coaching"))
                                    .font(.footnote.bold())
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 6)
                            }
                            .buttonStyle(.bordered)
                            .tint(.orange)
                        }
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.white.opacity(0.06))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                } else if appState.canShowIAP {
                    if appState.offerRegion == .japan && locale == .ja {
                        VStack(alignment: .leading, spacing: 8) {
                            Button {
                                showSubscription = true
                            } label: {
                                HStack(spacing: 8) {
                                    Text(
                                        isArchive
                                            ? L10n.t("readOnly.resume", locale: locale, namespace: "coaching")
                                            : appState.isPremium
                                                ? L10n.t("info.iosUpgrade", locale: locale, namespace: "coaching")
                                                : L10n.t("info.iosStart", locale: locale, namespace: "coaching")
                                    )
                                    .font(.headline)
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.subheadline.bold())
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 6)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(Color(hex: "047857"))

                            Text(
                                appState.isPremium
                                    ? L10n.t("info.iosTrialUpgradeNote", locale: locale, namespace: "coaching")
                                    : L10n.t("info.iosTrialNewNote", locale: locale, namespace: "coaching")
                            )
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        }
                    }
                } else {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "info.circle.fill")
                            .foregroundStyle(.orange)
                        Text(
                            L10n.t("info.iosWebManaged", locale: locale, namespace: "coaching")
                        )
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.88))
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.orange.opacity(0.12))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(Color.orange.opacity(0.3), lineWidth: 1)
                    )
                }
            }
            .padding()
        }
        .background(Color(hex: "0f172a").ignoresSafeArea())
        .navigationTitle(L10n.t("nav.title", locale: locale, namespace: "coaching"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(L10n.t("common.close", locale: locale, namespace: "coaching")) {
                    dismiss()
                }
            }
        }
        .sheet(isPresented: $showSubscription) {
            SubscriptionView(
                entry: .coaching,
                onCoachingPurchased: {
                    showSubscription = false
                    onCoachingPurchased?()
                }
            )
            .environmentObject(appState)
        }
        .onChange(of: showSubscription) { isPresented in
            if !isPresented && appState.isCoachingSubscribed {
                onCoachingPurchased?()
            }
        }
        .task {
            if appState.billingStatus == nil || appState.billingStatusLoadFailed {
                await appState.refreshBillingStatus()
            }
        }
        .preferredColorScheme(.dark)
    }

    private func infoCard(title: String, body: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.subheadline.bold())
                .foregroundStyle(.white)
            Text(body)
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.white.opacity(0.1), lineWidth: 1)
        )
    }
}
