import SwiftUI
import UIKit

@MainActor
final class NativeRichEditorController: ObservableObject {
    private(set) var original: String
    private(set) var revision = UUID()
    private var textView: UITextView?
    private var changed = false

    init(value: String = "") {
        original = value
    }

    func reset(_ value: String) {
        original = value
        changed = false
        textView = nil
        revision = UUID()
    }

    /// The controller owns the active draft, even if SwiftUI rebuilds its
    /// representable during a sheet transition or keyboard layout change.
    func attach(_ view: UITextView, document: NativeRichTextParser.Document) {
        if textView === view { return }
        let startedAt = NativeTaskPerformance.now
        defer { NativeTaskPerformance.record("rich editor attach", since: startedAt) }
        let previous = textView
        let draft = previous?.attributedText ?? NativeRichNote.attributed(document)
        let selection = previous?.selectedRange ?? NSRange(location: 0, length: 0)
        view.attributedText = draft
        view.typingAttributes = previous?.typingAttributes ?? [.font: UIFont.systemFont(ofSize: 15), .foregroundColor: UIColor.label]
        let count = view.textStorage.length
        let location = min(selection.location, count)
        view.selectedRange = NSRange(location: location, length: min(selection.length, count - location))
        textView = view
    }

    func markChanged() { changed = true }

    func toggle(_ trait: UIFontDescriptor.SymbolicTraits) {
        guard let view = textView else { return }
        let current = view.typingAttributes[.font] as? UIFont ?? UIFont.systemFont(ofSize: 15)
        let selected = view.selectedRange
        let first = selected.length > 0
            ? view.textStorage.attribute(.font, at: selected.location, effectiveRange: nil) as? UIFont : current
        let remove = first?.fontDescriptor.symbolicTraits.contains(trait) == true
        func font(_ old: UIFont) -> UIFont {
            var traits = old.fontDescriptor.symbolicTraits
            if remove { traits.remove(trait) } else { traits.insert(trait) }
            return old.fontDescriptor.withSymbolicTraits(traits).map { UIFont(descriptor: $0, size: old.pointSize) } ?? old
        }
        if selected.length == 0 {
            view.typingAttributes[.font] = font(current)
            return
        } else {
            var runs: [(NSRange, UIFont)] = []
            view.textStorage.enumerateAttribute(.font, in: selected) { value, range, _ in
                runs.append((range, font(value as? UIFont ?? current)))
            }
            view.textStorage.beginEditing()
            for (range, value) in runs { view.textStorage.addAttribute(.font, value: value, range: range) }
            view.textStorage.endEditing()
            view.selectedRange = selected
        }
        markChanged()
    }

    func decoration(_ key: NSAttributedString.Key) {
        guard let view = textView else { return }
        let range = view.selectedRange
        let existing = range.length > 0 ? view.textStorage.attribute(key, at: range.location, effectiveRange: nil) : view.typingAttributes[key]
        let value = (existing as? Int ?? 0) == 0 ? NSUnderlineStyle.single.rawValue : 0
        if range.length > 0 {
            view.textStorage.addAttribute(key, value: value, range: range)
            view.selectedRange = range
        } else { view.typingAttributes[key] = value; return }
        markChanged()
    }

    func heading(_ level: Int) {
        guard let view = textView else { return }
        let range = (view.text as NSString).paragraphRange(for: view.selectedRange)
        let size: CGFloat = level == 1 ? 30 : level == 2 ? 23 : level == 3 ? 19 : 15
        let font = UIFont.systemFont(ofSize: size, weight: level == 0 ? .regular : .bold)
        if range.length > 0 {
            view.textStorage.addAttribute(.font, value: font, range: range)
            view.selectedRange = NSRange(location: min(NSMaxRange(range), view.textStorage.length), length: 0)
        }
        view.typingAttributes[.font] = font
        if range.length > 0 { markChanged() }
    }

    func listPrefix(_ prefix: String) {
        guard let view = textView else { return }
        let start = (view.text as NSString).paragraphRange(for: view.selectedRange).location
        let text = view.text as NSString
        let paragraph = text.paragraphRange(for: view.selectedRange)
        if text.substring(with: paragraph).hasPrefix(prefix) {
            view.textStorage.deleteCharacters(in: NSRange(location: start, length: (prefix as NSString).length))
            view.selectedRange = NSRange(location: start, length: 0)
        } else {
            view.textStorage.insert(NSAttributedString(string: prefix, attributes: view.typingAttributes), at: start)
            view.selectedRange = NSRange(location: start + (prefix as NSString).length, length: 0)
        }
        markChanged()
    }

    func serialized() -> String {
        guard changed, let view = textView else { return original }
        let storage = view.attributedText ?? NSAttributedString(string: "")
        guard storage.length > 0 else { return "" }
        let text = storage.string as NSString
        var output: [String] = [], cursor = 0
        while cursor < text.length {
            let paragraph = text.paragraphRange(for: NSRange(location: cursor, length: 0))
            guard paragraph.length > 0 else { break }
            let raw = text.substring(with: paragraph)
            let line = String(raw.dropLast(raw.reversed().prefix(while: { $0.isNewline }).count))
            let length = (line as NSString).length
            let content = NSRange(location: paragraph.location, length: min(length, paragraph.length))
            let firstFont = storage.attribute(.font, at: cursor, effectiveRange: nil) as? UIFont
            let size = firstFont?.pointSize ?? 15
            let tag = size >= 28 ? "h1" : size >= 22 ? "h2" : size >= 18 ? "h3" : "p"
            var html: [String] = []
            storage.enumerateAttributes(in: content) { attributes, range, _ in
                var part = NativeRichNote.escape(text.substring(with: range))
                let traits = (attributes[.font] as? UIFont)?.fontDescriptor.symbolicTraits ?? []
                if traits.contains(.traitMonoSpace) && tag == "p" { part = "<code>\(part)</code>" }
                if traits.contains(.traitBold) && tag == "p" { part = "<strong>\(part)</strong>" }
                if traits.contains(.traitItalic) { part = "<em>\(part)</em>" }
                if (attributes[.underlineStyle] as? Int ?? 0) != 0 { part = "<u>\(part)</u>" }
                if (attributes[.strikethroughStyle] as? Int ?? 0) != 0 { part = "<s>\(part)</s>" }
                html.append(part)
            }
            output.append("<\(tag)>\(html.isEmpty ? "<br>" : html.joined())</\(tag)>")
            cursor = NSMaxRange(paragraph)
        }
        return output.joined()
    }
}

