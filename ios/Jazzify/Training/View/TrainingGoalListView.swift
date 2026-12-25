import SwiftUI

/// 目標セット一覧（現在の目標を先頭に表示し、他の目標へ切り替え）
struct TrainingGoalListView: View {
    let goalSets: [TrainingGoalSet]
    let activeGoalSetId: UUID?
    let summaryById: [UUID: TrainingScoreSummary]
    let locale: AppLocale
    let onBack: () -> Void
    let onSelectGoal: (UUID) -> Void

    private var orderedSets: [TrainingGoalSet] {
        guard let active = TrainingGoalProgress.resolveActiveGoalSet(goalSets: goalSets, selectedGoalSetId: activeGoalSetId) else {
            return goalSets
        }
        return [active] + goalSets.filter { $0.id != active.id }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Button("← \(L10n.t("controls.back", locale: locale, namespace: "game"))", action: onBack)
                    .font(.subheadline)
                    .padding(.horizontal)

                Text(L10n.t("training.goalSets", locale: locale, namespace: "game"))
                    .font(.title2.bold())
                    .padding(.horizontal)

                let sets = orderedSets
                ForEach(Array(sets.enumerated()), id: \.element.id) { index, goalSet in
                    goalRow(goalSet, isActive: index == 0)
                }
            }
            .padding(.vertical)
        }
    }

    private func goalRow(_ goalSet: TrainingGoalSet, isActive: Bool) -> some View {
        let progress = TrainingGoalProgress.compute(goalSet: goalSet, summaryByTrainingId: summaryById)
        let stageNumber = TrainingGoalProgress.stageNumber(goalSets: goalSets, goalSetId: goalSet.id)
        return TrainingGoalArtCardView(stageNumber: stageNumber, minHeight: 120) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    if isActive {
                        Text(L10n.t("training.currentGoal", locale: locale, namespace: "game"))
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(Color(hex: "c7d2fe"))
                    }
                    Text(goalSet.localizedTitle(locale))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                    Text("\(progress.percent)%  (\(progress.cleared)/\(progress.total))")
                        .font(.caption)
                        .foregroundStyle(Color(hex: "e0e7ff"))
                        .monospacedDigit()
                }
                Spacer()
                if !isActive {
                    Button(L10n.t("training.switch", locale: locale, namespace: "game")) {
                        onSelectGoal(goalSet.id)
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
        }
        .padding(.horizontal)
    }
}
