import UIKit
import UIKit.UIGestureRecognizerSubclass

/// Swipe right from anywhere on a screen to go back (owner: "should be able to swipe outta pages from a wider range"),
/// not only from the left edge. The app hides the system navigation bar on its pages, and iOS turns the edge swipe off
/// with it; this keeps the edge swipe on and adds a full-width one that drives the same back animation, so the page
/// follows the finger and can be let go halfway to stay.
extension UINavigationController: @retroactive UIGestureRecognizerDelegate {
    private static var fullKey = 0
    private var fullSwipe: UIPanGestureRecognizer? {
        get { objc_getAssociatedObject(self, &Self.fullKey) as? UIPanGestureRecognizer }
        set { objc_setAssociatedObject(self, &Self.fullKey, newValue, .OBJC_ASSOCIATION_RETAIN_NONATOMIC) }
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        guard let pop = interactivePopGestureRecognizer else { return }
        pop.delegate = self
        // the same targets as the edge swipe, so the full-width swipe plays the system's own back transition
        if fullSwipe == nil, let targets = pop.value(forKey: "targets") {
            let pan = UIPanGestureRecognizer()
            pan.setValue(targets, forKey: "targets")
            pan.delegate = self
            pan.maximumNumberOfTouches = 1
            view.addGestureRecognizer(pan)
            fullSwipe = pan
        }
        // once the page follows the finger sideways, it no longer moves up or down (owner)
        pop.addTarget(self, action: #selector(compassHoldScroll(_:)))
        fullSwipe?.addTarget(self, action: #selector(compassHoldScroll(_:)))
    }

    @objc private func compassHoldScroll(_ g: UIGestureRecognizer) { if g.state == .began { AxisLock.holdScroll(under: g) } }

    public func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        guard viewControllers.count > 1, transitionCoordinator == nil else { return g !== interactivePopGestureRecognizer && g !== fullSwipe }
        if g === fullSwipe, let pan = g as? UIPanGestureRecognizer {
            // only a rightward, mostly sideways swipe: up and down stays the scroll
            let v = pan.velocity(in: view)
            return v.x > 0 && abs(v.x) > abs(v.y) * 1.2 && !AxisLock.scrolling(under: g)
        }
        return !AxisLock.scrolling(under: g) // a page already scrolling up or down does not start going back
    }

    /// The back swipe runs alongside the page's scroll (a scroll under the finger never blocks it).
    public func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        g === fullSwipe && other is UIPanGestureRecognizer && other.view is UIScrollView && !(other.view is UITextView)
    }
}

/// One direction at a time (owner: "vertical movement should be disabled when sliding horizontal. vice versa"). A
/// sideways gesture that starts stops the scroll under the finger where it is; a scroll already moving up or down keeps
/// the finger, and no sideways gesture starts while it does.
enum AxisLock {
    /// The scroll views under the gesture's finger, innermost first (a text view's own scroll is left alone).
    static func scrollViews(under g: UIGestureRecognizer) -> [UIScrollView] {
        guard let w = g.view?.window else { return [] }
        var v = w.hitTest(g.location(in: w), with: nil)
        var out: [UIScrollView] = []
        while let x = v { if let s = x as? UIScrollView, !(s is UITextView) { out.append(s) }; v = x.superview }
        return out
    }
    /// A scroll under the finger is already being dragged.
    static func scrolling(under g: UIGestureRecognizer) -> Bool { scrollViews(under: g).contains { $0.isDragging } }
    /// The scroll under the finger lets go of it and stays where it is (turning its pan off and on cancels it).
    static func holdScroll(under g: UIGestureRecognizer) {
        for s in scrollViews(under: g) { let p = s.panGestureRecognizer; if p.isEnabled { p.isEnabled = false; p.isEnabled = true } }
    }
}

import SwiftUI

/// Swipe right from anywhere to leave a full-screen screen (Messages, a chat, the editor), as on a pushed page (owner:
/// "I should be able to hold and swipe out from anywhere"). The screen follows the finger; let go past a third of the
/// width (or with a quick flick) and it leaves, otherwise it springs back. Up and down stays the scroll: this is a UIKit
/// pan that only starts on a rightward, mostly sideways swipe and runs alongside the scroll (a SwiftUI DragGesture
/// around a ScrollView held back vertical swipes; owner: "scrolling still broken").
struct SwipeOut: ViewModifier {
    var action: () -> Void
    @State private var dx: CGFloat = 0
    func body(content: Content) -> some View {
        GeometryReader { g in
            content
                .offset(x: dx)
                .sideSwipe { phase, tx, vx in
                    let w = g.size.width
                    switch phase {
                    case .began, .changed: dx = max(0, tx)
                    case .ended:
                        if dx > w / 3 || vx > 900 {
                            UIImpactFeedbackGenerator(style: .light).impactOccurred()
                            withAnimation(.easeOut(duration: 0.2)) { dx = w }
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { action(); dx = 0 }
                        } else { withAnimation(.spring(duration: 0.3)) { dx = 0 } }
                    default: withAnimation(.spring(duration: 0.3)) { dx = 0 }
                    }
                }
        }
    }
}

