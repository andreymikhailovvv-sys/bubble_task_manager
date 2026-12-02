import Foundation

/// Civil-day equivalent of TestPage's nextDeadlineAtSameTime.
/// Seconds are intentionally zero, matching the website's minute precision.
enum NativeOverdueDeadline {
    static func next(due: Date, now: Date, timeZone: TimeZone) -> Date? {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let clock = calendar.dateComponents([.hour, .minute], from: due)
        let today = calendar.startOfDay(for: now)
        for offset in 0..<4 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: today) else { continue }
            let matching = DateComponents(hour: clock.hour, minute: clock.minute, second: 0)
            // Strict matching skips nonexistent local times during DST changes.
            guard let candidate = calendar.nextDate(after: day.addingTimeInterval(-1),
                matching: matching, matchingPolicy: .strict, repeatedTimePolicy: .first,
                direction: .forward), calendar.isDate(candidate, inSameDayAs: day),
                candidate > now else { continue }
            return candidate
        }
        return nil
    }
}
