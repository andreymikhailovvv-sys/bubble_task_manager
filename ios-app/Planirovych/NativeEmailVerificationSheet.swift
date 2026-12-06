import SwiftUI

struct NativeEmailVerificationSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var session: NativeWorkspaceSession
    @State private var code = ""
    @State private var busy = false
    @State private var message = ""
    @State private var errorText: String?
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(session.account?.pendingEmail ?? session.account?.email ?? "")
                    Text("В письме будет шестизначный код и ссылка подтверждения.")
                        .font(.footnote).foregroundStyle(.secondary)
                    Button("Отправить письмо") { Task { await perform {
                        let status = try await NativeAPI().requestEmailVerification()
                        message = status == "SENT" ? "Письмо отправлено. Проверьте почту." :
                            status == "ALREADY_VERIFIED" ? "Почта уже подтверждена." : "Нет адреса для подтверждения."
                        await session.refreshAiBalance()
                    } } }
                }
                Section("Код из письма") {
                    TextField("000000", text: $code)
                        .keyboardType(.numberPad).textContentType(.oneTimeCode)
                        .onChange(of: code) { _, value in code = String(value.filter { $0.isASCII && $0.isNumber }.prefix(6)) }
                    Button("Подтвердить") { Task { await perform {
                        try await NativeAPI().verifyEmailCode(code)
                        await session.refreshAiBalance()
                        dismiss()
                    } } }.disabled(code.count != 6)
                    Button("Я перешёл по ссылке") { Task { await perform {
                        await session.refreshAiBalance()
                        if session.account?.emailVerified == true && session.account?.pendingEmail == nil { dismiss() }
                        else { message = "Подтверждение ещё не получено." }
                    } } }
                }
                if !message.isEmpty { Text(message).foregroundStyle(.secondary) }
                if let errorText { Text(errorText).foregroundStyle(.orange) }
            }
            .disabled(busy)
            .navigationTitle("Подтверждение почты")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() }.disabled(busy) } }
        }
    }
    private func perform(_ action: () async throws -> Void) async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        errorText = nil
        do { try await action() }
        catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
