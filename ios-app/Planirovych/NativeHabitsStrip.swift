import SwiftUI

extension Color {
    init(habitHex value: String) {
        let hex = value.trimmingCharacters(in: CharacterSet(charactersIn: "# "))
        if hex.count == 6, let rgb = UInt64(hex, radix: 16) {
            self = Color(red: Double((rgb >> 16) & 255) / 255,
                         green: Double((rgb >> 8) & 255) / 255,
                         blue: Double(rgb & 255) / 255)
        } else { self = .green }
    }
}

enum HabitCalendar {
    static var todayKey: String { dateKey(Date()) }

    static func dateKey(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    static func createdDate(_ habit: RemoteHabit) -> Date {
        NativeTaskDates.parse(habit.createdAt) ?? Date()
    }

    static func scheduled(_ habit: RemoteHabit, on date: Date) -> Bool {
        if habit.isArchived == true || habit.isAutoCompleted == true { return false }
        if let endDate = habit.endDate, dateKey(date) > String(endDate.prefix(10)) { return false }
        let calendar = Calendar.current
        let day = calendar.startOfDay(for: date)
        let created = calendar.startOfDay(for: createdDate(habit))
        if day < created { return false }
        switch habit.recurrenceType {
        case "WEEKDAYS":
            return habit.weekdays.contains(calendar.component(.weekday, from: date) - 1)
        case "INTERVAL":
            let days = calendar.dateComponents([.day], from: created, to: day).day ?? -1
            return days >= 0 && days % max(1, habit.intervalDays ?? 2) == 0
        default: return true
        }
    }

    static func nextWeekday(_ habit: RemoteHabit, after now: Date) -> String? {
        guard habit.isArchived != true, habit.isAutoCompleted != true else { return nil }
        let calendar = Calendar.current
        guard let tomorrow = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) else { return nil }
        let created = calendar.startOfDay(for: createdDate(habit))
        let first = max(tomorrow, created)
        let candidate: Date?
        if habit.recurrenceType == "INTERVAL" {
            let interval = max(1, habit.intervalDays ?? 2)
            let elapsed = max(0, calendar.dateComponents([.day], from: created, to: first).day ?? 0)
            let offset = (interval - elapsed % interval) % interval
            candidate = calendar.date(byAdding: .day, value: offset, to: first)
        } else {
            candidate = (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: first) }
                .first { scheduled(habit, on: $0) }
        }
        guard let candidate, scheduled(habit, on: candidate) else { return nil }
        return ["вс", "пн", "вт", "ср", "чт", "пт", "сб"][calendar.component(.weekday, from: candidate) - 1]
    }

    static func scheduleLabel(_ habit: RemoteHabit) -> String {
        switch habit.recurrenceType {
        case "WEEKDAYS":
            let names = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]
            return habit.weekdays.filter { (0...6).contains($0) }.map { names[$0] }.joined(separator: ", ")
        case "INTERVAL": return "Раз в \(habit.intervalDays ?? 2) дн."
        default: return "Ежедневно"
        }
    }
}

struct NativeHabitsStrip: View {
    @Environment(\.colorScheme) private var colorScheme
    @ObservedObject var session: NativeWorkspaceSession
    @State private var showingCreate = false
    @State private var selectedHabit: RemoteHabit?

    private var card: Color {
        colorScheme == .dark ? Color(red: 0.14, green: 0.15, blue: 0.22) : .white
    }
    var body: some View {
        let now = Date()
        let todayKey = HabitCalendar.dateKey(now)
        let grouped = Dictionary(grouping: session.habits) { HabitCalendar.scheduled($0, on: now) }
        let today = grouped[true] ?? []
        let later = grouped[false] ?? []
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Label("Привычки", systemImage: "circle.hexagongrid.fill")
                    .font(.headline)
                Spacer()
                Text("\(today.filter { $0.amount(on: todayKey) >= $0.targetCount }.count)/\(today.count)")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                Button { showingCreate = true } label: {
                    Image(systemName: "plus.circle.fill")
                        .font(.system(size: 22))
                        .foregroundStyle(Color.green)
                }
                .accessibilityLabel("Создать привычку")
            }

