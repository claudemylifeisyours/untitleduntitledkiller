import SwiftUI

/// Small pickers the menus open, as on the phone web app: another project (Move to, Add to), a folder (Move to folder,
/// with New folder…), and a song's status.

/// Every other project you can change (not folders, local albums, collabs or archived ones), as the web's edOther.
struct ProjectPicker: View {
    var title: String
    var exclude: String?
    /// a project offered first as "Here" (Duplicate's same-project copy)
    var first: Col? = nil
    /// rows above the projects (an import's Library only)
    var top: [(sym: String, title: String, run: () -> Void)] = []
    /// Create new project hands over here instead of asking a name (an import sets up the whole New project window)
    var onNew: (() -> Void)? = nil
    var pick: (Col) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var query = ""
    /// the folder opened, as the Library does (owner, Dec 8: the picker looks like the Library, folders with their covers)
    @State private var folder: Col?
    /// Create new project makes "Untitled project" at once and picks it (owner, Dec 8: simpler; renamed on its page)
    @State private var creating = false
    @State private var createError: String?
    private func canPick(_ c: Col) -> Bool { c.id != exclude && c.id != first?.id && !c.isFolder && !c.isLocalAlbum && c.archived != true && c.co == nil }
    private func byName(_ a: Col, _ b: Col) -> Bool { a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending }
    /// What a folder holds that can be picked, inside folders within it too.
    private func holds(_ f: Col) -> [Col] {
        lib.cloud.cols.filter { $0.parent == f.id && $0.archived != true }.flatMap { $0.isFolder ? holds($0) : (canPick($0) ? [$0] : []) }
    }
    /// The rows shown: every match while searching, else what sits in the open folder (or at the top), folders first.
    private var rows: [Col] {
        let q = query.trimmingCharacters(in: .whitespaces)
        if !q.isEmpty { return lib.cloud.cols.filter { canPick($0) && $0.name.localizedCaseInsensitiveContains(q) }.sorted(by: byName) }
        let here = lib.cloud.cols.filter { $0.parent == folder?.id || (folder == nil && $0.parent.map { lib.col($0) == nil } == true) }
        return here.filter { $0.isFolder && $0.archived != true && !holds($0).isEmpty }.sorted(by: byName) + here.filter(canPick).sorted(by: byName)
    }
    var body: some View {
        CompassSheet {
            HStack {
                if folder != nil {
                    Button { folder = folder.flatMap { $0.parent }.flatMap { lib.col($0) } } label: { Image(systemName: "chevron.left").font(.system(size: 15, weight: .bold)) }
                        .buttonStyle(.key(40)).accessibilityLabel("Back")
                }
                Text(folder?.name ?? title).font(.compass(23, .heavy)).lineLimit(2)
                Spacer()
            }.padding(.horizontal, 12).padding(.bottom, 10)
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .semibold)).foregroundStyle(t.ink3)
                TextField("Search your projects", text: $query).font(.compass(17)).autocorrectionDisabled()
            }
            .padding(.horizontal, 14).padding(.vertical, 12).slot().padding(.horizontal, 12).padding(.bottom, 10)
            if let f = first, folder == nil, query.isEmpty { PickRow(icon: "arrow.turn.down.right", title: "Here", sub: f.name) { pick(f); dismiss() } }
            if folder == nil, query.isEmpty {
                ForEach(top.indices, id: \.self) { i in PickRow(icon: top[i].sym, title: top[i].title, sub: nil) { top[i].run(); dismiss() } }
                if !lib.guest { PickRow(icon: "plus", title: "Create new project", sub: creating ? "Creating…" : nil) { if let onNew { onNew(); dismiss() } else { createNew() } } }
                if let e = createError {
                    Text(e).font(.compass(15)).foregroundStyle(t.danger).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 6)
                }
            }
            ForEach(rows) { c in
                if c.isFolder {
                    PickRow(c: c, sub: "\(holds(c).count) \(holds(c).count == 1 ? "project" : "projects")", mosaic: Array(holds(c).prefix(4))) { folder = c }
                } else {
                    PickRow(c: c, sub: c.artistLine.isEmpty ? c.kindLabel : c.artistLine) { pick(c); dismiss() }
                }
            }
            if rows.isEmpty && first == nil {
                Text(query.isEmpty ? "Make another project first." : "No projects match your search.").font(.compass(16)).foregroundStyle(t.ink2).padding(12)
            }
        }
        .menuDetents()
    }
    /// No name to type first (owner, Dec 8: simpler): "Untitled project" is made and picked; its name is changed on its
    /// page. A failure says so instead of closing silently.
    private func createNew() {
        guard !creating else { return }
        creating = true; createError = nil
        Task {
            do {
                let id = try await lib.newProject(name: "Untitled project")
                creating = false
                guard let c = lib.col(id) else { createError = "The project could not be created. Please try again."; return }
                pick(c); dismiss()
            } catch {
                creating = false
                createError = FeedAPI.message(error, fallback: "The project could not be created. Please try again.")
            }
        }
    }
}

