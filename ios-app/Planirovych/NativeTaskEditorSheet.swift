import SwiftUI
import UIKit

/// Tapping the task body opens this sheet. Only the separate completion circle
/// in the lists changes task status.
struct NativeTaskEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var session: NativeWorkspaceSession
    let task: RemoteTask

    @State private var title = ""
    @State private var description = ""
    @State private var subtaskTitle = ""
    @State private var selectedSubtask: RemoteTask?
    @State private var showingSettings = false
    @State private var showingParticipants = false
    @State private var commentTask: RemoteTask?
    @State private var showingTaskAI = false
    @State private var showingSubtaskInput = false
    @State private var savingSubtask = false
    @FocusState private var subtaskInputFocused: Bool

    private var children: [RemoteTask] {
        session.tasks
            .filter { $0.parentTaskId == task.id && $0.isActualTask }
            .sorted { a, b in
                if a.isComplete != b.isComplete { return !a.isComplete }
                return a.title.localizedStandardCompare(b.title) == .orderedAscending
            }
    }
    private var hasChanges: Bool {
        title.trimmingCharacters(in: .whitespacesAndNewlines) != task.title ||
        description != (task.description ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Задача") {
                    TextField("Название", text: $title, axis: .vertical)
                        .lineLimit(1...3)
                    if let current = session.tasks.first(where: { $0.id == task.id }) {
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
                    if task.isCollaborative == true || session.tasks.first(where: { $0.id == task.parentTaskId })?.isCollaborative == true {
                        Label("Совместная задача", systemImage: "person.2")
                            .foregroundStyle(.secondary)
                        if task.parentTaskId == nil {
                            Button { showingParticipants = true } label: {
                                Label("Настройки участников", systemImage: "person.2.badge.gearshape")
                            }
                        } else {
                            if let name = task.creatorName { NativeCreatorBadge(name: name, color: task.creatorColor) }
                            Button { commentTask = task } label: {
                                Label("Комментарии (\(task.commentCount ?? 0))", systemImage: "bubble.left.and.bubble.right")
                            }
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
                        .disabled(session.isWorking)
                    }
                }

                Section("Описание") {
                    NativeMarkdownEditor(value: $description)
                    if description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("Добавь описание или заметки.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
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
                                .disabled(session.isWorking || subtaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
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
                                    .disabled(session.isWorking)
                                    .accessibilityLabel(child.isComplete ? "Вернуть подзадачу" : "Завершить подзадачу")
                                    Button { selectedSubtask = child } label: {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(child.title).strikethrough(child.isComplete).foregroundStyle(.primary)
                                            if let name = child.creatorName, task.isCollaborative == true {
                                                NativeCreatorBadge(name: name, color: child.creatorColor)
                                            }
                                        }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .contentShape(Rectangle())
                                    }
                                    .buttonStyle(.plain)
                                    if task.isCollaborative == true {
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

                if let error = session.errorMessage {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.orange)
                            .font(.footnote)
                    }
                }
            }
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
                    Button(session.isWorking ? "Сохраняем…" : "Сохранить") {
                        Task {
                            let ok = await session.saveTask(id: task.id, title: title, description: description)
                            if ok { dismiss() }
                        }
                    }
                    .disabled(!hasChanges || session.isWorking ||
                              title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .sheet(isPresented: $showingParticipants) {
                NativeCollaborationSheet(session: session, task: task)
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
            .onAppear {
                title = task.title
                description = task.description ?? ""
            }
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
                NativeRichNotePreview(value: value)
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

struct NativeMarkdownEditor: View {
    @Binding var value: String
    @State private var editing = false
    @State private var selection = NSRange(location: 0, length: 0)
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Button {
                    if !editing { selection = NSRange(location: (value as NSString).length, length: 0) }
                    editing.toggle()
                } label: {
                    Label(editing ? "Просмотр" : "Редактировать", systemImage: editing ? "eye" : "pencil")
                }.buttonStyle(.borderless)
                Spacer()
            }
            if editing {
                HStack(spacing: 18) {
                    Button { format("**", "**") } label: { Image(systemName: "bold") }
                    Button { format("*", "*") } label: { Image(systemName: "italic") }
                    Button { format("~~", "~~") } label: { Image(systemName: "strikethrough") }
                    Button { format("# ", "", line: true) } label: { Image(systemName: "textformat.size") }
                    Button { format("- ", "", line: true) } label: { Image(systemName: "list.bullet") }
                }.buttonStyle(.borderless).font(.subheadline)
                NativeMarkdownTextView(value: $value, selection: $selection).frame(minHeight: 150)
            } else {
                NativeMarkdownPreview(value: value)
                    .frame(maxWidth: .infinity, minHeight: 75, alignment: .topLeading)
                    .onTapGesture { selection = NSRange(location: (value as NSString).length, length: 0); editing = true }
            }
        }
    }
    private func format(_ prefix: String, _ suffix: String, line: Bool = false) {
        let text = value as NSString
        guard selection.location <= text.length, NSMaxRange(selection) <= text.length else { return }
        let range = line ? text.lineRange(for: selection) : selection
        let selected = text.substring(with: range)
        if line {
            value = text.replacingCharacters(in: range, with: prefix + selected)
            selection = NSRange(location: range.location + (prefix as NSString).length, length: range.length)
        } else {
            value = text.replacingCharacters(in: range, with: prefix + selected + suffix)
            selection = NSRange(location: range.location + (prefix as NSString).length, length: range.length)
        }
    }
}
private struct NativeMarkdownTextView: UIViewRepresentable {
    @Binding var value: String
    @Binding var selection: NSRange
    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.font = .preferredFont(forTextStyle: .body)
        view.backgroundColor = .clear
        view.delegate = context.coordinator
        view.text = value
        view.selectedRange = selection
        return view
    }
    func updateUIView(_ view: UITextView, context: Context) {
        context.coordinator.parent = self
        if view.text != value {
            context.coordinator.updating = true
            view.text = value
            view.selectedRange = selection
            context.coordinator.updating = false
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    final class Coordinator: NSObject, UITextViewDelegate {
        var parent: NativeMarkdownTextView
        var updating = false
        init(_ parent: NativeMarkdownTextView) { self.parent = parent }
        func textViewDidChange(_ textView: UITextView) {
            guard !updating else { return }
            parent.value = textView.text
            parent.selection = textView.selectedRange
        }
        func textViewDidChangeSelection(_ textView: UITextView) {
            guard !updating else { return }
            parent.selection = textView.selectedRange
        }
    }
}
