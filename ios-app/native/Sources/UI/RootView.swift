import SwiftUI
import ImageIO
import UniformTypeIdentifiers

/// The app: the Library (no tab bar: owner removed the Library and Messages deck; Messages opens from the top bar),
/// the player island at the bottom, the Music Player (the only playback screen) that swipes down into the island,
/// the + key with its blades, and the ☰ side menu.
struct RootView: View {
    // Player is not observed here: its time ticks four times a second and would rebuild the Library each time. Only
    // whether a song is loaded matters for the layout (hasSong); MiniPlayer and PlayerView observe Player themselves.
    @EnvironmentObject private var library: Library
    @ObservedObject private var migration = LocalMigration.shared
    @ObservedObject private var hub = Hub.shared // Compass Connect: where a song plays while another device plays
    @Environment(\.theme) private var t
    @State private var messages = false
    @State private var launcher = false
    @State private var social = false
    @State private var creator = false
    @State private var station = false
    @State private var cdPlayer = false
    @State private var settings = false
    @State private var playerOpen = false
    /// How far the Music Player is pulled down. Held in a box that this view does not observe: only PullFade and
    /// PullOffset redraw while a finger pulls, never the Library behind.
    @State private var pull = PlayerPull()
    /// A finger is pulling the Music Player (down or up from the island): the island shows through, so its waveform runs.
    @State private var pulling = false
    @State private var blades = false
    @ObservedObject private var openPage = OpenPage.shared
    /// Uploads behind the Library: "Move the song to" rises when they are in (owner, Dec 8)
    @ObservedObject private var uploads = Uploads.shared
    /// Add track on a project page: the Files picker.
    @State private var addingFiles = false
    @State private var side = false
    @State private var sheet: AddSheet?
    @State private var hasSong = false
    @State private var currentId: String?
    /// importSong is Add music (songs and albums in one); itunes is From your music library (owner, Dec 8: simpler).
    enum AddSheet: String, Identifiable { case importSong, itunes, convert, newProject, newFolder, addTrack; var id: String { rawValue } }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                // the Library draws its own ground over this one, so the disc here was never seen, only drawn
                ThemeGround(t: t, disc: false).ignoresSafeArea()
                // its own view that this one never rebuilds: opening the ☰ menu, the + key's blades or the player, or an
                // upload's progress, rebuilt the whole Library (every card) as the animation began (owner, Dec 10: lag)
                LibraryPage(openSide: { if !playerOpen { withAnimation(.spring(duration: 0.35)) { side = true } } }, openMessages: { messages = true })
                .equatable()
                .allowsHitTesting(!playerOpen) // the full player owns every swipe: none reaches the Library under it (owner, Dec 9)
                .safeAreaInset(edge: .bottom) { Color.clear.frame(height: hasSong ? 182 : 106) } // the page scrolls on until its last title stands clear above the + key and the island (owner: the last card's title was under the + key)

