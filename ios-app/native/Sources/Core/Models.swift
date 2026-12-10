import Foundation

/// The cloud library list the desktop app writes (GET /v1/cloud/library). Only the fields the phone uses are read;
/// everything else in the file is left alone (the phone never writes the list: it sends edits, see `Edits`).
struct CloudLibrary: Decodable {
    var cols: [Col] = []
    var tracks: [Track] = []
    var empty: Bool? = nil
    /// Undesignated's song folders (desktop cutDirs; newCutFolder, renameCutFolder, deleteCutFolder, moveToCutFolder).
    var cutDirs: [CutDir] = []
    struct CutDir: Decodable, Identifiable, Hashable { var id: String; var name: String; var ids: [String] }

    init() {}
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        empty = try? c.decode(Bool.self, forKey: .empty)
        cols = ((try? c.decode([Lossy<Col>].self, forKey: .cols)) ?? []).compactMap(\.value)
        tracks = ((try? c.decode([Lossy<Track>].self, forKey: .tracks)) ?? []).compactMap(\.value)
        cutDirs = ((try? c.decode([Lossy<CutDir>].self, forKey: .cutDirs)) ?? []).compactMap(\.value)
    }
    enum K: String, CodingKey { case cols, tracks, empty, cutDirs }
}

/// A project, a local album or a folder in the Library.
struct Col: Decodable, Identifiable, Hashable {
    var id: String
    var name: String
    var type: String?          // album, ep, mixtape, single
    var kind: String?          // "folder" for folders
    var tracks: [String]       // track ids, in order
    var cuts: [String]
    var inst: [String]
    /// Alternates (desktop bh-alternates): other takes of the project's songs, a folder under the tracklist.
    var alt: [String] = []
    var discs: [Disc]?
    var discOf: [String: String]?
    var cover: String?         // cover id: the file is art:<cover>
    /// Every cover the project has had (the main one is `cover`), oldest first. Kept so any can be made the main one again.
    var covers: [CoverItem] = []
    var artists: [String]
    var mine: Bool?            // a local album (made from the person's own files), not a project
    var pinned: Bool?
    var archived: Bool?
    var parent: String?        // the folder it is in
    var kids: [String]         // a folder's projects (and, in an album folder, digital albums as o:<release>)
    /// What an album folder holds (owner, Dec 7): project, digital (Store albums, kids o:<release>) or local. nil on older folders.
    var fold: String?
    var created: Double?
    var targetDate: String?
    var desc: String?
    var meta: [String: String]?
    var co: CoInfo?            // a collab project
    var publishedFrom: String? // a local album published from a project (the desktop's Publish)
    var fromProject: String?
    /// The desktop sent this project's vinyl 3D model (cd3dv:<id>): its version stamp. nil: no saved vinyl.
    var vinyl3d: String?
    /// The saved CD's stamp (desktop fp3d): changes whenever the CD is sent again, so the phone fetches it again.
    var cd3d: String? = nil
    /// "vinyl" or "cd": which one the Music Player shows first (Project details on the computer).
    var mainFmt: String?
    /// A local album the server verified as a store release (srvTok or verified): the owned digital copy stands for it
    /// in the Library, so it is not shown twice (as on the web app).
    var verified = false
    /// Only for the CD Player, or an example the app ships: never a Library card (as on the web app).
    var offShelf = false
    /// Project settings (desktop edProjSettings): its Undesignated or Instrumentals drawer hidden in this project, and
    /// whether it shows in the owner's activity.
    var cutsHidden = false
    var instHidden = false
    var actShow = false

