import SwiftUI

/// A project, a local album or a digital album, as the Library and the album page see it.
enum AlbumRef: Hashable, Identifiable {
    case col(String), owned(Owned), folder(String)
    var id: String { switch self { case .col(let i): "c:" + i; case .owned(let o): "o:" + o.id; case .folder(let i): "f:" + i } }
}

/// One card on a Library shelf.
enum LibItem: Identifiable {
    case folder(Col), userFolder(Col), col(Col), owned(Owned), archive(Int), loose(Int)
    var id: String { switch self { case .folder(let c), .userFolder(let c), .col(let c): "c:" + c.id; case .owned(let o): "o:" + o.id; case .archive: "archived"; case .loose: "loose" } }
    var ref: AlbumRef { switch self { case .folder(let c), .col(let c): .col(c.id); case .userFolder(let c): .folder(c.id); case .owned(let o): .owned(o); case .archive: .folder(FolderView.archivedId); case .loose: .folder(FolderView.songsId) } }
}

struct LibraryView: View {
    var openSide: () -> Void
    var openMessages: () -> Void
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var auth: Auth
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    enum Shelf: Hashable { case projects, albums }
    enum Sort: String, CaseIterable { case custom = "Your order", recent = "Recently added", name = "Name", artist = "Artist" }
    @AppStorage("lib.shelf") private var shelfRaw = 1
    @ObservedObject private var covers = CoverPrefs.shared
    @AppStorage("lib.sort") private var sortRaw = Sort.recent.rawValue
    @State private var path: [AlbumRef] = []
    @State private var showProfile = false
    @State private var showCard = false
    @State private var showSettings = false
    @State private var dragging = false
    /// The card held and let go: its small menu shows next to it. `ask` is what a pick in it opens next.
    @State private var quickRef: AlbumRef?
    @State private var ask: QuickAsk?

    /// The side the new shelf slides in from: the side its option sits on in the switch (owner: "when switching, animation
    /// should slide").
    @State private var slideFrom: Edge = .trailing

