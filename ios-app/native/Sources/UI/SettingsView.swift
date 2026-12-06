import SwiftUI

/// App settings, opened from the ☰ menu (owner): the look (Crystal, Movie, Classic; light or dark) and Projects
/// (on for makers, off for listeners). Account: Sign in without an account; moving music on this iPhone into the account.
struct SettingsView: View {
    @EnvironmentObject private var themes: ThemeStore
    @EnvironmentObject private var auth: Auth
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            Form {
                Section("Look") {
                    Picker("Theme", selection: $themes.style) { ForEach(Theme.Style.allCases) { Text($0.rawValue).tag($0) } }
                        .pickerStyle(.segmented)
                    Toggle("Dark mode", isOn: $themes.dark)
                }
                Section { ProjectsSetting() } header: { Text("Projects") }
                AccountSection()
                if !auth.guest { Section { PublicLibrarySetting() } header: { Text("Profile") } } // a profile needs an account
                Section {
                    if let u = auth.user { LabeledContent("Signed in as", value: u.name) }
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                }
            }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.bold() } }
        }
    }
}
