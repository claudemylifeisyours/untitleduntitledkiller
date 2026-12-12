import SwiftUI
import PhotosUI

/// Social (owner, Dec 12; spec docs/ports.md "iOS Social page"): a sidebar page with three tabs, Friends | Feed | Profile.
/// Built on routes the server has today; the post cards, profile, people lists and Messages are the app's own.
struct SocialView: View {
    var close: () -> Void
    var openSide: () -> Void
    @Environment(\.theme) private var t
    @EnvironmentObject private var auth: Auth
    @ObservedObject private var store = ProfileStore.shared
    @State private var tab = 0
    /// Messages opened on a person from a friend's chat bubble.
    @State private var messages = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                // a page: no back key, the sidebar is the way out (CLAUDE.md)
                Button { close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { openSide() } } label: {
                    Image(systemName: "line.3.horizontal").font(.system(size: 18, weight: .bold))
                }.buttonStyle(.key(42)).accessibilityLabel("Menu")
                Text("Social").font(.compass(26, .bold))
                Spacer()
            }
            Segmented(items: [(0, "Friends"), (1, "Feed"), (2, "Profile")], value: $tab)
            Group {
                switch tab {
                case 0: SocialFriends(openProfile: { withAnimation { tab = 2 } }, message: message)
                case 1: SocialFeed()
                default: SocialProfile()
                }
            }.frame(maxHeight: .infinity, alignment: .top)
        }
        .padding(.horizontal, 16).padding(.top, 8)
        .foregroundStyle(t.ink)
        .background(t.ground.ignoresSafeArea())
        .task { await store.load() }
        .fullScreenCover(isPresented: $messages) { MessagesIsland(close: { messages = false }).presentationBackground(.clear) }
    }

    /// The chat bubble: the chat with that person, made if there is none yet, opened in Messages.
    private func message(_ handle: String) async throws {
        let s = MessagesStore.shared
        let id = try await s.startChat(with: handle)
        s.openChat(id)
        messages = true
    }
}

/// The few calls Social makes beyond the ones other screens already have.
enum SocialAPI {
    static func enc(_ h: String) -> String {
        let x = h.hasPrefix("@") ? String(h.dropFirst()) : h
        return x.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "._-"))) ?? x
    }
    @discardableResult static func follow(_ h: String, on: Bool) async throws -> String? {
        let j = try await API.json("/v1/follow/" + enc(h), method: on ? "POST" : "DELETE", body: on ? [String: Any]() : nil)
        return j["following"] as? String
    }
    static func mute(_ h: String) async { _ = try? await API.json("/v1/mute/" + enc(h), method: "POST", body: [String: Any]()); Haptic.tick() }
    static func block(_ h: String) async { _ = try? await API.json("/v1/block/" + enc(h), method: "POST", body: [String: Any]()); Haptic.tick() }
}

/// One person, as the people search and the friends list send them.
struct SocialPerson: Identifiable, Equatable {
    var handle: String
    var name: String
    var avatar: URL?
    var uid: String?
    var verified = false
    var priv = false
    var following: String?   // "ok", "pending" or nil
    var followsYou = false
    var me = false
    var sub = ""
    var id: String { handle }
    init?(_ d: [String: Any]) {
        guard let h = d["handle"] as? String, !h.isEmpty else { return nil }
        handle = h
        name = (d["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? h
        avatar = feedURL(d["avatar"] as? String)
        uid = d["uid"] as? String
        verified = d["verified"] as? Bool ?? false
        priv = d["private"] as? Bool ?? false
        following = d["following"] as? String
        followsYou = d["followsYou"] as? Bool ?? false
        me = d["me"] as? Bool ?? false
        if let n = d["followers"] as? Int, n > 0 { sub = n >= 1000 ? String(format: "%.1fk followers", Double(n) / 1000) : "\(n) follower\(n == 1 ? "" : "s")" }
    }
    var friend: Bool { following == "ok" && followsYou }
}

/// A person's round picture, their first letter until it loads.
struct SocialFace: View {
    var name: String
    var url: URL?
    var size: CGFloat = 46
    @Environment(\.theme) private var t
    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0x3a4660))
            Text(String(name.prefix(1)).uppercased()).font(.compass(size * 0.4, .heavy)).foregroundStyle(.white)
            if let u = url { Cover(url: u, clearWhileLoading: true) }
        }
        .frame(width: size, height: size).clipShape(Circle()).overlay(Circle().stroke(t.line))
    }
}

