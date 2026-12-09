import Foundation
import UIKit

/// The cover embedded in each track of the release zip: a square JPEG, front cover (the desktop's artBytes).
struct AudioTagArt: Sendable {
    var bytes: Data
    var mime: String
    var w: Int
    var h: Int

    /// The desktop's artBytes(blob, 1000): the picture cropped to a square (filling it, centred) of at most `px` pixels,
    /// as JPEG at quality 0.86; above 1.5 MB, 0.7 (and 0.5 if it is still larger). nil when it cannot be made.
    static func square(_ img: UIImage, _ px: CGFloat = 1000) -> AudioTagArt? {
        let w: CGFloat = img.size.width * img.scale
        let h: CGFloat = img.size.height * img.scale
        guard w >= 1, h >= 1 else { return nil }
        let side: CGFloat = max(1, min(px, max(w, h))).rounded(.down)
        let k: CGFloat = side / min(w, h)
        let rect = CGRect(x: (side - w * k) / 2, y: (side - h * k) / 2, width: w * k, height: h * k)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format)
        let out: UIImage = renderer.image { _ in img.draw(in: rect) }
        let cap: Int = 1_500_000
        var data: Data? = out.jpegData(compressionQuality: 0.86)
        if let d = data, d.count > cap { data = out.jpegData(compressionQuality: 0.7) }
        if let d = data, d.count > cap { data = out.jpegData(compressionQuality: 0.5) }
        guard let bytes = data, bytes.count <= cap else { return nil }
        let s = Int(side)
        return AudioTagArt(bytes: bytes, mime: "image/jpeg", w: s, h: s)
    }
}

/// The song details written into a track (the desktop's tagSong t: n, of, title, artist, album, year, comment, art).
struct AudioTagMeta: Sendable {
    var n: Int
    var of: Int
    var title: String
    var artist: String
    var album: String
    var year: String
    var comment: String
    var art: AudioTagArt?
}

/// The desktop's tagSong, for files of any size: a tagged COPY of a track is written beside it, never the file itself.
/// - WAV: a LIST/INFO chunk (INAM, IART, IPRD, ITRK, ICRD, ICMT, ISFT) and the cover in a trailing "id3 " chunk (APIC),
///   in place of any old LIST/INFO and id3 chunks; odd chunks keep their pad byte; the RIFF size is set again.
/// - MP3: an ID3v2.3 tag (TIT2, TPE1, TALB, TRCK n/of, TYER, COMM, APIC) in place of any ID3v2 tag at the start.
/// - FLAC: a VORBIS_COMMENT block after STREAMINFO and a PICTURE block (front cover) at the end, in place of the old
///   ones; the last-block flag is set again.
/// The new header is written first, then the audio is copied across in 1 MB pieces, so a large file never sits in memory.
/// Anything that does not read as that kind of file gives false (and nothing is left at the copy's path): the caller
/// then ships the file untagged.
enum AudioTags {
    /// The kinds that are tagged (by the file's first bytes, Offline.sniff); m4a, ogg and opus go as they are.
    static let kinds: Set<String> = ["wav", "mp3", "flac"]
    private static let piece: Int = 1 << 20

    /// A piece of the copy: bytes made here, or a stretch of the original file (offset, length).
    private enum Part {
        case bytes([UInt8])
        case range(UInt64, UInt64)
    }
    private struct Failed: Error {}

    private struct Reader {
        let h: FileHandle
        let size: UInt64
        /// Exactly n bytes at an offset, or nil.
        func read(_ at: UInt64, _ n: Int) -> [UInt8]? {
            if n == 0 { return [] }
            guard n > 0 else { return nil }
            let end: UInt64 = at + UInt64(n)
            guard end <= size else { return nil }
            do {
                try h.seek(toOffset: at)
                guard let d = try h.read(upToCount: n), d.count == n else { return nil }
                return [UInt8](d)
            } catch { return nil }
        }
    }

