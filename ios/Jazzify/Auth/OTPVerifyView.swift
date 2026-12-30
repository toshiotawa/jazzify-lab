import SwiftUI

struct OTPVerifyView: View {
    @EnvironmentObject var appState: AppState

    let email: String

    @State private var otpCode = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    @FocusState private var isCodeFocused: Bool

    private var locale: AppLocale { appState.locale }

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(hex: "0f172a"), .black],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            VStack(spacing: 32) {
                Spacer()

                VStack(spacing: 12) {
                    Image(systemName: "envelope.badge")
                        .font(.jazzifySystem(size: 48))
                        .foregroundStyle(.purple)

                    Text(L10n.t("auth.enterCodeTitle", locale: locale, namespace: "account"))
                        .font(.title2.bold())
                        .foregroundStyle(.white)

                    Text(L10n.t("auth.enterCodeSubtitle", locale: locale, namespace: "account", params: ["email": email]))
                        .font(.subheadline)
                        .foregroundStyle(.gray)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                }

                VStack(spacing: 16) {
                    TextField("000000", text: $otpCode)
                        .textFieldStyle(.plain)
                        .keyboardType(.numberPad)
                        .multilineTextAlignment(.center)
                        .font(.jazzifySystem(size: 32, weight: .bold, design: .monospaced))
                        .padding(16)
                        .background(Color(hex: "374151"))
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(Color(hex: "4b5563"), lineWidth: 1)
                        )
                        .foregroundStyle(.white)
                        .focused($isCodeFocused)
                        .onChange(of: otpCode) { newValue in
                            let filtered = newValue.filter(\.isNumber)
                            if filtered.count > 6 {
                                otpCode = String(filtered.prefix(6))
                            } else if filtered != newValue {
                                otpCode = filtered
                            }
                        }

                    Button(action: handleVerify) {
                        Group {
                            if isLoading {
                                ProgressView()
                                    .tint(.white)
                            } else {
                                Text(L10n.t("auth.verifyButton", locale: locale, namespace: "account"))
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.purple)
                    .disabled(isLoading || otpCode.count != 6)

                    if let error = errorMessage {
                        Text(error)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                }
                .padding(.horizontal, 32)

                VStack(spacing: 8) {
                    let lines = [
                        L10n.t("auth.otpNotReceivedHeader", locale: locale, namespace: "account"),
                        L10n.t("auth.otpNotReceivedStep1", locale: locale, namespace: "account"),
                        L10n.t("auth.otpNotReceivedStep2", locale: locale, namespace: "account"),
                        L10n.t("auth.otpNotReceivedStep3", locale: locale, namespace: "account"),
                    ]

                    ForEach(lines, id: \.self) { line in
                        Text(line)
                            .font(.caption2)
                            .foregroundStyle(Color(hex: "6b7280"))
                    }
                }

                Spacer()
            }
        }
        .navigationBarBackButtonHidden(false)
        .onAppear {
            isCodeFocused = true
        }
    }

    private func handleVerify() {
        guard otpCode.count == 6, !isLoading else { return }

        isLoading = true
        errorMessage = nil

        Task {
            do {
                try await SupabaseService.shared.verifyOTP(
                    email: email,
                    token: otpCode
                )
                await appState.bootstrap()
            } catch {
                errorMessage = L10n.t("auth.verifyFailed", locale: locale, namespace: "account", params: ["message": error.localizedDescription])
            }
            isLoading = false
        }
    }
}