    /// A listener (Projects off in setup or Settings) only has Albums.
    private var shelf: Binding<Shelf> {
        Binding(get: { shelfRaw == 0 && mode.projects ? .projects : .albums }, set: { new in
            let old: Shelf = shelfRaw == 0 && mode.projects ? .projects : .albums
            guard new != old else { return }
            // the direction is set first, on its own, so the shelf going out leaves the other way; then the shelves swap
            slideFrom = Self.place(new) > Self.place(old) ? .trailing : .leading
            DispatchQueue.main.async { shelfRaw = new == .projects ? 0 : 1 }
        })
    }
    /// An option's place in the switch, in the order the owner arranged it (Projects first unless moved).
    private static func place(_ s: Shelf) -> Int {
        let order = UserDefaults.standard.stringArray(forKey: "seg.order.library.shelf") ?? ["Projects", "Albums"]
        return order.firstIndex(of: s == .projects ? "Projects" : "Albums") ?? (s == .projects ? 0 : 1)
    }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        // ☰ carries the notifications badge (the bell lives inside the ☰ menu, owner)
                        Button(action: openSide) { Image(systemName: "line.3.horizontal").font(.system(size: 18, weight: .bold)) }.buttonStyle(.key(42))
                            .overlay(alignment: .topTrailing) { if lib.newNotes > 0 { Badge(n: lib.newNotes).offset(x: 6, y: -4) } }
                        Text("Library").font(.compass(26, .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        Spacer()
                        // Messages takes the bell's old place, just left of the profile picture (not without an account)
                        if !auth.guest {
                            Button(action: openMessages) { Image(systemName: "message").font(.system(size: 18, weight: .semibold)) }.buttonStyle(.key(42))
                                .overlay(alignment: .topTrailing) { if lib.unread > 0 { Badge(n: lib.unread).offset(x: 6, y: -4) } }
                        }
                        Button { withAnimation(.spring(duration: 0.3)) { showCard.toggle() } } label: {
                            if auth.guest { GuestAvatar(size: 42) } else { ProfileAvatar(size: 42) }
                        }
                        .buttonStyle(.plain).accessibilityLabel(auth.guest ? "Not signed in" : "Account")
                    }
                    HStack {
                        if mode.projects { Segmented(items: [(.projects, "Projects"), (.albums, "Albums")], value: shelf, orderKey: "library.shelf").frame(width: 220) }
                        else { Text("Albums").font(.compass(20, .bold)) }
                        Spacer()
                        Menu {
                            Picker("Sort", selection: $sortRaw) { ForEach(Sort.allCases, id: \.rawValue) { Text($0.rawValue).tag($0.rawValue) } }
                        } label: { Image(systemName: "line.3.horizontal.decrease").font(.system(size: 16, weight: .bold)) }
                        .buttonStyle(.key(44)).accessibilityLabel("Sort")
                        // more: sorting and how covers show (art, CD or vinyl), for every item or each its own (owner)
                        Menu {
                            Section("Sort by") {
                                Picker("Sort", selection: $sortRaw) { ForEach(Sort.allCases, id: \.rawValue) { Text($0.rawValue).tag($0.rawValue) } }
                            }
                            Section("Show covers as") {
                                Picker("Covers", selection: $covers.global) { ForEach(CoverPrefs.Mode.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                            }
                        } label: { Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)) }
                        .buttonStyle(.key(44)).accessibilityLabel("More")
                    }
                    if let e = lib.error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
                    // hold a card (haptic) and slide it to rearrange; that switches the sort to Your order. Switching
                    // Projects | Albums slides the shelves: the new one comes in from its option's side as the old one leaves.
                    ZStack(alignment: .top) {
                    ReorderGrid(items: shelfItems, locked: Set(["archived", "loose"] + (lib.converted.map { ["c:" + $0.id] } ?? [])), dragging: $dragging,
                                onTap: { path.append($0.ref) },
                                onReorder: { ids in
                                    LibraryOrder.set(shelfKey, ids.filter { $0 != "archived" && $0 != lib.converted.map { "c:" + $0.id } })
                                    sortRaw = Sort.custom.rawValue
                                },
                                canMerge: { a, b in canJoin(a, b) },
                                onMerge: { a, b in join(a, b) },
                                mergeCell: { under, held in AnyView(MergePreview(under: under, held: held)) },
                                onHold: { item in quickRef = item.ref }) { item in
                        Group {
                            switch item {
                            case .folder(let c): FolderItemCard(kind: .songs(c))
                            case .userFolder(let f): FolderItemCard(kind: .projects(f))
                            case .archive: FolderItemCard(kind: .archive(lib.archived))
                            case .loose(let n): FolderCard(name: "Songs", count: n, unit: "song", tiles: [])
                            case .col(let c): ColCard(c: c)
                            case .owned(let o): OwnedCard(o: o)
                            }
                        }
                        // hold and let go: the small menu next to the card (owner: "context should display like this")
                        .popover(isPresented: Binding(get: { quickRef == item.ref }, set: { if !$0 { quickRef = nil } })) {
                            QuickMenuList(sections: QuickMenu.sections(item.ref, lib: lib) { k in ask = QuickAsk(kind: k, ref: item.ref) },
                                          close: { quickRef = nil })
                                .presentationCompactAdaptation(.popover)
                        }
                    }
                    .id(shelfKey)
                    .transition(.asymmetric(insertion: .move(edge: slideFrom), removal: .move(edge: slideFrom == .trailing ? .leading : .trailing)))
                    }
                    .animation(.spring(duration: 0.38, bounce: 0.1), value: shelfKey)
                    if lib.loading && lib.cloud.cols.isEmpty && lib.owned.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(40) }
                    // an empty shelf says what to do instead of showing nothing
                    if !lib.loading && shelfItems.isEmpty {
                        Text(shelf.wrappedValue == .projects ? "No projects yet. Tap + to start one." : "No albums yet. Tap + to import one.")
                            .font(.compass(17)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.top, 40)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 6)
            }
            .scrollDisabled(dragging)
            // a sideways swipe anywhere on the page switches Projects | Albums, either way (owner)
            .flickSideways { _ in
                guard mode.projects, !dragging else { return }
                UISelectionFeedbackGenerator().selectionChanged()
                withAnimation(.spring(duration: 0.3)) { shelf.wrappedValue = shelf.wrappedValue == .projects ? .albums : .projects }
            }
            .refreshable { await lib.load() }
            // the playing song's title was tapped: its page, on top of the Library (already open: stay)
            .onReceive(NotificationCenter.default.publisher(for: .compassOpenAlbum)) { n in
                guard let r = n.object as? AlbumRef, path.last != r else { return }
                path = [r]
            }
            .scrollContentBackground(.hidden)
            .background(t.ground.ignoresSafeArea())
            .navigationDestination(for: AlbumRef.self) { r in
                if case .folder(let id) = r { FolderView(id: id, open: { path.append($0) }) } else { AlbumView(ref: r) }
            }
            .toolbar(.hidden, for: .navigationBar)
            .onReceive(NotificationCenter.default.publisher(for: DemoMode.openAlbum)) { n in if let id = n.object as? String { path.append(.col(id)) } } // screenshots only
        }
        .overlay(alignment: .topTrailing) {
            if showCard {
                ZStack(alignment: .topTrailing) {
                    Color.clear.contentShape(Rectangle()).ignoresSafeArea()
                        .onTapGesture { withAnimation(.spring(duration: 0.25)) { showCard = false } }
                    Group {
                        if auth.guest {
                            GuestCard(openSettings: { withAnimation(.spring(duration: 0.25)) { showCard = false }; showSettings = true })
                        } else {
                            ProfileCard(
                                openProfile: { withAnimation(.spring(duration: 0.25)) { showCard = false }; showProfile = true },
                                openSettings: { withAnimation(.spring(duration: 0.25)) { showCard = false }; showSettings = true })
                        }
                    }
                    .padding(.top, 56).padding(.trailing, 14)
                    .transition(.scale(scale: 0.9, anchor: .topTrailing).combined(with: .opacity))
                }
            }
        }
        .sheet(isPresented: $showProfile) { ProfileView().compassSheet() }
        .quickMenuHost($ask)
        .onChange(of: auth.guest) { _, g in if !g { showCard = false } } // signed in from the card: the profile card next time
        .sheet(isPresented: $showSettings) { SettingsView().compassSheet() }
    }

    /// A project dropped on a project makes a folder of the two; a project dropped on a folder goes into it (owner).
    private func canJoin(_ a: String, _ b: String) -> Bool {
        guard shelf.wrappedValue == .projects, let x = shelfItems.first(where: { $0.id == a }), let y = shelfItems.first(where: { $0.id == b }) else { return false }
        if case .col = x { switch y { case .col, .userFolder: return true; default: return false } }
        return false
    }
    private func join(_ a: String, _ b: String) {
        let items = shelfItems
        guard case .col(let x)? = items.first(where: { $0.id == a }), let y = items.first(where: { $0.id == b }) else { return }
        var ops: [[String: Any]] = []
        switch y {
        case .userFolder(let f): ops = [["op": "moveIntoFolder", "colId": x.id, "folderId": f.id]]
        case .col(let c):
            let id = Edits.newId()
            // the desktop's and the web app's own form: the folder is made with the two projects in it, in one change
            let h = Int.random(in: 0..<360)
            ops = [["op": "newFolder", "col": ["id": id, "name": "New folder", "h1": h, "h2": (h + 70) % 360, "created": Int(Date().timeIntervalSince1970 * 1000)], "from": [x.id, c.id]]]
        default: return
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        Task { await lib.apply(ops) } // made here at once, with the cards moving into place (owner: animations)
    }

    private var shelfKey: String { shelf.wrappedValue == .projects ? "projects" : "albums" }
    /// The shelf in the chosen order. Your order: the one you made by hand (new ones first). Otherwise pinned first, then the sort.
    private var shelfItems: [LibItem] {
        var L: [LibItem]
        if shelf.wrappedValue == .projects { let inside = Set(lib.folders.flatMap(\.kids)); L = sorted(lib.folders.filter { !inside.contains($0.id) }).map { .userFolder($0) } + sorted(lib.projects).map { .col($0) } } // a folder inside another shows there, not here
        else { L = lib.owned.map { .owned($0) } + sorted(lib.localAlbums).map { .col($0) } }
        // a listener has no Projects shelf, so Converted by Compass sits with the albums
        if !mode.projects, let c = lib.converted { L.insert(.folder(c), at: 0) }
        if Sort(rawValue: sortRaw) == .custom { L = LibraryOrder.apply(shelfKey, L) }
        if shelf.wrappedValue == .projects, let c = lib.converted { L.insert(.folder(c), at: 0) }
        // songs in no project: their own card, first after Converted (owner: they did not show anywhere)
        if shelf.wrappedValue == .projects, !lib.loose.isEmpty { L.insert(.loose(lib.loose.count), at: lib.converted == nil ? 0 : 1) }
        // Archived is always the last card on the shelf (owner)
        if shelf.wrappedValue == .projects, !lib.archived.isEmpty { L.append(.archive(lib.archived.count)) }
        return L
    }

    private func sorted(_ cs: [Col]) -> [Col] {
        let pinned = cs.filter { $0.pinned == true }, rest = cs.filter { $0.pinned != true }
        let s: ([Col]) -> [Col] = { l in
            switch Sort(rawValue: sortRaw) ?? .recent {
            case .recent, .custom: l.sorted { ($0.created ?? 0) > ($1.created ?? 0) }
            case .name: l.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
            case .artist: l.sorted { $0.artistLine.localizedCaseInsensitiveCompare($1.artistLine) == .orderedAscending }
            }
        }
        return s(pinned) + s(rest)
    }
}

