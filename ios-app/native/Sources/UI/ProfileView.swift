import SwiftUI
import PhotosUI

// MARK: - A profile as the Compass server sends it

/// A Compass profile: your own (GET /v1/me/profile, profiles.js ownJson) or someone else's (GET /v1/u/:handle, the same
/// card fields plus their counts). Every field is read leniently: a missing or unexpected value becomes empty instead of
/// failing the whole profile.
struct MyProfile: Codable, Equatable {
    struct Counts: Codable, Equatable {
        var followers = 0, following = 0, friends = 0, releases = 0, collection = 0
        enum CodingKeys: String, CodingKey { case followers, following, friends, releases, collection }
    }
    var uid = ""
    var handle: String?
    var name = ""
    var bio = ""
    var location = ""
    var website = ""
    var avatar: String?
    var banner: String?
    var verified = false
    var founder = false
    var roles: [String] = []
    var artist = ""
    var joined: Double?
    var counts = Counts()
    /// Show my digital library on my profile (the profile field show_collection; on unless turned off).
    var showCollection = true

    enum CodingKeys: String, CodingKey { case uid, handle, name, bio, location, website, avatar, banner, verified, founder, roles, artist, joined, counts, showCollection = "show_collection" }

    init() {}
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        func s(_ k: CodingKeys) -> String { ((try? c.decodeIfPresent(String.self, forKey: k)) ?? nil) ?? "" }
        func b(_ k: CodingKeys, _ dflt: Bool) -> Bool { ((try? c.decodeIfPresent(Bool.self, forKey: k)) ?? nil) ?? dflt }
        uid = s(.uid); name = s(.name); bio = s(.bio); location = s(.location); website = s(.website); artist = s(.artist)
        handle = (try? c.decodeIfPresent(String.self, forKey: .handle)) ?? nil
        avatar = (try? c.decodeIfPresent(String.self, forKey: .avatar)) ?? nil
        banner = (try? c.decodeIfPresent(String.self, forKey: .banner)) ?? nil
        verified = b(.verified, false); founder = b(.founder, false); showCollection = b(.showCollection, true)
        roles = ((try? c.decodeIfPresent([String].self, forKey: .roles)) ?? nil) ?? []
        joined = (try? c.decodeIfPresent(Double.self, forKey: .joined)) ?? nil
        if let n = try? c.nestedContainer(keyedBy: Counts.CodingKeys.self, forKey: .counts) {
            func i(_ k: Counts.CodingKeys) -> Int { ((try? n.decodeIfPresent(Int.self, forKey: k)) ?? nil) ?? 0 }
            counts = Counts(followers: i(.followers), following: i(.following), friends: i(.friends), releases: i(.releases), collection: i(.collection))
        }
    }

    /// The roles as the desktop's card shows them: "Artist, Producer".
    var roleLine: String { roles.filter { !$0.isEmpty }.map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: ", ") }
    /// A picture or cover path from the server ("/v1/…") as a full link; links that are already whole are kept.
    static func link(_ p: String?) -> URL? {
        guard let p, !p.isEmpty else { return nil }
        if p.hasPrefix("http://") || p.hasPrefix("https://") { return URL(string: p) }
        return API.url(p)
    }
}

/// Loads your own profile and keeps the last copy on this phone, so the card at the top right shows at once.
@MainActor final class ProfileStore: ObservableObject {
    static let shared = ProfileStore()
    @Published private(set) var profile: MyProfile?
    @Published private(set) var loading = false
    @Published private(set) var error: String?
    private var forUid: String?
    private var fetched = false

    init() {
        if let d = UserDefaults.standard.data(forKey: "profile.me"), let p = try? JSONDecoder().decode(MyProfile.self, from: d) { profile = p; forUid = p.uid }
    }

    struct Reply: Decodable { var profile: MyProfile }

    /// Fetches the profile (always when `force`; otherwise once per account and launch).
    func load(force: Bool = false) async {
        guard let uid = Auth.shared.user?.uid else { clear(); return }
        if forUid != nil && forUid != uid { profile = nil }
        if !force, profile != nil, forUid == uid, fetched { return }
        loading = true; defer { loading = false }
        do {
            let r: Reply = try await API.call("/v1/me/profile")
            keep(r.profile, uid: uid); error = nil
        } catch {
            self.error = FeedAPI.message(error, fallback: "The profile could not be loaded from the Compass server. Please try again.")
        }
    }

    /// Show my digital library on my profile (PUT /v1/me/profile {show_collection}).
    func setShowCollection(_ on: Bool) async throws {
        guard let uid = Auth.shared.user?.uid else { return }
        let r: Reply = try await API.call("/v1/me/profile", method: "PUT", body: ["show_collection": on])
        keep(r.profile, uid: uid)
    }

    /// Change profile fields in place, for example the name (PUT /v1/me/profile {name}).
    func update(_ fields: [String: Any]) async throws {
        guard let uid = Auth.shared.user?.uid else { return }
        let r: Reply = try await API.call("/v1/me/profile", method: "PUT", body: fields)
        keep(r.profile, uid: uid)
    }

    /// Claim a username (POST /v1/me/handle {handle}).
    func setHandle(_ h: String) async throws {
        _ = try await API.json("/v1/me/handle", body: ["handle": h])
        await load(force: true)
    }

    /// A new profile or header picture (POST /v1/me/avatar or /v1/me/banner, the JPEG bytes as the body).
    func setPicture(_ jpeg: Data, banner: Bool) async throws {
        _ = try await API.raw(banner ? "/v1/me/banner" : "/v1/me/avatar", method: "POST", contentType: "image/jpeg", bytes: jpeg)
        await load(force: true)
    }

