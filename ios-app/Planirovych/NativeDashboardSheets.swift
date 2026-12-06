import SwiftUI

/// Parse and sort only when the server task collection changes, not for each view update.
struct NativeOverviewIndex {
    let all: [RemoteTask]
    let roots: [RemoteTask]
    let dates: [String: Date]
    let byDue: [RemoteTask]
    let byUrgency: [RemoteTask]
    let byImportance: [RemoteTask]
    let activeBySphere: [String: Int]
    let doneRoots: Int
    let allByDue: [RemoteTask]

    init(_ tasks: [RemoteTask]) {
        let actual = tasks.filter(\.isActualTask)
        let rootTasks = actual.filter { $0.parentTaskId == nil }
        var parsed: [String: Date] = [:]
        for task in actual {
            if let date = NativeTaskDates.parse(task.dueDate) { parsed[task.id] = date }
        }
        func sorted(_ priority: (RemoteTask) -> Int) -> [RemoteTask] {
            rootTasks.sorted {
                let a = priority($0), b = priority($1)
                if a != b { return a > b }
                let da = parsed[$0.id] ?? .distantFuture, db = parsed[$1.id] ?? .distantFuture
                if da != db { return da < db }
                let order = $0.title.localizedStandardCompare($1.title)
                return order == .orderedSame ? $0.id < $1.id : order == .orderedAscending
            }
        }
        all = actual
        roots = rootTasks
        dates = parsed
        byDue = sorted { _ in 0 }
        byUrgency = sorted { $0.urgency ?? 3 }
        byImportance = sorted { $0.importance ?? 3 }
        activeBySphere = Dictionary(grouping: rootTasks.filter { !$0.isComplete }, by: { $0.sphereId ?? "" }).mapValues(\.count)
        doneRoots = rootTasks.filter(\.isComplete).count
        allByDue = actual.sorted {
            let first = parsed[$0.id] ?? .distantFuture, second = parsed[$1.id] ?? .distantFuture
            return first == second ? $0.id < $1.id : first < second
        }
    }
}