struct Avatar: View {
    var user: Auth.User?
    var size: CGFloat
    @Environment(\.theme) private var t
    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0x3a4660))
            Text(String((user?.name ?? "?").prefix(1)).uppercased()).font(.compass(size * 0.42, .heavy)).foregroundStyle(.white)
            if let p = user?.photo, let u = URL(string: p) { Cover(url: u, clearWhileLoading: true) }
        }.frame(width: size, height: size).clipShape(Circle()).overlay(Circle().stroke(t.line))
    }
}

/// A card: the cover with a round play key, then the title and the artist, never cut short (owner): a long name wraps
/// onto more lines. Badges sit right after the name: the green seal (verified), the red Apple Music badge (from
/// iTunes), the downloaded badge (every song is on this phone), the computer badge (songs only on your computer so far).
struct CardFrame<Art: View, Menu: View>: View {
    var title: String
    var sub: String
    var onComputerOnly = false
    /// The songs are in the account, their audio only on this iPhone (moved on the free plan, LocalMigration).
    var onThisPhone = false
    var badge: CardBadge? = nil
    var downloaded = false
    /// Whether a song in the queue is from this card (its key then shows pause while it plays).
    var playMatch: ((QueueItem) -> Bool)? = nil
    var play: () -> Void
    @ViewBuilder var art: Art
    @ViewBuilder var menu: Menu
    @Environment(\.theme) private var t
    private var titleText: Text {
        var x = Text(title)
        switch badge {
        // The seal's middle sits on the middle of the capitals (0.36 em above the baseline), as on the desktop (Cosmo, 48f9f1a);
        // a no-break space keeps it on the title's last line.
        case .verified: x = x + Text("\u{00A0}") + Text(Image(uiImage: VerifiedSealPic.image)).baselineOffset(0.36 * 16 - 0.3525 * 14) // white check on the green seal (owner)
        case .itunes: if let i = BadgeImages.itunes { x = x + Text(" ") + Text(Image(uiImage: i)).baselineOffset(-2) }
        case nil: break
        }
        if downloaded { x = x + Text("\u{00A0}") + Text(Image(systemName: "arrow.down.circle.fill")).foregroundColor(t.ink).font(.system(size: 14)).baselineOffset(0.36 * 16 - 0.3525 * 14) }
        if onComputerOnly { x = x + Text(" ") + Text(Image(systemName: "laptopcomputer")).foregroundColor(t.ink3).font(.system(size: 13, weight: .semibold)) }
        if onThisPhone { x = x + Text(" ") + Text(Image(systemName: "iphone")).foregroundColor(t.ink3).font(.system(size: 13, weight: .semibold)) }
        return x
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay { art }.clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(alignment: .bottomTrailing) {
                    CardPlayKey(match: playMatch, play: play)
                }
            HStack(alignment: .top, spacing: 6) {
                VStack(alignment: .leading, spacing: 3) {
                    // the badges flow right after the last word, as part of the name (owner's picture); the name
                    // takes the whole width up to ⋯, so a long one still fits on one line when it can
                    titleText.font(.compass(16, .bold)).lineLimit(4).minimumScaleFactor(0.85)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(sub).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                menu
            }
        }
    }
}

