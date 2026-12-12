import UIKit
import CoreImage

/// Draws a Creator panel as the desktop's paintSheet / drawLayer / layerBody do (index.html), so a design made on the
/// iPhone prints and shows the same on every client. Works off the main thread: images are handed in already loaded.
enum CreatorRender {
    enum Mode: Sendable {
        /// The editor: the whole sheet with its bleed, a disc square (guides are drawn over it by the view).
        case edit
        /// A print file at 300 dpi with the bleed (3.175 mm on CD100 and vinyl, 1 mm on the disc).
        case print
        /// As it looks on the real thing (3D textures): trim only, a disc cut round with its hole.
        case real
    }
    /// Px per mm of the desktop's print files (300 dpi).
    static let printPx: CGFloat = 300 / 25.4

    static func bleed(_ k: CSheet, _ m: Mode) -> CGFloat {
        switch m { case .real: return 0; case .edit: return 3; case .print: return k == .disc ? 1 : 3.175 }
    }

    /// One sheet as a picture. `px` is pixels per mm; `images` holds every layer picture by its key (art:…, cdimg:…).
    static func sheet(_ k: CSheet, design d: CJSON, px: CGFloat, mode: Mode, images: [String: UIImage]) -> UIImage {
        let B = bleed(k, mode), sz = k.size, W = (sz.width + 2 * B) * px, H = (sz.height + 2 * B) * px
        let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: W.rounded(.up), height: H.rounded(.up)), format: f).image { r in
            paint(r.cgContext, k, d, px, B, mode, images)
        }
    }

    private static func panel(_ d: CJSON, _ k: CSheet) -> CJSON { d[k.rawValue] as? CJSON ?? ["bg": "#ffffff", "layers": [CJSON]()] }
    private static func off(_ d: CJSON, _ k: CSheet) -> Bool { !k.isVinyl && (panel(d, k)["off"] as? Bool) == true }
    private static func trayBg(_ d: CJSON) -> String { off(d, .tray) ? "none" : (panel(d, .tray)["bg"] as? String ?? "#ffffff") }

    private static func paint(_ x: CGContext, _ k: CSheet, _ d: CJSON, _ p: CGFloat, _ B: CGFloat, _ mode: Mode, _ images: [String: UIImage]) {
        let sz = k.size, W = (sz.width + 2 * B) * p, H = (sz.height + 2 * B) * p, sd = panel(d, k), isOff = off(d, k)
        if isOff && k != .tray { return }
        x.saveGState()
        let round = k.isDisc && mode == .real
        if round { x.addEllipse(in: CGRect(x: W / 2 - (k == .disc ? 58 : sz.width / 2) * p, y: H / 2 - (k == .disc ? 58 : sz.width / 2) * p, width: (k == .disc ? 116 : sz.width) * p, height: (k == .disc ? 116 : sz.width) * p)); x.clip() }
        let strip = k == .spineL || k == .spineR
        if !isOff { bg(x, (sd["bg"] as? String == "none" && strip) ? trayBg(d) : (sd["bg"] as? String ?? "#ffffff"), CGRect(x: 0, y: 0, width: W, height: H)) }
        x.translateBy(x: B * p, y: B * p)
        // the tray card's middle: its two spine strips are drawn after, turned, over their folds
        let sp = CSheet.trayStrip, tw = CSheet.tray.size.width
        func spineOn(_ s: CSheet) -> Bool { let ss = panel(d, s); return !off(d, s) && ((ss["bg"] as? String ?? "none") != "none" || (ss["layers"] as? [CJSON] ?? []).contains { $0["hidden"] as? Bool != true }) }
        let busy = k == .tray ? [CSheet.spineL, .spineR].filter(spineOn) : []
        if !busy.isEmpty {
            x.saveGState()
            let l0 = busy.contains(.spineL) ? sp : -B, r0 = busy.contains(.spineR) ? tw - sp : tw + B
            x.clip(to: CGRect(x: l0 * p, y: -B * p, width: (r0 - l0) * p, height: (sz.height + 2 * B) * p))
        }
        if !isOff { layers(x, sd["layers"] as? [CJSON] ?? [], p, images, fit: strip) }
        if !busy.isEmpty { x.restoreGState() }
        if k == .tray {
            for s in [CSheet.spineL, .spineR] {
                let ss = panel(d, s), ex = s == .spineL ? sp : tw
                if off(d, s) { x.clear(CGRect(x: (s == .spineL ? -B : ex - sp) * p, y: -B * p, width: (sp + B) * p, height: (sz.height + 2 * B) * p)); continue }
                x.saveGState()
                x.clip(to: CGRect(x: (ex - sp) * p, y: -B * p, width: sp * p, height: (sz.height + 2 * B) * p))
                if s == .spineR { x.translateBy(x: ex * p, y: 0); x.rotate(by: .pi / 2) } else { x.translateBy(x: (ex - sp) * p, y: sz.height * p); x.rotate(by: -.pi / 2) }
                let st = s.size, sbg = ss["bg"] as? String ?? "none"
                if sbg != "none" { bg(x, sbg, CGRect(x: -B * p, y: -B * p, width: (st.width + 2 * B) * p, height: (st.height + 2 * B) * p)) }
                else if busy.contains(s) && !isOff { bg(x, sd["bg"] as? String ?? "#ffffff", CGRect(x: -B * p, y: -B * p, width: (st.width + 2 * B) * p, height: (st.height + 2 * B) * p)) }
                layers(x, ss["layers"] as? [CJSON] ?? [], p, images, fit: true)
                x.restoreGState()
            }
        }
        x.restoreGState()
        if round { // the centre hole
            let r = k.hole * p
            x.setBlendMode(.clear); x.fillEllipse(in: CGRect(x: W / 2 - r, y: H / 2 - r, width: 2 * r, height: 2 * r)); x.setBlendMode(.normal)
        }
    }

    // MARK: backgrounds

    static func color(_ hex: String, _ a: CGFloat = 1) -> UIColor {
        let (r, g, b) = CreatorDoc.rgb(hex); return UIColor(red: r / 255, green: g / 255, blue: b / 255, alpha: a)
    }
    private static func bg(_ x: CGContext, _ bg: String, _ r: CGRect) {
        if bg == "none" { return }
        if bg == "silver" { // the disc's foil: a radial grey with a faint rainbow
            let cs = CGColorSpaceCreateDeviceRGB()
            let cols = ["#c9c9cf", "#ececf0", "#c2c2c8", "#e2e2e6"].map { color($0).cgColor } as CFArray
            if let g = CGGradient(colorsSpace: cs, colors: cols, locations: [0, 0.22, 0.6, 1]) {
                x.saveGState(); x.clip(to: r)
                let c = CGPoint(x: r.midX, y: r.midY); x.drawRadialGradient(g, startCenter: c, startRadius: 0, endCenter: c, endRadius: r.width / 2, options: [.drawsAfterEndLocation])
                x.restoreGState()
            }
            return
        }
        x.setFillColor(color(bg).cgColor); x.fill(r)
    }

    // MARK: layers

    private static func num(_ v: Any?, _ d: CGFloat = 0) -> CGFloat {
        if let n = v as? NSNumber { return CGFloat(truncating: n) }
        if let n = v as? Double { return CGFloat(n) }
        if let n = v as? Int { return CGFloat(n) }
        return d
    }
    /// A layer's height in mm (the desktop's layerH).
    static func height(_ L: CJSON) -> CGFloat {
        let sy = num(L["sy"], 1)
        if L["type"] as? String != "text" { return num(L["w"]) / max(0.01, num(L["ar"], 1)) * sy }
        let n = max(1, (L["text"] as? String ?? "").split(separator: "\n", omittingEmptySubsequences: false).count)
        return CGFloat(n) * num(L["size"], 4) * num(L["lh"], 1.3) * sy
    }

    private static func layers(_ x: CGContext, _ ls: [CJSON], _ p: CGFloat, _ images: [String: UIImage], fit: Bool) {
        for (i, L) in ls.enumerated() {
            if L["hidden"] as? Bool == true || L["type"] as? String == "adj" { continue }
            var L = L
            if fit, L["type"] as? String == "text", L["fit"] == nil { L["fit"] = true }
            // a Simple look (an adjustment clipped to this picture, right above it) is applied to the picture itself
            var look: CJSON? = nil
            if i + 1 < ls.count, ls[i + 1]["type"] as? String == "adj", ls[i + 1]["hidden"] as? Bool != true, ls[i + 1]["clip"] as? Bool == true { look = ls[i + 1]["adj"] as? CJSON }
            draw(x, L, p, images, look: look)
        }
    }

    private static func draw(_ x: CGContext, _ L: CJSON, _ p: CGFloat, _ images: [String: UIImage], look: CJSON?) {
        x.saveGState()
        x.setAlpha(num(L["op"], 1) * num(L["fill"], 1))
        x.translateBy(x: num(L["x"]) * p, y: num(L["y"]) * p)
        x.rotate(by: num(L["rot"]) * .pi / 180)
        if L["flipX"] as? Bool == true || L["flipY"] as? Bool == true { x.scaleBy(x: L["flipX"] as? Bool == true ? -1 : 1, y: L["flipY"] as? Bool == true ? -1 : 1) }
        let w = num(L["w"]) * p, h = height(L) * p
        let fx = L["fx"] as? CJSON ?? [:]
        func on(_ k: String) -> CJSON? { let e = fx[k] as? CJSON; return e?["on"] as? Bool == true ? e : nil }
        if let s = on("shadow") {
            let a = num(s["angle"], 120) * .pi / 180, dist = num(s["dist"]) * p
            x.setShadow(offset: CGSize(width: cos(a) * dist, height: sin(a) * dist), blur: num(s["size"], 1) * p, color: color(s["c"] as? String ?? "#000000", num(s["op"], 0.6)).cgColor)
        } else if let g = on("glow") {
            x.setShadow(offset: .zero, blur: num(g["size"], 1) * p * 1.5, color: color(g["c"] as? String ?? "#ffffff", num(g["op"], 0.75)).cgColor)
        }
        let box = CGRect(x: -w / 2, y: -h / 2, width: w, height: h)
        switch L["type"] as? String {
        case "shape":
            let path: UIBezierPath = L["shape"] as? String == "ellipse" ? UIBezierPath(ovalIn: box) : num(L["radius"]) > 0 ? UIBezierPath(roundedRect: box, cornerRadius: num(L["radius"]) * p) : UIBezierPath(rect: box)
            if let g = on("grad") {
                x.saveGState(); x.addPath(path.cgPath); x.clip()
                let a = num(g["angle"]) * .pi / 180, r = max(w, h) / 2, op = num(g["op"], 1)
                let cols = [color(g["c1"] as? String ?? "#000000", op).cgColor, color(g["c2"] as? String ?? "#ffffff", op).cgColor] as CFArray
                if let gr = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: cols, locations: [0, 1]) {
                    x.drawLinearGradient(gr, start: CGPoint(x: -cos(a) * r, y: sin(a) * r), end: CGPoint(x: cos(a) * r, y: -sin(a) * r), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
                }
                x.restoreGState()
            } else { x.setFillColor(color(L["color"] as? String ?? "#ffffff").cgColor); x.addPath(path.cgPath); x.fillPath() }
        case "img":
            if let src = L["src"] as? String, var im = images[src] {
                if let look, look["k"] as? String == "sxadj" { im = adjusted(im, look) }
                if let c = L["crop"] as? [Any], c.count == 4, let cg = im.cgImage {
                    let W = CGFloat(cg.width), H = CGFloat(cg.height), r = CGRect(x: num(c[0]) * W, y: num(c[1]) * H, width: (num(c[2]) - num(c[0])) * W, height: (num(c[3]) - num(c[1])) * H)
                    if let cut = cg.cropping(to: r.integral) { im = UIImage(cgImage: cut) }
                }
                UIGraphicsPushContext(x); im.draw(in: box); UIGraphicsPopContext()
                if let s = on("stroke") {
                    x.setShadow(offset: .zero, blur: 0, color: nil)
                    let t = num(s["size"], 0.5) * p; x.setStrokeColor(color(s["c"] as? String ?? "#000000", num(s["op"], 1)).cgColor); x.setLineWidth(t)
                    x.stroke(box.insetBy(dx: -t / 2, dy: -t / 2))
                }
            } else { // not loaded: the desktop's grey dashed box
                x.setFillColor(UIColor(white: 0.5, alpha: 0.25).cgColor); x.fill(box)
                x.setStrokeColor(UIColor(white: 0.5, alpha: 0.8).cgColor); x.setLineDash(phase: 0, lengths: [4, 4]); x.stroke(box)
            }
        case "text":
            drawText(x, L, p, w)
        default: break
        }
        x.restoreGState()
    }

    /// The desktop's layerBody for text: lines centred on the layer, `lh` apart, each squeezed to the box when wider.
    private static func drawText(_ x: CGContext, _ L: CJSON, _ p: CGFloat, _ w: CGFloat) {
        let size = num(L["size"], 4), lh = size * num(L["lh"], 1.3) * p, sy = num(L["sy"], 1)
        if sy != 1 { x.scaleBy(x: 1, y: sy) }
        let font = CreatorFonts.font(L["font"] as? String ?? "Archivo", weight: Int(num(L["weight"], 400)), italic: L["italic"] as? Bool == true, size: size * p)
        let caps = L["caps"] as? Bool == true, align = L["align"] as? String ?? "center", kern = num(L["ls"]) * size * p
        let col = color(L["color"] as? String ?? "#ffffff")
        let lines = (L["text"] as? String ?? "").components(separatedBy: "\n").map { caps ? $0.uppercased() : $0 }
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: col, .kern: kern]
        UIGraphicsPushContext(x); defer { UIGraphicsPopContext() }
        for (i, ln) in lines.enumerated() {
            let y = (CGFloat(i) - CGFloat(lines.count - 1) / 2) * lh
            let s = NSAttributedString(string: ln, attributes: attrs)
            let tw = s.size().width - (ln.isEmpty ? 0 : kern) // the last letter's spacing is not part of the line
            // canvas textBaseline 'middle': the middle of the em box sits on y
            let base = y + (font.ascender + font.descender) / 2
            x.saveGState()
            var k: CGFloat = 1
            if L["fit"] as? Bool != false, tw > w, tw > 0 { k = w / tw; x.scaleBy(x: k, y: 1) }
            let ax: CGFloat = align == "left" ? -w / 2 : align == "right" ? w / 2 : 0
            let left: CGFloat = align == "left" ? ax / k : align == "right" ? ax / k - tw : -tw / 2
            s.draw(at: CGPoint(x: left, y: base - font.ascender))
            x.restoreGState()
        }
    }

    private static let ci = CIContext(options: [.cacheIntermediates: false])
    /// Simple's look adjustment (sxadj: brightness, contrast, saturation, warmth, each -100…100).
    private static func adjusted(_ im: UIImage, _ a: CJSON) -> UIImage {
        guard let cg = im.cgImage else { return im }
        var o = CIImage(cgImage: cg)
        let f = CIFilter(name: "CIColorControls")!
        f.setValue(o, forKey: kCIInputImageKey)
        f.setValue(num(a["b"]) / 100 * 0.5, forKey: kCIInputBrightnessKey)
        f.setValue(1 + num(a["c"]) / 100, forKey: kCIInputContrastKey)
        f.setValue(max(0, 1 + num(a["s"]) / 100), forKey: kCIInputSaturationKey)
        o = f.outputImage ?? o
        if num(a["w"]) != 0, let t = CIFilter(name: "CITemperatureAndTint") {
            t.setValue(o, forKey: kCIInputImageKey); t.setValue(CIVector(x: 6500 - num(a["w"]) * 20, y: 0), forKey: "inputNeutral"); o = t.outputImage ?? o
        }
        guard let out = ci.createCGImage(o, from: CGRect(x: 0, y: 0, width: cg.width, height: cg.height)) else { return im }
        return UIImage(cgImage: out)
    }
}