    /// A disc of the project (the desktop's c.discs): its name ("Disc N" when empty), `solo` when it plays on its own
    /// (off "Play with the album"), `video` for a Video Disc (songs never fall onto it).
    struct Disc: Decodable, Hashable { var id: String; var name: String?; var solo: Bool?; var video: Bool? }
    struct CoverItem: Decodable, Hashable {
        var id: String
        var added: Double?
        init(id: String, added: Double?) { self.id = id; self.added = added }
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: K.self)
            id = try c.decode(String.self, forKey: .id); added = try? c.decode(Double.self, forKey: .added)
        }
        enum K: String, CodingKey { case id, added }
    }
    struct CoInfo: Decodable, Hashable { var id: String? }

    var isFolder: Bool { type == "folder" || kind == "folder" }
    /// Discs show only when there are two or more (the desktop's hasDiscs).
    var hasDiscs: Bool { (discs?.count ?? 0) > 1 }
    /// The disc a song is on: its own, else the first disc that is not a Video Disc (the desktop's discOf).
    func discId(of track: String) -> String? {
        guard let d = discs, !d.isEmpty else { return nil }
        if let x = discOf?[track], d.contains(where: { $0.id == x }) { return x }
        return (d.first { $0.video != true } ?? d[0]).id
    }
    func discLabel(_ d: Disc) -> String {
        if let n = d.name, !n.isEmpty { return n }
        return "Disc \((discs?.firstIndex { $0.id == d.id } ?? 0) + 1)"
    }
    var isCollab: Bool { co != nil }
    var isLocalAlbum: Bool { mine == true }
    /// The desktop's projKindLabel: Album, EP, Mixtape, Single; a local album says so.
    var kindLabel: String {
        if isLocalAlbum { return "Local album" }
        switch type { case "album": return "Album"; case "ep": return "EP"; case "mixtape": return "Mixtape"; case "single": return "Single"; default: return "Project" }
    }
    /// "N songs · year" under a Library card (the year it was made).
    func countLine(_ n: Int) -> String {
        var s = n == 1 ? "1 song" : "\(n) songs"
        if let c = created, c > 0 { s += " · " + String(Calendar.current.component(.year, from: Date(timeIntervalSince1970: c > 1e11 ? c / 1000 : c))) }
        return s
    }
    /// A quick album (owner): dropped in with Import Album (or from iTunes), not published from a project. A flat cover
    /// only, never a 3D case; to change it any way you like, Convert to project first.
    var isQuickAlbum: Bool { isLocalAlbum && publishedFrom == nil && fromProject == nil }
    var artistLine: String { artists.joined(separator: ", ") }

    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        name = (try? c.decode(String.self, forKey: .name)) ?? "Untitled project"
        type = try? c.decode(String.self, forKey: .type)
        kind = try? c.decode(String.self, forKey: .kind)
        tracks = (try? c.decode([String].self, forKey: .tracks)) ?? []
        cuts = (try? c.decode([String].self, forKey: .cuts)) ?? []
        inst = (try? c.decode([String].self, forKey: .inst)) ?? []
        alt = (try? c.decode([String].self, forKey: .alt)) ?? []
        discs = try? c.decode([Disc].self, forKey: .discs)
        discOf = try? c.decode([String: String].self, forKey: .discOf)
        cover = try? c.decode(String.self, forKey: .cover)
        covers = ((try? c.decode([FailableCover].self, forKey: .covers)) ?? []).compactMap(\.item)
        artists = (try? c.decode([String].self, forKey: .artists)) ?? []
        mine = try? c.decode(Bool.self, forKey: .mine)
        pinned = try? c.decode(Bool.self, forKey: .pinned)
        archived = try? c.decode(Bool.self, forKey: .archived)
        parent = try? c.decode(String.self, forKey: .parent)
        kids = (try? c.decode([String].self, forKey: .kids)) ?? []
        fold = try? c.decode(String.self, forKey: .fold)
        created = try? c.decode(Double.self, forKey: .created)
        vinyl3d = (try? c.decode(String.self, forKey: .vinyl3d)) ?? (try? c.decode(Double.self, forKey: .vinyl3d)).map { String($0) }
        cd3d = (try? c.decode(String.self, forKey: .cd3d)) ?? (try? c.decode(Double.self, forKey: .cd3d)).map { String($0) }
        mainFmt = try? c.decode(String.self, forKey: .mainFmt)
        targetDate = try? c.decode(String.self, forKey: .targetDate)
        desc = try? c.decode(String.self, forKey: .desc)
        meta = try? c.decode([String: String].self, forKey: .meta)
        co = try? c.decode(CoInfo.self, forKey: .co)
        publishedFrom = try? c.decode(String.self, forKey: .publishedFrom)
        fromProject = try? c.decode(String.self, forKey: .fromProject)
        verified = (try? c.decodeNil(forKey: .srvTok)) == false || (try? c.decode(Bool.self, forKey: .verified)) == true
        offShelf = (try? c.decode(Bool.self, forKey: .cdOnly)) == true || (try? c.decode(Bool.self, forKey: .example)) == true
        cutsHidden = (try? c.decode(Bool.self, forKey: .cutsHidden)) == true
        instHidden = (try? c.decode(Bool.self, forKey: .instHidden)) == true
        actShow = (try? c.decode(Bool.self, forKey: .actShow)) == true
    }
    /// One entry of `covers`: a broken one is skipped, not the whole list.
    private struct FailableCover: Decodable { var item: CoverItem?; init(from d: Decoder) { item = try? CoverItem(from: d) } }
    enum K: String, CodingKey { case id, name, type, kind, tracks, cuts, inst, alt, discs, discOf, cover, covers, artists, mine, pinned, archived, parent, kids, fold, created, targetDate, desc, meta, co, publishedFrom, fromProject, vinyl3d, cd3d, mainFmt, srvTok, verified, cdOnly, example, cutsHidden, instHidden, actShow }
}

