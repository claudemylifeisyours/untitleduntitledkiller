import UIKit
import SceneKit

/// The 3D case or record of a Creator design: the same CD100 jewel case and 12 in sleeve the app makes from a cover
/// (CaseModel.jewel / sleeve), printed with the design's own panels. Parts are named as the desktop's models are
/// ("Lid", "Record", "Jacket"), so CaseView opens the lid, slides the disc or record out and spins it as it does for a
/// saved case. Each print is named "print:<sheet>" (the disc "print:disc", a record's label "print:vLabel" and its
/// grooves "print:vRecord"), so the Creator's part keys can show one part alone (CaseView.isolate).
enum CreatorScene {
    /// Pixels per mm of the 3D textures (the app's made cases use 4).
    static let texPx: CGFloat = 4

    struct CDPrints: @unchecked Sendable { var front, inside, tray, under, spineL, spineR, disc: UIImage }
    struct VinylPrints: @unchecked Sendable { var front, back, spine, labelA, labelB: UIImage }

    static func cdPrints(_ d: CJSON, _ images: [String: UIImage]) -> CDPrints {
        func r(_ k: CSheet) -> UIImage { CreatorRender.sheet(k, design: d, px: texPx, mode: .real, images: images) }
        let tray = r(.tray), sp = CSheet.trayStrip * texPx
        // the tray card's back, between its folds (the spines are their own sheets)
        let back = tray.cgImage.flatMap { $0.cropping(to: CGRect(x: sp, y: 0, width: CGFloat($0.width) - 2 * sp, height: CGFloat($0.height))) }.map { UIImage(cgImage: $0) } ?? tray
        return CDPrints(front: r(.front), inside: r(.inside), tray: back, under: r(.trayIn), spineL: r(.spineL), spineR: r(.spineR), disc: r(.disc))
    }
    static func vinylPrints(_ d: CJSON, _ images: [String: UIImage]) -> VinylPrints {
        func r(_ k: CSheet) -> UIImage { CreatorRender.sheet(k, design: d, px: 1024 / k.size.width, mode: .real, images: images) }
        // the spine is long and thin: drawn 2048 across so its letters read when it is shown alone
        let spine = CreatorRender.sheet(.vSpine, design: d, px: 2048 / CSheet.vSpine.size.width, mode: .real, images: images)
        return VinylPrints(front: r(.vFront), back: r(.vBack), spine: spine, labelA: r(.vLabelA), labelB: r(.vLabelB))
    }

    /// A blank panel (its Insert off) shows nothing: the case is see-through there.
    private static func isOff(_ d: CJSON, _ k: CSheet) -> Bool { ((d[k.rawValue] as? CJSON)?["off"] as? Bool) == true }

