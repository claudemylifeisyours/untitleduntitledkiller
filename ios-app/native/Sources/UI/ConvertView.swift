import SwiftUI
import AVFoundation
import CoreMedia
import UniformTypeIdentifiers

/// Convert (the + menu): any audio or video file to an audio format, as the web phone app's Convert (mobile.js, cvwOpen /
/// cvwRun): choose files, a format and a quality, then Convert. Each file is converted on this iPhone (video keeps only
/// its sound), one after another with its progress, and goes up to the cloud as a song in Converted by Compass (the
/// folder is made the first time). A Conversion history remembers what was converted and where it went (on this phone,
/// as the web app keeps it in its browser); Save keeps one at the top, Clear history removes the rest.
///
/// Formats: the web app converts with FFmpeg in the browser and offers MP3, WAV, FLAC, M4A, OGG Vorbis, Opus and AIFF.
/// iOS can write M4A (AAC), WAV, FLAC and AIFF itself, so those are offered here; the note under the menus says where
/// the other three are made. Quality choices are the web app's for each format.
struct ConvertView: View {
    /// Opened from a project page's + key: every song goes into that project (owner, Dec 8), no other choice.
    var into: Col? = nil
    init(into: Col? = nil) { self.into = into }
    @ObservedObject private var store = ThemeStore.shared
    @StateObject private var job = ConvertJob()
    @Environment(\.dismiss) private var dismiss
    @AppStorage("cvFmt") private var fmtStored = "m4a"
    @State private var quality = ""
    @State private var picking = false
    @State private var setUpNew = false
    @State private var history: [ConvertHistory.Entry] = ConvertHistory.load()
    @State private var historyNote: String?
    private var t: Theme { store.theme }

