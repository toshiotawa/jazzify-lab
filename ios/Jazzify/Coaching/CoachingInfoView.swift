import SwiftUI

/// App Store–compliant coaching overview (no external purchase links or checkout CTAs).
struct CoachingInfoView: View {
    let locale: AppLocale
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(locale == .ja ? "個別コーチング" : "Personal Coaching")
                        .font(.title2.bold())
                    Text(
                        locale == .ja
                            ? "契約当日の初回アンケートから始まる、あなた専用の14日間ジャズ練習プラン。毎日の課題・スライド実践・練習メモで、迷わず上達できます。"
                            : "Start from your Day 1 questionnaire with a personalized 14-day jazz practice plan—combining daily tasks, interactive slides, playing drills, and practice notes."
                    )
                    .font(.body)
                    .foregroundStyle(.secondary)
                }

                infoCard(
                    title: locale == .ja ? "1日目の初回アンケートから設計" : "Starts with your Day 1 questionnaire",
                    body: locale == .ja
                        ? "契約したその日が第1ブロックの初日。楽器・経験・1日の練習時間・音を出せる環境・目標に合わせて、14日間プランと中長期の目標を組み立てます。"
                        : "Your first 14-day block begins on day one. Share your instrument, level, schedule, and goals to shape your 14-day focus and longer-term roadmap."
                )

                infoCard(
                    title: locale == .ja ? "お使いのタイムゾーンの0:00に毎日開放" : "Unlocks at 0:00 in your timezone",
                    body: locale == .ja
                        ? "順番にクリアして次へ進み、未来の日付は当日までロック。練習できない日があっても後からまとめてプレイして追いつけます。"
                        : "Days open sequentially at local midnight (future dates stay locked). Missed a day? You can catch up on past unlocked days together later."
                )

                infoCard(
                    title: locale == .ja ? "スライド教材＋ゲーム実践課題＋練習メモ" : "Slides, embedded game drills & daily notes",
                    body: locale == .ja
                        ? "スライド内に譜面バトル・フレーズディフェンス・精密トレーニング等の実践課題を収録。「簡単すぎる／難しすぎる」を毎日の練習メモで伝えられます。"
                        : "Slides include embedded Staff Battle, Phrase Defense, and Precision Training drills. Share how today's difficulty felt in your daily practice note."
                )

                infoCard(
                    title: locale == .ja ? "AI毎日返信＋ブロック切替時の手動調整" : "Daily AI replies & adaptive adjustments",
                    body: locale == .ja
                        ? "メッセージの返信は基本的にAIが1日1回行い、2週間に1度ほどブロックが変わるタイミングで永吉俊雄がカリキュラム調整・必要な手動返信を行います。音を出せる曜日のリクエストも可能です。"
                        : "AI replies once a day and refines your curriculum from your messages and progress. You can also request playing assignments only on specific days you can play out loud."
                )

                Text(
                    locale == .ja
                        ? "プレミアム会員向けのオプションサービスです。"
                        : "This is an optional add-on for Premium members."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            .padding()
        }
        .background(Color(hex: "0f172a").ignoresSafeArea())
        .navigationTitle(locale == .ja ? "コーチング" : "Coaching")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(locale == .ja ? "閉じる" : "Close") {
                    dismiss()
                }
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
