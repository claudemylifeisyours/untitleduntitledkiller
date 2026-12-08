import SwiftUI

/// App settings, opened from the ☰ menu (owner): the look (Crystal, Movie, Classic; light or dark) and Projects
/// (on for makers, off for listeners). Account: Sign in without an account; moving music on this iPhone into the account.
struct SettingsView: View {
    @EnvironmentObject private var themes: ThemeStore
    @EnvironmentObject private var auth: Auth
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    /// Move music on this iPhone: the sheet hangs on the Form, so it stays open while the Account section changes.
    @State private var moving = false
    @State private var confirmSignOut = false
    @AppStorage("haptics") private var haptics = true
    @AppStorage(UISize.key) private var uiSize = -1
    @AppStorage(CandyDisc.key) private var disc = true
    @State private var darkIcon = UIApplication.shared.alternateIconName == "AppIconDark"
    @ObservedObject private var hub = Hub.shared
    var body: some View {
        NavigationStack {
            Form {
                Section("Look") {
                    ThemeSwitch()
                    Toggle("Match the iPhone", isOn: $themes.auto)
                    Toggle("Dark mode", isOn: $themes.dark).disabled(themes.auto)
                    Toggle("Haptics", isOn: $haptics)
                    if themes.style == .crystal { Toggle("Compass disc in the background", isOn: $disc) }
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text("Size")
                            Spacer()
                            if uiSize >= 0 { Button("Match the iPhone") { uiSize = -1 }.font(.compass(14, .bold)).buttonStyle(.borderless) }
                        }
                        HStack(spacing: 10) {
                            Text("A").font(.system(size: 13))
                            Slider(value: Binding<Double>(get: { Double(uiSize >= 0 ? uiSize : 3) }, set: { uiSize = Int($0.rounded()) }), in: 0...Double(UISize.steps.count - 1), step: 1)
                                .accessibilityLabel("Size")
                            Text("A").font(.system(size: 22))
                        }
                    }
                    // the Home Screen icon (owner): iOS shows the built-in dark icon only when the Home Screen's icons are set to Dark
                    Toggle("Dark app icon", isOn: Binding<Bool>(get: { darkIcon }, set: { on in
                        UIApplication.shared.setAlternateIconName(on ? "AppIconDark" : nil) { e in if e == nil { darkIcon = on } }
                    }))
                }
                .listRowBackground(t.panel2)
                Section { ProjectsSetting() } header: { Text("Projects") }
                    .listRowBackground(t.panel2)
                if auth.user != nil {
                    Section {
                        Toggle("Playback sync", isOn: Binding<Bool>(get: { hub.syncOn }, set: { hub.setSync($0) }))
                    } header: { Text("Playback") } footer: {
                        Text("Off by default: each device plays its own music. Turn it on to share playback with your computer and other devices: each shows what the other plays and can control it.")
                    }
                    .listRowBackground(t.panel2)
                }
                // owner: manage storage, cloud or local: what takes the most room, what can go from this iPhone, what is backed up
                Section {
                    NavigationLink { StorageView() } label: { Label("Project storage", systemImage: "internaldrive") }
                } header: { Text("Storage") }
                    .listRowBackground(t.panel2)
                Section { CoverSwitchSetting() } header: { Text("Covers") }
                    .listRowBackground(t.panel2)
                // owner: "emptying a folder should delete it by default"
                Section { EmptyFolderSetting() } header: { Text("Folders") }
                    .listRowBackground(t.panel2)
                AccountSection(moving: $moving)
                if !auth.guest { Section { PublicLibrarySetting() } header: { Text("Profile") }.listRowBackground(t.panel2) } // a profile needs an account
                Section {
                    if let u = auth.user { LabeledContent("Signed in as", value: u.name) }
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                }
                .listRowBackground(t.panel2)
                // Sign out, or Sign in without an account (owner: "add a sign out / sign in button here, dynamic")
                Section {
                    if auth.user != nil {
                        Button(role: .destructive) { confirmSignOut = true } label: { Text("Sign out").font(.compass(17, .bold)).frame(maxWidth: .infinity) }
                    } else {
                        Button { auth.signIn() } label: { Text("Sign in").font(.compass(17, .bold)).frame(maxWidth: .infinity) }
                    }
                }
                .listRowBackground(t.panel2)
                .confirmationDialog("Sign out of Compass Music Player?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                    Button("Sign out", role: .destructive) { auth.signOut() }
                    Button("Cancel", role: .cancel) {}
                } message: { Text("Your music stays in your Compass account. Songs saved on this iPhone stay until you sign in again.") }
            }
            .scrollContentBackground(.hidden)
            .background(t.ground.ignoresSafeArea())
            // owner: Settings readable in every theme, as the desktop's: the ink on the panels, large clear headings
            .foregroundStyle(t.ink)
            .environment(\.colorScheme, t.dark ? .dark : .light)
            .headerProminence(.increased)
            .toggleStyle(.compass)
            .sheet(isPresented: $moving) { MoveMusicSheet().compassSheet() }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(t.panel, for: .navigationBar).toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .principal) { Text("Settings").font(.compass(18, .bold)).foregroundStyle(t.ink) }
                // a real key, the theme's main (silver) one, not a faint system word
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.buttonStyle(KeyStyle(silver: true)).controlSize(.small) }
            }
        }
    }
}

/// Settings › Look: the themes (Crystal and Classic; Movie is cut) as the desktop's switch (the system segmented control lost its chosen segment in
/// Classic and in light mode).
struct ThemeSwitch: View {
    @EnvironmentObject private var themes: ThemeStore
    @Environment(\.theme) private var t
    var body: some View {
        HStack(spacing: 4) {
            ForEach(Theme.Style.choices) { s in
                let on = themes.style == s
                Button { withAnimation(.spring(duration: 0.3)) { themes.style = s } } label: {
                    Text(s.rawValue).font(.compass(16, .bold)).foregroundStyle(on ? t.segInk : t.ink2)
                        .frame(maxWidth: .infinity, minHeight: 40)
                        .background { if on { SegPill() } }
                        .contentShape(Capsule())
                }.buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Capsule().fill(t.field)).overlay(Capsule().strokeBorder(t.line, lineWidth: 1))
    }
}

/// Settings › Folders: a folder whose last project leaves it is deleted, unless this is turned off (Library.apply).
struct EmptyFolderSetting: View {
    @AppStorage("folders.deleteEmpty") private var deleteEmpty = true
    var body: some View {
        Toggle("Delete a folder when it is emptied", isOn: $deleteEmpty)
    }
}
