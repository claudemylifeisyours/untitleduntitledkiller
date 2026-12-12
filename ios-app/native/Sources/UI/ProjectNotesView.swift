import SwiftUI

/// The songs Project Notes lists: the tracklist, then the project's folders (Undesignated, Alternates, Instrumentals).
enum ProjectNotes {
    static func songs(_ c: Col, _ lib: Library) -> [Track] {
        var seen = Set<String>()
        return (c.tracks + c.cuts + c.alt + c.inst).filter { seen.insert($0).inserted }.compactMap(lib.track)
    }
    /// A project's notes open in Project Notes; anything else (a local album, a song in no project) keeps the plain sheet.
    static func fits(_ c: Col?) -> Bool { c.map { !$0.isLocalAlbum && !$0.isFolder } ?? false }
}

/// Project Notes (owner, Dec 12): one note per song, kept in the song's own notes (the old Notes sheet moved in here).
/// ☰ opens a floating drawer of every song with Open Note or Add Note; ✕ closes. A note saves when you switch songs or close.
struct ProjectNotesView: View {
    var col: Col
    var start: String? = nil
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var cur: String?
    @State private var text = ""
    @State private var drawer = false
    @FocusState private var typing: Bool

    private var c: Col { lib.col(col.id) ?? col }
    private var songs: [Track] { ProjectNotes.songs(c, lib) }
    private var track: Track? { cur.flatMap(lib.track) }
    private func written(_ tr: Track) -> Bool { !((tr.id == cur ? text : tr.lyrics) ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    var body: some View {
        ZStack {
            t.ground.ignoresSafeArea()
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Button { save(); typing = false; withAnimation(.spring(duration: 0.3)) { drawer = true } } label: {
                        Image(systemName: "line.3.horizontal").font(.system(size: 20, weight: .bold)).frame(width: 44, height: 44)
                    }.accessibilityLabel("Songs")
                    Spacer()
                    Text("COMPASS MUSIC PLAYER").font(.compass(12, .bold)).tracking(2).foregroundStyle(t.ink3)
                    Spacer()
                    Button { save(); dismiss() } label: {
                        Image(systemName: "xmark").font(.system(size: 19, weight: .bold)).frame(width: 44, height: 44)
                    }.accessibilityLabel("Close")
                }.foregroundStyle(t.ink).padding(.horizontal, 8)
                Text("Project Notes").font(.compass(30, .heavy)).padding(.horizontal, 18).padding(.top, 10)
                Text("\(c.name) · \(songs.count) song\(songs.count == 1 ? "" : "s") · \(songs.filter(written).count) notes")
                    .font(.compass(15, .bold)).foregroundStyle(t.ink3).padding(.horizontal, 18).padding(.top, 2)
                if let tr = track {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(tr.title).font(.compass(22, .heavy)).lineLimit(2)
                        Text(tr.artist).font(.compass(14, .bold)).foregroundStyle(t.ink3)
                        TextEditor(text: $text).font(.compass(17)).scrollContentBackground(.hidden).focused($typing)
                            .padding(.horizontal, -5).padding(.top, 6)
                            .overlay(alignment: .topLeading) { if text.isEmpty { Text("Notes and lyrics for this song").font(.compass(17)).foregroundStyle(t.ink3).padding(.top, 14).allowsHitTesting(false) } }
                    }
                    .padding(18).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .island(18).padding(.horizontal, 12).padding(.top, 18).padding(.bottom, 12)
                } else {
                    Text(songs.isEmpty ? "This project has no songs yet." : "Pick a song from ☰ to write its note.")
                        .font(.compass(17, .bold)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            if drawer { songDrawer }
        }
        .foregroundStyle(t.ink)
        .onAppear {
            cur = start ?? songs.first(where: { !($0.lyrics ?? "").isEmpty })?.id
            text = track?.lyrics ?? ""
            if start == nil { drawer = true }
        }
        .onDisappear { save() }
    }

    /// The floating drawer: every song, numbered, with Open Note (written) or Add Note.
    private var songDrawer: some View {
        ZStack(alignment: .leading) {
            Color.black.opacity(0.45).ignoresSafeArea().onTapGesture { withAnimation(.spring(duration: 0.3)) { drawer = false } }
            VStack(alignment: .leading, spacing: 0) {
                Text("Songs").font(.compass(26, .heavy)).padding(.horizontal, 20).padding(.top, 20)
                Text("One note per song · \(songs.filter(written).count) of \(songs.count) written").font(.compass(14, .bold)).foregroundStyle(t.ink3)
                    .padding(.horizontal, 20).padding(.top, 2).padding(.bottom, 10)
                ScrollView {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(songs.enumerated()), id: \.element.id) { i, tr in
                            let has = written(tr)
                            Button { pick(tr.id) } label: {
                                HStack(spacing: 12) {
                                    Text(String(i + 1)).font(.compass(15, .bold)).foregroundStyle(t.ink3).frame(width: 24)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(tr.title).font(.compass(17, .bold)).lineLimit(1)
                                        Text(tr.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                                    }
                                    Spacer(minLength: 6)
                                    Text(has ? "Open Note" : "Add Note").font(.compass(14, .bold))
                                        .foregroundStyle(has ? Color.black : t.ink)
                                        .padding(.horizontal, 14).frame(height: 34)
                                        .background(Capsule().fill(has ? Color.white.opacity(0.94) : Color.clear))
                                        .overlay(Capsule().stroke(has ? Color.clear : t.ink, lineWidth: 1.5))
                                }
                                .padding(.horizontal, 16).frame(minHeight: 62)
                                .background(tr.id == cur ? t.ink.opacity(0.08) : Color.clear)
                                .contentShape(Rectangle())
                            }.buttonStyle(.plain)
                            .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top)
                        }
                    }
                }
            }
            .frame(maxWidth: 340, maxHeight: .infinity, alignment: .top)
            .island(26).padding(.leading, 10).padding(.vertical, 8)
            .transition(.move(edge: .leading).combined(with: .opacity))
        }
    }

    private func pick(_ id: String) {
        save()
        cur = id; text = lib.track(id)?.lyrics ?? ""
        Haptic.tick()
        withAnimation(.spring(duration: 0.3)) { drawer = false }
    }
    /// The same save the Notes sheet made: the song's notes (lyrics field), only when changed.
    private func save() {
        guard let tr = track, text != (tr.lyrics ?? "") else { return }
        let id: String = tr.id, lyrics: String = text
        Task { await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["lyrics": lyrics]]) }
    }
}
