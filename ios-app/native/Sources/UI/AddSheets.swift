import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

/// Where a new song goes: a project's tracklist, or just the library.
struct Destination: Equatable {
    var colId: String?
    /// Always the tracklist: the Where choice (Undesignated, Instrumentals) is gone (owner, Dec 8: simpler)
    var place = "tracks"
    /// The project made for this song (colId is `Destination.newProject` while it is chosen): named after the song,
    /// else "Untitled project"; no form (owner, Dec 8: simpler).
    var newSpec = Library.NewProjectSpec()
    static let newProject = "__new__"
}

struct DestinationPicker: View {
    @Binding var dest: Destination
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var choosing = false
    private var none: String { lib.guest ? Library.importedName : "Library only" }
    private var chosen: String {
        switch dest.colId { case nil: none; case .some(Destination.newProject): "New project, named after the song"; case let id?: lib.col(id)?.name ?? none }
    }
    var body: some View {
        Section("Add it to") {
            // the projects as the Library shows them, as Move to does (owner, Dec 8: "do the same for imported tracks")
            Button { choosing = true } label: {
                HStack {
                    Text("Project").foregroundStyle(t.ink)
                    Spacer()
                    Text(chosen).foregroundStyle(t.ink3).lineLimit(1)
                    Image(systemName: "chevron.right").font(.system(size: 13, weight: .bold)).foregroundStyle(t.ink3)
                }
            }
            .sheet(isPresented: $choosing) {
                // without an account a song needs a place to show: Library only puts it in the Imported songs album
                ProjectPicker(title: "Add it to", exclude: nil, top: [(sym: "music.note.list", title: none, run: { dest.colId = nil })],
                              onNew: { dest.colId = Destination.newProject }) { dest.colId = $0.id } // New: made from this song, no form (owner, Dec 8)
                    .environmentObject(lib)
            }
        }
        .listRowBackground(t.panel2)
    }
}

// MARK: - Folder

/// A Library folder that holds projects (the desktop's folders: newFolder, then move projects into it). The + key's
/// Folder makes "New folder" at once and opens it; rename it and drop projects on it later (owner, Dec 8: simpler).
enum NewFolder {
    /// Makes an empty project folder named "New folder". Returns its id.
    @MainActor static func make(lib: Library) async throws -> String {
        let id = Edits.newId()
        let h = Int.random(in: 0..<360)
        let col: [String: Any] = ["id": id, "name": "New folder", "h1": h, "h2": (h + 70) % 360, "created": Int(Date().timeIntervalSince1970 * 1000), "fold": "project"]
        try await Edits.send([["op": "newFolder", "col": col]])
        await lib.load()
        return id
    }
}

// MARK: - Import

/// Add music (the + menu: Import Audio and Import Album in one; owner, Dec 8: simpler). Files opens at once and every
/// picked file comes in straight away (a video as its sound). Files that share an album tag become a quick album, as
/// Import Album makes them (QuickAlbum); the rest are songs named after their files, in the Library (without an
/// account, in Imported songs). Then a short result, with Move to… for the songs, or Done.
struct ImportSheet: View {
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var mode: AppMode
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    private struct Got { var name: String; var file: URL; var tags: QuickAlbum.Tags; var order: Int }
    @State private var picking = true
    /// Files handed something back; a pick cancelled with nothing added closes the sheet
    @State private var picked = false
    @State private var busy: String?
    @State private var error: String?
    /// What came in: the songs (track ids), the album they went in without an account, the albums made, what failed
    @State private var added: [String] = []
    @State private var firstTitle = ""
    @State private var from: String?
    @State private var albums: [String] = []
    @State private var failed: [String] = []
    @State private var finished = false
    @State private var moving = false
    @State private var movedTo: String?

