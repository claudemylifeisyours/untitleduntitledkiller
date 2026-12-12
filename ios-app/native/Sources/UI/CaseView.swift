import SwiftUI
import SceneKit
import Combine

/// An album's cover as its real case when it has one (CaseModels), else the flat cover. The flat cover shows while the
/// model loads, so nothing is ever blank.
struct AlbumArt3D: View {
    /// Two close hues picked from the id (the same every time), top-left to bottom-right.
    static func placeholder(_ id: String) -> some View {
        let n = id.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xffff }
        let h = Double(n % 360) / 360
        return LinearGradient(colors: [Color(hue: h, saturation: 0.45, brightness: 1), Color(hue: (h + 0.06).truncatingRemainder(dividingBy: 1), saturation: 0.75, brightness: 0.95)],
                              startPoint: .topLeading, endPoint: .bottomTrailing)
    }
    /// A saved case that a card (or the player) does not use: a CD from an older export with no edge lines (the case
    /// made from the cover stands in).
    static func skipSaved(_ s: SCNScene, _ f: CaseModels.Fmt, still: Bool, ignoreFlat: Bool) -> Bool {
        return (still || ignoreFlat) && f == .cd && !hasLines(s.rootNode)
    }
    static func hasLines(_ n: SCNNode) -> Bool {
        var found = false
        n.enumerateHierarchy { x, stop in if x.geometry?.elements.contains(where: { $0.primitiveType == .line }) == true { found = true; stop.pointee = true } }
        return found
    }
    var ref: AlbumRef
    var fmt: CaseModels.Fmt = .cd
    var art: URL?
    var turning = false
    /// Shows the 3D/Flat switch in the corner once a real case is found (owner: never for a case the app would make).
    var showSwitch = false
    /// The Music Player shows the chosen CD or vinyl whatever the album page's 3D / Flat choice.
    var ignoreFlat = false
    /// The Library card: the case only hovers; it cannot be turned, flipped or spun (owner).
    var still = false
    @Environment(\.theme) private var t
    @ObservedObject private var prefs = CoverPrefs.shared
    @ObservedObject private var creator = CreatorStore.shared
    @State private var scene: SCNScene?
    /// Tapping the flat cover on the album page opens the cover sheet (every cover, the CD and the vinyl).
    @State private var coverSheet = false
    /// Only the disc or record shows (held on the case).
    @State private var soloed = false
    /// A Library card's size, and a redraw once its picture is kept (see CardSnaps).
    @State private var box: CGSize = .zero
    @State private var snapTick = 0
    /// A Library card follows the Library's setting (or, when its page says so, the page's choice); a page its own choice.
    private var mode: CoverPrefs.Mode {
        _ = prefs.tick
        // a project with no cover yet shows its art (its own soft gradient) until a cover is set; then it follows the
        // Library's setting. A pick on its page still shows there (owner, Dec 9)
        if !ignoreFlat, CoverPrefs.noCover(ref), still || prefs.session[ref.id] == nil { return .art }
        return still ? prefs.tile(ref.id) : prefs.shown(ref.id)
    }
    private var flat: Bool { mode == .art }
    /// The album page shows the CD or the vinyl chosen with the cover key (hold it); the Music Player its own choice.
    private var shownFmt: CaseModels.Fmt {
        _ = prefs.tick
        if ignoreFlat { return fmt }
        // Library cards: whatever the Library's ⋯ key sets (vinyl by default), never each card on its own (owner, Dec 7)
        return mode == .cd ? .cd : .vinyl
    }
    @ObservedObject private var records = RecordState.shared
    /// This card's album, as the player names what it plays.
    private var playKey: String? { switch ref { case .col(let id): "c:" + id; case .owned(let o): "r:" + o.release; case .folder: nil } }
    /// While something plays, every other card's record slides into its sleeve; the album playing keeps its record out.
    /// Cards: while something plays, every other card's record slides into its sleeve; the album playing keeps its record out.
    /// The album page (owner, Dec 7): the record rests inside its sleeve and pops out, the whole case re-centring, only
    /// while a song from this album plays; on pause it goes back in.
    /// A CD case simply turns while a song from its album plays, on its page and on its Library card (owner, Dec 7).
    private var spinning: Bool {
        if ignoreFlat { return turning }
        // (owner, Dec 7) a CD case no longer turns while its album plays: its disc comes out and spins, as a record does
        return turning && !still
    }
    private var recordIn: Bool {
        if still { return records.playing != nil && records.playing != playKey }
        if ignoreFlat { return false }
        return records.playing != playKey
    }
    init(ref: AlbumRef, fmt: CaseModels.Fmt = .cd, art: URL?, turning: Bool = false, showSwitch: Bool = false, ignoreFlat: Bool = false, still: Bool = false) {
        self.still = still
        self.ref = ref; self.fmt = fmt; self.art = art; self.turning = turning; self.showSwitch = showSwitch; self.ignoreFlat = ignoreFlat
        // a case already in memory shows from the first frame: no flat cover, no fade (owner)
        // the same choice the view will show (the Library's setting or the page's own), and the case made from the cover
        // when there is no saved one, so opening a page shows the vinyl its card already had (owner: the art flashed first)
        let m = still ? CoverPrefs.shared.tile(ref.id) : CoverPrefs.shared.shown(ref.id)
        let f: CaseModels.Fmt = ignoreFlat ? fmt : (m == .cd ? .cd : .vinyl)
        let c = CaseModels.shared
        _scene = State(initialValue: c.cached(ref, f).flatMap { Self.skipSaved($0, f, still: still, ignoreFlat: ignoreFlat) ? nil : $0 } ?? c.madeCached(ref, f, art: art) ?? (f == .vinyl && !still ? c.cached(ref, .cd) : nil))
    }
    /// The same name the Library card keeps the cover under, so a cover seen there shows here at once (owner: opening a
    /// project loaded its cover again)
    /// A Creator design saved since: the case is drawn again from it.
    private var creatorStamp: String { if case .col(let id) = ref { return "|" + String(creator.stamp[id] ?? 0) }; return "" }
    /// What the case is loaded for: a change loads it again (split out of `body`: one expression was too slow for the type checker).
    private var loadKey: String {
        let a: String = art?.absoluteString ?? ""
        let f: String = flat && !ignoreFlat ? "|flat" : ""
        return ref.id + shownFmt.rawValue + prefs.global.rawValue + a + creatorStamp + f
    }
    private var coverKey: String? { if case .col(let id) = ref, let c = Library.shared.col(id)?.cover { return "art:" + c }; return nil }
    /// The kept picture of this card as it stands (its case, its record in or out, its size), if there is one.
    private func cardPicture(_ s: SCNScene) -> UIImage? {
        _ = snapTick
        guard still, !soloed, records.playing != playKey || playKey == nil else { return nil }
        if box.width < 1 { return nil }
        return CardSnaps.get(snapKey(s), s)
    }
    private func snapKey(_ s: SCNScene) -> String {
        let id: String = String(UInt(bitPattern: ObjectIdentifier(s).hashValue))
        return ref.id + "|" + id + "|" + (recordIn ? "in" : "out") + "|" + String(Int(box.width)) + "x" + String(Int(box.height))
    }
    private func snapHandler(_ s: SCNScene) -> ((UIImage) -> Void)? {
        guard still else { return nil }
        return { img in keepPicture(img, s) }
    }
    private func keepPicture(_ img: UIImage, _ s: SCNScene) {
        guard box.width > 1 else { return }
        CardSnaps.put(img, snapKey(s), s)
        snapTick += 1
    }
    var body: some View {
        ZStack {
            if let scene, ignoreFlat || !flat, let pic = cardPicture(scene) {
                // a Library card already drawn once: its picture, not a live 3D view (owner, Dec 9: frame drops on
                // switching shelves and opening projects). The card whose album plays stays live, so its disc spins.
                Image(uiImage: pic).resizable()
                    .shadow(color: t.dark ? Color.white.opacity(0.22) : .clear, radius: 1.2)
            }
            else if scene != nil, still, !flat, box.width < 1 {
                Color.clear // a card's size comes first: no live 3D view is set up only to be swapped for its picture
            }
            else if let scene, ignoreFlat || !flat { CaseView(scene: scene, turning: spinning, still: still, recordIn: recordIn, recordSpin: playKey != nil && records.playing == playKey, solo: soloed, onSolo: { on in withAnimation(.snappy) { soloed = on } },
                                                              onSnap: snapHandler(scene))
                // dark mode: a faint light rim so a dark sleeve still stands off the black page (owner: "can't see on dark
                // mode for darker covers"); the record itself is 20 % off black
                .shadow(color: t.dark ? Color.white.opacity(0.22) : .clear, radius: 1.2)
                .transition(.opacity) }
            else {
                let flatCover = Group {
                    // a project with no cover yet: a soft gradient of its own, as in the reference (owner, Dec 8)
                    // a cover with no link yet (offline) still shows from the phone under its key (owner, Dec 8)
                    if art == nil, coverKey == nil, case .col = ref { Self.placeholder(ref.id) } else { Cover(url: art, key: coverKey) }
                }.aspectRatio(1, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(t.line))
                    .artShadow(10)
                // the album page: pushing the cover opens the Cover window (owner), with a little give under the finger
                if showSwitch {
                    Button { coverSheet = true } label: { flatCover }.buttonStyle(CoverPress())
                        .accessibilityLabel("Cover").accessibilityHint("Opens the Cover window")
                } else { flatCover }
            }
        }
        .background { if still { GeometryReader { g in Color.clear.onAppear { box = g.size }.onChange(of: g.size) { _, n in box = n } } } }
        .animation(.easeOut(duration: 0.35), value: scene != nil && (ignoreFlat || !flat))
        .sheet(isPresented: $coverSheet) { CoverSheet(ref: ref).compassSheet() }
        .onReceive(NotificationCenter.default.publisher(for: DemoMode.openCovers)) { n in if showSwitch, let id = n.object as? String, ref.id.hasSuffix(id) { coverSheet = true } } // screenshots only
        .task(id: loadKey) {
            // Flat cover: no case is shown, so none is fetched, parsed or built (owner, Dec 10: opening an album lagged
            // with flat covers too; the page loaded and built the CD or vinyl it never showed)
            if flat && !ignoreFlat { return }
            let saved = CaseModels.shared.cached(ref, shownFmt).flatMap { Self.skipSaved($0, shownFmt, still: still, ignoreFlat: ignoreFlat) ? nil : $0 }
            if let c = saved ?? CaseModels.shared.madeCached(ref, shownFmt, art: art) { if scene !== c { scene = c }; return }
            scene = nil
            // an album page: a case not in memory is built once the page has slid in, so building it never takes frames
            // from the slide (it shows the flat cover meanwhile, as while it loads)
            if !still && !ignoreFlat {
                try? await Task.sleep(for: .milliseconds(450))
                if Task.isCancelled { return }
            }
            // a card whose saved case isn't on the phone yet shows the one made from its cover meanwhile, so it follows the
            // Library's setting at once instead of sitting flat on a weak signal (owner, Dec 8: "global settings broken")
            if still, CaseModels.keptFile(ref, shownFmt) == nil, let m = await CaseModels.shared.made(ref, shownFmt, art: art) { scene = m }
            var sc = await CaseModels.shared.scene(ref, shownFmt)
            // a Library card's vinyl: the saved one, or one made from the cover art (owner: no CD in its place; cards show
            // only the front, so a made sleeve is all a card needs)
            if still && shownFmt == .vinyl {
                if sc == nil { sc = await CaseModels.shared.made(ref, .vinyl, art: art) }
                scene = sc; return
            }
            // a Library card's CD from an older export (no edge lines): its clear lid takes the frame with it and leaves a grey
            // strip (owner, Dec 7: KGB DIVA); the card shows only the front, so the case made from the cover stands in.
            // The Music Player too (owner, Dec 8: BBY LEO's cover glitched in the island).
            if still || ignoreFlat, shownFmt == .cd, let c = sc, !Self.hasLines(c.rootNode) { sc = nil }
            // no saved vinyl: one made from the cover, its back the CD's back cover (owner, Dec 7: pushed digital albums
            // with no vinyl showed no vinyl on the page or in the island)
            if sc == nil { sc = await CaseModels.shared.made(ref, shownFmt, art: art) } // never authored: made, CD or vinyl
            scene = sc
        }
    }
}

