import SwiftUI
import SceneKit

/// The CD Player (owner, Dec 8): the album playing as its real 3D CD case. Stopped, the disc rests in the case; playing,
/// it slides out and spins. Turn the disc with a finger to scrub: the song's waveform shows round the side that pokes out,
/// bottom to top, only while it is turned (owner, Dec 9), and the disc goes round exactly as far as the needle moves.
/// Disc only (the ••• key, or hold the case) shows the disc alone, turned the same way.
/// CD only for now: no vinyl on this page (owner, Dec 8: testing more versions is tedious).
struct CDPlayerView: View {
    var close: () -> Void
    var openSide: () -> Void
    @Environment(\.theme) private var t
    @EnvironmentObject private var lib: Library
    /// Not observed: the page redraws on what it shows (CDPlayerChanges), never on the clock's four ticks a second; the
    /// clock and the waveform round the disc observe the player themselves.
    private var p: Player { Player.shared }
    @State private var rev = 0
    @ObservedObject private var hub = Hub.shared
    /// Playing here, or on the device Compass Connect plays on.
    private var shownPlaying: Bool { hub.remote.map { !$0.state.paused } ?? p.playing }
    @AppStorage("cdp.discOnly") private var discOnly = false
    @State private var tab = 0
    @State private var scene: SCNScene?
    @State private var disc: (c: CGPoint, r: CGFloat)?
    /// The case or the disc is flipped to its back: no waveform and no turning to seek (owner, Dec 10).
    @State private var back = false
    @State private var scrub: Double?
    /// A finger turning the disc: where it started (its angle round the disc, and the song's place then).
    @State private var turnFrom: (a: Double, f: Double, f0: Double)?
    /// A finger is on the disc (reset by SwiftUI when the drag is cancelled, so a lost drag still ends the turn).
    @GestureState private var turningNow = false
    /// How far the disc has been turned, the same angle the needle moved (nil: no finger on it).
    @State private var turnAngle: Double?
    /// The waveform shows only while the disc is turned, and a moment after (owner, Dec 9: "only pop up when u turn the disc").
    @State private var waveShown = false
    /// The bars round the disc, made again only when the waveform or the song changes (not on every frame).
    @State private var discBars: [Float] = []
    private var item: QueueItem? { p.current }
    private var ref: AlbumRef? {
        if let c = item?.colId { return .col(c) }
        if let r = item?.release, let o = lib.owned.first(where: { $0.release == r }) { return .owned(o) }
        return nil
    }