                // the + key: the only thing the island moves (it sits right above it). None on an album page (owner, Dec 8).
                if !openPage.album {
                Button { withAnimation(.spring(duration: 0.4, bounce: 0.35)) { blades.toggle() } } label: {
                    Image(systemName: "plus").font(.system(size: 26, weight: .medium)).rotationEffect(.degrees(blades ? 45 : 0))
                }
                .buttonStyle(.key(58, silver: true))
                .accessibilityLabel(blades ? "Close" : "Add")
                .frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 18)
                .padding(.bottom, hasSong ? 88 : 16)
                .zIndex(3)
                }

                if blades {
                    // the dim covers the whole screen, edge to edge (owner: the bottom strip stayed undimmed); only the
                    // keys sit above the + key
                    Backdrop().onTapGesture { withAnimation(.spring(duration: 0.3)) { blades = false } }.transition(.opacity).zIndex(2)
                    Blades(project: openPage.project != nil, close: { withAnimation(.spring(duration: 0.3)) { blades = false } }, pick: { s in
                        blades = false
                        // Project: made at once as "Untitled project" and opened; name it, add songs and a cover on its page
                        // (owner, Dec 8: "project creation needs to be this simple")
                        if s == .newProject {
                            Task { @MainActor in
                                do {
                                    let id = try await library.newProject(name: "Untitled project")
                                    NotificationCenter.default.post(name: .compassOpenAlbum, object: AlbumRef.col(id))
                                } catch { Uploads.shared.say(FeedAPI.message(error, fallback: "The project could not be created. Please try again.")) }
                            }
                        } else if s == .newFolder {
                            // Folder: made at once as "New folder" and opened; rename it and drop projects on it later (owner, Dec 8: simpler)
                            Task { @MainActor in
                                do {
                                    let id = try await NewFolder.make(lib: library)
                                    NotificationCenter.default.post(name: .compassOpenAlbum, object: AlbumRef.folder(id))
                                } catch { Uploads.shared.say(FeedAPI.message(error, fallback: "The folder could not be created. Please try again.")) }
                            }
                        } else if s == .addTrack { addingFiles = true } else { sheet = s }
                    })
                        .padding(.bottom, hasSong ? 158 : 86).zIndex(2)
                }

                // the island's dock: the page never shows under or around the island (owner: the Undesignated drawer
                // crept up under it). The same ground as the page's, over it, fading in just above the island.
                if hasSong {
                    t.ground.ignoresSafeArea()
                        .mask {
                            VStack(spacing: 0) {
                                Spacer(minLength: 0)
                                LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: 18)
                                Color.black.frame(height: geo.safeAreaInsets.bottom + 80)
                            }.ignoresSafeArea()
                        }
                        .allowsHitTesting(false).transition(.opacity).zIndex(1)
                }
                if hasSong { MiniPlayer(open: { open() }, lift: lift, lifted: lifted, covered: (playerOpen && !pulling) || cdPlayer).padding(.horizontal, 10).padding(.bottom, 4).zIndex(4) } // above the blades' dim: still visible and usable

                if playerOpen {
                    // the page stays in sight behind the island, softened; a tap on it closes the player
                    PullFade(pull: pull, content: playerBackdrop)
                        .transition(.opacity).zIndex(5)
                    // the Music Player is an island in front of the page (owner): the page shows around its edges, never
                    // through it. Pull it down anywhere (or tap its handle) to close it; it follows the finger.
                    // A sideways drag on the album art turns the 3D case or changes the song instead.
                    PullOffset(pull: pull, content: PlayerView(close: close))
                        .simultaneousGesture(pullToClose)
                        .transition(.move(edge: .bottom)).zIndex(6)
                }
                // the dim fades over the whole page while only the menu slides in (a tester: the dim slid in as a grey band)
                if side { Backdrop().onTapGesture { withAnimation(.spring(duration: 0.3)) { side = false } }
                        .zIndex(5.9).transition(.opacity) }
                if side { SideMenu(close: { withAnimation(.spring(duration: 0.3)) { side = false } },
                                   openSettings: { withAnimation(.spring(duration: 0.3)) { side = false }; settings = true },
                                   openLauncher: { withAnimation(.spring(duration: 0.3)) { side = false }; launcher = true },
                                   openSocial: { withAnimation(.spring(duration: 0.3)) { side = false }; social = true },
                                   openCreator: { withAnimation(.spring(duration: 0.3)) { side = false }; creator = true },
                                   openMessages: { withAnimation(.spring(duration: 0.3)) { side = false }; messages = true },
                                   openStation: { withAnimation(.spring(duration: 0.3)) { side = false }; station = true },
                                   openCDPlayer: { withAnimation(.spring(duration: 0.3)) { side = false }; cdPlayer = true })
                        .zIndex(6).transition(.move(edge: .leading)) }
            }
        }
        .sheet(item: $sheet) { s in
            Group {
                switch s {
                case .importSong: ImportSheet()
                case .itunes: ITunesImportView()
                case .convert: ConvertView(into: openPage.project)
                case .addTrack, .newProject, .newFolder: EmptyView() // made at once in pick, no sheet
                }
            }.compassSheet()
        }
        .fileImporter(isPresented: $addingFiles, allowedContentTypes: [.audio, .movie], allowsMultipleSelection: true) { r in
            if case .success(let urls) = r, let c = openPage.project { openPage.add(urls, to: c) }
        }
        .onChange(of: openPage.ref) { _, _ in blades = false }
        .fullScreenCover(isPresented: $messages) { MessagesIsland(close: { messages = false }).presentationBackground(.clear) } // clear: the Library shows around the island and behind it while it is pulled away
        .fullScreenCover(isPresented: $social) { SocialView(close: { social = false }, openSide: { withAnimation(.spring(duration: 0.35)) { side = true } }) }
        .fullScreenCover(isPresented: $creator) { CreatorView(close: { creator = false }, openSide: { withAnimation(.spring(duration: 0.35)) { side = true } }) }
        .fullScreenCover(isPresented: $launcher) { LauncherView(close: { launcher = false }, openSide: { withAnimation(.spring(duration: 0.35)) { side = true } }) }
        .fullScreenCover(isPresented: $station) { StationView(close: { station = false }) } // the games console, landscape
        .fullScreenCover(isPresented: $cdPlayer) { CDPlayerView(close: { cdPlayer = false }, openSide: { withAnimation(.spring(duration: 0.35)) { side = true } }) }
        .sheet(isPresented: $settings) { SettingsView().compassSheet() }
        // songs uploaded behind the Library: where they go. The Library stays dimmed under it; a double tap there (or a
        // swipe down) leaves them in Undesignated (owner, Dec 8).
        .overlay {
            if !uploads.moving.isEmpty {
                Backdrop().contentShape(Rectangle()).onTapGesture(count: 2) { uploads.leave(lib: library) }.transition(.opacity)
            }
        }
        .sheet(isPresented: Binding(get: { !uploads.moving.isEmpty }, set: { if !$0 { uploads.leave(lib: library) } })) {
            ProjectPicker(title: uploads.moving.count == 1 ? "Move the song to" : "Move the songs to", exclude: nil,
                          onNew: { uploads.moveToNew(lib: library) }) { c in uploads.move(to: c.id, name: c.name, lib: library) }
                .compassSheet()
                .presentationBackgroundInteraction(.enabled(upThrough: .island))
        }
        .overlay { UploadIsland() }
        // signed in from guest mode with music on this iPhone: "Move your music to your account?"
        .sheet(isPresented: $migration.offer) { MoveMusicSheet().compassSheet() }
        // the song that plays (Crystal: its cover's colours fill the screen)
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openPlayer)) { _ in open() } // screenshots only
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openSettings)) { _ in settings = true } // screenshots only
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openSide)) { _ in side = true } // screenshots only
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openLauncher)) { _ in launcher = true } // screenshots only
        .onReceive(NotificationCenter.default.publisher(for: .compassOpenAlbum)) { _ in close() } // its page shows under the player
        .onReceive(NotificationCenter.default.publisher(for: .compassOpenPlayer)) { _ in open() } // the album page's CD key
        .onReceive(Player.shared.$index) { i in
            let q = Player.shared.queue, cur = q.indices.contains(i) ? q[i] : nil
            hasSong = cur != nil
            guard cur?.id != currentId else { return }
            currentId = cur?.id
            Wash.shared.playing(cur?.art)
            // the first song no longer opens the Music Player (owner: "play without it forcing the expanded island card");
            // the mini player shows it, and a tap there opens the Music Player
        }
    }
    /// The page stays in sight behind the Music Player, softened; a tap on it closes the player.
    private var playerBackdrop: some View {
        ZStack { Rectangle().fill(.ultraThinMaterial); Color.black.opacity(0.25) }
            .ignoresSafeArea().onTapGesture(perform: close)
    }
    /// Pull the Music Player down anywhere to close it. The pull is written to the box, so only the player and its
    /// backdrop redraw while the finger moves.
    private var pullToClose: some Gesture {
        DragGesture(minimumDistance: 14, coordinateSpace: .global)
            .onChanged { v in
                // on the art only a sideways drag is the art's (turning the case, the next song); a downward
                // pull closes the player from anywhere on it (owner, Dec 7)
                if pull.fromArt == nil { pull.fromArt = abs(v.translation.width) > abs(v.translation.height) } // one way per drag: sideways never pulls, a pull never slides (owner)
                if pull.fromArt == true { return }
                if v.translation.height > 0 && v.translation.height > abs(v.translation.width) {
                    if !pulling { pulling = true }
                    pull.drag = v.translation.height
                }
            }
            .onEnded { v in
                let fromArt: Bool = pull.fromArt == true
                pull.fromArt = nil
                pulling = false
                let d: CGFloat = pull.drag
                let flung: Bool = d > 20 && v.predictedEndTranslation.height > 380
                if !fromArt && (d > 120 || flung) { close() }
                else { withAnimation(.spring(duration: 0.3)) { pull.drag = 0 } }
            }
    }
    /// The island pulled up: the Music Player rises with the finger (`by` is how far it has been pulled).
    private func lift(_ by: CGFloat) {
        let h = UIScreen.main.bounds.height
        if !playerOpen { var tx = Transaction(); tx.disablesAnimations = true; withTransaction(tx) { playerOpen = true } }
        if !pulling { pulling = true }
        pull.drag = max(0, h - by)
    }
    /// The pull ends: past a third of the way (or flicked up) it opens; otherwise it drops back.
    private func lifted(_ by: CGFloat, _ flick: CGFloat) {
        let h = UIScreen.main.bounds.height
        pulling = false
        if by > h / 3 || flick < -300 { withAnimation(.spring(duration: 0.38, bounce: 0.1)) { pull.drag = 0 } }
        else { withAnimation(.spring(duration: 0.32)) { pull.drag = h } completion: { playerOpen = false; pull.drag = 0 } }
    }
    private func open() { pull.drag = 0; withAnimation(.spring(duration: 0.42, bounce: 0.12)) { playerOpen = true } }
    private func close() { withAnimation(.spring(duration: 0.38)) { playerOpen = false; pull.drag = 0 } }
}

/// The Library as RootView holds it. Its two actions only open things through RootView's state (read when they run),
/// so it is never rebuilt from RootView: the Library still redraws for its own data, the theme and its own state.
private struct LibraryPage: View, Equatable {
    var openSide: () -> Void
    var openMessages: () -> Void
    nonisolated static func == (a: LibraryPage, b: LibraryPage) -> Bool { true }
    var body: some View { LibraryView(openSide: openSide, openMessages: openMessages) }
}