    static let formats: [(String, String)] = [("m4a", "M4A (AAC)"), ("wav", "WAV"), ("flac", "FLAC"), ("aiff", "AIFF")]
    static let pcm: [(String, String)] = [("16-44", "16-bit, 44.1 kHz"), ("16-48", "16-bit, 48 kHz"), ("24-44", "24-bit, 44.1 kHz"), ("24-48", "24-bit, 48 kHz")]
    static func qualities(_ f: String) -> [(String, String)] {
        f == "m4a" ? [256, 192, 128].map { (String($0), "\($0) kbps") } : pcm
    }
    private var fmt: String { Self.formats.contains { $0.0 == fmtStored } ? fmtStored : "m4a" }
    private var q: String { Self.qualities(fmt).contains { $0.0 == quality } ? quality : Self.qualities(fmt)[0].0 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                Text("Change any audio or video file to an audio format. Each song goes to " + (into?.name ?? Library.convertedName) + (into == nil ? " in your Library." : "."))
                    .font(.compass(15)).foregroundStyle(t.ink2).fixedSize(horizontal: false, vertical: true)
                pickRow
                settings
                if into == nil { projectRow }
                if !job.items.isEmpty { fileList }
                if let msg = job.message { Text(msg).font(.compass(15, .bold)).foregroundStyle(t.ink).fixedSize(horizontal: false, vertical: true) }
                actions
                historyBox
            }
            .padding(.horizontal, 18).padding(.top, 22).padding(.bottom, 30)
        }
        .background(t.panel.ignoresSafeArea())
        .environment(\.theme, t)
        .font(.compass(17))
        .foregroundStyle(t.ink)
        .tint(t.accent)
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(job.busy)
        .onAppear { if let c = into { job.into = (c.id, c.name) } }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.audio, .movie, .audiovisualContent], allowsMultipleSelection: true) { r in
            if case .success(let urls) = r { job.add(urls) }
        }
        .onAppear { quality = UserDefaults.standard.string(forKey: "cvQ." + fmt) ?? "" }
    }

    // MARK: parts

    private var header: some View {
        HStack(spacing: 12) {
            Text("Convert").font(.compass(22, .bold))
            Spacer()
            Button { close() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                .buttonStyle(.key(44)).accessibilityLabel("Close")
        }
    }

    /// Put the converted songs in a new project instead of Converted by Compass (owner), set up in the full New project
    /// window (type, cover, artists and the rest).
    private var projectRow: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("Make a new project from them", isOn: $job.toNew).font(.compass(16, .bold)).disabled(job.busy)
            if job.toNew {
                NewProjectSummary(spec: job.newSpec) { setUpNew = true }
                    .padding(10).background(RoundedRectangle(cornerRadius: 12).fill(t.panel2)).disabled(job.busy)
            }
        }
        .sheet(isPresented: $setUpNew) { NewProjectSheet(spec: job.newSpec, allowFolder: false) { job.newSpec = $0 } }
        .onChange(of: job.toNew) { _, on in if on && job.newSpec.name.isEmpty { setUpNew = true } }
    }

    private var pickRow: some View {
        HStack(spacing: 12) {
            Button("Choose files") { picking = true }.buttonStyle(.key).disabled(job.busy)
            Text(job.items.isEmpty ? "Audio or video. Video keeps only its sound." : job.items.count == 1 ? "1 file" : "\(job.items.count) files")
                .font(.compass(14)).foregroundStyle(t.ink2).fixedSize(horizontal: false, vertical: true)
        }
    }

    private var settings: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Menu {
                    ForEach(Self.formats, id: \.0) { f in
                        Button { setFormat(f.0) } label: { if f.0 == fmt { Label(f.1, systemImage: "checkmark") } else { Text(f.1) } }
                    }
                } label: { pickerLabel("Format", Self.formats.first { $0.0 == fmt }?.1 ?? "") }
                .disabled(job.busy)
                Menu {
                    ForEach(Self.qualities(fmt), id: \.0) { o in
                        Button { setQuality(o.0) } label: { if o.0 == q { Label(o.1, systemImage: "checkmark") } else { Text(o.1) } }
                    }
                } label: { pickerLabel("Quality", Self.qualities(fmt).first { $0.0 == q }?.1 ?? "") }
                .disabled(job.busy)
            }
            Text("MP3, OGG Vorbis and Opus are made by Convert in the web app and in the desktop app. On iPhone, Compass Music Player converts to M4A, WAV, FLAC and AIFF.")
                .font(.compass(13)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func pickerLabel(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title.uppercased()).font(.compass(12, .bold)).foregroundStyle(t.ink3)
            HStack(spacing: 8) {
                Text(value).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                Spacer(minLength: 4)
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(t.ink3)
            }
            .padding(.horizontal, 12).frame(height: 44).slot()
        }
        .frame(maxWidth: .infinity)
    }

    private var fileList: some View {
        VStack(spacing: 0) {
            ForEach(job.items) { it in
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(it.name).font(.compass(15, .bold)).lineLimit(2)
                        if case .failed(let why) = it.state { Text(why).font(.compass(13)).foregroundStyle(t.danger).fixedSize(horizontal: false, vertical: true) }
                        if case .converting(let p) = it.state { ProgressView(value: p) }
                    }
                    Spacer(minLength: 8)
                    Text(stateText(it.state)).font(.compass(14, .bold).monospacedDigit())
                        .foregroundStyle(it.state.isFailed ? t.danger : it.state == .done ? t.ink : t.ink2)
                }
                .padding(.horizontal, 14).padding(.vertical, 11)
                if it.id != job.items.last?.id { Rectangle().fill(t.line).frame(height: 1).padding(.leading, 14) }
            }
        }
        .island(16)
    }

    private func stateText(_ s: ConvertJob.State) -> String {
        switch s {
        case .waiting: "Waiting"
        case .converting(let p): "\(Int((p * 100).rounded()))%"
        case .uploading: Library.shared.guest ? "Saving…" : "Uploading…"
        case .done: "Done"
        case .failed: "Failed"
        }
    }

    private var actions: some View {
        HStack(spacing: 10) {
            Spacer()
            Button(job.busy ? "Cancel" : "Close") { if job.busy { job.cancel() } else { close() } }.buttonStyle(.key)
            Button(job.busy ? "Converting…" : "Convert") { start() }
                .buttonStyle(.silver).disabled(job.busy || !job.items.contains { $0.state == .waiting })
        }
    }

    private var historyBox: some View {
        let L = ConvertHistory.sorted(history), unsaved = L.filter { !$0.pin }.count
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Text("Conversion history").font(.compass(17, .bold))
                if !L.isEmpty { Text(L.count == 1 ? "1 item" : "\(L.count) items").font(.compass(13)).foregroundStyle(t.ink3) }
                Spacer()
                Button("Clear history") { clearHistory() }.buttonStyle(.key).disabled(unsaved == 0)
                    .accessibilityHint("Removes everything that is not saved")
            }
            if let n = historyNote { Text(n).font(.compass(13)).foregroundStyle(t.ink2) }
            if L.isEmpty {
                Text("Files you convert show here.").font(.compass(14)).foregroundStyle(t.ink3)
            } else {
                VStack(spacing: 0) {
                    ForEach(L) { x in
                        HStack(spacing: 10) {
                            Image(systemName: "doc").font(.system(size: 15, weight: .semibold)).foregroundStyle(t.ink3)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(x.title.isEmpty ? x.file : x.title).font(.compass(15, .bold)).lineLimit(1)
                                Text(historyLine(x)).font(.compass(12)).foregroundStyle(t.ink3).lineLimit(2)
                            }
                            Spacer(minLength: 6)
                            Button { togglePin(x) } label: {
                                HStack(spacing: 5) { Image(systemName: x.pin ? "star.fill" : "star").font(.system(size: 12, weight: .bold)); Text(x.pin ? "Saved" : "Save").font(.compass(13, .bold)) }
                            }
                            .buttonStyle(.key).accessibilityValue(x.pin ? "Saved: stays at the top" : "Not saved")
                            Button { removeHistory(x) } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)) }
                                .buttonStyle(.key(44)).accessibilityLabel("Remove " + (x.title.isEmpty ? x.file : x.title) + " from the history")
                        }
                        .padding(.horizontal, 12).padding(.vertical, 9)
                        if x.id != L.last?.id { Rectangle().fill(t.line).frame(height: 1).padding(.leading, 12) }
                    }
                }
                .island(16)
            }
        }
    }

    private func historyLine(_ x: ConvertHistory.Entry) -> String {
        [x.file, (x.fmt.isEmpty ? "" : x.fmt.uppercased() + " · ") + "Saved to " + (x.where_.isEmpty ? Library.convertedName : x.where_), ConvertHistory.ago(x.at)].joined(separator: " · ")
    }

    // MARK: actions

    private func setFormat(_ f: String) {
        fmtStored = f
        quality = UserDefaults.standard.string(forKey: "cvQ." + f) ?? ""
    }
    private func setQuality(_ v: String) {
        quality = v
        UserDefaults.standard.set(v, forKey: "cvQ." + fmt)
    }
    private func start() {
        job.run(fmt: fmt, q: q) { e in history = ConvertHistory.add(e) }
    }
    /// Closing while converting stops the conversion (as the web app's Close does).
    private func close() {
        if job.busy { job.cancel() }
        dismiss()
    }
    private func togglePin(_ x: ConvertHistory.Entry) {
        var L = ConvertHistory.load()
        if let i = L.firstIndex(where: { $0.id == x.id }) { L[i].pin.toggle() }
        history = ConvertHistory.put(L)
    }
    private func removeHistory(_ x: ConvertHistory.Entry) {
        history = ConvertHistory.put(ConvertHistory.load().filter { $0.id != x.id })
    }
    private func clearHistory() {
        let L = ConvertHistory.load(), n = L.filter { !$0.pin }.count
        guard n > 0 else { return }
        history = ConvertHistory.put(L.filter(\.pin))
        historyNote = "Cleared \(n) " + (n == 1 ? "item" : "items") + ". Saved ones stay."
    }
}

