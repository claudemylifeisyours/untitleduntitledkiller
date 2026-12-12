import SwiftUI

/// Followers, Following and Friends of a profile (owner, Dec 8, as the desktop and web: tap a count on a profile to see
/// the people). GET /v1/u/:handle/{followers|following|friends}?limit=&cursor= answers { users: [card], next }, newest
/// first; a row's key follows or unfollows (POST or DELETE /v1/follow/:handle).
struct PeopleList: View {
    enum Kind: String, Identifiable, CaseIterable {
        case followers, following, friends
        var id: String { rawValue }
        var title: String { self == .followers ? "Followers" : self == .following ? "Following" : "Friends" }
        var empty: String {
            switch self {
            case .followers: return "No followers yet."
            case .following: return "Not following anyone yet."
            case .friends: return "No friends yet. Friends are people who follow each other."
            }
        }
    }
    struct Person: Identifiable {
        var handle: String
        var name: String
        var avatar: URL?
        var following: String?   // "ok", "pending" or nil
        var followsYou: Bool
        var me: Bool
        var id: String { handle }
        init?(_ d: [String: Any]) {
            guard let h = d["handle"] as? String, !h.isEmpty else { return nil }
            handle = h
            name = (d["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? h
            avatar = feedURL(d["avatar"] as? String) // the worker sends "/v1/pub/avatars/…": a path on the Compass server
            // the worker sends "ok"/"pending"; an older answer may send true/false
            if let s = d["following"] as? String { following = s } else if let b = d["following"] as? Bool, b { following = "ok" } else { following = nil }
            followsYou = d["followsYou"] as? Bool ?? false
            me = d["me"] as? Bool ?? false
        }
    }
    struct Open: Identifiable { var handle: String; var id: String { handle } }

    var handle: String
    @State var kind: Kind
    /// The lists offered as tabs (Social's Followers · Following shows only those two, owner Dec 12).
    var kinds: [Kind] = Kind.allCases
    /// Social: the @you header, which closes the list and opens your profile.
    var onMe: (() -> Void)? = nil
    @Environment(\.theme) private var t
    @EnvironmentObject private var auth: Auth
    @State private var people: [Person] = []
    @State private var next: String?
    @State private var loading = false
    @State private var loaded = false
    @State private var error: String?
    @State private var busy: Set<String> = []
    @State private var open: Open?
    @State private var unfollowing: Person?
    /// A follow or unfollow that did not go through, by handle: shown in its row, not in place of the list.
    @State private var followErrors: [String: String] = [:]

    var body: some View {
        CompassSheet {
            VStack(alignment: .leading, spacing: 12) {
                if let onMe {
                    Button(action: onMe) {
                        HStack(spacing: 8) {
                            ProfileAvatar(size: 30, status: false)
                            Text("@" + handle).font(.compass(20, .heavy))
                            Image(systemName: "chevron.right").font(.system(size: 13, weight: .heavy)).foregroundStyle(t.ink3)
                        }.foregroundStyle(t.ink)
                    }.buttonStyle(.plain).padding(.horizontal, 6).accessibilityLabel("Your profile")
                } else {
                    Text(kind.title).font(.compass(24, .heavy)).foregroundStyle(t.ink).padding(.horizontal, 6)
                }
                Picker("List", selection: $kind) {
                    ForEach(kinds) { k in Text(k.title).tag(k) }
                }.pickerStyle(.segmented)
                if let error {
                    Text(error).font(.compass(15)).foregroundStyle(t.danger).frame(maxWidth: .infinity)
                    Button("Try again") { Task { await load(more: false) } }.buttonStyle(.key).frame(maxWidth: .infinity)
                } else if loaded && people.isEmpty {
                    Text(kind.empty).font(.compass(16)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity).padding(.vertical, 40)
                }
                LazyVStack(spacing: 0) {
                    ForEach(people) { p in
                        row(p)
                            .onAppear { if p.id == people.last?.id, next != nil { Task { await load(more: true) } } }
                    }
                }
                if loading { ProgressView().frame(maxWidth: .infinity).padding(.vertical, 12) }
            }
        }
        .task(id: kind) { await load(more: false) }
        .sheet(item: $open) { o in ProfileView(handle: o.handle).compassSheet() }
        // Friends or Following asks first (owner, Dec 12): Unfollow (ends a friendship), Mute, View profile
        .confirmationDialog(unfollowing.map { $0.followsYou ? "You're friends with @\($0.handle). Unfollowing ends the friendship." : "@" + $0.handle } ?? "",
                            isPresented: Binding(get: { unfollowing != nil }, set: { if !$0 { unfollowing = nil } }),
                            titleVisibility: .visible, presenting: unfollowing) { p in
            Button("Unfollow @" + p.handle, role: .destructive) { Task { await toggle(p) } }
            Button("Mute") { Task { await SocialAPI.mute(p.handle) } }
            Button("View profile") { open = Open(handle: p.handle) }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func row(_ p: Person) -> some View {
        HStack(spacing: 12) {
            ZStack {
                Circle().fill(Color(hex: 0x3a4660))
                Text(String(p.name.prefix(1)).uppercased()).font(.compass(18, .heavy)).foregroundStyle(.white)
                if let u = p.avatar { Cover(url: u, clearWhileLoading: true) }
            }
            .frame(width: 46, height: 46).clipShape(Circle()).overlay(Circle().stroke(t.line))
            VStack(alignment: .leading, spacing: 2) {
                Text(p.name).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(1)
                Text("@" + p.handle).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                if let e = followErrors[p.id] {
                    Text(e).font(.compass(13)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 6)
            if !p.me && !auth.guest { followKey(p) }
        }
        .padding(.horizontal, 6).padding(.vertical, 8)
        .contentShape(Rectangle())
        .onTapGesture { open = Open(handle: p.handle) }
        .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
    }

    private func followKey(_ p: Person) -> some View {
        // a friend is a mutual follow (the server's rule): Add friend, Follow back, Requested, Friends (owner, Dec 12)
        let label: String = p.following == "ok" ? (p.followsYou ? "Friends" : "Following") : p.following == "pending" ? "Requested" : p.followsYou ? "Follow back" : "Add friend"
        return Button { if p.following == "ok" { unfollowing = p } else { Task { await toggle(p) } } } label: {
            Text(label).font(.compass(15, .bold)).padding(.horizontal, 12).frame(minHeight: 36)
        }
        .buttonStyle(.key).disabled(busy.contains(p.id)).opacity(busy.contains(p.id) ? 0.6 : 1)
    }

    private func toggle(_ p: Person) async {
        let on = p.following != nil
        busy.insert(p.id); followErrors[p.id] = nil; defer { busy.remove(p.id) }
        let enc = p.handle.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? p.handle
        do {
            let j = try await API.json("/v1/follow/" + enc, method: on ? "DELETE" : "POST", body: on ? nil : [String: Any]())
            if let i = people.firstIndex(where: { $0.id == p.id }) { people[i].following = j["following"] as? String }
            Haptic.tick()
        } catch { followErrors[p.id] = FeedAPI.message(error, fallback: "That did not go through. Please try again.") }
    }

    private func load(more: Bool) async {
        if more && (loading || next == nil) { return }
        loading = true; defer { loading = false; loaded = true }
        if !more { error = nil }
        let h = handle.hasPrefix("@") ? String(handle.dropFirst()) : handle
        var path = "/v1/u/" + (h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h) + "/" + kind.rawValue + "?limit=30"
        if more, let n = next { path += "&cursor=" + (n.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? n) }
        let asked = kind
        do {
            let j = try await API.json(path)
            guard asked == kind else { return }   // the list was switched while this loaded
            let got: [Person] = ((j["users"] as? [[String: Any]]) ?? []).compactMap { Person($0) }
            people = more ? people + got.filter { g in !people.contains { $0.id == g.id } } : got
            next = j["next"] as? String
        } catch {
            if !more { people = [] }
            self.error = FeedAPI.message(error, fallback: "This list could not be loaded. Please try again.")
        }
    }
}
