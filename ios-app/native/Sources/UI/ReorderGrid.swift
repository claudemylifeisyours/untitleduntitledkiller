import SwiftUI
import UIKit

/// A two-column grid you rearrange by hand (owner: hold a project or album, feel the tap, slide it; the others move
/// out of its way). Hold 0.35 s: the card lifts with a haptic and follows the finger. Passing over another card moves
/// it into that place, with a tick. Letting go drops it there. A tap opens the card. Locked ids (the Converted by
/// Compass folder) stay where they are.
struct ReorderGrid<Item: Identifiable, Cell: View>: View where Item.ID == String {
    var items: [Item]
    /// 2 for the grid, 1 for the Library's list view
    var columns = 2
    var locked: Set<String> = []
    var dragging: Binding<Bool>
    var onTap: (Item) -> Void
    var onReorder: ([String]) -> Void
    /// Drop one card onto the middle of another (owner): a folder is made of the two, or the card goes into the folder.
    /// Return true when the pair can be joined (both projects, or a project onto a folder).
    var canMerge: (String, String) -> Bool = { _, _ in false }
    var onMerge: (String, String) -> Void = { _, _ in }
    /// What the card under a held card shows while they are about to be joined (owner: it turns into the folder, with
    /// the held card's cover going in next to its own). Given the card under the finger and the held card.
    var mergeCell: ((Item, Item) -> AnyView)? = nil
    /// Held and let go without sliding (owner: menus like every other version): the card's menu, as on the iPhone's Home Screen.
    var onHold: (Item) -> Void = { _ in }
    @ViewBuilder var cell: (Item) -> Cell

    @State private var live: [String]?
    @State private var held: String?
    /// Every place in the grid, measured once when a card is lifted (the places stay put while cards move between them;
    /// the scroll is held still while dragging).
    @State private var slots: [Int: CGRect] = [:]
    @State private var frames: [String: CGRect] = [:]
    @State private var finger: CGPoint = .zero
    @State private var grab: CGSize?
    @State private var merge: String?
    @State private var pending: (String, Bool)?
    @State private var wait: Task<Void, Never>?
    @State private var start: CGPoint?
    @State private var moved = false

    private let space = "reorder"
    private var order: [String] { live ?? items.map(\.id) }
    private var byId: [String: Item] { Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }) }

    var body: some View {
        let map = byId
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: columns), spacing: columns == 1 ? 10 : 14) { // the desktop's phone grid
            ForEach(order, id: \.self) { id in
                if let it = map[id] {
                    let on = held == id
                    Group {
                        if merge == id, let h = held, let hi = map[h], let mc = mergeCell { mc(it, hi) } else { cell(it) }
                    }
                        .background { if held != nil && slots.isEmpty { GeometryReader { g in Color.clear.preference(key: FramesKey.self, value: [id: g.frame(in: .named(space))]) } } }
                        .contentShape(Rectangle())
                                                .scaleEffect(on ? (merge != nil ? 0.42 : 1.06) : merge == id ? 1.05 : 1)
                        .opacity(held != nil && !on && merge != id ? 0.85 : 1)
                        .offset(on ? offset(id) : .zero)
                        .zIndex(on ? 10 : 0)
                        .animation(.spring(duration: 0.22), value: merge)
                        .onTapGesture { if held == nil { onTap(it) } }
                        // a UIKit hold that never takes the touch from the scroll (SwiftUI's long press inside a
                        // scroll view held every swipe back; owner: "scrolling still broken")
                        .holdDrag(space: space) { phase, p in
                            guard !locked.contains(id) else { return }
                            switch phase {
                            case .began: if held == nil { lift(id); finger = p; start = p != .zero ? p : nil; moved = false; if p != .zero, let f = slot(of: id) { grab = CGSize(width: p.x - f.midX, height: p.y - f.midY) } }
                            case .changed:
                                guard held == id else { return }
                                if grab == nil, let f = slot(of: id) { grab = CGSize(width: p.x - f.midX, height: p.y - f.midY) }
                                if start == nil { start = p }
                                if let s0 = start, hypot(p.x - s0.x, p.y - s0.y) > 12 { moved = true }
                                finger = p; if moved { hover(p) }
                            default: drop()
                            }
                        }
                }
            }
        }
        .coordinateSpace(name: space)
        .onDisappear { if held != nil { drop() } } // never leave the Library's scroll switched off
        .onPreferenceChange(FramesKey.self) { f in
            frames = f
            // the places by position in the order, from where the cards sat when one was lifted
            guard held != nil, slots.isEmpty, !f.isEmpty else { return }
            var s: [Int: CGRect] = [:]
            for (i, id) in order.enumerated() { if let r = f[id] { s[i] = r } }
            slots = s
        }
    }

    private func slot(of id: String) -> CGRect? { order.firstIndex(of: id).flatMap { slots[$0] } }

    /// The finger, less where it took hold of the card, less the card's place in the grid.
    private func offset(_ id: String) -> CGSize {
        guard let f = slot(of: id), let g = grab else { return .zero }
        return CGSize(width: finger.x - f.midX - g.width, height: finger.y - f.midY - g.height)
    }

    private func lift(_ id: String) {
        Haptic.hold()
        live = items.map(\.id); grab = nil; slots = [:]; merge = nil; pending = nil
        withAnimation(.spring(duration: 0.22)) { held = id }
        dragging.wrappedValue = true
    }

    /// Over a card that can be joined (owner: "mad hard to make a folder"): the held card's middle, or the finger, on most
    /// of it (all but a thin rim) lights it up at once, and letting go makes the folder; it stays lit while the held card
    /// is anywhere on it. Only a pause on the rim trades places, so going towards a card never pushes it away first.
    /// Over a card that cannot be joined: the cards trade places after a short wait, as before.
    private func hover(_ p: CGPoint) {
        guard let h = held, let o = live else { settle(nil); return }
        // where the held card itself is (the finger may hold it by a corner)
        let mid = grab.map { CGPoint(x: p.x - $0.width, y: p.y - $0.height) } ?? p
        func card(at q: CGPoint, pad: CGFloat = 0) -> (String, CGRect)? {
            guard let (i, r) = slots.first(where: { $0.value.insetBy(dx: -pad, dy: -pad).contains(q) }), i < o.count else { return nil }
            let id = o[i]
            return id == h || locked.contains(id) ? nil : (id, r)
        }
        // already lit: it stays lit while the held card's middle is anywhere on that card (or just off its edge)
        if let m = merge, [card(at: mid, pad: 14)?.0, card(at: p, pad: 14)?.0].contains(m) { return }
        func inner(_ q: CGPoint) -> String? {
            guard let (id, r) = card(at: q), canMerge(h, id),
                  r.insetBy(dx: r.width * 0.12, dy: r.height * 0.12).contains(q) else { return nil }
            return id
        }
        if let id = inner(mid) ?? inner(p) {
            if merge != nil && merge != id { merge = nil }
            if let pd = pending, pd.0 == id, pd.1 { return }
            settle((id, true)); return
        }
        guard let (target, _) = card(at: mid) else { settle(nil); return }
        if merge != nil { merge = nil }
        if let pd = pending, pd.0 == target, !pd.1 { return }
        settle((target, false))
    }

    private func settle(_ next: (String, Bool)?) {
        wait?.cancel(); pending = next
        guard let (target, middle) = next else { if merge != nil { merge = nil }; return }
        // joining lights up quickly; trading places with a card that could be joined waits longer, so passing over
        // its rim on the way to its middle never moves it
        let ms = middle ? 200 : canMerge(held ?? "", target) ? 420 : 160
        wait = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(ms))
            guard !Task.isCancelled, let pd = pending, pd.0 == target, pd.1 == middle, let h = held, var o = live else { return }
            pending = nil
            if middle {
                if Haptic.on { UIImpactFeedbackGenerator(style: .rigid).impactOccurred() }
                merge = target
            } else if let from = o.firstIndex(of: h), let to = o.firstIndex(of: target) {
                o.remove(at: from); o.insert(h, at: to)
                Haptic.tick()
                withAnimation(.spring(duration: 0.28, bounce: 0.15)) { live = o }
            }
        }
    }

    private func drop() {
        guard let h = held else { return }
        // let go squarely on a card that can be joined, before it had time to light up: still a folder
        let quick: String? = if let pd = pending, pd.1 { pd.0 } else { nil }
        wait?.cancel(); wait = nil; pending = nil
        let o = live, m = merge ?? quick, still = !moved
        start = nil; moved = false
        Haptic.tap()
        withAnimation(.spring(duration: 0.3, bounce: 0.2)) { held = nil; grab = nil; merge = nil }
        dragging.wrappedValue = false
        live = nil; frames = [:]; slots = [:]
        if let m { onMerge(h, m); return }
        if let o, o != items.map(\.id) { onReorder(o); return }
        if still, let it = byId[h] { onHold(it) }
    }
}