// MARK: Friends

struct SocialFriends: View {
    var openProfile: () -> Void
    var message: (String) async throws -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var store = ProfileStore.shared
    @State private var query = ""
    @State private var results: [SocialPerson] = []
    @State private var searching = false
    @State private var friends: [SocialPerson] = []
    @State private var friendsLoaded = false
    @State private var requests: [SocialPerson] = []
    @State private var showRequests = false
    @State private var lists = false
    @State private var open: PeopleList.Open?
    @State private var asking: SocialPerson?
    @State private var busy: Set<String> = []
    @State private var error: String?
    @FocusState private var typing: Bool

    private var me: String { store.profile?.handle ?? "" }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(t.ink3)
                TextField("Search people or @handle", text: $query).font(.compass(16)).focused($typing)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                if !query.isEmpty { Button("Cancel") { query = ""; typing = false }.font(.compass(15, .bold)).foregroundStyle(t.ink3) }
            }
            .padding(.horizontal, 14).frame(height: 46).island(14)
            if let e = error { Text(e).font(.compass(14, .bold)).foregroundStyle(t.danger) }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if query.trimmingCharacters(in: .whitespaces).isEmpty { home } else { found }
                }.padding(.bottom, 30)
            }
            .refreshable { await loadHome() }
        }
        .task { await loadHome() }
        .task(id: query) { await search() }
        .sheet(item: $open) { o in ProfileView(handle: o.handle).compassSheet() }
        .sheet(isPresented: $lists, onDismiss: { Task { await store.load(force: true) } }) {
            if !me.isEmpty { PeopleList(handle: me, kind: .followers, kinds: [.followers, .following], onMe: { lists = false; openProfile() }).compassSheet() }
        }
        .sheet(isPresented: $showRequests, onDismiss: { Task { await loadHome() } }) { SocialRequests(requests: $requests).compassSheet() }
        // a friend's ···: View profile, Unfriend, Mute, Block
        .confirmationDialog(asking.map { "@" + $0.handle } ?? "", isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }),
                            titleVisibility: .visible, presenting: asking) { p in
            Button("View profile") { open = PeopleList.Open(handle: p.handle) }
            Button("Unfriend", role: .destructive) { Task { await setFollow(p, on: false) } }
            Button("Mute") { Task { await SocialAPI.mute(p.handle) } }
            Button("Block", role: .destructive) { Task { await SocialAPI.block(p.handle); friends.removeAll { $0.id == p.id } } }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// The tight row under the search (owner: not stacked rows), then the friends.
    @ViewBuilder private var home: some View {
        HStack(spacing: 8) {
            Button { showRequests = true } label: {
                HStack(spacing: 6) {
                    Image(systemName: "person.badge.plus").font(.system(size: 16, weight: .semibold))
                    if !requests.isEmpty {
                        Text(String(requests.count)).font(.compass(12, .heavy)).foregroundStyle(.white)
                            .padding(.horizontal, 6).frame(minWidth: 20, minHeight: 20).background(Capsule().fill(Color.red))
                    }
                }.padding(.horizontal, 12).frame(height: 42).island(12)
            }.buttonStyle(.plain).accessibilityLabel(requests.isEmpty ? "Friend requests" : "\(requests.count) friend requests")
            Button { lists = true } label: {
                let c = store.profile?.counts
                (Text("\(c?.followers ?? 0)").bold() + Text(" Followers  ·  ").foregroundColor(t.ink3) + Text("\(c?.following ?? 0)").bold() + Text(" Following").foregroundColor(t.ink3))
                    .font(.compass(15)).lineLimit(1).minimumScaleFactor(0.8)
                    .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 42).island(12)
            }.buttonStyle(.plain).disabled(me.isEmpty)
        }.padding(.bottom, 14)
        Text("FRIENDS · \(friends.count)").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3).padding(.bottom, 6)
        if friendsLoaded && friends.isEmpty {
            Text("No friends yet. Friends are people who follow each other: search above and add someone.")
                .font(.compass(15)).foregroundStyle(t.ink3).padding(.vertical, 20)
        } else if !friendsLoaded {
            ProgressView().frame(maxWidth: .infinity).padding(20)
        }
        VStack(spacing: 0) {
            ForEach(friends) { p in
                HStack(spacing: 12) {
                    SocialFace(name: p.name, url: p.avatar)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(p.name).font(.compass(17, .bold)).lineLimit(1)
                        Text("@" + p.handle).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                    }
                    Spacer(minLength: 6)
                    Button { Task { do { try await message(p.handle) } catch { self.error = FeedAPI.message(error, fallback: "The chat could not be opened. Please try again.") } } } label: {
                        Image(systemName: "bubble.left").font(.system(size: 17, weight: .semibold)).frame(width: 40, height: 40)
                    }.buttonStyle(.plain).accessibilityLabel("Message " + p.name)
                    Button { asking = p } label: {
                        Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 36, height: 40)
                    }.buttonStyle(.plain).accessibilityLabel("More for " + p.name)
                }
                .padding(.horizontal, 12).padding(.vertical, 8).contentShape(Rectangle())
                .onTapGesture { open = PeopleList.Open(handle: p.handle) }
                .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
            }
        }.island(16)
    }

    @ViewBuilder private var found: some View {
        Text("PEOPLE").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3).padding(.bottom, 6)
        if searching && results.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(20) }
        else if results.isEmpty { Text("No one found.").font(.compass(15)).foregroundStyle(t.ink3).padding(.vertical, 20) }
        VStack(spacing: 0) {
            ForEach(results) { p in
                HStack(spacing: 12) {
                    SocialFace(name: p.name, url: p.avatar)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 4) {
                            Text(p.name).font(.compass(17, .bold)).lineLimit(1)
                            if p.verified { VerifiedSeal(size: 14) }
                            if p.priv { Image(systemName: "lock").font(.system(size: 12, weight: .bold)).foregroundStyle(t.ink3) }
                        }
                        Text("@" + p.handle + (p.sub.isEmpty ? "" : " · " + p.sub)).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                    }
                    Spacer(minLength: 6)
                    if !p.me { key(p) }
                }
                .padding(.horizontal, 12).padding(.vertical, 8).contentShape(Rectangle())
                .onTapGesture { open = PeopleList.Open(handle: p.handle) }
                .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
            }
        }.island(16)
    }

    /// Add friend, Follow back, Requested (tap to cancel) or Friends (tap: Unfriend, Mute, View profile).
    private func key(_ p: SocialPerson) -> some View {
        let label: String = p.friend ? "Friends" : p.following == "ok" ? "Following" : p.following == "pending" ? "Requested" : p.followsYou ? "Follow back" : "Add friend"
        let filled: Bool = p.following == nil
        return Button {
            if p.following == "ok" { asking = p } else { Task { await setFollow(p, on: p.following == nil) } }
        } label: {
            Text(label).font(.compass(14, .bold)).foregroundStyle(filled ? t.bg : t.ink)
                .padding(.horizontal, 14).frame(minHeight: 34)
                .background(Capsule().fill(filled ? t.ink : Color.clear))
                .overlay(Capsule().stroke(filled ? Color.clear : t.ink.opacity(0.5), lineWidth: 1.5))
        }
        .buttonStyle(.plain).disabled(busy.contains(p.id)).opacity(busy.contains(p.id) ? 0.6 : 1)
    }

    private func setFollow(_ p: SocialPerson, on: Bool) async {
        busy.insert(p.id); error = nil; defer { busy.remove(p.id) }
        do {
            let st = try await SocialAPI.follow(p.handle, on: on)
            if let i = results.firstIndex(where: { $0.id == p.id }) { results[i].following = st }
            if !on || st == nil { friends.removeAll { $0.id == p.id } }
            Haptic.tick()
            await store.load(force: true)
        } catch { self.error = FeedAPI.message(error, fallback: "That did not go through. Please try again.") }
    }

    private func loadHome() async {
        async let f = try? API.json("/v1/me/friends")
        async let r = try? API.json("/v1/me/requests")
        let (fj, rj) = await (f, r)
        if let fj { friends = ((fj["friends"] as? [[String: Any]]) ?? []).compactMap { d in
            var p = SocialPerson(d); p?.following = "ok"; p?.followsYou = true; return p } }
        if let rj { requests = ((rj["requests"] as? [[String: Any]]) ?? []).compactMap { SocialPerson($0) } }
        friendsLoaded = true
    }

    private func search() async {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { results = []; return }
        try? await Task.sleep(for: .milliseconds(250)) // typing: only the last word searched
        guard !Task.isCancelled else { return }
        searching = true; defer { searching = false }
        let e = q.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? q
        guard let j = try? await API.json("/v1/search?type=users&q=" + e), !Task.isCancelled else { return }
        results = ((j["users"] as? [[String: Any]]) ?? []).compactMap { SocialPerson($0) }
    }
}

