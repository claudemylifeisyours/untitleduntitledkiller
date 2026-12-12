import SwiftUI
import UIKit

/// Compass's look on the phone: the desktop's themes as the desktop draws them (owner, Dec 7: "evaluate movie and crystal
/// themes and understand how they worked on desktop, and apply them to ios"). Arial throughout.
///  - Movie (cut, owner Dec 7: no longer chosen or shown; a stored Movie reads as Crystal; the desktop's skin "dk"): dark gunmetal (#06080c ground under two soft blue lights, #0f131a
///    panels, #eef3fa ink, #78bcff accent). Keys are chrome and tactile, after a Discman: a gunmetal gradient lit from
///    above with a dark edge, and the main key silver with a ledge under it. Fields and the segmented track are recessed;
///    the chosen segment is a silver key. Islands (menus, sheets, cards) are the desktop's chrome glass: a sheen over
///    #0f131a with a bright top edge. Light is the silver version: brushed metal ground, white chrome keys, and the main
///    key in the desktop's blue gel.
///  - Crystal: Liquid Glass, lightly tinted, over the open (or playing) album's colour wash (Wash below), as the
///    desktop's Crystal; flat keys, a white glass chosen segment, #bfe0ff accent.
///  - Classic: grey gradients, dark (or white to light grey), no glass (owner, Dec 9).
/// Menus and sheets sit on a solid base so nothing behind reads through; anything over artwork is solid.
struct Theme: Equatable {
    enum Style: String, CaseIterable, Identifiable {
        case movie = "Movie", crystal = "Crystal", classic = "Classic"; var id: String { rawValue }
        /// The Movie theme is cut (owner, Dec 7): only these can be chosen, and a stored or synced Movie ("Movie", "movie",
        /// the desktop's "dk") reads as Crystal, the default.
        static let choices: [Style] = [.crystal, .classic]
        static func named(_ s: String?) -> Style { let x = Style(rawValue: s ?? "") ?? .crystal; return x == .movie ? .crystal : x }
    }
    var style: Style
    var dark: Bool
    /// Crystal's dark mode: the wash and glass much darker ("darker still", owner's pick Dec 8: 12% colour, faint glow).
    /// Crystal's light mode is its original light (owner, Dec 8: "yup this is the way").
    var deep = false
    /// Settings › Look › Buttons (owner, Dec 9): the theme's own keys, transparent keys, or Liquid Glass keys.
    enum KeyLook: String { case normal, clear, glass }
    var keys: KeyLook = .normal

    /// Crystal is made of Liquid Glass; Movie is the desktop's chrome; Classic is flat.
    var glass: Bool { style == .crystal }
    /// Movie's chrome: tactile 3D keys, recessed fields, chrome-glass islands.
    var chrome: Bool { style == .movie }
    /// Crystal's see-through panels (over the wash).
    var clear: Bool { style == .crystal }

    var bg: Color { pick(dk: (0x06080c, 0xd9dee4), classic: (0x0f1012, 0xd9dadd), crystal: (deep ? 0x040508 : 0x0a0c12, 0xf4f6fa)) }
    /// panels and the player bar (desktop Movie #0f131a / #eef1f4; Crystal: rgba(18,20,28,.34) / white .42)
    var panel: Color { clear ? (dark ? (deep ? Color(hex: 0x040508, alpha: 0.62) : Color(hex: 0x12141c, alpha: 0.34)) : Color.white.opacity(0.42)) : pick(dk: (0x0f131a, 0xeef1f4), classic: (0x1f2023, 0xf5f5f6), crystal: (0, 0)) }
    /// keys, fields, tiles (desktop Movie #161b24 / #e2e6eb; Crystal: white .08 / .5)
    var panel2: Color { clear ? Color.white.opacity(dark ? 0.08 : 0.5) : pick(dk: (0x161b24, 0xe2e6eb), classic: (0x26272a, 0xffffff), crystal: (0, 0)) }
    /// the chosen row (desktop Movie #222a36 / #d6dce3; Crystal: white .16, and in light a dark veil: white on Crystal's
    /// white panels did not show)
    var sel: Color { clear ? (dark ? Color.white.opacity(0.16) : Color(hex: 0x0a0d12, alpha: 0.1)) : pick(dk: (0x222a36, 0xd6dce3), classic: (0x323337, 0xc8c9ce), crystal: (0, 0)) }
    /// a recessed field (desktop Movie #090c11 / #f7f9fb)
    var field: Color { clear ? (dark ? Color.black.opacity(0.22) : Color.white.opacity(0.45)) : chrome ? Color(hex: dark ? 0x090c11 : 0xf7f9fb) : panel2 }
    /// A solid panel for menus and sheets (the glass sits on this so the page behind never reads through).
    var solid: Color { clear ? (dark ? Color(hex: 0x181c26, alpha: 0.8) : Color.white.opacity(0.78)) : panel }
    var ink: Color {
        switch style {
        case .movie, .crystal: dark ? Color(hex: 0xeef3fa) : Color(hex: clear ? 0x0a0d12 : 0x0d1117)
        case .classic: dark ? Color(hex: 0xf5f5f7) : Color(hex: 0x111113)
        }
    }
    var ink2: Color { ink.opacity(0.8) }
    var ink3: Color { ink.opacity(clear && !dark ? 0.66 : 0.6) }
    /// hairline edges (desktop Movie: a cool blue-white at .10 / a slate at .14; Crystal: white .13, and in light a dark
    /// hairline: a white one vanished on the pale wash)
    var line: Color {
        clear ? (dark ? Color.white.opacity(0.13) : Color(hex: 0x0a0d12, alpha: 0.14))
            : chrome ? (dark ? Color(.sRGB, red: 196 / 255, green: 218 / 255, blue: 1, opacity: 0.10) : Color(.sRGB, red: 40 / 255, green: 55 / 255, blue: 75 / 255, opacity: 0.14))
            : (dark ? Color.white.opacity(0.09) : Color.black.opacity(0.1))
    }
    /// The theme's accent, as on the desktop: Movie #78bcff (#1f6fd6 in light), Crystal #bfe0ff (#1a5fbf in light).
    /// Classic has none: its accent is the ink.
    var accent: Color {
        switch style {
        case .movie: Color(hex: dark ? 0x78bcff : 0x1f6fd6)
        case .crystal: Color(hex: dark ? 0xbfe0ff : 0x1a5fbf)
        case .classic: ink
        }
    }
    /// The playing song's title and its live bars (desktop --play: the ink).
    var play: Color { ink }
    var lcd: Color { ink }
    var danger: Color { Color(hex: dark ? 0xff5a5f : 0xd2302f) }

    /// The ground: Crystal's colour wash from the album, or the flat colour.
    var ground: some View { ThemeGround(t: self) }

