import SwiftUI

/// Real proposal records from /api/ai-chat, never generated display-only chips.
/// All apply/reject/undo actions go through owner-scoped existing server routes.
struct NativeAIProposalChip: View {
    @ObservedObject var session: NativeWorkspaceSession
    let proposal: NativeAIProposal
    let economic: Bool

    @State private var awaitingConfirmation: String?
    @State private var busy = false
    @State private var lastAction: String?
    @State private var localError: String?
    @State private var showEditor = false
    @State private var autoApply = false
    @State private var preferenceBusy = false
    @State private var remoteStatus: String?
    @State private var resolvedDetails: [String]?
    @State private var remoteOperations: [NativeProposalOperation]?
    @State private var remoteEntityId: String?
    @State private var openedTask: RemoteTask?
    @State private var openedHabit: RemoteHabit?
    @State private var openedNote: NativeStandaloneNote?
    @State private var openedFinance: EcoEditorTarget?
    @State private var financeSnapshot: EcoSnapshot?

    private var financeTarget: NativeProposalTarget? {
        guard let entity = proposal.entity else { return nil }
        let id = status == "APPLIED" && proposal.action != "delete" ? (remoteEntityId ?? proposal.appliedEntityId) :
            status == "PENDING" && proposal.action != "create" ? proposal.targetId : nil
        return id.map { NativeProposalTarget(kind: "economic:" + entity, id: $0) }
    }
    @ViewBuilder private func objectTitle(_ label: String, target: NativeProposalTarget?) -> some View {
        if let target, target.kind != "goal" {
            Button { Task { await openObject(target) } } label: {
                Label(label, systemImage: "chevron.right").font(.system(size: 13, weight: .semibold))
            }.buttonStyle(.bordered)
        } else { Text(label).font(.system(size: 13, weight: .medium)) }
    }
    private func openObject(_ target: NativeProposalTarget) async {
        do {
            if target.kind == "task" || target.kind == "habit" {
                await session.refresh()
                if target.kind == "task", let row = session.tasks.first(where: { $0.id == target.id }) { openedTask = row; return }
                if target.kind == "habit", let row = session.habits.first(where: { $0.id == target.id }) { openedHabit = row; return }
            } else if target.kind == "note" {
                openedNote = try await NativeAPI().loadNotes().first(where: { $0.id == target.id })
                if openedNote != nil { return }
            } else if target.kind.hasPrefix("economic:") {
                let api = NativeAPI()
                let snapshot = try await api.economicSnapshot()
                let entity = String(target.kind.dropFirst(9))
                guard let resource = EcoResource(rawValue: entity == "category" ? "categories" : entity + "s") else { return }
                func raw<T: Encodable>(_ value: T?) throws -> [String: Any]? {
                    guard let value else { return nil }
                    return try JSONSerialization.jsonObject(with: JSONEncoder().encode(value)) as? [String: Any]
                }
                let row: [String: Any]?
                switch resource {
                case .operations: row = try raw(await api.economicOperation(id: target.id))
                case .accounts: row = try raw(snapshot.accounts.first { $0.id == target.id })
                case .debts: row = try raw(snapshot.debts.first { $0.id == target.id })
                case .loans: row = try raw(snapshot.loans.first { $0.id == target.id })
                case .categories: row = try raw(snapshot.categories.first { $0.id == target.id })
                }
                if let row { financeSnapshot = snapshot; openedFinance = EcoEditorTarget(resource: resource, raw: row); return }
            }
            localError = "Объект недоступен или удалён."
        } catch { localError = error.localizedDescription }
    }

    private let finance = Color(red: 0.85, green: 0.53, blue: 0.14)
    private let tasks = Color(red: 0.47, green: 0.39, blue: 0.91)
    private var tint: Color { economic ? finance : tasks }
    private var status: String {
        switch lastAction {
        case "approve": return "APPLIED"
        case "reject": return "REJECTED"
        case "undo": return "UNDONE"
        default: return remoteStatus ?? proposal.status ?? "PENDING"
        }
    }
    private var title: String {
        if economic {
            let kind: String
            switch proposal.entity {
            case "operation": kind = "операция"
            case "account": kind = "счёт"
            case "category": kind = "категория"
            case "debt": kind = "долг"
            case "loan": kind = "кредит"
            default: kind = "финансовая запись"
            }
            return (proposal.action == "create" ? "Новая " : "Изменение: ") + kind
        }
        return "Изменения задач"
    }
    private var statusText: String {
        switch status {
        case "PENDING": return "Ожидает подтверждения"
        case "APPLYING": return "Применяется"
        case "APPLIED": return proposal.autoApplied == true ? "Применено автоматически" : "Применено"
        case "REJECTED": return "Отклонено"
        case "UNDONE": return "Отменено"
        case "CONFLICT": return "Конфликт изменений"
        case "FAILED": return "Не удалось применить"
        default: return status
        }
    }