/// The desktop's CD fonts (Google Fonts) mapped to faces the iPhone has. PLACEHOLDER before 1.0: bundle the same
/// Google Fonts (OFL) in the app so the phone's prints match the desktop's letter for letter.
enum CreatorFonts {
    /// The fonts the Text tool offers, as the desktop names them (what is saved in the design).
    static let offered = ["Archivo", "Archivo Black", "Anton", "Bebas Neue", "Oswald", "Playfair Display", "Work Sans", "Space Grotesk", "Caveat", "Permanent Marker", "Righteous", "Bungee"]
    private static let faces: [String: (regular: String, bold: String)] = [
        "Archivo": ("HelveticaNeue", "HelveticaNeue-Bold"), "Archivo Black": ("HelveticaNeue-CondensedBlack", "HelveticaNeue-CondensedBlack"),
        "Anton": ("Impact", "Impact"), "Bebas Neue": ("HelveticaNeue-CondensedBold", "HelveticaNeue-CondensedBlack"), "Oswald": ("AvenirNextCondensed-DemiBold", "AvenirNextCondensed-Bold"),
        "Playfair Display": ("Didot", "Didot-Bold"), "Work Sans": ("AvenirNext-Regular", "AvenirNext-DemiBold"), "Space Grotesk": ("AvenirNext-Medium", "AvenirNext-Bold"),
        "Caveat": ("Noteworthy-Light", "Noteworthy-Bold"), "Permanent Marker": ("MarkerFelt-Wide", "MarkerFelt-Wide"),
        "Righteous": ("Futura-Medium", "Futura-Bold"), "Bungee": ("Futura-CondensedExtraBold", "Futura-CondensedExtraBold"),
        "Arial": ("ArialMT", "Arial-BoldMT"), "Georgia": ("Georgia", "Georgia-Bold")]
    static func font(_ name: String, weight: Int, italic: Bool, size: CGFloat) -> UIFont {
        let bold = weight >= 600, f = faces[name]
        var font = f.flatMap { UIFont(name: bold ? $0.bold : $0.regular, size: size) } ?? UIFont(name: name, size: size)
            ?? .systemFont(ofSize: size, weight: weight >= 800 ? .heavy : bold ? .bold : .regular)
        if italic, let d = font.fontDescriptor.withSymbolicTraits(font.fontDescriptor.symbolicTraits.union(.traitItalic)) { font = UIFont(descriptor: d, size: size) }
        return font
    }
}