// MARK: - the work

@MainActor final class ConvertJob: ObservableObject {
    enum State: Equatable {
        case waiting, converting(Double), uploading, done, failed(String)
        var isFailed: Bool { if case .failed = self { return true }; return false }
    }
    struct Item: Identifiable { let id = UUID(); var name: String; var file: URL?; var state: State }
    /// A new project for this run's songs (owner), its name, and the project once made.
    @Published var toNew = false
    @Published var newSpec = Library.NewProjectSpec()
    private var madeId: String?
    /// The project page's own project, when Convert was opened there.
    var into: (id: String, name: String)?
    /// Where this run's songs went, for the messages.
    private var destName: String { into?.name ?? (toNew ? (madeName ?? Library.convertedName) : Library.convertedName) }
    private var madeName: String?

    @Published var items: [Item] = []
    @Published private(set) var busy = false
    @Published var message: String?
    private var flag = ConvertCancel()

    /// New picks join the files still waiting; finished and failed ones make room for them (as the web app's picker).
    func add(_ urls: [URL]) {
        guard !busy else { return }
        items.removeAll { $0.state == .done || $0.state.isFailed }
        message = nil
        for u in urls {
            if let f = try? ImportedFile.copy(u) { items.append(Item(name: u.lastPathComponent, file: f, state: .waiting)) }
            else { items.append(Item(name: u.lastPathComponent, file: nil, state: .failed("This file could not be opened."))) }
        }
    }