    var keyFill: Color { panel2 }
    var keyInk: Color { chrome ? chromeInk : ink }
    var keyEdge: Color { line }
    /// The main action (play, +, Save). Movie: the desktop's silver key (blue gel in light). Crystal: the ink, flat, as the
    /// desktop's flat keys. Classic: white with black ink; in light, dark with white ink.
    var silverFill: Color {
        switch style {
        case .movie: Color(hex: dark ? 0xe4e8ed : 0x3f8fe8)
        case .crystal: dark ? Color(hex: 0xeef3fa) : Color(hex: 0x0a0d12)
        case .classic: dark ? Color(hex: 0xf2f2f4) : Color(hex: 0x1a1b1e)
        }
    }
    /// The main key's face: Movie's silver (or blue gel) gradient, split at the middle like brushed chrome; flat elsewhere.
    var silverStyle: AnyShapeStyle {
        guard chrome else { return AnyShapeStyle(silverFill) }
        let s: [(UInt32, Double)] = dark ? [(0xffffff, 0), (0xe4e8ed, 0.46), (0xc8ced6, 0.54), (0xe9edf1, 1)] : [(0xd7ecff, 0), (0x74b6f7, 0.46), (0x2f83e3, 0.54), (0x5aa6f2, 1)]
        return AnyShapeStyle(LinearGradient(stops: s.map { Gradient.Stop(color: Color(hex: $0.0), location: $0.1) }, startPoint: .top, endPoint: .bottom))
    }
    /// The main key's ink: on a transparent main key (Settings › Look › Buttons) the page's ink, as it has no fill.
    var mainInk: Color { keys == .clear ? keyInk : silverInk }
    var silverInk: Color { chrome ? (dark ? Color(hex: 0x10141a) : .white) : dark ? Color(hex: 0x0b0e13) : .white }
    /// Movie's silver key: its edge and the ledge under it (desktop --s-edge, --s-ledge).
    var silverEdge: Color { chrome ? Color(hex: dark ? 0x7a828d : 0x1b5fb8) : .clear }
    var silverLedge: Color { chrome ? Color(hex: dark ? 0x4d545d : 0x134a92) : .clear }
    /// Movie's gunmetal key (white chrome in light): the face, edge and drop (desktop --b-bg, --b-edge, --b-drop).
    var chromeKey: LinearGradient {
        let s: [(UInt32, Double)] = dark ? [(0x414955, 0), (0x2a3039, 0.5), (0x1f242b, 0.51), (0x262c34, 1)] : [(0xffffff, 0), (0xe8ecf0, 0.46), (0xcdd3db, 0.54), (0xeef1f4, 1)]
        return LinearGradient(stops: s.map { Gradient.Stop(color: Color(hex: $0.0), location: $0.1) }, startPoint: .top, endPoint: .bottom)
    }
    var chromeEdge: Color { Color(hex: dark ? 0x07090c : 0x8d95a0) }
    var chromeDrop: Color { dark ? Color.black.opacity(0.65) : Color(.sRGB, red: 40 / 255, green: 55 / 255, blue: 80 / 255, opacity: 0.35) }
    var chromeInk: Color { dark ? Color(hex: 0xeef2f7) : Color(hex: 0x10141a) }
    /// The chosen segment of a switch: Movie's silver key (blue gel in light); Crystal's white glass key (dark glass in
    /// light), as the desktop's --s-bg; Classic's lighter block.
    var segPill: AnyShapeStyle {
        switch style {
        case .movie: silverStyle
        case .crystal: AnyShapeStyle(LinearGradient(colors: dark ? [.white.opacity(0.98), Color(hex: 0xecf1f8, alpha: 0.86)] : [Color(hex: 0x141923, alpha: 0.9), Color(hex: 0x141923, alpha: 0.74)],
                                                    startPoint: .top, endPoint: .bottom))
        case .classic: AnyShapeStyle(sel)
        }
    }
    /// The chosen segment's label.
    var segInk: Color { style == .classic ? ink : silverInk }

    /// Classic's grey gradient page (owner, Dec 9: "gradients leaning toward a darker grey"); its keys and panels are flat.
    var classicGround: LinearGradient {
        let s: [(UInt32, Double)] = dark ? [(0x2a2b2f, 0), (0x1a1b1e, 0.38), (0x0f1012, 1)] : [(0xffffff, 0), (0xeeeff1, 0.4), (0xd9dadd, 1)]
        return LinearGradient(stops: s.map { Gradient.Stop(color: Color(hex: $0.0), location: $0.1) }, startPoint: .top, endPoint: .bottom)
    }

    private func pick(dk: (UInt32, UInt32), classic: (UInt32, UInt32), crystal: (UInt32, UInt32)) -> Color {
        let p = style == .movie ? dk : style == .classic ? classic : crystal
        return Color(hex: dark ? p.0 : p.1)
    }
}

/// Crystal's colour wash (the desktop's .cgbg): two colours taken from the open album's cover, or the playing one's,
/// fading over about a second when they change. Movie and Classic ignore it.
@MainActor final class Wash: ObservableObject {
    static let shared = Wash()
    @Published private(set) var c1 = Color(hex: 0x5b6b8a)
    @Published private(set) var c2 = Color(hex: 0x2c3346)
    private var playing: URL?
    private var open: URL?
    /// Colours by cover (keyed without the link's signature, which changes each time).
    private var cache: [String: (Color, Color)] = [:]
    /// The playing song's cover: the colours everywhere except an open album or project page.
    func playing(_ u: URL?) { playing = u; follow() }
    /// An album or project page opened (its cover) or closed (nil): while open, its own cover's colours stay, even
    /// while something else plays (owner).
    func open(_ u: URL?) { open = u; follow() }
    private func follow() {
        guard let u = open ?? playing else { return }
        let k = CoverCache.key(u)
        if let c = cache[k] { set(c); return }
        Task {
            // through the cover cache: the sign-in goes with Compass links, and a cover seen once is on the phone
            // (a bare download failed on signed links, so the colours never changed, owner: "crystal isn't working")
            var img = CoverCache.shared.memory(k)
            if img == nil { img = await CoverCache.shared.disk(k) }
            if img == nil { img = await CoverCache.shared.fetch(u, key: k) }
            // worked out off the main thread, so the page does not stall while it opens
            guard let img, let c = await Task.detached(priority: .userInitiated, operation: { Self.two(img) }).value else { return }
            cache[k] = c
            if let now = open ?? playing, CoverCache.key(now) == k { set(c) }
        }
    }
    /// Quicker and smoother than before (owner, Dec 8: the change between projects was "very slow").
    private func set(_ c: (Color, Color)) { withAnimation(.smooth(duration: 0.35)) { c1 = c.0; c2 = c.1 } }
    /// Two colours from the cover: it is drawn into a 16 × 16 RGBA grid (an explicit byte order: the renderer's own
    /// images are BGRA, which turned a blue cover brown, owner: "the gradient does not match the project at all"),
    /// then each half (top, bottom) gives the average of its most colourful cells, so white or black areas do not
    /// wash the colour out.
    nonisolated static func two(_ img: UIImage) -> (Color, Color)? {
        guard let src = img.cgImage ?? UIGraphicsImageRenderer(size: img.size).image(actions: { _ in img.draw(at: .zero) }).cgImage else { return nil }
        let n = 16
        var px = [UInt8](repeating: 0, count: n * n * 4)
        guard let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.interpolationQuality = .medium
        ctx.draw(src, in: CGRect(x: 0, y: 0, width: n, height: n))
        func half(_ rows: Range<Int>) -> Color {
            var cells: [(r: Double, g: Double, b: Double, s: Double)] = []
            for y in rows { for x in 0..<n {
                let o = (y * n + x) * 4
                let r = Double(px[o]) / 255, g = Double(px[o + 1]) / 255, b = Double(px[o + 2]) / 255
                let mx = max(r, g, b), mn = min(r, g, b)
                cells.append((r, g, b, mx == 0 ? 0 : (mx - mn) / mx * min(1, mx * 1.6)))
            } }
            let top = cells.sorted { $0.s > $1.s }.prefix(max(1, cells.count / 4))
            let k = Double(top.count)
            return Color(.sRGB, red: top.map(\.r).reduce(0, +) / k, green: top.map(\.g).reduce(0, +) / k, blue: top.map(\.b).reduce(0, +) / k)
        }
        // CGContext rows run bottom-up in memory order here: row 0 is the image's top in this buffer layout
        return (half(0..<n / 2), half(n / 2..<n))
    }
}

