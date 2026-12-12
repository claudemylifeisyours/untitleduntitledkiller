import UIKit

/// The CD Creator on the iPhone (owner, Dec 12: "there's no way to make a CD without desktop, and we're withholding
/// desktop"): Simple mode only, the Printer (CD100) case and the 12 in vinyl. A design is the desktop's own JSON
/// (S.cd.designs[projectId], index.html autoDesign / autoVinyl / sxLayoutBuild), kept as a dictionary so every field
/// the desktop wrote survives an edit made here. Sizes are millimetres of trim; x and y are a layer's centre from the
/// trim's top-left; w is its width; rot is degrees.
typealias CJSON = [String: Any]

enum CSheet: String, CaseIterable, Sendable {
    case front, inside, tray, trayIn, spineL, spineR, disc
    case vFront, vBack, vSpine, vInner, vInnerB, vLabelA, vLabelB

    /// The desktop's SHEETS: trim size in mm.
    var size: CGSize {
        switch self {
        case .front, .inside: return CGSize(width: 120.65, height: 120.65)
        case .tray: return CGSize(width: 150, height: 117.5)
        case .trayIn: return CGSize(width: 137.3, height: 117.5)
        case .spineL, .spineR: return CGSize(width: 117.5, height: 6.35)
        case .disc: return CGSize(width: 120, height: 120)
        case .vFront, .vBack: return CGSize(width: 314.3, height: 314.3)
        case .vSpine: return CGSize(width: 314.3, height: 4)
        case .vInner, .vInnerB: return CGSize(width: 302, height: 302)
        case .vLabelA, .vLabelB: return CGSize(width: 101.6, height: 101.6)
        }
    }
    var isDisc: Bool { self == .disc || self == .vLabelA || self == .vLabelB }
    var isVinyl: Bool { rawValue.hasPrefix("v") }
    /// The centre hole, radius in mm (CD100: 12 mm on the 3D disc; the vinyl label's spindle 3.62 mm).
    var hole: CGFloat { self == .disc ? 12 : isDisc ? 3.62 : 0 }
    static let trayStrip: CGFloat = 6.35
    static let cd: [CSheet] = [.front, .inside, .tray, .trayIn, .spineL, .spineR, .disc]
    static let vinyl: [CSheet] = [.vFront, .vBack, .vSpine, .vInner, .vInnerB, .vLabelA, .vLabelB]
}

/// The parts the Simple Creator offers, as the desktop's Simple chips: a CD's two spines are one part.
enum CPart: String, CaseIterable, Identifiable, Sendable {
    case front, inside, back, under, spines, disc
    case vFront, vBack, vSpine, vInner, vInnerB, vLabelA, vLabelB
    var id: String { rawValue }
    var name: String {
        switch self {
        // the desktop's part names (index.html PS_FACES, VIN_FACES)
        case .front: return "Panel"
        case .inside: return "Panel back"
        case .back: return "Back tray"
        case .under: return "Under tray"
        case .spines: return "Spines"
        case .disc: return "Disc"
        case .vFront: return "Front"
        case .vBack: return "Back"
        case .vSpine: return "Spine"
        case .vInner: return "Inner sleeve"
        case .vInnerB: return "Inner sleeve back"
        case .vLabelA: return "Side A"
        case .vLabelB: return "Side B"
        }
    }
    /// The print shown alone in 3D (CaseView.iso), or nil for a part the 3D model doesn't have (the inner sleeve).
    var isoKey: String? {
        switch self {
        case .vInner, .vInnerB: return nil
        case .spines: return CSheet.spineL.rawValue
        default: return sheet.rawValue
        }
    }
    /// A part on the disc or record: in 3D it shows with the disc or record out.
    var onDisc: Bool { self == .disc || self == .vLabelA || self == .vLabelB }
    /// The sheet that is edited for this part (the right spine follows the left one).
    var sheet: CSheet {
        switch self {
        case .front: return .front
        case .inside: return .inside
        case .back: return .tray
        case .under: return .trayIn
        case .spines: return .spineL
        case .disc: return .disc
        case .vFront: return .vFront
        case .vBack: return .vBack
        case .vSpine: return .vSpine
        case .vInner: return .vInner
        case .vInnerB: return .vInnerB
        case .vLabelA: return .vLabelA
        case .vLabelB: return .vLabelB
        }
    }
    static let cd: [CPart] = [.front, .inside, .back, .under, .spines, .disc]
    static let vinyl: [CPart] = [.vFront, .vBack, .vSpine, .vInner, .vInnerB, .vLabelA, .vLabelB]
}

