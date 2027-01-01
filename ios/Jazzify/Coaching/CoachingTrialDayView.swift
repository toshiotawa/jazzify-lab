import SwiftUI

struct CoachingTrialDayView: View {
    let locale: AppLocale
    var startImmediately: Bool = false
    let onOpenInfo: () -> Void

    @EnvironmentObject private var appState: AppState
    @ObservedObject private var midiManager = MIDIManager.shared
    @State private var completed = false
    @State private var loaded = false
    @State private var showInput = false
    @State private var showGame = false
    @State private var didApplyStartImmediately = false
    @State private var inputMethod: NoteInputMethod = NoteInputPreferences.inputMethod

    var body: some View {
        Group {
            if !loaded {
                ProgressView()
                    .frame(maxWidth: .infinity)
            } else if showInput {
                inputStep
            } else {
                dayContent
            }
        }
        .task(id: appState.profile?.id) {
            await loadProgress()
            if CoachingTrial.shouldAutoOpenInput(
                startImmediately: startImmediately,
                alreadyApplied: didApplyStartImmediately,
                completed: completed
            ) {
                didApplyStartImmediately = true
                showInput = true
            }
        }
        .fullScreenCover(isPresented: $showGame) {
            EarTrainingTimingAdjustmentView(
                entry: .trial,
                locale: locale,
                onClose: {
                    showGame = false
                    showInput = false
                    Task { await loadProgress() }
                },
                onQuestComplete: {
                    await persistCompleted()
                }
            )
            .environmentObject(appState)
        }
    }

    private var dayContent: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                Text(L10n.t("trial.dayLabel", locale: locale, namespace: "coaching"))
                    .font(.caption.bold())
                    .foregroundStyle(Color(hex: "ddd6fe"))
                Text(L10n.t("readOnly.currentGoal", locale: locale, namespace: "coaching"))
                    .font(.caption.bold())
                    .foregroundStyle(.mint)
                Text(L10n.t("trial.goal", locale: locale, namespace: "coaching"))
                    .font(.subheadline)
                    .foregroundStyle(.mint.opacity(0.95))
                Text(L10n.t("trial.dayTitle", locale: locale, namespace: "coaching"))
                    .font(.headline)
                    .foregroundStyle(.white)
                Text(L10n.t("trial.personalizedNote", locale: locale, namespace: "coaching"))
                    .font(.subheadline)
                    .foregroundStyle(Color(hex: "cbd5e1"))
                Button {
                    showInput = true
                } label: {
                    Text(
                        completed
                            ? L10n.t("trial.playAgain", locale: locale, namespace: "coaching")
                            : L10n.t("trial.startDay", locale: locale, namespace: "coaching")
                    )
                    .font(.subheadline.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "059669"))
            }
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))

            if completed {
                completionCard
            }
        }
    }

    private var completionCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L10n.t("trial.completedTitle", locale: locale, namespace: "coaching"))
                .font(.subheadline.bold())
                .foregroundStyle(.white)
            Text(L10n.t("trial.nextExamples", locale: locale, namespace: "coaching"))
                .font(.caption.bold())
                .foregroundStyle(.secondary)
            lockedExample("trial.nextExample1")
            lockedExample("trial.nextExample2")
            Text(L10n.t("trial.personalizedNote", locale: locale, namespace: "coaching"))
                .font(.subheadline)
                .foregroundStyle(.mint)
            if appState.profile?.rank == .free, appState.billingStatus?.trialUsed != true {
                Text(L10n.t("trial.freeTrialNote", locale: locale, namespace: "coaching"))
                    .font(.caption)
                    .foregroundStyle(Color(hex: "ddd6fe"))
            }
            Button(action: onOpenInfo) {
                Text(L10n.t("trial.subscribeCta", locale: locale, namespace: "coaching"))
                    .font(.subheadline.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "7c3aed"))
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 12))
    }

    private var inputStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button {
                showInput = false
            } label: {
                Label(L10n.t("common.back", locale: locale), systemImage: "chevron.left")
                    .font(.subheadline.bold())
                    .foregroundStyle(Color(hex: "ddd6fe"))
            }
            .buttonStyle(.plain)

            Text(L10n.t("trial.inputTitle", locale: locale, namespace: "coaching"))
                .font(.headline)
                .foregroundStyle(.white)
            Picker(L10n.t("trial.inputTitle", locale: locale, namespace: "coaching"), selection: $inputMethod) {
                Text("MIDI").tag(NoteInputMethod.midi)
                Text(L10n.t("trial.inputVoice", locale: locale, namespace: "coaching")).tag(NoteInputMethod.voice)
            }
            .pickerStyle(.segmented)
            .onChange(of: inputMethod) { method in
                NoteInputManager.shared.inputMethod = method
            }

            if inputMethod == .midi {
                if midiManager.availableDevices.isEmpty {
                    Text(L10n.t("trial.inputMidiDisconnected", locale: locale, namespace: "coaching"))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(midiManager.availableDevices) { device in
                        Button {
                            midiManager.selectDevice(uniqueID: device.uniqueID)
                        } label: {
                            HStack {
                                Text(device.displayName)
                                Spacer()
                                if midiManager.selectedDeviceID == device.uniqueID {
                                    Image(systemName: "checkmark")
                                }
                            }
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(.white)
                    }
                    Text(
                        midiManager.selectedDeviceID == nil
                            ? L10n.t("trial.inputMidiDisconnected", locale: locale, namespace: "coaching")
                            : L10n.t("trial.inputMidiConnected", locale: locale, namespace: "coaching")
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
            }

            Button {
                if let userId = appState.profile?.id {
                    AnalyticsTracker.trackTutorialBegin(userId: userId, tutorialName: "coaching_trial")
                }
                showGame = true
            } label: {
                Text(L10n.t("trial.inputContinue", locale: locale, namespace: "coaching"))
                    .font(.subheadline.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "059669"))
        }
        .padding()
        .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        .onAppear {
            inputMethod = NoteInputPreferences.inputMethod
        }
    }

    private func lockedExample(_ key: String) -> some View {
        Label(L10n.t(key, locale: locale, namespace: "coaching"), systemImage: "lock.fill")
            .font(.subheadline)
            .foregroundStyle(.secondary)
    }

    private func persistCompleted() async {
        // ネットワーク保存を待たずに完了状態を即時反映する
        completed = true
        guard let userId = appState.profile?.id else {
            CoachingTrialGuestStore.markCompleted()
            return
        }
        // onClose 契機の loadProgress が未完了のまま完了状態を上書きしないよう、先にローカル保留を記録する
        CoachingTrialPendingStore.remember(userId: userId, event: .completed)
        do {
            _ = try await CoachingTrial.persistEvent(userId: userId, event: .completed)
        } catch {
            /* persistEvent already stored the pending completion */
        }
    }

    private func loadProgress() async {
        guard let userId = appState.profile?.id else {
            completed = CoachingTrialGuestStore.isCompleted()
            loaded = true
            return
        }
        CoachingTrialGuestStore.migrateGuestCompletionToPendingIfNeeded(userId: userId)
        let loadedProgress = await CoachingTrial.loadProgress(userId: userId)
        completed = loadedProgress.progress.completedAt != nil
        loaded = true
    }
}
