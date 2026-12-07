import SwiftUI

/// The Library's Songs (the desktop's Songs button under the projects): Undesignated (songs on no project's tracklist:
/// drawer songs and Library-only imports) or All songs. Tap a song to play the list from it; ⋯ is the song's menu, with
/// Make it a project (songs are projects).
struct SongsList: View {
    /// What the folder's search field holds: only matching songs show (title, artist or project).
    var query = ""
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @AppStorage("lib.songsTab") private var tab = "undes"
    @State private var menuFor: Track?

    private var songs: [Track] {
        let L = tab == "all" ? lib.cloud.tracks.sorted { $0.added > $1.added } : lib.undesignated
        return query.isEmpty ? L : L.filter { Search.hit(query, $0.title, $0.artist, home($0)?.name ?? "") }
    }
    private func home(_ tr: Track) -> Col? { lib.cloud.cols.first { !$0.isFolder && ($0.tracks + $0.cuts + $0.inst).contains(tr.id) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Picker("Songs", selection: $tab) {
                Text("Undesignated · \(lib.undesignated.count)").tag("undes")
                Text("All songs · \(lib.cloud.tracks.count)").tag("all")
            }.pickerStyle(.segmented)
            Text(tab == "all" ? "Every song in your library, newest first." : "Songs that aren't on a project's tracklist. Make one a project, or add it to one, from its menu.")
                .font(.compass(14)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
            let L = songs
            LazyVStack(spacing: 0) {
                ForEach(Array(L.enumerated()), id: \.element.id) { i, tr in
                    HStack(spacing: 12) {
                        Button { Player.shared.play(L.map { Offline.item($0, in: home($0), art: nil) }, at: i) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "play.fill").font(.system(size: 14, weight: .bold)).foregroundStyle(t.ink3).frame(width: 28)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(tr.title.isEmpty ? "Untitled" : tr.title).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(1)
                                    Text([tr.artist, home(tr)?.name ?? "Library only"].filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                                }
                                Spacer(minLength: 0)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        Button { menuFor = tr } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).frame(width: 40, height: 40) }
                            .buttonStyle(.plain).foregroundStyle(t.ink2).accessibilityLabel("More for \(tr.title)")
                    }
                    .padding(.vertical, 6)
                    .contextMenu {
                        Button { Player.shared.play([Offline.item(tr, in: home(tr), art: nil)]) } label: { Label("Play", systemImage: "play.fill") }
                        Button { Player.shared.addToQueue([Offline.item(tr, in: home(tr), art: nil)]) } label: { Label("Add to queue", systemImage: "text.badge.plus") }
                        if !lib.guest {
                            Button { Task { try? await lib.songToProject(tr, from: home(tr)) } } label: { Label("Make it a project", systemImage: "square.stack.3d.up") }
                        }
                        Button { menuFor = tr } label: { Label("More…", systemImage: "ellipsis.circle") }
                    }
                    Divider().overlay(t.line)
                }
            }
            if L.isEmpty {
                Text(!query.isEmpty ? "No songs match “\(query)”." : tab == "all" ? "No songs yet." : "Every song is on a project's tracklist.").foregroundStyle(t.ink3).padding(.top, 20)
            }
        }
        .sheet(item: $menuFor) { tr in TrackMenu(track: tr, col: home(tr), art: nil).compassSheet().menuDetents() }
    }
}