/// How far the Music Player is pulled down, and whether the current drag started sideways (it turns the case then).
/// RootView keeps it in @State without observing it; PullFade and PullOffset observe it, so a pull redraws only them.
final class PlayerPull: ObservableObject {
    @Published var drag: CGFloat = 0
    /// Not published: read only by the gesture, never drawn.
    var fromArt: Bool?
}

/// A place on screen kept for a gesture to read. A plain reference, not observed: writing it never redraws anything
/// (a frame written to @State on every frame of a drag redrew the whole view each frame).
final class FrameBox {
    var rect: CGRect = .zero
}

/// The page behind the player fades back in as the player is pulled down (typed out: an Intel compiler found `/` ambiguous).
private struct PullFade<Content: View>: View {
    @ObservedObject var pull: PlayerPull
    var content: Content
    var body: some View {
        let d: CGFloat = max(0, pull.drag)
        let k: Double = Double(1 - min(1, d / 400))
        return content.opacity(k)
    }
}

/// The Music Player follows the finger down.
private struct PullOffset<Content: View>: View {
    @ObservedObject var pull: PlayerPull
    var content: Content
    var body: some View {
        let y: CGFloat = max(0, pull.drag)
        return content.offset(y: y)
    }
}

/// Behind the + menu and the ☰ menu: a plain dim, no blur (owner: no frosting; and not too dark). The player island
/// stays above it, visible and usable.
struct Backdrop: View {
    @Environment(\.theme) private var t
    var body: some View {
        Color.black.opacity(t.dark ? 0.6 : 0.45).ignoresSafeArea().contentShape(Rectangle())
    }
}

struct Badge: View {
    var n: Int
    var body: some View {
        Text(n > 99 ? "99+" : String(n)).font(.compass(13, .bold)).foregroundStyle(.white)
            .padding(.horizontal, 6).frame(minWidth: 21, minHeight: 21).background(Capsule().fill(Color(hex: 0xff3b30)))
    }
}

/// The Compass logo (Resources/compass-logo.svg, traced from the owner's mark): a disc seen at a tilt, an ellipse ring
/// broken by two gaps with a small hole in the middle. One colour, the theme's ink. Used for every disc in the app
/// (tab bar, menus, folders, sign-in). Flat, no 3D (owner).
struct LogoDisc: View {
    var color: Color? = nil // nil: the theme's ink
    @Environment(\.theme) private var t
    var body: some View {
        let ink = color ?? t.ink
        return Canvas { ctx, size in
            let k = min(size.width, size.height) / 512
            ctx.translateBy(x: size.width / 2, y: size.height / 2)
            ctx.scaleBy(x: k, y: k)
            ctx.rotate(by: .degrees(45))
            // the ring: semi-axes 172 × 105, gaps centred at 50° and 231°, 12° wide, 22 thick (in a 512 box)
            func arc(_ from: Double, _ to: Double) -> Path {
                var p = Path()
                for (i, d) in stride(from: from, through: to, by: 1.5).enumerated() {
                    let r = d * .pi / 180, pt = CGPoint(x: 172 * cos(r), y: 105 * sin(r))
                    if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                }
                return p
            }
            let ring = StrokeStyle(lineWidth: 22, lineCap: .butt, lineJoin: .round)
            ctx.stroke(arc(56, 225), with: .color(ink), style: ring)
            ctx.stroke(arc(237, 404), with: .color(ink), style: ring)
            ctx.rotate(by: .degrees(3))
            ctx.fill(Path(ellipseIn: CGRect(x: -15, y: -10, width: 30, height: 20)), with: .color(ink))
        }
        .aspectRatio(1, contentMode: .fit)
    }
}

/// The player, in the desktop's two looks (owner's reference); hold it to switch between them:
///  - Island (the default): an oval with the cover, the song and artist, the waveform you can scrub (played part
///    white, the rest grey, a blue playhead), then play and next.
///  - Classic: the desktop's player bar, docked flat along the bottom: the cover, the song and artist, previous / play /
///    next, and a thin progress line with the times either side.
/// Only play is a key (the white circle); the rest are bare icons, as on the desktop. Tap to open the Music Player.
struct MiniPlayer: View {
    var open: () -> Void
    @EnvironmentObject private var p: Player
    @ObservedObject private var hub = Hub.shared // Compass Connect: "Playing on <device>"
    @Environment(\.theme) private var t
    @EnvironmentObject private var lib: Library
    @State private var sharing = false
    @State private var licensed: String?
    /// The waveform's place on screen: a hold that starts there zooms it; a hold on the name opens its page. Kept in
    /// boxes, not drawn: the island does not redraw when they move (it moves with the finger on a swipe down).
    @State private var waveBox = FrameBox()
    @State private var onName = false
    @State private var nameBox = FrameBox()
    private var progress: Double { p.duration > 0 ? p.time / p.duration : 0 }

    var lift: (CGFloat) -> Void = { _ in }
    var lifted: (CGFloat, CGFloat) -> Void = { _, _ in }
    /// The Music Player or the CD Player is open over the island: its waveform stops moving every frame (it is under
    /// the player's blur, which would be redrawn each frame with it).
    var covered = false
    /// A hold on the island: the waveform zooms in under a fixed needle and slides with the finger (owner).
    @State private var scrubbing = false
    /// Where the song stood when the hold began, and where the finger has slid it.
    @State private var scrubFrom: Double = 0
    @State private var scrubAt: Double?
    @State private var touch: Date?
    @State private var moved = false
    @State private var lifting = false
    @State private var onWave = false
    /// Seconds of song across the zoomed waveform.
    private let window: Double = 24
    /// Snippet, from the Share key's window (owner, Dec 8).
    @State private var snippet = false
    /// Swipe the island down (owner, Dec 8): the song pauses and an Undo capsule takes the island's place for four
    /// seconds; then everything stops and the island goes. The ten-second hold still stops at once.
    @State private var dropping = false
    @State private var dropY: CGFloat = 0
    @State private var stopped = false
    @State private var stopGen = 0
    @State private var resumeOnUndo = false
    /// Paused by a person (not the paused song brought back at launch): after 25 seconds the island closes and
    /// everything stops (owner, Dec 9).
    @State private var closeAsk = false

    var body: some View {
        Group {
            if stopped { undoChip } else { live }
        }
        // a song started again meanwhile (the lock screen, another page): the island is back and nothing stops
        .onChange(of: p.playing) { _, on in if on && stopped { stopGen += 1; stopped = false } }
        .onChange(of: p.current?.id) { _, _ in if stopped { stopGen += 1; stopped = false } }
        // no stop after a long pause: the island stays, paused, with its song and cover, and Control Center keeps them,
        // until Close Player (hold the island) (owner, Dec 12: a long pause cleared Control Center to "Music Player")
        .confirmationDialog(p.current?.title ?? "Player", isPresented: $closeAsk, titleVisibility: .visible) {
            Button("Close Player", role: .destructive) { closePlayer() }
            Button("Cancel", role: .cancel) {}
        }
    }

    private var undoChip: some View {
        Button { undoStop() } label: {
            Label("Undo", systemImage: "arrow.uturn.backward").font(.compass(16, .bold)).foregroundStyle(t.ink)
                .padding(.horizontal, 22).frame(height: 44).background(IslandBlur())
        }
        .buttonStyle(.plain).frame(maxWidth: .infinity)
        .transition(.opacity)
        .accessibilityLabel("Undo stop")
    }

