import Foundation
import UserNotifications
import UIKit

/// Local notifications work with personal Xcode signing as well as paid teams.
/// Only future, enabled deadlines are scheduled. Habit reminders use a bounded
/// rolling calendar so completed dates and ended habits do not trigger alerts.
@MainActor
enum NativeHabitNotifications {
    private static let prefix = "planirovych."
    private static var generation = 0

    static func requestAndSync(_ habits: [RemoteHabit], tasks: [RemoteTask] = []) async -> Bool {
        let center = UNUserNotificationCenter.current()
        let granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        if granted { await sync(habits, tasks: tasks) }
        return granted
    }

    static func syncIfAuthorized(_ habits: [RemoteHabit], tasks: [RemoteTask] = []) async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral:
            await sync(habits, tasks: tasks)
        case .notDetermined:
            _ = await requestAndSync(habits, tasks: tasks)
        default: break
        }
    }

    static func clearPending() async {
        generation += 1
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        center.removePendingNotificationRequests(withIdentifiers: pending.filter { $0.identifier.hasPrefix(prefix) }.map(\.identifier))
    }
    static func clear() async {
        await clearPending()
        let center = UNUserNotificationCenter.current()
        let delivered = await center.deliveredNotifications()
        center.removeDeliveredNotifications(withIdentifiers: delivered.filter {
            $0.request.identifier.hasPrefix(prefix) || $0.request.content.userInfo["notificationId"] != nil
        }.map { $0.request.identifier })
    }

    private static func sync(_ habits: [RemoteHabit], tasks: [RemoteTask]) async {
        if NativePushRegistration.shared.remoteActive { await clearPending(); return }
        generation += 1
        let ticket = generation
        let center = UNUserNotificationCenter.current()
        let existing = await center.pendingNotificationRequests()
        guard ticket == generation, !Task.isCancelled else { return }
        let now = Date()
        let calendar = Calendar.current
        var requests: [(Date, UNNotificationRequest)] = []
        func add(id: String, title: String, body: String, date: Date) {
            guard date > now else { return }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            let trigger = UNCalendarNotificationTrigger(
                dateMatching: calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date),
                repeats: false)
            requests.append((date, UNNotificationRequest(identifier: prefix + id, content: content, trigger: trigger)))
        }
        for task in tasks {
            guard !task.isComplete, task.aiMonitoringEnabled != true,
                  let offset = task.notifyBeforeMinutes,
                  let due = NativeTaskDates.parse(task.dueDate) else { continue }
            add(id: "task." + task.id, title: "Планировыч", body: task.title,
                date: due.addingTimeInterval(-Double(offset) * 60))
        }
        for habit in habits where habit.isArchived != true && habit.isAutoCompleted != true {
            let times = habit.reminderTimes?.isEmpty == false
                ? habit.reminderTimes ?? [] : (habit.reminderTime.map { [$0] } ?? [])
            for (index, time) in times.enumerated() {
                let parts = time.split(separator: ":")
                guard parts.count == 2, let hour = Int(parts[0]), let minute = Int(parts[1]),
                      (0...23).contains(hour), (0...59).contains(minute) else { continue }
                for offset in 0..<40 {
                    guard let day = calendar.date(byAdding: .day, value: offset, to: calendar.startOfDay(for: now)),
                          HabitCalendar.scheduled(habit, on: day),
                          habit.amount(on: HabitCalendar.dateKey(day)) < habit.targetCount,
                          let date = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) else { continue }
                    add(id: "habit." + habit.id + "." + String(index) + "." + HabitCalendar.dateKey(day),
                        title: "Планировыч · " + habit.name, body: "Пора отметить привычку " + habit.icon, date: date)
                }
            }
        }
        let old = existing.filter { $0.identifier.hasPrefix(prefix) }
        let capacity = max(0, 64 - (existing.count - old.count))
        let selected = requests.sorted { $0.0 < $1.0 }.prefix(capacity)
        let keep = Set(selected.map { $0.1.identifier })
        center.removePendingNotificationRequests(withIdentifiers: old.filter { !keep.contains($0.identifier) }.map(\.identifier))
        for (_, request) in selected {
            guard ticket == generation, !Task.isCancelled else { return }
            // Adding the same identifier replaces the previous pending alert.
            try? await center.add(request)
        }
    }
}