    var body: some View {
        let _ = rev
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    Button { close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { openSide() } } label: {
                        Image(systemName: "line.3.horizontal").font(.system(size: 18, weight: .bold))
                    }.buttonStyle(.key(42)).accessibilityLabel("Menu")
                    Text("CD Player").font(.compass(26, .bold))
                    Spacer()
                }
                HStack {
                    Segmented(items: [(0, "Now playing"), (1, "All discs")], value: $tab).frame(width: 240)
                    Spacer()
                    Menu {
                        Picker("Show", selection: $discOnly) {
                            Text("Disc in its case").tag(false)
                            Text("Disc only").tag(true)
                        }
                    } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)) }
                        .buttonStyle(.key(44)).accessibilityLabel("More")
                }
                if tab == 0 { nowPlaying } else { allDiscs }
            }
            .padding(.horizontal, 18).padding(.top, 8).padding(.bottom, 30)
        }
        .foregroundStyle(t.ink)
        .background(t.ground.ignoresSafeArea())
        .task(id: (item?.id ?? "") + "|" + (item?.art?.absoluteString ?? "")) { await loadScene() } // per song and cover: every song gets its case
        .modifier(CDPlayerChanges(rev: $rev))
        .onChange(of: p.peaks, initial: true) { _, _ in makeBars() }
        .onChange(of: item?.id) { _, _ in makeBars() }
    }

    private func makeBars() {
        let src: [Float] = p.peaks.isEmpty ? Player.standIn(item?.id ?? "") : p.peaks
        discBars = Self.bars(src)
    }

    // MARK: now playing

    @ViewBuilder private var nowPlaying: some View {
        if item == nil {
            Text("Nothing is playing. Pick a disc below.").font(.compass(17, .bold)).foregroundStyle(t.ink2)
                .frame(maxWidth: .infinity).padding(.vertical, 40)
        } else {
            stage
            VStack(spacing: 4) {
                CDClock(scrub: scrub)
                Text(hub.remote?.state.title ?? item?.title ?? "").font(.compass(22, .bold)).lineLimit(2).multilineTextAlignment(.center)
                Text([item?.album ?? "", item?.artist ?? ""].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.compass(16)).foregroundStyle(t.ink3).lineLimit(1)
                if let e = p.error { Text(e).font(.compass(14, .bold)).foregroundStyle(t.danger).multilineTextAlignment(.center) }
                // no disc to draw on (a case with none): the plain waveform under the case
                if disc == nil && !back && (p.playing || discOnly) {
                    CDDial().frame(height: 44).padding(.top, 8)
                }
            }.frame(maxWidth: .infinity)
            keys
        }
        HStack { Text("All discs").font(.compass(20, .bold)); Spacer(); Button("See all") { tab = 1 }.font(.compass(15, .bold)).foregroundStyle(t.ink3) }
            .padding(.top, 10)
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 14) { ForEach(discs) { d in card(d).frame(width: 140) } }
        }
    }

    /// The case and its disc, with the waveform on the disc's open side.
    private var stage: some View {
        GeometryReader { g in
            ZStack {
                if scene == nil {
                    // the case is being made (a moment): never the flat art here, the CD Player shows only a case (owner, Dec 9)
                    Color.clear.aspectRatio(1, contentMode: .fit).padding(.horizontal, 30)
                }
                if let scene {
                    CaseView(scene: scene, recordIn: !shownPlaying, recordSpin: shownPlaying, solo: discOnly,
                             onSolo: { on in discOnly = on }, onDisc: { d in disc = d.map { (c: $0.0, r: $0.1) } }, onBack: { b in back = b }, turnAngle: turnAngle)
                        // room on the right for the waveform round the disc
                        .padding(.trailing, 44)
                }
                if let d = disc, !back {
                    if waveShown {
                        CDDiscWave(bars: discBars, scrub: scrub, centre: d.c, radius: d.r, ink: t.ink, accent: t.accent)
                            .allowsHitTesting(false)
                            .transition(.opacity)
                    }
                    // the disc and the band round its open side turn it; the rest of the case still turns under a finger
                    Color.clear.contentShape(DiscWave.Grip(centre: d.c, radius: d.r))
                        // a drag, not a tap: a tap or a page scroll starting here never seeks
                        .gesture(DragGesture(minimumDistance: 6).updating($turningNow) { _, s, _ in s = true }
                            .onChanged { v in drag(v.location, from: v.startLocation, d) }.onEnded { _ in endTurn() })
                        // hold the disc: the disc alone, or the case back (as holding it did before the disc turned)
                        .simultaneousGesture(LongPressGesture(minimumDuration: 0.3).onEnded { _ in if turnFrom == nil { Haptic.hold(); discOnly.toggle() } })
                        .accessibilityElement().accessibilityLabel("Song position")
                        .accessibilityAdjustableAction { a in p.seek(min(p.duration, max(0, p.time + (a == .increment ? 10 : -10)))) }
                }
            }
            .frame(width: g.size.width, height: g.size.height)
            .animation(.easeOut(duration: 0.3), value: disc == nil)
            // a drag that ended without its end (cancelled, or the disc went back in mid-turn): the turn ends all the same
            .onChange(of: turningNow) { _, on in if !on && turnFrom != nil { endTurn() } }
        }
        .aspectRatio(1.05, contentMode: .fit)
    }

    /// Turning the disc: it goes round with the finger, and the needle moves by the same angle (the waveform's arc is the
    /// whole song), so the disc and the needle keep the same pace.
    private func drag(_ at: CGPoint, from start: CGPoint, _ d: (c: CGPoint, r: CGFloat)) {
        guard p.duration > 0 else { return }
        let dx: CGFloat = at.x - d.c.x, dy: CGFloat = at.y - d.c.y
        let hole: CGFloat = (d.r * 0.25) * (d.r * 0.25)
        if turnFrom == nil {
            let now: Double = p.playing ? p.liveTime : p.time
            let f0: Double = min(1, max(0, now / p.duration))
            let sx: CGFloat = start.x - d.c.x, sy: CGFloat = start.y - d.c.y
            // where the finger first touched; in the middle there is no angle yet (NaN): the turn starts where it comes out
            let a0: Double = sx * sx + sy * sy < hole ? .nan : Double(atan2(sy, sx))
            turnFrom = (a: a0, f: f0, f0: f0)
            withAnimation(.easeOut(duration: 0.2)) { waveShown = true }
        }
        // the middle of the disc: a few points there are a large angle, so it does not turn from there
        if dx * dx + dy * dy < hole {
            if let t = turnFrom { turnFrom = (a: .nan, f: t.f, f0: t.f0) } // through the middle: the turn picks up where the finger comes out
            return
        }
        let a: Double = Double(atan2(dy, dx))
        let span: Double = DiscWave.a1 - DiscWave.a0
        guard let from = turnFrom else { return }
        // each step from the last one (the shortest way round), so a long turn past half a circle never jumps
        var step: Double = from.a.isNaN ? 0 : a - from.a
        if step > .pi { step -= 2 * .pi } else if step < -.pi { step += 2 * .pi }
        // Up: the song runs up the arc, so a turn the other way goes forward; Down: the turn that moves the needle down does
        let down: Bool = DiscWave.down
        let f: Double = min(1, max(0, down ? from.f + step / span : from.f - step / span))
        turnFrom = (a: a, f: f, f0: from.f0)
        let s: Double = f * p.duration
        if scrub == nil { Haptic.hold() } else if let o = scrub, Int(o / 5) != Int(s / 5) { Haptic.tick() } // a tick every 5 s
        scrub = s
        LiveSeek.drag(s) { p.seek($0) } // the song follows the turn
        turnAngle = (down ? f - from.f0 : from.f0 - f) * span // the needle's angle: the disc turns exactly as far
    }
    private func endTurn() {
        // barely turned (a touch, not a turn): no seek
        if let s = scrub, abs(turnAngle ?? 0) >= 0.02 { p.seek(s) }
        scrub = nil; turnFrom = nil; turnAngle = nil
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            if turnFrom == nil { withAnimation(.easeOut(duration: 0.35)) { waveShown = false } }
        }
    }

    private var keys: some View {
        HStack(spacing: 0) {
            Button { Haptic.tick(); p.toggleShuffle() } label: {
                Image(systemName: "shuffle").font(.system(size: 17, weight: .bold)).foregroundStyle(p.shuffle ? t.ink : t.ink3)
            }.buttonStyle(.plain).frame(width: 44, height: 44).accessibilityLabel(p.shuffle ? "Shuffle on" : "Shuffle off")
            Spacer()
            Button { p.previous() } label: { Image(systemName: "backward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54)).accessibilityLabel("Previous")
            Spacer()
            Button { p.toggle() } label: { if p.waiting { ProgressView() } else { PlayPauseIcon(playing: shownPlaying, font: .system(size: 30)) } }
                .buttonStyle(.key(76, silver: true)).accessibilityLabel(shownPlaying ? "Pause" : "Play")
            Spacer()
            Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54)).accessibilityLabel("Next")
            Spacer()
            Button { Haptic.tick(); p.cycleRepeat() } label: {
                Image(systemName: p.repeatMode == .one ? "repeat.1" : "infinity").font(.system(size: 17, weight: .bold)).foregroundStyle(p.repeatMode == .off ? t.ink3 : t.ink)
            }.buttonStyle(.plain).frame(width: 44, height: 44)
                .accessibilityLabel(p.repeatMode == .off ? "Repeat off" : p.repeatMode == .all ? "Repeat all" : "Repeat this song")
        }.padding(.horizontal, 4).padding(.top, 8)
    }

    // MARK: all discs

    private struct Disc: Identifiable { var id: String; var name: String; var sub: String; var col: Col?; var owned: Owned? }
    private var discs: [Disc] {
        let cols = (lib.projects + lib.localOnShelf).filter { !lib.tracks(of: $0).isEmpty }
        return cols.map { Disc(id: "c:" + $0.id, name: $0.name, sub: $0.artistLine, col: $0) }
            + lib.ownedOnShelf.filter { !$0.songs.isEmpty }.map { Disc(id: "r:" + $0.release, name: $0.title, sub: $0.artist, owned: $0) }
    }
    private var allDiscs: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 18) {
            ForEach(discs) { d in card(d) }
        }
    }
    private func card(_ d: Disc) -> some View {
        Button {
            Haptic.tap(); tab = 0
            if let c = d.col { Task { await PlayActions.play(col: c) } } else if let o = d.owned { PlayActions.play(owned: o) }
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                DiscCover(col: d.col, owned: d.owned)
                Text(d.name).font(.compass(15, .bold)).lineLimit(1)
                if !d.sub.isEmpty { Text(d.sub).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1) }
            }
        }.buttonStyle(.plain).accessibilityLabel("Play " + d.name)
    }

    // MARK: the case

    /// The album's saved CD; with none, one made from its cover, given a disc so it still slides out.
    /// The CD Player's own rule (owner, Dec 9): always a CD case, never the flat art, and no Library or album-page cover
    /// setting is read or changed. The project's saved CD when there is one; else a case made from the cover; else, for a
    /// song in no project or with no cover, a case of its own.
    private func loadScene() async {
        guard let it = item else { scene = nil; disc = nil; return }
        let m = CaseModels.shared
        let art: URL? = it.art
        let key: String = ref?.id ?? ("song:" + it.id)
        let plainKey: String = key + "|plain" // its own place: the plain case and the cover's case never replace each other
        // every await below can outlast the song (a download is not stopped by a skip): only the song still playing is shown
        func still() -> Bool { !Task.isCancelled && item?.id == it.id }
        // 1. a case already in memory shows at once; else never the last song's case: a saved CD kept on the phone opens
        // in a moment (nothing until then), anything else shows the song's plain case while its own is made
        if let s = readyCase(key: key, art: art) { if scene !== s { scene = s } }
        else if let ref, CaseModels.keptFile(ref, .cd) != nil, !Auth.shared.guest {
            scene = nil
            // an older kept copy may wait on the server: after a moment the plain case shows meanwhile
            Task {
                try? await Task.sleep(for: .milliseconds(400))
                guard still(), scene == nil else { return }
                let plain = await m.playerCase(key: plainKey, art: nil, titles: [it.title])
                if still(), scene == nil { scene = Self.withDisc(plain, key: plainKey, art: nil, face: nil) }
            }
        }
        else {
            scene = nil // never the last song's case, even for the moment the plain one takes
            let plain = await m.playerCase(key: plainKey, art: nil, titles: [it.title])
            guard still() else { return }
            scene = Self.withDisc(plain, key: plainKey, art: nil, face: nil)
        }
        // 2. the best there is: the saved CD, else a case made from the cover, else the song's own
        if let ref {
            if let s = await m.scene(ref, .cd), AlbumArt3D.hasLines(s.rootNode) { if still() { scene = s }; return }
            guard still() else { return }
            if let s = await m.made(ref, .cd, art: art) {
                let face: UIImage? = await Self.discFace(art) // read after the cover was fetched for the case
                if still() { scene = Self.withDisc(s, key: key, art: art, face: face) }
                return
            }
            guard still() else { return }
        }
        if art == nil {
            // no cover: the plain case is the one (shown above, unless the kept CD was waited for and failed)
            if scene == nil {
                let plain = await m.playerCase(key: plainKey, art: nil, titles: [it.title])
                if still() { scene = Self.withDisc(plain, key: plainKey, art: nil, face: nil) }
            }
            return
        }
        let s = await m.playerCase(key: key, art: art, titles: [it.title])
        guard still() else { return }
        let face: UIImage? = await Self.discFace(art)
        guard still() else { return }
        scene = Self.withDisc(s, key: key, art: art, face: face)
    }
    /// A case for this song already in memory, with no waiting: the saved CD, a case made from the cover, or its own.
    private func readyCase(key: String, art: URL?) -> SCNScene? {
        let m = CaseModels.shared
        let face: UIImage? = art.flatMap { CoverCache.shared.memory(CoverCache.key($0)) }
        if let ref {
            if let s = m.cached(ref, .cd), AlbumArt3D.hasLines(s.rootNode) { return s }
            if let s = m.madeCached(ref, .cd, art: art) { return Self.withDisc(s, key: key, art: art, face: face) }
        }
        if let s = m.playerCached(key: key, art: art) { return Self.withDisc(s, key: key, art: art, face: face) }
        // a song with no cover in no project: its plain case is the one
        if art == nil, ref == nil, let s = m.playerCached(key: key + "|plain", art: nil) { return Self.withDisc(s, key: key + "|plain", art: nil, face: nil) }
        return nil
    }
    /// The cover for the disc's face: from memory, else from the phone (it may have left memory since the case was made).
    private static func discFace(_ art: URL?) async -> UIImage? {
        guard let u = art else { return nil }
        let ck: String = CoverCache.key(u)
        // cut to its middle square, so the disc's print is never stretched (owner, Dec 9)
        if let i = CoverCache.shared.memory(ck) { return CaseModels.squared(i) }
        guard let d = await CoverCache.shared.disk(ck) else { return nil }
        return CaseModels.squared(d)
    }

    private static var discCache: [String: SCNScene] = [:]
    /// A copy of a made case with a disc in it, named "Record" so the case view slides and spins it like a saved CD's.
    /// The cached case other screens show is left as it is.
    static func withDisc(_ s: SCNScene, key: String, art: URL?, face: UIImage?) -> SCNScene {
        // a case that has its disc already (every case the app makes now has one): as it is
        if s.rootNode.childNode(withName: "Record", recursively: true) != nil { return s }
        let key = key + "|" + (art.map { CoverCache.key($0) } ?? "") // a new cover makes a new disc
        if let c = discCache[key] { return c }
        let img: UIImage? = face
        let out = SCNScene(), root = s.rootNode.clone()
        let g = SCNCylinder(radius: 0.58, height: 0.012)
        // no cover yet (or none at all): a plain silver disc, so the disc still slides out and spins
        let face = SCNMaterial(); face.diffuse.contents = img ?? UIColor(white: 0.78, alpha: 1); face.lightingModel = .constant
        let edge = SCNMaterial(); edge.diffuse.contents = UIColor(white: 0.85, alpha: 1)
        g.materials = [edge, face, edge]
        let d = SCNNode(geometry: g); d.name = "Record"
        d.eulerAngles.x = .pi / 2 // its face toward the front
        d.position = SCNVector3(0.09, 0, 0)
        // the centre hole
        let hole = SCNNode(geometry: SCNCylinder(radius: 0.07, height: 0.014))
        hole.geometry?.firstMaterial?.diffuse.contents = UIColor(white: 0.06, alpha: 1)
        d.addChildNode(hole)
        root.addChildNode(d)
        out.rootNode.addChildNode(root)
        if discCache.count >= 6 { discCache.removeAll() }
        if img != nil || art == nil { discCache[key] = out } // a silver stand-in is not kept: the cover's disc replaces it
        return out
    }
}

