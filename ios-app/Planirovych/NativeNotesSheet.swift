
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
    var embedded = false
    private struct NoteRow: Identifiable {
        let note: NativeStandaloneNote
        let title: String
        let plain: String
        let preview: String
        var id: String { note.id }

        init(_ note: NativeStandaloneNote) {
            self.note = note
            title = NativeRichTextParser.document(note.title).plain
            plain = NativeRichTextParser.document(note.content).plain
            preview = String(plain.prefix(240))
        }
    }
    @State private var rows: [NoteRow] = []
    @State private var query = ""
    @State private var editor = false
    @State private var selected: NativeStandaloneNote?
    @State private var title = ""
    @StateObject private var richEditor = NativeRichEditorController()
    @State private var didOpen = false
    @State private var busy = false
    @State private var errorText: String?
    var body: some View {
        NavigationStack {
            List {
                if let errorText { Text(errorText).foregroundStyle(.orange) }
                ForEach(rows.filter { query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) || $0.plain.localizedCaseInsensitiveContains(query) }) { row in
                    Button { open(row.note) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(row.title.isEmpty ? "Без названия" : row.title).font(.headline)
                            Text(row.preview).font(.caption).lineLimit(2).foregroundStyle(.secondary)
                        }
                    }.buttonStyle(.plain)
                }
            }
            .searchable(text: $query, prompt: "Поиск заметок")
            .navigationTitle("Заметки")
            .toolbar {
                if !embedded {
                    ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() } }
                }
                ToolbarItem(placement: .primaryAction) { Button { open(nil) } label: { Image(systemName: "plus") } }
            }
            .refreshable { await load() }
            .sheet(isPresented: $editor) {
                NavigationStack {
                    VStack(spacing: 8) {
                        TextField("Название", text: $title).font(.title3.bold()).padding()
                        Divider()
                        NativeRichEditorSurface(controller: richEditor).id(richEditor.revision)
                        if let errorText { Text(errorText).font(.caption).foregroundStyle(.orange) }
                    }
                    .navigationTitle(selected == nil ? "Новая заметка" : "Заметка")
                    .navigationBarTitleDisplayMode(.inline)
                    .interactiveDismissDisabled(busy)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Отмена") { editor = false } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Готово") { Task { await save() } }.disabled(busy)
                        }
                    }
                }
                .presentationDetents([.large])
            }
        }
        .task {
            await load()
            if !Task.isCancelled && !didOpen {
                didOpen = true
                if let initialNote { open(rows.first(where: { $0.id == initialNote.id })?.note ?? initialNote) }
                else if createOnOpen { open(nil) }
            }
        }
    }
    private func load() async {
        do {
            let notes = try await NativeAPI().loadNotes()
            let worker = Task.detached(priority: .userInitiated) { notes.map { NoteRow($0) } }
            let prepared = await withTaskCancellationHandler(operation: { await worker.value }, onCancel: { worker.cancel() })
            try Task.checkCancellation()
            rows = prepared
            errorText = nil
        }
        catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
    private func open(_ note: NativeStandaloneNote?) {
        selected = note; title = note?.title ?? ""; richEditor.reset(note?.content ?? ""); editor = true
    }
    private func save() async {
        guard !busy else { return }
        busy = true; defer { busy = false }
        do {
            let api = NativeAPI()
            let content = richEditor.serialized()
            let saved: NativeStandaloneNote
            if let selected { saved = try await api.updateNote(id: selected.id, title: title, content: content) }
            else { saved = try await api.createNote(title: title, content: content) }
            rows.removeAll { $0.id == saved.id }; rows.insert(NoteRow(saved), at: 0)
            editor = false; errorText = nil
        } catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
