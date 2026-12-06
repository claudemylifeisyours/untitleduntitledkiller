import Foundation

/// Build settings the app reads at run time (set on the build machine; see project.yml).
enum Config {
    private static func s(_ k: String) -> String { (Bundle.main.object(forInfoDictionaryKey: k) as? String ?? "").trimmingCharacters(in: .whitespaces) }
    static var api: URL { URL(string: s("CompassAPI").isEmpty ? "https://compass-tokens.compassmusicplayer.workers.dev" : s("CompassAPI"))! }
    static var firebaseKey: String { s("CompassFirebaseKey") }
    static var googleClientID: String { s("CompassGoogleClientID") }
    static var signInReady: Bool { !firebaseKey.isEmpty && googleClientID.hasSuffix(".apps.googleusercontent.com") }
}
