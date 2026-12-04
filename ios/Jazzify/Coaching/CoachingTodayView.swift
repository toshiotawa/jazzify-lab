import SwiftUI

struct CoachingTodayView: View {
    @EnvironmentObject var appState: AppState
    let onOpenSlide: (CoachingSlideDeepLink?) -> Void

    @State private var cycles: [CoachingCycleRow] = []
    @State private var allDays: [CoachingDayRow] = []
    @State private var tasks: [CoachingDayTaskRow] = []
    @State private var selectedDayId: UUID?
    @State private var loading = true
    @State private var forceBusy = false
    @State private var reportDrafts: [UUID: String] = [:]
    @State private var reportBusyId: UUID?
    @State private var alertMessage: String?
    @State private var webGameLaunch: CoachingWebGameLaunch?
    @State private var nativeLaunchTrigger: CoachingNativeLaunchTrigger?
    @State private var scheduleSheetPresented = false
  @State private var expandedCycleIds: Set<UUID> = []

    private var locale: AppLocale { appState.locale }

    private var userTodayIso: String {
        let timezone = TrainingActivity.resolveUserTimezone(profile: appState.profile)
        return TrainingActivity.localDateKey(Date(), timezone: timezone)
    }

    private var activeCycle: CoachingCycleRow? {
        cycles.first(where: { $0.status == "active" }) ?? cycles.last
    }