/// Follow requests to a private profile: Accept or ×.
struct SocialRequests: View {
    @Binding var requests: [SocialPerson]
    @Environment(\.theme) private var t
    @State private var error: String?
    var body: some View {
        CompassSheet {
            VStack(alignment: .leading, spacing: 12) {
                Text("Friend requests").font(.compass(24, .heavy)).padding(.horizontal, 6)
                if let e = error { Text(e).font(.compass(14, .bold)).foregroundStyle(t.danger) }
                if requests.isEmpty {
                    Text("No requests. They only come when your profile is private: Accept lets them follow you; follow them back and you're friends.")
                        .font(.compass(15)).foregroundStyle(t.ink3).padding(.vertical, 20)
                }
                ForEach(requests) { p in
                    HStack(spacing: 12) {
                        SocialFace(name: p.name, url: p.avatar)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.name).font(.compass(17, .bold)).lineLimit(1)
                            Text("@" + p.handle).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                        }
                        Spacer(minLength: 6)
                        Button("Accept") { Task { await answer(p, "approve") } }.buttonStyle(.silver)
                        Button { Task { await answer(p, "deny") } } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).frame(width: 34, height: 34) }
                            .buttonStyle(.key(34)).accessibilityLabel("Decline")
                    }
                    .padding(.vertical, 8).overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
                }
            }
        }
    }
    private func answer(_ p: SocialPerson, _ action: String) async {
        guard let uid = p.uid else { return }
        do {
            _ = try await API.json("/v1/me/requests/" + uid, body: ["action": action])
            requests.removeAll { $0.id == p.id }; Haptic.tick()
        } catch { self.error = FeedAPI.message(error, fallback: "That did not go through. Please try again.") }
    }
}

