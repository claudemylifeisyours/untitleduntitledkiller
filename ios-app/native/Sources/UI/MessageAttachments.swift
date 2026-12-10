import SwiftUI
import UIKit
import AVKit
import PhotosUI
import UniformTypeIdentifiers

/// Everything a message can carry besides text, exactly as the desktop app and the phone web app send it (index.html msgParse,
/// mobile.js wmParse and wmSendNow), so a chat reads the same on every device:
///  - img: a photo { id, k, size, cs, hash, type, w, h }
///  - file: { id, k, size, cs, hash, kind: 'file' | 'audio', type, name, dur (songs) }; a video is a file with a video type;
///    a file over 25 MB is shared from the sender's cloud instead: { ref, size, type, name, kind: 'file' } (not end-to-end encrypted)
///  - voice: { id, k, size, cs, hash, type, dur, wave }
///  - poll: { q, opts, multi }, answered by messages of kind 'vote' { to, opts }
///  - collab: a project or folder sent for collaboration (made on the desktop), accepted or declined here
///  - reply { id, sender, snippet } and fwd { name, at }; reactions are messages of kind 'react' { to, e, on }
/// Every attachment is encrypted on this phone before it leaves (E2E.encryptAttachment, a fresh key per file) and the key
/// travels only inside the end-to-end encrypted message.

// MARK: - What a message carries

struct MsgFile: Equatable {
    var id: String
    /// An end-to-end encrypted attachment.
    var att: E2E.AttRef?
    /// A file shared from the sender's cloud (over 25 MB): opened through a short signed link.
    var cloud: String?
    /// file, audio or voice
    var kind: String
    var name: String
    var type: String
    var size: Int
    var dur: Double?
    var wave: [Int] = []

    var isVideo: Bool {
        kind == "file" && (type.range(of: "^video/(mp4|webm|ogg|quicktime|x-m4v)$", options: [.regularExpression, .caseInsensitive]) != nil
            || name.range(of: "\\.(mp4|m4v|webm|mov|ogv)$", options: [.regularExpression, .caseInsensitive]) != nil)
    }
    /// WebM and Ogg (what browsers record voice messages in) do not play on iPhone.
    var playsHere: Bool {
        type.range(of: "(webm|ogg)", options: [.regularExpression, .caseInsensitive]) == nil
            && name.range(of: "\\.(webm|ogg|opus|ogv)$", options: [.regularExpression, .caseInsensitive]) == nil
    }

    static func audType(_ t: Any?, _ name: String) -> String {
        if let t = t as? String, t.range(of: "^audio/[\\w.+-]{1,40}$", options: .regularExpression) != nil { return t }
        let ext = (name as NSString).pathExtension.lowercased()
        return ["mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac", "wav": "audio/wav", "flac": "audio/flac", "ogg": "audio/ogg", "opus": "audio/ogg", "aif": "audio/aiff", "aiff": "audio/aiff"][ext] ?? "audio/mpeg"
    }
    static func safeName(_ s: String, _ fallback: String) -> String {
        let n = String(s.map { c -> Character in
            if let a = c.asciiValue, a < 32 || "\\/:*?\"<>|".contains(c) { return "_" }
            return c
        }.prefix(200))
        return n.isEmpty ? fallback : n
    }

    static func parse(_ f: [String: Any]) -> MsgFile? {
        let isFile = (f["kind"] as? String) == "file"
        if isFile, let r = f["ref"] as? String, r.range(of: "^[A-Za-z0-9_-]{16,40}$", options: .regularExpression) != nil, let size = MsgPlain.num(f["size"]), size >= 0 {
            var type = (f["type"] as? String) ?? ""
            if type.range(of: "^[\\w.+-]{1,40}/[\\w.+-]{1,80}$", options: .regularExpression) == nil { type = "application/octet-stream" }
            return MsgFile(id: r, att: nil, cloud: r, kind: "file", name: safeName((f["name"] as? String) ?? "", "File"), type: type, size: Int(size))
        }
        guard let a = MsgPlain.ref(f, name: isFile ? "File" : "Song") else { return nil }
        if isFile { return MsgFile(id: a.id, att: a, kind: "file", name: safeName((f["name"] as? String) ?? "", "File"), type: a.type, size: a.size) }
        let name = String(((f["name"] as? String) ?? "Song").filter { ($0.asciiValue ?? 32) >= 32 }.prefix(200))
        let d = MsgPlain.num(f["dur"])
        return MsgFile(id: a.id, att: a, kind: "audio", name: name.isEmpty ? "Song" : name, type: audType(f["type"], name), size: a.size, dur: d.flatMap { $0 > 0 ? $0 : nil })
    }

    static func parseVoice(_ v: [String: Any]) -> MsgFile? {
        guard let a = MsgPlain.ref(v, name: "Voice message") else { return nil }
        let t = (v["type"] as? String) ?? ""
        let type = t.range(of: "^audio/(webm|ogg|mp4)", options: .regularExpression) != nil ? String(t.prefix(60)) : "audio/webm"
        let wave = ((v["wave"] as? [Any]) ?? []).prefix(64).map { max(0, min(100, Int(MsgPlain.num($0) ?? 0))) }
        return MsgFile(id: a.id, att: a, kind: "voice", name: "Voice message", type: type, size: a.size, dur: MsgPlain.num(v["dur"]).flatMap { $0 > 0 ? min(3600, $0) : nil }, wave: wave)
    }

    /// The name of the decrypted copy on this phone: the extension tells the player what it holds.
    var localName: String {
        if kind == "voice" { return "Voice message." + (type.contains("mp4") ? "m4a" : type.contains("ogg") ? "ogg" : "webm") }
        if !(name as NSString).pathExtension.isEmpty { return name }
        let ext = ["audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/wav": "wav", "audio/flac": "flac", "audio/aiff": "aiff",
                   "video/mp4": "mp4", "video/quicktime": "mov", "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf"][type.lowercased()]
            ?? UTType(mimeType: type)?.preferredFilenameExtension
        return ext.map { name + "." + $0 } ?? name
    }
}

struct MsgPoll: Equatable { var q: String; var opts: [String]; var multi: Bool }
struct MsgReact: Equatable { var to: String; var e: String; var on: Bool }
struct MsgVote: Equatable { var to: String; var opts: [Int] }

/// A project or folder sent for collaboration from the desktop (index.html msgParse collab).
struct MsgCollab: Equatable {
    var inv = "", pid = "", project = "", role = "", owner = "", kind = "project", note = "", code = "", mode = "", version = ""
    var cover: Data?
    var wav = 0, zip = 0, projects = 0
    var info = false, upd = false
    var files: [String] = []

    static func parse(_ c: [String: Any]) -> MsgCollab {
        func s(_ k: String, _ n: Int) -> String { String(((c[k] as? String) ?? "").prefix(n)) }
        let inc = (c["inc"] as? [String: Any]) ?? [:]
        func n(_ k: String) -> Int { max(0, min(9999, Int(MsgPlain.num(inc[k]) ?? 0))) }
        var x = MsgCollab(inv: s("inv", 64), pid: s("pid", 64), project: s("project", 200), role: s("role", 40), owner: s("owner", 80),
                          kind: (c["kind"] as? String) == "folder" ? "folder" : "project", note: s("note", 160))
        if let code = c["code"] as? String, code.range(of: "^[A-Za-z0-9_-]{8,64}$", options: .regularExpression) != nil { x.code = code }
        x.mode = (c["mode"] as? String) == "copy" ? "copy" : (c["mode"] as? String) == "live" ? "live" : ""
        if let v = c["ver"] as? [String: Any] { x.version = String(((v["tag"] as? String) ?? "").prefix(40)) }
        if let cv = c["cover"] as? String, cv.range(of: "^data:image/jpeg;base64,[A-Za-z0-9+/=]{20,13000}$", options: .regularExpression) != nil {
            x.cover = Data(base64Encoded: String(cv.dropFirst("data:image/jpeg;base64,".count)))
        }
        x.wav = n("wav"); x.zip = n("zip"); x.projects = n("projects"); x.info = (inc["info"] as? Bool) == true
        x.files = ((c["files"] as? [Any]) ?? []).prefix(4).compactMap { ($0 as? String).map { String($0.prefix(120)) } }
        x.upd = (c["upd"] as? Bool) == true
        return x
    }

    /// What is inside, as on the desktop card.
    var chips: [String] {
        var out: [String] = []
        if !role.isEmpty && role != "Shared project" { out.append("As " + role) }
        if projects > 0 { out.append(projects == 1 ? "1 project" : "\(projects) projects") }
        if wav > 0 { out.append(wav == 1 ? "1 song (WAV)" : "\(wav) songs (WAV)") }
        if zip > 0 { out.append("Zipped loop package") }
        out += files
        if info { out.append("Song details") }
        if !version.isEmpty { out.append("Version " + version) }
        if mode == "live" { out.append("Live") } else if mode == "copy" { out.append("Copy") }
        return out
    }
}

