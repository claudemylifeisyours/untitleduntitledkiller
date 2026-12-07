import SwiftUI
import AVFoundation
import UniformTypeIdentifiers

/// Where a new song goes: a project's tracklist, its Undesignated drawer, its Instrumentals, or just the library.
struct Destination: Equatable {
    var colId: String?
    var place = "tracks"   // tracks, cuts, inst
    /// The name of a project made for this song (colId is `Destination.newProject` while it is chosen).
    var newName = ""
    static let newProject = "__new__"
}

struct DestinationPicker: View {
    @Binding var dest: Destination
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    var body: some View {
        Section("Add it to") {
            Picker("Project", selection: $dest.colId) {
                // without an account a song needs a place to show: Library only puts it in the Imported songs album
                Text(lib.guest ? Library.importedName : "Library only").tag(String?.none)
                ForEach(lib.projects) { c in Text(c.name).tag(Optional(c.id)) }
                if !lib.guest { Text("New project…").tag(Optional(Destination.newProject)) } // made from this song (owner)
            }
            if dest.colId == Destination.newProject {
                TextField("Project name", text: $dest.newName)
            }
            if dest.colId != nil {
                Picker("Where", selection: $dest.place) {
                    Text("Tracklist").tag("tracks"); Text("Undesignated").tag("cuts"); Text("Instrumentals").tag("inst")
                }.pickerStyle(.segmented)
            }
        }
        .listRowBackground(t.panel2)
    }
}

// MARK: - Project

struct NewProjectSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var name = ""
    @State private var artists = ""
    @State private var busy = false
    @State private var error: String?
    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Project name", text: $name); TextField("Artists (comma between names)", text: $artists) }
                    .listRowBackground(t.panel2)
                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("New project").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Create") { create() }.bold().disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
        }.presentationDetents([.medium])
    }
    private func create() {
        busy = true
        Task {
            do { _ = try await lib.newProject(name: name.trimmingCharacters(in: .whitespaces), artists: artists.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }); dismiss() }
            catch { self.error = FeedAPI.message(error, fallback: "The project could not be created. Please try again."); busy = false }
        }
    }
}

// MARK: - Folder

/// A Library folder that holds projects (the desktop's folders: newFolder, then move projects into it).
struct NewFolderSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var name = ""
    @State private var picked: Set<String> = []
    @State private var busy = false
    @State private var error: String?
    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Folder name", text: $name) }
                    .listRowBackground(t.panel2)
                if !lib.projects.isEmpty {
                    Section("Put these projects in it") {
                        ForEach(lib.projects) { c in
                            Button { if picked.contains(c.id) { picked.remove(c.id) } else { picked.insert(c.id) } } label: {
                                HStack { Text(c.name); Spacer(); if picked.contains(c.id) { Image(systemName: "checkmark").bold() } }
                            }.foregroundStyle(t.ink)
                        }
                    }
                    .listRowBackground(t.panel2)
                }
                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("New folder").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Create") { create() }.bold().disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
        }
    }
    private func create() {
        busy = true
        Task {
            do {
                let id = Edits.newId()
                var ops: [[String: Any]] = [["op": "newFolder", "col": ["id": id, "name": name.trimmingCharacters(in: .whitespaces), "h1": Int.random(in: 0..<360), "h2": Int.random(in: 0..<360), "created": Int(Date().timeIntervalSince1970 * 1000)]]]
                ops += picked.map { ["op": "moveIntoFolder", "colId": $0, "folderId": id] }
                try await Edits.send(ops); await lib.load(); dismiss()
            } catch { self.error = FeedAPI.message(error, fallback: "The folder could not be created. Please try again."); busy = false }
        }
    }
}

// MARK: - Import