    var body: some View {
        NavigationStack {
            Form {
                if finished {
                    Section {
                        ForEach(summary.indices, id: \.self) { i in Text(summary[i]).font(.compass(17, .bold)).foregroundStyle(t.ink) }
                        ForEach(failed.indices, id: \.self) { i in Text(failed[i]).font(.compass(15)).foregroundStyle(t.danger) }
                    }.listRowBackground(t.panel2)
                    if !added.isEmpty && movedTo == nil && mode.projects {
                        Section {
                            Button { moving = true } label: { Label("Move to…", systemImage: "arrow.right.square") }.disabled(busy != nil)
                        } footer: { Text(added.count == 1 ? "Put the song in a project." : "Put the songs in a project.") }
                        .listRowBackground(t.panel2)
                    }
                } else if busy == nil {
                    Button("Choose files") { picked = true; picking = true }.listRowBackground(t.panel2)
                }
                if let b = busy { HStack { ProgressView(); Text(b).lineLimit(2) }.listRowBackground(t.panel2) }
                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Add music").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { if !finished { Button("Cancel") { dismiss() }.disabled(busy != nil) } }
            }
            .safeAreaInset(edge: .bottom) {
                if finished {
                    Button { dismiss() } label: { Text("Done").font(.compass(18, .heavy)).frame(maxWidth: .infinity, minHeight: 52) }
                        .buttonStyle(.silver).padding(.horizontal, 20).padding(.bottom, 8)
                        .disabled(busy != nil)
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.audio, .movie], allowsMultipleSelection: true) { r in
                if case .success(let us) = r, !us.isEmpty { picked = true; addAll(us) }
            }
            .onChange(of: picking) { _, open in
                // Files closed with nothing chosen: close the sheet too (owner, Dec 8: simpler)
                guard !open else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(400))
                    if !picked && !finished && busy == nil { dismiss() }
                }
            }
            .sheet(isPresented: $moving) {
                ProjectPicker(title: added.count == 1 ? "Move the song to" : "Move the songs to", exclude: nil, onNew: { moveToNew() }) { c in move(to: c.id, name: c.name) }
                    .compassSheet()
            }
        }
        .interactiveDismissDisabled(busy != nil)
    }

    private var summary: [String] {
        var L: [String] = albums.map { "Added the album " + $0 + "." }
        if let m = movedTo {
            L.append((added.count == 1 ? "The song is in " : "The songs are in ") + m + ".")
        } else if !added.isEmpty {
            let place: String = lib.guest ? Library.importedName : "your Library"
            L.append((added.count == 1 ? "Added 1 song to " : "Added \(added.count) songs to ") + place + ".")
        }
        if L.isEmpty && failed.isEmpty { L.append("Nothing was added.") }
        return L
    }

    /// Reads every file, makes the albums (files sharing an album tag), then adds the rest as songs.
    private func addAll(_ urls: [URL]) {
        Task {
            self.error = nil
            var got: [Got] = []
            for (i, u) in urls.enumerated() {
                busy = urls.count > 1 ? "Reading \(i + 1) of \(urls.count)…" : "Reading the file…"
                let name = u.deletingPathExtension().lastPathComponent
                do {
                    var f = try ImportedFile.copy(u)
                    let tags = await QuickAlbum.tags(f)
                    if UTType(filenameExtension: f.pathExtension)?.conforms(to: .movie) == true {
                        busy = "Taking the audio out of the video…"
                        f = try await AudioOnly.extract(f)
                    }
                    got.append(Got(name: name, file: f, tags: tags, order: QuickAlbum.order(u)))
                } catch let e as API.Failure where e.status == 0 {
                    failed.append(name + ": " + e.message) // AudioOnly's own messages are written for this place
                } catch {
                    failed.append(name + ": " + FeedAPI.message(error, fallback: "The file could not be read."))
                }
            }

            // albums: two or more files with the same album tag
            var keys: [String] = []
            var groups: [String: [Int]] = [:]
            for (i, g) in got.enumerated() {
                guard let al = g.tags.album else { continue }
                let k = al.lowercased()
                if groups[k] == nil { keys.append(k) }
                groups[k, default: []].append(i)
            }
            var inAlbum = Set<Int>()
            for k in keys {
                guard let idx = groups[k], idx.count > 1 else { continue }
                let members: [Got] = idx.map { got[$0] }.sorted { $0.order < $1.order }
                let title: String = members.first?.tags.album ?? "Untitled album"
                let by: String = members.compactMap { $0.tags.artist }.first ?? ""
                let art: UIImage? = members.compactMap { $0.tags.art }.first
                let songs: [QuickAlbum.Song] = members.map { QuickAlbum.Song(file: $0.file, title: $0.tags.title ?? $0.name, dur: $0.tags.dur) }
                for i in idx { inAlbum.insert(i) }
                do {
                    _ = try await QuickAlbum.make(name: title, artist: by, cover: art, songs: songs, made: QuickAlbum.Made(), lib: lib) { s in busy = s }
                    albums.append(title)
                } catch { failed.append(title + ": " + FeedAPI.message(error, fallback: "The album could not be finished. Please try again.")) }
            }

            // the rest: songs named after their files, artist empty
            let loose: [Got] = got.indices.filter { !inAlbum.contains($0) }.map { got[$0] }
            if !loose.isEmpty {
                var to: String? = nil
                var ok = true
                if lib.guest {
                    do { to = try await lib.importedAlbum(); from = to }
                    catch { ok = false; failed.append(FeedAPI.message(error, fallback: "The songs could not be added. Please try again.")) }
                }
                if ok {
                    for (n, g) in loose.enumerated() {
                        busy = (lib.guest ? "Saving " : "Uploading ") + (loose.count > 1 ? "\(n + 1) of \(loose.count): " : "") + g.name
                        do {
                            let id = try await lib.addSong(file: g.file, title: g.name, artist: "", dur: g.tags.dur, to: to, place: "tracks", reload: false)
                            if added.isEmpty { firstTitle = g.name }
                            added.append(id)
                        } catch { failed.append(g.name + ": " + FeedAPI.message(error, fallback: "The song could not be added. Please try again.")) }
                    }
                }
                await lib.load()
            }
            busy = nil; finished = true
        }
    }

    /// Move to…: the added songs into a project (out of Imported songs without an account).
    private func move(to colId: String, name: String) {
        let ids: [String] = added
        let old: String? = from
        Task {
            busy = "Moving…"
            var ops: [[String: Any]] = []
            for id in ids {
                guard let tr = lib.track(id) else { continue }
                ops.append(["op": "addTrack", "colId": colId, "track": trackPayload(tr)])
                if let o = old { ops.append(["op": "removeTrack", "colId": o, "trackId": id]) }
            }
            if !ops.isEmpty { await lib.apply(ops) }
            await lib.load()
            busy = nil; movedTo = name
        }
    }
    /// Create new project: made at once, named after the first song (else "Untitled project"), no form (owner, Dec 8).
    private func moveToNew() {
        let name: String = firstTitle.isEmpty ? "Untitled project" : firstTitle
        Task {
            busy = "Making the project…"
            do {
                let id = try await lib.newProject(name: name)
                busy = nil
                move(to: id, name: name)
            } catch { busy = nil; self.error = FeedAPI.message(error, fallback: "The project could not be made. Please try again.") }
        }
    }
}

