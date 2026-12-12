import Foundation
import SwiftUI

/// Everything in the person's Library: projects and local albums from the cloud library, and the digital albums they own.
/// Edits made on the phone go to the server as edit operations and are applied to this copy at once.
@MainActor final class Library: ObservableObject {
    static let shared = Library()

    @Published private(set) var cloud = CloudLibrary() { didSet { reindex() } }
    /// Songs and projects by id, rebuilt when the library changes: looking them up one by one through the whole list,
    /// for every card on every redraw, made big libraries slow (owner).
    private var trackIndex: [String: Track] = [:]
    private var colIndex: [String: Col] = [:]
    private func reindex() {
        trackIndex = Dictionary(cloud.tracks.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        colIndex = Dictionary(cloud.cols.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }
    @Published private(set) var owned: [Owned] = []
    @Published private(set) var loading = false
    @Published var error: String?
    @Published private(set) var unread = 0

    /// Short-lived links (about 6 hours) for cloud files: covers (art:<id>) and songs (their streaming copy when there is one).
    private var links: [String: (url: URL, at: Date)] = [:]

    static let convertedName = "Converted by Compass"
    /// Without an account, songs imported to "Library only" go to this local album (a loose song would not show anywhere).
    static let importedName = "Imported songs"
    func importedAlbum() async throws -> String {
        if let c = cloud.cols.first(where: { $0.name == Self.importedName && $0.isLocalAlbum && $0.archived != true }) { return c.id }
        return try await newProject(name: Self.importedName, localAlbum: true)
    }

    func col(_ id: String) -> Col? { colIndex[id] }
    func track(_ id: String) -> Track? { trackIndex[id] }
    func tracks(of c: Col) -> [Track] { c.tracks.compactMap(track) }
    /// Projects at the top of the Library: not folders, not inside a folder, not Converted by Compass.
    var projects: [Col] { let inside = Set(folders.flatMap(\.kids)); return cloud.cols.filter { !$0.isFolder && !$0.isLocalAlbum && !$0.offShelf && $0.archived != true && $0.parent == nil && !inside.contains($0.id) && $0.name != Self.convertedName } }
    var folders: [Col] { cloud.cols.filter { $0.isFolder && $0.archived != true } }
    func kids(of f: Col) -> [Col] { f.kids.compactMap(col) }
    /// Album folders (owner, Dec 7): the digital albums in a folder (kept as o:<release>; owned copies are no cols).
    func ownedIn(_ f: Col) -> [Owned] { f.kids.filter { $0.hasPrefix("o:") }.compactMap { k in owned.first { "o:" + $0.release == k } } }
    /// Everything a folder holds: projects or local albums, and digital albums.
    func members(of f: Col) -> Int { kids(of: f).count + ownedIn(f).count }
    /// What a folder holds: "project", "digital" or "local" (older folders: what is in them, else mine = local).
    func foldKind(_ f: Col) -> String {
        if let k = f.fold, ["project", "digital", "local"].contains(k) { return k }
        if f.kids.contains(where: { $0.hasPrefix("o:") }) { return "digital" }
        if kids(of: f).contains(where: { $0.isLocalAlbum }) || f.mine == true { return "local" }
        return "project"
    }
    var projectFolders: [Col] { folders.filter { foldKind($0) == "project" } }
    var albumFolders: [Col] { folders.filter { foldKind($0) != "project" } }
    /// Digital albums not in a folder (the Albums shelf shows the rest inside their folders).
    var ownedOnShelf: [Owned] { let filed = Set(folders.flatMap(\.kids)); return owned.filter { !filed.contains("o:" + $0.release) } }
    /// Local albums on the Albums shelf. A verified one is left out: its owned digital copy is already there (owner: duplicates).
    var localAlbums: [Col] { cloud.cols.filter { $0.isLocalAlbum && $0.archived != true && !$0.verified && !$0.offShelf } }
    /// Local albums on the shelf itself: not in a folder.
    var localOnShelf: [Col] { let inside = Set(folders.flatMap(\.kids)); return localAlbums.filter { $0.parent == nil && !inside.contains($0.id) } }
    /// Archived projects and unpublished albums: kept as they were, not edited (the desktop's Archive).
    /// Songs in no project, album or drawer ("Library only" imports): shown on the Songs card (owner: they did not
    /// appear anywhere).
    var loose: [Track] {
        let held = Set(cloud.cols.flatMap { $0.tracks + $0.cuts + $0.inst })
        return cloud.tracks.filter { !held.contains($0.id) }
    }
    var archived: [Col] { cloud.cols.filter { $0.archived == true && !$0.isFolder } }
    /// Projects shared with others (the Library's Collaborations, under Projects), wherever they are filed.
    var collabs: [Col] { cloud.cols.filter { $0.isCollab && !$0.isFolder && $0.archived != true } }
    var converted: Col? { cloud.cols.first { $0.name == Self.convertedName && !$0.isLocalAlbum } }

    /// Using the app without an account: the library is the one on this iPhone (LocalLibrary).
    var guest: Bool { Auth.shared.guest }
    /// The first load after sign-in has finished, so the app knows whether this account is new (see load).
    @Published var setupChecked = false

    /// The library with the changes still waiting for the computer (GET /v1/cloud/edits) applied, with the web app's
    /// rules (RawLibrary). Everything else in the library is kept as it came.
    nonisolated static func withPendingEdits(_ lib: Data, _ edits: Data?, extra: [[String: Any]] = []) -> Data {
        let e = edits.flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
        let ops = ((e?["ops"] as? [[String: Any]]) ?? []) + extra
        guard !ops.isEmpty, var top = (try? JSONSerialization.jsonObject(with: lib)) as? [String: Any] else { return lib }
        return withOps(&top, ops) ?? lib
    }

    /// Folders deleted on this iPhone, kept 30 days (id: when). Compass Music Player on the computer applies the change,
    /// then its next read of the cloud list brought the folder back as if it were new, and sent it up again (owner:
    /// "disbanded and deleted folders came back after restarting app"). Until that is fixed there, each load deletes them
    /// again here. A folder's id is never used twice, so nothing else is hidden.
    nonisolated private static let goneKey = "folders.gone"
    nonisolated static func goneFolderOps() -> [[String: Any]] {
        let now = Date().timeIntervalSince1970
        let gone = (UserDefaults.standard.dictionary(forKey: goneKey) as? [String: Double]) ?? [:]
        return gone.filter { now - $0.value < 30 * 86400 }.keys.sorted().map { ["op": "disbandFolder", "folderId": $0] }
    }
    private static func rememberGone(_ ops: [[String: Any]]) {
        let ids = ops.filter { $0["op"] as? String == "disbandFolder" }.compactMap { $0["folderId"] as? String }
        guard !ids.isEmpty else { return }
        let now = Date().timeIntervalSince1970
        var gone = ((UserDefaults.standard.dictionary(forKey: goneKey) as? [String: Double]) ?? [:]).filter { now - $0.value < 30 * 86400 }
        for id in ids { gone[id] = now }
        UserDefaults.standard.set(gone, forKey: goneKey)
    }
    /// Undesignated's song folders, as the worker applies them (mobile.js newCutFolder … moveToCutFolder). A song is in
    /// one folder at most.
    nonisolated static func cutDirOp(_ dirs: inout [[String: Any]], _ o: [String: Any], tracks: Set<String>) {
        let fid = o["folderId"] as? String
        func ids(_ d: [String: Any]) -> [String] { d["ids"] as? [String] ?? [] }
        switch o["op"] as? String {
        case "newCutFolder":
            guard let fid, !dirs.contains(where: { $0["id"] as? String == fid }) else { return }
            let add = (o["trackIds"] as? [String] ?? []).filter(tracks.contains)
            for i in dirs.indices { dirs[i]["ids"] = ids(dirs[i]).filter { !add.contains($0) } }
            dirs.append(["id": fid, "name": o["name"] as? String ?? "New folder", "ids": add, "at": o["at"] ?? Int(Date().timeIntervalSince1970 * 1000)])
        case "renameCutFolder":
            if let i = dirs.firstIndex(where: { $0["id"] as? String == fid }) { dirs[i]["name"] = o["name"] as? String ?? "" }
        case "deleteCutFolder": dirs.removeAll { $0["id"] as? String == fid }
        case "moveToCutFolder":
            guard let t = o["trackId"] as? String, tracks.contains(t) else { return }
            if let fid, let i = dirs.firstIndex(where: { $0["id"] as? String == fid }) {
                for k in dirs.indices { dirs[k]["ids"] = ids(dirs[k]).filter { $0 != t } }
                dirs[i]["ids"] = ids(dirs[i]) + [t]
            } else if fid == nil { for k in dirs.indices { dirs[k]["ids"] = ids(dirs[k]).filter { $0 != t } } }
        default: break
        }
    }
    nonisolated private static func withOps(_ top: inout [String: Any], _ ops: [[String: Any]]) -> Data? {
        var raw = RawLibrary()
        raw.cols = (top["cols"] as? [[String: Any]]) ?? []
        raw.tracks = (top["tracks"] as? [[String: Any]]) ?? []
        for o in ops { _ = raw.apply(o) }
        top["cols"] = raw.cols; top["tracks"] = raw.tracks
        if ops.contains(where: { ($0["op"] as? String ?? "").hasSuffix("CutFolder") }) {
            var dirs = (top["cutDirs"] as? [[String: Any]]) ?? []
            for o in ops { cutDirOp(&dirs, o, tracks: Set(raw.tracks.compactMap { $0["id"] as? String })) }
            top["cutDirs"] = dirs
        }
        return try? JSONSerialization.data(withJSONObject: top)
    }

    func load() async {
        if guest { cloud = LocalLibrary.shared.library(); owned = []; unread = 0; newNotes = 0; error = nil; return }
        guard let uid = Auth.shared.user?.uid else { cloud = CloudLibrary(); owned = []; return }
        // the library as it was last time shows at once, while the fresh copy loads (owner: nothing loaded at first)
        if cloud.cols.isEmpty && owned.isEmpty, let (l, t) = await LibraryDiskCache.read(uid) { cloud = withDevice(l); owned = t.tokens.filter { $0.hold != "removed" } }
        loading = true; defer { loading = false }
        // offline: the library kept on the phone, as it was left (with the changes made offline), and no error
        // (the kept copy already has those changes: each is written to it as it is made)
        // setupChecked only once setup is done: offline nothing says whether the account is new, so the setup question
        // keeps waiting for a real load; the Library's empty shelf can still say so
        if !Net.shared.online {
            if rawLib == nil { rawLib = await LibraryDiskCache.raw(uid) }
            if AppMode.shared.setupDone { setupChecked = true }
            return
        }
        await Edits.flush()
        let up: [[String: Any]] = Uploading.ops // read now: a song whose change is sent during the load is in one or the other
        do {
            async let libData = API.raw("/v1/cloud/library")
            async let tokData = API.raw("/v1/tokens")
            async let editData = try? API.raw("/v1/cloud/edits")
            let (ld0, td) = try await (libData, tokData)
            let ed = await editData
            // decoded away from the main thread: a big library froze scrolling while it was read (owner)
            let decoded: (CloudLibrary, TokensReply, Data, Data)? = await Task.detached(priority: .userInitiated) {
                // Changes made on a phone wait on the server until the computer applies them; they are applied here
                // too, as the web app does (owner: a deleted folder came back on the next load).
                // changes still not sent (Outbox) are laid over the fresh library so they stay
                let ld = Self.withPendingEdits(ld0, ed, extra: Self.goneFolderOps() + Outbox.ops + up)
                guard let l = try? JSONDecoder().decode(CloudLibrary.self, from: ld), let t = try? JSONDecoder().decode(TokensReply.self, from: td) else { return nil }
                // the copy kept on the phone leaves out songs still uploading, so one that never finished does not linger
                let kept: Data = up.isEmpty ? ld : Self.withPendingEdits(ld0, ed, extra: Self.goneFolderOps() + Outbox.ops)
                return (l, t, ld, kept)
            }.value
            guard let (l, t, ld, kept) = decoded else {
                throw API.Failure(message: "The Compass server sent something this app cannot read.", status: 0)
            }
            LibraryDiskCache.write(uid, library: kept, tokens: td)
            rawLib = ld
            withAnimation(Self.motion) { cloud = withDevice(l); owned = t.tokens.filter { $0.hold != "removed" } }
            error = nil
            await keepImportsOnPhone(ld)
            Offline.shared.remember(self)
            // someone who already has music in the account is not a new user: skip the setup question (owner).
            // Projects stay on if the account has any; a library of only owned albums means a listener.
            if !AppMode.shared.setupDone && (!l.cols.isEmpty || !t.tokens.isEmpty) {
                AppMode.shared.projects = !projects.isEmpty || t.tokens.isEmpty
                AppMode.shared.setupDone = true
            }
        } catch where Self.isCancel(error) {
            // a load stopped part way (the page closed, or a newer load started): not a problem, so nothing is shown
            // (owner: "cancelled" showed under the Albums / Projects switch)
        } catch where Self.isOffline(error) {
            // no connection, a timeout, a dropped signal: the library kept on the phone stands, with no message (owner,
            // Dec 8: remove "The request timed out")
        } catch { self.error = error.localizedDescription }
        setupChecked = true
        // every cover link in one request, rather than one request per card
        let arts = cloud.cols.compactMap { $0.cover.map { "art:" + $0 } }
        if !arts.isEmpty { Task { _ = await links(arts) } }
        Task { await refreshUnread() }
    }
    struct TokensReply: Decodable { var tokens: [Owned] }

    func refreshUnread() async {
        guard !guest, Auth.shared.user != nil else { return }
        // as the web app: unread chats plus message requests
        if let j = try? await API.json("/v1/msg/unread") { unread = ((j["unread"] as? Int) ?? (j["total"] as? Int) ?? 0) + ((j["requests"] as? Int) ?? 0) }
        await refreshNotes()
    }

    /// New notifications since you last opened them: the badge on the ☰ key and on the bell inside the ☰ menu.
    @Published private(set) var newNotes = 0
    /// The badge counts the notifications newer than the last time you opened them (GET /v1/notifications, as the web app).
    func refreshNotes() async {
        // A fresh install has no mark yet: what came before it counts as seen (owner, Dec 12: reinstalling brought back old badges).
        if UserDefaults.standard.object(forKey: "notes.seen") == nil { notesSeen(); return }
        let seen = UserDefaults.standard.double(forKey: "notes.seen")
        if let j = try? await API.json("/v1/notifications") {
            newNotes = ((j["items"] as? [[String: Any]]) ?? []).filter { (($0["at"] as? Double) ?? 0) > seen }.count
        }
    }
    /// Opening Notifications clears the badges.
    func notesSeen() {
        UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: "notes.seen")
        newNotes = 0
    }

    // MARK: links

    func links(_ keys: [String], play: Bool = false) async -> [String: URL] {
        // Files on this iPhone (a guest's library, or music kept on the phone) play from here, with no link to fetch.
        var local: [String: URL] = [:]
        for k in keys { if let f = LocalFiles.file(k) { local[k] = f } }
        if guest || local.count == keys.count { return local }
        let keys = keys.filter { local[$0] == nil }
        let fresh = Date().addingTimeInterval(-5 * 3600)
        let want = keys.filter { k in links[(play ? "p:" : "") + k].map { $0.at < fresh } ?? true }
        if !want.isEmpty {
            for part in stride(from: 0, to: want.count, by: 100).map({ Array(want[$0..<min($0 + 100, want.count)]) }) {
                guard let j = try? await API.json("/v1/cloud/links", body: ["keys": part, "play": play]), let L = j["links"] as? [String: String] else { continue }
                for (k, v) in L { if let u = feedURL(v) { links[(play ? "p:" : "") + k] = (u, Date()) } } // the server sends /v1/s/… paths: on its own address
            }
        }
        var out = local
        for k in keys { if let l = links[(play ? "p:" : "") + k] { out[k] = l.url } }
        return out
    }
    /// With no link (offline, bad signal, the app opened without a connection) the cover still has a link: one shaped like
    /// a signed link that names its file, so CoverCache keeps it under "art:<id>" and shows the picture kept on the phone
    /// (owner, Dec 8: covers were blank on the train, on the album page, in the player and on the lock screen). Its
    /// fetch is refused by the server, so it only ever shows what is kept.
    func coverURL(_ c: Col) async -> URL? {
        guard let id = c.cover else { return nil }
        if let u = await links(["art:" + id])["art:" + id] { return u }
        return keptCoverURL(id)
    }
    /// The cover link used when there is no signed one: it only ever shows the picture kept on the phone.
    func keptCoverURL(_ id: String) -> URL? {
        if guest { return nil } // a guest's covers are files on the phone (links gives them); nothing goes to the server
        let body = (try? JSONSerialization.data(withJSONObject: ["n": "files/art:" + id])) ?? Data()
        let b = body.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        return API.url("/v1/s/" + b + ".kept")
    }
    func coverURL(_ o: Owned) -> URL { API.url("/v1/store/\(o.release.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? o.release)/cover") }

    // MARK: edits (each applied here, then sent)

    /// How the Library moves when something changes (owner: animations for all such functions): cards slide to their
    /// new places, new ones fade in, removed ones fade out.
    static let motion = Animation.spring(duration: 0.38, bounce: 0.18)
    /// The library as the server last sent it (with the changes made since), for applying edits with the web's rules.
    private var rawLib: Data?
    /// Settings › Library: a folder that is emptied is deleted (owner: by default).
    static var deleteEmptyFolders: Bool { UserDefaults.standard.object(forKey: "folders.deleteEmpty") as? Bool ?? true }

    func apply(_ op: [String: Any]) async { await apply([op]) }

    /// Applies the changes here at once (animated), then sends them. A folder that they leave empty is deleted too,
    /// unless Settings keeps empty folders (owner: "emptying a folder should delete it by default").
    func apply(_ ops: [[String: Any]]) async {
        guard !ops.isEmpty else { return }
        if !guest {
            // the iPhone-library albums' changes stay on this iPhone; only the rest goes to the account
            let dev = ops.filter(isDevice)
            if !dev.isEmpty {
                LocalLibrary.device.apply(dev)
                withAnimation(Self.motion) { cloud = withDevice(cloud) }
                let rest = ops.filter { !isDevice($0) }
                if !rest.isEmpty { await apply(rest) }
                return
            }
        }
        let full = Set(folders.filter { members(of: $0) > 0 }.map(\.id))
        await applyHere(ops)
        var sent = ops
        if Self.deleteEmptyFolders {
            let emptied = folders.filter { full.contains($0.id) && members(of: $0) == 0 }.map { ["op": "disbandFolder", "folderId": $0.id] as [String: Any] }
            if !emptied.isEmpty { await applyHere(emptied); sent += emptied }
        }
        if guest { return }
        do {
            try await Edits.send(sent)
            Self.rememberGone(sent)
            // the copy shown first on the next start has the change too (it showed the old library until the fresh one came)
            if let uid = Auth.shared.user?.uid, let r = rawLib { LibraryDiskCache.writeLibrary(uid, library: r) }
        } catch where Self.isCancel(error) { await load() }
        catch { self.error = error.localizedDescription; await load() }
    }
    /// No connection, a timeout or a dropped signal (also the sign-in's own network error, 17020): not shown.
    nonisolated static func isOffline(_ e: Error) -> Bool {
        let n = e as NSError
        return e is URLError || n.domain == NSURLErrorDomain || (n.domain == "FIRAuthErrorDomain" && n.code == 17020)
    }
    /// A request stopped on purpose, not a failure: never shown.
    nonisolated static func isCancel(_ e: Error) -> Bool {
        if e is CancellationError { return true }
        if let u = e as? URLError, u.code == .cancelled { return true }
        return (e as NSError).domain == NSURLErrorDomain && (e as NSError).code == NSURLErrorCancelled
    }

    /// A change shown on this iPhone only, not sent (a song whose audio is still uploading: Uploading).
    func showHere(_ ops: [[String: Any]]) async { await applyHere(ops) }
    private func applyHere(_ ops: [[String: Any]]) async {
        if guest { withAnimation(Self.motion) { applyGuest(ops) }; return }
        // every change with the web app's rules (folders, duplicates, moves), on the library as the server sent it
        if let r = rawLib, let od = try? JSONSerialization.data(withJSONObject: ["ops": ops]) {
            let out: (CloudLibrary, Data)? = await Task.detached(priority: .userInitiated) {
                let d = Self.withPendingEdits(r, od)
                guard let l = try? JSONDecoder().decode(CloudLibrary.self, from: d) else { return nil }
                return (l, d)
            }.value
            if let (l, d) = out { rawLib = d; withAnimation(Self.motion) { cloud = withDevice(l) } }
        }
        withAnimation(Self.motion) { for o in ops { applyLocally(o) } }
    }

    // MARK: iPhone-library albums (owner, Dec 12: "never ever sync imported albums… these should be LOCAL only")

    /// The account's library with this iPhone's own albums laid over it (they replace any copy the account still has).
    func withDevice(_ l: CloudLibrary) -> CloudLibrary {
        if guest { return l }
        let d = LocalLibrary.device.library()
        guard !d.cols.isEmpty || !l.cols.isEmpty else { return l }
        let dc = Set(d.cols.map(\.id)), dt = Set(d.tracks.map(\.id))
        var out = l
        out.cols = l.cols.filter { !dc.contains($0.id) } + d.cols
        out.tracks = l.tracks.filter { !dt.contains($0.id) } + d.tracks
        return out
    }
    /// Whether a change is to one of this iPhone's own albums or their songs.
    private func isDevice(_ op: [String: Any]) -> Bool {
        let d = LocalLibrary.device.raw
        guard !d.isEmpty else { return false }
        let cols = Set(d.cols.compactMap { $0["id"] as? String }), tracks = Set(d.tracks.compactMap { $0["id"] as? String })
        if let c = op["colId"] as? String, cols.contains(c) { return true }
        if let t = op["trackId"] as? String, tracks.contains(t) { return true }
        if let c = (op["col"] as? [String: Any])?["id"] as? String, cols.contains(c) { return true }
        return false
    }
    /// A new album kept on this iPhone only (Import from the music library).
    func newDeviceAlbum(name: String, artists: [String]) -> String {
        let id = Edits.newId()
        let col: [String: Any] = ["id": id, "name": name, "type": "album", "artists": artists, "mine": true, "h1": Int.random(in: 0..<360), "h2": Int.random(in: 0..<360), "created": Int(Date().timeIntervalSince1970 * 1000)]
        LocalLibrary.device.adopt(cols: [col], tracks: [])
        withAnimation(Self.motion) { cloud = withDevice(cloud) }
        return id
    }
    /// Albums imported before they were kept on the phone: moved here (with their covers) and taken off the account.
    private func keepImportsOnPhone(_ raw: Data) async {
        guard let j = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any] else { return }
        let cols = ((j["cols"] as? [[String: Any]]) ?? []).filter { ITunesMarks.isITunes($0["id"] as? String ?? "") }
        guard !cols.isEmpty else { return }
        var ids = Set<String>()
        for c in cols { for k in ["tracks", "cuts", "inst"] { for t in (c[k] as? [String]) ?? [] { ids.insert(t) } } }
        let tracks = ((j["tracks"] as? [[String: Any]]) ?? []).filter { ids.contains($0["id"] as? String ?? "") }
        // the covers come down first: once off the account they are only on this iPhone
        let arts: [String] = cols.flatMap { c -> [String] in
            var a = ((c["covers"] as? [[String: Any]]) ?? []).compactMap { $0["id"] as? String }
            if let x = c["cover"] as? String { a.append(x) }
            return a.map { "art:" + $0 }
        }
        let L = await links(Array(Set(arts)))
        for (k, u) in L where LocalFiles.file(k) == nil {
            guard let (f, r) = try? await URLSession.shared.download(from: u), (r as? HTTPURLResponse)?.statusCode == 200 else { return } // try again next load
            try? LocalFiles.put(key: k, file: f)
        }
        LocalLibrary.device.adopt(cols: cols, tracks: tracks)
        withAnimation(Self.motion) { cloud = withDevice(cloud) }
        // its songs leave Undesignated too, so no loose copy is left on the account (the server keeps no audio of them)
        let gone: [[String: Any]] = cols.compactMap { $0["id"] as? String }.map { ["op": "deleteProject", "colId": $0] }
            + ids.sorted().map { ["op": "undesRemove", "trackId": $0] }
        try? await Edits.send(gone)
    }