struct NativeCapabilitiesSheet: View {
    enum Kind { case planner, general, task, economic }
    let kind: Kind
    @Environment(\.dismiss) private var dismiss
    private var title: String {
        switch kind {
        case .planner: return "Планировыч"
        case .general, .task: return "Возможности ИИ"
        case .economic: return "Экономыч AI"
        }
    }
    private var groups: [(String, [(String, String, String)])] {
        let planning = ("Задачи и расписание", [
            ("checklist", "Задачи и подзадачи", "Создание, изменение, выполнение и организация дел."),
            ("calendar", "Сроки и события", "Расписание, дедлайны, напоминания и повторения."),
            ("chart.bar", "Привычки и прогресс", "Планирование регулярных действий и отслеживание выполнения.")
        ])
        let money = ("Финансы", [
            ("wallet.pass", "Счета и баланс", "Управление счетами, остатками и переводами."),
            ("arrow.down.left", "Доходы и расходы", "Запись операций, категорий и детализация покупок."),
            ("chart.pie", "Аналитика", "Доходы, расходы и категории за выбранный период."),
            ("creditcard", "Долги и кредиты", "Учёт задолженности, погашений и платежей.")
        ])
        let content = ("Документы и информация", [
            ("doc.text", "Документы Word и Excel", "Создание, чтение и редактирование поддерживаемых файлов."),
            ("photo", "Изображения", "Создание и редактирование по описанию."),
            ("globe", "Поиск в интернете", "Поиск актуальных сведений и подготовка материалов.")
        ])
        let communications = ("Telegram и почта", [
            ("message", "Переписки", "Сводки, подготовка ответов и разрешённые действия."),
            ("envelope", "Письма", "Работа с подключённой почтой и подготовка ответов.")
        ])
        switch kind {
        case .planner:
            return [planning, ("Рабочее пространство", [
                ("note.text", "Заметки", "Хранение и поиск идей и материалов."),
                ("sparkles", "Планик", "ИИ-чат, голосовые запросы и помощь в планировании.")
            ]), money]
        case .general: return [planning, money, communications, content,
            ("Автоматизация", [("bell", "Уведомления и чекапы", "Регулярный анализ дел и напоминания при настроенных разрешениях.")])]
        case .task: return [("Контекст задачи", [
            ("checklist", "Подзадачи", "Создание и изменение подзадач, выполнение и удаление."),
            ("calendar.badge.clock", "Сроки и параметры", "Изменение сроков, описания, важности и сектора."),
            ("list.bullet", "План работы", "Разбор задачи, приоритетов и следующих шагов."),
            ("bell", "Напоминания", "Поддерживаемые отложенные действия и напоминания.")
        ]), content, communications]
        case .economic: return [money, ("ИИ-помощник", [
            ("sparkles", "Финансовые запросы", "Записывайте операции голосом или текстом и анализируйте свои финансы.")
        ])]
        }
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    Image(systemName: kind == .economic ? "wallet.pass.fill" : "sparkles")
                        .font(.system(size: 38)).foregroundStyle(.purple)
                    Text(title).font(.largeTitle.bold())
                    Text("Ваши данные и инструменты в одном пространстве.").foregroundStyle(.secondary)
                    ForEach(groups.indices, id: \.self) { i in
                        VStack(alignment: .leading, spacing: 12) {
                            Text(groups[i].0).font(.headline)
                            ForEach(groups[i].1.indices, id: \.self) { j in
                                let item = groups[i].1[j]
                                HStack(alignment: .top, spacing: 12) {
                                    Image(systemName: item.0).foregroundStyle(.purple)
                                        .frame(width: 36, height: 36)
                                        .background(Color.purple.opacity(0.10), in: RoundedRectangle(cornerRadius: 10))
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(item.1).font(.subheadline.bold())
                                        Text(item.2).font(.footnote).foregroundStyle(.secondary)
                                    }
                                    Spacer(minLength: 0)
                                }
                            }
                        }.padding(16).background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20))
                    }
                    Text("Доступность функций зависит от подключений, тарифа и разрешений. Некоторые действия требуют подтверждения.")
                        .font(.footnote).foregroundStyle(.secondary)
                }.padding(20)
            }
            .background(Color(uiColor: .systemGroupedBackground))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Готово") { dismiss() } } }
        }
    }
}

struct NativeTaskStatisticsSheet: View {
    let tasks: [RemoteTask]
    let todayOnly: Bool
    @ObservedObject var session: NativeWorkspaceSession
    @Environment(\.dismiss) private var dismiss
    @State private var opened: RemoteTask?

