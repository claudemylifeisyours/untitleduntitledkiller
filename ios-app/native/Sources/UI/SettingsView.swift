import SwiftUI

/// App settings, opened from the ☰ menu (owner): the look (theme, light or dark, text size), the account (with storage),
/// and everything rarer behind one More settings row (owner, Dec 8: simpler).
struct SettingsView: View {
    @EnvironmentObject private var themes: ThemeStore
    @EnvironmentObject private var auth: Auth
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    /// Move music on this iPhone: the sheet hangs on the Form, so it stays open while the Account section changes.
    @State private var moving = false
    @State private var confirmSignOut = false
    @AppStorage(UISize.key) private var uiSize = -1
    @AppStorage(PageLayout.key) private var pageLayout = PageLayout.compass
    @AppStorage(UISize.iconKey) private var iconSize = "medium"
    @AppStorage(UISize.togetherKey) private var sizeTogether = false
    var body: some View {
        NavigationStack {
            Form {
                Section("Look") {
                    ThemeSwitch()
                    // one Auto / Light / Dark choice instead of two switches (owner, Dec 8: simpler)
                    AppearanceSwitch()
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Project and album pages")
                        ChoiceSwitch(choices: [(PageLayout.compass, "Compass"), (PageLayout.compact, "Compact")], value: Binding(get: { pageLayout }, set: { PageLayout.set($0) }))
                    }
                    Toggle("Text and icons together", isOn: $sizeTogether)
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(sizeTogether ? "Size" : "Text size")
                            Spacer()
                            if uiSize >= 0 { Button("Match the iPhone") { uiSize = -1 }.font(.compass(14, .bold)).buttonStyle(.borderless) }
                        }
                        HStack(spacing: 10) {
                            Text("A").font(.system(size: 13))
                            Slider(value: Binding<Double>(get: { Double(uiSize >= 0 ? uiSize : 3) }, set: { uiSize = Int($0.rounded()) }), in: 0...Double(UISize.steps.count - 1), step: 1)
                                .accessibilityLabel(sizeTogether ? "Text and icon size" : "Text size")
                            Text("A").font(.system(size: 22))
                        }
                    }
                    if !sizeTogether {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Icon size")
                            ChoiceSwitch(choices: [("small", "Small"), ("medium", "Medium"), ("large", "Large")], value: $iconSize)
                        }
                    }
                }
                .listRowBackground(t.panel2)
                // Settings › Look › Buttons (owner, Dec 9, as the approved preview): one row each, with a line saying what it is
                Section {
                    KeyLookRow(look: .normal, name: "Flat", note: "One solid colour.")
                    KeyLookRow(look: .clear, name: "Hollow", note: "A ring only.")
                    KeyLookRow(look: .glass, name: "Liquid Glass", note: "Clear glass with a thin bright rim.")
                } header: { Text("Buttons") } footer: { Text("Changes the keys and pills across the app, in every theme and on both page layouts.") }
                .listRowBackground(t.panel2)
                // Account: Sign in (the only one), or who is signed in, storage and Sign out (owner, Dec 8: simpler)
                AccountSection(moving: $moving, signOut: { confirmSignOut = true })
                // the rare switches, behind one row (owner, Dec 8: simpler)
                Section {
                    NavigationLink { MoreSettingsView() } label: { Label("More settings", systemImage: "slider.horizontal.3") }
                } footer: {
                    Text("Compass Music Player " + ((Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""))
                }
                .listRowBackground(t.panel2)
            }
            .confirmationDialog("Sign out of Compass Music Player?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign out", role: .destructive) {
                    PresenceStore.shared.stop(signedOut: true)
                    ProfileStore.shared.clear()
                    auth.signOut()
                }
                Button("Cancel", role: .cancel) {}
            } message: { Text("Your music stays in your Compass account. Songs saved on this iPhone stay until you sign in again.") }
            .settingsLook()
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

