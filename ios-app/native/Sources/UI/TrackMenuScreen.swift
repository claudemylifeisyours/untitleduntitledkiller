import SwiftUI

/// The desktop's Track Menu… (owner, Dec 7): the song's own screen. Details, Versions, Project files, Instrumentals and
/// Alternates, each a folder that opens and closes. Only what the server keeps in step is here (details, versions,
/// linkInst/unlinkInst, linkAlt/unlinkAlt).
/// Not here yet: song folders, the Track Menu's own folders and a default project file need worker ops (asked of Cosmo).
struct TrackMenuScreen: View {
    var track: Track
    var col: Col?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var open: Set<String> = ["ver", "inst", "alt"]
    @State private var details = false
    @State private var versions = false
    @State private var status = false
    @State private var busy: String?
    @State private var deleting = false
    @Environment(\.dismiss) private var dismiss
    /// Picking a song to link: "inst" (an instrumental of this song), "instOf" (this is an instrumental of…), "alt".
    @State private var picking: String?

    private var tr: Track { lib.track(track.id) ?? track }
    /// Make it a project (moved here from the song's menu, owner, Dec 8; iOS only): a project of its own, type Single, named
    /// after the song. Not for a guest, a local album's or group project's song, or a single that is already just this song.
    private var makeProjectRows: [MenuRow] {
        if lib.guest { return [] }
        if let c = col, c.isLocalAlbum || c.co != nil || (c.type == "single" && c.tracks == [tr.id]) { return [] }
        return [MenuRow(sym: "square.stack.3d.up", title: "Make it a project") {
            busy = "Making the project…"
            Task { do { try await lib.songToProject(tr, from: col.flatMap { lib.col($0.id) }); busy = nil; dismiss() } catch { busy = FeedAPI.message(error, fallback: "The song could not be made a project. Please try again.") } } }]
    }
    private var instrumentals: [Track] { lib.cloud.tracks.filter { $0.instOf.contains(tr.id) } }
    private var instParents: [Track] { tr.instOf.compactMap(lib.track) }
    private var alternates: [Track] { lib.cloud.tracks.filter { $0.altOf == tr.id } }
    private var altParent: Track? { tr.altOf.flatMap(lib.track) }

    var body: some View {
        CompassSheet {
            // the path, as the desktop's: the project, then the song
            HStack(spacing: 6) {
                if let c = col { Text(c.name).foregroundStyle(t.ink3); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(t.ink3) }
                Text(tr.title).foregroundStyle(t.ink).lineLimit(1)
            }.font(.compass(16, .bold)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 12)
            // Status sits under Details here, not in the song's menu (owner, Dec 8; iOS only)
            MenuGroup(rows: [MenuRow(sym: "list.bullet.rectangle", title: "Details", note: "Credits, key, tempo, lyrics", chevron: true) { details = true },
                             MenuRow(sym: "checkmark.circle", title: "Status", note: (tr.status ?? "demo").capitalized, chevron: true) { status = true }] + makeProjectRows + (lib.guest ? [] : [MenuRow(sym: "trash", title: "Delete song", danger: true) { deleting = true }]))
            if let b = busy { Text(b).font(.compass(14)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 6) }
            fold("ver", "Versions / Replace Track", count: tr.versions.count + 1, word: "version") {
                MenuGroup(rows: [MenuRow(sym: "waveform", title: "Replace, choose, rename or delete versions", chevron: true) { versions = true }], divider: false)
            }
            fold("prj", "Project files", count: tr.daw == nil ? 0 : 1, word: "file") {
                if let d = tr.daw {
                    MenuGroup(rows: [MenuRow(sym: "desktopcomputer", title: d.name, img: "daw-fl", note: d.file.isEmpty ? "On your computer" : d.file) {}], divider: false)
                } else { empty("No project files yet. Link one in Compass Music Player on your computer.") }
            }
            fold("inst", "Instrumentals", count: instrumentals.count + instParents.count, word: "song") {
                MenuGroup(rows: instRows, divider: false)
            }
            fold("alt", "Alternates", count: altParent == nil ? alternates.count : 1, word: "song") {
                if let p = altParent {
                    MenuGroup(rows: [MenuRow(sym: "square.stack", title: "Alternate of " + p.title, note: "Unlink") { link(["op": "unlinkAlt", "trackId": tr.id]) }], divider: false)
                } else {
                    MenuGroup(rows: altRows, divider: false)
                }
            }
        }
        .sheet(isPresented: $details) { TrackDetails(track: tr).compassSheet() }
        .sheet(isPresented: $versions) { VersionsView(track: tr).compassSheet() }
        .deleteSong(tr, isPresented: $deleting, busy: $busy) { dismiss() }
        .sheet(isPresented: $status) { StatusPicker(track: tr).compassSheet() }
        .sheet(isPresented: Binding(get: { picking != nil }, set: { if !$0 { picking = nil } })) {
            SongPicker(title: picking == "alt" ? "Alternate take of \(tr.title)" : picking == "inst" ? "Instrumental of \(tr.title)" : "\(tr.title) is an instrumental of", exclude: tr.id) { s in
                switch picking {
                case "inst": link(["op": "linkInst", "trackId": s.id, "songId": tr.id])
                case "instOf": link(["op": "linkInst", "trackId": tr.id, "songId": s.id])
                default: link(["op": "linkAlt", "trackId": s.id, "songId": tr.id])
                }
                picking = nil
            }.compassSheet()
        }
    }

