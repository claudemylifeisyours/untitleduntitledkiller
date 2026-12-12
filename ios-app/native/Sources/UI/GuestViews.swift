import SwiftUI

/// The header's account key without an account: a plain person icon (no profile picture, no online dot).
struct GuestAvatar: View {
    var size: CGFloat
    @Environment(\.theme) private var t
    var body: some View {
        Image(systemName: "person.fill").font(.system(size: size * 0.42, weight: .semibold)).foregroundStyle(t.ink2)
            .frame(width: size, height: size)
            .background(Circle().fill(t.panel2))
            .overlay(Circle().stroke(t.line))
    }
}

/// The small card under the header's person icon without an account: Not signed in, Sign in (Google) and Settings.
struct GuestCard: View {
    var openSettings: () -> Void
    @EnvironmentObject private var auth: Auth
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                GuestAvatar(size: 54)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Not signed in").font(.compass(18, .bold)).foregroundStyle(t.ink)
                    Text("Your music is on this iPhone only.").font(.compass(14.5)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
            if let e = auth.error {
                Text(e).font(.compass(14)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 10) {
                Button { auth.signIn() } label: { Text("Sign in").font(.compass(16, .bold)).frame(maxWidth: .infinity) }
                    .buttonStyle(.silver)
                Button(action: openSettings) {
                    HStack(spacing: 7) {
                        Image(systemName: "gearshape").font(.system(size: 15, weight: .semibold))
                        Text("Settings").font(.compass(16, .bold))
                    }.frame(maxWidth: .infinity)
                }
                .buttonStyle(.key)
            }
        }
        .padding(16)
        .frame(width: 300)
        .island(20)
        .shadow(color: .black.opacity(t.dark ? 0.45 : 0.18), radius: 24, y: 12)
    }
}

/// Settings › Account, one section (owner, Dec 8: simpler). Without an account: Sign in (Google), the only Sign in in
/// Settings. Signed in: who is signed in, "Move music on this iPhone to your account" while music from before is still
/// on this iPhone, and Sign out. Project storage is here for everyone (it was a section of its own).
struct AccountSection: View {
    @EnvironmentObject private var auth: Auth
    @ObservedObject private var migration = LocalMigration.shared
    /// Set while Move music is open; the sheet itself hangs on the Settings Form (SettingsView), which stays put.
    @Binding var moving: Bool
    /// Asks before signing out (the dialog hangs on the Settings Form).
    var signOut: () -> Void = {}
    @Environment(\.theme) private var t
    var body: some View {
        Section {
            if let u = auth.user {
                LabeledContent("Signed in as", value: u.name.isEmpty ? u.email : u.name)
                // stays while the move runs (moving), and goes once nothing is left on this iPhone
                if migration.hasLocalMusic || moving {
                    Button { migration.reset(); moving = true } label: { Label("Move music on this iPhone to your account", systemImage: "arrow.up.circle") }
                }
            } else {
                Button { auth.signIn() } label: { Label("Sign in", systemImage: "person.crop.circle") }
                if let e = auth.error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
            }
            // owner: manage storage, cloud or local: what takes the most room, what can go from this iPhone, what is backed up
            // songs in the cloud are unlimited (owner, Dec 12): no cloud meter; this counts the music kept on this iPhone
            NavigationLink { StorageView() } label: { DownloadsCard() }
            if auth.user != nil {
                Button(role: .destructive, action: signOut) { Text("Sign out").font(.compass(17, .bold)).frame(maxWidth: .infinity) }
            }
        } header: { Text("Account") } footer: {
            if auth.user == nil {
                Text("You are using Compass Music Player without an account. Your music is on this iPhone only. Sign in to use the cloud, the Store and your profile.")
            } else if migration.hasLocalMusic || moving {
                Text("Music you added without an account is still on this iPhone.")
            }
        }
        .listRowBackground(t.panel2)
    }
}