    /// Pauses, shows Undo for four seconds, then stops everything (the queue empties and the island goes).
    private func stopWithUndo() {
        guard p.current != nil else { return }
        resumeOnUndo = p.playing
        Haptic.tap()
        p.pause()
        stopGen += 1
        let gen: Int = stopGen
        withAnimation(.spring(duration: 0.3)) { stopped = true; dropY = 0 }
        Task {
            try? await Task.sleep(for: .seconds(4))
            guard stopGen == gen, stopped else { return }
            stopped = false
            if !p.playing { withAnimation(.spring(duration: 0.35)) { p.stopAll() } }
        }
    }
    /// Close Player: playback ends, the queue empties and the island goes.
    private func closePlayer() {
        guard p.current != nil else { return }
        stopGen += 1; stopped = false
        withAnimation(.spring(duration: 0.35)) { p.stopAll() }
    }
    private func undoStop() {
        stopGen += 1
        withAnimation(.spring(duration: 0.3)) { stopped = false }
        if resumeOnUndo { p.toggle() }
    }

    private var live: some View {
        island
            .offset(y: dropY)
            .opacity(dropY > 0 ? max(0.35, 1 - Double(dropY) / 160) : 1)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0, coordinateSpace: .global)
                .onChanged { v in
                    if touch == nil {
                        touch = Date(); moved = false
                        let started = touch
                        let atWave = waveBox.rect.insetBy(dx: -10, dy: -14).contains(v.startLocation)
                        onWave = atWave
                        onName = nameBox.rect.contains(v.startLocation)
                        Task {
                            try? await Task.sleep(for: .seconds(0.35))
                            guard touch == started, !moved else { return }
                            if onName {
                                // a hold on the song's name: its project or album page (owner)
                                Haptic.hold()
                                touch = nil; openSource(of: p.current); return
                            }
                            if !atWave {
                                // a longer hold anywhere else on the island: Close Player, which stops the song and
                                // dismisses the island (owner, Dec 12)
                                try? await Task.sleep(for: .seconds(0.25))
                                guard touch == started, !moved, hub.remote == nil else { return }
                                touch = nil
                                Haptic.hold(); closeAsk = true
                                return
                            }
                            Haptic.hold()
                            scrubFrom = p.time
                            withAnimation(.spring(duration: 0.25)) { scrubbing = true }
                            // still held ten seconds without sliding: the player closes and everything stops (owner)
                            try? await Task.sleep(for: .seconds(9.65))
                            if touch == started, scrubAt == nil {
                                Haptic.done(.success)
                                touch = nil; scrubbing = false
                                withAnimation(.spring(duration: 0.35)) { p.stopAll() }
                            }
                        }
                    }
                    let dx = v.translation.width, dy = v.translation.height
                    // a sideways drag on the waveform turns it at once, like a dial: no hold needed (owner's recording)
                    if !scrubbing && onWave && !moved && !lifting && abs(dx) > 4 && abs(dx) > abs(dy) {
                        Haptic.tap()
                        scrubFrom = p.time + Double(dx) * window / 150
                        withAnimation(.spring(duration: 0.2)) { scrubbing = true }
                    }
                    if scrubbing {
                        // finger left: forward in the song, as when dragging a tape under the needle
                        let w: Double = 150, secPerPt = window / w
                        let was = scrubAt ?? scrubFrom
                        scrubAt = min(max(0, p.duration), max(0, scrubFrom - Double(dx) * secPerPt))
                        if let n = scrubAt, Int(n * 2) != Int(was * 2) { Haptic.tick() } // a tick each half second passing the needle
                        if let n = scrubAt { LiveSeek.drag(n) { p.seek($0) } } // the song follows the finger, not only on release (owner, Dec 12)
                        return
                    }
                    if abs(dx) > 8 || abs(dy) > 8 { moved = true }
                    // down: the island follows the finger; let go far enough and it stops (owner, Dec 8). Not while
                    // another device plays: there is nothing playing here to stop.
                    if !lifting && hub.remote == nil && (dropping || (dy > 10 && abs(dy) > abs(dx))) { dropping = true; dropY = max(0, dy); return }
                    if lifting || (dy < -10 && abs(dy) > abs(dx)) { lifting = true; lift(max(0, -dy)) }
                }
                .onEnded { v in
                    let wasHeld = touch == nil && !scrubbing && !lifting && !dropping
                    defer { touch = nil; moved = false; lifting = false; dropping = false }
                    if wasHeld { return } // the hold already opened the song's page
                    if scrubbing {
                        if let a = scrubAt { p.seek(a) }
                        withAnimation(.spring(duration: 0.25)) { scrubbing = false }
                        scrubAt = nil
                        return
                    }
                    if dropping {
                        let far: Bool = v.translation.height > 50 || v.predictedEndTranslation.height > 140
                        if far { stopWithUndo() } else { withAnimation(.spring(duration: 0.3)) { dropY = 0 } }
                        return
                    }
                    if lifting { lifted(max(0, -v.translation.height), v.predictedEndTranslation.height - v.translation.height); return }
                    if !moved { open() }
                })
            .accessibilityAction(named: "Open the player") { open() }
            .accessibilityAction(named: "Stop") { stopWithUndo() }
            .accessibilityHint("Slide the waveform to move through the song. Hold the name to open its page. Hold anywhere else to stop. Pull up to open the player. Swipe down to stop.")
    }

    /// The owner's reference (the phone web app): the round cover is the play and pause key, the song with
    /// "album • artist" under it, the waveform with a yellow playhead, then Share (in place of the next key).
    private var island: some View {
        HStack(spacing: 12) {
            Button { p.toggle() } label: {
                ZStack {
                    Cover(url: p.current?.art, px: CoverCache.small)
                    // a song with no cover of its own (a loose song): the Compass disc (owner)
                    if p.current?.art == nil { ZStack { t.panel2; LogoDisc(color: t.ink2).padding(11) } }
                    // the key sits on the art itself, no dark wash (owner): white with a shadow so it reads on any cover
                    Group {
                        if p.waiting && hub.remote == nil { ProgressView().tint(.white) }
                        else { PlayPauseIcon(playing: hub.remote.map { !$0.state.paused } ?? p.playing, font: .system(size: 20, weight: .heavy)).foregroundStyle(.white) }
                    }
                    .shadow(color: .black.opacity(0.55), radius: 3, y: 1).shadow(color: .black.opacity(0.3), radius: 8)
                }
                .frame(width: 52, height: 52).clipShape(Circle()).overlay(Circle().stroke(t.line))
            }
            .buttonStyle(.plain).accessibilityLabel(shownPlaying ? "Pause" : "Play")
            VStack(alignment: .leading, spacing: 2) {
                // a song from a verified (digital) album carries the green seal after its name (owner)
                (Text(hub.remote?.state.title ?? p.current?.title ?? "") + (fromVerified ? Text("\u{00A0}") + Text(Image(uiImage: VerifiedSealPic.image)).baselineOffset(VerifiedSealPic.offset(capsOf: 16)) : fromITunes ? BadgeImages.itunesMark(capsOf: 16) : Text("")))
                    .font(.compass(16, .bold)).lineLimit(1)
                Text(p.error ?? subline).font(.compass(14)).foregroundStyle(p.error != nil ? t.danger : t.ink3).lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GeometryReader { g in Color.clear.onAppear { nameBox.rect = g.frame(in: .global) }.onChange(of: g.frame(in: .global)) { _, f in nameBox.rect = f } })
            // always the zoomed waveform: the song slides under a fixed needle in the middle, with the time over it (owner's reference)
            // drawn every frame while playing, from the player's own clock (owner: it moved at about 2 frames a second)
            TimelineView(.animation(minimumInterval: nil, paused: !p.playing || scrubbing || covered)) { _ in
                ZoomWave(peaks: p.peaks, time: scrubAt ?? (p.playing ? p.liveTime : p.time), duration: p.duration, window: window)
            }
                .frame(width: 150, height: 34)
                // the needle: inside the waveform at rest; while it turns, taller, with the time over it (owner's recording)
                .overlay { Rectangle().fill(t.accent).frame(width: scrubbing ? 3 : 2, height: scrubbing ? 62 : 34).offset(y: scrubbing ? -6 : 0).allowsHitTesting(false) }
                .overlay(alignment: .top) {
                    if scrubbing { Text(clock(scrubAt ?? p.time) + " / " + clock(p.duration))
                        .font(.system(size: 15, weight: .semibold, design: .monospaced))
                        .foregroundStyle(t.dark ? Color.black : Color.white)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(t.accent))
                        .fixedSize().offset(y: -44)
                        .allowsHitTesting(false)
                        .transition(.opacity.combined(with: .scale(scale: 0.9))) }
                }
            .background(GeometryReader { g in Color.clear.onAppear { waveBox.rect = g.frame(in: .global) }.onChange(of: g.frame(in: .global)) { _, f in waveBox.rect = f } })
            Button { if shareTrack != nil { ShareHold.tap { sharing = true } } else if let id = p.current?.trackId, ITunesMarks.locked(track: id) { Haptic.tap(); licensed = ITunesMarks.album(track: id) ?? "" } } label: {
                Image(systemName: "square.and.arrow.up").font(.system(size: 20, weight: .semibold)).frame(width: 40, height: 44)
            }
            .buttonStyle(.plain).foregroundStyle(shareTrack != nil ? t.ink : t.ink3).disabled(shareTrack == nil && !lockedNow)
            .licensedAlert($licensed)
            .accessibilityLabel("Share")
            .shareHold(track: shareTrack, col: nil)
        }
        .padding(.leading, 8).padding(.trailing, 10).padding(.vertical, 8)
        .background(IslandBlur())
        .sheet(isPresented: $sharing) { if let tr = shareTrack { ShareLinkSheet(kind: .track(tr, p.current?.colId.flatMap(lib.col)), extras: shareExtras).compassSheet() } }
        .sheet(isPresented: $snippet) { if let tr = shareTrack { SnippetSheet(track: tr, col: p.current?.colId.flatMap(lib.col)).compassSheet() } }
    }
    /// Snippet under Share, as in the song menu (owner, Dec 8); it needs an account (the part is uploaded).
    private var shareExtras: [(String, String, () -> Void)] {
        if lib.guest { return [] }
        let go: () -> Void = {
            sharing = false
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { snippet = true }
        }
        return [("scissors", "Snippet…", go)]
    }
    /// Playing here, or on the other device while Compass Connect plays there (the key's icon follows the same).
    private var shownPlaying: Bool { hub.remote.map { !$0.state.paused } ?? p.playing }
    private var fromVerified: Bool { p.current?.release != nil || p.current?.colId.flatMap(lib.col)?.verified == true }
    private var fromITunes: Bool { p.current?.colId.map { ITunesMarks.isITunes($0) } ?? false }
    private var subline: String {
        if let r = hub.remote { return "Playing on " + r.device.name }
        return [p.current?.album ?? "", p.current?.artist ?? ""].filter { !$0.isEmpty }.joined(separator: " • ")
    }
    /// A song in the Library can be shared (a digital album's song has no link of its own).
    private var lockedNow: Bool { p.current?.trackId.map { ITunesMarks.locked(track: $0) } ?? false }
    private var shareTrack: Track? { p.current?.trackId.flatMap { ITunesMarks.locked(track: $0) ? nil : lib.track($0) } }

}

