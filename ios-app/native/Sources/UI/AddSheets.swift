import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

/// Where a new song goes: a project's tracklist, its Undesignated drawer, its Instrumentals, or just the library.
struct Destination: Equatable {
    var colId: String?
    var place = "tracks"   // tracks, cuts, inst
    /// The project made for this song, set up in the full New project window (colId is `Destination.newProject` while
    /// it is chosen).
    var newSpec = Library.NewProjectSpec()
    static let newProject = "__new__"
}

struct DestinationPicker: View {
    @Binding var dest: Destination
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var setUp = false
    @State private var choosing = false
    private var none: String { lib.guest ? Library.importedName : "Library only" }
    private var chosen: String {
        switch dest.colId { case nil: none; case .some(Destination.newProject): "New project"; case let id?: lib.col(id)?.name ?? none }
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
                              onNew: { dest.colId = Destination.newProject }) { dest.colId = $0.id } // New: made from this song (owner)
                    .environmentObject(lib)
            }
            if dest.colId == Destination.newProject {
                NewProjectSummary(spec: dest.newSpec) { setUp = true }
            }
            if dest.colId != nil {
                Picker("Where", selection: $dest.place) {
                    Text("Tracklist").tag("tracks"); Text("Undesignated").tag("cuts"); Text("Instrumentals").tag("inst")
                }.pickerStyle(.segmented)
            }
        }
        .listRowBackground(t.panel2)
        .sheet(isPresented: $setUp) { NewProjectSheet(spec: dest.newSpec, allowFolder: false) { dest.newSpec = $0 } }
        .onChange(of: dest.colId) { _, v in if v == Destination.newProject && dest.newSpec.name.isEmpty { setUp = true } }
    }
}

/// The new project as set up so far (name, type, cover), with Set up… to open the full window again.
struct NewProjectSummary: View {
    var spec: Library.NewProjectSpec
    var edit: () -> Void
    @Environment(\.theme) private var t
    var body: some View {
        Button(action: edit) {
            HStack(spacing: 12) {
                Group {
                    if let c = spec.cover { Image(uiImage: c).resizable().scaledToFill() }
                    else { Image(systemName: "square.stack").font(.system(size: 18, weight: .semibold)).foregroundStyle(t.ink3) }
                }.frame(width: 44, height: 44).background(t.panel).clipShape(RoundedRectangle(cornerRadius: 8))
                VStack(alignment: .leading, spacing: 2) {
                    Text(spec.name.trimmingCharacters(in: .whitespaces).isEmpty ? "Named after the song" : spec.name).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    Text(([Library.NewProjectSpec.kinds.first { $0.0 == spec.type }?.1 ?? "Album"] + spec.cleanArtists.prefix(2)).joined(separator: " · ")).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
                }
                Spacer()
                Text("Set up…").font(.compass(15, .bold)).foregroundStyle(t.accent)
            }
        }.buttonStyle(.plain)
    }
}

// MARK: - Project

/// New project, the same window as the desktop's (owner): name, cover art, where the files live, artists, type, release
/// date, label, copyright and codes, and the project logo. With `onSave` it only sets the project up (Import and
/// Convert make it when the songs arrive); without, Create makes it now.
struct NewProjectSheet: View {
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var spec: Library.NewProjectSpec
    @State private var hasDate: Bool
    @State private var coverPick: PhotosPickerItem?
    @State private var logoPick: PhotosPickerItem?
    @State private var codesOpen: Bool
    @State private var busy = false
    @State private var error: String?
    private let allowFolder: Bool
    private let onSave: ((Library.NewProjectSpec) -> Void)?

    init(spec: Library.NewProjectSpec = .init(), allowFolder: Bool = true, onSave: ((Library.NewProjectSpec) -> Void)? = nil) {
        _spec = State(initialValue: spec); _hasDate = State(initialValue: spec.date != nil)
        _codesOpen = State(initialValue: spec.meta.values.contains { !$0.isEmpty })
        self.allowFolder = allowFolder; self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(onSave == nil ? "Name your project" : "Name (empty: the song's name)", text: $spec.name)
                } header: { Text("Name") }
                .listRowBackground(t.panel2)