            if session.habits.isEmpty {
                Text("Создай первую привычку. Она появится здесь и на других устройствах.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(.vertical, 10)
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(alignment: .top, spacing: 16) {
                        ForEach(today) { habit in item(habit, scheduledToday: true, todayKey: todayKey, now: now) }
                        if !today.isEmpty && !later.isEmpty {
                            RoundedRectangle(cornerRadius: 1)
                                .fill(Color.secondary.opacity(0.23))
                                .frame(width: 1, height: 79)
                        }
                        ForEach(later) { habit in item(habit, scheduledToday: false, todayKey: todayKey, now: now) }
                    }
                    .padding(.vertical, 5)
                }
                .scrollIndicators(.hidden)
            }
        }
        .padding(18)
        .background(card, in: RoundedRectangle(cornerRadius: 24))
        .sheet(isPresented: $showingCreate) {
            NativeHabitEditor(session: session, habit: nil)
                .presentationDetents([.medium, .large])
        }
        .sheet(item: $selectedHabit) { habit in
            NativeHabitDetailSheet(session: session, habitID: habit.id)
                .presentationDetents([.large])
        }
    }

    private func item(_ habit: RemoteHabit, scheduledToday: Bool, todayKey: String, now: Date) -> some View {
        NativeHabitStripItem(habit: habit, scheduledToday: scheduledToday,
            todayKey: todayKey, nextWeekday: scheduledToday ? nil : HabitCalendar.nextWeekday(habit, after: now),
            card: card, isWorking: session.isWorking,
            onOpen: { selectedHabit = habit },
            onComplete: { Task { await session.changeHabitAmount(habit, dateKey: todayKey, increment: true, amount: 1) } })
    }
}

private struct NativeHabitStripItem: View {
    let habit: RemoteHabit
    let scheduledToday: Bool
    let todayKey: String
    let nextWeekday: String?
    let card: Color
    let isWorking: Bool
    let onOpen: () -> Void
    let onComplete: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pressing = false

    private var amount: Int { habit.amount(on: todayKey) }
    private var completed: Bool { amount >= habit.targetCount }
    private var canComplete: Bool { scheduledToday && !completed && !isWorking }
    private var fraction: Double { max(0, min(1, Double(amount) / Double(max(1, habit.targetCount)))) }

    var body: some View {
        let tint = Color(habitHex: habit.color)
        VStack(spacing: 7) {
            ZStack {
                Circle().fill(tint.opacity(pressing ? 0.16 : 0.03))
                Circle().stroke(tint.opacity(0.18), lineWidth: 5)
                Circle()
                    .trim(from: 0, to: fraction)
                    .stroke(tint, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.40), value: fraction)
                Text(habit.icon).font(.system(size: 24))
                    .saturation(completed ? 0 : 1)
            }
            .frame(width: 60, height: 60)
            .padding(3)
            .scaleEffect(pressing && !reduceMotion ? 0.90 : 1)
            .animation(reduceMotion ? nil : .spring(response: 0.28, dampingFraction: 0.72), value: pressing)
            .overlay(alignment: .topTrailing) {
                if completed {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.green).background(card, in: Circle())
                        .offset(x: 4, y: -4)
                        .transition(.scale.combined(with: .opacity))
                } else if let nextWeekday, !scheduledToday {
                    Text(nextWeekday)
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(tint)
                        .padding(.horizontal, 6).padding(.vertical, 4)
                        .background(card, in: Capsule())
                        .overlay { Capsule().stroke(tint.opacity(0.35), lineWidth: 1) }
                        .offset(x: 6, y: -5)
                }
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: completed)
            Text(habit.name)
                .font(.system(size: 11, weight: .medium))
                .lineLimit(1).foregroundStyle(.primary).frame(width: 78)
        }
        .frame(width: 78)
        .contentShape(Rectangle())
        .onTapGesture(perform: onOpen)
        .onLongPressGesture(minimumDuration: 0.5, maximumDistance: 12, pressing: { active in
            pressing = active && canComplete
        }, perform: {
            pressing = false
            guard canComplete else { return }
            onComplete()
        })
        .sensoryFeedback(.success, trigger: completed) { old, new in !old && new }
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onOpen() }
        .accessibilityAction(named: Text("Отметить выполнение")) { if canComplete { onComplete() } }
        .accessibilityLabel("Открыть привычку \(habit.name), выполнено \(amount) из \(habit.targetCount)")
    }
}