    /// A metadata block of a FLAC file: one kept from the original (at, len) or one made here (bytes).
    private struct Block {
        let type: UInt8
        let at: UInt64
        let len: UInt64
        let bytes: [UInt8]?
    }

    /// Writes a tagged copy of `src` to `dst`. kind: "wav", "mp3" or "flac". false: not tagged, nothing at `dst`.
    static func writeTagged(_ src: URL, kind: String, meta: AudioTagMeta, to dst: URL) -> Bool {
        let fm = FileManager.default
        try? fm.removeItem(at: dst)
        guard let input = try? FileHandle(forReadingFrom: src) else { return false }
        defer { try? input.close() }
        let size: UInt64
        do { size = try input.seekToEnd() } catch { return false }
        let r = Reader(h: input, size: size)
        var plan: [Part]? = nil
        switch kind.lowercased() {
        case "wav": plan = wavPlan(r, meta)
        case "mp3": plan = mp3Plan(r, meta)
        case "flac": plan = flacPlan(r, meta)
        default: plan = nil
        }
        guard let parts = plan else { return false }
        guard fm.createFile(atPath: dst.path, contents: nil) else { return false }
        let out: FileHandle
        do { out = try FileHandle(forWritingTo: dst) } catch {
            try? fm.removeItem(at: dst)
            return false
        }
        var ok = true
        do { try emit(parts, from: input, to: out) } catch { ok = false }
        do { try out.close() } catch { ok = false }
        if !ok { try? fm.removeItem(at: dst) }
        return ok
    }

    private static func emit(_ parts: [Part], from input: FileHandle, to out: FileHandle) throws {
        for p in parts {
            switch p {
            case .bytes(let b):
                if !b.isEmpty { try out.write(contentsOf: Data(b)) }
            case .range(let at, let len):
                try input.seek(toOffset: at)
                var left: UInt64 = len
                while left > 0 {
                    let n = Int(min(UInt64(piece), left))
                    let got: Int = try autoreleasepool { () throws -> Int in
                        guard let d = try input.read(upToCount: n), !d.isEmpty else { return 0 }
                        try out.write(contentsOf: d)
                        return d.count
                    }
                    if got == 0 { throw Failed() }
                    left -= UInt64(got)
                }
            }
        }
    }

    // MARK: WAV

    private static func wavPlan(_ r: Reader, _ t: AudioTagMeta) -> [Part]? {
        guard let head = r.read(0, 12), ascii(head, 0, 4) == "RIFF", ascii(head, 8, 4) == "WAVE" else { return nil }
        var parts: [Part] = [.bytes([])] // the RIFF header, set once the size is known
        var total: UInt64 = 12
        var o: UInt64 = 12
        var sawData = false
        var count = 0
        while o + 8 <= r.size {
            count += 1
            if count > 100_000 { return nil }
            guard let h = r.read(o, 8) else { return nil }
            let id: String = ascii(h, 0, 4)
            let sz = UInt64(readLE32(h, 4))
            let bodyEnd: UInt64 = o + 8 + sz
            // a chunk that runs past the end of the file: not read as a WAV (shipped untagged)
            if bodyEnd > r.size { return nil }
            var drop: Bool = id == "id3 " || id == "ID3 "
            if id == "LIST" && sz >= 4 {
                if let lt = r.read(o + 8, 4), ascii(lt, 0, 4) == "INFO" { drop = true }
            }
            if !drop {
                parts.append(.range(o, 8 + sz))
                total += 8 + sz
                // an odd chunk is followed by a pad byte (written here, so one missing at the end is put back)
                if sz % 2 == 1 {
                    parts.append(.bytes([0]))
                    total += 1
                }
                if id == "data" { sawData = true }
            }
            o = bodyEnd + sz % 2
        }
        guard sawData else { return nil }
        var info: [UInt8] = Array("INFO".utf8)
        info += riffSub("INAM", t.title)
        info += riffSub("IART", t.artist)
        info += riffSub("IPRD", t.album)
        info += riffSub("ITRK", String(t.n))
        if !t.year.isEmpty { info += riffSub("ICRD", t.year) }
        if !t.comment.isEmpty { info += riffSub("ICMT", t.comment) }
        info += riffSub("ISFT", "Compass")
        var list: [UInt8] = Array("LIST".utf8)
        list += le32(UInt32(info.count))
        list += info
        parts.append(.bytes(list))
        total += UInt64(list.count)
        // the cover rides in a trailing "id3 " chunk: a minimal ID3v2.3 tag with the APIC frame, padded to even
        if let a = t.art {
            let id3: [UInt8] = id3Tag(apicFrame(a))
            var ch: [UInt8] = Array("id3 ".utf8)
            ch += le32(UInt32(id3.count))
            ch += id3
            if id3.count % 2 == 1 { ch.append(0) }
            parts.append(.bytes(ch))
            total += UInt64(ch.count)
        }
        guard total - 8 <= UInt64(UInt32.max) else { return nil }
        var riff: [UInt8] = Array("RIFF".utf8)
        riff += le32(UInt32(total - 8))
        riff += Array("WAVE".utf8)
        parts[0] = .bytes(riff)
        return parts
    }

