import SwiftUI

/// The account's notifications, as the phone web app and the desktop show them (GET /v1/notifications?cursor=, posts.js):
/// likes, comments, follows and follow requests, shouts, quotes, mentions, tips and comments on songs, newest first.
/// Tapping one about a post opens that post with its comments; a follow request can be approved or declined here
/// (POST /v1/me/requests/:uid {action: approve | deny}, profiles.js). Shown as a sheet from the ☰ menu's bell.
struct NotificationsView: View {
    /// Inside Messages, under its Messages | Notifications switch: no title or close key of its own.
    var embedded = false
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    /// Kept in memory between openings (NotesCache), so the list shows at once and refreshes quietly behind it.
    @ObservedObject private var c = NotesCache.shared
    private var items: [FeedNote] { get { c.items } nonmutating set { c.items = newValue } }
    private var next: String? { get { c.next } nonmutating set { c.next = newValue } }
    @State private var loading = false
    private var loaded: Bool { get { c.loaded } nonmutating set { c.loaded = newValue } }
    @State private var error: String?
    @State private var open: FeedPostRef?
    /// Someone's profile, opened from their picture or from a follow.
    @State private var person: NoteProfileRef?
    /// Requests answered here: uid → "approve" or "deny".
    @State private var answered: [String: String] = [:]
    @State private var answering: String?
    /// A request that could not be answered: uid → why, shown in its row (not the list's own error).
    @State private var answerErrors: [String: String] = [:]