    /// A guest's edits: applied to the library on this iPhone and saved there (see Edits.send).
    func applyGuest(_ ops: [[String: Any]]) { cloud = LocalLibrary.shared.apply(ops) }
    func applyGuest(json: Data) { applyGuest(((try? JSONSerialization.jsonObject(with: json)) as? [[String: Any]]) ?? []) }

    /// One disc op on a project (the desktop's webEditApply cases).
    nonisolated static func discOp(_ kind: String, _ op: [String: Any], _ did: String, _ c: inout Col) {
        func ensure(_ first: String?) {
            if (c.discs ?? []).isEmpty { c.discs = [.init(id: first ?? UUID().uuidString.lowercased(), name: "")] }
            var m = c.discOf ?? [:]
            for t in c.tracks where m[t] == nil { m[t] = c.discId(of: t) }
            c.discOf = m
        }
        var D = c.discs ?? []
        switch kind {
        case "addDisc":
            guard !D.contains(where: { $0.id == did }) else { return }
            ensure(op["firstId"] as? String)
            c.discs?.append(.init(id: did, name: op["name"] as? String ?? ""))
        case "moveTrackDisc":
            guard c.hasDiscs, D.contains(where: { $0.id == did }), let t = op["trackId"] as? String, c.tracks.contains(t) else { return }
            ensure(nil); c.discOf?[t] = did
        case "renameDisc":
            if let k = D.firstIndex(where: { $0.id == did }) { c.discs?[k].name = op["name"] as? String ?? "" }
        case "setDiscPlay":
            if let k = D.firstIndex(where: { $0.id == did }) { c.discs?[k].solo = (op["on"] as? Bool) == false ? true : nil }
        case "moveDisc":
            guard D.count > 1, let k = D.firstIndex(where: { $0.id == did }) else { return }
            let j = k + ((op["dir"] as? Int ?? 1) < 0 ? -1 : 1)
            guard j >= 0, j < D.count else { return }
            ensure(nil); D.swapAt(k, j); c.discs = D
        case "removeDisc":
            guard D.count > 1, let k = D.firstIndex(where: { $0.id == did }) else { return }
            ensure(nil)
            let to = D[k == 0 ? 1 : k - 1].id
            var m = c.discOf ?? [:]
            for (t, d) in m where d == did { m[t] = to }
            D.remove(at: k)
            if D.count < 2 { c.discs = nil; c.discOf = nil } else { c.discs = D; c.discOf = m }
        default: break
        }
    }