/// The held island's waveform: zoomed to `window` seconds around `time`, which sits under a fixed needle in the
/// middle (the theme's accent); the song slides under it with the finger.
struct ZoomWave: View {
    var peaks: [Float]
    var time: Double
    var duration: Double
    var window: Double
    @Environment(\.theme) private var t
    var body: some View {
        Canvas { ctx, size in
            // the bars belong to the song, not to the screen: each stands for a fixed slice of time, so they glide past
            // the needle instead of flickering (owner: more detail)
            let pps = size.width / window, step: CGFloat = 2.6, dt = Double(step) / pps
            guard duration > 0 else { return }
            let first = floor((time - window / 2) / dt), last = ceil((time + window / 2) / dt)
            var k = first
            while k <= last {
                let at: Double = k * dt
                let x: CGFloat = size.width * 0.5 + CGFloat(at - time) * pps
                if at >= 0 && at <= duration {
                    let f = at / duration * Double(max(1, peaks.count - 1)), i = Int(f), w = Float(f - Double(i))
                    let v: Float = peaks.isEmpty ? 0.18 : peaks[min(peaks.count - 1, i)] * (1 - w) + peaks[min(peaks.count - 1, i + 1)] * w
                    let h: CGFloat = max(2, CGFloat(v) * size.height * 0.94)
                    let top: CGFloat = (size.height - h) * 0.5
                    ctx.fill(Path(roundedRect: CGRect(x: x - 0.8, y: top, width: 1.6, height: h), cornerRadius: 0.8),
                             with: .color(at <= time ? t.ink : t.ink.opacity(0.3)))
                } // nothing past the song's end (owner: no endless tail)
                k += 1
            }
        }
    }
}

/// The Music Player's waveform (owner: the same zoom as the island): `window` seconds under a fixed accent needle,
/// redrawn every frame. A sideways drag turns it like a dial (finger left: forward), ticking as the song passes the
/// needle; it seeks when let go.
struct DialWave: View {
    var peaks: [Float]
    var time: () -> Double
    var duration: Double
    var seek: (Double) -> Void
    var window: Double = 24
    /// Playing: drawn every frame. Paused with no finger on it: drawn only when it changes, so a still dial costs nothing.
    var playing: Bool = true
    /// Where the song stands (the player's published time): a seek while paused changes it, so the dial is drawn again.
    var place: Double = 0
    @Environment(\.theme) private var t
    @State private var from: Double?
    @State private var at: Double?
    private var still: Bool { !playing && from == nil }
    var body: some View {
        GeometryReader { g in
            TimelineView(.animation(minimumInterval: nil, paused: still)) { _ in
                ZoomWave(peaks: peaks, time: at ?? time(), duration: duration, window: window)
            }
            .overlay { Capsule().fill(t.accent).frame(width: 2).allowsHitTesting(false) }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 4)
                .onChanged { v in
                    if from == nil { from = time(); Haptic.hold() }
                    let was = at ?? from!
                    at = min(max(0, duration), max(0, from! - Double(v.translation.width) * window / Double(max(1, g.size.width))))
                    if let n = at, Int(n * 2) != Int(was * 2) { Haptic.tick() }
                    if let n = at { LiveSeek.drag(n, seek) }
                }
                .onEnded { _ in if let a = at { seek(a) }; from = nil; at = nil })
        }
        .accessibilityElement().accessibilityLabel("Song position")
        .accessibilityAdjustableAction { d in seek(min(duration, max(0, time() + (d == .increment ? 10 : -10)))) }
    }
}

