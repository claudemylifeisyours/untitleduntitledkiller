import Foundation
import Metal
import SceneKit
import UIKit

/// The release zip's "3D CD" folder (the desktop's addCD3Dx). The computer builds the CD live; the iPhone uses the CD
/// the project saved to the cloud (cd3d:<id>, kept on the phone by CaseModels):
/// - "<name> CD.glb": the saved model, its original bytes;
/// - kit/: each panel picture inside the model ("panel:<key>" materials, the desktop's panel keys) and kit.json;
/// - preview.png: the case drawn offscreen at 1600 × 1600, lit as the album page lights it;
/// - README.txt: the desktop's text, for what is here.
/// print/ is left out: the desktop draws the 300 dpi print files (3 mm bleed) from the CD design itself, which the
/// model's panel pictures cannot stand in for at print size. With no saved CD, or when any step fails, there is no folder.
@MainActor enum ReleaseCD {
    /// A file for the folder: its path under "3D CD/", and the file in the work folder.
    struct Part {
        let path: String
        let file: URL
    }
    /// The folder's files in the computer's order, and the model's name (for the release README).
    struct Folder {
        let parts: [Part]
        let model: String
    }

    /// The desktop's SHEETS sizes in mm (w, h), for kit.json when the model does not carry them.
    static let sheets: [String: (Double, Double)] = [
        "front": (120.65, 120.65), "inside": (120.65, 120.65), "tray": (150, 117.5), "trayIn": (137.3, 117.5),
        "spineL": (117.5, 6.35), "spineR": (117.5, 6.35), "disc": (120, 120)
    ]

    static func make(_ c: Col, work: URL) async -> Folder? {
        if c.isFolder || c.isQuickAlbum || Auth.shared.guest { return nil }
        let ref = AlbumRef.col(c.id)
        // fetches the saved CD into the phone's kept folder when it is not there yet (as the album page does). The
        // stamp (cd3d) is not in every library list, so a project without one may still have a CD: with no stamp and
        // nothing kept, the fetch gets a few seconds instead of the album page's 20 (it carries on for next time)
        let known: Bool = c.cd3d != nil || CaseModels.keptFile(ref, .cd) != nil
        var scene: SCNScene? = nil
        if known {
            scene = await CaseModels.shared.scene(ref, .cd)
        } else {
            scene = await sceneWithin(ref, seconds: 5)
        }
        guard let kept = CaseModels.keptFile(ref, .cd) else { return nil }
        let fm = FileManager.default
        let dir: URL = work.appendingPathComponent("3d-cd", isDirectory: true)
        try? fm.removeItem(at: dir)
        do { try fm.createDirectory(at: dir, withIntermediateDirectories: true) } catch { return nil }
        // a copy, so a refresh of the kept model while the zip is written cannot take it away
        let glb: URL = dir.appendingPathComponent("model.glb")
        do { try fm.copyItem(at: kept, to: glb) } catch { return nil }
        guard let model = ReleaseGLB.open(glb) else { return nil }
        let name: String = ReleaseZip.safe(c.name) + " CD.glb"
        var parts: [Part] = [Part(path: name, file: glb)]

        // kit/: each panel as a PNG, then kit.json
        let info: [String: Any] = model.kitInfo() ?? [:]
        let order: [String] = (info["keys"] as? [String]) ?? []
        let panels: [ReleaseGLB.Panel] = model.panels(order: order)
        var keys: [String] = []
        let glbFile: URL = glb
        let kitDir: URL = dir
        let writing = Task.detached(priority: .userInitiated) { () -> [Bool] in
            ReleaseCD.writePanels(glbFile, panels, in: kitDir)
        }
        let written: [Bool] = await writing.value
        for (i, p) in panels.enumerated() where i < written.count && written[i] {
            parts.append(Part(path: "kit/" + p.key + ".png", file: panelFile(dir, i)))
            keys.append(p.key)
        }
        if !keys.isEmpty {
            let f: URL = dir.appendingPathComponent("kit.json")
            let kitText: String = kitJSON(keys, info)
            do {
                try Data(kitText.utf8).write(to: f)
                parts.append(Part(path: "kit/kit.json", file: f))
            } catch {}
        }

        // preview.png: the scene is set up here, drawn off the main thread; not while the app is in the background
        // (a render there comes out blank)
        var hasPreview = false
        let active: Bool = UIApplication.shared.applicationState != .background
        var job: PreviewJob? = nil
        if active, let s = scene { job = previewStage(s) }
        if let job {
            let f: URL = dir.appendingPathComponent("preview.png")
            let render = Task.detached(priority: .userInitiated) { () -> Data? in
                autoreleasepool { () -> Data? in ReleaseCD.render(job) }
            }
            let png: Data? = await render.value
            if let png {
                do {
                    try png.write(to: f)
                    parts.append(Part(path: "preview.png", file: f))
                    hasPreview = true
                } catch {}
            }
        }

        // README.txt
        let caseType: String? = info["caseType"] as? String
        let text: String = readme(c, model: name, kit: !keys.isEmpty, preview: hasPreview, caseType: caseType)
        let rf: URL = dir.appendingPathComponent("README.txt")
        do { try Data(text.utf8).write(to: rf) } catch { return nil }
        parts.append(Part(path: "README.txt", file: rf))
        return Folder(parts: parts, model: name)
    }