/// The ground under everything. Crystal: the wash (two soft colour lights over a deep or pale blend of them, as on the
/// desktop). Movie: the desktop's ground (near-black under a soft blue light at the top right and a fainter one at the
/// bottom left; in light, brushed metal). Classic: a grey gradient, lighter at the top.
struct ThemeGround: View {
    var t: Theme
    /// Pages: drawn as one flat layer. Sheets: drawn live, since a flattened layer kept the size of the sheet's first
    /// height and left a white strip at the right and bottom once the sheet grew (owner, Dec 8: menu edges broken).
    var flat = true
    /// The Compass disc behind the page (Crystal): off for sheets and the side menu, and in Settings, Look.
    var disc = true
    @AppStorage(CandyDisc.key) private var discOn = true
    @ObservedObject private var w = Wash.shared
    /// Drawn as one flat layer (owner: menus not fluid): the gradients and the brushed lines are not redrawn on each frame
    /// while a page or menu slides over them.
    /// The disc sits over the flat layer, not in it: inside, its blur and shadow were drawn again on every frame of a colour
    /// change (owner, Dec 8: "app is a bit laggy").
    var body: some View {
        ZStack {
            if flat { layers.drawingGroup() } else { layers }
            if t.clear && disc && discOn { CandyDisc(c1: w.c1, c2: w.c2).opacity(0.55) }
        }
    }
    @ViewBuilder private var layers: some View {
        if t.chrome {
            GeometryReader { g in
                let m = max(g.size.width, g.size.height)
                if t.dark {
                    ZStack {
                        LinearGradient(colors: [Color(hex: 0x080b11), Color(hex: 0x05070a)], startPoint: .top, endPoint: .bottom)
                        RadialGradient(colors: [Color(.sRGB, red: 70 / 255, green: 130 / 255, blue: 1, opacity: 0.16), .clear], center: UnitPoint(x: 0.88, y: -0.12), startRadius: 0, endRadius: m * 0.78)
                        RadialGradient(colors: [Color(.sRGB, red: 150 / 255, green: 185 / 255, blue: 1, opacity: 0.10), .clear], center: UnitPoint(x: -0.12, y: 1.12), startRadius: 0, endRadius: m * 0.66)
                    }
                } else {
                    ZStack {
                        LinearGradient(colors: [Color(hex: 0xe6e9ed), Color(hex: 0xcfd5dc)], startPoint: .top, endPoint: .bottom)
                        RadialGradient(colors: [Color.white.opacity(0.9), .clear], center: UnitPoint(x: 0.85, y: -0.1), startRadius: 0, endRadius: m * 0.7)
                        // brushed metal: a fine white line every 3 points
                        Canvas { ctx, size in
                            var x: CGFloat = 2
                            while x < size.width { ctx.fill(Path(CGRect(x: x, y: 0, width: 1, height: size.height)), with: .color(.white.opacity(0.22))); x += 3 }
                        }
                    }
                }
            }
        } else if t.clear {
            GeometryReader { g in
                ZStack {
                    LinearGradient(colors: [w.c1.mix(t.deep ? 0.12 : t.dark ? 0.48 : 0.3, with: t.dark ? Color(hex: 0x05060a) : Color(hex: 0xf4f6fa)),
                                            w.c2.mix(t.deep ? 0.1 : t.dark ? 0.42 : 0.26, with: t.dark ? Color(hex: 0x030407) : Color(hex: 0xe9edf3))],
                                   startPoint: UnitPoint(x: 0.1, y: 0), endPoint: UnitPoint(x: 0.9, y: 1))
                    RadialGradient(colors: [w.c1.opacity(t.deep ? 0.22 : t.dark ? 0.8 : 0.55), .clear], center: UnitPoint(x: 0.12, y: -0.05), startRadius: 0, endRadius: max(g.size.width, g.size.height) * 0.7)
                    RadialGradient(colors: [w.c2.opacity(t.deep ? 0.18 : t.dark ? 0.75 : 0.45), .clear], center: UnitPoint(x: 1.05, y: 1.05), startRadius: 0, endRadius: max(g.size.width, g.size.height) * 0.7)
                }
            }
        } else { t.classicGround }
    }
}

/// The Compass disc as see-through candy (owner, Dec 8: "translucent like candy", "effected by gradients"): centred,
/// tinted by the wash's two colours so it follows the playing album, with a deeper rim where its side shows, a soft
/// gloss streak and a sharp glint. Shape as the logo (512 box): ring 172 x 105 at 45°, gaps at 50° and 231°, stroke 22.
struct CandyDisc: View {
    static let key = "look.disc"
    var c1: Color, c2: Color
    private static let ring: Path = {
        var p = Path()
        for (a, b) in [(56.0, 225.0), (237.0, 404.0)] {
            for (i, x) in stride(from: a, through: b, by: 1).enumerated() {
                let r = x * .pi / 180, q = CGPoint(x: 172 * cos(r), y: 105 * sin(r))
                if i == 0 { p.move(to: q) } else { p.addLine(to: q) }
            }
        }
        return p
    }()
    private static let dot = Path(ellipseIn: CGRect(x: -15, y: -10, width: 30, height: 20)).applying(CGAffineTransform(rotationAngle: 3 * .pi / 180))
    private func lift(_ c: Color, _ k: Double) -> Color { c.mix(1 - k, with: .white) }
    /// The disc's outline at this size: stroke `w` (logo units), moved down `dy` points.
    static func path(_ size: CGSize, _ w: CGFloat, dy: CGFloat = 0) -> Path {
        let s = size.width * (820 / 390) / 512   // 820 points wide on a 390-point screen
        let base = CGAffineTransform(rotationAngle: .pi / 4).concatenating(CGAffineTransform(scaleX: s, y: s)).concatenating(CGAffineTransform(translationX: size.width / 2, y: size.height / 2 + dy))
        var p = ring.strokedPath(StrokeStyle(lineWidth: w, lineCap: .butt)); p.addPath(dot)
        return p.applying(base)
    }
    /// Three layers: the side and shadow, the face (the album's colours in a gradient that fades smoothly when the
    /// album changes, through a fixed mask) and the gloss and glint. Only the gradient moves while the colours change.
    /// The shapes are pictures drawn once per size (CandyArt): the side's shadow and the gloss's blur were drawn again on
    /// every frame of each colour fade, on every page at once, so opening or leaving an album stuttered (owner, Dec 10:
    /// "way too laggy when switching screens"). The side is one colour (c2), so its picture is drawn in white and tinted.
    @State private var drawn = 0
    var body: some View {
        GeometryReader { g in
            let _ = drawn
            ZStack {
                Color.clear
                if let a = CandyArt.cached(g.size) {
                    c2.mask { Image(uiImage: a.side).resizable() }
                    LinearGradient(stops: [.init(color: lift(c1, 0.55).opacity(0.55), location: 0), .init(color: c1.opacity(0.42), location: 0.45),
                                           .init(color: c2.opacity(0.5), location: 0.75), .init(color: lift(c2, 0.4).opacity(0.55), location: 1)],
                                   startPoint: UnitPoint(x: 0.05, y: 0.3), endPoint: UnitPoint(x: 0.95, y: 0.7))
                        .overlay(lift(c1, 0.2).opacity(0.25))
                        .mask { Image(uiImage: a.face).resizable() }
                    Image(uiImage: a.gloss).resizable()
                }
            }
            // drawn here (by this disc or another of the same size) after this body ran without it: show it
            .task(id: CandyArt.key(g.size)) {
                let ready: Bool = await CandyArt.prepare(g.size)
                if ready { drawn += 1 }
            }
        }
        .allowsHitTesting(false).accessibilityHidden(true)
    }
}