// MARK: Feed

/// Following only, newest first: no For You, no ranking (owner).
struct SocialFeed: View {
    @Environment(\.theme) private var t
    @State private var posts: [FeedPost] = []
    @State private var next: String?
    @State private var loading = false
    @State private var loaded = false
    @State private var error: String?
    @State private var composing = false
    @State private var thread: FeedPostRef?
    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    HStack {
                        (Text("Following").bold() + Text(" · newest first").foregroundColor(t.ink3)).font(.compass(14))
                        Spacer()
                    }
                    if let e = error, posts.isEmpty {
                        Text(e).font(.compass(15)).foregroundStyle(t.ink2).frame(maxWidth: .infinity).padding(.vertical, 24)
                    } else if !loaded {
                        ProgressView().frame(maxWidth: .infinity).padding(24)
                    } else if posts.isEmpty {
                        Text("Nothing here yet. Posts from you and the people you follow show here, newest first.")
                            .font(.compass(15)).foregroundStyle(t.ink3).frame(maxWidth: .infinity).padding(.vertical, 24)
                    }
                    ForEach(posts) { p in
                        PostCard(post: p, changed: update, onOpen: { thread = FeedPostRef(id: p.id) }, own: p.author.handle == ProfileStore.shared.profile?.handle,
                                 removed: { id in posts.removeAll { $0.id == id } })
                            .onAppear { if p.id == posts.last?.id { Task { await load(more: true) } } }
                    }
                    if loading && !posts.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(12) }
                }.padding(.bottom, 90)
            }
            .refreshable { await load(more: false) }
            Button { composing = true } label: {
                Image(systemName: "square.and.pencil").font(.system(size: 20, weight: .bold)).frame(width: 58, height: 58)
            }.buttonStyle(.key(58, silver: true)).padding(.trailing, 4).padding(.bottom, 18).accessibilityLabel("New post")
        }
        .task { if !loaded { await load(more: false) } }
        .sheet(isPresented: $composing) { FeedComposer(onPosted: { p in posts.insert(p, at: 0) }).compassSheet() }
        .sheet(item: $thread) { r in PostThreadView(id: r.id, changed: update, removed: { id in posts.removeAll { $0.id == id } }).compassSheet() }
    }
    private func update(_ p: FeedPost) { if let i = posts.firstIndex(where: { $0.id == p.id }) { posts[i] = p } }
    private func load(more: Bool) async {
        if more && (loading || next == nil) { return }
        loading = true; defer { loading = false; loaded = true }
        var path = "/v1/feed?tab=following"
        if more, let n = next { path += "&cursor=" + (n.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? n) }
        do {
            let r: FeedPage = try await API.call(path)
            posts = more ? posts + r.posts.filter { g in !posts.contains { $0.id == g.id } } : r.posts
            next = r.next; error = nil
        } catch { if !more { self.error = FeedAPI.message(error, fallback: "The feed could not be loaded. Pull to try again.") } }
    }
}

