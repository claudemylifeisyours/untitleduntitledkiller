import SwiftUI
import UIKit

/// Screenshots of the app on the build machine's simulator (the screenshots workflow), with no account and no server:
/// launched with `-demo YES`, the app uses its no-account mode with a made-up library of original albums (generated
/// covers, generated tones), so every screen can be shown in light and dark.
///  - `-demoDark YES|NO` picks dark or light.
///  - `-demoStyle Movie|Crystal|Classic` picks the theme.
///  - `-demoScreen library|player|signin|setup|album|project|covers|settings|menu|menumore` picks the screen (album: a local album's
///    page; project: a project's page; covers: the album page's Cover window; menu: a project song's menu; menumore: that menu swiped up).
/// Nothing here runs in a normal launch.
@MainActor enum DemoMode {
    static var on: Bool { UserDefaults.standard.bool(forKey: "demo") }
    static var screen: String { UserDefaults.standard.string(forKey: "demoScreen") ?? "library" }
    /// RootView opens the Music Player when this is posted.
    static let openPlayer = Notification.Name("demo.openPlayer")
    /// LibraryView opens this album or project page (the object is its id) when this is posted.
    static let openAlbum = Notification.Name("demo.openAlbum")
    /// RootView opens Settings when this is posted.
    static let openSettings = Notification.Name("demo.openSettings")
    /// `-demoPanel YES`: the library shot shows the ☰ menu open, the covers shot shows the Launcher instead.
    static let openSide = Notification.Name("demo.openSide")
    static let openLauncher = Notification.Name("demo.openLauncher")
    /// The album page's cover opens its Cover window when this is posted.
    static let openCovers = Notification.Name("demo.openCovers")
    /// The page opens its first song's menu when this is posted (the object is true for the swiped-up menu).
    static let openMenu = Notification.Name("demo.openMenu")

    static func setUp() {
        guard on else { return }
        if UserDefaults.standard.object(forKey: "demoDark") != nil { ThemeStore.shared.dark = UserDefaults.standard.bool(forKey: "demoDark") }
        if let s = Theme.Style(rawValue: UserDefaults.standard.string(forKey: "demoStyle") ?? "") { ThemeStore.shared.style = s }
        switch screen {
        case "signin":
            UserDefaults.standard.set(false, forKey: "guest")
            return
        case "setup":
            AppMode.shared.setupDone = false
        default:
            AppMode.shared.setupDone = true
            AppMode.shared.projects = true
        }
        Auth.shared.useWithoutAccount()
        seed()
        let menu = screen == "menu" || screen == "menumore"
        if screen == "album" || screen == "project" || menu || (screen == "covers" && !UserDefaults.standard.bool(forKey: "demoPanel")) {
            let id = screen == "project" || menu ? "demoproj0" : "demo0album"
            Task {
                try? await Task.sleep(for: .seconds(1.5)); NotificationCenter.default.post(name: openAlbum, object: id)
                if screen == "covers" { try? await Task.sleep(for: .seconds(1.2)); NotificationCenter.default.post(name: openCovers, object: id) }
                if menu { try? await Task.sleep(for: .seconds(1.2)); NotificationCenter.default.post(name: openMenu, object: screen == "menumore") }
            }
        }
        if UserDefaults.standard.bool(forKey: "demoPanel"), screen == "library" || screen == "covers" {
            Task { try? await Task.sleep(for: .seconds(1.5)); NotificationCenter.default.post(name: screen == "library" ? openSide : openLauncher, object: nil) }
        }
        if screen == "settings" { Task { try? await Task.sleep(for: .seconds(1.5)); NotificationCenter.default.post(name: openSettings, object: nil) } }
        if screen == "player" {
            Task {
                try? await Task.sleep(for: .seconds(1.5))
                await playFirst()
                try? await Task.sleep(for: .seconds(0.5))
                NotificationCenter.default.post(name: openPlayer, object: nil)
            }
        }
    }

    private static let albums: [(String, String, [String], (UInt32, UInt32))] = [
        ("Night Signals", "Mara Vale", ["Static Bloom", "Low Orbit", "Paper Lanterns", "Undertow", "Glass Hours", "Northbound", "Afterlight", "Soft Machines"], (0x1d2b64, 0xf8cdda)),
        ("Copper Season", "The Wren Line", ["First Frost", "Copper", "Long Way Down", "Kites", "Old Radio", "Harbour", "Embers"], (0x5a3f37, 0xe8a87c)),
        ("Blue Hour Tapes", "Jules Arden", ["Intro (Tape)", "Blue Hour", "Slow Motion", "Rooftops", "Closer", "Outro (Tape)"], (0x0f2027, 0x2c5364)),
        ("Paper Planes", "Kite & Co.", ["Take Off", "Paper Planes", "Crosswind", "Landing Lights"], (0xff512f, 0xf09819)),
        ("Greenhouse", "Ola Mendes", ["Seedling", "Greenhouse", "Rain Day", "Sunroom", "Vines"], (0x134e5e, 0x71b280)),
        ("Midnight Arcade", "Pixel Harbor", ["Insert Coin", "Neon Alley", "High Score", "Game Over", "Continue?"], (0x41295a, 0x2f0743)),
    ]