/// Seeking while a finger drags a waveform or bar (owner, Dec 12: the time changed only on release): at most every
/// 80 ms, so a fast drag (or a remote device driven from here) is not flooded; the release still seeks to the exact place.
@MainActor enum LiveSeek {
    private static var last = Date.distantPast
    static func drag(_ s: Double, _ seek: (Double) -> Void) {
        let now = Date(); guard now.timeIntervalSince(last) > 0.08 else { return }
        last = now; seek(s)
    }
}

/// A thin progress bar with a round knob. Drag anywhere on it to seek; the knob grows while held.
struct Scrubber: View {
    var progress: Double
    var height: CGFloat = 4
    var knob: CGFloat = 12
    var seek: (Double) -> Void
    @Environment(\.theme) private var t
    @State private var held: Double?
    var body: some View {
        GeometryReader { g in
            let x = CGFloat(min(1, max(0, held ?? progress))) * g.size.width, k = held == nil ? knob : knob + 6
            ZStack(alignment: .leading) {
                Capsule().fill(t.ink.opacity(0.18)).frame(height: height)
                Capsule().fill(t.ink).frame(width: max(height, x), height: height) // the desktop's fill is the ink
                Circle().fill(t.ink).frame(width: k, height: k).offset(x: x - k / 2)
            }
            .frame(height: g.size.height)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { v in held = min(1, max(0, v.location.x / g.size.width)); if let h = held { LiveSeek.drag(h, seek) } }
                .onEnded { _ in if let h = held { seek(h) }; held = nil })
        }
        .frame(height: knob + 10)
        .animation(.easeOut(duration: 0.12), value: held == nil)
    }
}

/// A waveform you can scrub, as on the desktop: the played part white, the rest grey, a thin blue playhead.
struct WaveStrip: View {
    var peaks: [Float]
    var progress: Double
    /// The playhead's colour (the mini player's is yellow, as on the phone web app).
    var head: Color? = nil
    var seek: ((Double) -> Void)? = nil
    @Environment(\.theme) private var t
    var body: some View {
        GeometryReader { g in
            Canvas { ctx, size in
                let bars = max(1, Int(size.width / 3.2))
                for i in 0..<bars {
                    let v: Float = peaks.isEmpty ? 0.18 : peaks[min(peaks.count - 1, i * peaks.count / bars)]
                    let h = max(2, CGFloat(v) * size.height * 0.92)
                    let r = CGRect(x: CGFloat(i) * 3.2, y: (size.height - h) / 2, width: 2, height: h)
                    ctx.fill(Path(roundedRect: r, cornerRadius: 1), with: .color(Double(i) / Double(bars) < progress ? t.ink : t.ink.opacity(0.3)))
                }
                ctx.fill(Path(CGRect(x: size.width * progress - 1, y: 0, width: 2, height: size.height)), with: .color(head ?? t.ink)) // the playhead: the ink, as the desktop's
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onEnded { v in seek?(min(1, max(0, v.location.x / g.size.width))) })
        }
    }
}

/// A cover picture from a link (a grey square while it loads). Covers are kept in memory and on disk (CoverCache), so
/// a cover seen once shows at once afterwards, even before a fresh link has been fetched (owner: albums must load
/// instantly). `key` names the picture when the link changes each time (a signed cloud link); by default it is the
/// link without its query.
struct Cover: View {
    var url: URL?
    var key: String? = nil
    /// Nothing behind while it loads (a profile picture over its initial), instead of the grey square.
    var clearWhileLoading = false
    /// The pixels the picture is decoded at: CoverCache.small for covers drawn 100 points or less (lists, the island).
    var px: Int = CoverCache.full
    @Environment(\.theme) private var t
    /// The picture shown and the key it belongs to: a new song's cover never borrows the last one's picture
    /// (owner, Dec 8: the player showed Movie (Deluxe)'s cover while Power Of The Dollar played).
    @State private var img: (key: String, pic: UIImage)?
    private var cacheKey: String? { key ?? url.map(CoverCache.key) }
    /// The art never sets its own size: it fills whatever frame it's given and is cropped to it,
    /// so a wide or tall picture can't push a card past the screen edge.
    var body: some View {
        Color.clear.overlay {
            if let i = shown { Image(uiImage: i).resizable().scaledToFill() }
            else if clearWhileLoading { Color.clear }
            else { t.panel2 }
        }.clipped()
        .task(id: (cacheKey ?? "") + "|" + (url?.absoluteString ?? "")) {
            // no key for a moment (the library reloading, a link being refreshed): keep the picture already shown
            // (owner, Dec 7: an album page's cover turned into a grey square)
            guard let k = cacheKey else { return }
            if let i = cached(k) { img = (k, i); return }
            if let i = await CoverCache.shared.disk(k, size: px) { img = (k, i); return }
            guard let u = url, let i = await CoverCache.shared.fetch(u, key: k, size: px) else { return }
            withAnimation(.easeOut(duration: 0.2)) { img = (k, i) }
        }
    }
    /// No key for a moment (a link being refreshed): the last picture stays; otherwise only this key's picture.
    private var shown: UIImage? {
        guard let k = cacheKey else { return img?.pic }
        return cached(k) ?? (img?.key == k ? img?.pic : nil)
    }
    /// This size's picture in memory, or the full one when it is there already (no second decode for a small cover).
    private func cached(_ k: String) -> UIImage? {
        if let i = CoverCache.shared.memory(k, size: px) { return i }
        if px == CoverCache.full { return nil }
        return CoverCache.shared.memory(k)
    }
}