    static func jewel(_ pr: CDPrints, design d: CJSON) -> SCNScene {
        let s = SCNScene(), root = SCNNode()
        let W: CGFloat = 1.42, H: CGFloat = 1.25, T: CGFloat = 0.104, discX: CGFloat = 0.0477
        func clearM(_ a: CGFloat) -> SCNMaterial {
            let m = SCNMaterial(); m.diffuse.contents = UIColor(white: 0.96, alpha: 1); m.transparency = a; m.blendMode = .alpha
            m.writesToDepthBuffer = false; m.isDoubleSided = true; m.specular.contents = UIColor.white; m.shininess = 0.9; return m
        }
        let shell = clearM(0.07), thick = clearM(0.18), trayM = clearM(0.22)
        @discardableResult func add(_ g: SCNGeometry, _ m: SCNMaterial, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, _ to: SCNNode) -> SCNNode {
            g.materials = [m]; let n = SCNNode(geometry: g); n.position = SCNVector3(Float(x), Float(y), Float(z)); to.addChildNode(n); return n
        }
        func bx(_ w: CGFloat, _ h: CGFloat, _ dd: CGFloat, _ m: SCNMaterial, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, _ to: SCNNode) {
            add(SCNBox(width: w, height: h, length: dd, chamferRadius: 0), m, x, y, z, to)
        }
        @discardableResult func pic(_ w: CGFloat, _ h: CGFloat, _ c: Any, _ x: CGFloat, _ y: CGFloat, _ z: CGFloat, ry: Float = 0, _ to: SCNNode) -> SCNNode {
            let m = SCNMaterial(); m.diffuse.contents = c; m.lightingModel = .constant; m.isDoubleSided = false
            let n = add(SCNPlane(width: w, height: h), m, x, y, z, to); n.eulerAngles.y = ry; return n
        }
        bx(W, H, 0.01, shell, 0, 0, 0.005, root)
        bx(W, 0.012, T * 0.72, shell, 0, H / 2 - 0.006, T * 0.36, root); bx(W, 0.012, T * 0.72, shell, 0, -H / 2 + 0.006, T * 0.36, root)
        bx(0.01, H - 0.024, T * 0.72, shell, W / 2 - 0.005, 0, T * 0.36, root); bx(0.01, H - 0.024, T * 0.72, shell, -W / 2 + 0.005, 0, T * 0.36, root)
        let bw: CGFloat = 1.373, th: CGFloat = 1.175, sd: CGFloat = 0.0635
        if !isOff(d, .tray) { pic(bw, th, pr.tray, 0, 0, 0.0104, ry: .pi, root).name = "print:tray" }
        if !isOff(d, .trayIn) { pic(bw, th, pr.under, 0, 0, 0.0108, root).name = "print:trayIn" }
        if !isOff(d, .spineR) { let n = pic(th, sd, pr.spineR, W / 2 - 0.011, 0, 0.0104 + sd / 2, ry: .pi / 2, root); n.eulerAngles.z = .pi / 2; n.name = "print:spineR" }
        if !isOff(d, .spineL) { let n = pic(th, sd, pr.spineL, -W / 2 + 0.011, 0, 0.0104 + sd / 2, ry: -.pi / 2, root); n.eulerAngles.z = .pi / 2; n.name = "print:spineL" }
        bx(0.006, H - 0.034, T * 0.88, thick, -W / 2 + 0.027, 0, T * 0.46, root)
        for sy: CGFloat in [1, -1] { bx(0.066, 0.082, T * 0.97, thick, -W / 2 + 0.033, sy * (H / 2 - 0.041), T * 0.49, root) }
        bx(W - 0.058, H - 0.05, 0.006, trayM, 0.002, 0, 0.066, root)
        add(SCNCylinder(radius: 0.077, height: 0.016), trayM, discX, 0, 0.074, root).eulerAngles.x = .pi / 2
        // the disc: its printed face (cut round, with its hole) over silver
        let g = SCNCylinder(radius: 0.6, height: 0.012)
        let face = SCNMaterial(); face.diffuse.contents = isOff(d, .disc) ? UIColor(white: 0.86, alpha: 1) : pr.disc; face.lightingModel = .constant; face.transparencyMode = .aOne
        let edge = SCNMaterial(); edge.diffuse.contents = UIColor(white: 0.86, alpha: 1); edge.metalness.contents = 1.0; edge.roughness.contents = 0.16
        g.materials = [edge, face, edge]
        // "Record" holds the disc: CaseView slides and fades the holder, the part view fades the disc itself
        let disc = SCNNode(geometry: g); disc.name = "print:disc"; disc.eulerAngles.x = .pi / 2
        let holder = SCNNode(); holder.name = "Record"; holder.position = SCNVector3(Float(discX), 0, 0.076)
        holder.addChildNode(disc); root.addChildNode(holder)
        // the lid, hinged on the left, with the booklet under it
        let lid = SCNNode(); lid.name = "Lid"; lid.position = SCNVector3(Float(-W / 2), 0, Float(T)); root.addChildNode(lid)
        bx(W, H, 0.01, shell, W / 2, 0, -0.005, lid)
        let rd = min(0.032, T * 0.5)
        bx(W - 0.14, 0.01, rd, shell, W / 2 + 0.07, H / 2 - 0.005, -0.02, lid); bx(W - 0.14, 0.01, rd, shell, W / 2 + 0.07, -H / 2 + 0.005, -0.02, lid)
        for y in [H / 2 - 0.041, -H / 2 + 0.041] { add(SCNCylinder(radius: 0.015, height: 0.08), shell, 0.002, y, -0.016, lid) }
        let bs: CGFloat = 1.2065
        if !isOff(d, .front) { pic(bs, bs, pr.front, W / 2 + 0.045, 0, -0.0115, lid).name = "print:front" }
        if !isOff(d, .inside) { pic(bs, bs, pr.inside, W / 2 + 0.045, 0, -0.0122, ry: .pi, lid).name = "print:inside" }
        s.rootNode.addChildNode(root); return s
    }

