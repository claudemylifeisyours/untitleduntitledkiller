import SwiftUI

/// The app: the Library (no tab bar: owner removed the Library and Messages deck; Messages opens from the top bar),
/// the player island at the bottom, the Music Player (the only playback screen) that swipes down into the island,
/// the + key with its blades, and the ☰ side menu.
struct RootView: View {
    @EnvironmentObject private var player: Player
    @EnvironmentObject private var library: Library
    @Environment(\.theme) private var t
    @State private var messages = false
    @State private var notes = false
    @State private var settings = false
    @State private var feed = false
    @State private var playerOpen = false
    @State private var drag: CGFloat = 0
    @State private var blades = false
    @State private var side = false
    @State private var sheet: AddSheet?
    enum AddSheet: String, Identifiable { case importSong, importAlbum, convert, newProject, newFolder; var id: String { rawValue } }

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                t.ground.ignoresSafeArea()
                LibraryView(openSide: { withAnimation(.spring(duration: 0.35)) { side = true } }, openMessages: { messages = true })
                .safeAreaInset(edge: .bottom) { Color.clear.frame(height: player.current == nil ? 70 : 84) } // nothing hides under the island

                // the + key: the only thing the island moves (it sits right above it)
                Button { withAnimation(.spring(duration: 0.4, bounce: 0.35)) { blades.toggle() } } label: {
                    Image(systemName: "plus").font(.system(size: 26, weight: .medium)).rotationEffect(.degrees(blades ? 45 : 0))
                }
                .buttonStyle(.key(58, silver: true))
                .frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 18)
                .padding(.bottom, (player.current == nil ? 16 : 88))
                .zIndex(3)

                if blades { Blades(close: { withAnimation(.spring(duration: 0.3)) { blades = false } }, pick: { s in blades = false; sheet = s })
                        .padding(.bottom, player.current == nil ? 86 : 158).zIndex(2) }

                if player.current != nil { MiniPlayer { open() }.padding(.horizontal, 10).padding(.bottom, 4).zIndex(4) } // above the blades' dim: still visible and usable

                if playerOpen {
                    PlayerView(close: close)
                        .offset(y: max(0, drag))
                        .gesture(DragGesture(minimumDistance: 12).onChanged { v in if v.startLocation.y < geo.size.height * 0.22 { drag = v.translation.height } }
                            .onEnded { v in if drag > 140 || v.predictedEndTranslation.height > 400 { close() } else { withAnimation(.spring(duration: 0.3)) { drag = 0 } } })
                        .transition(.move(edge: .bottom)).zIndex(5)
                }
                if side { SideMenu(close: { withAnimation(.spring(duration: 0.3)) { side = false } },
                                   openNotes: { withAnimation(.spring(duration: 0.3)) { side = false }; notes = true },
                                   openSettings: { withAnimation(.spring(duration: 0.3)) { side = false }; settings = true },
                                   openFeed: { withAnimation(.spring(duration: 0.3)) { side = false }; feed = true })
                        .zIndex(6).transition(.move(edge: .leading)) }
            }
        }
        .sheet(item: $sheet) { s in
            Group {
                switch s {
                case .importSong: ImportSheet()
                case .importAlbum: ImportAlbumSheet()
                case .convert: ConvertView()
                case .newProject: NewProjectSheet()
                case .newFolder: NewFolderSheet()
                }
            }.compassSheet()
        }
        .fullScreenCover(isPresented: $messages) { MessagesView(close: { messages = false }) }
        .sheet(isPresented: $notes) { NotificationsView().onAppear { library.notesSeen() }.compassSheet() }
        .sheet(isPresented: $settings) { SettingsView().compassSheet() }
        .fullScreenCover(isPresented: $feed) { FeedView(close: { feed = false }) }
        .onChange(of: player.current?.id) { old, new in Wash.shared.playing(player.current?.art); if old == nil && new != nil { open() } } // Crystal: the playing cover's colours fill the screen
    }
    private func open() { drag = 0; withAnimation(.spring(duration: 0.42, bounce: 0.12)) { playerOpen = true } }
    private func close() { withAnimation(.spring(duration: 0.38)) { playerOpen = false; drag = 0 } }
}

