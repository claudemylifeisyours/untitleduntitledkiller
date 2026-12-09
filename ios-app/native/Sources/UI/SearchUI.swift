import SwiftUI

/// Search (owner, Dec 7: "there is no search button. add that"). One field look everywhere: the Library's search
/// (projects, albums and songs), the Songs folder and a project's songs.
enum Search {
    /// Every word typed is somewhere in the text (any order, case and accents ignored).
    static func hit(_ q: String, _ fields: String...) -> Bool {
        let words = q.split(separator: " ").map(String.init)
        guard !words.isEmpty else { return true }
        let hay = fields.joined(separator: " ")
        return words.allSatisfy { hay.range(of: $0, options: [.caseInsensitive, .diacriticInsensitive]) != nil }
    }
    /// Each song's project (the first that lists it), built once per screen draw instead of searched for every song.
    static func homes(_ cols: [Col]) -> [String: Col] {
        var m: [String: Col] = [:]
        for c in cols where !c.isFolder {
            for id in c.tracks + c.cuts + c.inst where m[id] == nil { m[id] = c }
        }
        return m
    }
}

/// The round search key (a magnifier), smaller than the page's main keys.
struct SearchKey: View {
    var size: CGFloat = 42
    var action: () -> Void
    var body: some View {
        Button(action: action) { Image(systemName: "magnifyingglass").font(.system(size: size * 0.4, weight: .bold)) }
            .buttonStyle(.key(size)).accessibilityLabel("Search")
    }
}

/// The search field: a magnifier, the text, a clear key, and Cancel to close it.
struct SearchField: View {
    @Binding var text: String
    var prompt = "Search"
    var cancel: (() -> Void)? = nil
    /// The keyboard comes up when it appears (not for the Library's bar, which is always there)
    var autoFocus = true
    @FocusState private var focused: Bool
    @Environment(\.theme) private var t
    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .bold)).foregroundStyle(t.ink3)
                TextField(prompt, text: $text).font(.compass(17)).focused($focused)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                if !text.isEmpty {
                    Button { text = "" } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 16)).foregroundStyle(t.ink3) }
                        .buttonStyle(.plain).accessibilityLabel("Clear")
                }
            }
            .padding(.horizontal, 14).frame(height: 42).modifier(Slot())
            // what shows through is blurred inside the bubble only, so the words read over any cover (owner, Dec 9)
            .background(.thinMaterial, in: Capsule())
            if let cancel {
                Button("Cancel") { text = ""; cancel() }.font(.compass(16, .bold)).foregroundStyle(t.ink2).buttonStyle(.plain)
            }
        }
        .onAppear { if autoFocus { focused = true } }
    }
}

/// The Library's search: projects, albums and songs together, as you type. A project or album opens its page; a song
/// plays (from its project when it has one).
struct LibrarySearch: View {
    var open: (AlbumRef) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    /// What is typed in the Library's search bar (owner, Dec 8: a full search bar on the Library, results in place of the shelf)
    var q: String

    private var projects: [Col] {
        lib.cloud.cols.filter { !$0.isFolder && !$0.isLocalAlbum && $0.archived != true && Search.hit(q, $0.name, $0.artistLine) }
    }
    private var albums: [Col] { lib.localAlbums.filter { Search.hit(q, $0.name, $0.artistLine) } }
    private var owned: [Owned] { lib.owned.filter { Search.hit(q, $0.title, $0.artist) } }
    private var songs: [Track] { Array(lib.cloud.tracks.filter { Search.hit(q, $0.title, $0.artist) }.prefix(60)) }

    var body: some View {
        let P = projects, A = albums, O = owned, S = songs, H = Search.homes(lib.cloud.cols)
        LazyVStack(alignment: .leading, spacing: 0) {
            if !P.isEmpty { head("Projects") }
            ForEach(P) { c in row(c.name, c.isCollab ? "Collaboration" + (c.artistLine.isEmpty ? "" : " · " + c.artistLine) : c.artistLine, icon: c.isCollab ? "person.2" : "square.stack.3d.up") { go(.col(c.id)) } }
            if !A.isEmpty || !O.isEmpty { head("Albums") }
            ForEach(O) { o in row(o.title, o.artist, icon: "opticaldisc") { go(.owned(o)) } }
            ForEach(A) { c in row(c.name, c.artistLine, icon: "opticaldisc") { go(.col(c.id)) } }
            if !S.isEmpty { head("Songs") }
            ForEach(S) { tr in
                row(tr.title.isEmpty ? "Untitled" : tr.title, [tr.artist, H[tr.id]?.name ?? "Library only"].filter { !$0.isEmpty }.joined(separator: " · "), icon: "music.note") {
                    // with its project's cover, so the player and the lock screen show it
                    let c = H[tr.id]
                    Task { @MainActor in
                        var art: URL? = nil
                        if let c { art = await lib.coverURL(c) }
                        Player.shared.play([Offline.item(tr, in: c, art: art)])
                    }
                }
            }
            if P.isEmpty && A.isEmpty && O.isEmpty && S.isEmpty {
                Text("Nothing matches “\(q)”.").font(.compass(16)).foregroundStyle(t.ink3).frame(maxWidth: .infinity).padding(.top, 40)
            }
        }
    }

    private func go(_ r: AlbumRef) { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil); open(r) }
    private func head(_ s: String) -> some View {
        Text(s).font(.compass(14, .heavy)).foregroundStyle(t.ink3).textCase(.uppercase).padding(.top, 16).padding(.bottom, 4)
    }
    private func row(_ title: String, _ sub: String, icon: String, tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.system(size: 16, weight: .bold)).foregroundStyle(t.ink3).frame(width: 28)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    if !sub.isEmpty { Text(sub).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }.padding(.vertical, 9).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

/// Collaborations (owner: "a child of Projects"): a small rectangular key under the Projects | Albums switch, with a
/// little elbow from Projects, so it reads as part of the Projects shelf.
struct CollabKey: View {
    var count: Int
    var action: () -> Void
    @Environment(\.theme) private var t
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "arrow.turn.down.right").font(.system(size: 12, weight: .heavy)).foregroundStyle(t.ink3)
                Text("Collaborations").font(.compass(14, .bold))
                if count > 0 { Text("\(count)").font(.compass(13, .heavy)).foregroundStyle(t.ink3) }
            }
            .foregroundStyle(t.ink2)
            .padding(.horizontal, 12).frame(height: 32)
            .modifier(Slot(radius: 9))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel("Collaborations, \(count)")
    }
}