    static func sleeve(_ pr: VinylPrints) -> SCNScene {
        let s = SCNScene(), root = SCNNode()
        let disc = SCNNode(geometry: SCNCylinder(radius: 0.48, height: 0.01)); disc.name = "print:vRecord"
        let rec = SCNMaterial(); rec.diffuse.contents = grooves; rec.lightingModel = .constant
        let rim = SCNMaterial(); rim.diffuse.contents = UIColor(white: 0.22, alpha: 1); rim.lightingModel = .constant
        disc.geometry!.materials = [rim, rec, rec]
        let record = SCNNode(); record.name = "Record"; record.position = SCNVector3(0.32, 0, -0.012); root.addChildNode(record)
        disc.eulerAngles.x = .pi / 2; record.addChildNode(disc)
        // the centre labels: side A on top, side B under
        let lab = SCNCylinder(radius: 0.155, height: 0.012)
        let a = SCNMaterial(); a.diffuse.contents = pr.labelA; a.lightingModel = .constant
        let b = SCNMaterial(); b.diffuse.contents = pr.labelB; b.lightingModel = .constant
        lab.materials = [rim, a, b]
        let label = SCNNode(geometry: lab); label.name = "print:vLabel"; label.eulerAngles.x = .pi / 2; record.addChildNode(label)
        let jacket = SCNNode(geometry: SCNBox(width: 1, height: 1, length: 0.016, chamferRadius: 0)); jacket.geometry!.firstMaterial!.diffuse.contents = UIColor(white: 0.9, alpha: 1); jacket.name = "Jacket"; root.addChildNode(jacket)
        func plane(_ c: Any) -> SCNNode { let m = SCNMaterial(); m.diffuse.contents = c; m.lightingModel = .constant; let g = SCNPlane(width: 1, height: 1); g.materials = [m]; return SCNNode(geometry: g) }
        let front = plane(pr.front); front.name = "print:vFront"; front.position = SCNVector3(0, 0, 0.0085); root.addChildNode(front)
        let back = plane(pr.back); back.name = "print:vBack"; back.position = SCNVector3(0, 0, -0.0085); back.eulerAngles.y = .pi; root.addChildNode(back)
        // the spine on the jacket's left edge, its letter tops toward the front (desktop: vSpine, turned a quarter to the right)
        let sm = SCNMaterial(); sm.diffuse.contents = pr.spine; sm.lightingModel = .constant
        let sg = SCNPlane(width: 1, height: 0.016); sg.materials = [sm]
        let spine = SCNNode(geometry: sg); spine.name = "print:vSpine"; spine.position = SCNVector3(-0.5005, 0, 0)
        spine.eulerAngles = SCNVector3(0, -Float.pi / 2, -Float.pi / 2); root.addChildNode(spine)
        s.rootNode.addChildNode(root); return s
    }

    /// A black record with its grooves and a soft sheen.
    private static let grooves: UIImage = {
        let n: CGFloat = 512, f = UIGraphicsImageRendererFormat(); f.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: n, height: n), format: f).image { r in
            let x = r.cgContext; x.setFillColor(UIColor(white: 0.04, alpha: 1).cgColor); x.fill(CGRect(x: 0, y: 0, width: n, height: n))
            x.setLineWidth(0.6)
            var rad: CGFloat = 90
            while rad < n / 2 - 4 { x.setStrokeColor(UIColor(white: rad.truncatingRemainder(dividingBy: 6) < 3 ? 0.11 : 0.07, alpha: 1).cgColor); x.strokeEllipse(in: CGRect(x: n / 2 - rad, y: n / 2 - rad, width: 2 * rad, height: 2 * rad)); rad += 1.6 }
        }
    }()
}