extension View {
    /// iOS 18 and later: the UIKit pan below. iOS 17: a SwiftUI drag alongside (as before).
    @ViewBuilder func sideSwipe(_ action: @escaping (UIGestureRecognizer.State, CGFloat, CGFloat) -> Void) -> some View {
        if #available(iOS 18.0, *) { gesture(SideSwipe(action: action)) }
        else {
            simultaneousGesture(DragGesture(minimumDistance: 14, coordinateSpace: .global)
                .onChanged { v in if v.translation.width > 0 && abs(v.translation.width) > abs(v.translation.height) * 1.3 { action(.changed, v.translation.width, 0) } }
                .onEnded { v in
                    let side = v.translation.width > 0 && abs(v.translation.width) > abs(v.translation.height) * 1.3 // up and down never leaves
                    action(.ended, side ? v.translation.width : 0, side ? (v.predictedEndTranslation.width - v.translation.width) * 4 : 0) })
        }
    }
    /// A sideways flick either way (left or right), mostly sideways, that never blocks a scroll: `done` gets +1 for a
    /// flick to the right and -1 for one to the left. Used to switch between two tabs (Library: Projects | Albums).
    @ViewBuilder func flickSideways(_ done: @escaping (Int) -> Void) -> some View {
        let end: (CGFloat, CGFloat) -> Void = { dx, vx in if abs(dx) > 60 || abs(vx) > 600 { done((dx + vx * 0.1) > 0 ? 1 : -1) } }
        if #available(iOS 18.0, *) { gesture(SideSwipe(action: { st, dx, vx in if st == .ended { end(dx, vx) } }, both: true)) }
        else {
            simultaneousGesture(DragGesture(minimumDistance: 14, coordinateSpace: .global)
                .onEnded { v in if abs(v.translation.width) > abs(v.translation.height) * 1.3 { end(v.translation.width, (v.predictedEndTranslation.width - v.translation.width) * 4) } })
        }
    }
    /// Any touch calls `onTouch` without taking the touch (iOS 18 and later); iOS 17 keeps the SwiftUI drag.
    @ViewBuilder func touchWatch(_ onTouch: @escaping () -> Void) -> some View {
        if #available(iOS 18.0, *) { gesture(TouchWatch(onTouch: onTouch)) }
        else { simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in onTouch() }) }
    }
}

/// A one-finger pan that begins only when moving right and mostly sideways, and never blocks a scroll view.
@available(iOS 18.0, *)
struct SideSwipe: UIGestureRecognizerRepresentable {
    var action: (UIGestureRecognizer.State, CGFloat, CGFloat) -> Void
    var both = false // true: left as well as right
    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let g = UIPanGestureRecognizer()
        g.maximumNumberOfTouches = 1
        g.delegate = context.coordinator
        return g
    }
    func handleUIGestureRecognizerAction(_ g: UIPanGestureRecognizer, context: Context) {
        if g.state == .began { AxisLock.holdScroll(under: g) }
        action(g.state, g.translation(in: nil).x, g.velocity(in: nil).x)
    }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator(both: both) }
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        let both: Bool
        init(both: Bool) { self.both = both }
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let p = g as? UIPanGestureRecognizer else { return false }
            let v = p.velocity(in: nil)
            return (both || v.x > 0) && abs(v.x) > abs(v.y) * 1.3 && !AxisLock.scrolling(under: g)
        }
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }
}

/// Notes that the screen was touched without taking the touch from anything (buttons, scrolls, sliders keep it).
@available(iOS 18.0, *)
struct TouchWatch: UIGestureRecognizerRepresentable {
    var onTouch: () -> Void
    func makeUIGestureRecognizer(context: Context) -> TouchSeen {
        let g = TouchSeen(); g.cancelsTouchesInView = false; g.delaysTouchesBegan = false; g.delaysTouchesEnded = false
        g.onTouch = onTouch; g.delegate = context.coordinator
        return g
    }
    func updateUIGestureRecognizer(_ g: TouchSeen, context: Context) { g.onTouch = onTouch }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }
}

final class TouchSeen: UIGestureRecognizer {
    var onTouch: (() -> Void)?
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) { onTouch?(); state = .failed }
}

extension View {
    func swipeOut(_ action: @escaping () -> Void) -> some View { modifier(SwipeOut(action: action)) }
}
