import SwiftUI
import PhotosUI
import UIKit

/// The social feed, as on the desktop (Stream › Feed) and the phone web app: For you, Following (with a Friends filter) and
/// Compass Picks; a composer with text, up to four pictures and an attached album; likes, shouts, bookmarks and comments.
/// Server routes (backend/token-server/src/posts.js, feed2.js, stream.js):
///   GET  /v1/feed?tab=foryou|following|friends&cursor=      { posts, next }
///   GET  /v1/stream/picks?cursor=                           { posts (each with pick: { note }), next }
///   POST /v1/posts { text, media: [{ data: data:image/jpeg;base64,... }], release?, reply_to? }   { ok, post }
///   GET  /v1/posts/:id                                      { post, replies }
///   POST|DELETE /v1/posts/:id/like | /repost | /bookmark
struct FeedView: View {
    var close: () -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var auth = Auth.shared
    @StateObject private var model = FeedModel()
    @State private var composing = false
    @State private var thread: FeedPostRef?

    var body: some View {
        VStack(spacing: 0) {
            header.padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 10)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if model.tab == .following {
                        HStack {
                            Spacer()
                            Button { model.friendsOnly.toggle(); Task { await model.reload() } } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: model.friendsOnly ? "checkmark.circle.fill" : "circle").font(.system(size: 14, weight: .bold))
                                    Text("Friends only").font(.compass(14, .bold))
                                }.padding(.horizontal, 12).frame(height: 34).slot(17)
                            }.buttonStyle(.plain).foregroundStyle(model.friendsOnly ? t.ink : t.ink2)
                        }
                    }
                    if let e = model.error, model.posts.isEmpty {
                        message(e, symbol: "exclamationmark.triangle")
                    } else if !model.loaded {
                        ProgressView().frame(maxWidth: .infinity).padding(40)
                    } else if model.posts.isEmpty {
                        message(model.emptyText, symbol: "text.bubble")
                    }
                    ForEach(model.posts) { p in
                        PostCard(post: p, changed: { model.update($0) }, onOpen: { thread = FeedPostRef(id: p.id) })
                            .onAppear { if p.id == model.posts.last?.id { Task { await model.more() } } }
                    }
                    if model.loading && !model.posts.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(16) }
                    if let e = model.error, !model.posts.isEmpty { Text(e).font(.compass(14)).foregroundStyle(t.danger).frame(maxWidth: .infinity) }
                }
                .padding(.horizontal, 16).padding(.bottom, 30)
            }
            .refreshable { await model.reload() }
            .scrollContentBackground(.hidden)
        }
        .background(t.ground.ignoresSafeArea())
        .task { if !model.loaded { await model.reload() } }
        .onChange(of: model.tab) { _, _ in Task { await model.reload() } }
        .sheet(isPresented: $composing) {
            FeedComposer(onPosted: { p in model.posted(p) }).compassSheet()
        }
        .sheet(item: $thread) { r in
            PostThreadView(id: r.id, changed: { model.update($0) }).compassSheet()
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Button(action: close) { Image(systemName: "xmark").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42))
                    .accessibilityLabel("Close")
                Text("Feed").font(.compass(26, .bold)).lineLimit(1)
                Spacer()
                Button { composing = true } label: { Image(systemName: "square.and.pencil").font(.system(size: 18, weight: .semibold)) }
                    .buttonStyle(.key(42, silver: true)).accessibilityLabel("New post")
                    .disabled(auth.user == nil)
            }
            Segmented(items: [(FeedModel.Tab.foryou, "For you"), (.following, "Following"), (.picks, "Compass Picks")], value: $model.tab)
        }
    }

    private func message(_ s: String, symbol: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: symbol).font(.system(size: 30, weight: .semibold)).foregroundStyle(t.ink3)
            Text(s).font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity).padding(.vertical, 50).padding(.horizontal, 20)
    }
}

/// A post to open in its own sheet (comments).
struct FeedPostRef: Identifiable, Hashable { var id: String }

// MARK: - the feed's data