    private func progress(_ title: String, _ items: [RemoteTask]) -> some View {
        let done = items.filter(\.isComplete).count
        return VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.headline)
            HStack(alignment: .firstTextBaseline) {
                Text("\(done) из \(items.count)").font(.title2.bold()).monospacedDigit()
                Spacer()
                Text(items.isEmpty ? "0%" : "\(Int(Double(done) / Double(items.count) * 100))%")
                    .font(.headline).foregroundStyle(.purple)
            }
            ProgressView(value: Double(done), total: Double(max(1, items.count))).tint(.purple)
            HStack {
                Label("Выполнено: \(done)", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                Spacer()
                Text("Осталось: \(items.count - done)").foregroundStyle(.secondary)
            }.font(.caption)
        }.padding(16).background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
    }

    private var statisticsToolbar: some ToolbarContent {
        ToolbarItem(placement: .confirmationAction) {
            Button("Готово") { dismiss() }
        }
    }

    private func rows(_ title: String, _ items: [RemoteTask]) -> some View {
        Section(title) {
            if items.isEmpty { Text("Нет задач").foregroundStyle(.secondary) }
            ForEach(items) { task in
                Button { opened = task } label: {
                    HStack {
                        Image(systemName: task.isComplete ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(task.isComplete ? Color.green : Color.purple)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(task.title).foregroundStyle(.primary)
                            Text(task.parentTaskId == nil ? "Задача" : "Подзадача")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                    }
                }.buttonStyle(.plain)
            }
        }
    }

    var body: some View {
        let calendar: Calendar = {
            var value = Calendar.current
            value.firstWeekday = 2
            return value
        }()
        let now = Date()
        let today = tasks.filter { NativeTaskDates.parse($0.dueDate).map { calendar.isDateInToday($0) } ?? false }
        let weekInterval = calendar.dateInterval(of: .weekOfYear, for: now)
        let week = tasks.filter { task in
            guard let date = NativeTaskDates.parse(task.dueDate), let weekInterval else { return false }
            return date >= weekInterval.start && date < weekInterval.end
        }
        NavigationStack {
            List {
                if todayOnly {
                    progress("Прогресс на сегодня", tasks)
                        .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                    rows("Выполнено", tasks.filter(\.isComplete))
                    rows("Осталось", tasks.filter { !$0.isComplete })
                } else {
                    Section("Основные задачи") {
                        progress("Все задачи", tasks.filter { $0.parentTaskId == nil })
                        progress("Сегодня", today.filter { $0.parentTaskId == nil })
                        progress("На этой неделе", week.filter { $0.parentTaskId == nil })
                    }.listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                    Section("Подзадачи") {
                        progress("Все подзадачи", tasks.filter { $0.parentTaskId != nil })
                        progress("Сегодня", today.filter { $0.parentTaskId != nil })
                        progress("На этой неделе", week.filter { $0.parentTaskId != nil })
                    }.listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                }
                Text("Учитываются задачи и подзадачи. Дневной и недельный прогресс рассчитан по срокам выполнения, а не по времени смены статуса.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            .navigationTitle(todayOnly ? "За сегодня" : "Все задачи")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { statisticsToolbar }
            .sheet(item: $opened) { task in NativeTaskEditorSheet(session: session, task: task) }
        }
    }
}

struct NativeWorkspaceSearchSheet: View {
    @ObservedObject var session: NativeWorkspaceSession
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focused: Bool
    @State private var query = ""
    @State private var notes: [NativeStandaloneNote] = []
    @State private var noteError = false
    @State private var noteLoading = true
    @State private var results: [Hit] = []
    @State private var searched = ""
    @State private var revision = 0
    private struct SearchKey: Hashable { let query: String; let notesCount: Int; let revision: Int }
    @State private var selectedTask: RemoteTask?
    @State private var selectedHabit: RemoteHabit?
    @State private var selectedNote: NativeStandaloneNote?

    private struct Hit: Identifiable {
        let id: String
        let group: String
        let title: String
        let preview: String
        let score: Int
        var task: RemoteTask? = nil
        var habit: RemoteHabit? = nil
        var note: NativeStandaloneNote? = nil
    }
    private let groups = ["Задачи", "Подзадачи", "Привычки", "События", "Напоминания", "Заметки", "Выполненные"]
    nonisolated private static func score(_ title: String, _ body: String, query: String) -> Int {
        let t = title.lowercased().replacingOccurrences(of: "ё", with: "е")
        let b = body.lowercased().replacingOccurrences(of: "ё", with: "е")
        let q = query.lowercased().replacingOccurrences(of: "ё", with: "е")
        let words = q.split(whereSeparator: \.isWhitespace).prefix(10)
        guard !words.isEmpty else { return 0 }
        var score = 0
        for word in words {
            if t.contains(word) { score += 35 }
            else if b.contains(word) { score += 12 }
            else { return 0 }
        }
        return score + (t == q ? 200 : t.contains(q) ? 100 : 0)
    }
    nonisolated private static func find(_ query: String, tasks: [RemoteTask], habits: [RemoteHabit], notes: [NativeStandaloneNote]) -> [Hit] {
        let parents = Dictionary(tasks.map { ($0.id, $0.title) }, uniquingKeysWith: { first, _ in first })
        var hits: [Hit] = []
        for task in tasks {
            if Task.isCancelled { return [] }
            let parent = task.parentTaskId.flatMap { parents[$0] } ?? ""
            let body = NativeRichTextParser.document(task.description ?? "").plain
            let relevance = score(task.title, parent + " " + body, query: query)
            guard relevance > 0 else { continue }
            let group = task.isActualTask ? (task.isComplete ? "Выполненные" : task.parentTaskId == nil ? "Задачи" : "Подзадачи") : (task.taskType == "REMINDER" ? "Напоминания" : "События")
            hits.append(Hit(id: "task-" + task.id, group: group, title: task.title,
                preview: String((parent.isEmpty ? body : parent + " · " + body).prefix(180)), score: relevance, task: task))
        }
        for habit in habits {
            if Task.isCancelled { return [] }
            let relevance = score(habit.name, "", query: query)
            if relevance > 0 { hits.append(Hit(id: "habit-" + habit.id, group: "Привычки", title: habit.name, preview: "", score: relevance, habit: habit)) }
        }
        for note in notes {
            if Task.isCancelled { return [] }
            let body = NativeRichTextParser.document(note.content).plain
            let title = NativeRichTextParser.document(note.title).plain
            let relevance = score(title, body, query: query)
            if relevance > 0 { hits.append(Hit(id: "note-" + note.id, group: "Заметки", title: title, preview: String(body.prefix(180)), score: relevance, note: note)) }
        }
        return hits.sorted { $0.score == $1.score ? $0.title.localizedStandardCompare($1.title) == .orderedAscending : $0.score > $1.score }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                    TextField("Задачи, привычки, события, заметки…", text: $query)
                        .focused($focused).submitLabel(.search)
                        .onSubmit { focused = false }
                    if !query.isEmpty {
                        Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                    }
                }.padding(12).background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
                    .padding(16)
                List {
                    if query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("Введите название или часть описания.").foregroundStyle(.secondary)
                    } else if searched != query {
                        ProgressView("Поиск…")
                    } else if results.isEmpty {
                        Text(noteLoading ? "Ищу также в заметках…" : "Совпадений нет").foregroundStyle(.secondary)
                    }
                    if searched == query {
                        ForEach(groups, id: \.self) { group in
                            let matches = results.filter { $0.group == group }
                            if !matches.isEmpty {
                                Section(group) {
                                    ForEach(matches) { hit in
                                        Button {
                                            focused = false
                                            selectedTask = hit.task
                                            selectedHabit = hit.habit
                                            selectedNote = hit.note
                                        } label: {
                                            VStack(alignment: .leading, spacing: 5) {
                                                Text(hit.title.isEmpty ? "Без названия" : hit.title).foregroundStyle(.primary)
                                                if !hit.preview.isEmpty { Text(hit.preview).font(.caption).lineLimit(2).foregroundStyle(.secondary) }
                                            }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                                        }.buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    }
                    if noteError { Text("Не удалось загрузить заметки. Остальные результаты доступны.").font(.caption).foregroundStyle(.secondary) }
                }.scrollDismissesKeyboard(.interactively)
            }
            .navigationTitle("Поиск")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Закрыть") { dismiss() } } }
            .task {
                focused = true
                defer { noteLoading = false }
                do { notes = try await NativeAPI().loadNotes() }
                catch { if !NativeCancellation.isExpected(error) { noteError = true } }
            }
            .onReceive(session.$tasks.dropFirst()) { _ in revision += 1 }
            .onReceive(session.$habits.dropFirst()) { _ in revision += 1 }
            .task(id: SearchKey(query: query, notesCount: notes.count, revision: revision)) { await updateSearch() }
            .sheet(item: $selectedTask) { task in NativeTaskEditorSheet(session: session, task: task) }
            .sheet(item: $selectedHabit) { habit in NativeHabitDetailSheet(session: session, habitID: habit.id) }
            .sheet(item: $selectedNote) { note in NativeNotesSheet(createOnOpen: false, initialNote: note) }
        }
    }
    private func updateSearch() async {
        let input = query
        if input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            results = []; searched = input; return
        }
        do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
        guard !Task.isCancelled, query == input else { return }
        let tasks = session.tasks, habits = session.habits, notes = self.notes
        let worker = Task.detached(priority: .userInitiated) { Self.find(input, tasks: tasks, habits: habits, notes: notes) }
        let found = await withTaskCancellationHandler(operation: { await worker.value }, onCancel: { worker.cancel() })
        guard !Task.isCancelled, query == input else { return }
        results = found; searched = input
    }
}
