import Foundation
import UIKit

/// The "for release" zip (the desktop's exportDisc(cid, 'full')): one folder named "<Artist> - <Album> (<date>)" with
/// Artwork/, Tracks/ (numbered, the version in use; WAV, MP3 and FLAC tagged with the song's details and the cover, in a
/// copy: AudioTags), Instrumentals/, Tracklist.txt, Song info.txt, README.txt, release.json and 3D CD/ (the project's
/// saved CD: ReleaseCD). Files come from this iPhone first (LocalFiles), then the cloud's original when online (as
/// FileExport.song), then the downloaded copy kept for offline listening. The zip is written to disk in 1 MB pieces
/// (STORE, no compression), so a large release never sits in memory. The caller deletes the returned zip when the share
/// window is done.
@MainActor enum ReleaseZip {
    /// Builds "<release name>.zip" in a temporary folder and returns its URL. progress: 0...1 and a short formal line ("Adding 3 of 12…").
    static func make(_ c: Col, progress: @escaping (Double, String) -> Void) async throws -> URL {
        #if DEBUG
        assert(ReleaseZipCRC32.selfCheck(), "CRC-32 self-check failed")
        assert(AudioTags.selfCheck(), "Audio tag self-check failed")
        #endif
        let fm = FileManager.default
        let uid = UUID().uuidString
        let outDir = fm.temporaryDirectory.appendingPathComponent("release-" + uid, isDirectory: true)
        let work = fm.temporaryDirectory.appendingPathComponent("release-work-" + uid, isDirectory: true)
        do {
            try fm.createDirectory(at: outDir, withIntermediateDirectories: true)
            try fm.createDirectory(at: work, withIntermediateDirectories: true)
        } catch {
            throw fail("The release zip could not be started. Check that this iPhone has enough free space.")
        }
        // the downloaded copies go whatever happens; the zip stays only when it was made
        defer { try? fm.removeItem(at: work) }
        do {
            return try await build(c, outDir: outDir, work: work, progress: progress)
        } catch {
            try? fm.removeItem(at: outDir)
            throw error
        }
    }

    // MARK: building

    /// A file the zip needs: a song's file key or a cover (art:<id>), and where it goes under the root folder.
    private struct Want {
        let key: String
        let base: String      // path under the root, without the extension
        let ext: String       // the extension when the file itself does not say
        let title: String
        let cover: Bool
    }
    /// Where a wanted file was found: a file on disk, or (a cover kept only in the cover cache) its bytes.
    private struct Got {
        var file: URL?
        var data: Data?
        var ext: String
    }

