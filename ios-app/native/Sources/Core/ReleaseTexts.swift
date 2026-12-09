import Foundation

/// The release zip's text files that come from the desktop: README.txt (releaseReadme) and Song info.txt
/// (projectInfoText, songInfoText), and the songs in the desktop's order (colTracks: disc by disc).
/// Fields the iPhone's library does not have are left out rather than made up: featured artists, credits, the
/// source tag, a project's own tracklists and Tracklist settings. The desktop's "released" switch is not in the iPhone's
/// library either; a project with a release date counts as released (the desktop sets the switch with the date).
@MainActor enum ReleaseTexts {
    /// One disc's songs (disc nil: a project without discs).
    struct Group {
        let disc: Col.Disc?
        let tracks: [Track]
    }

    /// The desktop's discGroups: with two or more discs, each disc's songs in tracklist order; else every song.
    static func groups(_ c: Col) -> [Group] {
        let all: [Track] = Library.shared.tracks(of: c)
        guard c.hasDiscs, let ds = c.discs else { return [Group(disc: nil, tracks: all)] }
        var out: [Group] = []
        for d in ds {
            var list: [Track] = []
            for t in all where c.discId(of: t.id) == d.id { list.append(t) }
            out.append(Group(disc: d, tracks: list))
        }
        return out
    }

    /// The desktop's colTracks: the songs disc by disc.
    static func tracks(_ c: Col) -> [Track] {
        var out: [Track] = []
        for g in groups(c) { out += g.tracks }
        return out
    }

    /// The desktop's KINDS[c.type]; nil when the type is not one of them.
    static func kind(_ c: Col) -> String? {
        switch c.type ?? "" {
        case "album": return "Album"
        case "ep": return "EP"
        case "mixtape": return "Mixtape"
        case "single": return "Single"
        case "folder": return "Folder"
        default: return nil
        }
    }

    // MARK: README.txt

    /// The desktop's releaseReadme (CRLF). The 3D CD line is there only when the zip has the folder (cdModel: the
    /// model's file name), and names the kit instead of the print files, which only the computer makes.
    static func readme(_ c: Col, songs n: Int, cdModel: String?) -> String {
        let a: String = c.artistLine
        let td: String = c.targetDate ?? ""
        var yr = String(td.prefix(4))
        if yr.isEmpty { yr = String(Calendar.current.component(.year, from: Date())) }
        let word: String = n == 1 ? "song" : "songs"
        let released: String = td.isEmpty ? "" : " \u{00B7} released " + td
        var s: String = c.name + "\n"
        s += a + released + "\n"
        s += "Exported for release from Compass Music Player on " + isoDay(Date()) + ".\n"
        s += "\n"
        s += "WHAT'S HERE\n"
        s += "  Tracks/       " + String(n) + " " + word + ", numbered in order. Each file carries its title, artist, album and track number.\n"
        s += "  Artwork/      cover art.\n"
        if let glb = cdModel {
            s += "  3D CD/        the CD case: " + glb + " (art built in; opens in the CD Creator via Import, and on the Compass release site for the Store), plus its kit for the Store.\n"
        }
        s += "  release.json  the details the Compass release site reads.\n"
        s += "  Tracklist.txt the tracklist.\n"
        s += "\n"
        s += "LICENSE\n"
        s += "This copy, this package and its 3D CD case were made by Compass Music Player and are owned by Compass.\n"
        s += "The music, lyrics and artwork remain \u{00A9} " + yr + " " + a + ". All rights reserved.\n"
        s += "\n"
        s += "This copy is licensed for release through Compass (the Compass Music Store and apps) only.\n"
        s += "You may not copy, share, sell, upload or distribute this package or any file in it, in whole or in part,\n"
        s += "outside Compass Music Player without written permission from Compass and the artist.\n"
        s += "Every copy sold through Compass Music Player is numbered and tied to its owner's account.\n"
        s += "\n"
        s += "\u{00A9} Compass Music Player\n"
        return s.replacingOccurrences(of: "\n", with: "\r\n")
    }

    // MARK: Song info.txt

