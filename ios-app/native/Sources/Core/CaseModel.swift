import CoreImage
import Foundation
import SceneKit
import UIKit
import GLTFKit2

/// The real 3D case, from the cloud (owner, Dec 6: "display the real vinyl and cds ... they're always in the cloud").
/// The desktop's CD Creator uploads each project's case as a 3D model with its art baked in: cd3d:<id> (the CD) and
/// cd3dv:<id> (the vinyl, named in the list as vinyl3d). A Store release carries its author's at /v1/store/<id>/cd/model.
/// The same models the Fire TV app turns. With no model the album shows its flat cover: the case the app would lay out by
/// itself from the cover never shows (owner).
///
/// Phone quality (owner: "make sure it doesn't load the 3D object in full quality and is scaled well to the mobile
/// chips"): every picture on the model is shrunk to 1024 px at most (768 on older phones), and at most four models are
/// kept in memory.
@MainActor final class CaseModels {
    static let shared = CaseModels()
    enum Fmt: String { case cd, vinyl }

    private var cache: [String: SCNScene] = [:]
    private var order: [String] = []
    private var none: [String: Date] = [:]
    private var loading: [String: Task<SCNScene?, Never>] = [:]

    /// Models kept in memory: more on phones with plenty of memory (an iPhone 17 Pro Max has 12 GB).
    /// Enough for a whole Library shelf, so switching pages or shelves never loads the cards again (owner, Dec 8); a memory
    /// warning empties it.
    nonisolated static let keep = ProcessInfo.processInfo.physicalMemory > 7_000_000_000 ? 28 : ProcessInfo.processInfo.physicalMemory > 5_000_000_000 ? 16 : 8
    /// Cases made from the cover are small (two pictures): many more are kept.
    nonisolated static let keepMade = 80
    private var madeOrder: [String] = []
    /// The cover each made case was made from: a new cover (an edit) makes it again (a tester: the CD kept the old
    /// name and no picture after the cover was changed)
    private var madeArt: [String: String] = [:]
    private init() {
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { let c = CaseModels.shared; c.cache = [:]; c.order = []; c.madeOrder = []; CardSnaps.clear() }
        }
    }
    /// The last used stays longest.
    private func touch(_ k: String) {
        if k.hasSuffix("|made") { madeOrder.removeAll { $0 == k }; madeOrder.append(k); if madeOrder.count > Self.keepMade { cache[madeOrder.removeFirst()] = nil } }
        else { order.removeAll { $0 == k }; order.append(k); if order.count > Self.keep { cache[order.removeFirst()] = nil } }
    }

    /// Pictures on the model are shrunk to this many pixels on the long side.
    /// The middle square of a picture that is not square, so a case's face never stretches it (owner, Dec 9).
    nonisolated static func squared(_ img: UIImage) -> UIImage {
        guard let cg = img.cgImage, cg.width != cg.height else { return img }
        let s: Int = min(cg.width, cg.height)
        let r = CGRect(x: (cg.width - s) / 2, y: (cg.height - s) / 2, width: s, height: s)
        guard let c = cg.cropping(to: r) else { return img }
        return UIImage(cgImage: c, scale: img.scale, orientation: img.imageOrientation)
    }
    nonisolated static let maxTexture: CGFloat = ProcessInfo.processInfo.physicalMemory > 5_000_000_000 ? 1024 : 768

    /// Whether this album has a saved case in this format (a quick check; the model itself is fetched by `scene`).
    func has(_ ref: AlbumRef, _ f: Fmt) -> Bool {
        if Auth.shared.guest { return false } // 3D cases are in the cloud: without an account, the flat cover
        if creatorStamp(ref, f) != nil { return true } // a Creator design is a case of its own
        switch ref {
        case .col(let id): guard let c = Library.shared.col(id), !c.isQuickAlbum else { return false }
            return f == .vinyl ? c.vinyl3d != nil : none[key(ref, f)] == nil
        case .owned: return f == .cd && none[key(ref, f)] == nil
        case .folder: return false
        }
    }

    /// The model if it is already in memory: the album page starts on the case, with no flat cover first (owner).
    func cached(_ ref: AlbumRef, _ f: Fmt) -> SCNScene? {
        if Auth.shared.guest || phoneDesign(ref, f) { return nil }
        let k = key(ref, f); guard let s = cache[k] else { return nil }; touch(k); return s
    }

    /// The model, ready to show, or nil when there is none (then the flat cover).
    func scene(_ ref: AlbumRef, _ f: Fmt) async -> SCNScene? {
        if Auth.shared.guest { return nil } // no network call without an account: the flat cover
        if phoneDesign(ref, f) { return nil } // made or changed on the phone: its own case (made) is newer than the saved one
        let k = key(ref, f)
        if let s = cache[k] { return s }
        if let t = none[k], t > Date().addingTimeInterval(-3600) { return nil }
        if case .col(let id) = ref, f == .vinyl, Library.shared.col(id)?.vinyl3d == nil { return nil }
        if case .col(let id) = ref, Library.shared.col(id)?.isQuickAlbum == true { return nil }
        if let t = loading[k] { return await t.value }
        let task = Task<SCNScene?, Never> {
            guard let file = await Self.download(ref, f) else { return nil }
            return await Task.detached(priority: .userInitiated) { Self.load(file) }.value
        }
        loading[k] = task
        let s = await task.value
        loading[k] = nil
        if let s {
            if f == .vinyl { Self.fillBack(s, ref) }
            cache[k] = s; touch(k)
        } else { none[k] = Date() }
        return s
    }

    /// A case the app makes from the cover art, for an item with no saved case when CD or Vinyl is chosen for every
    /// item (owner: "force CD and vinyl even on projects that don't have them"): a jewel case, or a sleeve with its
    /// record half out. Kept in memory like a real case.
    func made(_ ref: AlbumRef, _ f: Fmt, art: URL?) async -> SCNScene? {
        let k = key(ref, f) + "|made"
        if let s = await creatorCase(ref, f) { return s }
        guard let u = art else { return nil }
        let ck = CoverCache.key(u)
        if let s = cache[k], madeArt[k] == ck { return s }
        var img = CoverCache.shared.memory(ck)
        if img == nil { img = await CoverCache.shared.disk(ck) }
        if img == nil { img = await CoverCache.shared.fetch(u, key: ck) }
        guard let got = img else { return nil }
        let pic: UIImage = Self.squared(got) // a cover that is not square is cut to its middle, never stretched (owner, Dec 9)
        // a made case's back: the saved CD's back cover, else the track list on the cover in a gradient (owner, Dec 7)
        var back: Any? = nil
        // only a CD already here: a made vinyl never waits on the server for its back (owner, Dec 8: cards sat flat)
        if f == .vinyl {
            var cd = cache[key(ref, .cd)]
            if cd == nil, Self.keptFile(ref, .cd) != nil { cd = await scene(ref, .cd) }
            if let cd { back = Self.backCover(cd) }
        }
        let list = Self.songTitles(ref)
        // the back with the songs is drawn off the main thread (only a vinyl ever has a saved back)
        let backImg: Any
        if let back { backImg = back } else if f == .vinyl { backImg = await Self.gradientOffMain(pic, list) } else { backImg = pic }
        let s: SCNScene
        if f == .vinyl { s = Self.sleeve(pic, back: backImg) }
        else { let pr = Self.printOf(ref, list); s = Self.jewel(pic, await Self.printsOffMain(pic, pr)) }
        cache[k] = s; madeArt[k] = ck; touch(k)
        return s
    }
    /// The CD Player's own case (owner, Dec 9: the CD Player always shows a CD case, whatever the Library's settings):
    /// for any song, in a project or not, with or without a cover. The cover when it can be had, else a soft gradient of
    /// the song's own. Never nil, and touches no setting.
    func playerCase(key: String, art: URL?, titles: [String]) async -> SCNScene {
        let ck: String = art.map { CoverCache.key($0) } ?? ""
        let k: String = key + "|player|made" // with the made cases, so it never pushes a saved model out
        if let s = cache[k], madeArt[k] == ck { return s }
        var img: UIImage? = nil
        if let u = art {
            img = CoverCache.shared.memory(ck)
            if img == nil { img = await CoverCache.shared.disk(ck) }
            if img == nil { img = await CoverCache.shared.fetch(u, key: ck) }
        }
        var sq: UIImage? = nil
        if let i = img { sq = Self.squared(i) }
        let face: UIImage = sq ?? Self.plainFace(key.hasSuffix("|plain") ? String(key.dropLast(6)) : key) // the same colours as the song's plain case
        let s = Self.jewel(face, await Self.printsOffMain(face, Print(name: "", artist: "", songs: titles)))
        // a stand-in face is not kept, so the cover shows once it arrives
        if img != nil || art == nil { cache[k] = s; madeArt[k] = ck; touch(k) }
        return s
    }
    /// The CD Player's case if it is already in memory for this cover (no waiting).
    func playerCached(key: String, art: URL?) -> SCNScene? {
        let k: String = key + "|player|made"
        let ck: String = art.map { CoverCache.key($0) } ?? ""
        guard let s = cache[k], madeArt[k] == ck else { return nil }
        touch(k); return s
    }
    /// A cover for a song with none: a soft two-colour gradient from its own name, as a project with no cover shows.
    private static func plainFace(_ key: String) -> UIImage {
        let n: Int = key.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xffff }
        let h: CGFloat = CGFloat(n % 360) / 360
        let h2: CGFloat = (h + 0.06).truncatingRemainder(dividingBy: 1)
        let a = UIColor(hue: h, saturation: 0.45, brightness: 1, alpha: 1)
        let b = UIColor(hue: h2, saturation: 0.75, brightness: 0.95, alpha: 1)
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: 512, height: 512), format: f).image { ctx in
            let colors: [CGColor] = [a.cgColor, b.cgColor]
            guard let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: [0, 1]) else { return }
            ctx.cgContext.drawLinearGradient(g, start: .zero, end: CGPoint(x: 512, y: 512), options: [])
        }
    }
    func madeCached(_ ref: AlbumRef, _ f: Fmt, art: URL?) -> SCNScene? {
        let k = key(ref, f) + "|made"
        if let st = creatorStamp(ref, f) { guard let s = cache[k], madeArt[k] == st else { return nil }; touch(k); return s }
        guard let s = cache[k], let u = art, madeArt[k] == CoverCache.key(u) else { return nil }
        touch(k); return s
    }
    /// A project with a Creator design (owner, Dec 12: CDs and vinyls are made on the phone too): its case is drawn
    /// from the design, in place of the one made from the cover. The desktop's own saved model still wins unless the
    /// design was made or changed on this phone (it is newer than any saved model then).
    private func creatorStamp(_ ref: AlbumRef, _ f: Fmt) -> String? {
        guard case .col(let id) = ref else { return nil }
        let c = CreatorStore.shared
        guard f == .vinyl ? c.hasVinyl(id) : c.hasCD(id) else { return nil }
        return "creator|" + String(c.stamp[id] ?? 0) + "|" + String(c.local[id] != nil)
    }
    private func phoneDesign(_ ref: AlbumRef, _ f: Fmt) -> Bool {
        guard case .col(let id) = ref, CreatorStore.shared.local[id] != nil else { return false }
        return f == .vinyl ? CreatorStore.shared.hasVinyl(id) : CreatorStore.shared.hasCD(id)
    }
    private func creatorCase(_ ref: AlbumRef, _ f: Fmt) async -> SCNScene? {
        guard let st = creatorStamp(ref, f), case .col(let id) = ref, let full = CreatorStore.shared.design(id) else { return nil }
        let k = key(ref, f) + "|made"
        if let s = cache[k], madeArt[k] == st { return s }
        let v = f == .vinyl
        guard let d: CJSON = v ? full["vinyl"] as? CJSON : full else { return nil }
        let im = await CreatorStore.shared.images(for: d)
        let s: SCNScene = await Task.detached(priority: .userInitiated) {
            v ? CreatorScene.sleeve(CreatorScene.vinylPrints(d, im)) : CreatorScene.jewel(CreatorScene.cdPrints(d, im), design: d)
        }.value
        cache[k] = s; madeArt[k] = st; touch(k)
        return s
    }

    /// Drops this item's cases from memory and from the phone, so the next look fetches them again (pull to refresh).
    func forget(_ ref: AlbumRef) {
        for f in [Fmt.cd, .vinyl] { let k = key(ref, f); cache[k] = nil; cache[k + "|made"] = nil; none[k] = nil }
        let dir = KeptDir.url("cases")
        let pre = ref.id.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression) + "-"
        for n in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] where n.hasPrefix(pre) {
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(n))
        }
    }

    private static func plane(_ w: CGFloat, _ h: CGFloat, _ c: Any) -> SCNNode {
        let g = SCNPlane(width: w, height: h); let m = SCNMaterial(); m.diffuse.contents = c; m.lightingModel = .constant
        m.isDoubleSided = false; g.materials = [m]; return SCNNode(geometry: g)
    }
    private static func box(_ w: CGFloat, _ h: CGFloat, _ l: CGFloat, _ c: UIColor, clear: Bool = false) -> SCNNode {
        let g = SCNBox(width: w, height: h, length: l, chamferRadius: min(w, h, l) * 0.08)
        let m = SCNMaterial(); m.diffuse.contents = c
        if clear { m.blendMode = .alpha; m.transparency = 0.05; m.writesToDepthBuffer = false; m.specular.intensity = 0 }
        g.materials = [m]; return SCNNode(geometry: g)
    }
    /// The cover's average colour (r, g, b in 0...1).
    nonisolated private static func avgRGB(_ img: UIImage) -> (CGFloat, CGFloat, CGFloat) {
        guard let cg = img.cgImage else { return (0.3, 0.3, 0.3) }
        var px = [UInt8](repeating: 0, count: 4)
        guard let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return (0.3, 0.3, 0.3) }
        ctx.interpolationQuality = .medium
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        return (CGFloat(px[0]) / 255, CGFloat(px[1]) / 255, CGFloat(px[2]) / 255)
    }
    /// What a made CD prints, as the desktop CD Creator's CD100 auto design lays it out (creator/core.js autoDesign).
    struct Print: Sendable { var name: String; var artist: String; var songs: [String] }
    /// One sheet drawn at 4 px per mm, scale 1 (a texture). `mm` is the sheet's size in mm.
    nonisolated private static func sheet(_ mm: CGSize, _ bg: UIColor, _ draw: (CGContext, CGFloat) -> Void) -> UIImage {
        let k: CGFloat = 4, f = UIGraphicsImageRendererFormat(); f.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: mm.width * k, height: mm.height * k), format: f).image { c in
            bg.setFill(); c.fill(CGRect(x: 0, y: 0, width: mm.width * k, height: mm.height * k)); draw(c.cgContext, k)
        }
    }
    nonisolated private static func text(_ s: String, mm size: CGFloat, k: CGFloat, bold: Bool = false, color: UIColor, align: NSTextAlignment = .center, kern: CGFloat = 0) -> [NSAttributedString.Key: Any] {
        let p = NSMutableParagraphStyle(); p.alignment = align; p.lineHeightMultiple = 1.15; p.lineBreakMode = .byTruncatingTail
        let font = UIFont(name: bold ? "Arial-BoldMT" : "ArialMT", size: size * k) ?? .systemFont(ofSize: size * k, weight: bold ? .heavy : .regular)
        return [.font: font, .foregroundColor: color, .paragraphStyle: p, .kern: kern * size * k]
    }
    /// The CD100 prints of a made case: the tray card's back (the cover's colour darkened, the title in capitals, the
    /// numbered songs), a spine ("ARTIST · NAME"), the booklet's inside and the card under the tray (off-white).
    nonisolated static func cd100Prints(_ img: UIImage, _ p: Print) -> (tray: UIImage, spine: UIImage, inside: UIImage, under: UIImage) {
        let (r, g, b) = avgRGB(img), dark = UIColor(red: r * 0.45, green: g * 0.45, blue: b * 0.45, alpha: 1)
        let paper = UIColor(red: 0xf4 / 255, green: 0xf4 / 255, blue: 0xf2 / 255, alpha: 1)
        let tw: CGFloat = 137.3, th: CGFloat = 117.5 // the tray card between its two 6.35 mm spines
        let tray = sheet(CGSize(width: tw, height: th), dark) { _, k in
            let t = p.name.uppercased() as NSString
            t.draw(with: CGRect(x: 10 * k, y: 13 * k, width: (tw - 20) * k, height: 8 * k), options: [.usesLineFragmentOrigin], attributes: text("", mm: 5, k: k, bold: true, color: .white, kern: 0.08), context: nil)
            let n = max(1, p.songs.count), size: CGFloat = min(3.3, 78 / (CGFloat(n) * 1.15)), lh = size * 1.15 * k
            var y = (th / 2 + 6) * k - CGFloat(n) * lh / 2
            for (i, s) in p.songs.enumerated() {
                NSString(string: String(format: "%02d  ", i + 1) + s).draw(with: CGRect(x: 15 * k, y: y, width: (tw - 30) * k, height: lh), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: text("", mm: size, k: k, color: .white, align: .left), context: nil)
                y += lh
            }
        }
        let spine = sheet(CGSize(width: th, height: 6.35), dark) { _, k in
            let s = ([p.artist, p.name].filter { !$0.isEmpty }.joined(separator: "  ·  ")).uppercased() as NSString
            s.draw(with: CGRect(x: 6 * k, y: 1.5 * k, width: (th - 12) * k, height: 4 * k), options: [.usesLineFragmentOrigin], attributes: text("", mm: 3, k: k, bold: true, color: .white), context: nil)
        }
        let fw: CGFloat = 120.65
        let inside = sheet(CGSize(width: fw, height: fw), paper) { _, k in
            (p.name as NSString).draw(with: CGRect(x: 10 * k, y: 13 * k, width: (fw - 20) * k, height: 8 * k), options: [.usesLineFragmentOrigin], attributes: text("", mm: 5.5, k: k, bold: true, color: UIColor(white: 0.07, alpha: 1)), context: nil)
            let lines = p.songs.enumerated().map { String(format: "%02d  ", $0.offset + 1) + $0.element }.joined(separator: "\n") + (p.artist.isEmpty ? "" : "\n\nAll songs by \(p.artist)")
            (lines as NSString).draw(with: CGRect(x: 12 * k, y: 26 * k, width: (fw - 24) * k, height: (fw - 36) * k), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: text("", mm: 3, k: k, color: UIColor(white: 0.13, alpha: 1), align: .left), context: nil)
        }
        let under = sheet(CGSize(width: 32, height: 28), paper) { _, _ in }
        return (tray, spine, inside, under)
    }
    /// A CD jewel case made as the desktop CD Creator builds its CD100 case (owner, Dec 10: "CD100"): 142 × 125 × 10.4 mm,
    /// clear shell and lid hinged on the left, the cover as the booklet front under the lid, a clear tray over the
    /// off-white card, the disc 4.77 mm right of centre printed with the cover, and the tray card's back and spines on
    /// the cover's colour darkened. The desktop's sizes (cm) times 0.1. The lid is named "Lid" and its clear plastic has
    /// no picture, so a Library card still leaves the clear front out (CaseView.clearLid); the booklet stays.
    private static func jewel(_ img: UIImage, _ pr: (tray: UIImage, spine: UIImage, inside: UIImage, under: UIImage)) -> SCNScene {
        let s = SCNScene(), root = SCNNode()
        let W: CGFloat = 1.42, H: CGFloat = 1.25, T: CGFloat = 0.104, discX: CGFloat = 0.0477
        func clearM(_ a: CGFloat) -> SCNMaterial {
            let m = SCNMaterial(); m.diffuse.contents = UIColor(white: 0.96, alpha: 1); m.transparency = a; m.blendMode = .alpha
            m.writesToDepthBuffer = false; m.isDoubleSided = true; m.specular.contents = UIColor.white; m.shininess = 0.9; return m
        }
        let shell = clearM(0.07), thick = clearM(0.18), trayM = clearM(0.22)
        func add(_ g: SCNGeometry, _ m: SCNMaterial, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, _ to: SCNNode) -> SCNNode {
            g.materials = [m]; let n = SCNNode(geometry: g); n.position = SCNVector3(Float(x), Float(y), Float(z)); to.addChildNode(n); return n
        }
        func bx(_ w: CGFloat, _ h: CGFloat, _ d: CGFloat, _ m: SCNMaterial, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, _ to: SCNNode) {
            _ = add(SCNBox(width: w, height: h, length: d, chamferRadius: 0), m, x, y, z, to)
        }
        func pic(_ w: CGFloat, _ h: CGFloat, _ c: Any, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, ry: Float = 0, _ to: SCNNode) {
            let m = SCNMaterial(); m.diffuse.contents = c; m.lightingModel = .constant
            add(SCNPlane(width: w, height: h), m, x, y, z, to).eulerAngles.y = ry
        }
        // the base: back wall and four sides
        bx(W, H, 0.01, shell, 0, 0, 0.005, root)
        bx(W, 0.012, T * 0.72, shell, 0, H / 2 - 0.006, T * 0.36, root); bx(W, 0.012, T * 0.72, shell, 0, -H / 2 + 0.006, T * 0.36, root)
        bx(0.01, H - 0.024, T * 0.72, shell, W / 2 - 0.005, 0, T * 0.36, root); bx(0.01, H - 0.024, T * 0.72, shell, -W / 2 + 0.005, 0, T * 0.36, root)
        // the tray card: its back, the card under the tray, and a spine folded into each end
        let bw: CGFloat = 1.373, th: CGFloat = 1.175, sd: CGFloat = 0.0635
        pic(bw, th, pr.tray, 0, 0, 0.0104, ry: .pi, root)
        pic(bw, th, pr.under, 0, 0, 0.0108, root)
        pic(th, sd, pr.spine, W / 2 - 0.011, 0, 0.0104 + sd / 2, ry: .pi / 2, root)
        pic(th, sd, pr.spine, -W / 2 + 0.011, 0, 0.0104 + sd / 2, ry: -.pi / 2, root)
        root.childNodes.suffix(2).forEach { $0.eulerAngles.z = .pi / 2 } // the spines run up the ends
        bx(0.006, H - 0.034, T * 0.88, thick, -W / 2 + 0.027, 0, T * 0.46, root) // inner spine wall at the fold
        for sy: CGFloat in [1, -1] { bx(0.066, 0.082, T * 0.97, thick, -W / 2 + 0.033, sy * (H / 2 - 0.041), T * 0.49, root) } // hinge blocks
        // the clear tray and its hub, under the disc
        bx(W - 0.058, H - 0.05, 0.006, trayM, 0.002, 0, 0.066, root)
        add(SCNCylinder(radius: 0.077, height: 0.016), trayM, discX, 0, 0.074, root).eulerAngles.x = .pi / 2
        // the disc, printed with the cover over silver, named "Record" so it slides out and spins as a saved CD's does
        let g = SCNCylinder(radius: 0.595, height: 0.012)
        let face = SCNMaterial(); face.diffuse.contents = img; face.lightingModel = .constant
        let edge = SCNMaterial(); edge.diffuse.contents = UIColor(white: 0.86, alpha: 1); edge.metalness.contents = 1.0; edge.roughness.contents = 0.16
        g.materials = [edge, face, edge]
        let disc = SCNNode(geometry: g); disc.name = "Record"; disc.eulerAngles.x = .pi / 2
        disc.position = SCNVector3(Float(discX), 0, 0.076)
        let hole = SCNNode(geometry: SCNCylinder(radius: 0.075, height: 0.014)); hole.geometry?.firstMaterial = clearM(0.3); disc.addChildNode(hole)
        root.addChildNode(disc)
        // the lid, hinged on the left: clear plastic (no picture, so a Library card leaves it out) with the booklet under it
        let lid = SCNNode(); lid.name = "Lid"; lid.position = SCNVector3(Float(-W / 2), 0, Float(T)); root.addChildNode(lid)
        bx(W, H, 0.01, shell, W / 2, 0, -0.005, lid)
        let rd = min(0.032, T * 0.5)
        bx(W - 0.14, 0.01, rd, shell, W / 2 + 0.07, H / 2 - 0.005, -0.02, lid); bx(W - 0.14, 0.01, rd, shell, W / 2 + 0.07, -H / 2 + 0.005, -0.02, lid)
        for y in [H / 2 - 0.041, -H / 2 + 0.041] { add(SCNCylinder(radius: 0.015, height: 0.08), shell, 0.002, y, -0.016, lid) }
        let bs: CGFloat = 1.2065
        pic(bs, bs, img, W / 2 + 0.045, 0, -0.0115, lid)
        pic(bs, bs, pr.inside, W / 2 + 0.045, 0, -0.0122, ry: .pi, lid)
        s.rootNode.addChildNode(root); return s
    }
    /// A record sleeve with the cover on both sides and the black record half out to the right, its label the cover.
    /// The back cover of a saved CD: the textured part that sits furthest back (most negative z), as its texture.
    private static func backCover(_ cd: SCNScene) -> Any? {
        var best: (z: Float, c: Any)? = nil
        cd.rootNode.enumerateChildNodes { n, _ in
            guard let g = n.geometry, n.name != "Lid", let c = g.firstMaterial?.diffuse.contents, c is UIImage || c is CGImage || c is URL || c is String else { return }
            let (lo, hi) = n.boundingBox
            guard hi.x - lo.x > 0.001, hi.y - lo.y > 0.001 else { return }
            let z: Float = n.convertPosition(SCNVector3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2), to: nil).z
            if best == nil || z < best!.z { best = (z, c) }
        }
        // a blank back (all white or all black: never authored) is no back cover: the gradient with the songs stands in
        // (owner, Dec 7: a made vinyl showed a plain white back)
        guard let c = best?.c else { return nil }
        let cg: CGImage? = (c as? UIImage)?.cgImage ?? (CFGetTypeID(c as CFTypeRef) == CGImage.typeID ? (c as! CGImage) : nil)
        guard let cg else { return nil }
        var px = [UInt8](repeating: 0, count: 4)
        guard let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return c }
        ctx.interpolationQuality = .medium
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        let avg = (Int(px[0]) + Int(px[1]) + Int(px[2])) / 3
        return avg > 240 || avg < 8 ? nil : c
    }
    /// The cover under a dark gradient: the back of a made vinyl when the album has no back cover.
    /// The album's song names, in order.
    private static func songTitles(_ ref: AlbumRef) -> [String] {
        let lib = Library.shared
        switch ref {
        case .col(let id): return lib.col(id).map { lib.tracks(of: $0).map(\.title) } ?? []
        case .owned(let o): return o.songs.map { o.songTitle($0) }
        case .folder: return []
        }
    }
    /// What a made CD of this album prints: its name, artist and songs.
    private static func printOf(_ ref: AlbumRef, _ songs: [String]) -> Print {
        switch ref {
        case .col(let id): let c = Library.shared.col(id); return Print(name: c?.name ?? "", artist: c?.artistLine ?? "", songs: songs)
        case .owned(let o): return Print(name: o.title, artist: o.artist, songs: songs)
        case .folder: return Print(name: "", artist: "", songs: songs)
        }
    }
    /// cd100Prints(), drawn on a background thread.
    private static func printsOffMain(_ img: UIImage, _ p: Print) async -> (tray: UIImage, spine: UIImage, inside: UIImage, under: UIImage) {
        await Task.detached(priority: .userInitiated) { CaseModels.cd100Prints(img, p) }.value
    }
    /// gradient(), drawn on a background thread.
    private static func gradientOffMain(_ img: UIImage, _ list: [String]) async -> UIImage {
        let t = Task.detached(priority: .userInitiated) { () -> UIImage in CaseModels.gradient(img, list) }
        return await t.value
    }
    /// 512 × 512 pixels (scale 1): a texture, so the screen's scale only made it nine times the work.
    nonisolated static func gradient(_ img: UIImage, _ list: [String] = []) -> UIImage {
        let r = CGRect(x: 0, y: 0, width: 512, height: 512)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: r.size, format: format).image { ctx in
            img.draw(in: r)
            let cs = CGColorSpaceCreateDeviceRGB()
            let cols = [UIColor.black.withAlphaComponent(0.15).cgColor, UIColor.black.withAlphaComponent(0.85).cgColor] as CFArray
            if let gr = CGGradient(colorsSpace: cs, colors: cols, locations: [0, 1]) {
                ctx.cgContext.drawLinearGradient(gr, start: .zero, end: CGPoint(x: 0, y: r.height), options: [])
            }
            // the track list, numbered, in white on the gradient; smaller for long albums so every song fits
            guard !list.isEmpty else { return }
            let n = CGFloat(list.count), line: CGFloat = min(26, 440 / n), font = UIFont(name: "Arial-BoldMT", size: line * 0.72) ?? .boldSystemFont(ofSize: line * 0.72)
            let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.white]
            var y: CGFloat = (r.height - n * line) / 2
            for (i, t) in list.enumerated() {
                NSString(string: "\(i + 1).  " + t).draw(with: CGRect(x: 40, y: y, width: r.width - 80, height: line), options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], attributes: attrs, context: nil)
                y += line
            }
        }
    }
    private static func sleeve(_ img: UIImage, back backImg: Any) -> SCNScene {
        let s = SCNScene(), root = SCNNode()
        let disc = SCNNode(geometry: SCNCylinder(radius: 0.48, height: 0.01))
        // the normal black vinyl, grooves and sheen drawn in (the desktop's record), unlit so the lights never turn it grey
        // (owner: records with no colour set showed as a faint grey ghost; they should be solid black like the rest)
        let rec = SCNMaterial(); rec.diffuse.contents = recordGrooves; rec.lightingModel = .constant; rec.transparency = 1; rec.blendMode = .replace
        let rim = SCNMaterial(); rim.diffuse.contents = UIColor(white: 0.22, alpha: 1); rim.lightingModel = .constant // the lit edge
        disc.geometry!.materials = [rim, rec, rec] // side, top, bottom
        // the record and its label as one part, "Record", half out to the right: a Library card slides it into the
        // sleeve ("Jacket") while another album plays
        let record = SCNNode(); record.name = "Record"; record.position = SCNVector3(0.32, 0, -0.012); root.addChildNode(record)
        disc.eulerAngles.x = .pi / 2; record.addChildNode(disc)
        let label = plane(0.32, 0.32, img); label.geometry = SCNCylinder(radius: 0.16, height: 0.012); label.geometry!.firstMaterial = { let m = SCNMaterial(); m.diffuse.contents = img; m.lightingModel = .constant; return m }()
        label.eulerAngles.x = .pi / 2; record.addChildNode(label)
        let jacket = box(1.0, 1.0, 0.016, UIColor(white: 0.9, alpha: 1)); jacket.name = "Jacket"; root.addChildNode(jacket)
        let front = plane(1.0, 1.0, img); front.position = SCNVector3(0, 0, 0.0085); root.addChildNode(front)
        let back = plane(1.0, 1.0, backImg); back.position = SCNVector3(0, 0, -0.0085); back.eulerAngles.y = .pi; root.addChildNode(back)
        s.rootNode.addChildNode(root); return s
    }

    private func key(_ ref: AlbumRef, _ f: Fmt) -> String { ref.id + "|" + f.rawValue }

    /// The .glb, kept on the phone (KeptDir) and shown from there first (owner, Dec 8: offline first; on a weak signal the
    /// Library's cases sat flat while each waited on the server). The exact copy (this stamp) is used at once and, when a
    /// week old, refreshed behind it for next time. With only an older stamp kept, the new one is asked for briefly, and
    /// the older one shown when that fails. Nothing kept: fetched, with a short wait.
    private static func download(_ ref: AlbumRef, _ f: Fmt) async -> URL? {
        let dir = KeptDir.url("cases")
        var stamp = ""
        // each saved case's stamp (vinyl3d, cd3d): a new one means the case was sent again, so it is fetched again
        if case .col(let id) = ref, let c = Library.shared.col(id) { stamp = (f == .vinyl ? c.vinyl3d : c.cd3d) ?? "" }
        let name = (ref.id + "-" + f.rawValue + "-" + stamp).replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression) + ".glb"
        let file = dir.appendingPathComponent(name)
        if FileManager.default.fileExists(atPath: file.path) {
            let at = (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date ?? .distantPast
            if at < Date().addingTimeInterval(-7 * 86400), Net.shared.online { Task { _ = await fetch(ref, f, to: file) } }
            return file
        }
        let kept = keptFile(ref, f)
        if !Net.shared.online { return kept }
        return await fetch(ref, f, to: file, wait: kept == nil ? 20 : 8) ?? kept
    }
    /// Any copy of this case kept on the phone, whatever its stamp.
    static func keptFile(_ ref: AlbumRef, _ f: Fmt) -> URL? {
        let dir = KeptDir.url("cases")
        let pre = (ref.id + "-" + f.rawValue + "-").replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
        return ((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).first { $0.hasPrefix(pre) }.map { dir.appendingPathComponent($0) }
    }
    /// Fetches the case into `file` (dropping older stamps of it); nil when it can't.
    private static func fetch(_ ref: AlbumRef, _ f: Fmt, to file: URL, wait: TimeInterval = 30) async -> URL? {
        do {
            let data: Data
            switch ref {
            case .col(let id):
                let k = (f == .vinyl ? "cd3dv:" : "cd3d:") + id
                guard let u = await Library.shared.links([k])[k] else { return nil }
                var r = URLRequest(url: u); r.timeoutInterval = wait
                let (d, resp) = try await URLSession.shared.data(for: r)
                guard (resp as? HTTPURLResponse)?.statusCode == 200 else { return nil }
                data = d
            case .owned(let o):
                guard f == .cd else { return nil }
                data = try await API.raw("/v1/store/" + (o.release.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? o.release) + "/cd/model")
            case .folder: return nil
            }
            // a .glb starts with "glTF"; anything else (an error page) is not a model
            guard data.count > 20, data.prefix(4) == Data([0x67, 0x6C, 0x54, 0x46]) else { return nil }
            if let old = keptFile(ref, f), old != file { try? FileManager.default.removeItem(at: old) }
            try data.write(to: file, options: .atomic)
            return file
        } catch { return nil }
    }

    /// Reads the .glb into a scene and shrinks its pictures to phone size.
    nonisolated private static func load(_ file: URL) -> SCNScene? {
        guard let asset = try? GLTFAsset(url: file, options: [:]) else { return nil }
        let scene = GLTFSCNSceneSource(asset: asset).defaultScene
        guard let scene else { return nil }
        scene.rootNode.enumerateHierarchy { n, _ in
            n.castsShadow = false
            for m in n.geometry?.materials ?? [] {
                for p in [m.diffuse, m.emission, m.normal, m.metalness, m.roughness, m.ambientOcclusion, m.transparent, m.specular] { shrink(p) }
                // no colour boost: option U (owner: "U is perfect") is the print exactly as the file has it, unlit
            }
        }
        // the CD's underside: the desktop prints a pastel rainbow there; the phone shows a soft chrome shine instead (owner,
        // Dec 8: "not a fan... give it a more chrome subtle shine")
        scene.rootNode.childNode(withName: "Disc", recursively: true)?.enumerateHierarchy { n, _ in
            for m in n.geometry?.materials ?? [] where cgImage(m.diffuse.contents).map(isRainbow) == true { m.diffuse.contents = chromeDisc }
        }
        // the record of a saved vinyl is solid: no see-through faces (owner: a faint grey ghost record on some cards)
        if let rec = scene.rootNode.childNode(withName: "Record", recursively: true) {
            rec.enumerateHierarchy { n, _ in
                guard let g = n.geometry else { return }
                // the labels ("Side A", "Side B", or a part under one) keep their print
                var p: SCNNode? = n
                while let x = p, x !== rec { if (x.name ?? "").hasPrefix("Side ") { return }; p = x.parent }
                // (owner, Dec 7, the album page: the record still showed grey) every face gets the black grooved vinyl,
                // unlit, the same record the phone makes: solid, never lit grey by the scene's lights
                g.materials = g.materials.map { _ in
                    let m = SCNMaterial(); m.diffuse.contents = recordGrooves; m.lightingModel = .constant
                    m.transparency = 1; m.blendMode = .replace; m.writesToDepthBuffer = true; m.isDoubleSided = true; return m
                }
            }
        }
        // no inner sleeve on the phone (owner, Dec 8: "don't even RENDER or send inner sleeve to ios... just sleeve with
        // front and back that's it"): the desktop names it "Sleeve" (prints "Sleeve front" / "Sleeve back"); it is dropped
        // (vinyls only: a CD has no "Record")
        if scene.rootNode.childNode(withName: "Record", recursively: true) != nil {
            let inner: (SCNNode) -> Bool = { n in let l = (n.name ?? "").lowercased(); return l == "sleeve" || l.hasPrefix("sleeve ") || l.contains("inner") }
            scene.rootNode.childNodes(passingTest: { n, _ in inner(n) }).forEach { $0.removeFromParentNode() }
        }
        return scene
    }

    /// The desktop's rainbow underside: grey #d8d8de under a pastel conic that starts pink at 3 o'clock and goes round
    /// twice, so the two ends of a line through the middle show the same colour (pink across, green-yellow up and down).
    nonisolated private static func isRainbow(_ cg: CGImage) -> Bool {
        var px = [UInt8](repeating: 0, count: 16 * 16 * 4)
        guard let ctx = CGContext(data: &px, width: 16, height: 16, bitsPerComponent: 8, bytesPerRow: 64, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: 16, height: 16))
        func at(_ x: Int, _ y: Int) -> (Int, Int, Int) { let i = (y * 16 + x) * 4; return (Int(px[i]), Int(px[i + 1]), Int(px[i + 2])) }
        func near(_ a: (Int, Int, Int), _ b: (Int, Int, Int)) -> Bool { abs(a.0 - b.0) < 18 && abs(a.1 - b.1) < 18 && abs(a.2 - b.2) < 18 }
        let pink = (237, 196, 198) // .55 of #ffb3b3 over #d8d8de
        return near(at(14, 8), pink) && near(at(1, 8), pink) && near(at(8, 1), at(8, 14)) && !near(at(8, 1), pink)
    }
    /// A soft chrome shine for the CD's underside: pale silvers turning round the middle, low contrast.
    nonisolated private static let chromeDisc: CGImage? = {
        let r = CGRect(x: 0, y: 0, width: 512, height: 512)
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
        return UIGraphicsImageRenderer(size: r.size, format: f).image { c in
            let x = c.cgContext
            x.setFillColor(UIColor(red: 0.85, green: 0.87, blue: 0.9, alpha: 1).cgColor); x.fill(r)
            let hex = [0xdfe5ec, 0xa9b1bc, 0xf6f8fb, 0xbcc3cd, 0xe9edf2, 0xa2abb6, 0xf2f5f8, 0xb6bec8, 0xdfe5ec]
            let g = CAGradientLayer(); g.type = .conic; g.frame = r
            g.colors = hex.map { UIColor(red: CGFloat($0 >> 16 & 255) / 255, green: CGFloat($0 >> 8 & 255) / 255, blue: CGFloat($0 & 255) / 255, alpha: 0.6).cgColor }
            g.startPoint = CGPoint(x: 0.5, y: 0.5); g.endPoint = CGPoint(x: 0.5 + cos(0.44), y: 0.5 + sin(0.44)) // turned 0.44 rad
            g.render(in: x)
        }.cgImage
    }()

    /// A picture from a material's contents, if it is one.
    nonisolated private static func cgImage(_ c: Any?) -> CGImage? {
        guard let c else { return nil }
        if let u = c as? UIImage { return u.cgImage }
        if CFGetTypeID(c as CFTypeRef) == CGImage.typeID { return (c as! CGImage) }
        return nil
    }
    /// All white or all black: a print never authored.
    private static func blank(_ cg: CGImage) -> Bool {
        var px = [UInt8](repeating: 0, count: 4)
        guard let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.interpolationQuality = .medium
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        let avg = (Int(px[0]) + Int(px[1]) + Int(px[2])) / 3
        return avg > 240 || avg < 8
    }
    /// A saved vinyl with no back cover (none, or blank) gets the front cover under a gradient with the track list on its
    /// back (owner, Dec 8: "if there isn't a sleeve back image then put the tracklist and a gradient of the front cover").
    private static func fillBack(_ s: SCNScene, _ ref: AlbumRef) {
        let root = s.rootNode
        guard let front = root.childNode(withName: "Front", recursively: true), let fc = cgImage(front.geometry?.firstMaterial?.diffuse.contents) else { return }
        guard let back = root.childNode(withName: "Back", recursively: true), let m = back.geometry?.firstMaterial else { return }
        if let bc = cgImage(m.diffuse.contents), !blank(bc) { return }
        m.diffuse.contents = gradient(UIImage(cgImage: fc), songTitles(ref))
    }

    /// Prints a little richer (saturation +20 %, vibrance, a touch of contrast), so the art reads strongly through the
    /// case (owner: "raise the color saturation and vibrance of the art").
    nonisolated private static func richer(_ p: SCNMaterialProperty) {
        let cg: CGImage?
        if let c = p.contents, CFGetTypeID(c as CFTypeRef) == CGImage.typeID { cg = (c as! CGImage) }
        else if let u = p.contents as? UIImage { cg = u.cgImage }
        else { cg = nil }
        guard let cg else { return }
        var img = CIImage(cgImage: cg)
        let cc = CIFilter(name: "CIColorControls")!
        cc.setValue(img, forKey: kCIInputImageKey); cc.setValue(1.2, forKey: kCIInputSaturationKey); cc.setValue(1.05, forKey: kCIInputContrastKey)
        img = cc.outputImage ?? img
        if let v = CIFilter(name: "CIVibrance") { v.setValue(img, forKey: kCIInputImageKey); v.setValue(0.3, forKey: "inputAmount"); img = v.outputImage ?? img }
        if let out = CIContext(options: [.useSoftwareRenderer: false]).createCGImage(img, from: img.extent) { p.contents = out }
    }

    nonisolated private static func shrink(_ p: SCNMaterialProperty) {
        let cg: CGImage?
        if let c = p.contents, CFGetTypeID(c as CFTypeRef) == CGImage.typeID { cg = (c as! CGImage) }
        else if let u = p.contents as? UIImage { cg = u.cgImage }
        else { cg = nil }
        guard let cg else { return }
        let w = CGFloat(cg.width), h = CGFloat(cg.height), s = min(1, maxTexture / max(w, h))
        guard s < 1 else { return }
        let size = CGSize(width: (w * s).rounded(), height: (h * s).rounded())
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = cg.alphaInfo == .none || cg.alphaInfo == .noneSkipLast || cg.alphaInfo == .noneSkipFirst
        p.contents = UIGraphicsImageRenderer(size: size, format: f).image { _ in UIImage(cgImage: cg).draw(in: CGRect(origin: .zero, size: size)) }.cgImage
        p.mipFilter = .linear
    }
}