    private static func build(_ c: Col, outDir: URL, work: URL, progress: @escaping (Double, String) -> Void) async throws -> URL {
        let lib = Library.shared
        let fm = FileManager.default
        let name: String = releaseName(c)
        let ts: [Track] = ReleaseTexts.tracks(c) // disc by disc, as on the computer
        let ins: [Track] = c.isFolder ? [] : c.inst.compactMap { lib.track($0) }
        progress(0, "Preparing the release…")

        // 1. what goes in: every cover (the one in use first), the songs in tracklist order, the instrumentals
        var wants: [Want] = []
        var coverIds: [String] = []
        if let m = c.cover, !m.isEmpty { coverIds.append(m) }
        for cv in c.covers where !coverIds.contains(cv.id) { coverIds.append(cv.id) }
        for (i, id) in coverIds.enumerated() {
            let label: String = i == 0 ? "Cover" : "Cover " + String(i + 1)
            wants.append(Want(key: "art:" + id, base: "Artwork/" + label, ext: "jpg", title: label, cover: true))
        }
        var trackWant: [Int] = []  // per song, its index in wants
        for (i, t) in ts.enumerated() {
            let base: String = "Tracks/" + two(i + 1) + " " + safe(t.title)
            trackWant.append(wants.count)
            wants.append(Want(key: t.fileKey, base: base, ext: fileExt(t), title: t.title, cover: false))
        }
        var instWant: [Int] = []   // per instrumental, its index in wants
        var usedNames = Set<String>()
        for t in ins {
            let s: String = safe(t.title)
            var f: String = s
            var k = 2
            while usedNames.contains(f.lowercased()) { f = s + " " + String(k); k += 1 }
            usedNames.insert(f.lowercased())
            instWant.append(wants.count)
            wants.append(Want(key: t.fileKey, base: "Instrumentals/" + f, ext: fileExt(t), title: t.title, cover: false))
        }

        // 2. where each file is: on this iPhone, else the cloud (online, with an account), else the kept copy
        let online: Bool = Net.shared.online
        let guest: Bool = lib.guest
        var got: [Got?] = Array(repeating: nil, count: wants.count)
        var fetch: [Int] = []
        for (i, w) in wants.enumerated() {
            if let f = LocalFiles.file(w.key) { got[i] = Got(file: f, data: nil, ext: extFor(f, w)); continue }
            if !guest && online { fetch.append(i); continue }
            let k: Got? = await kept(w)
            if let g = k { got[i] = g; continue }
            if w.cover { continue } // a cover that cannot be had is left out, as on the computer
            if guest { throw fail("Some songs are not on this iPhone, so the release zip cannot be made.") }
            throw fail("Some songs are not on this iPhone. Connect to the internet to make the release zip.")
        }

        // 3. the cloud's original files (never the streaming copy), one at a time into the work folder
        let share: Double = fetch.isEmpty ? 0 : 0.5
        if !fetch.isEmpty {
            progress(0, "Getting the files…")
            let keys: [String] = fetch.map { wants[$0].key }
            let links: [String: URL] = await lib.links(keys)
            for (j, i) in fetch.enumerated() {
                try Task.checkCancellation()
                let w = wants[i]
                let p: Double = share * Double(j) / Double(fetch.count)
                progress(p, "Downloading " + String(j + 1) + " of " + String(fetch.count) + "…")
                var g: Got? = nil
                if let u = links[w.key] { g = await download(u, w, to: work, n: j) }
                try Task.checkCancellation()
                if g == nil { g = await kept(w) }
                if let g { got[i] = g; continue }
                if w.cover { continue }
                throw fail("The song \u{201C}" + w.title + "\u{201D} could not be downloaded. Check the connection and try again.")
            }
        }

        // 3b. the song details and the cover written into a copy of each song (the file itself is never changed), as on
        // the computer: WAV, MP3 and FLAC by their first bytes; other kinds, and a file that cannot be read, go as they are
        let tagShare: Double = 0.15
        let art: AudioTagArt? = await coverArt(c, wants, got)
        let year = String((c.targetDate ?? "").prefix(4))
        let room: Bool = roomToTag(got, trackWant)
        if room {
            for (j, t) in ts.enumerated() {
                try Task.checkCancellation()
                let i: Int = trackWant[j]
                guard let g = got[i], let src = g.file, let kind = Offline.sniff(src), AudioTags.kinds.contains(kind) else { continue }
                let p: Double = share + tagShare * Double(j) / Double(ts.count)
                progress(p, "Adding the song details to " + String(j + 1) + " of " + String(ts.count) + "…")
                let meta = AudioTagMeta(n: j + 1, of: ts.count, title: t.title, artist: artistOf(t, c), album: c.name, year: year, comment: "", art: art)
                let dst: URL = work.appendingPathComponent("tagged-" + String(j) + "." + g.ext)
                let job = Task.detached(priority: .userInitiated) { () -> Bool in
                    AudioTags.writeTagged(src, kind: kind, meta: meta, to: dst)
                }
                let ok: Bool = await job.value
                if !ok { continue }
                // a downloaded original is not needed once its tagged copy is made
                if src.path.hasPrefix(work.path + "/") { try? fm.removeItem(at: src) }
                got[i] = Got(file: dst, data: nil, ext: g.ext)
            }
        }
        try Task.checkCancellation()

        // 3c. the 3D CD: the project's saved CD; left out when it has none or anything fails
        var cd: ReleaseCD.Folder? = nil
        if !c.isFolder {
            progress(share + tagShare, "Adding the 3D CD…")
            cd = await ReleaseCD.make(c, work: work)
        }
        try Task.checkCancellation()

        // 4. the entries, in the computer's order: Artwork, Tracks, Instrumentals, Tracklist.txt, Song info.txt,
        // README.txt, release.json, 3D CD
        let root: String = name + "/"
        var entries: [ReleaseZipEntry] = [ReleaseZipEntry(path: root, file: nil, data: nil, size: 0, isDir: true)]
        var lastFolder = ""
        var paths: [String?] = Array(repeating: nil, count: wants.count) // each file's path under the root
        for (i, w) in wants.enumerated() {
            guard var g = got[i] else { continue }
            // a GIF cover goes out as its first frame, as on the computer
            if w.cover && g.ext == "gif" {
                let raw: Data? = g.file.flatMap { try? Data(contentsOf: $0) } ?? g.data
                if let d = raw, let png = UIImage(data: d)?.pngData() { g = Got(file: nil, data: png, ext: "png") }
            }
            let folder: String = String(w.base.split(separator: "/").first ?? "")
            if folder != lastFolder {
                entries.append(ReleaseZipEntry(path: root + folder + "/", file: nil, data: nil, size: 0, isDir: true))
                lastFolder = folder
            }
            let rel: String = w.base + "." + g.ext
            paths[i] = rel
            if let d = g.data {
                entries.append(ReleaseZipEntry(path: root + rel, file: nil, data: d, size: UInt64(d.count), isDir: false))
            } else if let f = g.file {
                let attrs = try? fm.attributesOfItem(atPath: f.path)
                let size: UInt64 = (attrs?[.size] as? NSNumber)?.uint64Value ?? 0
                entries.append(ReleaseZipEntry(path: root + rel, file: f, data: nil, size: size, isDir: false))
            }
        }

        var pos: [String: Int] = [:]
        for (i, t) in ts.enumerated() where pos[t.id] == nil { pos[t.id] = i + 1 }
        var instInfo: [[String: Any]] = []
        var instLines: [String] = []
        for (k, t) in ins.enumerated() {
            let ofTracks: [Track] = t.instOf.compactMap { lib.track($0) }
            let ofTitles: [String] = ofTracks.map(\.title)
            let ofNums: [Int] = ofTracks.compactMap { pos[$0.id] }
            let file: Any
            if let p = paths[instWant[k]] { file = p } else { file = NSNull() }
            instInfo.append(["file": file, "title": t.title, "artist": artistOf(t, c), "of": ofTitles, "n": ofNums])
            let tail: String = ofTitles.isEmpty ? "" : "  (instrumental of " + ofTitles.joined(separator: ", ") + ")"
            instLines.append(t.title + tail)
        }
        let txt: String = tracklist(c, ts, instLines)
        entries.append(ReleaseZipEntry(path: root + "Tracklist.txt", file: nil, data: Data(txt.utf8), size: UInt64(txt.utf8.count), isDir: false))
        let info = Data(ReleaseTexts.songInfo(c).utf8)
        entries.append(ReleaseZipEntry(path: root + "Song info.txt", file: nil, data: info, size: UInt64(info.count), isDir: false))
        let readme = Data(ReleaseTexts.readme(c, songs: ts.count, cdModel: cd?.model).utf8)
        entries.append(ReleaseZipEntry(path: root + "README.txt", file: nil, data: readme, size: UInt64(readme.count), isDir: false))
        let json: Data = try releaseJSON(c, ts, instInfo)
        entries.append(ReleaseZipEntry(path: root + "release.json", file: nil, data: json, size: UInt64(json.count), isDir: false))
        if let cd {
            entries.append(ReleaseZipEntry(path: root + "3D CD/", file: nil, data: nil, size: 0, isDir: true))
            var kitDir = false
            for part in cd.parts {
                if part.path.hasPrefix("kit/") && !kitDir {
                    entries.append(ReleaseZipEntry(path: root + "3D CD/kit/", file: nil, data: nil, size: 0, isDir: true))
                    kitDir = true
                }
                let size: UInt64 = fileSize(part.file)
                entries.append(ReleaseZipEntry(path: root + "3D CD/" + part.path, file: part.file, data: nil, size: size, isDir: false))
            }
        }

        // 5. room for it: a plain zip (no ZIP64) holds 4 GB and 65,535 entries
        var need: UInt64 = 22
        for e in entries { need += e.size + 76 + 2 * UInt64(e.path.utf8.count) }
        if need > ReleaseZipWriter.limit || entries.count > 0xFFFF {
            throw fail("This release is larger than 4 GB, which is more than a zip made on this iPhone can hold.")
        }
        let space = try? fm.temporaryDirectory.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        if let free = space?.volumeAvailableCapacityForImportantUsage, free > 0, UInt64(free) < need {
            throw fail("There is not enough free space on this iPhone to make the release zip.")
        }

        // 6. the zip itself, written off the main thread
        let zipURL: URL = outDir.appendingPathComponent(name + ".zip")
        let list: [ReleaseZipEntry] = entries
        let fileCount: Int = entries.filter { !$0.isDir }.count
        let total: UInt64 = entries.reduce(0) { $0 + $1.size }
        let base: Double = share + tagShare
        let send: @Sendable (Double, String) -> Void = { p, s in Task { @MainActor in progress(p, s) } }
        let job = Task.detached(priority: .userInitiated) { () throws -> Void in
            try ReleaseZipWriter.write(list, to: zipURL) { (idx: Int, done: UInt64) in
                let f: Double = total > 0 ? min(1, Double(done) / Double(total)) : 1
                send(base + (1 - base) * f, "Adding " + String(idx) + " of " + String(fileCount) + "…")
            }
        }
        do {
            try await withTaskCancellationHandler {
                try await job.value
            } onCancel: {
                job.cancel()
            }
        } catch let e as ReleaseZipWriter.Failure {
            throw fail(e.message)
        }
        progress(1, "The release zip is ready.")
        return zipURL
    }