// MARK: Profile

/// Social profile | Artist profile.
struct SocialProfile: View {
    @State private var artist = false
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Segmented(items: [(false, "Social profile"), (true, "Artist profile")], value: $artist).frame(maxWidth: 320)
            if artist { ArtistProfileTab() } else { ProfileView(embedded: true) }
        }
    }
}

/// Your artist page as fans see it, with Edit artist page; off, one Turn on Artist profile key.
struct ArtistProfileTab: View {
    @Environment(\.theme) private var t
    @ObservedObject private var store = ProfileStore.shared
    @State private var page: [String: Any]?
    @State private var off = false
    @State private var loaded = false
    @State private var editing = false
    private var me: String { store.profile?.handle ?? "" }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if !loaded { ProgressView().frame(maxWidth: .infinity).padding(30) }
                else if off || page == nil {
                    Text("Your artist profile is off. Turn it on to give fans a page with your music, your own bio and links.")
                        .font(.compass(16)).foregroundStyle(t.ink3).padding(.vertical, 12)
                    Button("Turn on Artist profile") { editing = true }.buttonStyle(.silver).frame(maxWidth: .infinity)
                } else if let p = page { shown(p) }
            }.padding(.bottom, 30)
        }
        .task(id: me) { await load() }
        .sheet(isPresented: $editing, onDismiss: { Task { await load() } }) { ArtistPageEdit().compassSheet() }
    }

    @ViewBuilder private func shown(_ p: [String: Any]) -> some View {
        let pg = p["page"] as? [String: Any] ?? [:]
        let hero: URL? = feedURL((p["heroPhone"] as? String) ?? (p["hero"] as? String))
        let accent: Color = (pg["accent"] as? String).flatMap(Self.hex) ?? t.accent
        ZStack(alignment: .bottomLeading) {
            LinearGradient(colors: [accent, accent.opacity(0.35)], startPoint: .topLeading, endPoint: .bottomTrailing)
            if let hero { Cover(url: hero, clearWhileLoading: true) }
            LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
            VStack(alignment: .leading, spacing: 4) {
                Text("ARTIST").font(.compass(12, .heavy)).tracking(2).foregroundStyle(.white.opacity(0.8))
                Text(((p["name"] as? String) ?? "").uppercased()).font(.compass(30, .heavy)).foregroundStyle(.white).lineLimit(2)
                if let tl = pg["tagline"] as? String, !tl.isEmpty { Text(tl).font(.compass(15)).foregroundStyle(.white.opacity(0.9)) }
            }.padding(18)
        }
        .frame(height: 220).clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        Button("Edit artist page") { editing = true }.buttonStyle(.key).frame(maxWidth: .infinity)
        if let latest = p["latest"] as? [String: Any] {
            Text("LATEST RELEASE").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3)
            HStack(spacing: 12) {
                Cover(url: feedURL(latest["cover"] as? String)).frame(width: 64, height: 64).clipShape(RoundedRectangle(cornerRadius: 8))
                VStack(alignment: .leading, spacing: 2) {
                    Text(latest["title"] as? String ?? "").font(.compass(17, .bold))
                    Text("\(((latest["songs"] as? [Any]) ?? []).count) songs").font(.compass(14)).foregroundStyle(t.ink3)
                }
                Spacer()
            }.padding(10).island(16)
        }
        if let top = p["top"] as? [[String: Any]], !top.isEmpty {
            Text("TOP SONGS").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3)
            VStack(spacing: 0) {
                ForEach(Array(top.enumerated()), id: \.offset) { i, s in
                    HStack(spacing: 12) {
                        Text(String(i + 1)).font(.compass(15, .bold)).foregroundStyle(t.ink3).frame(width: 22)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(s["title"] as? String ?? "").font(.compass(16, .bold)).lineLimit(1)
                            Text(s["album"] as? String ?? "").font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
                        }
                        Spacer()
                    }.padding(.horizontal, 12).frame(minHeight: 50).overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
                }
            }.island(16)
        }
        if let bio = p["bio"] as? String, !bio.isEmpty {
            Text("ABOUT").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3)
            Text(bio).font(.compass(15)).padding(14).frame(maxWidth: .infinity, alignment: .leading).island(16)
        }
    }

    static func hex(_ s: String) -> Color? {
        let h = s.hasPrefix("#") ? String(s.dropFirst()) : s
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        return Color(hex: v)
    }

    private func load() async {
        defer { loaded = true }
        guard !me.isEmpty else { off = true; return }
        let mine = try? await API.json("/v1/me/artist")
        off = (mine?["artist_on"] as? Bool) != true
        if off { page = nil; return }
        page = try? await API.json("/v1/artist/" + SocialAPI.enc(me))
    }
}