    private func applyLocally(_ op: [String: Any]) {
        guard let kind = op["op"] as? String else { return }
        var L = cloud
        func ci(_ id: Any?) -> Int? { L.cols.firstIndex { $0.id == id as? String } }
        func ti(_ id: Any?) -> Int? { L.tracks.firstIndex { $0.id == id as? String } }
        switch kind {
        case "renameTrack": if let i = ti(op["trackId"]), let n = op["title"] as? String { L.tracks[i].title = n }
        case "renameProject": if let i = ci(op["colId"]), let n = op["name"] as? String { L.cols[i].name = n }
        case "setTrackMeta":
            if let i = ti(op["trackId"]), let f = op["fields"] as? [String: Any] {
                if let v = f["artist"] as? String { L.tracks[i].artist = v }
                if let v = f["bpm"] as? Double { L.tracks[i].bpm = v }
                if let v = f["key"] as? String { L.tracks[i].key = v }
                if let v = f["status"] as? String { L.tracks[i].status = v }
                if let v = f["lyrics"] as? String { L.tracks[i].lyrics = v }
                if let v = f["features"] as? [String] { L.tracks[i].features = v }
                if let v = f["featHandle"] as? [String: String] { L.tracks[i].featHandle = v }
                if let v = f["featPlace"] as? [String: String] { L.tracks[i].featPlace = v }
                if let v = f["featInTitle"] as? Bool { L.tracks[i].featInTitle = v }
            }
        case "removeTrack": if let i = ci(op["colId"]) { L.cols[i].tracks.removeAll { $0 == op["trackId"] as? String }; L.cols[i].cuts.removeAll { $0 == op["trackId"] as? String }; L.cols[i].inst.removeAll { $0 == op["trackId"] as? String }; L.cols[i].alt.removeAll { $0 == op["trackId"] as? String } }
        case "pinProject": if let i = ci(op["colId"]) { L.cols[i].pinned = op["on"] as? Bool }
        case "archiveProject": if let i = ci(op["colId"]) { L.cols[i].archived = (op["on"] as? Bool) == true ? true : nil }
        case "deleteProject": L.cols.removeAll { $0.id == op["colId"] as? String }
        case "setActiveVersion": if let i = ti(op["trackId"]) { L.tracks[i].ver = op["versionId"] as? String }
        // the folders under the tracklist (owner, Dec 7: moving between them did not show): each move here at once, as the
        // worker applies it (mobile.js moveToCuts, moveFromCuts, moveToInst, moveFromInst, moveToAlt, moveFromAlt)
        case "moveToCuts", "moveToInst", "moveToAlt", "moveFromCuts", "moveFromInst", "moveFromAlt":
            if let i = ci(op["colId"]), let t = op["trackId"] as? String {
                var c = L.cols[i]
                let from: WritableKeyPath<Col, [String]>? = kind == "moveFromCuts" ? \.cuts : kind == "moveFromInst" ? \.inst : kind == "moveFromAlt" ? \.alt : nil
                if let f = from, !c[keyPath: f].contains(t) { break }
                let to: WritableKeyPath<Col, [String]> = kind == "moveToCuts" ? \.cuts : kind == "moveToInst" ? \.inst : kind == "moveToAlt" ? \.alt
                    : (op["to"] as? String == "cuts" ? \.cuts : \.tracks)
                for k in [\Col.tracks, \Col.cuts, \Col.inst, \Col.alt] where k != to { c[keyPath: k].removeAll { $0 == t } }
                if to != \Col.tracks { c.discOf?[t] = nil }
                if !c[keyPath: to].contains(t) { c[keyPath: to].append(t) }
                if to == \Col.tracks, let d = op["disc"] as? String { var m = c.discOf ?? [:]; m[t] = d; c.discOf = m }
                L.cols[i] = c
            }
        case "reorder": if let i = ci(op["colId"]), let o = op["order"] as? [String] { L.cols[i].tracks = o }
        case "setProjectMeta":
            if let i = ci(op["colId"]), let f = op["fields"] as? [String: Any] {
                if let v = f["type"] as? String { L.cols[i].type = v }
                if let v = f["artists"] as? [String] { L.cols[i].artists = v }
                if let v = f["desc"] as? String { L.cols[i].desc = v }
                if let v = f["cutsHidden"] as? Bool { L.cols[i].cutsHidden = v }
                if let v = f["instHidden"] as? Bool { L.cols[i].instHidden = v }
                if let v = f["actShow"] as? Bool { L.cols[i].actShow = v }
            }
        // covers change here at once (they waited for the next load from the server, owner: "saved in realtime")
        case "addCover", "setCover":
            if let i = ci(op["colId"]), let id = op["coverId"] as? String {
                if !L.cols[i].covers.contains(where: { $0.id == id }) { L.cols[i].covers.append(.init(id: id, added: Date().timeIntervalSince1970 * 1000)) }
                if kind == "setCover" { L.cols[i].cover = id }
            }
        case "removeCover":
            if let i = ci(op["colId"]), let id = op["coverId"] as? String {
                L.cols[i].covers.removeAll { $0.id == id }
                if L.cols[i].cover == id { L.cols[i].cover = L.cols[i].covers.last?.id }
            }
        default: break /* the next load brings the rest */
        }
        cloud = L
    }