/// The candy disc's shapes as pictures, drawn once per screen size with the same drawing as before, in white: the side
/// and its shadow (tinted with the wash's second colour), the face's outline (a mask for the colours) and the gloss.
@MainActor enum CandyArt {
    struct Art { let side: UIImage; let face: UIImage; let gloss: UIImage }
    private static var store: [String: Art] = [:]
    static func key(_ size: CGSize) -> String { String(Int(size.width.rounded())) + "x" + String(Int(size.height.rounded())) }
    static func cached(_ size: CGSize) -> Art? { store[key(size)] }
    /// Draws the pictures for this size if they are not kept yet; true when they are there.
    static func prepare(_ size: CGSize) -> Bool { make(size) != nil }
    static func make(_ size: CGSize) -> Art? {
        guard size.width >= 1, size.height >= 1 else { return nil }
        if let a = store[key(size)] { return a }
        let side = draw(size) { ctx, size in
            var sh = ctx
            sh.addFilter(.shadow(color: .white.opacity(0.35), radius: 18, x: 0, y: 16))
            sh.drawLayer { l in for i in stride(from: 10, through: 1, by: -1) { l.fill(CandyDisc.path(size, 22, dy: CGFloat(i) * 1.1), with: .color(.white.opacity(0.1))) } }
        }
        let face = draw(size) { ctx, size in ctx.fill(CandyDisc.path(size, 22), with: .color(.white)) }
        let gloss = draw(size) { ctx, size in
            let s = size.width * (820 / 390) / 512
            var gl = ctx; gl.addFilter(.blur(radius: 1.4 * s))
            let g = CandyDisc.path(size, 7, dy: -4.5), b = g.boundingRect
            gl.fill(g, with: .linearGradient(Gradient(stops: [.init(color: .white.opacity(0.95), location: 0), .init(color: .white.opacity(0.15), location: 0.35), .init(color: .white.opacity(0), location: 0.6),
                                                              .init(color: .white.opacity(0.55), location: 0.85), .init(color: .white.opacity(0.1), location: 1)]),
                                             startPoint: b.origin, endPoint: CGPoint(x: b.maxX, y: b.maxY)))
            ctx.fill(CandyDisc.path(size, 1.6, dy: -8), with: .color(.white.opacity(0.9)))
        }
        guard let side, let face, let gloss else { return nil }
        let a = Art(side: side, face: face, gloss: gloss)
        if store.count >= 4 { store.removeAll() } // turned or resized: only the sizes in use are kept
        store[key(size)] = a
        return a
    }
    /// Sharp on the phone (2x), and never more than about 2000 pixels on the long side (an iPad's screen).
    private static func draw(_ size: CGSize, _ paint: @escaping (inout GraphicsContext, CGSize) -> Void) -> UIImage? {
        let r = ImageRenderer(content: Canvas(renderer: paint).frame(width: size.width, height: size.height))
        r.scale = min(2, 2000 / max(size.width, size.height))
        return r.uiImage
    }
}

extension Color {
    /// This colour at `amount`, the rest `other` (CSS color-mix).
    func mix(_ amount: Double, with other: Color) -> Color {
        let a = UIColor(self), b = UIColor(other)
        var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0, r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
        a.getRed(&r1, green: &g1, blue: &b1, alpha: &a1); b.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
        let k = CGFloat(amount)
        return Color(.sRGB, red: r1 * k + r2 * (1 - k), green: g1 * k + g2 * (1 - k), blue: b1 * k + b2 * (1 - k))
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}

/// The chosen theme, kept on this phone and on the account (GET/PUT /v1/me/profile {skin, tone}).
@MainActor final class ThemeStore: ObservableObject {
    static let shared = ThemeStore()
    @Published var style: Theme.Style { didSet { UserDefaults.standard.set(style.rawValue, forKey: "theme.style") } }
    @Published var dark: Bool { didSet { UserDefaults.standard.set(dark, forKey: "theme.dark") } }
    /// Light or dark as the iPhone is set (Settings, Look), as the web app's Auto.
    @Published var auto: Bool { didSet { UserDefaults.standard.set(auto, forKey: "theme.auto") } }
    @Published var keys: Theme.KeyLook { didSet { UserDefaults.standard.set(keys.rawValue, forKey: "look.keys") } }
    var theme: Theme { Theme(style: style, dark: dark, deep: style == .crystal && dark, keys: keys) }
    init() {
        style = Theme.Style.named(UserDefaults.standard.string(forKey: "theme.style")) // Crystal is the default (owner, Dec 7)
        dark = UserDefaults.standard.object(forKey: "theme.dark") as? Bool ?? true
        auto = UserDefaults.standard.bool(forKey: "theme.auto")
        keys = Theme.KeyLook(rawValue: UserDefaults.standard.string(forKey: "look.keys") ?? "") ?? .normal
    }
}

/// Follows the iPhone's light or dark setting while Match the iPhone is on.
struct SystemSchemeReader: View {
    @Environment(\.colorScheme) private var scheme
    @ObservedObject var store = ThemeStore.shared
    var body: some View {
        Color.clear
            .onAppear { sync() }
            .onChange(of: scheme) { _, _ in sync() }
            .onChange(of: store.auto) { _, _ in sync() }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in sync() }
    }
    // the iPhone's own setting (the screen's), not the app's: Crystal always asks the system for dark
    private func sync() { let d = UIScreen.main.traitCollection.userInterfaceStyle == .dark; if store.auto, store.dark != d { store.dark = d } }
}

private struct ThemeKey: EnvironmentKey { static let defaultValue = Theme(style: .crystal, dark: true, deep: true) }
extension EnvironmentValues { var theme: Theme { get { self[ThemeKey.self] } set { self[ThemeKey.self] = newValue } } }

// MARK: - Surfaces

/// What a surface is, for Movie's chrome: a key (raised gunmetal), a field (recessed) or a panel (an island of chrome glass).
enum SurfaceRole { case key, field, panel }

extension View {
    /// A surface in this shape. Movie: the desktop's chrome, by `role` (a key without a fill, a panel with one, unless
    /// told). Crystal: clear Liquid Glass tinted with the surface's colour, never frosted; before iOS 26 that colour, with
    /// glass's bright rim. `solidBase`: on a solid panel (menus, sheets, anything over artwork). Classic: keys and islands in
    /// one flat colour and a hairline edge. `prominent` is the main action: Movie's silver key, or the solid main colour.
    @ViewBuilder func compassSurface<S: Shape>(_ shape: S, theme t: Theme, prominent: Bool = false, fill: Color? = nil, solidBase: Bool = false, role: SurfaceRole? = nil, pressed: Bool = false) -> some View {
        if t.keys != .normal && fill == nil && (role == nil || role == .key) {
            self.modifier(KeyLookSurface(shape: shape, t: t, prominent: prominent, solidBase: solidBase))
        } else if prominent {
            if t.chrome { self.modifier(SilverKeySurface(shape: shape, t: t, pressed: pressed)) }
            else { self.background(shape.fill(t.silverStyle)) }
        } else if t.chrome {
            self.modifier(ChromeSurface(shape: shape, t: t, role: role ?? (fill == nil ? .key : .panel), solidBase: solidBase, pressed: pressed))
        } else if t.glass {
            self.modifier(GlassSurface(shape: shape, t: t, fill: fill ?? t.panel2, solidBase: solidBase))
        } else {
            // Classic: flat keys and panels, one solid colour and a hairline edge (owner, Dec 9: no gradients or lit edges on keys)
            self.background(shape.fill(fill ?? t.panel2)).overlay(shape.stroke(t.line, lineWidth: 1))
        }
    }
}