/// A message on its way out with an attachment.
struct MsgOutgoing: Identifiable, Equatable {
    var id = UUID().uuidString
    var chatId: String
    var text = ""
    var label = ""
    var symbol = "doc"
    /// 0...1 while uploading; nil while it is being prepared (no measurable progress).
    var progress: Double?
    var failed: String?
    var thumb: UIImage?
}

struct MsgLinkCard: Equatable, Identifiable { var id: String { kind + "|" + title }; var title: String; var artist: String; var kind: String; var cover: URL?
    /// the link lets people copy it (allowAdd), it isn't a live album, and it isn't your own link
    var canAdd = false }
enum MsgLinkState: Equatable { case loading, off, ready(MsgLinkCard) }

/// Reactions and votes, counted from the hidden messages of a chat (mobile.js wmTally).
struct MsgTally {
    struct Chip: Equatable { var e: String; var who: Set<String> }
    var rx: [String: [Chip]] = [:]
    var votes: [String: [String: [Int]]] = [:]
}

/// What the attach key hands to the store.
enum MsgPick {
    case photo(Data, w: Int, h: Int, preview: UIImage)
    case file(URL, name: String, type: String, audio: Bool, dur: Double?)
    case voice(URL, dur: Double, wave: [Int])
}

/// Upload progress of one PUT (URLSession calls it on its own queue).
private final class MsgUploadWatcher: NSObject, URLSessionTaskDelegate {
    let report: (Double) -> Void
    init(_ r: @escaping (Double) -> Void) { report = r }
    func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64, totalBytesExpectedToSend: Int64) {
        guard totalBytesExpectedToSend > 0 else { return }
        report(Double(totalBytesSent) / Double(totalBytesExpectedToSend))
    }
}

// MARK: - The store: sending, fetching, reacting, voting, invites

extension MessagesStore {
    /// The server takes 25 MB of ciphertext; encryption adds 16 bytes a megabyte (mobile.js WM_MAXF).
    static let maxAttachment = 25 * 1024 * 1024 - 64 * 1024

    private var filesDir: URL { FileManager.default.temporaryDirectory.appendingPathComponent("messages-files", isDirectory: true) }
    private func pathEnc(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    /// Decrypted copies go when Messages closes (the one playing stays until the next time).
    func clearFiles() {
        let playing = Player.shared.current?.id
        for (id, u) in fileURLs where playing != "msg:" + id && u.isFileURL && u.deletingLastPathComponent().deletingLastPathComponent().standardizedFileURL == filesDir.standardizedFileURL {
            try? FileManager.default.removeItem(at: u.deletingLastPathComponent())
        }
        fileURLs = fileURLs.filter { playing == "msg:" + $0.key }
        fileFailed = [:]
    }

    private func keep(_ data: Data?, copying src: URL? = nil, id: String, name: String) throws -> URL {
        let dir = filesDir.appendingPathComponent(id, isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let dst = dir.appendingPathComponent(MsgFile.safeName(name, "File"))
        try? FileManager.default.removeItem(at: dst)
        if let data { try data.write(to: dst, options: [.atomic, .completeFileProtection]) }
        else if let src { try FileManager.default.copyItem(at: src, to: dst) }
        return dst
    }

    static func fetchError(_ e: Error) -> String {
        if let f = e as? API.Failure, f.status == 410 || f.message.localizedCaseInsensitiveContains("expired") { return "This file has expired. Files sent in chats are kept for one week." }
        if let f = e as? API.Failure, f.status == 404 { return "This file is no longer available." }
        if let f = e as? E2E.Failure, f.message.localizedCaseInsensitiveContains("damaged") { return "This file is damaged and could not be opened." }
        if let f = e as? E2E.Failure { return f.message }
        return "The file could not be downloaded. Check your connection and try again."
    }

    /// A file to play, watch or share: decrypted into this app's temporary folder, or (shared from a cloud) a short signed link.
    func fileURL(_ f: MsgFile, chatId: String, download: Bool = false) async throws -> URL {
        if let u = fileURLs[f.id], FileManager.default.fileExists(atPath: u.path) { return u }
        fileBusy.insert(f.id)
        defer { fileBusy.remove(f.id) }
        do {
            if let r = f.cloud {
                let j = try await API.json("/v1/msg/chats/\(pathEnc(chatId))/ref/\(pathEnc(r))/link")
                guard let p = j["url"] as? String else { throw E2E.Failure("The file could not be opened.") }
                let remote = API.url(p)
                guard download, var c = URLComponents(url: remote, resolvingAgainstBaseURL: true) else { return remote }
                c.queryItems = (c.queryItems ?? []) + [URLQueryItem(name: "dl", value: "1")]
                let (tmp, resp) = try await URLSession.shared.download(from: c.url ?? remote)
                if let h = resp as? HTTPURLResponse, !(200..<300).contains(h.statusCode) {
                    throw h.statusCode == 410 ? E2E.Failure("The sender removed this file from their cloud.") : E2E.Failure("The file could not be downloaded. Check your connection and try again.")
                }
                let u = try keep(nil, copying: tmp, id: f.id, name: f.localName)
                fileURLs[f.id] = u; fileFailed[f.id] = nil
                return u
            }
            guard let a = f.att else { throw E2E.Failure("This file is no longer available.") }
            let blob = try await API.raw("/v1/msg/chats/\(pathEnc(chatId))/att/\(pathEnc(a.id))")
            let data = try await Task.detached(priority: .userInitiated) { try E2E.decryptAttachment(blob, a) }.value
            let u = try keep(data, id: f.id, name: f.localName)
            fileURLs[f.id] = u; fileFailed[f.id] = nil
            return u
        } catch {
            let m = Self.fetchError(error)
            fileFailed[f.id] = m
            throw E2E.Failure(m)
        }
    }

    /// Encrypt on this phone, then PUT the ciphertext (with progress). Returns the reference the message carries.
    private func uploadEncrypted(_ data: Data, chatId: String, progress: @escaping @MainActor (Double) -> Void) async throws -> [String: Any] {
        let x = try await Task.detached(priority: .userInitiated) { try E2E.encryptAttachment(data) }.value
        var req = URLRequest(url: API.url("/v1/msg/chats/\(pathEnc(chatId))/att"))
        req.httpMethod = "PUT"
        req.timeoutInterval = 300
        req.setValue("Bearer " + (try await Auth.shared.token()), forHTTPHeaderField: "Authorization")
        req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        let watcher = MsgUploadWatcher { p in Task { @MainActor in progress(p) } }
        let (d, resp) = try await URLSession.shared.upload(for: req, from: x.blob, delegate: watcher)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let j = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any]) ?? [:]
        guard (200..<300).contains(code), let att = j["att"] as? String else {
            throw API.Failure(message: (j["error"] as? String) ?? "The Compass server answered \(code)", status: code)
        }
        return ["id": att, "k": x.k, "size": x.size, "cs": x.cs, "hash": x.hash]
    }

    /// A file over 25 MB (msgUpBig on the desktop): uploaded to the sender's own cloud, then shared into the chat by reference.
    private func shareFromCloud(_ url: URL, name: String, type: String, chatId: String) async throws -> String {
        let clean = name.replacingOccurrences(of: "[^A-Za-z0-9._-]+", with: "_", options: .regularExpression)
        let key = "chat-" + String(Int64(Date().timeIntervalSince1970 * 1000), radix: 36) + Edits.newId(6).lowercased() + "-" + String((clean.isEmpty ? "file" : clean).suffix(100))
        try await API.upload(key: key, file: url, type: type)
        let j = try await API.json("/v1/msg/chats/\(pathEnc(chatId))/cloudref", body: ["key": key, "name": name])
        guard let ref = j["ref"] as? String else { throw E2E.Failure("The file could not be shared.") }
        return ref
    }

    private func outUpdate(_ chatId: String, _ id: String, _ f: (inout MsgOutgoing) -> Void) {
        guard var l = outgoing[chatId], let i = l.firstIndex(where: { $0.id == id }) else { return }
        f(&l[i]); outgoing[chatId] = l
    }
    func dismissOutgoing(_ o: MsgOutgoing) { outgoing[o.chatId]?.removeAll { $0.id == o.id }; outgoingPicks[o.id] = nil }
    func canRetry(_ o: MsgOutgoing) -> Bool { outgoingPicks[o.id] != nil }
    /// Send a failed attachment again, from the same pick and caption.
    func retryOutgoing(_ o: MsgOutgoing) {
        guard let p = outgoingPicks[o.id] else { return }
        outUpdate(o.chatId, o.id) { $0.failed = nil; $0.progress = 0 }
        Task { await deliver(p.0, text: p.1, oid: o.id, chatId: o.chatId) }
    }

    private func describe(_ pick: MsgPick, chatId: String, text: String) -> MsgOutgoing {
        var o = MsgOutgoing(chatId: chatId, text: text, progress: 0)
        switch pick {
        case .photo(_, _, _, let p): o.label = "Photo"; o.symbol = "photo"; o.thumb = p
        case .file(_, let name, let type, let audio, _): o.label = name; o.symbol = audio ? "music.note" : type.hasPrefix("video/") ? "film" : "doc"
        case .voice(_, let d, _): o.label = "Voice message (" + clock(d) + ")"; o.symbol = "waveform"
        }
        return o
    }

