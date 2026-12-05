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
                isCompleted: $0.isCompleted
            )
        }
        let slots = CoachingPlanLayout.buildBlockDaySlots(
            startDate: cycle.startDate,
            days: progress,
            userTodayIso: userTodayIso
        )
        let isOpen = expandedCycleIds.contains(cycle.id)
        let goal = locale == .en && !cycle.goalSummaryEn.isEmpty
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
                        Text(dateRange(
                            start: slots.first?.scheduledDate ?? cycle.startDate,
                            end: slots.last?.scheduledDate ?? cycle.endDate
                        ))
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
                Text(locale == .ja ? "日を選ぶ" : "Pick a day")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(locale == .ja ? "全14日" : "14 days")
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
                    Text(unpublishedText(note))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            HStack(spacing: 4) {
                Image(systemName: "checkmark")
                    .font(.caption2)
                    .foregroundStyle(Color(hex: "34d399"))
                Text(locale == .ja ? "完了" : "Completed")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func dayCell(slot: CoachingBlockDaySlot, currentLessonDayId: UUID?) -> some View {
        let isCurrentLesson = slot.dayId != nil && slot.dayId == currentLessonDayId
        let canSelect = slot.dayId != nil
            && (slot.slotState == .available || slot.slotState == .completed || isCurrentLesson)
        let isSelected = slot.dayId != nil && slot.dayId == selectedDayId
        Button {
            guard let id = slot.dayId else { return }
            onSelectDay(id)
        } label: {
            VStack(spacing: 2) {
                Text("\(slot.dayNumber)")
                    .font(.subheadline.bold())
                if slot.slotState == .completed {
                    Image(systemName: "checkmark")
                        .font(.system(size: 8, weight: .bold))
                        .foregroundStyle(Color(hex: "34d399"))
                }
                if isCurrentLesson {
                    Text(locale == .ja ? "今日" : "Today")
                        .font(.system(size: 8, weight: .semibold))
                        .foregroundStyle(isSelected ? Color(hex: "ddd6fe") : Color(hex: "c4b5fd"))
                }
            }
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(isSelected ? Color(hex: "5b21b6").opacity(0.45) : Color.white.opacity(0.04))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(
                        isSelected ? Color(hex: "a78bfa") : Color.white.opacity(0.15),
                        lineWidth: isSelected ? 1.5 : 1
                    )
            )
            .opacity(canSelect ? 1 : 0.45)
        }
        .buttonStyle(.plain)
        .disabled(!canSelect)
    }

    private func blockLabel(_ number: Int) -> String {
        locale == .ja ? "第\(number)ブロック" : "Block \(number)"
    }

    private func dateRange(start: String, end: String) -> String {
        "\(shortMd(start)) – \(shortMd(end))"
    }

    private func shortMd(_ iso: String) -> String {
        let parts = iso.split(separator: "-")
        guard parts.count >= 3,
              let month = Int(parts[1]),
              let day = Int(parts[2]) else { return iso }
        return "\(month)/\(day)"
    }

    private func statusBadge(_ status: String) -> String? {
        switch status {
        case "active": return locale == .ja ? "進行中" : "In progress"
        case "completed": return locale == .ja ? "完了" : "Completed"
        default: return nil
        }
    }

    private func unpublishedText(_ note: CoachingUnpublishedNote) -> String {
        if note.isAwaitingPlan {
            if locale == .ja {
                return "\(note.fromDayNumber)日目以降のプランは準備中です"
            }
            return "Day \(note.fromDayNumber) and later are being prepared"
        }
        let md = shortMd(note.nextReleaseDate)
        if locale == .ja {
            return "\(note.fromDayNumber)日目以降は未公開（次回 \(md)）"
        }
        return "Day \(note.fromDayNumber) and later unlock on \(md)"
    }
}