/// How covers show: each item's own choice (its ⋯ menu or its page's cover key), or one choice for every item (the
/// Library's ⋯ key). Cards observe it so a change shows at once.
@MainActor final class CoverPrefs: ObservableObject {
    static let shared = CoverPrefs()
    /// Once: pages drop the cover choices left over from earlier builds (the old card menu and cover key), so every page
    /// starts on the Library's setting (owner: Movie (Deluxe) stayed 3D with the Library set to cover art).
    private init() {
        let d = UserDefaults.standard
        // Dec 9: per-item choices are no longer saved at all; drop what earlier builds kept
        if !d.bool(forKey: "cover.reset.dec9") {
            let old = ["cover.own.", "cover.tile.", "cover.3d.", "cover.vinyl."]
            for k in d.dictionaryRepresentation().keys where old.contains(where: { k.hasPrefix($0) }) { d.removeObject(forKey: k) }
            d.set(true, forKey: "cover.reset.dec9")
        }
    }
    enum Mode: String, CaseIterable { case own = "Each item's own", art = "Art", cd = "CD", vinyl = "Vinyl" }
    /// The choices the Library's ⋯ key offers (owner, Dec 7: vinyl by default; CD or flat covers).
    static let choices: [Mode] = [.vinyl, .cd, .art]
    @Published var global: Mode = { let m = Mode(rawValue: UserDefaults.standard.string(forKey: "lib.covers") ?? "") ?? .art; return m == .own ? .art : m }() { // Art by default (owner, Dec 10)
        didSet {
            let d = UserDefaults.standard
            d.set(global.rawValue, forKey: "lib.covers")
            // the Library's switch is global (owner, Dec 7): every page drops what it showed this session and follows it
            session = [:]
            tick += 1
        }
    }
    /// The choices made on pages this session.
    @Published private(set) var session: [String: Mode] = [:]
    static func name(_ m: Mode) -> String { m == .art ? "Flat cover" : m.rawValue }
    /// A project with no cover set yet.
    static func noCover(_ ref: AlbumRef) -> Bool {
        guard case .col(let id) = ref, let c = Library.shared.col(id) else { return false }
        return c.cover == nil && c.covers.isEmpty
    }
    /// A choice made on a page (the Cover window or its ⋯ Cover row): shown until the app closes, never saved, so every
    /// item follows the Library's setting and none is left different from the rest (owner, Dec 9).
    func pick(_ id: String, _ m: Mode) { session[id] = m; tick += 1 }
    /// A project's main version changed: every card and page shows it again.
    func mainChanged() { tick += 1 }
    @Published private(set) var tick = 0
    /// What the item's page shows: the choice made on it this session, else the Library's setting.
    func shown(_ id: String) -> Mode { session[id] ?? withMain(id) }
    /// What the item's Library card shows: the Library's setting (its main version when that is CD or Vinyl).
    func tile(_ id: String) -> Mode { withMain(id) }
    /// A project's main version (owner, Dec 12: a CD or vinyl made as the main one shows as the main everywhere): when the
    /// Library shows cases, a project with a main shows that one; Flat cover stays flat.
    private func withMain(_ id: String) -> Mode {
        guard global == .cd || global == .vinyl, id.hasPrefix("c:"), let m = CreatorStore.shared.main(String(id.dropFirst(2))) else { return global }
        return m == "vinyl" ? .vinyl : .cd
    }
}

/// The desktop's cover shadow (--art-sh): tucked under the cover, so it shows only as a soft dark pool below it, never as
/// a grey haze around it (owner: "drop shadow ugly"). Two layers, as there; bluish and lighter in light mode.
struct ArtShadow: ViewModifier {
    var radius: CGFloat = 10
    @Environment(\.colorScheme) private var scheme
    func body(content: Content) -> some View {
        let dark = scheme == .dark, c = dark ? Color.black : Color(red: 20 / 255, green: 30 / 255, blue: 50 / 255)
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        content.background {
            ZStack {
                // 0 30px 46px -20px (dark) / 0 28px 44px -22px (light)
                shape.fill(c.opacity(dark ? 0.62 : 0.45)).padding(dark ? 20 : 22).offset(y: dark ? 30 : 28).blur(radius: dark ? 23 : 22)
                // 0 10px 18px -10px / 0 8px 16px -10px
                shape.fill(c.opacity(dark ? 0.45 : 0.3)).padding(10).offset(y: dark ? 10 : 8).blur(radius: dark ? 9 : 8)
            }
        }
    }
}
extension View { func artShadow(_ radius: CGFloat = 10) -> some View { modifier(ArtShadow(radius: radius)) } }

/// A cover that is a key: it gives a little under the finger and springs back.
struct CoverPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(configuration.isPressed ? .spring(duration: 0.15) : .spring(duration: 0.35, bounce: 0.45), value: configuration.isPressed)
            .onChange(of: configuration.isPressed) { _, down in if down { Haptic.tap() } }
    }
}

/// The real case in 3D, centred and floating, as on the desktop and the TV: it hovers, sways a little, turns slowly while
/// its music plays, and follows a drag (then settles back).
/// Phone quality: 2× antialiasing, no shadows, and nothing drawn while it is off screen. 60 frames a second at rest and
/// the screen's full rate (120 on ProMotion) while a finger turns or flips it (owner: not fluid at 30).
private extension SCNNode {
    func hasAncestor(_ a: SCNNode) -> Bool { var p = parent; while let x = p { if x === a { return true }; p = x.parent }; return false }
}

