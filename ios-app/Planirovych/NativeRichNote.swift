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
        let output = NSMutableAttributedString(string: "")
        for run in NativeRichTextParser.document(value).runs {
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
            output.append(NSAttributedString(string: run.text, attributes: attributes))
        }
        return output
    }

    static func formattedText(_ value: String) -> AttributedString {
        var output = AttributedString()
        for run in NativeRichTextParser.document(value).runs {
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