private struct NativeHabitReminderSlot: Identifiable {
    let id = UUID()
    var date: Date
}

struct NativeHabitEditor: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var session: NativeWorkspaceSession
    let habit: RemoteHabit?
    @State private var name: String
    @State private var icon: String
    @State private var color: String
    @State private var targetCount: Int
    @State private var recurrenceType: String
    @State private var intervalDays: Int
    @State private var weekdays: Set<Int>
    @State private var reminderEnabled: Bool
    @State private var reminderSlots: [NativeHabitReminderSlot]
    @State private var showNotificationWarning = false

    private let emojiOptions = ["✨","💪","🏃","📚","📖","🧘","💧","🥗","😴","🚴","🎯","💻","📝","🎨","🎹","☀️","🌱","❤️","🧠","🦷","🚶","🏊","🏋️","☕️","💊","🧹","💰","📅","🐶","⛳️","🚗","🌙","🔥","🎵","📵","🫶"]
    private let palette = ["#22c55e", "#8b5cf6", "#3b82f6", "#f97316", "#ec4899", "#eab308", "#ef4444"]
    private let days: [(Int, String)] = [(1,"Пн"),(2,"Вт"),(3,"Ср"),(4,"Чт"),(5,"Пт"),(6,"Сб"),(0,"Вс")]

    init(session: NativeWorkspaceSession, habit: RemoteHabit?) {
        self.session = session
        self.habit = habit
        _name = State(initialValue: habit?.name ?? "")
        _icon = State(initialValue: habit?.icon ?? "✨")
        _color = State(initialValue: habit?.color ?? "#22c55e")
        _targetCount = State(initialValue: habit?.targetCount ?? 1)
        _recurrenceType = State(initialValue: habit?.recurrenceType ?? "DAILY")
        _intervalDays = State(initialValue: habit?.intervalDays ?? 2)
        _weekdays = State(initialValue: Set(habit?.weekdays ?? [1,2,3,4,5,6,0]))
        let times = (habit?.reminderTimes?.isEmpty == false ? habit?.reminderTimes : habit?.reminderTime.map { [$0] }) ?? []
        _reminderEnabled = State(initialValue: !times.isEmpty)
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.dateFormat = "HH:mm"
        let parsed = times.compactMap(parser.date(from:))
        let dates = parsed.isEmpty ? [parser.date(from: "09:00") ?? Date()] : parsed
        _reminderSlots = State(initialValue: dates.map { NativeHabitReminderSlot(date: $0) })
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Привычка") {
                    TextField("Название", text: $name)
                    HStack {
                        Text("Эмодзи").foregroundStyle(.secondary)
                        Spacer()
                        Text(icon).font(.system(size: 30))
                    }
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 8), spacing: 9) {
                        ForEach(emojiOptions, id: \.self) { item in
                            Button { icon = item } label: {
                                Text(item).font(.system(size: 23))
                                    .frame(maxWidth: .infinity, minHeight: 37)
                                    .background(icon == item ? Color.green.opacity(0.16) : Color.clear,
                                                in: RoundedRectangle(cornerRadius: 8))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Выбрать эмодзи \(item)")
                        }
                    }
                    Stepper("Повторений в день: \(targetCount)", value: $targetCount, in: 1...99)
                }
                Section("Цвет") {
                    HStack(spacing: 10) {
                        ForEach(palette, id: \.self) { item in
                            Button { color = item } label: {
                                Circle().fill(Color(habitHex: item))
                                    .frame(width: 30, height: 30)
                                    .overlay {
                                        if color.lowercased() == item {
                                            Image(systemName: "checkmark")
                                                .font(.caption.bold()).foregroundStyle(.white)
                                        }
                                    }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                Section("Расписание") {
                    Picker("Повторять", selection: $recurrenceType) {
                        Text("Каждый день").tag("DAILY")
                        Text("По дням недели").tag("WEEKDAYS")
                        Text("Через интервал").tag("INTERVAL")
                    }
                    if recurrenceType == "WEEKDAYS" {
                        HStack(spacing: 4) {
                            ForEach(days.indices, id: \.self) { idx in
                                let day = days[idx]
                                Button {
                                    if weekdays.contains(day.0) { weekdays.remove(day.0) }
                                    else { weekdays.insert(day.0) }
                                } label: {
                                    Text(day.1).font(.system(size: 11, weight: .semibold))
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 10)
                                        .foregroundStyle(weekdays.contains(day.0) ? Color.white : Color.primary)
                                        .background(weekdays.contains(day.0) ? Color.green : Color.secondary.opacity(0.12),
                                                    in: RoundedRectangle(cornerRadius: 8))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    if recurrenceType == "INTERVAL" {
                        Stepper("Каждые \(intervalDays) дн.", value: $intervalDays, in: 1...365)
                    }
                }
                Section("Уведомления") {
                    Toggle("Напоминать о привычке", isOn: $reminderEnabled)
                    if reminderEnabled {
                        // Each picker retains its row identity while its time changes.
                        ForEach($reminderSlots) { $slot in
                            let slotID = slot.id
                            let index = reminderSlots.firstIndex { $0.id == slotID } ?? 0
                            HStack(spacing: 8) {
                                DatePicker("Напоминание \(index + 1)", selection: $slot.date,
                                           displayedComponents: .hourAndMinute)
                                    .datePickerStyle(.compact)
                                if reminderSlots.count > 1 {
                                    Button(role: .destructive) {
                                        reminderSlots.removeAll { $0.id == slotID }
                                    } label: {
                                        Image(systemName: "minus.circle.fill")
                                    }
                                    .buttonStyle(.borderless)
                                    .accessibilityLabel("Удалить напоминание \(index + 1)")
                                }
                            }
                        }
                        Button {
                            guard reminderSlots.count < 12 else { return }
                            let calendar = Calendar.current
                            let used = Set(reminderSlots.map { calendar.dateComponents([.hour, .minute], from: $0.date) })
                            let last = reminderSlots.last?.date ?? Date()
                            // At most 12 slots: there is always a free time within 24 hours.
                            if let next = (1...24).compactMap({ calendar.date(byAdding: .hour, value: $0, to: last) })
                                .first(where: { !used.contains(calendar.dateComponents([.hour, .minute], from: $0)) }) {
                                reminderSlots.append(NativeHabitReminderSlot(date: next))
                            }
                        } label: {
                            Label("Добавить напоминание", systemImage: "plus.circle.fill")
                        }
                        .disabled(reminderSlots.count >= 12)
                        Text("Можно назначить до 12 напоминаний в разное время.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if let error = session.errorMessage {
                    Section { Text(error).font(.footnote).foregroundStyle(.orange) }
                }
            }
            .navigationTitle(habit == nil ? "Новая привычка" : "Настроить привычку")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Отмена") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(session.isWorking ? "Сохраняем…" : "Сохранить") {
                        Task {
                            let clock = DateFormatter()
                            clock.dateFormat = "HH:mm"
                            clock.locale = Locale(identifier: "en_US_POSIX")
                            let times = reminderEnabled
                                ? Array(Set(reminderSlots.map { clock.string(from: $0.date) })).sorted()
                                : []
                            let ok = await session.upsertHabit(
                                id: habit?.id, name: name, icon: icon, color: color,
                                targetCount: targetCount, recurrenceType: recurrenceType,
                                weekdays: recurrenceType == "WEEKDAYS" ? Array(weekdays).sorted() : [],
                                intervalDays: recurrenceType == "INTERVAL" ? intervalDays : nil,
                                reminderTimes: times
                            )
                            if ok {
                                if reminderEnabled {
                                    let granted = await NativeHabitNotifications.requestAndSync(session.habits, tasks: session.tasks)
                                    if !granted { showNotificationWarning = true }
                                    else { dismiss() }
                                } else {
                                    dismiss()
                                }
                            }
                        }
                    }
                    .disabled(session.isWorking ||
                              name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                              (recurrenceType == "WEEKDAYS" && weekdays.isEmpty))
                }
            }
        }
        .alert("Уведомления отключены", isPresented: $showNotificationWarning) {
            Button("Понятно") { dismiss() }
        } message: {
            Text("Время сохранено. Чтобы iPhone показывал напоминания, разреши уведомления Планировычу в настройках.")
        }
    }
}