    /// Send a photo, a video, any file, a song or a voice message (with an optional caption).
    func sendPick(_ pick: MsgPick, text: String = "", to chatId: String) {
        let o = describe(pick, chatId: chatId, text: text)
        outgoing[chatId, default: []].append(o)
        Task { await deliver(pick, text: text, oid: o.id, chatId: chatId) }
    }

    /// A song from the Library: its streaming copy (MP3) when there is one, as the desktop and the phone web app send it.
    /// A song of a Store album bought from someone else never goes whole: a 30-second preview, with a link to the album
    /// in the Store (owner, Dec 7). The artist's own released songs go whole (sendSong).
    func sendPreview(_ o: Owned, n: Int, file: String, to chatId: String) {
        let title = o.songTitle(file)
        let out = MsgOutgoing(chatId: chatId, label: title, symbol: "music.note", progress: nil)
        outgoing[chatId, default: []].append(out)
        Task {
            do {
                var src = try await Offline.item(o, file: file, n: n).resolve()
                if !src.isFileURL { // a streaming link: fetched first, the cut needs the whole file
                    let (tmp, resp) = try await URLSession.shared.download(from: src)
                    if let h = resp as? HTTPURLResponse, !(200..<300).contains(h.statusCode) { throw E2E.Failure("The song could not be downloaded.") }
                    let named = tmp.appendingPathExtension((file as NSString).pathExtension.isEmpty ? "mp3" : (file as NSString).pathExtension)
                    try FileManager.default.moveItem(at: tmp, to: named); src = named
                }
                let name = MsgFile.safeName(title, "Song") + " (preview).m4a"
                let dst = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + name)
                let asset = AVURLAsset(url: src)
                let len = try await asset.load(.duration).seconds
                guard let ex = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else { throw E2E.Failure("The preview could not be made.") }
                let from = len > 60 ? min(45, len - 30) : 0 // from a little way in, past the intro
                ex.outputURL = dst; ex.outputFileType = .m4a
                ex.timeRange = CMTimeRange(start: CMTime(seconds: from, preferredTimescale: 600), duration: CMTime(seconds: min(30, len), preferredTimescale: 600))
                await ex.export()
                guard ex.status == .completed else { throw E2E.Failure("The preview could not be made.") }
                let store = API.url("/app").absoluteString + "#/album/" + (o.release.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? o.release)
                let text = "Preview · " + title + (o.artist.isEmpty ? "" : " · " + o.artist) + "\n" + store
                await deliver(.file(dst, name: name, type: "audio/mp4", audio: true, dur: min(30, len)), text: text, oid: out.id, chatId: chatId)
            } catch {
                outUpdate(chatId, out.id) { $0.failed = "The preview was not sent. " + Self.fetchError(error) }
            }
        }
    }

    func sendSong(_ t: Track, to chatId: String) {
        let o = MsgOutgoing(chatId: chatId, label: t.title, symbol: "music.note", progress: nil)
        outgoing[chatId, default: []].append(o)
        Task {
            do {
                let key = t.fileKey
                var src: URL
                var ext = t.ext.isEmpty ? "mp3" : t.ext.lowercased()
                if let f = Offline.shared.file(key) ?? LocalFiles.file(key) { src = f; if !f.pathExtension.isEmpty { ext = f.pathExtension.lowercased() } }
                else {
                    guard let u = await Library.shared.links([key], play: true)[key] else { throw E2E.Failure("This song is not in your cloud yet.") }
                    let (tmp, resp) = try await URLSession.shared.download(from: u)
                    if let h = resp as? HTTPURLResponse, !(200..<300).contains(h.statusCode) { throw E2E.Failure("The song could not be downloaded.") }
                    if (resp.mimeType ?? "").contains("mpeg") || u.path.lowercased().hasSuffix(".mp3") { ext = "mp3" }
                    src = tmp
                }
                let name = MsgFile.safeName(t.title, "Song") + "." + ext
                let dst = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + name)
                try FileManager.default.copyItem(at: src, to: dst)
                await deliver(.file(dst, name: name, type: MsgFile.audType(nil, name), audio: true, dur: t.dur > 0 ? t.dur : nil), text: "", oid: o.id, chatId: chatId)
            } catch {
                outUpdate(chatId, o.id) { $0.failed = "The song was not sent. " + Self.fetchError(error) }
            }
        }
    }

    private func deliver(_ pick: MsgPick, text: String, oid: String, chatId: String) async {
        let prog: @MainActor (Double) -> Void = { [weak self] p in self?.outUpdate(chatId, oid) { $0.progress = min(p, 0.99) } }
        outgoingPicks[oid] = (pick, text)
        do {
            var body: [String: Any] = ["text": text]
            var atts: [String]?
            switch pick {
            case .photo(let data, let w, let h, let preview):
                guard data.count <= Self.maxAttachment else { throw E2E.Failure("This photo is larger than 25 MB.") }
                outUpdate(chatId, oid) { $0.progress = 0 }
                var up = try await uploadEncrypted(data, chatId: chatId, progress: prog)
                let id = up["id"] as? String ?? ""
                up["type"] = "image/jpeg"; up["w"] = w; up["h"] = h
                body["img"] = up; atts = [id]
                images[id] = UIImage(data: data) ?? preview
            case .file(let url, let name, let type, let audio, let dur):
                let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                guard size > 0 else { throw E2E.Failure("This file is empty.") }
                if size > Self.maxAttachment {
                    outUpdate(chatId, oid) { $0.progress = nil }
                    let ref = try await shareFromCloud(url, name: name, type: type, chatId: chatId)
                    body["file"] = ["id": ref, "ref": ref, "size": size, "type": type, "name": name, "kind": "file"] as [String: Any]
                } else {
                    outUpdate(chatId, oid) { $0.progress = 0 }
                    let data = try Data(contentsOf: url)
                    var up = try await uploadEncrypted(data, chatId: chatId, progress: prog)
                    let id = up["id"] as? String ?? ""
                    up["kind"] = audio ? "audio" : "file"; up["type"] = type; up["name"] = name
                    if audio, let dur, dur > 0 { up["dur"] = (dur * 10).rounded() / 10 }
                    body["file"] = up; atts = [id]
                    if let u = try? keep(nil, copying: url, id: id, name: name) { fileURLs[id] = u }
                }
            case .voice(let url, let dur, let wave):
                outUpdate(chatId, oid) { $0.progress = 0 }
                let data = try Data(contentsOf: url)
                var up = try await uploadEncrypted(data, chatId: chatId, progress: prog)
                let id = up["id"] as? String ?? ""
                up["type"] = "audio/mp4"; up["dur"] = (dur * 10).rounded() / 10; up["wave"] = wave
                body["voice"] = up; atts = [id]
                if let u = try? keep(nil, copying: url, id: id, name: "Voice message.m4a") { fileURLs[id] = u }
            }
            outUpdate(chatId, oid) { $0.progress = 1 }
            try await send(body: body, atts: atts, to: chatId)
            outgoing[chatId]?.removeAll { $0.id == oid }
            outgoingPicks[oid] = nil
        } catch {
            let m = FeedAPI.message(error, fallback: "Please try again.")
            outUpdate(chatId, oid) { $0.failed = "This was not sent. " + m }
        }
    }

    /// Send a poll (the desktop's { text: '', poll: { q, opts, multi } }).
    func sendPoll(_ q: String, options: [String], multi: Bool, to chatId: String) async throws {
        try await send(body: ["text": "", "poll": ["q": q, "opts": options, "multi": multi] as [String: Any]], to: chatId)
    }

    // MARK: reactions and votes

    func tally(_ chatId: String) -> MsgTally {
        var t = MsgTally()
        for m in thread(chatId).list {
            guard let p = plain(of: m), let s = m.sender else { continue }
            if let r = p.react, !r.to.isEmpty, !r.e.isEmpty {
                var chips = t.rx[r.to] ?? []
                if let i = chips.firstIndex(where: { $0.e == r.e }) {
                    if r.on { chips[i].who.insert(s) } else { chips[i].who.remove(s) }
                    if chips[i].who.isEmpty { chips.remove(at: i) }
                } else if r.on { chips.append(MsgTally.Chip(e: r.e, who: [s])) }
                t.rx[r.to] = chips
            }
            if let v = p.vote, !v.to.isEmpty { t.votes[v.to, default: [:]][s] = v.opts }
        }
        return t
    }

    static let reactionEmoji = ["👍", "❤️", "🔥", "😂", "😮", "😢", "🙏", "🎧"]

    func react(_ chatId: String, to id: String, _ e: String) async throws {
        let chips = tally(chatId).rx[id] ?? []
        let had = chips.first { $0.e == e }?.who.contains(me) ?? false
        if !had && chips.filter({ $0.who.contains(me) }).count >= 3 { throw E2E.Failure("You can add up to 3 reactions to a message.") }
        try await send(body: ["to": id, "e": e, "on": !had], kind: "react", to: chatId)
    }

    /// Vote for option i (nil takes the vote back).
    func vote(_ chatId: String, on id: String, poll: MsgPoll, option i: Int?) async throws {
        let cur = tally(chatId).votes[id]?[me] ?? []
        var opts: [Int] = []
        if let i {
            if poll.multi { opts = cur.contains(i) ? cur.filter { $0 != i } : (cur + [i]).sorted() }
            else { if cur == [i] { return }; opts = [i] }
        }
        try await send(body: ["to": id, "opts": opts], kind: "vote", to: chatId)
    }

    // MARK: collaboration invites

    func answerCollab(_ c: MsgCollab, accept: Bool) async throws -> String {
        if accept {
            let j = try await API.json("/v1/collab/accept", body: c.code.isEmpty ? ["invite": c.inv] : ["code": c.code])
            collabSeen[c.inv] = "accepted"
            UserDefaults.standard.set(collabSeen, forKey: "msg.collab." + me)
            Task { await Library.shared.load() }
            let n = (j["name"] as? String) ?? c.project
            return ((j["already"] as? Bool) == true ? "You are already a collaborator on " : "You joined ") + n + "."
        }
        _ = try await API.json("/v1/collab/invites/\(pathEnc(c.inv))/decline", body: [String: Any]())
        collabSeen[c.inv] = "declined"
        UserDefaults.standard.set(collabSeen, forKey: "msg.collab." + me)
        return "You declined the invite."
    }

    // MARK: link cards

    /// A share link (https://…/s/<id>) of a song, album or project: its public details from the Compass server only.
    func loadLinkCard(_ id: String) {
        guard linkCards[id] == nil else { return }
        linkCards[id] = .loading
        Task {
            guard let j = try? await API.json("/s/" + pathEnc(id) + "/meta"), let title = j["title"] as? String else { linkCards[id] = .off; return }
            let cover = (j["cover"] as? String).flatMap { $0.range(of: "^/s/[A-Za-z0-9_-]+/cover", options: .regularExpression) != nil ? API.url($0) : nil }
            linkCards[id] = .ready(MsgLinkCard(title: String(title.prefix(200)), artist: String(((j["artist"] as? String) ?? "").prefix(200)), kind: (j["kind"] as? String) ?? "", cover: cover,
                canAdd: j["allowAdd"] as? Bool == true && (j["mode"] as? String) != "live" && j["mine"] as? Bool != true))
        }
    }
}

