import SwiftUI
import PhotosUI
import UIKit

/// Posts, as on the desktop's profile (Portfolio). There is no global feed (owner): posts live on profiles only (ProfilePosts).
/// Server routes (backend/token-server/src/posts.js, feed2.js):
///   GET  /v1/u/:handle/posts?tab=posts&cursor=              { posts (page one starts with up to 3 pinned), next }
///   POST /v1/posts/:id/pin, DELETE /v1/posts/:id/pin; POST /v1/posts/:id/edit { text } (30 minutes, 5 times); DELETE /v1/posts/:id
///   POST /v1/posts { text, media: [{ data: data:image/jpeg;base64,... }], release?, reply_to? }   { ok, post }
///   GET  /v1/posts/:id                                      { post, replies }
///   POST|DELETE /v1/posts/:id/like | /repost | /bookmark
/// A post to open in its own sheet (comments).
struct FeedPostRef: Identifiable, Hashable { var id: String }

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
    /// When the text was last edited (ms), or nil.
    var edited: Double?
    var pinned: Bool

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
        edited = try? c.decode(Double.self, forKey: .edited)
        pinned = (try? c.decode(Bool.self, forKey: .pinned)) ?? false
    }
    enum K: String, CodingKey { case id, author, text, media, release, song, reply_to, created, likes, liked, replies, countsHidden, canComment, reposts, reposted, bookmarked, poll, video, repost, suggested, pick, edited, pinned }
}

/// Calls on one post, and the wording of what goes wrong.
enum FeedAPI {
    /// Feed is not launched yet: its entry points stay hidden (owner, Dec 8: simpler).
    static let launched = false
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

    static func pin(_ p: FeedPost) async throws -> FeedPost {
        var p = p
        _ = try await API.json(path(p.id) + "/pin", method: p.pinned ? "DELETE" : "POST")
        p.pinned.toggle()
        return p
    }
    static func delete(_ id: String) async throws { _ = try await API.raw(path(id), method: "DELETE") }
    static func edit(_ p: FeedPost, text: String) async throws -> FeedPost {
        var p = p
        let j = try await API.json(path(p.id) + "/edit", body: ["text": text])
        p.text = text
        p.edited = (j["edited"] as? Double) ?? Date().timeIntervalSince1970 * 1000
        return p
    }
    /// The server allows an edit for 30 minutes after posting.
    static func canEdit(_ p: FeedPost) -> Bool {
        let ms = p.created < 1e12 ? p.created * 1000 : p.created
        return Date().timeIntervalSince1970 * 1000 - ms < 30 * 60 * 1000
    }

    static func message(_ e: Error, fallback: String) -> String {
        if let f = e as? API.Failure {
            switch f.status {
            case 401: return "Sign in to your Compass account first."
            case 409 where f.message.localizedCaseInsensitiveContains("username"): return "Choose a username on your Compass profile before you post."
            case 503: return "Posts are not available on the Compass server yet."
            case 429: return "Please wait a moment before trying again."
            // status 0: written by this app (file and audio checks); full sentences are shown as they are
            case 0 where f.message.hasSuffix("."): return f.message
            default: return fallback
            }
        }
        // Messages this app writes itself as full sentences (encryption and message checks) are shown as they are.
        if let f = e as? E2E.Failure, f.message.hasSuffix(".") { return f.message }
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
    @Environment(\.theme) private var t
    var body: some View {
        ZStack {
            Circle().fill(Color(hex: 0x3a4660))
            Text(String(name.replacingOccurrences(of: "@", with: "").prefix(1)).uppercased()).font(.compass(size * 0.42, .bold)).foregroundStyle(.white)
            if let u = feedURL(url) { Cover(url: u, clearWhileLoading: true) }
        }
        .frame(width: size, height: size).clipShape(Circle()).overlay(Circle().stroke(t.line)) // a theme edge: white vanished in light mode
    }
}

// MARK: - one post

/// A song post's progress while it plays: the only part of the card that follows the player's clock.
private struct PostSongScrubber: View {
    @ObservedObject private var player = Player.shared
    @ObservedObject private var c = Player.shared.clock
    var body: some View {
        let d: Double = player.duration
        let progress: Double = d > 0 ? c.time / d : 0
        Scrubber(progress: progress, height: 3, knob: 10) { player.seek($0 * player.duration) }
    }
}

struct PostCard: View {
    /// The song's own play and pause key: whether this post's song is the one loaded, and whether it plays. Only those
    /// changes redraw the card (not the player's clock); its progress bar observes the player on its own.
    @State private var songMine = false
    @State private var songPlaying = false
    var post: FeedPost
    var changed: (FeedPost) -> Void
    /// Opens the post with its comments; nil inside that sheet.
    var onOpen: (() -> Void)? = nil
    /// Your own post: the ⋯ menu with Pin, Edit and Delete, as on the desktop.
    var own = false
    var removed: (String) -> Void = { _ in }
    /// The profile these posts are shown on: tapping its own author opens nothing more (the page is already open).
    var hostHandle: String? = nil
    @Environment(\.theme) private var t
    @State private var showAuthor = false
    @State private var busy = false
    @State private var err: String?
    @State private var editing = false
    @State private var askDelete = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if post.pinned {
                context("pin.fill", "Pinned")
            } else if let r = post.repost {
                context("arrow.2.squarepath", (r.by.name?.isEmpty == false ? r.by.name! : "@" + (r.by.handle ?? "")) + " shouted this")
            } else if post.isPick {
                context("star.fill", "Compass Pick" + (post.pickNote.map { $0.isEmpty ? "" : ": " + $0 } ?? ""))
            } else if post.suggested {
                context("sparkles", "Suggested for you")
            }
            HStack(alignment: .top, spacing: 10) {
                FeedAvatar(url: post.author.avatar, name: post.author.display, size: 42)
                    .contentShape(Circle())
                    .onTapGesture { openAuthor() }
                    .accessibilityAddTraits(canOpenAuthor ? .isButton : [])
                VStack(alignment: .leading, spacing: 8) {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 5) {
                            Text(post.author.display).font(.compass(16, .bold)).lineLimit(1)
                            if post.author.founder { FounderSeal(size: 14) } else if post.author.verified { VerifiedSeal(size: 14) }
                        }
                        HStack(spacing: 0) {
                            Text("@" + post.author.handle).lineLimit(1).truncationMode(.middle)
                            Text(" · " + feedAgo(post.created) + (post.edited != nil ? " · Edited" : "")).lineLimit(1).fixedSize()
                        }
                        .font(.compass(13)).foregroundStyle(t.ink3)
                    }
                    .padding(.trailing, own ? 48 : 0) // room for the ⋯ key, so a long name never runs under it
                    .contentShape(Rectangle())
                    .onTapGesture { openAuthor() }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(alignment: .topTrailing) { if own { ownMenu } }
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
        .sheet(isPresented: $editing) { PostEditSheet(post: post, saved: changed).compassSheet() }
        .sheet(isPresented: $showAuthor) { ProfileView(handle: post.author.handle).compassSheet() }
        .confirmationDialog("Delete this post?", isPresented: $askDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { delete() }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Its pictures, likes and comments are deleted too. This cannot be undone.") }
    }