@MainActor final class FeedModel: ObservableObject {
    enum Tab: String, Hashable { case foryou, following, picks }
    @Published var tab: Tab = .foryou
    @Published var friendsOnly = false
    @Published private(set) var posts: [FeedPost] = []
    @Published private(set) var next: String?
    @Published private(set) var loading = false
    @Published private(set) var loaded = false
    @Published private(set) var error: String?
    private var gen = 0

    var emptyText: String {
        switch tab {
        case .foryou: "There is nothing for you yet. Follow a few people to make this feed yours."
        case .following: friendsOnly ? "There are no posts from friends yet. Friends are people who follow each other." : "Your feed is quiet. Follow people to see their posts here."
        case .picks: "There are no Compass Picks yet. Posts the Compass team picks appear here, with a short note."
        }
    }

    private func path(_ cursor: String?) -> String {
        let base = tab == .picks ? "/v1/stream/picks" : "/v1/feed?tab=" + (tab == .following && friendsOnly ? "friends" : tab.rawValue)
        guard let c = cursor else { return base }
        return base + (base.contains("?") ? "&" : "?") + "cursor=" + (c.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? c)
    }

    func reload() async {
        guard Auth.shared.user != nil else { loaded = true; posts = []; error = "Sign in to your Compass account to see the feed."; return }
        gen += 1; let g = gen
        loading = true
        do {
            let r: FeedPage = try await API.call(path(nil))
            guard g == gen else { return }
            posts = r.posts; next = r.next; error = nil
        } catch {
            guard g == gen else { return }
            self.error = FeedAPI.message(error, fallback: "The feed could not be loaded.")
        }
        loading = false; loaded = true
    }

    func more() async {
        guard let n = next, !loading else { return }
        let g = gen; loading = true
        do {
            let r: FeedPage = try await API.call(path(n))
            guard g == gen else { return }
            let have = Set(posts.map(\.id))
            posts += r.posts.filter { !have.contains($0.id) }; next = r.next; error = nil
        } catch {
            guard g == gen else { return }
            self.error = FeedAPI.message(error, fallback: "More posts could not be loaded.")
        }
        loading = false
    }

    func update(_ p: FeedPost) {
        for i in posts.indices where posts[i].id == p.id {
            // keep how the post came into this feed (a shout, a pick, a suggestion)
            var q = p; q.repost = posts[i].repost; q.suggested = posts[i].suggested; q.pickNote = posts[i].pickNote; q.isPick = posts[i].isPick
            posts[i] = q
        }
    }

    /// Your new post tops For you and Following (as on the desktop).
    func posted(_ p: FeedPost) { if tab != .picks { posts.insert(p, at: 0) } }
}

struct FeedPage: Decodable {
    var posts: [FeedPost]
    var next: String?
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        posts = ((try? c.decode([Lossy<FeedPost>].self, forKey: .posts)) ?? []).compactMap(\.value)
        next = (try? c.decode(String.self, forKey: .next)) ?? (try? c.decode(Int.self, forKey: .next)).map { String($0) }
    }
    enum K: String, CodingKey { case posts, next }
}