/// Hold 0.35 s, then slide: a UIKit long press that lets the scroll view have every swipe that starts moving first.
@available(iOS 18.0, *)
struct HoldDrag: UIGestureRecognizerRepresentable {
    var space: String
    var action: (UIGestureRecognizer.State, CGPoint) -> Void
    func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer {
        let g = UILongPressGestureRecognizer()
        g.minimumPressDuration = 0.35
        g.allowableMovement = 10
        g.delegate = context.coordinator
        return g
    }
    func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {
        action(g.state, context.converter.location(in: .named(space)))
    }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }
}

extension View {
    /// The UIKit hold on iOS 18 and later; before that, SwiftUI's long press and drag.
    @ViewBuilder func holdDrag(space: String, _ action: @escaping (UIGestureRecognizer.State, CGPoint) -> Void) -> some View {
        if #available(iOS 18.0, *) { gesture(HoldDrag(space: space, action: action)) }
        else {
            simultaneousGesture(LongPressGesture(minimumDuration: 0.35).sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .named(space)))
                .onChanged { v in if case .second(true, let d) = v, let d { action(.changed, d.location) } else if case .second(true, nil) = v { action(.began, .zero) } }
                .onEnded { _ in action(.ended, .zero) })
        }
    }
}

private struct FramesKey: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) { value.merge(nextValue()) { $1 } }
}

/// Your own order of the Library, kept on this phone per shelf. New ones (not in it yet) come first, newest first.
/// PLACEHOLDER: not yet shared with your other devices; needs a library-order op on the server (asked of Cosmo).
enum LibraryOrder {
    static func get(_ shelf: String) -> [String] { UserDefaults.standard.stringArray(forKey: "lib.order." + shelf) ?? [] }
    static func set(_ shelf: String, _ ids: [String]) { UserDefaults.standard.set(ids, forKey: "lib.order." + shelf) }
    static func apply<T: Identifiable>(_ shelf: String, _ items: [T]) -> [T] where T.ID == String {
        let saved = get(shelf), at = Dictionary(saved.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        let fresh = items.filter { at[$0.id] == nil }, kept = items.filter { at[$0.id] != nil }.sorted { at[$0.id]! < at[$1.id]! }
        return fresh + kept
    }
}