    /// A picture cropped to the middle at the shape the server asks for (avatar 400 × 400, header 1500 × 500), as a JPEG
    /// under its size limit.
    static func pictureJPEG(_ img: UIImage, banner: Bool) -> Data? {
        let w: CGFloat = banner ? 1500 : 400
        let h: CGFloat = banner ? 500 : 400
        let maxBytes: Int = banner ? 880_000 : 290_000
        let src: CGSize = img.size
        guard src.width > 0, src.height > 0 else { return nil }
        let k: CGFloat = max(w / src.width, h / src.height)
        let drawn = CGSize(width: src.width * k, height: src.height * k)
        let origin = CGPoint(x: (w - drawn.width) / 2, y: (h - drawn.height) / 2)
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
        let out: UIImage = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: f).image { _ in
            img.draw(in: CGRect(origin: origin, size: drawn))
        }
        var q: CGFloat = 0.85
        while q > 0.15 {
            if let d = out.jpegData(compressionQuality: q), d.count <= maxBytes { return d }
            q -= 0.15
        }
        return nil
    }

    private func keep(_ p: MyProfile, uid: String) {
        profile = p; forUid = uid; fetched = true
        UserDefaults.standard.set(try? JSONEncoder().encode(p), forKey: "profile.me")
    }

    /// Signing out forgets the copy on this phone.
    func clear() {
        profile = nil; forUid = nil; fetched = false; error = nil
        UserDefaults.standard.removeObject(forKey: "profile.me")
    }
}

/// "@handle · Artist", as under the name on the desktop's card.
private func handleLine(_ p: MyProfile?, loading: Bool) -> String {
    guard let p else { return loading ? "Loading the profile" : "Compass account" }
    var parts: [String] = [(p.handle ?? "").isEmpty ? "No username yet" : "@" + (p.handle ?? "")]
    if !p.roleLine.isEmpty { parts.append(p.roleLine) }
    return parts.joined(separator: " · ")
}

/// Your picture: the one on your Compass profile, or the account's own (Google) picture, or your initial, with the
/// green online indicator while you are active (`status: false` leaves it off).
struct ProfileAvatar: View {
    var size: CGFloat
    var status = true
    @EnvironmentObject private var auth: Auth
    @ObservedObject private var store = ProfileStore.shared
    @ObservedObject private var presence = PresenceStore.shared
    var body: some View {
        let u = auth.user, p = store.profile
        let photo = MyProfile.link(p?.avatar)?.absoluteString ?? u?.photo ?? ""
        let name = (p?.name).flatMap { $0.isEmpty ? nil : $0 } ?? u?.name ?? (p?.handle ?? "")
        Avatar(user: Auth.User(uid: u?.uid ?? "", email: u?.email ?? "", name: name, photo: photo), size: size)
            .onlineStatus(status && presence.meOnline, size: size)
    }
}

// MARK: - Activity status (presence.js)

/// Your activity status and your friends' (the desktop's bh-presence), from the Compass server:
///  - GET /v1/me/presence: { hidden, adminHidden, activity: { online, at, … } }. You are online while any device of
///    yours reported in the last 2 minutes and you have not hidden your activity.
///  - POST /v1/me/presence {kind, playing, dev}: this phone's report, about every 60 seconds while the app is open;
///    {bye: true, dev} when it goes to the background.
///  - Friends online: GET /v1/me/friends (mutual follows), then each friend's GET /v1/u/:handle `activity.online`.
/// PLACEHOLDER before 1.0: presence.js accepts dev "desktop" or "web" only, so the phone reports as "web"; it needs
/// "ios" in DEVS. And there is no route that counts friends online: /v1/me/friends should add `online: true`
/// (presence.js onlineSet, as posts.js does for authors) so this needs one request instead of one per friend. This
/// reads that field as soon as the worker sends it.
@MainActor final class PresenceStore: ObservableObject {
    static let shared = PresenceStore()
    /// You are active (and have not hidden your activity): the green indicator on your picture.
    @Published private(set) var meOnline = false
    @Published private(set) var hidden = false
    /// Friends in the app right now; nil until counted.
    @Published private(set) var friendsOnline: Int?
    private var loop: Task<Void, Never>?
    private var friendsAt = Date.distantPast
    private static let dev = "web"
    private static let fanOutMax = 60

    /// Call when the app becomes active (and after sign-in): reports now, then about every 60 seconds.
    func start() {
        guard loop == nil, Auth.shared.user != nil else { return }
        loop = Task { [weak self] in
            while !Task.isCancelled {
                await self?.report()
                try? await Task.sleep(for: .seconds(60))
            }
        }
    }
    /// Call when the app goes to the background or the account signs out.
    func stop(signedOut: Bool = false) {
        loop?.cancel(); loop = nil
        if !signedOut, Auth.shared.user != nil, !hidden { Task { _ = try? await API.json("/v1/me/presence", body: ["bye": true, "dev": Self.dev]) } }
        if signedOut { meOnline = false; hidden = false; friendsOnline = nil; friendsAt = .distantPast }
    }

    /// Your own status as others see it (GET /v1/me/presence).
    func refreshMe() async {
        guard Auth.shared.user != nil, let j = try? await API.json("/v1/me/presence") else { return }
        hidden = (j["hidden"] as? Bool ?? false) || (j["adminHidden"] as? Bool ?? false)
        meOnline = !hidden && ((j["activity"] as? [String: Any])?["online"] as? Bool ?? false)
    }

    private func report() async {
        guard Auth.shared.user != nil else { return }
        if hidden { await refreshMe(); return }
        var body: [String: Any] = ["kind": "library", "dev": Self.dev]
        if Player.shared.playing { body["playing"] = true }
        // a song from the iPhone's music library shows what it is, and where it plays from (owner, Dec 12:
        // "Thriller - Michael Jackson via iTunes"); the account's own songs keep the project privacy of the desktop
        if Player.shared.playing, let it = Player.shared.current, let c = it.colId, ITunesMarks.isITunes(c) {
            body["song"] = it.title
            body["artist"] = (it.artist.isEmpty ? "" : it.artist + " ") + "via iTunes"
        }
        guard let j = try? await API.json("/v1/me/presence", body: body) else { await refreshMe(); return }
        if j["stored"] as? Bool == false {
            hidden = (j["hidden"] as? Bool ?? false) || (j["adminHidden"] as? Bool ?? false)
            meOnline = false
        } else { meOnline = !hidden }
    }