    private var activeCycleDayInputs: [CoachingDayProgressInput] {
        guard let activeCycle else { return [] }
        return allDays
            .filter { $0.cycleId == activeCycle.id }
            .map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted
                )
            }
    }

    private var todayFocusDayId: UUID? {
        CoachingProgression.defaultFocusDayId(days: activeCycleDayInputs, userTodayIso: userTodayIso)
    }

    private var selectedDay: CoachingDayRow? {
        guard let selectedDayId else { return nil }
        return allDays.first(where: { $0.id == selectedDayId })
    }

    private var selectedCycle: CoachingCycleRow? {
        guard let selectedDay else { return nil }
        return cycles.first(where: { $0.id == selectedDay.cycleId })
    }

    private var completionSummary: (completed: Int, total: Int) {
        let total = tasks.count
        let completed = tasks.filter(\.isCompleted).count
        return (completed, total)
    }

    private var nextLaunchTask: CoachingDayTaskRow? {
        tasks
            .sorted { $0.orderIndex < $1.orderIndex }
            .first { !$0.isCompleted && $0.taskType != "text_report" }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let cycle = selectedCycle {
                    goalCard(cycle: cycle)
                }
                if loading {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                } else if selectedDay == nil {
                    Text(locale == .ja ? "まだ課題がありません。" : "No assignments yet.")
                        .foregroundStyle(.secondary)
                } else {
                    dayPracticeCard
                }
            }
            .padding()
        }
        .task { await reloadStructure() }
        .sheet(isPresented: $scheduleSheetPresented) {
            scheduleSheet
        }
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

    private var scheduleSheet: some View {
        NavigationStack {
            ScrollView {
                CoachingBlockScheduleView(
                    cycles: cycles,
                    allDays: allDays,
                    userTodayIso: userTodayIso,
                    expandedCycleIds: $expandedCycleIds,
                    selectedDayId: selectedDayId,
                    currentLessonDayId: todayFocusDayId,
                    locale: locale,
                    onSelectDay: { dayId in
                        guard canSelectDay(dayId: dayId) else { return }
                        selectedDayId = dayId
                        scheduleSheetPresented = false
                        Task { await reloadTasks() }
                    }
                )
                .padding()
            }
            .background(Color(hex: "0f172a").ignoresSafeArea())
            .navigationTitle(locale == .ja ? "ブロックと日程" : "Blocks & schedule")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(locale == .ja ? "閉じる" : "Close") {
                        scheduleSheetPresented = false
                    }
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }

    @ViewBuilder
    private func goalCard(cycle: CoachingCycleRow) -> some View {
        let goal = locale == .en && !cycle.goalSummaryEn.isEmpty
            ? cycle.goalSummaryEn
            : cycle.goalSummary
        let cycleDays = allDays
            .filter { $0.cycleId == cycle.id }
            .map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted
                )
            }
            .sorted { $0.dayNumber < $1.dayNumber }
        let rangeStart = CoachingPlanLayout.blockDayDate(
            startDate: cycle.startDate,
            sortedDays: cycleDays,
            dayNumber: 1
        )
        let rangeEnd = CoachingPlanLayout.blockDayDate(
            startDate: cycle.startDate,
            sortedDays: cycleDays,
            dayNumber: 14
        )
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(locale == .ja ? "第\(cycle.cycleNumber)ブロック" : "Block \(cycle.cycleNumber)")
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                Spacer()
                Text("\(shortMd(rangeStart)) – \(shortMd(rangeEnd))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Text(locale == .ja ? "14日間の目標" : "14-day goal")
                .font(.caption2.bold())
                .foregroundStyle(.secondary)
                .textCase(.uppercase)
            Text(goal)
                .font(.title3.bold())
            Button {
                scheduleSheetPresented = true
            } label: {
                HStack {
                    Label(
                        locale == .ja ? "ブロックと日程を見る" : "View blocks & schedule",
                        systemImage: "calendar"
                    )
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .font(.subheadline.bold())
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.06))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )
            }
            .buttonStyle(.plain)
        }
        .padding(14)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var dayPracticeCard: some View {
        if let day = selectedDay {
            dayPracticeContent(day)
        }
    }

    @ViewBuilder
    private func dayPracticeContent(_ day: CoachingDayRow) -> some View {
        let isViewingToday = day.id == todayFocusDayId
        let practiceTitle = isViewingToday
            ? (locale == .ja ? "今日の練習" : "Today's practice")
            : (locale == .ja ? "この日の練習" : "This day's practice")
        let dayTitle = localized(day.title, day.titleEn)
        let message = localized(day.coachMessage, day.coachMessageEn)
        let sortedTasks = tasks.sorted { $0.orderIndex < $1.orderIndex }

        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(formatHeadingDate(day.scheduledDate)) | \(dayProgressLabel(day.dayNumber))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(practiceTitle)
                        .font(.headline.bold())
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 6) {
                    if !isViewingToday {
                        Button {
                            returnToToday()
                        } label: {
                            Text(locale == .ja ? "← 今日に戻る" : "← Back to today")
                                .font(.caption.bold())
                                .foregroundStyle(Color(hex: "c4b5fd"))
                        }
                    }
                    Text(completionCountLabel)
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "6ee7b7"))
                }
            }

            if !dayTitle.isEmpty {
                Text("\(locale == .ja ? "練習テーマ：" : "Theme: ")\(dayTitle)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            if !message.isEmpty {
                ExternalHttpsText(text: message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }

            if let next = nextLaunchTask {
                nextTaskCard(next)
            }

            ForEach(sortedTasks) { task in
                if nextLaunchTask?.id == task.id {
                    EmptyView()
                } else if task.taskType == "text_report" {
                    textReportRow(task)
                } else {
                    completedOrReviewRow(task)
                }
            }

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
                .font(.caption)
                .foregroundStyle(.secondary)
                .disabled(forceBusy)
            }
        }
        .padding(14)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private func nextTaskCard(_ task: CoachingDayTaskRow) -> some View {
        let title = localized(task.title, task.titleEn)
        let desc = localized(task.description, task.descriptionEn)
        VStack(alignment: .leading, spacing: 10) {
            Text("\(locale == .ja ? "次の課題" : "Next task") | \(taskTypeLabel(task.taskType))")
                .font(.caption.bold())
                .foregroundStyle(Color(hex: "c4b5fd"))
            Text(title)
                .font(.title3.bold())
            if !desc.isEmpty {
                ExternalHttpsText(text: desc)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Button(primaryLaunchLabel(task.taskType)) {
                startTask(task)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "7c3aed"))
            .frame(maxWidth: .infinity)
        }
        .padding(12)
        .background(Color.white.opacity(0.04))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color(hex: "a78bfa").opacity(0.45), lineWidth: 1)
        )
    }

    @ViewBuilder
    private func completedOrReviewRow(_ task: CoachingDayTaskRow) -> some View {
        let title = localized(task.title, task.titleEn)
        HStack(spacing: 10) {
            if task.isCompleted {
                Image(systemName: "checkmark")
                    .font(.caption.bold())
                    .foregroundStyle(Color(hex: "34d399"))
                    .frame(width: 14)
            } else {
                Color.clear.frame(width: 14, height: 1)
            }
            Text(title)
                .font(.subheadline)
                .frame(maxWidth: .infinity, alignment: .leading)
            if task.isCompleted {
                Button(locale == .ja ? "復習 ›" : "Review ›") {
                    startTask(task)
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 10)
        .background(Color.white.opacity(0.04))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private func textReportRow(_ task: CoachingDayTaskRow) -> some View {
        let label = locale == .ja ? "今日の練習メモ" : "Today's practice note"
        if task.isCompleted {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Image(systemName: "checkmark")
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "34d399"))
                    Text(label)
                        .font(.subheadline)
                    Spacer()
                    if task.completionNote.isEmpty {
                        Text(locale == .ja ? "未入力" : "Not entered")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    } else {
                        Text(locale == .ja ? "メモを見る ›" : "View note ›")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if !task.completionNote.isEmpty {
                    Text(task.completionNote)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.leading, 22)
                }
            }
            .padding(10)
            .background(Color.white.opacity(0.04))
            .clipShape(RoundedRectangle(cornerRadius: 10))
        } else {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(label).font(.subheadline.bold())
                    Spacer()
                    Text(locale == .ja ? "未入力" : "Optional")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                TextField(
                    locale == .ja ? "練習メモ（任意）" : "Optional practice note",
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
                        : (locale == .ja ? "完了報告する" : "Submit report")
                ) {
                    Task { await submitTextReport(task) }
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "7c3aed"))
                .disabled(reportBusyId == task.id)
            }
            .padding(10)
            .background(Color.white.opacity(0.04))
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private var completionCountLabel: String {
        let summary = completionSummary
        if locale == .ja {
            return "\(summary.completed) / \(summary.total)件完了"
        }
        return "\(summary.completed) / \(summary.total) done"
    }

    private func dayProgressLabel(_ dayNumber: Int) -> String {
        locale == .ja ? "\(dayNumber)日目 / 全14日" : "Day \(dayNumber) of 14"
    }

    private func returnToToday() {
        guard let focusId = todayFocusDayId else { return }
        selectedDayId = focusId
        Task { await reloadTasks() }
    }

    private func localized(_ ja: String, _ en: String) -> String {
        locale == .en && !en.isEmpty ? en : ja
    }

    private func shortMd(_ iso: String) -> String {
        let parts = iso.split(separator: "-")
        guard parts.count >= 3,
              let month = Int(parts[1]),
              let day = Int(parts[2]) else { return iso }
        return "\(month)/\(day)"
    }

    private func formatHeadingDate(_ iso: String) -> String {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3,
              let date = Calendar.current.date(
                from: DateComponents(year: parts[0], month: parts[1], day: parts[2])
              ) else {
            return iso
        }
        if locale == .en {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US")
            formatter.setLocalizedDateFormatFromTemplate("MMMdEEE")
            return formatter.string(from: date)
        }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ja_JP")
        formatter.dateFormat = "M月d日（E）"
        return formatter.string(from: date)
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

    private func primaryLaunchLabel(_ type: String) -> String {
        if type == "slide" {
            return locale == .ja ? "スライドを開く →" : "Open slides →"
        }
        return locale == .ja ? "始める →" : "Start →"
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

    private func canSelectDay(dayId: UUID) -> Bool {
        guard let day = allDays.first(where: { $0.id == dayId }) else { return false }
        let progress = allDays
            .filter { $0.cycleId == day.cycleId }
            .map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted
                )
            }
        let input = CoachingDayProgressInput(
            id: day.id,
            dayNumber: day.dayNumber,
            scheduledDate: day.scheduledDate,
            isCompleted: day.isCompleted
        )
        return CoachingProgression.dayAccessState(day: input, days: progress, userTodayIso: userTodayIso) != .locked
    }

    private func reloadStructure() async {
        loading = true
        defer { loading = false }
        guard let userId = appState.profile?.id else { return }
        do {
            cycles = try await SupabaseService.shared.fetchCoachingCycles(userId: userId)
            allDays = try await SupabaseService.shared.fetchAllCoachingDays(userId: userId)
            if let active = activeCycle, expandedCycleIds.isEmpty {
                expandedCycleIds = [active.id]
            }
            if selectedDayId == nil {
                selectedDayId = CoachingProgression.defaultFocusDayId(
                    days: activeCycleDayInputs,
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