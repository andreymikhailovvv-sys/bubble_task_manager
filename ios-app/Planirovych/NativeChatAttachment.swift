
import SwiftUI
import UniformTypeIdentifiers

enum NativeChatAttachmentError: LocalizedError {
    case tooMany, tooLarge, unsupported
    var errorDescription: String? {
        switch self {
        case .tooMany: return "Можно прикрепить не более трёх файлов."
        case .tooLarge: return "Файл слишком большой (максимум 10 МБ)."
        case .unsupported: return "Этот формат файла не поддерживается."
        }
    }
}

struct NativeChatAttachment: Identifiable {
    let id = UUID()
    let name: String
    let mimeType: String
    let bytes: Data
    var payload: [String: Any] {
        ["name": name, "mimeType": mimeType, "size": bytes.count, "contentBase64": bytes.base64EncodedString()]
    }
    static func read(_ url: URL) throws -> Self {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let ext = url.pathExtension.lowercased()
        guard ["pdf","docx","xlsx","csv","txt","md","png","jpg","jpeg","webp"].contains(ext) else { throw NativeChatAttachmentError.unsupported }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 10_000_000 else { throw NativeChatAttachmentError.tooLarge }
        let data = try Data(contentsOf: url)
        guard data.count <= 10_000_000 else { throw NativeChatAttachmentError.tooLarge }
        return Self(name: url.lastPathComponent, mimeType: UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream", bytes: data)
    }
    static func display(_ text: String, _ files: [Self]) -> String {
        files.isEmpty ? text : text + "\n\n📎 Файлы: " + files.map(\.name).joined(separator: ", ")
    }
    static func split(_ text: String) -> (String, [String]) {
        guard let range = text.range(of: "\n\n📎 Файлы: ", options: .backwards) else { return (text, []) }
        return (String(text[..<range.lowerBound]), String(text[range.upperBound...]).components(separatedBy: ", "))
    }
}
struct NativeChatAttachmentTiles: View {
    @Binding var files: [NativeChatAttachment]
    var body: some View {
        if !files.isEmpty {
            ScrollView(.horizontal) {
                HStack {
                    ForEach(files) { file in
                        HStack {
                            Label(file.name, systemImage: "doc.fill").lineLimit(1).font(.caption)
                            Button { files.removeAll { $0.id == file.id } } label: { Image(systemName: "xmark.circle.fill") }
                                .buttonStyle(.plain)
                        }.padding(8).background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                    }
                }
            }.scrollIndicators(.hidden).padding(.horizontal, 12)
        }
    }
}
