import SwiftUI
import UIKit

/// Compass's look on the phone: the desktop app's UI (owner, Dec 6: "reference the desktop version as far as UI goes")
/// made of Liquid Glass with no frosting (owner: "just use liquid glass without the frosting. combine the ui looking
/// desktop with liquid glass"). Arial, a white main button with black ink, no blue.
///  - Movie (the default): the desktop's own colours (#0b0b0c ground, #131315 panels, #1b1b1e keys, #27272b chosen,
///    #262627 edges). Every panel, key and island is clear Liquid Glass tinted with that colour: the desktop's look, with
///    glass's lensing, bright rim and touch response. Nothing is blurred.
///  - Crystal: the same clear glass, lightly tinted, over the open (or playing) album's colour wash (Wash below), as the
///    desktop's Crystal.
///  - Classic: flat, pure black (or white), no glass.
/// Menus and sheets are glass on a solid base so nothing behind reads through; anything over artwork is solid under its glass.
/// Light mode is each theme's silver version.
struct Theme: Equatable {
    enum Style: String, CaseIterable, Identifiable { case movie = "Movie", crystal = "Crystal", classic = "Classic"; var id: String { rawValue } }
    var style: Style
    var dark: Bool

    /// Movie and Crystal are made of glass; Classic is flat.
    var glass: Bool { style != .classic }
    /// Crystal's see-through panels (over the wash); Movie's glass carries the desktop's solid colours.
    var clear: Bool { style == .crystal }

    var bg: Color { pick(dk: (0x0b0b0c, 0xe9e9eb), classic: (0x000000, 0xffffff), crystal: (0x0a0c12, 0xf4f6fa)) }
    /// panels and the player bar (desktop #131315; Crystal: rgba(18,20,28,.34) / white .42)
    var panel: Color { clear ? (dark ? Color(hex: 0x12141c, alpha: 0.34) : Color.white.opacity(0.42)) : pick(dk: (0x131315, 0xf6f6f7), classic: (0x0e0e0f, 0xf7f7f7), crystal: (0, 0)) }
    /// keys, fields, tiles (desktop #1b1b1e; Crystal: white .08 / .5)
    var panel2: Color { clear ? Color.white.opacity(dark ? 0.08 : 0.5) : pick(dk: (0x1b1b1e, 0xdedee1), classic: (0x161617, 0xececed), crystal: (0, 0)) }
    /// the chosen row or segment (desktop #27272b; Crystal: white .16, and in light a dark veil: white on Crystal's white
    /// panels did not show). Movie's silver is a step darker than its keys (#dedee1) so the choice reads.
    var sel: Color { clear ? (dark ? Color.white.opacity(0.16) : Color(hex: 0x0a0d12, alpha: 0.1)) : pick(dk: (0x27272b, 0xc6c6cb), classic: (0x232325, 0xd6d6d9), crystal: (0, 0)) }
    var field: Color { clear ? (dark ? Color.black.opacity(0.22) : Color.white.opacity(0.45)) : panel2 }
    /// A solid panel for menus and sheets (the glass sits on this so the page behind never reads through).
    var solid: Color { clear ? (dark ? Color(hex: 0x181c26, alpha: 0.8) : Color.white.opacity(0.78)) : panel }
    var ink: Color { dark ? Color(hex: 0xf5f5f7) : (clear ? Color(hex: 0x0a0d12) : Color(hex: 0x111113)) }
    var ink2: Color { ink.opacity(0.82) }
    var ink3: Color { ink.opacity(clear && !dark ? 0.66 : 0.6) }
    /// hairline edges (desktop #262627; Crystal: white .13, and in light a dark hairline: a white one vanished on the pale wash)
    var line: Color { clear ? (dark ? Color.white.opacity(0.13) : Color(hex: 0x0a0d12, alpha: 0.14)) : (dark ? Color(hex: 0x262627) : Color(hex: 0xcfcfd2)) }
    /// No blue (owner): the accent is the ink itself; colour comes from the art.
    var accent: Color { ink }
    var lcd: Color { ink }
    var danger: Color { Color(hex: dark ? 0xff5a5f : 0xd2302f) }

    /// The ground: Crystal's colour wash from the album, or the flat colour.
    var ground: some View { ThemeGround(t: self) }