// MARK: - Preparing what was picked

enum MsgPrep {
    /// A photo as the desktop sends one: at most 2048 pixels on its longest side, JPEG, under 3 MB where possible.
    static func photo(_ img: UIImage) -> MsgPick? {
        let k = min(1, 2048 / max(img.size.width, img.size.height, 1))
        let w = max(1, Int((img.size.width * k).rounded())), h = max(1, Int((img.size.height * k).rounded()))
        let f = UIGraphicsImageRendererFormat.default(); f.scale = 1; f.opaque = true
        let out = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: f).image { _ in img.draw(in: CGRect(x: 0, y: 0, width: w, height: h)) }
        var data: Data?
        for q in [0.86, 0.74, 0.6] as [CGFloat] { data = out.jpegData(compressionQuality: q); if let d = data, d.count < 3_000_000 { break } }
        guard let data else { return nil }
        return .photo(data, w: w, h: h, preview: out)
    }

    static func mime(_ u: URL) -> String {
        UTType(filenameExtension: u.pathExtension.lowercased())?.preferredMIMEType ?? "application/octet-stream"
    }
    static let audioExt: Set<String> = ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "aif", "aiff"]

    /// Any file (a copy in the temporary folder): songs go as songs (with their length), everything else as a file.
    static func file(_ u: URL, name: String? = nil) async -> MsgPick {
        let n = name ?? u.lastPathComponent.replacingOccurrences(of: "^[0-9A-F-]{36}-", with: "", options: .regularExpression)
        let ext = (n as NSString).pathExtension.lowercased()
        let t = UTType(filenameExtension: ext)
        let audio = audioExt.contains(ext) || (t?.conforms(to: .audio) ?? false)
        var type = mime(u)
        if audio { type = MsgFile.audType(type, n) }
        else if t?.conforms(to: .movie) == true { type = ext == "mov" ? "video/quicktime" : ext == "m4v" ? "video/x-m4v" : "video/mp4" }
        var dur: Double?
        if audio, let d = try? await AVURLAsset(url: u).load(.duration).seconds, d.isFinite, d > 0 { dur = d }
        return .file(u, name: n, type: type, audio: audio, dur: dur)
    }
}

/// A video from Photos, copied into the temporary folder.
struct MsgMovie: Transferable {
    let url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { SentTransferredFile($0.url) } importing: { r in
            let dst = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + r.file.lastPathComponent)
            try FileManager.default.copyItem(at: r.file, to: dst)
            return MsgMovie(url: dst)
        }
    }
}

// MARK: - The camera

struct MsgCamera: UIViewControllerRepresentable {
    var done: (MsgPick?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(done: done) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let p = UIImagePickerController()
        p.sourceType = .camera
        p.mediaTypes = [UTType.image.identifier, UTType.movie.identifier]
        p.videoQuality = .typeMedium
        p.delegate = context.coordinator
        return p
    }
    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let done: (MsgPick?) -> Void
        init(done: @escaping (MsgPick?) -> Void) { self.done = done }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let img = info[.originalImage] as? UIImage { done(MsgPrep.photo(img)); return }
            if let u = info[.mediaURL] as? URL {
                let dst = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-Video." + (u.pathExtension.isEmpty ? "mov" : u.pathExtension))
                if (try? FileManager.default.copyItem(at: u, to: dst)) != nil {
                    done(.file(dst, name: "Video." + dst.pathExtension, type: dst.pathExtension.lowercased() == "mp4" ? "video/mp4" : "video/quicktime", audio: false, dur: nil)); return
                }
            }
            done(nil)
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { done(nil) }
    }
}

// MARK: - Voice messages

@MainActor final class MsgVoiceRecorder: ObservableObject {
    @Published var recording = false
    @Published var time: Double = 0
    @Published var error: String?
    private var rec: AVAudioRecorder?
    private var timer: Timer?
    private var levels: [Float] = []
    private var url: URL?

    func start() {
        Task {
            guard await AVAudioApplication.requestRecordPermission() else { error = "Allow the microphone for Compass Music Player in Settings to record a voice message."; return }
            do {
                Player.shared.pause()
                let s = AVAudioSession.sharedInstance()
                try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
                try s.setActive(true)
                let u = FileManager.default.temporaryDirectory.appendingPathComponent("voice-" + UUID().uuidString + ".m4a")
                let r = try AVAudioRecorder(url: u, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 64000])
                r.isMeteringEnabled = true
                guard r.record() else { error = "Recording could not start."; return }
                rec = r; url = u; levels = []; time = 0; error = nil; recording = true
                timer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in Task { @MainActor in self?.tick() } }
            } catch { self.error = "Recording could not start." }
        }
    }

    private func tick() {
        guard let r = rec, recording else { return }
        r.updateMeters(); time = r.currentTime
        levels.append(pow(10, r.averagePower(forChannel: 0) / 20))
        if time > 15 * 60 { r.stop(); timer?.invalidate(); timer = nil } // fifteen minutes at most, as on the desktop: then Send or Cancel
    }

    private func end() {
        rec?.stop(); timer?.invalidate(); timer = nil; recording = false
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }

    func cancel() { let u = url; end(); rec = nil; if let u { try? FileManager.default.removeItem(at: u) } }

    /// The recording, its length and its waveform (48 bars from 10 to 100, as mobile.js wmWave).
    func finish() -> MsgPick? {
        let d = max(time, rec?.currentTime ?? 0)
        end(); rec = nil
        guard let u = url else { return nil }
        if d < 0.6 { error = "That was too short to send."; try? FileManager.default.removeItem(at: u); return nil }
        let n = 48, step = max(1, levels.count / n)
        var bars: [Float] = []
        for i in 0..<n {
            let a = i * step, b = min(levels.count, a + step)
            bars.append(a < b ? levels[a..<b].reduce(0, +) / Float(b - a) : 0)
        }
        let mx = bars.max() ?? 0
        let wave = bars.map { Int((mx > 0 ? 10 + 90 * $0 / mx : 10).rounded()) }
        return .voice(u, dur: d, wave: wave)
    }
}

// MARK: - What a bubble shows

private struct BubbleInkKey: EnvironmentKey { static let defaultValue: Color? = nil }
extension EnvironmentValues { var bubbleInk: Color? { get { self[BubbleInkKey.self] } set { self[BubbleInkKey.self] = newValue } } }

