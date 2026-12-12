import SwiftUI
import Combine
import AVFoundation
import UniformTypeIdentifiers

/// An album or project page: the cover (with this project's 3D / Flat choice), the round keys, then the songs.
/// Songs are 20% bigger than before; each row ends in ⋯ (no length).
struct AlbumView: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @ObservedObject private var openPage = OpenPage.shared
    // Player is not observed here (its time ticks four times a second): the playing song's id is kept in playingId.
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var art: URL?
    /// Each disc's place on screen, and the disc a song is being dragged from (owner, Dec 8: drag songs between discs).
    @State private var discFrames: [String: CGRect] = [:]
    @State private var dragDisc: String?
    /// A song dragged over another disc (owner, Dec 9): that disc (its heading lights up), and the place in its list where
    /// the gap opened, which is where the song lands. The finger's place goes through carry, which only the lists hear.
    @State private var songOver: String?
    @State private var songAt: Int?
    @State private var carry = SongCarry()
    @State private var refreshed = 0
    @State private var menuFor: Track?
    @State private var demoMore = false
    @State private var ownedMenu: (Int, String)?
    @State private var showMenu = false
    @State private var recording = false
    /// The project's name while it is typed on the page (tap the name; owner, Dec 8).
    @State private var titleEdit: String?
    @FocusState private var titleFocus: Bool
    /// Search in this page's songs (owner, Dec 7: next to the record key).
    @State private var findOpen = false
    @State private var find = ""
    @State private var sharing: Col?
    @State private var licensed: String?
    @State private var artistPage: ArtistLink.Open?
    @State private var shareSong: Track?
    @State private var exportURL: URL? // a song row held: Export (owner, Dec 8)
    @State private var openDrawer: String?
    /// Project Notes open on this project.
    @State private var notesFor: Col?
    /// The song an instrumental's tag jumped to: lit until it plays or the page closes (owner, Dec 8).
    @State private var lit: String?
    @State private var scroller: ScrollViewProxy?
    /// The rows, made once and refreshed when the album, its songs or its cover change (not on every render).
    @State private var rows: [Row] = []
    @State private var rowsReady = false
    @State private var listDragging = false
    /// The order before the last reorder, while its Undo key shows (6 seconds)
    @State private var undoOrder: [String]?
    @State private var undoTask: Task<Void, Never>?
    /// Rename disc: the disc being named, and the name typed.
    @State private var discOver: String?
    @State private var renaming: Col.Disc?
    @State private var discName = ""
    /// Your own projects and local albums can be put in a new order; digital albums, collabs and archived ones can't.
    // an album's songs never move (owner, Dec 9): only projects reorder
    private var canReorder: Bool { guard let c = col else { return false }; return c.co == nil && c.archived != true && !c.verified && !c.isLocalAlbum }
    @State private var playingId: String?
    /// The song that plays is from this album (mine), and it plays now: the big key shows pause.
    @State private var mine = false
    @State private var playingNow = false
    /// The hollow download key was tapped: the offer to remove the download, with the room it takes.
    @State private var removeAsk = false
    @State private var messaging = false
    /// The CD key: the Cover window, where the CD or the vinyl is picked (owner, Dec 9).
    @State private var coverOpen = false
    /// Download All running: the key shows a ring that fills as the songs land.
    @State private var fetching = false
    @State private var removeSize = ""
    /// Settings › Look › Project and album pages: Compass (the 3D case, big keys) or Compact (owner, Dec 9).
    @AppStorage(PageLayout.key) private var layout = PageLayout.compass
    private var compact: Bool { layout == PageLayout.compact }
    private var playMatch: (QueueItem) -> Bool {
        switch ref {
        case .owned(let o): return { $0.release == o.release }
        case .col(let id), .folder(let id): return { $0.colId == id }
        }
    }

    struct Row: Identifiable { var id: String; var n: Int; var title: String; var explicit: Bool; var item: QueueItem; var track: Track?; var key: String }

    private var col: Col? { if case .col(let i) = ref { return lib.col(i) }; return nil }
    private var owned: Owned? { if case .owned(let o) = ref { return o }; return nil }
    private var title: String { col?.name ?? owned?.title ?? "" }
    private var isVerified: Bool { owned != nil || col?.verified == true }
    private var artist: String { col?.artistLine ?? owned?.artist ?? "" }
    /// What the rows are made from: refresh them when it changes.
    private var rowSource: [Track] { col.map { lib.tracks(of: $0) } ?? [] }
    private func makeRows() -> [Row] {
        if let c = col {
            return lib.tracks(of: c).enumerated().map { i, tr in Row(id: tr.id, n: i + 1, title: tr.dispTitle, explicit: tr.explicit, item: Offline.item(tr, in: c, art: art), track: tr, key: tr.fileKey) }
        }
        if let o = owned { return o.songs.enumerated().map { i, f in Row(id: f, n: i + 1, title: o.songTitle(f), explicit: false, item: Offline.item(o, file: f, n: i), track: nil, key: Offline.ownedKey(o, n: i)) } }
        return []
    }
    private var subline: String {
        var p = [rows.count == 1 ? "1 song" : "\(rows.count) songs"]
        if let d = col?.targetDate?.prefix(4), !d.isEmpty { p.append(String(d)) }
        let total = col.map { lib.tracks(of: $0).reduce(0) { $0 + $1.dur } } ?? 0
        if total > 0 { p.append(total >= 3600 ? "\(Int(total) / 3600) hr \(Int(total) / 60 % 60) min" : "\(Int(total) / 60) min") }
        return p.joined(separator: " · ")
    }

    // split in two: as one expression the compiler could not type-check it in time
    private var page: some View {
        ScrollViewReader { proxy in ScrollView {
            VStack(spacing: 0) {
                if compact { compactTop } else { compassTop }

                // from the title down, the page sits on a solid shade, as Spotify (owner, Dec 8): the background shows
                // around the cover and fades out above the title, so the words always read
                VStack(spacing: 0) {
                if compact { compactHead } else { compassHead }

                // Publish is no longer a key here (owner); it is in the project's full menu (⋯, More options)

                // the song list (owner: like the web app and the desktop, and hold a song and slide it to reorder)
                if find.isEmpty {
                    undoKey
                    songList.padding(.top, 16).dropDestination(for: String.self) { items, _ in dropOnTracklist(items, c: col) } } else {
                    // while searching: one list of the matching songs (discs set aside); a tap plays from that song
                    let hits = rows.filter { Search.hit(find, $0.title, $0.track?.artist ?? "") }
                    if hits.isEmpty { Text("No songs match “\(find)”.").font(.compass(15)).foregroundStyle(t.ink3).padding(30) }
                    else { list(hits, queue: playRows, renumber: false, c: col).padding(.top, 12) }
                }
                if let c = col, isProject(c) { drawers(c) }
                if rowsReady, rows.isEmpty, let c = col {
                    let kind = isProject(c) ? "project" : "album"
                    Text(isProject(c) ? "No songs yet. Add them with the + key." : lib.guest ? "No songs in this \(kind) yet." : "No songs in the cloud for this \(kind) yet.").font(.compass(15)).foregroundStyle(t.ink3).padding(30)
                        .dropDestination(for: String.self) { items, _ in dropOnTracklist(items, c: c) } }
                }
                .background(alignment: .top) { PageShade(start: -90, span: 180, side: 30) }
            }.padding(.bottom, 150) // the last song stays clear of the + key and the mini player
        }.onAppear { scroller = proxy } }
        .scrollDisabled(listDragging)
        .background(t.ground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .task(id: ref.id + "|" + (col?.cover ?? "")) { if let c = col { art = await lib.coverURL(c) } else if let o = owned { art = lib.coverURL(o) } }
        .onChange(of: art) { _, u in Wash.shared.open(u); refreshRows() } // Crystal: the open album's colours lead while it is open
        // the songs get ready while the page is open: once it has slid in, so the players made for them never take
        // frames from the slide (owner, Dec 10: lag opening an album)
        .task(id: playRows.map(\.id)) {
            try? await Task.sleep(for: .milliseconds(600))
            if Task.isCancelled { return }
            Player.shared.warm(playRows.map(\.item))
        }
        .onAppear { refreshRows(); if art != nil { Wash.shared.open(art) } } // back on this page from one opened over it: its colours again
        .onChange(of: ref) { _, _ in refreshRows() }
        .onChange(of: rowSource) { _, _ in refreshRows() }
        // the playing song, read once the change has landed: a song from another project changes the queue and the
        // index in either order, and reading at once kept this page's old row lit (owner, Dec 7)
        .onReceive(Player.shared.$index.combineLatest(Player.shared.$queue)) { _ in
            DispatchQueue.main.async { playingId = Player.shared.current?.id }
        }
        // the album was deleted (here or on another device): leave its page instead of showing it blank
        .onChange(of: col == nil) { _, gone in if gone, case .col = ref { dismiss() } }
        .onDisappear { Wash.shared.open(nil); lit = nil }
        .onChange(of: playingId) { _, _ in if lit != nil { withAnimation(.easeOut(duration: 0.3)) { lit = nil } } } // played: the jump ends
        // pull down: the latest from the cloud (songs, details, the cover and the saved CD and vinyl) made on other devices (owner, Dec 7)
        .refreshable { CaseModels.shared.forget(ref); await lib.load(); refreshed += 1 }
    }

    /// The round keys show unless the page is a project with no songs yet (owner, Dec 8: simpler).
    private var showKeys: Bool { !(rows.isEmpty && col.map(isProject) == true) }

    // MARK: Compass layout (the default): back, search, record and the menu; the 3D case; the title; one row of big keys

    @ViewBuilder private var compassTop: some View {
        HStack {
            Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42))
            // the search key turns into a search bar across the top (owner, Dec 9)
            if findOpen {
                SearchField(text: $find, prompt: "Search songs", cancel: { withAnimation(.spring(duration: 0.3)) { findOpen = false } })
                    .transition(.move(edge: .trailing).combined(with: .opacity))
            } else {
                Spacer()
                if !rows.isEmpty { SearchKey { withAnimation(.spring(duration: 0.3)) { findOpen = true } } }
                if let c = col, isProject(c) {
                    // Record lives in projects only (owner): never on albums (digital or local) or the Converted folder
                    // a red dot in an ink ring (as the Record sheet's key), so it reads as a key in light and dark
                    Button { recording = true } label: {
                        ZStack { Circle().stroke(t.ink, lineWidth: 2).frame(width: 26, height: 26); Circle().fill(t.danger).frame(width: 16, height: 16) }
                    }.buttonStyle(.key(42))
                        .accessibilityLabel("Record")
                }
                AlbumMenuButton(ref: ref, big: true)
            }
        }.padding(.horizontal, 16).frame(minHeight: 42)

        // the real case when the album has one in the cloud (the CD Creator's, or the Store author's); else the flat cover
        AlbumArt3D(ref: ref, art: art, showSwitch: true).id(refreshed)
            .aspectRatio(1, contentMode: .fit).padding(.horizontal, 40) // one square: the cover, the CD and the vinyl all the same size, and big (owner)
            .padding(.top, 8)
    }

    // preview 3 (owner): the title and one line under it, at the left; then one row of round keys:
    // shuffle, the CD key, play, download and share
    @ViewBuilder private var compassHead: some View {
        VStack(alignment: .leading, spacing: 4) {
            titleView(25)
            // while the + key's Add track uploads into this project: its progress in place of the line
            Text(lineUnderTitle).font(.compass(15, .bold)).foregroundStyle(t.ink3)
                .onTapGesture { openArtist() }.accessibilityAddTraits(artist.isEmpty ? [] : .isButton)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 22).padding(.horizontal, 24)
        // one centred row (preview 3): the keys keep together around play whichever of them show. Hidden while a
        // project has no songs: greyed-out keys did nothing (owner, Dec 8: simpler)
        if showKeys { keyRow }
    }
    private var addingHere: String? { openPage.project?.id == col?.id ? openPage.adding : nil }
    /// The artist's name opens their Compass profile: follow or unfollow, and their releases (owner, Dec 12).
    private func openArtist() {
        guard addingHere == nil, !artist.isEmpty, !lib.guest else { return }
        Haptic.tap()
        let name = artist.components(separatedBy: ", ").first ?? artist
        Task { if let o = await ArtistLink.find(name) { artistPage = o } else { Uploads.shared.say(name + " has no Compass profile yet.") } }
    }
    private var lineUnderTitle: String { addingHere ?? ([artist] + [subline]).filter { !$0.isEmpty }.joined(separator: " · ") }

    /// The name, typed in place on a project (tap it; owner, Dec 8): Done or Return keeps it. A verified (digital) album
    /// carries the green seal after its name (owner).
    @ViewBuilder private func titleView(_ size: CGFloat, seal: Bool = true) -> some View {
        if titleEdit != nil, let c = col {
            HStack(spacing: 10) {
                TextField("Project name", text: Binding(get: { titleEdit ?? "" }, set: { titleEdit = $0 }))
                    .font(.compass(size, .heavy)).focused($titleFocus).submitLabel(.done)
                    .onSubmit { saveTitle(c) }
                    .onChange(of: titleFocus) { _, on in if !on, titleEdit != nil { saveTitle(c) } } // tapping away keeps it too
                Button("Done") { saveTitle(c) }.buttonStyle(.key)
            }
        } else {
            let mark: Text = seal ? sealMark(size) : Text("")
            (Text(title) + mark)
                .font(.compass(size, .heavy)).multilineTextAlignment(.leading)
                .onTapGesture { if let c = col, isProject(c) { titleEdit = c.name; DispatchQueue.main.async { titleFocus = true } } }
                .accessibilityHint(col.map(isProject) == true ? "Tap to rename" : "")
        }
    }
    private func sealMark(_ size: CGFloat) -> Text {
        if !isVerified, let id = col?.id, ITunesMarks.isITunes(id) { return BadgeImages.itunesMark(capsOf: size) }
        guard isVerified else { return Text("") }
        return Text("\u{00A0}") + Text(Image(uiImage: VerifiedSealPic.image)).baselineOffset(VerifiedSealPic.offset(capsOf: size))
    }

    /// Shuffle, the CD key, play, download and share (split out of `page`: one expression was too slow for the type checker).
    private var keyRow: some View {
        HStack(spacing: 16) {
            shuffleKey(48)
            discKey(48)
            // pause while this album plays, play again from where it is (owner: the key stayed "static")
            Button { playOrPause() } label: {
                Image(systemName: mine && playingNow ? "pause.fill" : "play.fill").font(.system(size: 24)).offset(x: mine && playingNow ? 0 : 2)
                    .contentTransition(.symbolEffect(.replace))
            }.buttonStyle(.key(62, silver: true)).accessibilityLabel(mine && playingNow ? "Pause" : "Play")
            .playingNow(playMatch, mine: $mine, playing: $playingNow)
            downloadKey(48)
            shareKey(48)
        }
        .frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 18).disabled(rows.isEmpty)
    }

    // MARK: Compact layout (owner, Dec 9): a flat cover beside the title, round keys and one oval Play key. No 3D here:
    // the disc key opens the Cover window, and the CD or vinyl picked there shows in the player.

    private var compactTop: some View {
        HStack(spacing: 0) { // each 34-point key takes a 42-point touch, so the keys look 8 points apart
            Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 15, weight: .bold)) }
                .buttonStyle(.round(34)).accessibilityLabel("Back")
            if findOpen {
                SearchField(text: $find, prompt: "Search songs", cancel: { withAnimation(.spring(duration: 0.3)) { findOpen = false } })
                    .padding(.leading, 4).transition(.move(edge: .trailing).combined(with: .opacity))
            } else {
                Spacer()
                if showKeys { shareKey(34).disabled(rows.isEmpty) } // as Compass: none on a project with no songs yet
                if !rows.isEmpty {
                    Button { withAnimation(.spring(duration: 0.3)) { findOpen = true } } label: { Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .bold)) }
                        .buttonStyle(.round(34)).accessibilityLabel("Search")
                }
                if let c = col, isProject(c) {
                    Button { recording = true } label: {
                        ZStack { Circle().stroke(t.ink, lineWidth: 1.6).frame(width: 20, height: 20); Circle().fill(t.danger).frame(width: 12, height: 12) }
                    }.buttonStyle(.round(34)).accessibilityLabel("Record")
                }
                AlbumMenuButton(ref: ref, key: 34)
            }
        }.padding(.horizontal, 12).frame(minHeight: 42)
    }

    @ViewBuilder private var compactHead: some View {
        HStack(alignment: .center, spacing: 13) { // the words centred on the cover (owner, Dec 9)
            Cover(url: art).frame(width: 150, height: 150)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .shadow(color: .black.opacity(0.35), radius: 12, y: 8)
            VStack(alignment: .leading, spacing: 4) {
                titleView(20, seal: false).lineLimit(3).minimumScaleFactor(0.8)
                if !artist.isEmpty { (Text(artist) + sealMark(13)).font(.compass(13)).foregroundStyle(t.ink2).lineLimit(2)
                    .onTapGesture { openArtist() }.accessibilityAddTraits(.isButton) }
                // songs and the whole length (or the upload's progress while songs are added): plain small grey type,
                // always smaller than the name, no bubble (owner, Dec 9)
                Text(lcdLine).font(.system(size: 10.5, weight: .bold, design: .monospaced)).foregroundStyle(t.ink3).lineLimit(2).padding(.top, 2)
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16).padding(.top, 14)
        if showKeys { compactKeys }
    }
    private var lcdLine: String {
        if let a = addingHere { return a }
        let n = rows.count == 1 ? "1 SONG" : "\(rows.count) SONGS"
        let total = col.map { lib.tracks(of: $0).reduce(0) { $0 + $1.dur } } ?? 0
        guard total > 0 else { return n }
        let s = Int(total)
        let len = s >= 3600 ? String(format: "%ld:%02ld:%02ld", s / 3600, s / 60 % 60, s % 60) : String(format: "%ld:%02ld", s / 60, s % 60)
        return n + " · " + len
    }
    private var compactKeys: some View {
        HStack(spacing: 0) {
            Button { playOrPause() } label: {
                HStack(spacing: 6) {
                    Image(systemName: mine && playingNow ? "pause.fill" : "play.fill").font(.system(size: 13, weight: .bold)).contentTransition(.symbolEffect(.replace))
                    Text(mine && playingNow ? "Pause" : "Play").font(.compass(15, .bold))
                }.frame(maxWidth: .infinity)
            }.buttonStyle(KeyStyle(silver: true, pill: 34)).accessibilityLabel(mine && playingNow ? "Pause" : "Play")
            .playingNow(playMatch, mine: $mine, playing: $playingNow)
            shuffleKey(34)
            discKey(34)
            downloadKey(34)
        }
        .padding(.horizontal, 12).padding(.top, 8).disabled(rows.isEmpty)
    }

    // MARK: the keys both layouts share, at the layout's size

    private func iconSize(_ s: CGFloat) -> CGFloat { s >= 48 ? 18 : 15 }
    /// Compass's 48-point keys sit solid as over artwork (as before); Compact's sit on the page.
    private func keyStyle(_ s: CGFloat) -> KeyStyle { s >= 48 ? .roundOnArt(s) : .round(s) }
    // the key changes at once on a tap; the player's own word reaches it a moment later (PlayKeyState)
    private func playOrPause() { if mine { playingNow.toggle(); Player.shared.toggle() } else { Player.shared.play(playRows.map(\.item)) } }
    private func shuffleKey(_ s: CGFloat) -> some View {
        Button { let q = playRows; Player.shared.play(q.map(\.item), at: Int.random(in: 0..<max(1, q.count)), shuffled: true) } label: { Image(systemName: "shuffle").font(.system(size: iconSize(s), weight: .bold)) }
            .buttonStyle(keyStyle(s)).accessibilityLabel("Shuffle")
    }
    /// The CD key: the Cover window, to pick the cover art, the CD or the vinyl (owner, Dec 9).
    private func discKey(_ s: CGFloat) -> some View {
        Button { coverOpen = true } label: { LogoDisc().frame(width: s * 2 / 3, height: s * 2 / 3) }
            .buttonStyle(keyStyle(s)).accessibilityLabel("Cover").accessibilityHint("Opens the Cover window")
            .sheet(isPresented: $coverOpen) { CoverSheet(ref: ref).compassSheet() }
    }
    /// The download key stays once the songs are on this iPhone, hollow (owner): a tap offers to remove the
    /// download and says how much room it takes. None without an account, nor when every song is only on
    /// this iPhone (there is nothing to download or remove).
    @ViewBuilder private func downloadKey(_ s: CGFloat) -> some View {
        if !lib.guest && !cloudKeys.isEmpty {
            if allSaved {
                Button { removeSize = ByteCountFormatter.string(fromByteCount: offline.size(cloudKeys), countStyle: .file); removeAsk = true } label: {
                    Image(systemName: "arrow.down").font(.system(size: iconSize(s), weight: .bold))
                }
                .buttonStyle(HollowKey(size: s)).accessibilityLabel("Downloaded")
                // on the key itself, so it opens from the key (owner: "make it a child of the button")
                .confirmationDialog("Downloaded to this iPhone", isPresented: $removeAsk, titleVisibility: .visible) {
                    Button("Remove Download", role: .destructive) { for k in cloudKeys where offline.has(k) { offline.remove(k) } }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("It takes \(removeSize) of storage on this iPhone. The songs stay in your cloud and play from there.")
                }
            } else {
                Button { if !fetching && !offline.albums.contains(ref.id) { saveAll() } } label: {
                    if fetching || downloading { DownloadRing(done: savedCount, total: cloudKeys.count).scaleEffect(s < 40 ? 0.8 : 1) }
                    else { Image(systemName: "arrow.down").font(.system(size: iconSize(s), weight: .bold)) }
                }
                .buttonStyle(keyStyle(s))
                .accessibilityLabel(dlLabel)
            }
        }
    }
    /// A digital album from the Store: Share, not Export (owner). Its public Store page by link. Lend is hidden
    /// until the server has a loan route (Cosmo; owner, Dec 8: simpler). A project or local album: the share sheet.
    @ViewBuilder private func shareKey(_ s: CGFloat) -> some View {
        if let o = owned, let u = URL(string: Config.api.absoluteString + "/#/album/" + o.release) {
            Menu {
                ShareLink(item: u, subject: Text(o.title), message: Text(o.title + " · " + o.artist)) { Label("Share link", systemImage: "link") }
                Button { messaging = true } label: { Label("Send in Messages", systemImage: "message") }
            } label: { Image(systemName: "square.and.arrow.up").font(.system(size: iconSize(s), weight: .bold)).offset(y: -1) }
            .buttonStyle(keyStyle(s)).accessibilityLabel("Share")
            .sheet(isPresented: $messaging) { SendInMessagesSheet(text: o.title + " · " + o.artist + "\n" + u.absoluteString, what: o.title).compassSheet() }
        }
        if let c = col, !lib.guest, !(c.isLocalAlbum && c.verified), !ITunesMarks.isITunes(c.id) {
            Button { ShareHold.tap { sharing = c } } label: { Image(systemName: "square.and.arrow.up").font(.system(size: iconSize(s), weight: .bold)).offset(y: -1) }
                .buttonStyle(keyStyle(s)).accessibilityLabel("Share")
                .shareHold(track: nil, col: c)
        } else if let c = col, ITunesMarks.isITunes(c.id) {
            // licensed through Apple: the key shows dimmed and says why it can't be shared (owner, Dec 10)
            Button { Haptic.tap(); licensed = c.id } label: { Image(systemName: "square.and.arrow.up").font(.system(size: iconSize(s), weight: .bold)).offset(y: -1).opacity(0.4) }
                .buttonStyle(keyStyle(s)).accessibilityLabel("Share (licensed)")
                .licensedAlert($licensed)
        }
    }

    var body: some View {
        page
        .sheet(item: $artistPage) { o in (o.me ? ProfileView() : ProfileView(handle: o.handle)).compassSheet() }
        // the + key follows the page (owner, Dec 8): Add track and Convert on a project, none on an album
        .onAppear { OpenPage.shared.ref = ref }
        .onDisappear { if OpenPage.shared.ref == ref { OpenPage.shared.ref = nil } }
        .sheet(item: $menuFor) { tr in TrackMenu(track: tr, col: col, art: art, demoMore: demoMore).compassSheet().menuDetents() }
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openMenu)) { n in // screenshots only
            demoMore = n.object as? Bool ?? false; menuFor = col?.tracks.first.flatMap { lib.track($0) } }
        .alert("Rename disc", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Disc name", text: $discName)
            Button("Save") { if let d = renaming, let c = col { Task { await lib.apply(["op": "renameDisc", "colId": c.id, "discId": d.id, "name": discName.trimmingCharacters(in: .whitespaces)]) } }; renaming = nil }
            Button("Cancel", role: .cancel) { renaming = nil }
        } message: { Text("Leave it empty for \"Disc 1\", \"Disc 2\"…") }
        .sheet(item: $sharing) { c in ShareLinkSheet(kind: .project(c)).compassSheet() }
        .sheet(item: $shareSong) { tr in ShareLinkSheet(kind: .track(tr, col)).compassSheet() }
        .sheet(item: $exportURL) { u in ShareSheet(items: [u]) }
        .fullScreenCover(item: $notesFor) { c in ProjectNotesView(col: c) }
        .sheet(isPresented: $recording) { Group { if let c = col { RecordSheet(project: c) } }.compassSheet() }
        .sheet(isPresented: Binding(get: { ownedMenu != nil }, set: { if !$0 { ownedMenu = nil } })) {
            Group { if let o = owned, let m = ownedMenu { OwnedSongMenu(o: o, n: m.0, file: m.1) } }.compassSheet().menuDetents() }
    }

    /// The project's folders under the tracklist: Demos (its Undesignated songs marked Demo: recordings land here, and the
    /// folder appears with the first one), Undesignated (the rest of the drawer) and Instrumentals. Tap to open; a song plays
    /// within its folder only, never with the tracklist.
    @ViewBuilder private func drawers(_ c: Col) -> some View {
        let cuts = c.cutsHidden ? [] : c.cuts.compactMap(lib.track), inst = c.instHidden ? [] : c.inst.compactMap(lib.track) // Project settings can hide either drawer
        let alt = c.alt.compactMap(lib.track)
        let folders: [(String, String, [Track])] = [
            // PLACEHOLDER: the server has no folders inside a project yet, so Demos is the desktop's own definition (the
            // Undesignated songs whose status is Demo). A real Demos folder needs a project-folder op from Cosmo.
            ("demos", "Demos", cuts.filter { $0.status == "demo" }),
            ("cuts", "Undesignated", cuts.filter { $0.status != "demo" }),
            ("inst", "Instrumentals", inst),
            ("alt", "Alternates", alt)].filter { !$0.2.isEmpty }
        Group {
            VStack(spacing: 10) {
                ForEach(folders, id: \.0) { f in
                    let open = openDrawer == f.0
                    VStack(spacing: 0) {
                        Button { withAnimation(.spring(duration: 0.3)) { openDrawer = open ? nil : f.0 } } label: {
                            HStack(spacing: 12) {
                                Image(systemName: f.0 == "demos" ? "mic" : f.0 == "inst" ? "pianokeys" : f.0 == "alt" ? "square.stack" : "tray").font(.system(size: 17, weight: .semibold)).frame(width: 26)
                                Text(f.1).font(.compass(18, .bold))
                                Text(String(f.2.count)).font(.compass(15, .bold)).foregroundStyle(t.ink3)
                                Spacer()
                                Image(systemName: "chevron.right").font(.system(size: 14, weight: .heavy)).rotationEffect(.degrees(open ? 90 : 0)).foregroundStyle(t.ink3)
                            }.foregroundStyle(t.ink).padding(.horizontal, 16).frame(height: 56).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        if open {
                            let items = f.2.map { Offline.item($0, in: c, art: art) }
                            ForEach(Array(f.2.enumerated()), id: \.element.id) { i, tr in
                                HStack(spacing: 12) {
                                    Text(tr.title).font(.compass(17, .bold)).foregroundStyle(playingId == items[i].id ? t.play : t.ink).lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                                    // the song it is the instrumental of, as the desktop's "Title (Song)"; a tap goes to it (owner, Dec 8)
                                    if f.0 == "inst", let sid = tr.instOf.first, let song = lib.track(sid) {
                                        Button { goToSong(song, in: c) } label: {
                                            Text("(" + song.title + ")").font(.compass(16, .bold)).foregroundStyle(t.accent).lineLimit(1)
                                        }.buttonStyle(.plain).accessibilityLabel("Go to \(song.title)")
                                    }
                                    // the tag the desktop and the web show (Cosmo's): "(alternate of <song>)"; a tap goes to it (owner, Dec 10)
                                    if let pid = tr.altOf, let song = lib.track(pid) {
                                        Button { goToSong(song, in: c) } label: {
                                            Text("(alternate of " + song.title + ")").font(.compass(16, .bold)).foregroundStyle(t.accent).lineLimit(2).multilineTextAlignment(.leading)
                                        }.buttonStyle(.plain).accessibilityLabel("Alternate of \(song.title). Go to it")
                                    }
                                    Spacer(minLength: 0)
                                    Button { menuFor = tr } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44) }.buttonStyle(.plain)
                                        .accessibilityLabel("More for \(tr.title)")
                                }
                                .padding(.leading, 16).padding(.trailing, 6).frame(minHeight: 54).padding(.vertical, 6).contentShape(Rectangle()) // from the island's edge, under the folder's icon (owner, Dec 10)
                                .onTapGesture { Player.shared.play(items, at: i) }
                                .contextMenu {
                                    Button { Player.shared.play(items, at: i) } label: { Label("Play", systemImage: "play.fill") }
                                    Button { Player.shared.playNext([items[i]]) } label: { Label("Play next", systemImage: "text.line.first.and.arrowtriangle.forward") }
                                    Button { Task { exportURL = await FileExport.song(tr) } } label: { Label("Export", systemImage: "square.and.arrow.up.on.square") }
                                    if !lib.guest {
                                        Button { toTracklist(tr.id, from: f.0, in: c) } label: { Label("Move to the tracklist", systemImage: "list.number") }
                                    }
                                    Divider()
                                    Button { menuFor = tr } label: { Label("More…", systemImage: "ellipsis.circle") }
                                }
                                .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top)
                                // drag a song up onto the tracklist to move it there (owner, Dec 8)
                                .modifier(SongLift(on: !lib.guest, tag: "song:" + f.0 + ":" + tr.id, title: tr.title))
                            }
                        }
                    }.island(18)
                }
                // Project Notes (owner, Dec 12): every song's note, in one place, from a row in the folders' style.
                if !lib.guest {
                    let written = ProjectNotes.songs(c, lib).filter { !($0.lyrics ?? "").isEmpty }.count
                    Button { notesFor = c } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "doc.text").font(.system(size: 17, weight: .semibold)).frame(width: 26)
                            Text("Project Notes").font(.compass(18, .bold))
                            if written > 0 { Text(String(written)).font(.compass(15, .bold)).foregroundStyle(t.ink3) }
                            Spacer()
                            Image(systemName: "chevron.right").font(.system(size: 14, weight: .heavy)).foregroundStyle(t.ink3)
                        }.foregroundStyle(t.ink).padding(.horizontal, 16).frame(height: 56).contentShape(Rectangle())
                    }.buttonStyle(.plain).island(18)
                }
            }.padding(.horizontal, 16).padding(.top, 22)
        }
    }

    /// A song from one of the project's folders goes up to the tracklist, at its end (owner, Dec 8: "move undesignated
    /// tracks up to the playlist via dragging or sub menus").
    private func toTracklist(_ id: String, from folder: String, in c: Col) {
        let op: String = folder == "inst" ? "moveFromInst" : folder == "alt" ? "moveFromAlt" : "moveFromCuts"
        Haptic.tick()
        Task { await lib.apply(["op": op, "colId": c.id, "trackId": id, "to": "tracks"]) }
    }
    /// The tracklist takes a song dropped from the folders below it ("song:<folder>:<id>").
    private func dropOnTracklist(_ items: [String], c: Col?) -> Bool {
        guard let c, isProject(c), let s = items.first, s.hasPrefix("song:") else { return false }
        let parts = s.split(separator: ":", maxSplits: 2).map(String.init)
        guard parts.count == 3, !c.tracks.contains(parts[2]) else { return false }
        toTracklist(parts[2], from: parts[1], in: c)
        return true
    }

    /// An instrumental's tag: the song in this tracklist is scrolled to and lit; a song not in it plays (Cosmo's rule for
    /// every platform, Dec 8).
    private func goToSong(_ song: Track, in c: Col) {
        guard rows.contains(where: { $0.id == song.id }), let s = scroller else { Player.shared.play([Offline.item(song, in: c, art: art)]); return }
        Haptic.tap()
        withAnimation(.easeInOut(duration: 0.45)) { s.scrollTo(song.id, anchor: .center) }
        withAnimation(.easeOut(duration: 0.25)) { lit = song.id }
    }

    /// A project, not an album: digital albums have no col, local albums are isLocalAlbum, Converted by Compass is a folder.
    private func isProject(_ c: Col) -> Bool { !c.isLocalAlbum && !c.isFolder && c.archived != true && c.name != Library.convertedName }

    private func refreshRows() { rows = makeRows(); rowsReady = true }

    private func saveTitle(_ c: Col) {
        let n = (titleEdit ?? "").trimmingCharacters(in: .whitespaces)
        titleEdit = nil; titleFocus = false
        if !n.isEmpty, n != c.name { Task { await lib.apply(["op": "renameProject", "colId": c.id, "name": n]) } }
    }

    // MARK: discs (the desktop's discGroups): a project with two or more discs shows each under its own heading; songs keep
    // one order in the project and each belongs to a disc.

    /// What plays when the project plays: every disc in order, except those set to play on their own (desktop playTracks).
    private var playRows: [Row] {
        // songs still being brought in are left out until their audio is here
        let here = rows.filter { Uploads.shared.arriving[$0.id] == nil }
        guard let c = col, c.hasDiscs else { return here }
        let r = (c.discs ?? []).filter { $0.solo != true }.flatMap { d in here.filter { c.discId(of: $0.id) == d.id } }
        return r.isEmpty ? here : r // every disc plays on its own: Play still plays the album
    }
    private var canEditDiscs: Bool { guard let c = col else { return false }; return canReorder && !lib.guest && (isProject(c) || c.isLocalAlbum) }

    @ViewBuilder private var songList: some View {
        if let c = col, c.hasDiscs {
            VStack(spacing: 18) {
                ForEach(c.discs ?? [], id: \.id) { d in
                    let part = rows.filter { c.discId(of: $0.id) == d.id }
                    VStack(spacing: 4) {
                        discHeader(c, d, count: part.count)
                        if part.isEmpty {
                            Text("No songs on this disc. Drag songs here, or move them from their ⋯ menu.").font(.compass(14)).foregroundStyle(t.ink3)
                                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 24).padding(.vertical, 8)
                                .background(RoundedRectangle(cornerRadius: 12).fill(t.accent.opacity(songOver == d.id ? 0.12 : 0)).padding(.horizontal, 8))
                        } else {
                            list(part, queue: d.solo == true ? part : playRows, renumber: true, c: c, disc: d.id)
                        }
                    }
                    // where each disc sits, so a song let go over it goes there; the disc being dragged from stays on top.
                    // Measured only while a song is held (the page cannot scroll then), not on every scroll frame.
                    .background { if dragDisc != nil { GeometryReader { g in Color.clear.preference(key: DiscFramesKey.self, value: [d.id: g.frame(in: .global)]) } } }
                    .zIndex(dragDisc == d.id ? 1 : 0)
                }
                if canEditDiscs { addDiscKey(c) }
            }
            .onPreferenceChange(DiscFramesKey.self) { f in if !f.isEmpty { discFrames = f } }
            // a song let go over another disc has landed there: its gap closes as the song takes that place
            .onChange(of: c.discOf) { _, _ in if dragDisc == nil { songOver = nil; songAt = nil } }
        } else {
            VStack(spacing: 12) {
                list(rows, queue: rows, renumber: false, c: col)
                if let c = col, canEditDiscs, !rows.isEmpty { addDiscKey(c) }
            }
        }
    }

    /// One run of songs. A tap plays `queue` from that song; a reorder inside a disc keeps the other discs' songs in place.
    private func list(_ part: [Row], queue: [Row], renumber: Bool, c: Col?, disc: String? = nil) -> some View {
        var away: ((String, CGPoint) -> Bool)? = nil
        var hold: ((Bool) -> Void)? = nil
        var follow: ((CGPoint, CGFloat) -> Bool)? = nil
        var gap: ((Int?) -> Void)? = nil
        if let disc, let c, canEditDiscs {
            away = { id, _ in dropOnDisc(id, c: c) }
            hold = { on in
                dragDisc = on ? disc : nil
                if on { songOver = nil; songAt = nil } else { carry.point = nil }
            }
            follow = { p, tall in overDisc(p, tall, from: disc) }
            gap = { g in if songOver == disc, songAt != g { songAt = g } }
        }
        let incoming: Bool = disc != nil && songOver == disc
        return TrackList(lines: part.enumerated().map { i, r in
                      TrackLine(id: r.id, n: renumber ? i + 1 : r.n, title: r.title,
                                artist: r.track.map { $0.dispArtist(artist) } ?? artist,
                                dur: r.track.map { tr in tr.versions.first(where: { $0.id == tr.ver })?.dur ?? tr.dur } ?? 0,
                                explicit: r.explicit, downloaded: offline.has(r.key),
                                onPhone: !lib.guest && LocalMigration.isOnThisPhone(r.key)) },
                  playingId: part.first(where: { $0.item.id == playingId })?.id,
                  canReorder: canReorder && find.isEmpty, // no reordering a search's hits
                  onTap: { i in
                      lit = nil // a tap on the lit song ends the jump, even if it plays already
                      let id = part[i].id
                      let q = queue.contains(where: { $0.id == id }) ? queue : part
                      Player.shared.play(q.map(\.item), at: q.firstIndex { $0.id == id } ?? 0) },
                  onMenu: { i in let r = part[i]; if let tr = r.track { menuFor = tr } else { ownedMenu = (r.n - 1, r.id) } },
                  onReorder: { ids in
                      guard let c else { return }
                      let before = c.tracks
                      let moved = Set(ids)
                      var it = ids.makeIterator()
                      // the songs of this run take their new order in the places they held; every other song stays put
                      var full = c.tracks.map { moved.contains($0) ? (it.next() ?? $0) : $0 }
                      full += ids.filter { !full.contains($0) }
                      Task { await lib.apply(["op": "reorder", "colId": c.id, "order": full]) }
                      if full != before { offerUndo(before) }
                  },
                  dragging: $listDragging,
                  onShare: lib.guest || col.map({ ITunesMarks.isITunes($0.id) }) == true ? nil : { i in shareSong = part[i].track },
                  canShare: { i in part[i].track != nil },
                  shareTrack: { i in part[i].track },
                  lit: lit,
                  onDropAway: away,
                  onHold: hold,
                  onCarry: follow,
                  carry: carry,
                  incoming: incoming,
                  onGap: gap)
    }

    /// A held song moved (owner, Dec 9: "a haptic indicator that u reached the drag and drop threshold and can release"):
    /// over another disc, that disc's heading lights up and its songs open a gap under the finger, with one haptic as the
    /// finger crosses into it and a lighter one if it crosses back, so you feel when letting go will move the song.
    /// Answers true while it is over another disc.
    private func overDisc(_ p: CGPoint, _ tall: CGFloat, from disc: String) -> Bool {
        let to: String? = discFrames.first(where: { $0.key != disc && $0.value.insetBy(dx: -40, dy: 0).contains(p) })?.key
        if to != songOver {
            if to != nil { Haptic.hold() } else { Haptic.tap() }
            withAnimation(.easeOut(duration: 0.18)) { songOver = to; songAt = nil }
        }
        carry.height = tall
        let q: CGPoint? = to == nil ? nil : p
        if carry.point != q { carry.point = q }
        return to != nil
    }

    /// A song let go over another disc goes to that disc (moveTrackDisc, as its ⋯ menu does), at the gap it opened there
    /// (owner, Dec 9): a reorder of the project's one order puts it before the song below the gap, or after that disc's
    /// last song. The gap stays open until the song lands in it (discOf changes), or two seconds if the move did not take.
    private func dropOnDisc(_ id: String, c: Col) -> Bool {
        guard let to = songOver else { return false }
        let there: [String] = rows.filter { $0.id != id && c.discId(of: $0.id) == to }.map(\.id)
        let move: [String: Any] = ["op": "moveTrackDisc", "colId": c.id, "trackId": id, "discId": to]
        var full: [String] = c.tracks.filter { $0 != id }
        var at: Int? = nil
        if let g = songAt, g < there.count {
            at = full.firstIndex(of: there[g])
        } else if let last = there.last, let k = full.firstIndex(of: last) {
            at = k + 1
        }
        if let at, c.tracks.contains(id) { full.insert(id, at: at) } else { full = c.tracks }
        let order: [String: Any] = ["op": "reorder", "colId": c.id, "order": full]
        let ops: [[String: Any]] = full != c.tracks ? [move, order] : [move]
        Task { await lib.apply(ops) }
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2))
            if dragDisc == nil { songOver = nil; songAt = nil }
        }
        return true
    }

    @ViewBuilder private var undoKey: some View {
        if undoOrder != nil, let c = col {
            Button { undoReorder(c) } label: { Label("Undo", systemImage: "arrow.uturn.backward") }
                .buttonStyle(.key).frame(maxWidth: .infinity, alignment: .trailing).padding(.horizontal, 20).padding(.top, 12)
                .transition(.opacity)
        }
    }
    private func offerUndo(_ order: [String]) {
        withAnimation(.spring(duration: 0.3)) { undoOrder = order }
        undoTask?.cancel()
        undoTask = Task { @MainActor in
            try? await Task.sleep(for: .seconds(6))
            if !Task.isCancelled { withAnimation(.spring(duration: 0.3)) { undoOrder = nil } }
        }
    }
    private func undoReorder(_ c: Col) {
        guard let o = undoOrder else { return }
        undoTask?.cancel()
        withAnimation(.spring(duration: 0.3)) { undoOrder = nil }
        Task { await lib.apply(["op": "reorder", "colId": c.id, "order": o]) }
    }

    private func discHeader(_ c: Col, _ d: Col.Disc, count: Int) -> some View {
        let D = c.discs ?? [], k = D.firstIndex { $0.id == d.id } ?? 0
        return HStack(spacing: 10) {
            LogoDisc(color: t.ink2).frame(width: 22, height: 22)
            VStack(alignment: .leading, spacing: 1) {
                Text(c.discLabel(d)).font(.compass(19, .heavy)).foregroundStyle(t.ink)
                Text([count == 1 ? "1 song" : "\(count) songs", d.solo == true ? "plays on its own" : nil].compactMap { $0 }.joined(separator: " · "))
                    .font(.compass(13, .bold)).foregroundStyle(t.ink3)
            }
            Spacer()
            if canEditDiscs {
                Menu {
                    Button { discName = d.name ?? ""; renaming = d } label: { Label("Rename disc", systemImage: "pencil") }
                    Button { Task { await lib.apply(["op": "setDiscPlay", "colId": c.id, "discId": d.id, "on": d.solo == true]) } } label: {
                        Label(d.solo == true ? "Play with the album" : "Play on its own", systemImage: d.solo == true ? "rectangle.stack" : "rectangle")
                    }
                    if k > 0 { Button { Task { await lib.apply(["op": "moveDisc", "colId": c.id, "discId": d.id, "dir": -1]) } } label: { Label("Move disc up", systemImage: "arrow.up") } }
                    if k < D.count - 1 { Button { Task { await lib.apply(["op": "moveDisc", "colId": c.id, "discId": d.id, "dir": 1]) } } label: { Label("Move disc down", systemImage: "arrow.down") } }
                    Button(role: .destructive) { Task { await lib.apply(["op": "removeDisc", "colId": c.id, "discId": d.id]) } } label: {
                        Label("Remove disc (its songs stay)", systemImage: "minus.circle")
                    }
                } label: {
                    Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 40, height: 44).contentShape(Rectangle())
                }.accessibilityLabel("More for \(c.discLabel(d))")
            }
        }
        .padding(.leading, 20).padding(.trailing, 8).padding(.top, 6)
        // the disc itself is the play key (owner: no play button): a tap plays it from its first song, and tapping
        // again starts it over
        .contentShape(Rectangle())
        .onTapGesture { let part = rows.filter { c.discId(of: $0.id) == d.id }; if !part.isEmpty { Player.shared.play(part.map(\.item)) } }
        .accessibilityAddTraits(.isButton).accessibilityLabel("Play \(c.discLabel(d))")
        // owner, Dec 7: hold a disc and drag it onto another disc to reorder the discs, as songs are dragged. Sent as Move
        // disc up/down steps (moveDisc), which the desktop, the web and the server already know. Its songs stay on it.
        .background(RoundedRectangle(cornerRadius: 12).fill(t.accent.opacity(discOver == d.id || songOver == d.id ? 0.18 : 0)))
        .modifier(DiscDrag(on: canEditDiscs && D.count > 1, id: d.id, label: c.discLabel(d), over: $discOver) { from in
            guard let i = D.firstIndex(where: { $0.id == from }), i != k else { return }
            let ops = (0..<abs(k - i)).map { _ in ["op": "moveDisc", "colId": c.id, "discId": from, "dir": k > i ? 1 : -1] as [String: Any] }
            Task { await lib.apply(ops) }
        })
    }

    /// Add disc: the first time, the songs so far become Disc 1 and an empty Disc 2 follows (desktop edAddDisc).
    private func addDiscKey(_ c: Col) -> some View {
        Button {
            var op: [String: Any] = ["op": "addDisc", "colId": c.id, "discId": Edits.newId(), "name": ""]
            if (c.discs ?? []).isEmpty { op["firstId"] = Edits.newId() }
            Task { await lib.apply(op) }
        } label: { Label("Add disc", systemImage: "plus") }
        .buttonStyle(.key).frame(maxWidth: .infinity).padding(.top, 4)
    }

    private var allSaved: Bool { !rows.isEmpty && rows.allSatisfy { offline.has($0.key) || LocalMigration.isOnThisPhone($0.key) } }
    /// The songs that come from the cloud (a song only on this iPhone is not a download: it is never removed here).
    private var cloudKeys: [String] { rows.map(\.key).filter { !LocalMigration.isOnThisPhone($0) } }
    private var downloading: Bool { rows.contains { offline.busy.contains($0.key) } }
    private var savedCount: Int { cloudKeys.filter { offline.has($0) }.count }
    private var dlLabel: String { fetching || downloading ? "Downloading, \(savedCount) of \(cloudKeys.count)" : "Download" }
    private func saveAll() {
        guard Net.shared.online else { Uploads.shared.say("Downloading needs a connection."); return }
        let list = rows
        // the cover goes with the songs, so the album shows it offline too (owner)
        if let a = art { Task { let k = CoverCache.key(a); if await CoverCache.shared.disk(k) == nil { _ = await CoverCache.shared.fetch(a, key: k) }
            if let c = col, let id = c.cover { _ = await CoverCache.shared.fetch(a, key: "art:" + id) } } }
        // and its CD and vinyl, kept on the phone with it (owner, Dec 8: never loaded from the server again)
        let rf = ref
        Task { _ = await CaseModels.shared.scene(rf, .cd); _ = await CaseModels.shared.scene(rf, .vinyl) }
        fetching = true
        offline.albums.insert(rf.id) // the Library card's play key shows the ring too
        Task {
            for r in list where !offline.has(r.key) && !LocalMigration.isOnThisPhone(r.key) { if let u = try? await r.item.resolve() { try? await offline.save(r.key, from: u) } }
            fetching = false
            offline.albums.remove(rf.id)
        }
    }
}

