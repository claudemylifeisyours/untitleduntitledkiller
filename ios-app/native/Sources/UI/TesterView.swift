import SwiftUI

/// The tester agreement (owner, Dec 10): an account agrees before using the app, and has the Artist plan (unlimited song
/// uploading) until the App Store launch, one fixed end date the server sends as `until`. GET /v1/me/tester says whether this account agreed; POST agrees.
/// The gate shows only when the server answers that the account has not agreed: offline, or before the route is live, the
/// app opens as usual (nobody is locked out by a missing route).
@MainActor final class TesterStore: ObservableObject {
    static let shared = TesterStore()
    static let version = "1"
    /// true: the server says this account has not agreed yet.
    @Published private(set) var needed = false
    @Published private(set) var until: Date?
    private var checkedFor: String?

    func check() async {
        guard let uid = Auth.shared.user?.uid, !Auth.shared.guest else { needed = false; return }
        guard checkedFor != uid else { return }
        do {
            let j = try await API.json("/v1/me/tester")
            checkedFor = uid
            // eligible:false: not on a tester grant (the exempt accounts keep their own plans), so never asked
            needed = (j["eligible"] as? Bool) != false && (j["agreed"] as? Double) == nil
            until = (j["until"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
        } catch { needed = false } // shortcut: any failure opens the app; tighten once the route is live everywhere
    }

    func agree() async throws {
        let j = try await API.json("/v1/me/tester", body: ["agree": true, "version": Self.version])
        until = (j["until"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
        needed = false
    }
}

struct TesterView: View {
    @EnvironmentObject private var auth: Auth
    @ObservedObject private var store = TesterStore.shared
    @ObservedObject private var profiles = ProfileStore.shared
    /// An account made before this screen existed (owner, Dec 10): more than 10 minutes old when it sees it.
    private var existing: Bool {
        guard let j = profiles.profile?.joined else { return false }
        let made: Double = j > 1e12 ? j / 1000 : j
        return Date().timeIntervalSince1970 - made > 600
    }
    @Environment(\.theme) private var t
    @State private var ticked = false
    @State private var busy = false
    @State private var fail: String?

    private let terms: [String] = [
        "Compass Music Player is in testing. Features may change, break or be removed without notice.",
        "Please report problems you find. Reports, screenshots and feedback you send may be used to improve the app.",
        "Keep a copy of your music elsewhere. Songs, projects and settings may be lost while the app is being tested.",
        "Do not share builds, invite links or unreleased features outside the testing group.",
        "Only upload music you own or have the right to use.",
        "Until the App Store launch, your account has the Artist plan with unlimited song uploads, at no cost. When it ends, uploads follow the plan you choose; nothing you uploaded is removed."
    ]
    /// Point 6 with the server's end date (one fixed cutoff for everyone, owner via Cosmo, Dec 10), when it sent one.
    private var shown: [String] {
        guard let u = store.until else { return terms }
        let d = u.formatted(.dateTime.month(.wide).day().year())
        var x = terms
        x[5] = "Until the App Store launch (" + d + "), your account has the Artist plan with unlimited song uploads, at no cost. When it ends, uploads follow the plan you choose; nothing you uploaded is removed."
        return x
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                LogoDisc().frame(width: 72, height: 72).frame(maxWidth: .infinity)
                Text(existing ? "Before you continue" : "Tester agreement").font(.compass(28, .heavy)).frame(maxWidth: .infinity)
                Text(existing ? "Your account was made before the tester agreement. Thank you for testing Compass Music Player. Please read and agree to keep using the app."
                              : "Thank you for testing Compass Music Player. Please read and agree to the following.")
                    .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(Array(shown.enumerated()), id: \.offset) { i, s in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Text("\(i + 1).").font(.compass(16, .bold)).foregroundStyle(t.accent)
                            Text(s).font(.compass(16)).foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .padding(16).island(18)
                Toggle(isOn: $ticked) { Text("I have read and agree to the tester agreement.").font(.compass(16, .bold)) }
                    .toggleStyle(.compass)
                if let e = fail { Text(e).font(.compass(14)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true) }
                Button { Task { await agree() } } label: {
                    Text(busy ? "Saving…" : "Agree and start testing").frame(maxWidth: .infinity)
                }
                .buttonStyle(.silver).disabled(!ticked || busy)
                Button("Sign out") { auth.signOut() }.buttonStyle(.key).frame(maxWidth: .infinity).disabled(busy)
            }
            .padding(24)
        }
        .background(t.ground.ignoresSafeArea())
    }

    private func agree() async {
        busy = true; fail = nil
        defer { busy = false }
        do { try await store.agree() }
        catch { fail = FeedAPI.message(error, fallback: "The agreement could not be saved. Please try again.") }
    }
}