    var keyFill: Color { panel2 }
    var keyInk: Color { ink }
    var keyEdge: Color { line }
    /// The main action (play, +, Publish): white with black ink; in light, dark with white ink (as on the desktop).
    var silverFill: Color { dark ? Color(hex: 0xf4f4f2) : (clear ? Color(hex: 0x141923, alpha: 0.9) : Color(hex: 0x111113)) }
    var silverInk: Color { dark ? Color(hex: 0x0b0e13) : .white }
    var silverEdge: Color { .clear }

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
    private var cache: [URL: (Color, Color)] = [:]
    /// The playing song's cover.
    func playing(_ u: URL?) { playing = u; follow() }
    /// An album page opened (its cover) or closed (nil): while open, its colours lead.
    func open(_ u: URL?) { open = u; follow() }
    private func follow() {
        guard let u = open ?? playing else { return }
        if let c = cache[u] { set(c); return }
        Task {
            guard let (d, _) = try? await URLSession.shared.data(from: u), let img = UIImage(data: d), let c = Self.two(img) else { return }
            cache[u] = c
            if (open ?? playing) == u { set(c) }
        }
    }
    private func set(_ c: (Color, Color)) { withAnimation(.easeInOut(duration: 0.9)) { c1 = c.0; c2 = c.1 } }
    /// The cover shrunk to 2 × 2: its top-left and bottom-right colours.
    static func two(_ img: UIImage) -> (Color, Color)? {
        let r = UIGraphicsImageRenderer(size: CGSize(width: 2, height: 2), format: { let f = UIGraphicsImageRendererFormat(); f.scale = 1; return f }())
        let small = r.image { _ in img.draw(in: CGRect(x: 0, y: 0, width: 2, height: 2)) }
        guard let cg = small.cgImage, let data = cg.dataProvider?.data, let p = CFDataGetBytePtr(data) else { return nil }
        let bpr = cg.bytesPerRow
        func px(_ x: Int, _ y: Int) -> Color { let o = y * bpr + x * 4; return Color(.sRGB, red: Double(p[o]) / 255, green: Double(p[o + 1]) / 255, blue: Double(p[o + 2]) / 255) }
        return (px(0, 0), px(1, 1))
    }
}