struct NativeRichEditorSurface: View {
    @ObservedObject var controller: NativeRichEditorController
    @State private var prepared: NativeRichTextParser.Document?
    @State private var preparedRevision: UUID?

    private var ready: Bool { prepared != nil && preparedRevision == controller.revision }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 19) {
                Menu {
                    Button("Обычный текст") { controller.heading(0) }
                    Button("Заголовок 1") { controller.heading(1) }
                    Button("Заголовок 2") { controller.heading(2) }
                    Button("Заголовок 3") { controller.heading(3) }
                } label: { Image(systemName: "textformat.size") }
                Button { controller.toggle(.traitBold) } label: { Image(systemName: "bold") }
                    .accessibilityLabel("Жирный")
                Button { controller.toggle(.traitItalic) } label: { Image(systemName: "italic") }
                    .accessibilityLabel("Курсив")
                Button { controller.decoration(.underlineStyle) } label: { Image(systemName: "underline") }
                    .accessibilityLabel("Подчеркнуть")
                Button { controller.decoration(.strikethroughStyle) } label: { Image(systemName: "strikethrough") }
                    .accessibilityLabel("Зачеркнуть")
                Menu {
                    Button("Маркированный список") { controller.listPrefix("• ") }
                    Button("Нумерованный список") { controller.listPrefix("1. ") }
                    Button("Чек-лист") { controller.listPrefix("☐ ") }
                } label: { Image(systemName: "list.bullet") }
                Spacer(minLength: 0)
            }
            .font(.system(size: 17, weight: .medium))
            .buttonStyle(.borderless)
            .padding(14)
            .background(Color(uiColor: .secondarySystemGroupedBackground))
            .disabled(!ready)
            Divider()
            Group {
                if ready, let prepared {
                    NativeRichTextView(controller: controller, document: prepared)
                        .id(controller.revision)
                } else {
                    ProgressView("Подготовка текста…")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 180, maxHeight: .infinity)
            .layoutPriority(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task(id: controller.revision) {
            let revision = controller.revision
            let source = controller.original
            let worker = Task.detached(priority: .userInitiated) {
                let startedAt = NativeTaskPerformance.now
                let document = NativeRichTextParser.document(source)
                NativeTaskPerformance.record("rich editor parse", since: startedAt)
                return document
            }
            // Let the presentation animation start before UIKit creates and
            // lays out the text system. Parsing overlaps that transition.
            do { try await Task.sleep(for: .milliseconds(300)) }
            catch { worker.cancel(); return }
            let document = await withTaskCancellationHandler(operation: { await worker.value }, onCancel: { worker.cancel() })
            guard !Task.isCancelled, revision == controller.revision else { return }
            prepared = document
            preparedRevision = revision
        }
    }
}

private struct NativeRichTextView: UIViewRepresentable {
    @ObservedObject var controller: NativeRichEditorController
    let document: NativeRichTextParser.Document
    func makeCoordinator() -> Coordinator { Coordinator(controller) }
    func makeUIView(context: Context) -> UITextView {
        // TextKit 2 lays out the visible viewport rather than the entire
        // document during scrolling and editing.
        let view = UITextView(usingTextLayoutManager: true)
        view.backgroundColor = .clear
        view.isScrollEnabled = true
        view.keyboardDismissMode = .interactive
        view.textContainerInset = UIEdgeInsets(top: 18, left: 16, bottom: 24, right: 16)
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        controller.attach(view, document: document)
        context.coordinator.revision = controller.revision
        view.delegate = context.coordinator
        return view
    }
    func updateUIView(_ uiView: UITextView, context: Context) {
        // Rehydrate only for a new document/controller. Do not overwrite
        // live edits, caret position or marked text during ordinary updates.
        if context.coordinator.controller !== controller || context.coordinator.revision != controller.revision {
            context.coordinator.controller = controller
            controller.attach(uiView, document: document)
            context.coordinator.revision = controller.revision
        }
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
        // Never ask UIKit to measure the document at infinite height.
        guard let width = proposal.width, let height = proposal.height,
              width.isFinite, height.isFinite else { return nil }
        return CGSize(width: width, height: height)
    }
    @MainActor
    final class Coordinator: NSObject, UITextViewDelegate {
        var controller: NativeRichEditorController
        var revision: UUID?
        init(_ controller: NativeRichEditorController) { self.controller = controller }
        func textViewDidChange(_ textView: UITextView) { controller.markChanged() }
    }
}

struct NativeRichEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onSave: (String) -> Void
    @StateObject private var controller: NativeRichEditorController
    var body: some View {
        NavigationStack {
            NativeRichEditorSurface(controller: controller)
                .navigationTitle("Редактирование")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button { onSave(controller.serialized()); dismiss() } label: {
                            Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(.green)
                        }.accessibilityLabel("Готово")
                    }
                }
        }
    }
    init(value: String, onSave: @escaping (String) -> Void) {
        self.onSave = onSave
        _controller = StateObject(wrappedValue: NativeRichEditorController(value: value))
    }
}