    /// Adds an audio file to the cloud (upload first, then the edit). Returns the new track id.
    /// A song into a project at once (owner, Dec 9: "it should be instant"): it shows on the tracklist and plays from
    /// this iPhone straight away; its audio goes up behind it, then the change is sent and the project syncs. Returns the
    /// upload, which throws if the audio or the change could not go up (the song then comes off again).
    /// `after`: the upload before it; one at a time, so a batch of big files is never all in memory at once.
    func addSongNow(file: URL, title: String, artist: String, dur: Double, to colId: String, after: Task<Void, Error>? = nil) async -> Task<Void, Error> {
        let id = Edits.newId(), ext = file.pathExtension.lowercased().isEmpty ? "m4a" : file.pathExtension.lowercased()
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let track: [String: Any] = ["id": id, "title": title, "artist": artist, "ext": ext, "dur": dur, "size": size, "added": Int(Date().timeIntervalSince1970 * 1000)]
        let op: [String: Any] = ["op": "addTrack", "track": track, "colId": colId]
        // played from this copy until the cloud has it (not a download: the album never shows as downloaded for it)
        try? LocalFiles.put(key: id, file: file)
        Uploading.add(op)
        await showHere([op])
        let mime = Self.mime(ext)
        return Task { @MainActor in
            _ = try? await after?.value
            do {
                try await API.upload(key: id, file: file, type: mime)
                try await Edits.send([op])
                Uploading.remove(id)
                LocalFiles.remove(id)
            } catch {
                // the song comes off again: it never reached the cloud
                Uploading.remove(id)
                LocalFiles.remove(id)
                await self.showHere([["op": "removeTrack", "colId": colId, "trackId": id]])
                throw error
            }
        }
    }
    func addSong(file: URL, title: String, artist: String, dur: Double, to colId: String?, place: String = "tracks", source: String? = nil, reload: Bool = true) async throws -> String {
        let id = Edits.newId(), ext = file.pathExtension.lowercased().isEmpty ? "m4a" : file.pathExtension.lowercased()
        try await API.upload(key: id, file: file, type: Self.mime(ext))
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let track: [String: Any] = ["id": id, "title": title, "artist": artist, "ext": ext, "dur": dur, "size": size, "added": Int(Date().timeIntervalSince1970 * 1000)]
        var op: [String: Any] = ["op": "addTrack", "track": track]
        if let colId { op["colId"] = colId }
        if place == "inst" { op["inst"] = true }
        if colId == nil { op = ["op": "importTrack", "track": track] }
        try await Edits.send([op])
        if place == "cuts", let colId { try await Edits.send([["op": "moveToCuts", "colId": colId, "trackId": id]]) }
        if reload { await load() }
        return id
    }