/// The audio track of a video, as AAC in an .m4a.
enum AudioOnly {
    static func extract(_ video: URL) async throws -> URL {
        let out = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
        guard let ex = AVAssetExportSession(asset: AVURLAsset(url: video), presetName: AVAssetExportPresetAppleM4A) else { throw API.Failure(message: "This video has no audio that Compass Music Player can read.", status: 0) }
        ex.outputURL = out; ex.outputFileType = .m4a
        await ex.export()
        if ex.status != .completed { throw ex.error ?? API.Failure(message: "The audio could not be taken out of this video.", status: 0) }
        return out
    }
}

// MARK: - Record

/// Record, inside a project (owner: not in the + menu). The microphone straight into a song: big round record key, the
/// time, a live level; stop, listen back, name it, save. It always goes to the project's Demos folder: its Undesignated
/// drawer with the status Demo (the desktop's Demos area is exactly that), which appears in the project once it has a
/// song. AAC 256 kbps, 48 kHz.
struct RecordSheet: View {
    var project: Col
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @StateObject private var rec = Recorder()
    @State private var title = ""
    @State private var busy: String?
    @State private var error: String?
    @State private var importing = false
    /// Cancel with a take: "Discard this recording?" once before it is thrown away (owner, Dec 8)
    @State private var askDiscard = false
    var body: some View {
        NavigationStack {
            VStack(spacing: 22) {
                // playing back: where it is, of how long (a tester: "it doesn't show a playback")
                Text(rec.playingBack ? clock(rec.playTime) + " / " + clock(rec.time) : clock(rec.time))
                    .font(.compass(rec.playingBack ? 40 : 54, .bold).monospacedDigit()).foregroundStyle(t.ink)
                LevelBars(levels: rec.levels, progress: rec.recording ? nil : (rec.time > 0 ? rec.playTime / rec.time : 0)).frame(height: 70).padding(.horizontal, 20)
                HStack(spacing: 30) {
                    if rec.file != nil && !rec.recording {
                        Button { rec.togglePlayback() } label: { PlayPauseIcon(playing: rec.playingBack, font: .system(size: 22)) }.buttonStyle(.key(58))
                    }
                    Button { rec.recording ? rec.stop() : rec.start() } label: {
                        ZStack {
                            Circle().stroke(t.ink, lineWidth: 4).frame(width: 84, height: 84)
                            RoundedRectangle(cornerRadius: rec.recording ? 8 : 34).fill(t.danger).frame(width: rec.recording ? 34 : 68, height: rec.recording ? 34 : 68)
                        }.animation(.spring(duration: 0.25), value: rec.recording)
                    }.buttonStyle(.plain)
                    if rec.file != nil && !rec.recording {
                        Button { rec.discard() } label: { Image(systemName: "trash").font(.system(size: 20)) }.buttonStyle(.key(58))
                    }
                }
                // memos from Voice Memos (Share › Save to Files) or anywhere in Files go to Demos too (owner, Dec 7)
                if rec.file == nil && !rec.recording && busy == nil {
                    Button { importing = true } label: { Label("Add voice memos…", systemImage: "waveform.badge.plus").font(.compass(16, .bold)) }
                        .buttonStyle(.key).padding(.top, 4)
                }
                if rec.file != nil && !rec.recording {
                    Form { Section { TextField("Title", text: $title) } footer: { Text("Saved in Demos in " + project.name + ".").foregroundStyle(t.ink3) }.listRowBackground(t.panel2) }
                        .scrollContentBackground(.hidden).frame(minHeight: 150)
                } else { Spacer() }
                if let b = busy { HStack { ProgressView(); Text(b).foregroundStyle(t.ink2) } }
                if let e = error ?? rec.error { Text(e).foregroundStyle(t.danger).font(.compass(15)) }
            }
            .padding(.top, 30)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(t.panel.ignoresSafeArea())
            .navigationTitle("Record · " + project.name).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { if rec.file != nil && busy == nil { askDiscard = true } else { rec.discard(); dismiss() } } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.bold().disabled(rec.file == nil || rec.recording || busy != nil) }
            }
            .confirmationDialog("Discard this recording?", isPresented: $askDiscard, titleVisibility: .visible) {
                Button("Discard", role: .destructive) { rec.discard(); dismiss() }
                Button("Keep the recording", role: .cancel) {}
            }
            .onAppear { title = "Demo " + Date().formatted(date: .abbreviated, time: .shortened) }
        }
        .interactiveDismissDisabled(rec.recording || rec.file != nil) // a swipe down would throw a take away without asking
        .fileImporter(isPresented: $importing, allowedContentTypes: [.audio], allowsMultipleSelection: true) { r in
            if case .success(let urls) = r { addMemos(urls) }
        }
    }
    /// Each memo into the project's Demos (its Undesignated, marked Demo), named after its file.
    private func addMemos(_ urls: [URL]) {
        Task {
            for (i, u) in urls.enumerated() {
                busy = urls.count > 1 ? "Adding \(i + 1) of \(urls.count)…" : "Adding the voice memo…"
                let open = u.startAccessingSecurityScopedResource()
                defer { if open { u.stopAccessingSecurityScopedResource() } }
                let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + (u.pathExtension.isEmpty ? "m4a" : u.pathExtension))
                do {
                    try FileManager.default.copyItem(at: u, to: tmp)
                    let dur = (try? await AVURLAsset(url: tmp).load(.duration).seconds) ?? 0
                    let id = try await lib.addSong(file: tmp, title: u.deletingPathExtension().lastPathComponent, artist: project.artists.first ?? "", dur: dur.isFinite ? dur : 0, to: project.id, place: "cuts")
                    await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "demo"]])
                } catch { self.error = FeedAPI.message(error, fallback: "A voice memo could not be added. Please try again."); busy = nil; return }
            }
            busy = nil; dismiss()
        }
    }
    private func save() {
        guard let f = rec.file else { return }
        Task {
            busy = lib.guest ? "Saving…" : "Uploading…"
            do {
                let id = try await lib.addSong(file: f, title: title.isEmpty ? "Demo" : title, artist: project.artists.first ?? "", dur: rec.time, to: project.id, place: "cuts")
                await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "demo"]])
                dismiss()
            }
            catch { self.error = FeedAPI.message(error, fallback: "The recording could not be saved. Please try again."); busy = nil }
        }
    }
}

