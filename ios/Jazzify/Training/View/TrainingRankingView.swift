import SwiftUI

struct TrainingRankingView: View {
    let categories: [TrainingCategoryWithTrainings]
    let onBack: () -> Void

    @EnvironmentObject var appState: AppState
    @State private var selectedId: UUID?
    @State private var rows: [TrainingRankingEntry] = []
    @State private var myRank: Int?
    @State private var isLoading = false

    private var locale: AppLocale { appState.locale }
    private var allTrainings: [TrainingRow] {
        categories.flatMap(\.trainings)
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Picker(L10n.t("training.title", locale: locale, namespace: "game"), selection: Binding(
                    get: { selectedId ?? allTrainings.first?.id },
                    set: { selectedId = $0 }
                )) {
                    ForEach(allTrainings) { training in
                        Text(training.localizedTitle(locale)).tag(Optional(training.id))
                    }
                }
                .pickerStyle(.menu)
                .padding(.horizontal)

                if let myRank {
                    Text(L10n.t("training.yourRank", locale: locale, namespace: "game", params: ["rank": String(myRank)]))
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.indigo.opacity(0.15))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .padding(.horizontal)
                }

                if isLoading {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    List(rows) { row in
                        HStack {
                            Text("#\(row.rankPosition)").frame(width: 36, alignment: .leading)
                            VStack(alignment: .leading) {
                                Text(row.nickname)
                                Text("Lv.\(row.playerLevel)").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text("\(row.bestScore)").fontWeight(.semibold)
                            Text(row.bestRank.rawValue).fontWeight(.bold).foregroundStyle(.yellow)
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .navigationTitle(L10n.t("training.ranking", locale: locale, namespace: "game"))
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(L10n.t("controls.back", locale: locale, namespace: "game"), action: onBack)
                }
            }
            .task(id: selectedId) { await reload() }
            .onAppear {
                if selectedId == nil {
                    selectedId = allTrainings.first?.id
                }
            }
        }
    }

    private func reload() async {
        guard let selectedId else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            async let ranking = SupabaseService.shared.fetchTrainingRanking(trainingId: selectedId)
            async let summary = SupabaseService.shared.fetchMyTrainingSummary()
            rows = try await ranking
            myRank = try await summary.first(where: { $0.trainingId == selectedId })?.rankPosition
        } catch {
            rows = []
            myRank = nil
        }
    }
}
