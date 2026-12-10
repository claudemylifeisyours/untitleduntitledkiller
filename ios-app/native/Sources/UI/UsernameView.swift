import SwiftUI

/// Every Compass account has a username (owner, Dec 10: "force people to create user name if they don't have one (upon
/// sign up it should ask for one)"). CompassApp shows this after sign-in, before the Library, while the account's profile
/// has none. There is no skip: Continue claims it (POST /v1/me/handle) and Sign out is the only other way. While typing,
/// GET /v1/handles/:h says whether it is free.
struct UsernameView: View {
    @EnvironmentObject private var auth: Auth
    @Environment(\.theme) private var t
    @State private var draft = ""
    @State private var check: Check = .idle
    @State private var saving = false
    @State private var error: String?
    @FocusState private var focused: Bool

    enum Check: Equatable { case idle, checking, free, taken, invalid, reserved, unknown }

    /// What the server keeps: lower case, no leading @, no spaces at either end.
    private var clean: String {
        var s = draft.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        while s.hasPrefix("@") { s.removeFirst() }
        return s
    }
    private var valid: Bool { clean.range(of: "^[a-z0-9_.]{2,20}$", options: .regularExpression) != nil && clean.range(of: "[a-z0-9]", options: .regularExpression) != nil }
    private var canSave: Bool { valid && !saving && (check == .free || check == .unknown) }
    private let green = Color(red: 0.18, green: 0.81, blue: 0.31)

    var body: some View {
        ZStack {
            t.ground.ignoresSafeArea()
            ScrollView {
                VStack(spacing: 0) {
                    Spacer(minLength: 0).frame(height: 70)
                    LogoDisc().frame(width: 84, height: 84).accessibilityHidden(true)
                    Text("Choose a username")
                        .font(.compass(28, .bold)).foregroundStyle(t.ink).multilineTextAlignment(.center)
                        .padding(.top, 20).accessibilityAddTraits(.isHeader)
                    Text("People find you, follow you and message you by your username. You can change it later in your profile.")
                        .font(.compass(17)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true).padding(.top, 10).padding(.horizontal, 8)

                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 4) {
                            Text("@").font(.compass(19, .bold)).foregroundStyle(t.ink3)
                            TextField("username", text: $draft)
                                .font(.compass(19)).foregroundStyle(t.ink)
                                .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.asciiCapable)
                                .textContentType(.username).submitLabel(.continue).focused($focused)
                                .onSubmit { if canSave { save() } }
                                .accessibilityLabel("Username")
                        }
                        .padding(.horizontal, 14).frame(minHeight: 52)
                        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(t.field))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(t.line))

                        status
                        Text("2 to 20 letters, numbers, _ or .").font(.compass(14)).foregroundStyle(t.ink3)

                        Button { save() } label: {
                            HStack(spacing: 8) {
                                if saving { ProgressView() }
                                Text("Continue").font(.compass(18, .bold))
                            }
                            .frame(maxWidth: .infinity, minHeight: 52)
                        }
                        .buttonStyle(.silver).disabled(!canSave).opacity(canSave ? 1 : 0.45).padding(.top, 8)

                        if let e = error {
                            Text(e).font(.compass(15)).foregroundStyle(t.danger)
                                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity)
                        }
                    }
                    .padding(20)
                    .island(22)
                    .padding(.top, 28)

                    Button("Sign out") { auth.signOut() }
                        .font(.compass(16, .bold)).foregroundStyle(t.ink3).padding(.top, 18).frame(minHeight: 44)
                }
                .frame(maxWidth: 460)
                .padding(.horizontal, 24).padding(.bottom, 40)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)
        }
        .onAppear { focused = true }
        // checks a moment after typing stops
        .task(id: clean) { error = nil; await look(clean) }
    }

    @ViewBuilder private var status: some View {
        switch check {
        case .free: Label("This username is available.", systemImage: "checkmark.circle.fill").font(.compass(14, .bold)).foregroundStyle(green)
        case .taken: Label("This username is taken.", systemImage: "xmark.circle.fill").font(.compass(14, .bold)).foregroundStyle(t.danger)
        case .reserved: Label("This username is reserved.", systemImage: "xmark.circle.fill").font(.compass(14, .bold)).foregroundStyle(t.danger)
        case .invalid: Text("Use 2 to 20 letters, numbers, _ or . with at least one letter or number.").font(.compass(14, .bold)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
        case .checking: HStack(spacing: 6) { ProgressView().controlSize(.small); Text("Checking…").font(.compass(14)).foregroundStyle(t.ink3) }
        case .idle, .unknown: EmptyView()
        }
    }

    private func look(_ h: String) async {
        if h.isEmpty { check = .idle; return }
        if !valid { check = .invalid; return }
        check = .checking
        try? await Task.sleep(for: .milliseconds(350))
        if Task.isCancelled { return }
        do {
            let j = try await API.json("/v1/handles/" + h) // [a-z0-9_.] only: nothing to encode
            if Task.isCancelled || h != clean { return }
            let reason = j["reason"] as? String
            if j["available"] as? Bool == true { check = .free }
            else if reason == "reserved" { check = .reserved }
            else if reason == "invalid" { check = .invalid }
            else { check = .taken }
        } catch {
            // the check could not be made (offline, server busy): Continue still tries, and the server has the last word
            if !Task.isCancelled { check = .unknown }
        }
    }

    private func save() {
        let h = clean
        guard valid, !saving else { return }
        saving = true; error = nil
        Task {
            defer { saving = false }
            do {
                try await ProfileStore.shared.setHandle(h)
                Haptic.done(.success)
            } catch {
                self.error = FeedAPI.message(error, fallback: "This username could not be saved. Please try again.")
                await look(h)
            }
        }
    }
}
