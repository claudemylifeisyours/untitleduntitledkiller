import Foundation

/// Use without an account (owner: "allow for use without an account, with just basic management and no cloud features at
/// all"). A guest's library lives on this iPhone only:
///  - the list: the same shape as the cloud library (cols and tracks), as JSON in Application Support/local-library.json;
///  - the files: audio and covers in Application Support/local/, each named after its cloud key (a song's id or version
///    id; a cover art:<id> is art_<id>.jpg).
/// Edits are the same operations the phone sends to the server (Edits.send), applied here instead, with the web app's
/// rules (mobile.js edApply). Both are kept in the iPhone's backup: for a guest they are the only copy.
enum LocalFiles {
    static let dir: URL = {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("local", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    /// The file name (without extension) for a cloud key.
    static func name(_ key: String) -> String { key.replacingOccurrences(of: ":", with: "_").replacingOccurrences(of: "/", with: "_") }

    /// Which files are here, by name (read from the folder once, then kept up to date).
    private final class Index: @unchecked Sendable {
        let lock = NSLock()
        var map: [String: URL]?
    }
    private static let index = Index()

    private static func withMap<T>(_ body: (inout [String: URL]) -> T) -> T {
        index.lock.lock(); defer { index.lock.unlock() }
        if index.map == nil {
            var m: [String: URL] = [:]
            for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] { m[f.deletingPathExtension().lastPathComponent] = f }
            index.map = m
        }
        var m = index.map ?? [:]
        let out = body(&m)
        index.map = m
        return out
    }

    /// The file for a key, when it is on this iPhone.
    static func file(_ key: String) -> URL? { withMap { $0[name(key)] } }

    /// Copies a file in under a key (replacing what was there).
    static func put(key: String, file: URL) throws {
        remove(key)
        var ext = file.pathExtension.lowercased()
        if ext.isEmpty { ext = key.hasPrefix("art:") ? "jpg" : "m4a" }
        let dst = dir.appendingPathComponent(name(key) + "." + ext)
        try? FileManager.default.removeItem(at: dst)
        try FileManager.default.copyItem(at: file, to: dst)
        withMap { $0[name(key)] = dst }
    }

    static func remove(_ key: String) {
        guard let f = withMap({ $0.removeValue(forKey: name(key)) }) else { return }
        try? FileManager.default.removeItem(at: f)
    }

    /// Everything in the folder goes (after the music has moved to the account).
    static func removeAll() {
        withMap { m in
            for f in m.values { try? FileManager.default.removeItem(at: f) }
            m = [:]
        }
    }
}

/// A library list as plain JSON objects (cols and tracks), and the edit operations applied to it with the web app's rules
/// (mobile.js edApply and fApply). Used for a guest's list on this iPhone (LocalLibrary), and for the account's list when
/// moving that music into an account that has no computer list yet (LocalMigration).
struct RawLibrary {
    var cols: [[String: Any]] = []
    var tracks: [[String: Any]] = []

    var isEmpty: Bool { cols.isEmpty && tracks.isEmpty }

    /// The list, in the cloud library's shape.
    func decoded() -> CloudLibrary {
        guard let d = try? JSONSerialization.data(withJSONObject: ["cols": cols, "tracks": tracks]),
              let L = try? JSONDecoder().decode(CloudLibrary.self, from: d) else { return CloudLibrary() }
        return L
    }

    func ci(_ id: Any?) -> Int? { guard let s = id as? String else { return nil }; return cols.firstIndex { $0["id"] as? String == s } }
    func ti(_ id: Any?) -> Int? { guard let s = id as? String else { return nil }; return tracks.firstIndex { $0["id"] as? String == s } }
    static func isFolder(_ c: [String: Any]) -> Bool { c["type"] as? String == "folder" || c["kind"] as? String == "folder" }
    /// A project's songs: its tracklist, Undesignated and Instrumentals.
    static func songIds(_ c: [String: Any]) -> [String] { ["tracks", "cuts", "inst"].flatMap { (c[$0] as? [String]) ?? [] } }
    /// Every file key of a song: the original and each version.
    static func fileKeys(_ t: [String: Any]) -> [String] {
        ((t["id"] as? String).map { [$0] } ?? []) + ((t["versions"] as? [[String: Any]]) ?? []).compactMap { $0["id"] as? String }
    }

