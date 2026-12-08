import SwiftUI

/// A profile's posts, under Social profile (the desktop's Portfolio). Posts live on profiles only; there is no global feed
/// (owner). Anyone can read a public profile's posts; a private one shows them to approved followers only.
/// On your own profile: New post, and on each post Pin (up to 3), Edit (30 minutes) and Delete.
///   GET  /v1/u/:handle/posts?tab=posts&cursor=   { posts, next }  (newest first; page one starts with the pinned posts)
///   POST /v1/posts/views { ids }                 counts views, once per viewer a day
struct ProfilePosts: View {
    var handle: String
    var isMe: Bool
    /// Goes up on the profile's pull-to-refresh, so the posts load again too.
    var refresh = 0
    @Environment(\.theme) private var t
    @State private var posts: [FeedPost] = []
    @State private var next: String?
    @State private var loading = false
    @State private var loaded = false
    @State private var error: String?
    @State private var composing = false
    @State private var thread: FeedPostRef?

    var body: some View {
        LazyVStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Posts").font(.compass(18, .bold)).foregroundStyle(t.ink)
                Spacer()
                if isMe && !handle.isEmpty {
                    Button { composing = true } label: {
                        HStack(spacing: 7) { Image(systemName: "square.and.pencil").font(.system(size: 15, weight: .semibold)); Text("New post").font(.compass(15, .bold)) }
                    }.buttonStyle(.silver)
                }
            }
            if let e = error, posts.isEmpty {
                Text(e).font(.compass(15)).foregroundStyle(t.ink2).frame(maxWidth: .infinity).padding(.vertical, 24)
            } else if !loaded {
                ProgressView().frame(maxWidth: .infinity).padding(24)
            } else if posts.isEmpty {
                Text(isMe ? "You have not posted yet. Your posts appear here, on your profile." : "There are no posts yet.")
                    .font(.compass(15)).foregroundStyle(t.ink3).frame(maxWidth: .infinity).padding(.vertical, 24)
            }
            ForEach(posts) { p in
                PostCard(post: p, changed: update, onOpen: { thread = FeedPostRef(id: p.id) }, own: isMe,
                         removed: { id in posts.removeAll { $0.id == id } }, hostHandle: handle)
                    .onAppear { if p.id == posts.last?.id { Task { await more() } } }
            }
            if loading && !posts.isEmpty { ProgressView().frame(maxWidth: .infinity).padding(12) }
        }
        .task(id: handle + "|" + String(refresh)) { await reload() }
        .sheet(isPresented: $composing) { FeedComposer(onPosted: { p in posts.insert(p, at: posts.firstIndex { !$0.pinned } ?? posts.count) }).compassSheet() }
        .sheet(item: $thread) { r in PostThreadView(id: r.id, changed: update, removed: { id in posts.removeAll { $0.id == id } }).compassSheet() }
    }

    private func update(_ p: FeedPost) {
        guard let i = posts.firstIndex(where: { $0.id == p.id }) else { return }
        if posts[i].pinned != p.pinned { Task { await reload() } } // pinned posts move to the top
        posts[i] = p
    }

    private func path(_ cursor: String?) -> String {
        let h = handle.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "._-"))) ?? handle
        var s = "/v1/u/" + h + "/posts?tab=posts"
        if let c = cursor { s += "&cursor=" + (c.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? c) }
        return s
    }

    func reload() async {
        guard !handle.isEmpty else { loaded = true; error = isMe ? "Choose a username on your Compass profile to post." : nil; return }
        loading = true
        do {
            let r: FeedPage = try await API.call(path(nil))
            posts = r.posts; next = r.next; error = nil
            countViews(r.posts)
        } catch let e as API.Failure where e.status == 403 {
            error = "This profile is private. Only approved followers can see its posts."
        } catch {
            if posts.isEmpty { self.error = FeedAPI.message(error, fallback: "Posts could not be loaded.") }
        }
        loading = false; loaded = true
    }

    private func more() async {
        guard let n = next, !loading else { return }
        loading = true
        if let r: FeedPage = try? await API.call(path(n)) {
            let have = Set(posts.map(\.id))
            let new = r.posts.filter { !have.contains($0.id) }
            posts += new; next = r.next
            countViews(new)
        }
        loading = false
    }

    private func countViews(_ ps: [FeedPost]) {
        guard !isMe, Auth.shared.user != nil else { return }
        let ids = Array(ps.map(\.id).prefix(50))
        guard !ids.isEmpty else { return }
        Task { _ = try? await API.json("/v1/posts/views", body: ["ids": ids]) }
    }
}
