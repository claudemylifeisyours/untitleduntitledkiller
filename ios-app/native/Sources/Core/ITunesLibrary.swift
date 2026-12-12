import Foundation
import MediaPlayer
import AVFoundation
import UIKit

/// Albums you own in the iPhone's music library (owner: bring owned iTunes albums in; they wear a red Apple Music badge
/// where a verified album has its seal).
///
/// What counts as owned: songs downloaded to this iPhone with an unprotected file, which is what iTunes Store purchases
/// are (DRM-free since 2009) and what you synced from your computer. Apple Music subscription songs are locked to
/// Apple's player (no file is handed out), and songs bought but not downloaded have no file yet: those can't come in,
/// and the import says how many it skipped.
///
/// Each album becomes a local album (mine: true) in your Compass library: the audio is copied out of the music library
/// as AAC (.m4a, no re-encode where it can pass through) and kept on this iPhone only. It is never uploaded, shared,
/// exported or edited (owner, Dec 10: "piracy and policy"); the account only holds the album's names and cover.
@MainActor enum ITunesLibrary {
    struct Album: Identifiable, Hashable {
        var id: UInt64          // the music library's persistent id for the album
        var title: String
        var artist: String
        var songs: [MPMediaItem]   // the ones that can come in, in disc and track order
        var skipped: Int           // songs on the album that can't (Apple Music, not downloaded)
        var art: UIImage?
    }

    /// Asks for access to the music library (Settings › Privacy › Media & Apple Music).
    static func allow() async -> Bool {
        if MPMediaLibrary.authorizationStatus() == .authorized { return true }
        return await withCheckedContinuation { c in MPMediaLibrary.requestAuthorization { c.resume(returning: $0 == .authorized) } }
    }

    static func ownable(_ i: MPMediaItem) -> Bool { i.assetURL != nil && !i.hasProtectedAsset && !i.isCloudItem }

    /// The albums on this iPhone with at least one song you own.
    static func albums() -> [Album] {
        let q = MPMediaQuery.albums()
        q.addFilterPredicate(MPMediaPropertyPredicate(value: MPMediaType.music.rawValue, forProperty: MPMediaItemPropertyMediaType, comparisonType: .contains))
        return (q.collections ?? []).compactMap { c in
            let all = c.items.sorted { ($0.discNumber, $0.albumTrackNumber) < ($1.discNumber, $1.albumTrackNumber) }
            let ok = all.filter(ownable)
            guard let r = c.representativeItem, !ok.isEmpty else { return nil }
            return Album(id: r.albumPersistentID, title: r.albumTitle ?? "Untitled album", artist: r.albumArtist ?? r.artist ?? "",
                         songs: ok, skipped: all.count - ok.count, art: r.artwork?.image(at: CGSize(width: 1200, height: 1200)))
        }.sorted { $0.title.localizedCaseInsensitiveCompare($1.title) == .orderedAscending }
    }

