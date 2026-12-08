import Foundation

@main
struct RichTextParserChecks {
    static func main() {
        typealias Parser = NativeRichTextParser
        func check(_ input: String, _ expected: String) {
            let actual = Parser.document(input).plain
            precondition(actual == expected, "Expected \(String(reflecting: expected)), got \(String(reflecting: actual))")
        }

        check("", "")
        check("Обычный текст\nВторая строка", "Обычный текст\nВторая строка")
        check("<p>Описание &amp; задача</p><p>Следующая строка</p>", "Описание & задача\nСледующая строка")
        check("<h1>Заголовок</h1><p><strong>Жирный</strong> <em>курсив</em></p>", "Заголовок\nЖирный курсив")
        check("# Заголовок\n**Жирный** и *курсив*", "Заголовок\nЖирный и курсив")
        check("- один\n- два", "• один\n• два")
        check("<ol><li>Первый</li><li>Второй</li></ol>", "1. Первый\n2. Второй")
        check("<p>До</p><p><br></p><p>После</p>", "До\n\nПосле")
        check("<div><input type=\"checkbox\" checked>Готово</div><div><input type=\"checkbox\">План</div>", "☑ Готово\n☐ План")
        check("<p>&lt;пример&gt; &#x1F600; &nbsp; &amp;lt;</p>", "<пример> 😀 \u{00a0} &lt;")
        check("Текст &amp; продолжение", "Текст & продолжение")
        check("<p>Начало<script>bad()</script><img src=\"https://example.invalid/a\"> конец</p>", "Начало конец")
        check("<p><a href=\"javascript:bad()\">Ссылка</a></p>", "Ссылка")
        check("<p>До<style>bad", "До")

        let formatted = Parser.document("<h2>Раздел</h2><p><b><i>Важное</i></b> <u>подчеркнуто</u> <s>зачеркнуто</s></p>")
        precondition(formatted.runs.contains { $0.text == "Раздел" && $0.style.heading == 2 && $0.style.bold })
        precondition(formatted.runs.contains { $0.text == "Важное" && $0.style.bold && $0.style.italic })
        precondition(formatted.runs.contains { $0.text == "подчеркнуто" && $0.style.underline })
        precondition(formatted.runs.contains { $0.text == "зачеркнуто" && $0.style.strike })
        precondition(Parser.document("<p>cached</p>") === Parser.document("<p>cached</p>"))

        // Simulate searching a real list repeatedly; cached documents are
        // immutable and can be reused by background search and UI.
        let samples = (0..<150).map { "<p>Заметка \($0) <b>текст</b></p>" }
        for _ in 0..<20 {
            let matches = samples.filter { Parser.document($0).plain.contains("текст") }
            precondition(matches.count == samples.count)
        }
        let long = String(repeating: "<p><strong>Длинное описание</strong> и текст</p>", count: 500)
        let preview = Parser.preview(long, characterLimit: 1200, runLimit: 80)
        precondition(preview.truncated)
        precondition(preview.runs.count <= 80)
        precondition(preview.runs.map(\.text).joined().count <= 1200)
        precondition(Parser.document(long).plain.count > 1200)
        let short = Parser.preview("<p>Привет</p>", characterLimit: 1200, runLimit: 80)
        precondition(!short.truncated && short.runs.map(\.text).joined() == "Привет")
        print("Rich text parser regression checks passed")
    }
}
