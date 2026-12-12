import UIKit
import SceneKit
import CoreImage

/// How the Creator's 3D case is turned right now (CaseView sets it when a finger lets go; nil is front on). Showcase
/// pictures' Current view uses it.
enum CreatorTurn {
    static var last: simd_quatf?
}

/// Showcase pictures, as the desktop's (index.html: shotKinds, shotPose, shotFit, shotCompose, shotBlur, exportShots):
/// product shots of the CD or vinyl drawn from the real 3D model at full size. The owner wants them in Instagram story
/// shape (Dec 12): 9:16, 1080 × 1920 by default.
extension CreatorShowcase {
    /// The desktop's picture presets (SHOT_FILE names the files).
    enum Shot: String, CaseIterable, Identifiable, Sendable {
        case front, back, half, open, hero, disc, flat, view
        var id: String { rawValue }
        func label(vinyl: Bool) -> String {
            switch self {
            case .front: return "Front"
            case .back: return "Back"
            case .half: return "Record half out"
            case .open: return vinyl ? "Record out" : "Open case, disc out"
            case .hero: return "Angled 3/4 hero"
            case .disc: return vinyl ? "Record alone" : "Disc alone"
            case .flat: return "Top-down flat lay"
            case .view: return "Current view"
            }
        }
        var file: String {
            switch self {
            case .front: return "front"
            case .back: return "back"
            case .half: return "record half out"
            case .open: return "open"
            case .hero: return "angled"
            case .disc: return "disc alone"
            case .flat: return "flat lay"
            case .view: return "current view"
            }
        }
    }
    /// The presets offered for a CD or a vinyl (Record half out is vinyl only). Desktop ticks all but Current view.
    static func shots(vinyl: Bool) -> [Shot] { Shot.allCases.filter { vinyl || $0 != .half } }

    /// Desktop SHOT_BGS: Transparent, Colour, Soft studio, Cover blurred.
    enum PictureBackground {
        case transparent
        case colour(UIColor)
        case studio
        /// the project's cover filling the picture, softened and a little darker
        case cover(UIImage)
        var label: String {
            switch self {
            case .transparent: return "Transparent"
            case .colour: return "Colour"
            case .studio: return "Soft studio"
            case .cover: return "Cover, blurred"
            }
        }
    }

    struct PictureOptions {
        var shots: [Shot] = [.front, .back, .open, .hero, .disc, .flat]
        var background: PictureBackground = .studio
        /// a soft shadow under the case (desktop: on by default)
        var shadow = true
        /// JPG instead of PNG (a JPG can't be see-through: a transparent background becomes white)
        var jpeg = false
        /// the short side; the picture is 9:16 (1080 → 1080 × 1920)
        var short = 1080
        init() {}
    }