    /// One INFO entry: its id, the size, the text with a closing NUL, and a pad byte when that is odd.
    private static func riffSub(_ id: String, _ v: String) -> [UInt8] {
        var b: [UInt8] = Array(v.utf8)
        b.append(0)
        var c: [UInt8] = Array(id.utf8)
        c += le32(UInt32(b.count))
        c += b
        if b.count % 2 == 1 { c.append(0) }
        return c
    }

    // MARK: MP3

    private static func mp3Plan(_ r: Reader, _ t: AudioTagMeta) -> [Part]? {
        guard let h = r.read(0, 10) else { return nil }
        var start: UInt64 = 0
        if ascii(h, 0, 3) == "ID3" {
            let s0: Int = (Int(h[6] & 127) << 21) | (Int(h[7] & 127) << 14)
            let s1: Int = (Int(h[8] & 127) << 7) | Int(h[9] & 127)
            let hasFooter: Bool = h[3] == 4 && (h[5] & 0x10) != 0
            let footer: Int = hasFooter ? 10 : 0
            start = UInt64(10 + s0 + s1 + footer)
        } else {
            // no tag: it must start with an MPEG audio frame
            guard h[0] == 0xFF, (h[1] & 0xE0) == 0xE0 else { return nil }
        }
        if start > r.size { return nil }
        // a FLAC file with an ID3v2 tag in front reads as MP3 by its first bytes: it goes untagged
        if let m = r.read(start, 4), ascii(m, 0, 4) == "fLaC" { return nil }
        var body: [UInt8] = textFrame("TIT2", t.title)
        body += textFrame("TPE1", t.artist)
        body += textFrame("TALB", t.album)
        body += textFrame("TRCK", String(t.n) + "/" + String(t.of))
        if !t.year.isEmpty { body += textFrame("TYER", t.year) }
        if !t.comment.isEmpty { body += commFrame(t.comment) }
        if let a = t.art { body += apicFrame(a) }
        if body.count >= (1 << 28) { return nil }
        let rest: UInt64 = r.size - start
        return [.bytes(id3Tag(body)), .range(start, rest)]
    }

    /// An ID3v2.3 tag: "ID3", version 3.0, no flags, the size (syncsafe), then the frames.
    private static func id3Tag(_ body: [UInt8]) -> [UInt8] {
        var h: [UInt8] = [0x49, 0x44, 0x33, 3, 0, 0]
        h += syncsafe(body.count)
        h += body
        return h
    }