    func cancel() { flag.on = true }

    func run(fmt: String, q: String, remember: @escaping (ConvertHistory.Entry) -> Void) {
        guard !busy, items.contains(where: { $0.state == .waiting }) else { return }
        busy = true; message = nil
        let f = ConvertCancel(); flag = f
        let me = self
        Task {
            var n = 0, stopped = false
            for i in items.indices where items[i].state == .waiting {
                if f.on { stopped = true; break }
                guard let src = items[i].file else { continue }
                let id = items[i].id, name = items[i].name, base = (name as NSString).deletingPathExtension
                items[i].state = .converting(0)
                let dst = FileManager.default.temporaryDirectory.appendingPathComponent("converted-" + UUID().uuidString + "." + fmt)
                do {
                    let report: @Sendable (Double) -> Void = { p in Task { @MainActor in me.set(id, .converting(p)) } }
                    let dur = try await Task.detached(priority: .userInitiated) { () async throws -> Double in
                        try await AudioConverter.convert(src, to: dst, fmt: fmt, q: q, cancel: f, progress: report)
                    }.value
                    if f.on { items[i].state = .waiting; stopped = true; try? FileManager.default.removeItem(at: dst); break }
                    items[i].state = .uploading
                    let folder = try await target()
                    _ = try await Library.shared.addSong(file: dst, title: base.isEmpty ? name : base, artist: "", dur: dur, to: folder, place: "tracks", reload: false)
                    items[i].state = .done; n += 1
                    remember(ConvertHistory.Entry(file: name, title: (base.isEmpty ? name : base) + "." + fmt, where_: destName, fmt: fmt))
                    try? FileManager.default.removeItem(at: src)
                } catch {
                    if f.on || error is CancellationError { items[i].state = .waiting; stopped = true; try? FileManager.default.removeItem(at: dst); break }
                    items[i].state = .failed(FeedAPI.message(error, fallback: "This file could not be converted."))
                }
                try? FileManager.default.removeItem(at: dst)
            }
            if n > 0 { await Library.shared.load() }
            busy = false
            message = stopped ? "Conversion cancelled." : n == 0 ? "Nothing was converted."
                : n == 1 ? "Converted 1 file. It is in " + destName + "." : "Converted \(n) files. They are in " + destName + "."
        }
    }

    private func set(_ id: UUID, _ s: State) {
        if let i = items.firstIndex(where: { $0.id == id }), case .converting = items[i].state { items[i].state = s }
    }

    /// Where this run's songs go: the new project (made once, with the first song), or Converted by Compass.
    private func target() async throws -> String {
        if let i = into { return i.id }
        guard toNew else { return try await convertedFolder() }
        if let id = madeId { return id }
        let n = newSpec.name.trimmingCharacters(in: .whitespaces)
        let name = n.isEmpty ? "Untitled project" : n
        let id = try await Library.shared.createProject(newSpec, fallbackName: name)
        madeId = id; madeName = name
        return id
    }

    /// Converted by Compass: found by its name, or made the first time something is converted.
    private func convertedFolder() async throws -> String {
        if let c = Library.shared.converted { return c.id }
        return try await Library.shared.newProject(name: Library.convertedName)
    }
}