    nonisolated private static func panelFile(_ dir: URL, _ i: Int) -> URL {
        dir.appendingPathComponent("kit-" + String(i) + ".png")
    }

    /// Every panel picture as a PNG file (kit-<n>.png), off the main thread: per panel, whether it was written.
    nonisolated private static func writePanels(_ glb: URL, _ panels: [ReleaseGLB.Panel], in dir: URL) -> [Bool] {
        guard let g = ReleaseGLB.open(glb) else { return [] }
        var out: [Bool] = []
        for (i, p) in panels.enumerated() {
            let f: URL = panelFile(dir, i)
            let ok: Bool = autoreleasepool { () -> Bool in ReleaseCD.writePanel(g, p.image, to: f) }
            out.append(ok)
        }
        return out
    }

    /// Set when the fetch is done.
    @MainActor private final class Flag {
        var done = false
    }

    /// The saved CD, or nil when it is not here within `seconds`.
    private static func sceneWithin(_ ref: AlbumRef, seconds: Double) async -> SCNScene? {
        let flag = Flag()
        let task = Task { () -> SCNScene? in
            let s: SCNScene? = await CaseModels.shared.scene(ref, .cd)
            flag.done = true
            return s
        }
        var waited: Double = 0
        while !flag.done && waited < seconds {
            try? await Task.sleep(nanoseconds: 200_000_000)
            waited += 0.2
        }
        if !flag.done { return nil }
        return await task.value
    }

    /// One panel picture as a PNG file, turned the right way up: the desktop's exporter stores each panel flipped
    /// top to bottom (a canvas texture's flipY), so it is flipped back to match the computer's own kit. false: it could
    /// not be read.
    nonisolated private static func writePanel(_ g: ReleaseGLB, _ image: Int, to f: URL) -> Bool {
        guard let raw = g.imageData(image), let img = UIImage(data: raw) else { return false }
        let w: CGFloat = img.size.width * img.scale
        let h: CGFloat = img.size.height * img.scale
        guard w >= 1, h >= 1 else { return false }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        format.preferredRange = .standard
        let size = CGSize(width: w, height: h)
        let rect = CGRect(origin: .zero, size: size)
        let renderer = UIGraphicsImageRenderer(size: size, format: format)
        let flipped: UIImage = renderer.image { (ctx: UIGraphicsImageRendererContext) in
            ctx.cgContext.translateBy(x: 0, y: h)
            ctx.cgContext.scaleBy(x: 1, y: -1)
            img.draw(in: rect)
        }
        guard let d = flipped.pngData() else { return false }
        do { try d.write(to: f) } catch { return false }
        return true
    }

