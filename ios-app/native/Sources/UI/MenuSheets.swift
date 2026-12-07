import SwiftUI

/// Small pickers the menus open, as on the phone web app: another project (Move to, Add to), a folder (Move to folder,
/// with New folder…), and a song's status.

/// Every other project you can change (not folders, local albums, collabs or archived ones), as the web's edOther.
struct ProjectPicker: View {
    var title: String
    var exclude: String?
    /// a project offered first as "Here" (Duplicate's same-project copy)
    var first: Col? = nil
    var pick: (Col) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    private var others: [Col] {
        lib.cloud.cols.filter { $0.id != exclude && $0.id != first?.id && !$0.isFolder && !$0.isLocalAlbum && $0.archived != true && $0.co == nil }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
    var body: some View {
        CompassSheet {
            Text(title).font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            if let f = first { MenuGroup(rows: [MenuRow(sym: "arrow.turn.down.right", title: "Here", note: f.name) { pick(f); dismiss() }], divider: !others.isEmpty) }
            else if others.isEmpty { Text("Make another project first.").font(.compass(16)).padding(12) }
            MenuGroup(rows: others.map { c in MenuRow(sym: "square.stack", title: c.name, key: c.id) { pick(c); dismiss() } }, divider: false)
        }.menuDetents()
    }
}

/// Move a project into a folder, or make a new folder for it.
struct FolderPicker: View {
    var col: Col
    var done: () -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @State private var naming = false
    @State private var name = ""
    var body: some View {
        CompassSheet {
            Text("Move \(col.name) to").font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            MenuGroup(rows: [MenuRow(sym: "folder.badge.plus", title: "New folder…") { name = ""; naming = true }])
            MenuGroup(rows: lib.folders.filter { $0.id != col.parent && !Self.within($0.id, col.id, lib) }.map { f in
                MenuRow(sym: "folder", title: f.name, key: f.id) { send([["op": "moveIntoFolder", "colId": col.id, "folderId": f.id]]) }
            }, divider: false)
        }
        .menuDetents()
        .alert("New folder", isPresented: $naming) {
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Make folder") {
                let id = Edits.newId(), n = name.trimmingCharacters(in: .whitespaces)
                let f: [String: Any] = ["id": id, "name": n.isEmpty ? "New folder" : n, "h1": Int.random(in: 0..<360), "h2": Int.random(in: 0..<360), "created": Int(Date().timeIntervalSince1970 * 1000)]
                send([["op": "newFolder", "col": f], ["op": "moveIntoFolder", "colId": col.id, "folderId": id]])
            }
        }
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
        }.presentationDetents([.medium])
    }
}

/// The fields addTrack needs to put the same song on another project (the web's songTrack).
func trackPayload(_ t: Track) -> [String: Any] {
    ["id": t.id, "title": t.title, "artist": t.artist, "ext": t.ext, "dur": t.dur, "size": t.size, "added": t.added > 0 ? t.added : Date().timeIntervalSince1970 * 1000]
}