    /// A new project (returns its id).
    /// `localAlbum`: a local album (mine), e.g. one brought in from iTunes, instead of a project.
    func newProject(name: String, artists: [String] = [], localAlbum: Bool = false) async throws -> String {
        let id = Edits.newId()
        var col: [String: Any] = ["id": id, "name": name, "type": "album", "artists": artists, "h1": Int.random(in: 0..<360), "h2": Int.random(in: 0..<360), "created": Int(Date().timeIntervalSince1970 * 1000)]
        if localAlbum { col["mine"] = true }
        try await sendOrApply([["op": "newProject", "col": col]]) // offline it shows at once
        return id
    }

    /// Everything the desktop's New project window asks (owner: the same window on the iPhone). Kept as a value so Import
    /// and Convert can set it up first and make the project when the songs arrive.
    struct NewProjectSpec: Equatable {
        static let kinds: [(String, String)] = [("album", "Album"), ("ep", "EP"), ("mixtape", "Mixtape"), ("single", "Single"), ("folder", "Folder")]
        static let metaFields: [(String, String, String)] = [("label", "Record label", "Independent"), ("genre", "Genre", "Hip-Hop/Rap"), ("copyright", "© Copyright", "Artist or label name"),
                                                             ("phono", "℗ Sound recording", "Artist or label name"), ("upc", "UPC / EAN", "12 or 13 digits"), ("cat", "Catalog number", "ABC-001")]
        var name = ""
        var artists: [String] = [""]
        var type = "album"
        var cover: UIImage?
        /// Sync to cloud (false) or Keep on this computer (true): where the songs' files live on the person's computer
        var keepLocal = false
        var date: Date?
        var meta: [String: String] = [:]
        var logo: UIImage?
        var isFolder: Bool { type == "folder" }
        var cleanArtists: [String] { artists.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }
    }