    /// kit.json as the desktop writes it (JSON.stringify(…, null, 1)): {v, app, keys, blank?, bleed, caseType, fmt,
    /// sheets}. caseType and fmt only when the model says (its extras.compassKit); bleed and sheet sizes are the
    /// desktop's when the model does not carry them.
    private static func kitJSON(_ keys: [String], _ info: [String: Any]) -> String {
        var o: [(String, KitJSON)] = []
        o.append(("v", KitJSON.num(1)))
        o.append(("app", KitJSON.str("Compass")))
        var keyList: [KitJSON] = []
        for k in keys { keyList.append(KitJSON.str(k)) }
        o.append(("keys", KitJSON.arr(keyList)))
        let blank: [String] = (info["blank"] as? [String]) ?? []
        if !blank.isEmpty {
            var b: [KitJSON] = []
            for k in blank { b.append(KitJSON.str(k)) }
            o.append(("blank", KitJSON.arr(b)))
        }
        let bleed: Double = (info["bleed"] as? NSNumber)?.doubleValue ?? 3
        o.append(("bleed", KitJSON.num(bleed)))
        if let ct = info["caseType"] as? String { o.append(("caseType", KitJSON.str(ct))) }
        if let fmt = info["fmt"] as? String { o.append(("fmt", KitJSON.str(fmt))) }
        let given: [String: Any] = (info["sheets"] as? [String: Any]) ?? [:]
        var sh: [(String, KitJSON)] = []
        for k in keys {
            var wh: (Double, Double)? = pair(given[k])
            if wh == nil { wh = sheets[k] }
            guard let size = wh else { continue }
            sh.append((k, KitJSON.arr([KitJSON.num(size.0), KitJSON.num(size.1)])))
        }
        o.append(("sheets", KitJSON.obj(sh)))
        return KitJSON.obj(o).text(0)
    }

    /// [w, h] from the model's JSON.
    private static func pair(_ a: Any?) -> (Double, Double)? {
        guard let arr = a as? [Any], arr.count == 2 else { return nil }
        guard let w = (arr[0] as? NSNumber)?.doubleValue, let h = (arr[1] as? NSNumber)?.doubleValue else { return nil }
        return (w, h)
    }

    /// The desktop's 3D CD README, for what this folder holds.
    private static func readme(_ c: Col, model: String, kit: Bool, preview: Bool, caseType: String?) -> String {
        let slim: Bool = caseType == "slim"
        let kind: String = slim ? "slim " : ""
        let insides: String = slim ? "" : "tray card, spines, under-tray art, "
        var s: String = c.name + " by " + c.artistLine + " - 3D CD from Compass\n"
        s += "\n"
        s += model + "\n"
        s += "  The full package as one 3D model: a clear " + kind + "jewel case with the booklet, " + insides + "and the disc, with all artwork applied.\n"
        s += "  Open it in Windows 3D Viewer, Blender (File > Import > glTF 2.0), or any glTF viewer.\n"
        s += "  Parts: \"Lid\" (pivots on the hinge) and \"Disc\". Animations: \"Open case\" and \"Take disc out\".\n"
        if caseType == nil {
            s += "  Units: 1 = 1 cm.\n"
        } else {
            let depth: String = slim ? "0.52" : "1.04"
            s += "  Units: 1 = 1 cm. The case is 14.2 x 12.5 x " + depth + " cm.\n"
        }
        s += "\n"
        s += "print/\n"
        s += "  Not included in a release zip made on iPhone. The 300 dpi print files (3 mm bleed) are drawn from the CD design\n"
        s += "  itself: export the release from Compass Music Player on a computer to get them.\n"
        if kit {
            s += "\n"
            s += "kit/\n"
            s += "  The CD design for the Compass Store: each panel as an image and kit.json. Drop this whole zip on the release site.\n"
        }
        if preview {
            s += "\n"
            s += "preview.png\n"
            s += "  A picture of the case.\n"
        }
        return s
    }

    // MARK: preview

    /// A stage ready to draw: made on the main thread, then handed to one background task that alone uses it.
    final class PreviewJob: @unchecked Sendable {
        let stage: SCNScene
        let camera: SCNNode
        init(stage: SCNScene, camera: SCNNode) {
            self.stage = stage
            self.camera = camera
        }
    }

