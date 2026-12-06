import Foundation
import CryptoKit

/// Moving a guest's music into the Compass account (owner): when someone who used the app without an account signs in,
/// and there is music on this iPhone (LocalLibrary), the app asks "Move your music to your account?" (MoveMusicSheet).
/// Not now leaves it as it is; Settings › Account › "Move music on this iPhone to your account" asks again.
///
/// The server work is all in `run(plan:progress:)` (the worker's rules, confirmed by its owner):
///  - The plan: GET /v1/cloud `tier` (free, listener, artist, producer, collective, label). Not `enforced`.
///  - Covers go up for everyone (PUT /v1/cloud/file/art:<id>, API.upload).
///  - Audio goes up on any tier but free. On free it stays on this iPhone: its keys are kept in `phoneOnly`, the songs are
///    labelled "On this iPhone", and Library.links plays them from here. (The server has no device field.)
///  - The list: when the account has none yet, or the web keeps it (by: "web"), the whole list is built here and saved
///    once (PUT /v1/cloud/library, by: "web"), as mobile.js edToLib does. Otherwise the changes go to the edit log for the
///    computer (POST /v1/cloud/edits, at most 100 at a time). Each change has an id made from the local ids, so running
///    the move again never adds anything twice. A full log (2000 changes or 2 MB) stops the move until the computer syncs.
@MainActor final class LocalMigration: ObservableObject {
    static let shared = LocalMigration()
    enum Plan { case paid, free }

    /// The prompt is showing (after sign-in from guest mode).
    @Published var offer = false
    @Published private(set) var busy: String?
    @Published private(set) var message: String?
    @Published private(set) var done = false

    /// There is music on this iPhone that is not in the account.
    var hasLocalMusic: Bool { !LocalLibrary.shared.isEmpty }

    /// After sign-in from guest mode: ask, when there is something to move.
    func offerIfNeeded() {
        guard hasLocalMusic else { return }
        reset(); offer = true
    }
    /// A fresh prompt (no message from the last try), unless a move is running.
    func reset() { if busy == nil { message = nil; done = false } }

    /// The account's plan: free moves no audio; every other tier uploads it.
    static func currentPlan() async throws -> Plan {
        let j = try await API.json("/v1/cloud")
        return ((j["tier"] as? String) ?? "free") == "free" ? .free : .paid
    }

    /// Move: the whole library on this iPhone into the account.
    func move() {
        guard busy == nil, Auth.shared.user != nil, hasLocalMusic else { return }
        message = nil; done = false; busy = "Getting ready…"
        Task {
            do {
                let plan = try await Self.currentPlan()
                try await Self.run(plan: plan) { [weak self] s in self?.busy = s }
                busy = nil; done = true
                message = plan == .paid ? "Your music is now in your Compass account."
                    : "Your projects and albums are now in your Compass account. On the free plan the audio stays on this iPhone, marked \u{201C}On this iPhone\u{201D}."
            } catch let e as API.Failure where e.status == 409 {
                busy = nil
                message = "Open Compass Music Player on your computer to finish moving."
            } catch {
                busy = nil
                message = "The move did not finish. " + error.localizedDescription + " Your music is still on this iPhone; you can try again."
            }
            await Library.shared.load()
        }
    }

    // MARK: songs kept on this iPhone

    private static let phoneOnlyKey = "migration.phoneOnly"
    /// File keys of songs in the account whose audio is only on this iPhone (moved on the free plan).
    private static var phoneOnlyCache: Set<String>?
    static var phoneOnly: Set<String> {
        if let c = phoneOnlyCache { return c }
        let c = Set(UserDefaults.standard.stringArray(forKey: phoneOnlyKey) ?? []); phoneOnlyCache = c; return c
    }
    static func isOnThisPhone(_ key: String) -> Bool { phoneOnly.contains(key) }
    private static func keepOnPhone(_ keys: [String]) {
        let all = phoneOnly.union(keys)
        phoneOnlyCache = all
        UserDefaults.standard.set(Array(all).sorted(), forKey: phoneOnlyKey)
    }

    // MARK: the server work