struct LevelBars: View {
    var levels: [Float]
    /// Recorded (not live): the whole take fits the width, and the part played so far is lit (0…1).
    var progress: Double? = nil
    @Environment(\.theme) private var t
    var body: some View {
        Canvas { ctx, size in
            let n = max(1, Int(size.width / 5))
            var L = Array(levels.suffix(n))
            if progress != nil, levels.count > n { // the whole take, each bar the loudest of its stretch
                let k = Double(levels.count) / Double(n)
                L = (0..<n).map { (i: Int) -> Float in
                    let lo: Int = Int(Double(i) * k)
                    let hi: Int = min(levels.count, max(lo + 1, Int(Double(i + 1) * k)))
                    return levels[lo..<hi].max() ?? 0
                }
            }
            for (i, v) in L.enumerated() {
                let h: CGFloat = max(3, CGFloat(v) * size.height)
                let x: CGFloat = size.width - CGFloat(L.count - i) * 5
                let at: Double = Double(i) / Double(max(1, L.count))
                let played: Bool = progress.map { at < $0 } ?? true
                let bar = Path(roundedRect: CGRect(x: x, y: (size.height - h) / 2, width: 3, height: h), cornerRadius: 1.5)
                ctx.fill(bar, with: .color(played ? t.accent : t.ink3.opacity(0.45)))
            }
        }
    }
}