struct CaseView: UIViewRepresentable {
    var scene: SCNScene
    var turning = false
    /// No touches at all: it only hovers (the Library card), and a tap goes to the card.
    var still = false
    /// The record is in its sleeve (a Library card while another album plays).
    var recordIn = false
    /// The record turns (its album is playing).
    var recordSpin = false
    /// Only the disc or record shows, until turned off again (the cover key held, or the case held; owner, Dec 8).
    var solo = false
    /// A hold on the case or the record turned the record-alone view on or off.
    var onSolo: ((Bool) -> Void)? = nil
    /// The CD Player: where the disc is on screen (its middle and its radius, in points), or nil while it is in its case,
    /// so the waveform drawn over the view follows the disc as it slides out (owner, Dec 8).
    var onDisc: (((CGPoint, CGFloat)?) -> Void)? = nil
    /// The CD Player: true while the case (or the disc alone) shows its back.
    var onBack: ((Bool) -> Void)? = nil
    /// The CD Player: how far a finger has turned the disc (radians, forward is clockwise on screen), or nil when no
    /// finger is on it. While turned, the disc follows the finger exactly, as the waveform's needle does (owner, Dec 9).
    var turnAngle: Double? = nil
    /// A Library card: a picture of it once drawn and settled, so the card can show that in place of a live 3D view.
    var onSnap: ((UIImage) -> Void)? = nil
    /// The Creator: turned any way with a finger, anywhere on it, and left where it is let go (owner, Dec 12: "no way to
    /// turn them in 3d freely").
    var free = false
    /// The Creator's part view (desktop cdIsoSet): the print sheet's key ("front", "tray", "spineL", "vLabelB", …) shown
    /// alone, turned to face you, in the middle and framed; nil shows the whole model.
    var iso: String? = nil
    /// The Creator: the CD case's lid open (desktop Open case).
    var lidOpen = false
    /// The Creator: changes when Reset view is pressed (the whole model, front on).
    var reset = 0

