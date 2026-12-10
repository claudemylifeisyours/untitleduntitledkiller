import SwiftUI

/// The small menu of a project, an album or a folder (owner: "context should display like this, full menu can be
/// accessed with a button within it"): the ⋯ key opens it as an iPhone menu, and holding a Library card opens it next
/// to the card. "More options" opens the full menu.
struct QuickItem: Identifiable {
    var title: String
    var sym: String
    var danger = false
    var off = false
    var run: () -> Void
    var id: String { title }
}

/// What a pick in the small menu asks the screen to show next.
struct QuickAsk: Identifiable {
    enum Kind { case full, move, share, delete, disband, post }
    var kind: Kind
    var ref: AlbumRef
    var id: String { "\(kind)|" + ref.id }
}

@MainActor enum QuickMenu {
    /// The menu in sections (a line between each), as on the phone web app.
    /// `download`: the Library page's held cards also offer Download (owner, Dec 9: on that page only).
    static func sections(_ ref: AlbumRef, lib: Library, download: Bool = false, ask: @escaping (QuickAsk.Kind) -> Void) -> [[QuickItem]] {
        let more = QuickItem(title: "More options", sym: "ellipsis.circle") { ask(.full) }
        switch ref {
        case .folder(let id):
            guard id != FolderView.archivedId, let f = lib.col(id) else { return [] }
            // no Share folder until it works; Empty folder and Disband folder are one Ungroup, with no question first:
            // the projects go back to the Library and nothing is deleted (owner, Dec 8: simpler). A folder is never
            // deleted with its content (owner, Dec 7).
            return [[
                QuickItem(title: f.pinned == true ? "Unpin folder" : "Pin folder", sym: f.pinned == true ? "pin.slash" : "pin") {
                    Task { await lib.apply(["op": "pinProject", "colId": id, "on": f.pinned != true]) } },
                QuickItem(title: "Move folder", sym: "folder") { ask(.move) },
            ], [more], [QuickItem(title: "Ungroup", sym: "folder.badge.minus") {
                Task { await lib.apply(["op": "disbandFolder", "folderId": id]) } }]]
        case .owned(let o):
            let dl: [QuickItem] = download && AlbumDownload.needed(o) ? [QuickItem(title: "Download", sym: "arrow.down.circle") { AlbumDownload.owned(o) }] : []
            return [dl, [
                QuickItem(title: "Play", sym: "play.fill") { PlayActions.play(owned: o) },
                QuickItem(title: "Shuffle", sym: "shuffle") { PlayActions.play(owned: o, shuffle: true) },
                QuickItem(title: "Add to queue", sym: "text.badge.plus") { Player.shared.addToQueue(PlayActions.items(owned: o)) },
            ], [more]].filter { !$0.isEmpty }
        case .col(let id):
            guard let c = lib.col(id) else { return [] }
            let noun = c.isLocalAlbum ? "album" : "project"
            let editable = c.co == nil && c.archived != true
            var share: [QuickItem] = []
            if !lib.guest {
                // no Post to feed: Feed is not out yet (owner, Dec 8: simpler)
                share = [QuickItem(title: "Share \(noun)", sym: "link", off: (c.isLocalAlbum && c.verified) || ITunesMarks.isITunes(c.id)) { ask(.share) }]
            }
            // under Share (owner, Dec 9)
            if download && AlbumDownload.needed(c) { share.append(QuickItem(title: "Download", sym: "arrow.down.circle") { AlbumDownload.col(c) }) }
            var manage = [
                QuickItem(title: "Add to queue", sym: "text.badge.plus") { Task { Player.shared.addToQueue(await PlayActions.items(col: c)) } },
                QuickItem(title: c.pinned == true ? "Unpin \(noun)" : "Pin \(noun)", sym: c.pinned == true ? "pin.slash" : "pin") {
                    Task { await lib.apply(["op": "pinProject", "colId": c.id, "on": c.pinned != true]) } }]
            if editable && !c.isLocalAlbum { manage.append(QuickItem(title: "Move \(noun)", sym: "folder") { ask(.move) }) }
            if editable && !lib.guest && !ITunesMarks.isITunes(c.id) {
                manage.append(QuickItem(title: "Duplicate \(noun)", sym: "plus.square.on.square") {
                    Task { await lib.apply(["op": "duplicateProject", "colId": c.id, "newId": Edits.newId()]); await lib.load() } })
            }
            return [share, manage, [more], [QuickItem(title: "Delete \(noun)", sym: "trash", danger: true) { ask(.delete) }]].filter { !$0.isEmpty }
        }
    }
}

/// The small menu's items inside an iPhone menu (the ⋯ key).
struct QuickMenuItems: View {
    var sections: [[QuickItem]]
    var body: some View {
        ForEach(Array(sections.enumerated()), id: \.offset) { _, s in
            Section {
                ForEach(s) { it in
                    Button(role: it.danger ? .destructive : nil, action: it.run) { Label(it.title, systemImage: it.sym) }.disabled(it.off)
                }
            }
        }
    }
}