/// Badges that sit inside a line of text (Text(Image)): drawn once as pictures.
@MainActor enum BadgeImages {
    static let itunes: UIImage? = {
        let r = ImageRenderer(content: AppleMusicBadge(size: 16)); r.scale = UIScreen.main.scale; return r.uiImage
    }()
}

/// Downloaded: every song of it is on this phone. A filled badge the size of the verified seal.
struct DownloadedBadge: View {
    var size: CGFloat = 16
    @Environment(\.theme) private var t
    var body: some View {
        Image(systemName: "arrow.down.circle.fill").font(.system(size: size)).foregroundStyle(t.ink).accessibilityLabel("Downloaded")
    }
}

/// The songs are on your computer and not yet in your cloud.
struct ComputerBadge: View {
    var size: CGFloat = 16
    @Environment(\.theme) private var t
    var body: some View {
        Image(systemName: "laptopcomputer").font(.system(size: size * 0.8, weight: .semibold)).foregroundStyle(t.ink3).frame(height: size).accessibilityLabel("On your computer only")
    }
}

struct ColCard: View {
    @ObservedObject private var prefs = CoverPrefs.shared // a cover choice shows at once
    var c: Col
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @State private var art: URL?
    var body: some View {
        let tracks = lib.tracks(of: c)
        let onPhone: Bool = !lib.guest && !tracks.isEmpty && tracks.allSatisfy { LocalMigration.isOnThisPhone($0.fileKey) }
        let saved: Bool = !lib.guest && !tracks.isEmpty && tracks.allSatisfy { offline.has($0.fileKey) }
        CardFrame(title: c.name, sub: c.artistLine.isEmpty ? (c.isLocalAlbum ? "Local album" : "Project") : c.artistLine,
                  onComputerOnly: !c.tracks.isEmpty && tracks.isEmpty, onThisPhone: onPhone,
                  badge: ITunesMarks.isITunes(c.id) ? .itunes : nil, downloaded: saved, playMatch: { $0.colId == c.id },
                  play: { Task { await PlayActions.play(col: c) } }) {
            // the 3D case when it is this project's main cover (its page's 3D key), hovering only (owner)
            if CoverPrefs.shared.shown(AlbumRef.col(c.id).id) != .art {
                AlbumArt3D(ref: .col(c.id), art: art, still: true).id(prefs.shown(AlbumRef.col(c.id).id)) // a new choice redraws at once
            } else {
                Cover(url: art, key: c.cover.map { "art:" + $0 })
            }
        } menu: { AlbumMenuButton(ref: .col(c.id)) }
        .task(id: c.cover) { art = await lib.coverURL(c) }
    }
}

