import SwiftUI

struct CoachingIntroSlidesView: View {
    let locale: AppLocale
    let onStart: () -> Void

    @State private var index = 0

    var body: some View {
        ZStack {
            Color.black.opacity(0.72).ignoresSafeArea()
            VStack(spacing: 0) {
                TabView(selection: $index) {
                    slide(
                        titleKey: "trial.introTitle1",
                        bodyKey: "trial.introBody1",
                        extraKey: nil
                    )
                    .tag(0)
                    slide(
                        titleKey: "trial.introTitle2",
                        bodyKey: "trial.introBody2",
                        extraKey: "trial.personalizedNote"
                    )
                    .tag(1)
                    slide(
                        titleKey: "trial.introTitle3",
                        bodyKey: "trial.introBody3",
                        extraKey: nil
                    )
                    .tag(2)
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: 280)

                HStack {
                    HStack(spacing: 6) {
                        ForEach(0..<3, id: \.self) { dot in
                            Circle()
                                .fill(dot == index ? Color(hex: "c4b5fd") : Color.white.opacity(0.25))
                                .frame(width: 8, height: 8)
                        }
                    }
                    Spacer()
                    if index < 2 {
                        Button(L10n.t("trial.introNext", locale: locale, namespace: "coaching")) {
                            index += 1
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(hex: "7c3aed"))
                    } else {
                        Button(L10n.t("trial.introStart", locale: locale, namespace: "coaching"), action: onStart)
                            .buttonStyle(.borderedProminent)
                            .tint(Color(hex: "059669"))
                    }
                }
                .padding(16)
            }
            .background(Color(hex: "0f172a"), in: RoundedRectangle(cornerRadius: 20))
            .overlay(
                RoundedRectangle(cornerRadius: 20)
                    .stroke(Color(hex: "8b5cf6").opacity(0.4), lineWidth: 1)
            )
            .padding(20)
        }
    }

    private func slide(titleKey: String, bodyKey: String, extraKey: String?) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(L10n.t("trial.introEyebrow", locale: locale, namespace: "coaching"))
                .font(.caption.bold())
                .foregroundStyle(Color(hex: "c4b5fd"))
            Text(L10n.t(titleKey, locale: locale, namespace: "coaching"))
                .font(.title2.bold())
                .foregroundStyle(.white)
            Text(L10n.t(bodyKey, locale: locale, namespace: "coaching"))
                .font(.subheadline)
                .foregroundStyle(Color(hex: "e2e8f0"))
            if let extraKey {
                Text(L10n.t(extraKey, locale: locale, namespace: "coaching"))
                    .font(.subheadline)
                    .foregroundStyle(.mint)
            }
            Spacer()
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
