import UIKit

/// Where the iPhone Creator's designs live. A design is the desktop's own (library.json cd.designs[projectId], with
/// the vinyl under .vinyl). Designs made or changed here are kept on the phone first (offline first, owner Dec 8)
/// and go to the cloud as a setDesign edit, which the desktop applies to its library like any other phone edit.
/// Pictures added here are uploaded as cdimg:<id>, the key the desktop uses for design pictures.
@MainActor final class CreatorStore: ObservableObject {
    static let shared = CreatorStore()

    /// Designs changed on this phone, by project id (kept until the cloud has them).
    @Published private(set) var local: [String: CJSON] = [:]
    /// Designs from the cloud library, by project id.
    @Published private(set) var cloud: [String: CJSON] = [:]
    /// Goes up each time a project's design is saved here, so its pictures (the Creator's tiles, its 3D case) redraw.
    @Published private(set) var stamp: [String: Int] = [:]
    /// The main version chosen on this phone, by project id: "cd" or "vinyl" ("" for none). Sent with the design
    /// (setDesign's mainFmt), which the desktop sets as the project's Main format; until the cloud has it, kept here.
    @Published private(set) var mains: [String: String] = (UserDefaults.standard.dictionary(forKey: "creator.mains") as? [String: String]) ?? [:]

    /// A project's main version: the one chosen on this phone, else the project's Main format; a vinyl only if it has one.
    func main(_ colId: String) -> String? {
        let m = mains[colId] ?? Library.shared.col(colId)?.mainFmt
        if m == "vinyl" { return hasVinyl(colId) || Library.shared.col(colId)?.vinyl3d != nil ? "vinyl" : nil }
        return m == "cd" ? "cd" : nil
    }
    /// Makes the CD or the vinyl the project's main version (nil: none), on every screen at once, and sends it.
    func setMain(_ colId: String, _ f: String?) {
        mains[colId] = f ?? ""
        UserDefaults.standard.set(mains, forKey: "creator.mains")
        CoverPrefs.shared.mainChanged()
        var p = pending; p.insert(colId); pending = p
        Task { await flush() }
    }
    /// Pictures kept for designs, by key (art:…, cdimg:…).
    private var pics: [String: UIImage] = [:]

    private let dir = KeptDir.url("creator")
    private var file: URL { dir.appendingPathComponent("designs.json") }
    private var pendingFile: URL { dir.appendingPathComponent("pending.json") }
    private func imgFile(_ key: String) -> URL { dir.appendingPathComponent("img-" + key.replacingOccurrences(of: ":", with: "_") + ".jpg") }

    private init() {
        if let d = try? Data(contentsOf: file), let j = try? JSONSerialization.jsonObject(with: d) as? [String: CJSON] { local = j }
    }

    /// Reads the designs in the library kept on the phone (the last cloud copy).
    func refresh() async {
        guard let uid = Auth.shared.user?.uid, let raw = await LibraryDiskCache.raw(uid) else { return }
        let designs: [String: CJSON] = await Task.detached(priority: .userInitiated) {
            guard let top = (try? JSONSerialization.jsonObject(with: raw)) as? CJSON, let cd = top["cd"] as? CJSON else { return [:] }
            return cd["designs"] as? [String: CJSON] ?? [:]
        }.value
        cloud = designs
        await flush()
    }

    /// A project's design: the phone's own copy first, else the cloud's.
    func design(_ colId: String) -> CJSON? { local[colId] ?? cloud[colId] }
    func hasCD(_ colId: String) -> Bool { design(colId).map { $0["front"] != nil } ?? false }
    func hasVinyl(_ colId: String) -> Bool { (design(colId)?["vinyl"] as? CJSON) != nil }

    /// Saves a project's whole design (the CD panels, with the vinyl under .vinyl) on the phone, then sends it.
    func save(_ colId: String, _ d: CJSON) {
        local[colId] = d
        stamp[colId, default: 0] += 1
        writeLocal()
        var p = pending; p.insert(colId); pending = p
        Task { await flush() }
    }