    /// Draws the chosen pictures. Returns their files in the temporary folder, named as on the desktop
    /// ("<Project> - CD front.png"), in the order asked. `progress` runs 0 to 1.
    static func pictures(scene: SCNScene, vinyl: Bool, project: String, options o: PictureOptions = PictureOptions(),
                         progress: @escaping (Double) -> Void) async throws -> [URL] {
        let (W, H) = dims(.tall, o.short)
        guard let device = MTLCreateSystemDefaultDevice() else { throw Failure.noGPU }
        let stage = Stage(scene, vinyl: vinyl, light: true)
        // the 3D is drawn on a clear background; the backdrop and the shadow are drawn in 2D afterwards (desktop shotCompose)
        stage.scene.background.contents = UIColor.clear
        stage.floor.isHidden = true; stage.shadow.isHidden = true
        let r = SCNRenderer(device: device, options: nil)
        r.scene = stage.scene; r.pointOfView = stage.camera; r.autoenablesDefaultLighting = false
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("showcase", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let safe = project.replacingOccurrences(of: "[\\\\/:*?\"<>|]", with: "-", options: .regularExpression)
        let pre = safe + " - " + (vinyl ? "Vinyl" : "CD") + " "
        let size = CGSize(width: W, height: H)
        var out: [URL] = []
        let list = o.shots.filter { vinyl || $0 != .half }
        for (i, k) in list.enumerated() {
            try Task.checkCancellation()
            progress(Double(i) / Double(max(1, list.count)))
            await Task.yield()
            stage.shotPose(k)
            stage.shotFit(fill: 0.8, aspect: Float(W) / Float(H))
            let img = r.snapshot(atTime: 0, with: size, antialiasingMode: .multisampling4X)
            let pic = compose(img, W, H, o)
            let url = dir.appendingPathComponent(pre + k.file + (o.jpeg ? ".jpg" : ".png"))
            guard let data = o.jpeg ? pic.jpegData(compressionQuality: 0.93) : pic.pngData() else { throw Failure.writer("picture") }
            try data.write(to: url, options: .atomic)
            out.append(url)
        }
        progress(1)
        return out
    }

    /// The 3D picture on its background, with its soft shadow (desktop shotCompose: rgba(0,0,0,.42), blur 4.5 % and
    /// offset 3 % of the short side).
    private static func compose(_ src: UIImage, _ W: Int, _ H: Int, _ o: PictureOptions) -> UIImage {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        let clear: Bool = { if case .transparent = o.background { return !o.jpeg }; return false }()
        f.opaque = !clear
        let rect = CGRect(x: 0, y: 0, width: W, height: H), s = CGFloat(min(W, H))
        return UIGraphicsImageRenderer(size: rect.size, format: f).image { r in
            let x = r.cgContext
            switch o.background {
            case .colour(let c): c.setFill(); x.fill(rect)
            case .cover(let im): blurred(im, rect.size).draw(in: rect)
            case .studio:
                Stage.radial(1024, centreY: 0.42, radius: 0.75, stops: [(0, 0xffffff, 1), (0.5, 0xe9ecf0, 1), (1, 0xc9cfd7, 1)])
                    .draw(in: CGRect(x: (CGFloat(W) - CGFloat(max(W, H))) / 2, y: 0, width: CGFloat(max(W, H)), height: CGFloat(max(W, H))))
            case .transparent: if o.jpeg { UIColor.white.setFill(); x.fill(rect) }
            }
            if o.shadow {
                x.saveGState()
                x.setShadow(offset: CGSize(width: 0, height: s * 0.03), blur: s * 0.045, color: UIColor(white: 0, alpha: 0.42).cgColor)
                src.draw(in: rect)
                x.restoreGState()
            } else { src.draw(in: rect) }
        }
    }

    /// The cover filling the picture, softened, with 16 % black over it (desktop shotBlur).
    private static func blurred(_ im: UIImage, _ size: CGSize) -> UIImage {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
        let k = max(size.width / max(im.size.width, 1), size.height / max(im.size.height, 1))
        let w = im.size.width * k, h = im.size.height * k
        let filled = UIGraphicsImageRenderer(size: size, format: f).image { _ in
            im.draw(in: CGRect(x: (size.width - w) / 2, y: (size.height - h) / 2, width: w, height: h))
        }
        guard let ci = CIImage(image: filled) else { return filled }
        let soft = ci.clampedToExtent().applyingGaussianBlur(sigma: Double(min(size.width, size.height)) * 0.03).cropped(to: ci.extent)
        guard let cg = CIContext().createCGImage(soft, from: ci.extent) else { return filled }
        return UIGraphicsImageRenderer(size: size, format: f).image { r in
            UIImage(cgImage: cg).draw(in: CGRect(origin: .zero, size: size))
            UIColor(white: 0, alpha: 0.16).setFill(); r.cgContext.fill(CGRect(origin: .zero, size: size))
        }
    }
}

extension CreatorShowcase.Stage {
    /// The model's pose for a picture (desktop shotPose; the camera is framed afterwards by shotFit).
    func shotPose(_ k: CreatorShowcase.Shot) {
        model.simdPosition = -mid
        model.enumerateHierarchy { n, _ in n.isHidden = false }
        lid?.eulerAngles.y = 0
        let xr = hw + rad + 0.5 * u
        if let r = rec { r.eulerAngles = recEuler; r.position = vinyl ? SCNVector3(mid.x, recHome.y, recHome.z) : recHome; r.isHidden = vinyl }
        func rot(_ x: Float, _ y: Float, _ z: Float = 0) { turn.eulerAngles = SCNVector3(x, y, z) }
        /// a vinyl's record out of the jacket by this much (0 in, 1 beside it)
        func recOut(_ a: Float) { if let r = rec { r.position.x = mid.x + a * xr; r.isHidden = a < 0.02 } }
        switch k {
        case .disc:
            // only the disc or record, in the middle
            guard let r = rec else { rot(0.14, -0.32); return }
            model.enumerateHierarchy { n, _ in if n.geometry != nil && !n.hasAncestor(r) && n !== r { n.isHidden = true } }
            r.isHidden = false
            r.position = SCNVector3(mid.x, mid.y, vinyl ? recHome.z : mid.z)
            rot(0.14, -0.32)
        case .view:
            if vinyl { recOut(0) }
            turn.simdOrientation = CreatorTurn.last ?? simd_quatf(angle: 0, axis: SIMD3<Float>(0, 1, 0))
        case .front: if vinyl { recOut(0) }; rot(0.03, 0)
        case .back: if vinyl { recOut(0) }; rot(0.03, .pi)
        case .half: recOut(0.5); rot(0.08, -0.3)
        case .open:
            if vinyl { recOut(1); rot(0.12, 0.3) }
            else {
                lid?.eulerAngles.y = -1.95
                if let r = rec { r.position = SCNVector3(recHome.x + 15 * u, recHome.y, recHome.z + 0.4 * u) }
                rot(0.1, 0.3)
            }
        case .hero: if vinyl { recOut(1) }; rot(0.2, -0.62)
        case .flat:
            if vinyl { recOut(1) }
            else if let r = rec { r.position = SCNVector3(recHome.x + 14.5 * u, recHome.y - 1.5 * u, mid.z) } // the closed case, its disc beside it
            rot(0, 0, -0.2)
        }
    }

