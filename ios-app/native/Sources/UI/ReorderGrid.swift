import SwiftUI
import UIKit

/// A two-column grid you rearrange by hand (owner: hold a project or album, feel the tap, slide it; the others move
/// out of its way). Hold 0.35 s: the card lifts with a haptic and follows the finger. Passing over another card moves
/// it into that place, with a tick. Letting go drops it there. A tap opens the card. Locked ids (the Converted by
/// Compass folder) stay where they are.
struct ReorderGrid<Item: Identifiable, Cell: View>: View where Item.ID == String {
    var items: [Item]
    var locked: Set<String> = []
    var dragging: Binding<Bool>
    var onTap: (Item) -> Void
    var onReorder: ([String]) -> Void
    @ViewBuilder var cell: (Item) -> Cell

    @State private var live: [String]?
    @State private var held: String?
    @State private var frames: [String: CGRect] = [:]
    @State private var finger: CGPoint = .zero
    @State private var grab: CGSize?
    /// True while a card is held; it goes back to false however the gesture ends, even when the system cancels it
    /// (onEnded does not run then, and the card stayed lifted).
    @GestureState private var pressing = false

    private let space = "reorder"
    private var order: [String] { live ?? items.map(\.id) }
    private var byId: [String: Item] { Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }) }

    var body: some View {
        let map = byId // made once per render, not once per card
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 18) {
            ForEach(order, id: \.self) { id in
                if let it = map[id] {
                    let on = held == id
                    cell(it)
                        // card places are measured only while a card is held: measuring them on every scroll frame
                        // redrew the whole grid each frame and made scrolling stall (owner)
                        .background { if held != nil { GeometryReader { g in Color.clear.preference(key: FramesKey.self, value: [id: g.frame(in: .named(space))]) } } }
                        .contentShape(Rectangle())
                        .scaleEffect(on ? 1.06 : 1)
                        .opacity(held != nil && !on ? 0.85 : 1)
                        .offset(on ? offset(id) : .zero)
                        .zIndex(on ? 10 : 0)
                        .onTapGesture { if held == nil { onTap(it) } }
                        .gesture(press(id), including: locked.contains(id) ? .subviews : .all)
                }
            }
        }
        .coordinateSpace(name: space)
        .onPreferenceChange(FramesKey.self) { frames = $0 }
        .onChange(of: pressing) { _, now in if !now { drop() } }
    }

    /// The finger, less where it took hold of the card, less the card's current place.
    private func offset(_ id: String) -> CGSize {
        guard let f = frames[id], let g = grab else { return .zero }
        return CGSize(width: finger.x - f.midX - g.width, height: finger.y - f.midY - g.height)
    }

    private func press(_ id: String) -> some Gesture {
        LongPressGesture(minimumDuration: 0.35)
            .sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .named(space)))
            .updating($pressing) { v, state, _ in if case .second(true, _) = v { state = true } }
            .onChanged { v in
                guard case .second(true, let d) = v else { return }
                if held == nil { lift(id) }
                guard let d else { return }
                if grab == nil, let f = frames[id] { grab = CGSize(width: d.startLocation.x - f.midX, height: d.startLocation.y - f.midY) }
                finger = d.location
                slide(to: d.location)
            }
            .onEnded { _ in drop() }
    }

    private func lift(_ id: String) {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        live = items.map(\.id); grab = nil
        withAnimation(.spring(duration: 0.22)) { held = id }
        dragging.wrappedValue = true
    }

    private func slide(to p: CGPoint) {
        guard let h = held, var o = live,
              let target = frames.first(where: { $0.key != h && !locked.contains($0.key) && $0.value.contains(p) })?.key,
              let from = o.firstIndex(of: h), let to = o.firstIndex(of: target) else { return }
        o.remove(at: from); o.insert(h, at: to)
        UISelectionFeedbackGenerator().selectionChanged()
        withAnimation(.spring(duration: 0.28, bounce: 0.15)) { live = o }
    }

    private func drop() {
        guard held != nil else { return }
        let o = live
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        withAnimation(.spring(duration: 0.3, bounce: 0.2)) { held = nil; grab = nil }
        dragging.wrappedValue = false
        if let o, o != items.map(\.id) { onReorder(o) }
        live = nil; frames = [:]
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
