import UIKit

/// Grab the left edge and drag to go back (owner: "swiping is grabbing and holding the edge and dragging out of it").
/// The app hides the system navigation bar on its pages, and iOS turns the edge swipe off with it; this keeps it on
/// whenever there is a screen to go back to.
extension UINavigationController: @retroactive UIGestureRecognizerDelegate {
    override open func viewDidLoad() {
        super.viewDidLoad()
        interactivePopGestureRecognizer?.delegate = self
    }
    public func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        g === interactivePopGestureRecognizer ? viewControllers.count > 1 : true
    }
}