    private func list(_ c: Int, _ k: String) -> [String] { (cols[c][k] as? [String]) ?? [] }
    private mutating func setList(_ c: Int, _ k: String, _ v: [String]) { cols[c][k] = v }
    private mutating func drop(_ c: Int, _ id: String, from keys: [String]) { for k in keys { setList(c, k, list(c, k).filter { $0 != id }) } }
    /// Takes a digital album (o:<release>) out of every folder.
    private mutating func dropOwned(_ k: String) {
        for i in cols.indices where Self.isFolder(cols[i]) { setList(i, "kids", list(i, "kids").filter { $0 != k }) }
    }
    private mutating func unparent(_ c: Int) {
        guard let cid = cols[c]["id"] as? String else { return }
        for i in cols.indices where Self.isFolder(cols[i]) { setList(i, "kids", list(i, "kids").filter { $0 != cid }) }
        cols[c].removeValue(forKey: "parent")
    }

    /// A song's disc (discOf), as the web sets it: only a disc the project has, when it has more than one.
    private mutating func putDisc(_ c: Int, _ id: String, _ d: Any?) {
        guard let d = d as? String, let D = cols[c]["discs"] as? [[String: Any]], D.count > 1, D.contains(where: { $0["id"] as? String == d }) else { return }
        var m = (cols[c]["discOf"] as? [String: Any]) ?? [:]
        m[id] = d; cols[c]["discOf"] = m
    }
    private mutating func dropDisc(_ c: Int, _ id: String) {
        guard var m = cols[c]["discOf"] as? [String: Any] else { return }
        m.removeValue(forKey: id); cols[c]["discOf"] = m
    }

    /// A new song in the list (the server's defaults: Demo, no versions).
    private mutating func addTrackDict(_ t: [String: Any]) {
        guard let id = t["id"] as? String, ti(id) == nil else { return }
        var x = t
        if x["status"] == nil { x["status"] = "demo" }
        if x["versions"] == nil { x["versions"] = [[String: Any]]() }
        tracks.append(x)
    }

    /// Songs that were in a removed project and are now in none leave the list. Returns their file keys.
    mutating func dropOrphans(_ candidates: Set<String>) -> [String] {
        let used = Set(cols.flatMap { Self.songIds($0) })
        var gone: [String] = []
        for id in candidates where !used.contains(id) {
            if let t = tracks.first(where: { $0["id"] as? String == id }) { gone += Self.fileKeys(t) }
            tracks.removeAll { $0["id"] as? String == id }
        }
        return gone
    }
    /// The cover's file key when no project uses that cover any more.
    private func unusedCover(_ cover: String?) -> [String] {
        guard let cover, !cols.contains(where: { $0["cover"] as? String == cover }) else { return [] }
        return ["art:" + cover]
    }