/// Redraws the CD Player when what it shows changes (the song, play state, waveform, length and keys), never on the
/// clock. The values arrive before they are set; the page reads the player itself when it redraws.
private struct CDPlayerChanges: ViewModifier {
    @Binding var rev: Int
    func body(content: Content) -> some View {
        content
            .onReceive(Player.shared.$index) { _ in rev &+= 1 }
            .onReceive(Player.shared.$queue) { _ in rev &+= 1 }
            .onReceive(Player.shared.$playing) { _ in rev &+= 1 }
            .onReceive(Player.shared.$waiting) { _ in rev &+= 1 }
            .onReceive(Player.shared.$error) { _ in rev &+= 1 }
            .onReceive(Player.shared.$shuffle) { _ in rev &+= 1 }
            .onReceive(Player.shared.$repeatMode) { _ in rev &+= 1 }
            .onReceive(Player.shared.$peaks) { _ in rev &+= 1 }
            .onReceive(Player.shared.$duration) { _ in rev &+= 1 }
    }
}

/// The CD Player's clock: the only text that follows the player's ticks.
/// The plain waveform dial: it watches the player itself (the page does not), so a seek while paused moves it.
private struct CDDial: View {
    @ObservedObject private var p = Player.shared
    var body: some View {
        DialWave(peaks: p.peaks, time: { p.playing ? p.liveTime : p.time }, duration: p.duration, seek: { p.seek($0) }, playing: p.playing, place: p.time)
    }
}