/// Behind the + menu and the ☰ menu: a plain dim, no blur (owner: no frosting; and not too dark). The player island
/// stays above it, visible and usable.
struct Backdrop: View {
    @Environment(\.theme) private var t
    var body: some View {
        Color.black.opacity(t.dark ? 0.5 : 0.3).ignoresSafeArea().contentShape(Rectangle())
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
    @Environment(\.theme) private var t
    var body: some View {
        Canvas { ctx, size in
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
            ctx.stroke(arc(56, 225), with: .color(t.ink), style: ring)
            ctx.stroke(arc(237, 404), with: .color(t.ink), style: ring)
            ctx.rotate(by: .degrees(3))
            ctx.fill(Path(ellipseIn: CGRect(x: -15, y: -10, width: 30, height: 20)), with: .color(t.ink))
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
    @Environment(\.theme) private var t
    @AppStorage("mini.classic") private var classic = false
    private var progress: Double { p.duration > 0 ? p.time / p.duration : 0 }

    var body: some View {
        Group { if classic { bar } else { island } }
            .contentShape(Rectangle())
            .onTapGesture(perform: open)
            .onLongPressGesture(minimumDuration: 0.5) {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                withAnimation(.spring(duration: 0.35)) { classic.toggle() }
            }
            .gesture(DragGesture().onEnded { v in if v.translation.height < -30 { open() } })
            .accessibilityHint("Hold to switch between the waveform island and the classic bar")
    }

    private var island: some View {
        HStack(spacing: 10) {
            Cover(url: p.current?.art).frame(width: 44, height: 44).clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                names(15)
                HStack(spacing: 8) {
                    WaveStrip(peaks: p.peaks, progress: progress) { p.seek($0 * p.duration) }.frame(height: 20)
                    Text(clock(p.time)).font(.compass(11, .bold).monospacedDigit()).foregroundStyle(t.ink3).fixedSize()
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            transport(prev: false)
        }
        .padding(.leading, 10).padding(.trailing, 12).padding(.vertical, 9)
        .compassSurface(Capsule(), theme: t, fill: t.panel)
    }

    private var bar: some View {
        VStack(spacing: 6) {
            HStack(spacing: 10) {
                Cover(url: p.current?.art).frame(width: 42, height: 42).clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                names(14.5).frame(maxWidth: .infinity, alignment: .leading)
                transport(prev: true)
            }
            HStack(spacing: 8) {
                LCD(text: clock(p.time), size: 11)
                Scrubber(progress: progress, height: 3, knob: 9) { p.seek($0 * p.duration) }
                LCD(text: clock(p.duration), size: 11)
            }
        }
        .padding(.horizontal, 26).padding(.top, 10).padding(.bottom, 4)
        .background(t.panel.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(t.line).frame(height: 1) }
        .padding(.horizontal, -12) // edge to edge, like the desktop's bar
    }

    private func names(_ size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(p.current?.title ?? "").font(.compass(size, .bold)).lineLimit(1).minimumScaleFactor(0.6)
            Text(p.current?.artist ?? "").font(.compass(size - 2)).foregroundStyle(t.ink3).lineLimit(1).minimumScaleFactor(0.7)
        }
    }

    private func transport(prev: Bool) -> some View {
        HStack(spacing: 6) {
            if prev { Button { p.previous() } label: { Image(systemName: "backward.end.fill").font(.system(size: 15)) }.buttonStyle(.key(36)) }
            Button { p.toggle() } label: { Image(systemName: p.playing ? "pause.fill" : "play.fill").font(.system(size: 17)) }.buttonStyle(.key(44, silver: true))
            Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 15)) }.buttonStyle(.key(36))
        }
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
                Capsule().fill(t.accent).frame(width: max(height, x), height: height)
                Circle().fill(t.ink).frame(width: k, height: k).offset(x: x - k / 2)
            }
            .frame(height: g.size.height)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { v in held = min(1, max(0, v.location.x / g.size.width)) }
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
                ctx.fill(Path(CGRect(x: size.width * progress - 1, y: 0, width: 2, height: size.height)), with: .color(Color(hex: 0x5aa8ff))) // the blue playhead, as on the desktop
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onEnded { v in seek?(min(1, max(0, v.location.x / g.size.width))) })
        }
    }
}

/// A cover picture from a link (a grey square while it loads).
struct Cover: View {
    var url: URL?
    @Environment(\.theme) private var t
    /// The art never sets its own size: it fills whatever frame it's given and is cropped to it,
    /// so a wide or tall picture can't push a card past the screen edge.
    var body: some View {
        Color.clear.overlay {
            AsyncImage(url: url, transaction: Transaction(animation: .easeOut(duration: 0.2))) { ph in
                if let img = ph.image { img.resizable().scaledToFill() } else { t.panel2 }
            }
        }.clipped()
    }
}