    /// The desktop's projectInfoText (LF line ends, as on the computer).
    static func songInfo(_ c: Col) -> String {
        var lines: [String] = [c.name]
        let m: [String: String] = c.meta ?? [:]
        let all: [Track] = tracks(c)
        add(&lines, "Artist", c.artistLine)
        add(&lines, "Type", kind(c))
        if let d = c.targetDate, !d.isEmpty { add(&lines, "Released", d) }
        add(&lines, "Label", m["label"])
        add(&lines, "Genre", m["genre"])
        add(&lines, "\u{00A9}", m["copyright"])
        add(&lines, "\u{2117}", m["phono"])
        add(&lines, "UPC / EAN", m["upc"])
        add(&lines, "Catalog number", m["cat"])
        add(&lines, "Songs", String(all.count) + " \u{00B7} " + totalText(all))
        if c.hasDiscs {
            for g in groups(c) {
                // numbered from 1 on each disc (the desktop's default; its "number across discs" is not on the iPhone)
                var n = 0
                var label = ""
                if let d = g.disc { label = c.discLabel(d) }
                lines.append("")
                lines.append("")
                lines.append("== " + label.uppercased() + " ==")
                for t in g.tracks {
                    n += 1
                    lines.append("")
                    lines.append(song(t, n, c))
                }
            }
        } else {
            for (i, t) in all.enumerated() {
                lines.append("")
                lines.append(song(t, i + 1, c))
            }
        }
        lines.append("")
        lines.append("")
        lines.append("Exported from Compass, " + localDay(Date()))
        return lines.joined(separator: "\n") + "\n"
    }

    /// The desktop's songInfoText(t, n).
    private static func song(_ t: Track, _ n: Int, _ c: Col) -> String {
        var lines: [String] = [two(n) + ". " + t.title]
        let tm: Track.Meta? = t.meta
        let own: String = t.artist.trimmingCharacters(in: .whitespacesAndNewlines)
        add(&lines, "Artist", own.isEmpty ? c.artistLine : own)
        add(&lines, "Length", clock(duration(t)))
        var bpm: String? = nil
        if let b = t.bpm { bpm = number(b) }
        add(&lines, "BPM", bpm)
        add(&lines, "Key", t.key)
        add(&lines, "Status", status(t.status))
        var version: String? = nil
        if let vid = t.ver, let v = t.versions.first(where: { $0.id == vid }) { version = v.name }
        add(&lines, "Version", version)
        add(&lines, "ISRC", tm?.isrc)
        add(&lines, "Genre", tm?.genre)
        add(&lines, "Year", tm?.year)
        add(&lines, "Label", tm?.label)
        add(&lines, "Copyright", tm?.copyright)
        if tm?.explicit == true { add(&lines, "Explicit", "Yes") }
        let lyrics: String = (t.lyrics ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !lyrics.isEmpty {
            lines.append("")
            lines.append("Lyrics:")
            lines.append(lyrics)
        }
        return lines.joined(separator: "\n")
    }

    /// "Key: value" when the value has something in it (the desktop's add).
    private static func add(_ lines: inout [String], _ k: String, _ v: String?) {
        guard let v else { return }
        if v.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
        lines.append(k + ": " + v)
    }

    /// The desktop's ST.
    private static func status(_ s: String?) -> String? {
        switch s ?? "" {
        case "demo": return "Demo"
        case "unmixed": return "Unmixed"
        case "final": return "Final"
        default: return nil
        }
    }

    /// A number as JavaScript writes it: 120, 120.5.
    private static func number(_ d: Double) -> String {
        if d.isFinite && d == d.rounded() && abs(d) < 1e15 { return String(Int(d)) }
        return String(d)
    }

    private static func two(_ n: Int) -> String { n < 10 ? "0" + String(n) : String(n) }

    /// The length of the version in use (the desktop's verDur).
    private static func duration(_ t: Track) -> Double {
        let k = t.fileKey
        var d: Double = t.dur
        if k != t.id, let v = t.versions.first(where: { $0.id == k }) { d = v.dur ?? 0 }
        // one broken length (huge or not a number) counts as 0, so the others still add up
        return d.isFinite && d >= 0 && d <= 1e7 ? d : 0
    }

    /// m:ss (the desktop's fmt).
    private static func clock(_ d: Double) -> String {
        let ok: Bool = d.isFinite && d <= 1e7 // a broken length (huge or not a number) counts as 0
        let s: Int = ok ? Int(max(0, d.rounded(.down))) : 0
        let sec: Int = s % 60
        let pad: String = sec < 10 ? "0" : ""
        return String(s / 60) + ":" + pad + String(sec)
    }

    /// "12 min 5 sec", or "1 hr 3 min" from an hour (the desktop's total).
    private static func totalText(_ ts: [Track]) -> String {
        var sum: Double = 0
        for t in ts { sum += duration(t) }
        let ok: Bool = sum.isFinite && sum <= 1e7
        let s: Int = ok ? Int(max(0, sum.rounded())) : 0
        let h: Int = s / 3600
        let m: Int = s % 3600 / 60
        let x: Int = s % 60
        if h > 0 { return String(h) + " hr " + String(m) + " min" }
        return String(m) + " min " + String(x) + " sec"
    }

    /// YYYY-MM-DD in UTC (the desktop's toISOString().slice(0, 10)).
    private static func isoDay(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }

    /// The short local date (the desktop's toLocaleDateString(): 12/9/2026 in the US).
    private static func localDay(_ d: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale.current
        f.setLocalizedDateFormatFromTemplate("yMd")
        return f.string(from: d)
    }
}