    /// Makes the project (or folder) from a spec: newProject with its type, then its details, cover and logo, one load at
    /// the end. Returns the new id. `fallbackName` names it when the name was left empty (e.g. the song's title).
    func createProject(_ s: NewProjectSpec, fallbackName: String = "Untitled project") async throws -> String {
        let id = Edits.newId(), h = Int.random(in: 0..<360), now = Int(Date().timeIntervalSince1970 * 1000)
        let n = s.name.trimmingCharacters(in: .whitespaces), name = n.isEmpty ? fallbackName : n
        if s.isFolder {
            try await Edits.send([["op": "newFolder", "col": ["id": id, "name": name, "h1": h, "h2": (h + 70) % 360, "created": now, "fold": "project"]]])
            await load(); return id
        }
        try await Edits.send([["op": "newProject", "col": ["id": id, "name": name, "type": s.type, "artists": s.cleanArtists, "h1": h, "h2": (h + 70) % 360, "created": now]]])
        var f: [String: Any] = [:]
        if let d = s.date { let fm = DateFormatter(); fm.calendar = Calendar(identifier: .gregorian); fm.locale = Locale(identifier: "en_US_POSIX"); fm.dateFormat = "yyyy-MM-dd"; f["targetDate"] = fm.string(from: d) }
        let meta = s.meta.mapValues { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.value.isEmpty }
        if !meta.isEmpty { f["meta"] = meta }
        if s.keepLocal && !guest { f["noCloud"] = true }
        var ops: [[String: Any]] = []
        if !f.isEmpty { ops.append(["op": "setProjectMeta", "colId": id, "fields": f]) }
        if let c = s.cover, let jpg = c.jpegData(compressionQuality: 0.9) {
            let cid = Edits.newId(), file = FileManager.default.temporaryDirectory.appendingPathComponent(cid + ".jpg")
            try jpg.write(to: file); defer { try? FileManager.default.removeItem(at: file) }
            try await API.upload(key: "art:" + cid, file: file, type: "image/jpeg")
            ops.append(["op": "setCover", "colId": id, "coverId": cid])
        }
        if let l = s.logo, let png = l.pngData() {
            let lid = Edits.newId(), file = FileManager.default.temporaryDirectory.appendingPathComponent(lid + ".png")
            try png.write(to: file); defer { try? FileManager.default.removeItem(at: file) }
            try await API.upload(key: "logo:" + lid, file: file, type: "image/png")
            ops.append(["op": "setLogo", "colId": id, "logoId": lid])
        }
        if !ops.isEmpty { try await Edits.send(ops) }
        await load(); return id
    }

