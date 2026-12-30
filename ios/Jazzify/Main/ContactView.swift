import SwiftUI

private struct ContactSubmissionPayload: Encodable {
    let name: String
    let email: String
    let message: String
    let botField: String
    let source: String
    let locale: String
    let appVersion: String?
}

struct ContactView: View {
    @EnvironmentObject var appState: AppState
    @State private var name = ""
    @State private var email = ""
    @State private var message = ""
    @State private var isSending = false
    @State private var showSuccessAlert = false
    @State private var showErrorAlert = false
    @State private var errorMessage = ""

    private var locale: AppLocale { appState.locale }

    private var isFormValid: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty
        && !email.trimmingCharacters(in: .whitespaces).isEmpty
        && email.contains("@")
        && !message.trimmingCharacters(in: .whitespaces).isEmpty
    }

    var body: some View {
        ZStack {
            Color(hex: "0f172a").ignoresSafeArea()

            ScrollView {
                VStack(spacing: 24) {
                    headerSection
                    formSection
                    sendButton
                }
                .padding()
            }
        }
        .navigationTitle(L10n.t("contact.pageTitle", locale: locale, namespace: "community"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .onAppear {
            if let profile = appState.profile {
                if name.isEmpty { name = profile.nickname }
                if email.isEmpty { email = profile.email }
            }
        }
        .alert(
            L10n.t("contact.sentTitle", locale: locale, namespace: "community"),
            isPresented: $showSuccessAlert
        ) {
            Button("OK") {
                name = appState.profile?.nickname ?? ""
                email = appState.profile?.email ?? ""
                message = ""
            }
        } message: {
            Text(L10n.t("contact.successMessage", locale: locale, namespace: "community"))
        }
        .alert(
            L10n.t("contact.errorTitle", locale: locale, namespace: "community"),
            isPresented: $showErrorAlert
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorMessage)
        }
    }

    private var headerSection: some View {
        VStack(spacing: 8) {
            Image(systemName: "envelope.open.fill")
                .font(.jazzifySystem(size: 40))
                .foregroundStyle(
                    LinearGradient(colors: [.blue, .purple], startPoint: .leading, endPoint: .trailing)
                )

            Text(L10n.t("contact.intro", locale: locale, namespace: "community"))
                .font(.subheadline)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 8)
    }

    private var formSection: some View {
        VStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(L10n.t("contact.nameLabel", locale: locale, namespace: "community"))
                    .font(.caption.bold())
                    .foregroundStyle(.gray)
                TextField(L10n.t("contact.namePlaceholder", locale: locale, namespace: "community"), text: $name)
                    .textFieldStyle(ContactTextFieldStyle())
                    .textContentType(.name)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(L10n.t("contact.emailLabel", locale: locale, namespace: "community"))
                    .font(.caption.bold())
                    .foregroundStyle(.gray)
                TextField(L10n.t("contact.emailPlaceholder", locale: locale, namespace: "community"), text: $email)
                    .textFieldStyle(ContactTextFieldStyle())
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(L10n.t("contact.messageLabel", locale: locale, namespace: "community"))
                    .font(.caption.bold())
                    .foregroundStyle(.gray)
                TextEditor(text: $message)
                    .frame(minHeight: 150)
                    .scrollContentBackground(.hidden)
                    .padding(12)
                    .background(Color(hex: "1e293b"))
                    .cornerRadius(10)
                    .foregroundStyle(.white)
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(Color(hex: "374151"), lineWidth: 1)
                    )
            }
        }
    }

    private var sendButton: some View {
        Button {
            Task { await submitForm() }
        } label: {
            Group {
                if isSending {
                    ProgressView()
                        .tint(.white)
                } else {
                    Text(L10n.t("contact.submitLabel", locale: locale, namespace: "community"))
                        .font(.headline)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 52)
        }
        .buttonStyle(.borderedProminent)
        .tint(.purple)
        .disabled(!isFormValid || isSending)
    }

    private func submitForm() async {
        isSending = true
        defer { isSending = false }

        let payload = ContactSubmissionPayload(
            name: name.trimmingCharacters(in: .whitespaces),
            email: email.trimmingCharacters(in: .whitespaces),
            message: message.trimmingCharacters(in: .whitespaces),
            botField: "",
            source: "ios",
            locale: locale == .ja ? "ja" : "en",
            appVersion: currentAppVersion()
        )

        var request = URLRequest(url: Config.submitContactURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        if let token = try? await SupabaseService.shared.accessToken() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        do {
            request.httpBody = try JSONEncoder().encode(payload)
            let (_, response) = try await URLSession.shared.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse,
                  (200..<300).contains(httpResponse.statusCode) else {
                errorMessage = L10n.t("contact.errorMessage", locale: locale, namespace: "community")
                showErrorAlert = true
                return
            }
            showSuccessAlert = true
        } catch {
            errorMessage = L10n.t("contact.networkError", locale: locale, namespace: "community", params: ["error": error.localizedDescription])
            showErrorAlert = true
        }
    }

    private func currentAppVersion() -> String? {
        guard let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String,
              !version.isEmpty else {
            return nil
        }
        return version
    }
}

struct ContactTextFieldStyle: TextFieldStyle {
    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration
            .padding(12)
            .background(Color(hex: "1e293b"))
            .cornerRadius(10)
            .foregroundStyle(.white)
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(Color(hex: "374151"), lineWidth: 1)
            )
    }
}