/// The download key while Download All runs: a ring that fills clockwise from the top as each song lands, the arrow
/// inside (owner: a radial progress bar).
struct DownloadRing: View {
    var done: Int
    var total: Int
    var body: some View {
        let f: Double = total > 0 ? Double(done) / Double(total) : 0
        ZStack {
            Circle().stroke(.quaternary, lineWidth: 3)
            Circle().trim(from: 0, to: max(0.04, f)).stroke(.primary, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Image(systemName: "arrow.down").font(.system(size: 13, weight: .heavy))
        }
        .frame(width: 30, height: 30)
        .animation(.easeOut(duration: 0.4), value: f)
    }
}

/// A round key drawn as a ring with nothing inside: the download key once the songs are on this iPhone (owner:
/// "hollowed out to indicate project is downloaded").
private struct HollowKey: ButtonStyle {
    var size: CGFloat
    @Environment(\.theme) private var t
    func makeBody(configuration c: Configuration) -> some View {
        c.label.foregroundStyle(t.ink)
            .frame(width: size, height: size)
            .overlay(Circle().strokeBorder(t.ink.opacity(0.85), lineWidth: 2))
            .contentShape(Circle())
            .padding(size < 40 ? 4 : 0).contentShape(Rectangle()) // Compact: a 42-point touch, as its other keys
            .scaleEffect(c.isPressed ? 0.9 : 1)
            .opacity(c.isPressed ? 0.85 : 1)
            .animation(c.isPressed ? .spring(duration: 0.12) : .spring(duration: 0.32, bounce: 0.5), value: c.isPressed)
    }
}

struct ExplicitMark: View {
    @Environment(\.theme) private var t
    var body: some View {
        Text("E").font(.compass(10.5, .heavy)).foregroundStyle(t.ink2).frame(width: 17, height: 17)
            .background(RoundedRectangle(cornerRadius: 4).fill(t.keyFill)).overlay(RoundedRectangle(cornerRadius: 4).stroke(t.keyEdge))
    }
}

/// Publish: what happens, then the key. Partners will also be able to put the album in the Music Store from here; the
/// switch for it is hidden until it works (owner, Dec 8: simpler).
struct PublishSheet: View {
    var project: Col
    var go: () -> Void
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("\(project.name) becomes a local album in Albums › Local albums.")
                    Text("To change it later, choose Unpublish in its ⋯ menu. It goes to Archived, and a copy comes back to Projects for editing with every version of every song.").foregroundStyle(.secondary)
                }
                // PLACEHOLDER before 1.0: Music Store publishing for Partners ("Also put it in the Music Store",
                // Partners only); hidden until it works (owner, Dec 8: simpler)
            }
            .navigationTitle("Publish").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Publish") { dismiss(); go() }.bold() }
            }
        }
    }
}

