import SwiftUI
import Capacitor
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The app's web view: registers Compass's own native plugin and makes the web view feel native
/// (no rubber-band bounce on the page itself, no link previews, no system back-swipe: the page has its own edge swipe).
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CompassNativePlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let bg = UIColor(red: 6 / 255, green: 8 / 255, blue: 12 / 255, alpha: 1)
        view.backgroundColor = bg
        webView?.isOpaque = false
        webView?.backgroundColor = bg
        webView?.scrollView.backgroundColor = bg
        webView?.scrollView.bounces = false
        webView?.scrollView.alwaysBounceVertical = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        webView?.allowsBackForwardNavigationGestures = false
        webView?.allowsLinkPreview = false
    }
}
