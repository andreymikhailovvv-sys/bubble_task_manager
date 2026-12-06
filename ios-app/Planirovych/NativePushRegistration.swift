import UIKit
import UserNotifications

/// Remote alerts are optional: a free Personal Team cannot sign the Push
/// Notifications entitlement. Keep the local scheduler until APNs registration
/// has succeeded and the authenticated backend confirms it is configured.
@MainActor
final class NativePushRegistration {
    static let shared = NativePushRegistration()
    private let installationID: String
    private var accountID: String?
    private var deviceToken: String?
    private var lastAttempt: Date?
    private var registration: Task<Void, Never>?
    private(set) var remoteActive = false

    private init() {
        let defaults = UserDefaults.standard
        let key = "nativePushInstallationId"
        let id = defaults.string(forKey: key) ?? UUID().uuidString.lowercased()
        defaults.set(id, forKey: key)
        installationID = id
    }

    private var environment: String {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "PlanirovychAPNsEnvironment") as? String,
           configured == "development" || configured == "production" { return configured }
        #if DEBUG
        return "development"
        #else
        return "production"
        #endif
    }

    func activate(accountId: String) async {
        if accountID != accountId {
            registration?.cancel()
            accountID = accountId
            remoteActive = false
            lastAttempt = nil
        }
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        guard accountID == accountId, !Task.isCancelled else { return }
        guard [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus) else {
            remoteActive = false
            return
        }
        if let lastAttempt, Date().timeIntervalSince(lastAttempt) < 300 { return }
        lastAttempt = Date()
        if let deviceToken { register(deviceToken) }
        else { UIApplication.shared.registerForRemoteNotifications() }
    }

    func receivedToken(_ data: Data) {
        let token = data.map { String(format: "%02x", $0) }.joined()
        deviceToken = token
        if accountID != nil { register(token) }
    }

    func registrationFailed() {
        remoteActive = false
    }

    private func register(_ token: String) {
        guard let owner = accountID else { return }
        registration?.cancel()
        registration = Task {
            do {
                let enabled = try await NativeAPI().registerIosPush(installationId: installationID,
                    token: token, environment: environment, accountId: owner)
                guard !Task.isCancelled, accountID == owner else { return }
                remoteActive = enabled
                if enabled { await NativeHabitNotifications.clearPending() }
            } catch {
                // A temporary connection failure must not discard an existing
                // successful registration. If this is the first attempt, local
                // deadline/habit notifications remain in effect.
            }
        }
    }

    func deactivate() async {
        let wasActive = accountID != nil
        accountID = nil
        remoteActive = false
        lastAttempt = nil
        let pending = registration
        registration = nil
        pending?.cancel()
        await pending?.value
        if wasActive { try? await NativeAPI().unregisterIosPush(installationId: installationID) }
        UIApplication.shared.unregisterForRemoteNotifications()
        deviceToken = nil
    }
}