@MainActor final class Recorder: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published var recording = false
    @Published var playingBack = false
    @Published var playTime: Double = 0
    @Published var time: Double = 0
    @Published var levels: [Float] = []
    @Published var file: URL?
    @Published var error: String?
    private var rec: AVAudioRecorder?
    private var player: AVAudioPlayer?
    private var timer: Timer?

    func start() {
        Task {
            guard await AVAudioApplication.requestRecordPermission() else { error = "Allow the microphone for Compass Music Player in Settings to record."; return }
            do {
                Player.shared.pause()
                let s = AVAudioSession.sharedInstance()
                // other sound (a screen recording, another app) is mixed with, not cut or turned down (a tester: "muffled")
                try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP, .mixWithOthers])
                try s.setActive(true)
                discard()
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("rec-" + UUID().uuidString + ".m4a")
                let r = try AVAudioRecorder(url: url, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 256000])
                r.isMeteringEnabled = true
                guard r.record() else { error = "Recording could not start."; return }
                rec = r; file = url; recording = true; error = nil; levels = []
                timer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in Task { @MainActor in self?.tick() } }
            } catch { self.error = FeedAPI.message(error, fallback: "Recording could not start.") }
        }
    }
    private func tick() {
        guard let r = rec, recording else { return }
        r.updateMeters(); time = r.currentTime
        levels.append(max(0, min(1, (r.averagePower(forChannel: 0) + 50) / 50)))
        if levels.count > 24_000 { levels.removeFirst(levels.count - 24_000) } // 20 minutes
    }
    func stop() {
        rec?.stop(); rec = nil; timer?.invalidate(); timer = nil; recording = false
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }
    func togglePlayback() {
        if playingBack { player?.stop(); playingBack = false; timer?.invalidate(); timer = nil; return }
        guard let f = file, let p = try? AVAudioPlayer(contentsOf: f) else { return }
        // out of the loudspeaker at full sound: left in record mode it came from the earpiece, muffled (a tester)
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .default); try? s.setActive(true)
        p.delegate = self; p.play(); player = p; playingBack = true; playTime = 0
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in Task { @MainActor in if let self, let p = self.player, self.playingBack { self.playTime = p.currentTime } } }
    }
    nonisolated func audioPlayerDidFinishPlaying(_ p: AVAudioPlayer, successfully: Bool) {
        Task { @MainActor in self.playingBack = false; self.playTime = 0; self.timer?.invalidate(); self.timer = nil }
    }
    func discard() {
        if recording { stop() }
        player?.stop(); playingBack = false; playTime = 0; timer?.invalidate(); timer = nil
        if let f = file { try? FileManager.default.removeItem(at: f) }
        file = nil; time = 0; levels = []
    }
}