    var body: some View {
        VStack(spacing: 0) {
            if !embedded {
            HStack {
                Text("Notifications").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Close")
            }
            .padding(.horizontal, 18).padding(.top, 20).padding(.bottom, 12)
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    if let e = error, items.isEmpty {
                        note(e, symbol: "exclamationmark.triangle")
                        Button("Try again") { Task { await load(more: false) } }.buttonStyle(.key).frame(maxWidth: .infinity).disabled(loading)
                    } else if !loaded {
                        ProgressView().frame(maxWidth: .infinity).padding(40)
                    } else if items.isEmpty {
                        note("There is nothing here yet. Likes, comments, shouts and new followers appear here.", symbol: "bell")
                    }
                    ForEach(items) { n in row(n) }
                    // more load as you scroll to the end (owner, Dec 8: simpler)
                    if next != nil && error == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 6)
                            .task(id: next) { await load(more: true) } // again for every page, not only once
                    }
                    if let e = error, !items.isEmpty {
                        Text(e).font(.compass(14)).foregroundStyle(t.danger).frame(maxWidth: .infinity)
                        if next != nil {
                            Button("Try again") { error = nil; Task { await load(more: true) } }.buttonStyle(.key).frame(maxWidth: .infinity).disabled(loading)
                        }
                    }
                }
                .padding(.horizontal, 16).padding(.bottom, 30)
            }
            .refreshable { await load(more: false) }
        }
        .presentationDragIndicator(.visible)
        .task { await load(more: false) }
        .sheet(item: $open) { r in PostThreadView(id: r.id).compassSheet() }
        .sheet(item: $person) { r in ProfileView(handle: r.handle).compassSheet() }
    }

    private func note(_ s: String, symbol: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: symbol).font(.system(size: 30, weight: .semibold)).foregroundStyle(t.ink3)
            Text(s).font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity).padding(.vertical, 50).padding(.horizontal, 20)
    }

    private func row(_ n: FeedNote) -> some View {
        // not a Button: a follow request's own Approve and Decline keys sit inside the row
        HStack(alignment: .top, spacing: 12) {
            ZStack(alignment: .bottomTrailing) {
                FeedAvatar(url: n.who.avatar, name: n.who.display, size: 44)
                    .contentShape(Circle())
                    .onTapGesture { if !n.who.handle.isEmpty { person = NoteProfileRef(handle: n.who.handle) } }
                IconKey(symbol: n.symbol, size: 22, tint: n.kind == "like" ? Color(hex: 0xff3b5c) : nil).offset(x: 5, y: 5)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("\(Text(n.who.display).font(.compass(15.5, .bold))) \(n.sentence)").font(.compass(15.5))
                    .foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true)
                if let s = n.snippet, !s.isEmpty {
                    Text(s).font(.compass(14)).foregroundStyle(t.ink2).lineLimit(3).fixedSize(horizontal: false, vertical: true)
                }
                Text(feedAgo(n.at)).font(.compass(13)).foregroundStyle(t.ink3)
                if n.kind == "request", let uid = n.who.uid { requestKeys(uid) }
            }
            Spacer(minLength: 0)
            if n.postId != nil || opensProfile(n) { Image(systemName: "chevron.right").font(.system(size: 13, weight: .heavy)).foregroundStyle(t.ink3).padding(.top, 14) }
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
        .compassSurface(RoundedRectangle(cornerRadius: 14, style: .continuous), theme: t, fill: t.panel)
        .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .onTapGesture {
            if let id = n.postId { open = FeedPostRef(id: id) }
            else if opensProfile(n) { person = NoteProfileRef(handle: n.who.handle) }
        }
        .accessibilityAddTraits(n.postId != nil || opensProfile(n) ? .isButton : [])
    }

    /// A follow (or a follow request) opens the follower's profile.
    private func opensProfile(_ n: FeedNote) -> Bool {
        (n.kind == "follow" || n.kind == "request") && !n.who.handle.isEmpty
    }

    @ViewBuilder private func requestKeys(_ uid: String) -> some View {
        if let a = answered[uid] {
            Text(a == "approve" ? "Approved. They now follow you." : "Declined.").font(.compass(14, .bold)).foregroundStyle(t.ink2)
        } else {
            HStack(spacing: 8) {
                Button("Approve") { Task { await answer(uid, "approve") } }.buttonStyle(.silver)
                Button("Decline") { Task { await answer(uid, "deny") } }.buttonStyle(.key)
            }
            .disabled(answering == uid)
            .padding(.top, 4)
            if let e = answerErrors[uid] {
                Text(e).font(.compass(14)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func answer(_ uid: String, _ action: String) async {
        answering = uid; answerErrors[uid] = nil
        do {
            _ = try await API.json("/v1/me/requests/" + (uid.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? uid), body: ["action": action])
            answered[uid] = action
        } catch let e as API.Failure where e.status == 404 {
            answered[uid] = action // already answered elsewhere, or withdrawn
        } catch {
            answerErrors[uid] = FeedAPI.message(error, fallback: "The request could not be answered. Please try again.")
        }
        answering = nil
    }

    private func load(more: Bool) async {
        guard Auth.shared.user != nil else { loaded = true; error = "Sign in to your Compass account to see your notifications."; return }
        if c.uid != Auth.shared.user?.uid { c.items = []; c.next = nil; c.loaded = false; c.uid = Auth.shared.user?.uid }
        if more && (next == nil || loading) { return }
        loading = true
        var path = "/v1/notifications"
        if more, let c = next { path += "?cursor=" + (c.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? c) }
        do {
            let r: FeedNotes = try await API.call(path)
            if more { let have = Set(items.map(\.id)); items += r.items.filter { !have.contains($0.id) } } else { items = r.items }
            next = r.next; error = nil
        } catch {
            self.error = FeedAPI.message(error, fallback: "Notifications could not be loaded.")
        }
        loading = false; loaded = true
    }
}

/// The notifications list, kept in memory for as long as the app runs (cleared when the account changes).
@MainActor final class NotesCache: ObservableObject {
    static let shared = NotesCache()
    @Published var items: [FeedNote] = []
    @Published var next: String?
    @Published var loaded = false
    var uid: String?
    /// Filled at app start, so the page opens already loaded (owner, Dec 7: "all pages should be loaded in memory").
    func warm() async {
        guard let u = Auth.shared.user?.uid, !(loaded && uid == u) else { return }
        if let r: FeedNotes = try? await API.call("/v1/notifications") { uid = u; items = r.items; next = r.next; loaded = true }
    }
}

/// A profile to open in its own sheet, by username.
struct NoteProfileRef: Identifiable, Hashable { var handle: String; var id: String { handle } }

struct FeedNotes: Decodable {
    var items: [FeedNote]
    var next: String?
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        items = ((try? c.decode([Lossy<FeedNote>].self, forKey: .items)) ?? []).compactMap(\.value)
        next = (try? c.decode(String.self, forKey: .next)) ?? (try? c.decode(Double.self, forKey: .next)).map { String(Int64($0)) }
    }
    enum K: String, CodingKey { case items, next }
}

/// One notification (posts.js /v1/notifications): kind like | reply | follow | request | repost | quote | mention | tip | tcomment.
struct FeedNote: Decodable, Identifiable {
    struct Who: Decodable {
        var handle: String, name: String, avatar: String?, uid: String?
        var display: String { name.isEmpty ? "@" + handle : name }
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: K.self)
            handle = (try? c.decode(String.self, forKey: .handle)) ?? ""
            name = (try? c.decode(String.self, forKey: .name)) ?? ""
            avatar = try? c.decode(String.self, forKey: .avatar)
            uid = try? c.decode(String.self, forKey: .uid)
        }
        enum K: String, CodingKey { case handle, name, avatar, uid }
    }
    struct Ref: Decodable {
        var id: String?, text: String?, song: String?
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: K.self)
            id = (try? c.decode(String.self, forKey: .id)) ?? (try? c.decode(Int64.self, forKey: .id)).map { String($0) }
            text = try? c.decode(String.self, forKey: .text)
            song = try? c.decode(String.self, forKey: .song)
        }
        enum K: String, CodingKey { case id, text, song }
    }
    struct Tip: Decodable { var gross: Double?; var message: String?; var post: String? }

    var kind: String
    var at: Double
    var who: Who
    var post: Ref?
    var reply: Ref?
    var comment: Ref?
    var tip: Tip?

    var id: String { [kind, String(Int64(at)), who.handle, post?.id ?? "", reply?.id ?? "", comment?.id ?? ""].joined(separator: "|") }

    /// The post a tap opens.
    var postId: String? { post?.id ?? tip?.post }

    var symbol: String {
        switch kind {
        case "like": "heart.fill"
        case "reply": "bubble.left.fill"
        case "follow": "person.fill.badge.plus"
        case "request": "person.fill.questionmark"
        case "repost": "arrow.2.squarepath"
        case "quote": "quote.bubble.fill"
        case "mention": "at"
        case "tip": "dollarsign.circle.fill"
        case "tcomment": "waveform"
        default: "bell.fill"
        }
    }

    var sentence: String {
        switch kind {
        case "like": "liked your post."
        case "reply": "commented on your post."
        case "follow": "started following you."
        case "request": "asked to follow you."
        case "repost": "shouted your post."
        case "quote": "quoted your post."
        case "mention": "mentioned you in a post."
        case "tip": tip?.gross.map { "sent you a tip of " + String(format: "$%.2f", $0 / 100) + "." } ?? "sent you a tip."
        case "tcomment": "commented on your song."
        default: "sent you a notification."
        }
    }

    /// What it is about: the comment or quote, the tip's message, or the post (its song's title first).
    var snippet: String? {
        if let r = reply?.text, !r.isEmpty { return r }
        if let c = comment?.text, !c.isEmpty { return c }
        if let m = tip?.message, !m.isEmpty { return m }
        guard let p = post else { return nil }
        let parts = [p.song, p.text].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        kind = try c.decode(String.self, forKey: .kind)
        at = (try? c.decode(Double.self, forKey: .at)) ?? 0
        who = try c.decode(Who.self, forKey: .who)
        post = try? c.decode(Ref.self, forKey: .post)
        reply = try? c.decode(Ref.self, forKey: .reply)
        comment = try? c.decode(Ref.self, forKey: .comment)
        tip = try? c.decode(Tip.self, forKey: .tip)
    }
    enum K: String, CodingKey { case kind, at, who, post, reply, comment, tip }
}