    /// Applies one operation. Returns the file keys nothing uses any more (the caller removes the files).
    @discardableResult
    mutating func apply(_ o: [String: Any]) -> [String] {
        guard let op = o["op"] as? String else { return [] }
        let c = ci(o["colId"]), t = ti(o["trackId"]), tid = o["trackId"] as? String
        switch op {
        case "newProject":
            guard var col = o["col"] as? [String: Any], ci(col["id"]) == nil else { return [] }
            col["tracks"] = [String](); col["cuts"] = [String](); col["inst"] = [String](); col["covers"] = [[String: Any]]()
            col["inCloud"] = true; col["vis"] = "private"
            cols.append(col)
        case "newFolder":
            guard var col = o["col"] as? [String: Any], ci(col["id"]) == nil else { return [] }
            col["type"] = "folder"; col["kids"] = [String](); col["tracks"] = [String](); col["covers"] = [[String: Any]]()
            col["artists"] = [String](); col["mine"] = false; col["vis"] = "private"
            cols.append(col)
            // made by dropping one project on another: both go in (the server's form)
            if let from = o["from"] as? [String], let f = ci(col["id"]) {
                // album folders: a digital album (o:<release>) is no col; it is kept in kids only, in one folder at a time
                for k in from where k.hasPrefix("o:") { dropOwned(k); setList(f, "kids", list(f, "kids") + [k]) }
                for k in from where !k.hasPrefix("o:") { if let c = ci(k), !Self.isFolder(cols[c]) { unparent(c); setList(f, "kids", list(f, "kids").filter { $0 != k } + [k]); cols[c]["parent"] = col["id"] } }
            }
        case "moveIntoFolder":
            if let k = o["colId"] as? String, k.hasPrefix("o:") {
                guard let f = ci(o["folderId"]), Self.isFolder(cols[f]), !list(f, "kids").contains(k) else { return [] }
                dropOwned(k); setList(f, "kids", list(f, "kids") + [k]); return []
            }
            guard let c, let f = ci(o["folderId"]), f != c, Self.isFolder(cols[f]), let colId = cols[c]["id"] as? String else { return [] }
            unparent(c)
            setList(f, "kids", list(f, "kids").filter { $0 != colId } + [colId])
            cols[c]["parent"] = cols[f]["id"]
        case "moveOutOfFolder":
            if let k = o["colId"] as? String, k.hasPrefix("o:") { dropOwned(k) }
            if let c { unparent(c) }
        case "disbandFolder":
            guard let f = ci(o["folderId"]), Self.isFolder(cols[f]) else { return [] }
            let kids = Set(list(f, "kids")), fid = cols[f]["id"] as? String ?? ""
            for i in cols.indices where kids.contains(cols[i]["id"] as? String ?? "") || cols[i]["parent"] as? String == fid { cols[i].removeValue(forKey: "parent") }
            cols.remove(at: f)
        case "renameProject": if let c, let n = o["name"] as? String { cols[c]["name"] = n }
        case "renameFolder": if let f = ci(o["folderId"]), let n = o["name"] as? String { cols[f]["name"] = n }
        case "pinProject": if let c { cols[c]["pinned"] = (o["on"] as? Bool) == true }
        case "archiveProject": if let c { if (o["on"] as? Bool) == true { unparent(c); cols[c]["archived"] = true } else { cols[c].removeValue(forKey: "archived") } }
        case "deleteProject":
            guard let c else { return [] }
            let gone = cols.remove(at: c), gid = gone["id"] as? String ?? ""
            for i in cols.indices where Self.isFolder(cols[i]) { setList(i, "kids", list(i, "kids").filter { $0 != gid }) }
            if Self.isFolder(gone) { for i in cols.indices where cols[i]["parent"] as? String == gid { cols[i].removeValue(forKey: "parent") } }
            return dropOrphans(Set(Self.songIds(gone))) + unusedCover(gone["cover"] as? String)
        // discs, as the desktop applies them (webEditApply): songs keep one order in tracks, each belongs to a disc
        case "addDisc", "moveTrackDisc", "renameDisc", "moveDisc", "removeDisc", "setDiscPlay":
            guard let c, let did = o["discId"] as? String, let kind = o["op"] as? String,
                  let d = try? JSONSerialization.data(withJSONObject: cols[c]), var col = try? JSONDecoder().decode(Col.self, from: d) else { return [] }
            Library.discOp(kind, o, did, &col)
            if let D = col.discs, !D.isEmpty {
                cols[c]["discs"] = D.map { x -> [String: Any] in
                    var m: [String: Any] = ["id": x.id, "name": x.name ?? ""]
                    if x.solo == true { m["solo"] = true }
                    if x.video == true { m["video"] = true }
                    return m
                }
                cols[c]["discOf"] = col.discOf ?? [:]
            } else { cols[c].removeValue(forKey: "discs"); cols[c].removeValue(forKey: "discOf") }
        case "setProjectMeta":
            guard let c, let f = o["fields"] as? [String: Any] else { return [] }
            for k in ["cutsHidden", "instHidden", "actShow"] { if let v = f[k] as? Bool { cols[c][k] = v } }
            if let v = f["artists"] as? [String] { cols[c]["artists"] = v }
            if let v = f["type"] as? String { cols[c]["type"] = v }
            if f.keys.contains("targetDate") { if let d = f["targetDate"] as? String { cols[c]["targetDate"] = d } else { cols[c].removeValue(forKey: "targetDate") } }
            if let v = f["desc"] as? String { cols[c]["desc"] = v }
            if let m = f["meta"] as? [String: Any] {
                var cur = (cols[c]["meta"] as? [String: Any]) ?? [:]
                for (k, v) in m { if let s = v as? String { cur[k] = s } }
                cols[c]["meta"] = cur
            }
        case "setCover", "addCover":
            guard let c, let id = o["coverId"] as? String else { return [] }
            var covers = (cols[c]["covers"] as? [[String: Any]]) ?? []
            if !covers.contains(where: { $0["id"] as? String == id }) { covers.append(["id": id, "added": (o["at"] as? Double) ?? Date().timeIntervalSince1970 * 1000]) }
            cols[c]["covers"] = covers
            if op == "setCover" { cols[c]["cover"] = id }
        case "removeCover":
            // as the web app: the cover leaves the list; when it was the main one, the newest left takes its place
            guard let c, let id = o["coverId"] as? String else { return [] }
            let covers = ((cols[c]["covers"] as? [[String: Any]]) ?? []).filter { $0["id"] as? String != id }
            cols[c]["covers"] = covers
            if cols[c]["cover"] as? String == id {
                if let last = covers.last?["id"] as? String { cols[c]["cover"] = last } else { cols[c].removeValue(forKey: "cover") }
            }
            return unusedCover(id)
        case "albumToProject":
            // a quick album becomes a project: the same songs and cover (the desktop's "back to projects")
            if let c { cols[c].removeValue(forKey: "mine") }
        case "addTrack", "importTrack":
            guard let tr = o["track"] as? [String: Any], let id = tr["id"] as? String else { return [] }
            addTrackDict(tr)
            guard let c else { return [] }
            if op == "addTrack", (o["inst"] as? Bool) == true {
                if !list(c, "tracks").contains(id) { drop(c, id, from: ["cuts", "inst"]); setList(c, "inst", list(c, "inst") + [id]) }
            } else if op == "importTrack", (o["cuts"] as? Bool) == true {
                if !list(c, "tracks").contains(id) { drop(c, id, from: ["cuts"]); setList(c, "cuts", list(c, "cuts") + [id]) }
            } else if !list(c, "tracks").contains(id) {
                setList(c, "tracks", list(c, "tracks") + [id]); drop(c, id, from: ["cuts"])
            }
        case "renameTrack": if let t, let n = o["title"] as? String { tracks[t]["title"] = n }
        case "setTrackMeta":
            guard let t, let f = o["fields"] as? [String: Any] else { return [] }
            for k in ["artist", "bpm", "key", "status", "lyrics", "features", "featHandle", "featPlace", "featInTitle"] { if let v = f[k], !(v is NSNull) { tracks[t][k] = v } }
            if let m = f["meta"] as? [String: Any] {
                var cur = (tracks[t]["meta"] as? [String: Any]) ?? [:]
                for (k, v) in m where !(v is NSNull) { cur[k] = v }
                tracks[t]["meta"] = cur
            }
        case "removeTrack":
            guard let c, let tid else { return [] }
            drop(c, tid, from: ["tracks", "cuts", "inst", "alt"]); dropDisc(c, tid)
            return dropOrphans([tid])
        case "reorder":
            guard let c, let order = o["order"] as? [String] else { return [] }
            let inC = Set(list(c, "tracks")), ord = order.filter { inC.contains($0) }, k = Set(ord)
            setList(c, "tracks", ord + list(c, "tracks").filter { !k.contains($0) })
        case "moveToCuts":
            guard let c, let tid, t != nil else { return [] }
            drop(c, tid, from: ["tracks", "cuts", "inst", "alt"]); dropDisc(c, tid); setList(c, "cuts", list(c, "cuts") + [tid])
        case "moveFromCuts":
            guard let c, let tid, t != nil else { return [] }
            drop(c, tid, from: ["cuts"]); if !list(c, "tracks").contains(tid) { setList(c, "tracks", list(c, "tracks") + [tid]) }
            putDisc(c, tid, o["disc"])
        case "moveToInst":
            guard let c, let tid, t != nil else { return [] }
            drop(c, tid, from: ["tracks", "cuts", "inst", "alt"]); dropDisc(c, tid); setList(c, "inst", list(c, "inst") + [tid])
        case "moveToAlt":
            guard let c, let tid, t != nil else { return [] }
            drop(c, tid, from: ["tracks", "cuts", "inst", "alt"]); dropDisc(c, tid); setList(c, "alt", list(c, "alt") + [tid])
        case "moveFromAlt":
            guard let c, let tid, t != nil, list(c, "alt").contains(tid) else { return [] }
            drop(c, tid, from: ["alt"])
            if o["to"] as? String == "cuts" { drop(c, tid, from: ["tracks", "cuts"]); setList(c, "cuts", list(c, "cuts") + [tid]) }
            else { drop(c, tid, from: ["cuts"]); if !list(c, "tracks").contains(tid) { setList(c, "tracks", list(c, "tracks") + [tid]) }; putDisc(c, tid, o["disc"]) }
        case "moveFromInst":
            guard let c, let tid, t != nil, list(c, "inst").contains(tid) else { return [] }
            drop(c, tid, from: ["inst"])
            if o["to"] as? String == "cuts" { drop(c, tid, from: ["tracks", "cuts"]); setList(c, "cuts", list(c, "cuts") + [tid]) }
            else { drop(c, tid, from: ["cuts"]); if !list(c, "tracks").contains(tid) { setList(c, "tracks", list(c, "tracks") + [tid]) }; putDisc(c, tid, o["disc"]) }
        case "addVersion":
            guard let t, let v = o["version"] as? [String: Any], let vid = v["id"] as? String else { return [] }
            var vs = (tracks[t]["versions"] as? [[String: Any]]) ?? []
            if !vs.contains(where: { $0["id"] as? String == vid }) { vs.append(v); tracks[t]["versions"] = vs }
        case "setActiveVersion":
            guard let t, let vid = o["versionId"] as? String else { return [] }
            let vs = (tracks[t]["versions"] as? [[String: Any]]) ?? []
            if vid == tid || vs.contains(where: { $0["id"] as? String == vid }) { tracks[t]["ver"] = vid }
        case "renameVersion":
            guard let t, let vid = o["versionId"] as? String, let n = o["name"] as? String else { return [] }
            var vs = (tracks[t]["versions"] as? [[String: Any]]) ?? []
            if let i = vs.firstIndex(where: { $0["id"] as? String == vid }) { vs[i]["name"] = n; tracks[t]["versions"] = vs }
        // linked songs and deleted versions, as the web applies them (mobile.js linkInst … deleteVersion)
        case "linkInst":
            guard let t, let tid, let s = o["songId"] as? String, s != tid, ti(s) != nil else { return [] }
            var a = (tracks[t]["instOf"] as? [String]) ?? []
            if !a.contains(s) { a.append(s); tracks[t]["instOf"] = a }
        case "unlinkInst":
            guard let t, let s = o["songId"] as? String, var a = tracks[t]["instOf"] as? [String] else { return [] }
            a.removeAll { $0 == s }
            if a.isEmpty { tracks[t].removeValue(forKey: "instOf") } else { tracks[t]["instOf"] = a }
        case "linkAlt":
            guard let t, let tid, let s = o["songId"] as? String, s != tid, let p = ti(s) else { return [] }
            // linked to the root take, so alternates never chain
            let r = ti(tracks[p]["altOf"]) ?? p
            guard let rid = tracks[r]["id"] as? String, rid != tid else { return [] }
            for i in tracks.indices where tracks[i]["altOf"] as? String == tid { tracks[i]["altOf"] = rid }
            tracks[t]["altOf"] = rid
        case "unlinkAlt": if let t { tracks[t].removeValue(forKey: "altOf") }
        case "deleteVersion":
            guard let t, let tid, let vid = o["versionId"] as? String, vid != tid else { return [] }
            let vs = (tracks[t]["versions"] as? [[String: Any]]) ?? []
            guard vs.contains(where: { $0["id"] as? String == vid }) else { return [] }
            tracks[t]["versions"] = vs.filter { $0["id"] as? String != vid }
            if tracks[t]["ver"] as? String == vid { tracks[t]["ver"] = tid }
            return [vid]
        default: break // a cloud-only operation (publishing, sharing): nothing to do here
        }
        return []
    }
}

/// The guest library list on this iPhone (see LocalFiles), saved after every change.
@MainActor final class LocalLibrary {
    static let shared = LocalLibrary()
    /// Albums imported from the iPhone's music library while signed in: kept on this iPhone only, never sent to the
    /// account (owner, Dec 12: "never ever sync imported albums").
    static let device = LocalLibrary(file: "device-albums.json")