    private static func id3Frame(_ id: String, _ body: [UInt8]) -> [UInt8] {
        var f: [UInt8] = Array(id.utf8)
        f += be32(UInt32(body.count))
        f += [0, 0]
        f += body
        return f
    }

    /// A text frame in UTF-16 with a byte order mark (encoding 1), as the desktop writes it.
    private static func textFrame(_ id: String, _ v: String) -> [UInt8] {
        var b: [UInt8] = [1, 0xFF, 0xFE]
        b += utf16le(v)
        return id3Frame(id, b)
    }

    /// COMM: UTF-16, language "eng", an empty description, then the text.
    private static func commFrame(_ v: String) -> [UInt8] {
        var b: [UInt8] = [1]
        b += Array("eng".utf8)
        b += [0xFF, 0xFE, 0, 0, 0xFF, 0xFE]
        b += utf16le(v)
        return id3Frame("COMM", b)
    }

    /// APIC: encoding 0, the MIME type and a NUL, picture type 3 (front cover), an empty description, the picture.
    private static func apicFrame(_ a: AudioTagArt) -> [UInt8] {
        var b: [UInt8] = [0]
        b += Array(a.mime.utf8)
        b += [0, 3, 0]
        b += [UInt8](a.bytes)
        return id3Frame("APIC", b)
    }

    // MARK: FLAC

    private static func flacPlan(_ r: Reader, _ t: AudioTagMeta) -> [Part]? {
        guard let magic = r.read(0, 4), ascii(magic, 0, 4) == "fLaC" else { return nil }
        var o: UInt64 = 4
        var last = false
        var kept: [Block] = []
        var count = 0
        while !last {
            count += 1
            if count > 4096 { return nil }
            guard let h = r.read(o, 4) else { return nil }
            last = (h[0] & 0x80) != 0
            let type: UInt8 = h[0] & 0x7F
            if type == 127 { return nil }
            let l1: UInt64 = UInt64(h[1]) << 16
            let l2: UInt64 = UInt64(h[2]) << 8
            let len: UInt64 = l1 | l2 | UInt64(h[3])
            let end: UInt64 = o + 4 + len
            if end > r.size { return nil }
            // the old VORBIS_COMMENT (4) and PICTURE (6) blocks are replaced
            if type != 4 && type != 6 { kept.append(Block(type: type, at: o + 4, len: len, bytes: nil)) }
            o = end
        }
        guard let first = kept.first, first.type == 0 else { return nil }
        var cm: [String] = ["TITLE=" + t.title, "ARTIST=" + t.artist, "ALBUM=" + t.album]
        cm.append("TRACKNUMBER=" + String(t.n))
        cm.append("TRACKTOTAL=" + String(t.of))
        if !t.year.isEmpty { cm.append("DATE=" + t.year) }
        if !t.comment.isEmpty { cm.append("COMMENT=" + t.comment) }
        var vc: [UInt8] = vstr("Compass")
        vc += le32(UInt32(cm.count))
        for s in cm { vc += vstr(s) }
        if vc.count > 0xFFFFFF { return nil }
        var blocks: [Block] = [first, Block(type: 4, at: 0, len: UInt64(vc.count), bytes: vc)]
        blocks += kept.dropFirst()
        if let a = t.art {
            // METADATA_BLOCK_PICTURE, all big-endian: type 3 (front cover), MIME, empty description, width, height,
            // colour depth, number of colours, the picture
            let mime: [UInt8] = Array(a.mime.utf8)
            var pic: [UInt8] = be32(3)
            pic += be32(UInt32(mime.count))
            pic += mime
            pic += be32(0)
            pic += be32(UInt32(max(0, a.w)))
            pic += be32(UInt32(max(0, a.h)))
            pic += be32(24)
            pic += be32(0)
            pic += be32(UInt32(a.bytes.count))
            pic += [UInt8](a.bytes)
            if pic.count <= 0xFFFFFF { blocks.append(Block(type: 6, at: 0, len: UInt64(pic.count), bytes: pic)) }
        }
        var parts: [Part] = [.bytes(Array("fLaC".utf8))]
        for (i, b) in blocks.enumerated() {
            let flag: UInt8 = i == blocks.count - 1 ? 0x80 : 0
            let n = Int(b.len)
            let head: [UInt8] = [flag | b.type, UInt8((n >> 16) & 255), UInt8((n >> 8) & 255), UInt8(n & 255)]
            parts.append(.bytes(head))
            if let bytes = b.bytes {
                parts.append(.bytes(bytes))
            } else {
                parts.append(.range(b.at, b.len))
            }
        }
        let rest: UInt64 = r.size - o
        parts.append(.range(o, rest))
        return parts
    }