    // MARK: getting files

    /// The cloud file at a link, saved into the work folder under its real extension (by its first bytes).
    private static func download(_ u: URL, _ w: Want, to work: URL, n: Int) async -> Got? {
        if u.isFileURL { return Got(file: u, data: nil, ext: extFor(u, w)) }
        let res: (URL, URLResponse)
        do { res = try await URLSession.shared.download(from: u) } catch { return nil }
        let tmp: URL = res.0
        if let code = (res.1 as? HTTPURLResponse)?.statusCode, !(200..<300).contains(code) {
            try? FileManager.default.removeItem(at: tmp)
            return nil
        }
        let ext: String = w.cover ? imageExt(tmp) : (Offline.sniff(tmp) ?? w.ext)
        let dst = work.appendingPathComponent(String(n) + "." + ext)
        do { try FileManager.default.moveItem(at: tmp, to: dst) } catch {
            try? FileManager.default.removeItem(at: tmp)
            return nil
        }
        return Got(file: dst, data: nil, ext: ext)
    }

    /// What this iPhone keeps without the cloud: a song's downloaded copy (Offline), or a cover's cached picture (the
    /// smaller copy the app shows; the original needs a connection).
    private static func kept(_ w: Want) async -> Got? {
        if w.cover {
            var img: UIImage? = CoverCache.shared.memory(w.key)
            if img == nil { img = await CoverCache.shared.disk(w.key) }
            guard let i = img, let d = i.jpegData(compressionQuality: 0.92) else { return nil }
            return Got(file: nil, data: d, ext: "jpg")
        }
        guard let f = Offline.shared.file(w.key) else { return nil }
        return Got(file: f, data: nil, ext: extFor(f, w))
    }

