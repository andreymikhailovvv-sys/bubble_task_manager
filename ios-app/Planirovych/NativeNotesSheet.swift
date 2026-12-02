
import SwiftUI

struct NativeStandaloneNote: Decodable, Identifiable {
    let id: String
    let title: String
    let content: String
}
struct NativeNotesSheet: View {
    @Environment(\.dismiss) private var dismiss
    let createOnOpen: Bool
    var initialNote: NativeStandaloneNote? = nil
    @State private var notes: [NativeStandaloneNote] = []
    @State private var query = ""
    @State private var editor = false
    @State private var selected: NativeStandaloneNote?
    @State private var title = ""
    @State private var content = ""
    @State private var busy = false
    @State private var errorText: String?
    var body: some View {
        NavigationStack {
            List {
                if let errorText { Text(errorText).foregroundStyle(.orange) }
                ForEach(notes.filter { query.isEmpty || ($0.title + " " + $0.content).localizedCaseInsensitiveContains(query) }) { note in
                    Button { open(note) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(note.title.isEmpty ? "Без названия" : note.title).font(.headline)
                            Text((try? AttributedString(markdown: note.content, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(note.content)).font(.caption).lineLimit(2).foregroundStyle(.secondary)
                        }
                    }.buttonStyle(.plain)
                }
            }
            .searchable(text: $query, prompt: "Поиск заметок")
            .navigationTitle("Заметки")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() } }
                ToolbarItem(placement: .primaryAction) { Button { open(nil) } label: { Image(systemName: "plus") } }
            }
            .sheet(isPresented: $editor) {
                NavigationStack {
                    Form {
                        TextField("Название", text: $title)
                        NativeMarkdownEditor(value: $content)
                        if let errorText { Text(errorText).foregroundStyle(.orange) }
                    }
                    .navigationTitle(selected == nil ? "Новая заметка" : "Заметка")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Отмена") { editor = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Готово") { Task { await save() } }.disabled(busy)
                        }
                    }
                }
            }
        }
        .task {
            do { notes = try await NativeAPI().loadNotes() }
            catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
            if !Task.isCancelled {
                if let initialNote { open(notes.first(where: { $0.id == initialNote.id }) ?? initialNote) }
                else if createOnOpen { open(nil) }
            }
        }
    }
    private func open(_ note: NativeStandaloneNote?) {
        selected = note; title = note?.title ?? ""; content = note?.content ?? ""; editor = true
    }
    private func save() async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do {
            let api = NativeAPI()
            let saved: NativeStandaloneNote
            if let selected { saved = try await api.updateNote(id: selected.id, title: title, content: content) }
            else { saved = try await api.createNote(title: title, content: content) }
            notes.removeAll { $0.id == saved.id }; notes.insert(saved, at: 0)
            editor = false; errorText = nil
        } catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