    /// A Vorbis comment string: its length (32-bit little-endian), then UTF-8.
    private static func vstr(_ s: String) -> [UInt8] {
        let b: [UInt8] = Array(s.utf8)
        var out: [UInt8] = le32(UInt32(b.count))
        out += b
        return out
    }

    // MARK: bytes

    private static func le32(_ v: UInt32) -> [UInt8] {
        [UInt8(truncatingIfNeeded: v), UInt8(truncatingIfNeeded: v >> 8), UInt8(truncatingIfNeeded: v >> 16), UInt8(truncatingIfNeeded: v >> 24)]
    }
    private static func be32(_ v: UInt32) -> [UInt8] {
        [UInt8(truncatingIfNeeded: v >> 24), UInt8(truncatingIfNeeded: v >> 16), UInt8(truncatingIfNeeded: v >> 8), UInt8(truncatingIfNeeded: v)]
    }
    private static func syncsafe(_ v: Int) -> [UInt8] {
        [UInt8((v >> 21) & 127), UInt8((v >> 14) & 127), UInt8((v >> 7) & 127), UInt8(v & 127)]
    }
    private static func readLE32(_ b: [UInt8], _ o: Int) -> UInt32 {
        let b0 = UInt32(b[o])
        let b1: UInt32 = UInt32(b[o + 1]) << 8
        let b2: UInt32 = UInt32(b[o + 2]) << 16
        let b3: UInt32 = UInt32(b[o + 3]) << 24
        return b0 | b1 | b2 | b3
    }
    private static func readBE32(_ b: [UInt8], _ o: Int) -> UInt32 {
        let b0: UInt32 = UInt32(b[o]) << 24
        let b1: UInt32 = UInt32(b[o + 1]) << 16
        let b2: UInt32 = UInt32(b[o + 2]) << 8
        let b3 = UInt32(b[o + 3])
        return b0 | b1 | b2 | b3
    }
    private static func ascii(_ b: [UInt8], _ o: Int, _ n: Int) -> String {
        guard o >= 0, b.count >= o + n else { return "" }
        return String(decoding: b[o..<(o + n)], as: UTF8.self)
    }
    private static func utf16le(_ s: String) -> [UInt8] {
        var out: [UInt8] = []
        for u in s.utf16 {
            out.append(UInt8(truncatingIfNeeded: u))
            out.append(UInt8(truncatingIfNeeded: u >> 8))
        }
        return out
    }

    // MARK: self-check

    #if DEBUG
    /// Builds a tiny WAV, MP3 and FLAC (each with an old tag to replace), tags them and reads the fields back.
    static func selfCheck() -> Bool {
        let fm = FileManager.default
        let dir: URL = fm.temporaryDirectory.appendingPathComponent("tag-check-" + UUID().uuidString, isDirectory: true)
        do { try fm.createDirectory(at: dir, withIntermediateDirectories: true) } catch { return false }
        defer { try? fm.removeItem(at: dir) }
        let art = AudioTagArt(bytes: Data([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]), mime: "image/jpeg", w: 1, h: 1)
        let meta = AudioTagMeta(n: 1, of: 2, title: "Title \u{00E9}", artist: "Artist", album: "Album", year: "2026", comment: "From X on Compass", art: art)
        let wav: Bool = checkWAV(dir, meta)
        let mp3: Bool = checkMP3(dir, meta)
        let flac: Bool = checkFLAC(dir, meta)
        return wav && mp3 && flac
    }

