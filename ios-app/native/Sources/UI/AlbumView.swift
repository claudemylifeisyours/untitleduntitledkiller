import SwiftUI
import Combine

/// An album or project page: the cover (with this project's 3D / Flat choice), the round keys, then the songs.
/// Songs are 20% bigger than before; each row ends in ⋯ (no length).
struct AlbumView: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    // Player is not observed here (its time ticks four times a second): the playing song's id is kept in playingId.
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var art: URL?
    @State private var refreshed = 0
    @State private var menuFor: Track?
    @State private var demoMore = false
    @State private var ownedMenu: (Int, String)?
    @State private var showMenu = false
    @State private var recording = false
    /// Search in this page's songs (owner, Dec 7: next to the record key).
    @State private var findOpen = false
    @State private var find = ""
    @State private var sharing: Col?
    @State private var shareSong: Track?
    @State private var exportURL: URL? // a song row held: Export (owner, Dec 8)
    @State private var openDrawer: String?
    /// A song carried off the tracklist (owner, Dec 8): where the finger is, and the drop place under it.
    @State private var carry: (id: String, at: CGPoint)?
    @State private var dropFrames: [String: CGRect] = [:]
    @State private var moveAway: Track?
    /// The song an instrumental's tag jumped to: lit until it plays or the page closes (owner, Dec 8).
    @State private var lit: String?
    @State private var scroller: ScrollViewProxy?
    /// The rows, made once and refreshed when the album, its songs or its cover change (not on every render).
    @State private var rows: [Row] = []
    @State private var rowsReady = false
    @State private var listDragging = false
    /// Rename disc: the disc being named, and the name typed.
    @State private var discOver: String?
    @State private var renaming: Col.Disc?
    @State private var discName = ""
    /// Your own projects and local albums can be put in a new order; digital albums, collabs and archived ones can't.
    private var canReorder: Bool { guard let c = col else { return false }; return c.co == nil && c.archived != true && !c.verified }
    @State private var playingId: String?
    /// The song that plays is from this album (mine), and it plays now: the big key shows pause.
    @State private var mine = false
    @State private var playingNow = false
    /// The hollow download key was tapped: the offer to remove the download, with the room it takes.
    @State private var removeAsk = false
    @State private var messaging = false
    @State private var removeSize = ""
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
            return lib.tracks(of: c).enumerated().map { i, tr in Row(id: tr.id, n: i + 1, title: tr.title, explicit: tr.explicit, item: Offline.item(tr, in: c, art: art), track: tr, key: tr.fileKey) }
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
                HStack {
                    Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42))
                    Spacer()
                    if !rows.isEmpty { SearchKey { withAnimation(.spring(duration: 0.3)) { findOpen.toggle(); if !findOpen { find = "" } } } }
                    if let c = col, isProject(c) {
                        // Record lives in projects only (owner): never on albums (digital or local) or the Converted folder
                        // a red dot in an ink ring (as the Record sheet's key), so it reads as a key in light and dark
                        Button { recording = true } label: {
                            ZStack { Circle().stroke(t.ink, lineWidth: 2).frame(width: 26, height: 26); Circle().fill(t.danger).frame(width: 16, height: 16) }
                        }.buttonStyle(.key(42))
                            .accessibilityLabel("Record")
                    }
                    AlbumMenuButton(ref: ref, big: true)
                }.padding(.horizontal, 16)

                // the real case when the album has one in the cloud (the CD Creator's, or the Store author's); else the flat cover
                AlbumArt3D(ref: ref, art: art, showSwitch: true).id(refreshed)
                    .aspectRatio(1, contentMode: .fit).padding(.horizontal, 40) // one square: the cover, the CD and the vinyl all the same size, and big (owner)
                    .padding(.top, 8)

                // preview 3 (owner): the title and one line under it, at the left; then one row of round keys:
                // shuffle, the CD key, play, download and share
                VStack(alignment: .leading, spacing: 4) {
                    // a verified (digital) album carries the green seal after its name (owner)
                    (Text(title) + (isVerified ? Text("\u{00A0}") + Text(Image(uiImage: VerifiedSealPic.image)).baselineOffset(VerifiedSealPic.offset(capsOf: 25)) : Text("")))
                        .font(.compass(25, .heavy)).multilineTextAlignment(.leading)
                    Text(([artist] + [subline]).filter { !$0.isEmpty }.joined(separator: " · ")).font(.compass(15, .bold)).foregroundStyle(t.ink3)
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 22).padding(.horizontal, 24)

                // one centred row (preview 3): the keys keep together around play whichever of them show
                HStack(spacing: 16) {
                    Button { let q = playRows; Player.shared.play(q.map(\.item), at: Int.random(in: 0..<max(1, q.count)), shuffled: true) } label: { Image(systemName: "shuffle").font(.system(size: 18, weight: .bold)) }
                        .buttonStyle(.roundOnArt(48)).accessibilityLabel("Shuffle")
                    // the CD key (desktop: the CD visualizer): starts the album and opens the Music Player on the CD
                    Button { openCD() } label: { LogoDisc().frame(width: 32, height: 32) }
                        .buttonStyle(.roundOnArt(48)).accessibilityLabel("CD")
                    // pause while this album plays, play again from where it is (owner: the key stayed "static")
                    Button { if mine { Player.shared.toggle() } else { Player.shared.play(playRows.map(\.item)) } } label: {
                        Image(systemName: mine && playingNow ? "pause.fill" : "play.fill").font(.system(size: 24)).offset(x: mine && playingNow ? 0 : 2)
                            .contentTransition(.symbolEffect(.replace))
                    }.buttonStyle(.key(62, silver: true)).accessibilityLabel(mine && playingNow ? "Pause" : "Play")
                    .playingNow(playMatch, mine: $mine, playing: $playingNow)
                    // The download key stays once the songs are on this iPhone, hollow (owner): a tap offers to remove the
                    // download and says how much room it takes. None without an account, nor when every song is only on
                    // this iPhone (there is nothing to download or remove).
                    if !lib.guest && !cloudKeys.isEmpty {
                        if allSaved {
                            Button { removeSize = ByteCountFormatter.string(fromByteCount: offline.size(cloudKeys), countStyle: .file); removeAsk = true } label: {
                                Image(systemName: "arrow.down").font(.system(size: 18, weight: .bold))
                            }
                            .buttonStyle(HollowKey(size: 48)).accessibilityLabel("Downloaded")
                            // on the key itself, so it opens from the key (owner: "make it a child of the button")
                            .confirmationDialog("Downloaded to this iPhone", isPresented: $removeAsk, titleVisibility: .visible) {
                                Button("Remove Download", role: .destructive) { for k in cloudKeys where offline.has(k) { offline.remove(k) } }
                                Button("Cancel", role: .cancel) {}
                            } message: {
                                Text("It takes \(removeSize) of storage on this iPhone. The songs stay in your cloud and play from there.")
                            }
                        } else {
                            Button { saveAll() } label: {
                                if downloading { ProgressView().controlSize(.small) } else { Image(systemName: "arrow.down").font(.system(size: 18, weight: .bold)) }
                            }
                            .buttonStyle(.roundOnArt(48)).accessibilityLabel(downloading ? "Downloading" : "Download")
                        }
                    }
                    // a digital album from the Store: Share, not Export (owner). Its public Store page by link; lending
                    // waits for the server (Cosmo: no loan route yet)
                    if let o = owned, let u = URL(string: Config.api.absoluteString + "/#/album/" + o.release) {
                        Menu {
                            ShareLink(item: u, subject: Text(o.title), message: Text(o.title + " · " + o.artist)) { Label("Share link", systemImage: "link") }
                            Button { messaging = true } label: { Label("Send in Messages", systemImage: "message") }
                            Button {} label: { Label("Lend… (coming soon)", systemImage: "person") }.disabled(true)
                        } label: { Image(systemName: "square.and.arrow.up").font(.system(size: 18, weight: .bold)).offset(y: -1) }
                        .buttonStyle(.roundOnArt(48)).accessibilityLabel("Share")
                        .sheet(isPresented: $messaging) { SendInMessagesSheet(text: o.title + " · " + o.artist + "\n" + u.absoluteString, what: o.title).compassSheet() }
                    }
                    if let c = col, !lib.guest, !(c.isLocalAlbum && c.verified) {
                        Button { sharing = c } label: { Image(systemName: "square.and.arrow.up").font(.system(size: 18, weight: .bold)).offset(y: -1) }
                            .buttonStyle(.roundOnArt(48)).accessibilityLabel("Share")
                    }
                }
                .frame(maxWidth: .infinity).padding(.horizontal, 24).padding(.top, 18).disabled(rows.isEmpty)
                // Publish is no longer a key here (owner); it is in the project's full menu (⋯, More options)

                // the song list (owner: like the web app and the desktop, and hold a song and slide it to reorder)
                if findOpen {
                    SearchField(text: $find, prompt: "Search songs", cancel: { withAnimation(.spring(duration: 0.3)) { findOpen = false } })
                        .padding(.horizontal, 20).padding(.top, 16)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
                if find.isEmpty { songList.padding(.top, 16) } else {
                    // while searching: one list of the matching songs (discs set aside); a tap plays from that song
                    let hits = rows.filter { Search.hit(find, $0.title, $0.track?.artist ?? "") }
                    if hits.isEmpty { Text("No songs match “\(find)”.").font(.compass(15)).foregroundStyle(t.ink3).padding(30) }
                    else { list(hits, queue: playRows, renumber: false, c: col).padding(.top, 12) }
                }
                if let c = col, isProject(c) { drawers(c) }
                if rowsReady, rows.isEmpty, let c = col {
                    let kind = isProject(c) ? "project" : "album"
                    Text(lib.guest ? "No songs in this \(kind) yet." : "No songs in the cloud for this \(kind) yet.").font(.compass(15)).foregroundStyle(t.ink3).padding(30) }
            }.padding(.bottom, 150) // the last song stays clear of the + key and the mini player
        }.onAppear { scroller = proxy } }
        .scrollDisabled(listDragging)
        .background(t.ground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .task(id: ref.id + "|" + (col?.cover ?? "")) { if let c = col { art = await lib.coverURL(c) } else if let o = owned { art = lib.coverURL(o) } }
        .onChange(of: art) { _, u in Wash.shared.open(u); refreshRows() } // Crystal: the open album's colours lead while it is open
        .task(id: playRows.map(\.id)) { Player.shared.warm(playRows.map(\.item)) } // the songs get ready while the page is open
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

    var body: some View {
        page
        .overlay { if let k = carry { carryLayer(k.id, at: k.at) } }
        .sheet(item: $moveAway) { tr in ProjectPicker(title: "Move \(tr.title) to", exclude: col?.id) { o in carryAway(tr, to: o) }.compassSheet() }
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
        if !folders.isEmpty {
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
                                    Text(tr.title).font(.compass(18, .bold)).foregroundStyle(playingId == items[i].id ? t.play : t.ink).lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                                    // the song it is the instrumental of, as the desktop's "Title (Song)"; a tap goes to it (owner, Dec 8)
                                    if f.0 == "inst", let sid = tr.instOf.first, let song = lib.track(sid) {
                                        Button { goToSong(song, in: c) } label: {
                                            Text("(" + song.title + ")").font(.compass(16, .bold)).foregroundStyle(t.accent).lineLimit(1)
                                        }.buttonStyle(.plain).accessibilityLabel("Go to \(song.title)")
                                    }
                                    Spacer(minLength: 0)
                                    Button { menuFor = tr } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44) }.buttonStyle(.plain)
                                }
                                .padding(.leading, 54).padding(.trailing, 6).frame(minHeight: 54).padding(.vertical, 6).contentShape(Rectangle())
                                .onTapGesture { Player.shared.play(items, at: i) }
                                .contextMenu {
                                    Button { Player.shared.play(items, at: i) } label: { Label("Play", systemImage: "play.fill") }
                                    Button { Player.shared.playNext([items[i]]) } label: { Label("Play next", systemImage: "text.line.first.and.arrowtriangle.forward") }
                                    Button { Player.shared.addToQueue([items[i]]) } label: { Label("Add to queue", systemImage: "text.badge.plus") }
                                    Button { Task { exportURL = await FileExport.song(tr) } } label: { Label("Export", systemImage: "square.and.arrow.up.on.square") }
                                    Divider()
                                    Button { menuFor = tr } label: { Label("More…", systemImage: "ellipsis.circle") }
                                }
                                .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top)
                            }
                        }
                    }.island(18)
                }
            }.padding(.horizontal, 16).padding(.top, 22)
        }
    }

    private func carryAway(_ tr: Track, to o: Col) {
        guard let c = col else { return }
        Task { await lib.apply(["op": "addTrack", "colId": o.id, "track": trackPayload(tr)]); await lib.apply(["op": "removeTrack", "colId": c.id, "trackId": tr.id]); await lib.load() }
    }

    /// An instrumental's tag: the song in this tracklist is scrolled to and lit; a song not in it plays (Cosmo's rule for
    /// every platform, Dec 8).
    private func goToSong(_ song: Track, in c: Col) {
        guard rows.contains(where: { $0.id == song.id }), let s = scroller else { Player.shared.play([Offline.item(song, in: c, art: art)]); return }
        Haptic.tap()
        withAnimation(.easeInOut(duration: 0.45)) { s.scrollTo(song.id, anchor: .center) }
        withAnimation(.easeOut(duration: 0.25)) { lit = song.id }
    }

    // MARK: a song carried off the tracklist (owner, Dec 8: "drag a track as an object when pulling it off the tracklist")

    /// Only the owner's own project, with no search open.
    private var canCarry: Bool { guard let c = col else { return false }; return isProject(c) && c.co == nil && !lib.guest && find.isEmpty }
    /// Where a carried song can go: the project's folders, or another project.
    private var dropPlaces: [(id: String, label: String, sym: String)] {
        [("demos", "Demos", "mic"), ("cuts", "Undesignated", "tray"), ("inst", "Instrumentals", "pianokeys"), ("alt", "Alternates", "square.stack"), ("away", "Another project", "arrow.right.square")]
    }
    private func dropHit(_ p: CGPoint) -> String? { dropFrames.first { $0.value.insetBy(dx: -6, dy: -10).contains(p) }?.key }
    private func carryLayer(_ id: String, at p: CGPoint) -> some View {
        let hit = dropHit(p), title = rows.first { $0.id == id }?.title ?? ""
        return GeometryReader { g in
            let o = g.frame(in: .global).origin
            ZStack(alignment: .bottom) {
                Color.black.opacity(0.18).allowsHitTesting(false)
                // the drop places, above the mini player
                VStack(spacing: 8) {
                    Text("Drop on a folder, or on Another project").font(.compass(13, .bold)).foregroundStyle(t.ink2)
                    FlowRow(places: dropPlaces, hit: hit)
                }
                .padding(14).frame(maxWidth: .infinity)
                .background(t.solid.opacity(0.96), in: RoundedRectangle(cornerRadius: 22))
                .padding(.horizontal, 12).padding(.bottom, 96)
                // the song itself, under the finger
                HStack(spacing: 10) {
                    Image(systemName: "music.note").font(.system(size: 15, weight: .bold))
                    Text(title).font(.compass(16, .bold)).lineLimit(1)
                }
                .foregroundStyle(t.ink).padding(.horizontal, 16).frame(height: 48)
                .background(t.panel2, in: Capsule()).background(t.solid, in: Capsule())
                .overlay(Capsule().stroke(hit == nil ? t.line : t.accent, lineWidth: hit == nil ? 1 : 2))
                .shadow(color: .black.opacity(0.35), radius: 12, y: 6)
                .scaleEffect(hit == nil ? 1 : 0.9)
                .position(x: p.x - o.x, y: p.y - o.y - 34)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .onPreferenceChange(DropFramesKey.self) { dropFrames = $0 }
        .onChange(of: hit) { _, h in if h != nil { Haptic.tick() } }
        .animation(.snappy(duration: 0.15), value: hit)
    }
    private func dropCarried(_ id: String, _ p: CGPoint) {
        let hit = dropHit(p)
        carry = nil; dropFrames = [:]
        guard let h = hit, let c = col, let tr = lib.track(id) else { return }
        Haptic.tap()
        switch h {
        case "demos": Task { await lib.apply(["op": "moveToCuts", "colId": c.id, "trackId": id]); await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "demo"]]) }
        case "cuts":
            Task {
                await lib.apply(["op": "moveToCuts", "colId": c.id, "trackId": id])
                if tr.status == "demo" { await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "unmixed"]]) } // Demos is the demo songs; Undesignated the rest
            }
        case "inst": Task { await lib.apply(["op": "moveToInst", "colId": c.id, "trackId": id]) }
        case "alt": Task { await lib.apply(["op": "moveToAlt", "colId": c.id, "trackId": id]) }
        case "away": moveAway = tr
        default: return
        }
        if h != "away" { withAnimation(.spring(duration: 0.3)) { openDrawer = h } } // the folder opens on the song just put there
    }

    /// The CD key, as the desktop's: the album starts (unless it plays already) and the Music Player opens on the CD.
    private func openCD() {
        UserDefaults.standard.set("cd", forKey: "player.fmt")
        if !mine { Player.shared.play(playRows.map(\.item)) } else if !playingNow { Player.shared.toggle() }
        NotificationCenter.default.post(name: .compassOpenPlayer, object: nil)
    }

    /// A project, not an album: digital albums have no col, local albums are isLocalAlbum, Converted by Compass is a folder.
    private func isProject(_ c: Col) -> Bool { !c.isLocalAlbum && !c.isFolder && c.archived != true && c.name != Library.convertedName }

    private func refreshRows() { rows = makeRows(); rowsReady = true }

    // MARK: discs (the desktop's discGroups): a project with two or more discs shows each under its own heading; songs keep
    // one order in the project and each belongs to a disc.

    /// What plays when the project plays: every disc in order, except those set to play on their own (desktop playTracks).
    private var playRows: [Row] {
        guard let c = col, c.hasDiscs else { return rows }
        return (c.discs ?? []).filter { $0.solo != true }.flatMap { d in rows.filter { c.discId(of: $0.id) == d.id } }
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
                            Text("No songs on this disc. Move songs here from their ⋯ menu.").font(.compass(14)).foregroundStyle(t.ink3)
                                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 24).padding(.vertical, 8)
                        } else {
                            list(part, queue: d.solo == true ? part : playRows, renumber: true, c: c)
                        }
                    }
                }
                if canEditDiscs { addDiscKey(c) }
            }
        } else {
            VStack(spacing: 12) {
                list(rows, queue: rows, renumber: false, c: col)
                if let c = col, canEditDiscs, !rows.isEmpty { addDiscKey(c) }
            }
        }
    }

    /// One run of songs. A tap plays `queue` from that song; a reorder inside a disc keeps the other discs' songs in place.
    private func list(_ part: [Row], queue: [Row], renumber: Bool, c: Col?) -> some View {
        TrackList(lines: part.enumerated().map { i, r in
                      TrackLine(id: r.id, n: renumber ? i + 1 : r.n, title: r.title,
                                artist: r.track.map { $0.artist.isEmpty ? artist : $0.artist } ?? artist,
                                dur: r.track.map { tr in tr.versions.first(where: { $0.id == tr.ver })?.dur ?? tr.dur } ?? 0,
                                explicit: r.explicit, downloaded: offline.has(r.key),
                                onPhone: !lib.guest && LocalMigration.isOnThisPhone(r.key), verified: isVerified) },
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
                      let moved = Set(ids)
                      var it = ids.makeIterator()
                      // the songs of this run take their new order in the places they held; every other song stays put
                      var full = c.tracks.map { moved.contains($0) ? (it.next() ?? $0) : $0 }
                      full += ids.filter { !full.contains($0) }
                      Task { await lib.apply(["op": "reorder", "colId": c.id, "order": full]) }
                  },
                  dragging: $listDragging,
                  onShare: lib.guest ? nil : { i in shareSong = part[i].track },
                  canShare: { i in part[i].track != nil },
                  lit: lit,
                  onCarry: canCarry ? { id, at in carry = id.map { ($0, at) } } : nil,
                  onCarryDrop: canCarry ? { id, at in dropCarried(id, at) } : nil)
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
        .background(RoundedRectangle(cornerRadius: 12).fill(t.accent.opacity(discOver == d.id ? 0.18 : 0)))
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
    private func saveAll() {
        let list = rows
        // the cover goes with the songs, so the album shows it offline too (owner)
        if let a = art { Task { let k = CoverCache.key(a); if await CoverCache.shared.disk(k) == nil { _ = await CoverCache.shared.fetch(a, key: k) }
            if let c = col, let id = c.cover { _ = await CoverCache.shared.fetch(a, key: "art:" + id) } } }
        Task { for r in list where !offline.has(r.key) { if let u = try? await r.item.resolve() { try? await offline.save(r.key, from: u) } } }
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

/// The cover key in the cover's corner (owner): one small key, the art icon on the art and the 3D icon on the case.
///  - Tap: cover art, CD, vinyl, kept per project.
///  - Hold on the CD or vinyl: only its disc or record shows; hold again, or tap, and the case comes back (owner, Dec 8).
///  - Hold on the art: the Cover window.
///  - Hold 10 seconds: the key hides everywhere; Settings brings it back.
struct CoverModeSwitch: View {
    var id: String
    var onHold: () -> Void = {}
    @Binding var soloed: Bool
    @AppStorage private var threeD: Bool
    @AppStorage private var vinyl: Bool
    @AppStorage("cover.switch.hidden") private var hidden = false
    @ObservedObject private var prefs = CoverPrefs.shared
    /// What this page shows now (its own choice, or the Library-wide one until it has its own).
    private var mode: CoverPrefs.Mode { _ = threeD; _ = vinyl; _ = prefs.tick; return prefs.shown(id) }
    @State private var down: Date?
    @State private var held = false
    @State private var timer: Task<Void, Never>?
    init(id: String, soloed: Binding<Bool> = .constant(false), onHold: @escaping () -> Void = {}) {
        self.id = id; self.onHold = onHold; _soloed = soloed
        _threeD = AppStorage(wrappedValue: false, "cover.3d." + id)
        _vinyl = AppStorage(wrappedValue: false, "cover.vinyl." + id)
    }
    var body: some View {
        // a clear glass key with no label: a white sheen over the frosted glass, a bright rim and a soft drop shadow
        // the CD: the Compass logo's disc (owner, Dec 7)
        Group {
            if mode == .cd { Image("nav-disc").resizable().scaledToFit().frame(width: 16, height: 16) }
            else { Image(systemName: mode == .art ? "photo" : "record.circle").font(.system(size: 13, weight: .bold)).contentTransition(.symbolEffect(.replace)) }
        }
            .foregroundStyle(.white)
            .shadow(color: .black.opacity(0.45), radius: 2, y: 1)
            .frame(width: 30, height: 30)
            .background { ZStack { Circle().fill(.ultraThinMaterial); Circle().fill(LinearGradient(colors: [.white.opacity(0.62), .white.opacity(0.22)], startPoint: .top, endPoint: .bottom)) } }
            .overlay(Circle().stroke(Color.white.opacity(0.7), lineWidth: 1))
            .compositingGroup()
            .shadow(color: .black.opacity(0.5), radius: 12, y: 4)
            .scaleEffect(down != nil ? 0.88 : 1)
            .animation(down != nil ? .spring(duration: 0.12) : .spring(duration: 0.32, bounce: 0.5), value: down != nil)
            .frame(width: 44, height: 44).contentShape(Rectangle()) // a full-size target around the small key
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { _ in if down == nil { press() } }
                .onEnded { _ in release() })
            .accessibilityLabel(mode == .art ? "Cover art" : mode == .cd ? "CD" : "Vinyl")
            .accessibilityHint(mode == .art ? "Tap for the next one: cover art, CD, vinyl. Hold for the Cover window." : "Tap for the next one: cover art, CD, vinyl. Hold to show the disc or record alone.")
            .accessibilityAction { toggle() }
            .accessibilityAction(named: soloed ? "Show the case" : "Show the disc alone") { if mode != .art { soloed.toggle() } }
            .accessibilityAction(named: "Cover window") { onHold() }
    }
    private func press() {
        down = Date(); held = false
        timer?.cancel()
        // (owner, Dec 7) hold: the Cover window (every cover, the CD and the vinyl)
        timer = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(450))
            guard !Task.isCancelled, down != nil else { return }
            held = true
            if Haptic.on { UIImpactFeedbackGenerator(style: .rigid).impactOccurred() }
            if mode == .art { onHold() } else { withAnimation(.snappy) { soloed.toggle() } }
        }
    }
    private func release() {
        timer?.cancel(); timer = nil
        let was = held
        down = nil; held = false
        if !was { if soloed { withAnimation(.snappy) { soloed = false } } else { toggle() } }
    }
    /// A tap: cover art, then CD, then vinyl, then the cover art again (owner, Dec 7).
    private func toggle() {
        Haptic.tick()
        let next: CoverPrefs.Mode = mode == .art ? .cd : mode == .cd ? .vinyl : .art
        withAnimation(.snappy) { prefs.setOwn(id, next) } // this page's own choice, over the Library-wide one
    }
    static func isFlat(_ id: String) -> Bool { !UserDefaults.standard.bool(forKey: "cover.3d." + id) }
}