    static func run(plan: Plan, progress: @escaping (String) -> Void) async throws {
        let src = LocalLibrary.shared.raw
        guard !src.isEmpty else { return }

        // 1. Files: covers for everyone, audio on a paid plan. What is already up (an earlier try) is not sent again.
        let covers = Array(Set(src.cols.compactMap { $0["cover"] as? String }.map { "art:" + $0 })).sorted()
        let audio = src.tracks.flatMap(RawLibrary.fileKeys).filter { LocalFiles.file($0) != nil }
        let send = covers.filter { LocalFiles.file($0) != nil } + (plan == .paid ? audio : [])
        let have = try await uploaded(send)
        let todo = send.filter { !have.contains($0) }
        for (i, k) in todo.enumerated() {
            guard let f = LocalFiles.file(k) else { continue }
            progress(k.hasPrefix("art:") ? "Uploading covers (\(i + 1) of \(todo.count))…" : "Uploading songs (\(i + 1) of \(todo.count))…")
            try await API.upload(key: k, file: f, type: k.hasPrefix("art:") ? imageType(f) : Library.mime(f.pathExtension.lowercased()))
        }

        // 2. The list.
        progress("Adding your projects and albums…")
        let ops = changes(src)
        let lib = try await API.json("/v1/cloud/library")
        if (lib["empty"] as? Bool) == true || (lib["by"] as? String) == "web" {
            var L = RawLibrary(cols: (lib["cols"] as? [[String: Any]]) ?? [], tracks: (lib["tracks"] as? [[String: Any]]) ?? [])
            for o in ops { L.apply(o) }
            var out = lib
            out.removeValue(forKey: "empty")
            out["cols"] = L.cols; out["tracks"] = L.tracks
            out["app"] = "Compass"; out["v"] = 2; out["by"] = "web"; out["at"] = Int(now)
            _ = try await API.raw("/v1/cloud/library", method: "PUT", body: out)
        } else {
            for start in stride(from: 0, to: ops.count, by: 100) {
                progress("Adding your projects and albums (\(min(start + 100, ops.count)) of \(ops.count))…")
                _ = try await API.json("/v1/cloud/edits", body: ["ops": Array(ops[start..<min(start + 100, ops.count)])])
            }
        }

        // 3. This iPhone: on a paid plan everything is in the account now; on free the audio stays here.
        // PLACEHOLDER before 1.0: the "On this iPhone" list (phoneOnly) is kept on this phone only, because the server has
        // no device field (unknown song fields are dropped). Other devices and a reinstalled app see these songs with no
        // audio. Needs a field the server keeps (asked of Cosmo), then an upload path for when the plan changes.
        if plan == .free { keepOnPhone(audio) }
        LocalLibrary.shared.clear(files: plan == .paid)
    }

    /// Which of these files are already in the account (POST /v1/cloud/have).
    private static func uploaded(_ keys: [String]) async throws -> Set<String> {
        var out = Set<String>()
        for start in stride(from: 0, to: keys.count, by: 1000) {
            let j = try await API.json("/v1/cloud/have", body: ["keys": Array(keys[start..<min(start + 1000, keys.count)])])
            out.formUnion((j["have"] as? [String]) ?? [])
        }
        return out
    }

    /// Every change that adds the local list to the account, in order: projects and albums (with their details, cover and
    /// songs), songs in no project, then folders.
    private static func changes(_ src: RawLibrary) -> [[String: Any]] {
        let byId = Dictionary(src.tracks.compactMap { t in (t["id"] as? String).map { ($0, t) } }, uniquingKeysWith: { a, _ in a })
        let projects = src.cols.filter { !RawLibrary.isFolder($0) }, folders = src.cols.filter { RawLibrary.isFolder($0) }
        let placed = Set(src.cols.flatMap(RawLibrary.songIds))
        var ops: [[String: Any]] = []
        func add(_ kind: String, _ a: String, _ b: String?, _ o: [String: Any]) {
            var o = o; o["id"] = opId(kind, a, b); ops.append(o)
        }

        for c in projects {
            guard let cid = c["id"] as? String else { continue }
            var col: [String: Any] = ["id": cid, "name": c["name"] as? String ?? "Untitled project", "type": c["type"] as? String ?? "album",
                                      "artists": c["artists"] as? [String] ?? [], "h1": (c["h1"] as? Int) ?? 0, "h2": (c["h2"] as? Int) ?? 0,
                                      "created": (c["created"] as? Double) ?? now]
            if (c["mine"] as? Bool) == true { col["mine"] = true }
            add("np", cid, nil, ["op": "newProject", "col": col])
            var fields: [String: Any] = [:]
            if let d = c["targetDate"] as? String { fields["targetDate"] = d }
            if let d = c["desc"] as? String, !d.isEmpty { fields["desc"] = d }
            if let m = c["meta"] as? [String: Any], !m.isEmpty { fields["meta"] = m }
            if !fields.isEmpty { add("pm", cid, nil, ["op": "setProjectMeta", "colId": cid, "fields": fields]) }
            if (c["pinned"] as? Bool) == true { add("pp", cid, nil, ["op": "pinProject", "colId": cid, "on": true]) }
            if let cover = c["cover"] as? String { add("sc", cid, cover, ["op": "setCover", "colId": cid, "coverId": cover]) }
            for place in ["tracks", "cuts", "inst"] {
                for tid in (c[place] as? [String]) ?? [] {
                    guard let t = byId[tid] else { continue }
                    var o: [String: Any] = ["op": "addTrack", "colId": cid, "track": trackFields(t)]
                    if place == "inst" { o["inst"] = true }
                    add("at", tid, cid, o)
                    if place == "cuts" { add("mc", tid, cid, ["op": "moveToCuts", "colId": cid, "trackId": tid]) }
                    songDetails(t, add)
                }
            }
            let order = (c["tracks"] as? [String]) ?? []
            if order.count > 1 { add("ro", cid, nil, ["op": "reorder", "colId": cid, "order": order]) }
        }
        for (tid, t) in byId.sorted(by: { $0.key < $1.key }) where !placed.contains(tid) {
            add("it", tid, nil, ["op": "importTrack", "track": trackFields(t)])
            songDetails(t, add)
        }
        for f in folders {
            guard let fid = f["id"] as? String else { continue }
            add("nf", fid, nil, ["op": "newFolder", "col": ["id": fid, "name": f["name"] as? String ?? "New folder", "h1": (f["h1"] as? Int) ?? 0,
                                                            "h2": (f["h2"] as? Int) ?? 0, "created": (f["created"] as? Double) ?? now]])
            for kid in (f["kids"] as? [String]) ?? [] { add("mf", kid, fid, ["op": "moveIntoFolder", "colId": kid, "folderId": fid]) }
        }
        return ops
    }

