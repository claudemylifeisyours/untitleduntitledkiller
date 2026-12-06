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
    var body: some View {
        NavigationStack {
            Form {
                Section("Look") {
                    Picker("Theme", selection: $themes.style) { ForEach(Theme.Style.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented)
                    Toggle("Dark mode", isOn: $themes.dark)
                }
                .listRowBackground(t.panel2)
                Section { ProjectsSetting() } header: { Text("Projects") }
                    .listRowBackground(t.panel2)
                AccountSection(moving: $moving)
                if !auth.guest { Section { PublicLibrarySetting() } header: { Text("Profile") }.listRowBackground(t.panel2) } // a profile needs an account
                Section {
                    if let u = auth.user { LabeledContent("Signed in as", value: u.name) }
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                }
                .listRowBackground(t.panel2)
            }
            .scrollContentBackground(.hidden)
            .sheet(isPresented: $moving) { MoveMusicSheet().compassSheet() }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.bold() } }
        }
    }
}
