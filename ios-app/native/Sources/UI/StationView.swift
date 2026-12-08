import SwiftUI
import WebKit

/// Compass Station: the games. Flappy Jesse is a web page bundled in Resources/Station; First Flight is native
/// (UI/FirstFlight, SceneKit). A plain list of the
/// games; each plays on the whole screen with no console drawn around it (owner, Dec 7). The list shows upright; a game
/// plays in landscape, so the app turns landscape on when one starts and back to portrait when it ends, and only then,
/// until the phone is turned, a prompt asks (owner, Dec 8: simpler).
struct StationView: View {
    var close: () -> Void
    @State private var portrait = true
    @State private var game: String?
    private static let games: [(page: String, title: String, sym: String)] = [
        ("games/flappy.html", "Flappy Jesse", "bird.fill"),
        (FirstFlight.id, "First Flight", "airplane")]

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .topLeading) {
                Color(red: 0.024, green: 0.031, blue: 0.047).ignoresSafeArea()
                if game == FirstFlight.id { FirstFlightView().ignoresSafeArea() }
                else if let game { StationWeb(page: game).ignoresSafeArea().id(game) } else { picker }
                if portrait && game != nil { RotatePrompt() }
                Button { if game != nil { game = nil; turn(.portrait) } else { shut() } } label: {
                    Image(systemName: game != nil ? "chevron.left" : "xmark").font(.system(size: 17, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 40, height: 40).background(Circle().fill(Color.black.opacity(0.55)))
                        .overlay(Circle().stroke(Color.white.opacity(0.35)))
                }
                .padding(.leading, 12).padding(.top, 8)
                .accessibilityLabel(game != nil ? "Back to the games" : "Close Compass Station")
            }
            .onAppear { portrait = g.size.height > g.size.width }
            .onChange(of: g.size) { _, s in portrait = s.height > s.width }
        }
        .statusBarHidden()
        .persistentSystemOverlays(.hidden)
    }

    private var picker: some View {
        VStack(spacing: 18) {
            Text("Compass Station").font(.compass(26, .heavy)).foregroundStyle(Color(red: 0.933, green: 0.953, blue: 0.98))
            // upright: the games one under the other; turned: side by side
            let layout: AnyLayout = portrait ? AnyLayout(VStackLayout(spacing: 16)) : AnyLayout(HStackLayout(spacing: 16))
            layout {
                ForEach(Self.games, id: \.page) { gm in
                    Button { game = gm.page; turn(.landscape) } label: {
                        VStack(spacing: 10) {
                            Image(systemName: gm.sym).font(.system(size: 40, weight: .semibold))
                            Text(gm.title).font(.compass(20, .bold))
                        }
                        .foregroundStyle(Color(red: 0.933, green: 0.953, blue: 0.98))
                        .frame(width: 200, height: 150)
                        .background(RoundedRectangle(cornerRadius: 18).fill(Color(red: 0.059, green: 0.075, blue: 0.102)))
                        .overlay(RoundedRectangle(cornerRadius: 18).stroke(Color(red: 0.47, green: 0.737, blue: 1).opacity(0.6), lineWidth: 1.5))
                    }.buttonStyle(.plain).accessibilityLabel("Play \(gm.title)")
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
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

/// The id First Flight has in the games list (it is not a page).
enum FirstFlight { static let id = "native:first-flight" }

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

/// A game page from Station/ in the app bundle, with read access to the whole Station folder.
private struct StationWeb: UIViewRepresentable {
    var page: String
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
            web.loadFileURL(folder.appendingPathComponent(page), allowingReadAccessTo: folder)
        }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}