enum CardBadge { case verified, itunes }

/// The round key on a card: play, or pause while a song from this card plays (owner circled the key on the album
/// that was playing). It listens only to the song and play state, not the clock, so cards are not redrawn each tick.
struct CardPlayKey: View {
    var match: ((QueueItem) -> Bool)?
    var play: () -> Void
    @State private var mine = false
    @State private var playing = false
    private var on: Bool { mine && playing }
    var body: some View {
        Button { if mine { Player.shared.toggle() } else { play() } } label: {
            Image(systemName: on ? "pause.fill" : "play.fill").font(.system(size: 18)).offset(x: on ? 0 : 1.5)
                .contentTransition(.symbolEffect(.replace))
        }
        .buttonStyle(.roundOnArt(48)).padding(8).accessibilityLabel(on ? "Pause" : "Play")
        .playingNow(match, mine: $mine, playing: $playing)
    }
}

/// Whether the song that plays belongs to this card or page (mine), and whether it plays now. The player's values arrive
/// before they are set, so the song is read from the values that arrive, never from the player itself.
struct PlayingNow: ViewModifier {
    var match: ((QueueItem) -> Bool)?
    @Binding var mine: Bool
    @Binding var playing: Bool
    func body(content: Content) -> some View {
        content
            .onReceive(Player.shared.$index.combineLatest(Player.shared.$queue)) { i, q in
                let m = q.indices.contains(i) && (match?(q[i]) ?? false)
                if m != mine { withAnimation(.spring(duration: 0.25)) { mine = m } }
            }
            .onReceive(Player.shared.$playing) { p in
                if p != playing { withAnimation(.spring(duration: 0.25)) { playing = p } }
            }
    }
}
extension View {
    func playingNow(_ match: ((QueueItem) -> Bool)?, mine: Binding<Bool>, playing: Binding<Bool>) -> some View {
        modifier(PlayingNow(match: match, mine: mine, playing: playing))
    }
}