/// A post as the server sends it (posts.js postsOut). Only what the phone shows is read.
struct FeedPost: Decodable, Identifiable, Equatable {
    struct Author: Decodable, Equatable {
        var handle: String, name: String, avatar: String?, verified: Bool, founder: Bool
        var display: String { name.isEmpty ? "@" + handle : name }
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: K.self)
            handle = (try? c.decode(String.self, forKey: .handle)) ?? ""
            name = (try? c.decode(String.self, forKey: .name)) ?? ""
            avatar = try? c.decode(String.self, forKey: .avatar)
            verified = (try? c.decode(Bool.self, forKey: .verified)) ?? false
            founder = (try? c.decode(Bool.self, forKey: .founder)) ?? false
        }
        enum K: String, CodingKey { case handle, name, avatar, verified, founder }
    }
    struct Media: Decodable, Equatable, Hashable { var url: String; var w: Double?; var h: Double? }
    struct Release: Decodable, Equatable { var id: String; var title: String; var artist: String?; var cover: String? }
    struct Song: Decodable, Equatable { var url: String; var title: String; var artist: String?; var duration: Double?; var cover: String? }
    struct Who: Decodable, Equatable { var handle: String?; var name: String? }
    struct Repost: Decodable, Equatable { var by: Who }
    private struct Pick: Decodable { var note: String? }

    var id: String
    var author: Author
    var text: String
    var media: [Media]
    var release: Release?
    var song: Song?
    var replyTo: String?
    var created: Double
    var likes: Int
    var liked: Bool
    var replies: Int
    var countsHidden: Bool
    var canComment: Bool
    var reposts: Int
    var reposted: Bool
    var bookmarked: Bool
    var hasPoll: Bool
    var hasVideo: Bool
    var repost: Repost?
    var suggested: Bool
    var isPick: Bool
    var pickNote: String?

    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        author = try c.decode(Author.self, forKey: .author)
        text = (try? c.decode(String.self, forKey: .text)) ?? ""
        media = ((try? c.decode([Lossy<Media>].self, forKey: .media)) ?? []).compactMap(\.value)
        release = try? c.decode(Release.self, forKey: .release)
        song = try? c.decode(Song.self, forKey: .song)
        replyTo = try? c.decode(String.self, forKey: .reply_to)
        created = (try? c.decode(Double.self, forKey: .created)) ?? 0
        likes = (try? c.decode(Int.self, forKey: .likes)) ?? 0
        liked = (try? c.decode(Bool.self, forKey: .liked)) ?? false
        replies = (try? c.decode(Int.self, forKey: .replies)) ?? 0
        countsHidden = (try? c.decode(Bool.self, forKey: .countsHidden)) ?? false
        canComment = (try? c.decode(Bool.self, forKey: .canComment)) ?? true
        reposts = (try? c.decode(Int.self, forKey: .reposts)) ?? 0
        reposted = (try? c.decode(Bool.self, forKey: .reposted)) ?? false
        bookmarked = (try? c.decode(Bool.self, forKey: .bookmarked)) ?? false
        hasPoll = ((try? c.decodeNil(forKey: .poll)) == false) && c.contains(.poll)
        hasVideo = ((try? c.decodeNil(forKey: .video)) == false) && c.contains(.video)
        repost = try? c.decode(Repost.self, forKey: .repost)
        suggested = (try? c.decode(Bool.self, forKey: .suggested)) ?? false
        let pick = try? c.decode(Pick.self, forKey: .pick)
        isPick = pick != nil
        pickNote = pick?.note
    }
    enum K: String, CodingKey { case id, author, text, media, release, song, reply_to, created, likes, liked, replies, countsHidden, canComment, reposts, reposted, bookmarked, poll, video, repost, suggested, pick }
}

