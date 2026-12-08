import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers


/// A quick album's reading and making, shared by Import Album and Add music (owner, Dec 8: simpler).
enum QuickAlbum {
    struct Song: Identifiable { let id = UUID(); var file: URL; var title: String; var dur: Double }
    /// What a file's tags say (nil where a tag is missing or empty), and its length.
    struct Tags { var title: String?; var album: String?; var artist: String?; var art: UIImage?; var dur: Double }
    /// What a Finalize has done so far: the album it made, its cover, and the songs already in it. A second try after a
    /// failure picks up from here instead of making a second album.
    final class Made { var colId: String?; var coverDone = false; var added: Set<UUID> = [] }

    static func tags(_ f: URL) async -> Tags {
        let a = AVURLAsset(url: f)
        let d: Double = (try? await a.load(.duration).seconds) ?? 0
        let md: [AVMetadataItem] = (try? await a.load(.commonMetadata)) ?? []
        var out = Tags(title: nil, album: nil, artist: nil, art: nil, dur: d.isFinite ? d : 0)
        out.title = await text(md, .commonKeyTitle)
        out.album = await text(md, .commonKeyAlbumName)
        out.artist = await text(md, .commonKeyArtist)
        if let i = AVMetadataItem.metadataItems(from: md, filteredByIdentifier: .commonIdentifierArtwork).first, let data = try? await i.load(.dataValue) { out.art = UIImage(data: data) }
        return out
    }
    private static func text(_ md: [AVMetadataItem], _ k: AVMetadataKey) async -> String? {
        guard let i = AVMetadataItem.metadataItems(from: md, withKey: k, keySpace: .common).first else { return nil }
        let s: String? = (try? await i.load(.stringValue)) ?? nil
        let v: String = (s ?? "").trimmingCharacters(in: .whitespaces)
        return v.isEmpty ? nil : v
    }
    /// Track order: the number the file name starts with (else after the numbered ones).
    static func order(_ u: URL) -> Int { Int(u.lastPathComponent.prefix { $0.isNumber }) ?? Int.max }

    /// Makes the quick album (or reuses the one `made` holds), sets its cover and adds the songs not in it yet.
    /// Returns the album's id.
    @MainActor static func make(name: String, artist: String, cover: UIImage?, songs: [Song], made: Made, lib: Library, progress: @escaping (String) -> Void) async throws -> String {
        let colId: String
        if let id = made.colId { colId = id }
        else {
            progress("Making the album…")
            colId = try await lib.newProject(name: name, artists: artist.isEmpty ? [] : [artist], localAlbum: true)
            made.colId = colId
        }
        if !made.coverDone, let c = cover, let jpg = c.jpegData(compressionQuality: 0.9) {
            progress(lib.guest ? "Saving the cover…" : "Uploading the cover…")
            let coverId = Edits.newId()
            let f = FileManager.default.temporaryDirectory.appendingPathComponent(coverId + ".jpg")
            try jpg.write(to: f)
            try await API.upload(key: "art:" + coverId, file: f, type: "image/jpeg")
            await lib.apply(["op": "setCover", "colId": colId, "coverId": coverId])
            try? FileManager.default.removeItem(at: f)
            made.coverDone = true
        }
        let left: [Song] = songs.filter { !made.added.contains($0.id) }
        for (i, s) in left.enumerated() {
            progress((lib.guest ? "Saving " : "Uploading ") + "\(i + 1) of \(left.count): \(s.title)")
            _ = try await lib.addSong(file: s.file, title: s.title, artist: artist, dur: s.dur, to: colId, reload: false)
            made.added.insert(s.id)
        }
        await lib.load()
        return colId
    }
}