    private static func seed() {
        if !LocalLibrary.shared.library().cols.isEmpty { return }
        var ops: [[String: Any]] = []
        let now = Date().timeIntervalSince1970 * 1000
        for (n, a) in albums.enumerated() {
            let cid = "demo\(n)album", cover = "demo\(n)cover"
            ops.append(["op": "newProject", "col": ["id": cid, "name": a.0, "type": "album", "artists": [a.1], "mine": true, "created": now - Double(n) * 86_400_000]])
            if let f = coverFile(a.3, seed: n) { try? LocalFiles.put(key: "art:" + cover, file: f) }
            // the first album has an older cover too, so its Cover window shows a strip
            if n == 0, let f = coverFile((0x3a1c71, 0xffaf7b), seed: 20) {
                try? LocalFiles.put(key: "art:demo0cover0", file: f)
                ops.append(["op": "addCover", "colId": cid, "coverId": "demo0cover0"])
            }
            ops.append(["op": "setCover", "colId": cid, "coverId": cover])
            for (i, title) in a.2.enumerated() {
                let tid = "demo\(n)t\(i)"
                ops.append(["op": "importTrack", "colId": cid, "track": ["id": tid, "title": title, "artist": a.1, "ext": "wav", "dur": 150 + Double((i * 37) % 90), "size": 1_000_000, "added": now]])
                if n == 0, let f = toneFile(i) { try? LocalFiles.put(key: tid, file: f) }
            }
        }
        let projects: [(String, String)] = [("Summer EP (in progress)", "Mara Vale"), ("Beat tape", "Pixel Harbor"), ("Untitled project", "")]
        for (n, p) in projects.enumerated() {
            let cid = "demoproj\(n)"
            ops.append(["op": "newProject", "col": ["id": cid, "name": p.0, "type": "album", "artists": p.1.isEmpty ? [] : [p.1], "created": now - Double(n) * 3_600_000]])
            if n < 2, let f = coverFile((0x232526, 0x414345 + UInt32(n) * 0x101010), seed: 10 + n) {
                try? LocalFiles.put(key: "art:demoproj\(n)cover", file: f)
                ops.append(["op": "setCover", "colId": cid, "coverId": "demoproj\(n)cover"])
            }
            for i in 0..<3 {
                ops.append(["op": "importTrack", "colId": cid, "track": ["id": "demop\(n)t\(i)", "title": "Idea \(i + 1)", "artist": p.1, "ext": "wav", "dur": 95 + Double(i * 20), "size": 1_000_000, "added": now]])
            }
        }
        Library.shared.applyGuest(ops)
    }

    private static func playFirst() async {
        let lib = Library.shared
        guard let c = lib.col("demo0album") else { return }
        let art = await lib.coverURL(c)
        Player.shared.play(lib.tracks(of: c).map { Offline.item($0, in: c, art: art) })
    }

    /// An original cover: a two-colour gradient with soft circles (no real album art).
    private static func coverFile(_ colors: (UInt32, UInt32), seed: Int) -> URL? {
        func ui(_ h: UInt32) -> UIColor { UIColor(red: CGFloat((h >> 16) & 255) / 255, green: CGFloat((h >> 8) & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: 1) }
        let size = CGSize(width: 900, height: 900)
        let img = UIGraphicsImageRenderer(size: size).image { ctx in
            let cg = ctx.cgContext
            let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [ui(colors.0).cgColor, ui(colors.1).cgColor] as CFArray, locations: [0, 1])!
            cg.drawLinearGradient(g, start: .zero, end: CGPoint(x: size.width, y: size.height), options: [])
            var r = UInt64(seed * 7919 + 17)
            func next() -> CGFloat { r = r &* 6364136223846793005 &+ 1442695040888963407; return CGFloat((r >> 33) % 1000) / 1000 }
            for _ in 0..<5 {
                let d = 120 + next() * 420
                cg.setFillColor(UIColor.white.withAlphaComponent(0.06 + next() * 0.12).cgColor)
                cg.fillEllipse(in: CGRect(x: next() * size.width - d / 2, y: next() * size.height - d / 2, width: d, height: d))
            }
        }
        guard let d = img.jpegData(compressionQuality: 0.9) else { return nil }
        let f = FileManager.default.temporaryDirectory.appendingPathComponent("demo-cover-\(seed).jpg")
        return (try? d.write(to: f)) != nil ? f : nil
    }

    /// A quiet 30-second tone, so the player has something to play.
    private static func toneFile(_ i: Int) -> URL? {
        let rate = 22_050, secs = 30, n = rate * secs
        var pcm = Data(capacity: n * 2)
        let f = 220.0 * pow(2, Double(i % 5) / 12)
        for s in 0..<n {
            let v = Int16(sin(2 * .pi * f * Double(s) / Double(rate)) * 1200)
            withUnsafeBytes(of: v.littleEndian) { pcm.append(contentsOf: $0) }
        }
        var h = Data()
        func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { h.append(contentsOf: $0) } }
        func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { h.append(contentsOf: $0) } }
        h.append(contentsOf: Array("RIFF".utf8)); u32(UInt32(36 + pcm.count)); h.append(contentsOf: Array("WAVEfmt ".utf8))
        u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
        h.append(contentsOf: Array("data".utf8)); u32(UInt32(pcm.count))
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("demo-tone-\(i).wav")
        return (try? (h + pcm).write(to: url)) != nil ? url : nil
    }
}