    /// The case on a clear background, framed and lit as the album page (CaseView) frames and lights it, turned a
    /// little so it reads as 3D. Its own copy of the model and of each material, so the case other screens show is
    /// unchanged.
    private static func previewStage(_ s: SCNScene) -> PreviewJob? {
        let m: SCNNode = s.rootNode.clone()
        m.enumerateHierarchy { (n: SCNNode, _: UnsafeMutablePointer<ObjCBool>) in
            guard let g = n.geometry, let copy = g.copy() as? SCNGeometry else { return }
            var mats: [SCNMaterial] = []
            for mat in g.materials {
                let mc: SCNMaterial = (mat.copy() as? SCNMaterial) ?? mat
                ReleaseCD.look(mc)
                mats.append(mc)
            }
            copy.materials = mats
            n.geometry = copy
        }
        let (lo, hi) = m.boundingBox
        let sx: Float = hi.x - lo.x
        let sy: Float = hi.y - lo.y
        guard sx > 0.0001 || sy > 0.0001 else { return nil }
        let cx: Float = (lo.x + hi.x) / 2
        let cy: Float = (lo.y + hi.y) / 2
        let cz: Float = (lo.z + hi.z) / 2
        m.pivot = SCNMatrix4MakeTranslation(cx, cy, cz)
        let k: Float = 2 / max(sx, sy, 0.001) // the case's long side is 2 units, as on the album page
        m.scale = SCNVector3(k, k, k)
        let turn = SCNNode()
        turn.eulerAngles = SCNVector3(0.12, -0.38, 0)
        turn.addChildNode(m)
        let stage = SCNScene()
        stage.rootNode.addChildNode(turn)
        stage.background.contents = UIColor.clear
        // CaseView's camera (28°), a little further back for the turn
        let cam = SCNCamera()
        cam.fieldOfView = 28
        cam.zNear = 0.1
        cam.zFar = 50
        let camera = SCNNode()
        camera.camera = cam
        camera.position = SCNVector3(0, 0, 4.6)
        stage.rootNode.addChildNode(camera)
        // CaseView's light: soft ambient, a key light from the top left, a fill from the right, no shadows
        let amb = SCNNode()
        let ambLight = SCNLight()
        ambLight.type = .ambient
        ambLight.intensity = 190
        amb.light = ambLight
        let key = SCNNode()
        let keyLight = SCNLight()
        keyLight.type = .directional
        keyLight.intensity = 780
        key.light = keyLight
        key.eulerAngles = SCNVector3(-0.5, -0.6, 0)
        let fill = SCNNode()
        let fillLight = SCNLight()
        fillLight.type = .directional
        fillLight.intensity = 240
        fill.light = fillLight
        fill.eulerAngles = SCNVector3(-0.2, 0.9, 0)
        for l in [amb, key, fill] {
            l.light?.castsShadow = false
            stage.rootNode.addChildNode(l)
        }
        stage.lightingEnvironment.contents = UIColor(white: 0.55, alpha: 1)
        stage.lightingEnvironment.intensity = 0.28
        return PreviewJob(stage: stage, camera: camera)
    }

    /// The stage drawn offscreen at 1600 × 1600, as PNG.
    nonisolated private static func render(_ job: PreviewJob) -> Data? {
        snap(job, px: 1600)?.pngData()
    }
    /// The stage drawn offscreen, px × px.
    nonisolated private static func snap(_ job: PreviewJob, px: CGFloat) -> UIImage? {
        guard let device = MTLCreateSystemDefaultDevice() else { return nil }
        let r = SCNRenderer(device: device, options: nil)
        r.scene = job.stage
        r.pointOfView = job.camera
        r.autoenablesDefaultLighting = false
        let size = CGSize(width: px, height: px)
        let img: UIImage = r.snapshot(atTime: 0, with: size, antialiasingMode: .multisampling4X)
        return img
    }
    /// A small picture of a case, lit and turned as preview.png: the Cover window's CD and vinyl tiles (owner, Dec 9:
    /// "true to the CD case or vinyl sleeve model and not just the basic icon").
    static func thumbnail(_ s: SCNScene, px: CGFloat) async -> UIImage? {
        guard UIApplication.shared.applicationState != .background, let job = previewStage(s) else { return nil }
        let t = Task.detached(priority: .userInitiated) { () -> UIImage? in
            autoreleasepool { () -> UIImage? in ReleaseCD.snap(job, px: px) }
        }
        return await t.value
    }

    /// CaseView's materials: a print in its own full colour, unlit; plain clear plastic nearly clear, with no shine.
    nonisolated private static func look(_ mat: SCNMaterial) {
        if picture(mat.diffuse.contents) {
            mat.lightingModel = .constant
            mat.emission.contents = nil
            if mat.blendMode == .alpha { mat.transparency = 1 }
        } else if mat.blendMode == .alpha || mat.transparency < 1 {
            mat.transparency = 0.05
            mat.specular.intensity = 0
            mat.reflective.contents = nil
            mat.fresnelExponent = 0
            mat.roughness.contents = 0.9
            mat.metalness.contents = 0
            mat.writesToDepthBuffer = false
        }
    }

    /// Whether a material's colour is a picture (as CaseView decides).
    nonisolated private static func picture(_ c: Any?) -> Bool {
        guard let c else { return false }
        if c is UIImage || c is URL || c is String { return true }
        return CFGetTypeID(c as CFTypeRef) == CGImage.typeID
    }
}

