import SwiftUI

@main
struct PlanirovychApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .background(NativeKeyboardDismissInstaller().allowsHitTesting(false))
        }
    }
}
