import SwiftUI
import UIKit

/// One song in an album or project page's list, as on the phone web app and the desktop: the number, the title (with its
/// marks), the artist under it, the length on the right and ⋯.
struct TrackLine: Identifiable, Equatable {
    var id: String
    var n: Int
    var title: String
    var artist: String
    var dur: Double
    var explicit: Bool
    var downloaded: Bool
    var onPhone: Bool
}

/// The song list of an album or project page. Tap plays. Hold a song (a haptic) and slide it: it follows the finger and the
/// others move out of its way; letting go keeps the new order (owner: "drag tracks to switch the tracklist around like in
/// every other version"). Hold and let go without sliding opens the song's menu. The hold is UIKit's (holdDrag), so the
/// page still scrolls.
struct TrackList: View {
    var lines: [TrackLine]
    var playingId: String?
    var canReorder: Bool
    var onTap: (Int) -> Void
    var onMenu: (Int) -> Void
    var onReorder: ([String]) -> Void
    @Binding var dragging: Bool
    /// A share key beside each song's ⋯ key (owner, Dec 7); nil for a song that cannot be shared.
    var onShare: ((Int) -> Void)? = nil
    var canShare: (Int) -> Bool = { _ in true }
    /// The song an instrumental's tag jumped to: lit (the desktop's hl-new) until it plays.
    var lit: String? = nil
    @Environment(\.theme) private var t

    @State private var live: [String]?
    @State private var held: String?
    @State private var slots: [Int: CGRect] = [:]
    @State private var frames: [String: CGRect] = [:]
    @State private var finger: CGPoint = .zero
    @State private var grabDY: CGFloat?
    @State private var start: CGPoint?
    @State private var moved = false