/// The + menu: blades rising straight up from the key (no tilt, no panels; owner), like a stack in the Mac's Dock.
/// Import Audio, Import Album, Convert, then Project and Folder. Record lives in each project.
struct Blades: View {
    var close: () -> Void
    var pick: (RootView.AddSheet) -> Void
    @EnvironmentObject private var mode: AppMode
    @Environment(\.theme) private var t
    @State private var shown = false
    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Backdrop().onTapGesture(perform: close)
            VStack(alignment: .trailing, spacing: 14) {
                blade("Import Audio", "square.and.arrow.down", .importSong, 4)
                blade("Import Album", "square.stack.3d.down.right", .importAlbum, 3) // the quick way to an album, no project (owner)
                blade("Convert", "link", .convert, 2)
                if mode.projects { // a listener has no projects (owner)
                    Spacer().frame(height: 6)
                    blade("Project", "square.stack.badge.plus", .newProject, 1)
                    blade("Folder", "folder.badge.plus", .newFolder, 0)
                }
            }.padding(.trailing, 18)
        }
        .onAppear { withAnimation(.spring(duration: 0.45, bounce: 0.4)) { shown = true } }
    }
    private func blade(_ n: String, _ sym: String, _ s: RootView.AddSheet, _ order: Int, tint: Color? = nil) -> some View {
        Button { pick(s) } label: {
            HStack(spacing: 12) { Text(n).font(.compass(18, .heavy)); IconKey(symbol: sym, size: 38, tint: tint) }
                .foregroundStyle(t.ink).padding(.leading, 18).padding(.trailing, 10).frame(height: 58).contentShape(Rectangle()) // no panel behind a blade (owner)
        }
        .buttonStyle(.plain)
        .offset(y: shown ? 0 : CGFloat(order + 1) * 70)
        .opacity(shown ? 1 : 0)
        .animation(.spring(duration: 0.45, bounce: 0.4).delay(Double(order) * 0.04), value: shown)
    }
}

/// The ☰ menu: Notifications (the bell, top right, with its badge), then Launcher, CD Player and Creator (not in the
/// first builds; Launcher will start projects on your computer), and Settings at the bottom (owner: app settings live here).
struct SideMenu: View {
    var close: () -> Void
    var openNotes: () -> Void
    var openSettings: () -> Void
    var openFeed: () -> Void
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    var body: some View {
        ZStack(alignment: .leading) {
            Backdrop().onTapGesture(perform: close)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    LogoDisc().frame(width: 34, height: 34); Text("Music Player").font(.compass(22, .heavy)) // owner: the logo, then "Music Player"
                    Spacer()
                    Button(action: openNotes) { Image(systemName: "bell").font(.system(size: 18, weight: .semibold)) }.buttonStyle(.key(42))
                        .overlay(alignment: .topTrailing) { if lib.newNotes > 0 { Badge(n: lib.newNotes).offset(x: 6, y: -4) } }
                        .accessibilityLabel(lib.newNotes > 0 ? "Notifications, \(lib.newNotes) new" : "Notifications")
                }.padding(.bottom, 18)
                Button(action: openFeed) {
                    HStack(spacing: 13) {
                        IconKey(symbol: "text.bubble")
                        VStack(alignment: .leading, spacing: 2) { Text("Feed").font(.compass(17, .bold)); Text("Posts from people you follow").font(.compass(13)).foregroundStyle(t.ink3) }
                        Spacer()
                    }.foregroundStyle(t.ink).padding(.vertical, 8).contentShape(Rectangle())
                }.buttonStyle(.plain)
                row("Launcher", "arrow.up.forward.app", "Start projects on your computer")
                row("CD Player", "opticaldisc", "Every disc you own")
                row("Creator", "paintbrush.pointed", "Design CDs, vinyl and covers")
                Spacer()
                Button(action: openSettings) {
                    HStack(spacing: 13) { IconKey(symbol: "gearshape"); Text("Settings").font(.compass(17, .bold)); Spacer() }
                        .foregroundStyle(t.ink).padding(.vertical, 8).contentShape(Rectangle())
                }.buttonStyle(.plain).padding(.bottom, 24)
            }
            .padding(.horizontal, 18).padding(.top, 70).frame(width: 300).frame(maxHeight: .infinity, alignment: .top)
            .background(t.panel.ignoresSafeArea().overlay(Rectangle().fill(t.line).frame(width: 1), alignment: .trailing))
        }
    }
    private func row(_ n: String, _ sym: String, _ sub: String) -> some View {
        HStack(spacing: 13) {
            IconKey(symbol: sym)
            VStack(alignment: .leading, spacing: 2) { Text(n).font(.compass(17, .bold)); Text(sub).font(.compass(13)).foregroundStyle(t.ink3) }
            Spacer()
            Text("LATER").font(.compass(10.5, .heavy)).foregroundStyle(t.accent).padding(.horizontal, 6).padding(.vertical, 3).overlay(RoundedRectangle(cornerRadius: 6).stroke(t.accent.opacity(0.4)))
        }.padding(.vertical, 8).opacity(0.7)
    }
}