/// Text with its web links tappable.
struct MsgLinkedText: View {
    var text: String
    @Environment(\.theme) private var t
    /// The words' colour on a bubble's own fill (silver, gunmetal…); the theme's ink elsewhere
    @Environment(\.bubbleInk) private var bubbleInk
    var body: some View {
        let ink = bubbleInk ?? t.ink
        return Text(Self.attributed(text)).font(.compass(17)).foregroundStyle(ink).tint(ink).textSelection(.enabled)
    }
    static func attributed(_ s: String) -> AttributedString {
        var a = AttributedString(s)
        guard let det = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return a }
        for m in det.matches(in: s, range: NSRange(location: 0, length: (s as NSString).length)) {
            guard let url = m.url, ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? ""),
                  let r = Range(m.range, in: s), let ar = Range(r, in: a) else { continue }
            a[ar].link = url
            a[ar].underlineStyle = .single
        }
        return a
    }
    /// The id of the first share link (https://…/s/<id>) in a text.
    static func shareId(_ s: String) -> (id: String, url: URL)? {
        guard let r = s.range(of: "https://[^\\s<]+/s/[A-Za-z0-9_-]{10,12}(?![A-Za-z0-9_-])", options: .regularExpression), let u = URL(string: String(s[r])) else { return nil }
        return (u.lastPathComponent, u)
    }
}

/// The preview card of a share link: cover, title and artist.
struct MsgLinkCardView: View {
    @ObservedObject var store: MessagesStore
    var id: String
    var url: URL
    @Environment(\.theme) private var t
    @Environment(\.openURL) private var openURL
    var body: some View {
        let st = store.linkCards[id] ?? .loading
        VStack(spacing: 0) {
        Button { openURL(url) } label: {
            HStack(spacing: 10) {
                Group {
                    if case .ready(let c) = st, let cv = c.cover { Cover(url: cv) }
                    else { ZStack { t.panel; Image(systemName: "music.note").font(.system(size: 20, weight: .semibold)).foregroundStyle(t.ink3) } }
                }
                .frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    switch st {
                    case .ready(let c):
                        Text(c.kind == "folder" ? "Folder" : c.kind == "project" ? "Album or project" : "Song").font(.compass(12, .bold)).foregroundStyle(t.ink3)
                        Text(c.title).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(2)
                        if !c.artist.isEmpty { Text(c.artist).font(.compass(14)).foregroundStyle(t.ink2).lineLimit(1) }
                    case .off:
                        Text("Compass Music Player").font(.compass(12, .bold)).foregroundStyle(t.ink3)
                        Text("This link is off.").font(.compass(15)).foregroundStyle(t.ink2)
                    default:
                        Text("Compass Music Player").font(.compass(12, .bold)).foregroundStyle(t.ink3)
                        Text("Loading…").font(.compass(15)).foregroundStyle(t.ink2)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(8).frame(maxWidth: 260, alignment: .leading)
        }
        .buttonStyle(.plain)
        if case .ready(let c) = st, c.canAdd, c.kind == "project" || c.kind == "track" {
            VStack(spacing: 6) {
                // owner (Dec 7): Add To Projects is the main (silver) key, Add To Albums an ordinary dark key; both make your own copy, files included
                // a song: Add To Library opens an island asking where it goes, Songs or one of your projects (owner, Dec 10)
                if c.kind == "track" {
                    Button { placing = c } label: { Text("Add To Library").frame(maxWidth: .infinity) }.buttonStyle(.silver)
                } else {
                    Button { add(c, as: "project") } label: { Text(adding == "project" ? "Adding…" : "Add To Projects").frame(maxWidth: .infinity) }.buttonStyle(.silver)
                }
                if c.kind == "project" { Button { add(c, as: "album") } label: { Text(adding == "album" ? "Adding…" : "Add To Albums").frame(maxWidth: .infinity) }.buttonStyle(.key) }
                if let d = done { Text(d).font(.compass(13, .bold)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading) }
            }.disabled(adding != nil).padding([.horizontal, .bottom], 8)
        }
        }
        .frame(maxWidth: 260).background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(t.panel))
        .onAppear { store.loadLinkCard(id) }
        .sheet(item: $placing) { c in
            AddSongSheet(shareId: id, title: c.title) { done = $0 }.compassSheet().presentationDetents([.medium, .large])
        }
    }

    @State private var placing: MsgLinkCard?
    @State private var adding: String?
    @State private var done: String?
    /// POST /v1/shares/:id/add: a whole project or album copied as a project or a local album (as), a song as a single.
    private func add(_ c: MsgLinkCard, as kind: String) {
        adding = kind; done = nil
        Task {
            var body: [String: Any] = ["mode": c.kind == "track" ? "single" : "album"]
            if c.kind == "project" { body["as"] = kind }
            do {
                _ = try await API.json("/v1/shares/" + id + "/add", body: body)
                await Library.shared.load()
                done = kind == "album" ? "Added to your Albums." : "Added to your Projects."
            } catch { done = error.localizedDescription }
            adding = nil
        }
    }
}

/// A key that plays a song or a voice message from a chat through the app's player (one sound at a time, as on the desktop).
private struct MsgPlayKey: View {
    @ObservedObject var store: MessagesStore
    var file: MsgFile
    var chatId: String
    var title: String
    var artist: String
    var failed: (String) -> Void
    /// Only the song and the play state redraw the key, not the player's clock.
    @State private var on = false
    @State private var playing = false
    private var match: (QueueItem) -> Bool {
        let id = "msg:" + file.id
        return { $0.id == id }
    }
    var body: some View {
        Button {
            if on { Player.shared.toggle(); return }
            let f = file, c = chatId, s = store, t = title, a = artist
            // the file first: one that cannot be opened says so in its bubble, and the song playing keeps playing (tester, Dec 8)
            Task {
                do {
                    let u = try await s.fileURL(f, chatId: c)
                    Player.shared.play([QueueItem(id: "msg:" + f.id, title: t, artist: a, album: "Messages", art: nil) { u }])
                } catch { failed(s.fileFailed[f.id] ?? error.localizedDescription) }
            }
        } label: {
            if store.fileBusy.contains(file.id) { ProgressView().frame(width: 18, height: 18) }
            else { Image(systemName: on && playing ? "pause.fill" : "play.fill").font(.system(size: 17, weight: .bold)) }
        }
        .buttonStyle(.key(42, silver: true))
        .accessibilityLabel((on && playing ? "Pause " : "Play ") + title)
        .playingNow(match, mine: $on, playing: $playing)
    }
}

/// A song, a voice message, a video or any other file in a bubble.
struct MsgFileView: View {
    @ObservedObject var store: MessagesStore
    var file: MsgFile
    var chatId: String
    var sender: String
    @Environment(\.theme) private var t
    @State private var share: URL?
    @State private var video: URL?
    @State private var note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if file.kind == "voice" { voice }
            else if file.kind == "audio" { song }
            else if file.isVideo { videoCard }
            else { plain }
            if let e = store.fileFailed[file.id] ?? note { Text(e).font(.compass(13)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true) }
        }
        .sheet(item: $share) { u in ShareSheet(items: [u]).compassSheet() }
        .fullScreenCover(item: $video) { u in MsgVideoScreen(url: u) }
    }

    private var sizeLine: String { ByteCountFormatter.string(fromByteCount: Int64(file.size), countStyle: .file) }

    private var shareKey: some View {
        Button { open(share: true) } label: {
            if store.fileBusy.contains(file.id) && file.kind == "file" && !file.isVideo { ProgressView().frame(width: 16, height: 16) }
            else { Image(systemName: "square.and.arrow.up").font(.system(size: 15, weight: .semibold)) }
        }
        .buttonStyle(.key(36)).accessibilityLabel("Share or save " + file.name)
    }

    private var voice: some View {
        HStack(spacing: 10) {
            if file.playsHere {
                MsgPlayKey(store: store, file: file, chatId: chatId, title: "Voice message", artist: sender, failed: { note = $0 })
            } else {
                IconKey(symbol: "waveform", size: 42, tint: t.ink3)
            }
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .center, spacing: 2) {
                    let w = file.wave.isEmpty ? Array(repeating: 30, count: 40) : file.wave
                    ForEach(Array(w.enumerated()), id: \.offset) { _, v in
                        Capsule().fill(t.ink2).frame(width: 2.5, height: max(4, 26 * CGFloat(max(14, v)) / 100))
                    }
                }.frame(height: 28)
                Text(file.dur.map(clock) ?? "Voice message").font(.compass(13)).foregroundStyle(t.ink3)
                if !file.playsHere {
                    Text("This voice message was recorded in a format iPhone cannot play. Use Share to open it in another app.")
                        .font(.compass(13)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
                }
            }
            shareKey
        }
        .frame(maxWidth: 280)
        .accessibilityElement(children: .contain)
    }

    private var song: some View {
        HStack(spacing: 10) {
            if file.playsHere { MsgPlayKey(store: store, file: file, chatId: chatId, title: (file.name as NSString).deletingPathExtension, artist: sender, failed: { note = $0 }) }
            else { IconKey(symbol: "music.note", size: 42, tint: t.ink3) }
            VStack(alignment: .leading, spacing: 2) {
                // the song's name without ".mp3" (owner, Dec 8: "it look weird")
                Text((file.name as NSString).deletingPathExtension).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(2)
                Text([file.dur.map(clock), sizeLine].compactMap { $0 }.joined(separator: " · ")).font(.compass(13)).foregroundStyle(t.ink3)
            }
            Spacer(minLength: 0)
            shareKey
        }
        // the bubble is as wide as its time line: the share key sits at its right edge, not floating in the middle
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var videoCard: some View {
        Button { open(share: false) } label: {
            HStack(spacing: 10) {
                ZStack {
                    RoundedRectangle(cornerRadius: 10, style: .continuous).fill(t.panel)
                    if store.fileBusy.contains(file.id) { ProgressView() }
                    else { Image(systemName: "play.fill").font(.system(size: 22, weight: .bold)).foregroundStyle(t.ink) }
                }.frame(width: 64, height: 64)
                VStack(alignment: .leading, spacing: 2) {
                    Text(file.name).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(2)
                    Text("Video · " + sizeLine).font(.compass(13)).foregroundStyle(t.ink3)
                }
                Spacer(minLength: 0)
            }
        }
        .buttonStyle(.plain)
        .overlay(alignment: .trailing) { shareKey }
        .frame(maxWidth: 280)
        .accessibilityLabel("Play video " + file.name)
    }

    private var plain: some View {
        HStack(spacing: 10) {
            ZStack {
                RoundedRectangle(cornerRadius: 10, style: .continuous).fill(t.panel)
                VStack(spacing: 1) {
                    Image(systemName: "doc.fill").font(.system(size: 20, weight: .semibold)).foregroundStyle(t.ink2)
                    let ext = (file.name as NSString).pathExtension.uppercased()
                    Text(ext.isEmpty ? "FILE" : String(ext.prefix(4))).font(.compass(10, .bold)).foregroundStyle(t.ink3)
                }
            }.frame(width: 48, height: 52)
            VStack(alignment: .leading, spacing: 2) {
                Text(file.name).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(2)
                Text(sizeLine + (file.cloud != nil ? " · shared from a cloud" : "")).font(.compass(13)).foregroundStyle(t.ink3)
            }
            Spacer(minLength: 0)
            shareKey
        }
        .frame(maxWidth: 280)
    }

    private func open(share s: Bool) {
        note = nil
        Task {
            do {
                let u = try await store.fileURL(file, chatId: chatId, download: s)
                if s { share = u } else { Player.shared.pause(); video = u }
            } catch { note = store.fileFailed[file.id] == nil ? Self.message(error) : nil }
        }
    }
    static func message(_ e: Error) -> String { (e as? E2E.Failure)?.message ?? "The file could not be opened." }
}

