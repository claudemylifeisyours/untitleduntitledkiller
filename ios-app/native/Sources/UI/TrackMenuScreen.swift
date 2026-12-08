import SwiftUI
import AVFoundation

/// The desktop's Track Menu… (owner, Dec 7): the song's own screen. Plain rows (owner, Dec 8: the folders that opened in
/// place were "hard to read on phone" and "convoluted"): Versions, Instrumentals and Alternates each open a page of their
/// own, where a file can be uploaded straight in (owner, Dec 8: "allow us to UPLOAD files directly to those folders").
/// Not here yet: uploading a project file, song folders and the Track Menu's own folders need worker ops (asked of Cosmo).
struct TrackMenuScreen: View {
    var track: Track
    var col: Col?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var details = false
    @State private var versions = false
    @State private var status = false
    @State private var busy: String?
    @State private var deleting = false
    /// the Instrumentals or Alternates page open
    @State private var page: String?
    @Environment(\.dismiss) private var dismiss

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
    private func count(_ n: Int, _ w: String) -> String { n == 0 ? "None" : "\(n) \(w)\(n == 1 ? "" : "s")" }

    var body: some View {
        let insts = LinkedSongs.Kind.inst.songs(of: tr, lib), alts = LinkedSongs.Kind.alt.songs(of: tr, lib)
        CompassSheet {
            // the path, as the desktop's: the project, then the song
            HStack(spacing: 6) {
                if let c = col { Text(c.name).foregroundStyle(t.ink3); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(t.ink3) }
                Text(tr.title).foregroundStyle(t.ink).lineLimit(1)
            }.font(.compass(16, .bold)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 12)
            // Status sits under Details here, not in the song's menu (owner, Dec 8; iOS only)
            MenuGroup(rows: [MenuRow(sym: "list.bullet.rectangle", title: "Details", note: "Credits, key, tempo, date", chevron: true) { details = true },
                             MenuRow(sym: "checkmark.circle", title: "Status", note: (tr.status ?? "demo").capitalized, chevron: true) { status = true }] + makeProjectRows + (lib.guest ? [] : [MenuRow(sym: "trash", title: "Delete song", danger: true) { deleting = true }]))
            if let b = busy { Text(b).font(.compass(14)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 6) }
            MenuGroup(rows: [MenuRow(sym: "waveform", title: "Versions / Replace Track", note: count(tr.versions.count + 1, "version"), chevron: true) { versions = true },
                             MenuRow(sym: "pianokeys", title: "Instrumentals", note: count(insts.count, "song"), chevron: true) { page = "inst" },
                             MenuRow(sym: "square.stack", title: "Alternates", note: count(alts.count, "song"), chevron: true) { page = "alt" }]
                      // the project file is linked on the computer; the phone shows which one
                      + (tr.daw.map { d in [MenuRow(sym: "desktopcomputer", title: "Project file", img: "daw-fl", note: d.file.isEmpty ? d.name : d.file) {}] } ?? []),
                      divider: false)
        }
        .sheet(isPresented: $details) { TrackDetails(track: tr).compassSheet() }
        .sheet(isPresented: $versions) { VersionsView(track: tr).compassSheet() }
        .deleteSong(tr, isPresented: $deleting, busy: $busy) { dismiss() }
        .sheet(isPresented: $status) { StatusPicker(track: tr).compassSheet() }
        .sheet(isPresented: Binding(get: { page != nil }, set: { if !$0 { page = nil } })) {
            LinkedSongs(track: tr, col: col, kind: page == "alt" ? .alt : .inst).compassSheet()
        }
    }
}

/// A song's Instrumentals or Alternates: the songs linked to it, each with Unlink; Upload puts a new file straight in,
/// linked; a song already in the library can be linked too.
struct LinkedSongs: View {
    enum Kind {
        case inst, alt
        /// The songs linked to `tr` this way (for an instrumental: also the songs it is the instrumental of).
        @MainActor func songs(of tr: Track, _ lib: Library) -> [Track] {
            switch self {
            case .inst: return tr.instOf.compactMap(lib.track) + lib.cloud.tracks.filter { $0.instOf.contains(tr.id) }
            case .alt: return (tr.altOf.flatMap(lib.track).map { [$0] } ?? []) + lib.cloud.tracks.filter { $0.altOf == tr.id }
            }
        }
    }
    var track: Track
    var col: Col?
    var kind: Kind
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var uploading = false
    @State private var busy: String?
    /// Picking a song to link: "down" (a song of this kind of this one), "up" (this is an instrumental of…)
    @State private var picking: String?