/// Settings › Look › Buttons (owner, Dec 9), for keys in every theme. Hollow: no fill, a ring in the ink; over artwork a
/// faint veil so the icon still reads. Liquid Glass: Apple's clear glass (the main key frosted and tinted with the theme's
/// main colour); before iOS 26 a frosted material with a bright rim.
private struct KeyLookSurface<S: Shape>: ViewModifier {
    var shape: S
    var t: Theme
    var prominent: Bool
    var solidBase: Bool
    func body(content: Content) -> some View {
        if t.keys == .clear {
            content.contentShape(shape)
                .background { if solidBase { shape.fill(t.dark ? Color.black.opacity(0.28) : Color.white.opacity(0.35)) } }
                .overlay(shape.stroke(prominent ? t.ink : t.ink.opacity(0.85), lineWidth: prominent ? 1.6 : 1.4))
        } else { glass(content) }
    }
    @ViewBuilder private func glass(_ content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            content.contentShape(shape).glassEffect(prominent ? Glass.regular.tint(t.silverFill.opacity(0.8)).interactive() : Glass.clear.interactive(), in: shape)
        } else { frosted(content) }
        #else
        frosted(content)
        #endif
    }
    private func frosted(_ content: Content) -> some View {
        content
            .background { ZStack { shape.fill(.ultraThinMaterial); if prominent { shape.fill(t.silverFill.opacity(0.8)) } } }
            .overlay(shape.stroke(LinearGradient(colors: t.dark ? [.white.opacity(0.7), .white.opacity(0.08), .white.opacity(0.35)] : [.white, t.line, t.line], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1))
    }
}

/// Liquid Glass without the frosting: Apple's clear glass (lensing, rim light, touch response), tinted with the
/// desktop colour so it reads as the desktop's panels and keys.
private struct GlassSurface<S: Shape>: ViewModifier {
    var shape: S
    var t: Theme
    var fill: Color
    var solidBase: Bool
    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        // Apple's Liquid Glass only when Settings › Look › Buttons is Liquid Glass (owner, Dec 12: "even when disabled,
        // liquid glass persists" on the Library's switch and search field). Otherwise Crystal draws its own colour and rim.
        if #available(iOS 26.0, *), t.keys == .glass {
            content.glassEffect(Glass.clear.tint(t.clear ? nil : fill.opacity(0.86)).interactive(), in: shape)
                .background { if solidBase { shape.fill(t.solid) } }
        } else { fallback(content) }
        #else
        fallback(content)
        #endif
    }
    /// Before iOS 26: the colour, with glass's rim (bright at the top, fading down). No blur.
    private func fallback(_ content: Content) -> some View {
        content
            .background { ZStack { if solidBase { shape.fill(t.solid) }; shape.fill(fill) } }
            .overlay(shape.stroke(LinearGradient(colors: t.dark ? [.white.opacity(0.26), .white.opacity(0.05), .white.opacity(0.1)] : [.white, t.line, t.line], // light: a white rim alone vanished on the light ground
                                                 startPoint: .top, endPoint: .bottom), lineWidth: 1))
    }
}

/// A line just inside a shape's edge, bright at the top and dark at the bottom: a raised surface lit from above
/// (the desktop's inset 0 1px 0 highlight and inset 0 -1px 0 shade).
private struct EdgeLight<S: Shape>: View {
    var shape: S
    var top: Color
    var bottom: Color
    var body: some View {
        shape.stroke(LinearGradient(stops: [.init(color: top, location: 0), .init(color: .clear, location: 0.3), .init(color: .clear, location: 0.72), .init(color: bottom, location: 1)],
                                    startPoint: .top, endPoint: .bottom), lineWidth: 2.5)
            .clipShape(shape)
            .allowsHitTesting(false)
    }
}

/// Movie's chrome, as the desktop draws it (skin "dk").
///  - key: raised gunmetal (white chrome in light), lit from above, a dark edge, a soft drop; pressed, it sinks in.
///  - field: recessed, darker than the panel, shaded inside its top edge.
///  - panel: an island of chrome glass: a sheen over #0f131a, a cool bright edge, lit along the top, a deep soft drop.
private struct ChromeSurface<S: Shape>: ViewModifier {
    var shape: S
    var t: Theme
    var role: SurfaceRole
    var solidBase: Bool
    var pressed = false
    func body(content: Content) -> some View {
        switch role {
        case .key:
            content.background {
                ZStack {
                    if pressed {
                        shape.fill(t.chromeKey.shadow(.inner(color: .black.opacity(t.dark ? 0.55 : 0.25), radius: 2.5, y: 2))).brightness(-0.03)
                    } else {
                        shape.fill(t.chromeKey)
                        EdgeLight(shape: shape, top: t.dark ? .white.opacity(0.24) : .white, bottom: t.dark ? .black.opacity(0.35) : Color(hex: 0x3c4b5f, alpha: 0.14))
                    }
                    shape.stroke(t.chromeEdge, lineWidth: 1)
                }
                .background { if !t.dark && !pressed { shape.fill(Color(hex: 0x7f8893)).offset(y: 1) } } // light: a thin ledge under the key
                .shadow(color: pressed ? .clear : t.chromeDrop, radius: 3.5, y: 3)
            }
        case .field:
            content.background {
                ZStack {
                    shape.fill(t.field.shadow(.inner(color: t.dark ? .black.opacity(0.45) : Color(hex: 0x283750, alpha: 0.16), radius: 2, y: 2)))
                    EdgeLight(shape: shape, top: .clear, bottom: t.dark ? .white.opacity(0.05) : .white)
                    shape.stroke(t.line, lineWidth: 1)
                }
            }
        case .panel:
            content.background {
                ZStack {
                    if solidBase || !t.dark { shape.fill(t.panel) }
                    if t.dark {
                        shape.fill(Color(hex: 0x0f131a, alpha: 0.9))
                        shape.fill(LinearGradient(stops: [.init(color: .white.opacity(0.10), location: 0), .init(color: .white.opacity(0.025), location: 0.4),
                                                          .init(color: Color(.sRGB, red: 120 / 255, green: 170 / 255, blue: 1, opacity: 0.035), location: 1)],
                                                  startPoint: UnitPoint(x: 0.32, y: 0), endPoint: UnitPoint(x: 0.68, y: 1)))
                    } else {
                        shape.fill(LinearGradient(stops: [.init(color: .white.opacity(0.97), location: 0), .init(color: Color(hex: 0xf0f3f7, alpha: 0.92), location: 0.46),
                                                          .init(color: Color(hex: 0xd6dce5, alpha: 0.94), location: 1)],
                                                  startPoint: UnitPoint(x: 0.32, y: 0), endPoint: UnitPoint(x: 0.68, y: 1)))
                    }
                    EdgeLight(shape: shape, top: t.dark ? .white.opacity(0.16) : .white, bottom: t.dark ? .black.opacity(0.45) : Color(hex: 0x3c4b5f, alpha: 0.18))
                    shape.stroke(t.dark ? Color(.sRGB, red: 205 / 255, green: 225 / 255, blue: 1, opacity: 0.15) : Color(hex: 0xb4bcc7), lineWidth: 1)
                }
                .shadow(color: t.dark ? .black.opacity(0.5) : Color(hex: 0x1e2d46, alpha: 0.18), radius: 11, y: 10)
            }
        }
    }
}

