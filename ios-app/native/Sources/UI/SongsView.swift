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
    @State private var exportURL: URL? // a song held: Export (owner, Dec 8)
    /// Undesignated's song folders (desktop ud-dirs, owner, Dec 7): nil shows every Undesignated song.
    @State private var folder: String?
    @State private var naming: (id: String?, name: String)?

    private func songs(_ H: [String: Col]) -> [Track] {
        var L = tab == "all" ? lib.cloud.tracks.sorted { $0.added > $1.added } : lib.undesignated
        if tab != "all", let f = lib.cloud.cutDirs.first(where: { $0.id == folder }) { let k = Set(f.ids); L = L.filter { k.contains($0.id) } }
        return query.isEmpty ? L : L.filter { Search.hit(query, $0.title, $0.artist, H[$0.id]?.name ?? "") }
    }
    /// The folder chips: All, each folder (hold: Rename, Delete), and New folder.
    @ViewBuilder private var folderChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("All", on: folder == nil) { folder = nil }
                ForEach(lib.cloud.cutDirs) { f in
                    chip(f.name + " · " + String(inUndes(f)), on: folder == f.id) { folder = f.id }
                        .contextMenu {
                            Button { naming = (f.id, f.name) } label: { Label("Rename", systemImage: "pencil") }
                            Button(role: .destructive) { if folder == f.id { folder = nil }; Task { await lib.apply(["op": "deleteCutFolder", "folderId": f.id]) } } label: { Label("Delete folder", systemImage: "trash") }
                        }
                }
                if !lib.guest {
                    Button { naming = (nil, "") } label: { Label("New folder", systemImage: "folder.badge.plus").font(.compass(15, .bold)) }
                        .buttonStyle(.plain).padding(.horizontal, 14).frame(height: 36).foregroundStyle(t.ink2)
                        .overlay(Capsule().strokeBorder(t.line, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                }
            }
        }
    }
    private func inUndes(_ f: CloudLibrary.CutDir) -> Int { let u = Set(lib.undesignated.map(\.id)); return f.ids.filter(u.contains).count }
    private func chip(_ name: String, on: Bool, _ tap: @escaping () -> Void) -> some View {
        Button(action: tap) { Text(name).font(.compass(15, .bold)).lineLimit(1) }
            .buttonStyle(.plain).padding(.horizontal, 14).frame(height: 36)
            .foregroundStyle(on ? t.segInk : t.ink2)
            .background { if on { SegPill() } else { Capsule().fill(t.field) } }
    }
    private func home(_ tr: Track) -> Col? { lib.cloud.cols.first { !$0.isFolder && ($0.tracks + $0.cuts + $0.inst).contains(tr.id) } }
    /// The songs as queue items with their project's cover (the player and the lock screen show it), one lookup per project.
    @MainActor private func items(_ L: [Track]) async -> [QueueItem] {
        let H = Search.homes(lib.cloud.cols)
        // every project's cover in one lookup (links already fetched come from memory), not one round trip per project
        var seen: Set<String> = []
        var keys: [String] = []
        for tr in L { if let id = H[tr.id]?.cover, !seen.contains(id) { seen.insert(id); keys.append("art:" + id) } }
        var links: [String: URL] = [:]
        if !keys.isEmpty { links = await lib.links(keys) }
        var out: [QueueItem] = []
        for tr in L {
            let c = H[tr.id]
            var art: URL? = nil
            if let id = c?.cover { art = links["art:" + id] ?? lib.keptCoverURL(id) }
            out.append(Offline.item(tr, in: c, art: art))
        }
        return out
    }

    var body: some View {
        let H = Search.homes(lib.cloud.cols)
        VStack(alignment: .leading, spacing: 12) {
            // the app's own switch, as on the Library
            Segmented(items: [("undes", "Undesignated · \(lib.undesignated.count)"), ("all", "All songs · \(lib.cloud.tracks.count)")], value: $tab)
            // one short line, not a paragraph (owner, Dec 7: less convoluted screens); the ⋯ menu says the rest
            Text(tab == "all" ? "Newest first." : "Not on any project's tracklist.")
                .font(.compass(14)).foregroundStyle(t.ink3)
            if tab != "all" && (!lib.guest || !lib.cloud.cutDirs.isEmpty) { folderChips }
            let L = songs(H)
            LazyVStack(spacing: 0) {
                ForEach(Array(L.enumerated()), id: \.element.id) { i, tr in
                    HStack(spacing: 12) {
                        Button { Task { @MainActor in Player.shared.play(await items(L), at: i) } } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "play.fill").font(.system(size: 14, weight: .bold)).foregroundStyle(t.ink3).frame(width: 28)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(tr.title.isEmpty ? "Untitled" : tr.title).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(1)
                                    Text([tr.artist, H[tr.id]?.name ?? "Library only"].filter { !$0.isEmpty }.joined(separator: " · "))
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
                        Button { Task { @MainActor in Player.shared.play(await items([tr])) } } label: { Label("Play", systemImage: "play.fill") }
                        Button { Task { @MainActor in Player.shared.addToQueue(await items([tr])) } } label: { Label("Add to queue", systemImage: "text.badge.plus") }
                        Button { Task { exportURL = await FileExport.song(tr) } } label: { Label("Export", systemImage: "square.and.arrow.up.on.square") }
                        if !lib.guest {
                            Button { Task { try? await lib.songToProject(tr, from: H[tr.id]) } } label: { Label("Make it a project", systemImage: "square.stack.3d.up") }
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
        .sheet(item: $exportURL) { u in ShareSheet(items: [u]) }
        .alert(naming?.id == nil ? "New folder" : "Rename folder", isPresented: Binding(get: { naming != nil }, set: { if !$0 { naming = nil } })) {
            TextField("Name", text: Binding(get: { naming?.name ?? "" }, set: { naming?.name = $0 }))
            Button(naming?.id == nil ? "Create" : "Save") {
                guard let n = naming else { return }
                let name = String(n.name.trimmingCharacters(in: .whitespaces).prefix(120))
                if let id = n.id { if !name.isEmpty { Task { await lib.apply(["op": "renameCutFolder", "folderId": id, "name": name]) } } }
                else { let id = Edits.newId(); Task { await lib.apply(["op": "newCutFolder", "folderId": id, "name": name.isEmpty ? "New folder" : name, "trackIds": [String](), "at": Int(Date().timeIntervalSince1970 * 1000)]); folder = id } }
                naming = nil
            }
            Button("Cancel", role: .cancel) { naming = nil }
        }
    }
}