/// What a design is made from: the project's name, artist, songs (with lengths), year and cover.
struct CSource: Sendable {
    var name: String
    var artist: String
    var songs: [(title: String, dur: Double)]
    var year: String
    /// The cover's key ("art:<coverId>"), or nil when the project has no cover.
    var cover: String?
    /// Colours from the cover, strongest first (the desktop's pcolors / sxPal).
    var palette: [String]
}

enum CreatorDoc {
    /// 7 base36 characters, as the desktop's uid().
    static func uid() -> String {
        let a = Array("0123456789abcdefghijklmnopqrstuvwxyz")
        return String((0..<7).map { _ in a.randomElement()! })
    }
    static func fmt(_ s: Double) -> String { let t = max(0, Int(s.rounded())); return "\(t / 60):" + String(format: "%02d", t % 60) }

    // MARK: colours

    static func rgb(_ hex: String) -> (Double, Double, Double) {
        var h = hex.trimmingCharacters(in: .whitespaces); if h.hasPrefix("#") { h.removeFirst() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return (0x11, 0x11, 0x11) }
        return (Double(v >> 16 & 255), Double(v >> 8 & 255), Double(v & 255))
    }
    static func hex(_ r: Double, _ g: Double, _ b: Double) -> String {
        String(format: "#%02x%02x%02x", Int(min(255, max(0, r.rounded()))), Int(min(255, max(0, g.rounded()))), Int(min(255, max(0, b.rounded()))))
    }
    /// The desktop's shade(): each channel times k.
    static func shade(_ hex: String, _ k: Double) -> String { let (r, g, b) = rgb(hex); return Self.hex(r * k, g * k, b * k) }
    static func lum(_ hex: String) -> Double { let (r, g, b) = rgb(hex); return (r * 299 + g * 587 + b * 114) / 1000 }
    /// Black or white ink for a background (the desktop's sxInk).
    static func ink(_ bg: String) -> String { bg == "silver" ? "#111111" : lum(bg) > 150 ? "#111111" : "#ffffff" }

