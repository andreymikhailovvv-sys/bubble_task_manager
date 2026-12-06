import Foundation

/// A pure text parser. It never invokes WebKit, loads a document or opens a URL.
/// Only known formatting tags are interpreted, and attributes are ignored
/// except for the checked state of the existing cross-client checklist markup.
enum NativeRichTextParser {
    struct Style: Equatable {
        var bold = false
        var italic = false
        var underline = false
        var strike = false
        var code = false
        var heading = 0
    }

    struct Run: Equatable {
        var text: String
        var style: Style
    }

    final class Document: NSObject {
        let runs: [Run]
        let plain: String
        init(_ runs: [Run]) {
            self.runs = runs
            self.plain = runs.map(\.text).joined().trimmingCharacters(in: .whitespacesAndNewlines)
        }
    }

    private static let cache: NSCache<NSString, Document> = {
        let cache = NSCache<NSString, Document>()
        cache.countLimit = 200
        cache.totalCostLimit = 4 * 1024 * 1024
        return cache
    }()
    private static let htmlPattern = try! NSRegularExpression(
        pattern: #"<(?:a|b|strong|i|em|u|s|del|h[1-6]|p|div|br|ul|ol|li|label|input|span|blockquote|pre|code|script|style|iframe|object|embed|svg|math|template)(?:\s[^>]*|/?)>"#,
        options: [.caseInsensitive])
    private static let blocked = try! NSRegularExpression(
        pattern: #"(?is)<(script|style|iframe|object|embed|svg|math|template)\b[^>]*>.*?(?:</\1\s*>|\z)"#)
    private static let tags = try! NSRegularExpression(
        pattern: #"(?is)<!--.*?(?:-->|\z)|<(/?)([a-z][a-z0-9]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>"#)
    private static let entities = try! NSRegularExpression(pattern: #"&(#(?:[0-9]{1,7}|[xX][0-9a-fA-F]{1,6})|[a-zA-Z][a-zA-Z0-9]{1,20});"#)
    private static let checked = try! NSRegularExpression(pattern: #"(?i)(?:^|\s)checked(?:\s|=|/?>)"#)
    private static let whitespace = try! NSRegularExpression(pattern: #"[ \t\r\n\f]+"#)
    private static let entityNames: [String: String] = [
        "amp":"&", "lt":"<", "gt":">", "quot":"\"", "apos":"'", "nbsp":"\u{00a0}",
        "ndash":"–", "mdash":"—", "hellip":"…", "laquo":"«", "raquo":"»",
        "ldquo":"“", "rdquo":"”", "lsquo":"‘", "rsquo":"’", "bull":"•",
        "copy":"©", "reg":"®", "trade":"™", "euro":"€", "times":"×", "minus":"−"
    ]

    static func isHTML(_ value: String) -> Bool {
        guard value.contains("<") else { return false }
        return htmlPattern.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)) != nil
    }

    static func escape(_ value: String) -> String {
        value.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }

    private static func decodeEntities(_ value: String) -> String {
        guard value.contains("&") else { return value }
        let source = value as NSString
        let matches = entities.matches(in: value, range: NSRange(location: 0, length: source.length))
        var parts: [String] = [], cursor = 0
        for match in matches {
            parts.append(source.substring(with: NSRange(location: cursor, length: match.range.location - cursor)))
            let key = source.substring(with: match.range(at: 1))
            var decoded = entityNames[key]
            if key.hasPrefix("#") {
                let digits = key.dropFirst()
                let hexadecimal = digits.first == "x" || digits.first == "X"
                if let number = UInt32(hexadecimal ? digits.dropFirst() : digits, radix: hexadecimal ? 16 : 10),
                   number != 0, let scalar = UnicodeScalar(number) {
                    decoded = String(scalar)
                }
            }
            parts.append(decoded ?? source.substring(with: match.range))
            cursor = NSMaxRange(match.range)
        }
        parts.append(source.substring(from: cursor))
        return parts.joined()
    }

    private static let markdownRules: [(NSRegularExpression, String)] = [
        (#"\[([^\]]+)\]\([^)]+\)"#, "<u>$1</u>"),
        (#"\*\*\*([^*]+)\*\*\*"#, "<strong><em>$1</em></strong>"),
        (#"\*\*([^*]+)\*\*"#, "<strong>$1</strong>"),
        (#"__([^_]+)__"#, "<strong>$1</strong>"),
        (#"(?<!\*)\*([^*]+)\*(?!\*)"#, "<em>$1</em>"),
        (#"(?<!_)_([^_]+)_(?!_)"#, "<em>$1</em>"),
        (#"~~(.+?)~~"#, "<s>$1</s>"),
        (#"`([^`]+)`"#, "<code>$1</code>")
    ].map { (try! NSRegularExpression(pattern: $0.0), $0.1) }
    private static let legacyEntity = try! NSRegularExpression(
        pattern: #"&amp;((?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,20});)"#)

    private static func markdownHTML(_ value: String) -> String {
        value.components(separatedBy: "\n").map { line in
            var body = escape(line)
            body = legacyEntity.stringByReplacingMatches(in: body, range: NSRange(body.startIndex..., in: body), withTemplate: "&$1")
            let hashes = body.prefix { $0 == "#" }.count
            let heading = (1...6).contains(hashes) && body.dropFirst(hashes).first == " "
            if heading { body = String(body.dropFirst(hashes + 1)) }
            else if body.hasPrefix("- ") || body.hasPrefix("* ") || body.hasPrefix("+ ") {
                body = "• " + body.dropFirst(2)
            } else if body.hasPrefix("&gt; ") {
                body = String(body.dropFirst(5))
            }
            for (pattern, replacement) in markdownRules {
                body = pattern.stringByReplacingMatches(in: body, range: NSRange(body.startIndex..., in: body), withTemplate: replacement)
            }
            if heading { return "<h\(hashes)>\(body)</h\(hashes)>" }
            return "<p>\(body.isEmpty ? "<br>" : body)</p>"
        }.joined()
    }

    static func document(_ value: String) -> Document {
        let key = value as NSString
        if let cached = cache.object(forKey: key) { return cached }
        let result: Document
        let html = isHTML(value)
        let markdown = value.contains(where: { "*_~#`[>&".contains($0) }) ||
            value.hasPrefix("- ") || value.hasPrefix("+ ") || value.contains("\n- ") || value.contains("\n+ ")
        if !html && !markdown {
            // Ordinary text does not need tokenization at all.
            result = Document(value.isEmpty ? [] : [Run(text: value, style: Style())])
        } else {
            result = Document(parseHTML(html ? value : markdownHTML(value)))
        }
        // Large documents are rendered once, not retained indefinitely.
        let cost = value.utf8.count + result.plain.utf8.count + result.runs.count * 96
        if cost <= 512 * 1024 { cache.setObject(result, forKey: key, cost: cost) }
        return result
    }

    struct Preview {
        let runs: [Run]
        let truncated: Bool
    }

    static func preview(_ value: String, characterLimit: Int, runLimit: Int) -> Preview {
        let document = document(value)
        var remaining = max(0, characterLimit)
        var runs: [Run] = []
        var truncated = false
        for run in document.runs {
            guard !Task.isCancelled, remaining > 0, runs.count < runLimit else {
                truncated = true
                break
            }
            let prefix = String(run.text.prefix(remaining))
            runs.append(Run(text: prefix, style: run.style))
            remaining -= prefix.count
            if prefix != run.text { truncated = true; break }
        }
        return Preview(runs: runs, truncated: truncated)
    }

    private static func parseHTML(_ html: String) -> [Run] {
        let clean = blocked.stringByReplacingMatches(in: html, range: NSRange(html.startIndex..., in: html), withTemplate: "")
        let source = clean as NSString
        var runs: [Run] = []
        var stack: [(String, Style)] = []
        var lists: [(tag: String, next: Int)] = []
        var style = Style()
        var cursor = 0
        var last: Character?
        var preDepth = 0
        func append(_ text: String) {
            guard !text.isEmpty else { return }
            runs.append(Run(text: text, style: style))
            last = text.last
        }
        func boundary() {
            if last != nil && last != "\n" { append("\n") }
        }
        func literal(_ range: NSRange) {
            guard range.length > 0 else { return }
            var value = source.substring(with: range)
            if preDepth == 0 {
                value = whitespace.stringByReplacingMatches(in: value, range: NSRange(value.startIndex..., in: value), withTemplate: " ")
                if last == nil || last == "\n" || last == " " {
                    if value.hasPrefix(" ") { value.removeFirst() }
                }
            }
            append(decodeEntities(value))
        }
        let blocks: Set<String> = ["p", "div", "label", "blockquote", "li", "pre", "h1", "h2", "h3", "h4", "h5", "h6"]
        let styled: Set<String> = ["b", "strong", "i", "em", "u", "a", "s", "del", "code", "pre", "h1", "h2", "h3", "h4", "h5", "h6"]
        for match in tags.matches(in: clean, range: NSRange(location: 0, length: source.length)) {
            literal(NSRange(location: cursor, length: match.range.location - cursor))
            cursor = NSMaxRange(match.range)
            guard match.range(at: 2).location != NSNotFound else { continue }
            let name = source.substring(with: match.range(at: 2)).lowercased()
            let closing = source.substring(with: match.range(at: 1)) == "/"
            if name == "br" && !closing { append("\n"); continue }
            if name == "input" && !closing {
                let raw = source.substring(with: match.range)
                let on = checked.firstMatch(in: raw, range: NSRange(raw.startIndex..., in: raw)) != nil
                append(on ? "☑ " : "☐ ")
                continue
            }
            if name == "ul" || name == "ol" {
                boundary()
                if closing {
                    if let index = lists.lastIndex(where: { $0.tag == name }) { lists.removeSubrange(index...) }
                } else { lists.append((name, 1)) }
                continue
            }
            if blocks.contains(name) { boundary() }
            if closing {
                if name == "pre" { preDepth = max(0, preDepth - 1) }
                if let index = stack.lastIndex(where: { $0.0 == name }) {
                    style = stack[index].1
                    stack.removeSubrange(index...)
                }
                continue
            }
            if name == "li" {
                if let index = lists.indices.last, lists[index].tag == "ol" {
                    append("\(lists[index].next). ")
                    lists[index].next += 1
                } else { append("• ") }
            }
            if styled.contains(name) {
                stack.append((name, style))
                switch name {
                case "b", "strong": style.bold = true
                case "i", "em": style.italic = true
                case "u", "a": style.underline = true
                case "s", "del": style.strike = true
                case "code", "pre": style.code = true
                default:
                    style.heading = Int(name.dropFirst()) ?? 0
                    style.bold = true
                }
                if name == "pre" { preDepth += 1 }
            }
        }
        literal(NSRange(location: cursor, length: source.length - cursor))
        // Closing block tags contribute one terminal separator, not an extra
        // editable paragraph. Preserve explicit internal empty paragraphs.
        if runs.last?.text == "\n" { runs.removeLast() }
        return runs
    }
}