// MARK: - the .glb

/// What the kit needs from a binary glTF: its JSON, and where its binary chunk is in the file (read in place).
struct ReleaseGLB {
    let file: URL
    let json: [String: Any]
    let binAt: UInt64
    let binLen: UInt64

    /// A panel picture: the desktop's panel key (its material "panel:<key>") and the image's index.
    struct Panel: Sendable {
        let key: String
        let image: Int
    }

    static func open(_ f: URL) -> ReleaseGLB? {
        guard let h = try? FileHandle(forReadingFrom: f) else { return nil }
        defer { try? h.close() }
        let size: UInt64
        do { size = try h.seekToEnd() } catch { return nil }
        guard let head = bytes(h, 0, 20, size) else { return nil }
        // "glTF", version 2, then the JSON chunk
        guard le32(head, 0) == 0x4654_6C67, le32(head, 4) == 2, le32(head, 16) == 0x4E4F_534A else { return nil }
        let jsonLen = UInt64(le32(head, 12))
        guard jsonLen > 0, jsonLen < (64 << 20) else { return nil }
        guard let jb = bytes(h, 20, Int(jsonLen), size) else { return nil }
        let any: Any? = try? JSONSerialization.jsonObject(with: Data(jb))
        guard let json = any as? [String: Any] else { return nil }
        var binAt: UInt64 = 0
        var binLen: UInt64 = 0
        let at: UInt64 = 20 + jsonLen
        if let bh = bytes(h, at, 8, size), le32(bh, 4) == 0x004E_4942 {
            binLen = UInt64(le32(bh, 0))
            binAt = at + 8
            if binAt + binLen > size { return nil }
        }
        return ReleaseGLB(file: f, json: json, binAt: binAt, binLen: binLen)
    }

    /// The desktop's extras.compassKit (on the model's root node), or extras that carry caseType or fmt.
    func kitInfo() -> [String: Any]? {
        var places: [[String: Any]] = []
        if let a = json["asset"] as? [String: Any], let e = a["extras"] as? [String: Any] { places.append(e) }
        if let e = json["extras"] as? [String: Any] { places.append(e) }
        let scenes: [[String: Any]] = (json["scenes"] as? [[String: Any]]) ?? []
        for s in scenes {
            if let e = s["extras"] as? [String: Any] { places.append(e) }
        }
        let nodes: [[String: Any]] = (json["nodes"] as? [[String: Any]]) ?? []
        for n in nodes {
            if let e = n["extras"] as? [String: Any] { places.append(e) }
        }
        for e in places {
            if let k = e["compassKit"] as? [String: Any] { return k }
        }
        for e in places where e["caseType"] != nil || e["fmt"] != nil { return e }
        return nil
    }

    /// The panel pictures, one per key: the keys in `order` first (the desktop's), then any others as the model lists them.
    func panels(order: [String]) -> [Panel] {
        let materials: [[String: Any]] = (json["materials"] as? [[String: Any]]) ?? []
        let textures: [[String: Any]] = (json["textures"] as? [[String: Any]]) ?? []
        let images: [[String: Any]] = (json["images"] as? [[String: Any]]) ?? []
        var found: [Panel] = []
        var seen = Set<String>()
        for m in materials {
            guard let name = m["name"] as? String, name.hasPrefix("panel:") else { continue }
            let key = String(name.dropFirst(6))
            guard Self.safeKey(key), !seen.contains(key) else { continue }
            guard let img = Self.imageIndex(m, textures, images.count) else { continue }
            seen.insert(key)
            found.append(Panel(key: key, image: img))
        }
        var out: [Panel] = []
        for k in order {
            if let p = found.first(where: { $0.key == k }) { out.append(p) }
        }
        for p in found where !order.contains(p.key) { out.append(p) }
        return out
    }

    /// An image's bytes, read from the binary chunk.
    func imageData(_ i: Int) -> Data? {
        let images: [[String: Any]] = (json["images"] as? [[String: Any]]) ?? []
        let views: [[String: Any]] = (json["bufferViews"] as? [[String: Any]]) ?? []
        guard i >= 0, i < images.count, binLen > 0 else { return nil }
        guard let bv = Self.int(images[i]["bufferView"]), bv >= 0, bv < views.count else { return nil }
        let v: [String: Any] = views[bv]
        let buffer: Int = Self.int(v["buffer"]) ?? 0
        let off: Int = Self.int(v["byteOffset"]) ?? 0
        guard buffer == 0, off >= 0, let len = Self.int(v["byteLength"]), len > 0 else { return nil }
        let end: UInt64 = UInt64(off) + UInt64(len)
        guard end <= binLen else { return nil }
        guard let h = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { try? h.close() }
        do {
            try h.seek(toOffset: binAt + UInt64(off))
            guard let d = try h.read(upToCount: len), d.count == len else { return nil }
            return d
        } catch { return nil }
    }