struct OwnedCard: View {
    @ObservedObject private var prefs = CoverPrefs.shared // a cover choice shows at once
    var o: Owned
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    var body: some View {
        CardFrame(title: o.title, sub: o.artist, badge: .verified,
                  downloaded: !o.songs.isEmpty && o.songs.indices.allSatisfy { offline.has(Offline.ownedKey(o, n: $0)) },
                  playMatch: { $0.release == o.release },
                  play: { PlayActions.play(owned: o) }) {
                    // the 3D case when it is this album's main cover, hovering only (owner)
                    if CoverPrefs.shared.shown(AlbumRef.owned(o).id) != .art { AlbumArt3D(ref: .owned(o), art: lib.coverURL(o), still: true).id(prefs.shown(AlbumRef.owned(o).id)) }
                    else { Cover(url: lib.coverURL(o)) }
                } menu: { AlbumMenuButton(ref: .owned(o)) }
    }
}

/// What a folder holds, for its four tiles: a cover, or a song file (shown as the iOS audio file icon).
enum FolderTile { case art(URL?), audio }

/// The card under a held project, while letting go would join them (owner, from the desktop): it shows as the folder
/// it will be, its own cover first and the held one going in next.
struct MergePreview: View {
    var under: LibItem
    var held: LibItem
    @EnvironmentObject private var lib: Library
    @State private var tiles: [FolderTile] = []
    var body: some View {
        FolderCard(name: name, count: count, unit: "project", tiles: tiles)
            .task { tiles = await load() }
    }
    private var name: String { if case .userFolder(let f) = under { return "Add to " + f.name }; return "New folder" }
    private var count: Int { if case .userFolder(let f) = under { return lib.kids(of: f).count + 1 }; return 2 }
    private func load() async -> [FolderTile] {
        var cols: [Col] = []
        switch under { case .userFolder(let f): cols = Array(lib.kids(of: f).prefix(3)); case .col(let c): cols = [c]; default: break }
        if case .col(let h) = held { cols.append(h) }
        var out: [FolderTile] = []
        for c in cols.prefix(4) { out.append(.art(await lib.coverURL(c))) }
        return out
    }
}

/// A folder: four tiles of what is inside (owner). Projects and albums show their covers; songs show the audio file icon.
struct FolderCard: View {
    var name: String
    var count: Int
    var unit = "song"
    var tiles: [FolderTile] = []
    /// The folder's ⋯ menu (owner: every card has its options), for the folders you make.
    var menu: AlbumRef? = nil
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay {
                    let cells = Array(tiles.prefix(4))
                    Grid(horizontalSpacing: 4, verticalSpacing: 4) {
                        ForEach(0..<2, id: \.self) { r in
                            GridRow { ForEach(0..<2, id: \.self) { c in tile(r * 2 + c < cells.count ? cells[r * 2 + c] : nil) } }
                        }
                    }.padding(6)
                }
                .compassSurface(RoundedRectangle(cornerRadius: 10, style: .continuous), theme: t, fill: t.panel)
            HStack(alignment: .top, spacing: 4) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(name).font(.compass(16, .bold)).lineLimit(4).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                    Text(count == 1 ? "1 " + unit : "\(count) \(unit)s").font(.compass(14)).foregroundStyle(t.ink3)
                }
                Spacer(minLength: 0)
                if let menu { AlbumMenuButton(ref: menu) }
            }
        }
    }
    @ViewBuilder private func tile(_ f: FolderTile?) -> some View {
        let shape = RoundedRectangle(cornerRadius: 6, style: .continuous)
        Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
            .overlay {
                switch f {
                case .art(let u): Cover(url: u)
                case .audio: ZStack { t.panel2; AudioFileIcon().padding(12) }
                case nil: t.panel2.opacity(0.5)
                }
            }
            .clipShape(shape)
    }
}

