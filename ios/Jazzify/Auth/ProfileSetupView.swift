import SwiftUI

struct ProfileSetupView: View {
    @EnvironmentObject var appState: AppState

    let email: String

    @State private var nickname = ""
    @State private var agreed = false
    @State private var marketingEmailOptIn = false
    @State private var usesPianoOrKeyboard = true
    @State private var isSubmitting = false
    @FocusState private var isNicknameFocused: Bool

    private var locale: AppLocale { appState.locale }
    private var trimmedNickname: String {
        nickname.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    private var termsURL: URL { Config.termsIosURL }
    private var privacyURL: URL { Config.privacyIosURL }

    var body: some View {
        NavigationStack {
            ZStack {
                LinearGradient(
                    colors: [Color(hex: "0f172a"), .black],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 24) {
                        Spacer()
                            .frame(height: 40)

                        VStack(spacing: 12) {
                            Image(systemName: "person.crop.circle.badge.plus")
                                .font(.jazzifySystem(size: 52))
                                .foregroundStyle(.purple)

                            Text(L10n.t("profile.completeTitle", locale: locale, namespace: "account"))
                                .font(.title2.bold())
                                .foregroundStyle(.white)

                            Text(L10n.t("profile.welcomeSubtitle", locale: locale, namespace: "account"))
                                .font(.subheadline)
                                .foregroundStyle(.gray)
                                .multilineTextAlignment(.center)

                            Text(email)
                                .font(.caption)
                                .foregroundStyle(Color(hex: "9ca3af"))
                        }
                        .padding(.horizontal, 24)

                        VStack(spacing: 16) {
                            VStack(alignment: .leading, spacing: 8) {
                                Text(L10n.t("profile.nickname", locale: locale, namespace: "account"))
                                    .font(.subheadline)
                                    .foregroundStyle(.gray)

                                TextField(
                                    L10n.t("profile.nicknamePlaceholder", locale: locale, namespace: "account"),
                                    text: $nickname
                                )
                                .textFieldStyle(.plain)
                                .padding(12)
                                .background(Color(hex: "374151"))
                                .cornerRadius(8)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(Color(hex: "4b5563"), lineWidth: 1)
                                )
                                .foregroundStyle(.white)
                                .focused($isNicknameFocused)
                            }

                            Toggle(isOn: $agreed) {
                                Text(
                                    L10n.t("profile.agreeTermsAndPrivacy", locale: locale, namespace: "account")
                                )
                                .font(.footnote)
                                .foregroundStyle(.white)
                            }
                            .tint(.purple)

                            HStack(spacing: 16) {
                                Link(L10n.t("profile.termsLink", locale: locale, namespace: "account"), destination: termsURL)
                                    .font(.caption)
                                Link(L10n.t("profile.privacyLink", locale: locale, namespace: "account"), destination: privacyURL)
                                    .font(.caption)
                            }
                            .foregroundStyle(.purple)

                            VStack(alignment: .leading, spacing: 8) {
                                Text(L10n.t("profile.primaryInstrument", locale: locale, namespace: "account"))
                                    .font(.subheadline)
                                    .foregroundStyle(.gray)

                                Picker("", selection: $usesPianoOrKeyboard) {
                                    Text(L10n.t("profile.pianoKeyboard", locale: locale, namespace: "account"))
                                        .tag(true)
                                    Text(L10n.t("profile.otherInstrument", locale: locale, namespace: "account"))
                                        .tag(false)
                                }
                                .pickerStyle(.segmented)
                            }

                            VStack(alignment: .leading, spacing: 4) {
                                Toggle(isOn: $marketingEmailOptIn) {
                                    Text(MarketingEmailOptIn.label(locale: locale))
                                        .font(.footnote)
                                        .foregroundStyle(.white)
                                }
                                .tint(.purple)

                                .disabled(true)
                                Text(MarketingEmailOptIn.descriptionSignup(locale: locale))
                                    .font(.caption2)
                                    .foregroundStyle(.gray)
                            }
                            .padding(12)
                            .background(Color(hex: "374151"))
                            .cornerRadius(8)

                            if let error = appState.profileSetupError {
                                Text(error)
                                    .font(.caption)
                                    .foregroundStyle(.red)
                            }

                            Button(action: handleSubmit) {
                                Group {
                                    if isSubmitting {
                                        ProgressView()
                                            .tint(.white)
                                    } else {
                                        Text(L10n.t("profile.saveAndStart", locale: locale, namespace: "account"))
                                    }
                                }
                                .frame(maxWidth: .infinity)
                                .frame(height: 48)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.purple)
                            .disabled(isSubmitting || trimmedNickname.isEmpty || !agreed)

                            Button(action: handleSignOut) {
                                Text(L10n.t("common.logout", locale: locale))
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 44)
                            }
                            .buttonStyle(.bordered)
                            .tint(.gray)
                            .disabled(isSubmitting)
                        }
                        .padding(24)
                        .background(Color(hex: "1f2937"))
                        .cornerRadius(12)
                        .padding(.horizontal, 24)

                        Spacer()
                    }
                }
            }
            .navigationBarBackButtonHidden(true)
            .onAppear {
                isNicknameFocused = true
            }
        }
    }

    private func handleSubmit() {
        guard !isSubmitting else { return }

        isSubmitting = true

        Task {
            await appState.createProfile(
                nickname: trimmedNickname,
                agreed: agreed,
                marketingEmailOptIn: marketingEmailOptIn,
                instrument: usesPianoOrKeyboard ? "piano" : "other"
            )
            isSubmitting = false
        }
    }

    private func handleSignOut() {
        guard !isSubmitting else { return }

        Task {
            await appState.signOut()
        }
    }
}