    static func isPNG(_ d: Data) -> Bool {
        let sig: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
        return d.count > 8 && [UInt8](d.prefix(8)) == sig
    }

    private static func imageIndex(_ m: [String: Any], _ textures: [[String: Any]], _ count: Int) -> Int? {
        var ref: [String: Any]? = nil
        if let pbr = m["pbrMetallicRoughness"] as? [String: Any] { ref = pbr["baseColorTexture"] as? [String: Any] }
        if ref == nil { ref = m["emissiveTexture"] as? [String: Any] }
        guard let r = ref, let ti = int(r["index"]), ti >= 0, ti < textures.count else { return nil }
        guard let src = int(textures[ti]["source"]), src >= 0, src < count else { return nil }
        return src
    }

    /// A key that is safe as a file name (the desktop's are letters only).
    private static func safeKey(_ k: String) -> Bool {
        guard !k.isEmpty, k.count <= 40 else { return false }
        return k.unicodeScalars.allSatisfy { (u: Unicode.Scalar) -> Bool in
            u.isASCII && (CharacterSet.alphanumerics.contains(u) || u == "_" || u == "-")
        }
    }

    private static func int(_ a: Any?) -> Int? { (a as? NSNumber)?.intValue }

    private static func bytes(_ h: FileHandle, _ at: UInt64, _ n: Int, _ size: UInt64) -> [UInt8]? {
        guard n > 0, at + UInt64(n) <= size else { return nil }
        do {
            try h.seek(toOffset: at)
            guard let d = try h.read(upToCount: n), d.count == n else { return nil }
            return [UInt8](d)
        } catch { return nil }
    }

    private static func le32(_ b: [UInt8], _ o: Int) -> UInt32 {
        let b0 = UInt32(b[o])
        let b1: UInt32 = UInt32(b[o + 1]) << 8
        let b2: UInt32 = UInt32(b[o + 2]) << 16
        let b3: UInt32 = UInt32(b[o + 3]) << 24
        return b0 | b1 | b2 | b3
    }
}

// MARK: - kit.json

/// A small JSON value written as JavaScript's JSON.stringify(value, null, 1) writes it: keys in order, one space per level.
indirect enum KitJSON {
    case num(Double)
    case str(String)
    case arr([KitJSON])
    case obj([(String, KitJSON)])

    func text(_ depth: Int) -> String {
        let pad = String(repeating: " ", count: depth + 1)
        let end = String(repeating: " ", count: depth)
        switch self {
        case .num(let d):
            return KitJSON.number(d)
        case .str(let s):
            return KitJSON.quote(s)
        case .arr(let a):
            if a.isEmpty { return "[]" }
            var items: [String] = []
            for v in a { items.append(pad + v.text(depth + 1)) }
            return "[\n" + items.joined(separator: ",\n") + "\n" + end + "]"
        case .obj(let o):
            if o.isEmpty { return "{}" }
            var items: [String] = []
            for (k, v) in o { items.append(pad + KitJSON.quote(k) + ": " + v.text(depth + 1)) }
            return "{\n" + items.joined(separator: ",\n") + "\n" + end + "}"
        }
    }

    static func number(_ d: Double) -> String {
        guard d.isFinite else { return "null" }
        if d == d.rounded() && abs(d) < 1e15 { return String(Int(d)) }
        return String(d)
    }

    static func quote(_ s: String) -> String {
        var out = "\""
        for u in s.unicodeScalars {
            if u == "\"" {
                out += "\\\""
            } else if u == "\\" {
                out += "\\\\"
            } else if u == "\n" {
                out += "\\n"
            } else if u == "\r" {
                out += "\\r"
            } else if u == "\t" {
                out += "\\t"
            } else if u.value < 0x20 {
                out += String(format: "\\u%04x", u.value)
            } else {
                out.unicodeScalars.append(u)
            }
        }
        return out + "\""
    }
}