extension Notification.Name {
    /// Opens the Music Player (RootView listens).
    static let compassOpenPlayer = Notification.Name("compass.openPlayer")
    /// Open a project's or album's page (object: AlbumRef): the playing song's title, in the island and the Music Player.
    static let compassOpenAlbum = Notification.Name("compass.openAlbum")
}

/// The page of the project or album a queued song comes from (owner: tap the playing title to go back to it).
@MainActor func openSource(of it: QueueItem?) {
    guard let it else { return }
    let lib = Library.shared
    var ref: AlbumRef?
    if let c = it.colId, lib.col(c) != nil { ref = .col(c) }
    else if let r = it.release, let o = lib.owned.first(where: { $0.release == r }) { ref = .owned(o) }
    guard let ref else { return }
    Haptic.tick()
    NotificationCenter.default.post(name: .compassOpenAlbum, object: ref)
}

/// A song in one of a project's folders that can be lifted and dropped on the tracklist (AlbumView.dropOnTracklist).
private struct SongLift: ViewModifier {
    var on: Bool
    var tag: String
    var title: String
    func body(content: Content) -> some View {
        if on {
            content.draggable(tag) { Label(title, systemImage: "music.note").padding(10).background(.regularMaterial, in: Capsule()) }
        } else { content }
    }
}