/// A song in the cloud library. Its file is <id>, or the active version's id (t.ver); the small streaming copy is s:<that>.
struct Track: Decodable, Identifiable, Hashable {
    var id: String
    var title: String
    var artist: String
    var ext: String
    var dur: Double
    var size: Double
    var added: Double
    var bpm: Double?
    var key: String?
    var status: String?        // demo, unmixed, final
    var lyrics: String?
    var meta: Meta?
    var versions: [Version]
    var ver: String?
    var from: String?          // who it came from (source tag)
    var instOf: [String]       // this is the instrumental of these songs (linkInst)
    var altOf: String?         // this is an alternate take of that song (linkAlt)
    var daw: DAW?              // the DAW project it's linked to on the computer (t.links[t.linkDef])
    /// Every project file on the song (t.links), in order; `key` is the cloud file for one uploaded (addDawFile, "daw:…").
    var dawFiles: [DawFile] = []
    var dawDefault = 0
    struct DawFile: Hashable { var app: String; var name: String; var key: String? }
    var src: Source?           // the Untitled / SoundCloud link it was added from
    /// Featured artists, as the desktop keeps them: the names, each one's Compass @handle when it is a person on Compass,
    /// and where each is named ("title": "(feat. X)" after the title, "artist": after the artist, "none": not named).
    var features: [String] = []
    var featHandle: [String: String] = [:]
    var featPlace: [String: String] = [:]
    var featInTitle = false

    /// Where a featured artist is named (the desktop's featPlace).
    func place(of n: String) -> String { featPlace[n] ?? (featInTitle ? "title" : "artist") }
    /// "Title (feat. A & B)", as the desktop's dispTitle.
    var dispTitle: String {
        let f = features.filter { place(of: $0) == "title" }
        return f.isEmpty ? title : title + " (feat. " + Track.andList(f) + ")"
    }
    /// The artist, then the featured artists named under the title (the desktop's dispArtist).
    func dispArtist(_ fallback: String) -> String {
        ([artist.isEmpty ? fallback : artist] + features.filter { place(of: $0) == "artist" }).filter { !$0.isEmpty }.joined(separator: ", ")
    }
    static func andList(_ a: [String]) -> String { a.count < 2 ? (a.first ?? "") : a.dropLast().joined(separator: ", ") + " & " + a[a.count - 1] }

    struct DAW: Hashable { var id: String; var file: String
        static let names = ["fl": "FL Studio", "ableton": "Ableton Live", "logic": "Logic Pro", "studioone": "Studio One", "reaper": "REAPER", "cubase": "Cubase", "bitwig": "Bitwig Studio", "protools": "Pro Tools", "reason": "Reason", "garageband": "GarageBand"]
        var name: String { Self.names[id] ?? id } }
    struct Source: Decodable, Hashable { var url: String; var site: String
        var name: String { site == "soundcloud" ? "SoundCloud" : "Untitled" } }
    private struct Link: Decodable { var daw: String?; var path: String?; var file: String? }

    struct Version: Decodable, Hashable, Identifiable { var id: String; var name: String?; var ext: String?; var dur: Double?; var added: Double? }
    struct Meta: Decodable, Hashable { var genre: String?; var year: String?; var isrc: String?; var label: String?; var copyright: String?; var explicit: Bool?; var recorded: String? }

