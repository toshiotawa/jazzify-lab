import SwiftUI

/// App Store–compliant coaching overview (no external purchase links or checkout CTAs).
struct CoachingInfoView: View {
    let locale: AppLocale
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(locale == .ja ? "個別コーチング" : "Personal coaching")
                    .font(.title2.bold())
                Text(
                    locale == .ja
                        ? "コーチングでは「今日やること」、スライド教材、コーチとのメッセージが使えます。2週間単位の練習プランで、毎日何に取り組むかがはっきりします。"
                        : "Coaching gives you a daily plan, slide lessons, and messaging with your coach. Two-week practice blocks keep you focused on what to work on each day."
                )
                .font(.body)
                .foregroundStyle(.secondary)
                Text(
                    locale == .ja
                        ? "プレミアム会員向けのオプションサービスです。"
                        : "This is an optional add-on for Premium members."
                )
                .font(.subheadline)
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
}