/// A disc header that can be lifted and dropped on another disc header (AlbumView's disc order).
private struct DiscDrag: ViewModifier {
    var on: Bool
    var id: String
    var label: String
    @Binding var over: String?
    var drop: (String) -> Void
    func body(content: Content) -> some View {
        if on {
            content
                .draggable("disc:" + id) { Label(label, systemImage: "opticaldisc").padding(10).background(.regularMaterial, in: Capsule()) }
                .dropDestination(for: String.self) { items, _ in
                    guard let s = items.first, s.hasPrefix("disc:") else { return false }
                    drop(String(s.dropFirst(5))); over = nil; return true
                } isTargeted: { t in if t { over = id } else if over == id { over = nil } }
        } else { content }
    }
}

/// The project or album page on screen, for the + key (RootView).
@MainActor final class OpenPage: ObservableObject {
    static let shared = OpenPage()
    @Published var ref: AlbumRef?
    /// The project on screen, if the page is a project's (not a digital or local album, nor Converted by Compass).
    var project: Col? {
        guard case .col(let id)? = ref, let c = Library.shared.col(id), !c.isLocalAlbum, !c.isFolder, c.archived != true, c.name != Library.convertedName else { return nil }
        return c
    }
    /// An album page (digital or local): no + key at all.
    var album: Bool {
        switch ref {
        case .owned?: return true
        case .col(let id)?: return Library.shared.col(id)?.isLocalAlbum == true
        default: return false
        }
    }
    /// Each file becomes a song at the end of the project's tracklist (a video gives its audio), named after the file.
    @Published var adding: String?
    func add(_ urls: [URL], to c: Col) {
        let lib = Library.shared
        Task {
            var failed = 0
            var ups: [Task<Void, Error>] = []
            for (i, u) in urls.enumerated() {
                adding = urls.count == 1 ? (lib.guest ? "Saving…" : "Uploading…") : (lib.guest ? "Adding " : "Uploading ") + "\(i + 1) of \(urls.count)…"
                do {
                    var f = try ImportedFile.copy(u)
                    if UTType(filenameExtension: f.pathExtension)?.conforms(to: .movie) == true { f = try await AudioOnly.extract(f) }
                    let d = (try? await AVURLAsset(url: f).load(.duration).seconds) ?? 0
                    let title = u.deletingPathExtension().lastPathComponent
                    if lib.guest {
                        _ = try await lib.addSong(file: f, title: title, artist: c.artistLine, dur: d, to: c.id, reload: false)
                    } else {
                        // on the tracklist at once, playing from this iPhone; the audio goes up behind it (owner, Dec 9)
                        ups.append(await lib.addSongNow(file: f, title: title, artist: c.artistLine, dur: d, to: c.id, after: ups.last))
                    }
                } catch { failed += 1 }
            }
            for up in ups { if (try? await up.value) == nil { failed += 1 } }
            await lib.load()
            adding = failed == 0 ? nil : failed == 1 ? "One file could not be added." : "\(failed) files could not be added."
            if failed > 0 { try? await Task.sleep(for: .seconds(4)); adding = nil }
        }
    }
}