    /// Counts friends online (at most once a minute unless `force`).
    func refreshFriends(force: Bool = false) async {
        guard Auth.shared.user != nil, force || friendsAt.timeIntervalSinceNow < -60 else { return }
        friendsAt = Date()
        guard let j = try? await API.json("/v1/me/friends"), let list = j["friends"] as? [[String: Any]] else { friendsAt = .distantPast; return }
        if let n = j["online"] as? Int { friendsOnline = n; return } // worker 0df4f59
        if list.contains(where: { $0["online"] != nil }) { friendsOnline = list.filter { $0["online"] as? Bool == true }.count; return }
        let handles = list.compactMap { $0["handle"] as? String }.filter { !$0.isEmpty }.prefix(Self.fanOutMax)
        let n = await withTaskGroup(of: Bool.self) { g -> Int in
            for h in handles {
                g.addTask {
                    let enc = h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h
                    guard let p = try? await API.json("/v1/u/" + enc) else { return false }
                    let prof = (p["profile"] as? [String: Any]) ?? p // the server nests it under "profile"
                    return (prof["activity"] as? [String: Any])?["online"] as? Bool ?? false
                }
            }
            var c = 0; for await on in g where on { c += 1 }; return c
        }
        friendsOnline = n
    }
}

/// The online indicator, as on the desktop (.pres-dot.adot): a green dot (#22b455) on the picture's bottom-right edge,
/// about 22% of its size, ringed in the panel colour. On the phone it also breathes: a soft green halo grows out of it
/// and fades, every 1.8 seconds (still when Reduce Motion is on).
struct AvatarStatus: View {
    var size: CGFloat
    @Environment(\.theme) private var t
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var pulse = false
    private static let green = Color(hex: 0x22b455)
    var body: some View {
        let d = max(9, size * 0.22), ring = size >= 80 ? 3.0 : 2.0
        ZStack {
            if !still {
                Circle().fill(Self.green.opacity(0.55))
                    .frame(width: d, height: d)
                    .scaleEffect(pulse ? 2.1 : 1)
                    .opacity(pulse ? 0 : 0.9)
            }
            Circle().fill(Self.green)
                .frame(width: d, height: d)
                .padding(ring)
                .background(Circle().fill(t.clear ? t.solid : t.panel))
        }
        .onAppear { guard !still else { return }; withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { pulse = true } }
        .allowsHitTesting(false)
        .accessibilityLabel("Online")
    }
}

extension View {
    /// Puts the online indicator on a round picture of this size while `online`.
    func onlineStatus(_ online: Bool, size: CGFloat) -> some View {
        overlay(alignment: .bottomTrailing) {
            if online { AvatarStatus(size: size).offset(x: size * 0.04, y: size * 0.04).transition(.scale.combined(with: .opacity)) }
        }
        .animation(.spring(duration: 0.3), value: online)
    }
}

/// The red seal for Compass's founders (the phone web app's whoB: "Founder of Compass").
struct FounderSeal: View {
    var size: CGFloat = 18
    var body: some View {
        Image(systemName: "checkmark.seal.fill").font(.system(size: size)).foregroundStyle(Color(hex: 0xff3b30)).accessibilityLabel("Founder of Compass")
    }
}

// MARK: - The card (drops down from the avatar, top right)

/// The account card, as on the desktop (acctPop): your picture (with the green indicator while you are active), your
/// name in bold, "@handle · Artist" under it, three tiles (owner: friends online, followers, following), then Profile
/// and Settings. A floating island on a solid base, 300 pt wide.
/// LibraryView shows it under the avatar with a tap-outside backdrop.
struct ProfileCard: View {
    var openProfile: () -> Void
    var openSettings: () -> Void
    var openPeople: (PeopleOpen) -> Void = { _ in }
    @EnvironmentObject private var auth: Auth
    @ObservedObject private var store = ProfileStore.shared
    @ObservedObject private var presence = PresenceStore.shared
    @Environment(\.theme) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                ProfileAvatar(size: 54)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 5) {
                        Text(displayName).font(.compass(18, .bold)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.75)
                        if store.profile?.founder == true { FounderSeal(size: 15) } else if store.profile?.verified == true { VerifiedSeal(size: 15) }
                    }
                    Text(handleLine(store.profile, loading: store.loading))
                        .font(.compass(14.5)).foregroundStyle(t.ink3).lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)

            // One compact line, no boxes (owner: no squares): 4 online · 1,208 followers · 312 following
            // each opens its list (owner, Dec 10): online → Friends, followers → Followers, following → Following
            HStack(spacing: 12) {
                peopleKey(.friends) { CardStat(value: presence.friendsOnline, label: "online", dot: true) }
                peopleKey(.followers) { CardStat(value: store.profile?.counts.followers, label: store.profile?.counts.followers == 1 ? "follower" : "followers") }
                peopleKey(.following) { CardStat(value: store.profile?.counts.following, label: "following") }
                Spacer(minLength: 0)
            }

            HStack(spacing: 10) {
                Button(action: openProfile) {
                    Text("Profile").font(.compass(16, .bold)).frame(maxWidth: .infinity)
                }
                .buttonStyle(.key)
                Button(action: openSettings) {
                    HStack(spacing: 7) {
                        Image(systemName: "gearshape").font(.system(size: 15, weight: .semibold))
                        Text("Settings").font(.compass(16, .bold))
                    }.frame(maxWidth: .infinity)
                }
                .buttonStyle(.key)
            }
        }
        .padding(16)
        .frame(width: 300)
        .island(20)
        .shadow(color: .black.opacity(t.dark ? 0.45 : 0.18), radius: 24, y: 12)
        .task(id: auth.user?.uid) {
            await store.load(force: true)
            await presence.refreshMe()
            await presence.refreshFriends() // one request per friend until the worker counts them: last
        }
    }

    private var displayName: String {
        if let n = store.profile?.name, !n.isEmpty { return n }
        if let n = auth.user?.name, !n.isEmpty { return n }
        return "Signed in"
    }

    /// A count that opens its list; without a username there is no list to open.
    @ViewBuilder private func peopleKey<L: View>(_ k: PeopleList.Kind, @ViewBuilder label: () -> L) -> some View {
        if let h = store.profile?.handle, !h.isEmpty {
            Button { openPeople(PeopleOpen(handle: h, kind: k)) } label: { label() }.buttonStyle(.plain)
        } else { label() }
    }
}

