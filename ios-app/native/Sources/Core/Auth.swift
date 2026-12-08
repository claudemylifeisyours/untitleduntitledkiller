import Foundation
import AuthenticationServices
import CryptoKit
import Security
import UIKit

/// Compass account sign-in: Google in the system sign-in sheet (OAuth with PKCE for the iOS client), then Firebase with that
/// Google token (Identity Toolkit REST). The Firebase ID token is what the Compass server reads (Authorization: Bearer).
/// The refresh token stays in the Keychain, so the account is there on the next launch.
@MainActor
final class Auth: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = Auth()

    struct User: Codable, Equatable { var uid: String; var email: String; var name: String; var photo: String }

    @Published private(set) var user: User?
    @Published private(set) var restoring = true
    @Published var error: String?
    /// Using the app without an account (owner): the music stays on this iPhone (LocalLibrary), no cloud features. Kept
    /// until the person signs in. Never true while someone is signed in.
    @Published private(set) var guest = false

    private var idToken = ""
    private var expires = Date.distantPast
    private var refresh: String? { get { Keychain.get("refresh") } set { Keychain.set("refresh", newValue) } }
    private var session: ASWebAuthenticationSession?

    override init() {
        super.init()
        guest = UserDefaults.standard.bool(forKey: "guest")
        if let d = UserDefaults.standard.data(forKey: "user"), let u = try? JSONDecoder().decode(User.self, from: d) { user = u }
        // signed in means the account's library, never the empty no-account one (owner: library showed "No projects yet")
        if user != nil && guest { guest = false; UserDefaults.standard.set(false, forKey: "guest") }
        Task { await restore() }
    }

    private func restore() async {
        defer { restoring = false }
        guard refresh != nil else { user = nil; return }
        do { _ = try await token() } catch AuthError.signedOut { signOut() } catch { /* offline: keep the account, try again later */ }
    }

    /// A fresh ID token for the server (renewed 5 minutes before it runs out).
    func token() async throws -> String {
        if !idToken.isEmpty && expires.timeIntervalSinceNow > 300 { return idToken }
        guard let r = refresh else { throw AuthError.signedOut }
        var req = URLRequest(url: URL(string: "https://securetoken.googleapis.com/v1/token?key=" + Config.firebaseKey)!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        req.httpBody = form(["grant_type": "refresh_token", "refresh_token": r])
        let (data, resp) = try await URLSession.shared.data(for: req)
        let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        if (resp as? HTTPURLResponse)?.statusCode == 400 { throw AuthError.signedOut }
        guard let t = j["id_token"] as? String else { throw AuthError.failed("Could not reach your Compass account") }
        idToken = t
        expires = Date().addingTimeInterval(Double(j["expires_in"] as? String ?? "3600") ?? 3600)
        if let nr = j["refresh_token"] as? String { refresh = nr }
        return t
    }

    /// "Use without an account" on the sign-in screen.
    func useWithoutAccount() {
        error = nil
        setGuest(true)
    }
    private func setGuest(_ on: Bool) {
        guest = on
        UserDefaults.standard.set(on, forKey: "guest")
    }

    func signIn() {
        error = nil
        guard Config.signInReady else { error = "Sign-in is not set up in this build yet."; return }
        let clientId = Config.googleClientID
        let scheme = "com.googleusercontent.apps." + clientId.replacingOccurrences(of: ".apps.googleusercontent.com", with: "")
        let redirect = scheme + ":/oauth2redirect"
        let verifier = Self.randomURLSafe(48)
        let challenge = Self.b64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = Self.randomURLSafe(16)
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        c.queryItems = [
            .init(name: "client_id", value: clientId), .init(name: "redirect_uri", value: redirect),
            .init(name: "response_type", value: "code"), .init(name: "scope", value: "openid email profile"),
            .init(name: "code_challenge", value: challenge), .init(name: "code_challenge_method", value: "S256"),
            .init(name: "state", value: state), .init(name: "prompt", value: "select_account")
        ]
        let s = ASWebAuthenticationSession(url: c.url!, callbackURLScheme: scheme) { [weak self] url, err in
            Task { @MainActor in
                guard let self else { return }
                self.session = nil
                if let e = err as? ASWebAuthenticationSessionError, e.code == .canceledLogin { return }
                let items = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                guard items.first(where: { $0.name == "state" })?.value == state, let code = items.first(where: { $0.name == "code" })?.value else {
                    self.error = err.map { Self.signInMessage($0) } ?? "Google did not sign you in."; return
                }
                do { try await self.finish(code: code, clientId: clientId, redirect: redirect, verifier: verifier) }
                catch { self.error = Self.signInMessage(error) }
            }
        }
        s.presentationContextProvider = self
        s.prefersEphemeralWebBrowserSession = false
        session = s
        if !s.start() { session = nil; error = "Could not open the sign-in sheet." }
    }

    private func finish(code: String, clientId: String, redirect: String, verifier: String) async throws {
        // Google: the code for tokens (no client secret for an iOS client)
        var g = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        g.httpMethod = "POST"
        g.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        g.httpBody = form(["code": code, "client_id": clientId, "redirect_uri": redirect, "code_verifier": verifier, "grant_type": "authorization_code"])
        let (gd, _) = try await URLSession.shared.data(for: g)
        guard let gj = (try? JSONSerialization.jsonObject(with: gd)) as? [String: Any], let gid = gj["id_token"] as? String else { throw AuthError.failed("Google did not sign you in.") }
        // Firebase: the Google token for a Compass account
        var f = URLRequest(url: URL(string: "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=" + Config.firebaseKey)!)
        f.httpMethod = "POST"
        f.setValue("application/json", forHTTPHeaderField: "Content-Type")
        f.httpBody = try JSONSerialization.data(withJSONObject: [
            "postBody": "id_token=\(gid)&providerId=google.com", "requestUri": "http://localhost",
            "returnSecureToken": true, "returnIdpCredential": true
        ])
        let (fd, _) = try await URLSession.shared.data(for: f)
        guard let fj = (try? JSONSerialization.jsonObject(with: fd)) as? [String: Any], let t = fj["idToken"] as? String, let r = fj["refreshToken"] as? String else {
            throw AuthError.failed("Could not sign in to your Compass account. Please try again.")
        }
        idToken = t
        expires = Date().addingTimeInterval(Double(fj["expiresIn"] as? String ?? "3600") ?? 3600)
        refresh = r
        let u = User(uid: fj["localId"] as? String ?? "", email: fj["email"] as? String ?? "", name: fj["displayName"] as? String ?? (fj["email"] as? String ?? ""), photo: fj["photoUrl"] as? String ?? "")
        let wasGuest = guest
        if wasGuest { setGuest(false) }
        user = u
        UserDefaults.standard.set(try? JSONEncoder().encode(u), forKey: "user")
        // Signing in from guest mode: the music on this iPhone stays as it is, and the account's library shows. If there
        // is music on this iPhone, offer to move it into the account (LocalMigration).
        if wasGuest { LocalMigration.shared.offerIfNeeded() }
    }

    /// What a failed sign-in says: never the raw system or Firebase wording.
    private static func signInMessage(_ e: Error) -> String {
        if e is URLError { return "Your Compass account could not be reached. Check your connection and try again." }
        if case .failed(let m)? = e as? AuthError { return m }
        return "Could not sign in to your Compass account. Please try again."
    }

    func signOut() {
        refresh = nil; idToken = ""; expires = .distantPast; user = nil
        UserDefaults.standard.removeObject(forKey: "user")
        setGuest(false)
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
        }
    }

    private func form(_ d: [String: String]) -> Data {
        var c = URLComponents(); c.queryItems = d.map { .init(name: $0.key, value: $0.value) }
        return (c.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)!
    }
    private static func randomURLSafe(_ n: Int) -> String {
        var b = [UInt8](repeating: 0, count: n); _ = SecRandomCopyBytes(kSecRandomDefault, n, &b); return b64url(Data(b))
    }
    private static func b64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

enum AuthError: Error {
    case signedOut, failed(String)
    var message: String { if case .failed(let m) = self { return m }; return "Signed out" }
}

/// The refresh token, kept in the Keychain (this device only).
enum Keychain {
    private static let service = "com.compass.musicplayer"
    static func get(_ k: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: k, kSecReturnData as String: true]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func set(_ k: String, _ v: String?) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: k]
        SecItemDelete(q as CFDictionary)
        guard let v else { return }
        var a = q; a[kSecValueData as String] = Data(v.utf8); a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(a as CFDictionary, nil)
    }
}
