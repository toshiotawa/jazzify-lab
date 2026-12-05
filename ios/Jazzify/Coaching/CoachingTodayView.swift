import SwiftUI

struct CoachingTodayView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.scenePhase) private var scenePhase
    let onboardingReady: Bool
    @Binding var selectedDayId: UUID?
    @Binding var reportDrafts: [UUID: String]
    let onOpenSlide: (CoachingSlideDeepLink?) -> Void

    init(
        onboardingReady: Bool = true,
        selectedDayId: Binding<UUID?>,
        reportDrafts: Binding<[UUID: String]>,
        onOpenSlide: @escaping (CoachingSlideDeepLink?) -> Void
    ) {
        self.onboardingReady = onboardingReady
        self._selectedDayId = selectedDayId
        self._reportDrafts = reportDrafts
        self.onOpenSlide = onOpenSlide
    }

    @State private var cycles: [CoachingCycleRow] = []
    @State private var allDays: [CoachingDayRow] = []
    @State private var tasks: [CoachingDayTaskRow] = []
    @State private var loading = true
    @State private var forceBusy = false
    @State private var reportBusyId: UUID?
    @State private var alertMessage: String?
    @State private var webGameLaunch: CoachingWebGameLaunch?
    @State private var nativeLaunchTrigger: CoachingNativeLaunchTrigger?
    @State private var scheduleSheetPresented = false
    @State private var expandedCycleIds: Set<UUID> = []
    @State private var nowTick = Date()

    private var locale: AppLocale { appState.locale }

    private var userTodayIso: String {
        let timezone = CoachingPlanLayout.resolveCoachingTimezone(profile: appState.profile)
        return TrainingActivity.localDateKey(nowTick, timezone: timezone)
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

    private var selectedDayLocked: Bool {
        guard let selectedDay else { return true }
        let cycleDays = allDays
            .filter { $0.cycleId == selectedDay.cycleId }
            .map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted
                )
            }
        let input = CoachingDayProgressInput(
            id: selectedDay.id,
            dayNumber: selectedDay.dayNumber,
            scheduledDate: selectedDay.scheduledDate,
            isCompleted: selectedDay.isCompleted
        )
        return CoachingProgression.dayAccessState(day: input, days: cycleDays, userTodayIso: userTodayIso) == .locked
    }

    private var adjacentDays: CoachingAdjacentDaysResult {
        let cycleNumById = Dictionary(uniqueKeysWithValues: cycles.map { ($0.id, $0.cycleNumber) })
        let entries = allDays.map { day in
            CoachingDayNavigationEntry(
                id: day.id,
                cycleId: day.cycleId,
                cycleNumber: cycleNumById[day.cycleId] ?? 0,
                dayNumber: day.dayNumber,
                scheduledDate: day.scheduledDate,
                isCompleted: day.isCompleted
            )
        }
        return CoachingProgression.adjacentDays(
            entries: entries,
            selectedDayId: selectedDayId,
            userTodayIso: userTodayIso
        )
    }

    private var completionSummary: (completed: Int, total: Int) {
        let total = tasks.count
        let completed = tasks.filter(\.isCompleted).count
        return (completed, total)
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
                Text(
                    locale == .ja
                        ? "※ 練習プランの課題は、この「練習プラン」タブの各課題から開いてプレイしないとクリア扱いになりません（スライドタブや通常メニューから直接プレイした場合は反映されません）。"
                        : "Note: Daily assignments only count as cleared when opened from this Practice plan tab (playing directly from the Slides tab or main menu will not mark the daily task as complete)."
                )
                .font(.caption)
                .foregroundStyle(.secondary)
                .padding(.horizontal, 2)
            }
            .padding()
        }
        .task(id: onboardingReady) {
            guard onboardingReady else { return }
            nowTick = Date()
            await reloadStructure()
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active {
                nowTick = Date()
            }
        }
        .onChange(of: userTodayIso) { _ in
            guard onboardingReady else { return }
            Task { await reloadStructure() }
        }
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

            ForEach(sortedTasks) { task in
                if task.taskType == "text_report" {
                    textReportRow(task)
                } else {
                    uniformTaskRow(task)
                }
            }

            if CoachingProgression.showsRestUntilTomorrow(
                scheduledDate: day.scheduledDate,
                isCompleted: day.isCompleted,
                userTodayIso: userTodayIso
            ) {
                Text(
                    locale == .ja
                        ? "今日はここまで。続きはあなたのタイムゾーンの0:00に開放されます。"
                        : "That is all for today. The next day unlocks at 0:00 in your timezone."
                )
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            if !day.isCompleted && !selectedDayLocked {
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

            Divider().background(Color.white.opacity(0.12))
            dayPrevNextFooter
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
    private var dayPrevNextFooter: some View {
        let prevTarget = adjacentDays.prev.flatMap { $0.locked ? nil : $0 }
        let nextTarget = adjacentDays.next.flatMap { $0.locked ? nil : $0 }
        HStack(spacing: 10) {
            Button {
                if let prev = prevTarget {
                    selectDay(prev.id)
                }
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "chevron.left")
                        .font(.caption2)
                    if let prev = prevTarget {
                        Text(
                            locale == .ja
                                ? "前の日（\(shortMd(prev.scheduledDate))）"
                                : "Prev (\(shortMd(prev.scheduledDate)))"
                        )
                    } else {
                        Text(locale == .ja ? "前の日" : "Prev day")
                    }
                }
                .font(.caption.bold())
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color.white.opacity(prevTarget == nil ? 0.03 : 0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(prevTarget == nil)
            .opacity(prevTarget == nil ? 0.45 : 1)

            Spacer()

            Button {
                if let next = nextTarget {
                    selectDay(next.id)
                }
            } label: {
                HStack(spacing: 4) {
                    if let next = nextTarget {
                        Text(
                            locale == .ja
                                ? "次の日（\(shortMd(next.scheduledDate))）"
                                : "Next (\(shortMd(next.scheduledDate)))"
                        )
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    } else if let lockedNext = adjacentDays.next {
                        Text(
                            locale == .ja
                                ? "次の日（\(shortMd(lockedNext.scheduledDate))）"
                                : "Next (\(shortMd(lockedNext.scheduledDate)))"
                        )
                        Image(systemName: "lock.fill")
                            .font(.caption2)
                    } else {
                        Text(locale == .ja ? "次の日" : "Next day")
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    }
                }
                .font(.caption.bold())
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color.white.opacity(nextTarget == nil ? 0.03 : 0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(nextTarget == nil)
            .opacity(nextTarget == nil ? 0.45 : 1)
        }
    }

    @ViewBuilder
    private func uniformTaskRow(_ task: CoachingDayTaskRow) -> some View {
        let title = CoachingPlanLayout.taskDisplayTitle(task, locale: locale)
        let desc = localized(task.description, task.descriptionEn)
        let typeLabel = taskTypeLabel(task.taskType)
        let targetRankBadge = CoachingTargetRank.badgeText(
            targetRank: CoachingTargetRank.resolve(
                taskType: task.taskType,
                clearConditions: task.clearConditions,
                launchConfig: task.launchConfig,
                earTrainingMode: task.earTrainingMode,
                goalSetRankSummary: task.goalSetTargetRankSummary
            ),
            locale: locale
        )
        let actionLabel: String = {
            if task.isCompleted {
                return locale == .ja ? "復習" : "Review"
            }
            if task.taskType == "slide" {
                return locale == .ja ? "開く" : "Open"
            }
            return locale == .ja ? "始める" : "Start"
        }()

        Button {
            startTask(task)
        } label: {
            HStack(spacing: 10) {
                if task.isCompleted {
                    Image(systemName: "checkmark")
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "34d399"))
                        .frame(width: 16)
                } else {
                    Circle()
                        .stroke(Color(hex: "a78bfa"), lineWidth: 1.5)
                        .frame(width: 14, height: 14)
                        .frame(width: 16)
                }
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(title)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                        Text(typeLabel)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    if let targetRankBadge {
                        Text(targetRankBadge)
                            .font(.caption2.bold())
                            .foregroundStyle(Color(hex: "fde68a"))
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(Color.orange.opacity(0.18))
                            .clipShape(Capsule())
                            .overlay(
                                Capsule()
                                    .stroke(Color.orange.opacity(0.45), lineWidth: 1)
                            )
                    }
                    if !task.isCompleted && !desc.isEmpty {
                        Text(desc)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }
                }
                Spacer(minLength: 6)
                if !selectedDayLocked {
                    HStack(spacing: 2) {
                        Text(actionLabel)
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    }
                    .font(.caption.bold())
                    .foregroundStyle(task.isCompleted ? Color.secondary : Color(hex: "c4b5fd"))
                }
            }
            .padding(.vertical, 10)
            .padding(.horizontal, 12)
            .background(Color.white.opacity(task.isCompleted ? 0.04 : 0.07))
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(Color.white.opacity(task.isCompleted ? 0.08 : 0.16), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .disabled(selectedDayLocked)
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
                    CoachingPlanLayout.practiceNotePlaceholder(locale: locale),
                    text: Binding(
                        get: { reportDrafts[task.id] ?? "" },
                        set: { reportDrafts[task.id] = $0 }
                    ),
                    axis: .vertical
                )
                .lineLimit(3...5)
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

    private func selectDay(_ dayId: UUID) {
        guard canSelectDay(dayId: dayId) else { return }
        selectedDayId = dayId
        Task { await reloadTasks() }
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

    private static let headingGregorianUTC: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return cal
    }()

    private func formatHeadingDate(_ iso: String) -> String {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3 else { return iso }
        var comps = DateComponents()
        comps.calendar = Self.headingGregorianUTC
        comps.timeZone = Self.headingGregorianUTC.timeZone
        comps.year = parts[0]
        comps.month = parts[1]
        comps.day = parts[2]
        guard let date = Self.headingGregorianUTC.date(from: comps) else {
            return iso
        }
        let formatter = DateFormatter()
        formatter.calendar = Self.headingGregorianUTC
        formatter.timeZone = Self.headingGregorianUTC.timeZone
        if locale == .en {
            formatter.locale = Locale(identifier: "en_US")
            formatter.setLocalizedDateFormatFromTemplate("MMMdEEE")
            return formatter.string(from: date)
        }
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

    @MainActor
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

    @MainActor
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
            if selectedDayId == nil || !allDays.contains(where: { $0.id == selectedDayId }) {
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

    @MainActor
    private func reloadTasks() async {
        guard let userId = appState.profile?.id, let dayId = selectedDayId else {
            tasks = []
            return
        }
        tasks = (try? await SupabaseService.shared.fetchCoachingDayTasks(dayId: dayId, userId: userId)) ?? []
    }

    @MainActor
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