final class ConvertCancel: @unchecked Sendable { var on = false }

/// Decodes the first sound track of a file (audio or video) and writes it in the chosen format with AVFoundation.
enum AudioConverter {
    static func failure(_ s: String) -> API.Failure { API.Failure(message: s, status: 0) }

    /// Returns the length in seconds.
    static func convert(_ src: URL, to dst: URL, fmt: String, q: String, cancel: ConvertCancel, progress: @escaping @Sendable (Double) -> Void) async throws -> Double {
        let asset = AVURLAsset(url: src)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw failure("This file has no sound Compass Music Player can read.") }
        let total = (try? await asset.load(.duration).seconds) ?? 0
        var srcRate = 44100.0, srcCh = 2
        if let fd = (try? await track.load(.formatDescriptions))?.first, let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(fd)?.pointee {
            if asbd.mSampleRate > 0 { srcRate = asbd.mSampleRate }
            if asbd.mChannelsPerFrame > 0 { srcCh = Int(asbd.mChannelsPerFrame) }
        }
        let ch = min(2, max(1, srcCh))

        // the format and quality (the web app's choices)
        var rate = srcRate == 48000 ? 48000.0 : 44100.0
        var file: [String: Any]
        switch fmt {
        case "m4a":
            var kbps = Int(q) ?? 256
            if ch == 1 { kbps = min(kbps, 160) } // the AAC encoder's limit for one channel
            file = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVNumberOfChannelsKey: ch, AVEncoderBitRateKey: kbps * 1000]
        default:
            let p = q.split(separator: "-"), bits = Int(p.first ?? "16") ?? 16
            rate = (p.count > 1 && p[1] == "48") ? 48000 : 44100
            if fmt == "flac" {
                file = [AVFormatIDKey: kAudioFormatFLAC, AVNumberOfChannelsKey: ch, AVEncoderBitDepthHintKey: bits]
            } else {
                file = [AVFormatIDKey: kAudioFormatLinearPCM, AVNumberOfChannelsKey: ch, AVLinearPCMBitDepthKey: bits, AVLinearPCMIsFloatKey: false,
                        AVLinearPCMIsBigEndianKey: fmt == "aiff", AVLinearPCMIsNonInterleaved: false]
            }
        }
        file[AVSampleRateKey] = rate

        // decode: 32-bit float, interleaved, at the target rate and channel count
        let reader = try AVAssetReader(asset: asset)
        var layout = AudioChannelLayout()
        layout.mChannelLayoutTag = ch == 1 ? kAudioChannelLayoutTag_Mono : kAudioChannelLayoutTag_Stereo
        let layoutData = Data(bytes: &layout, count: MemoryLayout<AudioChannelLayout>.size)
        let output = AVAssetReaderAudioMixOutput(audioTracks: [track], audioSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: rate, AVNumberOfChannelsKey: ch, AVChannelLayoutKey: layoutData])
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else { throw failure("This file has no sound Compass Music Player can read.") }
        reader.add(output)
        guard let pcm = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: AVAudioChannelCount(ch), interleaved: true) else { throw failure("The conversion could not start.") }

        try? FileManager.default.removeItem(at: dst)
        var frames = 0
        do {
            let writer = try AVAudioFile(forWriting: dst, settings: file, commonFormat: .pcmFormatFloat32, interleaved: true)
            guard reader.startReading() else { throw reader.error ?? failure("The conversion could not start.") }
            let want = max(1, total * rate)
            var shown = -1
            while reader.status == .reading {
                if cancel.on { reader.cancelReading(); throw CancellationError() }
                guard let sb = output.copyNextSampleBuffer() else { break }
                let n = CMSampleBufferGetNumSamples(sb)
                if n <= 0 { continue }
                guard let buf = AVAudioPCMBuffer(pcmFormat: pcm, frameCapacity: AVAudioFrameCount(n)) else { throw failure("The conversion ran out of memory.") }
                buf.frameLength = AVAudioFrameCount(n)
                let st = CMSampleBufferCopyPCMDataIntoAudioBufferList(sb, at: 0, frameCount: Int32(n), into: buf.mutableAudioBufferList)
                guard st == noErr else { throw failure("Part of the sound could not be read.") }
                try writer.write(from: buf)
                frames += n
                let pc = Int(min(1, Double(frames) / want) * 100)
                if pc != shown { shown = pc; progress(Double(pc) / 100) }
            }
            if reader.status == .failed { throw reader.error ?? failure("The file could not be read to the end.") }
        } catch {
            try? FileManager.default.removeItem(at: dst)
            throw error
        }
        guard frames > 0 else { try? FileManager.default.removeItem(at: dst); throw failure("This file has no sound Compass Music Player can read.") }
        progress(1)
        return Double(frames) / rate
    }
}

