import SwiftUI
import WebKit

/// Compass Station: the KGB games console (Flappy Jesse, First Flight and the media apps), a web page bundled in
/// Resources/Station and shown full screen. It plays in landscape (owner), so the app turns landscape on while it is
/// open and back to portrait when it closes; until the phone is turned, a prompt asks for it.
struct StationView: View {
    var close: () -> Void
    @State private var portrait = true

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .topLeading) {
                Color.black.ignoresSafeArea()
                StationWeb().ignoresSafeArea()
                if portrait { RotatePrompt() }
                Button(action: shut) {
                    Image(systemName: "xmark").font(.system(size: 17, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 40, height: 40).background(Circle().fill(Color.black.opacity(0.55)))
                        .overlay(Circle().stroke(Color.white.opacity(0.35)))
                }
                .padding(.leading, 12).padding(.top, 8)
                .accessibilityLabel("Close Compass Station")
            }
            .onAppear { portrait = g.size.height > g.size.width }
            .onChange(of: g.size) { _, s in portrait = s.height > s.width }
        }
        .statusBarHidden()
        .persistentSystemOverlays(.hidden)
        .onAppear { turn(.landscape) }
    }

    private func shut() {
        turn(.portrait)
        close()
    }

    /// Lets the window turn to `mask` and asks it to (iOS 16 and later).
    private func turn(_ mask: UIInterfaceOrientationMask) {
        AppDelegate.orientations = mask
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        scene?.windows.first?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
        scene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { _ in }
    }
}

/// Shown while the phone is still upright.
private struct RotatePrompt: View {
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "rotate.right").font(.system(size: 44, weight: .semibold))
            Text("Rotate your phone").font(.compass(22, .bold))
            Text("Compass Station plays in landscape.").font(.compass(15)).foregroundStyle(.white.opacity(0.7))
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.opacity(0.92).ignoresSafeArea())
    }
}

/// The page itself: Station/index.html from the app bundle, with read access to the whole Station folder.
private struct StationWeb: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.bounces = false
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        if let folder = Bundle.main.url(forResource: "Station", withExtension: nil) {
            web.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo: folder)
        }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}