/// Settings › More settings: the rarer switches (owner, Dec 8: simpler). Nothing was removed: haptics, the Compass disc,
/// the dark app icon, Projects, Playback sync, the cover key and empty folders.
struct MoreSettingsView: View {
    @EnvironmentObject private var themes: ThemeStore
    @EnvironmentObject private var auth: Auth
    @Environment(\.theme) private var t
    @AppStorage("haptics") private var haptics = true
    @AppStorage(CandyDisc.key) private var disc = true
    @AppStorage(DiscWave.downKey) private var waveDown = false
    @State private var darkIcon = UIApplication.shared.alternateIconName == "AppIconDark"
    @ObservedObject private var hub = Hub.shared
    var body: some View {
        Form {
            Section {
                Toggle("Haptics", isOn: $haptics)
                if themes.style == .crystal { Toggle("Compass disc in the background", isOn: $disc) }
                // the Home Screen icon (owner): iOS shows the built-in dark icon only when the Home Screen's icons are set to Dark
                Toggle("Dark app icon", isOn: Binding<Bool>(get: { darkIcon }, set: { on in
                    UIApplication.shared.setAlternateIconName(on ? "AppIconDark" : nil) { e in if e == nil { darkIcon = on } }
                }))
            } header: { Text("Look") }
            .listRowBackground(t.panel2)
            Section { ProjectsSetting() } header: { Text("Projects") }
                .listRowBackground(t.panel2)
            // Playback sync lives here only (the player's device sheet no longer has the switch)
            if auth.user != nil {
                Section {
                    Toggle("Playback sync", isOn: Binding<Bool>(get: { hub.syncOn }, set: { hub.setSync($0) }))
                } header: { Text("Playback") } footer: {
                    Text("Off by default: each device plays its own music. Turn it on to share playback with your computer and other devices: each shows what the other plays and can control it.")
                }
                .listRowBackground(t.panel2)
            }
            // the CD Player's waveform needle (owner, Dec 12: a tester found up confusing): Up as before, or Down
            Section {
                Picker("Waveform direction", selection: $waveDown) { Text("Up").tag(false); Text("Down").tag(true) }
            } header: { Text("CD Player") } footer: {
                Text("Up: the song starts at the bottom of the disc and runs round its right side to the top. Down: it starts at the top and runs to the bottom.")
            }
            .listRowBackground(t.panel2)
            // owner: "emptying a folder should delete it by default"
            Section { EmptyFolderSetting() } header: { Text("Folders") }
                .listRowBackground(t.panel2)
        }
        .settingsLook()
        .navigationTitle("More settings").navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(t.panel, for: .navigationBar).toolbarBackground(.visible, for: .navigationBar)
        .toolbar { ToolbarItem(placement: .principal) { Text("More settings").font(.compass(18, .bold)).foregroundStyle(t.ink) } }
    }
}

private extension View {
    /// Settings readable in every theme, as the desktop's (owner): the ink on the panels, large clear headings.
    func settingsLook() -> some View { modifier(SettingsLook()) }
}

private struct SettingsLook: ViewModifier {
    @Environment(\.theme) private var t
    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background(t.ground.ignoresSafeArea())
            .foregroundStyle(t.ink)
            .environment(\.colorScheme, t.dark ? .dark : .light)
            .headerProminence(.increased)
            .toggleStyle(.compass)
    }
}

/// Settings › Look: Auto (as the iPhone), Light or Dark, in one switch. It writes the same stored values as the two
/// switches it replaces (theme.auto, theme.dark).
struct AppearanceSwitch: View {
    @EnvironmentObject private var themes: ThemeStore
    @Environment(\.theme) private var t
    private enum Mode: Int, CaseIterable { case auto, light, dark }
    private var current: Mode { themes.auto ? .auto : (themes.dark ? .dark : .light) }
    var body: some View {
        HStack(spacing: 4) {
            ForEach(Mode.allCases, id: \.rawValue) { m in
                let on: Bool = current == m
                Button { withAnimation(.spring(duration: 0.3)) { choose(m) } } label: {
                    Text(title(m)).font(.compass(16, .bold)).foregroundStyle(on ? t.segInk : t.ink2)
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
    private func title(_ m: Mode) -> String {
        switch m {
        case .auto: return "Auto"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }
    private func choose(_ m: Mode) {
        switch m {
        case .auto: themes.auto = true // ThemeSync follows the iPhone from here
        case .light: themes.auto = false; themes.dark = false
        case .dark: themes.auto = false; themes.dark = true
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

/// How project and album pages are laid out (owner, Dec 9): Compass (the default: the 3D case and big keys) or Compact
/// (a flat cover beside the title, smaller round keys).
enum PageLayout {
    static let key = "page.layout"
    static let compass = "compass"
    static let compact = "compact"
    /// The Library's list or grid, one choice for every shelf (LibraryView).
    static let listKey = "lib.list"
    /// Compact goes with the list and Compass with the grid (owner, Dec 12); the list or grid can still be changed on
    /// its own after. Saved, so a new session opens the same way.
    static func set(_ v: String) {
        UserDefaults.standard.set(v, forKey: key)
        UserDefaults.standard.set(v == compact, forKey: listKey)
    }
}

/// One button look in Settings › Look › Buttons: its name, what it is, and a tick when it is the one in use.
private struct KeyLookRow: View {
    var look: Theme.KeyLook
    var name: String
    var note: String
    @EnvironmentObject private var themes: ThemeStore
    @Environment(\.theme) private var t
    var body: some View {
        let on = themes.keys == look
        Button { withAnimation(.spring(duration: 0.3)) { themes.keys = look } } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(.compass(16, .bold)).foregroundStyle(t.ink)
                    Text(note).font(.compass(13)).foregroundStyle(t.ink3)
                }
                Spacer(minLength: 8)
                if on { Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundStyle(t.accent) }
            }.contentShape(Rectangle())
        }.buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A choice of a few, drawn as the theme switch (stored as a string).
struct ChoiceSwitch: View {
    var choices: [(String, String)]
    @Binding var value: String
    @Environment(\.theme) private var t
    var body: some View {
        HStack(spacing: 4) {
            ForEach(choices.indices, id: \.self) { i in
                let c = choices[i], on = value == c.0
                Button { withAnimation(.spring(duration: 0.3)) { value = c.0 } } label: {
                    Text(c.1).font(.compass(16, .bold)).foregroundStyle(on ? t.segInk : t.ink2).lineLimit(1).minimumScaleFactor(0.7)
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