// MARK: - The privacy setting

/// Settings: "Show my digital library on my profile" (on by default). Kept on the account as the profile field
/// show_collection; when it is off, other people see only how many digital albums you own (GET /v1/u/:handle/collection
/// answers hidden: true with the count).
struct PublicLibrarySetting: View {
    @ObservedObject private var store = ProfileStore.shared
    @State private var on = true
    @State private var busy = false
    @State private var error: String?
    @Environment(\.theme) private var t

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Toggle(isOn: Binding(get: { on }, set: { save($0) })) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Show my digital library on my profile").font(.compass(17))
                    Text("Albums you own from the Compass Store. When this is off, other people see only how many you own.")
                        .font(.compass(13.5)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
                }
            }
            .disabled(busy || store.profile == nil)
            if let error { Text(error).font(.compass(14)).foregroundStyle(t.danger) }
            // The profile did not load, so the switch cannot be used: say so, with a way to try again.
            if store.profile == nil, !store.loading, let e = store.error {
                Text(e).font(.compass(14)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
                Button("Try again") { Task { await store.load(force: true); on = store.profile?.showCollection ?? true } }
                    .font(.compass(15, .bold)).buttonStyle(.key)
            }
        }
        .task { await store.load(); on = store.profile?.showCollection ?? true }
        .onChange(of: store.profile?.showCollection) { _, v in if !busy, let v { on = v } }
    }

    private func save(_ v: Bool) {
        let was = on
        on = v; busy = true; error = nil
        Task {
            do { try await store.setShowCollection(v) }
            catch { on = was; self.error = FeedAPI.message(error, fallback: "The setting could not be saved. Please try again.") }
            busy = false
        }
    }
}

// MARK: - The digital library (verified albums from the Compass Store)

/// One album in a digital library: the square cover, the title with the green seal, the artist, "N songs" and the year.
struct DigitalTile: Identifiable, Hashable {
    var id: String
    var title: String
    var artist: String
    var cover: URL?
    var songs: Int?
    var year: String?
}

private struct FollowRel: Decodable { var following: String?; var followsYou: Bool? }

/// One page of GET /v1/u/:handle/collection (and the first page inside GET /v1/u/:handle).
private struct CollectionItem: Decodable {
    var release: String
    var title: String?
    var artist: String?
    var cover: String?
    var acquired: Double?
    // songs and year per item: worker commit 9a0ab50 (year from the release date, else the created date).
    var songs: Int?
    var year: String?
    enum CodingKeys: String, CodingKey { case release, title, artist, cover, acquired, songs, year }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        release = try c.decode(String.self, forKey: .release)
        title = try? c.decodeIfPresent(String.self, forKey: .title); artist = try? c.decodeIfPresent(String.self, forKey: .artist)
        cover = try? c.decodeIfPresent(String.self, forKey: .cover); acquired = try? c.decodeIfPresent(Double.self, forKey: .acquired)
        songs = try? c.decodeIfPresent(Int.self, forKey: .songs)
        // the year may come as a number or a string
        if let y = try? c.decodeIfPresent(Int.self, forKey: .year) { year = String(y) } else { year = try? c.decodeIfPresent(String.self, forKey: .year) }
    }
    var tile: DigitalTile { DigitalTile(id: release, title: title ?? "Album", artist: artist ?? "", cover: MyProfile.link(cover), songs: songs, year: year) }
}

/// The grid: 4 columns on a wide screen; on the iPhone as many columns as fit at about 100 pt a tile, never fewer than 3.
struct DigitalLibraryGrid: View {
    var tiles: [DigitalTile]
    @Environment(\.horizontalSizeClass) private var size
    @State private var width: CGFloat = 0
    private let gap: CGFloat = 12

    var body: some View {
        let n = size == .regular ? 4 : max(3, Int((width + gap) / (100 + gap)))
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: gap, alignment: .top), count: n), alignment: .leading, spacing: 16) {
            ForEach(tiles) { DigitalTileView(tile: $0) }
        }
        .background(GeometryReader { g in
            Color.clear.onAppear { width = g.size.width }.onChange(of: g.size.width) { _, w in width = w }
        })
    }
}

struct DigitalTileView: View {
    var tile: DigitalTile
    @Environment(\.theme) private var t
    private let titleSize: CGFloat = 14.5

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay { Cover(url: tile.cover) }
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(t.line))
                .padding(.bottom, 5)
            title.lineLimit(2).fixedSize(horizontal: false, vertical: true)
            if !tile.artist.isEmpty {
                Text(tile.artist).font(.compass(13)).foregroundStyle(t.ink2).lineLimit(1)
            }
            if !meta.isEmpty {
                Text(meta).font(.compass(12.5)).foregroundStyle(t.ink3).lineLimit(1)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel([tile.title + ", verified album", tile.artist, meta].filter { !$0.isEmpty }.joined(separator: ", "))
    }

    /// The title in bold with the green seal right after the last word, on the same line. The seal is set a little
    /// smaller than the text and lifted so its middle sits on the middle of Arial's capitals (cap height 0.716 em;
    /// SF Symbols centre on about 0.35 em of their own size), instead of sinking toward the baseline.
    private var title: Text {
        let k: CGFloat = 0.86
        let lift = (0.358 - 0.3525 * k) * titleSize
        // foregroundColor keeps these as Text: the two-colour foregroundStyle made a view, and a view put into the title's
        // string showed as "ModifiedContent…" in place of the seal (owner, Dec 10)
        let seal: Text = Text(Image(systemName: "checkmark.seal.fill"))
            .font(.system(size: titleSize * k, weight: .semibold))
            .foregroundColor(Color(hex: 0x2fcf4f))
            .baselineOffset(lift)
        let name: Text = Text(tile.title).font(.compass(titleSize, .bold)).foregroundColor(t.ink)
        return Text("\(name)\u{00A0}\(seal)") // a no-break space: the seal never wraps onto a line of its own
    }

    private var meta: String {
        var p: [String] = []
        if let n = tile.songs { p.append(n == 1 ? "1 song" : "\(n) songs") }
        if let y = tile.year, !y.isEmpty { p.append(y) }
        return p.joined(separator: " · ")
    }
}