    /// Tapping the author's picture or name opens their profile, unless it is the profile already open.
    private var canOpenAuthor: Bool {
        let h = post.author.handle.lowercased()
        return !h.isEmpty && h != (hostHandle ?? "").lowercased()
    }
    private func openAuthor() {
        if canOpenAuthor { showAuthor = true } else { onOpen?() }
    }

    private var ownMenu: some View {
        Menu {
            // No guess here: the list reloads (pinned posts move to the top) only once the server has answered.
            Button { run(FeedAPI.pin, optimistic: { _ in }) } label: { Label(post.pinned ? "Unpin from profile" : "Pin to profile", systemImage: post.pinned ? "pin.slash" : "pin") }
            if FeedAPI.canEdit(post) { Button { editing = true } label: { Label("Edit", systemImage: "pencil") } }
            Button(role: .destructive) { askDelete = true } label: { Label("Delete", systemImage: "trash") }
        } label: {
            Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)).foregroundStyle(t.ink2)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel("Post options")
    }

    private func delete() {
        busy = true; err = nil
        Task {
            do { try await FeedAPI.delete(post.id); removed(post.id) }
            catch { err = FeedAPI.message(error, fallback: "The post could not be deleted. Please try again.") }
            busy = false
        }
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
            .frame(minWidth: 44, minHeight: 44, alignment: .leading).contentShape(Rectangle())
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
            Button { if songMine { Player.shared.toggle() } else { play(s) } } label: {
                PlayPauseIcon(playing: songMine && songPlaying, font: .system(size: 16))
            }
            .buttonStyle(.key(42, silver: true)).accessibilityLabel((songMine && songPlaying ? "Pause " : "Play ") + s.title)
        }
        .padding(8)
        // while this song plays: where it is, and a scrubber to move through it (owner: there were no playback controls)
        .overlay(alignment: .bottom) {
            if songMine {
                PostSongScrubber().padding(.horizontal, 14).padding(.bottom, 3)
            }
        }
        .slot(12)
        .playingNow(songMatch, mine: $songMine, playing: $songPlaying)
    }

    private var songMatch: (QueueItem) -> Bool {
        let id = "post:" + post.id
        return { $0.id == id }
    }

    /// A song post plays in the Music Player, like any other song.
    /// PLACEHOLDER before 1.0: count the play (POST /v1/posts/:id/play {source: "profile"}) once about 30 seconds have been heard;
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
    /// Your own post was deleted from its ⋯ menu here.
    var removed: (String) -> Void = { _ in }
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
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Close")
            }.padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 10)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    if let p = post {
                        PostCard(post: p, changed: { q in post = q; changed(q) }, own: isMine(p),
                                 removed: { pid in removed(pid); dismiss() })
                        Text(replies.isEmpty ? "Comments" : "Comments (\(replies.count))").font(.compass(18, .bold)).padding(.top, 6)
                        if replies.isEmpty { Text("There are no comments yet.").font(.compass(15)).foregroundStyle(t.ink3) }
                        ForEach(replies) { r in
                            PostCard(post: r, changed: { q in if let i = replies.firstIndex(where: { $0.id == q.id }) { replies[i] = q } },
                                     own: isMine(r),
                                     removed: { rid in
                                         replies.removeAll { $0.id == rid }
                                         if var q = post { q.replies = max(0, q.replies - 1); post = q; changed(q) }
                                     })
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
                        .padding(.horizontal, 14).padding(.vertical, 11).slot()
                    Button { Task { await send() } } label: {
                        if sending { ProgressView().tint(t.mainInk) } else { Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)) }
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

    /// A comment you wrote yourself: it gets the ⋯ menu (Edit, Delete).
    private func isMine(_ r: FeedPost) -> Bool {
        let me = (ProfileStore.shared.profile?.handle ?? "").lowercased()
        return !me.isEmpty && r.author.handle.lowercased() == me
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
    /// Post to feed from a project or album's menu (desktop ppCol "The cover and name"): the draft starts with
    /// "<name> · <artist>" and its cover as the first picture.
    var draftCol: Col? = nil
    /// The share window's draft (owner, Dec 8): the name and the link, in place of the name alone.
    var draftText: String? = nil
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
                Text("New post").font(.compass(22, .bold))
                Spacer()
                Button { Task { await post() } } label: {
                    if busy { ProgressView().tint(t.mainInk) } else { Text("Post") }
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
                                            .buttonStyle(.keyOnArt(44)).padding(4).accessibilityLabel("Remove picture")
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
                            Button { album = nil } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Remove album")
                        }.padding(8).slot(12)
                    }
                    HStack(spacing: 10) {
                        PhotosPicker(selection: $picks, maxSelectionCount: max(1, Self.maxPics - pics.count), matching: .images) {
                            HStack(spacing: 7) { Image(systemName: "photo").font(.system(size: 15, weight: .semibold)); Text("Picture").font(.compass(15, .bold)) }
                        }
                        .buttonStyle(.key).disabled(pics.count >= Self.maxPics || preparing)
                        // Only albums with a release can be attached (the post sends the release); no Album key without one,
                        // and no permanent helper line (owner, Dec 8: simpler)
                        let attachable = lib.owned.filter { !$0.release.isEmpty }
                        if !attachable.isEmpty {
                            Menu {
                                ForEach(attachable) { o in
                                    Button { album = o } label: { Text(o.artist.isEmpty ? o.title : o.title + " · " + o.artist) }
                                }
                            } label: {
                                HStack(spacing: 7) { Image(systemName: "opticaldisc").font(.system(size: 15, weight: .semibold)); Text("Album").font(.compass(15, .bold)) }
                            }
                            .buttonStyle(.key)
                        }
                        Spacer()
                    }
                    if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
                }.padding(.horizontal, 16).padding(.bottom, 24)
            }
        }
        .presentationDetents([.island, .large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(busy)
        .onAppear { focus = true }
        .task {
            guard text.isEmpty, pics.isEmpty else { return }
            if let d = draftText { text = d }
            guard let c = draftCol else { return }
            if draftText == nil { text = c.artistLine.isEmpty ? c.name : c.name + " · " + c.artistLine }
            if let id = c.cover, let u = await lib.coverURL(c) {
                preparing = true
                if let img = await CoverCache.shared.fetch(u, key: "art:" + id), let p = Self.jpeg(img) { pics.append(p) }
                preparing = false
            }
        }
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

// MARK: - editing a post

/// Edit your post's text: within 30 minutes of posting, up to 5 times (the server says when it is too late).
struct PostEditSheet: View {
    var post: FeedPost
    var saved: (FeedPost) -> Void
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var busy = false
    @State private var error: String?
    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Button("Cancel") { dismiss() }.buttonStyle(.key)
                Spacer()
                Text("Edit post").font(.compass(22, .bold))
                Spacer()
                Button { Task { await save() } } label: { if busy { ProgressView().tint(t.mainInk) } else { Text("Save") } }
                    .buttonStyle(.silver).disabled(busy || trimmed.count > FeedComposer.maxText || trimmed == post.text)
            }
            TextEditor(text: $text).font(.compass(17)).scrollContentBackground(.hidden).frame(minHeight: 150).padding(8).slot(14)
            HStack {
                Text("A post can be edited for 30 minutes after it is published.").font(.compass(13)).foregroundStyle(t.ink3)
                Spacer()
                Text("\(trimmed.count) / \(FeedComposer.maxText)").font(.compass(13, .bold).monospacedDigit())
                    .foregroundStyle(trimmed.count > FeedComposer.maxText ? t.danger : t.ink3)
            }
            if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.danger) }
            Spacer()
        }
        .padding(16)
        .presentationDetents([.island, .large])
        .onAppear { text = post.text }
    }

    private func save() async {
        busy = true; error = nil
        do { saved(try await FeedAPI.edit(post, text: trimmed)); dismiss() }
        catch { self.error = FeedAPI.message(error, fallback: "The post could not be edited. Please try again.") }
        busy = false
    }
}