/// Calls on one post, and the wording of what goes wrong.
enum FeedAPI {
    static func path(_ id: String) -> String {
        "/v1/posts/" + (id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_"))) ?? id)
    }
    /// Like or unlike; the server's answer settles the count.
    static func like(_ p: FeedPost) async throws -> FeedPost {
        var p = p
        let j = try await API.json(path(p.id) + "/like", method: p.liked ? "DELETE" : "POST")
        p.liked = j["liked"] as? Bool ?? !p.liked
        p.likes = j["likes"] as? Int ?? p.likes
        p.countsHidden = j["countsHidden"] as? Bool ?? p.countsHidden
        return p
    }
    /// Shout (repost to your followers) or undo it.
    static func shout(_ p: FeedPost) async throws -> FeedPost {
        var p = p
        let j = try await API.json(path(p.id) + "/repost", method: p.reposted ? "DELETE" : "POST")
        p.reposted = j["reposted"] as? Bool ?? !p.reposted
        p.reposts = j["reposts"] as? Int ?? p.reposts
        return p
    }
    static func bookmark(_ p: FeedPost) async throws -> FeedPost {
        var p = p
        let j = try await API.json(path(p.id) + "/bookmark", method: p.bookmarked ? "DELETE" : "POST")
        p.bookmarked = j["bookmarked"] as? Bool ?? !p.bookmarked
        return p
    }
    struct Created: Decodable { var post: FeedPost }

    static func message(_ e: Error, fallback: String) -> String {
        if let f = e as? API.Failure {
            switch f.status {
            case 401: return "Sign in to your Compass account first."
            case 409 where f.message.localizedCaseInsensitiveContains("username"): return "Choose a username on your Compass profile before you post."
            case 503: return "The feed is not available on the Compass server yet."
            case 429: return "Please wait a moment before trying again."
            case 0: return fallback
            default: return f.message
            }
        }
        if (e as? URLError) != nil { return "The Compass server could not be reached. Check your connection and try again." }
        return fallback
    }
}

/// A server path (/v1/pub/...) or a full link, as a URL.
func feedURL(_ s: String?) -> URL? {
    guard let s, !s.isEmpty else { return nil }
    if s.hasPrefix("https://") || s.hasPrefix("http://") { return URL(string: s) }
    return s.hasPrefix("/") ? API.url(s) : nil
}

/// How long ago, in formal words: "Just now", "5 minutes ago", then the date after a week. Takes milliseconds or seconds.
func feedAgo(_ at: Double) -> String {
    let ms = at < 1e12 ? at * 1000 : at
    let d = Date(timeIntervalSince1970: ms / 1000), s = Date().timeIntervalSince(d)
    if s < 60 { return "Just now" }
    if s < 7 * 86400 {
        let f = RelativeDateTimeFormatter(); f.unitsStyle = .full; f.dateTimeStyle = .numeric
        return f.localizedString(for: d, relativeTo: Date())
    }
    return d.formatted(date: .abbreviated, time: .omitted)
}

/// A round picture of someone (their initial while it loads, or when they have none).
struct FeedAvatar: View {
    var url: String?
    var name: String
    var size: CGFloat = 40
    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0x3a4660))
            Text(String(name.replacingOccurrences(of: "@", with: "").prefix(1)).uppercased()).font(.compass(size * 0.42, .bold)).foregroundStyle(.white)
            if let u = feedURL(url) { AsyncImage(url: u) { $0.resizable().scaledToFill() } placeholder: { Color.clear } }
        }
        .frame(width: size, height: size).clipShape(Circle()).overlay(Circle().stroke(Color.white.opacity(0.2)))
    }
}

// MARK: - one post

