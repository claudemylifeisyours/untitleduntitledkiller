import SwiftUI
import Combine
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
    /// The song behind a share key, for hold to export (owner, Dec 9).
    var shareTrack: (Int) -> Track? = { _ in nil }
    /// The song an instrumental's tag jumped to: lit (the desktop's hl-new) until it plays.
    var lit: String? = nil
    /// A song let go outside this list (on another disc): the page moves it there and answers true (owner, Dec 8).
    /// The song and where the finger was, in global points.
    var onDropAway: ((String, CGPoint) -> Bool)? = nil
    /// A song held (true) or let go: the page lifts this list over the others while it is dragged.
    var onHold: ((Bool) -> Void)? = nil
    /// A held song moved (owner, Dec 9: drag between discs): the page hears where the finger is, in global points, and the
    /// song's height, and answers true while letting go there would move the song to another disc.
    var onCarry: ((CGPoint, CGFloat) -> Bool)? = nil
    /// A song from another disc's list, carried over this one (incoming): the songs here make room for it as they do for
    /// one of their own, and onGap hears the place the gap opened at, where it lands when let go.
    var carry: SongCarry = .idle
    var incoming = false
    var onGap: ((Int?) -> Void)? = nil
    @AppStorage(PageLayout.key) private var layout = PageLayout.compass
    @Environment(\.theme) private var t
    @ObservedObject private var up = Uploads.shared
    @State private var listFrame: CGRect = .zero

    @State private var live: [String]?
    @State private var held: String?
    @State private var slots: [Int: CGRect] = [:]
    @State private var frames: [String: CGRect] = [:]
    @State private var finger: CGPoint = .zero
    @State private var grabDY: CGFloat?
    @State private var start: CGPoint?
    @State private var moved = false
    /// A share key under the finger: the row does not lift for a drag, the key's hold exports (owner, Dec 9).
    @State private var shareDown: String?
    /// The held song is over another disc: it gives up its place here, so this disc closes up while that one opens a gap.
    @State private var outside = false
    /// A song let go over another disc: hidden here (no flying back to its old place) until it has left this list.
    @State private var sent: String?
    /// The gap opened for a song carried over from another disc: before this place in the list, and how tall.
    @State private var gapAt: Int?
    @State private var gapH: CGFloat = 60

    private let space = "tracklist"
    private var order: [String] { live ?? lines.map(\.id) }
    private var byId: [String: TrackLine] { Dictionary(lines.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }) }

    var body: some View {
        let map = byId
        VStack(spacing: 0) {
            ForEach(Array(order.enumerated()), id: \.element) { i, id in
                if let l = map[id] {
                    let on = held == id
                    let shut: Bool = (on && outside) || sent == id
                    let tall: CGFloat? = shut ? 0 : nil
                    let gap: CGFloat = incoming && gapAt == i ? gapH : 0
                    let coming: Double? = up.arriving[id]
                    row(l, n: (live == nil || !canReorder) ? l.n : i + 1) // a held search hit keeps its own number
                        // still being brought in: dimmed (not hollow; owner, Dec 12) with its ring, and it can't play yet
                        .opacity(coming == nil ? 1 : 0.35)
                        .overlay(alignment: .trailing) { if let c = coming { ArrivingRing(p: c).padding(.trailing, 100) } }
                        .background { if lit == id { LitRow() } }
                        .id(id) // the instrumental tag scrolls here
                        // each row's place, measured once when a song is lifted (as ReorderGrid), not on every scroll frame;
                        // also when a song from another disc comes over this list, before any gap opens
                        .background { if (held != nil || incoming) && slots.isEmpty { GeometryReader { g in Color.clear.preference(key: TrackFramesKey.self, value: [id: g.frame(in: .named(space))]) } } }
                        .background(on ? t.panel : Color.clear)
                        // over another disc the held song takes no room here (it is still drawn under the finger, from
                        // the top of its place, so it follows the finger as before)
                        .frame(height: tall, alignment: .top)
                        .opacity(sent == id ? 0 : 1)
                        .scaleEffect(on ? 1.03 : 1)
                        .shadow(color: .black.opacity(on ? 0.25 : 0), radius: on ? 10 : 0, y: on ? 4 : 0)
                        .offset(y: on && (canReorder || onCarry != nil) ? offset(id) : 0) // a list that cannot reorder never lets a song wander (owner: no moving songs in albums)
                        .zIndex(on ? 10 : 0)
                        .contentShape(Rectangle())
                        .onTapGesture { if up.arriving[id] != nil { Haptic.tick(); return }; if held == nil, let k = lines.firstIndex(where: { $0.id == id }) { onTap(k) } }
                        // VoiceOver cannot hold and slide: the same reorder, one place at a time
                        .accessibilityActions {
                            if canReorder {
                                Button("Move up") { step(id, -1) }
                                Button("Move down") { step(id, 1) }
                            }
                        }
                        .holdDrag(space: space) { phase, p in
                            switch phase {
                            case .began:
                                guard held == nil, shareDown == nil else { return }
                                lift(id); finger = p; start = p != .zero ? p : nil; moved = false
                                if p != .zero, let f = slot(of: id) { grabDY = p.y - f.midY }
                            case .changed:
                                guard held == id else { return }
                                follow(p)
                            case .cancelled, .failed:
                                // cut off (a call, a system gesture): the song never goes to another disc, the other
                                // disc's gap closes, and no menu opens
                                if outside { _ = onCarry?(CGPoint(x: -1e6, y: -1e6), 0) }
                                outside = false; moved = true
                                drop()
                            default: drop()
                            }
                        }
                        .padding(.top, gap)
                }
            }
        }
        .padding(.bottom, tailGap) // the gap after the last song
        .coordinateSpace(name: space)
        // the list's place on screen, taken when a song is lifted (the page cannot scroll while one is held)
        .background { if held != nil || incoming { GeometryReader { g in Color.clear.onAppear { placed(g.frame(in: .global)) }.onChange(of: g.frame(in: .global)) { _, f in placed(f) } } } }
        .onPreferenceChange(TrackFramesKey.self) { f in
            frames = f
            guard held != nil || incoming, slots.isEmpty, !f.isEmpty else { return }
            var s: [Int: CGRect] = [:]
            for (i, id) in order.enumerated() { if let r = f[id] { s[i] = r } }
            slots = s
        }
        .onReceive(carry.$point) { p in aim(p) }
        // the places of a list a song was carried over are known: its gap opens at once, even if the finger is still
        .onChange(of: slots.isEmpty) { _, none in if !none && held == nil { aim(carry.point) } }
        // the carried song left this list (another disc, or let go back home): its gap closes
        .onChange(of: incoming) { _, now in
            guard !now else { return }
            gapAt = nil
            if held == nil { slots = [:]; listFrame = .zero }
        }
        .onDisappear { if held != nil { drop() } }
        .onChange(of: lines.map(\.id)) { _, _ in
            if held == nil { live = nil }
            sent = nil
        }
    }

    private func row(_ l: TrackLine, n: Int) -> some View {
        let on = playingId == l.id
        // the Compact page layout (Settings › Look): smaller words and rows (owner, Dec 9)
        let small = layout == PageLayout.compact
        return HStack(spacing: small ? 10 : 14) {
            // the song that plays: the desktop's live bars in place of its number (they stop while it is paused)
            Group {
                if on { EqBars(color: t.play).accessibilityLabel("Now playing") }
                else { Text(String(n)).font(.compass(small ? 12.5 : 15, .bold).monospacedDigit()).foregroundStyle(t.ink3) }
            }
            .frame(width: small ? 20 : 24, alignment: .trailing)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(l.title).font(.compass(small ? 14.5 : 17, .bold)).foregroundStyle(on ? t.play : t.ink).lineLimit(2)
                    if l.explicit { ExplicitMark() }
                    if l.downloaded { Image(systemName: "arrow.down.circle.fill").font(.system(size: 12)).foregroundStyle(t.ink3) }
                    if l.onPhone { Image(systemName: "iphone").font(.system(size: 12, weight: .semibold)).foregroundStyle(t.ink3).accessibilityLabel("On this iPhone") }
                }
                if !l.artist.isEmpty { Text(l.artist).font(.compass(small ? 12 : 14)).foregroundStyle(t.ink2).lineLimit(1) }
            }
            // nothing behind the words: the page's solid shade (AlbumView PageShade) keeps them readable (owner, Dec 8)
            Spacer(minLength: 6)
            // no song length on the rows (owner, Dec 9)
            if let onShare, let k = lines.firstIndex(where: { $0.id == l.id }), canShare(k) {
                Button { ShareHold.tap { onShare(k) } } label: {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 16, weight: .bold)).foregroundStyle(t.ink2).frame(width: 36, height: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel("Share \(l.title)")
                .shareHold(track: shareTrack(k), col: nil) { d in shareDown = d ? l.id : nil }
            }
            Button { if let k = lines.firstIndex(where: { $0.id == l.id }) { onMenu(k) } } label: {
                Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 40, height: 44).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("More for \(l.title)")
        }
        .padding(.leading, 16).padding(.trailing, 6).frame(minHeight: small ? 48 : 56).padding(.vertical, 2)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line).frame(height: 1).padding(.leading, small ? 46 : 54) }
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
        onHold?(true)
    }
    /// Move up / Move down: the song swaps places with its neighbour.
    private func step(_ id: String, _ d: Int) {
        var o = order
        guard let i = o.firstIndex(of: id), o.indices.contains(i + d) else { return }
        o.swapAt(i, i + d)
        live = o
        onReorder(o)
        Task { @MainActor in try? await Task.sleep(for: .seconds(3)); if held == nil { live = nil } }
    }
    /// The held song follows the finger. Over its own list the others move out of its way; over another disc (onCarry) it
    /// gives up its place here and that disc makes room for it instead (owner, Dec 9).
    private func follow(_ p: CGPoint) {
        guard let h = held else { return }
        if start == nil { start = p }
        if grabDY == nil, let f = slot(of: h) { grabDY = p.y - f.midY }
        if let s0 = start, hypot(p.x - s0.x, p.y - s0.y) > 10 { moved = true }
        finger = p
        guard moved else { return }
        if let onCarry {
            let g = CGPoint(x: listFrame.minX + p.x, y: listFrame.minY + p.y)
            let tall: CGFloat = slot(of: h)?.height ?? 60
            let away = onCarry(g, tall)
            if away != outside { withAnimation(.spring(duration: 0.25, bounce: 0.12)) { outside = away } }
        }
        if canReorder && !outside { hover(p.y) }
    }
    private var tailGap: CGFloat { incoming && gapAt == order.count ? gapH : 0 }
    private func placed(_ f: CGRect) {
        listFrame = f
        if incoming && held == nil { aim(carry.point) }
    }
    /// A song from another disc over this list: a gap opens where it would land and the songs below slide down to make
    /// room, as they do for a song of this list, with a tick each time the gap moves (owner, Dec 9: "add collision
    /// between tracks"). The places are those measured before the gap opened, so the gap never chases itself.
    private func aim(_ p: CGPoint?) {
        guard incoming, held == nil, let p, !slots.isEmpty, listFrame != .zero else { return }
        let y: CGFloat = p.y - listFrame.minY
        let g: Int = slots.values.filter { $0.midY < y }.count
        guard g != gapAt else { return }
        if gapAt != nil { Haptic.tick() } // the first gap comes with the page's haptic for reaching this disc
        gapH = carry.height
        withAnimation(.spring(duration: 0.25, bounce: 0.12)) { gapAt = g }
        onGap?(g)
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
        let o = live, still = !moved, over = moved && outside
        Haptic.tap()
        withAnimation(.spring(duration: 0.28, bounce: 0.15)) { held = nil; grabDY = nil; outside = false }
        dragging = false; start = nil; moved = false; slots = [:]
        // let go over another disc: the song goes to that disc, at the gap it opened there, and this list keeps its order.
        // Asked before onHold(false), while the page still knows the disc and the gap.
        let at = CGPoint(x: listFrame.minX + finger.x, y: listFrame.minY + finger.y)
        let gone: Bool = over && (onDropAway?(h, at) ?? false)
        if gone { sent = h }
        onHold?(false)
        if gone {
            live = nil
            Task { @MainActor in try? await Task.sleep(for: .seconds(3)); sent = nil } // the move did not take: it shows again
            return
        }
        if let o, o != lines.map(\.id) {
            onReorder(o) // the new order stays shown until the list comes back in it (or 3 s, if the change didn't take)
            Task { @MainActor in try? await Task.sleep(for: .seconds(3)); if held == nil { live = nil } }
            return
        }
        live = nil
        if still, let k = lines.firstIndex(where: { $0.id == h }) { onMenu(k) }
    }
}

/// A song carried from one disc's list over another's (owner, Dec 9): where the finger is, in global points, while it
/// is over another disc, and the song's height, the gap that disc opens. AlbumView keeps it in @State without observing
/// it and the lists listen with onReceive (as PlayerPull), so a move of the finger never redraws the whole page.
final class SongCarry: ObservableObject {
    /// For lists that never take a song from another disc.
    static let idle = SongCarry()
    @Published var point: CGPoint?
    /// Not published: read when the gap opens.
    var height: CGFloat = 60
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



/// A small ring filling as a song's audio is copied in.
struct ArrivingRing: View {
    var p: Double
    @Environment(\.theme) private var t
    var body: some View {
        ZStack {
            Circle().stroke(t.ink.opacity(0.18), lineWidth: 2)
            Circle().trim(from: 0, to: max(0.04, min(1, p))).stroke(t.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round)).rotationEffect(.degrees(-90))
        }
        .frame(width: 18, height: 18)
        .animation(.linear(duration: 0.15), value: p)
        .accessibilityLabel("Coming in")
    }
}