/// The record's face: 20 % off black (#333336, owner: "no true black") with fine grooves, the gaps between songs and a soft sheen, as on the desktop.
private let recordGrooves: UIImage = {
    let n: CGFloat = 512, c = CGPoint(x: n / 2, y: n / 2)
    let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
    return UIGraphicsImageRenderer(size: CGSize(width: n, height: n), format: f).image { ctx in
        let g = ctx.cgContext
        g.setFillColor(UIColor(red: 0.2, green: 0.2, blue: 0.21, alpha: 1).cgColor); g.fill(CGRect(x: 0, y: 0, width: n, height: n))
        var r: CGFloat = 80
        while r < n / 2 {
            g.setStrokeColor(UIColor(white: 1, alpha: 0.03 + 0.05 * abs(sin(r * 0.74))).cgColor); g.setLineWidth(0.5)
            g.strokeEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)); r += 0.8
        }
        for r in [114, 150, 184, 215] as [CGFloat] { // the gaps between songs
            g.setStrokeColor(UIColor(white: 0.06, alpha: 1).cgColor); g.setLineWidth(1.6) // dark gaps keep it reading as a black record
            g.strokeEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
        }
        // the sheen: two soft light wedges across the grooves
        for a in [CGFloat(0.6), 0.6 + .pi] {
            g.saveGState(); g.translateBy(x: c.x, y: c.y); g.rotate(by: a)
            g.move(to: .zero); g.addArc(center: .zero, radius: n / 2, startAngle: -0.35, endAngle: 0.35, clockwise: false); g.closePath(); g.clip()
            let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [UIColor(white: 1, alpha: 0.16).cgColor, UIColor(white: 1, alpha: 0).cgColor] as CFArray, locations: [0, 1])!
            g.drawRadialGradient(grad, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: n / 2, options: [])
            g.restoreGState()
        }
        // a faint light on the edge, so the black record reads against a dark card (owner, Dec 7)
        let e = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [UIColor(white: 1, alpha: 0).cgColor, UIColor(white: 1, alpha: 0.30).cgColor] as CFArray, locations: [0, 1])!
        g.saveGState(); g.addEllipse(in: CGRect(x: 0, y: 0, width: n, height: n)); g.clip()
        g.drawRadialGradient(e, startCenter: c, startRadius: n / 2 - 10, endCenter: c, endRadius: n / 2, options: [])
        g.restoreGState()
    }
}()
