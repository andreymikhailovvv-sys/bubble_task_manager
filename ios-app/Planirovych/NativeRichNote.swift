import SwiftUI
import UIKit

enum NativeRichNote {
    static func isHTML(_ value: String) -> Bool { NativeRichTextParser.isHTML(value) }
    static func escape(_ value: String) -> String { NativeRichTextParser.escape(value) }

    /// Compact rows and search never create UIKit views or attributed HTML.
    static func compactText(_ value: String) -> String { NativeRichTextParser.document(value).plain }

    private static func size(_ heading: Int) -> CGFloat {
        switch heading {
        case 1: return 30
        case 2: return 23
        case 3...6: return 19
        default: return 15
        }
    }

    static func attributed(_ value: String, dark: Bool) -> NSAttributedString {
        attributed(NativeRichTextParser.document(value))
    }

    static func attributed(_ document: NativeRichTextParser.Document) -> NSAttributedString {
        let output = NSMutableAttributedString(string: "")
        var styles: [NativeRichTextParser.Style: [NSAttributedString.Key: Any]] = [:]
        output.beginEditing()
        for run in document.runs {
            if let attributes = styles[run.style] {
                output.append(NSAttributedString(string: run.text, attributes: attributes))
                continue
            }
            let style = run.style
            let pointSize = size(style.heading)
            let base = style.code ? UIFont.monospacedSystemFont(ofSize: pointSize, weight: .regular) : UIFont.systemFont(ofSize: pointSize)
            var traits = base.fontDescriptor.symbolicTraits
            if style.bold { traits.insert(.traitBold) }
            if style.italic { traits.insert(.traitItalic) }
            let font = base.fontDescriptor.withSymbolicTraits(traits).map { UIFont(descriptor: $0, size: pointSize) } ?? base
            var attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.label]
            if style.underline { attributes[.underlineStyle] = NSUnderlineStyle.single.rawValue }
            if style.strike { attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
            styles[style] = attributes
            output.append(NSAttributedString(string: run.text, attributes: attributes))
        }
        output.endEditing()
        return output
    }

    static func formattedText(_ value: String) -> AttributedString {
        formattedText(NativeRichTextParser.document(value).runs)
    }

    static func formattedText(_ runs: [NativeRichTextParser.Run]) -> AttributedString {
        var output = AttributedString()
        for run in runs {
            let style = run.style
            var text = AttributedString(run.text)
            var font = Font.system(size: size(style.heading), weight: style.bold ? .bold : .regular, design: style.code ? .monospaced : .default)
            if style.italic { font = font.italic() }
            text.font = font
            if style.underline { text.underlineStyle = .single }
            if style.strike { text.strikethroughStyle = .single }
            output += text
        }
        return output
    }
}

/// A single native SwiftUI text view, not an unbounded UITextView measured
/// repeatedly by a Form. Equality prevents rebuilding on unrelated updates.
struct NativeRichNotePreview: View, Equatable {
    let value: String
    var body: some View {
        Text(NativeRichNote.formattedText(value))
            .foregroundStyle(.primary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .textSelection(.enabled)
    }
}


/// Only a small, non-selectable preview participates in the task list layout.
/// Parsing runs off the main actor; the full, unmodified source is opened in
/// the editor. The preview never causes a second sheet to be presented.
struct NativeTaskDescriptionPreview: View {
    let value: String
    @State private var rendered: AttributedString?
    @State private var renderedSource: String?
    @State private var truncated = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if value.isEmpty {
                Text("Добавь описание или заметки.")
                    .font(.caption).foregroundStyle(.secondary)
            } else if renderedSource == value, let rendered {
                Text(rendered)
                    .foregroundStyle(.primary)
                    .lineLimit(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if truncated {
                    Text("Открыть полное описание")
                        .font(.caption).foregroundStyle(.secondary)
                }
            } else {
                ProgressView().controlSize(.small)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .accessibilityLabel("Подготовка описания")
            }
        }
        .task(id: value) {
            let source = value
            // Prepare off-main even on a cold cache.
            let worker = Task.detached(priority: .userInitiated) {
                NativeRichTextParser.preview(source, characterLimit: 1200, runLimit: 80)
            }
            let preview = await withTaskCancellationHandler(operation: { await worker.value }, onCancel: { worker.cancel() })
            guard !Task.isCancelled else { return }
            rendered = NativeRichNote.formattedText(preview.runs)
            truncated = preview.truncated
            renderedSource = source
        }
    }
}
