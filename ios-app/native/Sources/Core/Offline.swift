import Foundation

/// Songs saved on this phone for offline playback (Application Support/Offline/<key>.<ext>), and the queue items
/// that play a saved file first and stream otherwise.
@MainActor final class Offline: ObservableObject {
    static let shared = Offline()
    @Published private(set) var saved: Set<String> = []
    @Published private(set) var busy: Set<String> = []
    /// Albums and projects being downloaded whole (AlbumRef ids): their card's play key shows a ring (owner, Dec 9).
    @Published var albums: Set<String> = []

    private let dir: URL = {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Offline", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true; var dd = d; try? dd.setResourceValues(v)
        return d
    }()

    /// Each saved song's file by its key, read from the folder once and kept up to date by save and remove, so a song
    /// starting no longer lists the folder.
    private var files: [String: URL] = [:]

    init() {
        Self.repair(dir)
        saved = Set(((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).map { ($0 as NSString).deletingPathExtension })
        for f in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] {
            let k = f.deletingPathExtension().lastPathComponent
            if files[k] == nil { files[k] = f }
        }
    }

    /// The audio extensions iOS plays from a file on the phone.
    nonisolated static let audioExts: Set<String> = ["mp3", "m4a", "aac", "wav", "flac", "aif", "aiff", "caf", "mp4", "m4b"]
    nonisolated static let mimeExts: [String: String] = [
        "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/aac": "aac",
        "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/flac": "flac", "audio/x-flac": "flac", "audio/aiff": "aif", "audio/x-aiff": "aif"]

    /// The kind of audio file by its first bytes (a server link has no extension, and the type it sends can be wrong).
    nonisolated static func sniff(_ file: URL) -> String? {
        guard let h = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { try? h.close() }
        let b = [UInt8]((try? h.read(upToCount: 12)) ?? Data())
        guard b.count >= 4 else { return nil }
        func s(_ from: Int, _ n: Int) -> String? { b.count >= from + n ? String(bytes: b[from..<from + n], encoding: .ascii) : nil }
        if s(0, 3) == "ID3" { return "mp3" }
        if s(4, 4) == "ftyp" { return "m4a" }
        if s(0, 4) == "RIFF" { return "wav" }
        if s(0, 4) == "fLaC" { return "flac" }
        if s(0, 4) == "FORM" { return "aif" }
        if s(0, 4) == "caff" { return "caf" }
        if b[0] == 0xFF && b[1] & 0xE0 == 0xE0 { return b[1] & 0x06 == 0 ? "aac" : "mp3" } // ADTS (AAC) or an MPEG audio frame
        return nil
    }

    /// Songs downloaded before this fix were saved under the signed link's extension (letters of its signature), so iOS
    /// could not tell what they were and did not play them (owner: "downloaded projects literally do not play"). Each is
    /// renamed by its first bytes; one that is not audio at all (an error page saved as a song) is removed.
    nonisolated private static func repair(_ dir: URL) {
        let fm = FileManager.default
        for f in (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] where !audioExts.contains(f.pathExtension.lowercased()) {
            if let ext = sniff(f) {
                let dst = f.deletingPathExtension().appendingPathExtension(ext)
                try? fm.removeItem(at: dst); try? fm.moveItem(at: f, to: dst)
            } else { try? fm.removeItem(at: f) }
        }
    }