/// A row of the project picker: the cover (or a folder's four covers, or a symbol), the name and a line under it.
private struct PickRow: View {
    var c: Col? = nil
    var icon: String? = nil
    var title: String = ""
    var sub: String?
    var mosaic: [Col] = []
    var tap: () -> Void
    @Environment(\.theme) private var t
    init(icon: String, title: String, sub: String?, tap: @escaping () -> Void) { self.icon = icon; self.title = title; self.sub = sub; self.tap = tap }
    init(c: Col, sub: String?, mosaic: [Col] = [], tap: @escaping () -> Void) { self.c = c; self.title = c.name; self.sub = sub; self.mosaic = mosaic; self.tap = tap }
    var body: some View {
        Button(action: tap) {
            HStack(spacing: 14) {
                Group {
                    if let icon { Image(systemName: icon).font(.system(size: 24, weight: .medium)).foregroundStyle(t.ink).frame(maxWidth: .infinity, maxHeight: .infinity).background(t.panel2) }
                    else if c?.isFolder == true {
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 4), GridItem(.flexible(), spacing: 4)], spacing: 4) {
                            ForEach(mosaic) { PickThumb(c: $0).aspectRatio(1, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous)) }
                        }.padding(5).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top).background(t.panel2)
                    }
                    else if let c { PickThumb(c: c) }
                }
                .frame(width: 58, height: 58).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.compass(18, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    if let sub, !sub.isEmpty { Text(sub).font(.compass(15)).foregroundStyle(t.ink3).lineLimit(1) }
                }
                Spacer(minLength: 0)
                if c?.isFolder == true { Image(systemName: "chevron.right").font(.system(size: 14, weight: .bold)).foregroundStyle(t.ink3) }
            }
            .padding(.horizontal, 12).padding(.vertical, 6).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// A project's cover, fetched when it shows.
private struct PickThumb: View {
    var c: Col
    @EnvironmentObject private var lib: Library
    @State private var art: URL?
    var body: some View {
        Cover(url: art, key: c.cover.map { "art:" + $0 }).task(id: c.cover) { art = await lib.coverURL(c) }
    }
}

/// Move a project into a folder, or make a new folder for it.
struct FolderPicker: View {
    var col: Col
    var done: () -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    /// Only like with like, as when dragging cards: project folders for projects, album folders of the same kind for albums.
    private var kind: String { col.isFolder ? lib.foldKind(col) : (col.isLocalAlbum ? "local" : "project") }
    var body: some View {
        CompassSheet {
            Text("Move \(col.name) to").font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            MenuGroup(rows: [MenuRow(sym: "folder.badge.plus", title: "New folder") { newFolder() }])
            MenuGroup(rows: lib.folders.filter { $0.id != col.parent && lib.foldKind($0) == kind && !Self.within($0.id, col.id, lib) }.map { f in
                MenuRow(sym: "folder", title: f.name, key: f.id) { send([["op": "moveIntoFolder", "colId": col.id, "folderId": f.id]]) }
            }, divider: false)
        }
        .menuDetents()
    }
    /// Made at once as "New folder" with this in it; no name to type first (owner, Dec 8: simpler). The folder is renamed
    /// by tapping its name on its page.
    private func newFolder() {
        let id = Edits.newId()
        let f: [String: Any] = ["id": id, "name": "New folder", "h1": Int.random(in: 0..<360), "h2": Int.random(in: 0..<360), "created": Int(Date().timeIntervalSince1970 * 1000), "fold": kind]
        send([["op": "newFolder", "col": f], ["op": "moveIntoFolder", "colId": col.id, "folderId": id]])
    }
    /// A folder can't go into itself or into a folder inside it.
    static func within(_ target: String, _ moving: String, _ lib: Library) -> Bool {
        var id: String? = target, seen = Set<String>()
        while let x = id, !seen.contains(x) {
            if x == moving { return true }
            seen.insert(x)
            id = lib.folders.first { $0.kids.contains(x) }?.id ?? lib.col(x)?.parent
        }
        return false
    }
    private func send(_ ops: [[String: Any]]) {
        Task {
            await lib.apply(ops) // here at once and animated; a folder it leaves empty is deleted (owner)
            dismiss(); done()
        }
    }
}

/// Demo, Unmixed or Final (the web's Status picker), ticked where it is now.
struct StatusPicker: View {
    var track: Track
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let cur = (lib.track(track.id) ?? track).status ?? "demo"
        CompassSheet {
            Text("Status").font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            MenuGroup(rows: ["demo", "unmixed", "final"].map { s in
                MenuRow(sym: s == cur ? "checkmark.circle.fill" : "circle", title: s.capitalized) {
                    Task { await lib.apply(["op": "setTrackMeta", "trackId": track.id, "fields": ["status": s]]); dismiss() } }
            }, divider: false)
        }
    }
}

/// The fields addTrack needs to put the same song on another project (the web's songTrack).
func trackPayload(_ t: Track) -> [String: Any] {
    ["id": t.id, "title": t.title, "artist": t.artist, "ext": t.ext, "dur": t.dur, "size": t.size, "added": t.added > 0 ? t.added : Date().timeIntervalSince1970 * 1000]
}