    private let space = "tracklist"
    private var order: [String] { live ?? lines.map(\.id) }
    private var byId: [String: TrackLine] { Dictionary(lines.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }) }

    var body: some View {
        let map = byId
        VStack(spacing: 0) {
            ForEach(Array(order.enumerated()), id: \.element) { i, id in
                if let l = map[id] {
                    let on = held == id
                    row(l, n: live == nil ? l.n : i + 1)
                        .background { if lit == id { LitRow() } }
                        .id(id) // the instrumental tag scrolls here
                        .background { GeometryReader { g in Color.clear.preference(key: TrackFramesKey.self, value: [id: g.frame(in: .named(space))]) } }
                        .background(on ? t.panel : Color.clear)
                        .scaleEffect(on ? 1.03 : 1)
                        .shadow(color: .black.opacity(on ? 0.25 : 0), radius: on ? 10 : 0, y: on ? 4 : 0)
                        .offset(y: on ? offset(id) : 0)
                        .zIndex(on ? 10 : 0)
                        .contentShape(Rectangle())
                        .onTapGesture { if held == nil, let k = lines.firstIndex(where: { $0.id == id }) { onTap(k) } }
                        .holdDrag(space: space) { phase, p in
                            switch phase {
                            case .began:
                                guard held == nil else { return }
                                lift(id); finger = p; start = p != .zero ? p : nil; moved = false
                                if p != .zero, let f = slot(of: id) { grabDY = p.y - f.midY }
                            case .changed:
                                guard held == id else { return }
                                if start == nil { start = p }
                                if grabDY == nil, let f = slot(of: id) { grabDY = p.y - f.midY }
                                if let s0 = start, hypot(p.x - s0.x, p.y - s0.y) > 10 { moved = true }
                                finger = p
                                if moved && canReorder { hover(p.y) }
                            default: drop()
                            }
                        }
                }
            }
        }
        .coordinateSpace(name: space)
        .onPreferenceChange(TrackFramesKey.self) { f in
            frames = f
            guard held != nil, slots.isEmpty, !f.isEmpty else { return }
            var s: [Int: CGRect] = [:]
            for (i, id) in order.enumerated() { if let r = f[id] { s[i] = r } }
            slots = s
        }
        .onDisappear { if held != nil { drop() } }
        .onChange(of: lines.map(\.id)) { _, _ in if held == nil { live = nil } }
    }

    private func row(_ l: TrackLine, n: Int) -> some View {
        let on = playingId == l.id
        return HStack(spacing: 14) {
            // the song that plays: the desktop's live bars in place of its number (they stop while it is paused)
            Group {
                if on { EqBars(color: t.play).accessibilityLabel("Now playing") }
                else { Text(String(n)).font(.compass(15, .bold).monospacedDigit()).foregroundStyle(t.ink3) }
            }
            .frame(width: 24, alignment: .trailing)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(l.title).font(.compass(17, .bold)).foregroundStyle(on ? t.play : t.ink).lineLimit(2)
                    if l.explicit { ExplicitMark() }
                    if l.downloaded { Image(systemName: "arrow.down.circle.fill").font(.system(size: 12)).foregroundStyle(t.ink3) }
                    if l.onPhone { Image(systemName: "iphone").font(.system(size: 12, weight: .semibold)).foregroundStyle(t.ink3).accessibilityLabel("On this iPhone") }
                }
                if !l.artist.isEmpty { Text(l.artist).font(.compass(14)).foregroundStyle(t.ink2).lineLimit(1) }
            }
            // a real blur behind the words only, so they read over the page's background disc (owner, Dec 8: "only for the
            // text"). No soft mask: a blurred mask renders the material off screen, where it cannot see the disc and turns
            // into a flat grey box (owner: "dat ain't no damn blur"); a plain rounded clip keeps the live blur.
            // edgeless (owner, Dec 8: "blend the edges ... to the point that they appear edge less"): a UIKit blur whose
            // own mask fades it out from the middle, so the live blur is kept and no edge shows
            .background {
                SoftBlur(dark: t.dark)
                    .padding(.horizontal, -26).padding(.vertical, -14)
                    .allowsHitTesting(false)
            }
            Spacer(minLength: 6)
            if l.dur > 0 { Text(clock(l.dur)).font(.compass(14).monospacedDigit()).foregroundStyle(t.ink3) }
            if let onShare, let k = lines.firstIndex(where: { $0.id == l.id }), canShare(k) {
                Button { onShare(k) } label: {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 16, weight: .bold)).foregroundStyle(t.ink2).frame(width: 36, height: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel("Share \(l.title)")
            }
            Button { if let k = lines.firstIndex(where: { $0.id == l.id }) { onMenu(k) } } label: {
                Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 40, height: 44).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("More for \(l.title)")
        }
        .padding(.leading, 16).padding(.trailing, 6).frame(minHeight: 56).padding(.vertical, 2)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line).frame(height: 1).padding(.leading, 54) }
    }

    private func slot(of id: String) -> CGRect? { order.firstIndex(of: id).flatMap { slots[$0] } }
    private func offset(_ id: String) -> CGFloat {
        guard let f = slot(of: id), let g = grabDY else { return 0 }
        return finger.y - f.midY - g
    }
    private func lift(_ id: String) {
        Haptic.hold()
        live = lines.map(\.id); slots = [:]; grabDY = nil
        withAnimation(.spring(duration: 0.2)) { held = id }
        dragging = true
    }
    /// Over another song's place: the held song takes it and the rest move along, with a tick.
    private func hover(_ y: CGFloat) {
        guard let h = held, var o = live, let from = o.firstIndex(of: h) else { return }
        guard let (to, _) = slots.first(where: { $0.value.minY <= y && y < $0.value.maxY }), to < o.count, to != from else { return }
        o.remove(at: from); o.insert(h, at: to)
        Haptic.tick()
        withAnimation(.spring(duration: 0.25, bounce: 0.12)) { live = o }
    }
    private func drop() {
        guard let h = held else { return }
        let o = live, still = !moved
        Haptic.tap()
        withAnimation(.spring(duration: 0.28, bounce: 0.15)) { held = nil; grabDY = nil }
        dragging = false; start = nil; moved = false; slots = [:]
        if let o, o != lines.map(\.id) {
            onReorder(o) // the new order stays shown until the list comes back in it (or 3 s, if the change didn't take)
            Task { @MainActor in try? await Task.sleep(for: .seconds(3)); if held == nil { live = nil } }
            return
        }
        live = nil
        if still, let k = lines.firstIndex(where: { $0.id == h }) { onMenu(k) }
    }
}