    /// The cover in use as the desktop embeds it (coverArt): about 1000 px square JPEG, read and made off the main
    /// thread; nil when there is none.
    private static func coverArt(_ c: Col, _ wants: [Want], _ got: [Got?]) async -> AudioTagArt? {
        guard let m = c.cover, !m.isEmpty, let w = wants.first, w.key == "art:" + m, got.count == wants.count else { return nil }
        guard let g = got[0] else { return nil }
        let data: Data? = g.data
        let file: URL? = g.file
        let job = Task.detached(priority: .userInitiated) { () -> AudioTagArt? in
            var raw: Data? = data
            if raw == nil, let f = file { raw = try? Data(contentsOf: f) }
            guard let d = raw, let img = UIImage(data: d) else { return nil }
            return AudioTagArt.square(img, 1000)
        }
        return await job.value
    }

    /// Whether there is room for a tagged copy of every song as well as the zip; if not, the songs go untagged.
    private static func roomToTag(_ got: [Got?], _ songs: [Int]) -> Bool {
        var all: UInt64 = 0
        var tagged: UInt64 = 0
        for (i, g) in got.enumerated() {
            guard let g else { continue }
            var n = UInt64(g.data?.count ?? 0)
            if let f = g.file { n = fileSize(f) }
            all += n
            if songs.contains(i) { tagged += n }
        }
        let space = try? FileManager.default.temporaryDirectory.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        guard let free = space?.volumeAvailableCapacityForImportantUsage, free > 0 else { return true }
        let need: UInt64 = all + tagged + UInt64(64 << 20)
        return UInt64(free) >= need
    }

