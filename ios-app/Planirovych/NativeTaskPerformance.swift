import Foundation
import os

/// Debug-only timings for Xcode Console / Instruments. Never log task IDs,
/// titles, descriptions, account details, or other user data.
enum NativeTaskPerformance {
    private static let logger = Logger(subsystem: "ru.planirovych.iosdemo", category: "TaskPerformance")
    static var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    static func record(_ phase: String, since start: TimeInterval) {
        #if DEBUG
        let elapsed = Int(max(0, now - start) * 1000)
        logger.notice("[TaskPerformance] \(phase, privacy: .public): \(elapsed, privacy: .public) ms")
        #endif
    }
}