/// "Move your music to your account?" after signing in from guest mode (LocalMigration), and from Settings › Account.
struct MoveMusicSheet: View {
    @ObservedObject private var migration = LocalMigration.shared
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                LogoDisc().frame(width: 64, height: 64).padding(.top, 8).accessibilityHidden(true)
                Text("Move your music to your account?").font(.compass(24, .heavy)).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                Text("The projects, albums and songs you added without an account are on this iPhone. Move them into your Compass account to keep them with the rest of your library.")
                    .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                if let b = migration.busy {
                    HStack(spacing: 10) { ProgressView(); Text(b).font(.compass(15)).foregroundStyle(t.ink2).lineLimit(2) }
                }
                if let m = migration.message {
                    Text(m).font(.compass(15)).foregroundStyle(migration.done ? t.ink2 : t.danger)
                        .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                }
                if migration.done {
                    Button { close() } label: { Text("Done").font(.compass(18, .heavy)).frame(maxWidth: .infinity, minHeight: 52) }
                        .buttonStyle(.silver)
                } else {
                    Button { migration.move() } label: { Text("Move").font(.compass(18, .heavy)).frame(maxWidth: .infinity, minHeight: 52) }
                        .buttonStyle(.silver).disabled(migration.busy != nil).opacity(migration.busy != nil ? 0.5 : 1)
                    Button { close() } label: { Text("Not now").font(.compass(17, .bold)).frame(maxWidth: .infinity, minHeight: 48) }
                        .buttonStyle(.key).disabled(migration.busy != nil)
                    Text("Not now keeps your music on this iPhone as it is. You can move it later in Settings › Account.")
                        .font(.compass(14)).foregroundStyle(t.ink3).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, 24).padding(.vertical, 20)
        }
        .background(t.panel.ignoresSafeArea())
        .presentationDetents([.island, .large])
        .interactiveDismissDisabled(migration.busy != nil)
    }
    private func close() { migration.offer = false; dismiss() }
}

/// Settings › Account: the music downloaded to this iPhone (owner, Dec 12, from the desktop's account card): how much it
/// takes, against the iPhone's room, with what is left. Opens Storage, where downloads can be removed.
struct DownloadsCard: View {
    @EnvironmentObject private var offline: Offline
    @Environment(\.theme) private var t
    @State private var music: Int64 = 0
    @State private var total: Int64 = 0
    @State private var free: Int64 = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Downloaded music").font(.compass(15)).foregroundStyle(t.ink2)
                Spacer()
                Text("Storage").font(.compass(15, .bold)).foregroundStyle(t.accent)
            }
            HStack(alignment: .firstTextBaseline) {
                Text(total > 0 ? "\(StorageView.b(music)) of \(StorageView.b(total))" : StorageView.b(music)).font(.compass(20, .heavy)).foregroundStyle(t.ink)
                Spacer()
                Text("This iPhone").font(.compass(14)).foregroundStyle(t.ink2)
            }
            GeometryReader { g in
                Capsule().fill(t.field).overlay(alignment: .leading) {
                    Capsule().fill(t.accent).frame(width: max(8, g.size.width * share))
                }
            }.frame(height: 10)
            HStack {
                Text(total > 0 ? "\(StorageView.b(free)) free on this iPhone" : " ").font(.compass(14)).foregroundStyle(t.ink2)
                Spacer()
                Text(percent).font(.compass(14)).foregroundStyle(t.ink2).monospacedDigit()
            }
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
        .task { await load() }
    }

    private var share: Double { total > 0 ? min(1, Double(music) / Double(total)) : 0 }
    private var percent: String {
        guard total > 0, music > 0 else { return "0%" }
        let p = share * 100
        return p < 1 ? "<1%" : String(Int(p.rounded())) + "%"
    }

    private func load() async {
        let o = offline
        let (m, tot, fr): (Int64, Int64, Int64) = await Task.detached(priority: .utility) {
            let home = URL(fileURLWithPath: NSHomeDirectory())
            let v = try? home.resourceValues(forKeys: [.volumeTotalCapacityKey, .volumeAvailableCapacityForImportantUsageKey])
            return (await o.bytes, Int64(v?.volumeTotalCapacity ?? 0), v?.volumeAvailableCapacityForImportantUsage ?? 0)
        }.value
        music = m; total = tot; free = fr
    }
}
