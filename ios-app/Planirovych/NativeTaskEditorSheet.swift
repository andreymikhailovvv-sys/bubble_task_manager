import SwiftUI
import UIKit
import Combine

/// Tapping the task body opens this sheet. Only the separate completion circle
/// in the lists changes task status.
struct NativeTaskEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    let session: NativeWorkspaceSession
    let task: RemoteTask
    @State private var snapshot: NativeTaskWindowSnapshot
    @State private var working: Bool
    @State private var error: String?

    @State private var title: String
    @State private var description: String
    @State private var initialTitle: String
    @State private var initialDescription: String
    @State private var descriptionDraft: NativeDescriptionDraft?
    @State private var subtaskTitle = ""
    @State private var selectedSubtask: RemoteTask?
    @State private var showingSettings = false
    @State private var showingParticipants = false
    @State private var commentTask: RemoteTask?
    @State private var showingTaskAI = false
    @State private var showingSubtaskInput = false
    @State private var savingSubtask = false
    @FocusState private var subtaskInputFocused: Bool

    init(session: NativeWorkspaceSession, task: RemoteTask) {
        self.session = session
        self.task = task
        let initial = NativeTaskWindowSnapshot(task: task, tasks: session.tasks)
        let current = initial.current
        _snapshot = State(initialValue: initial)
        _working = State(initialValue: session.isWorking)
        _error = State(initialValue: session.errorMessage)
        _title = State(initialValue: current.title)
        _description = State(initialValue: current.description ?? "")
        _initialTitle = State(initialValue: current.title)
        _initialDescription = State(initialValue: current.description ?? "")
    }

    private var currentTask: RemoteTask { snapshot.current }
    private var hasChanges: Bool {
        title.trimmingCharacters(in: .whitespacesAndNewlines) != initialTitle ||
        description != initialDescription
    }

    var body: some View {
        let current = currentTask
        let shared = snapshot.shared
        let children = snapshot.children
        return NavigationStack {
            List {
                Section("Задача") {
                    TextField("Название", text: $title, axis: .vertical)
                        .lineLimit(1...3)
                    if snapshot.exists {
                        HStack {
                            Label(NativeTaskDates.label(current.dueDate), systemImage: "calendar")
                            Spacer()
                            Text("Важность \(current.importance ?? 3)/5")
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        Button {
                            showingSettings = true
                        } label: {
                            Label("Другие настройки", systemImage: "slider.horizontal.3")
                                .font(.subheadline)
                        }
                    }
                    if shared {
                        Label("Совместная задача", systemImage: "person.2")
                            .foregroundStyle(.secondary)
                        if task.parentTaskId == nil {
                            Button { showingParticipants = true } label: {
                                Label("Настройки участников", systemImage: "person.2.badge.gearshape")
                            }
                        } else {
                            if let name = currentTask.creatorName { NativeCreatorBadge(name: name, color: currentTask.creatorColor) }
                            Button { commentTask = currentTask } label: {
                                Label("Комментарии (\(currentTask.commentCount ?? 0))", systemImage: "bubble.left.and.bubble.right")
                            }
                        }
                    } else if task.parentTaskId == nil && task.isActualTask {
                        Button { showingParticipants = true } label: {
                            Label("Пригласить участника", systemImage: "person.badge.plus")
                        }
                    }
                }

                if task.parentTaskId == nil && task.isActualTask {
                    Section {
                        Button {
                            Task {
                                if hasChanges {
                                    guard await session.saveTask(
                                        id: task.id, title: title, description: description
                                    ) else { return }
                                }
                                initialTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
                                initialDescription = description
                                showingTaskAI = true
                            }
                        } label: {
                            HStack(spacing: 11) {
                                Image(systemName: "sparkles")
                                    .font(.system(size: 22, weight: .semibold))
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("Спросить у ИИ")
                                        .font(.system(size: 16, weight: .bold))
                                    Text("Помощник знает контекст этой задачи")
                                        .font(.caption)
                                        .foregroundStyle(.white.opacity(0.86))
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.bold))
                            }
                            .foregroundStyle(.white)
                            .padding(.vertical, 10)
                            .padding(.horizontal, 13)
                            .frame(maxWidth: .infinity)
                            .background(
                                LinearGradient(colors: [
                                    Color(red: 0.51, green: 0.38, blue: 0.90),
                                    Color(red: 0.22, green: 0.64, blue: 0.78)
                                ], startPoint: .leading, endPoint: .trailing),
                                in: RoundedRectangle(cornerRadius: 16)
                            )
                        }
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
                        .disabled(working)
                    }
                }

                Section("Описание") {
                    NativeDescriptionRow(value: description) {
                        descriptionDraft = NativeDescriptionDraft(value: description)
                    }
                }

                if task.parentTaskId == nil {
                    Section {
                        if showingSubtaskInput {
                            HStack(spacing: 10) {
                                TextField("Название подзадачи", text: $subtaskTitle)
                                    .focused($subtaskInputFocused)
                                    .submitLabel(.done)
                                    .onSubmit { Task { await addSubtask() } }
                                Button {
                                    Task { await addSubtask() }
                                } label: {
                                    Image(systemName: "checkmark.circle.fill")
                                        .font(.title2)
                                }
                                .disabled(working || subtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                                .accessibilityLabel("Сохранить подзадачу")
                            }
                        }
                        if children.isEmpty {
                            Text("Подзадач пока нет")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        } else {
                            ForEach(children) { child in
                                HStack(spacing: 12) {
                                    Button {
                                        Task { await session.toggleTask(child) }
                                    } label: {
                                        Image(systemName: child.isComplete ? "checkmark.circle.fill" : "circle")
                                            .font(.system(size: 23))
                                            .foregroundStyle(child.isComplete ? .green : .secondary)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(working)
                                    .accessibilityLabel(child.isComplete ? "Вернуть подзадачу" : "Завершить подзадачу")
                                    Button { selectedSubtask = child } label: {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(child.title).strikethrough(child.isComplete).foregroundStyle(.primary)
                                            if let name = child.creatorName, shared {
                                                NativeCreatorBadge(name: name, color: child.creatorColor)
                                            }
                                        }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                    if shared {
                                        Button { commentTask = child } label: {
                                            Label(String(child.unreadCommentCount ?? 0), systemImage: "bubble.left")
                                                .font(.caption)
                                        }.buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    } header: {
                        HStack {
                            Text("Подзадачи (\(children.filter { $0.isComplete }.count)/\(children.count))")
                            Spacer()
                            Button {
                                showingSubtaskInput.toggle()
                                if showingSubtaskInput { subtaskInputFocused = true }
                            } label: {
                                Image(systemName: showingSubtaskInput ? "minus.circle" : "plus.circle.fill")
                                    .font(.system(size: 19))
                            }
                            .accessibilityLabel(showingSubtaskInput ? "Скрыть создание подзадачи" : "Добавить подзадачу")
                        }
                    }
                }

                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.orange)
                            .font(.footnote)
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(task.parentTaskId == nil ? "Задача" : "Подзадача")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Закрыть") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button { showingSettings = true } label: {
                        Image(systemName: "gearshape")
                    }
                    .accessibilityLabel("Настройки задачи")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(working ? "Сохраняем…" : "Сохранить") {
                        Task {
                            let ok = await session.saveTask(id: task.id, title: title, description: description)
                            if ok { dismiss() }
                        }
                    }
                    .disabled(!hasChanges || working ||
                              title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .sheet(item: $descriptionDraft) { draft in
                NativeRichEditorSheet(value: draft.value) { updated in
                    description = updated
                }
                .id(draft.id)
                .presentationDetents([.large])
            }
            .sheet(isPresented: $showingParticipants) {
                NativeCollaborationSheet(session: session, task: currentTask)
            }
            .sheet(item: $commentTask) { item in
                NativeSharedCommentsSheet(task: item, session: session)
            }
            .sheet(item: $selectedSubtask) { child in
                NativeTaskEditorSheet(session: session, task: child)
                    .presentationDetents([.large])
            }
            .sheet(isPresented: $showingTaskAI) {
                NativeTaskAIChatView(
                    session: session,
                    task: session.tasks.first(where: { $0.id == task.id }) ?? task
                )
                .presentationDetents([.large])
            }
            .sheet(isPresented: $showingSettings) {
                NativeTaskSettingsSheet(session: session, task: task)
                    .presentationDetents([.large])
            }
            .onReceive(session.$tasks.removeDuplicates()) { tasks in
                let next = NativeTaskWindowSnapshot(task: task, tasks: tasks)
                guard next != snapshot else { return }
                // Do not overwrite an in-progress local draft.
                let titleWasClean = title == initialTitle
                let descriptionWasClean = description == initialDescription
                snapshot = next
                if titleWasClean { title = next.current.title; initialTitle = title }
                if descriptionWasClean { description = next.current.description ?? ""; initialDescription = description }
            }
            .onReceive(session.$isWorking.removeDuplicates()) { working = $0 }
            .onReceive(session.$errorMessage.removeDuplicates()) { error = $0 }
        }
    }

    private func addSubtask() async {
        guard !savingSubtask else { return }
        savingSubtask = true
        defer { savingSubtask = false }
        if await session.addSubtask(title: subtaskTitle, parent: task) {
            subtaskTitle = ""
            subtaskInputFocused = true
        }
    }
}



struct NativeMarkdownLine: View {
    let value: String
    private var headingLevel: Int {
        let hashes = value.prefix { $0 == "#" }.count
        return hashes > 0 && hashes <= 6 && value.dropFirst(hashes).first == " " ? hashes : 0
    }
    private var bodyText: String {
        if headingLevel > 0 { return String(value.dropFirst(headingLevel + 1)) }
        if value.hasPrefix("- ") || value.hasPrefix("* ") { return "• " + value.dropFirst(2) }
        if value.hasPrefix("> ") { return String(value.dropFirst(2)) }
        return value
    }
    var body: some View {
        Text((try? AttributedString(markdown: bodyText, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(bodyText))
            .font(headingLevel == 1 ? .title2.bold() : headingLevel > 0 ? .headline : .system(size: 15))
            .foregroundStyle(value.hasPrefix("> ") ? Color.secondary : Color.primary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .textSelection(.enabled)
    }
}
struct NativeMarkdownPreview: View {
    let value: String
    var body: some View {
        Group {
            if NativeRichNote.isHTML(value) {
                NativeRichNotePreview(value: value).equatable()
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(value.components(separatedBy: "\n").enumerated()), id: \.offset) { _, line in
                        if line.isEmpty { Color.clear.frame(height: 8) }
                        else { NativeMarkdownLine(value: line) }
                    }
                }
            }
        }
    }
}

private struct NativeDescriptionDraft: Identifiable {
    let id = UUID()
    let value: String
}

private struct NativeDescriptionRow: View {
    let value: String
    let openEditor: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(action: openEditor) {
                Label("Редактировать", systemImage: "pencil")
            }
            .buttonStyle(.borderless)
            Button(action: openEditor) {
                NativeTaskDescriptionPreview(value: value)
                    .frame(maxWidth: .infinity, minHeight: 75, alignment: .topLeading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Открыть описание")
        }
    }
}

/// Standalone adapter for AI proposal fields. In the actual task window the
/// editor sheet lives at the navigation root, not in a recyclable list row.
struct NativeMarkdownEditor: View {
    @Binding var value: String
    @State private var draft: NativeDescriptionDraft?

    var body: some View {
        NativeDescriptionRow(value: value) { draft = NativeDescriptionDraft(value: value) }
            .sheet(item: $draft) { snapshot in
                NativeRichEditorSheet(value: snapshot.value) { updated in
                    value = updated
                }
                .id(snapshot.id)
                .presentationDetents([.large])
            }
    }
}

/// Presentation mutations do not invalidate the overview, timeline or their lists.
@MainActor
final class NativeTaskPresentation: ObservableObject {
    @Published var task: RemoteTask? {
        didSet { if task != nil { startedAt = NativeTaskPerformance.now } }
    }
    private(set) var startedAt = NativeTaskPerformance.now
}

struct NativeTaskPresentationHost: View {
    @ObservedObject var presentation: NativeTaskPresentation
    let session: NativeWorkspaceSession
    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .accessibilityHidden(true)
            .sheet(item: $presentation.task) { task in
                NativeTaskEditorSheet(session: session, task: task)
                    .presentationDetents([.large])
                    .onAppear {
                        NativeTaskPerformance.record("task sheet appeared", since: presentation.startedAt)
                    }
            }
    }
}

/// A task editor is interested in this task, its parent and its direct children,
/// not in chat streaming, account credits or unrelated workspace publications.
private struct NativeTaskWindowSnapshot: Equatable {
    let current: RemoteTask
    let exists: Bool
    let shared: Bool
    let children: [RemoteTask]

    init(task: RemoteTask, tasks: [RemoteTask]) {
        let latest = tasks.first { $0.id == task.id }
        current = latest ?? task
        exists = latest != nil
        let parentID = current.parentTaskId
        shared = current.isCollaborative == true ||
            tasks.first(where: { $0.id == parentID })?.isCollaborative == true
        children = parentID == nil ? tasks.filter { $0.parentTaskId == task.id && $0.isActualTask }.sorted {
            if $0.isComplete != $1.isComplete { return !$0.isComplete }
            let order = $0.title.localizedStandardCompare($1.title)
            return order == .orderedSame ? $0.id < $1.id : order == .orderedAscending
        } : []
    }
}