/// Import: pick audio or video from Files; video is turned into audio here. Then name it and choose where it goes.
struct ImportSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var picking = true
    @State private var file: URL?
    @State private var title = ""
    @State private var artist = ""
    @State private var dur: Double = 0
    @State private var dest = Destination()
    @State private var busy: String?
    @State private var error: String?
    var body: some View {
        NavigationStack {
            Form {
                if file != nil {
                    Section("Song") { TextField("Title", text: $title); TextField("Artist", text: $artist); LabeledContent("Length", value: clock(dur)) }
                        .listRowBackground(t.panel2)
                    DestinationPicker(dest: $dest)
                } else {
                    Button("Choose a file") { picking = true } // albums (and iTunes) come in through Import Album
                        .listRowBackground(t.panel2)
                }
                if let b = busy { HStack { ProgressView(); Text(b) }.listRowBackground(t.panel2) }
                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Import Audio").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Add") { add() }.bold().disabled(file == nil || busy != nil || title.isEmpty) }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.audio, .movie]) { r in if case .success(let u) = r { load(u) } }
        }
    }
    private func load(_ u: URL) {
        Task {
            do {
                busy = "Reading the file…"; defer { busy = nil }
                var f = try ImportedFile.copy(u)
                if UTType(filenameExtension: f.pathExtension)?.conforms(to: .movie) == true {
                    busy = "Taking the audio out of the video…"
                    // AudioOnly's own messages are written for this place: show them as they are
                    do { f = try await AudioOnly.extract(f) }
                    catch let e as API.Failure where e.status == 0 { self.error = e.message; return }
                }
                dur = (try? await AVURLAsset(url: f).load(.duration).seconds) ?? 0
                title = u.deletingPathExtension().lastPathComponent; file = f
            } catch { self.error = FeedAPI.message(error, fallback: "The file could not be read. Please choose it again.") }
        }
    }
    private func add() {
        guard let f = file else { return }
        Task {
            busy = lib.guest ? "Saving…" : "Uploading…"
            do {
                var to = dest.colId
                if to == nil && lib.guest { to = try await lib.importedAlbum() }
                if to == Destination.newProject {
                    let n = dest.newName.trimmingCharacters(in: .whitespaces)
                    to = try await lib.newProject(name: n.isEmpty ? (title.isEmpty ? "Untitled project" : title) : n)
                }
                _ = try await lib.addSong(file: f, title: title, artist: artist, dur: dur, to: to, place: dest.colId == nil ? "tracks" : dest.place); dismiss()
            }
            catch { self.error = FeedAPI.message(error, fallback: "The song could not be added. Please try again."); busy = nil }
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
    var body: some View {
        NavigationStack {
            VStack(spacing: 22) {
                Text(clock(rec.time)).font(.compass(54, .bold).monospacedDigit()).foregroundStyle(t.ink)
                LevelBars(levels: rec.levels).frame(height: 70).padding(.horizontal, 20)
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
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { rec.discard(); dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.bold().disabled(rec.file == nil || rec.recording || busy != nil) }
            }
            .onAppear { title = "Demo " + Date().formatted(date: .abbreviated, time: .shortened) }
        }
        .interactiveDismissDisabled(rec.recording)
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
    @Environment(\.theme) private var t
    var body: some View {
        Canvas { ctx, size in
            let n = max(1, Int(size.width / 5)), L = levels.suffix(n)
            for (i, v) in L.enumerated() {
                let h = max(3, CGFloat(v) * size.height), x = size.width - CGFloat(L.count - i) * 5
                ctx.fill(Path(roundedRect: CGRect(x: x, y: (size.height - h) / 2, width: 3, height: h), cornerRadius: 1.5), with: .color(t.accent))
            }
        }
    }
}

@MainActor final class Recorder: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published var recording = false
    @Published var playingBack = false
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
                try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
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
        if levels.count > 400 { levels.removeFirst(levels.count - 400) }
    }
    func stop() {
        rec?.stop(); rec = nil; timer?.invalidate(); timer = nil; recording = false
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }
    func togglePlayback() {
        if playingBack { player?.stop(); playingBack = false; return }
        guard let f = file, let p = try? AVAudioPlayer(contentsOf: f) else { return }
        p.delegate = self; p.play(); player = p; playingBack = true
    }
    nonisolated func audioPlayerDidFinishPlaying(_ p: AVAudioPlayer, successfully: Bool) { Task { @MainActor in self.playingBack = false } }
    func discard() {
        if recording { stop() }
        player?.stop(); playingBack = false
        if let f = file { try? FileManager.default.removeItem(at: f) }
        file = nil; time = 0; levels = []
    }
}
