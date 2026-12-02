import SwiftUI
import Charts

struct NativeEconomicMetricSheet: View {
    enum Kind: String, Identifiable {
        case balance, income, expense, category
        var id: String { rawValue }
    }
    let kind: Kind
    let snapshot: EcoSnapshot
    @Environment(\.dismiss) private var dismiss
    @State private var report: EcoReport?
    @State private var items: [EcoOperation] = []
    @State private var cursor: String?
    @State private var hasMore = true
    @State private var loading = false
    @State private var errorText: String?
    private let accent = Color(red: 0.88, green: 0.61, blue: 0.27)
    private var title: String {
        switch kind {
        case .balance: return "Общий баланс"
        case .income: return "Доходы за месяц"
        case .expense: return "Расходы за месяц"
        case .category: return snapshot.totals.topExpenseCategory ?? "Главная категория"
        }
    }
    private var amount: String {
        switch kind {
        case .balance: return snapshot.totals.balanceMinor
        case .income: return report?.income.totalMinor ?? snapshot.totals.monthIncomeMinor
        case .expense: return report?.expense.totalMinor ?? snapshot.totals.monthExpenseMinor
        case .category: return snapshot.totals.topExpenseCategoryMinor ?? "0"
        }
    }
    private var group: EcoReportGroup? { kind == .income ? report?.income : report?.expense }
    private var utcMonth: DateInterval? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar.dateInterval(of: .month, for: Date())
    }

    var body: some View {
        NavigationStack {
            List {
                VStack(alignment: .leading, spacing: 8) {
                    Text(title).font(.headline).foregroundStyle(.secondary)
                    Text(EcoMoney.formatted(amount)).font(.largeTitle.bold()).monospacedDigit()
                        .foregroundStyle(kind == .income ? Color.green : kind == .expense ? Color.orange : Color.primary)
                    if kind != .balance { Text("Текущий календарный месяц (UTC)").font(.caption).foregroundStyle(.secondary) }
                }.padding(.vertical, 8)
                switch kind {
                case .balance:
                    Section("Счета, входящие в общий баланс") {
                        ForEach(snapshot.accounts.filter { $0.accountType != "CREDIT_CARD" }) { account in
                            HStack {
                                Label(account.name, systemImage: "wallet.pass")
                                Spacer()
                                Text(EcoMoney.formatted(account.balanceMinor)).monospacedDigit()
                            }
                        }
                    }
                    if snapshot.accounts.contains(where: { $0.accountType == "CREDIT_CARD" }) {
                        Section("Кредитные карты не входят в баланс собственных средств") {
                            ForEach(snapshot.accounts.filter { $0.accountType == "CREDIT_CARD" }) { account in
                                HStack { Text(account.name); Spacer(); Text(EcoMoney.formatted(account.balanceMinor)) }
                            }
                        }
                    }
                case .income, .expense:
                    if let group {
                        Section("График по категориям") {
                            if group.categories.isEmpty { Text("За месяц нет операций").foregroundStyle(.secondary) }
                            else {
                                Chart(group.categories) { category in
                                    BarMark(
                                        x: .value("Сумма", NSDecimalNumber(decimal: EcoMoney.decimal(category.amountMinor)).doubleValue / 100),
                                        y: .value("Категория", category.name)
                                    ).foregroundStyle(kind == .income ? Color.green.gradient : Color.orange.gradient)
                                }
                                .frame(height: CGFloat(max(140, min(600, group.categories.count * 30 + 40))))
                            }
                        }
                        Section("Разбивка по категориям") {
                            ForEach(group.categories) { category in
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack {
                                        Text(category.name)
                                        Spacer()
                                        Text(EcoMoney.formatted(category.amountMinor)).monospacedDigit()
                                    }.font(.subheadline)
                                    let total = NSDecimalNumber(decimal: EcoMoney.decimal(group.totalMinor)).doubleValue
                                    let value = NSDecimalNumber(decimal: EcoMoney.decimal(category.amountMinor)).doubleValue
                                    ProgressView(value: max(0, min(1, total > 0 ? value / total : 0)))
                                        .tint(kind == .income ? .green : .orange)
                                }.padding(.vertical, 4)
                            }
                        }
                    }
                case .category:
                    Section("Операции категории за месяц") {
                        ForEach(items) { op in
                            VStack(alignment: .leading, spacing: 5) {
                                HStack {
                                    Text(op.title).font(.subheadline.weight(.semibold))
                                    Spacer()
                                    Text(EcoMoney.formatted(op.amountMinor)).monospacedDigit().foregroundStyle(.orange)
                                }
                                Text(NativeTaskDates.label(op.occurredAt)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        if !loading && items.isEmpty && !hasMore && errorText == nil {
                            Text("Нет операций").foregroundStyle(.secondary)
                        }
                        if hasMore && !loading && snapshot.totals.topExpenseCategory != nil {
                            Button("Показать ещё") { Task { await loadCategory() } }
                        }
                    }
                }
                if loading { ProgressView("Загрузка…") }
                if let errorText {
                    Section {
                        Text(errorText).font(.footnote).foregroundStyle(.orange)
                        Button("Повторить") { Task { await load() } }
                    }
                }
            }
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Готово") { dismiss() } } }
            .task { await load() }
        }
    }

    private func load() async {
        if kind == .category { await loadCategory(); return }
        guard kind != .balance, !loading else { return }
        loading = true; defer { loading = false }
        do { report = try await NativeAPI().economicReport(period: "month"); errorText = nil }
        catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
    private func loadCategory() async {
        guard !loading, hasMore, let category = snapshot.totals.topExpenseCategory, let interval = utcMonth else { hasMore = false; return }
        loading = true; defer { loading = false }
        do {
            // Existing endpoint is cursor-paginated. Stop at the previous month;
            // the report excludes balance adjustments and normalises empty categories.
            let api = NativeAPI()
            var requests = 0
            let previousCount = items.count
            repeat {
                let page = try await api.economicOperations(kind: "EXPENSE", category: category == "Без категории" ? nil : category, cursor: cursor)
                guard !Task.isCancelled else { return }
                let filtered = page.operations.filter { op in
                    guard op.isAdjustment != true, let date = NativeTaskDates.parse(op.occurredAt) else { return false }
                    let name = (op.category ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                    return (name.isEmpty ? "Без категории" : name) == category && date >= interval.start && date < interval.end
                }
                let existing = Set(items.map(\.id))
                items.append(contentsOf: filtered.filter { !existing.contains($0.id) })
                let reachedPreviousMonth = page.operations.contains { op in
                    NativeTaskDates.parse(op.occurredAt).map { $0 < interval.start } ?? false
                }
                let next = page.nextCursor
                hasMore = !reachedPreviousMonth && next != nil && next != cursor
                cursor = next
                requests += 1
            } while hasMore && items.count == previousCount && requests < 5
            errorText = nil
        } catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