    /// Songs are projects (the desktop's Make it a project, P4): the song becomes a project of its own, type Single, named
    /// after it, with its project's artists and cover, and leaves the project it was in. `into`: a project folder to put it in.
    @discardableResult
    func songToProject(_ t: Track, from: Col? = nil, into folder: Col? = nil) async throws -> String {
        let homes = cloud.cols.filter { !$0.isFolder && !$0.isLocalAlbum && $0.co == nil && ($0.tracks + $0.cuts + $0.inst).contains(t.id) }
        let src = from ?? (homes.count == 1 ? homes[0] : nil), base = homes.first { $0.cover != nil } ?? src
        let id = Edits.newId(), h = Int.random(in: 0..<360)
        let artists = base.map(\.artists).flatMap { $0.isEmpty ? nil : $0 } ?? (t.artist.isEmpty ? [] : [t.artist])
        var ops: [[String: Any]] = [["op": "newProject", "col": ["id": id, "name": String((t.title.isEmpty ? "Untitled song" : t.title).prefix(200)), "type": "single", "artists": artists, "h1": h, "h2": (h + 70) % 360, "created": Int(Date().timeIntervalSince1970 * 1000)]],
                                    ["op": "addTrack", "colId": id, "track": trackPayload(t)]]
        if let cv = base?.cover { ops.append(["op": "setCover", "colId": id, "coverId": cv]) } // the same picture (art:<id>), as the project shows it
        if let src { ops.append(["op": "removeTrack", "colId": src.id, "trackId": t.id]) }
        if let folder { ops.append(["op": "moveIntoFolder", "colId": id, "folderId": folder.id]) }
        try await sendOrApply(ops); return id
    }

    /// Offline the change shows here at once and waits in the Outbox (apply); online it is sent first, so a change the
    /// server turns down throws.
    func sendOrApply(_ ops: [[String: Any]]) async throws {
        if !guest && !Net.shared.online { await apply(ops); return }
        try await Edits.send(ops)
        await load()
    }

    /// Songs on no project's tracklist (the desktop's Undesignated): drawer songs and Library-only imports.
    var undesignated: [Track] {
        let listed = Set(cloud.cols.filter { !$0.isFolder }.flatMap(\.tracks))
        return cloud.tracks.filter { !listed.contains($0.id) }.sorted { $0.added > $1.added }
    }

    /// Publish (owner): the project becomes a local album, the desktop's Publish without the Store. The songs, with all
    /// their versions, stay the same songs.
    /// PLACEHOLDER: needs the worker ops publishProject / unpublishAlbum (asked of Cosmo); until they are deployed the
    /// server refuses them and this says so.
    func publish(_ c: Col) async throws {
        do { try await Edits.send([["op": "publishProject", "colId": c.id]]) }
        catch let e as API.Failure where e.status == 400 { throw API.Failure(message: "Publishing from the phone needs a Compass server update that isn't out yet.", status: 400) }
        await load()
    }

    /// Convert to project (owner): a quick album becomes a project again, the same songs and cover, nothing deleted (the
    /// desktop's "back to projects"). Then it can be edited any way, 3D cover included.
    /// PLACEHOLDER before 1.0: needs a worker op albumToProject (asked of Cosmo); until then the server refuses it.
    func albumToProject(_ c: Col) async throws {
        do { try await Edits.send([["op": "albumToProject", "colId": c.id]]) }
        catch let e as API.Failure where e.status == 400 { throw API.Failure(message: "Converting to a project from the phone needs a Compass server update that isn't out yet.", status: 400) }
        await load()
    }

    /// Unpublish (owner): the album goes to Archived as it is, and a copy comes back to Projects for editing, with every
    /// version its songs had in the project.
    func unpublish(_ c: Col) async throws -> String {
        let id = Edits.newId()
        do { try await Edits.send([["op": "unpublishAlbum", "colId": c.id, "newId": id]]) }
        catch let e as API.Failure where e.status == 400 { throw API.Failure(message: "Unpublishing from the phone needs a Compass server update that isn't out yet.", status: 400) }
        await load(); return id
    }

    /// Delete a song everywhere (owner, Dec 8): out of every project and Undesignated, to Recently deleted on the
    /// computer. Sent as trashTrack; until the Compass server takes it, it says so and nothing changes.
    /// The Compass server does not take trashTrack yet ("Unknown change"): then the song is taken out of every project
    /// and Undesignated with changes it does take; on the computer it stays in Songs until the server learns trashTrack.
    func trash(_ t: Track) async throws {
        var ops: [[String: Any]] = cloud.cols.filter { $0.tracks.contains(t.id) || $0.cuts.contains(t.id) || $0.inst.contains(t.id) || $0.alt.contains(t.id) }
            .map { ["op": "removeTrack", "colId": $0.id, "trackId": t.id] }
        ops.append(["op": "undesRemove", "trackId": t.id])
        // offline a queued trashTrack would be turned down later and the song would come back: the changes the server takes go instead
        if !guest && !Net.shared.online { await apply(ops); return }
        do { try await Edits.send([["op": "trashTrack", "trackId": t.id]]) }
        catch { try await Edits.send(ops) }
        await load()
    }

