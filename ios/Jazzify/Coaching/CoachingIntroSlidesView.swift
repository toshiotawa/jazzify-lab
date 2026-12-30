import SwiftUI

struct CoachingIntroSlidesView: View {
    let locale: AppLocale
    var startTrial: Bool = true
    let onStart: () -> Void

    @State private var index = 0
    private let slideCount = 5

    var body: some View {
        ZStack {
            Color.black.opacity(0.72).ignoresSafeArea()
            VStack(spacing: 0) {
                TabView(selection: $index) {
                    slide(
                        titleKey: "trial.introTitle1",
                        bodyKey: "trial.introBody1",
                        extraKey: nil,
                        showsAppStore: false
                    )
                    .tag(0)
                    slide(
                        titleKey: "trial.introTitle2",
                        bodyKey: "trial.introBody2",
                        extraKey: "trial.personalizedNote",
                        showsAppStore: false
                    )
                    .tag(1)
                    slide(
                        titleKey: "trial.introTitle3",
                        bodyKey: "trial.introBody3",
                        extraKey: nil,
                        showsAppStore: false
                    )
                    .tag(2)
                    slide(
                        titleKey: "trial.introTitle4",
                        bodyKey: "trial.introBody4",
                        extraKey: nil,
                        showsAppStore: true
                    )
                    .tag(3)
                    slide(
                        titleKey: "trial.introTitle5",
                        bodyKey: "trial.introBody5",
                        extraKey: nil,
                        showsAppStore: true
                    )
                    .tag(4)
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: 340)

                HStack {
                    HStack(spacing: 6) {
                        ForEach(0..<slideCount, id: \.self) { dot in
                            Circle()
                                .fill(dot == index ? Color(hex: "c4b5fd") : Color.white.opacity(0.25))
                                .frame(width: 8, height: 8)
                        }
                    }
                    Spacer()
                    if index < slideCount - 1 {
                        Button(L10n.t("trial.introNext", locale: locale, namespace: "coaching")) {
                            index += 1
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(hex: "7c3aed"))
                    } else {
                        Button(
                            L10n.t(startTrial ? "trial.introStart" : "trial.introClose", locale: locale, namespace: "coaching"),
                            action: onStart
                        )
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

    private func slide(titleKey: String, bodyKey: String, extraKey: String?, showsAppStore: Bool) -> some View {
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
            if showsAppStore {
                Link(destination: Config.iosAppStoreListingURL) {
                    Text(L10n.t("trial.introAppStore", locale: locale, namespace: "coaching"))
                        .font(.subheadline.bold())
                }
                .accessibilityLabel(L10n.t("trial.introAppStoreAria", locale: locale, namespace: "coaching"))
            }
            Spacer()
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}
