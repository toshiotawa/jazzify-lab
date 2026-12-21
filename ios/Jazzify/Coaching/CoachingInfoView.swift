import SwiftUI

/// App Store–compliant coaching overview (no external purchase links or checkout CTAs).
struct CoachingInfoView: View {
    let locale: AppLocale
    var isArchive: Bool = false
    var onCoachingPurchased: (() -> Void)? = nil

    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @State private var showSubscription = false

    /// 講師の記載は日本向けのみ（海外向けは AI 表記に揃える）。
    private var coachingInJapan: Bool {
        CoachingAccess.isJapanCoachingCopyRegion(profileCountry: appState.profile?.country)
    }

    private var t: (_ ja: String, _ en: String) -> String {
        { ja, en in locale == .ja ? ja : en }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(t("プレミアム＋コーチング", "Premium + Coaching"))
                        .font(.title2.bold())
                    Text(
                        coachingInJapan
                            ? t(
                                "プレミアムの全機能（フレーズディフェンス第2ブロック以降・クエスト・トレーニング）に、あなた専用の14日間ジャズ練習プラン・AI／講師メッセージ相談・コーチング全スライド教材がセットになった上位プランです。",
                                "Our full tier combining every Premium feature (Phrase Defense Block 2+, Quests, Training) with a personalized 14-day jazz practice plan, AI & instructor messaging, and all coaching slide lessons."
                            )
                            : t(
                                "プレミアムの全機能（フレーズディフェンス第2ブロック以降・クエスト・トレーニング）に、あなた専用の14日間ジャズ練習プラン・AIメッセージ相談・コーチング全スライド教材がセットになった上位プランです。",
                                "Our full tier combining every Premium feature (Phrase Defense Block 2+, Quests, Training) with a personalized 14-day jazz practice plan, AI practice messaging, and all coaching slide lessons."
                            )
                    )
                    .font(.body)
                    .foregroundStyle(.secondary)
                }

                infoCard(
                    title: t("1日目の初回アンケートから設計", "Starts with your Day 1 questionnaire"),
                    body: t(
                        "契約したその日が第1ブロックの初日。楽器・経験・1日の練習時間・音を出せる環境・目標に合わせて、14日間プランと中長期の目標を組み立てます。",
                        "Your first 14-day block begins on day one. Share your instrument, level, schedule, and goals to shape your 14-day focus and longer-term roadmap."
                    )
                )

                infoCard(
                    title: t("お使いのタイムゾーンの0:00に毎日開放", "Unlocks at 0:00 in your timezone"),
                    body: t(
                        "順番にクリアして次へ進み、未来の日付は当日までロック。練習できない日があっても後からまとめてプレイして追いつけます。",
                        "Days open sequentially at local midnight (future dates stay locked). Missed a day? You can catch up on past unlocked days together later."
                    )
                )

                infoCard(
                    title: t("スライド教材＋ゲーム実践課題＋練習メモ", "Slides, embedded game drills & daily notes"),
                    body: t(
                        "スライド内に譜面バトル・フレーズディフェンス・精密トレーニング等の実践課題を収録。「簡単すぎる／難しすぎる」を毎日の練習メモで伝えられます。",
                        "Slides include embedded Staff Battle, Phrase Defense, and Precision Training drills. Share how today's difficulty felt in your daily practice note."
                    )
                )

                infoCard(
                    title: t("1日1回の返信＋ブロック切替時の調整", "Daily replies & adaptive adjustments"),
                    body: t(
                        "メッセージの返信は1日1回をめどに行います。約2週間に1度、ブロックが変わるタイミングで永吉俊雄がカリキュラムの調整や個別の返信も行います。音を出せる曜日のリクエストも可能です。",
                        "Messages are answered once a day, and your curriculum is refined based on your messages and progress. You can also request playing assignments only on specific days you can play out loud."
                    )
                )

                if appState.isCoachingSubscribed {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                        Text(t("プレミアム＋コーチングをご利用中です。", "You're subscribed to Premium + Coaching."))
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
                                    t(
                                        "契約状態を確認できませんでした。二重課金を防ぐため購入手続きを一時停止しています。",
                                        "Could not verify your subscription status. Purchases are paused to prevent duplicate billing."
                                    )
                                )
                                .font(.footnote)
                                .foregroundStyle(.white.opacity(0.88))
                            } else {
                                ProgressView()
                                    .tint(.white)
                                Text(t("契約状態を確認中…", "Checking subscription status…"))
                                    .font(.footnote)
                                    .foregroundStyle(.white.opacity(0.88))
                            }
                        }
                        if appState.billingStatusLoadFailed {
                            Button {
                                Task { await appState.refreshBillingStatus() }
                            } label: {
                                Text(t("契約状態を再読み込み", "Retry Status Check"))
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
                    VStack(alignment: .leading, spacing: 8) {
                        Button {
                            showSubscription = true
                        } label: {
                            HStack(spacing: 8) {
                                Text(
                                    isArchive
                                        ? t("コーチングを再開する", "Resume coaching")
                                        : appState.isPremium
                                            ? t("プレミアム＋コーチングへ変更する", "Upgrade to Premium + Coaching")
                                            : t("プレミアム＋コーチングを始める", "Start Premium + Coaching")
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
                                ? t(
                                    "※7日間無料トライアルは初回お申し込み限定のため、既存プレミアムからの変更時は対象外です。",
                                    "Note: The 7-day free trial is for first-time subscribers only and does not apply when upgrading from Premium."
                                )
                                : t(
                                    "※7日間無料トライアルは「プレミアム＋コーチング」初回お申し込み限定です（同一サブスクリプショングループで過去にご利用済みの場合は対象外）。",
                                    "Note: The 7-day free trial is for first-time Premium + Coaching subscribers only (not eligible if previously used in the same subscription group)."
                                )
                        )
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    }
                } else {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "info.circle.fill")
                            .foregroundStyle(.orange)
                        Text(
                            t(
                                "Web版で契約手続き済みです。プランの変更・解約はWeb版から行ってください。",
                                "Your subscription was purchased on the web. Please manage your plan from the web version."
                            )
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
        .navigationTitle(t("コーチング", "Coaching"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(t("閉じる", "Close")) {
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