    /// A new version of a song from the editor or Replace audio (never overwrites; it becomes the one that plays).
    func addVersion(of t: Track, file: URL, name: String, dur: Double) async throws {
        let vid = Edits.newId(), ext = file.pathExtension.lowercased()
        try await API.upload(key: vid, file: file, type: Self.mime(ext))
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        try await Edits.send([["op": "addVersion", "trackId": t.id, "version": ["id": vid, "name": name, "ext": ext, "dur": dur, "size": size, "added": Int(Date().timeIntervalSince1970 * 1000)]],
                              ["op": "setActiveVersion", "trackId": t.id, "versionId": vid]])
        await load()
    }

    /// Duplicate a song (the web's songDup): the file that plays is uploaded again as a new song, "<title> (copy)", with
    /// its key, BPM, status and lyrics. In the same project the copy sits right after the song, on the same disc.
    func duplicate(_ t: Track, from c: Col?, to target: Col) async throws {
        let dst = FileManager.default.temporaryDirectory.appendingPathComponent(Edits.newId() + "." + t.ext)
        if let f = LocalFiles.file(t.fileKey) { try FileManager.default.copyItem(at: f, to: dst) }
        else {
            guard let u = await links([t.fileKey])[t.fileKey] else { throw API.Failure(message: "This song has not been uploaded to the cloud.", status: 404) }
            let (tmp, _) = try await URLSession.shared.download(from: u)
            try FileManager.default.moveItem(at: tmp, to: dst)
        }
        defer { try? FileManager.default.removeItem(at: dst) }
        let nid = Edits.newId(), v = t.versions.first(where: { $0.id == t.fileKey })
        let ext = v?.ext ?? t.ext, size = (try? FileManager.default.attributesOfItem(atPath: dst.path)[.size] as? Int) ?? 0
        try await API.upload(key: nid, file: dst, type: Self.mime(ext))
        var tr = trackPayload(t); tr["id"] = nid; tr["title"] = t.title + " (copy)"; tr["ext"] = ext; tr["dur"] = v?.dur ?? t.dur; tr["size"] = size
        tr["added"] = Int(Date().timeIntervalSince1970 * 1000)
        var ops: [[String: Any]] = [["op": "addTrack", "colId": target.id, "track": tr]]
        var f: [String: Any] = [:]
        if let x = t.key, !x.isEmpty { f["key"] = x }; if let x = t.bpm, x > 0 { f["bpm"] = x }
        if let x = t.status { f["status"] = x }; if let x = t.lyrics, !x.isEmpty { f["lyrics"] = x }
        if !f.isEmpty { ops.append(["op": "setTrackMeta", "trackId": nid, "fields": f]) }
        if let c, c.id == target.id {
            var o = c.tracks.filter { $0 != nid }
            if let at = o.firstIndex(of: t.id) { o.insert(nid, at: at + 1); ops.append(["op": "reorder", "colId": c.id, "order": o]) }
            if c.hasDiscs, let d = c.discId(of: t.id) { ops.append(["op": "moveTrackDisc", "colId": c.id, "trackId": nid, "discId": d]) }
        }
        await apply(ops)
        await load()
    }

    static func mime(_ ext: String) -> String {
        switch ext { case "mp3": "audio/mpeg"; case "wav": "audio/wav"; case "m4a", "aac", "mp4": "audio/mp4"; case "flac": "audio/flac"; case "ogg", "opus": "audio/ogg"; case "aif", "aiff": "audio/aiff"; case "webm": "audio/webm"; default: "application/octet-stream" }
    }
}

/// The last library and owned albums the server sent, kept on this iPhone per account so the Library opens at once.
enum LibraryDiskCache {
    private static func url(_ uid: String, _ part: String) -> URL {
        let d = KeptDir.url("library")
        let safe = uid.unicodeScalars.map { CharacterSet.alphanumerics.contains($0) ? String($0) : "_" }.joined()
        return d.appendingPathComponent(safe + "-" + part + ".json")
    }
    static func read(_ uid: String) async -> (CloudLibrary, Library.TokensReply)? {
        let a = url(uid, "library"), b = url(uid, "tokens")
        return await Task.detached(priority: .userInitiated) {
            guard let ld = try? Data(contentsOf: a), let td = try? Data(contentsOf: b),
                  let l = try? JSONDecoder().decode(CloudLibrary.self, from: ld), let t = try? JSONDecoder().decode(Library.TokensReply.self, from: td) else { return nil }
            return (l, t)
        }.value
    }
    /// The kept library as the server sent it (with the changes made since), for changes made offline.
    static func raw(_ uid: String) async -> Data? { let a = url(uid, "library"); return await Task.detached(priority: .userInitiated) { try? Data(contentsOf: a) }.value }
    static func write(_ uid: String, library: Data, tokens: Data) {
        let a = url(uid, "library"), b = url(uid, "tokens")
        Task.detached(priority: .utility) { try? library.write(to: a, options: .atomic); try? tokens.write(to: b, options: .atomic) }
    }
    static func writeLibrary(_ uid: String, library: Data) {
        let a = url(uid, "library")
        Task.detached(priority: .utility) { try? library.write(to: a, options: .atomic) }
    }
}

/// Folders kept on this iPhone that iOS never clears (Application Support, not Caches): the covers, the CDs and vinyls,
/// and the last library, so a project that plays offline also shows offline (owner, Dec 8: "save covers, CDs and vinyls
/// to the phone storage so they don't have to load from the server"). Not backed up to iCloud: the cloud has them.
/// What an older build kept in Caches moves over once.
enum KeptDir {
    static func url(_ name: String) -> URL {
        let fm = FileManager.default
        var d = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(name, isDirectory: true)
        if !fm.fileExists(atPath: d.path) {
            try? fm.createDirectory(at: d.deletingLastPathComponent(), withIntermediateDirectories: true)
            let old = fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent(name, isDirectory: true)
            if (try? fm.moveItem(at: old, to: d)) == nil { try? fm.createDirectory(at: d, withIntermediateDirectories: true) }
            var v = URLResourceValues(); v.isExcludedFromBackup = true; try? d.setResourceValues(v)
        }
        return d
    }
}