private struct CDClock: View {
    var scrub: Double?
    @ObservedObject private var p = Player.shared
    @ObservedObject private var c = Player.shared.clock
    var body: some View {
        let now: Double = scrub ?? c.time
        LCD(text: clock(now) + " / " + clock(p.duration), size: 14)
    }
}

/// The waveform round the disc, redrawn every frame while it plays or is scrubbed.
private struct CDDiscWave: View {
    var bars: [Float]
    var scrub: Double?
    var centre: CGPoint
    var radius: CGFloat
    var ink: Color
    var accent: Color
    @ObservedObject private var p = Player.shared
    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: !p.playing && scrub == nil)) { _ in
            DiscWave(peaks: bars, played: played(), centre: centre, radius: radius, ink: ink, accent: accent)
        }
    }
    private func played() -> Double {
        guard p.duration > 0 else { return 0 }
        let now: Double = scrub ?? (p.playing ? p.liveTime : p.time)
        return now / p.duration
    }
}

/// A disc's cover in the All discs grid: the flat cover, as on a Library card.
private struct DiscCover: View {
    var col: Col?
    var owned: Owned?
    @EnvironmentObject private var lib: Library
    @State private var art: URL?
    var body: some View {
        Cover(url: art, key: col?.cover.map { "art:" + $0 })
            .aspectRatio(1, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 8))
            .artShadow(8)
            .task(id: col?.id ?? owned?.release) {
                if let c = col { art = await lib.coverURL(c) } else if let o = owned { art = lib.coverURL(o) }
            }
    }
}

