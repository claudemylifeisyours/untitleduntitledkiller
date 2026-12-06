import SwiftUI

/// How this person uses the app, chosen once at setup (owner): someone who makes music gets Projects and Albums;
/// someone who only listens gets Albums alone, and the Projects shelf, Project and Folder in the + menu and Record are
/// hidden. Settings can turn Projects back on at any time.
/// PLACEHOLDER before 1.0: kept on this phone only; the account should carry it (needs a profile field, asked of Cosmo).
@MainActor final class AppMode: ObservableObject {
    static let shared = AppMode()
    /// The setup question has been answered on this phone.
    @Published var setupDone: Bool { didSet { UserDefaults.standard.set(setupDone, forKey: "app.setupDone") } }
    /// Projects are on (a maker). Off for a listener.
    @Published var projects: Bool { didSet { UserDefaults.standard.set(projects, forKey: "app.projects") } }
    init() {
        setupDone = UserDefaults.standard.bool(forKey: "app.setupDone")
        projects = UserDefaults.standard.object(forKey: "app.projects") as? Bool ?? true
    }
}