    private static func roundTrip(_ dir: URL, _ name: String, _ bytes: [UInt8], _ kind: String, _ meta: AudioTagMeta) -> [UInt8]? {
        let src: URL = dir.appendingPathComponent(name)
        let dst: URL = dir.appendingPathComponent("tagged-" + name)
        do { try Data(bytes).write(to: src) } catch { return nil }
        guard writeTagged(src, kind: kind, meta: meta, to: dst) else { return nil }
        guard let d = try? Data(contentsOf: dst) else { return nil }
        return [UInt8](d)
    }

    private static func contains(_ b: [UInt8], _ s: String) -> Bool {
        let n: [UInt8] = Array(s.utf8)
        guard !n.isEmpty, b.count >= n.count else { return false }
        for i in 0...(b.count - n.count) {
            if Array(b[i..<(i + n.count)]) == n { return true }
        }
        return false
    }

    private static func checkWAV(_ dir: URL, _ meta: AudioTagMeta) -> Bool {
        let audio: [UInt8] = [1, 2, 3] // odd: a pad byte follows
        var fmtBody: [UInt8] = [1, 0, 1, 0]
        fmtBody += le32(8000)
        fmtBody += le32(8000)
        fmtBody += [1, 0, 8, 0]
        var oldInfo: [UInt8] = Array("INFO".utf8)
        oldInfo += riffSub("INAM", "Old")
        var w: [UInt8] = Array("WAVE".utf8)
        w += Array("fmt ".utf8)
        w += le32(UInt32(fmtBody.count))
        w += fmtBody
        w += Array("LIST".utf8)
        w += le32(UInt32(oldInfo.count))
        w += oldInfo
        w += Array("data".utf8)
        w += le32(UInt32(audio.count))
        w += audio
        w += [0]
        var file: [UInt8] = Array("RIFF".utf8)
        file += le32(UInt32(w.count))
        file += w
        guard let out = roundTrip(dir, "a.wav", file, "wav", meta), out.count >= 12 else { return false }
        guard ascii(out, 0, 4) == "RIFF", ascii(out, 8, 4) == "WAVE", Int(readLE32(out, 4)) == out.count - 8 else { return false }
        var o = 12
        var infos = 0
        var title = ""
        var track = ""
        var data: [UInt8] = []
        var cover = false
        while o + 8 <= out.count {
            let id: String = ascii(out, o, 4)
            let sz = Int(readLE32(out, o + 4))
            guard o + 8 + sz <= out.count else { return false }
            let body: [UInt8] = Array(out[(o + 8)..<(o + 8 + sz)])
            if id == "data" { data = body }
            if id == "id3 " { cover = ascii(body, 0, 3) == "ID3" && contains(body, "APIC") }
            if id == "LIST" && ascii(body, 0, 4) == "INFO" {
                infos += 1
                var p = 4
                while p + 8 <= body.count {
                    let sid: String = ascii(body, p, 4)
                    let ssz = Int(readLE32(body, p + 4))
                    guard ssz >= 1, p + 8 + ssz <= body.count else { return false }
                    let text = String(decoding: body[(p + 8)..<(p + 7 + ssz)], as: UTF8.self)
                    if sid == "INAM" { title = text }
                    if sid == "ITRK" { track = text }
                    p += 8 + ssz + ssz % 2
                }
            }
            o += 8 + sz + sz % 2
        }
        let fields: Bool = infos == 1 && title == meta.title && track == "1"
        return fields && data == audio && cover && o == out.count
    }