    private func writeLocal() {
        if let d = try? JSONSerialization.data(withJSONObject: local) { try? d.write(to: file, options: .atomic) }
    }
    /// Projects whose design still has to go to the cloud.
    private var pending: Set<String> {
        get { Set((try? Data(contentsOf: pendingFile)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String] } ?? []) }
        set { if let d = try? JSONSerialization.data(withJSONObject: Array(newValue)) { try? d.write(to: pendingFile, options: .atomic) } }
    }
    private var flushing = false
    /// Sends each changed design: its new pictures first, then the design. A server that does not know setDesign yet
    /// (older worker) keeps it waiting on the phone; nothing is lost.
    func flush() async {
        guard !flushing, Net.shared.online, Auth.shared.user != nil else { return }
        flushing = true; defer { flushing = false }
        for id in pending {
            guard let d = local[id] ?? cloud[id] else { var p = pending; p.remove(id); pending = p; continue }
            do {
                for k in Self.imageKeys(d) where k.hasPrefix("cdimg:") && !k.hasPrefix("cdimg:sx-") {
                    let f = imgFile(k)
                    if FileManager.default.fileExists(atPath: f.path) && !uploaded.contains(k) { try await API.upload(key: k, file: f, type: "image/jpeg"); uploaded.insert(k) }
                }
                var op: [String: Any] = ["id": Edits.newId(16), "at": Int(Date().timeIntervalSince1970 * 1000), "op": "setDesign", "colId": id, "design": d]
                if let m = mains[id] { op["mainFmt"] = m } // "" clears it
                _ = try await API.json("/v1/cloud/edits?device=" + Hub.shared.deviceId, body: ["ops": [op]])
                var p = pending; p.remove(id); pending = p
                cloud[id] = d
            } catch { return } // offline, or the server can't take it yet: it stays pending
        }
    }
    private var uploaded: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: "creator.uploaded") ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: "creator.uploaded") }
    }

    // MARK: pictures

    /// Every picture key a design uses (layers' src and masks, in the CD and the vinyl).
    nonisolated static func imageKeys(_ d: CJSON) -> Set<String> {
        var out = Set<String>()
        func scan(_ o: CJSON) {
            for k in CSheet.allCases { for l in ((o[k.rawValue] as? CJSON)?["layers"] as? [CJSON] ?? []) {
                if let s = l["src"] as? String, !s.isEmpty { out.insert(s) }
                if let m = (l["mask"] as? CJSON)?["src"] as? String { out.insert(m) }
            } }
        }
        scan(d); if let v = d["vinyl"] as? CJSON { scan(v) }
        return out
    }

    /// The pictures a design needs, loaded (from memory, the phone, or the cloud).
    func images(for d: CJSON) async -> [String: UIImage] {
        var out: [String: UIImage] = [:], want: [String] = []
        for k in Self.imageKeys(d) {
            if let i = pics[k] { out[k] = i; continue }
            if let i = UIImage(contentsOfFile: imgFile(k).path) { pics[k] = i; out[k] = i; continue }
            if k.hasPrefix("art:"), let i = CoverCache.shared.memory(k) { pics[k] = i; out[k] = i; continue }
            want.append(k)
        }
        if !want.isEmpty {
            let links = await Library.shared.links(want)
            for k in want {
                guard let u = links[k], let i = await CoverCache.shared.fetch(u, key: k, size: 1600) else { continue }
                pics[k] = i; out[k] = i
            }
        }
        return out
    }

    /// A picture added on the phone: kept as a JPEG under a new cdimg: key (uploaded with the design).
    func addImage(_ img: UIImage) -> (key: String, ar: Double)? {
        let k = "cdimg:" + CreatorDoc.uid()
        let maxSide: CGFloat = 3000, s = min(1, maxSide / max(img.size.width, img.size.height))
        let size = CGSize(width: (img.size.width * s).rounded(), height: (img.size.height * s).rounded())
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        let im = UIGraphicsImageRenderer(size: size, format: f).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        guard let j = im.jpegData(compressionQuality: 0.9), (try? j.write(to: imgFile(k), options: .atomic)) != nil else { return nil }
        pics[k] = im
        return (k, Double(size.width / max(1, size.height)))
    }

    // MARK: projects

    /// What a project's design is made from.
    func source(_ c: Col) async -> CSource {
        let lib = Library.shared, songs = lib.tracks(of: c).map { (title: $0.title, dur: $0.dur) }
        let year = c.targetDate.map { String($0.prefix(4)) } ?? String(Calendar.current.component(.year, from: Date()))
        let key = c.cover.map { "art:" + $0 }
        var img: UIImage? = key.flatMap { pics[$0] ?? CoverCache.shared.memory($0) }
        if img == nil, let key, let u = await lib.coverURL(c) { img = await CoverCache.shared.fetch(u, key: key) }
        if let key, let img { pics[key] = img }
        return CSource(name: c.name, artist: c.artistLine, songs: songs, year: year, cover: key, palette: CreatorDoc.palette(img))
    }
}
