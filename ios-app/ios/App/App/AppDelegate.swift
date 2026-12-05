import UIKit
import AVFoundation
import AuthenticationServices
import CryptoKit
import Capacitor

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Music keeps playing with the screen locked or the app in the background (UIBackgroundModes: audio),
        // and the lock screen / Control Center show it (the page sets navigator.mediaSession).
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
        try? AVAudioSession.sharedInstance().setActive(true)
        application.beginReceivingRemoteControlEvents()
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

/// Compass's own native plugin (JS: Capacitor.registerPlugin('CompassNative')).
/// googleSignIn: Google sign-in in the system sign-in sheet (Google blocks sign-in inside web views). OAuth with PKCE for an
/// iOS client ID; the code is exchanged here (no client secret), and the page signs in to Firebase with the returned id_token.
@objc(CompassNativePlugin)
public class CompassNativePlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "CompassNativePlugin"
    public let jsName = "CompassNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "googleSignIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioActive", returnType: CAPPluginReturnPromise)
    ]
    private var session: ASWebAuthenticationSession?

    private static func randomURLSafe(_ n: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: n)
        _ = SecRandomCopyBytes(kSecRandomDefault, n, &bytes)
        return base64url(Data(bytes))
    }

    private static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    @objc func audioActive(_ call: CAPPluginCall) {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
        try? AVAudioSession.sharedInstance().setActive(true)
        call.resolve()
    }

    @objc func googleSignIn(_ call: CAPPluginCall) {
        guard let clientId = call.getString("clientId"), clientId.hasSuffix(".apps.googleusercontent.com") else {
            call.reject("Google sign-in is not set up in this build", "not-configured")
            return
        }
        let scheme = "com.googleusercontent.apps." + clientId.replacingOccurrences(of: ".apps.googleusercontent.com", with: "")
        let redirect = scheme + ":/oauth2redirect"
        let verifier = Self.randomURLSafe(48)
        let challenge = Self.base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = Self.randomURLSafe(16)
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        c.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account")
        ]
        guard let authURL = c.url else { call.reject("Could not start sign-in"); return }
        DispatchQueue.main.async {
            let s = ASWebAuthenticationSession(url: authURL, callbackURLScheme: scheme) { [weak self] url, error in
                self?.session = nil
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    call.reject("Sign-in cancelled", "cancelled"); return
                }
                guard let url = url, let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else {
                    call.reject(error?.localizedDescription ?? "Sign-in failed"); return
                }
                guard items.first(where: { $0.name == "state" })?.value == state, let code = items.first(where: { $0.name == "code" })?.value else {
                    call.reject(items.first(where: { $0.name == "error" })?.value ?? "Sign-in failed"); return
                }
                Self.exchange(code: code, clientId: clientId, redirect: redirect, verifier: verifier, call: call)
            }
            s.presentationContextProvider = self
            s.prefersEphemeralWebBrowserSession = false
            self.session = s
            if !s.start() { self.session = nil; call.reject("Could not open the sign-in sheet") }
        }
    }

    private static func exchange(code: String, clientId: String, redirect: String, verifier: String, call: CAPPluginCall) {
        var req = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var f = URLComponents()
        f.queryItems = [
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirect),
            URLQueryItem(name: "code_verifier", value: verifier),
            URLQueryItem(name: "grant_type", value: "authorization_code")
        ]
        req.httpBody = (f.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)
        URLSession.shared.dataTask(with: req) { data, _, err in
            guard let data = data, let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let idToken = j["id_token"] as? String else {
                call.reject(err?.localizedDescription ?? "Google did not sign you in"); return
            }
            call.resolve(["idToken": idToken, "accessToken": j["access_token"] as? String ?? ""])
        }.resume()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let w = bridge?.viewController?.view.window { return w }
        return UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }.first ?? ASPresentationAnchor()
    }
}