/// Movie's main key: brushed silver (the desktop's blue gel in light), lit along the top, standing on a ledge; pressed,
/// it sinks onto the ledge.
private struct SilverKeySurface<S: Shape>: ViewModifier {
    var shape: S
    var t: Theme
    var pressed = false
    func body(content: Content) -> some View {
        content.background {
            ZStack {
                if pressed { shape.fill(t.silverStyle.shadow(.inner(color: .black.opacity(0.3), radius: 2.5, y: 2))) }
                else { shape.fill(t.silverStyle); EdgeLight(shape: shape, top: .white.opacity(0.95), bottom: .black.opacity(0.14)) }
                shape.stroke(t.silverEdge, lineWidth: 1)
            }
            .background { if !pressed { shape.fill(t.silverLedge).offset(y: 2) } }
            .shadow(color: pressed ? .clear : (t.dark ? .black.opacity(0.6) : Color(hex: 0x1e2d46, alpha: 0.28)), radius: 5, y: 5)
        }
        .offset(y: pressed ? 2 : 0)
    }
}

/// Text size (tester request, Dec 8: "a size slider"): -1 follows the iPhone's Text Size, 0...6 picks one for this app.
/// shortcut: text and symbols scale, fixed key frames do not; upgrade to a whole-layout scale if testers ask for bigger keys.
enum UISize {
    static let key = "ui.size"
    static let steps: [DynamicTypeSize] = [.xSmall, .small, .medium, .large, .xLarge, .xxLarge, .xxxLarge]
    /// Icon size (owner, Dec 9: "ui scaling for text and icons, separately and together"): small, medium or large,
    /// the sizes iOS draws its symbols at. With `together` on, the text size picks it.
    static let iconKey = "ui.icons"
    static let togetherKey = "ui.together"
    static func iconScale(_ name: String) -> Image.Scale { name == "small" ? .small : name == "large" ? .large : .medium }
    /// The icon size that goes with a text step: the two smallest steps small, the two largest large.
    static func iconScale(forText step: Int) -> Image.Scale { step < 0 ? .medium : step <= 1 ? .small : step >= 5 ? .large : .medium }
}
struct UISizeModifier: ViewModifier {
    @AppStorage(UISize.key) private var size = -1
    @AppStorage(UISize.iconKey) private var icons = "medium"
    @AppStorage(UISize.togetherKey) private var together = false
    func body(content: Content) -> some View {
        let scale = together ? UISize.iconScale(forText: size) : UISize.iconScale(icons)
        if UISize.steps.indices.contains(size) { content.dynamicTypeSize(UISize.steps[size]).imageScale(scale) } else { content.imageScale(scale) }
    }
}

extension Font {
    /// Arial, as on the desktop (titles are Arial Bold there too; no Arial Black, no system font).
    static func compass(_ size: CGFloat, _ w: Font.Weight = .regular) -> Font {
        switch w {
        case .heavy, .black, .bold, .semibold: .custom("Arial-BoldMT", size: size)
        default: .custom("ArialMT", size: size)
        }
    }
}

// MARK: - Compass controls

/// A key, as on the desktop: dark with a thin border, or the white main one. Round when given a size (icon keys),
/// a rounded rectangle with a label otherwise.
struct KeyStyle: ButtonStyle {
    var silver = false
    var size: CGFloat? = nil
    var shape: AnyShape = AnyShape(Capsule()) // labelled keys are pills, never squares (owner)
    /// Floats over artwork: solid in every theme (desktop rule: Crystal's glass is unreadable over a cover).
    var onArt = false
    /// A labelled key's height (the Compact page's Play key is 34; owner, Dec 9).
    var pill: CGFloat = 44
    /// An icon key with its round surface on the page (the Compact page's keys): never bare, never veiled as over art.
    var framed = false
    @Environment(\.theme) private var t
    func makeBody(configuration c: Configuration) -> some View {
        let pressed = c.isPressed
        return c.label
            .font(.compass(16, .bold))
            .foregroundStyle(silver ? t.mainInk : t.keyInk)
            .frame(width: size, height: size)
            .padding(.horizontal, size == nil ? 18 : 0)
            .frame(minHeight: size == nil ? pill : nil)
            // Transparent and Liquid Glass keys (Settings › Look › Buttons): every icon key shows its ring or glass
            .modifier(KeySurface(bare: size != nil && !silver && !onArt && !framed && t.keys == .normal, shape: shape, silver: silver, onArt: onArt, pressed: pressed))
            .modifier(Reach(small: framed || (size == nil && pill < 40))) // a small key still takes a 42-point touch
            // pressed: the key gives under the finger and springs back when let go (owner: "very responsive and fluid")
            .scaleEffect(pressed ? 0.9 : 1)
            .opacity(pressed ? 0.85 : 1)
            .animation(pressed ? .spring(duration: 0.12) : .spring(duration: 0.32, bounce: 0.5), value: pressed)
            .onChange(of: pressed) { _, down in if down { Haptic.tap() } }
    }
}

/// A key drawn under 40 points still answers a finger over 42 (the Compact page's 34-point keys).
private struct Reach: ViewModifier {
    var small: Bool
    func body(content: Content) -> some View {
        if small { content.padding(4).contentShape(Rectangle()) } else { content }
    }
}

/// Icon keys are bare icons, as on the desktop (owner: "square button slop must end"): no box, only a soft round
/// highlight while pressed. Labelled keys, the white main key and keys over artwork keep their surface.
private struct KeySurface: ViewModifier {
    var bare: Bool
    var shape: AnyShape
    var silver: Bool
    var onArt: Bool
    var pressed: Bool
    @Environment(\.theme) private var t
    func body(content: Content) -> some View {
        if bare { content.contentShape(Circle()).background(Circle().fill(t.sel.opacity(pressed ? 1 : 0)).padding(-2)) }
        else { content.compassSurface(shape, theme: t, prominent: silver, solidBase: onArt, pressed: pressed) }
    }
}

extension ButtonStyle where Self == KeyStyle {
    static var key: KeyStyle { KeyStyle() }
    static var silver: KeyStyle { KeyStyle(silver: true) }
    /// An icon key: a bare icon, as on the desktop; the white main one (play) is round, as there.
    /// An icon key that sits on a cover (the play key on a card, the 3D/Flat switch): solid under its glass.
    static func keyOnArt(_ size: CGFloat) -> KeyStyle { var k = key(size); k.onArt = true; return k }
    /// A round key on a cover (the play key on a Library card): solid under its glass.
    static func roundOnArt(_ size: CGFloat) -> KeyStyle { KeyStyle(size: size, shape: AnyShape(Circle()), onArt: true) }
    /// A round key with its surface, on the page (not over artwork).
    static func round(_ size: CGFloat) -> KeyStyle { var k = key(size); k.framed = true; return k }
    static func key(_ size: CGFloat, silver: Bool = false) -> KeyStyle {
        KeyStyle(silver: silver, size: size, shape: AnyShape(Circle()))
    }
}

/// A small key holding an icon (menu rows, chips, blades).
struct IconKey: View {
    var symbol: String
    var size: CGFloat = 32
    var tint: Color? = nil
    @Environment(\.theme) private var t
    var body: some View {
        Image(systemName: symbol).font(.system(size: size * 0.48, weight: .semibold))
            .foregroundStyle(tint ?? t.keyInk)
            .frame(width: size, height: size)
            .compassSurface(Circle(), theme: t, role: .panel) // a tile or badge, not a key: the Buttons setting leaves it
    }
}