/// The desktop's hl-new: an accent edge and a soft pulse (no pulse with Reduce Motion).
private struct LitRow: View {
    @Environment(\.theme) private var t
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let box = RoundedRectangle(cornerRadius: 12)
        ZStack {
            if still { box.fill(t.accent.opacity(0.16)) }
            else { box.fill(t.accent).phaseAnimator([0.1, 0.24]) { b, o in b.opacity(o) } animation: { _ in .easeInOut(duration: 0.9) } }
            box.strokeBorder(t.accent, lineWidth: 2)
        }.padding(.horizontal, 6)
    }
}

private struct TrackFramesKey: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) { value.merge(nextValue()) { $1 } }
}

/// The desktop's live indicator for the song that plays (.eqb): four thin bars rising and falling, each at its own pace;
/// they hold still where they are while the song is paused. With Reduce Motion: still bars.
struct EqBars: View {
    var color: Color
    @State private var playing = false // set at once by the publisher (it sends the current value first)
    @Environment(\.accessibilityReduceMotion) private var still
    /// Each bar's period and head start, as the desktop's (1, 0.8, 1.15 and 0.9 seconds).
    private static let bars: [(Double, Double)] = [(1.0, 0), (0.8, 0.45), (1.15, 0.2), (0.9, 0.7)]
    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: !playing || still)) { tl in
            let s = tl.date.timeIntervalSinceReferenceDate
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(0..<4, id: \.self) { i in
                    let (d, lead) = Self.bars[i]
                    // 0.25 to 1 and back, eased (the desktop's ease-in-out keyframes)
                    let k = still ? 0.6 : 0.25 + 0.75 * (0.5 - 0.5 * cos(2 * .pi * (s + lead) / d))
                    RoundedRectangle(cornerRadius: 1).fill(color).frame(width: 2.5, height: 13 * k)
                }
            }
            .frame(height: 13, alignment: .bottom)
        }
        .onReceive(Player.shared.$playing) { playing = $0 }
    }
}


/// A live blur that fades to nothing at its edges (TrackList's words). The fade is the blur view's own `mask` view,
/// the one way UIKit keeps a masked blur live; a SwiftUI mask renders it off screen as a flat grey box.
struct SoftBlur: UIViewRepresentable {
    var dark: Bool
    func makeUIView(context: Context) -> SoftBlurView { SoftBlurView(dark: dark) }
    func updateUIView(_ v: SoftBlurView, context: Context) { v.set(dark: dark) }
}

final class SoftBlurView: UIVisualEffectView {
    private let fade = SoftFade()
    private var dark: Bool
    init(dark: Bool) {
        self.dark = dark
        super.init(effect: UIBlurEffect(style: dark ? .systemThinMaterialDark : .systemThinMaterialLight))
        isUserInteractionEnabled = false
        mask = fade
    }
    required init?(coder: NSCoder) { nil }
    func set(dark d: Bool) {
        guard d != dark else { return }
        dark = d
        effect = UIBlurEffect(style: d ? .systemThinMaterialDark : .systemThinMaterialLight)
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        if fade.frame != bounds { fade.frame = bounds; fade.setNeedsDisplay() }
    }
}

/// An oval that is solid in the middle and fades out to its edges (CSS radial-gradient closest-side, 45% solid).
final class SoftFade: UIView {
    override init(frame: CGRect) {
        super.init(frame: frame)
        isOpaque = false
        backgroundColor = .clear
        contentMode = .redraw
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ rect: CGRect) {
        guard let ctx = UIGraphicsGetCurrentContext(), rect.width > 0, rect.height > 0 else { return }
        let colors: [CGColor] = [UIColor.black.cgColor, UIColor.black.cgColor,
                                 UIColor.black.withAlphaComponent(0.6).cgColor, UIColor.black.withAlphaComponent(0).cgColor]
        let stops: [CGFloat] = [0, 0.45, 0.7, 1]
        guard let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: stops) else { return }
        ctx.translateBy(x: rect.midX, y: rect.midY)
        ctx.scaleBy(x: rect.width / 2, y: rect.height / 2)
        ctx.drawRadialGradient(g, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
    }
}