/// The audio file icon, as in the iOS Files app: a page with a turned corner and a music note.
struct AudioFileIcon: View {
    @Environment(\.theme) private var t
    var body: some View {
        ZStack {
            Image(systemName: "doc.fill").resizable().scaledToFit().foregroundStyle(Color(hex: 0xf2f2f4))
            Image(systemName: "music.note").resizable().scaledToFit().foregroundStyle(Color(hex: 0xfa2d48)).padding(.horizontal, 9).padding(.top, 12).padding(.bottom, 6)
        }
    }
}

/// A folder card that fills its tiles from what the folder holds.
struct FolderItemCard: View {
    enum Kind { case songs(Col), projects(Col), archive([Col]) }
    var kind: Kind
    @EnvironmentObject private var lib: Library
    @State private var tiles: [FolderTile] = []
    var body: some View {
        Group {
            switch kind {
            case .songs(let c): FolderCard(name: c.name, count: c.tracks.count + c.cuts.count + c.inst.count, tiles: tiles)
            case .projects(let f): FolderCard(name: f.name, count: lib.kids(of: f).count, unit: "project", tiles: tiles, menu: .folder(f.id))
            case .archive(let L): FolderCard(name: "Archived", count: L.count, unit: "item", tiles: tiles)
            }
        }
        .task(id: key) { tiles = await load() }
    }
    private var key: String {
        switch kind { case .songs(let c): "s" + c.id + "|\(c.tracks.count)|\(c.cuts.count)|\(c.inst.count)"; case .projects(let f): "p" + f.id + lib.kids(of: f).map(\.id).joined(); case .archive(let L): "a" + L.map(\.id).joined() }
    }
    private func load() async -> [FolderTile] {
        let cols: [Col]
        switch kind {
        case .songs(let c): return Array(repeating: .audio, count: min(4, c.tracks.count + c.cuts.count + c.inst.count))
        case .projects(let f): cols = lib.kids(of: f)
        case .archive(let L): cols = L
        }
        var out: [FolderTile] = []
        for c in cols.prefix(4) { out.append(.art(await lib.coverURL(c))) }
        return out
    }
}

/// Starting playback from anywhere.
@MainActor enum PlayActions {
    static func items(col c: Col) async -> [QueueItem] {
        let lib = Library.shared, art = await lib.coverURL(c)
        return lib.tracks(of: c).map { Offline.item($0, in: c, art: art) }
    }
    static func play(col c: Col, at i: Int = 0, shuffle: Bool = false) async {
        let q = await items(col: c); if !q.isEmpty { Player.shared.play(q, at: i, shuffled: shuffle) }
    }
    static func items(owned o: Owned) -> [QueueItem] { o.songs.enumerated().map { Offline.item(o, file: $0.element, n: $0.offset) } }
    static func play(owned o: Owned, at i: Int = 0, shuffle: Bool = false) { let q = items(owned: o); if !q.isEmpty { Player.shared.play(q, at: i, shuffled: shuffle) } }
}