/// A slot (fields, segmented controls): a field with a thin border; recessed in Movie, as the desktop's.
struct Slot: ViewModifier {
    var radius: CGFloat = 999
    @Environment(\.theme) private var t
    func body(content: Content) -> some View { content.compassSurface(RoundedRectangle(cornerRadius: radius, style: .continuous), theme: t, role: .field) }
}

/// An island: a menu or sheet panel. Movie: the desktop's chrome glass; Crystal: glass on a solid base; Classic: the panel with a hairline edge.
struct Island: ViewModifier {
    var radius: CGFloat = 18
    @Environment(\.theme) private var t
    func body(content: Content) -> some View { content.compassSurface(RoundedRectangle(cornerRadius: radius, style: .continuous), theme: t, fill: t.panel, solidBase: true) }
}

extension View {
    func slot(_ r: CGFloat = 10) -> some View { modifier(Slot(radius: r)) }
    func island(_ r: CGFloat = 18) -> some View { modifier(Island(radius: r)) }
}

/// Times beside a progress bar: plain small digits, as on the desktop.
struct LCD: View {
    var text: String
    var size: CGFloat = 11
    @Environment(\.theme) private var t
    var body: some View {
        Text(text).font(.compass(size, .bold).monospacedDigit()).foregroundStyle(t.ink3)
    }
}

/// A segmented control, as on the desktop: a dark field, the chosen segment a lighter block (#27272b), bold labels.
struct Segmented<T: Hashable>: View {
    var items: [(T, String)]
    @Binding var value: T
    var font: Font = .compass(15, .bold)
    /// Set to let the owner hold an option and slide it to another place (the order is kept under this name).
    var orderKey: String? = nil
    @Environment(\.theme) private var t
    @State private var order: [String] = []
    /// Where the pill is while a finger slides it (nil: on the chosen option). It follows the finger and snaps on release.
    @State private var slideX: CGFloat?
    @State private var lifted: Int?
    @State private var liftX: CGFloat = 0
    /// Where the held option was taken up (finger and place), and when the last hold ended (its release is not a tap).
    @State private var startX: CGFloat = 0
    @State private var startIdx = 0
    @State private var holdEnded = Date.distantPast

    /// The options in the owner's order (owner: hold one, feel the click, slide it to swap Projects and Albums).
    private var shown: [(T, String)] {
        guard orderKey != nil, !order.isEmpty else { return items }
        let at = Dictionary(order.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        return items.sorted { (at[$0.1] ?? 99) < (at[$1.1] ?? 99) }
    }

    var body: some View {
        GeometryReader { g in
            let list = shown, n = list.count, w = (g.size.width - 6) / CGFloat(max(1, n))
            let sel = list.firstIndex { $0.0 == value } ?? 0
            // the pill's centre: under the finger while it slides, else on the chosen option
            let px = slideX ?? 3 + w * (CGFloat(sel) + 0.5)
            let hot = slideX == nil ? sel : index(px, w, n)
            HStack(spacing: 0) {
                ForEach(Array(list.enumerated()), id: \.element.0) { i, it in
                    // never clipped (owner): the label keeps its full width; spare room is shared out
                    Text(it.1).font(font).lineLimit(1).minimumScaleFactor(0.7)
                        .foregroundStyle(i == hot ? t.segInk : t.ink2)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .scaleEffect(lifted == i ? 1.08 : 1)
                        .offset(x: lifted == i ? liftX : 0)
                        .zIndex(lifted == i ? 1 : 0)
                        .accessibilityAddTraits(value == it.0 ? [.isButton, .isSelected] : .isButton)
                        .accessibilityAction { pick(it.0) }
                }
            }
            .background(alignment: .leading) {
                let up = lifted != nil && lifted == sel // the chosen option is held: the pill goes with it
                SegPill().frame(width: w, height: 36)
                    .scaleEffect(up ? 1.08 : 1)
                    .offset(x: px - 3 - w / 2 + (up ? liftX : 0))
                    // the pill glides to the chosen option however the choice was made (a tap, a swipe on the page, or a
                    // value stored elsewhere, which a withAnimation around it does not always carry)
                    .animation(.spring(duration: 0.34, bounce: 0.18), value: sel)
            }
            .padding(3)
            .contentShape(Capsule())
            // three uses: a tap picks; a sideways slide moves the dark pill (owner: "grab and drag that darker thingy");
            // a still hold lifts the option under the finger with a click, and sliding it swaps the order. A swipe up
            // or down that starts here goes to the scroll around it (owner: "scrolling still broken"; a SwiftUI drag
            // from zero distance took every swipe that started on the switch).
            .onTapGesture(coordinateSpace: .local) { p in
                guard lifted == nil, Date().timeIntervalSince(holdEnded) > 0.3 else { return }
                pick(list[index(p.x, w, list.count)].0)
            }
            // the pill follows the finger, like the sliders in Control Center (owner: "physical swiping", "with snap"):
            // past the ends it moves at a quarter of the finger's pace, it ticks at each option, and it springs onto the
            // nearest one when let go
            .segTouch(.slide) { s, p in
                guard lifted == nil, n > 0 else { return }
                let lo = 3 + w / 2, hi = 3 + w * (CGFloat(n) - 0.5)
                switch s {
                case .began, .changed:
                    let nx = p.x < lo ? lo - (lo - p.x) * 0.25 : p.x > hi ? hi + (p.x - hi) * 0.25 : p.x
                    if index(nx, w, n) != index(px, w, n) { Haptic.tick() }
                    if slideX == nil { withAnimation(.spring(duration: 0.18)) { slideX = nx } } else { slideX = nx }
                default:
                    let i = index(slideX ?? p.x, w, n)
                    withAnimation(.spring(duration: 0.34, bounce: 0.28)) { value = list[i].0; slideX = nil }
                }
            }
            .segTouch(.hold) { s, p in
                guard orderKey != nil else { return }
                switch s {
                case .began, .changed:
                    guard let l = lifted else {
                        let i = index(p.x, w, list.count)
                        lifted = i; startIdx = i; startX = p.x; liftX = 0
                        Haptic.hold()
                        return
                    }
                    let target = index(p.x, w, list.count)
                    if target != l { swap(l, target, list); lifted = target }
                    // the option stays under the finger, measured from the place it was taken from
                    liftX = (p.x - startX) - CGFloat(target - startIdx) * w
                default:
                    holdEnded = Date()
                    withAnimation(.spring(duration: 0.25)) { lifted = nil; liftX = 0 }
                }
            }
            .compassSurface(Capsule(), theme: t, role: .field)
        }
        .frame(height: 42)
        .onAppear { if let k = orderKey { order = UserDefaults.standard.stringArray(forKey: "seg.order." + k) ?? [] } }
    }

    private func index(_ x: CGFloat, _ w: CGFloat, _ n: Int) -> Int { min(n - 1, max(0, Int((x - 3) / max(1, w)))) }
    private func pick(_ it: T) {
        guard it != value else { return }
        Haptic.tick()
        withAnimation(.spring(duration: 0.25)) { value = it }
    }
    private func swap(_ a: Int, _ b: Int, _ list: [(T, String)]) {
        var names = list.map(\.1)
        names.swapAt(a, b)
        Haptic.tap()
        withAnimation(.spring(duration: 0.25)) { order = names }
        if let k = orderKey { UserDefaults.standard.set(names, forKey: "seg.order." + k) }
    }
}

/// The chosen segment's key: Movie's silver key on its ledge, lit along the top; Crystal's white glass; Classic's block.
struct SegPill: View {
    @Environment(\.theme) private var t
    var body: some View {
        Capsule().fill(t.segPill)
            .overlay { if t.style != .classic { Capsule().strokeBorder(LinearGradient(colors: [.white.opacity(t.dark || t.chrome ? 0.9 : 0.25), .clear], startPoint: .top, endPoint: .center), lineWidth: 1) } }
            .background { if t.chrome { Capsule().fill(t.silverLedge).offset(y: 1) } }
            .shadow(color: t.style == .classic ? .clear : .black.opacity(t.dark ? 0.5 : 0.2), radius: 2.5, y: 2)
    }
}

/// What the switch listens for: a sideways slide, or a still hold.
enum SegTouchKind { case slide, hold }

/// The switch's slide and hold as UIKit recognizers that run alongside the scroll around it: the slide only begins on a
/// mostly sideways swipe, so up and down always scroll.
@available(iOS 18.0, *)
struct SegTouch: UIGestureRecognizerRepresentable {
    var kind: SegTouchKind
    var action: (UIGestureRecognizer.State, CGPoint) -> Void
    func makeUIGestureRecognizer(context: Context) -> UIGestureRecognizer {
        let g: UIGestureRecognizer
        switch kind {
        case .slide:
            let p = UIPanGestureRecognizer(); p.maximumNumberOfTouches = 1; g = p
        case .hold:
            let l = UILongPressGestureRecognizer(); l.minimumPressDuration = 0.42; l.allowableMovement = 10; g = l
        }
        g.delegate = context.coordinator
        return g
    }
    func handleUIGestureRecognizerAction(_ g: UIGestureRecognizer, context: Context) {
        // sliding the pill or a held option: the page under it holds still (one direction at a time, owner)
        if g.state == .began { AxisLock.holdScroll(under: g) }
        action(g.state, context.converter.location(in: .local))
    }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let p = g as? UIPanGestureRecognizer else { return true }
            let v = p.velocity(in: p.view)
            return abs(v.x) > abs(v.y) && !AxisLock.scrolling(under: g)
        }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }
}