/// Cover pictures, in memory and in the Caches folder (iOS may clear it when space runs low; they are then fetched again).
final class CoverCache: @unchecked Sendable {
    static let shared = CoverCache()
    private let mem = NSCache<NSString, UIImage>()
    private let dir: URL = {
        return KeptDir.url("covers")
    }()
    /// The pixels a cover is decoded at for the player and album pages, and for lists, grids and the island.
    static let full: Int = 900
    static let small: Int = 300
    /// Up to 150 MB of decoded covers (a 900-pixel cover is about 3 MB); the oldest are let go first.
    // about 90 grid covers at 900 px, so scrolling back never shows grey; iOS empties it under memory pressure
    init() { mem.countLimit = 400; mem.totalCostLimit = 300 * 1024 * 1024 }
    /// The memory key of a cover decoded at `size` pixels: the full size keeps the plain key.
    static func memKey(_ k: String, _ size: Int) -> String {
        if size == CoverCache.full { return k }
        return k + "|" + String(size) + "px"
    }
    /// Kept in memory at its decoded size in bytes, so the limit above counts real memory.
    private func keep(_ i: UIImage, _ key: String) {
        let w: Int = Int(i.size.width * i.scale)
        let h: Int = Int(i.size.height * i.scale)
        let cost: Int = w * h * 4
        mem.setObject(i, forKey: key as NSString, cost: cost)
    }
    static func key(_ u: URL) -> String {
        if u.isFileURL { return u.path }
        if let k = signedFile(u) { return k }
        var c = URLComponents(url: u, resolvingAgainstBaseURL: true); c?.query = nil; c?.fragment = nil
        return c?.string ?? u.absoluteString
    }
    /// A signed cloud link (/v1/s/<body>.<sig>) is new every few hours; its body names the file ("files/art:<id>"),
    /// so the cover is kept under "art:<id>", the name the Library cards use (owner, Dec 8: covers stopped loading
    /// from memory in the player and on album pages, and offline).
    static func signedFile(_ u: URL) -> String? {
        let parts = u.pathComponents
        guard let i = parts.firstIndex(of: "s"), i > 0, parts[i - 1] == "v1", i + 1 < parts.count,
              let body = parts[i + 1].split(separator: ".").first else { return nil }
        var b = body.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        b += String(repeating: "=", count: (4 - b.count % 4) % 4)
        guard let d = Data(base64Encoded: b), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let n = j["n"] as? String, n.hasPrefix("files/"), n.count > 6 else { return nil }
        return String(n.dropFirst(6))
    }
    private func file(_ k: String) -> URL {
        let safe = k.unicodeScalars.map { CharacterSet.alphanumerics.contains($0) ? String($0) : "_" }.joined()
        return dir.appendingPathComponent(String(safe.suffix(120)) + "-" + String(Self.fnv(k), radix: 36))
    }
    /// A hash that stays the same between launches (String.hashValue does not).
    static func fnv(_ s: String) -> UInt64 { s.utf8.reduce(14695981039346656037) { ($0 ^ UInt64($1)) &* 1099511628211 } }
    /// Covers are drawn at most about 600 points wide, so a big picture is shrunk once instead of decoded in full on
    /// every scroll (owner: scrolling stalled while full-size covers loaded). Small covers ask for fewer pixels.
    static func thumb(_ d: Data, size: Int = CoverCache.full) -> UIImage? {
        guard let src = CGImageSourceCreateWithData(d as CFData, nil) else { return nil }
        let o: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                  kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: size]
        return CGImageSourceCreateThumbnailAtIndex(src, 0, o as CFDictionary).map { UIImage(cgImage: $0) }
    }
    /// A cover on the Compass server goes with the sign-in: an unlisted release's cover opens only for its owners
    /// (the player's cover stayed blank without it).
    static func request(_ u: URL) async -> URLRequest {
        var r = URLRequest(url: u)
        if u.host == Config.api.host, await MainActor.run(body: { Auth.shared.user != nil }), let t = try? await Auth.shared.token() {
            r.setValue("Bearer " + t, forHTTPHeaderField: "Authorization")
        }
        return r
    }
    func memory(_ k: String, size: Int = CoverCache.full) -> UIImage? { mem.object(forKey: Self.memKey(k, size) as NSString) }
    /// Settings › Storage: empty the covers kept on disk (those on screen stay in memory; the rest are fetched again).
    func clearDisk() {
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: f) }
    }
    /// The cover kept on disk (always the full size), decoded at `size` pixels.
    func disk(_ k: String, size: Int = CoverCache.full) async -> UIImage? {
        let f = file(k)
        let px: Int = size
        let i: UIImage? = await Task.detached(priority: .userInitiated) {
            guard let d = try? Data(contentsOf: f) else { return nil }
            return CoverCache.thumb(d, size: px)
        }.value
        if let i { keep(i, Self.memKey(k, size)) }
        return i
    }
    /// Fetched and kept on disk at the full size; given back (and kept in memory) at `size` pixels.
    func fetch(_ u: URL, key k: String, size: Int = CoverCache.full) async -> UIImage? {
        let data: Data?
        if u.isFileURL { data = try? Data(contentsOf: u) }
        else if let (d, r) = try? await URLSession.shared.data(for: await Self.request(u)), (r as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true { data = d }
        else { data = nil }
        guard let d = data else { return nil }
        let f = u.isFileURL ? nil : file(k)
        let px: Int = size
        // shrink and write off the main thread; the shrunk full-size copy is what is kept on disk
        let i: UIImage? = await Task.detached(priority: .userInitiated) { () -> UIImage? in
            let isFull: Bool = px == CoverCache.full
            if f == nil && !isFull { return CoverCache.thumb(d, size: px) }
            guard let big = CoverCache.thumb(d) else { return nil }
            if let f, let j = big.jpegData(compressionQuality: 0.85) { try? j.write(to: f, options: .atomic) }
            if isFull { return big }
            return CoverCache.thumb(d, size: px) ?? big
        }.value
        if let i { keep(i, Self.memKey(k, size)) }
        return i
    }
}

/// The + menu: blades rising straight up from the key (no tilt, no panels; owner), like a stack in the Mac's Dock.
/// Add music, From your music library, Convert, then Project and Folder. Record lives in each project.
struct Blades: View {
    /// On a project page: only Add track and Convert, both into that project (owner, Dec 8).
    var project = false
    var close: () -> Void
    var pick: (RootView.AddSheet) -> Void
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    @State private var shown = false
    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Color.clear
            VStack(alignment: .trailing, spacing: 14) {
                if project {
                    blade("Add track", "square.and.arrow.down", .addTrack, 1)
                    blade("Convert", "arrow.triangle.2.circlepath", .convert, 0)
                } else {
                // Import Audio and Import Album in one: files sharing an album tag become a quick album (owner, Dec 8: simpler)
                blade("Add music", "square.and.arrow.down", .importSong, 4)
                blade("From your music library", "music.note.list", .itunes, 3)
                blade("Convert", "arrow.triangle.2.circlepath", .convert, 2)
                }
                if mode.projects && !project { // a listener has no projects (owner)
                    Spacer().frame(height: 6)
                    blade("Project", "plus.square.on.square", .newProject, 1)
                    blade("Folder", "folder.badge.plus", .newFolder, 0)
                }
            }.padding(.trailing, 18)
        }
        .onAppear { withAnimation(.spring(duration: 0.45, bounce: 0.4)) { shown = true } }
    }
    private func blade(_ n: String, _ sym: String, _ s: RootView.AddSheet, _ order: Int, tint: Color? = nil) -> some View {
        Button { pick(s) } label: {
            HStack(spacing: 12) {
                // the name on its own solid chip, so it reads over any cover in light and dark (owner: "unreadable")
                Text(n).font(.compass(18, .heavy)).padding(.horizontal, 14).frame(height: 38)
                    .background(Capsule().fill(t.dark ? Color(hex: 0x0f131a) : .white)).overlay(Capsule().stroke(t.line))
                    .shadow(color: .black.opacity(0.25), radius: 8, y: 3)
                // the icon on the same solid chip (owner, Dec 8: the glass keys took on the covers behind and some vanished)
                Image(systemName: sym).font(.system(size: 19, weight: .semibold)).foregroundStyle(tint ?? t.ink)
                    .frame(width: 48, height: 48)
                    .background(Circle().fill(t.dark ? Color(hex: 0x0f131a) : .white)).overlay(Circle().stroke(t.line))
                    .shadow(color: .black.opacity(0.25), radius: 8, y: 3)
            }
                .foregroundStyle(t.ink).padding(.leading, 18).padding(.trailing, 10).frame(height: 58).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .offset(y: shown ? 0 : CGFloat(order + 1) * 70)
        .opacity(shown ? 1 : 0)
        .animation(.spring(duration: 0.45, bounce: 0.4).delay(Double(order) * 0.04), value: shown)
    }
}