    private var instRows: [MenuRow] {
        let id = tr.id
        var r: [MenuRow] = []
        for p in instParents { r.append(MenuRow(sym: "music.note", title: "Instrumental of " + p.title, note: "Unlink") { link(["op": "unlinkInst", "trackId": id, "songId": p.id]) }) }
        for i in instrumentals { r.append(MenuRow(sym: "pianokeys", title: i.title, note: "Unlink") { link(["op": "unlinkInst", "trackId": i.id, "songId": id]) }) }
        if !lib.guest {
            r.append(MenuRow(sym: "plus", title: "Link an instrumental of this song…", chevron: true) { picking = "inst" })
            r.append(MenuRow(sym: "plus", title: "This is an instrumental of…", chevron: true) { picking = "instOf" })
        }
        return r
    }
    private var altRows: [MenuRow] {
        var r: [MenuRow] = []
        for a in alternates { r.append(MenuRow(sym: "square.stack", title: a.title, note: "Unlink") { link(["op": "unlinkAlt", "trackId": a.id]) }) }
        if !lib.guest { r.append(MenuRow(sym: "plus", title: "Link an alternate take…", chevron: true) { picking = "alt" }) }
        return r
    }
    private func link(_ op: [String: Any]) { Task { await lib.apply(op); await lib.load() } }
    private func empty(_ s: String) -> some View {
        Text(s).font(.compass(14)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 8)
    }
    /// One folder: its name and count; tap to open or close it.
    @ViewBuilder private func fold<C: View>(_ key: String, _ name: String, count: Int, word: String, @ViewBuilder _ body: () -> C) -> some View {
        let on = open.contains(key)
        Button { withAnimation(.spring(duration: 0.3)) { if on { open.remove(key) } else { open.insert(key) } } } label: {
            HStack(spacing: 10) {
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .heavy)).rotationEffect(.degrees(on ? 90 : 0)).foregroundStyle(t.ink3).frame(width: 18)
                Image(systemName: "folder").font(.system(size: 18, weight: .semibold)).foregroundStyle(t.ink2)
                Text(name).font(.compass(17, .bold)).foregroundStyle(t.ink)
                Text("\(count) \(word)\(count == 1 ? "" : "s")").font(.compass(14)).foregroundStyle(t.ink3)
                Spacer()
            }.padding(.horizontal, 12).frame(minHeight: 48).contentShape(Rectangle())
        }.buttonStyle(.plain)
        if on { body().padding(.leading, 18) }
    }
}

/// Pick one song of the library (search by title, artist).
struct SongPicker: View {
    var title: String
    var exclude: String
    var pick: (Track) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var q = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.compass(18, .bold)).foregroundStyle(t.ink).padding(.horizontal, 16).padding(.top, 18)
            SearchField(text: $q, prompt: "Search songs").padding(.horizontal, 12)
            List(lib.cloud.tracks.filter { $0.id != exclude && (q.isEmpty || Search.hit(q, $0.title, $0.artist)) }.sorted { $0.added > $1.added }) { s in
                Button { pick(s) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.title).font(.compass(17, .bold)).foregroundStyle(t.ink)
                        if !s.artist.isEmpty { Text(s.artist).font(.compass(14)).foregroundStyle(t.ink3) }
                    }
                }.listRowBackground(Color.clear)
            }.listStyle(.plain).scrollContentBackground(.hidden)
        }
    }
}