extension View {
    /// The UIKit slide and hold on iOS 18 and later; before that, SwiftUI gestures alongside the scroll.
    @ViewBuilder func segTouch(_ kind: SegTouchKind, _ action: @escaping (UIGestureRecognizer.State, CGPoint) -> Void) -> some View {
        if #available(iOS 18.0, *) { gesture(SegTouch(kind: kind, action: action)) }
        else {
            switch kind {
            case .slide:
                simultaneousGesture(DragGesture(minimumDistance: 8)
                    .onChanged { v in if abs(v.translation.width) > abs(v.translation.height) { action(.changed, v.location) } }
                    .onEnded { v in action(.ended, v.location) })
            case .hold:
                simultaneousGesture(LongPressGesture(minimumDuration: 0.42).sequenced(before: DragGesture(minimumDistance: 0))
                    .onChanged { v in if case .second(true, let d?) = v { action(.changed, d.location) } }
                    .onEnded { _ in action(.ended, .zero) })
            }
        }
    }
}

/// Times as m:ss.
func clock(_ s: Double) -> String {
    guard s.isFinite, s >= 0 else { return "0:00" }
    let n = Int(s.rounded(.down)); return n >= 3600 ? String(format: "%d:%02d:%02d", n / 3600, n / 60 % 60, n % 60) : String(format: "%d:%02d", n / 60, n % 60)
}

/// A sheet's own background: the solid desktop panel, so iOS 26's frosted sheet glass never shows (owner: no frosting).
struct SheetBackground: ViewModifier {
    /// nil: the heights are set by whoever opens the sheet (CompassSheet's menus use menuDetents or compassSheet)
    var detents: Set<PresentationDetent>? = nil
    @Environment(\.theme) private var t
    // Crystal: the theme's own wash from the album under the sheet, as on the pages (owner, Dec 7: sheets stayed navy)
    @ViewBuilder func body(content: Content) -> some View {
        let c = content.toggleStyle(.compass) // sheets don't always carry the app's switch style
            .presentationBackground { if t.clear { ZStack { t.solid; ThemeGround(t: t, flat: false, disc: false) }.ignoresSafeArea() } else { t.panel } }
        if let detents { c.presentationDetents(detents) } else { c }
    }
}
/// Every pop-up opens at the island height (owner, Dec 8: "all pop up islands like such should start at this height",
/// a quarter of the way down the screen); pulled up, it goes full height. Small ones pass [.medium].
extension PresentationDetent { static let island = PresentationDetent.fraction(0.75) }
extension View { func compassSheet(_ detents: Set<PresentationDetent> = [.island, .large]) -> some View { modifier(SheetBackground(detents: detents)) } }
/// Menus: the island height too (owner, Dec 8), with the grabber showing.
extension View { func menuDetents() -> some View { presentationDetents([.island, .large]).presentationDragIndicator(.visible) } }

/// A switch that reads in every theme (owner: Settings unreadable; Classic's accent is the ink, so the system switch went
/// white on white). On: the accent track with a knob in the ground colour. Off: a recessed field with an edge and a dim
/// knob. Used app-wide (CompassApp sets it).
struct CompassToggle: ToggleStyle {
    @Environment(\.theme) private var t
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration c: Configuration) -> some View {
        HStack(spacing: 12) {
            c.label.frame(maxWidth: .infinity, alignment: .leading)
            ZStack(alignment: c.isOn ? .trailing : .leading) {
                Capsule().fill(c.isOn ? t.accent : t.field)
                    .overlay(Capsule().strokeBorder(c.isOn ? Color.clear : t.ink3.opacity(0.7), lineWidth: 1.5))
                Circle().fill(c.isOn ? t.bg : t.ink3)
                    .padding(c.isOn ? 3 : 5)
                    .shadow(color: .black.opacity(c.isOn ? 0.3 : 0), radius: 1.5, y: 1)
            }
            .frame(width: 52, height: 32)
            .animation(.spring(duration: 0.25), value: c.isOn)
            .opacity(enabled ? 1 : 0.4)
        }
        .contentShape(Rectangle())
        .onTapGesture { if enabled { c.isOn.toggle() } }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityValue(c.isOn ? "On" : "Off")
    }
}
extension ToggleStyle where Self == CompassToggle { static var compass: CompassToggle { CompassToggle() } }

/// Haptics in one place, so the Settings switch ("haptics", on by default) turns every one of them off.
enum Haptic {
    static var on: Bool { UserDefaults.standard.object(forKey: "haptics") as? Bool ?? true }
    /// A key pressed.
    static func tap() { if on { UIImpactFeedbackGenerator(style: .light).impactOccurred() } }
    /// Something grabbed and held.
    static func hold() { if on { UIImpactFeedbackGenerator(style: .medium).impactOccurred() } }
    private static var last = Date.distantPast
    /// A tick while dragging, as a dial or scroll wheel: at most one every 35 ms, so a fast drag never buzzes.
    static func tick() {
        guard on, Date().timeIntervalSince(last) > 0.035 else { return }
        last = Date(); UISelectionFeedbackGenerator().selectionChanged()
    }
    static func done(_ kind: UINotificationFeedbackGenerator.FeedbackType = .success) { if on { UINotificationFeedbackGenerator().notificationOccurred(kind) } }
}