    private static func fileSize(_ f: URL) -> UInt64 {
        let attrs = try? FileManager.default.attributesOfItem(atPath: f.path)
        return (attrs?[.size] as? NSNumber)?.uint64Value ?? 0
    }

    /// A file's extension: a cover's by its first bytes; a song's from its name, else the version's or the song's.
    private static func extFor(_ f: URL, _ w: Want) -> String {
        if w.cover { return imageExt(f) }
        return f.pathExtension.isEmpty ? w.ext : f.pathExtension
    }

    /// The extension of the version in use (a version can be another kind of file than the original).
    static func fileExt(_ t: Track) -> String {
        let k = t.fileKey
        if k != t.id, let v = t.versions.first(where: { $0.id == k }), let e = v.ext, !e.isEmpty { return e }
        return t.ext
    }

    /// The kind of picture by its first bytes (JPEG when unknown).
    nonisolated static func imageExt(_ f: URL) -> String {
        guard let h = try? FileHandle(forReadingFrom: f) else { return "jpg" }
        defer { try? h.close() }
        let b: [UInt8] = [UInt8]((try? h.read(upToCount: 12)) ?? Data())
        func has(_ sig: [UInt8], at o: Int) -> Bool {
            guard b.count >= o + sig.count else { return false }
            return Array(b[o..<(o + sig.count)]) == sig
        }
        if has([0xFF, 0xD8, 0xFF], at: 0) { return "jpg" }
        if has([0x89, 0x50, 0x4E, 0x47], at: 0) { return "png" }
        if has([0x47, 0x49, 0x46, 0x38], at: 0) { return "gif" }
        if has([0x52, 0x49, 0x46, 0x46], at: 0) && has([0x57, 0x45, 0x42, 0x50], at: 8) { return "webp" }
        if has([0x66, 0x74, 0x79, 0x70], at: 4) { return "heic" }
        return "jpg"
    }

    // MARK: names and text

    static func fail(_ m: String) -> API.Failure { API.Failure(message: m, status: 0) }

    /// The desktop's safeName: \ / : * ? " < > | removed, trimmed, at most 80 characters ("untitled" when nothing is left).
    nonisolated static func safe(_ s: String) -> String {
        let bad: Set<Character> = ["\\", "/", ":", "*", "?", "\"", "<", ">", "|"]
        let kept: String = String(s.filter { !bad.contains($0) }).trimmingCharacters(in: .whitespacesAndNewlines)
        let cut = String(kept.prefix(80))
        return cut.isEmpty ? "untitled" : cut
    }

    /// "<Artist> - <Album> (<YYYY-MM-DD>)": the target date, else the day it was made; no date part when neither is known.
    static func releaseName(_ c: Col) -> String {
        let base: String = c.artistLine.isEmpty ? c.name : c.artistLine + " - " + c.name
        let d: String? = releaseDate(c).map { safe($0) }
        // the name is cut, not the date: " (YYYY-MM-DD)" always fits in the 80 characters
        let room: Int = 80 - (d.map { $0.count + 3 } ?? 0)
        var s: String = String(safe(base).prefix(room))
        while let l = s.last, l == "." || l == " " { s.removeLast() }
        s = s.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.isEmpty || s == "." || s == ".." { s = "Release" }
        if let d { s += " (" + d + ")" }
        return s
    }

