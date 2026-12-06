import Foundation

/// Songs saved on this phone for offline playback (Application Support/Offline/<key>.<ext>), and the queue items
/// that play a saved file first and stream otherwise.
@MainActor final class Offline: ObservableObject {
    static let shared = Offline()
    @Published private(set) var saved: Set<String> = []
    @Published private(set) var busy: Set<String> = []

    private let dir: URL = {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Offline", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true; var dd = d; try? dd.setResourceValues(v)
        return d
    }()

    init() { saved = Set(((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).map { ($0 as NSString).deletingPathExtension }) }

    func file(_ key: String) -> URL? {
        guard saved.contains(key) else { return nil }
        return ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? []).first { $0.deletingPathExtension().lastPathComponent == key }
    }
    func has(_ key: String) -> Bool { saved.contains(key) }

    func save(_ key: String, from url: URL) async throws {
        busy.insert(key); defer { busy.remove(key) }
        let (tmp, resp) = try await URLSession.shared.download(from: url)
        let ext = (resp.suggestedFilename as NSString?)?.pathExtension.lowercased()
        let dst = dir.appendingPathComponent(key + "." + ((ext?.isEmpty == false ? ext : nil) ?? (url.pathExtension.isEmpty ? "mp3" : url.pathExtension)))
        try? FileManager.default.removeItem(at: dst)
        try FileManager.default.moveItem(at: tmp, to: dst)
        saved.insert(key)
    }
    func remove(_ key: String) { if let f = file(key) { try? FileManager.default.removeItem(at: f) }; saved.remove(key) }
    var bytes: Int64 {
        ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? [])
            .reduce(0) { $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }
    func remember(_ lib: Library) {}

    // MARK: queue items

    static func item(_ t: Track, in c: Col?, art: URL?) -> QueueItem {
        let key = t.fileKey
        return QueueItem(id: "c:" + t.id, title: t.title, artist: t.artist.isEmpty ? (c?.artistLine ?? "") : t.artist, album: c?.name ?? "", art: art,
                         trackId: t.id, colId: c?.id, explicit: t.explicit) {
            if let f = await Offline.shared.file(key) { return f }
            guard let u = await Library.shared.links([key], play: true)[key] else { throw API.Failure(message: "This song isn't in your cloud yet", status: 404) }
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
        let t = pending[release] ?? Task { (try await API.json("/v1/stream", body: ["release": release])["urls"] as? [String: String]) ?? [:] }
        pending[release] = t
        defer { pending[release] = nil }
        let urls = try await t.value
        got[release] = (urls, Date())
        return feedURL(urls[file]) // a /v1/s/… path on the server's address (owner: songs never started)
    }
}
