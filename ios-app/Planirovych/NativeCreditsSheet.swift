import SwiftUI

struct NativeCreditsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var session: NativeWorkspaceSession
    @State private var balance: CreditBalance?
    @State private var statistics: CreditUsageStatistics?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var selectedTab = 0
    @State private var usagePeriod = "month"
    @State private var limitHelpOpen = false

    private var accent: Color { Color(red: 0.53, green: 0.39, blue: 0.89) }
    private var currentCredits: Double {
        if let balance { return Double(balance.aiCreditsMilli) / 1000 }
        return Double(session.account?.aiCredits ?? 0)
    }
    private var number: FloatingPointFormatStyle<Double> {
        .number.precision(.fractionLength(0...2))
            .locale(Locale(identifier: "ru_RU"))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 17) {
                    VStack(spacing: 10) {
                        Image(systemName: "circle.hexagongrid.fill")
                            .font(.system(size: 31))
                            .foregroundStyle(accent)
                        Text(session.account?.subscriptionLimit?.planName ?? "Баланс ИИ-кредитов")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Text(session.account?.subscriptionLimit.map { $0.weekly.map { "\($0.percent)%" } ?? "…" } ?? currentCredits.formatted(number))
                            .font(.system(size: 41, weight: .bold, design: .rounded))
                            .monospacedDigit()
                        Text(session.account?.subscriptionLimit == nil ? "Доступно кредитов" : "Осталось недельного лимита")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        if let limit = session.account?.subscriptionLimit {
                            limitBar("Недельный лимит", window: limit.weekly)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 23)
                    .background(Color(uiColor: .secondarySystemGroupedBackground),
                                in: RoundedRectangle(cornerRadius: 23))

                    Picker("Раздел", selection: $selectedTab) {
                        Text("Обзор").tag(0)
                        Text("Статистика").tag(1)
                    }
                    .pickerStyle(.segmented)

                    if let stats = statistics {
                        if selectedTab == 0 {
                            HStack(spacing: 10) {
                                metric("Сегодня", stats.todayCreditsMilli)
                                metric("За неделю", stats.weekCreditsMilli)
                            }
                            HStack(spacing: 10) {
                                metric("За месяц", stats.monthCreditsMilli)
                                metric("В среднем за день", stats.averageDailyCreditsMilli)
                            }
                        } else {
                            Picker("Период", selection: $usagePeriod) {
                                Text("День").tag("day")
                                Text("Неделя").tag("week")
                                Text("Месяц").tag("month")
                            }.pickerStyle(.segmented)
                            breakdown("По функциям", stats.breakdowns?[usagePeriod]?.byFeature ?? (usagePeriod == "month" ? stats.byFeature : []))
                            breakdown("По моделям", stats.breakdowns?[usagePeriod]?.byModel ?? (usagePeriod == "month" ? stats.byModel : []))
                        }
                    } else if isLoading {
                        ProgressView("Загружаем статистику…").padding()
                    }
                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle")
                            .font(.footnote).foregroundStyle(.orange)
                    }
                }
                .padding(18)
            }
            .background(Color(uiColor: .systemGroupedBackground))
            .navigationTitle(session.account?.subscriptionLimit == nil ? "ИИ-кредиты" : "Лимит ИИ")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button { Task { await load() } } label: { Image(systemName: "arrow.clockwise") }
                        .disabled(isLoading)
                        .accessibilityLabel("Обновить кредиты")
                }
            }
        }
        .task { await load() }
        .alert("Недельный лимит", isPresented: $limitHelpOpen) { Button("Понятно", role: .cancel) {} } message: { Text("Когда лимит закончится, ИИ продолжит работать в экономичном режиме: ответы станут компактнее, а поиск в интернете и создание изображений будут недоступны. Для обычного режима пополните баланс или дождитесь обновления лимита. Если общий баланс исчерпан, пополните его для продолжения работы.") }
    }

    private func limitBar(_ title: String, window: SubscriptionWindow?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let window {
                let percent = window.percent
                let color: Color = percent >= 70 ? .green : percent >= 30 ? .orange : .red
                HStack(spacing: 6) {
                    Text("\(title) · осталось \(percent)%").font(.caption.weight(.semibold))
                    Button { limitHelpOpen = true } label: { Image(systemName: "questionmark.circle").foregroundStyle(.secondary) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Что будет, когда закончится лимит?")
                }
                GeometryReader { geometry in
                    ZStack(alignment: .leading) {
                        Capsule().fill(color.opacity(0.15))
                        Capsule().fill(color).frame(width: geometry.size.width * CGFloat(percent) / 100)
                    }
                }.frame(height: 7)
                if let used = window.usedMilli, let cap = window.capMilli {
                    Text("Списано: \((Double(used) / 1000).formatted(number)) из \((Double(cap) / 1000).formatted(number)) кредитов")
                        .font(.caption2).foregroundStyle(.secondary)
                }
                Text("Обновление: " + resetLabel(window.resetsAt))
                    .font(.caption2).foregroundStyle(.secondary)
            } else {
                Text("\(title) · данные пока недоступны")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 24)
    }

    private func resetLabel(_ raw: String) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = formatter.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
        return date?.formatted(date: .abbreviated, time: .shortened) ?? String(raw.prefix(10))
    }

    private func usageLabel(_ value: Int) -> String {
        return (Double(value) / 1000).formatted(number) + " кр."
    }

    private func metric(_ title: String, _ value: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(usageLabel(value))
                .font(.title2.bold())
                .monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(uiColor: .secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: 17))
    }

    private func breakdown(_ title: String, _ items: [CreditUsageItem]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(.headline)
            if items.isEmpty {
                Text("Расходов пока нет").font(.footnote).foregroundStyle(.secondary)
            } else {
                ForEach(items) { item in
                    HStack {
                        Text(item.label).font(.subheadline).lineLimit(2)
                        Spacer(minLength: 8)
                        Text(usageLabel(item.creditsMilli))
                            .font(.subheadline.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color(uiColor: .secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: 17))
    }

    private func load() async {
        guard !isLoading else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let api = NativeAPI()
            await session.refreshAiBalance()
            async let wallet = api.creditBalance()
            async let usage = api.creditStatistics()
            balance = try await wallet
            statistics = try await usage
            errorMessage = nil
        } catch {
            if !NativeCancellation.isExpected(error) { errorMessage = error.localizedDescription }
        }
    }
}