    /// Colours from a cover: the strongest few, as #rrggbb, most saturated first (an 8 × 8 sample, as pcolors does).
    static func palette(_ img: UIImage?) -> [String] {
        guard let cg = img?.cgImage else { return [] }
        let n = 8
        var px = [UInt8](repeating: 0, count: n * n * 4)
        guard let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return [] }
        ctx.interpolationQuality = .medium
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
        var cols: [(s: Double, h: String)] = []
        for i in 0..<(n * n) {
            let r = Double(px[i * 4]), g = Double(px[i * 4 + 1]), b = Double(px[i * 4 + 2])
            let mx = max(r, g, b), mn = min(r, g, b), s = mx == 0 ? 0 : (mx - mn) / mx
            cols.append((s * (0.4 + mx / 255), hex(r, g, b)))
        }
        cols.sort { $0.s > $1.s }
        var out: [String] = []
        for c in cols where !out.contains(where: { dist($0, c.h) < 60 }) { out.append(c.h); if out.count == 3 { break } }
        return out
    }
    private static func dist(_ a: String, _ b: String) -> Double { let (r1, g1, b1) = rgb(a), (r2, g2, b2) = rgb(b); return abs(r1 - r2) + abs(g1 - g2) + abs(b1 - b2) }

    // MARK: layers

    static func layer(_ o: CJSON) -> CJSON { var l: CJSON = ["id": uid(), "op": 1, "rot": 0]; o.forEach { l[$0.key] = $0.value }; return l }
    static func text(_ s: String, _ o: CJSON) -> CJSON {
        var l: CJSON = ["type": "text", "text": s, "size": 4.0, "color": "#ffffff", "font": "Archivo", "weight": 400, "lh": 1.3, "ls": 0.0, "align": "center", "w": 100.0, "italic": false, "caps": false]
        o.forEach { l[$0.key] = $0.value }; return layer(l)
    }
    static func img(_ src: String, _ o: CJSON) -> CJSON { var l: CJSON = ["type": "img", "src": src, "name": "Project cover", "ar": 1.0]; o.forEach { l[$0.key] = $0.value }; return layer(l) }
    static func shape(_ o: CJSON) -> CJSON { var l: CJSON = ["type": "shape", "shape": "rect", "color": "#000000"]; o.forEach { l[$0.key] = $0.value }; return layer(l) }
    static func panel(_ bg: String, _ layers: [CJSON]) -> CJSON { ["bg": bg, "layers": layers] }

    static func tracklist(_ s: CSource, credits: Bool) -> String {
        if s.songs.isEmpty { return "01  Song" }
        return s.songs.enumerated().map { i, t in String(format: "%02d  ", i + 1) + t.title + (credits ? "" : "  " + fmt(t.dur)) }.joined(separator: "\n")
    }

    // MARK: the desktop's autoDesign (CD100)

    static func autoDesign(_ s: CSource) -> CJSON {
        let A = s.artist, cov = s.cover
        let dark = shade(s.palette.count > 2 ? s.palette[2] : s.palette.first ?? "#2a2f3a", 0.45)
        let lines = tracklist(s, credits: false), credit = tracklist(s, credits: true)
        let fw = CSheet.front.size.width, tw = CSheet.tray.size.width, th = CSheet.tray.size.height, sp = CSheet.trayStrip
        let spine = "\(A)  ·  \(s.name)".uppercased()
        var d: CJSON = [:]
        d["front"] = cov != nil ? panel(dark, [img(cov!, ["x": fw / 2, "y": fw / 2, "w": fw + 6, "sm": "cover"])])
            : panel(dark, [text(s.name, ["size": 10.0, "weight": 700, "x": fw / 2, "y": fw / 2 - 6, "w": fw - 16, "sm": "title"]), text(A, ["size": 5.0, "x": fw / 2, "y": fw / 2 + 8, "w": fw - 16, "sm": "artist"])])
        d["inside"] = panel("#f4f4f2", [text(s.name, ["size": 5.5, "weight": 700, "color": "#111111", "x": fw / 2, "y": 16.0, "w": fw - 20, "sm": "title"]),
                                       text(credit + "\n\nAll songs by \(A)\n© \(s.year) \(A)", ["tl": "credits", "tlText": credit, "size": 3.0, "color": "#222222", "align": "left", "x": fw / 2, "y": fw / 2 + 12, "w": fw - 24, "sm": "credits"])])
        d["tray"] = panel(dark, [text(s.name.uppercased(), ["size": 5.0, "weight": 800, "ls": 0.08, "x": tw / 2, "y": 16.0, "w": tw - 2 * sp - 20, "sm": "title"]),
                                 text(lines, ["name": "Tracklist", "tl": "simple", "tlText": lines, "size": 3.3, "align": "left", "x": tw / 2, "y": th / 2 + 6, "w": tw - 2 * sp - 30, "sm": "songs"])])
        d["trayIn"] = panel("#f4f4f2", [])
        d["spineL"] = panel("none", [text(spine, ["size": 3.0, "weight": 700, "x": th / 2, "y": sp / 2, "w": th - 12, "sm": "title"])])
        d["spineR"] = panel("none", [text(spine, ["size": 3.0, "weight": 700, "x": th / 2, "y": sp / 2, "w": th - 12, "sm": "title"])])
        d["disc"] = cov != nil ? panel("silver", [img(cov!, ["x": 60.0, "y": 60.0, "w": 120.0, "sm": "cover"])])
            : panel("silver", [text(s.name, ["font": "Permanent Marker", "size": 7.0, "color": "#111111", "x": 60.0, "y": 30.0, "w": 90.0, "rot": -6, "sm": "title"]),
                               text(A, ["font": "Permanent Marker", "size": 4.5, "color": "#111111", "x": 60.0, "y": 40.0, "w": 90.0, "rot": -6, "sm": "artist"])])
        d["$"] = ["id": uid(), "name": "Design 1", "n": 1, "cover": NSNull()] as CJSON
        return d
    }

    // MARK: the desktop's autoVinyl

    static func autoVinyl(_ s: CSource) -> CJSON {
        let A = s.artist, cov = s.cover
        let dark = shade(s.palette.count > 2 ? s.palette[2] : s.palette.first ?? "#2a2f3a", 0.45), lab = s.palette.first ?? "#d8d2c4", ink = lum(lab) > 150 ? "#111111" : "#ffffff"
        let half = (s.songs.count + 1) / 2, sides = [Array(s.songs.prefix(half)), Array(s.songs.dropFirst(half))]
        func list(_ i: Int) -> String { let l = ["A", "B"][i]; let x = sides[i].enumerated().map { "\(l)\($0.offset + 1)  \($0.element.title)  \(fmt($0.element.dur))" }.joined(separator: "\n"); return x.isEmpty ? "\(l)1  Song" : x }
        let fw = CSheet.vFront.size.width, iw = CSheet.vInner.size.width, lw = CSheet.vLabelA.size.width, spine = "\(A)  ·  \(s.name)".uppercased()
        func T(_ t: String, _ o: CJSON) -> CJSON { var o = o; if o["size"] == nil { o["size"] = 8.0 }; if o["w"] == nil { o["w"] = 200.0 }; return text(t, o) }
        func sideCol(_ i: Int, _ x: Double) -> CJSON { let t = "SIDE \(["A", "B"][i])\n\n" + list(i), n = Double(t.split(separator: "\n", omittingEmptySubsequences: false).count)
            return T(t, ["name": "Side \(["A", "B"][i])", "size": 6.5, "align": "left", "x": x, "y": 64 + n * 6.5 * 1.3 / 2, "w": 130.0, "sm": "songs"]) }
        func label(_ i: Int) -> CJSON {
            panel(lab, [T(s.name, ["size": 5.5, "weight": 700, "color": ink, "x": lw / 2, "y": 22.0, "w": 72.0, "sm": "title"]), T(A, ["size": 4.0, "color": ink, "x": lw / 2, "y": 30.0, "w": 72.0, "sm": "artist"]),
                        T("SIDE " + ["A", "B"][i], ["size": 4.5, "weight": 800, "ls": 0.1, "color": ink, "x": 22.0, "y": lw / 2, "w": 24.0]), T("33⅓ RPM", ["size": 3.2, "color": ink, "x": lw - 22, "y": lw / 2, "w": 24.0]),
                        T(sides[i].enumerated().map { "\(["A", "B"][i])\($0.offset + 1)  \($0.element.title)" }.joined(separator: "\n"), ["name": "Songs", "size": 2.6, "color": ink, "x": lw / 2, "y": 72 + Double(sides[i].count) * 1.7, "w": 64.0, "sm": "songs"])])
        }
        var d: CJSON = [:]
        d["vFront"] = cov != nil ? panel(dark, [img(cov!, ["x": fw / 2, "y": fw / 2, "w": fw + 8, "sm": "cover"])])
            : panel(dark, [T(s.name, ["size": 26.0, "weight": 700, "x": fw / 2, "y": fw / 2 - 14, "w": fw - 40, "sm": "title"]), T(A, ["size": 12.0, "x": fw / 2, "y": fw / 2 + 18, "w": fw - 40, "sm": "artist"])])
        d["vBack"] = panel(dark, [T(s.name.uppercased(), ["size": 12.0, "weight": 800, "ls": 0.08, "x": fw / 2, "y": 32.0, "w": fw - 60, "sm": "title"]), sideCol(0, fw * 0.27), sideCol(1, fw * 0.73),
                                  T("© \(s.year) \(A)", ["size": 5.0, "x": fw / 2, "y": fw - 22, "w": fw - 60, "sm": "legal"])])
        d["vSpine"] = panel(dark, [T(spine, ["size": 2.6, "weight": 700, "x": fw / 2, "y": 2.0, "w": fw - 24, "sm": "title"])])
        d["vInner"] = panel(dark, [T(s.name, ["size": 12.0, "weight": 700, "x": iw / 2, "y": 30.0, "w": iw - 40, "sm": "title"]),
                                   T(tracklist(s, credits: true) + "\n\nAll songs by \(A)\n© \(s.year) \(A)", ["name": "Credits", "size": 5.5, "color": "#e6e6e6", "align": "left", "x": iw / 2, "y": iw / 2 + 10, "w": iw - 60, "sm": "credits"])])
        d["vInnerB"] = panel(dark, [T(s.name.uppercased(), ["size": 9.0, "weight": 800, "ls": 0.08, "x": iw / 2, "y": 30.0, "w": iw - 40, "sm": "title"]),
                                    T("\(A)\n© \(s.year) \(A)", ["name": "Credits", "size": 5.5, "color": "#e6e6e6", "x": iw / 2, "y": iw - 40, "w": iw - 60, "sm": "credits"])])
        d["vLabelA"] = label(0); d["vLabelB"] = label(1); d["inner2"] = 1; d["stickers"] = [CJSON]()
        return d
    }

    // MARK: Simple layouts (the desktop's SX_LAYOUTS / sxLayoutBuild)

    struct Layout: Identifiable, Hashable { var id: String; var name: String }
    static let layouts: [Layout] = [.init(id: "classic", name: "Classic"), .init(id: "big", name: "Big title"), .init(id: "framed", name: "Framed"), .init(id: "words", name: "Words only"),
                                    .init(id: "mixtape", name: "Mixtape"), .init(id: "moody", name: "Moody"), .init(id: "split", name: "Split"), .init(id: "badge", name: "Badge")]
    private static let style: [String: (f: String, t: String, look: String)] = [
        "classic": ("Archivo", "Archivo", "dark"), "big": ("Archivo", "Anton", "black"), "framed": ("Work Sans", "Playfair Display", "paper"), "words": ("Archivo", "Archivo Black", "color"),
        "mixtape": ("Caveat", "Permanent Marker", "paper"), "moody": ("Work Sans", "Playfair Display", "night"), "split": ("Space Grotesk", "Space Grotesk", "color"), "badge": ("Righteous", "Bungee", "color2")]
    private static let display: Set<String> = ["Anton", "Archivo Black", "Bungee", "Permanent Marker", "Bebas Neue", "Righteous", "Caveat"]

    /// A whole design (CD, or vinyl when `vinyl`) in this layout, filled from the project.
    static func build(_ id: String, _ s: CSource, vinyl: Bool) -> CJSON {
        let st = style[id] ?? style["classic"]!
        var B = vinyl ? autoVinyl(s) : autoDesign(s)
        let pal = s.palette, acc = pal.first ?? "#2f6fde", acc2 = pal.count > 1 ? pal[1] : shade(acc, 0.6)
        let bgOf: String = ["dark": shade(pal.count > 2 ? pal[2] : acc, 0.45), "black": "#0b0b0d", "paper": "#f4f4f2", "color": acc, "night": "#0d0f14", "color2": acc2][st.look] ?? "#2a2f3a"
        let F = st.f, TF = st.t, A = s.artist, title = s.name, cov = s.cover
        func restyle(_ k: String, _ bg: String) {
            guard var sd = B[k] as? CJSON else { return }
            sd["bg"] = bg; let ink = ink(bg)
            sd["layers"] = (sd["layers"] as? [CJSON] ?? []).map { l in
                guard l["type"] as? String == "text" else { return l }
                var l = l; l["color"] = ink
                let big = (l["weight"] as? Int ?? 400) >= 700
                l["font"] = big ? TF : F
                if big, display.contains(TF) { l["weight"] = 400 }
                if st.look == "paper", l["color"] as? String == "#ffffff" { l["color"] = "#111111" }
                return l
            }
            B[k] = sd
        }
        let keys = (vinyl ? CSheet.vinyl : CSheet.cd).map(\.rawValue)
        for k in keys {
            let keep = (k == "inside" || k == "vInner" || k == "vInnerB") && id == "classic"
            restyle(k, k == "spineL" || k == "spineR" ? "none" : k == "trayIn" ? "#f4f4f2" : keep ? ((B[k] as? CJSON)?["bg"] as? String ?? bgOf) : bgOf)
        }
        if !vinyl, id == "classic" { restyle("inside", "#f4f4f2") }
        let fk = vinyl ? CSheet.vFront : CSheet.front, fw = Double(fk.size.width), sc = fw / 120.65
        func tSize(_ t: String, _ w: Double, _ mx: Double) -> Double { min(mx, w / max(3, Double(t.count) * 0.56)) }
        func T(_ t: String, _ o: CJSON) -> CJSON { var o = o; if o["font"] == nil { o["font"] = F }; return text(t, o) }
        func IMG(_ sh: CSheet, _ o: CJSON = [:]) -> CJSON { var b: CJSON = ["x": Double(sh.size.width) / 2, "y": Double(sh.size.height) / 2, "w": Double(max(sh.size.width, sh.size.height)) + 7, "sm": "cover"]; o.forEach { b[$0.key] = $0.value }; return img(cov ?? "", b) }
        func SHP(_ o: CJSON) -> CJSON { shape(o) }
        func moodyAdj(_ im: CJSON, _ b: Int, _ s: Int) -> CJSON { layer(["type": "adj", "name": "Moody", "clip": true, "adj": ["k": "sxadj", "b": b, "c": 10, "s": s, "w": 0] as CJSON, "x": fw / 2, "y": fw / 2, "w": fw + 6, "ar": 1.0, "sm": "look:\(im["id"] as? String ?? ""):moody"]) }
        let im: CJSON? = cov != nil ? IMG(fk) : nil
        let front: CJSON
        switch id {
        case "big":
            front = panel(cov != nil ? "#000000" : acc, (im.map { [$0] } ?? [SHP(["name": "Gradient", "w": fw + 8, "ar": 1.0, "x": fw / 2, "y": fw / 2, "color": acc, "fx": ["grad": ["on": true, "c1": acc, "c2": shade(acc2, 0.5), "angle": -90, "op": 1] as CJSON] as CJSON, "sm": "bg"])])
                          + [SHP(["name": "Band", "w": fw + 8, "ar": (fw + 8) / (fw * 0.34), "x": fw / 2, "y": fw * 0.83, "op": 0.62]),
                             T(title.uppercased(), ["size": tSize(title, fw - 14 * sc, 18 * sc), "font": TF, "x": fw / 2, "y": fw * 0.79, "w": fw - 12 * sc, "sm": "title"]),
                             T(A, ["size": 4.6 * sc, "x": fw / 2, "y": fw * 0.925, "w": fw - 20 * sc, "sm": "artist"])])
        case "framed":
            front = panel("#f4f4f2", (cov != nil ? [IMG(fk, ["w": fw * 0.74, "x": fw / 2, "y": fw * 0.42, "fx": ["stroke": ["on": true, "size": 0.5 * sc, "c": "#111111", "op": 1] as CJSON] as CJSON])] : [])
                          + [T(title, ["size": (cov != nil ? 7 : 12) * sc, "font": TF, "weight": 700, "color": "#111111", "x": fw / 2, "y": cov != nil ? fw * 0.86 : fw * 0.45, "w": fw - 20 * sc, "sm": "title"]),
                             T(A, ["size": 4.4 * sc, "font": TF, "italic": true, "color": "#333333", "x": fw / 2, "y": cov != nil ? fw * 0.93 : fw * 0.58, "w": fw - 20 * sc, "sm": "artist"])])
        case "words":
            front = panel(acc, [T(title.uppercased(), ["size": tSize(title, fw - 14 * sc, 26 * sc), "font": TF, "color": ink(acc), "x": fw / 2, "y": fw * 0.45, "w": fw - 12 * sc, "sm": "title"]),
                                T(A, ["size": 5 * sc, "align": "left", "color": ink(acc), "x": 10 * sc + fw * 0.3, "y": fw * 0.88, "w": fw * 0.6, "sm": "artist"])])
        case "mixtape":
            front = panel("#f4f4f2", (cov != nil ? [SHP(["name": "Photo paper", "color": "#ffffff", "w": fw * 0.7, "ar": 0.86, "x": fw / 2, "y": fw * 0.45, "rot": -4, "fx": ["shadow": ["on": true, "dist": 1.2 * sc, "size": 2 * sc, "op": 0.35, "angle": 120, "c": "#000000"] as CJSON] as CJSON]),
                                                    IMG(fk, ["w": fw * 0.6, "x": fw / 2 - 0.4 * sc, "y": fw * 0.41, "rot": -4])] : [])
                          + [T(title, ["size": tSize(title, fw - 20 * sc, 11 * sc), "font": TF, "color": "#111111", "x": fw / 2, "y": cov != nil ? fw * 0.86 : fw * 0.45, "w": fw - 16 * sc, "rot": -3, "sm": "title"]),
                             T(A, ["size": 4.5 * sc, "color": "#333333", "x": fw / 2, "y": cov != nil ? fw * 0.94 : fw * 0.6, "w": fw - 20 * sc, "sm": "artist"])])
        case "moody":
            let ls = [T(title, ["size": tSize(title, fw - 20 * sc, 12 * sc), "font": TF, "weight": 700, "color": "#ffffff", "x": fw / 2, "y": fw / 2, "w": fw - 16 * sc, "fx": ["glow": ["on": true, "size": 2.5 * sc, "c": "#ffffff", "op": 0.55] as CJSON] as CJSON, "sm": "title"]),
                      T(A.uppercased(), ["size": 3.6 * sc, "ls": 0.2, "color": "#e6e6e6", "x": fw / 2, "y": fw / 2 + 11 * sc, "w": fw - 20 * sc, "sm": "artist"])]
            front = im != nil ? panel("#000000", [im!, moodyAdj(im!, -38, -60)] + ls) : panel("#0d0f14", ls)
        case "split":
            front = panel(acc, (im.map { [$0] } ?? []) + [SHP(["name": "Colour block", "color": acc, "w": fw + 8, "ar": (fw + 8) / (fw * (cov != nil ? 0.36 : 1) + 4), "x": fw / 2, "y": cov != nil ? fw * 0.82 + 1 : fw / 2]),
                                                          T(title, ["size": 8 * sc, "font": TF, "weight": 700, "align": "left", "color": ink(acc), "x": 8 * sc + fw * 0.4, "y": cov != nil ? fw * 0.77 : fw * 0.45, "w": fw * 0.8, "sm": "title"]),
                                                          T(A, ["size": 4.6 * sc, "align": "left", "color": ink(acc), "x": 8 * sc + fw * 0.4, "y": cov != nil ? fw * 0.87 : fw * 0.55, "w": fw * 0.8, "sm": "artist"])])
        case "badge":
            front = panel(acc2, [SHP(["name": "Badge", "shape": "ellipse", "color": acc, "w": fw * 0.74, "ar": 1.0, "x": fw / 2, "y": fw * 0.46]),
                                 T(title.uppercased(), ["size": tSize(title, fw * 0.6, 12 * sc), "font": TF, "color": ink(acc), "x": fw / 2, "y": fw * 0.46, "w": fw * 0.62, "sm": "title"]),
                                 T(A, ["size": 5 * sc, "color": ink(acc2), "x": fw / 2, "y": fw * 0.91, "w": fw - 20 * sc, "sm": "artist"])])
        default: // classic
            front = im != nil ? panel(bgOf, [im!]) : panel(bgOf, [T(title, ["size": 10 * sc, "weight": 700, "font": TF, "x": fw / 2, "y": fw / 2 - 6 * sc, "w": fw - 16 * sc, "sm": "title"]), T(A, ["size": 5 * sc, "x": fw / 2, "y": fw / 2 + 8 * sc, "w": fw - 16 * sc, "sm": "artist"])])
        }
        B[fk.rawValue] = front
        // the back: Split takes the second colour
        if id == "split", !vinyl { restyle("tray", acc2) }
        // the disc (a vinyl keeps its labels; Badge colours them)
        if vinyl { if id == "badge" { restyle("vLabelA", acc); restyle("vLabelB", acc) } }
        else if id != "classic" {
            let disc: CJSON
            if id == "mixtape" { disc = panel("silver", [T(title, ["font": "Permanent Marker", "size": 7.0, "color": "#111111", "x": 60.0, "y": 30.0, "w": 90.0, "rot": -6, "sm": "title"]), T(A, ["font": "Permanent Marker", "size": 4.5, "color": "#111111", "x": 60.0, "y": 40.0, "w": 90.0, "rot": -6, "sm": "artist"])]) }
            else if id == "big", cov != nil { disc = panel("#000000", [IMG(.disc, ["w": 122.0]), T(title.uppercased(), ["size": 7.0, "font": TF, "x": 60.0, "y": 96.0, "w": 70.0, "sm": "title"])]) }
            else if id == "moody", cov != nil { disc = panel("#000000", [IMG(.disc, ["w": 122.0]), T(title, ["size": 6.0, "font": TF, "weight": 700, "x": 60.0, "y": 30.0, "w": 80.0, "fx": ["glow": ["on": true, "size": 1.5, "c": "#ffffff", "op": 0.5] as CJSON] as CJSON, "sm": "title"])]) }
            else {
                let bg = id == "framed" ? "#ffffff" : id == "badge" ? acc2 : bgOf, ink0 = id == "badge" ? ink(acc) : ink(bg)
                var ls: [CJSON] = []
                if id == "badge" { ls.append(SHP(["name": "Badge ring", "shape": "ellipse", "color": acc, "w": 76.0, "ar": 1.0, "x": 60.0, "y": 60.0])) }
                ls += [T(["words", "badge", "big"].contains(id) ? title.uppercased() : title, ["size": 6.5, "font": TF, "weight": 700, "color": ink0, "x": 60.0, "y": 31.0, "w": 74.0, "sm": "title"]),
                       T(A, ["size": 4.0, "color": ink0, "x": 60.0, "y": 40.0, "w": 74.0, "sm": "artist"]), T("© \(s.year) \(A)", ["size": 2.6, "color": ink(bg), "x": 60.0, "y": 98.0, "w": 60.0, "sm": "legal"])]
                disc = panel(bg, ls)
            }
            B["disc"] = disc
        }
        return B
    }

    // MARK: reading and normalising (the desktop's cdDesign / cdInsFix / vinylOf)

    /// A design as the desktop expects it: every panel has a string bg and a layers array, the CD's trayIn and both
    /// spines exist (so the desktop's migration never moves layers), and a vinyl carries inner2.
    static func normalised(_ d: CJSON, vinyl: Bool) -> CJSON {
        var d = d
        for k in (vinyl ? CSheet.vinyl : CSheet.cd) {
            var p = d[k.rawValue] as? CJSON ?? [:]
            if !(p["bg"] is String) { p["bg"] = k == .spineL || k == .spineR ? "none" : "#ffffff" }
            if !(p["layers"] is [CJSON]) { p["layers"] = [CJSON]() }
            if p["off"] as? Bool != true { p.removeValue(forKey: "off") }
            d[k.rawValue] = p
        }
        if vinyl { d["inner2"] = 1 } else if d["$"] == nil { d["$"] = ["id": uid(), "name": "Design 1", "n": 1, "cover": NSNull()] as CJSON }
        return d
    }

    /// Rewrites the song lists (layers made from the tracklist) for the project's current songs.
    static func refreshSongs(_ d: CJSON, _ s: CSource, vinyl: Bool) -> CJSON {
        var d = d
        for k in (vinyl ? CSheet.vinyl : CSheet.cd) {
            guard var p = d[k.rawValue] as? CJSON, let ls = p["layers"] as? [CJSON] else { continue }
            p["layers"] = ls.map { l in
                guard let tl = l["tl"] as? String else { return l }
                var l = l
                let list = tracklist(s, credits: tl == "credits")
                let old = l["tlText"] as? String ?? "", txt = l["text"] as? String ?? ""
                l["text"] = txt.contains(old) && !old.isEmpty ? txt.replacingOccurrences(of: old, with: list) : list
                l["tlText"] = list
                return l
            }
            d[k.rawValue] = p
        }
        return d
    }
}
