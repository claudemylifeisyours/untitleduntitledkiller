import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

/// Import Album (+ menu, owner): the quick way to get an album into your Library without making a project. Drop the
/// album's songs in from Files, add a cover, check the order and names, then Finalize album. It becomes a quick album:
/// flat cover only (no 3D case), and to change it any way you like, Convert to project from its ⋯ menu.
/// Albums you own in the iPhone's music library come in from here too.
struct ImportAlbumSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss

    struct Song: Identifiable { let id = UUID(); var file: URL; var title: String; var dur: Double }
    @State private var name = ""
    @State private var artist = ""
    @State private var songs: [Song] = []
    @State private var cover: UIImage?
    @State private var photo: PhotosPickerItem?
    @State private var picking = false
    @State private var pickingCoverFile = false
    @State private var itunes = false
    /// Albums came in from the iTunes library: Import Album closes with it. Cancelling the picker keeps this sheet open.
    @State private var itunesImported = false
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
                    TextField("Album title", text: $name)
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
                    Button { picking = true } label: { Label(songs.isEmpty ? "Add the songs from Files" : "Add more songs", systemImage: "plus") }
                } header: { Text(songs.isEmpty ? "Songs" : "Songs · drag to reorder") }
                .listRowBackground(t.panel2)
                Section {
                    Button { itunes = true } label: { HStack { Label("Albums from your iTunes library", systemImage: "music.note.list"); Spacer(); AppleMusicBadge(size: 18) } }
                } footer: { Text("Quick albums have a flat cover. To edit one any way you like, choose Convert to project in its ⋯ menu.") }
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
            .fileImporter(isPresented: $picking, allowedContentTypes: [.audio], allowsMultipleSelection: true) { r in if case .success(let us) = r { add(us) } }
            .fileImporter(isPresented: $pickingCoverFile, allowedContentTypes: [.image]) { r in
                if case .success(let u) = r, let f = try? ImportedFile.copy(u), let d = try? Data(contentsOf: f) { cover = UIImage(data: d) } }
            .onChange(of: photo) { _, p in Task { if let d = try? await p?.loadTransferable(type: Data.self) { cover = UIImage(data: d) } } }
            .sheet(isPresented: $itunes, onDismiss: { if itunesImported { dismiss() } }) {
                ITunesImportView(done: { itunesImported = true }).compassSheet()
            }
        }
        .interactiveDismissDisabled(busy != nil)
    }

    private var ready: Bool { !songs.isEmpty && !name.trimmingCharacters(in: .whitespaces).isEmpty && busy == nil }

    /// Reads the files in: titles from the file's tags (else its name), track order by the tag's number (else as picked).
    private func add(_ us: [URL]) {
        Task {
            busy = "Reading the files…"; defer { busy = nil }
            var new: [(Song, Int)] = []
            for u in us {
                do {
                    let f = try ImportedFile.copy(u), a = AVURLAsset(url: f)
                    let dur = (try? await a.load(.duration).seconds) ?? 0
                    let md = (try? await a.load(.commonMetadata)) ?? []
                    func tag(_ k: AVMetadataKey) async -> String? {
                        guard let i = AVMetadataItem.metadataItems(from: md, withKey: k, keySpace: .common).first else { return nil }
                        return (try? await i.load(.stringValue)) ?? nil
                    }
                    let title = await tag(.commonKeyTitle) ?? u.deletingPathExtension().lastPathComponent
                    if name.isEmpty, let al = await tag(.commonKeyAlbumName) { name = al }
                    if artist.isEmpty, let ar = await tag(.commonKeyArtist) { artist = ar }
                    if cover == nil, let i = AVMetadataItem.metadataItems(from: md, filteredByIdentifier: .commonIdentifierArtwork).first, let d = try? await i.load(.dataValue) { cover = UIImage(data: d) }
                    let n = Int(u.lastPathComponent.prefix { $0.isNumber }) ?? Int.max
                    new.append((Song(file: f, title: title, dur: dur), n))
                } catch { self.error = FeedAPI.message(error, fallback: "A song could not be read. Please choose it again.") }
            }
            songs += new.sorted { $0.1 < $1.1 }.map(\.0)
        }
    }

    private func finalize() {
        let title = name.trimmingCharacters(in: .whitespaces), by = artist.trimmingCharacters(in: .whitespaces)
        Task {
            error = nil
            do {
                busy = "Making the album…"
                let colId = try await lib.newProject(name: title, artists: by.isEmpty ? [] : [by], localAlbum: true)
                if let c = cover, let jpg = c.jpegData(compressionQuality: 0.9) {
                    busy = lib.guest ? "Saving the cover…" : "Uploading the cover…"
                    let coverId = Edits.newId(), f = FileManager.default.temporaryDirectory.appendingPathComponent(coverId + ".jpg")
                    try jpg.write(to: f)
                    try await API.upload(key: "art:" + coverId, file: f, type: "image/jpeg")
                    await lib.apply(["op": "setCover", "colId": colId, "coverId": coverId])
                }
                for (i, s) in songs.enumerated() {
                    busy = (lib.guest ? "Saving " : "Uploading ") + "\(i + 1) of \(songs.count): \(s.title)"
                    _ = try await lib.addSong(file: s.file, title: s.title, artist: by, dur: s.dur, to: colId, reload: i == songs.count - 1)
                }
                busy = nil; dismiss()
            } catch { busy = nil; self.error = FeedAPI.message(error, fallback: "The album could not be finished. Please try again."); await lib.load() }
        }
    }
}
