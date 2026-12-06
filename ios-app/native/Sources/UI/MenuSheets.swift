import SwiftUI

/// Small pickers the menus open, as on the phone web app: another project (Move to, Add to), a folder (Move to folder,
/// with New folder…), and a song's status.

/// Every other project you can change (not folders, local albums, collabs or archived ones), as the web's edOther.
struct ProjectPicker: View {
    var title: String
    var exclude: String?
    var pick: (Col) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    private var others: [Col] {
        lib.cloud.cols.filter { $0.id != exclude && !$0.isFolder && !$0.isLocalAlbum && $0.archived != true && $0.co == nil }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
    var body: some View {
        CompassSheet {
            Text(title).font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            if others.isEmpty { Text("Make another project first.").font(.compass(16)).padding(12) }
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
            MenuGroup(rows: lib.folders.filter { $0.id != col.parent }.map { f in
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
    private func send(_ ops: [[String: Any]]) {
        Task {
            if lib.guest { lib.applyGuest(ops) } else { do { try await Edits.send(ops) } catch { lib.error = error.localizedDescription }; await lib.load() }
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

/// A share link for a song or a whole project (the web's Share window, simplified): makes the link (or finds the one there
/// is), then Copy link and the system share sheet. A project link is a live album unless "Let them copy it" is on.
struct ShareLinkSheet: View {
    enum Kind { case track(Track, Col?), project(Col) }
    var kind: Kind
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var url: String?
    @State private var busy = false
    @State private var error: String?
    @State private var copyable = false
    @State private var shareOpen = false
    var body: some View {
        CompassSheet {
            Text("Share \(title)").font(.compass(23, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            if case .project = kind {
                Toggle("Let them copy it into their library", isOn: $copyable).font(.compass(16)).padding(.horizontal, 12).padding(.bottom, 6)
                    .onChange(of: copyable) { _, _ in url = nil }
                Text(copyable ? "They get their own copy of the project, with its files." : "A live album: they follow it and hear your changes; it can't be copied.")
                    .font(.compass(14)).foregroundStyle(t.ink3).padding(.horizontal, 12).padding(.bottom, 10)
            }
            if let u = url {
                Text(u).font(.compass(15)).foregroundStyle(t.accent).textSelection(.enabled).padding(12)
                MenuGroup(rows: [
                    MenuRow(sym: "doc.on.doc", title: "Copy link") { UIPasteboard.general.string = u; error = "Link copied." },
                    MenuRow(sym: "square.and.arrow.up", title: "Share…") { shareOpen = true }], divider: false)
            } else {
                MenuGroup(rows: [MenuRow(sym: "link", title: busy ? "Making the link…" : "Make link", off: busy) { make() }], divider: false)
            }
            if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.ink2).padding(12) }
        }
        .menuDetents()
        .sheet(isPresented: $shareOpen) { if let u = url, let link = URL(string: u) { ShareSheet(items: [link]) } }
    }
    private var title: String { switch kind { case .track(let tr, _): tr.title; case .project(let c): c.name } }
    private func item(_ tr: Track) -> [String: Any] {
        let d = tr.versions.first(where: { $0.id == tr.ver })?.dur ?? tr.dur
        return ["id": tr.id, "title": tr.title.isEmpty ? "Untitled" : tr.title, "key": tr.fileKey, "dur": Int(d.rounded())]
    }
    private func make() {
        var b: [String: Any] = ["skin": "dk"]
        switch kind {
        case .track(let tr, let c):
            b["kind"] = "track"; b["ref"] = tr.id; b["title"] = tr.title; b["artist"] = tr.artist.isEmpty ? (c?.artists.first ?? "") : tr.artist
            b["items"] = [item(tr)]; if let cv = c?.cover { b["cover"] = "art:" + cv }
        case .project(let c):
            let T = lib.tracks(of: c); if T.isEmpty { error = "Add songs first."; return }
            b["kind"] = "project"; b["ref"] = c.id; b["title"] = c.name; b["artist"] = c.artists.first ?? ""; b["items"] = T.map(item)
            b["mode"] = copyable ? "project" : "live"; if let cv = c.cover { b["cover"] = "art:" + cv }
        }
        busy = true; error = nil
        Task {
            do {
                let j = try await API.json("/v1/shares", method: "POST", body: b)
                url = (j["share"] as? [String: Any])?["url"] as? String
                if url == nil { error = (j["error"] as? String).map { $0 + " Your computer uploads them when it's on." } ?? "Couldn't make a link. Try again." }
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