// MARK: - The profile page (a sheet)

/// A profile page: yours (`ProfileView()`), or someone else's by username (`ProfileView(handle:)`).
/// Picture, name, @handle, roles, followers, following and releases, the Digital library (verified albums from the
/// Compass Store, never projects or local albums) and details. Sign out is in Settings only (owner, Dec 8: simpler).
/// PLACEHOLDER before 1.0: editing the profile (name, username, picture, bio, roles) is only on the computer and the
/// phone web app for now; this page shows it and does not change it.
/// (owner, Dec 8: simpler) Your own name, username (when you have none yet), picture and header picture are now changed in
/// place here: tap them. (owner, Dec 10) Edit profile under your name changes all of it, with the bio, location,
/// website and roles (ProfileEditSheet).
struct ProfileView: View {
    /// Someone else's account id. The Compass server opens other profiles by username only (GET /v1/u/:handle), so a
    /// uid alone is shown as unavailable unless it is your own.
    /// PLACEHOLDER before 1.0: a route that opens a profile by uid (for example GET /v1/uid/:uid, answering like
    /// GET /v1/u/:handle) is needed for that.
    var uid: String? = nil
    /// Someone else's username (with or without the @).
    var handle: String? = nil

    @EnvironmentObject private var auth: Auth
    @EnvironmentObject private var lib: Library
    @ObservedObject private var store = ProfileStore.shared
    @ObservedObject private var presence = PresenceStore.shared
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var tab: ProfileTab = .social
    // editing your own profile in place (owner, Dec 8: simpler)
    @State private var renaming = false
    @State private var nameDraft = ""
    @State private var choosingHandle = false
    @State private var handleDraft = ""
    @State private var picking = false
    @State private var pickBanner = false
    @State private var pickItem: PhotosPickerItem?
    @State private var editBusy = false
    @State private var editError: String?
    @State private var people: PeopleOpen?
    @State private var editing = false

    // someone else's profile
    @State private var other: MyProfile?
    /// You and this person: "ok" (you follow them), "pending" (asked, private account) or nil; and whether they follow you.
    @State private var followState: String?
    @State private var followsYou = false
    @State private var followBusy = false
    @State private var followError: String?
    @State private var postsTick = 0
    @State private var confirmUnfollow = false
    @State private var otherTiles: [DigitalTile] = []
    @State private var otherNext: String?
    @State private var otherHidden = false
    @State private var otherLimited = false
    @State private var otherOnline = false
    @State private var otherError: String?
    @State private var otherLoading = false
    @State private var moreLoading = false
    @State private var moreError: String?

    /// Inside Social's Profile tab: no Done key (it closed the whole page) and no bar of its own.
    var embedded = false
    init(uid: String? = nil, handle: String? = nil, embedded: Bool = false) { self.uid = uid; self.handle = handle; self.embedded = embedded }