/// A video, full screen.
struct MsgVideoScreen: View {
    var url: URL
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer?
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.ignoresSafeArea()
            if let player { VideoPlayer(player: player).ignoresSafeArea() }
            Button { player?.pause(); dismiss() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                .buttonStyle(.key(42)).accessibilityLabel("Close").padding(16)
        }
        .onAppear { let p = AVPlayer(url: url); player = p; p.play() }
        .onDisappear { player?.pause() }
    }
}

/// A photo, full screen: pinch to zoom, share or save.
struct MsgImageViewer: View {
    var image: UIImage
    @Environment(\.dismiss) private var dismiss
    @State private var scale: CGFloat = 1
    @State private var last: CGFloat = 1
    @State private var sharing = false
    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            Image(uiImage: image).resizable().scaledToFit()
                .scaleEffect(scale)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .gesture(MagnifyGesture().onChanged { v in scale = max(1, min(5, last * v.magnification)) }.onEnded { _ in last = scale })
                .onTapGesture(count: 2) { withAnimation { scale = scale > 1 ? 1 : 2.5; last = scale } }
                .accessibilityLabel("Photo")
            HStack {
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Close")
                Spacer()
                Button { sharing = true } label: { Image(systemName: "square.and.arrow.up").font(.system(size: 16, weight: .semibold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Share or save the photo")
            }.padding(16)
        }
        .sheet(isPresented: $sharing) { ShareSheet(items: [image]).compassSheet() }
    }
}

/// A poll: tap an option to vote; results show once you have voted (or for the person who asked).
struct MsgPollView: View {
    @ObservedObject var store: MessagesStore
    var message: MsgRow
    var poll: MsgPoll
    var votes: [String: [Int]]
    @Environment(\.theme) private var t
    @State private var error: String?
    var body: some View {
        let mine = votes[store.me] ?? []
        let all = votes.values.filter { !$0.isEmpty }
        let n = all.count
        let show = !mine.isEmpty || message.sender == store.me
        VStack(alignment: .leading, spacing: 8) {
            Text(poll.q).font(.compass(17, .bold)).foregroundStyle(t.ink)
            Text((poll.multi ? "Poll · choose any" : "Poll") + " · " + (n == 1 ? "1 vote" : "\(n) votes")).font(.compass(13)).foregroundStyle(t.ink3)
            ForEach(Array(poll.opts.enumerated()), id: \.offset) { i, o in
                let count = all.filter { $0.contains(i) }.count
                let pct = n > 0 ? Double(count) / Double(n) : 0
                let on = mine.contains(i)
                Button { cast(i) } label: {
                    HStack(spacing: 8) {
                        Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: 17, weight: .semibold)).foregroundStyle(on ? t.ink : t.ink3)
                        Text(o).font(.compass(16)).foregroundStyle(t.ink).multilineTextAlignment(.leading)
                        Spacer(minLength: 4)
                        if show { Text("\(Int((pct * 100).rounded()))%").font(.compass(14, .bold)).foregroundStyle(t.ink2) }
                    }
                    .padding(.horizontal, 10).padding(.vertical, 8)
                    .background(alignment: .leading) {
                        GeometryReader { g in RoundedRectangle(cornerRadius: 8, style: .continuous).fill(t.sel).frame(width: show ? g.size.width * pct : 0) }
                    }
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(t.line))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
            if !mine.isEmpty { Button("Take back my vote") { cast(nil) }.font(.compass(14, .bold)).buttonStyle(.plain).foregroundStyle(t.ink2) }
            if let e = error { Text(e).font(.compass(13)).foregroundStyle(t.danger) }
        }
        .frame(minWidth: 220, maxWidth: 280)
    }
    private func cast(_ i: Int?) {
        error = nil
        Task {
            do { try await store.vote(message.chatId, on: message.id, poll: poll, option: i) }
            catch { self.error = FeedAPI.message(error, fallback: "The vote was not sent. Please try again.") }
        }
    }
}

/// A project or folder sent for collaboration: cover, title, what is inside, Accept or Decline.
struct MsgCollabCard: View {
    @ObservedObject var store: MessagesStore
    var collab: MsgCollab
    var mine: Bool
    @Environment(\.theme) private var t
    @State private var busy = false
    @State private var note: String?
    @State private var failed = false

    var body: some View {
        let c = collab
        let state = store.collabSeen[c.inv] ?? ""
        let who = c.owner.isEmpty ? "Someone" : c.owner
        let line = mine ? (c.upd ? "You sent an update" : "You sent this for collaboration")
            : c.upd ? who + " sent an update" : who + (c.kind == "folder" ? " sent you a folder for collaboration" : " sent you a project for collaboration")
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Group {
                    if let d = c.cover, let img = UIImage(data: d) { Image(uiImage: img).resizable().scaledToFill() }
                    else { ZStack { t.panel; Image(systemName: c.kind == "folder" ? "folder.fill" : "music.note.list").font(.system(size: 22, weight: .semibold)).foregroundStyle(t.ink3) } }
                }
                .frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.project.isEmpty ? "Untitled project" : c.project).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(2)
                    Text(line).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(2)
                }
            }
            let chips = c.chips
            if !chips.isEmpty {
                Text(chips.joined(separator: " · ")).font(.compass(13)).foregroundStyle(t.ink2).fixedSize(horizontal: false, vertical: true)
            }
            if !c.note.isEmpty { Text("“" + c.note + "”").font(.compass(14)).italic().foregroundStyle(t.ink2) }
            if !mine {
                if state == "accepted" { Text("Accepted. The project is with your collaborations in Compass Music Player.").font(.compass(14)).foregroundStyle(t.ink2) }
                else if state == "declined" { Text("Declined").font(.compass(14, .bold)).foregroundStyle(t.ink3) }
                else if !c.inv.isEmpty {
                    HStack(spacing: 10) {
                        Button("Decline") { answer(false) }.buttonStyle(.key).disabled(busy)
                        Button(busy ? "Joining…" : "Accept") { answer(true) }.buttonStyle(.silver).disabled(busy)
                    }
                }
            }
            if let n = note { Text(n).font(.compass(13)).foregroundStyle(failed ? t.danger : t.ink2).fixedSize(horizontal: false, vertical: true) }
        }
        .padding(12).frame(maxWidth: 290, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel))
    }

    private func answer(_ yes: Bool) {
        busy = true; note = nil
        Task {
            do { note = try await store.answerCollab(collab, accept: yes); failed = false }
            catch { note = FeedAPI.message(error, fallback: yes ? "You could not join the project. Please try again." : "The invite could not be declined. Please try again."); failed = true }
            busy = false
        }
    }
}

