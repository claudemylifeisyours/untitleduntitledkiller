import SwiftUI

/// Send in Messages (owner, Dec 7): a share link sent through Compass messaging. Pick a friend (GET /v1/me/friends) or
/// type anyone's @username; it goes into your chat with them (a new DM if there is none), end-to-end encrypted like any
/// message. Used by the share window and the digital album's Share key.
///   SendInMessagesSheet(text: "<link>", what: "<album name>")
struct SendInMessagesSheet: View {
    /// the message (the link, or "<name> <link>")
    var text: String
    /// what is being sent, for the title ("Send <what>")
    var what: String
    /// a song: the song itself goes too, as an encrypted audio file that plays in the chat (owner: "Both")
    var song: Track? = nil
    /// a song of a bought Store album: only its 30-second preview goes, with the Store link (text is not sent)
    var preview: (Owned, Int, String)? = nil
    @ObservedObject private var store = MessagesStore.shared
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var friends: [MsgPerson] = []
    @State private var handle = ""
    @State private var busy: String?
    @State private var err: String?
    @State private var started = false
    /// the shared store was not running before this sheet: only then does closing the sheet stop it (Messages may be open behind)
    @State private var owned = false

    var body: some View {
        CompassSheet {
            Text("Send \(what)").font(.compass(23, .heavy)).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 4)
            Text("In Compass Messages, end-to-end encrypted.").font(.compass(14)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 12)
            switch store.stage {
            case .ready: picker
            case .busy(let s): note(s)
            case .failed(let s): note(s)
            default: note("Messages are not set up on this iPhone yet. Open Messages once, then send from here.")
            }
            if let b = busy { note(b) }
            if let e = err { Text(e).font(.compass(15, .bold)).foregroundStyle(t.danger).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
        }
        .menuDetents()
        .task {
            guard !started else { return }; started = true
            owned = store.stage != .ready
            await store.start()
            if let j = try? await API.json("/v1/me/friends"), let list = j["friends"] as? [[String: Any]] {
                friends = list.compactMap { f in (f["handle"] as? String).flatMap { $0.isEmpty ? nil : MsgPerson(handle: $0, name: f["name"] as? String, avatar: f["avatar"] as? String) } }
            }
        }
        .onDisappear { if owned { store.stop() } }
    }

    private var picker: some View {
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                TextField("@username", text: $handle).font(.compass(16)).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .submitLabel(.send).onSubmit { send(handle) }
                    .padding(12).background(RoundedRectangle(cornerRadius: 12).stroke(t.line))
                Button("Send") { send(handle) }.buttonStyle(.silver).disabled(busy != nil || handle.trimmingCharacters(in: .whitespaces).isEmpty)
            }.padding(.horizontal, 10).padding(.bottom, 12)
            if !friends.isEmpty {
                Text("FRIENDS").font(.compass(12, .heavy)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 6)
                ForEach(friends, id: \.handle) { f in
                    Button { send(f.handle) } label: {
                        HStack(spacing: 12) {
                            FeedAvatar(url: f.avatar, name: f.name ?? f.handle, size: 40)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(f.name ?? "@" + f.handle).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                                if f.name != nil { Text("@" + f.handle).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1) }
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "paperplane").foregroundStyle(t.accent)
                        }.padding(.horizontal, 12).padding(.vertical, 8).contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(busy != nil)
                }
            }
        }
    }

    private func note(_ s: String) -> some View {
        Text(s).font(.compass(15)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(12)
    }

    private func send(_ raw: String) {
        let h = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !h.isEmpty, busy == nil else { return }
        let at = h.hasPrefix("@") ? h : "@" + h
        err = nil; busy = "Sending to \(at)…"
        Task {
            do {
                let id = try await store.startChat(with: h)
                if let (o, n, f) = preview { store.sendPreview(o, n: n, file: f, to: id) }
                else { try await store.send(text, to: id) }
                if let s = song { store.sendSong(s, to: id) }
                busy = "Sent to \(at)."
                try? await Task.sleep(for: .seconds(0.8)); dismiss()
            } catch { busy = nil; err = error.localizedDescription }
        }
    }
}