    private static func releaseDate(_ c: Col) -> String? {
        if let t = c.targetDate?.trimmingCharacters(in: .whitespaces), !t.isEmpty { return String(t.prefix(10)) }
        guard let cr = c.created, cr > 0 else { return nil }
        let secs: Double = cr > 1e11 ? cr / 1000 : cr
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date(timeIntervalSince1970: secs))
    }

    /// "Released Dec 9, 2026" (or "Releases" for a date still ahead), from the target date.
    private static func releaseLine(_ c: Col) -> String? {
        guard let raw = c.targetDate, raw.count >= 10 else { return nil }
        let p = DateFormatter()
        p.locale = Locale(identifier: "en_US_POSIX")
        p.timeZone = TimeZone(identifier: "UTC")
        p.dateFormat = "yyyy-MM-dd"
        guard let d = p.date(from: String(raw.prefix(10))) else { return nil }
        let out = DateFormatter()
        out.dateStyle = .medium
        out.timeStyle = .none
        out.timeZone = TimeZone(identifier: "UTC")
        let ahead: Bool = d.addingTimeInterval(12 * 3600) > Date()
        return (ahead ? "Releases " : "Released ") + out.string(from: d)
    }

    private static func two(_ n: Int) -> String { n < 10 ? "0" + String(n) : String(n) }

    /// The song's own artist, else the project's (the desktop's dispArtist).
    private static func artistOf(_ t: Track, _ c: Col) -> String { t.artist.isEmpty ? c.artistLine : t.artist }

    /// The length of the version in use.
    private static func duration(_ t: Track) -> Double {
        let k = t.fileKey
        var d: Double = t.dur
        if k != t.id, let v = t.versions.first(where: { $0.id == k }) { d = v.dur ?? 0 }
        // one broken length (huge or not a number) counts as 0, so the others still add up
        return d.isFinite && d >= 0 && d <= 1e7 ? d : 0
    }

    /// m:ss
    private static func clock(_ d: Double) -> String {
        let ok: Bool = d.isFinite && d <= 1e7 // a broken length (huge or not a number) counts as 0
        let s: Int = ok ? Int(max(0, d.rounded(.down))) : 0
        let sec: Int = s % 60
        return String(s / 60) + ":" + (sec < 10 ? "0" : "") + String(sec)
    }

    /// "12 min 5 sec", or "1 hr 3 min" from an hour.
    private static func totalText(_ secs: Double) -> String {
        let ok: Bool = secs.isFinite && secs <= 1e7
        let s: Int = ok ? Int(max(0, secs.rounded())) : 0
        let h = s / 3600, m = s % 3600 / 60, x = s % 60
        return h > 0 ? "\(h) hr \(m) min" : "\(m) min \(x) sec"
    }

    /// Tracklist.txt (CRLF), as on the computer.
    private static func tracklist(_ c: Col, _ ts: [Track], _ instLines: [String]) -> String {
        var lines: [String] = []
        var sum: Double = 0
        for (i, t) in ts.enumerated() {
            let d: Double = duration(t)
            sum += d
            var bits: [String] = []
            let a: String = artistOf(t, c)
            if !a.isEmpty && a != c.artistLine { bits.append(a) }
            if let b = t.bpm, b.isFinite, b > 0, b < 1_000_000 {
                let bs: String = b == b.rounded() ? String(Int(b)) : String(b)
                bits.append(bs + " BPM")
            }
            if let k = t.key, !k.isEmpty { bits.append(k) }
            var line: String = two(i + 1) + ". " + t.title + "  " + clock(d)
            if !bits.isEmpty { line += "  (" + bits.joined(separator: ", ") + ")" }
            if let isrc = t.meta?.isrc, !isrc.isEmpty { line += "  ISRC " + isrc }
            lines.append(line)
        }
        var second: [String] = []
        if !c.artistLine.isEmpty { second.append(c.artistLine) }
        if let k = ReleaseTexts.kind(c) { second.append(k) }
        if !c.isFolder, let r = releaseLine(c) { second.append(r) }
        let count: String = ts.count == 1 ? "1 song" : String(ts.count) + " songs"
        var s: String = c.name + "\n" + second.joined(separator: " \u{00B7} ") + "\n\n"
        s += lines.joined(separator: "\n") + "\n\n"
        s += count + " \u{00B7} " + totalText(sum)
        if !instLines.isEmpty { s += "\n\nInstrumentals\n" + instLines.joined(separator: "\n") }
        s += "\n\nMade with Compass\n"
        return s.replacingOccurrences(of: "\n", with: "\r\n")
    }

    /// release.json: {"app":"Compass","kind":"release","v":1,…}, as on the computer.
    private static func releaseJSON(_ c: Col, _ ts: [Track], _ inst: [[String: Any]]) throws -> Data {
        var j: [String: Any] = ["app": "Compass", "kind": "release", "v": 1, "title": c.name, "artist": c.artistLine]
        if let ty = c.type { j["type"] = ty }
        if let d = c.targetDate, !d.isEmpty { j["date"] = d } else { j["date"] = NSNull() }
        j["desc"] = c.desc ?? ""
        var list: [[String: Any]] = []
        for (i, t) in ts.enumerated() { list.append(["n": i + 1, "title": t.title, "artist": artistOf(t, c)]) }
        j["tracks"] = list
        if !inst.isEmpty { j["instrumentals"] = inst }
        do { return try JSONSerialization.data(withJSONObject: j, options: [.sortedKeys, .withoutEscapingSlashes]) }
        catch { throw fail("The release details could not be written.") }
    }
}

