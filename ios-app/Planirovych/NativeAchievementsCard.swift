import SwiftUI

struct NativeAchievementItem: Decodable, Identifiable {
    let key: String
    let title: String
    let target: Int
    let value: Int
    var id: String { key }
}
struct NativeAchievementProgress: Decodable {
    let level: Int
    let tasks: Int
    let subtasks: Int
    let habitStreak: Int
    let items: [NativeAchievementItem]
    let finished: Bool
}

struct NativeAchievementsCard: View {
    let progress: NativeAchievementProgress?
    let refresh: () async -> Void
    @State private var expanded = false
    private let accent = Color(red: 0.54, green: 0.49, blue: 0.97)
    private var level: String {
        guard let progress else { return "Загрузка…" }
        return progress.finished ? "Все уровни выполнены" : "Уровень \(progress.level)"
    }
    var body: some View {
        Button { expanded = true } label: {
            VStack(alignment: .leading, spacing: 13) {
                HStack {
                    Label("Достижения", systemImage: "sparkles").font(.headline)
                    Spacer()
                    Text(level).font(.caption).foregroundStyle(accent)
                    Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(accent)
                }
                bars
            }
            .padding(18)
            .foregroundStyle(.primary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22))
        }.buttonStyle(.plain)
        .sheet(isPresented: $expanded) {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        Text(level).font(.title2.bold())
                        bars
                        Text("После выполнения трёх достижений открывается следующий уровень. Рейтинг за каждое достижение начисляется один раз.")
                            .font(.subheadline).foregroundStyle(.secondary)
                        Button("Обновить") { Task { await refresh() } }
                    }.padding(24)
                }
                .navigationTitle("Достижения")
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Закрыть") { expanded = false } } }
            }.presentationDetents([.large])
        }
    }
    private var bars: some View {
        VStack(spacing: 10) {
            if let progress {
                ForEach(progress.items) { item in
                    let target = max(1, item.target)
                    let count = max(0, min(item.value, target))
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(item.title).font(.caption)
                            Spacer()
                            Text("\(count) / \(target)").font(.caption.monospacedDigit().weight(.semibold))
                                .foregroundStyle(count == target ? Color.green : accent)
                        }
                        ProgressView(value: Double(count), total: Double(target))
                            .tint(count == target ? .green : accent)
                    }
                }
            } else {
                Text("Прогресс пока недоступен").font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}