struct PostCard: View {
    var post: FeedPost
    var changed: (FeedPost) -> Void
    /// Opens the post with its comments; nil inside that sheet.
    var onOpen: (() -> Void)? = nil
    @Environment(\.theme) private var t
    @State private var busy = false
    @State private var err: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let r = post.repost {
                context("arrow.2.squarepath", (r.by.name?.isEmpty == false ? r.by.name! : "@" + (r.by.handle ?? "")) + " shouted this")
            } else if post.isPick {
                context("star.fill", "Compass Pick" + (post.pickNote.map { $0.isEmpty ? "" : ": " + $0 } ?? ""))
            } else if post.suggested {
                context("sparkles", "Suggested for you")
            }
            HStack(alignment: .top, spacing: 10) {
                FeedAvatar(url: post.author.avatar, name: post.author.display, size: 42)
                VStack(alignment: .leading, spacing: 8) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 5) {
                            Text(post.author.display).font(.compass(16, .bold)).lineLimit(1)
                            if post.author.verified { VerifiedSeal(size: 14) }
                        }
                        Text("@" + post.author.handle + " · " + feedAgo(post.created)).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
                    }
                    if !post.text.isEmpty {
                        Text(post.text).font(.compass(16)).foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true)
                    }
                    if !post.media.isEmpty { FeedMediaGrid(media: post.media) }
                    if let s = post.song { songBox(s) }
                    if let r = post.release { releaseBox(r) }
                    if post.hasPoll || post.hasVideo {
                        Text(post.hasPoll ? "This post has a poll. Open it in Compass Music Player on your computer to vote." : "This post has a video. Open it in Compass Music Player on your computer to watch it.")
                            .font(.compass(13)).foregroundStyle(t.ink3)
                    }
                    actions
                    if let e = err { Text(e).font(.compass(13)).foregroundStyle(t.danger) }
                }
            }
        }
        .padding(14)
        .compassSurface(RoundedRectangle(cornerRadius: 16, style: .continuous), theme: t, fill: t.panel)
        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .onTapGesture { onOpen?() }
    }

    private func context(_ sym: String, _ s: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: sym).font(.system(size: 12, weight: .bold))
            Text(s).font(.compass(13, .bold)).lineLimit(2)
        }.foregroundStyle(t.ink3).padding(.leading, 52)
    }

    private var actions: some View {
        HStack(spacing: 0) {
            action("bubble.left", count: post.replies, on: false, label: "Comments") { onOpen?() }
                .opacity(onOpen == nil ? 0.5 : 1).disabled(onOpen == nil)
            Spacer()
            action("arrow.2.squarepath", count: post.reposts, on: post.reposted, label: post.reposted ? "Undo shout" : "Shout") { run(FeedAPI.shout, optimistic: { $0.reposted.toggle(); $0.reposts += $0.reposted ? 1 : -1 }) }
            Spacer()
            action(post.liked ? "heart.fill" : "heart", count: post.likes, on: post.liked, tint: post.liked ? Color(hex: 0xff3b5c) : nil, label: post.liked ? "Unlike" : "Like") { run(FeedAPI.like, optimistic: { $0.liked.toggle(); $0.likes += $0.liked ? 1 : -1 }) }
            Spacer()
            action(post.bookmarked ? "bookmark.fill" : "bookmark", count: nil, on: post.bookmarked, label: post.bookmarked ? "Remove from Saved" : "Save") { run(FeedAPI.bookmark, optimistic: { $0.bookmarked.toggle() }) }
        }
        .padding(.top, 2)
    }

    private func action(_ sym: String, count: Int?, on: Bool, tint: Color? = nil, label: String, tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            HStack(spacing: 5) {
                Image(systemName: sym).font(.system(size: 16, weight: .semibold))
                if let n = count, n > 0, !post.countsHidden { Text(String(n)).font(.compass(14, .bold)).monospacedDigit() }
            }
            .foregroundStyle(tint ?? (on ? t.ink : t.ink3))
            .frame(minWidth: 44, minHeight: 36, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(busy).accessibilityLabel(label)
    }

    /// Shows the change at once, then lets the server settle it (or puts it back when it fails).
    private func run(_ call: @escaping (FeedPost) async throws -> FeedPost, optimistic: (inout FeedPost) -> Void) {
        let before = post
        var guess = post; optimistic(&guess); guess.likes = max(0, guess.likes); guess.reposts = max(0, guess.reposts)
        changed(guess); busy = true; err = nil
        Task {
            do { let settled = try await call(before); changed(settled) }
            catch { changed(before); err = FeedAPI.message(error, fallback: "That did not work. Please try again.") }
            busy = false
        }
    }

    private func songBox(_ s: FeedPost.Song) -> some View {
        HStack(spacing: 10) {
            Cover(url: feedURL(s.cover)).frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title).font(.compass(15, .bold)).lineLimit(2)
                Text([s.artist ?? post.author.display, s.duration.map { clock($0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
            }
            Spacer(minLength: 0)
            Button { play(s) } label: { Image(systemName: "play.fill").font(.system(size: 16)).offset(x: 1) }
                .buttonStyle(.key(42, silver: true)).accessibilityLabel("Play " + s.title)
        }
        .padding(8).slot(12)
    }

    /// A song post plays in the Music Player, like any other song.
    /// PLACEHOLDER before 1.0: count the play (POST /v1/posts/:id/play {source: "feed"}) once about 30 seconds have been heard;
    /// that needs a hook in Player.
    private func play(_ s: FeedPost.Song) {
        guard let u = feedURL(s.url) else { return }
        let item = QueueItem(id: "post:" + post.id, title: s.title, artist: s.artist ?? post.author.display, album: "", art: feedURL(s.cover), resolve: { u })
        Player.shared.play([item])
    }

    private func releaseBox(_ r: FeedPost.Release) -> some View {
        HStack(spacing: 10) {
            Cover(url: feedURL(r.cover)).frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(r.title).font(.compass(15, .bold)).lineLimit(2)
                Text((r.artist ?? "").isEmpty ? "Album" : "Album · " + (r.artist ?? "")).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
            }
            Spacer(minLength: 0)
            Image(systemName: "opticaldisc").font(.system(size: 18, weight: .semibold)).foregroundStyle(t.ink3)
        }
        .padding(8).slot(12)
    }
}

/// A post's pictures: one at its own shape (within limits), or two to four in a grid of squares.
struct FeedMediaGrid: View {
    var media: [FeedPost.Media]
    @State private var shown: FeedPictureRef?
    var body: some View {
        Group {
            if media.count == 1, let m = media.first {
                let ratio = min(1.9, max(0.6, (m.w ?? 1) / max(1, m.h ?? 1)))
                tile(m).aspectRatio(ratio, contentMode: .fit).frame(maxWidth: .infinity)
            } else {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 4), GridItem(.flexible(), spacing: 4)], spacing: 4) {
                    ForEach(Array(media.prefix(4).enumerated()), id: \.offset) { _, m in tile(m).aspectRatio(1, contentMode: .fit) }
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .fullScreenCover(item: $shown) { r in FeedPictureView(url: r.url) { shown = nil } }
    }
    private func tile(_ m: FeedPost.Media) -> some View {
        Color.clear.overlay { Cover(url: feedURL(m.url)) }.clipped()
            .contentShape(Rectangle())
            .onTapGesture { if let u = feedURL(m.url) { shown = FeedPictureRef(url: u) } }
            .accessibilityLabel("Picture")
    }
}

struct FeedPictureRef: Identifiable { var url: URL; var id: String { url.absoluteString } }

/// A picture on its own, on black. Close with the key.
struct FeedPictureView: View {
    var url: URL
    var close: () -> Void
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.ignoresSafeArea()
            AsyncImage(url: url) { ph in
                if let img = ph.image { img.resizable().scaledToFit() } else { ProgressView().tint(.white) }
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
            Button(action: close) { Image(systemName: "xmark").font(.system(size: 17, weight: .bold)) }
                .buttonStyle(.keyOnArt(42)).padding(16).accessibilityLabel("Close")
        }
    }
}

