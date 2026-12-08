import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

/// Import Album: the quick way to get an album into your Library without making a project. Files opens at once; the
/// title, artist and cover come from the songs' tags (else "Untitled album"), and Finalize album works as soon as there
/// are songs (owner, Dec 8: simpler). It becomes a quick album: flat cover only (no 3D case), and to change it any way
/// you like, Convert to project from its ⋯ menu. Add music (the + menu) makes the same albums through QuickAlbum.
struct ImportAlbumSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var artist = ""
    @State private var songs: [QuickAlbum.Song] = []
    @State private var cover: UIImage?
    @State private var photo: PhotosPickerItem?
    @State private var picking = true
    /// Files handed something back; a cancelled first pick closes the sheet (owner, Dec 8: simpler)
    @State private var picked = false
    @State private var pickingCoverFile = false
    /// The album a Finalize that failed part way already made: pressing it again fills that one, never a second album.
    @State private var made = QuickAlbum.Made()
    @State private var busy: String?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 14) {
                        Group { if let c = cover { Image(uiImage: c).resizable().scaledToFill() } else { ZStack { t.panel2; Image(systemName: "photo").font(.system(size: 28)).foregroundStyle(t.ink3) } } }
                            .frame(width: 96, height: 96).clipShape(RoundedRectangle(cornerRadius: 8))
                        VStack(alignment: .leading, spacing: 8) {
                            PhotosPicker(selection: $photo, matching: .images) { Label(cover == nil ? "Add a cover" : "Change cover", systemImage: "photo.on.rectangle") }
                            Button { pickingCoverFile = true } label: { Label("From Files", systemImage: "folder") }
                        }
                    }
                    TextField("Untitled album", text: $name)
                    TextField("Artist", text: $artist)
                }
                .listRowBackground(t.panel2)
                Section {
                    ForEach($songs) { $s in
                        HStack {
                            Text(String((songs.firstIndex { $0.id == s.id } ?? 0) + 1)).font(.compass(15, .bold).monospacedDigit()).foregroundStyle(t.ink3).frame(width: 26, alignment: .leading)
                            TextField("Title", text: $s.title)
                            Text(clock(s.dur)).font(.compass(14).monospacedDigit()).foregroundStyle(t.ink3)
                        }
                    }
                    .onMove { songs.move(fromOffsets: $0, toOffset: $1) }
                    .onDelete { songs.remove(atOffsets: $0) }
                    Button { picked = true; picking = true } label: { Label(songs.isEmpty ? "Add the songs from Files" : "Add more songs", systemImage: "plus") }
                } header: { Text(songs.isEmpty ? "Songs" : "Songs · drag to reorder") } footer: { Text("Quick albums have a flat cover. To edit one any way you like, choose Convert to project in its ⋯ menu.") }
                .listRowBackground(t.panel2)
                if let b = busy { HStack { ProgressView(); Text(b).lineLimit(2) }.listRowBackground(t.panel2) }
                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .environment(\.editMode, .constant(songs.count > 1 ? .active : .inactive))
            .navigationTitle("Import Album").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy != nil) } }
            .safeAreaInset(edge: .bottom) {
                Button(action: finalize) { Text("Finalize album").font(.compass(18, .heavy)).frame(maxWidth: .infinity, minHeight: 52) }
                    .buttonStyle(.silver).padding(.horizontal, 20).padding(.bottom, 8)
                    .disabled(!ready).opacity(ready ? 1 : 0.5)
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.audio], allowsMultipleSelection: true) { r in
                if case .success(let us) = r { picked = true; add(us) }
            }
            .onChange(of: picking) { _, open in
                // Files closed with nothing chosen and nothing here yet: close the sheet too
                guard !open else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(400))
                    if !picked && songs.isEmpty && busy == nil { dismiss() }
                }
            }
            .fileImporter(isPresented: $pickingCoverFile, allowedContentTypes: [.image]) { r in
                if case .success(let u) = r, let f = try? ImportedFile.copy(u), let d = try? Data(contentsOf: f) { cover = UIImage(data: d) } }
            .onChange(of: photo) { _, p in Task { if let d = try? await p?.loadTransferable(type: Data.self) { cover = UIImage(data: d) } } }
        }
        .interactiveDismissDisabled(busy != nil)
    }

    private var ready: Bool { !songs.isEmpty && busy == nil }

    /// Reads the files in: titles from the file's tags (else its name), the album's title, artist and cover from the tags
    /// when present, track order by the file name's number (else as picked).
    private func add(_ us: [URL]) {
        Task {
            busy = "Reading the files…"; defer { busy = nil }
            var new: [(QuickAlbum.Song, Int)] = []
            for u in us {
                do {
                    let f = try ImportedFile.copy(u)
                    let tags = await QuickAlbum.tags(f)
                    if name.isEmpty, let al = tags.album { name = al }
                    if artist.isEmpty, let ar = tags.artist { artist = ar }
                    if cover == nil, let art = tags.art { cover = art }
                    let song = QuickAlbum.Song(file: f, title: tags.title ?? u.deletingPathExtension().lastPathComponent, dur: tags.dur)
                    new.append((song, QuickAlbum.order(u)))
                } catch { self.error = FeedAPI.message(error, fallback: "A song could not be read. Please choose it again.") }
            }
            songs += new.sorted { $0.1 < $1.1 }.map(\.0)
        }
    }

    private func finalize() {
        let n = name.trimmingCharacters(in: .whitespaces), by = artist.trimmingCharacters(in: .whitespaces)
        let title = n.isEmpty ? "Untitled album" : n
        let list = songs, pic = cover, m = made
        Task {
            error = nil
            do {
                _ = try await QuickAlbum.make(name: title, artist: by, cover: pic, songs: list, made: m, lib: lib) { s in busy = s }
                busy = nil; dismiss()
            } catch { busy = nil; self.error = FeedAPI.message(error, fallback: "The album could not be finished. Please try again."); await lib.load() }
        }
    }
}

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
