import SwiftUI

@main
struct CompassApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var auth = Auth.shared
    @StateObject private var themes = ThemeStore.shared
    @StateObject private var library = Library.shared
    @StateObject private var offline = Offline.shared
    @StateObject private var mode = AppMode.shared
    @StateObject private var profiles = ProfileStore.shared
    @StateObject private var tester = TesterStore.shared
    @Environment(\.scenePhase) private var phase

    /// A signed-in account whose profile has no username chooses one before anything else (owner, Dec 10). Only once the
    /// profile is known: offline or before it loads, the app opens as usual.
    private var needsHandle: Bool {
        guard let u = auth.user, !auth.guest, let p = profiles.profile, p.uid == u.uid else { return false }
        return (p.handle ?? "").isEmpty
    }

    /// Arial everywhere, the system's own bars included (owner: no Apple font).
    init() {
        let nav = UINavigationBar.appearance()
        nav.titleTextAttributes = [.font: UIFont(name: "Arial-BoldMT", size: 17) ?? .boldSystemFont(ofSize: 17)]
        nav.largeTitleTextAttributes = [.font: UIFont(name: "Arial-BoldMT", size: 26) ?? .boldSystemFont(ofSize: 26)]
        UIBarButtonItem.appearance().setTitleTextAttributes([.font: UIFont(name: "ArialMT", size: 17) ?? .systemFont(ofSize: 17)], for: .normal)
        UISegmentedControl.appearance().setTitleTextAttributes([.font: UIFont(name: "Arial-BoldMT", size: 14) ?? .boldSystemFont(ofSize: 14)], for: .normal)
        DemoMode.setUp() // only with -demo YES (the screenshots workflow)
    }

    /// Every page's data at app start, kept in memory, so no page shows loading when opened (owner, Dec 7). Messages
    /// opens its chats once and stops listening until its page is open.
    @MainActor static func warm() async {
        async let p: Void = ProfileStore.shared.load()
        async let n: Void = NotesCache.shared.warm()
        let m = MessagesStore.shared
        if m.stage != .ready { await m.start(); m.stop() }
        _ = await (p, n)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if auth.user != nil || auth.guest {
                    if needsHandle { UsernameView() }
                    else if tester.needed && !auth.guest { TesterView() }
                    else if mode.setupDone { RootView() }
                    // wait for the account's library before asking: an existing user never sees the question
                    else if auth.guest || library.setupChecked { SetupView() }
                    else { themes.theme.ground.ignoresSafeArea() }
                }
                else if auth.restoring { themes.theme.ground.ignoresSafeArea() }
                else { SignInView() }
            }
            .environment(\.theme, themes.theme)
            .font(.compass(17))
            .modifier(UISizeModifier())
            .environmentObject(auth).environmentObject(themes).environmentObject(library).environmentObject(Player.shared).environmentObject(offline).environmentObject(mode)
            .background(SystemSchemeReader())
            .preferredColorScheme(themes.auto ? nil : (themes.dark ? .dark : .light))
            .tint(themes.theme.accent)
            .toggleStyle(.compass)
            .task(id: (auth.user?.uid ?? "") + (auth.guest ? "|guest" : "")) { if auth.user != nil { Task { await ProfileStore.shared.load() }; Task { await TesterStore.shared.check() } }; await library.load(); await Player.shared.restore(library); if auth.user != nil { await Hub.shared.register(); await Hub.shared.connect(); await Self.warm() } }
            // online status for friends (Compass Connect presence), and this phone among the account's devices; never
            // without an account (PresenceStore.start needs a signed-in account)
            .onChange(of: phase) { _, p in
                if p == .active { PresenceStore.shared.start(); Task { await Hub.shared.connect() } } else if p == .background { PresenceStore.shared.stop(); if !Player.shared.playing { Hub.shared.disconnect() } } } // music playing keeps the link, so other devices can still control it
            // back online: what was changed offline goes up, then the fresh library (owner, Dec 8)
            .onReceive(NotificationCenter.default.publisher(for: Net.back)) { _ in Task { await library.load() } }
            .onChange(of: auth.user?.uid) { _, u in
                if u == nil { PresenceStore.shared.stop(signedOut: true); ProfileStore.shared.clear(); MessagesStore.shared.reset(); Hub.shared.disconnect() } else { PresenceStore.shared.start() } }
        }
    }
}

/// Portrait everywhere; Compass Station (StationView) turns landscape on while it is open.
final class AppDelegate: NSObject, UIApplicationDelegate {
    static var orientations: UIInterfaceOrientationMask = .portrait
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        AppDelegate.orientations
    }
}