// MARK: - a post with its comments

struct PostThreadView: View {
    var id: String
    var changed: (FeedPost) -> Void = { _ in }
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var post: FeedPost?
    @State private var replies: [FeedPost] = []
    @State private var error: String?
    @State private var text = ""
    @State private var sending = false
    @State private var sendError: String?

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Post").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(38)).accessibilityLabel("Close")
            }.padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 10)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if let p = post {
                        PostCard(post: p, changed: { q in post = q; changed(q) })
                        Text(replies.isEmpty ? "Comments" : "Comments (\(replies.count))").font(.compass(18, .bold)).padding(.top, 6)
                        if replies.isEmpty { Text("There are no comments yet.").font(.compass(15)).foregroundStyle(t.ink3) }
                        ForEach(replies) { r in
                            PostCard(post: r, changed: { q in if let i = replies.firstIndex(where: { $0.id == q.id }) { replies[i] = q } })
                        }
                    } else if let e = error {
                        Text(e).font(.compass(16)).foregroundStyle(t.ink2).frame(maxWidth: .infinity).padding(.vertical, 40)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(40)
                    }
                }.padding(.horizontal, 16).padding(.bottom, 20)
            }
            .refreshable { await load() }
            if let p = post { composer(p) }
        }
        .presentationDragIndicator(.visible)
        .task { await load() }
    }

    @ViewBuilder private func composer(_ p: FeedPost) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if !p.canComment {
                Text("Only friends can comment on this post. Friends are people who follow each other.").font(.compass(14)).foregroundStyle(t.ink3)
            } else {
                HStack(alignment: .bottom, spacing: 8) {
                    TextField("Write a comment", text: $text, axis: .vertical)
                        .font(.compass(16)).lineLimit(1...5)
                        .padding(.horizontal, 14).padding(.vertical, 11).slot(20)
                    Button { Task { await send() } } label: {
                        if sending { ProgressView() } else { Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)) }
                    }
                    .buttonStyle(.key(44, silver: true)).accessibilityLabel("Post comment")
                    .disabled(sending || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            if let e = sendError { Text(e).font(.compass(13)).foregroundStyle(t.danger) }
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(t.panel.ignoresSafeArea(edges: .bottom).overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top))
    }

    private struct Thread: Decodable {
        var post: FeedPost
        var replies: [FeedPost]
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: K.self)
            post = try c.decode(FeedPost.self, forKey: .post)
            replies = ((try? c.decode([Lossy<FeedPost>].self, forKey: .replies)) ?? []).compactMap(\.value)
        }
        enum K: String, CodingKey { case post, replies }
    }

    private func load() async {
        do {
            let r: Thread = try await API.call(FeedAPI.path(id))
            post = r.post; replies = r.replies; error = nil
        } catch let e as API.Failure where e.status == 404 {
            error = "This post is no longer available."
        } catch {
            if post == nil { self.error = FeedAPI.message(error, fallback: "This post could not be loaded.") }
        }
    }

    private func send() async {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty, var p = post else { return }
        guard s.count <= 500 else { sendError = "A comment can be up to 500 characters."; return }
        sending = true; sendError = nil
        do {
            let r: FeedAPI.Created = try await API.call("/v1/posts", body: ["text": s, "media": [] as [Any], "reply_to": p.id])
            replies.append(r.post); text = ""
            p.replies += 1; post = p; changed(p)
        } catch {
            sendError = FeedAPI.message(error, fallback: "The comment could not be posted. Please try again.")
        }
        sending = false
    }
}