    func file(_ key: String) -> URL? {
        guard saved.contains(key) else { return nil }
        if let f = files[key], FileManager.default.fileExists(atPath: f.path) { return f }
        // not in the index (or gone from the folder): the folder itself, as before
        let f = ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? []).first { $0.deletingPathExtension().lastPathComponent == key }
        files[key] = f
        return f
    }
    func has(_ key: String) -> Bool { saved.contains(key) }

    func save(_ key: String, from url: URL) async throws {
        busy.insert(key); defer { busy.remove(key) }
        let (tmp, resp) = try await URLSession.shared.download(from: url)
        // an expired or missing link answers with an error page: never keep that as the song
        if let code = (resp as? HTTPURLResponse)?.statusCode, !(200..<300).contains(code) {
            try? FileManager.default.removeItem(at: tmp)
            throw API.Failure(message: code == 404 ? "This song is not in your cloud yet." : "This song could not be downloaded. Try again.", status: code)
        }
        // what the file is: its own first bytes, then the name inside the signed link, then the type the server sent
        let named = Player.linkExt(url).flatMap { Self.audioExts.contains($0) ? $0 : nil }
        guard let ext = Self.sniff(tmp) ?? named ?? resp.mimeType.flatMap({ Self.mimeExts[$0] }) else {
            try? FileManager.default.removeItem(at: tmp)
            throw API.Failure(message: "This song could not be downloaded. Try again.", status: 0)
        }
        let dst = dir.appendingPathComponent(key + "." + ext)
        for old in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] where old.deletingPathExtension().lastPathComponent == key {
            try? FileManager.default.removeItem(at: old)
        }
        files[key] = nil
        try FileManager.default.moveItem(at: tmp, to: dst)
        files[key] = dst
        saved.insert(key)
    }
    /// The room these songs' files take on this iPhone, in bytes.
    func size(_ keys: [String]) -> Int64 {
        let want = Set(keys.filter(saved.contains))
        guard !want.isEmpty else { return 0 }
        return ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? [])
            .filter { want.contains($0.deletingPathExtension().lastPathComponent) }
            .reduce(0) { $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }
    func remove(_ key: String) { if let f = file(key) { try? FileManager.default.removeItem(at: f) }; files[key] = nil; saved.remove(key) }
    var bytes: Int64 {
        ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? [])
            .reduce(0) { $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }
    func remember(_ lib: Library) {}

    // MARK: queue items

    static func item(_ t: Track, in c: Col?, art: URL?) -> QueueItem {
        let key = t.fileKey
        let ext: String = t.versions.first(where: { $0.id == key })?.ext ?? t.ext
        return QueueItem(id: "c:" + t.id, title: t.title, artist: t.artist.isEmpty ? (c?.artistLine ?? "") : t.artist, album: c?.name ?? "", art: art,
                         trackId: t.id, colId: c?.id, explicit: t.explicit, ext: ext.isEmpty ? nil : ext, peakKey: "c:" + key) {
            // saved for offline, or kept on this iPhone (a guest's library, music imported to the phone): no link needed
            let kept: URL? = await MainActor.run { Offline.shared.file(key) ?? LocalFiles.file(key) }
            if let f = kept { return f }
            let online = await MainActor.run { Net.shared.online }
            if !online { throw API.Failure(message: "This song is not on this iPhone. Connect to the internet to play it.", status: 0) }
            guard let u = await Library.shared.links([key], play: true)[key] else { throw API.Failure(message: "This song is not in your cloud yet.", status: 404) }
            return u
        }
    }

    static func item(_ o: Owned, file f: String, n: Int) -> QueueItem {
        let key = "r-" + o.release + "-" + String(n)
        return QueueItem(id: "r:\(o.release):\(n)", title: o.songTitle(f), artist: o.artist, album: o.title, art: Library.shared.coverURL(o), release: o.release, file: f) {
            if let file = await Offline.shared.file(key) { return file }
            guard let u = try await StreamLinks.shared.url(release: o.release, file: f) else { throw API.Failure(message: "This song cannot be played right now.", status: 0) }
            return u
        }
    }
    static func ownedKey(_ o: Owned, n: Int) -> String { "r-" + o.release + "-" + String(n) }
}

/// The streaming links of an album, fetched once (one request gives every song's link) and kept for 30 minutes, so the
/// next song starts without another round trip.
actor StreamLinks {
    static let shared = StreamLinks()
    private var got: [String: (urls: [String: String], at: Date)] = [:]
    private var pending: [String: Task<[String: String], Error>] = [:]
    func url(release: String, file: String) async throws -> URL? {
        if let g = got[release], Date().timeIntervalSince(g.at) < 1800, let s = g.urls[file] { return feedURL(s) }
        let t = pending[release] ?? Task { try await Self.fetch(release) }
        pending[release] = t
        defer { pending[release] = nil }
        let urls = try await t.value
        got[release] = (urls, Date())
        return feedURL(urls[file]) // a /v1/s/… path on the server's address (owner: songs never started)
    }

    /// POST /v1/stream. A copy nobody has opened yet (a new account's Movie: welcome gift) answers 409 "Open this album
    /// first": pressing Play opens it (POST /v1/tokens/:id/redeem, as the web app's Open album) and it streams (owner, Dec 10).
    private static func fetch(_ release: String) async throws -> [String: String] {
        do { return try await links(release) }
        catch let e as API.Failure where e.status == 409 {
            let tok: String? = await MainActor.run { Library.shared.owned.first(where: { $0.release == release })?.id }
            // the id as is (tok_…): the server matches the raw path, so an encoded "_" would not be found
            guard let tok, tok.range(of: "^[A-Za-z0-9_-]{4,64}$", options: .regularExpression) != nil else { throw e }
            _ = try await API.json("/v1/tokens/" + tok + "/redeem", body: [String: Any]())
            return try await links(release)
        }
    }
    private static func links(_ release: String) async throws -> [String: String] {
        (try await API.json("/v1/stream", body: ["release": release])["urls"] as? [String: String]) ?? [:]
    }
}