/// Settings: brings back the cover key after it was hidden by holding it 10 seconds.
struct CoverSwitchSetting: View {
    @AppStorage("cover.switch.hidden") private var hidden = false
    var body: some View {
        Toggle(isOn: Binding(get: { !hidden }, set: { hidden = !$0 })) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Cover key").font(.compass(17, .bold))
                Text("The key on an album's cover that switches between the art and 3D. Hold it 10 seconds to hide it.").font(.compass(14)).foregroundStyle(.secondary)
            }
        }
    }
}

/// Publish: what happens, then the key. Partners will also be able to put the album in the Music Store from here
/// (owner: shown, disabled for now).
struct PublishSheet: View {
    var project: Col
    var go: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var store = false
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("\(project.name) becomes a local album in Albums › Local albums.")
                    Text("To change it later, choose Unpublish in its ⋯ menu. It goes to Archived, and a copy comes back to Projects for editing with every version of every song.").foregroundStyle(.secondary)
                }
                Section {
                    // PLACEHOLDER before 1.0: Music Store publishing for Partners (owner: disabled for now)
                    Toggle(isOn: $store) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Also put it in the Music Store")
                            Text("Partners only · Coming soon").font(.footnote).foregroundStyle(.secondary)
                        }
                    }.disabled(true)
                }
            }
            .navigationTitle("Publish").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Publish") { dismiss(); go() }.bold() }
            }
        }.presentationDetents([.medium])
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

/// The drop places of a carried song, wrapping onto a second line; each reports its place on screen.
private struct FlowRow: View {
    var places: [(id: String, label: String, sym: String)]
    var hit: String?
    @Environment(\.theme) private var t
    var body: some View {
        let rows = [Array(places.prefix(2)), Array(places.dropFirst(2).prefix(2)), Array(places.dropFirst(4))].filter { !$0.isEmpty }
        VStack(spacing: 8) {
            ForEach(rows.indices, id: \.self) { r in
                HStack(spacing: 8) {
                    ForEach(rows[r], id: \.id) { d in
                        let on = hit == d.id
                        Label(d.label, systemImage: d.sym).font(.compass(15, .bold))
                            .foregroundStyle(on ? t.bg : t.ink)
                            .frame(maxWidth: .infinity).frame(height: 50)
                            .background(on ? t.accent : t.panel2, in: RoundedRectangle(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(t.line, lineWidth: 1))
                            .background { GeometryReader { g in Color.clear.preference(key: DropFramesKey.self, value: [d.id: g.frame(in: .global)]) } }
                    }
                }
            }
        }
    }
}
private struct DropFramesKey: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) { value.merge(nextValue()) { $1 } }
}