/// The one-sided radial waveform: from the bottom of the disc, round its right side, up to the top (owner, Dec 9). Played part in the
/// theme's ink, the rest faint, the playhead and its knob in the accent.
struct DiscWave: View {
    static let a0 = -Double.pi / 2 + 0.12, a1 = Double.pi / 2 - 0.12
    /// Settings › CD Player › Waveform direction (owner, Dec 12): Down runs the song from the top to the bottom.
    static let downKey = "cdp.waveDown"
    static var down: Bool { UserDefaults.standard.bool(forKey: downKey) }
    /// Where a point `f` of the way through the song sits: Up, the start at the bottom (a1) and the end at the top (a0);
    /// Down, the other way.
    static func angle(_ f: Double) -> Double { down ? a0 + (a1 - a0) * f : a1 - (a1 - a0) * f }
    var peaks: [Float]
    var played: Double
    var centre: CGPoint
    var radius: CGFloat
    var ink: Color
    var accent: Color
    var body: some View {
        Canvas { ctx, _ in
            let n = peaks.count, gap: CGFloat = 4, maxLen: CGFloat = 30
            guard n > 1 else { return }
            var on = Path(), off = Path()
            for (i, v) in peaks.enumerated() {
                let f = Double(i) / Double(n - 1), a = Self.angle(f)
                let len = 3 + CGFloat(v) * maxLen
                let u = CGPoint(x: cos(a), y: sin(a))
                var b = Path()
                b.move(to: CGPoint(x: centre.x + u.x * (radius + gap), y: centre.y + u.y * (radius + gap)))
                b.addLine(to: CGPoint(x: centre.x + u.x * (radius + gap + len), y: centre.y + u.y * (radius + gap + len)))
                if f <= played { on.addPath(b) } else { off.addPath(b) }
            }
            let style = StrokeStyle(lineWidth: 2.6, lineCap: .round)
            ctx.stroke(off, with: .color(ink.opacity(0.28)), style: style)
            ctx.stroke(on, with: .color(ink), style: style)
            let a = Self.angle(min(1, max(0, played))), u = CGPoint(x: cos(a), y: sin(a))
            var head = Path()
            head.move(to: CGPoint(x: centre.x + u.x * (radius - 4), y: centre.y + u.y * (radius - 4)))
            head.addLine(to: CGPoint(x: centre.x + u.x * (radius + gap + maxLen + 6), y: centre.y + u.y * (radius + gap + maxLen + 6)))
            ctx.stroke(head, with: .color(accent), style: StrokeStyle(lineWidth: 3, lineCap: .round))
            let k = CGPoint(x: centre.x + u.x * (radius + gap + maxLen + 11), y: centre.y + u.y * (radius + gap + maxLen + 11))
            let knob = Path(ellipseIn: CGRect(x: k.x - 7, y: k.y - 7, width: 14, height: 14))
            ctx.fill(knob, with: .color(accent)); ctx.stroke(knob, with: .color(.white), lineWidth: 2)
        }
    }
    /// Where a finger turns the disc: the disc itself and the ring round its open side (they meet at the disc's edge).
    struct Grip: Shape {
        var centre: CGPoint
        var radius: CGFloat
        func path(in r: CGRect) -> Path {
            var p = Band(centre: centre, radius: radius, inner: radius).path(in: r)
            p.addEllipse(in: CGRect(x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2))
            return p
        }
    }
    /// Where a finger scrubs: the ring round the disc's open side, a little wider than the bars.
    struct Band: Shape {
        var centre: CGPoint
        var radius: CGFloat
        var inner: CGFloat? = nil
        func path(in _: CGRect) -> Path {
            var p = Path()
            let r0: CGFloat = inner ?? max(0, radius - 14), r1: CGFloat = radius + 60
            p.addArc(center: centre, radius: r1, startAngle: .radians(DiscWave.a0 - 0.1), endAngle: .radians(DiscWave.a1 + 0.1), clockwise: false)
            p.addArc(center: centre, radius: r0, startAngle: .radians(DiscWave.a1 + 0.1), endAngle: .radians(DiscWave.a0 - 0.1), clockwise: true)
            p.closeSubpath()
            return p
        }
    }
}

extension CDPlayerView {
    /// The song's peaks folded into the bars round the disc (the loudest in each stretch).
    static func bars(_ peaks: [Float], count: Int = 84) -> [Float] {
        guard !peaks.isEmpty else { return [] }
        let step = max(1, peaks.count / count)
        var out: [Float] = []
        var i = 0
        while i < peaks.count && out.count < count { out.append(peaks[i..<min(peaks.count, i + step)].max() ?? 0); i += step }
        let top = max(out.max() ?? 1, 0.001)
        return out.map { $0 / top }
    }
}