    private var tr: Track { lib.track(track.id) ?? track }
    private var name: String { kind == .inst ? "Instrumentals" : "Alternates" }
    private var noun: String { kind == .inst ? "instrumental" : "alternate take" }

    var body: some View {
        let id = tr.id
        CompassSheet {
            VStack(alignment: .leading, spacing: 2) {
                Text(name).font(.compass(23, .heavy)).foregroundStyle(t.ink)
                Text(tr.title).font(.compass(16)).foregroundStyle(t.ink3).lineLimit(1)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 12)
            if !lib.guest {
                MenuGroup(rows: [MenuRow(sym: "square.and.arrow.up", title: "Upload an \(noun)", note: "From Files") { uploading = true },
                                 MenuRow(sym: "link", title: "Link a song you already have", chevron: true) { picking = "down" }]
                          + (kind == .inst ? [MenuRow(sym: "arrow.uturn.up", title: "This is an instrumental of…", chevron: true) { picking = "up" }] : []))
            }
            if let b = busy { Text(b).font(.compass(15)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8) }
            let linked = rows(id)
            if linked.isEmpty {
                Text("No \(noun)s yet.").font(.compass(16)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(12)
            } else {
                MenuGroup(rows: linked, divider: false)
            }
        }
        .fileImporter(isPresented: $uploading, allowedContentTypes: [.audio]) { r in if case .success(let u) = r { upload(u) } }
        .sheet(isPresented: Binding(get: { picking != nil }, set: { if !$0 { picking = nil } })) {
            SongPicker(title: picking == "up" ? "\(tr.title) is an instrumental of" : "\(name) of \(tr.title)", exclude: id) { s in
                let up = picking == "up"
                picking = nil
                Task { await send(kind == .alt ? ["op": "linkAlt", "trackId": s.id, "songId": id] : up ? ["op": "linkInst", "trackId": id, "songId": s.id] : ["op": "linkInst", "trackId": s.id, "songId": id]) }
            }.compassSheet()
        }
    }

    private func rows(_ id: String) -> [MenuRow] {
        switch kind {
        case .inst:
            return tr.instOf.compactMap(lib.track).map { p in MenuRow(sym: "music.note", title: "Instrumental of " + p.title, note: "Unlink") { Task { await send(["op": "unlinkInst", "trackId": id, "songId": p.id]) } } }
                + lib.cloud.tracks.filter { $0.instOf.contains(id) }.map { i in MenuRow(sym: "pianokeys", title: i.title, note: "Unlink") { Task { await send(["op": "unlinkInst", "trackId": i.id, "songId": id]) } } }
        case .alt:
            return (tr.altOf.flatMap(lib.track).map { p in [MenuRow(sym: "square.stack", title: "Alternate of " + p.title, note: "Unlink") { Task { await send(["op": "unlinkAlt", "trackId": id]) } }] } ?? [])
                + lib.cloud.tracks.filter { $0.altOf == id }.map { a in MenuRow(sym: "square.stack", title: a.title, note: "Unlink") { Task { await send(["op": "unlinkAlt", "trackId": a.id]) } } }
        }
    }

    /// Sends the change and says so when the server turns it down (the Alternates links wait on a server update).
    @discardableResult private func send(_ op: [String: Any]) async -> Bool {
        do { try await Edits.send([op]); await lib.load(); return true }
        catch let e as API.Failure where e.status == 400 { busy = "This needs a Compass server update that is not out yet."; return false }
        catch { busy = error.localizedDescription; return false }
    }

    /// The file goes up as a new song in this song's project (its Instrumentals, or its Undesignated for an alternate
    /// take), then is linked to this song.
    private func upload(_ picked: URL) {
        let me = tr, c = col.flatMap { lib.col($0.id) }
        Task {
            busy = "Uploading the \(noun)…"
            do {
                let f = try ImportedFile.copy(picked)
                let d = (try? await AVURLAsset(url: f).load(.duration).seconds) ?? 0
                let title = f.deletingPathExtension().lastPathComponent
                let new = try await lib.addSong(file: f, title: title, artist: me.artist, dur: d, to: c?.id, place: kind == .inst ? "inst" : "cuts", reload: false)
                let ok = await send(kind == .inst ? ["op": "linkInst", "trackId": new, "songId": me.id] : ["op": "linkAlt", "trackId": new, "songId": me.id])
                if ok { busy = "\(title) is uploaded and linked." }
                else if kind == .alt { busy = "\(title) is uploaded to \(c == nil ? "your library" : "Undesignated"). Linking it as an alternate take needs a Compass server update that is not out yet." }
            } catch { busy = error.localizedDescription }
        }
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