    /// The file that plays: the active version when it is one of the versions, else the original.
    var fileKey: String { if let v = ver, versions.contains(where: { $0.id == v }) { return v }; return id }
    var explicit: Bool { meta?.explicit == true }

    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        title = (try? c.decode(String.self, forKey: .title)) ?? "Untitled"
        artist = (try? c.decode(String.self, forKey: .artist)) ?? ""
        ext = (try? c.decode(String.self, forKey: .ext)) ?? "mp3"
        dur = (try? c.decode(Double.self, forKey: .dur)) ?? 0
        size = (try? c.decode(Double.self, forKey: .size)) ?? 0
        added = (try? c.decode(Double.self, forKey: .added)) ?? 0
        bpm = try? c.decode(Double.self, forKey: .bpm)
        key = try? c.decode(String.self, forKey: .key)
        status = try? c.decode(String.self, forKey: .status)
        lyrics = try? c.decode(String.self, forKey: .lyrics)
        meta = try? c.decode(Meta.self, forKey: .meta)
        versions = ((try? c.decode([Lossy<Version>].self, forKey: .versions)) ?? []).compactMap(\.value)
        ver = try? c.decode(String.self, forKey: .ver)
        from = try? c.decode(String.self, forKey: .from)
        let myId = id
        instOf = ((try? c.decode([String].self, forKey: .instOf)) ?? []).filter { $0 != myId }
        altOf = (try? c.decode(String.self, forKey: .altOf)).flatMap { $0 == myId ? nil : $0 }
        let links = ((try? c.decode([Lossy<Link>].self, forKey: .links)) ?? []).map(\.value)
        let def = (try? c.decode(Int.self, forKey: .linkDef)) ?? 0
        dawDefault = def
        dawFiles = links.compactMap { $0 }.map { l in
            DawFile(app: l.daw ?? "", name: String((l.path ?? l.file ?? "").split(whereSeparator: { $0 == "/" || $0 == "\\" }).last ?? ""),
                    key: l.file.flatMap { $0.hasPrefix("daw:") ? $0 : nil })
        }
        let picked: Link? = links.indices.contains(def) ? links[def] : (links.first ?? nil)
        if let l = picked, let d = l.daw, !d.isEmpty {
            daw = DAW(id: d, file: String((l.path ?? l.file ?? "").split(whereSeparator: { $0 == "/" || $0 == "\\" }).last ?? ""))
        }
        if let x = try? c.decode(Source.self, forKey: .src), ["soundcloud", "untitled"].contains(x.site), x.url.hasPrefix("https://"), x.url.count <= 500 { src = x }
        features = ((try? c.decode([String].self, forKey: .features)) ?? []).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        featHandle = (try? c.decode([String: String].self, forKey: .featHandle)) ?? [:]
        featPlace = (try? c.decode([String: String].self, forKey: .featPlace)) ?? [:]
        featInTitle = (try? c.decode(Bool.self, forKey: .featInTitle)) == true
    }
    enum K: String, CodingKey { case id, title, artist, ext, dur, size, added, bpm, key, status, lyrics, meta, versions, ver, from, instOf, altOf, links, linkDef, src, features, featHandle, featPlace, featInTitle }
}

/// A digital album the person owns (GET /v1/tokens).
struct Owned: Decodable, Identifiable, Hashable {
    var id: String
    var release: String
    var title: String
    var artist: String
    var files: [String]
    var titles: [String: String]
    /// "removed": taken off the Library (Settings, Removed albums); "hidden": kept but tucked away. As on the web app.
    var hold: String?

    var songs: [String] { files.filter { !Owned.isImage($0) } }
    func songTitle(_ f: String) -> String {
        if let t = titles[f], !t.isEmpty { return t }
        var s = (f as NSString).deletingPathExtension
        if let r = s.range(of: #"^\s*\d+\s*[-._)]?\s*"#, options: .regularExpression) { s.removeSubrange(r) }
        return s.isEmpty ? f : s
    }
    static func isImage(_ f: String) -> Bool { f.range(of: #"\.(jpe?g|png|gif|webp|avif)$"#, options: [.regularExpression, .caseInsensitive]) != nil }

    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        release = (try? c.decode(String.self, forKey: .release)) ?? ""
        title = (try? c.decode(String.self, forKey: .title)) ?? "Album"
        artist = (try? c.decode(String.self, forKey: .artist)) ?? ""
        files = (try? c.decode([String].self, forKey: .files)) ?? []
        titles = (try? c.decode([String: String].self, forKey: .titles)) ?? [:]
        hold = try? c.decode(String.self, forKey: .hold)
    }
    enum K: String, CodingKey { case id, release, title, artist, files, titles, hold }
}

/// Decodes an element, or nil when it is malformed (one bad entry never empties the whole list).
struct Lossy<T: Decodable>: Decodable {
    var value: T?
    init(from d: Decoder) throws { value = try? T(from: d) }
}


/// 3D cases (owner, Dec 6): only the real case shows, the one its author or the user made and saved: the desktop's
/// CD Creator uploads each project's case to the cloud as a 3D model (cd3d:<id>, its vinyl cd3dv:<id>), and a Store
/// release carries its author's (/v1/store/<id>/cd/model). The case the app would lay out by itself from the cover never
/// shows: with no saved model, the flat cover. (CaseModel checks the cloud; a project's own 3D/Flat choice applies on top.)
extension Col {
    var shows3D: Bool { !isQuickAlbum }
}
