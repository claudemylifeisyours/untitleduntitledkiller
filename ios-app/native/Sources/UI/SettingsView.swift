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
    var body: some View {
        NavigationStack {
            Form {
                Section("Look") {
                    Picker("Theme", selection: $themes.style) { ForEach(Theme.Style.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented)
                    Toggle("Match the iPhone", isOn: $themes.auto)
                    Toggle("Dark mode", isOn: $themes.dark).disabled(themes.auto)
                }
                .listRowBackground(t.panel2)
                Section { ProjectsSetting() } header: { Text("Projects") }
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
            .sheet(isPresented: $moving) { MoveMusicSheet().compassSheet() }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.bold() } }
        }
    }
}

/// Settings › Folders: a folder whose last project leaves it is deleted, unless this is turned off (Library.apply).
struct EmptyFolderSetting: View {
    @AppStorage("folders.deleteEmpty") private var deleteEmpty = true
    var body: some View {
        Toggle("Delete a folder when it is emptied", isOn: $deleteEmpty)
    }
}