// MARK: - a new post

/// Text (up to 500 characters), up to four pictures (made into JPEGs of at most 1600 pixels, under the server's 1.5 MB, as the
/// web app does) and, optionally, one of your digital albums (the desktop's "Attach an album").
struct FeedComposer: View {
    var onPosted: (FeedPost) -> Void
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var lib = Library.shared
    @State private var text = ""
    @State private var pics: [Picture] = []
    @State private var picks: [PhotosPickerItem] = []
    @State private var album: Owned?
    @State private var busy = false
    @State private var preparing = false
    @State private var error: String?
    @FocusState private var focus: Bool

    struct Picture: Identifiable { var id = UUID(); var image: UIImage; var dataURL: String }
    static let maxText = 500, maxPics = 4

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canPost: Bool { !busy && !preparing && trimmed.count <= Self.maxText && (!trimmed.isEmpty || !pics.isEmpty || album != nil) }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("Cancel") { dismiss() }.buttonStyle(.key)
                Spacer()
                Text("New post").font(.compass(18, .bold))
                Spacer()
                Button { Task { await post() } } label: {
                    if busy { ProgressView().tint(t.silverInk) } else { Text("Post") }
                }.buttonStyle(.silver).disabled(!canPost).opacity(canPost ? 1 : 0.5)
            }.padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 12)
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ZStack(alignment: .topLeading) {
                        if text.isEmpty {
                            Text("Share a song, an album or a moment.").font(.compass(17)).foregroundStyle(t.ink3).padding(.horizontal, 5).padding(.vertical, 8).allowsHitTesting(false)
                        }
                        TextEditor(text: $text).font(.compass(17)).scrollContentBackground(.hidden).frame(minHeight: 130).focused($focus)
                    }
                    .padding(8).slot(14)
                    HStack {
                        Spacer()
                        Text("\(trimmed.count) / \(Self.maxText)").font(.compass(13, .bold).monospacedDigit())
                            .foregroundStyle(trimmed.count > Self.maxText ? t.danger : t.ink3)
                    }
                    if !pics.isEmpty {
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                            ForEach(pics) { p in
                                Color.clear.aspectRatio(1, contentMode: .fit)
                                    .overlay { Image(uiImage: p.image).resizable().scaledToFill() }
                                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                    .overlay(alignment: .topTrailing) {
                                        Button { pics.removeAll { $0.id == p.id } } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)) }
                                            .buttonStyle(.keyOnArt(30)).padding(6).accessibilityLabel("Remove picture")
                                    }
                            }
                        }
                    }
                    if preparing { HStack(spacing: 8) { ProgressView(); Text("Preparing pictures").font(.compass(14)).foregroundStyle(t.ink3) } }
                    if let a = album {
                        HStack(spacing: 10) {
                            Cover(url: lib.coverURL(a)).frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(a.title).font(.compass(15, .bold)).lineLimit(2)
                                Text(a.artist.isEmpty ? "Album" : "Album · " + a.artist).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            Button { album = nil } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)) }.buttonStyle(.key(30)).accessibilityLabel("Remove album")
                        }.padding(8).slot(12)
                    }
                    HStack(spacing: 10) {
                        PhotosPicker(selection: $picks, maxSelectionCount: max(1, Self.maxPics - pics.count), matching: .images) {
                            HStack(spacing: 7) { Image(systemName: "photo").font(.system(size: 15, weight: .semibold)); Text("Picture").font(.compass(15, .bold)) }
                        }
                        .buttonStyle(.key).disabled(pics.count >= Self.maxPics || preparing)
                        Menu {
                            if lib.owned.isEmpty {
                                Text("You do not own any digital albums yet.")
                            } else {
                                ForEach(lib.owned) { o in
                                    Button { album = o } label: { Text(o.artist.isEmpty ? o.title : o.title + " · " + o.artist) }
                                }
                            }
                        } label: {
                            HStack(spacing: 7) { Image(systemName: "opticaldisc").font(.system(size: 15, weight: .semibold)); Text("Album").font(.compass(15, .bold)) }
                        }
                        .buttonStyle(.key)
                        Spacer()
                    }
                    Text("Up to four pictures. Attach one of your digital albums to share it.").font(.compass(13)).foregroundStyle(t.ink3)
                    if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
                }.padding(.horizontal, 16).padding(.bottom, 24)
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(busy)
        .onAppear { focus = true }
        .onChange(of: picks) { _, items in
            guard !items.isEmpty else { return }
            picks = []
            Task { await add(items) }
        }
    }

    private func add(_ items: [PhotosPickerItem]) async {
        preparing = true; error = nil
        var failed = 0
        for item in items where pics.count < Self.maxPics {
            guard let d = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: d), let p = Self.jpeg(img) else { failed += 1; continue }
            pics.append(p)
        }
        if failed > 0 { error = failed == 1 ? "One picture could not be used." : "\(failed) pictures could not be used." }
        preparing = false
    }

    /// At most 1600 pixels a side, JPEG, under 1.5 MB (the server's limit), as a data: URL.
    static func jpeg(_ img: UIImage) -> Picture? {
        var side: CGFloat = 1600
        while side >= 800 {
            let k = min(1, side / max(img.size.width, img.size.height))
            let size = CGSize(width: max(1, (img.size.width * k).rounded()), height: max(1, (img.size.height * k).rounded()))
            let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
            let small = UIGraphicsImageRenderer(size: size, format: f).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
            var q: CGFloat = 0.85
            while q >= 0.5 {
                if let d = small.jpegData(compressionQuality: q), d.count < 1_450_000 {
                    return Picture(image: small, dataURL: "data:image/jpeg;base64," + d.base64EncodedString())
                }
                q -= 0.15
            }
            side -= 400
        }
        return nil
    }

    private func post() async {
        guard canPost else { return }
        busy = true; error = nil
        var payload: [String: Any] = ["text": trimmed, "media": pics.map { ["data": $0.dataURL] }]
        if let a = album, !a.release.isEmpty { payload["release"] = a.release }
        do {
            let r: FeedAPI.Created = try await API.call("/v1/posts", body: payload)
            onPosted(r.post)
            dismiss()
        } catch {
            self.error = FeedAPI.message(error, fallback: "The post could not be published. Please try again.")
        }
        busy = false
    }
}