                if !spec.isFolder {
                    Section("Cover art") {
                        HStack(spacing: 14) {
                            Group {
                                if let c = spec.cover { Image(uiImage: c).resizable().scaledToFill() }
                                else { Image(systemName: "photo").font(.system(size: 22, weight: .semibold)).foregroundStyle(t.ink3) }
                            }.frame(width: 72, height: 72).background(t.panel).clipShape(RoundedRectangle(cornerRadius: 10))
                            VStack(alignment: .leading, spacing: 8) {
                                PhotosPicker(selection: $coverPick, matching: .images) { Text(spec.cover == nil ? "Choose an image" : "Change image").bold() }
                                if spec.cover != nil { Button("Remove", role: .destructive) { spec.cover = nil } }
                            }
                        }
                    }.listRowBackground(t.panel2)

                    if !lib.guest {
                        Section {
                            Picker("Files", selection: $spec.keepLocal) {
                                Text("Sync to cloud").tag(false); Text("Keep on this computer").tag(true)
                            }.pickerStyle(.segmented)
                        } header: { Text("Files") } footer: {
                            Text(spec.keepLocal ? "Songs and files stay on your computer. Names, covers and tracklists still sync. Songs you add from this iPhone are still uploaded."
                                                : "Songs and files go up to your cloud, so every device can play them.").font(.compass(13))
                        }.listRowBackground(t.panel2)
                    }

                    Section("Artists") {
                        ForEach(spec.artists.indices, id: \.self) { i in
                            HStack {
                                TextField("Artist", text: Binding(get: { i < spec.artists.count ? spec.artists[i] : "" }, set: { if i < spec.artists.count { spec.artists[i] = $0 } }))
                                if spec.artists.count > 1 { Button { spec.artists.remove(at: i) } label: { Image(systemName: "minus.circle.fill").foregroundStyle(t.ink3) }.buttonStyle(.plain).accessibilityLabel("Remove artist") }
                            }
                        }
                        Button { spec.artists.append("") } label: { Label("Add artist", systemImage: "plus") }.disabled(spec.artists.count >= 10)
                    }.listRowBackground(t.panel2)
                }

                Section {
                    Picker("Type", selection: $spec.type) {
                        ForEach(Library.NewProjectSpec.kinds.filter { allowFolder || $0.0 != "folder" }, id: \.0) { k in Text(k.1).tag(k.0) }
                    }
                    if !spec.isFolder {
                        Toggle("Release date", isOn: $hasDate)
                        if hasDate { DatePicker("Date", selection: Binding(get: { spec.date ?? Date() }, set: { spec.date = $0 }), displayedComponents: .date) }
                    }
                } footer: { if !spec.isFolder { Text("The release date is optional.").font(.compass(13)) } else { Text("A folder holds projects. Drop projects on it in the Library.").font(.compass(13)) } }
                .listRowBackground(t.panel2)

                if !spec.isFolder {
                    Section {
                        DisclosureGroup("Label, copyright and codes", isExpanded: $codesOpen) {
                            ForEach(Library.NewProjectSpec.metaFields, id: \.0) { f in
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(f.1).font(.compass(13, .bold)).foregroundStyle(t.ink2)
                                    TextField(f.2, text: Binding(get: { spec.meta[f.0] ?? "" }, set: { spec.meta[f.0] = $0 }))
                                        .keyboardType(f.0 == "upc" ? .numberPad : .default)
                                }
                            }
                        }
                    }.listRowBackground(t.panel2)

                    Section {
                        HStack(spacing: 14) {
                            Group {
                                if let l = spec.logo { Image(uiImage: l).resizable().scaledToFit().padding(6) }
                                else { Image(systemName: "photo").font(.system(size: 20, weight: .semibold)).foregroundStyle(t.ink3) }
                            }.frame(width: 64, height: 64).background(t.panel).clipShape(RoundedRectangle(cornerRadius: 10))
                            VStack(alignment: .leading, spacing: 8) {
                                PhotosPicker(selection: $logoPick, matching: .images) { Text(spec.logo == nil ? "Upload" : "Replace").bold() }
                                if spec.logo != nil { Button("Remove", role: .destructive) { spec.logo = nil } }
                            }
                        }
                    } header: { Text("Project logo") } footer: { Text("Shows on the CD and on shared links. PNG with a transparent background works best.").font(.compass(13)) }
                    .listRowBackground(t.panel2)
                }

                if let e = error { Text(e).foregroundStyle(t.danger).listRowBackground(t.panel2) }
            }
            .scrollContentBackground(.hidden)
            .background(t.ground.ignoresSafeArea())
            .navigationTitle("New project").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(onSave == nil ? "Create" : "Done") { done() }.bold()
                        .disabled(busy || (onSave == nil && spec.name.trimmingCharacters(in: .whitespaces).isEmpty))
                }
            }
            .onChange(of: coverPick) { _, p in guard let p else { return }; Task { spec.cover = await image(p); coverPick = nil } }
            .onChange(of: logoPick) { _, p in guard let p else { return }; Task { spec.logo = await image(p); logoPick = nil } }
            .onChange(of: hasDate) { _, on in spec.date = on ? (spec.date ?? Date()) : nil }
            .onChange(of: spec.type) { _, k in if k == "folder" { hasDate = false } }
        }
    }

    private func image(_ p: PhotosPickerItem) async -> UIImage? {
        guard let d = try? await p.loadTransferable(type: Data.self), let ui = UIImage(data: d) else { error = "That picture could not be read. Choose another one."; return nil }
        error = nil; return ui
    }

    private func done() {
        if let onSave { onSave(spec); dismiss(); return }
        busy = true
        Task {
            do { _ = try await lib.createProject(spec); dismiss() }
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
                    busy = "Making the project…"
                    to = try await lib.createProject(dest.newSpec, fallbackName: title.isEmpty ? "Untitled project" : title)
                    busy = lib.guest ? "Saving…" : "Uploading…"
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
    @State private var importing = false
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
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { rec.discard(); dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.bold().disabled(rec.file == nil || rec.recording || busy != nil) }
            }
            .onAppear { title = "Demo " + Date().formatted(date: .abbreviated, time: .shortened) }
        }
        .interactiveDismissDisabled(rec.recording)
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
