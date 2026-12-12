import SwiftUI
import Combine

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
    @ObservedObject private var net = Net.shared
    @Environment(\.theme) private var t
    enum Shelf: Hashable { case projects, albums }
    enum Sort: String, CaseIterable { case custom = "Your order", recent = "Recently added", name = "Name", artist = "Artist" }
    @AppStorage("lib.shelf") private var shelfRaw = 1
    @ObservedObject private var covers = CoverPrefs.shared
    @AppStorage("lib.sort") private var sortRaw = Sort.recent.rawValue
    @State private var path: [AlbumRef] = []
    @State private var showProfile = false
    @State private var people: PeopleOpen? // the account card's counts: Friends, Followers, Following
    @State private var showCard = false
    @State private var showSettings = false
    @State private var dragging = false
    /// The card held and let go: its small menu shows next to it. `ask` is what a pick in it opens next.
    @State private var quickRef: AlbumRef?
    @State private var ask: QuickAsk?
    /// The Library's search bar under Projects | Albums (owner, Dec 8: a full search bar instead of the round key);
    /// while something is typed, the results stand in place of the shelf.
    @State private var query = UserDefaults.standard.string(forKey: "demoSearch") ?? "" // demoSearch: screenshots only
    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }
    /// Grid or list, each shelf its own (owner, Dec 8: "allow list view for projects and albums")
    /// List or grid, one choice for every shelf (owner, Dec 10: "make global"); it starts from the Projects shelf's old choice.
    @AppStorage(PageLayout.listKey) private var listAll = UserDefaults.standard.bool(forKey: "lib.list.projects")
    private var listView: Binding<Bool> { $listAll }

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
                            .accessibilityLabel("Menu").accessibilityValue(lib.newNotes > 0 ? "\(lib.newNotes) new" : "")
                            .overlay(alignment: .topTrailing) { if lib.newNotes > 0 { Badge(n: lib.newNotes).offset(x: 6, y: -4) } }
                        Text("Library").font(.compass(26, .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        Spacer()
                        // Messages takes the bell's old place, just left of the profile picture (not without an account)
                        if !auth.guest {
                            Button(action: openMessages) { Image(systemName: "message").font(.system(size: 18, weight: .semibold)) }.buttonStyle(.key(42))
                                .accessibilityLabel("Messages").accessibilityValue(lib.unread + lib.newNotes > 0 ? "\(lib.unread + lib.newNotes) new" : "")
                                .overlay(alignment: .topTrailing) { if lib.unread + lib.newNotes > 0 { Badge(n: lib.unread + lib.newNotes).offset(x: 6, y: -4) } } // messages and notifications (owner, Dec 8)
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
                        // grid or list for this shelf
                        Button { withAnimation(.easeOut(duration: 0.2)) { listView.wrappedValue.toggle() } } label: {
                            Image(systemName: listView.wrappedValue ? "square.grid.2x2" : "list.bullet").font(.system(size: 16, weight: .bold))
                        }
                        .buttonStyle(.key(44)).accessibilityLabel(listView.wrappedValue ? "Show as grid" : "Show as list")
                        // one ⋯ key holds Sort and Show covers as (a separate Sort key repeated the same picker)
                        // more: sorting and how covers show (art, CD or vinyl), for every item or each its own (owner)
                        Menu {
                            Section("Sort by") {
                                Picker("Sort", selection: $sortRaw) { ForEach(Sort.allCases, id: \.rawValue) { Text($0.rawValue).tag($0.rawValue) } }
                            }
                            Section("Show covers as") {
                                Picker("Covers", selection: $covers.global) { ForEach(CoverPrefs.choices, id: \.self) { Text($0 == .art ? "Flat cover" : $0.rawValue).tag($0) } }
                            }
                        } label: { Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)) }
                        .buttonStyle(.key(44)).accessibilityLabel("More")
                    }
                    // under the switch, the full width (owner, Dec 8): projects, albums and songs as you type
                    SearchField(text: $query, prompt: "Search projects, albums and songs", cancel: searching ? { query = "" } as () -> Void : nil, autoFocus: false)
                    // Collaborations, set in under Projects so it reads as part of the Projects shelf
                    // only once there is a collaboration to show (owner, Dec 8: simpler; its empty page pointed to a
                    // Collaborate row that does not work yet)
                    if mode.projects && shelf.wrappedValue == .projects && !lib.collabs.isEmpty && !searching {
                        CollabKey(count: lib.collabs.count) { path.append(.folder(FolderView.collabsId)) }
                            .padding(.leading, 4).padding(.top, -4)
                            .transition(.opacity.combined(with: .move(edge: .leading)))
                    }
                    if searching { LibrarySearch(open: { path.append($0) }, q: query) } else {
                    if let e = lib.error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
                    // hold a card (haptic) and slide it to rearrange; that switches the sort to Your order. Switching
                    // Projects | Albums slides the shelves: the new one comes in from its option's side as the old one leaves.
                    ZStack(alignment: .top) {
                    ReorderGrid(items: shelfItems, columns: listView.wrappedValue ? 1 : 2, locked: Set(["archived", "loose"] + (lib.converted.map { ["c:" + $0.id] } ?? [])), dragging: $dragging,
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
                            QuickMenuList(sections: QuickMenu.sections(item.ref, lib: lib, download: true) { k in ask = QuickAsk(kind: k, ref: item.ref) },
                                          close: { quickRef = nil })
                                .presentationCompactAdaptation(.popover)
                                // the popover is its own window: it takes the theme's panel and light or dark at once, so its
                                // edge and shadow never show the other mode's for a frame on load or after a switch (owner, Dec 12)
                                .presentationBackground(t.panel)
                                .environment(\.colorScheme, t.dark ? .dark : .light)
                        }
                    }
                    .environment(\.cardList, listView.wrappedValue)
                    .id(shelfKey + (listView.wrappedValue ? "|list" : ""))
                    .transition(.asymmetric(insertion: .move(edge: slideFrom), removal: .move(edge: slideFrom == .trailing ? .leading : .trailing)))
                    }
                    // eased, not a spring: the spring's long tail left a strip of the old shelf at the edge after the
                    // switch (owner, Dec 8 recording)
                    .animation(.easeOut(duration: 0.26), value: shelfKey)
                    // the shelf fades onto solid black (dark) or white (light) from a little into the first row (owner, Dec 8)
                    .background(alignment: .top) { PageShade(start: 50, span: 180, side: 40) }
                    if lib.loading && lib.cloud.cols.isEmpty && lib.owned.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(40) }
                    // Songs (the desktop's one button at the bottom of the Library): Undesignated and All songs
                    if shelf.wrappedValue == .projects && !lib.archived.isEmpty {
                        Button { path.append(.folder(FolderView.archivedId)) } label: {
                            Label("Archived (\(lib.archived.count))", systemImage: "archivebox").font(.compass(17, .bold)).frame(maxWidth: .infinity)
                        }.buttonStyle(.key).padding(.top, 8)
                    }
                    if shelf.wrappedValue == .projects && !lib.cloud.tracks.isEmpty {
                        Button { path.append(.folder(FolderView.songsId)) } label: {
                            Label("Songs", systemImage: "music.note").font(.compass(17, .bold)).frame(maxWidth: .infinity)
                        }.buttonStyle(.key).padding(.top, 8)
                    }
                    // an empty shelf says what to do instead of showing nothing
                    // offline with nothing kept on the phone: the account is not empty, it just cannot be reached
                    if !lib.loading && shelfItems.isEmpty && !net.online && !lib.guest && lib.cloud.cols.isEmpty {
                        Text("No connection. Your library shows here once this iPhone is online.")
                            .font(.compass(17)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.top, 40)
                    } else if !lib.loading && shelfItems.isEmpty && (lib.guest || lib.setupChecked) { // setupChecked: a load has finished, so it does not flash at launch
                        Text(shelf.wrappedValue == .projects ? "No projects yet. Tap + to start one." : "No albums yet. Tap + to import one.")
                            .font(.compass(17)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity).padding(.top, 40)
                    }
                    } // not searching
                }
                .padding(.horizontal, 20).padding(.top, 6)
                .padding(.bottom, 130) // room under the player island, so the last row (Songs) can be tapped (owner)
            }
            .scrollDisabled(dragging)
            // a sideways swipe anywhere on the page switches Projects | Albums, either way (owner)
            .flickSideways { dir in
                guard !dragging else { return }
                // a swipe right on the left-hand shelf (or for a listener, who has one shelf) opens the ☰ menu, as the
                // ☰ key does (owner, Dec 7: "you can swipe it open"); every other swipe switches the shelves
                if dir > 0 && (!mode.projects || Self.place(shelf.wrappedValue) == 0) { openSide(); return }
                guard mode.projects else { return }
                Haptic.tick()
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
                                openSettings: { withAnimation(.spring(duration: 0.25)) { showCard = false }; showSettings = true },
                                openPeople: { o in withAnimation(.spring(duration: 0.25)) { showCard = false }; people = o })
                        }
                    }
                    .padding(.top, 56).padding(.trailing, 14)
                    .transition(.scale(scale: 0.9, anchor: .topTrailing).combined(with: .opacity))
                }
            }
        }
        .sheet(isPresented: $showProfile) { ProfileView().compassSheet() }
        .sheet(item: $people) { o in PeopleList(handle: o.handle, kind: o.kind).compassSheet() }
        .quickMenuHost($ask)
        .onChange(of: auth.guest) { _, g in if !g { showCard = false } } // signed in from the card: the profile card next time
        .sheet(isPresented: $showSettings) { SettingsView().compassSheet() }
    }

    /// A project dropped on a project makes a folder of the two; a project dropped on a folder goes into it (owner).
    /// On the Albums shelf the same, but only like with like (owner, Dec 7): digital albums with digital albums, local
    /// albums with local albums (the server checks it too).
    private func canJoin(_ a: String, _ b: String) -> Bool {
        guard let x = shelfItems.first(where: { $0.id == a }), let y = shelfItems.first(where: { $0.id == b }) else { return false }
        if shelf.wrappedValue == .projects {
            if case .col = x { switch y { case .col, .userFolder: return true; default: return false } }
            return false
        }
        switch (x, y) {
        case (.owned, .owned): return true
        case (.owned, .userFolder(let f)): return lib.foldKind(f) == "digital"
        case (.col(let c), .col(let d)): return c.isLocalAlbum && d.isLocalAlbum
        case (.col(let c), .userFolder(let f)): return c.isLocalAlbum && lib.foldKind(f) == "local"
        default: return false
        }
    }
    /// The id a shelf item has in a folder's kids: a col id, or o:<release> for a digital album.
    private func kidId(_ i: LibItem) -> String? { switch i { case .col(let c): c.id; case .owned(let o): "o:" + o.release; default: nil } }
    private func join(_ a: String, _ b: String) {
        let items = shelfItems
        guard let xi = items.first(where: { $0.id == a }), let x = kidId(xi), let y = items.first(where: { $0.id == b }) else { return }
        let fold: String = { if case .owned = xi { return "digital" }; if case .col(let c) = xi, c.isLocalAlbum { return "local" }; return "project" }()
        var ops: [[String: Any]] = []
        switch y {
        case .userFolder(let f): ops = [["op": "moveIntoFolder", "colId": x, "folderId": f.id]]
        case .col, .owned:
            guard let other = kidId(y) else { return }
            let id = Edits.newId()
            // the desktop's and the web app's own form: the folder is made with the two in it, in one change
            let h = Int.random(in: 0..<360)
            ops = [["op": "newFolder", "col": ["id": id, "name": "New folder", "h1": h, "h2": (h + 70) % 360, "created": Int(Date().timeIntervalSince1970 * 1000), "fold": fold], "from": [x, other]]]
        default: return
        }
        Haptic.done(.success)
        Task { await lib.apply(ops) } // made here at once, with the cards moving into place (owner: animations)
    }

    private var shelfKey: String { shelf.wrappedValue == .projects ? "projects" : "albums" }
    /// The shelf in the chosen order. Your order: the one you made by hand (new ones first). Otherwise pinned first, then the sort.
    private var shelfItems: [LibItem] {
        var L: [LibItem]
        let inside = Set(lib.folders.flatMap(\.kids)) // a folder inside another shows there, not here
        if shelf.wrappedValue == .projects { L = sorted(lib.projectFolders.filter { !inside.contains($0.id) }).map { .userFolder($0) } + sorted(lib.projects).map { .col($0) } }
        // album folders (owner, Dec 7): on the Albums shelf, before the albums not in one
        else { L = sorted(lib.albumFolders.filter { !inside.contains($0.id) }).map { .userFolder($0) } + lib.ownedOnShelf.map { .owned($0) } + sorted(lib.localOnShelf).map { .col($0) } }
        // a listener has no Projects shelf, so Converted by Compass sits with the albums
        if !mode.projects, let c = lib.converted { L.insert(.folder(c), at: 0) }
        if Sort(rawValue: sortRaw) == .custom { L = LibraryOrder.apply(shelfKey, L) }
        if shelf.wrappedValue == .projects, let c = lib.converted { L.insert(.folder(c), at: 0) }
        // songs in no project: their own card, first after Converted (owner: they did not show anywhere)
        // songs: the Songs button under the grid (the desktop's), not a card
        // Archived: a button under the grid, as on the desktop (owner, Dec 8), not a card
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
/// A Library card, as the desktop's projCard (Cosmo's drift audit, Dec 8): the cover with its play key inside, the title on
/// one line, "Kind · Artist", then "N songs · year", and the ⋯ menu beside the title (owner, Dec 8: put back).
struct CardFrame<Art: View>: View {
    var title: String
    var sub: String
    var detail: String? = nil
    var onComputerOnly = false
    /// The songs are in the account, their audio only on this iPhone (moved on the free plan, LocalMigration).
    var onThisPhone = false
    var badge: CardBadge? = nil
    var downloaded = false
    /// While the whole album downloads: how much is on this iPhone, 0 to 1 (a ring around the play key; owner, Dec 9).
    var downloading: Double? = nil
    /// Whether a song in the queue is from this card (its key then shows pause while it plays).
    var playMatch: ((QueueItem) -> Bool)? = nil
    /// The card's ⋯ menu (the project's or album's options).
    var menu: AlbumRef? = nil
    var play: () -> Void
    @ViewBuilder var art: Art
    @Environment(\.theme) private var t
    @Environment(\.cardList) private var list
    private var titleText: Text {
        var x = Text(title)
        switch badge {
        // The seal's middle sits on the middle of the capitals (0.36 em above the baseline), as on the desktop (Cosmo, 48f9f1a);
        // a no-break space keeps it on the title's last line.
        case .verified: break // its own view after the name, so a long name never cuts it off (owner, Dec 8: "where are check marks")
        case .itunes: if let i = BadgeImages.itunes { x = x + Text(" ") + Text(Image(uiImage: i)).baselineOffset(-2) }
        case nil: break
        }
        return x
    }
    var body: some View {
        if list {
            // a row (owner, Dec 8: list view): the cover, the lines, play, ⋯
            HStack(spacing: 12) {
                Color.clear.frame(width: 64, height: 64).overlay { art }.clipShape(RoundedRectangle(cornerRadius: 8))
                lines
                CardPlayKey(match: playMatch, play: play, ring: downloading).scaleEffect(0.8)
                if let menu { AlbumMenuButton(ref: menu) }
            }
            .contentShape(Rectangle())
        } else {
        VStack(alignment: .leading, spacing: 8) {
            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay { art }.clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(alignment: .bottomTrailing) {
                    CardPlayKey(match: playMatch, play: play, ring: downloading)
                }
            HStack(alignment: .top, spacing: 4) {
                lines
                if let menu { AlbumMenuButton(ref: menu) }
            }
        }
        }
    }
    private var lines: some View {
            VStack(alignment: .leading, spacing: 2) {
                // where it is, right after the name (owner, Dec 8: back where it was); a long name shrinks, never the mark
                HStack(spacing: 4) {
                    titleText.font(.compass(15, .heavy)).lineLimit(1).minimumScaleFactor(0.6) // the whole name, shrunk to fit one line (owner: never "Power Of The Dol…")
                    if badge == .verified { Image(uiImage: VerifiedSealPic.image).accessibilityLabel("Verified") } // white check on the green seal (owner)
                    if downloaded { Image(systemName: "arrow.down.circle.fill").font(.system(size: 14)).foregroundStyle(t.ink).accessibilityLabel("Downloaded") }
                    if onComputerOnly { Image(systemName: "laptopcomputer").font(.system(size: 13, weight: .semibold)).foregroundStyle(t.ink3).accessibilityLabel("On your computer only") }
                    if onThisPhone { Image(systemName: "iphone").font(.system(size: 13, weight: .semibold)).foregroundStyle(t.ink3).accessibilityLabel("On this iPhone") }
                }
                Text(sub).font(.compass(13.5)).foregroundStyle(t.ink3).lineLimit(1).truncationMode(.tail)
                if let d = detail { Text(d).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1).fixedSize(horizontal: true, vertical: false) }
            }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The Library shows its cards as rows (list view).
private struct CardListKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues { var cardList: Bool { get { self[CardListKey.self] } set { self[CardListKey.self] = newValue } } }

/// Badges that sit inside a line of text (Text(Image)): drawn once as pictures.
@MainActor enum BadgeImages {
    static let itunes: UIImage? = {
        let r = ImageRenderer(content: AppleMusicBadge(size: 16)); r.scale = UIScreen.main.scale; return r.uiImage
    }()
    /// The Apple Music badge after a title, where a verified one has its seal (owner, Dec 10): lifted so its middle
    /// sits on the middle of the capitals.
    static func itunesMark(capsOf size: CGFloat) -> Text {
        guard let i = itunes else { return Text("") }
        let lift: CGFloat = UIFont.systemFont(ofSize: size, weight: .bold).capHeight / 2 - i.size.height / 2
        return Text("\u{00A0}") + Text(Image(uiImage: i)).baselineOffset(lift)
    }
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
    @ObservedObject private var up = Uploads.shared // the ring while it is brought in
    var c: Col
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @State private var art: URL?
    var body: some View {
        let tracks = lib.tracks(of: c)
        let onPhone: Bool = !lib.guest && !tracks.isEmpty && tracks.allSatisfy { LocalMigration.isOnThisPhone($0.fileKey) }
        let saved: Bool = !lib.guest && !tracks.isEmpty && tracks.allSatisfy { offline.has($0.fileKey) }
        CardFrame(title: c.name, sub: [c.kindLabel, c.artistLine].filter { !$0.isEmpty }.joined(separator: " · "), detail: c.countLine(tracks.count),
                  onComputerOnly: !c.tracks.isEmpty && tracks.isEmpty, onThisPhone: onPhone,
                  badge: ITunesMarks.isITunes(c.id) ? .itunes : nil, downloaded: saved, downloading: ring(tracks), playMatch: { $0.colId == c.id }, menu: .col(c.id),
                  play: { Task { await PlayActions.play(col: c) } }) {
            // the 3D case when it is this project's main cover (its page's 3D key), hovering only (owner)
            // a project with no cover: AlbumArt3D draws its own gradient (owner, Dec 9)
            if prefs.tile(AlbumRef.col(c.id).id) != .art || CoverPrefs.noCover(.col(c.id)) {
                AlbumArt3D(ref: .col(c.id), art: art, still: true).id(prefs.tile(AlbumRef.col(c.id).id)) // a new choice redraws at once
            } else {
                Cover(url: art, key: c.cover.map { "art:" + $0 })
            }
        }
        .task(id: c.cover) { art = await lib.coverURL(c) }
    }
    /// While the project downloads whole: the share of its songs on this iPhone.
    private func ring(_ tracks: [Track]) -> Double? {
        if let p = Uploads.shared.arrivingAlbums[c.id] { return p } // being brought in from the music library
        guard offline.albums.contains(AlbumRef.col(c.id).id), !tracks.isEmpty else { return nil }
        let done: Int = tracks.filter { offline.has($0.fileKey) || LocalMigration.isOnThisPhone($0.fileKey) }.count
        return Double(done) / Double(tracks.count)
    }
}

enum CardBadge { case verified, itunes }

/// The round key on a card: play, or pause while a song from this card plays (owner circled the key on the album
/// that was playing). It listens only to the song and play state, not the clock, so cards are not redrawn each tick.
struct CardPlayKey: View {
    var match: ((QueueItem) -> Bool)?
    var play: () -> Void
    /// The album downloading: how much is done, drawn as a ring around the key.
    var ring: Double? = nil
    @State private var mine = false
    @State private var playing = false
    private var on: Bool { mine && playing }
    var body: some View {
        Button { if mine { Player.shared.toggle() } else { play() } } label: {
            Image(systemName: on ? "pause.fill" : "play.fill").font(.system(size: 18)).offset(x: on ? 0 : 1.5)
                .contentTransition(.symbolEffect(.replace))
        }
        .buttonStyle(.roundOnArt(40))
        .overlay {
            if let f = ring {
                ZStack {
                    Circle().stroke(Color.white.opacity(0.25), lineWidth: 3)
                    Circle().trim(from: 0, to: max(0.04, f)).stroke(Color.white, style: StrokeStyle(lineWidth: 3, lineCap: .round)).rotationEffect(.degrees(-90))
                }
                .frame(width: 48, height: 48).allowsHitTesting(false)
                .animation(.easeOut(duration: 0.4), value: f)
            }
        }
        .padding(8).accessibilityLabel(on ? "Pause" : "Play").accessibilityValue(ring.map { "Downloading, \(Int($0 * 100)) percent" } ?? "")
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
            .onReceive(PlayKeyState.shown) { p in
                if p != playing { withAnimation(.spring(duration: 0.25)) { playing = p } }
            }
    }
}
/// What the play keys show. Playing shows at once; stopped only after 0.35 s, because the player reads as stopped for a
/// moment while it moves to the next song, and the key flashed Play between songs (owner, Dec 9).
@MainActor enum PlayKeyState {
    static let shown: AnyPublisher<Bool, Never> = Player.shared.$playing
        .map { (p: Bool) -> AnyPublisher<Bool, Never> in
            if p { return Just(true).eraseToAnyPublisher() }
            return Just(false).delay(for: .milliseconds(350), scheduler: RunLoop.main).eraseToAnyPublisher()
        }
        .switchToLatest()
        .removeDuplicates()
        .eraseToAnyPublisher()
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
    /// While the album downloads whole: the share of its songs on this iPhone.
    private var ring: Double? {
        guard offline.albums.contains(AlbumRef.owned(o).id), !o.songs.isEmpty else { return nil }
        let done: Int = o.songs.indices.filter { offline.has(Offline.ownedKey(o, n: $0)) }.count
        return Double(done) / Double(o.songs.count)
    }
    var body: some View {
        CardFrame(title: o.title, sub: ["Digital album", o.artist].filter { !$0.isEmpty }.joined(separator: " · "), detail: o.songs.count == 1 ? "1 song" : "\(o.songs.count) songs", badge: .verified,
                  downloaded: !o.songs.isEmpty && o.songs.indices.allSatisfy { offline.has(Offline.ownedKey(o, n: $0)) },
                  downloading: ring,
                  playMatch: { $0.release == o.release }, menu: .owned(o),
                  play: { PlayActions.play(owned: o) }) {
                    // the 3D case when it is this album's main cover, hovering only (owner)
                    if prefs.tile(AlbumRef.owned(o).id) != .art { AlbumArt3D(ref: .owned(o), art: lib.coverURL(o), still: true).id(prefs.tile(AlbumRef.owned(o).id)) }
                    else { Cover(url: lib.coverURL(o)) }
                }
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
        FolderCard(name: name, count: count, unit: unit, tiles: tiles)
            .task { tiles = await load() }
    }
    private var name: String { if case .userFolder(let f) = under { return "Add to " + f.name }; return "New folder" }
    private var count: Int { if case .userFolder(let f) = under { return lib.members(of: f) + 1 }; return 2 }
    private var unit: String { switch held { case .owned: "album"; case .col(let c): c.isLocalAlbum ? "album" : "project"; default: "project" } }
    private func load() async -> [FolderTile] {
        var out: [FolderTile] = []
        switch under {
        case .userFolder(let f):
            if lib.foldKind(f) == "digital" { out = lib.ownedIn(f).prefix(3).map { .art(lib.coverURL($0)) } }
            else { for c in lib.kids(of: f).prefix(3) { out.append(.art(await lib.coverURL(c))) } }
        case .col(let c): out = [.art(await lib.coverURL(c))]
        case .owned(let o): out = [.art(lib.coverURL(o))]
        default: break
        }
        switch held { case .col(let h): out.append(.art(await lib.coverURL(h))); case .owned(let o): out.append(.art(lib.coverURL(o))); default: break }
        return Array(out.prefix(4))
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
    @Environment(\.cardList) private var list
    var body: some View {
        if list {
            HStack(spacing: 12) {
                mosaic.frame(width: 64, height: 64)
                VStack(alignment: .leading, spacing: 3) {
                    Text(name).font(.compass(16, .bold)).lineLimit(2)
                    Text(count == 1 ? "1 " + unit : "\(count) \(unit)s").font(.compass(14)).foregroundStyle(t.ink3)
                }
                Spacer(minLength: 0)
                if let menu { AlbumMenuButton(ref: menu) }
            }
            .contentShape(Rectangle())
        } else {
        VStack(alignment: .leading, spacing: 8) {
            mosaic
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
    }
    private var mosaic: some View {
            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay {
                    let cells = Array(tiles.prefix(4))
                    Grid(horizontalSpacing: 4, verticalSpacing: 4) {
                        ForEach(0..<2, id: \.self) { r in
                            GridRow { ForEach(0..<2, id: \.self) { c in tile(r * 2 + c < cells.count ? cells[r * 2 + c] : nil) } }
                        }
                    }.padding(list ? 3 : 6)
                }
                .compassSurface(RoundedRectangle(cornerRadius: list ? 8 : 10, style: .continuous), theme: t, fill: t.panel)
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
            case .projects(let f): FolderCard(name: f.name, count: lib.members(of: f), unit: lib.foldKind(f) == "project" ? "project" : "album", tiles: tiles, menu: .folder(f.id))
            case .archive(let L): FolderCard(name: "Archived", count: L.count, unit: "item", tiles: tiles)
            }
        }
        .task(id: key) { tiles = await load() }
    }
    private var key: String {
        switch kind { case .songs(let c): "s" + c.id + "|\(c.tracks.count)|\(c.cuts.count)|\(c.inst.count)"; case .projects(let f): "p" + f.id + f.kids.joined() + "\(lib.owned.count)"; case .archive(let L): "a" + L.map(\.id).joined() }
    }
    private func load() async -> [FolderTile] {
        let cols: [Col]
        switch kind {
        case .songs(let c): return Array(repeating: .audio, count: min(4, c.tracks.count + c.cuts.count + c.inst.count))
        case .projects(let f): cols = lib.kids(of: f)
            if lib.foldKind(f) == "digital" { return lib.ownedIn(f).prefix(4).map { .art(lib.coverURL($0)) } } // album folder of Store albums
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
        let q = await items(col: c); if q.isEmpty { return }
        // Shuffle from the top starts on a random song, not always the first
        let start = shuffle && i == 0 ? Int.random(in: q.indices) : i
        Player.shared.play(q, at: start, shuffled: shuffle)
    }
    static func items(owned o: Owned) -> [QueueItem] { o.songs.enumerated().map { Offline.item(o, file: $0.element, n: $0.offset) } }
    static func play(owned o: Owned, at i: Int = 0, shuffle: Bool = false) {
        let q = items(owned: o); if q.isEmpty { return }
        let start = shuffle && i == 0 ? Int.random(in: q.indices) : i
        Player.shared.play(q, at: start, shuffled: shuffle)
    }
}

/// A Library folder: its projects, in a grid like the Library's. Also Archived (archivedId): archived projects and
/// unpublished albums, kept as they were.
struct FolderView: View {
    static let archivedId = "__archived"
    static let songsId = "__songs"
    /// Collaborations (owner, Dec 7): every project you share with others, under Projects.
    static let collabsId = "__collabs"
    /// Shelves made from the library, not folders of their own: no menu, never "deleted".
    private var virtual: Bool { [Self.archivedId, Self.songsId, Self.collabsId].contains(id) }
    @State private var findOpen = false
    @State private var find = ""
    var id: String
    var open: (AlbumRef) -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var menu: AlbumRef?
    /// The folder's name while it is typed on the page (tap the name, as a project's page; owner, Dec 8: simpler).
    @State private var titleEdit: String?
    @FocusState private var titleFocus: Bool
    /// What a pick in a held project card's small menu opens next (the Library shelf's QuickMenu).
    @State private var ask: QuickAsk?
    private var pageTitle: String {
        if id == Self.archivedId { return "Archived" }
        if id == Self.songsId { return "Songs" }
        if id == Self.collabsId { return "Collaborations" }
        return lib.col(id)?.name ?? "Folder"
    }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42)).accessibilityLabel("Back")
                    if titleEdit != nil {
                        // typed in place (owner, Dec 8: simpler): Done or Return keeps it
                        TextField("Folder name", text: Binding(get: { titleEdit ?? "" }, set: { titleEdit = $0 }))
                            .font(.compass(24, .bold)).focused($titleFocus).submitLabel(.done)
                            .onSubmit { saveTitle() }
                        Button("Done") { saveTitle() }.buttonStyle(.key)
                    } else {
                        Text(pageTitle).font(.compass(24, .bold)).lineLimit(2).minimumScaleFactor(0.8)
                            .onTapGesture { if !virtual, let f = lib.col(id) { titleEdit = f.name; DispatchQueue.main.async { titleFocus = true } } }
                            .accessibilityHint(virtual ? "" : "Tap to rename")
                        Spacer()
                        // search in this folder (owner, Dec 7: "a search button in the song folder")
                        if !findOpen { SearchKey { withAnimation(.spring(duration: 0.3)) { findOpen = true } } }
                        if !virtual { AlbumMenuButton(ref: .folder(id), big: true) } // Archived, Songs and Collaborations are not real folders: no menu
                    }
                }
                if findOpen {
                    SearchField(text: $find, prompt: id == Self.songsId ? "Search songs" : "Search this folder", cancel: { withAnimation(.spring(duration: 0.3)) { findOpen = false } })
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 18) {
                    // folders inside this one (desktop nested folders): open like any folder
                    ForEach(items.filter(\.isFolder)) { f in
                        FolderItemCard(kind: .projects(f)).contentShape(Rectangle()).onTapGesture { open(.folder(f.id)) }
                            // the same small menu as on the Library shelf
                            .contextMenu { QuickMenuItems(sections: QuickMenu.sections(.folder(f.id), lib: lib) { k in ask = QuickAsk(kind: k, ref: .folder(f.id)) }) }
                    }
                    // album folders: the digital albums in it (owned copies, kept as o:<release>)
                    ForEach(ownedItems) { o in
                        OwnedCard(o: o).contentShape(Rectangle()).onTapGesture { open(.owned(o)) }
                            // the shelf's small menu, and Remove from folder
                            .contextMenu {
                                QuickMenuItems(sections: QuickMenu.sections(.owned(o), lib: lib) { k in ask = QuickAsk(kind: k, ref: .owned(o)) })
                                Section {
                                    Button { Task { await lib.apply(["op": "moveOutOfFolder", "colId": "o:" + o.release]) } } label: { Label("Remove from folder", systemImage: "folder.badge.minus") }
                                }
                            }
                    }
                    ForEach(items.filter { !$0.isFolder }) { c in
                        ColCard(c: c).contentShape(Rectangle()).onTapGesture { open(.col(c.id)) }
                            // hold a card: its menu (owner: menus like every other version); a scroll is never held back
                            .contextMenu { colMenu(c) }
                    }
                }
                if id == Self.songsId {
                    SongsList(query: find)
                } else if !find.isEmpty && items.isEmpty && ownedItems.isEmpty {
                    Text("Nothing matches “\(find)”.").foregroundStyle(t.ink3).padding(.top, 20)
                } else if items.isEmpty && ownedItems.isEmpty { Text(id == Self.archivedId ? "Nothing archived." : id == Self.collabsId ? "No collaborations yet. Invite someone from a project's menu." : lib.col(id).map { lib.foldKind($0) != "project" } == true ? "No albums in this folder yet." : "No projects in this folder yet.").foregroundStyle(t.ink3).padding(.top, 20) }
            }.padding(.horizontal, 20).padding(.top, 6)
        }
        .background(t.ground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $menu) { r in AlbumMenu(ref: r).compassSheet().menuDetents() }
        .quickMenuHost($ask)
        // the folder was deleted (emptied, or from its menu): back to the Library
        .onChange(of: !virtual && lib.col(id) == nil) { _, gone in if gone { dismiss() } }
    }
    private func saveTitle() {
        let n = (titleEdit ?? "").trimmingCharacters(in: .whitespaces)
        titleEdit = nil; titleFocus = false
        if !n.isEmpty, let f = lib.col(id), n != f.name { Task { await lib.apply(["op": "renameFolder", "folderId": id, "name": n]) } }
    }
    /// A held project card's menu. In a folder of your own: the same small menu as on the Library shelf (owner, Dec 8:
    /// simpler). In Archived and Collaborations (not folders of their own): Open, Play, Restore or Archive, More options.
    @ViewBuilder private func colMenu(_ c: Col) -> some View {
        if virtual {
            Button { open(.col(c.id)) } label: { Label("Open", systemImage: "arrow.up.forward.square") }
            Button { Task { Player.shared.play(await PlayActions.items(col: c)) } } label: { Label("Play", systemImage: "play.fill") }
            Button { Task { Player.shared.addToQueue(await PlayActions.items(col: c)) } } label: { Label("Add to queue", systemImage: "text.badge.plus") }
            Divider()
            if id == Self.archivedId {
                Button { Task { await lib.apply(["op": "archiveProject", "colId": c.id, "on": false]) } } label: { Label("Restore from Archived", systemImage: "tray.and.arrow.up") }
                // Delete, asked once (owner, Dec 8: back on archived cards)
                Button(role: .destructive) { ask = QuickAsk(kind: .delete, ref: .col(c.id)) } label: { Label("Delete", systemImage: "trash") }
            } else {
                Button { Task { await lib.apply(["op": "moveOutOfFolder", "colId": c.id]) } } label: { Label("Remove from folder", systemImage: "folder.badge.minus") }
                Button { Task { await lib.apply(["op": "archiveProject", "colId": c.id, "on": true]) } } label: { Label("Archive", systemImage: "archivebox") }
            }
            Button { menu = .col(c.id) } label: { Label("More options", systemImage: "ellipsis.circle") }
        } else {
            QuickMenuItems(sections: QuickMenu.sections(.col(c.id), lib: lib) { k in ask = QuickAsk(kind: k, ref: .col(c.id)) })
        }
    }
    private var items: [Col] {
        let all = id == Self.archivedId ? lib.archived : id == Self.collabsId ? lib.collabs : lib.col(id).map { lib.kids(of: $0) } ?? []
        return find.isEmpty || id == Self.songsId ? all : all.filter { Search.hit(find, $0.name, $0.artistLine) }
    }
    private var ownedItems: [Owned] {
        let all = virtual ? [] : lib.col(id).map { lib.ownedIn($0) } ?? []
        return find.isEmpty ? all : all.filter { Search.hit(find, $0.title, $0.artist) }
    }
}

/// The verified seal as a picture: a white check on the green seal (in text, a symbol takes one colour, and the check
/// showed the page through it).
enum VerifiedSealPic {
    /// Drawn into a plain bitmap (always its own colours): a symbol picture inside text is tinted with the text's
    /// colour, which made the seal black (owner: "green and white").
    static let image: UIImage = {
        let cfg = UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold)
            .applying(UIImage.SymbolConfiguration(paletteColors: [.white, UIColor(red: 0x2f / 255, green: 0xcf / 255, blue: 0x4f / 255, alpha: 1)]))
        guard let sym = UIImage(systemName: "checkmark.seal.fill", withConfiguration: cfg) else { return UIImage() }
        let pic = UIGraphicsImageRenderer(size: sym.size).image { _ in sym.draw(at: .zero) }
        return pic.withRenderingMode(.alwaysOriginal)
    }()
    /// How far to lift the seal so its middle sits on the middle of the capitals of a title of this size.
    static func offset(capsOf size: CGFloat) -> CGFloat {
        UIFont.systemFont(ofSize: size, weight: .bold).capHeight / 2 - image.size.height / 2
    }
}