// MARK: - zip writer

/// One entry of the zip: a folder, a file read from disk in pieces, or a few bytes held in memory.
fileprivate struct ReleaseZipEntry: Sendable {
    let path: String
    let file: URL?
    let data: Data?
    let size: UInt64
    let isDir: Bool
}

/// A plain zip (PKZIP 2.0, STORE: no compression), names in UTF-8: a local header and the data for each entry, then
/// the central directory and the end record. Each file is streamed from disk; its CRC-32 and size are written into
/// its local header afterwards (a seek back), so no data descriptors are needed. No ZIP64: above 4 GB it refuses.
fileprivate enum ReleaseZipWriter {
    struct Failure: Error { let message: String }
    /// The largest offset or size a plain zip can hold.
    static let limit: UInt64 = 0xFFFF_FFFE
    static let chunk: Int = 1 << 20
    static let fileAttr: UInt32 = UInt32(0o100644) << 16
    static let dirAttr: UInt32 = (UInt32(0o040755) << 16) | 0x10
    static let writeFailed = "The release zip could not be written. Check that this iPhone has enough free space."
    static let tooBig = "This release is larger than 4 GB, which is more than a zip made on this iPhone can hold."

    /// report(n, bytes): the file being added (1-based, folders not counted) and the bytes of data written so far.
    static func write(_ entries: [ReleaseZipEntry], to url: URL, report: (Int, UInt64) -> Void) throws {
        let fm = FileManager.default
        try? fm.removeItem(at: url)
        guard fm.createFile(atPath: url.path, contents: nil) else { throw Failure(message: writeFailed) }
        let out: FileHandle
        do { out = try FileHandle(forWritingTo: url) } catch { throw Failure(message: writeFailed) }
        defer { try? out.close() }
        let stamp = dosStamp(Date())
        var offset: UInt64 = 0
        var central = Data()
        var count = 0
        var fileNo = 0
        var done: UInt64 = 0
        var lastReport: UInt64 = 0
        do {
            for e in entries {
                if Task.isCancelled { throw CancellationError() }
                let name = Data(e.path.utf8)
                if name.count > 0xFFFF { throw Failure(message: writeFailed) }
                let at: UInt64 = offset
                if at > limit { throw Failure(message: tooBig) }
                var crc = ReleaseZipCRC32()
                var size: UInt64 = 0
                if let d = e.data {
                    crc.update(d)
                    size = UInt64(d.count)
                    if size > limit { throw Failure(message: tooBig) }
                }
                if !e.isDir {
                    fileNo += 1
                    report(fileNo, done)
                }
                var head = Data()
                head.zip32(0x0403_4B50)
                head.zip16(20)                // version needed: 2.0
                head.zip16(0x0800)            // names in UTF-8
                head.zip16(0)                 // STORE
                head.zip16(stamp.time)
                head.zip16(stamp.date)
                head.zip32(crc.checksum)         // a file's CRC and sizes are written in once it has been read
                head.zip32(UInt32(size))
                head.zip32(UInt32(size))
                head.zip16(UInt16(name.count))
                head.zip16(0)
                head.append(name)
                try out.write(contentsOf: head)
                let dataAt: UInt64 = at + UInt64(head.count)
                if let d = e.data {
                    try out.write(contentsOf: d)
                    done += size
                } else if let f = e.file {
                    let src: FileHandle
                    do { src = try FileHandle(forReadingFrom: f) } catch { throw Failure(message: "A file for the release zip could not be read. Try again.") }
                    defer { try? src.close() }
                    var reading = true
                    while reading {
                        if Task.isCancelled { throw CancellationError() }
                        let n: Int = try autoreleasepool { () throws -> Int in
                            guard let part = try src.read(upToCount: chunk), !part.isEmpty else { return 0 }
                            crc.update(part)
                            try out.write(contentsOf: part)
                            return part.count
                        }
                        if n == 0 { reading = false; continue }
                        size += UInt64(n)
                        done += UInt64(n)
                        if dataAt + size > limit { throw Failure(message: tooBig) }
                        if done - lastReport >= UInt64(4 << 20) {
                            lastReport = done
                            report(fileNo, done)
                        }
                    }
                    var fix = Data()
                    fix.zip32(crc.checksum)
                    fix.zip32(UInt32(size))
                    fix.zip32(UInt32(size))
                    try out.seek(toOffset: at + 14)
                    try out.write(contentsOf: fix)
                    try out.seek(toOffset: dataAt + size)
                }
                offset = dataAt + size

                central.zip32(0x0201_4B50)
                central.zip16(0x0314)             // made by: Unix, 2.0 (so the permissions below are read)
                central.zip16(20)
                central.zip16(0x0800)
                central.zip16(0)
                central.zip16(stamp.time)
                central.zip16(stamp.date)
                central.zip32(crc.checksum)
                central.zip32(UInt32(size))
                central.zip32(UInt32(size))
                central.zip16(UInt16(name.count))
                central.zip16(0)                  // extra field
                central.zip16(0)                  // comment
                central.zip16(0)                  // disk
                central.zip16(0)                  // internal attributes
                central.zip32(e.isDir ? dirAttr : fileAttr)
                central.zip32(UInt32(at))
                central.append(name)
                count += 1
            }
            let cdAt: UInt64 = offset
            let cdSize = UInt64(central.count)
            if cdAt > limit || cdSize > limit || cdAt + cdSize > limit || count > 0xFFFF { throw Failure(message: tooBig) }
            try out.write(contentsOf: central)
            var end = Data()
            end.zip32(0x0605_4B50)
            end.zip16(0)
            end.zip16(0)
            end.zip16(UInt16(count))
            end.zip16(UInt16(count))
            end.zip32(UInt32(cdSize))
            end.zip32(UInt32(cdAt))
            end.zip16(0)
            try out.write(contentsOf: end)
            report(fileNo, done)
        } catch let e as Failure {
            throw e
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw Failure(message: writeFailed)
        }
    }

    /// The MS-DOS time and date the zip format keeps (local time, 2-second steps, from 1980).
    static func dosStamp(_ d: Date) -> (time: UInt16, date: UInt16) {
        let k = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: d)
        let y: Int = max(1980, min(2107, k.year ?? 1980))
        let mo: Int = k.month ?? 1
        let day: Int = k.day ?? 1
        let h: Int = k.hour ?? 0
        let mi: Int = k.minute ?? 0
        let s: Int = k.second ?? 0
        let t: Int = (h << 11) | (mi << 5) | (s / 2)
        let dt: Int = ((y - 1980) << 9) | (mo << 5) | day
        return (UInt16(truncatingIfNeeded: t), UInt16(truncatingIfNeeded: dt))
    }
}

