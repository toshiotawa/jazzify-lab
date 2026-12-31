import SwiftUI

struct LoginView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss

    @State private var email = ""
    @State private var password = ""
    @State private var showPasswordField = false
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var showOTPVerify = false
    @State private var authMode: AuthMode = .login

    private var locale: AppLocale { appState.locale }

    /// sendOTP / verify と同一の正規化（改行・全角スペース等の差で OTP が不一致にならないようにする）
    private var normalizedEmail: String {
        email.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var isPasswordLoginAccount: Bool {
        Config.passwordLoginEmails.contains(normalizedEmail)
    }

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
                        authModePicker
                        loginForm

                        if let error = errorMessage {
                            Text(error)
                                .font(.caption)
                                .foregroundStyle(.red)
                                .padding(.horizontal)
                        }
                    }
                    .padding(.horizontal, 24)
                    .padding(.top, 12)
                }
            }
            .navigationTitle(L10n.t("auth.logIn", locale: locale))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(L10n.t("common.close", locale: locale)) {
                        appState.presentLogin = false
                        dismiss()
                    }
                }
            }
            .navigationDestination(isPresented: $showOTPVerify) {
                OTPVerifyView(email: normalizedEmail)
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private var authModePicker: some View {
        Picker("", selection: $authMode) {
            Text(L10n.t("auth.logIn", locale: locale))
                .tag(AuthMode.login)
            Text(L10n.t("auth.signUp", locale: locale))
                .tag(AuthMode.signup)
        }
        .pickerStyle(.segmented)
        .padding(.horizontal)
    }

    private var loginForm: some View {
        VStack(spacing: 16) {
            Text(authMode == .login
                 ? L10n.t("auth.logIn", locale: locale)
                 : L10n.t("auth.createAccount", locale: locale))
                .font(.title2.bold())
                .foregroundStyle(.white)

            VStack(alignment: .leading, spacing: 8) {
                Text(L10n.t("auth.emailAddress", locale: locale, namespace: "account"))
                    .font(.subheadline)
                    .foregroundStyle(.gray)

                TextField("you@example.com", text: $email)
                    .textFieldStyle(.plain)
                    .keyboardType(.emailAddress)
                    .textContentType(.emailAddress)
                    .autocapitalization(.none)
                    .disableAutocorrection(true)
                    .padding(12)
                    .background(Color(hex: "374151"))
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(Color(hex: "4b5563"), lineWidth: 1)
                    )
                    .foregroundStyle(.white)
                    .onChange(of: email) { newValue in
                        if showPasswordField && !Config.passwordLoginEmails.contains(newValue.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)) {
                            showPasswordField = false
                            password = ""
                        }
                    }
            }

            if showPasswordField {
                VStack(alignment: .leading, spacing: 8) {
                    Text(L10n.t("auth.password", locale: locale, namespace: "account"))
                        .font(.subheadline)
                        .foregroundStyle(.gray)

                    SecureField("••••••••", text: $password)
                        .textFieldStyle(.plain)
                        .padding(12)
                        .background(Color(hex: "374151"))
                        .cornerRadius(8)
                        .overlay(
                            RoundedRectangle(cornerRadius: 8)
                                .stroke(Color(hex: "4b5563"), lineWidth: 1)
                        )
                        .foregroundStyle(.white)
                }
            }

            Button(action: handleSubmit) {
                Group {
                    if isLoading {
                        ProgressView()
                            .tint(.white)
                    } else {
                        Text(submitButtonLabel)
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(height: 44)
            }
            .buttonStyle(.borderedProminent)
            .tint(.purple)
            .disabled(isLoading || email.isEmpty || (showPasswordField && password.isEmpty))

            Text(L10n.t("auth.otpSixDigitHint", locale: locale, namespace: "account"))
                .font(.caption)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)
        }
        .padding(24)
        .background(Color(hex: "1f2937"))
        .cornerRadius(12)
    }

    private var submitButtonLabel: String {
        if showPasswordField {
            return L10n.t("auth.signIn", locale: locale)
        }
        return L10n.t("auth.sendCode", locale: locale)
    }

    private func handleSubmit() {
        guard !email.isEmpty else { return }

        if isPasswordLoginAccount && !showPasswordField {
            showPasswordField = true
            return
        }

        if isPasswordLoginAccount && showPasswordField {
            handlePasswordLogin()
            return
        }

        handleOTPSend()
    }

    private func handleOTPSend() {
        isLoading = true
        errorMessage = nil

        Task {
            do {
                let shouldCreate = authMode == .signup
                if shouldCreate {
                    AnalyticsTracker.trackSignUpClick()
                }
                try await SupabaseService.shared.sendOTP(
                    email: normalizedEmail,
                    shouldCreateUser: shouldCreate
                )
                showOTPVerify = true
            } catch {
                errorMessage = otpSendErrorMessage(for: error)
            }
            isLoading = false
        }
    }

    private func handlePasswordLogin() {
        isLoading = true
        errorMessage = nil

        Task {
            do {
                try await SupabaseService.shared.signInWithPassword(
                    email: normalizedEmail,
                    password: password
                )
                await appState.bootstrap()
            } catch {
                errorMessage = L10n.t("auth.loginFailed", locale: locale, namespace: "account", params: ["message": error.localizedDescription])
            }
            isLoading = false
        }
    }

    private func otpSendErrorMessage(for error: Error) -> String {
        let message = error.localizedDescription.lowercased()

        if message.contains("signups not allowed") {
            if authMode == .login {
                return L10n.t("auth.accountNotFound", locale: locale, namespace: "account")
            }
            return L10n.t("auth.signupDisabled", locale: locale, namespace: "account")
        }

        if message.contains("invalid email") {
            return L10n.t("auth.invalidEmailFormat", locale: locale, namespace: "account")
        }

        if message.contains("rate limit") {
            return L10n.t("auth.rateLimitReached", locale: locale, namespace: "account")
        }

        return L10n.t("auth.sendOtpFailed", locale: locale, namespace: "account", params: ["message": error.localizedDescription])
    }
}

enum AuthMode {
    case login
    case signup
}