    private var wantedHandle: String? {
        guard let h = handle?.trimmingCharacters(in: .whitespaces), !h.isEmpty else { return nil }
        return h.hasPrefix("@") ? String(h.dropFirst()) : h
    }
    private var isMe: Bool {
        if let u = uid, !u.isEmpty, u != auth.user?.uid { return false }
        if let h = wantedHandle, h.lowercased() != (store.profile?.handle ?? "").lowercased() { return false }
        return true
    }
    private var profile: MyProfile? { isMe ? store.profile : other }
    private var loading: Bool { isMe ? store.loading : otherLoading }
    private var loadError: String? { isMe ? store.error : otherError }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    header
                    if let e = loadError, profile == nil {
                        Text(e).font(.compass(15)).foregroundStyle(t.danger).multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity)
                        Button("Try again") { Task { await reload() } }.buttonStyle(.key)
                    }
                    if let p = profile {
                        // Two sections (owner): the social profile and the digital library, switched by a pill. Your own
                        // has no Digital library tab while you own no albums (owner, Dec 8: simpler).
                        let libraryTab: Bool = !(isMe && lib.owned.isEmpty)
                        if libraryTab { ProfileTabs(tab: $tab) }
                        if tab == .social || !libraryTab {
                            // the counts open the people (owner, Dec 8, as the desktop and web): Followers, Following, Friends
                            HStack(spacing: 18) {
                                peopleKey(p, .followers) { CardStat(value: p.counts.followers, label: p.counts.followers == 1 ? "follower" : "followers") }
                                peopleKey(p, .following) { CardStat(value: p.counts.following, label: "following") }
                                peopleKey(p, .friends) { CardStat(value: p.counts.friends, label: p.counts.friends == 1 ? "friend" : "friends") }
                                CardStat(value: p.counts.releases, label: p.counts.releases == 1 ? "release" : "releases")
                            }
                            .frame(maxWidth: .infinity)
                            if !isMe, let h = p.handle, !h.isEmpty { followKey(h) }
                            if !isMe, let e = followError {
                                Text(e).font(.compass(14)).foregroundStyle(t.danger).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                            }
                            if !details(p).isEmpty { detailsList(p) }
                            ProfilePosts(handle: p.handle ?? "", isMe: isMe, refresh: postsTick).padding(.top, 6)
                        } else {
                            digitalLibrary(p)
                        }
                    }
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 30)
            }
            .refreshable { await reload(); postsTick += 1 }
            .scrollContentBackground(.hidden)
            .navigationTitle(isMe ? "Profile" : (profile?.handle).map { "@" + $0 } ?? "Profile").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { if !embedded { Button("Done") { dismiss() }.buttonStyle(KeyStyle(silver: true)).controlSize(.small) } } }
            .toolbar(embedded ? .hidden : .automatic, for: .navigationBar)
            .alert("Your name", isPresented: $renaming) {
                TextField("Name", text: $nameDraft)
                Button("Cancel", role: .cancel) {}
                Button("Save") { saveName() }
            }
            .alert("Choose a username", isPresented: $choosingHandle) {
                TextField("Username", text: $handleDraft).textInputAutocapitalization(.never).autocorrectionDisabled()
                Button("Cancel", role: .cancel) {}
                Button("Save") { saveHandle() }
            } message: { Text("2 to 20 letters, numbers, _ or .") }
            .sheet(item: $people) { o in PeopleList(handle: o.handle, kind: o.kind).compassSheet() }
            .sheet(isPresented: $editing) { ProfileEditSheet().compassSheet() }
            .photosPicker(isPresented: $picking, selection: $pickItem, matching: .images)
            .onChange(of: pickItem) { _, item in
                guard let item else { return }
                pickItem = nil
                Task { await savePicture(item, banner: pickBanner) }
            }
        }
        .task(id: (uid ?? "") + "|" + (handle ?? "") + "|" + (auth.user?.uid ?? "")) { await reload() }
    }

    // MARK: parts

    private var header: some View {
        let p = profile
        return VStack(spacing: 8) {
            ZStack(alignment: .bottom) {
                if let b = MyProfile.link(p?.banner) {
                    Cover(url: b).frame(height: 130).frame(maxWidth: .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .contentShape(Rectangle())
                        .onTapGesture { if isMe { choosePicture(banner: true) } }
                        .accessibilityAddTraits(isMe ? .isButton : [])
                        .accessibilityLabel(isMe ? "Header picture. Tap to change it." : "Header picture")
                        .padding(.bottom, 48)
                } else if isMe && p != nil {
                    // no header picture yet: tap the empty space to add one
                    Button { choosePicture(banner: true) } label: {
                        RoundedRectangle(cornerRadius: 16, style: .continuous).fill(t.panel2)
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(t.line))
                            .overlay(alignment: .top) {
                                Label("Add a header picture", systemImage: "photo").font(.compass(15, .bold)).foregroundStyle(t.ink3).padding(.top, 18)
                            }
                            .frame(height: 130).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.plain)
                    .padding(.bottom, 48)
                }
                Group {
                    if isMe { ProfileAvatar(size: 96, status: false) }
                    else { Avatar(user: Auth.User(uid: p?.uid ?? "", email: "", name: p?.name.isEmpty == false ? p!.name : (p?.handle ?? "?"), photo: MyProfile.link(p?.avatar)?.absoluteString ?? ""), size: 96) }
                }
                .overlay(Circle().stroke(t.panel, lineWidth: 4))
                .overlay { if editBusy { ProgressView() } }
                .onlineStatus(isMe ? presence.meOnline : otherOnline, size: 96) // over the ring, as on the desktop
                .contentShape(Circle())
                .onTapGesture { if isMe && p != nil { choosePicture(banner: false) } }
                .accessibilityAddTraits(isMe ? .isButton : [])
                .accessibilityHint(isMe ? "Changes your profile picture" : "")
            }
            HStack(spacing: 6) {
                Text(name).font(.compass(26, .bold)).foregroundStyle(t.ink).multilineTextAlignment(.center)
                if p?.founder == true { FounderSeal(size: 20) } else if p?.verified == true { VerifiedSeal(size: 20) }
            }
            .contentShape(Rectangle())
            .onTapGesture { if isMe && p != nil { nameDraft = p?.name ?? ""; renaming = true } }
            .accessibilityAddTraits(isMe ? .isButton : [])
            .accessibilityHint(isMe ? "Changes your name" : "")
            if isMe, let mine = p, (mine.handle ?? "").isEmpty {
                // no username yet: tap to choose one
                Button { handleDraft = ""; choosingHandle = true } label: {
                    Text("Choose a username" + (mine.roleLine.isEmpty ? "" : " · " + mine.roleLine))
                        .font(.compass(16, .bold)).foregroundStyle(t.accent).multilineTextAlignment(.center)
                }
                .buttonStyle(.plain)
            } else {
                Text(handleLine(p, loading: loading)).font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            }
            if isMe && p != nil {
                Button { editing = true } label: { Label("Edit profile", systemImage: "pencil") }
                    .buttonStyle(.key).controlSize(.small).padding(.top, 2)
            }
            if let e = editError {
                Text(e).font(.compass(14)).foregroundStyle(t.danger).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }
            if let a = p?.artist, !a.isEmpty, a != name {
                Text("Artist name: " + a).font(.compass(15)).foregroundStyle(t.ink3)
            }
            if let bio = p?.bio, !bio.isEmpty {
                // links in a bio open (a tester: "link in bios don't direct anywhere")
                Text(MsgLinkedText.attributed(bio)).font(.compass(16)).foregroundStyle(t.ink).tint(t.accent).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            }
            if !isMe && otherLimited {
                Text("This profile is private.").font(.compass(15)).foregroundStyle(t.ink3).padding(.top, 4)
            }
            if loading && p == nil { ProgressView().padding(.top, 6) }
        }
        .frame(maxWidth: .infinity)
    }

    private var name: String {
        if let n = profile?.name, !n.isEmpty { return n }
        if isMe, let n = auth.user?.name, !n.isEmpty { return n }
        if let h = profile?.handle, !h.isEmpty { return h }
        return "Profile"
    }

    /// Verified albums from the Compass Store only. Yours: the albums this account owns (Library.owned, with their song
    /// counts). Someone else's: GET /v1/u/:handle (first 20) then /collection pages, unless they turned it off.
    @ViewBuilder private func digitalLibrary(_ p: MyProfile) -> some View {
        let tiles = isMe ? lib.owned.map { o in DigitalTile(id: o.id, title: o.title, artist: o.artist, cover: lib.coverURL(o), songs: o.songs.count, year: nil) } : otherTiles
        // PLACEHOLDER before 1.0: GET /v1/tokens sends no release year for an owned album; the tiles show it once it does.
        Group { // the tab names it
            VStack(alignment: .leading, spacing: 12) {
                if isMe {
                    // the switch itself, here instead of in Settings (owner, Dec 8: simpler)
                    PublicLibrarySetting().toggleStyle(.compass).padding(14).slot(14)
                }
                if !isMe && (otherHidden || otherLimited) {
                    Text(p.counts.collection == 1 ? "1 verified album. This digital library is not shown publicly."
                                                  : "\(p.counts.collection) verified albums. This digital library is not shown publicly.")
                        .font(.compass(15)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
                } else if tiles.isEmpty {
                    Text(isMe ? "Albums you buy in the Compass Store appear here." : "No verified albums yet.")
                        .font(.compass(15)).foregroundStyle(t.ink3)
                } else {
                    DigitalLibraryGrid(tiles: tiles)
                    if !isMe, otherNext != nil {
                        // more albums load as you scroll to the end (owner, Dec 8: simpler)
                        if let e = moreError {
                            Text(e).font(.compass(14)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
                            Button("Try again") { Task { await loadMore() } }.buttonStyle(.key).disabled(moreLoading)
                        } else {
                            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 8)
                                .task(id: otherNext) { await loadMore() } // again for every page, not only once
                        }
                    }
                }
            }
        }
    }

    private func detailsList(_ p: MyProfile) -> some View {
        section("Details") {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(details(p).enumerated()), id: \.offset) { i, d in
                    if i > 0 { Rectangle().fill(t.line).frame(height: 1) }
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text(d.0).font(.compass(15)).foregroundStyle(t.ink3)
                        Spacer(minLength: 8)
                        Text(MsgLinkedText.attributed(d.1)).font(.compass(16, .bold)).foregroundStyle(t.ink).tint(t.accent).multilineTextAlignment(.trailing).textSelection(.enabled)
                    }.padding(.vertical, 11)
                }
            }
            .padding(.horizontal, 14).slot(14)
        }
    }

    private func details(_ p: MyProfile) -> [(String, String)] {
        var d: [(String, String)] = []
        if !p.location.isEmpty { d.append(("Location", p.location)) }
        if !p.website.isEmpty { d.append(("Website", p.website)) }
        if p.counts.friends > 0 { d.append(("Friends", p.counts.friends.formatted())) }
        if let j = p.joined, j > 0 {
            d.append(("Joined", Date(timeIntervalSince1970: j / 1000).formatted(.dateTime.month(.wide).year())))
        }
        return d
    }

    private func section<C: View>(_ title: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.compass(15, .bold)).foregroundStyle(t.ink3).padding(.leading, 4)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// A count that opens its list of people; without a username there is no list to open.
    @ViewBuilder private func peopleKey<L: View>(_ p: MyProfile, _ k: PeopleList.Kind, @ViewBuilder label: () -> L) -> some View {
        if let h = p.handle, !h.isEmpty {
            Button { people = PeopleOpen(handle: h, kind: k) } label: { label() }.buttonStyle(.plain)
        } else { label() }
    }

    /// Follow / Following / Requested, as on the web app (POST or DELETE /v1/follow/:handle).
    private func followKey(_ h: String) -> some View {
        let on = followState != nil
        return Button {
            if followState == "ok" { confirmUnfollow = true } else { follow(h) }
        } label: {
            Text(followState == "ok" ? "Following" : followState == "pending" ? "Requested" : followsYou ? "Follow back" : "Follow")
                .font(.compass(17, .heavy)).frame(maxWidth: .infinity, minHeight: 46)
        }
        .buttonStyle(.silver).disabled(followBusy).opacity(followBusy ? 0.6 : 1)
        .accessibilityHint(on ? "Tap to unfollow" : "")
        .confirmationDialog("Unfollow @" + h + "?", isPresented: $confirmUnfollow, titleVisibility: .visible) {
            Button("Unfollow", role: .destructive) { follow(h) }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func follow(_ h: String) {
        let on = followState != nil
        followBusy = true; followError = nil
        Task {
            defer { followBusy = false }
            let enc = h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h
            do {
                let j = try await API.json("/v1/follow/" + enc, method: on ? "DELETE" : "POST", body: on ? nil : [String: Any]())
                let was = followState
                followState = j["following"] as? String
                Haptic.tick()
                if var o = other {
                    if was != "ok" && followState == "ok" { o.counts.followers += 1 } else if was == "ok" && followState != "ok" { o.counts.followers = max(0, o.counts.followers - 1) }
                    other = o
                }
            } catch { followError = FeedAPI.message(error, fallback: "That did not go through. Please try again.") }
        }
    }

    // MARK: loading

    private func reload() async {
        if isMe { await store.load(force: true); await presence.refreshMe(); return }
        guard let h = wantedHandle else {
            otherError = "This profile cannot be opened yet: the Compass server opens profiles by username only."
            return
        }
        otherLoading = true; defer { otherLoading = false }
        do {
            let raw = try await API.raw("/v1/u/" + (h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h))
            // the server sends { profile: { … } }: read the profile itself (it was read from the outer level and came out empty)
            let data = ((try? JSONSerialization.jsonObject(with: raw)) as? [String: Any])?["profile"].flatMap { try? JSONSerialization.data(withJSONObject: $0) } ?? raw
            other = try JSONDecoder().decode(MyProfile.self, from: data)
            let rel = try? JSONDecoder().decode(FollowRel.self, from: data)
            followState = rel?.following; followsYou = rel?.followsYou ?? false
            let x = try JSONDecoder().decode(PublicExtras.self, from: data)
            otherTiles = (x.collection ?? []).map(\.tile)
            otherNext = x.collectionNext
            otherHidden = x.collectionHidden ?? false
            otherLimited = x.limited ?? false
            otherOnline = x.activity?.online ?? false
            otherError = nil
        } catch {
            otherError = FeedAPI.message(error, fallback: "The profile could not be loaded from the Compass server. Please try again.")
        }
    }

    private func loadMore() async {
        guard !moreLoading, let h = other?.handle ?? wantedHandle, let next = otherNext else { return }
        moreLoading = true; moreError = nil; defer { moreLoading = false }
        let enc = h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h
        let cur = next.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? next
        do {
            let page: CollectionPage = try await API.call("/v1/u/\(enc)/collection?limit=50&cursor=\(cur)")
            if page.hidden == true { otherHidden = true; otherNext = nil; return }
            let have = Set(otherTiles.map(\.id))
            otherTiles += (page.items ?? []).map(\.tile).filter { !have.contains($0.id) }
            otherNext = page.next
        } catch {
            moreError = FeedAPI.message(error, fallback: "More albums could not be loaded. Please try again.")
        }
    }

    private struct PublicExtras: Decodable {
        var collection: [CollectionItem]?
        var collectionNext: String?
        var collectionHidden: Bool?
        var limited: Bool?
        var activity: Activity?
        struct Activity: Decodable { var online: Bool? }
    }
    private struct CollectionPage: Decodable {
        var hidden: Bool?
        var items: [CollectionItem]?
        var next: String?
    }

    // MARK: editing your own profile in place

    private func saveName() {
        let n = nameDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty, n != store.profile?.name else { return }
        editBusy = true; editError = nil
        Task {
            do { try await store.update(["name": String(n.prefix(50))]) }
            catch { editError = FeedAPI.message(error, fallback: "The name could not be saved. Please try again.") }
            editBusy = false
        }
    }

    private func saveHandle() {
        var h = handleDraft.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if h.hasPrefix("@") { h.removeFirst() }
        guard !h.isEmpty else { return }
        editBusy = true; editError = nil
        Task {
            do { try await store.setHandle(h) }
            catch { editError = FeedAPI.message(error, fallback: "The username could not be saved. Please try again.") }
            editBusy = false
        }
    }

    private func choosePicture(banner: Bool) {
        guard !editBusy else { return }
        pickBanner = banner; editError = nil; picking = true
    }

    private func savePicture(_ item: PhotosPickerItem, banner: Bool) async {
        editBusy = true; editError = nil
        defer { editBusy = false }
        guard let d = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: d),
              let jpeg = ProfileStore.pictureJPEG(img, banner: banner) else {
            editError = "That picture could not be read. Please choose another one."
            return
        }
        do { try await store.setPicture(jpeg, banner: banner) }
        catch { editError = FeedAPI.message(error, fallback: "The picture could not be saved. Please try again.") }
    }
}

