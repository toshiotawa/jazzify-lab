import SwiftUI

struct CoachingTodayView: View {
    @EnvironmentObject var appState: AppState
    let onOpenSlide: (CoachingSlideDeepLink?) -> Void

    @State private var cycles: [CoachingCycleRow] = []
    @State private var days: [CoachingDayRow] = []
    @State private var tasks: [CoachingDayTaskRow] = []
    @State private var selectedDayId: UUID?
    @State private var loading = true
    @State private var forceBusy = false
    @State private var reportDrafts: [UUID: String] = [:]
    @State private var reportBusyId: UUID?
    @State private var alertMessage: String?
    @State private var webGameLaunch: CoachingWebGameLaunch?
    @State private var nativeLaunchTrigger: CoachingNativeLaunchTrigger?

    private var locale: AppLocale { appState.locale }

    private var userTodayIso: String {
        let timezone = TrainingActivity.resolveUserTimezone(profile: appState.profile)
        return TrainingActivity.localDateKey(Date(), timezone: timezone)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let cycle = activeCycle {
                    Text(localized(cycle.title, cycle.titleEn))
                        .font(.headline)
                    if !cycle.goalSummary.isEmpty || !cycle.goalSummaryEn.isEmpty {
                        Text(localized(cycle.goalSummary, cycle.goalSummaryEn))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }

                if days.isEmpty, !loading {
                    Text(locale == .ja ? "まだ課題がありません。" : "No assignments yet.")
                        .foregroundStyle(.secondary)
                } else {
                    dayPicker
                    if let day = selectedDay {
                        dayDetail(day)
                    }
                }
            }
            .padding()
        }
        .task { await reloadStructure() }
        .alert(
            locale == .ja ? "お知らせ" : "Notice",
            isPresented: Binding(
                get: { alertMessage != nil },
                set: { if !$0 { alertMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) { alertMessage = nil }
        } message: {
            Text(alertMessage ?? "")
        }
        .fullScreenCover(item: $webGameLaunch) { launch in
            GameWebView(
                mode: .webPage(hash: launch.hash),
                locale: locale,
                onClose: {
                    webGameLaunch = nil
                    Task { await reloadStructure() }
                }
            )
            .environmentObject(appState)
        }
        .coachingNativeTaskLaunch(trigger: $nativeLaunchTrigger, locale: locale) {
            Task { await reloadStructure() }
        }
    }

    private var activeCycle: CoachingCycleRow? {
        cycles.first(where: { $0.status == "active" }) ?? cycles.last
    }

    private var dayInputs: [CoachingDayProgressInput] {
        days.map {
            CoachingDayProgressInput(
                id: $0.id,
                dayNumber: $0.dayNumber,
                scheduledDate: $0.scheduledDate,
                isCompleted: $0.isCompleted
            )
        }
    }

    private var selectedDay: CoachingDayRow? {
        guard let selectedDayId else { return nil }
        return days.first(where: { $0.id == selectedDayId })
    }

    private var dayPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(days) { day in
                    let input = CoachingDayProgressInput(
                        id: day.id,
                        dayNumber: day.dayNumber,
                        scheduledDate: day.scheduledDate,
                        isCompleted: day.isCompleted
                    )
                    let state = CoachingProgression.dayAccessState(
                        day: input,
                        days: dayInputs,
                        userTodayIso: userTodayIso
                    )
                    Button {
                        selectedDayId = day.id
                        Task { await reloadTasks() }
                    } label: {
                        Text("\(day.dayNumber)")
                            .font(.subheadline.bold())
                            .frame(minWidth: 36, minHeight: 36)
                    }
                    .buttonStyle(.bordered)
                    .tint(selectedDayId == day.id ? .green : .gray)
                    .disabled(state == .locked)
                    .opacity(state == .locked ? 0.4 : 1)
                }
            }
        }
    }

    private func dayNavigation(for day: CoachingDayRow) -> some View {
        let ordered = days.sorted { $0.dayNumber < $1.dayNumber }
        let index = ordered.firstIndex(where: { $0.id == day.id })
        let previous = index.flatMap { $0 > 0 ? ordered[$0 - 1] : nil }
        let next = index.flatMap { $0 + 1 < ordered.count ? ordered[$0 + 1] : nil }
        return HStack(spacing: 8) {
            Button(locale == .ja ? "前の日" : "Previous day") {
                guard let previous else { return }
                selectedDayId = previous.id
                Task { await reloadTasks() }
            }
            .buttonStyle(.bordered)
            .disabled(previous == nil || accessState(previous) == .locked)

            Button(locale == .ja ? "次の日" : "Next day") {
                guard let next else { return }
                selectedDayId = next.id
                Task { await reloadTasks() }
            }
            .buttonStyle(.bordered)
            .disabled(next == nil || accessState(next) == .locked)
        }
    }

    private func accessState(_ day: CoachingDayRow?) -> CoachingDayAccessState {
        guard let day else { return .locked }
        return CoachingProgression.dayAccessState(
            day: CoachingDayProgressInput(
                id: day.id,
                dayNumber: day.dayNumber,
                scheduledDate: day.scheduledDate,
                isCompleted: day.isCompleted
            ),
            days: dayInputs,
            userTodayIso: userTodayIso
        )
    }

    @ViewBuilder
    private func dayDetail(_ day: CoachingDayRow) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(day.scheduledDate == userTodayIso
                ? (locale == .ja ? "今日 · \(day.scheduledDate)" : "Today · \(day.scheduledDate)")
                : day.scheduledDate
            )
            .font(.caption.bold())
            .foregroundStyle(.green)
            Text(localized(day.title, day.titleEn))
                .font(.title3.bold())
            let message = localized(day.coachMessage, day.coachMessageEn)
            if !message.isEmpty {
                ExternalHttpsText(text: message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            ForEach(tasks) { task in
                taskCard(task)
            }
            dayNavigation(for: day)
            if CoachingProgression.showsRestUntilTomorrow(
                scheduledDate: day.scheduledDate,
                isCompleted: day.isCompleted,
                userTodayIso: userTodayIso
            ) {
                Text(
                    locale == .ja
                        ? "今日はここまで。続きは明日開放されます。"
                        : "That is all for today. The next day opens tomorrow."
                )
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            if !day.isCompleted {
                Button(
                    forceBusy
                        ? (locale == .ja ? "処理中…" : "Working…")
                        : (locale == .ja ? "この日を強制クリア" : "Force clear day")
                ) {
                    Task { await forceClear(dayId: day.id) }
                }
                .buttonStyle(.bordered)
                .disabled(forceBusy)
            }
        }
    }

    @ViewBuilder
    private func taskCard(_ task: CoachingDayTaskRow) -> some View {
        let desc = localized(task.description, task.descriptionEn)
        let isTextReport = task.taskType == "text_report"

        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(taskTypeLabel(task.taskType))
                        .font(.caption)
                        .foregroundStyle(.green)
                    Text(localized(task.title, task.titleEn))
                        .font(.subheadline.bold())
                    if !desc.isEmpty {
                        ExternalHttpsText(text: desc)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if task.isCompleted {
                    VStack(alignment: .trailing, spacing: 6) {
                        Text(locale == .ja ? "完了" : "Done")
                            .font(.subheadline.bold())
                            .foregroundStyle(.green)
                        if !isTextReport {
                            Button(locale == .ja ? "もう一度" : "Play again") {
                                startTask(task)
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                } else if !isTextReport {
                    Button(locale == .ja ? "始める" : "Start") {
                        startTask(task)
                    }
                    .buttonStyle(.borderedProminent)
                }
            }

            if isTextReport && !task.isCompleted {
                TextField(
                    locale == .ja ? "練習メモ（任意：テンポや気づきなど）" : "Optional practice note",
                    text: Binding(
                        get: { reportDrafts[task.id] ?? "" },
                        set: { reportDrafts[task.id] = $0 }
                    ),
                    axis: .vertical
                )
                .lineLimit(2...4)
                .textFieldStyle(.roundedBorder)

                Button(
                    reportBusyId == task.id
                        ? (locale == .ja ? "送信中…" : "Submitting…")
                        : (locale == .ja ? "完了報告する" : "Submit completion report")
                ) {
                    Task { await submitTextReport(task) }
                }
                .buttonStyle(.borderedProminent)
                .disabled(reportBusyId == task.id)
            }

            if isTextReport && task.isCompleted && !task.completionNote.isEmpty {
                Text(task.completionNote)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.white.opacity(0.05))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding()
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func localized(_ ja: String, _ en: String) -> String {
        locale == .en && !en.isEmpty ? en : ja
    }

    private func taskTypeLabel(_ type: String) -> String {
        switch type {
        case "slide": return locale == .ja ? "スライド" : "Slide"
        case "text_report": return locale == .ja ? "完了報告" : "Report"
        case "defense": return locale == .ja ? "フレーズディフェンス" : "Phrase Defense"
        case "ear_training": return locale == .ja ? "譜面バトル" : "Staff battle"
        case "survival": return locale == .ja ? "サバイバル" : "Survival"
        case "training": return locale == .ja ? "トレーニング" : "Training"
        case "training_goal_set": return locale == .ja ? "トレーニング目標" : "Training goals"
        case "balloon_rush": return locale == .ja ? "バルーンラッシュ" : "Balloon Rush"
        case "video_lesson": return locale == .ja ? "動画" : "Video"
        case "fantasy": return locale == .ja ? "ファンタジー" : "Fantasy"
        case "input_tutorial": return locale == .ja ? "入力チュートリアル" : "Input tutorial"
        default: return type
        }
    }

    private func startTask(_ task: CoachingDayTaskRow) {
        if task.taskType == "slide" {
            if let slideId = task.slideId {
                onOpenSlide(CoachingSlideDeepLink(slideId: slideId, coachingTaskId: task.id))
            } else {
                onOpenSlide(nil)
            }
            return
        }
        if task.taskType == "fantasy" {
            guard let hash = CoachingTaskLaunch.webGameHash(for: task) else {
                alertMessage = locale == .ja ? "起動できない課題です。" : "This task cannot be launched."
                return
            }
            webGameLaunch = CoachingWebGameLaunch(hash: hash)
            return
        }
        if CoachingTaskLaunch.supportsNativeLaunch(task.taskType) {
            nativeLaunchTrigger = CoachingNativeLaunchTrigger(id: UUID(), task: task)
            return
        }
        guard let hash = CoachingTaskLaunch.webGameHash(for: task) else {
            alertMessage = locale == .ja ? "起動できない課題です。" : "This task cannot be launched."
            return
        }
        webGameLaunch = CoachingWebGameLaunch(hash: hash)
    }

    private func submitTextReport(_ task: CoachingDayTaskRow) async {
        let note = (reportDrafts[task.id] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if task.launchConfig["requireNote"]?.boolValue == true && note.isEmpty {
            alertMessage = locale == .ja ? "完了メモを入力してください。" : "Please enter a note before submitting."
            return
        }
        reportBusyId = task.id
        defer { reportBusyId = nil }
        do {
            try await SupabaseService.shared.recordCoachingDayTaskClear(
                taskId: task.id,
                rank: "done",
                note: note.isEmpty ? nil : note
            )
            reportDrafts[task.id] = ""
            await reloadStructure()
        } catch {
            alertMessage = locale == .ja ? "完了報告の送信に失敗しました。" : "Could not submit your report."
        }
    }

    private func reloadStructure() async {
        loading = true
        defer { loading = false }
        guard let userId = appState.profile?.id else { return }
        do {
            cycles = try await SupabaseService.shared.fetchCoachingCycles(userId: userId)
            guard let cycle = cycles.first(where: { $0.status == "active" }) ?? cycles.last else {
                days = []
                tasks = []
                return
            }
            days = try await SupabaseService.shared.fetchCoachingDays(cycleId: cycle.id, userId: userId)
            if selectedDayId == nil {
                selectedDayId = CoachingProgression.defaultFocusDayId(
                    days: dayInputs,
                    userTodayIso: userTodayIso
                )
            }
            await reloadTasks()
        } catch {
            alertMessage = locale == .ja ? "読み込みに失敗しました。" : "Failed to load."
        }
    }

    private func reloadTasks() async {
        guard let userId = appState.profile?.id, let dayId = selectedDayId else {
            tasks = []
            return
        }
        tasks = (try? await SupabaseService.shared.fetchCoachingDayTasks(dayId: dayId, userId: userId)) ?? []
    }

    private func forceClear(dayId: UUID) async {
        guard let userId = appState.profile?.id else { return }
        forceBusy = true
        defer { forceBusy = false }
        do {
            try await SupabaseService.shared.forceClearCoachingDay(targetUserId: userId, dayId: dayId)
            await reloadStructure()
        } catch {
            alertMessage = locale == .ja ? "強制クリアに失敗しました。" : "Force clear failed."
        }
    }
}
