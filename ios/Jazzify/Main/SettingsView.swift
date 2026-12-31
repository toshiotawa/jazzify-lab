import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var appState: AppState
    @State private var showSubscription = false
    @State private var subscriptionEntry: SubscriptionEntry = .accountModal
    @State private var showDeleteConfirm = false
    @State private var isDeleting = false
    @State private var deleteError: String?
    @State private var showMIDISettings = false
    @State private var rotateScreen180 = ScreenRotationPreferences.load()
    @State private var timezoneError: String?
    @State private var coachingEntitlement: CoachingEntitlementLookup?

    private var locale: AppLocale { appState.locale }
    private var profile: Profile? { appState.profile }
    private var coachingStatusActive: Bool {
        guard let profile else { return false }
        if coachingEntitlement == nil && profile.isAdmin == false && profile.rank != .coaching {
            return false
        }
        return CoachingAccess.canAccessCoaching(
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            entitlementState: coachingEntitlement?.failed == true ? nil : coachingEntitlement?.entitlementState
        )
    }
    private var coachingStatusLabel: String? {
        guard let profile else { return nil }
        if coachingEntitlement == nil && !profile.isAdmin && profile.rank != .coaching {
            return nil
        }
        return coachingStatusActive
            ? L10n.t("account.active", locale: locale, namespace: "account")
            : L10n.t("account.inactive", locale: locale, namespace: "account")
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Color(hex: "0f172a").ignoresSafeArea()

                List {
                    if let bannerKind = appState.paymentIssueBannerKind {
                        Section {
                            PaymentIssueBannerView(kind: bannerKind, locale: locale)
                                .listRowBackground(Color.clear)
                        }
                        .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
                    }
                    accountSection
                    languageSection
                    if coachingStatusActive {
                        timezoneSection
                    }
                    displaySection
                    midiSection
                    subscriptionSection
                    supportSection
                    dangerSection
                }
                .scrollContentBackground(.hidden)
                .listStyle(.insetGrouped)
                .jazzifyPadReadableWidth()
            }
            .navigationTitle(L10n.t("account.settingsTitle", locale: locale, namespace: "account"))
            .navigationBarTitleDisplayMode(.large)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .task {
                coachingEntitlement = await SupabaseService.shared.fetchCoachingEntitlement()
            }
            .sheet(isPresented: $showSubscription) {
                SubscriptionView(entry: subscriptionEntry)
            }
            .onChange(of: showSubscription) { isPresented in
                if !isPresented {
                    Task {
                        coachingEntitlement = await SupabaseService.shared.fetchCoachingEntitlement()
                    }
                }
            }
            .sheet(isPresented: $showMIDISettings) {
                MIDISettingsView()
            }
            .alert(
                L10n.t("account.deleteTitle", locale: locale, namespace: "account"),
                isPresented: $showDeleteConfirm
            ) {
                Button(L10n.t("common.cancel", locale: locale), role: .cancel) {}
                Button(L10n.t("account.deleteShort", locale: locale, namespace: "account"), role: .destructive) {
                    Task { await handleDeleteAccount() }
                }
            } message: {
                Text(L10n.t("account.deleteIrreversible", locale: locale, namespace: "account"))
            }
        }
    }

    // MARK: - Sections

    private var accountSection: some View {
        Section {
            if let profile {
                NavigationLink {
                    NicknameEditView(initialNickname: profile.nickname)
                } label: {
                    HStack {
                        Text(L10n.t("profile.nickname", locale: locale, namespace: "account"))
                            .foregroundStyle(.gray)
                        Spacer()
                        Text(profile.nickname)
                            .foregroundStyle(.white)
                            .lineLimit(1)
                    }
                }

                NavigationLink {
                    EmailEditView(currentEmail: profile.email)
                } label: {
                    HStack {
                        Text(L10n.t("account.email", locale: locale, namespace: "account"))
                            .foregroundStyle(.gray)
                        Spacer()
                        Text(profile.email)
                            .foregroundStyle(.white)
                            .lineLimit(1)
                    }
                }

                HStack {
                    Text(L10n.t("accountBilling.yourPlan", locale: locale, namespace: "billing"))
                        .foregroundStyle(.gray)
                    Spacer()
                    Text(appState.displayPlanLabel)
                        .foregroundStyle(appState.displayPlanUsesPremiumAccent ? .purple : .white)
                }

                if let coachingStatusLabel {
                    HStack {
                        Text(L10n.t("account.coaching", locale: locale, namespace: "account"))
                            .foregroundStyle(.gray)
                        Spacer()
                        Text(coachingStatusLabel)
                            .foregroundStyle(coachingStatusActive ? .green : .gray)
                    }
                }
            }
        } header: {
            Text(L10n.t("account.title", locale: locale, namespace: "account"))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var languageSection: some View {
        Section {
            Picker(L10n.t("account.languageLabel", locale: locale), selection: Binding(
                get: { appState.locale },
                set: { newLocale in
                    Task { await appState.updateLocale(newLocale) }
                }
            )) {
                ForEach(AppLocale.publishedCases, id: \.self) { loc in
                    Text(loc.displayName).tag(loc)
                }
            }
            .foregroundStyle(.white)
        } header: {
            Text(L10n.t("account.languageLabel", locale: locale))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var timezoneSection: some View {
        let resolved = TrainingActivity.resolveUserTimezone(profile: profile)
        let options = TrainingActivity.timezoneOptions.contains { $0.value == resolved }
            ? TrainingActivity.timezoneOptions
            : TrainingActivity.timezoneOptions + [TrainingTimezoneOption(value: resolved, labelJa: resolved, labelEn: resolved)]
        return Section {
            Picker(L10n.t("account.timezone", locale: locale, namespace: "account"), selection: Binding(
                get: { resolved },
                set: { newValue in
                    guard newValue != resolved else { return }
                    Task {
                        if await appState.updateTimezone(newValue) == false {
                            timezoneError = L10n.t("account.timezoneSaveFailed", locale: locale, namespace: "account")
                        }
                    }
                }
            )) {
                ForEach(options) { option in
                    Text(option.label(locale)).tag(option.value)
                }
            }
            .foregroundStyle(.white)
            if let timezoneError {
                Text(timezoneError)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        } header: {
            Text(L10n.t("account.timezone", locale: locale, namespace: "account"))
        } footer: {
            Text(L10n.t("iosSettings.timezoneFooter", locale: locale, namespace: "settings"))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var displaySection: some View {
        Section {
            NotationInstrumentSection(
                locale: locale,
                tint: .purple,
                labelColor: .white,
                footerColor: .gray
            )
            EnharmonicDisplayToggle(
                locale: locale,
                tint: .purple,
                labelColor: .white,
                footerColor: .gray
            )
            Toggle(isOn: $rotateScreen180) {
                Text(L10n.t("iosSettings.rotate180", locale: locale, namespace: "settings"))
                    .foregroundStyle(.white)
            }
            .tint(.purple)
            .onChange(of: rotateScreen180) { enabled in
                ScreenRotationPreferences.save(enabled)
            }
        } header: {
            Text(L10n.t("iosSettings.displaySection", locale: locale, namespace: "settings"))
        } footer: {
            Text(L10n.t("iosSettings.rotate180Footer", locale: locale, namespace: "settings"))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var midiSection: some View {
        Section {
            Button {
                showMIDISettings = true
            } label: {
                HStack {
                    Label(
                        L10n.t("iosSettings.midiDevices", locale: locale, namespace: "settings"),
                        systemImage: "pianokeys"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                    Image(systemName: "chevron.right")
                        .foregroundStyle(.gray)
                }
            }

            NavigationLink {
                MidiConnectionGuideView(locale: locale)
            } label: {
                HStack {
                    Label(
                        L10n.t("iosSettings.guideConnectionTitle", locale: locale, namespace: "settings"),
                        systemImage: "cable.connector"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                }
            }

            NavigationLink {
                MidiKeyboardBuyingGuideView(locale: locale)
            } label: {
                HStack {
                    Label(
                        L10n.t("iosSettings.guideBuyingTitle", locale: locale, namespace: "settings"),
                        systemImage: "pianokeys"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                }
            }

            NavigationLink {
                AudioInputGuideView(locale: locale)
            } label: {
                HStack {
                    Label(
                        L10n.t("iosSettings.guideAudioTitle", locale: locale, namespace: "settings"),
                        systemImage: "mic.fill"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                }
            }
        } header: {
            Text("MIDI")
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var subscriptionSection: some View {
        Section {
            Button {
                showSubscription = true
            } label: {
                HStack {
                    Label(
                        L10n.t("account.subscriptions", locale: locale, namespace: "account"),
                        systemImage: "creditcard.fill"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                    if appState.isPremium || appState.isCoachingSubscribed {
                        Text(L10n.t("account.active", locale: locale, namespace: "account"))
                            .font(.caption)
                            .foregroundStyle(.green)
                    }
                    Image(systemName: "chevron.right")
                        .foregroundStyle(.gray)
                }
            }
        } header: {
            Text(L10n.t("account.billingSection", locale: locale, namespace: "account"))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var supportSection: some View {
        Section {
            NavigationLink(destination: ContactView()) {
                HStack {
                    Label(
                        L10n.t("account.contactUs", locale: locale, namespace: "account"),
                        systemImage: "envelope.fill"
                    )
                    .foregroundStyle(.white)
                    Spacer()
                }
            }
        } header: {
            Text(L10n.t("account.support", locale: locale, namespace: "account"))
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    private var dangerSection: some View {
        Section {
            Button {
                if !appState.canDeleteAccount {
                    deleteError = L10n.t("account.deleteBlockedPeriod", locale: locale, namespace: "account")
                } else {
                    showDeleteConfirm = true
                }
            } label: {
                HStack {
                    Label(
                        L10n.t("account.deleteTitle", locale: locale, namespace: "account"),
                        systemImage: "trash.fill"
                    )
                    .foregroundStyle(.red)
                    Spacer()
                    if isDeleting {
                        ProgressView()
                            .tint(.red)
                    }
                }
            }
            .disabled(isDeleting)

            if let error = deleteError {
                Text(error)
                    .font(.caption)
                    .foregroundStyle(.orange)
            }

            Button(role: .destructive) {
                Task { await appState.signOut() }
            } label: {
                Label(
                    L10n.t("common.logout", locale: locale),
                    systemImage: "rectangle.portrait.and.arrow.right"
                )
                .foregroundStyle(.red)
            }
        } header: {
            Text(L10n.t("account.accountActions", locale: locale, namespace: "account"))
        } footer: {
            VStack(alignment: .leading, spacing: 4) {
                if !appState.canDeleteAccount {
                    Text(L10n.t("account.deleteBlockedPeriodShort", locale: locale, namespace: "account"))
                        .foregroundStyle(.orange)
                }

                HStack(spacing: 16) {
                    Link(L10n.t("profile.termsLink", locale: locale, namespace: "account"),
                         destination: Config.termsIosURL)
                    Link(L10n.t("profile.privacyLink", locale: locale, namespace: "account"),
                         destination: Config.privacyIosURL)
                }
                .font(.caption)
            }
        }
        .listRowBackground(Color(hex: "1e293b"))
    }

    // MARK: - Actions

    private func handleDeleteAccount() async {
        isDeleting = true
        deleteError = nil

        do {
            try await SupabaseService.shared.deleteAccount()
            await appState.signOut()
        } catch {
            deleteError = L10n.t("account.deleteFailedWithReason", locale: locale, namespace: "account", params: ["message": error.localizedDescription])
        }
        isDeleting = false
    }

}

// MARK: - ニックネーム（Web の profiles.update と同じ経路）

private struct NicknameEditView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss
    let initialNickname: String
    @State private var text: String
    @State private var saving = false
    @State private var errorMessage: String?

    init(initialNickname: String) {
        self.initialNickname = initialNickname
        _text = State(initialValue: initialNickname)
    }

    private var locale: AppLocale { appState.locale }

    private var trimmed: String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        ZStack {
            Color(hex: "0f172a").ignoresSafeArea()

            VStack(alignment: .leading, spacing: 16) {
                Text(L10n.t("profile.nickname", locale: locale, namespace: "account"))
                    .font(.caption)
                    .foregroundStyle(.gray)

                TextField(
                    L10n.t("profile.nicknameLengthHint", locale: locale, namespace: "account"),
                    text: $text
                )
                .textContentType(.nickname)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(12)
                .background(Color(hex: "1e293b"))
                .cornerRadius(10)
                .foregroundStyle(.white)
                .disabled(saving)

                if let errorMessage {
                    Text(errorMessage)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                Button {
                    Task { await save() }
                } label: {
                    HStack {
                        if saving {
                            ProgressView()
                                .tint(.white)
                        }
                        Text(L10n.t("common.save", locale: locale))
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(canSave ? Color.purple : Color(hex: "334155"))
                    .foregroundStyle(.white)
                    .cornerRadius(12)
                }
                .disabled(!canSave || saving)

                Spacer()
            }
            .padding(20)
        }
        .navigationTitle(L10n.t("profile.nickname", locale: locale, namespace: "account"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
    }

    private var canSave: Bool {
        let initial = initialNickname.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed != initial else { return false }
        return !trimmed.isEmpty && trimmed.count <= 20
    }

    private func save() async {
        errorMessage = nil
        saving = true
        let result = await appState.updateNickname(text)
        saving = false
        if result.ok {
            dismiss()
        } else {
            errorMessage = result.message
        }
    }
}

// MARK: - メール（Web の auth.updateUser と同じ経路）

private struct EmailEditView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss
    let currentEmail: String
    @State private var newEmail = ""
    @State private var sending = false
    @State private var statusMessage: String?
    @State private var statusIsError = false
    @State private var pendingNewEmail: String?
    @State private var otpCode = ""
    @State private var verifying = false

    private var locale: AppLocale { appState.locale }

    private var trimmedNew: String {
        newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var canSendCode: Bool {
        !trimmedNew.isEmpty && trimmedNew != currentEmail && pendingNewEmail == nil
    }

    private var otpDigitsBinding: Binding<String> {
        Binding(
            get: { otpCode },
            set: { newValue in
                let digits = newValue.filter { $0.isNumber }
                otpCode = String(digits.prefix(6))
            }
        )
    }

    var body: some View {
        ZStack {
            Color(hex: "0f172a").ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(L10n.t("account.currentEmail", locale: locale, namespace: "account"))
                        .font(.caption)
                        .foregroundStyle(.gray)
                    Text(currentEmail)
                        .foregroundStyle(.white)
                        .font(.subheadline)
                        .lineLimit(3)

                    Text(L10n.t("account.newEmailPlaceholder", locale: locale, namespace: "account"))
                        .font(.caption)
                        .foregroundStyle(.gray)
                    TextField(
                        L10n.t("account.newEmailPlaceholder", locale: locale, namespace: "account"),
                        text: $newEmail
                    )
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .padding(12)
                    .background(Color(hex: "1e293b"))
                    .cornerRadius(10)
                    .foregroundStyle(.white)
                    .disabled(sending || pendingNewEmail != nil)

                    if let pending = pendingNewEmail {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("\(L10n.t("account.sentTo", locale: locale, namespace: "account")): \(pending)")
                                .font(.caption)
                                .foregroundStyle(.gray)
                            Text(L10n.t("account.sixDigitCode", locale: locale, namespace: "account"))
                                .font(.caption)
                                .foregroundStyle(.gray)
                            TextField(
                                locale == .ja ? "000000" : "000000",
                                text: otpDigitsBinding
                            )
                            .textContentType(.oneTimeCode)
                            .keyboardType(.numberPad)
                            .padding(12)
                            .background(Color(hex: "1e293b"))
                            .cornerRadius(10)
                            .foregroundStyle(.white)
                            .disabled(verifying)

                            Button {
                                Task { await verifyOtp() }
                            } label: {
                                HStack {
                                    if verifying {
                                        ProgressView()
                                            .tint(.white)
                                    }
                                    Text(L10n.t("account.verify", locale: locale, namespace: "account"))
                                        .fontWeight(.semibold)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(otpCode.count >= 6 ? Color.purple : Color(hex: "334155"))
                                .foregroundStyle(.white)
                                .cornerRadius(12)
                            }
                            .disabled(otpCode.count < 6 || verifying)

                            HStack(spacing: 16) {
                                Button(L10n.t("account.resendCode", locale: locale, namespace: "account")) {
                                    Task { await resendCode() }
                                }
                                .font(.caption)
                                .foregroundStyle(.cyan)
                                .disabled(sending || verifying)

                                Button(L10n.t("common.cancel", locale: locale)) {
                                    pendingNewEmail = nil
                                    otpCode = ""
                                    statusMessage = nil
                                }
                                .font(.caption)
                                .foregroundStyle(.gray)
                                .disabled(verifying)
                            }
                        }
                        .padding(12)
                        .background(Color(hex: "1e293b").opacity(0.6))
                        .cornerRadius(12)
                    }

                    if let statusMessage {
                        Text(statusMessage)
                            .font(.caption)
                            .foregroundStyle(statusIsError ? Color.red : Color.green)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    if pendingNewEmail == nil {
                        Button {
                            Task { await send() }
                        } label: {
                            HStack {
                                if sending {
                                    ProgressView()
                                        .tint(.white)
                                }
                                Text(L10n.t("account.sendCode", locale: locale, namespace: "account"))
                                    .fontWeight(.semibold)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(canSendCode ? Color.purple : Color(hex: "334155"))
                            .foregroundStyle(.white)
                            .cornerRadius(12)
                        }
                        .disabled(!canSendCode || sending)
                    }
                }
                .padding(20)
            }
        }
        .navigationTitle(L10n.t("account.changeEmail", locale: locale, namespace: "account"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
    }

    private func send() async {
        statusMessage = nil
        sending = true
        let result = await appState.requestEmailChange(newEmail)
        sending = false
        statusIsError = !result.ok
        statusMessage = result.message
        if result.ok {
            pendingNewEmail = trimmedNew
            otpCode = ""
        }
    }

    private func resendCode() async {
        guard let pending = pendingNewEmail else { return }
        newEmail = pending
        statusMessage = nil
        sending = true
        let result = await appState.requestEmailChange(pending)
        sending = false
        statusIsError = !result.ok
        statusMessage = result.message
    }

    private func verifyOtp() async {
        guard let pending = pendingNewEmail else { return }
        statusMessage = nil
        verifying = true
        let result = await appState.verifyEmailChangeOtp(newEmail: pending, token: otpCode)
        verifying = false
        statusIsError = !result.ok
        statusMessage = result.message
        if result.ok {
            otpCode = ""
            pendingNewEmail = nil
            newEmail = ""
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                dismiss()
            }
        }
    }
}

struct MIDISettingsView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @StateObject private var midiManager = MIDIManager.shared

    private var locale: AppLocale { appState.locale }

    var body: some View {
        NavigationStack {
            ZStack {
                Color(hex: "0f172a").ignoresSafeArea()

                List {
                    InputMethodSection(isEnglishCopy: locale != .ja)
                        .listRowBackground(Color(hex: "1e293b"))

                    if midiManager.availableDevices.isEmpty {
                        Section {
                            VStack(spacing: 8) {
                                Image(systemName: "pianokeys")
                                    .font(.title)
                                    .foregroundStyle(.gray)
                                Text(L10n.t("iosSettings.midiNotFound", locale: locale, namespace: "settings"))
                                    .foregroundStyle(.gray)
                                Text(L10n.t("iosSettings.connectMidiKeyboard", locale: locale, namespace: "settings"))
                                    .font(.caption)
                                    .foregroundStyle(.gray)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 20)
                        }
                        .listRowBackground(Color(hex: "1e293b"))
                    } else {
                        Section {
                            ForEach(midiManager.availableDevices, id: \.uniqueID) { device in
                                HStack {
                                    VStack(alignment: .leading) {
                                        Text(device.displayName)
                                            .foregroundStyle(.white)
                                        Text(device.manufacturer)
                                            .font(.caption)
                                            .foregroundStyle(.gray)
                                    }
                                    Spacer()
                                    if midiManager.selectedDeviceID == device.uniqueID {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(.purple)
                                    }
                                }
                                .contentShape(Rectangle())
                                .onTapGesture {
                                    midiManager.selectDevice(uniqueID: device.uniqueID)
                                }
                            }
                        } header: {
                            Text(L10n.t("iosSettings.connectedDevices", locale: locale, namespace: "settings"))
                        }
                        .listRowBackground(Color(hex: "1e293b"))
                    }
                }
                .scrollContentBackground(.hidden)
                .listStyle(.insetGrouped)
            }
            .navigationTitle(L10n.t("iosSettings.midiSettingsTitle", locale: locale, namespace: "settings"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(L10n.t("iosSettings.done", locale: locale, namespace: "settings")) {
                        dismiss()
                    }
                }
            }
        }
    }
}