/// A number with its label, in a slot. nil: not counted yet (a dash).
enum ProfileTab { case social, library }

/// The profile's two sections: Social profile and Digital library. A pill switch, as the Library's tabs (no squares).
private struct ProfileTabs: View {
    @Binding var tab: ProfileTab
    @Environment(\.theme) private var t
    @Namespace private var ns
    var body: some View {
        HStack(spacing: 4) {
            item(.social, "Social profile")
            item(.library, "Digital library")
        }
        .padding(4)
        .background(Capsule().fill(t.sel.opacity(0.6)))
        .overlay(Capsule().stroke(t.line, lineWidth: 1))
    }
    private func item(_ v: ProfileTab, _ title: String) -> some View {
        Button { withAnimation(.easeOut(duration: 0.18)) { tab = v } } label: {
            Text(title).font(.compass(15.5, .bold)).foregroundStyle(tab == v ? t.bg : t.ink2)
                .lineLimit(1).minimumScaleFactor(0.8)
                .frame(maxWidth: .infinity).frame(height: 38)
                .background { if tab == v { Capsule().fill(t.ink).matchedGeometryEffect(id: "pill", in: ns) } }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(tab == v ? .isSelected : [])
    }
}

/// A number and its word on one line, for the profile card (no tile behind it).
private struct CardStat: View {
    var value: Int?
    var label: String
    var dot = false
    @Environment(\.theme) private var t
    var body: some View {
        HStack(spacing: 5) {
            if dot { Circle().fill(Color(red: 0.18, green: 0.81, blue: 0.31)).frame(width: 8, height: 8) }
            Text(value.map { $0.formatted() } ?? "–").font(.compass(16, .bold)).foregroundStyle(t.ink)
            Text(label).font(.compass(13.5)).foregroundStyle(t.ink3)
        }
        .lineLimit(1).fixedSize()
        .accessibilityElement(children: .combine)
    }
}

struct StatTile: View {
    var value: Int?
    var label: String
    var compact = false
    @Environment(\.theme) private var t
    var body: some View {
        VStack(spacing: 3) {
            Text(value?.formatted() ?? "–").font(.compass(compact ? 20 : 22, .bold)).foregroundStyle(t.ink).lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.compass(compact ? 12.5 : 13)).foregroundStyle(t.ink3).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, minHeight: compact ? 60 : 66)
        .padding(.horizontal, 4).padding(.vertical, 6)
        .slot(12)
        .accessibilityElement(children: .combine)
    }
}


/// Which list of people a profile count opens (ProfileView.peopleKey).
struct PeopleOpen: Identifiable {
    var handle: String
    var kind: PeopleList.Kind
    var id: String { handle + "/" + kind.rawValue }
}