    private func proposalPreviewText(_ value: String) -> String {
        var plain = NativeRichNote.compactText(NativeTaskReferences.clean(value))
        for _ in 0..<3 {
            guard plain.range(of: #"(?i)</?[a-z][a-z0-9:-]*(?=[\s/>]|$)|&(?:lt|gt|amp|nbsp|#\d+|#x[0-9a-f]+);"#, options: .regularExpression) != nil else { break }
            let next = NativeRichNote.compactText("<div>"+plain+"</div>")
            if next == plain { break }
            plain = next
        }
        return plain.replacingOccurrences(of: #"(?i)</?[a-z][a-z0-9:-]*(?:\s[^<>]*)?$"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func markdownPreview(_ value: String) -> some View {
        ScrollView {
            Text(proposalPreviewText(value))
                .font(.caption)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(height: 64)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack(spacing: 9) {
                Image(systemName: economic ? "creditcard.fill" : "checklist")
                    .foregroundStyle(tint)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text(statusText)
                        .font(.caption2)
                        .foregroundStyle(status == "APPLIED" ? Color.green : Color.secondary)
                }
                Spacer()
                if status == "APPLIED" {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                }
            }

            if !economic, let operations = remoteOperations ?? proposal.operations, !operations.isEmpty {
                ForEach(Array(operations.enumerated()), id: \.offset) { _, operation in
                    VStack(alignment: .leading, spacing: 3) {
                        objectTitle(proposalPreviewText(operation.title ?? humanTaskAction(operation.type)), target: operation.target)
                        let description = proposalPreviewText(operation.descriptionPreview ?? operation.editable?.description ?? "")
                        let preview = description.isEmpty ? ([operation.after ?? ""] + (operation.details ?? [])).map { proposalPreviewText($0) }.filter { !$0.isEmpty }.joined(separator: "\n") : description
                        if !preview.isEmpty {
                            markdownPreview(preview)
                        }
                        if let due = operation.dueDate, !due.isEmpty {
                            Text(NativeTaskDates.label(due)).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(tint.opacity(0.07), in: RoundedRectangle(cornerRadius: 10))
                }
            } else if let rawTitle = proposal.title, !rawTitle.isEmpty {
                objectTitle(proposalPreviewText(economic ? (proposal.description ?? rawTitle) : rawTitle), target: financeTarget)
            }

            if economic {
                if let description = proposal.description, !description.isEmpty {
                    Text(proposalPreviewText(description))
                        .font(.subheadline)
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let details = resolvedDetails ?? proposal.details, !details.isEmpty {
                    ForEach(Array(details.enumerated()), id: \.offset) { _, detail in
                        Text("• " + proposalPreviewText(detail))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }

            if let error = proposal.error ?? localError {
                Label(error, systemImage: "exclamationmark.triangle")
                    .font(.caption)
                    .foregroundStyle(.orange)
            }

            if status == "PENDING" || status == "APPLIED" {
                HStack(spacing: 10) {
                    Button {
                        showEditor = true
                    } label: {
                        Label("Изменить", systemImage: "pencil")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .disabled(busy || session.isSendingChat)
                    if status == "APPLIED" {
                        Button {
                            awaitingConfirmation = "undo"
                        } label: {
                            Label("Отменить", systemImage: "arrow.uturn.backward")
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .disabled(busy || session.isSendingChat)
                    }
                }
            }

            if status == "PENDING" {
                HStack(spacing: 10) {
                    Button {
                        awaitingConfirmation = "approve"
                    } label: {
                        Label("Подтвердить", systemImage: "checkmark.circle")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(tint)
                    Button("Отклонить") {
                        awaitingConfirmation = "reject"
                    }
                    .buttonStyle(.bordered)
                }
                .disabled(busy || session.isSendingChat)
            }

            Toggle(isOn: Binding(
                get: { autoApply },
                set: { wanted in
                    Task { await setAutoApply(wanted) }
                }
            )) {
                Text("Автоматически применять новые изменения")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .tint(tint)
            .disabled(preferenceBusy)
        }
        .padding(13)
        .background(Color(uiColor: .secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: 17))
        .overlay(RoundedRectangle(cornerRadius: 17).stroke(tint.opacity(0.19)))
        .sheet(item: $openedTask) { row in NativeTaskEditorSheet(session: session, task: row).presentationDetents([.large]) }
        .sheet(item: $openedHabit) { row in NativeHabitDetailSheet(session: session, habitID: row.id) }
        .sheet(item: $openedNote) { row in NativeNotesSheet(createOnOpen: false, initialNote: row) }
        .sheet(item: $openedFinance) { target in
            if let snapshot = financeSnapshot {
                NativeEconomicEditorSheet(target: target, snapshot: snapshot, telegramLinked: false, isSaving: false, onSave: { payload in
                    guard let id = target.raw?["id"] as? String else { return false }
                    do { _ = try await NativeAPI().economicUpdate(target.resource, id: id, payload: payload); return true }
                    catch { localError = error.localizedDescription; return false }
                }, onDelete: nil)
            }
        }
        .task(id: proposal.id) { await refreshChip() }
        .sheet(isPresented: $showEditor) {
            NativeAIChipEditorSheet(proposalID: proposal.id, economic: economic) {
                Task {
                    await refreshChip()
                    await session.loadChat()
                    await session.refresh()
                }
            }
            .presentationDetents([.large])
        }
        .confirmationDialog("Действие Планировыча",
                            isPresented: Binding(get: { awaitingConfirmation != nil },
                                                 set: { if !$0 { awaitingConfirmation = nil } }),
                            titleVisibility: .visible) {
            if let action = awaitingConfirmation {
                Button(action == "approve" ? "Применить изменения" :
                       action == "reject" ? "Отклонить" : "Отменить изменения",
                       role: action == "reject" || action == "undo" ? .destructive : nil) {
                    awaitingConfirmation = nil
                    Task { await perform(action) }
                }
            }
            Button("Не сейчас", role: .cancel) { awaitingConfirmation = nil }
        } message: {
            Text("Изменения будут выполнены на сервере и синхронизированы со всеми устройствами.")
        }
    }

    private func humanTaskAction(_ type: String?) -> String {
        switch type {
        case "create_task": return "Создать задачу"
        case "update_task": return "Изменить задачу"
        case "create_subtask": return "Создать подзадачу"
        case "create_event": return "Создать событие"
        case "create_reminder": return "Создать напоминание"
        case "create_habit": return "Создать привычку"
        default: return "Действие с задачей"
        }
    }

    private func refreshChip() async {
        let api = NativeAPI()
        do {
            async let details = api.proposalDetails(id: proposal.id, economic: economic)
            async let setting = api.proposalAutoApply(economic: economic)
            let data = try await details
            remoteStatus = data["status"] as? String
            remoteEntityId = data["appliedEntityId"] as? String
            if let ops = data["operations"], let json = try? JSONSerialization.data(withJSONObject: ops) {
                remoteOperations = try? JSONDecoder().decode([NativeProposalOperation].self, from: json)
            }
            // The server resolves both sides of transfers with the owner's account names.
            if economic { resolvedDetails = data["details"] as? [String] }
            autoApply = try await setting
            localError = nil
        } catch {
            // A disappearing SwiftUI card cancels its own read request.
            if !NativeCancellation.isExpected(error) { localError = error.localizedDescription }
        }
    }

    private func setAutoApply(_ wanted: Bool) async {
        guard !preferenceBusy else { return }
        preferenceBusy = true
        defer { preferenceBusy = false }
        do {
            autoApply = try await NativeAPI().updateProposalAutoApply(economic: economic, value: wanted)
            localError = nil
        } catch {
            localError = error.localizedDescription
        }
    }

    private func perform(_ action: String) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let success = await session.changeProposal(proposal, economic: economic, action: action)
        if success {
            lastAction = action
            localError = nil
            await refreshChip()
        }
        else { localError = session.chatError ?? "Не удалось выполнить действие." }
    }
}