/// Reactions under a bubble: tap one to add or take back yours.
struct MsgReactions: View {
    @ObservedObject var store: MessagesStore
    var chatId: String
    var messageId: String
    var chips: [MsgTally.Chip]
    var failed: (String) -> Void
    @Environment(\.theme) private var t
    var body: some View {
        HStack(spacing: 6) {
            ForEach(chips, id: \.e) { c in
                let on = c.who.contains(store.me)
                Button {
                    Task { do { try await store.react(chatId, to: messageId, c.e) } catch { failed(FeedAPI.message(error, fallback: "The reaction was not sent.")) } }
                } label: {
                    HStack(spacing: 4) { Text(c.e).font(.system(size: 15)); Text("\(c.who.count)").font(.compass(13, .bold)).foregroundStyle(t.ink2) }
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(Capsule().fill(on ? t.sel : t.panel2))
                        .overlay(Capsule().stroke(on ? t.ink3 : t.line))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(c.e + " \(c.who.count)").accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

/// An attachment on its way out: what it is, upload progress, or why it was not sent.
struct MsgOutgoingBubble: View {
    @ObservedObject var store: MessagesStore
    var item: MsgOutgoing
    @Environment(\.theme) private var t
    var body: some View {
        HStack {
            Spacer(minLength: 48)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 10) {
                    if let th = item.thumb {
                        Image(uiImage: th).resizable().scaledToFill().frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    } else { IconKey(symbol: item.symbol, size: 40) }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.label).font(.compass(15, .bold)).foregroundStyle(t.ink).lineLimit(2)
                        Text(item.failed != nil ? "Not sent" : item.progress.map { $0 >= 1 ? "Sending…" : "Encrypting and uploading… \(Int(($0 * 100).rounded()))%" } ?? "Preparing…")
                            .font(.compass(13)).foregroundStyle(t.ink3)
                    }
                }
                if item.failed == nil {
                    if let p = item.progress { ProgressView(value: p).tint(t.ink2) } else { ProgressView().tint(t.ink2).frame(maxWidth: .infinity) }
                }
                if !item.text.isEmpty { Text(item.text).font(.compass(16)).foregroundStyle(t.ink) }
                if let f = item.failed {
                    Text(f).font(.compass(13)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 8) {
                        if store.canRetry(item) { Button("Try again") { store.retryOutgoing(item) }.font(.compass(14, .bold)).buttonStyle(.silver) }
                        Button("Dismiss") { store.dismissOutgoing(item) }.font(.compass(14, .bold)).buttonStyle(.key)
                    }
                }
            }
            .padding(.horizontal, 13).padding(.vertical, 9)
            .frame(maxWidth: 280, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(t.sel))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(t.line, lineWidth: 1))
            .opacity(item.failed == nil ? 0.85 : 1)
        }
    }
}

// MARK: - Sheets: a poll, a song from the Library

struct MsgPollSheet: View {
    var send: (String, [String], Bool) async throws -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var q = ""
    @State private var opts = ["", ""]
    @State private var multi = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("New poll").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Cancel")
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    TextField("Question", text: $q, axis: .vertical).font(.compass(17)).padding(.horizontal, 14).padding(.vertical, 11).slot()
                    ForEach(opts.indices, id: \.self) { i in
                        HStack(spacing: 8) {
                            TextField("Option \(i + 1)", text: $opts[i]).font(.compass(17)).padding(.horizontal, 14).padding(.vertical, 11).slot()
                            if opts.count > 2 && !(i == opts.count - 1 && opts[i].isEmpty) {
                                Button { opts.remove(at: i) } label: { Image(systemName: "minus").font(.system(size: 14, weight: .bold)) }
                                    .buttonStyle(.key(36)).accessibilityLabel("Remove option \(i + 1)")
                            }
                        }
                    }
                    Toggle("People can choose more than one", isOn: $multi).font(.compass(16)).tint(t.ink2)
                }
            }
            if let e = error { Text(e).font(.compass(15)).foregroundStyle(t.danger) }
            Button(busy ? "Sending…" : "Send poll", action: go).buttonStyle(.silver).frame(maxWidth: .infinity).disabled(busy)
        }
        .padding(20)
        .presentationDetents([.island, .large])
        // a new empty option appears once the last one is filled, up to 10 (owner, Dec 8: simpler)
        .onChange(of: opts) { _, v in
            guard v.count < 10, let last = v.last else { return }
            if !last.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { opts.append("") }
        }
    }

    private func go() {
        let question = q.trimmingCharacters(in: .whitespacesAndNewlines)
        let o = opts.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        guard !question.isEmpty else { error = "Enter a question."; return }
        guard o.count >= 2 else { error = "Enter at least two options."; return }
        busy = true; error = nil
        Task {
            do { try await send(String(question.prefix(300)), o.map { String($0.prefix(100)) }, multi); dismiss() }
            catch { self.error = FeedAPI.message(error, fallback: "The poll was not sent. Please try again."); busy = false }
        }
    }
}

/// Send a song (owner, Dec 8): the Library's grid (Projects or Albums); a project opens to its songs, each with Send. Only
/// for sending: no player. The number plays 10 seconds of the song to hear it; tapping it again stops. Typing searches
/// every song.
struct MsgSongSheet: View {
    var pick: (Track) -> Void
    @ObservedObject private var lib = Library.shared
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var query = ""
    @State private var albums = false
    @State private var open: Col?
    @StateObject private var preview = SongPreview()

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 10) {
                if open != nil {
                    Button { preview.stop(); withAnimation(.snappy) { open = nil } } label: { Image(systemName: "chevron.left").font(.system(size: 18, weight: .bold)) }
                        .buttonStyle(.plain).frame(width: 32, height: 44).accessibilityLabel("Back")
                }
                Text("Send a song").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Cancel")
            }
            if let c = open { project(c) } else { home }
        }
        .padding(20)
        .onDisappear { preview.stop() }
    }

    // MARK: the grid, or the search

    private var home: some View {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .semibold)).foregroundStyle(t.ink3)
                TextField("Search your songs", text: $query).font(.compass(17)).autocorrectionDisabled()
            }
            .padding(.horizontal, 14).padding(.vertical, 12).slot()
            if q.isEmpty {
                Picker("Shelf", selection: $albums) { Text("Projects").tag(false); Text("Albums").tag(true) }
                    .pickerStyle(.segmented).frame(maxWidth: 240)
                let cols = shelf
                if cols.isEmpty {
                    Text(albums ? "No albums with songs yet." : "No projects with songs yet.").font(.compass(16)).foregroundStyle(t.ink2).padding(.top, 10)
                    Spacer()
                } else {
                    ScrollView {
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 14) {
                            ForEach(cols) { c in
                                Button { withAnimation(.snappy) { open = c } } label: { PickCard(c: c) }.buttonStyle(.plain)
                            }
                        }
                    }
                }
            } else {
                let songs = lib.cloud.tracks.filter { !$0.title.isEmpty && ($0.title.lowercased().contains(q) || $0.artist.lowercased().contains(q)) }.prefix(400)
                if songs.isEmpty {
                    Text("No songs match your search.").font(.compass(16)).foregroundStyle(t.ink2).padding(.top, 10)
                    Spacer()
                } else {
                    ScrollView { LazyVStack(spacing: 0) { ForEach(Array(songs)) { s in row(s, n: nil, col: nil) } } }
                }
            }
        }
    }

    /// Projects (not folders, not archived) or local albums that have songs, newest first.
    private var shelf: [Col] {
        lib.cloud.cols.filter { !$0.isFolder && $0.archived != true && $0.isLocalAlbum == albums && !$0.tracks.isEmpty && !ITunesMarks.isITunes($0.id) }
            .sorted { ($0.created ?? 0) > ($1.created ?? 0) }
    }

    // MARK: one project, only for sending

    private func project(_ c: Col) -> some View {
        let songs = lib.tracks(of: c)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 14) {
                PickArt(c: c).frame(width: 84, height: 84)
                VStack(alignment: .leading, spacing: 3) {
                    Text(c.name).font(.compass(20, .bold)).lineLimit(2)
                    Text([c.kindLabel, c.artistLine, songs.count == 1 ? "1 song" : "\(songs.count) songs"].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.compass(14)).foregroundStyle(t.ink3).lineLimit(2)
                }
            }
            Text("Tap a number to hear 10 seconds. Send shares the song.").font(.compass(13)).foregroundStyle(t.ink3)
            ScrollView { LazyVStack(spacing: 0) { ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in row(s, n: i + 1, col: c) } } }
        }
    }

    private func row(_ s: Track, n: Int?, col: Col?) -> some View {
        HStack(spacing: 12) {
            // the number (or a play key in search): 10 seconds of the song; while it plays, a stop key with the time left
            Button { preview.toggle(s, col: col ?? lib.cloud.cols.first { $0.tracks.contains(s.id) }) } label: {
                ZStack {
                    if preview.id == s.id {
                        TimelineView(.animation) { tl in
                            Circle().trim(from: 0, to: preview.left(at: tl.date)).stroke(t.accent, style: StrokeStyle(lineWidth: 2.5, lineCap: .round)).rotationEffect(.degrees(-90))
                        }
                        Image(systemName: preview.loading ? "ellipsis" : "stop.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(t.ink)
                    } else if let n {
                        Text("\(n)").font(.compass(16, .bold).monospacedDigit()).foregroundStyle(t.ink3)
                    } else {
                        Image(systemName: "play.fill").font(.system(size: 13, weight: .bold)).foregroundStyle(t.ink3)
                    }
                }.frame(width: 34, height: 34).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(preview.id == s.id ? "Stop the preview of " + s.title : "Hear 10 seconds of " + s.title)
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                Text([s.artist.isEmpty ? nil : s.artist, s.dur > 0 ? clock(s.dur) : nil].compactMap { $0 }.joined(separator: " · ")).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
            }
            Spacer(minLength: 6)
            Button { preview.stop(); pick(s); dismiss() } label: {
                Label("Send", systemImage: "paperplane.fill").font(.compass(14, .bold)).padding(.horizontal, 12).frame(minHeight: 36)
            }
            .buttonStyle(.key).accessibilityLabel("Send " + s.title)
        }
        .padding(.vertical, 8)
        .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
    }
}