/// The ground under everything. Crystal: the wash (two soft colour lights over a deep or pale blend of them, as on the
/// desktop). Movie and Classic: flat.
struct ThemeGround: View {
    var t: Theme
    @ObservedObject private var w = Wash.shared
    var body: some View {
        if t.clear {
            GeometryReader { g in
                ZStack {
                    LinearGradient(colors: [w.c1.mix(t.dark ? 0.48 : 0.3, with: t.dark ? Color(hex: 0x05060a) : Color(hex: 0xf4f6fa)),
                                            w.c2.mix(t.dark ? 0.42 : 0.26, with: t.dark ? Color(hex: 0x030407) : Color(hex: 0xe9edf3))],
                                   startPoint: UnitPoint(x: 0.1, y: 0), endPoint: UnitPoint(x: 0.9, y: 1))
                    RadialGradient(colors: [w.c1.opacity(t.dark ? 0.8 : 0.55), .clear], center: UnitPoint(x: 0.12, y: -0.05), startRadius: 0, endRadius: max(g.size.width, g.size.height) * 0.7)
                    RadialGradient(colors: [w.c2.opacity(t.dark ? 0.75 : 0.45), .clear], center: UnitPoint(x: 1.05, y: 1.05), startRadius: 0, endRadius: max(g.size.width, g.size.height) * 0.7)
                }
            }
        } else { t.bg }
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
    var theme: Theme { Theme(style: style, dark: dark) }
    init() {
        style = Theme.Style(rawValue: UserDefaults.standard.string(forKey: "theme.style") ?? "") ?? .movie /* the desktop look in Liquid Glass is the default (owner, Dec 6) */
        dark = UserDefaults.standard.object(forKey: "theme.dark") as? Bool ?? true
        auto = UserDefaults.standard.bool(forKey: "theme.auto")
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
    }
    private func sync() { if store.auto, store.dark != (scheme == .dark) { store.dark = scheme == .dark } }
}

private struct ThemeKey: EnvironmentKey { static let defaultValue = Theme(style: .movie, dark: true) }
extension EnvironmentValues { var theme: Theme { get { self[ThemeKey.self] } set { self[ThemeKey.self] = newValue } } }

// MARK: - Surfaces

extension View {
    /// A surface in this shape. Movie and Crystal: clear Liquid Glass tinted with the surface's colour (the desktop colour
    /// in Movie), never frosted. Before iOS 26: that colour, solid, with glass's bright rim; no blur. `solidBase`: glass on
    /// a solid panel (menus, sheets, anything over artwork). Classic: flat, a solid fill and a hairline edge. `prominent`
    /// is the main action, always solid white (or dark in light mode).
    @ViewBuilder func compassSurface<S: Shape>(_ shape: S, theme t: Theme, prominent: Bool = false, fill: Color? = nil, solidBase: Bool = false) -> some View {
        if prominent {
            self.background(shape.fill(t.silverFill))
        } else if t.glass {
            self.modifier(GlassSurface(shape: shape, t: t, fill: fill ?? t.panel2, solidBase: solidBase))
        } else {
            self.background(shape.fill(fill ?? t.panel2)).overlay(shape.stroke(t.line, lineWidth: 1))
        }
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
        if #available(iOS 26.0, *) {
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
    @Environment(\.theme) private var t
    func makeBody(configuration c: Configuration) -> some View {
        let pressed = c.isPressed
        return c.label
            .font(.compass(16, .bold))
            .foregroundStyle(silver ? t.silverInk : t.keyInk)
            .frame(width: size, height: size)
            .padding(.horizontal, size == nil ? 18 : 0)
            .frame(minHeight: size == nil ? 44 : nil)
            .modifier(KeySurface(bare: size != nil && !silver && !onArt, shape: shape, silver: silver, onArt: onArt, pressed: pressed))
            // pressed: the key gives under the finger and springs back when let go (owner: "very responsive and fluid")
            .scaleEffect(pressed ? 0.9 : 1)
            .opacity(pressed ? 0.85 : 1)
            .animation(pressed ? .spring(duration: 0.12) : .spring(duration: 0.32, bounce: 0.5), value: pressed)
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
        else { content.compassSurface(shape, theme: t, prominent: silver, solidBase: onArt) }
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
            .compassSurface(Circle(), theme: t)
    }
}

/// A slot (fields, segmented controls): a dark field with a thin border.
struct Slot: ViewModifier {
    var radius: CGFloat = 999
    @Environment(\.theme) private var t
    func body(content: Content) -> some View { content.compassSurface(RoundedRectangle(cornerRadius: radius, style: .continuous), theme: t) }
}

/// An island: a menu or sheet panel. Crystal: glass on a solid base; Movie and Classic: the desktop's #131315 with a hairline edge.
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
                        .foregroundStyle(i == hot ? t.ink : t.ink2)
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
                Capsule().fill(t.sel).frame(width: w, height: 36)
                    .scaleEffect(up ? 1.08 : 1)
                    .offset(x: px - 3 - w / 2 + (up ? liftX : 0))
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
                    if index(nx, w, n) != index(px, w, n) { UISelectionFeedbackGenerator().selectionChanged() }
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
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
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
            .compassSurface(Capsule(), theme: t)
        }
        .frame(height: 42)
        .onAppear { if let k = orderKey { order = UserDefaults.standard.stringArray(forKey: "seg.order." + k) ?? [] } }
    }

    private func index(_ x: CGFloat, _ w: CGFloat, _ n: Int) -> Int { min(n - 1, max(0, Int((x - 3) / max(1, w)))) }
    private func pick(_ it: T) {
        guard it != value else { return }
        UISelectionFeedbackGenerator().selectionChanged()
        withAnimation(.spring(duration: 0.25)) { value = it }
    }
    private func swap(_ a: Int, _ b: Int, _ list: [(T, String)]) {
        var names = list.map(\.1)
        names.swapAt(a, b)
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        withAnimation(.spring(duration: 0.25)) { order = names }
        if let k = orderKey { UserDefaults.standard.set(names, forKey: "seg.order." + k) }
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
        action(g.state, context.converter.location(in: .local))
    }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let p = g as? UIPanGestureRecognizer else { return true }
            let v = p.velocity(in: p.view)
            return abs(v.x) > abs(v.y)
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
    @Environment(\.theme) private var t
    func body(content: Content) -> some View { content.presentationBackground(t.clear ? t.solid : t.panel) }
}
extension View { func compassSheet() -> some View { modifier(SheetBackground()) } }
/// Menus open at half the screen and snap there; pulled up, they go full height (owner).
extension View { func menuDetents() -> some View { presentationDetents([.medium, .large]).presentationDragIndicator(.visible) } }