    func makeUIView(context: Context) -> SCNView {
        let v = SizedSCNView(frame: .zero)
        let c = context.coordinator
        c.free = free
        v.onLayout = { [weak c] size in c?.fit(size); c?.snapSoon() }
        c.view = v
        v.backgroundColor = .clear
        v.antialiasingMode = .multisampling2X
        // ProMotion: the screen's full rate (up to 120) on pages and in the player, where the case always hovers; Library
        // cards, many at once, stay at 60 (owner, Dec 8: "bring back pro mo")
        v.preferredFramesPerSecond = still ? 60 : 120
        v.autoenablesDefaultLighting = false
        v.isJitteringEnabled = false
        v.allowsCameraControl = false
        v.scene = context.coordinator.stage(scene)
        v.pointOfView = context.coordinator.camera
        // a Library card draws only when something changes or an action runs (no hover there), so idle cards cost nothing
        v.isPlaying = !still
        if let onDisc { c.onDisc = onDisc; c.onBack = onBack; v.delegate = c }
        if still { v.isUserInteractionEnabled = false; return v }
        let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.pan(_:)))
        pan.delegate = context.coordinator // inside a scrolling page, up and down stays the scroll (owner: "scrolling still broken")
        v.addGestureRecognizer(pan)
        // tap: flip it over, front to back and back to front; tap again and again and it spins (the desktop's case)
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap(_:)))
        v.addGestureRecognizer(tap)
        // hold: the disc or record alone, centred (owner, Dec 7), with a click
        let hold = UILongPressGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.hold(_:)))
        hold.minimumPressDuration = 0.3
        v.addGestureRecognizer(hold)
        return v
    }

    func updateUIView(_ v: SCNView, context: Context) {
        if context.coordinator.source !== scene {
            // another album (owner, Dec 12: the CD Player still crashed on a switch while playing): stage() moves the turning
            // and hovering nodes into the new scene, so the old scene leaves the view first and the swap is done under
            // SceneKit's lock, never while the render thread is drawing or measuring the old one
            SCNTransaction.lock()
            v.scene = nil
            v.scene = context.coordinator.stage(scene); v.pointOfView = context.coordinator.camera
            SCNTransaction.unlock()
        }
        context.coordinator.free = free
        context.coordinator.fit(v.bounds.size)
        context.coordinator.record(in: recordIn, animated: true)
        context.coordinator.lid(open: lidOpen)
        context.coordinator.resetView(reset)
        context.coordinator.pin(solo) // before isolate: the disc alone ends first, then a part shows alone
        context.coordinator.isolate(iso) // before turn(): leaving a part view with Auto-rotate on, the turn starts after it
        context.coordinator.turn(turning)
        context.coordinator.turnDisc(turnAngle)
        context.coordinator.spinRecord(recordSpin && !recordIn)
        context.coordinator.onSolo = onSolo
        if onDisc != nil { context.coordinator.onDisc = onDisc; context.coordinator.onBack = onBack }
        context.coordinator.onSnap = onSnap
        context.coordinator.snapSoon()
    }

    static func dismantleUIView(_ v: SCNView, coordinator: Coordinator) { v.isPlaying = false; v.scene = nil }

    // no clear plastic over the cover anywhere: cards, pages and the player (owner, Dec 7)
    func makeCoordinator() -> Coordinator { let c = Coordinator(); c.clearFront = true; c.recIn = recordIn; c.tile = still; return c }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate, SCNSceneRendererDelegate {
        /// What SceneKit's render thread reads each frame (the disc, the model, the callback) is set on the main thread
        /// when the song changes: read and written under this lock, or a switch to another album crashed the app (owner, Dec 9).
        private let gate = NSLock()
        private var _onDisc: (((CGPoint, CGFloat)?) -> Void)?
        var onDisc: (((CGPoint, CGFloat)?) -> Void)? {
            get { gate.lock(); defer { gate.unlock() }; return _onDisc }
            set { gate.lock(); _onDisc = newValue; gate.unlock() }
        }
        private var lastDisc: (CGPoint, CGFloat)?
        private var _onBack: ((Bool) -> Void)?
        var onBack: ((Bool) -> Void)? {
            get { gate.lock(); defer { gate.unlock() }; return _onBack }
            set { gate.lock(); _onBack = newValue; gate.unlock() }
        }
        private var lastBack = false
        /// Each frame, after the slides and spins: the disc's middle and rim, projected onto the view.
        func renderer(_ r: SCNSceneRenderer, didApplyAnimationsAtTime _: TimeInterval) {
            guard let cb = onDisc else { return }
            // its back towards the camera (flipped or turned over): the CD Player's waveform and turning are off (owner, Dec 10)
            let facing: SCNVector3 = spin.presentation.convertVector(SCNVector3(0, 0, 1), to: nil)
            let back: Bool = facing.z < 0
            if back != lastBack, let ob = onBack { lastBack = back; DispatchQueue.main.async { ob(back) } }
            var now: (CGPoint, CGFloat)?
            // only a disc in the scene being drawn: mid-swap the render thread can still hold the last album's frame
            if let rec = recNode, let root = r.scene?.rootNode, rec.hasAncestor(root) {
                let p = rec.presentation
                if !p.isHidden && p.opacity > 0.05 {
                    let (lo, hi) = rec.boundingBox
                    let c = SCNVector3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2)
                    // the rim along an axis in the disc's face (not its thin side)
                    let a = model.map { rec.convertVector(SCNVector3(0, 0, 1), from: $0) } ?? recAxis // facing the camera, in the disc's own terms
                    let rim = abs(a.x) >= abs(a.y) && abs(a.x) >= abs(a.z) ? SCNVector3(c.x, hi.y, c.z) : SCNVector3(hi.x, c.y, c.z)
                    let pc = r.projectPoint(p.convertPosition(c, to: nil)), pr = r.projectPoint(p.convertPosition(rim, to: nil))
                    let rad = CGFloat(hypot(pr.x - pc.x, pr.y - pc.y))
                    // whole points: the hover's tiny moves do not redraw the page
                    if rad > 4 { now = (CGPoint(x: CGFloat(pc.x).rounded(), y: CGFloat(pc.y).rounded()), rad.rounded()) }
                }
            }
            let moved: Bool
            switch (now, lastDisc) {
            case (nil, nil): moved = false
            case let (a?, b?):
                // typed step by step: one long sum timed out the compiler
                let dx: CGFloat = abs(a.0.x - b.0.x), dy: CGFloat = abs(a.0.y - b.0.y), dr: CGFloat = abs(a.1 - b.1)
                // 1 point: the waveform ring follows the hovering disc smoothly (the page no longer redraws on the clock)
                moved = dx + dy + dr >= 1
            default: moved = true
            }
            guard moved else { return }
            lastDisc = now
            DispatchQueue.main.async { cb(now) }
        }
        /// The case only turns on a sideways swipe on its upper half, everywhere.
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let p = g as? UIPanGestureRecognizer else { return true }
            if free { return true }
            // (owner, Dec 7) 3D never gets in the way: an up or down swipe always goes to the page or the card (closing the
            // Music Player), and nothing that starts on the lower half of the case turns it
            if let v = p.view, p.location(in: v).y > v.bounds.height * 0.5 { return false }
            let s = p.velocity(in: p.view)
            return abs(s.x) > abs(s.y) * 1.2
        }
        let camera = SCNNode()
        private var _model: SCNNode?
        var model: SCNNode? {
            get { gate.lock(); defer { gate.unlock() }; return _model }
            set { gate.lock(); _model = newValue; gate.unlock() }
        }
        var source: SCNScene?
        weak var view: SCNView?
        var onSnap: ((UIImage) -> Void)?
        private var snapAsked = ""
        /// Once the card has settled (its record slid in or out), a picture of it for CardSnaps. Asked again only when
        /// the case, the record's place or the size changes.
        func snapSoon() {
            guard onSnap != nil, let v = view, let s = source, v.bounds.width > 1, v.bounds.height > 1 else { return }
            let key: String = String(UInt(bitPattern: ObjectIdentifier(s).hashValue)) + (recIn ? "in" : "out") + "\(v.bounds.size)"
            guard key != snapAsked else { return }
            snapAsked = key
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self, weak v] in
                guard let self, let v, self.snapAsked == key, v.window != nil, let cb = self.onSnap else { return }
                // never in the background (the picture would come out empty); a failed picture is asked for again later
                guard UIApplication.shared.applicationState == .active else { self.snapAsked = ""; return }
                let img: UIImage = v.snapshot()
                // only a real picture with the clear around the case: else the card stays a live 3D view
                if CardSnaps.usable(img) { cb(img) } else { self.snapAsked = "" }
            }
        }
        /// The Library card: the front lid's clear plastic is left out, so nothing lies over the cover; the back and the
        /// tray stay as they are (owner, Dec 7: "front clear, but back tray normal ... nothing obstructing from showing the
        /// cover"). The lid's printed cover and its edge lines stay. The album page and the player keep the whole case.
        var clearFront = false
        /// A Library card: a vinyl keeps its full size there (owner, Dec 7: "why are they so small now").
        var tile = false
        /// The record slides into its sleeve and the sleeve moves to the middle (Library cards, owner): the parts that
        /// move, where each sits out and in, and where the whole model sits out and in.
        var recIn = false
        private var slides: [(node: SCNNode, out: SCNVector3, inside: SCNVector3)] = []
        private var centreOut = SCNVector3Zero, centreIn = SCNVector3Zero

        /// Finds the record (and the inner sleeve) of a vinyl and works out where they sit inside the jacket.
        private func findRecord(_ m: SCNNode) {
            slides = []; fullOut = []; geo = nil; fitted = .zero; recNode = nil; others = []; soloing = false; pinned = false; centreOut = m.position; centreIn = m.position; outScale = 1; spin.scale = SCNVector3(1, 1, 1)
            // by name ("Record", "Jacket"), or in an older export by its prints: the label's part and the front's part
            // (owner: a saved vinyl kept its record out and over the cover)
            let named: (String) -> SCNNode? = { n in
                m.childNode(withName: n, recursively: true) ?? m.childNodes(passingTest: { x, _ in x.name?.caseInsensitiveCompare(n) == .orderedSame }).first
            }
            // exports from before Nov 29 have no names: the record is the part with the most points (a round disc), the
            // jacket the widest of the others (Cosmo)
            var parts = m.childNodes
            while parts.count == 1, let only = parts.first { parts = only.childNodes }
            let points: (SCNNode) -> Int = { n in
                var c = 0
                n.enumerateHierarchy { x, _ in c += x.geometry?.sources(for: .vertex).first?.vectorCount ?? 0 }
                return c
            }
            let width: (SCNNode) -> Float = { n in let (lo, hi) = n.boundingBox; return (hi.x - lo.x) * (hi.y - lo.y) }
            // a round disc has many points; a case made from the cover has only boxes and planes (24 and 4 points) and
            // no disc, and its tray was taken for the record: hidden and slid, it left half a cover on the card
            // (owner, Dec 8: "it's CD that's doing the glitch")
            let guessRec = parts.count >= 2 ? parts.max { points($0) < points($1) }.flatMap { points($0) > 64 ? $0 : nil } : nil
            guard let rec = named("Record") ?? named("Side A")?.parent ?? guessRec else { return }
            // the jacket is guessed from the parts other than the record found (a named record that was not the part with
            // the most points left the jacket guess on the record itself, so no pose was set and the record stayed in front)
            // never the inner sleeve: it is as wide as the jacket, and taken for it, the sleeve showed in front (owner, Dec 7:
            // the dark knight)
            // an unnamed export: the jacket is a box with a spine, the sleeve thin paper of nearly the same size, so the
            // jacket is the part with the most room in it (by width alone the sleeve could win)
            let bulk: (SCNNode) -> Float = { n in let (lo, hi) = n.boundingBox; return (hi.x - lo.x) * (hi.y - lo.y) * max(hi.z - lo.z, 0.0001) }
            let sleeveNamed: (SCNNode) -> Bool = { n in let l = (n.name ?? "").lowercased(); return l.contains("sleeve") || l.contains("inner") }
            let guessJacket = parts.filter { $0 !== rec && !$0.hasAncestor(rec) && !rec.hasAncestor($0) && !sleeveNamed($0) }.max { bulk($0) < bulk($1) }
            guard let jacket = named("Jacket") ?? named("Front")?.parent ?? guessJacket, rec !== jacket, rec !== m, jacket !== m else { return }
            // every vinyl gets the same pose (owner: a saved vinyl showed its record in front of the cover, on the left):
            // out, the record sits behind the jacket and 40 % out to the right; in, it sits behind the jacket's middle
            let box: (SCNNode) -> (lo: SCNVector3, hi: SCNVector3) = { n in
                let (lo, hi) = n.boundingBox
                let a = n.convertPosition(lo, to: m), b = n.convertPosition(hi, to: m)
                return (SCNVector3(min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)), SCNVector3(max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
            }
            // the record turns about its own middle
            do {
                let (lo, hi) = rec.boundingBox
                let c = SCNVector3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2)
                if let p = rec.parent { let at = rec.convertPosition(c, to: p); rec.pivot = SCNMatrix4Mult(SCNMatrix4MakeTranslation(c.x, c.y, c.z), rec.pivot); rec.position = at }
            }
            let jb = box(jacket), rb = box(rec)
            let jw = jb.hi.x - jb.lo.x, rw = rb.hi.x - rb.lo.x, rd = rb.hi.z - rb.lo.z
            let jx = (jb.lo.x + jb.hi.x) / 2, jy = (jb.lo.y + jb.hi.y) / 2
            // the record sits inside the jacket, between its front and back, flattened to fit (owner, Dec 7: flipped over
            // while it played, a record kept behind the jacket lay over the back cover and on the left)
            let jd = jb.hi.z - jb.lo.z, midZ = (jb.lo.z + jb.hi.z) / 2
            if rd > jd * 0.4, rd > 0 {
                let f = max(jd * 0.4, 0.00001) / rd, a = rec.convertVector(SCNVector3(0, 0, 1), from: m)
                if abs(a.x) >= abs(a.y) && abs(a.x) >= abs(a.z) { rec.scale.x *= f } else if abs(a.y) >= abs(a.z) { rec.scale.y *= f } else { rec.scale.z *= f }
            }
            let backZ = midZ
            let outX = jx + jw * 0.4
            // the inner sleeve stays in the jacket (owner, Dec 7: the paper sleeve came out over the record): only the
            // record slides
            // any part named like a sleeve (also inside the record's own group, which used to carry it out with the
            // record), or a square printed part inside the record's group, stays in the jacket
            let isSleeve: (SCNNode) -> Bool = { n in (n.name ?? "").lowercased().contains("sleeve") || (n.name ?? "").lowercased().contains("inner") }
            let sleeve = m.childNodes(passingTest: { n, _ in isSleeve(n) }).first
            if let sl = sleeve, sl.parent != nil, sl.hasAncestor(rec) {
                let w = sl.worldTransform; sl.removeFromParentNode(); jacket.addChildNode(sl); sl.setWorldTransform(w)
            }
            // a record group whose largest part is square (a printed inner sleeve with the record behind it): only the
            // round part slides; the square one goes into the jacket
            if sleeve == nil, rec.childNodes.count >= 2 {
                for k in rec.childNodes {
                    let (lo, hi) = k.boundingBox
                    let w = hi.x - lo.x, h = hi.y - lo.y
                    let pts = k.geometry?.sources(for: .vertex).first?.vectorCount ?? 0
                    // no inner sleeve on the phone (owner, Dec 8): an unnamed one is dropped, never kept in the jacket
                    if w > 0, abs(w - h) / w < 0.05, pts > 0, pts <= 64 { k.removeFromParentNode() }
                }
            }
            for n in [rec, sleeve].compactMap({ $0 }) {
                guard let parent = n.parent else { continue }
                let b = box(n), c = SCNVector3((b.lo.x + b.hi.x) / 2, (b.lo.y + b.hi.y) / 2, (b.lo.z + b.hi.z) / 2)
                let toOut = parent.convertVector(SCNVector3(outX - c.x, jy - c.y, backZ - c.z), from: m)
                // in, the inner sleeve sits inside the jacket, between its front and back; behind it, its print covered the
                // jacket's back cover while the record was out (owner, Dec 7: Power Of The Dollar)
                let inZ = n === sleeve ? midZ + jd * 0.3 : backZ
                let toIn = parent.convertVector(SCNVector3(jx - c.x, jy - c.y, inZ - c.z), from: m)
                let p = n.position
                let out = SCNVector3(p.x + toOut.x, p.y + toOut.y, p.z + toOut.z), inside = SCNVector3(p.x + toIn.x, p.y + toIn.y, p.z + toIn.z)
                if n === sleeve { slides.append((n, inside, inside)); fullOut.append(inside); n.position = inside; continue }
                slides.append((n, out, inside)); fullOut.append(out); n.position = out
                if n === rec { recCentre = inside }
            }
            // a hold shows the record alone: everything beside it on the way up to the model fades
            var a = rec
            while let p = a.parent, a !== m { others += p.childNodes.filter { $0 !== a }; a = p }
            recNode = rec; recAxis = rec.parent?.convertVector(SCNVector3(0, 0, 1), from: m) ?? SCNVector3(0, 0, 1)
            // the whole vinyl is centred: with the record out, from the jacket's left edge to the record's right edge;
            // with it in, on the jacket
            let piv = SCNVector3(m.pivot.m41, m.pivot.m42, m.pivot.m43), sc = m.scale.x
            let outMid = (jb.lo.x + max(jb.hi.x, outX + rw / 2)) / 2
            geo = (lo: jb.lo.x, hi: jb.hi.x, jx: jx, d: outX - jx, jw: jw, rw: rw, piv: piv.x, sc: sc, x0: m.position.x)
            centreOut = SCNVector3(m.position.x - (outMid - piv.x) * sc, m.position.y, m.position.z)
            centreIn = SCNVector3(m.position.x - (jx - piv.x) * sc, m.position.y, m.position.z)
            m.position = centreOut
            // out, the case and its record are wider: smaller, so both stay inside the frame (owner, Dec 7: it clipped)
            let span = max(jb.hi.x, outX + rw / 2) - jb.lo.x, jh = jb.hi.y - jb.lo.y
            // CD cases only: a vinyl keeps its size, the jacket moving left as the record slides out (owner, Dec 7, twice)
            outScale = m.childNode(withName: "Lid", recursively: true) == nil ? 1 : min(1, 0.94 * max(jw, jh) / max(span, 0.001))
            spin.scale = SCNVector3(outScale, outScale, outScale)
        }
        private var outScale: Float = 1
        /// The record's full slide (40 % of the jacket) and what is needed to shorten it.
        private var fullOut: [SCNVector3] = []
        private var geo: (lo: Float, hi: Float, jx: Float, d: Float, jw: Float, rw: Float, piv: Float, sc: Float, x0: Float)?
        private var fitted: CGSize = .zero
        /// The record comes out only as far as the view shows it whole, jacket and record at full size (owner, Dec 7:
        /// "the vinyl should come out as much as it can before the sleeve crops").
        var free = false
        func fit(_ size: CGSize) {
            // a view taller than wide: the camera steps back so the case's long side fits across too (owner, Dec 12: cropped)
            if size.width > 1, size.height > 1 {
                if isoKey == nil { let z = baseZ(size); if camera.position.z != z { camera.position.z = z } }
                else if size != isoSize { isoSize = size; frameIso(animated: false) }
            }
            guard size.width > 1, size.height > 1, size != fitted, let g = geo, let m = model, g.d > 0, fullOut.count == slides.count else { return }
            fitted = size
            // the camera's field of view (28°) is vertical, at 4.15 units: what shows across, in the model's own units
            let visW = 2 * 4.15 * Float(tan(14 * Double.pi / 180)) * Float(size.width / size.height)
            let dMax = visW * 0.96 / max(g.sc * outScale, 0.0001) - g.jw / 2 - g.rw / 2
            let k = max(0, min(1, dMax / g.d))
            for i in slides.indices {
                let a = slides[i].inside, b = fullOut[i]
                slides[i].out = SCNVector3(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
            }
            let outMid = (g.lo + max(g.hi, g.jx + g.d * k + g.rw / 2)) / 2
            centreOut = SCNVector3(g.x0 - (outMid - g.piv) * g.sc, centreOut.y, centreOut.z)
            if !recIn && !soloing { for sl in slides { sl.node.removeAction(forKey: "slide"); sl.node.position = sl.out }; m.removeAction(forKey: "slide"); m.position = centreOut }
        }
        private var _recNode: SCNNode?
        private var recNode: SCNNode? {
            get { gate.lock(); defer { gate.unlock() }; return _recNode }
            set { gate.lock(); _recNode = newValue; gate.unlock() }
        }
        /// Hold a CD or vinyl: only its disc or record shows, centred where the case is, and stays; hold it again and the case comes back
        /// (owner, Dec 7 and 8). Not on Library cards: holding a card moves it or opens its menu.
        private var others: [SCNNode] = []
        private var recCentre = SCNVector3Zero
        private var soloing = false
        /// Shown alone (the cover key, or a hold on the case) until turned off again.
        private var pinned = false
        func pin(_ on: Bool) { guard on != pinned else { return }; pinned = on; solo(on) }
        var onSolo: ((Bool) -> Void)?
        /// Hold the case or sleeve: only the record or disc shows, and stays; hold the record or disc: the case comes back
        /// (owner, Dec 8).
        @objc func hold(_ g: UILongPressGestureRecognizer) {
            guard g.state == .began, recNode != nil else { return }
            Haptic.hold()
            let on = !pinned
            pinned = on; solo(on); onSolo?(on)
        }
        private func solo(_ on: Bool) {
            guard let m = model, let r = recNode, on != soloing else { return }
            soloing = on
            let t = UIAccessibility.isReduceMotionEnabled ? 0 : 0.3
            for n in others { n.removeAction(forKey: "solo"); n.runAction(on ? .sequence([.fadeOut(duration: t), .hide()]) : .sequence([.unhide(), .fadeIn(duration: t)]), forKey: "solo") }
            guard on else { place(animated: true); return }
            let a = SCNAction.move(to: recCentre, duration: t); a.timingMode = .easeInEaseOut
            r.removeAction(forKey: "slide"); r.runAction(.sequence([.unhide(), .group([.fadeIn(duration: t * 0.5), a])]), forKey: "slide")
            let c = SCNAction.move(to: centreIn, duration: t); c.timingMode = .easeInEaseOut
            m.removeAction(forKey: "slide"); m.runAction(c, forKey: "slide")
            spin.removeAction(forKey: "size"); spin.runAction(.scale(to: 1, duration: t), forKey: "size")
        }
        private var _recAxis = SCNVector3(0, 0, 1)
        private var recAxis: SCNVector3 {
            get { gate.lock(); defer { gate.unlock() }; return _recAxis }
            set { gate.lock(); _recAxis = newValue; gate.unlock() }
        }
        private var recSpinning = false
        /// A finger turns the disc (the CD Player): its own spin stops and the disc goes round with the finger, by the
        /// same angle as the waveform's needle; when the finger lifts, the spin starts again.
        private var turnedBy: Double? = nil
        func turnDisc(_ a: Double?) {
            guard let r = recNode else { turnedBy = nil; return }
            guard let a else {
                if turnedBy != nil { turnedBy = nil; recSpinning = false } // spinRecord starts the spin again
                return
            }
            if turnedBy == nil { turnedBy = 0; r.removeAction(forKey: "turn") }
            let d: Double = a - (turnedBy ?? 0)
            turnedBy = a
            if d != 0 { r.runAction(.rotate(by: CGFloat(-d), around: recAxis, duration: 0)) } // the spin's own sense: clockwise is negative
        }
        /// The record turns on its own while its album plays (owner: "make it spin").
        func spinRecord(_ on: Bool) {
            if turnedBy != nil { return } // a finger holds it
            guard let r = recNode, on != recSpinning else { return }
            recSpinning = on
            r.removeAction(forKey: "turn")
            if on && !UIAccessibility.isReduceMotionEnabled {
                r.runAction(.repeatForever(.rotate(by: -.pi * 2, around: recAxis, duration: 1.8)), forKey: "turn") // 33⅓ rpm
            }
        }

        /// Slides the record in or out (smoothly, unless the card is only now being drawn).
        func record(in inside: Bool, animated: Bool) {
            guard model != nil, !slides.isEmpty else { recIn = inside; return }
            if inside == recIn && animated { return }
            recIn = inside
            if !soloing { place(animated: animated) }
        }
        private func place(animated: Bool) {
            guard let m = model else { return }
            let inside = recIn
            let t = animated && !UIAccessibility.isReduceMotionEnabled ? 0.6 : 0
            for s in slides {
                let a = SCNAction.move(to: inside ? s.inside : s.out, duration: t); a.timingMode = .easeInEaseOut
                // once in, the record is hidden: in a saved vinyl the record lies in front of the jacket, so sliding it
                // alone left it showing over the cover (owner: "glitched"); it shows again as it slides out
                // hidden once faded: a clear record still hides what is behind it, which cut the sleeve in half (owner, Dec 8: "glitch")
                let move: SCNAction = inside
                    ? .sequence([a, .fadeOut(duration: t * 0.25), .hide()])
                    : .sequence([.unhide(), .group([.fadeIn(duration: t * 0.25), a])])
                s.node.removeAction(forKey: "slide"); s.node.runAction(move, forKey: "slide")
            }
            let a = SCNAction.move(to: inside ? centreIn : centreOut, duration: t); a.timingMode = .easeInEaseOut
            m.removeAction(forKey: "slide"); m.runAction(a, forKey: "slide")
            let z = SCNAction.scale(to: CGFloat(inside ? 1 : outScale), duration: t); z.timingMode = .easeInEaseOut
            spin.removeAction(forKey: "size"); spin.runAction(z, forKey: "size")
        }

        /// Hides the clear plastic of the front lid in a cloned case: every mesh under the "Lid" node (the desktop's
        /// export names it so; the case the phone makes names its clear front "Lid" too) that has no picture on it and
        /// is not an edge line. Only the clone's node lets go of the mesh, so the cached case other screens show is unchanged.
        static func clearLid(_ root: SCNNode) {
            guard let lid = root.childNode(withName: "Lid", recursively: true) else { return }
            lid.enumerateHierarchy { n, _ in
                guard let g = n.geometry else { return }
                if g.elements.contains(where: { $0.primitiveType == .line }) { return }
                let pic = g.materials.contains { m in
                    m.diffuse.contents is UIImage || (m.diffuse.contents.map { CFGetTypeID($0 as CFTypeRef) == CGImage.typeID } ?? false)
                }
                if !pic { n.geometry = nil } // only this node's mesh: its edge lines (child nodes) stay
            }
        }
        private let spin = SCNNode()   // drag and slow turn
        private let hover = SCNNode()  // up and down
        private var turningNow = false
        /// The angle it rests at: a whole number of half turns (even: the front, odd: the back). It grows with each flip,
        /// so every flip turns the same way.
        private var face: Float = 0
        private var taps: [Date] = []
        private var spins = 0

        /// The model in a fresh stage: centred on its own middle, sized to fill the view, lit softly from the front.
        func stage(_ s: SCNScene) -> SCNScene {
            let stage = SCNScene(); source = s
            recNode = nil // the render thread never measures the last case's disc while this one is set up
            let m = s.rootNode.clone()
            if clearFront { Self.clearLid(m) }
            let (lo, hi) = m.boundingBox
            let size = SCNVector3(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)
            m.pivot = SCNMatrix4MakeTranslation((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2)
            let r = max(size.x, size.y, 0.001)
            m.scale = SCNVector3(2 / r, 2 / r, 2 / r)       // the case's long side is 2 units
            spin.childNodes.forEach { $0.removeFromParentNode() }
            isoNode.childNodes.forEach { $0.removeFromParentNode() }
            hover.childNodes.forEach { $0.removeFromParentNode() }
            spin.eulerAngles = SCNVector3(0, 0, 0); face = 0
            isoNode.position = SCNVector3Zero; lidIsOpen = false
            if free { CreatorTurn.last = nil } // the Creator's case starts front on again
            // spin > isoNode > model: isoNode carries a part view's centring, so the turn stays around the part
            isoNode.addChildNode(m); spin.addChildNode(isoNode); hover.addChildNode(spin)
            stage.rootNode.addChildNode(hover)
            model = m
            recSpinning = false; findRecord(m); if recIn { recIn = false; record(in: true, animated: false) }
            // float up and down (owner: centred, hovering); a Library card stays put, so it draws only on a change
            hover.removeAllActions()
            if !tile {
                let up = SCNAction.moveBy(x: 0, y: 0.06, z: 0, duration: 2.2); up.timingMode = .easeInEaseOut
                hover.runAction(.repeatForever(.sequence([up, up.reversed()])))
            }
            // camera: framed so the case fills the view with a little room
            let cam = SCNCamera(); cam.fieldOfView = 28; cam.zNear = 0.1; cam.zFar = 50
            camera.camera = cam; camera.position = SCNVector3(0, 0, 4.15) // the case's long side fills the view, as big as the flat cover (owner)
            stage.rootNode.addChildNode(camera)
            // light: soft ambient plus a key light from the top left, a fill from the right, no shadows
            // (less flat light than before: the grey ambient and the grey surroundings both washed the colours out, and the
            // case looked foggy, owner)
            // (owner, Dec 7: "why is it so white?") the lights together came to about one and a half times full light on
            // the front, which bleached the print: now they add up to about full light, so the cover shows in its own
            // colours, with the key light still the strongest
            let amb = SCNNode(); amb.light = SCNLight(); amb.light!.type = .ambient; amb.light!.intensity = 190
            let key = SCNNode(); key.light = SCNLight(); key.light!.type = .directional; key.light!.intensity = 780; key.eulerAngles = SCNVector3(-0.5, -0.6, 0)
            let fill = SCNNode(); fill.light = SCNLight(); fill.light!.type = .directional; fill.light!.intensity = 240; fill.eulerAngles = SCNVector3(-0.2, 0.9, 0)
            [amb, key, fill].forEach { $0.light!.castsShadow = false; stage.rootNode.addChildNode($0) }
            stage.lightingEnvironment.contents = UIColor(white: 0.55, alpha: 1)
            stage.lightingEnvironment.intensity = 0.28
            // the clear plastic was drawn at 45 %, a white veil over the print. It is as clear as the desktop's now (6 to
            // 20 %): plain plastic (no picture on it) at 10 %. A print or sticker with see-through parts keeps its full
            // colour. (Set, not multiplied: the materials are shared between stages.)
            // (owner, Dec 7: "the plastic makes the colours washed, the art is harder to see") the plastic is now
            // nearly clear (5 %) with no shine of its own: no specular, no reflection, matte, and it no longer hides
            // what is behind it in the depth test. Prints get a little of their own colour as glow, so the art reads in
            // full colour even where the light is weak or the plastic is over it.
            m.enumerateHierarchy { n, _ in
                for mat in n.geometry?.materials ?? [] {
                    let pic = Self.picture(mat.diffuse.contents)
                    if pic {
                        // (owner: "they look so grey and washed out") the print shows in its own full colour, as the
                        // flat cover and as the file has it (the GLB marks prints unlit): no light can grey it
                        mat.lightingModel = .constant
                        mat.emission.contents = nil
                        if mat.blendMode == .alpha { mat.transparency = 1 }
                    } else if mat.blendMode == .alpha || mat.transparency < 1 {
                        mat.transparency = 0.05
                        mat.specular.intensity = 0; mat.reflective.contents = nil; mat.fresnelExponent = 0
                        mat.roughness.contents = 0.9; mat.metalness.contents = 0
                        mat.writesToDepthBuffer = false
                    }
                }
            }
            turningNow = false; sway()
            // a rebuilt design (every edit) keeps the Creator's lid and part view, without moving again
            if lidWanted { lid(open: true, animated: false) }
            if isoKey != nil { spin.removeAction(forKey: "move"); applyIso(animated: false) }
            return stage
        }

        /// While its music plays the case turns slowly; otherwise it sways a little, front on.
        func turn(_ on: Bool) {
            guard on != turningNow else { return }
            turningNow = on
            spin.removeAction(forKey: "move")
            if on { spin.runAction(.repeatForever(.rotateBy(x: 0, y: .pi * 2, z: 0, duration: 16)), forKey: "move") }
            else if isoKey == nil { face = Self.nearestFace(spin.presentation.eulerAngles.y); settle() } // a part view holds its own pose
        }

        // MARK: the Creator (desktop index.html: cdIsoSet, c3IsoParts, c3IsoMeasure, c3IsoStep, vw-open, vw-reset)

        private let isoNode = SCNNode()
        private var isoKey: String?
        private var isoSize: CGSize = .zero
        private var lidIsOpen = false, lidWanted = false
        private var resetSeen = 0
        private var reduce: Bool { UIAccessibility.isReduceMotionEnabled }
        /// The whole model's camera: the case's long side fills the view; on a view taller than wide it steps back.
        private func baseZ(_ size: CGSize) -> Float { 4.15 * Float(max(1, size.height / max(size.width, 1))) }

        /// The CD's lid swings open on its hinge (the left edge) toward you, as the desktop's Open case.
        func lid(open: Bool, animated: Bool = true) {
            lidWanted = open
            guard open != lidIsOpen, let l = model?.childNode(withName: "Lid", recursively: true) else { return }
            lidIsOpen = open
            let a = SCNAction.rotateTo(x: 0, y: open ? -1.95 : 0, z: 0, duration: animated && !reduce ? 0.55 : 0, usesShortestUnitArc: true)
            a.timingMode = .easeInEaseOut
            l.removeAction(forKey: "lid"); l.runAction(a, forKey: "lid")
        }

        /// Reset view: the whole model, front on, where it started.
        func resetView(_ n: Int) {
            guard n != resetSeen else { return }
            resetSeen = n
            spin.removeAction(forKey: "move"); face = 0
            SCNTransaction.begin(); SCNTransaction.animationDuration = reduce ? 0 : 0.45
            spin.simdOrientation = simd_quatf(angle: 0, axis: SIMD3<Float>(0, 1, 0))
            SCNTransaction.commit()
            CreatorTurn.last = nil
        }

        /// The print keys a part view shows (desktop c3IsoParts: the tray card is one card, so its back, its inside and
        /// its spines come together; a label comes with its record).
        private static func isoKeys(_ k: String) -> [String] {
            switch k {
            case "tray", "trayIn": return ["tray", "trayIn", "spineL", "spineR"]
            case "vLabelA", "vLabelB": return ["vLabel", "vRecord"]
            default: return [k]
            }
        }
        private func printNodes(_ keys: [String], _ m: SCNNode) -> [SCNNode] {
            let names = Set(keys.map { "print:" + $0 })
            return m.childNodes(passingTest: { n, _ in names.contains(n.name ?? "") })
        }
        /// The node whose face turns to the camera.
        private func faceNode(_ k: String, _ m: SCNNode) -> SCNNode? {
            printNodes([k == "vLabelA" || k == "vLabelB" ? "vLabel" : k], m).first
        }
        /// The turn that brings a print face on, its top up (desktop ISO_FACE; a spine is laid flat, reading left to right
        /// with its letter tops up, as on its print sheet). A plane faces its own +z with the picture's top along +y; a
        /// disc or label (a cylinder) faces its own +y, and side B its -y.
        private func faceTurn(_ k: String, _ n: SCNNode, _ m: SCNNode) -> simd_quatf {
            let round = n.geometry is SCNCylinder
            var normal = simd_normalize(m.simdConvertVector(round ? SIMD3<Float>(0, 1, 0) : SIMD3<Float>(0, 0, 1), from: n))
            if k == "vLabelB" { normal = -normal }
            var up = round ? SIMD3<Float>(0, 1, 0) : simd_normalize(m.simdConvertVector(SIMD3<Float>(0, 1, 0), from: n))
            up -= simd_dot(up, normal) * normal
            if simd_length(up) < 0.001 { up = SIMD3<Float>(0, 0, -1) - simd_dot(SIMD3<Float>(0, 0, -1), normal) * normal }
            up = simd_normalize(up)
            let right = simd_cross(up, normal)
            return simd_quatf(simd_float3x3(rows: [right, up, normal]))
        }

        /// Shows one part alone (or, with nil, the whole model again), as the desktop's part keys do in 3D.
        func isolate(_ k: String?) {
            guard k != isoKey else { return }
            if let k, let m = model, faceNode(k, m) == nil { if isoKey != nil { isoKey = nil; applyIso(animated: true) }; return } // not on this model
            isoKey = k
            applyIso(animated: true)
            // a disc or record still sliding: framed again where it comes to rest
            if k != nil { DispatchQueue.main.asyncAfter(deadline: .now() + 0.65) { [weak self] in if let self, self.isoKey == k { self.frameIso(animated: true) } } }
        }

        private func applyIso(animated: Bool) {
            guard let m = model else { return }
            let t = animated && !reduce ? 0.45 : 0
            spin.removeAction(forKey: "move")
            var show: Set<ObjectIdentifier>?
            if let k = isoKey {
                var s = Set<ObjectIdentifier>()
                for n in printNodes(Self.isoKeys(k), m) { s.insert(ObjectIdentifier(n)); n.enumerateChildNodes { c, _ in s.insert(ObjectIdentifier(c)) } }
                show = s
            }
            // the disc-alone fade (solo) is over: whatever it hid comes back before the part view fades its own
            if !soloing { for n in others { n.removeAction(forKey: "solo"); n.isHidden = false; n.opacity = 1 } }
            let held = soloing ? Set(others.map(ObjectIdentifier.init)) : [] // faded by the disc-alone view: left to it
            let leaves = m.childNodes(passingTest: { n, _ in n.geometry != nil && !held.contains(ObjectIdentifier(n)) })
            let hide = leaves.filter { n in show.map { !$0.contains(ObjectIdentifier(n)) } ?? false }
            for n in leaves where !hide.contains(where: { $0 === n }) { n.isHidden = false }
            SCNTransaction.begin(); SCNTransaction.animationDuration = t
            // fully faded parts are hidden too: see-through, they would still cut into the part shown
            SCNTransaction.completionBlock = { [weak self] in
                guard let self, self.isoKey != nil else { return }
                for n in hide where n.opacity < 0.01 { n.isHidden = true }
            }
            for n in leaves { n.opacity = hide.contains(where: { $0 === n }) ? 0 : 1 }
            if let k = isoKey, let f = faceNode(k, m) {
                spin.simdOrientation = faceTurn(k, f, m)
            } else {
                spin.simdOrientation = simd_quatf(angle: 0, axis: SIMD3<Float>(0, 1, 0)); face = 0
                isoNode.position = SCNVector3Zero
                if let v = view, v.bounds.width > 1 { camera.position.z = baseZ(v.bounds.size) }
            }
            SCNTransaction.commit()
            if isoKey != nil { frameIso(animated: animated) }
        }

        /// The part in the middle, and the camera as far back as frames it (desktop c3IsoMeasure: about as full as the
        /// whole case at the default view; a spine's length fills most of the width).
        private func frameIso(animated: Bool) {
            guard let k = isoKey, let m = model, let f = faceNode(k, m) else { return }
            let nodes = printNodes(Self.isoKeys(k), m)
            var pts: [SIMD3<Float>] = []
            for n in nodes {
                let (a, b) = n.boundingBox
                for i in 0..<8 {
                    let c = SIMD3<Float>(i & 1 == 0 ? a.x : b.x, i & 2 == 0 ? a.y : b.y, i & 4 == 0 ? a.z : b.z)
                    pts.append(isoNode.simdConvertPosition(c, from: n))
                }
            }
            guard !pts.isEmpty else { return }
            let lo = pts.reduce(pts[0]) { simd_min($0, $1) }, hi = pts.reduce(pts[0]) { simd_max($0, $1) }
            let mid = (lo + hi) / 2, q = faceTurn(k, f, m)
            var w: Float = 0, h: Float = 0
            for p in pts { let r = q.act(p - mid); w = max(w, abs(r.x) * 2); h = max(h, abs(r.y) * 2) }
            let sc = spin.scale.x
            let size = view?.bounds.size ?? CGSize(width: 1, height: 1)
            let asp = Float(max(size.width, 1) / max(size.height, 1))
            let spine = k == "spineL" || k == "spineR" || k == "vSpine"
            let need = spine ? w * sc / 0.86 / asp : max(h * sc * 1.12, w * sc * 1.1 / asp)
            let z = max(1.2, min(14, need / (2 * Float(tan(14 * Double.pi / 180)))))
            SCNTransaction.begin(); SCNTransaction.animationDuration = animated && !reduce ? 0.45 : 0
            isoNode.simdPosition = -mid
            camera.position.z = z
            SCNTransaction.commit()
        }

        /// At rest the case stands straight, front on (owner: "fix that tilt, it should be straight"): no lean, no sway.
        private func sway() {
            spin.runAction(.rotateTo(x: 0, y: CGFloat(face), z: 0, duration: 0.3, usesShortestUnitArc: true), forKey: "move")
        }
        private func settle() {
            let back = SCNAction.rotateTo(x: 0, y: CGFloat(face), z: 0, duration: 0.6, usesShortestUnitArc: true); back.timingMode = .easeOut
            spin.runAction(.sequence([back, .run { [weak self] _ in DispatchQueue.main.async { if self?.turningNow == false { self?.sway() } } }]), forKey: "move")
        }

        /// One or two taps flip it over (owner: "clicking 3d cover should flip it to the back cover"); a third quick tap
        /// and more spin it, faster each time, as on the desktop. It always lands on a face, front or back.
        @objc func tap(_ g: UITapGestureRecognizer) {
            if isoKey != nil { return } // a part view stays facing you; a drag turns it
            let now = Date()
            guard now > dizzyUntil else { return } // still dizzy: it stays front on until the stars go
            taps = taps.filter { now.timeIntervalSince($0) < 1.2 } + [now]
            let y = spin.presentation.eulerAngles.y, x = spin.presentation.eulerAngles.x
            let flip = taps.count < 3
            spins = flip ? 0 : spins + 1
            // Dizzy: stop spinning and come back to the front, cover facing out (owner: "most albums have a face on the cover").
            let woozy = spins >= 5 && g.view != nil
            let target = woozy ? (y / (.pi * 2)).rounded() * .pi * 2
                : Self.nearestFace(y) + (flip ? .pi : .pi * 2 * min(3, 1 + Float(spins) / 2))
            let time: CGFloat = woozy ? 0.6 : flip ? 0.65 : 0.9
            face = target
            spin.removeAction(forKey: "move")
            spin.eulerAngles = SCNVector3(x, y, 0)
            let turn = SCNAction.customAction(duration: time) { n, t in
                let k = Float(min(1, t / time)), e = 1 - pow(1 - k, 3) // eases out, like the desktop's
                n.eulerAngles = SCNVector3(x - x * e, y + (target - y) * e, 0)
            }
            spin.runAction(.sequence([turn, .run { [weak self] _ in DispatchQueue.main.async { self?.rest() } }]), forKey: "move")
            if woozy, let v = g.view { taps = []; spins = 0; dizzy(v) } else if flip { Haptic.tap() } else { Haptic.hold() }
        }

        /// Spun too much: the case sways and stars circle above it for 3.2 s, as on the desktop (owner).
        private var dizzyUntil = Date.distantPast
        private func dizzy(_ v: UIView) {
            guard Date() > dizzyUntil else { return }
            dizzyUntil = Date().addingTimeInterval(3.2)
            Haptic.done(.warning)
            let still = UIAccessibility.isReduceMotionEnabled
            if !still {
                let w = CAKeyframeAnimation(keyPath: "transform")
                func tf(_ deg: CGFloat, _ x: CGFloat) -> NSValue { NSValue(caTransform3D: CATransform3DConcat(CATransform3DMakeRotation(deg * .pi / 180, 0, 0, 1), CATransform3DMakeTranslation(x, 0, 0))) }
                w.values = [tf(0, 0), tf(-4, -6), tf(4, 6), tf(0, 0)]
                w.keyTimes = [0, 0.25, 0.75, 1]
                w.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
                w.duration = 1.1; w.repeatCount = 3
                v.layer.add(w, forKey: "dizzy")
            }
            let b = v.bounds, cx = b.midX, cy = b.height * 0.14
            let rx = min(b.height * 0.22, 190), ry = rx * 0.32
            let ring = UIBezierPath(ovalIn: CGRect(x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2)).cgPath
            let holder = UIView(frame: b); holder.isUserInteractionEnabled = false
            v.addSubview(holder)
            for (i, sym) in ["★", "✦", "★", "✦", "★"].enumerated() {
                let l = UILabel(); l.text = sym; l.font = .systemFont(ofSize: 24, weight: .bold)
                l.textColor = UIColor(red: 1, green: 0xd8 / 255, blue: 0x4a / 255, alpha: 1)
                l.layer.shadowColor = UIColor(red: 0xb8 / 255, green: 0x8a / 255, blue: 0, alpha: 1).cgColor
                l.layer.shadowOffset = CGSize(width: 0, height: 2); l.layer.shadowRadius = 2; l.layer.shadowOpacity = 1
                l.sizeToFit()
                let a = 2 * CGFloat.pi * CGFloat(i) / 5
                l.center = CGPoint(x: cx + rx * cos(a), y: cy + ry * sin(a))
                holder.addSubview(l)
                if !still {
                    let o = CAKeyframeAnimation(keyPath: "position")
                    o.path = ring; o.duration = 1.1; o.repeatCount = .infinity; o.calculationMode = .paced
                    o.timeOffset = 0.22 * Double(i)
                    l.layer.add(o, forKey: "orbit")
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 3.2) {
                UIView.animate(withDuration: 0.5, animations: { holder.alpha = 0 }) { _ in holder.removeFromSuperview() }
            }
        }
        /// The angle of the face (front or back) nearest to this one.
        static func nearestFace(_ y: Float) -> Float { (y / .pi).rounded() * .pi }
        /// Whether a material's colour is a picture (a print, a sticker) rather than one plain colour (the clear plastic).
        static func picture(_ c: Any?) -> Bool {
            guard let c else { return false }
            if c is UIImage || c is URL || c is String { return true }
            return CFGetTypeID(c as CFTypeRef) == CGImage.typeID
        }
        private func rest() {
            let wait = dizzyUntil.timeIntervalSinceNow
            if wait > 0 { // no turning while dizzy
                DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in self?.rest() }
                return
            }
            if turningNow { spin.runAction(.repeatForever(.rotateBy(x: 0, y: .pi * 2, z: 0, duration: 16)), forKey: "move") } else { sway() }
        }

        @objc func pan(_ g: UIPanGestureRecognizer) {
            switch g.state {
            case .began: spin.removeAction(forKey: "move")
            case .changed:
                let d = g.translation(in: g.view); g.setTranslation(.zero, in: g.view)
                // sideways only: an up or down tilt with the turn threw the case to any angle (owner, Dec 12: "move the cd freely");
                // the Creator turns it any way
                spin.eulerAngles.y += Float(d.x) * 0.012
                if free { spin.eulerAngles.x += Float(d.y) * 0.012 }
            default:
                if free { CreatorTurn.last = spin.simdOrientation; return } // the Creator: it stays where it is let go (Showcase pictures' Current view)
                // it settles on the face it is nearest, front or back (owner: "with snap")
                face = Self.nearestFace(spin.eulerAngles.y)
                if turningNow { spin.runAction(.repeatForever(.rotateBy(x: 0, y: .pi * 2, z: 0, duration: 16)), forKey: "move") } else { settle() }
            }
        }
    }
}