/// A project or album in the Send a song grid: its cover, name and "Kind · Artist". No play key and no menu.
private struct PickCard: View {
    var c: Col
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            PickArt(c: c).aspectRatio(1, contentMode: .fit)
            Text(c.name).font(.compass(15, .heavy)).foregroundStyle(t.ink).lineLimit(1)
            Text([c.kindLabel, c.artistLine].filter { !$0.isEmpty }.joined(separator: " · ")).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
        }
        .contentShape(Rectangle())
    }
}
private struct PickArt: View {
    var c: Col
    @State private var art: URL?
    var body: some View {
        Color.clear.overlay { Cover(url: art) }.clipShape(RoundedRectangle(cornerRadius: 10))
            .task(id: c.cover) { art = await Library.shared.coverURL(c) }
    }
}

/// Ten seconds of a song, to hear it before sending (owner, Dec 8). Its own player, never the Music Player's.
@MainActor final class SongPreview: ObservableObject {
    static let length = 10.0
    @Published private(set) var id: String?
    @Published private(set) var loading = false
    private var started: Date?
    private var player: AVPlayer?
    private var timer: Task<Void, Never>?
    /// The Music Player was playing when the preview started: it plays on again after (Cosmo's review)
    private var resume = false

    func toggle(_ s: Track, col: Col?) { if id == s.id { stop() } else { play(s, col: col) } }
    /// How much of the ten seconds is left (1 to 0), for the ring around the stop key.
    func left(at d: Date) -> CGFloat { guard let s = started else { return 1 }; return CGFloat(max(0, 1 - d.timeIntervalSince(s) / Self.length)) }

    private func play(_ s: Track, col: Col?) {
        stop()
        id = s.id; loading = true
        let item = Offline.item(s, in: col, art: nil)
        timer = Task {
            guard let url = try? await item.resolve(), !Task.isCancelled, id == s.id else { if id == s.id { stop() }; return }
            if Player.shared.playing { resume = true; Player.shared.pause() }
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
            try? AVAudioSession.sharedInstance().setActive(true)
            let p = AVPlayer(playerItem: AVPlayerItem(asset: Player.asset(url)))
            player = p; p.play(); loading = false; started = Date()
            try? await Task.sleep(for: .seconds(Self.length))
            if !Task.isCancelled, id == s.id { stop() }
        }
    }
    func stop() {
        timer?.cancel(); timer = nil
        player?.pause(); player = nil
        id = nil; loading = false; started = nil
        if resume { resume = false; if !Player.shared.playing { Player.shared.toggle() } }
    }
}

/// A 30-second preview of a Store song, received by someone who owns that album (bought, or their own release): the
/// whole song plays from their own Library (owner, Dec 7).
struct MsgOwnedFull: View {
    var item: QueueItem
    @Environment(\.theme) private var t
    /// "Preview · <title> · <artist>\n<api>/app#/album/<release>": the owned album's song of that title.
    @MainActor static func find(_ text: String) -> QueueItem? {
        guard text.hasPrefix("Preview · "), let r = text.range(of: "#/album/") else { return nil }
        let release = String(text[r.upperBound...].prefix { !$0.isWhitespace }).removingPercentEncoding ?? ""
        let title = text.dropFirst("Preview · ".count).components(separatedBy: " · ").first?.components(separatedBy: "\n").first ?? ""
        guard let o = Library.shared.owned.first(where: { $0.release == release }) else { return nil }
        let songs = o.songs
        guard let n = songs.firstIndex(where: { o.songTitle($0).caseInsensitiveCompare(title) == .orderedSame }) else { return nil }
        return Offline.item(o, file: songs[n], n: n)
    }
    var body: some View {
        Button { Player.shared.play([item]) } label: { Label("You own this album. Play the whole song", systemImage: "play.fill").font(.compass(15, .bold)) }
            .buttonStyle(.key).padding(.top, 6)
    }
}

/// Add To Library for a shared song (owner, Dec 10): an island asking where it goes. Songs (your Songs, in no project) or one
/// of your projects (its tracklist). GET /v1/shares/:id/add lists the projects it can go in; POST adds it (addlib.js).
struct AddSongSheet: View {
    var shareId: String
    var title: String
    var finished: (String) -> Void
    struct Proj: Identifiable { var id: String; var name: String }
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var choosing = false
    @State private var projects: [Proj]?
    @State private var busy = false
    @State private var fail: String?

    var body: some View {
        VStack(spacing: 12) {
            Text(choosing ? "Choose a project" : "Add \u{201C}" + title + "\u{201D}").font(.compass(20, .bold)).foregroundStyle(t.ink)
                .multilineTextAlignment(.center).lineLimit(2)
            Text(choosing ? "It is added to the project as a new song." : "Where should it go?").font(.compass(15)).foregroundStyle(t.ink3)
            if choosing { projectList } else {
                option("Songs", "Your Songs folder", "music.note") { Task { await add(["mode": "songs"], "Added to your Songs.") } }
                option("A project", "Add it to one of your projects", "square.stack") { choosing = true }
            }
            if let e = fail { Text(e).font(.compass(14)).foregroundStyle(t.danger).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true) }
            if busy { ProgressView() }
            Button(choosing ? "Back" : "Cancel") { if choosing { choosing = false } else { dismiss() } }.buttonStyle(.key).disabled(busy)
        }
        .padding(20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .disabled(busy)
        .task(id: choosing) { if choosing && projects == nil { await loadProjects() } }
    }

    @ViewBuilder private var projectList: some View {
        if let ps = projects {
            if ps.isEmpty {
                Text("You have no projects to add it to yet.").font(.compass(15)).foregroundStyle(t.ink3)
            } else {
                ScrollView {
                    VStack(spacing: 8) {
                        ForEach(ps) { p in
                            option(p.name, nil, "square.stack") { Task { await add(["mode": "project", "colId": p.id], "Added to " + p.name + ".") } }
                        }
                    }
                }
            }
        } else if fail == nil { ProgressView().padding() }
    }

    private func option(_ name: String, _ sub: String?, _ sym: String, _ go: @escaping () -> Void) -> some View {
        Button { Haptic.tick(); go() } label: {
            HStack(spacing: 12) {
                IconKey(symbol: sym, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(.compass(17, .bold)).lineLimit(1)
                    if let sub { Text(sub).font(.compass(14)).foregroundStyle(t.ink3) }
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 15, weight: .bold)).foregroundStyle(t.ink3)
            }
            .foregroundStyle(t.ink).padding(12).island(16)
        }
        .buttonStyle(.plain)
    }

    private func loadProjects() async {
        fail = nil
        do {
            let j = try await API.json("/v1/shares/" + shareId + "/add")
            let list = (j["projects"] as? [[String: Any]]) ?? []
            projects = list.compactMap { d in (d["id"] as? String).map { Proj(id: $0, name: (d["name"] as? String) ?? "Untitled project") } }
        } catch { fail = FeedAPI.message(error, fallback: "Your projects could not be loaded. Please try again.") }
    }

    private func add(_ body: [String: Any], _ said: String) async {
        busy = true; fail = nil
        defer { busy = false }
        do {
            _ = try await API.json("/v1/shares/" + shareId + "/add", body: body)
            await Library.shared.load()
            finished(said)
            dismiss()
        } catch { fail = FeedAPI.message(error, fallback: "The song could not be added. Please try again.") }
    }
}