/// Edit artist page: on or off, the name (once a year), tagline, pictures, accent, sections, and its own bio and links.
struct ArtistPageEdit: View {
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var on = false
    @State private var name = ""
    @State private var nameWas = ""
    @State private var next: Double?
    @State private var tagline = ""
    @State private var accent = ""
    @State private var sections: [String: Bool] = ["latest": true, "top": true, "albums": true, "cds": true, "about": true]
    @State private var bio = ""
    @State private var location = ""
    @State private var website = ""
    @State private var instagram = ""
    @State private var tiktok = ""
    @State private var pics: [String: URL] = [:]
    @State private var picking: String?
    @State private var item: PhotosPickerItem?
    @State private var busy = false
    @State private var error: String?
    @State private var loaded = false
    private static let accents = ["#78bcff", "#b04ce0", "#e0393e", "#1fb98a", "#f08c1a", "#eef3fa"]
    private static let sectionNames: [(String, String)] = [("latest", "Latest release"), ("top", "Top songs"), ("albums", "Albums, singles & EPs"), ("cds", "CDs"), ("about", "About")]

    var body: some View {
        NavigationStack {
            Form {
                if let e = error { Text(e).font(.compass(14, .bold)).foregroundStyle(t.danger) }
                nameSection
                picturesSection
                accentSection
                pageSection
                aboutSection
            }
            .settingsLook()
            .disabled(!loaded || busy)
            .navigationTitle("Artist page").navigationBarTitleDisplayMode(.inline)
            .toolbar { toolbar }
        }
        .task { await load() }
        .photosPicker(isPresented: pickerShown, selection: $item, matching: .images)
        .onChange(of: item) { _, it in if let it, let k = picking { Task { await upload(it, k) } } }
    }