/// What the Library's records follow: the album playing now ("c:<project>" or "r:<release>"), or nil when nothing plays.
/// Only changes of that are published, so cards are not redrawn on every tick of the player.
@MainActor final class RecordState: ObservableObject {
    static let shared = RecordState()
    @Published private(set) var playing: String?
    private var sub: AnyCancellable?
    private init() {
        let p = Player.shared
        // @Published sends before the value is stored: read the player on the next turn of the run loop
        sub = p.$playing.combineLatest(p.$index, p.$queue.map(\.count))
            .receive(on: RunLoop.main)
            .map { _ -> String? in
                guard p.playing, let c = p.current else { return nil }
                if let r = c.release { return "r:" + r }
                return c.colId.map { "c:" + $0 }
            }
            .removeDuplicates()
            .sink { [weak self] in self?.playing = $0 }
    }
}

/// Pictures of Library cards that were drawn in 3D once (owner, Dec 9: switching shelves and opening projects dropped
/// frames, each card being its own live 3D view). The newest 36 are kept.
@MainActor enum CardSnaps {
    private final class Kept { let img: UIImage; weak var scene: SCNScene?; init(_ i: UIImage, _ s: SCNScene) { img = i; scene = s } }
    private static var pics: [String: Kept] = [:]
    private static var order: [String] = []
    /// Only for the very case it was taken of: a new case at the same place in memory never gets an old picture.
    static func get(_ k: String, _ s: SCNScene) -> UIImage? { guard let e = pics[k], e.scene === s else { return nil }; return e.img }
    static func put(_ img: UIImage, _ k: String, _ s: SCNScene) {
        if pics[k] == nil { order.append(k) }
        pics[k] = Kept(img, s)
        while order.count > 36 { pics[order.removeFirst()] = nil }
    }
    static func clear() { pics = [:]; order = [] }
    /// A real picture of the case: something solid in the middle, and the clear ground showing at a corner.
    static func usable(_ img: UIImage) -> Bool {
        guard let cg = img.cgImage else { return false }
        let w: CGFloat = CGFloat(cg.width), h: CGFloat = CGFloat(cg.height)
        guard alpha(cg, at: CGPoint(x: -(w / 2).rounded(.down), y: -(h / 2).rounded(.down))) > 200 else { return false }
        let corners: [CGPoint] = [CGPoint(x: 0, y: 0), CGPoint(x: -(w - 1), y: 0), CGPoint(x: 0, y: -(h - 1)), CGPoint(x: -(w - 1), y: -(h - 1))]
        return corners.contains { alpha(cg, at: $0) < 8 }
    }
    /// The alpha of one pixel: the picture drawn at this offset into a one-pixel context.
    private static func alpha(_ cg: CGImage, at o: CGPoint) -> UInt8 {
        let buf = UnsafeMutablePointer<UInt8>.allocate(capacity: 4)
        defer { buf.deallocate() }
        buf.initialize(repeating: 0, count: 4)
        let info: UInt32 = CGImageAlphaInfo.premultipliedLast.rawValue
        guard let ctx = CGContext(data: buf, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: info) else { return 0 }
        ctx.draw(cg, in: CGRect(x: o.x, y: o.y, width: CGFloat(cg.width), height: CGFloat(cg.height)))
        return buf[3]
    }
}

/// An SCNView that reports its size once laid out, so the vinyl's record comes out only as far as it shows whole.
final class SizedSCNView: SCNView {
    var onLayout: ((CGSize) -> Void)?
    override func layoutSubviews() { super.layoutSubviews(); onLayout?(bounds.size) }
}
