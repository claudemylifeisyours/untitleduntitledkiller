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
    nonisolated static let keep = ProcessInfo.processInfo.physicalMemory > 7_000_000_000 ? 16 : ProcessInfo.processInfo.physicalMemory > 5_000_000_000 ? 8 : 4

    /// Pictures on the model are shrunk to this many pixels on the long side.
    nonisolated static let maxTexture: CGFloat = ProcessInfo.processInfo.physicalMemory > 5_000_000_000 ? 1024 : 768

    /// Whether this album has a saved case in this format (a quick check; the model itself is fetched by `scene`).
    func has(_ ref: AlbumRef, _ f: Fmt) -> Bool {
        if Auth.shared.guest { return false } // 3D cases are in the cloud: without an account, the flat cover
        switch ref {
        case .col(let id): guard let c = Library.shared.col(id), !c.isQuickAlbum else { return false }
            return f == .vinyl ? c.vinyl3d != nil : none[key(ref, f)] == nil
        case .owned: return f == .cd && none[key(ref, f)] == nil
        case .folder: return false
        }
    }

    /// The model if it is already in memory: the album page starts on the case, with no flat cover first (owner).
    func cached(_ ref: AlbumRef, _ f: Fmt) -> SCNScene? { Auth.shared.guest ? nil : cache[key(ref, f)] }

    /// The model, ready to show, or nil when there is none (then the flat cover).
    func scene(_ ref: AlbumRef, _ f: Fmt) async -> SCNScene? {
        if Auth.shared.guest { return nil } // no network call without an account: the flat cover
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
            cache[k] = s; order.removeAll { $0 == k }; order.append(k)
            if order.count > Self.keep { cache[order.removeFirst()] = nil }
        } else { none[k] = Date() }
        return s
    }

    private func key(_ ref: AlbumRef, _ f: Fmt) -> String { ref.id + "|" + f.rawValue }

    /// The .glb, kept on the phone (Caches) so it is fetched once. Stale after a week; a new vinyl3d stamp fetches it again.
    private static func download(_ ref: AlbumRef, _ f: Fmt) async -> URL? {
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("cases", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var stamp = ""
        if case .col(let id) = ref, f == .vinyl { stamp = Library.shared.col(id)?.vinyl3d ?? "" }
        let name = (ref.id + "-" + f.rawValue + "-" + stamp).replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression) + ".glb"
        let file = dir.appendingPathComponent(name)
        if let a = try? FileManager.default.attributesOfItem(atPath: file.path), let d = a[.modificationDate] as? Date, d > Date().addingTimeInterval(-7 * 86400) { return file }
        do {
            let data: Data
            switch ref {
            case .col(let id):
                let k = (f == .vinyl ? "cd3dv:" : "cd3d:") + id
                guard let u = await Library.shared.links([k])[k] else { return nil }
                let (d, r) = try await URLSession.shared.data(from: u)
                guard (r as? HTTPURLResponse)?.statusCode == 200 else { return nil }
                data = d
            case .owned(let o):
                guard f == .cd else { return nil }
                data = try await API.raw("/v1/store/" + (o.release.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? o.release) + "/cd/model")
            case .folder: return nil
            }
            // a .glb starts with "glTF"; anything else (an error page) is not a model
            guard data.count > 20, data.prefix(4) == Data([0x67, 0x6C, 0x54, 0x46]) else { return nil }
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
        return scene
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