    // each part on its own, so the compiler checks them one at a time
    private var pickerShown: Binding<Bool> { Binding(get: { picking != nil }, set: { if !$0 && item == nil { picking = nil } }) }
    @ToolbarContentBuilder private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) { if busy { ProgressView() } else { Button("Save") { Task { await save() } }.bold() } }
    }
    private var nameSection: some View {
        Section {
            Toggle("Artist profile", isOn: $on)
            VStack(alignment: .leading, spacing: 2) {
                TextField("Artist name", text: $name).font(.compass(16, .bold)).disabled(locked)
                Text(nameNote).font(.compass(12)).foregroundStyle(t.ink3)
            }
            TextField("Tagline", text: $tagline)
        }
    }
    private var nameNote: String { locked ? "Can change once a year. Next change: " + nextText : "Can change once a year (the first is free)." }
    private var picturesSection: some View {
        Section("Pictures") {
            HStack(spacing: 14) {
                pic("avatar", "Round", circle: true)
                pic("herom", "Hero (phone)")
                pic("cdbg", "CD Player bg")
            }.padding(.vertical, 6)
        }
    }
    private var accentSection: some View {
        Section("Accent") {
            HStack(spacing: 12) {
                ForEach(Self.accents, id: \.self) { a in swatch(a) }
            }.padding(.vertical, 6)
        }
    }
    private func swatch(_ a: String) -> some View {
        let on: Bool = accent == a
        let fill: Color = ArtistProfileTab.hex(a) ?? .gray
        return Circle().fill(fill).frame(width: 34, height: 34)
            .overlay(Circle().stroke(t.ink, lineWidth: on ? 3 : 0).padding(-4))
            .onTapGesture { accent = a; Haptic.tick() }
            .accessibilityLabel("Accent " + a).accessibilityAddTraits(on ? .isSelected : [])
    }
    private var pageSection: some View {
        Section("On your page") {
            ForEach(Self.sectionNames, id: \.0) { s in Toggle(s.1, isOn: shows(s.0)) }
        }
    }
    private func shows(_ k: String) -> Binding<Bool> { Binding(get: { sections[k] ?? true }, set: { sections[k] = $0 }) }
    private var aboutSection: some View {
        Section {
            TextField("Bio", text: $bio, axis: .vertical).lineLimit(2...6)
            TextField("Location", text: $location)
            TextField("Website", text: $website).textInputAutocapitalization(.never).keyboardType(.URL)
            TextField("Instagram", text: $instagram).textInputAutocapitalization(.never)
            TextField("TikTok", text: $tiktok).textInputAutocapitalization(.never)
        } header: { Text("About") } footer: { Text("Your artist page keeps its own bio and links, apart from your social profile.") }
    }

    private var locked: Bool { next.map { $0 > Date().timeIntervalSince1970 * 1000 } ?? false }
    private var nextText: String {
        guard let n = next else { return "" }
        let f = DateFormatter(); f.dateFormat = "MMM yyyy"
        return f.string(from: Date(timeIntervalSince1970: n / 1000))
    }

    private func pic(_ k: String, _ label: String, circle: Bool = false) -> some View {
        Button { item = nil; picking = k } label: {
            VStack(spacing: 6) {
                ZStack {
                    RoundedRectangle(cornerRadius: circle ? 30 : 10).fill(t.panel2)
                    if let u = pics[k] { Cover(url: u, clearWhileLoading: true) } else { Image(systemName: "photo").foregroundStyle(t.ink3) }
                }
                .frame(width: circle ? 60 : 50, height: circle ? 60 : 64)
                .clipShape(RoundedRectangle(cornerRadius: circle ? 30 : 10))
                Text(label).font(.compass(12, .bold)).foregroundStyle(t.ink3)
            }.frame(maxWidth: .infinity)
        }.buttonStyle(.plain)
    }

    private func load() async {
        defer { loaded = true }
        do {
            let j = try await API.json("/v1/me/artist")
            on = j["artist_on"] as? Bool ?? false
            name = j["artist"] as? String ?? ""; nameWas = name
            next = j["artist_next"] as? Double
            bio = j["bio"] as? String ?? ""; location = j["location"] as? String ?? ""; website = j["website"] as? String ?? ""
            instagram = j["instagram"] as? String ?? ""; tiktok = j["tiktok"] as? String ?? ""
            if let pg = j["page"] as? [String: Any] {
                tagline = pg["tagline"] as? String ?? ""; accent = pg["accent"] as? String ?? ""
                if let s = pg["sections"] as? [String: Bool] { sections.merge(s) { $1 } }
            }
            for (k, f) in [("avatar", "avatar"), ("herom", "heroPhone"), ("cdbg", "cdbg")] { if let u = feedURL(j[f] as? String) { pics[k] = u } }
        } catch { self.error = FeedAPI.message(error, fallback: "Your artist page could not be loaded. Please try again.") }
    }

    private func save() async {
        busy = true; error = nil; defer { busy = false }
        var body: [String: Any] = ["artist_on": on, "bio": bio, "location": location, "website": website, "instagram": instagram, "tiktok": tiktok,
                                   "page": ["tagline": tagline, "accent": accent, "sections": sections] as [String: Any]]
        let n = name.trimmingCharacters(in: .whitespaces)
        if n != nameWas { body["artist"] = n }
        do { _ = try await API.json("/v1/me/artist", method: "PUT", body: body); Haptic.done(.success); dismiss() }
        catch { self.error = FeedAPI.message(error, fallback: "Your artist page could not be saved. Please try again.") }
    }

    private func upload(_ it: PhotosPickerItem, _ k: String) async {
        defer { item = nil; picking = nil }
        guard let d = try? await it.loadTransferable(type: Data.self), let img = UIImage(data: d) else { return }
        // under the server's limits (1 MB round, 3 MB the others): a JPEG, scaled down
        let side: CGFloat = k == "avatar" ? 800 : 1600
        let s = min(1, side / max(img.size.width, img.size.height))
        let out = UIGraphicsImageRenderer(size: CGSize(width: img.size.width * s, height: img.size.height * s)).image { _ in img.draw(in: CGRect(origin: .zero, size: CGSize(width: img.size.width * s, height: img.size.height * s))) }
        guard let jpg = out.jpegData(compressionQuality: 0.82) else { return }
        busy = true; defer { busy = false }
        do {
            let r = try await API.raw("/v1/me/artist/" + k, method: "PUT", contentType: "image/jpeg", bytes: jpg)
            if let j = try? JSONSerialization.jsonObject(with: r) as? [String: Any], let u = feedURL(j["url"] as? String) { pics[k] = u }
            Haptic.tick()
        } catch { self.error = FeedAPI.message(error, fallback: "The picture could not be uploaded. Please try again.") }
    }
}