/// A Library folder: its projects, in a grid like the Library's. Also Archived (archivedId): archived projects and
/// unpublished albums, kept as they were.
struct FolderView: View {
    static let archivedId = "__archived"
    static let songsId = "__songs"
    var id: String
    var open: (AlbumRef) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var menu: AlbumRef?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42))
                    Text(id == Self.archivedId ? "Archived" : id == Self.songsId ? "Songs" : lib.col(id)?.name ?? "Folder").font(.compass(24, .bold)).lineLimit(2).minimumScaleFactor(0.8)
                    Spacer()
                    if id != Self.archivedId && id != Self.songsId { AlbumMenuButton(ref: .folder(id), big: true) } // Archived is not a real folder: no menu
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 18) {
                    // folders inside this one (desktop nested folders): open like any folder
                    ForEach(items.filter(\.isFolder)) { f in
                        FolderItemCard(kind: .projects(f)).contentShape(Rectangle()).onTapGesture { open(.folder(f.id)) }
                            .contextMenu { Button { menu = .folder(f.id) } label: { Label("More…", systemImage: "ellipsis.circle") } }
                    }
                    ForEach(items.filter { !$0.isFolder }) { c in
                        ColCard(c: c).contentShape(Rectangle()).onTapGesture { open(.col(c.id)) }
                            // hold a card: its menu (owner: menus like every other version); a scroll is never held back
                            .contextMenu {
                                Button { open(.col(c.id)) } label: { Label("Open", systemImage: "arrow.up.forward.square") }
                                Button { Task { Player.shared.play(await PlayActions.items(col: c)) } } label: { Label("Play", systemImage: "play.fill") }
                                Button { Task { Player.shared.addToQueue(await PlayActions.items(col: c)) } } label: { Label("Add to queue", systemImage: "text.badge.plus") }
                                Divider()
                                if id == Self.archivedId {
                                    Button { Task { await lib.apply(["op": "archiveProject", "colId": c.id, "on": false]) } } label: { Label("Restore from Archived", systemImage: "tray.and.arrow.up") }
                                } else {
                                    Button { Task { await lib.apply(["op": "moveOutOfFolder", "colId": c.id]) } } label: { Label("Remove from folder", systemImage: "folder.badge.minus") }
                                    Button { Task { await lib.apply(["op": "archiveProject", "colId": c.id, "on": true]) } } label: { Label("Archive", systemImage: "archivebox") }
                                }
                                Button { menu = .col(c.id) } label: { Label("More…", systemImage: "ellipsis.circle") }
                            }
                    }
                }
                if id == Self.songsId {
                    let songs = lib.loose
                    ForEach(Array(songs.enumerated()), id: \.element.id) { i, tr in
                        Button { Player.shared.play(songs.map { Offline.item($0, in: nil, art: nil) }, at: i) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "music.note").font(.system(size: 16, weight: .semibold)).foregroundStyle(t.ink3).frame(width: 28)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(tr.title.isEmpty ? "Untitled" : tr.title).font(.compass(17, .bold)).lineLimit(1)
                                    if !tr.artist.isEmpty { Text(tr.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1) }
                                }
                                Spacer()
                            }.padding(.vertical, 8).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                    if songs.isEmpty { Text("Every song is in a project.").foregroundStyle(t.ink3).padding(.top, 20) }
                } else if items.isEmpty { Text(id == Self.archivedId ? "Nothing archived." : "No projects in this folder yet.").foregroundStyle(t.ink3).padding(.top, 20) }
            }.padding(.horizontal, 20).padding(.top, 6)
        }
        .background(t.ground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $menu) { r in AlbumMenu(ref: r).compassSheet().menuDetents() }
        // the folder was deleted (emptied, or from its menu): back to the Library
        .onChange(of: id != Self.archivedId && id != Self.songsId && lib.col(id) == nil) { _, gone in if gone { dismiss() } }
    }
    private var items: [Col] { id == Self.archivedId ? lib.archived : lib.col(id).map { lib.kids(of: $0) } ?? [] }
}

/// The verified seal as a picture: a white check on the green seal (in text, a symbol takes one colour, and the check
/// showed the page through it).
enum VerifiedSealPic {
    static let image: UIImage = {
        let cfg = UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold)
            .applying(UIImage.SymbolConfiguration(paletteColors: [.white, UIColor(red: 0x2f / 255, green: 0xcf / 255, blue: 0x4f / 255, alpha: 1)]))
        return UIImage(systemName: "checkmark.seal.fill", withConfiguration: cfg) ?? UIImage()
    }()
}
