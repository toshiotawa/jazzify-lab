import SwiftUI

struct CoachingBlockScheduleView: View {
    let cycles: [CoachingCycleRow]
    let allDays: [CoachingDayRow]
    let userTodayIso: String
    @Binding var expandedCycleIds: Set<UUID>
    let selectedDayId: UUID?
    let currentLessonDayId: UUID?
    let locale: AppLocale
    let onSelectDay: (UUID) -> Void

    private var orderedCycles: [CoachingCycleRow] {
        cycles.sorted { $0.cycleNumber > $1.cycleNumber }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(orderedCycles) { cycle in
                blockCard(cycle: cycle)
            }
        }
    }

    @ViewBuilder
    private func blockCard(cycle: CoachingCycleRow) -> some View {
        let rows = allDays.filter { $0.cycleId == cycle.id }
        let progress = rows.map {
            CoachingDayProgressInput(
                id: $0.id,
                dayNumber: $0.dayNumber,
                scheduledDate: $0.scheduledDate,
                isCompleted: $0.isCompleted,
                completionStatus: $0.completionStatus,
                clearSource: $0.clearSource
            )
        }
        let slots = CoachingPlanLayout.buildBlockDaySlots(
            startDate: cycle.startDate,
            days: progress,
            userTodayIso: userTodayIso
        )
        let stepProgress = CoachingPlanLayout.blockStepProgress(days: progress, userTodayIso: userTodayIso)
        let isOpen = expandedCycleIds.contains(cycle.id)
        let goal = locale != .ja && !cycle.goalSummaryEn.isEmpty
            ? cycle.goalSummaryEn
            : cycle.goalSummary

        VStack(alignment: .leading, spacing: 0) {
            Button {
                if isOpen {
                    expandedCycleIds.remove(cycle.id)
                } else {
                    expandedCycleIds.insert(cycle.id)
                }
            } label: {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(blockLabel(cycle.cycleNumber))
                                .font(.subheadline.bold())
                            if let badge = statusBadge(cycle.status) {
                                Text(badge)
                                    .font(.caption2.bold())
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 2)
                                    .background(Color(hex: "7c3aed").opacity(0.35))
                                    .foregroundStyle(Color(hex: "ddd6fe"))
                                    .clipShape(Capsule())
                            }
                        }
                        Text(CoachingPlanLayout.blockStepProgressLabel(stepProgress, locale: locale))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text(goal)
                            .font(.caption)
                            .foregroundStyle(isOpen ? Color.secondary : Color.secondary.opacity(0.9))
                            .lineLimit(isOpen ? nil : 2)
                            .padding(.top, 4)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: isOpen ? "chevron.up" : "chevron.down")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.top, 2)
                }
                .padding(12)
            }
            .buttonStyle(.plain)

            if isOpen {
                Divider().overlay(Color.white.opacity(0.08))
                dayGrid(slots: slots, currentLessonDayId: currentLessonDayId)
                    .padding(12)
            }
        }
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private func dayGrid(slots: [CoachingBlockDaySlot], currentLessonDayId: UUID?) -> some View {
        let note = CoachingPlanLayout.unpublishedNote(slots: slots, userTodayIso: userTodayIso)
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(L10n.t("schedule.pickStep", locale: locale, namespace: "coaching"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(L10n.t("schedule.totalSteps", locale: locale, namespace: "coaching"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 7), spacing: 6) {
                ForEach(slots, id: \.dayNumber) { slot in
                    dayCell(slot: slot, currentLessonDayId: currentLessonDayId)
                }
            }
            if let note {
                HStack(spacing: 6) {
                    Image(systemName: note.isAwaitingPlan ? "clock" : "lock.fill")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    Text(CoachingPlanLayout.unpublishedNoteText(note, locale: locale))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            HStack(spacing: 12) {
                HStack(spacing: 4) {
                    Text("○")
                        .font(.caption2.bold())
                        .foregroundStyle(Color(hex: "34d399"))
                    Text(L10n.t("schedule.cleared", locale: locale, namespace: "coaching"))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                HStack(spacing: 4) {
                    Text("△")
                        .font(.caption2.bold())
                        .foregroundStyle(Color(hex: "fcd34d"))
                    Text(L10n.t("schedule.partial", locale: locale, namespace: "coaching"))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    @ViewBuilder
    private func dayCell(slot: CoachingBlockDaySlot, currentLessonDayId: UUID?) -> some View {
        let isCurrentLesson = slot.dayId != nil && slot.dayId == currentLessonDayId && slot.slotState == .available
        let canSelect = slot.dayId != nil
            && (slot.slotState == .available || slot.slotState == .completed || slot.dayId == currentLessonDayId)
        let isSelected = slot.dayId != nil && slot.dayId == selectedDayId
        let isFullCleared = slot.slotState == .completed && slot.completionStatus == .full
        let isPartialCleared = slot.slotState == .completed && slot.completionStatus == .partial
        Button {
            guard let id = slot.dayId else { return }
            onSelectDay(id)
        } label: {
            VStack(spacing: 2) {
                Text("\(slot.dayNumber)")
                    .font(.subheadline.bold())
                    .foregroundStyle(
                        isSelected
                            ? .white
                            : (isFullCleared
                                ? Color(hex: "a7f3d0")
                                : (isPartialCleared ? Color(hex: "fde68a") : .primary))
                    )
                if isFullCleared {
                    Text("○")
                        .font(.jazzifySystem(size: 10, weight: .heavy))
                        .foregroundStyle(Color(hex: "34d399"))
                } else if isPartialCleared {
                    Text("△")
                        .font(.jazzifySystem(size: 10, weight: .heavy))
                        .foregroundStyle(Color(hex: "fcd34d"))
                }
                if isCurrentLesson {
                    Text(L10n.t("schedule.now", locale: locale, namespace: "coaching"))
                        .font(.jazzifySystem(size: 8, weight: .semibold))
                        .foregroundStyle(isSelected ? Color(hex: "ddd6fe") : Color(hex: "c4b5fd"))
                }
            }
            .frame(maxWidth: .infinity, minHeight: 46)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(isSelected ? Color(hex: "5b21b6").opacity(0.45) : Color.white.opacity(0.04))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(
                        isSelected
                            ? Color(hex: "a78bfa")
                            : (isFullCleared
                                ? Color(hex: "34d399").opacity(0.35)
                                : (isPartialCleared ? Color(hex: "fcd34d").opacity(0.4) : Color.white.opacity(0.15))),
                        lineWidth: isSelected ? 1.5 : 1
                    )
            )
            .opacity(canSelect ? 1 : 0.45)
        }
        .buttonStyle(.plain)
        .disabled(!canSelect)
        .accessibilityLabel("STEP \(slot.dayNumber)")
    }

    private func blockLabel(_ number: Int) -> String {
        L10n.t("schedule.blockNumber", locale: locale, namespace: "coaching", params: ["number": "\(number)"])
    }

    private func statusBadge(_ status: String) -> String? {
        switch status {
        case "active": return L10n.t("schedule.statusActive", locale: locale, namespace: "coaching")
        case "completed": return L10n.t("schedule.statusCompleted", locale: locale, namespace: "coaching")
        default: return nil
        }
    }
}