/// The ☰ menu, a direct port of the desktop's sidebar (owner, Dec 7): the same pages in the same order with the same
/// icons. Library, CD Player, Launcher, Messages, Feed, Music Store, Creator; Settings at the bottom; the bell at the top.
/// CD Player came to the phone on Dec 8 (owner). Feed and Music Store (with Marketplace) come after launch; Creator later, in simple view: until
/// then their rows are hidden (owner, Dec 8), and Launcher shows only with an account and Projects on.
struct SideMenu: View {
    var close: () -> Void
    var openSettings: () -> Void
    var openLauncher: () -> Void
    var openSocial: () -> Void
    var openCreator: () -> Void
    var openMessages: () -> Void
    var openStation: () -> Void
    var openCDPlayer: () -> Void
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var auth: Auth
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    var body: some View {
        ZStack(alignment: .leading) {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    LogoDisc().frame(width: 34, height: 34); Text("Music Player").font(.compass(22, .heavy)) // owner: the logo, then "Music Player"
                    Spacer()
                    // Notifications are a tab in Messages now (owner, Dec 8); their count is on Messages
                }.padding(.bottom, 18)
                row("Library", "lib", on: true, tap: close)
                row("CD Player", "disc", tap: openCDPlayer) // the desktop's CD Player icon
                // Launcher: projects on the computer, so not for a guest or a listener (owner, Dec 8)
                if !auth.guest && mode.projects { row("Launcher", "cube", sub: "Your projects on your computer", tap: openLauncher) }
                // Social under Launcher, the desktop's order (owner, Dec 12)
                if !auth.guest { row("Social", symbol: "person.2", tap: openSocial) }
                if !auth.guest { row("Messages", "mail", badge: lib.unread + lib.newNotes, tap: openMessages) }
                if !auth.guest && mode.projects { row("Creator", symbol: "opticaldisc", sub: "CDs and vinyls for your projects", tap: openCreator) }
                // Feed, Music Store and Creator hidden until they work on the phone (owner, Dec 8: hide what does not work yet)
                row("Compass Station", symbol: "gamecontroller", sub: "Games", tap: openStation)
                Spacer()
                row("Settings", "gear", tap: openSettings).padding(.bottom, 24)
            }
            .padding(.horizontal, 14).padding(.top, 70).frame(width: 300).frame(maxHeight: .infinity, alignment: .top)
            .background(ZStack { ThemeGround(t: t, disc: false); t.solid }.ignoresSafeArea().overlay(Rectangle().fill(t.line).frame(width: 1), alignment: .trailing)) // solid: the Library never shows through the menu (owner)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading) // the dim behind is RootView's own Backdrop
        // a swipe left closes it, the way it was swiped open
        .simultaneousGesture(DragGesture(minimumDistance: 20).onEnded { v in
            if v.translation.width < -60 && abs(v.translation.width) > abs(v.translation.height) * 1.5 { close() }
        })
        .accessibilityAction(.escape) { close() }
    }
    /// One page, as a desktop nav button: its icon, its name, a count. The page you are on is lit; one that is not on
    /// the phone yet is dimmed with its tag (SOON: after launch; LATER: Creator).
    private func row(_ n: String, _ icon: String = "", symbol: String? = nil, sub: String? = nil, on: Bool = false, badge: Int = 0, tag: String? = nil, tap: (() -> Void)? = nil) -> some View {
        Button { tap?() } label: {
            HStack(spacing: 14) {
                // only the name and icon dim; the SOON/LATER tag stays at full strength so it reads in light mode too
                HStack(spacing: 14) {
                    Group {
                        // Compass Station has no desktop nav icon: an SF Symbol in its place
                        if let symbol { Image(systemName: symbol).font(.system(size: 19, weight: .semibold)) } else { NavIcon(name: icon, size: 22) }
                    }.frame(width: 30)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(n).font(.compass(18, .bold))
                        if let sub { Text(sub).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1) }
                    }
                }
                .opacity(tag != nil ? (t.dark ? 0.6 : 0.72) : 1)
                Spacer(minLength: 6)
                if badge > 0 { Badge(n: badge) }
                if let tag {
                    Text(tag).font(.compass(11, .heavy)).foregroundStyle(t.accent).padding(.horizontal, 7).padding(.vertical, 3)
                        .background(Capsule().fill(t.accent.opacity(t.dark ? 0.14 : 0.12)))
                        .overlay(Capsule().stroke(t.accent.opacity(0.7)))
                }
            }
            .foregroundStyle(t.ink).padding(.horizontal, 12).frame(minHeight: 54)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(on ? t.sel : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(tap == nil)
        .accessibilityLabel(tag == "SOON" ? "\(n), coming soon" : tag == "LATER" ? "\(n), later" : n)
    }
}

/// The desktop's own nav icons (the same SVG paths, from index.html's IC table), drawn as templates in the text colour.
struct NavIcon: View {
    var name: String
    var size: CGFloat = 22
    var body: some View { Image("nav-" + name).renderingMode(.template).resizable().scaledToFit().frame(width: size, height: size) }
}

/// The play and pause sign: one symbol that turns into the other in place (owner: the swap jumped and faded badly).
struct PlayPauseIcon: View {
    var playing: Bool
    var font: Font
    var body: some View {
        Image(systemName: playing ? "pause.fill" : "play.fill").font(font)
            .contentTransition(.symbolEffect(.replace.downUp.byLayer, options: .speed(1.6)))
            .animation(.snappy(duration: 0.18), value: playing)
    }
}

/// The player island's ground (owner: "readability is fucked there too, blur the background on the island better"):
/// the page behind is blurred well and veiled with the theme's panel colour, so the song's name always reads over the
/// list scrolling under it (clear glass let the rows show through). A bright rim and a soft shadow, as the desktop's
/// islands.
struct IslandBlur: View {
    @Environment(\.theme) private var t
    @ObservedObject private var w = Wash.shared
    var body: some View {
        Capsule().fill(.regularMaterial)
            .overlay(Capsule().fill(veil))
            .overlay(Capsule().stroke(LinearGradient(colors: [.white.opacity(t.dark ? 0.28 : 0.95), .white.opacity(t.dark ? 0.06 : 0.45)],
                                                     startPoint: .top, endPoint: .bottom), lineWidth: 1))
            .overlay(Capsule().stroke(t.line, lineWidth: 0.5))
            .shadow(color: .black.opacity(t.dark ? 0.5 : 0.18), radius: 16, y: 8)
            .environment(\.colorScheme, t.dark ? .dark : .light)
    }
    /// Crystal: the wash's own colour, pushed well darker (or lighter) than the ground so the island stays a different
    /// shade and readable (owner: the island follows the theme but keeps its off colour); Movie and Classic: their panel.
    private var veil: Color {
        t.clear ? (t.dark ? w.c1.mix(0.28, with: Color(hex: 0x07080c)).opacity(0.82) : w.c1.mix(0.18, with: .white).opacity(0.8))
                : t.panel.opacity(0.78)
    }
}