    /// The fields the server keeps on a new song.
    private static func trackFields(_ t: [String: Any]) -> [String: Any] {
        ["id": t["id"] as? String ?? "", "title": t["title"] as? String ?? "Untitled", "artist": t["artist"] as? String ?? "", "ext": t["ext"] as? String ?? "m4a",
         "dur": (t["dur"] as? Double) ?? 0, "size": (t["size"] as? Double) ?? 0, "added": (t["added"] as? Double) ?? now]
    }

    /// A song's versions, the one that plays, and its details (status, tempo, key, lyrics, credits).
    private static func songDetails(_ t: [String: Any], _ add: (String, String, String?, [String: Any]) -> Void) {
        guard let id = t["id"] as? String else { return }
        for v in (t["versions"] as? [[String: Any]]) ?? [] {
            guard let vid = v["id"] as? String else { continue }
            add("av", vid, nil, ["op": "addVersion", "trackId": id, "version": ["id": vid, "name": v["name"] as? String ?? "Version", "ext": v["ext"] as? String ?? "wav",
                                                                                 "dur": (v["dur"] as? Double) ?? 0, "size": (v["size"] as? Double) ?? 0, "added": (v["added"] as? Double) ?? now]])
        }
        if let ver = t["ver"] as? String { add("sv", id, nil, ["op": "setActiveVersion", "trackId": id, "versionId": ver]) }
        var f: [String: Any] = [:]
        if let s = t["status"] as? String { f["status"] = s }
        if let b = t["bpm"] as? Double, b > 0 { f["bpm"] = b }
        if let k = t["key"] as? String, !k.isEmpty { f["key"] = k }
        if let l = t["lyrics"] as? String, !l.isEmpty { f["lyrics"] = l }
        if let m = t["meta"] as? [String: Any], !m.isEmpty { f["meta"] = m }
        if !f.isEmpty { add("tm", id, nil, ["op": "setTrackMeta", "trackId": id, "fields": f]) }
    }

    /// A change's id: the same for the same change every time (4 to 40 of A-Z a-z 0-9 _ -), so a second try counts once.
    static func opId(_ kind: String, _ a: String, _ b: String?) -> String {
        let plain = "mv" + kind + "_" + a + (b.map { "_" + $0 } ?? "")
        if plain.count <= 40, plain.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") }) { return plain }
        let h = SHA256.hash(data: Data(plain.utf8)).map { String(format: "%02x", $0) }.joined()
        return "mv" + kind + "_" + String(h.prefix(35))
    }

    // MARK: helpers

    private static var now: Double { Date().timeIntervalSince1970 * 1000 }
    private static func imageType(_ f: URL) -> String {
        switch f.pathExtension.lowercased() { case "png": "image/png"; case "webp": "image/webp"; case "heic": "image/heic"; default: "image/jpeg" }
    }
}
