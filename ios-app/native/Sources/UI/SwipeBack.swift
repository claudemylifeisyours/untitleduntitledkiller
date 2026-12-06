import UIKit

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
    }

    public func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        guard viewControllers.count > 1, transitionCoordinator == nil else { return g !== interactivePopGestureRecognizer && g !== fullSwipe }
        if g === fullSwipe, let pan = g as? UIPanGestureRecognizer {
            // only a rightward, mostly sideways swipe: up and down stays the scroll
            let v = pan.velocity(in: view)
            return v.x > 0 && abs(v.x) > abs(v.y) * 1.2
        }
        return true
    }

    /// The back swipe runs alongside the page's scroll (a scroll under the finger never blocks it).
    public func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        g === fullSwipe && other is UIPanGestureRecognizer && other.view is UIScrollView && !(other.view is UITextView)
    }
}

import SwiftUI

/// Swipe right from anywhere to leave a full-screen screen (Messages, a chat, the editor), as on a pushed page (owner:
/// "I should be able to hold and swipe out from anywhere"). The screen follows the finger; let go past a third of the
/// width (or with a quick flick) and it leaves, otherwise it springs back. Up and down stays the scroll.
struct SwipeOut: ViewModifier {
    var action: () -> Void
    @State private var dx: CGFloat = 0
    @State private var engaged: Bool?
    func body(content: Content) -> some View {
        GeometryReader { g in
            content
                .offset(x: dx)
                .simultaneousGesture(
                    DragGesture(minimumDistance: 14, coordinateSpace: .global)
                        .onChanged { v in
                            if engaged == nil { engaged = v.translation.width > 0 && abs(v.translation.width) > abs(v.translation.height) * 1.3 }
                            guard engaged == true else { return }
                            dx = max(0, v.translation.width)
                        }
                        .onEnded { v in
                            defer { engaged = nil }
                            guard engaged == true else { return }
                            let w = g.size.width
                            if dx > w / 3 || v.predictedEndTranslation.width > w * 0.6 {
                                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                withAnimation(.easeOut(duration: 0.2)) { dx = w }
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { action(); dx = 0 }
                            } else {
                                withAnimation(.spring(duration: 0.3)) { dx = 0 }
                            }
                        })
        }
    }
}

extension View {
    func swipeOut(_ action: @escaping () -> Void) -> some View { modifier(SwipeOut(action: action)) }
}