// MARK: - history

/// The Conversion history, kept on this phone (the web app keeps it in its browser's localStorage 'cvHist', in the
/// same shape): saved entries stay at the top and are never trimmed; at most 200 unsaved ones are kept.
enum ConvertHistory {
    struct Entry: Codable, Identifiable, Equatable {
        var id: String
        var file: String
        var title: String
        var site = "file"
        var at: Double
        var n = 1
        var where_: String
        var fmt: String
        var pin = false
        enum CodingKeys: String, CodingKey { case id, file, title, site, at, n, where_ = "where", fmt, pin }

        init(file: String, title: String, where_: String, fmt: String) {
            id = "h" + String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + Edits.newId(5).lowercased()
            self.file = String(file.prefix(200)); self.title = String(title.prefix(160)); at = Date().timeIntervalSince1970 * 1000
            self.where_ = where_; self.fmt = fmt
        }
        init(from d: Decoder) throws {
            let c = try d.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            file = try c.decode(String.self, forKey: .file)
            title = (try? c.decode(String.self, forKey: .title)) ?? ""
            site = (try? c.decode(String.self, forKey: .site)) ?? "file"
            at = (try? c.decode(Double.self, forKey: .at)) ?? 0
            n = (try? c.decode(Int.self, forKey: .n)) ?? 1
            where_ = (try? c.decode(String.self, forKey: .where_)) ?? ""
            fmt = (try? c.decode(String.self, forKey: .fmt)) ?? ""
            pin = (try? c.decode(Bool.self, forKey: .pin)) ?? false
        }
    }
    static let key = "cvHist", limit = 200

    static func load() -> [Entry] {
        guard let d = UserDefaults.standard.data(forKey: key), let L = try? JSONDecoder().decode([Lossy<Entry>].self, from: d) else { return [] }
        return L.compactMap(\.value).filter { !$0.id.isEmpty && !$0.file.isEmpty }
    }
    static func sorted(_ L: [Entry]) -> [Entry] {
        L.filter(\.pin).sorted { $0.at > $1.at } + L.filter { !$0.pin }.sorted { $0.at > $1.at }
    }
    /// Saves the list (saved ones first, then the newest 200 unsaved) and returns it in that order.
    @discardableResult static func put(_ L: [Entry]) -> [Entry] {
        let S = sorted(L), out = S.filter(\.pin) + Array(S.filter { !$0.pin }.prefix(limit))
        if let d = try? JSONEncoder().encode(out) { UserDefaults.standard.set(d, forKey: key) }
        return out
    }
    /// The same file converted to the same format again replaces its old entry (and keeps it saved if it was).
    static func add(_ e: Entry) -> [Entry] {
        let L = load(), k = e.file.lowercased()
        let old = L.first { $0.file.lowercased() == k && $0.fmt == e.fmt }
        var x = e
        if let old { x.id = old.id; x.pin = old.pin }
        return put([x] + L.filter { $0.id != old?.id })
    }
    static func ago(_ at: Double) -> String {
        let d = Date().timeIntervalSince1970 * 1000 - at
        if d < 60_000 { return "Just now" }
        if d < 3_600_000 { let n = Int(d / 60_000); return n == 1 ? "1 minute ago" : "\(n) minutes ago" }
        if d < 86_400_000 { let n = Int(d / 3_600_000); return n == 1 ? "1 hour ago" : "\(n) hours ago" }
        return Date(timeIntervalSince1970: at / 1000).formatted(.dateTime.month(.abbreviated).day())
    }
}