    /// Brings one album in as a local album. Returns the new album's id.
    static func importAlbum(_ a: Album, lib: Library, listed: @escaping @MainActor (String) async -> Void) async throws -> String {
        // kept on this iPhone only, never on the account (owner, Dec 12); a guest's whole library is on the phone already
        let artists = a.artist.isEmpty ? [] : [a.artist]
        let colId: String
        if lib.guest { colId = try await lib.newProject(name: a.title, artists: artists, localAlbum: true) }
        else { colId = lib.newDeviceAlbum(name: a.title, artists: artists) }
        ITunesMarks.mark(colId, album: a.id)
        if let img = a.art, let jpg = img.jpegData(compressionQuality: 0.9) {
            let coverId = Edits.newId(), f = FileManager.default.temporaryDirectory.appendingPathComponent(coverId + ".jpg")
            try jpg.write(to: f)
            try LocalFiles.put(key: "art:" + coverId, file: f) // the cover stays on the phone too
            await lib.apply(["op": "setCover", "colId": colId, "coverId": coverId])
            try? FileManager.default.removeItem(at: f)
        }
        // every song's place and details first, so the page shows the whole album at once (owner, Dec 12); each is
        // dimmed until its audio is copied in below
        let up = await Uploads.shared
        let ids: [String] = a.songs.map { _ in Edits.newId() }
        await MainActor.run { for id in ids { up.arriving[id] = 0 }; up.arrivingAlbums[colId] = 0 }
        for (n, s) in a.songs.enumerated() {
            let track: [String: Any] = ["id": ids[n], "title": s.title ?? "Untitled", "artist": s.artist ?? a.artist, "ext": "m4a", "dur": s.playbackDuration, "size": 0,
                                        "added": Int(Date().timeIntervalSince1970 * 1000) + n]
            await lib.apply(["op": "addTrack", "track": track, "colId": colId])
        }
        await listed(colId)
        defer { Task { @MainActor in for id in ids { up.arriving[id] = nil }; up.arrivingAlbums[colId] = nil } }
        for (n, s) in a.songs.enumerated() {
            let id = ids[n]
            // the audio stays on this iPhone, kept under the song's key
            let f = try await copyOut(s) { p in Task { @MainActor in up.arriving[id] = p } }
            try LocalFiles.put(key: id, file: f)
            try? FileManager.default.removeItem(at: f)
            await MainActor.run { up.arriving[id] = nil; up.arrivingAlbums[colId] = Double(n + 1) / Double(a.songs.count) }
        }
        return colId
    }

    /// The song's audio as an .m4a file in temp (pass-through when it's already AAC, so no quality is lost).
    static func copyOut(_ s: MPMediaItem, progress: @escaping @Sendable (Double) -> Void = { _ in }) async throws -> URL {
        guard let src = s.assetURL else { throw API.Failure(message: "“\(s.title ?? "This song")” is not on this iPhone.", status: 0) }
        let asset = AVURLAsset(url: src)
        let out = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
        let preset = AVAssetExportSession.exportPresets(compatibleWith: asset).contains(AVAssetExportPresetPassthrough) ? AVAssetExportPresetPassthrough : AVAssetExportPresetAppleM4A
        guard let x = AVAssetExportSession(asset: asset, presetName: preset) else { throw API.Failure(message: "Compass Music Player could not read “\(s.title ?? "this song")”.", status: 0) }
        x.outputURL = out; x.outputFileType = .m4a
        let watch = Task { while !Task.isCancelled { progress(Double(x.progress)); try? await Task.sleep(for: .milliseconds(150)) } }
        await x.export()
        watch.cancel()
        guard x.status == .completed else { throw x.error ?? API.Failure(message: "Compass Music Player could not copy “\(s.title ?? "this song")”.", status: 0) }
        return out
    }
}

/// Which local albums came from the iPhone's music library (for the red badge, and so an album isn't brought in twice).
/// PLACEHOLDER before 1.0: kept on this phone; the server drops unknown project fields, so the account can't carry
/// "from iTunes" yet (asked of Cosmo: a src field on newProject). Other devices show these as plain local albums.
enum ITunesMarks {
    private static let key = "itunes.albums"
    // read once, then kept: every card asks, on every redraw
    private static var cached: [String: String]?
    private static var map: [String: String] {
        if let c = cached { return c }
        let m = (UserDefaults.standard.dictionary(forKey: key) as? [String: String]) ?? [:]; cached = m; return m
    }
    static func mark(_ colId: String, album: UInt64) { var m = map; m[colId] = String(album); cached = m; UserDefaults.standard.set(m, forKey: key) }
    static func isITunes(_ colId: String) -> Bool { map[colId] != nil }
    /// From the iPhone's music library: no sharing, exporting, editing, copying or upload (owner, Dec 10: piracy and policy).
    @MainActor static func locked(track id: String) -> Bool {
        Library.shared.cloud.cols.contains { isITunes($0.id) && ($0.tracks.contains(id) || $0.cuts.contains(id)) }
    }
    /// The iPhone-library album (its project id) a locked song is in.
    @MainActor static func album(track id: String) -> String? {
        Library.shared.cloud.cols.first { isITunes($0.id) && ($0.tracks.contains(id) || $0.cuts.contains(id)) }?.id
    }
    static func colId(forAlbum a: UInt64) -> String? { map.first { $0.value == String(a) }?.key }
}