/// CRC-32 (IEEE 802.3, the zip format's), by table.
struct ReleaseZipCRC32 {
    static let table: [UInt32] = (0..<256).map { (i: Int) -> UInt32 in
        var c = UInt32(i)
        for _ in 0..<8 { c = (c & 1) != 0 ? (0xEDB8_8320 ^ (c >> 1)) : (c >> 1) }
        return c
    }
    private var value: UInt32 = 0xFFFF_FFFF

    mutating func update(_ d: Data) {
        var c: UInt32 = value
        d.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            ReleaseZipCRC32.table.withUnsafeBufferPointer { (t: UnsafeBufferPointer<UInt32>) in
                for b in raw { c = t[Int((c ^ UInt32(b)) & 0xFF)] ^ (c >> 8) }
            }
        }
        value = c
    }
    var checksum: UInt32 { value ^ 0xFFFF_FFFF }

    #if DEBUG
    /// The standard check value: CRC-32 of "123456789" is 0xCBF43926 (and of nothing, 0).
    static func selfCheck() -> Bool {
        var a = ReleaseZipCRC32()
        a.update(Data("123456789".utf8))
        var b = ReleaseZipCRC32()
        b.update(Data("12345".utf8))
        b.update(Data("6789".utf8))
        return a.checksum == 0xCBF4_3926 && b.checksum == 0xCBF4_3926 && ReleaseZipCRC32().checksum == 0
    }
    #endif
}

fileprivate extension Data {
    /// Little-endian, as the zip format keeps numbers.
    mutating func zip16(_ v: UInt16) {
        append(UInt8(truncatingIfNeeded: v))
        append(UInt8(truncatingIfNeeded: v >> 8))
    }
    mutating func zip32(_ v: UInt32) {
        append(UInt8(truncatingIfNeeded: v))
        append(UInt8(truncatingIfNeeded: v >> 8))
        append(UInt8(truncatingIfNeeded: v >> 16))
        append(UInt8(truncatingIfNeeded: v >> 24))
    }
}