/// The same items as a small floating menu next to a held card (iOS has no way to open its own menu from a hold
/// that also rearranges cards).
struct QuickMenuList: View {
    var sections: [[QuickItem]]
    var close: () -> Void
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(sections.enumerated()), id: \.offset) { i, s in
                if i > 0 { Rectangle().fill(t.line).frame(height: 1).padding(.horizontal, 14).padding(.vertical, 4) }
                ForEach(s) { it in
                    Button {
                        close()
                        // after the menu has gone, so a sheet or a question can open
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { it.run() }
                    } label: {
                        HStack(spacing: 14) {
                            Image(systemName: it.sym).font(.system(size: 18, weight: .medium)).frame(width: 26)
                            Text(it.title).font(.compass(17)).lineLimit(1)
                            Spacer(minLength: 0)
                        }
                        .foregroundStyle(it.danger ? t.danger : t.ink)
                        .opacity(it.off ? 0.4 : 1)
                        .padding(.horizontal, 18).padding(.vertical, 11)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain).disabled(it.off)
                }
            }
        }
        .padding(.vertical, 8)
        .frame(width: 270)
    }
}

/// Shows what a pick asks for: the full menu, the folder picker, the share link, or the delete question.
struct QuickMenuHost: ViewModifier {
    @Binding var ask: QuickAsk?
    @EnvironmentObject private var lib: Library
    private var sheetAsk: Binding<QuickAsk?> {
        Binding(get: { ask.flatMap { [QuickAsk.Kind.full, .move, .share, .post].contains($0.kind) ? $0 : nil } }, set: { if $0 == nil { ask = nil } })
    }
    private var dialogShown: Binding<Bool> {
        Binding(get: { ask.map { $0.kind == .delete || $0.kind == .disband } ?? false }, set: { if !$0 { ask = nil } })
    }
    private var dialogTitle: String {
        guard let a = ask else { return "" }
        if a.kind == .disband, case .folder(let id) = a.ref { return "Disband \(lib.col(id)?.name ?? "this folder")?" }
        return lib.guest ? "Delete this from this iPhone? It cannot be undone." : "Delete \(name(a))?"
    }
    private func name(_ a: QuickAsk) -> String { if case .col(let id) = a.ref { return lib.col(id)?.name ?? "this" }; return "this" }
    /// Songs of this project saved on this iPhone for offline play (owner, Dec 8: delete asks cloud or device).
    private func downloads(_ id: String) -> [String] {
        (lib.col(id)?.tracks ?? []).compactMap(lib.track).map(\.fileKey).filter(Offline.shared.has)
    }
    func body(content: Content) -> some View {
        content
            .sheet(item: sheetAsk) { a in
                switch a.kind {
                case .move:
                    if case .col(let id) = a.ref, let c = lib.col(id) { FolderPicker(col: c) {}.compassSheet() }
                    else if case .folder(let id) = a.ref, let f = lib.col(id) { FolderPicker(col: f) {}.compassSheet() }
                case .share: if case .col(let id) = a.ref, let c = lib.col(id) { ShareLinkSheet(kind: .project(c)).compassSheet() }
                case .post: if case .col(let id) = a.ref, let c = lib.col(id) { FeedComposer(onPosted: { _ in }, draftCol: c).compassSheet() }
                default: AlbumMenu(ref: a.ref).compassSheet().menuDetents()
                }
            }
            .confirmationDialog(dialogTitle, isPresented: dialogShown, titleVisibility: .visible, presenting: ask) { a in
                if a.kind == .disband, case .folder(let id) = a.ref {
                    Button("Disband folder") { Task { await lib.apply(["op": "disbandFolder", "folderId": id]) } }
                } else if case .col(let id) = a.ref {
                    let keys = lib.guest ? [] : downloads(id)
                    if !keys.isEmpty {
                        Button("Remove download from this iPhone") { keys.forEach(Offline.shared.remove) }
                    }
                    Button(lib.guest ? "Delete" : "Delete from the cloud", role: .destructive) {
                        Task { await lib.apply(["op": "deleteProject", "colId": id]); keys.forEach(Offline.shared.remove) }
                    }
                }
            } message: { a in
                if a.kind == .disband { Text("The projects in it go back to your Library. Nothing is deleted from them.") }
                else if !lib.guest { Text("Delete from the cloud moves it to Recently deleted on your computer for 30 days. Remove download only frees the room on this iPhone; it stays in the cloud.") }
            }
    }
}

extension View {
    func quickMenuHost(_ ask: Binding<QuickAsk?>) -> some View { modifier(QuickMenuHost(ask: ask)) }
}
