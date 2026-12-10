import SwiftUI
import PhotosUI

/// Edit profile (owner, Dec 10): picture, header picture, display name, username, bio, location, website and the
/// "I am a" roles, as the phone web app's editor. Only changed fields are sent; an emptied field is cleared on purpose
/// (the server refuses a blank without `clear`). Choosing Artist, Producer or Manager turns Projects on in this app
/// (owner: "there's no way to make yourself anything but a listener, so there's no projects section").
struct ProfileEditSheet: View {
    @ObservedObject private var store = ProfileStore.shared
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var handle = ""
    @State private var bio = ""
    @State private var location = ""
    @State private var website = ""
    @State private var roles: Set<String> = []
    @State private var pick: PhotosPickerItem?
    @State private var pickBanner: PhotosPickerItem?
    @State private var busy = false
    @State private var fail: String?
    @State private var filled = false

    /// The server's roles, in its order (profiles.js ROLES).
    static let roleList: [(String, String)] = [("listener", "Listener"), ("artist", "Artist"), ("producer", "Producer"), ("manager", "Manager")]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 16) {
                        ProfileAvatar(size: 76, status: false).overlay { if busy { ProgressView() } }
                        VStack(alignment: .leading, spacing: 12) {
                            PhotosPicker(selection: $pick, matching: .images) { Label("Change picture", systemImage: "person.crop.circle") }
                            PhotosPicker(selection: $pickBanner, matching: .images) { Label("Change header picture", systemImage: "photo") }
                        }
                        .font(.compass(16, .bold)).tint(t.accent).disabled(busy)
                    }
                    .padding(.vertical, 4)
                } header: { Text("Pictures") }
                .listRowBackground(t.panel2)
                Section {
                    TextField("Display name", text: $name).textContentType(.name)
                    HStack(spacing: 2) {
                        Text("@").foregroundStyle(t.ink3)
                        TextField("username", text: $handle).textInputAutocapitalization(.never).autocorrectionDisabled()
                    }
                } header: { Text("Name") } footer: { Text("Username: 2 to 20 letters, numbers, _ or .") }
                .listRowBackground(t.panel2)
                Section {
                    TextField("Bio", text: $bio, axis: .vertical).lineLimit(2...5)
                    TextField("Location", text: $location)
                    TextField("Website", text: $website).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                } header: { Text("About") } footer: { Text("Bio: \(bio.count) of 160 characters") }
                .listRowBackground(t.panel2)
                Section { roleChips } header: { Text("I am a") } footer: { Text("Artist, Producer or Manager turns on Projects in this app.") }
                .listRowBackground(t.panel2)
                if let e = fail {
                    Section { Text(e).font(.compass(15)).foregroundStyle(t.danger) }.listRowBackground(t.panel2)
                }
            }
            .font(.compass(17))
            .scrollContentBackground(.hidden)
            .navigationTitle("Edit profile").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }.buttonStyle(KeyStyle(silver: true)).controlSize(.small).disabled(busy || !filled)
                }
            }
        }
        .task { if store.profile == nil { await store.load() }; fill() }
        .onChange(of: pick) { _, i in
            guard let i else { return }
            pick = nil
            Task { await picture(i, banner: false) }
        }
        .onChange(of: pickBanner) { _, i in
            guard let i else { return }
            pickBanner = nil
            Task { await picture(i, banner: true) }
        }
    }

    private var roleChips: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(Self.roleList, id: \.0) { r in
                let on = roles.contains(r.0)
                Button {
                    Haptic.tick()
                    if on { roles.remove(r.0) } else { roles.insert(r.0) }
                } label: {
                    Text(r.1).font(.compass(16, .bold)).foregroundStyle(on ? t.bg : t.ink)
                        .frame(maxWidth: .infinity).frame(height: 40)
                        .background(Capsule().fill(on ? t.accent : t.sel.opacity(0.6)))
                        .overlay(Capsule().stroke(t.line, lineWidth: 1))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.vertical, 4)
    }

    /// Once, from the loaded profile: later reloads (after a picture is saved) keep what was typed.
    private func fill() {
        guard !filled, let p = store.profile else { return }
        filled = true
        name = p.name; handle = p.handle ?? ""; bio = p.bio; location = p.location; website = p.website
        roles = Set(p.roles)
    }

    private func save() {
        guard filled, let p = store.profile else { return }
        var f: [String: Any] = [:]
        var clear: [String] = []
        func put(_ k: String, _ v: String, _ old: String, _ max: Int) {
            let v = String(v.trimmingCharacters(in: .whitespacesAndNewlines).prefix(max))
            guard v != old else { return }
            if v.isEmpty { clear.append(k) } else { f[k] = v }
        }
        put("name", name, p.name, 50)
        put("bio", bio, p.bio, 160)
        put("location", location, p.location, 30)
        put("website", website, p.website, 100)
        let r: [String] = Self.roleList.map { $0.0 }.filter { roles.contains($0) }
        let rolesChanged: Bool = Set(r) != Set(p.roles)
        if rolesChanged { if r.isEmpty { clear.append("roles") } else { f["roles"] = r } }
        if !clear.isEmpty { f["clear"] = clear }
        var h = handle.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if h.hasPrefix("@") { h.removeFirst() }
        let newHandle: Bool = !h.isEmpty && h != (p.handle ?? "").lowercased()
        let maker: Bool = rolesChanged && r.contains { $0 != "listener" }
        guard !f.isEmpty || newHandle else { dismiss(); return }
        busy = true; fail = nil
        Task {
            do {
                if newHandle { try await store.setHandle(h) }
                if !f.isEmpty { try await store.update(f) }
                if maker { AppMode.shared.projects = true }
                busy = false
                dismiss()
            } catch {
                fail = FeedAPI.message(error, fallback: "Your profile could not be saved. Please try again.")
                busy = false
            }
        }
    }

    private func picture(_ item: PhotosPickerItem, banner: Bool) async {
        busy = true; fail = nil
        defer { busy = false }
        guard let d = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: d),
              let jpeg = ProfileStore.pictureJPEG(img, banner: banner) else {
            fail = "That picture could not be read. Please choose another one."
            return
        }
        do { try await store.setPicture(jpeg, banner: banner) }
        catch { fail = FeedAPI.message(error, fallback: "The picture could not be saved. Please try again.") }
    }
}