/// The solid ground under a page's words (owner, Dec 8, as Spotify): clear at first, so the background shows, then an
/// eased fade (no edge, owner: "blend it better") to black in dark mode and white in light mode, all the way down past
/// the end of the page. `start` is where the fade begins, from the top of the view it is behind (negative: above it).
struct PageShade: View {
    @Environment(\.theme) private var t
    var start: CGFloat = -90
    var span: CGFloat = 180
    /// How far it reaches past its view's sides (to the edges of the page or the island).
    var side: CGFloat = 0
    var body: some View {
        // Classic: none, its grey gradient reads under words as it is (owner, Dec 9)
        let c: Color = t.style == .classic ? .clear : t.dark ? t.bg : Color.white
        VStack(spacing: 0) {
            LinearGradient(stops: Self.eased(c), startPoint: .top, endPoint: .bottom).frame(height: span)
            c
        }
        .padding(.top, start)
        .padding(.bottom, -1500)
        .padding(.horizontal, -side)
        .allowsHitTesting(false)
    }
    /// smoothstep from clear to solid in ten steps: it starts and ends softly
    private static func eased(_ c: Color) -> [Gradient.Stop] {
        (0...10).map { k in
            let x = Double(k) / 10
            let a = x * x * (3 - 2 * x)
            return Gradient.Stop(color: c.opacity(a), location: x)
        }
    }
}

private struct DiscFramesKey: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) { value.merge(nextValue()) { $1 } }
}

/// An artist's name to their Compass profile: GET /v1/search?type=users finds people by @handle, name and artist name.
/// The one whose artist name or name is exactly this one (any case) wins; nil when nobody has it.
@MainActor enum ArtistLink {
    struct Open: Identifiable { var handle: String; var me: Bool; var id: String { handle } }
    static func find(_ name: String) async -> Open? {
        let q = name.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty, let enc = q.addingPercentEncoding(withAllowedCharacters: .alphanumerics),
              let d = try? await API.json("/v1/search?type=users&q=" + enc), let users = d["users"] as? [[String: Any]] else { return nil }
        let key = q.lowercased()
        let same: ([String: Any]) -> Bool = { u in [u["artist"], u["name"], u["handle"]].contains { ($0 as? String)?.lowercased() == key } }
        guard let u = users.first(where: same), let h = u["handle"] as? String, !h.isEmpty else { return nil }
        return Open(handle: h, me: (u["me"] as? Bool) == true)
    }
}