    private let url: URL
    private init(file: String = "local-library.json") {
        url = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(file)
    }
    private var store = RawLibrary()
    private var loaded = false

    /// The list as JSON objects (for moving it to the account).
    var raw: RawLibrary { read(); return store }
    /// Nothing is kept on this iPhone.
    var isEmpty: Bool { read(); return store.isEmpty }

    /// The list, in the cloud library's shape.
    func library() -> CloudLibrary { read(); return store.decoded() }

    /// Applies edit operations (the ones Edits.send would send), removes the files nothing uses any more, and saves.
    @discardableResult
    func apply(_ ops: [[String: Any]]) -> CloudLibrary {
        read()
        for o in ops { for k in store.apply(o) { LocalFiles.remove(k) } }
        save()
        return store.decoded()
    }

    /// The list goes (after its music moved to the account). `files`: the files go too; otherwise they stay on this
    /// iPhone (the songs whose audio is kept here, LocalMigration.phoneOnly).
    func clear(files: Bool) {
        store = RawLibrary(); loaded = true
        try? FileManager.default.removeItem(at: url)
        if files { LocalFiles.removeAll() }
    }

    /// Takes in albums as they are (JSON objects), replacing any with the same id.
    func adopt(cols: [[String: Any]], tracks: [[String: Any]]) {
        read()
        let ci = Set(cols.compactMap { $0["id"] as? String }), ti = Set(tracks.compactMap { $0["id"] as? String })
        store.cols = store.cols.filter { !ci.contains($0["id"] as? String ?? "") } + cols
        store.tracks = store.tracks.filter { !ti.contains($0["id"] as? String ?? "") } + tracks
        save()
    }

    private func read() {
        guard !loaded else { return }
        loaded = true
        guard let d = try? Data(contentsOf: url), let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return }
        store = RawLibrary(cols: (j["cols"] as? [[String: Any]]) ?? [], tracks: (j["tracks"] as? [[String: Any]]) ?? [])
    }

    private func save() {
        guard let d = try? JSONSerialization.data(withJSONObject: ["cols": store.cols, "tracks": store.tracks]) else { return }
        try? d.write(to: url, options: .atomic)
    }
}
