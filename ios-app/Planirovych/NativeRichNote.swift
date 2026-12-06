import SwiftUI
import UIKit

/// Website notes store HTML, whereas native legacy notes can contain Markdown.
/// Only the site's formatting tags are reconstructed; no scripts, remote assets,
/// event attributes, CSS or executable links are handed to the HTML importer.
enum NativeRichNote {
    static func isHTML(_ value: String) -> Bool {
        value.range(of: #"<(?:a|b|strong|i|em|u|s|del|h[1-6]|p|div|br|ul|ol|li|label|input|span|blockquote|pre|code)(?:\s[^>]*)?/?>"#,
                    options: [.regularExpression, .caseInsensitive]) != nil
    }

    static func sanitized(_ source: String) -> String {
        let stripped = source.replacingOccurrences(
            of: #"(?is)<(script|style|iframe|object|embed|svg|math|template)\b[^>]*>.*?</\1\s*>"#,
            with: "", options: .regularExpression)
        let allowed: Set<String> = ["b","strong","i","em","u","s","del","h1","h2","h3","h4","h5","h6",
            "p","div","br","ul","ol","li","span","blockquote","pre","code"]
        guard let tags = try? NSRegularExpression(pattern: #"(?is)<!--.*?-->|<(/?)([a-z][a-z0-9]*)\b[^>]*>"#) else { return "" }
        let text = stripped as NSString
        let result = NSMutableString(string: stripped)
        for match in tags.matches(in: stripped, range: NSRange(location: 0, length: text.length)).reversed() {
            var replacement = ""
            if match.range(at: 2).location != NSNotFound {
                let name = text.substring(with: match.range(at: 2)).lowercased()
                let closing = text.substring(with: match.range(at: 1)) == "/"
                let raw = text.substring(with: match.range)
                if allowed.contains(name) {
                    replacement = "<" + (closing ? "/" : "") + name + ">"
                } else if name == "label" {
                    replacement = closing ? "</div>" : "<div>"
                } else if name == "input" && !closing {
                    replacement = raw.range(of: #"\bchecked\b"#, options: [.regularExpression, .caseInsensitive]) == nil ? "☐ " : "☑ "
                } else if name == "a" {
                    // Preserve visual link styling without allowing HTML to launch URLs.
                    replacement = closing ? "</u>" : "<u>"
                }
            }
            result.replaceCharacters(in: match.range, with: replacement)
        }
        // Re-tokenize to ensure malformed tags or leftover literal brackets cannot
        // be interpreted as new tags by Foundation's importer.
        let rebuilt = result as String
        let safeTag = #"</?(?:b|strong|i|em|u|s|del|h[1-6]|p|div|br|ul|ol|li|span|blockquote|pre|code)>"#
        guard let safe = try? NSRegularExpression(pattern: safeTag) else { return "" }
        let raw = rebuilt as NSString
        let matches = safe.matches(in: rebuilt, range: NSRange(location: 0, length: raw.length))
        var output = "", cursor = 0
        for match in matches {
            let literal = raw.substring(with: NSRange(location: cursor, length: match.range.location - cursor))
            output += literal.replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
            output += raw.substring(with: match.range)
            cursor = NSMaxRange(match.range)
        }
        output += raw.substring(from: cursor).replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
        return output
    }

    static func attributed(_ value: String, dark: Bool) -> NSAttributedString {
        let safe = sanitized(isHTML(value) ? value : markdownHTML(value))
        let color = dark ? "#f2f2f7" : "#1c1c1e"
        let html = """
        <html><head><meta charset="utf-8"><style>
        body { font-family: -apple-system, Helvetica, sans-serif; font-size: 15px; color: \(color); }
        p,div { margin: 0 0 5px 0; } h1,h2,h3 { margin: 8px 0 4px; }
        ul,ol { margin: 4px 0; padding-left: 22px; }
        </style></head><body>\(safe)</body></html>
        """
        if let formatted = try? NSAttributedString(data: Data(html.utf8),
            options: [.documentType: NSAttributedString.DocumentType.html,
                      .characterEncoding: String.Encoding.utf8.rawValue], documentAttributes: nil) {
            return formatted
        }
        return NSAttributedString(string: safe.replacingOccurrences(of: "<[^>]*>", with: "", options: .regularExpression),
                                  attributes: [.font: UIFont.preferredFont(forTextStyle: .body), .foregroundColor: UIColor.label])
    }

    static func escape(_ value: String) -> String {
        value.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }

    private static func markdownHTML(_ value: String) -> String {
        value.components(separatedBy: "\n").map { line in
            // Legacy notes may be unwrapped HTML entities. Preserve these
            // entities for one decoding pass; never turn them into active tags.
            var body = escape(line).replacingOccurrences(
                of: #"&amp;((?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|amp|lt|gt|quot|apos|nbsp);)"#,
                with: "&$1", options: .regularExpression)
            let patterns: [(String, String)] = [
                (#"\[([^\]]+)\]\([^)]+\)"#, "$1"),
                (#"\*\*([^*]+)\*\*"#, "<strong>$1</strong>"),
                (#"__([^_]+)__"#, "<strong>$1</strong>"),
                (#"(?<!\*)\*([^*]+)\*(?!\*)"#, "<em>$1</em>"),
                (#"(?<!_)_([^_]+)_(?!_)"#, "<em>$1</em>"),
                (#"~~(.+?)~~"#, "<s>$1</s>"),
                (#"`([^`]+)`"#, "<code>$1</code>")
            ]
            for (pattern, replacement) in patterns {
                body = body.replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
            }
            let hashes = body.prefix { $0 == "#" }.count
            if (1...6).contains(hashes), body.dropFirst(hashes).first == " " {
                return "<h\(hashes)>\(body.dropFirst(hashes + 1))</h\(hashes)>"
            }
            if body.hasPrefix("- ") || body.hasPrefix("* ") {
                return "<p>• \(body.dropFirst(2))</p>"
            }
            if body.hasPrefix("&gt; ") { return "<blockquote>\(body.dropFirst(5))</blockquote>" }
            return "<p>\(body.isEmpty ? "<br>" : body)</p>"
        }.joined()
    }

    static func compactText(_ value: String) -> String {
        attributed(value, dark: false).string.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

struct NativeRichNotePreview: UIViewRepresentable {
    let value: String
    @Environment(\.colorScheme) private var colorScheme

    final class Coordinator {
        var renderedValue: String?
        var dark: Bool?
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.backgroundColor = .clear
        view.isEditable = false
        view.isSelectable = true
        view.isScrollEnabled = false
        view.textContainerInset = .zero
        view.textContainer.lineFragmentPadding = 0
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }
    func updateUIView(_ view: UITextView, context: Context) {
        let dark = colorScheme == .dark
        guard context.coordinator.renderedValue != value || context.coordinator.dark != dark else { return }
        context.coordinator.renderedValue = value
        context.coordinator.dark = dark
        view.attributedText = NativeRichNote.attributed(value, dark: dark)
        view.invalidateIntrinsicContentSize()
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
        guard let width = proposal.width, width > 0 else { return nil }
        let size = uiView.sizeThatFits(CGSize(width: width, height: CGFloat.greatestFiniteMagnitude))
        return CGSize(width: width, height: ceil(size.height))
    }
}