    /// The camera straight in front of the model, so every visible part sits inside the picture, centred, filling
    /// `fill` of it (desktop shotFit: the same five passes).
    func shotFit(fill: Float, aspect: Float) {
        var P: [SIMD3<Float>] = []
        model.enumerateHierarchy { n, _ in
            guard n.geometry != nil else { return }
            var a: SCNNode? = n, shown = true
            while let x = a { if x.isHidden { shown = false; break }; a = x.parent }
            guard shown else { return }
            let (lo, hi) = n.boundingBox
            for i in 0..<8 {
                P.append(n.simdConvertPosition(SIMD3<Float>(i & 1 == 0 ? lo.x : hi.x, i & 2 == 0 ? lo.y : hi.y, i & 4 == 0 ? lo.z : hi.z), to: nil))
            }
        }
        guard !P.isEmpty else { return }
        let th = Float(tan(14 * Double.pi / 180)), tw = th * aspect
        var x0 = Float.greatestFiniteMagnitude, x1 = -x0, y0 = x0, y1 = -x0, zm: Float = 0
        for p in P { x0 = min(x0, p.x); x1 = max(x1, p.x); y0 = min(y0, p.y); y1 = max(y1, p.y); zm += p.z / Float(P.count) }
        var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
        func need() -> Float { P.reduce(0) { max($0, $1.z + max(abs($1.x - cx) / (fill * tw), abs($1.y - cy) / (fill * th))) } }
        var d = need()
        for _ in 0..<5 {
            var u0 = Float.greatestFiniteMagnitude, u1 = -u0, w0 = u0, w1 = -u0
            for p in P {
                let k = d - p.z, uu = (p.x - cx) / (k * tw), ww = (p.y - cy) / (k * th)
                u0 = min(u0, uu); u1 = max(u1, uu); w0 = min(w0, ww); w1 = max(w1, ww)
            }
            cx += (u0 + u1) / 2 * (d - zm) * tw; cy += (w0 + w1) / 2 * (d - zm) * th
            d = need()
        }
        camera.simdOrientation = simd_quatf(angle: 0, axis: SIMD3<Float>(0, 1, 0))
        camera.simdPosition = SIMD3<Float>(cx, cy, d)
    }
}
