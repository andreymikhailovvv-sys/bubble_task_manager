
import SwiftUI

struct NativeCollaborationMember: Decodable, Identifiable, Equatable {
    let userId: String
    let name: String
    let color: String
    let isOwner: Bool?
    var id: String { userId }
}
struct NativeSharedComment: Decodable, Identifiable {
    let id: String
    let authorName: String
    let authorColor: String?
    let parentCommentId: String?
    let content: String
    let createdAt: String
}
struct NativeSharedComments: Decodable { let comments: [NativeSharedComment] }

private func sharedColor(_ value: String?) -> Color {
    let raw = value?.trimmingCharacters(in: CharacterSet(charactersIn: "#")) ?? "8b5cf6"
    let rgb = UInt64(raw, radix: 16) ?? 0x8b5cf6
    return Color(red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255, blue: Double(rgb & 255) / 255)
}
struct NativeCreatorBadge: View {
    let name: String
    let color: String?
    var body: some View {
        Text(name).font(.caption2.weight(.medium)).foregroundStyle(sharedColor(color))
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background(sharedColor(color).opacity(0.12), in: Capsule())
    }
}
struct NativeCollaborationSheet: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var session: NativeWorkspaceSession
    let task: RemoteTask
    @State private var busy = false
    @State private var errorText: String?
    @State private var pending: String?
    @State private var inviteURL: URL?
    private var current: RemoteTask { session.tasks.first { $0.id == task.id } ?? task }
    var body: some View {
        NavigationStack {
            Form {
                Section("Приглашение") {
                    Button(inviteURL == nil ? "Создать ссылку-приглашение" : "Получить актуальную ссылку") {
                        Task { await perform { inviteURL = try await NativeAPI().createCollaborationInvite(id: task.id) } }
                    }
                    if let inviteURL { ShareLink(item: inviteURL) { Label("Поделиться ссылкой", systemImage: "square.and.arrow.up") } }
                }
                if current.isCollaborative == true {
                Section("Ваш цвет") {
                    HStack {
                        ForEach(["#8b5cf6","#ec4899","#06b6d4","#f97316","#22c55e","#eab308"], id: \.self) { color in
                            Button {
                                Task { await perform { try await NativeAPI().updateCollaboration(id: task.id, color: color) } }
                            } label: {
                                Circle().fill(sharedColor(color)).frame(width: 29, height: 29)
                                    .overlay { if current.collaborationColor == color { Circle().strokeBorder(.white, lineWidth: 3) } }
                            }.buttonStyle(.plain)
                        }
                    }
                }
                Section("Участники") {
                    ForEach(current.collaborationMembers ?? []) { member in
                        HStack {
                            NativeCreatorBadge(name: member.name + (member.isOwner == true ? " (создатель)" : ""), color: member.color)
                            Spacer()
                            if current.collaborationOwner == true && member.isOwner != true {
                                Button("Исключить", role: .destructive) { pending = member.userId }.buttonStyle(.borderless)
                            }
                        }
                    }
                }
                if current.collaborationOwner == true {
                    Button("Выключить совместный режим", role: .destructive) { pending = "disable" }
                }
                }
                if let errorText { Text(errorText).foregroundStyle(.orange) }
            }
            .disabled(busy)
            .navigationTitle("Настройки участников")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() } } }
            .confirmationDialog("Подтвердите изменение доступа", isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } })) {
                Button("Подтвердить", role: .destructive) {
                    guard let action = pending else { return }
                    pending = nil
                    Task {
                        await perform {
                            if action == "disable" { try await NativeAPI().disableCollaboration(id: task.id) }
                            else { try await NativeAPI().removeCollaborationMember(id: task.id, member: action) }
                        }
                        if action == "disable" && errorText == nil { dismiss() }
                    }
                }
                Button("Отмена", role: .cancel) { pending = nil }
            } message: { Text("Изменение влияет на доступ участников к общей задаче.") }
        }
    }
    private func perform(_ action: () async throws -> Void) async {
        guard !busy else { return }; busy = true; defer { busy = false }
        do { try await action(); await session.refresh(); errorText = nil }
        catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
struct NativeSharedCommentsSheet: View {
    let task: RemoteTask
    @ObservedObject var session: NativeWorkspaceSession
    @Environment(\.dismiss) private var dismiss
    @State private var comments: [NativeSharedComment] = []
    @State private var draft = ""
    @State private var reply: NativeSharedComment?
    @State private var busy = false
    @State private var errorText: String?
    var body: some View {
        NavigationStack {
            VStack(spacing: 8) {
                List(comments) { comment in
                    VStack(alignment: .leading, spacing: 5) {
                        NativeCreatorBadge(name: comment.authorName, color: comment.authorColor)
                        if let parent = comment.parentCommentId, let original = comments.first(where: { $0.id == parent }) {
                            Text("Ответ: " + original.authorName).font(.caption2).foregroundStyle(.secondary)
                        }
                        Text(comment.content).textSelection(.enabled)
                        Button("Ответить") { reply = comment }.font(.caption).buttonStyle(.borderless)
                    }
                }
                if let reply { HStack { Text("Ответ: " + reply.authorName).font(.caption); Spacer(); Button { self.reply = nil } label: { Image(systemName: "xmark") } }.padding(.horizontal) }
                if let errorText { Text(errorText).font(.caption).foregroundStyle(.orange) }
                HStack {
                    TextField("Комментарий", text: $draft, axis: .vertical).lineLimit(1...5)
                    Button { Task { await send() } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }
                        .disabled(busy || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }.padding()
            }
            .navigationTitle("Комментарии")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { dismiss() } }
                ToolbarItem(placement: .primaryAction) { Button { Task { await load() } } label: { Image(systemName: "arrow.clockwise") } }
            }
        }.task { await load() }
    }
    private func load() async {
        do {
            comments = try await NativeAPI().taskComments(id: task.id)
            try await NativeAPI().markTaskCommentsRead(id: task.id, last: comments.last?.id)
            await session.refresh(); errorText = nil
        } catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
    private func send() async {
        guard !busy else { return }; busy = true; defer { busy = false }
        do {
            let comment = try await NativeAPI().postTaskComment(id: task.id, content: draft, parent: reply?.id)
            if !comments.contains(where: { $0.id == comment.id }) { comments.append(comment) }
            draft = ""; reply = nil; await load()
        } catch { if !NativeCancellation.isExpected(error) { errorText = error.localizedDescription } }
    }
}