    private static func utf16Text(_ b: [UInt8]?) -> String? {
        guard let b, b.count >= 3, b[0] == 1, b[1] == 0xFF, b[2] == 0xFE else { return nil }
        return String(data: Data(b[3...]), encoding: .utf16LittleEndian)
    }

    private static func checkMP3(_ dir: URL, _ meta: AudioTagMeta) -> Bool {
        let audio: [UInt8] = [0xFF, 0xFB, 0x90, 0x00, 9, 9, 9, 9]
        var file: [UInt8] = id3Tag(textFrame("TIT2", "Old"))
        file += audio
        guard let out = roundTrip(dir, "a.mp3", file, "mp3", meta), out.count > 10 else { return false }
        guard ascii(out, 0, 3) == "ID3", out[3] == 3 else { return false }
        let s0: Int = (Int(out[6]) << 21) | (Int(out[7]) << 14)
        let s1: Int = (Int(out[8]) << 7) | Int(out[9])
        let end: Int = 10 + s0 + s1
        guard end <= out.count else { return false }
        var frames: [String: [UInt8]] = [:]
        var p = 10
        while p + 10 <= end {
            let id: String = ascii(out, p, 4)
            let sz = Int(readBE32(out, p + 4))
            guard sz > 0, p + 10 + sz <= end else { return false }
            frames[id] = Array(out[(p + 10)..<(p + 10 + sz)])
            p += 10 + sz
        }
        let rest: [UInt8] = Array(out[end...])
        let titleOK: Bool = utf16Text(frames["TIT2"]) == meta.title
        let trackOK: Bool = utf16Text(frames["TRCK"]) == "1/2"
        let yearOK: Bool = utf16Text(frames["TYER"]) == meta.year
        let extraOK: Bool = frames["APIC"] != nil && frames["COMM"] != nil
        return titleOK && trackOK && yearOK && extraOK && rest == audio
    }

    private static func checkFLAC(_ dir: URL, _ meta: AudioTagMeta) -> Bool {
        var info: [UInt8] = Array(repeating: 0, count: 34)
        info[10] = 0x0A
        var oldVorbis: [UInt8] = vstr("old")
        oldVorbis += le32(1)
        oldVorbis += vstr("TITLE=Old")
        let audio: [UInt8] = [0xFF, 0xF8, 1, 2, 3]
        var file: [UInt8] = Array("fLaC".utf8)
        file += [0x00, 0, 0, 34]
        file += info
        file += [0x04, 0, 0, UInt8(oldVorbis.count)]
        file += oldVorbis
        file += [0x81, 0, 0, 4]
        file += [0, 0, 0, 0]
        file += audio
        guard let out = roundTrip(dir, "a.flac", file, "flac", meta), out.count > 4 else { return false }
        guard ascii(out, 0, 4) == "fLaC" else { return false }
        var o = 4
        var types: [UInt8] = []
        var lastAt: [Int] = []
        var vorbis: [UInt8] = []
        var last = false
        while !last {
            guard o + 4 <= out.count else { return false }
            last = (out[o] & 0x80) != 0
            let type: UInt8 = out[o] & 0x7F
            let l0: Int = Int(out[o + 1]) << 16
            let l1: Int = Int(out[o + 2]) << 8
            let len: Int = l0 | l1 | Int(out[o + 3])
            guard o + 4 + len <= out.count else { return false }
            if last { lastAt.append(types.count) }
            types.append(type)
            if type == 4 { vorbis = Array(out[(o + 4)..<(o + 4 + len)]) }
            o += 4 + len
        }
        let rest: [UInt8] = Array(out[o...])
        let shapeOK: Bool = types == [0, 4, 1, 6] && lastAt == [3]
        let fieldsOK: Bool = contains(vorbis, "TITLE=" + meta.title) && contains(vorbis, "TRACKTOTAL=2") && !contains(vorbis, "TITLE=Old")
        return shapeOK && fieldsOK && rest == audio
    }
    #endif
}
