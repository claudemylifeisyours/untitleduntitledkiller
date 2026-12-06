import SwiftUI
import AVFoundation

/// Edit audio: the desktop's editor for one song (index.html, "the editor (one song)", aeOpen ... aeSplit), on the phone.
/// The web phone app (mobile.js) has no audio editor of its own, so this follows the desktop's, feature for feature:
///  - Trim: drag the tabs on the waveform, type a time, or set either end at the playhead; Auto-trim silence puts the
///    ends at the first and last sound above -50 dBFS.
///  - Split: split points at the playhead; each part becomes its own song ("Title (Part n)") next to this one.
///  - Key and tempo: pitch in semitones (-12 to +12) and tempo (50 to 200 %), on their own (time stretch) or linked
///    (pitch and speed together, like a record); a target BPM when the song has one.
/// Save renders the result (a WAV, 24-bit when the source is lossless) and adds it as a new version that becomes the one
/// that plays (addVersion + setActiveVersion); the original stays as it is. Nothing is overwritten.
/// The phone listens live through AVAudioEngine (time pitch / varispeed), so there is no separate Apply step.
struct EditorView: View {
    var track: Track
    var col: Col?
    init(track: Track, col: Col?) { self.track = track; self.col = col }

    @ObservedObject private var store = ThemeStore.shared
    @StateObject private var m = EditorModel()
    @Environment(\.dismiss) private var dismiss
    @State private var drag: DragKind?
    @State private var pinchBase: (span: Double, center: Double)?
    private var t: Theme { store.theme }

    enum DragKind: Equatable { case inH, outH, split(Int), head }

    var body: some View {
        ZStack {
            t.ground.ignoresSafeArea()
            VStack(spacing: 0) {
                header
                switch m.phase {
                case .loading(let s):
                    VStack(spacing: 14) { ProgressView(); Text(s).font(.compass(16)).foregroundStyle(t.ink2) }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                case .failed(let s):
                    VStack(spacing: 16) {
                        Text(s).font(.compass(17)).foregroundStyle(t.ink).multilineTextAlignment(.center)
                        Button("Close") { close() }.buttonStyle(.key)
                    }.padding(24).frame(maxWidth: .infinity, maxHeight: .infinity)
                case .ready:
                    ScrollView {
                        VStack(spacing: 14) {
                            transport
                            lane
                            trimCard
                            splitCard
                            keyTempoCard
                        }.padding(.horizontal, 16).padding(.top, 4).padding(.bottom, 20)
                    }
                    .scrollDisabled(drag != nil)
                    .scrollDismissesKeyboard(.interactively)
                    footer
                }
            }
        }
        .environment(\.theme, t)
        .font(.compass(17))
        .foregroundStyle(t.ink)
        .tint(t.accent)
        .preferredColorScheme(t.dark ? .dark : .light)
        .task { await m.open(track: Library.shared.track(track.id) ?? track, col: col.flatMap { Library.shared.col($0.id) } ?? col) }
        .onDisappear { m.shutdown() }
    }

    // MARK: parts

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Edit audio").font(.compass(24, .bold))
                Text(m.title.isEmpty ? track.title : m.title).font(.compass(17, .bold)).foregroundStyle(t.ink2).lineLimit(1)
                if m.phase == .ready {
                    Text("Editing: " + m.versionName + ". Save adds a new version; the original stays as it is.")
                        .font(.compass(13)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            Button { askClose() } label: { Image(systemName: "xmark").font(.system(size: 17, weight: .bold)) }
                .buttonStyle(.key(44)).accessibilityLabel("Close")
        }
        .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 10)
    }

    private var transport: some View {
        VStack(spacing: 12) {
            HStack(spacing: 14) {
                Button { m.toggle() } label: { PlayPauseIcon(playing: m.playing, font: .system(size: 22, weight: .semibold)) }
                    .buttonStyle(.key(58, silver: true)).accessibilityLabel(m.playing ? "Pause" : "Play")
                VStack(alignment: .leading, spacing: 2) {
                    Text(edT(m.head)).font(.compass(24, .bold).monospacedDigit()).foregroundStyle(t.ink)
                    LCD(text: "of " + edT(m.dur), size: 13)
                }
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                Text("Zoom").font(.compass(13, .bold)).foregroundStyle(t.ink3)
                Button { m.zoom(2) } label: { Image(systemName: "minus").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Zoom out")
                Button { m.zoom(0.5) } label: { Image(systemName: "plus").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Zoom in")
                Button("Fit") { m.fit() }.buttonStyle(.key)
                Button("Selection") { m.zoomSelection() }.buttonStyle(.key)
                Spacer(minLength: 0)
            }
            // its own row, so the rows above fit a 375-point screen
            HStack {
                Button("Auto-trim silence") { m.autoTrim() }.buttonStyle(.key).disabled(m.busy != nil)
                Spacer(minLength: 0)
            }
        }
        .padding(14).island(18)
    }

    private var lane: some View {
        let s = m.snap, w = m.wave, th = t
        return VStack(spacing: 6) {
            Canvas { ctx, size in EditorDraw.ruler(ctx, size, s, th) }.frame(height: 20)
            GeometryReader { g in
                Canvas { ctx, size in if let w { EditorDraw.wave(ctx, size, s, w, th) } }
                    .contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 0)
                        .onChanged { v in waveDrag(v, g.size.width) }
                        .onEnded { _ in endDrag() })
                    .simultaneousGesture(MagnifyGesture()
                        .onChanged { v in pinch(v.magnification, at: v.startAnchor.x) }
                        .onEnded { _ in pinchBase = nil })
            }
            .frame(height: 160)
            .accessibilityElement()
            .accessibilityLabel("Waveform of the song. The kept part is bright; the trimmed parts are dim and hatched. Tap to move the playhead.")
            if s.span < s.dur - 0.0005 { scrollBar(s) }
        }
        .padding(10).island(18)
    }

    private func scrollBar(_ s: EditorModel.Snap) -> some View {
        GeometryReader { g in
            let W = g.size.width
            let tw = max(30, W * CGFloat(s.span / max(0.0001, s.dur)))
            let x = (W - tw) * CGFloat(s.t0 / max(0.0001, s.dur - s.span))
            ZStack(alignment: .leading) {
                Capsule().fill(t.panel2).frame(height: 8)
                Capsule().fill(t.ink3).frame(width: tw, height: 8).offset(x: x)
            }
            .frame(maxHeight: .infinity).contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { v in
                let k = Double((v.location.x - tw / 2) / max(1, W - tw))
                m.setView(k * (s.dur - s.span), s.span)
            })
        }
        .frame(height: 22)
        .accessibilityHidden(true)
    }

    private var trimCard: some View {
        card("Trim", hint: "Drag the large tabs on the waveform, type a time, or use the playhead.") {
            HStack(alignment: .bottom, spacing: 10) {
                EditorTimeField(label: "Start", value: m.inT) { m.setIn($0) }
                Button("Set to playhead") { m.setIn(m.head) }.buttonStyle(.key)
            }
            HStack(alignment: .bottom, spacing: 10) {
                EditorTimeField(label: "End", value: m.outT) { m.setOut($0) }
                Button("Set to playhead") { m.setOut(m.head) }.buttonStyle(.key)
            }
            Text(keptText).font(.compass(14)).foregroundStyle(t.ink2).fixedSize(horizontal: false, vertical: true)
        }
    }
    private var keptText: String {
        var s = "Kept " + edT(m.outT - m.inT) + " of " + edT(m.dur)
        if m.trimmed { s += " · cut " + edT(m.inT) + " from the start and " + edT(m.dur - m.outT) + " from the end" }
        return s
    }

    private var splitCard: some View {
        card("Split", hint: "Move the playhead, add a split point, then split. Each part becomes its own song next to this one.") {
            if m.splits.isEmpty {
                Text("No split points yet.").font(.compass(14)).foregroundStyle(t.ink3)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Array(m.splits.enumerated()), id: \.offset) { i, x in
                            HStack(spacing: 6) {
                                Text(edT(x)).font(.compass(14, .bold).monospacedDigit())
                                Button { m.removeSplit(i) } label: {
                                    Image(systemName: "xmark").font(.system(size: 11, weight: .bold))
                                        .frame(width: 44, height: 34).contentShape(Rectangle())
                                }
                                .buttonStyle(.plain).accessibilityLabel("Remove split point " + edT(x))
                            }
                            .padding(.leading, 12).frame(height: 34).slot()
                        }
                    }
                }
            }
            HStack(spacing: 10) {
                Button("Add split point") { m.addSplit() }.buttonStyle(.key)
                Button("Clear") { m.clearSplits() }.buttonStyle(.key).disabled(m.splits.isEmpty)
                Spacer(minLength: 0)
            }
            Button(m.splits.isEmpty ? "Split here" : "Split into \(m.splits.count + 1) songs") { m.split { dismiss() } }
                .buttonStyle(.silver).disabled(m.splits.isEmpty || m.busy != nil)
        }
    }

    private var keyTempoCard: some View {
        card("Key and tempo", hint: m.linked ? "Linked: pitch and speed change together, like a record." : "Unlinked: pitch and tempo each change on their own (time stretch).") {
            Button { m.setKT(linked: !m.linked) } label: {
                HStack(spacing: 10) {
                    Image(systemName: "link").font(.system(size: 15, weight: .bold))
                    Text("Link pitch and speed")
                    Spacer(minLength: 6)
                    Text(m.linked ? "On" : "Off").foregroundStyle(t.ink2)
                }
            }.buttonStyle(.key).accessibilityValue(m.linked ? "On" : "Off")
            sliderRow("Pitch (semitones)", value: Binding(get: { m.semi }, set: { m.setKT(semi: $0) }), range: -12...12, step: m.linked ? 0.1 : 1,
                      shown: (m.semi > 0.00005 ? "+" : "") + edNum(m.semi, 2)) { m.setKT(semi: 0) }
            sliderRow("Tempo (%)", value: Binding(get: { m.tempo * 100 }, set: { m.setKT(tempo: $0 / 100) }), range: 50...200, step: 0.5,
                      shown: edNum(m.tempo * 100, 2) + " %") { m.setKT(tempo: 1) }
            if let bpm = m.bpm, bpm > 0 {
                HStack(alignment: .bottom, spacing: 10) {
                    EditorNumberField(label: "Target BPM (now " + edNum(bpm, 2) + ")", value: bpm * m.tempo) { v in
                        if v >= bpm * 0.5 && v <= bpm * 2 { m.setKT(tempo: v / bpm) } else { m.say("Choose a tempo from \(edNum(bpm * 0.5, 1)) to \(edNum(bpm * 2, 1)) BPM.") }
                    }
                    Button("Reset") { m.setKT(tempo: 1) }.buttonStyle(.key)
                }
            }
        }
    }

    private func sliderRow(_ label: String, value: Binding<Double>, range: ClosedRange<Double>, step: Double, shown: String, reset: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                Text(label).font(.compass(15, .bold))
                Spacer(minLength: 6)
                Text(shown).font(.compass(15, .bold).monospacedDigit()).foregroundStyle(t.ink2)
                Button("Reset", action: reset).buttonStyle(.key)
            }
            Slider(value: value, in: range, step: step).accessibilityLabel(label)
        }
    }

    private var footer: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                if let b = m.busy {
                    if let p = m.progress { ProgressView(value: p).frame(width: 90) } else { ProgressView() }
                    Text(b).font(.compass(14, .bold)).foregroundStyle(t.ink2)
                } else {
                    Text(m.note ?? m.statusText).font(.compass(14)).foregroundStyle(m.note != nil ? t.ink : t.ink3)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            HStack(spacing: 10) {
                Spacer(minLength: 0)
                if m.busy != nil && m.cancellable {
                    Button("Cancel") { m.cancelWork() }.buttonStyle(.key)
                } else {
                    Button(m.armed ? "Discard changes?" : "Cancel") { askClose() }.buttonStyle(.key).disabled(m.busy != nil)
                }
                Button("Save as new version") { m.save { dismiss() } }
                    .buttonStyle(.silver).disabled(m.busy != nil || !m.changed)
            }
        }
        .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 12)
        .background(t.panel.opacity(t.clear ? 0.6 : 1).ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(t.line).frame(height: 1) }
    }

    private func card<C: View>(_ title: String, hint: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(.compass(19, .bold))
            Text(hint).font(.compass(14)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14).island(18)
    }

    // MARK: actions

    /// Close as the desktop does: with unsaved changes the first press arms it ("Discard changes?"), the second closes.
    private func askClose() {
        if m.busy != nil { if m.cancellable { m.cancelWork() }; return }
        if m.phase == .ready && m.dirty && !m.armed { m.arm(); return }
        close()
    }
    private func close() { m.shutdown(); dismiss() }

    private func waveDrag(_ v: DragGesture.Value, _ width: CGFloat) {
        guard m.busy == nil else { return }
        let s = m.snap, w = max(1, width)
        func xOf(_ tm: Double) -> CGFloat { CGFloat((tm - s.t0) / max(0.0001, s.span)) * w }
        if drag == nil {
            let x0 = v.startLocation.x
            let dIn = abs(xOf(s.inT) - x0), dOut = abs(xOf(s.outT) - x0)
            let near = s.splits.indices.min { abs(xOf(s.splits[$0]) - x0) < abs(xOf(s.splits[$1]) - x0) }
            if min(dIn, dOut) < 26 { drag = dIn <= dOut ? .inH : .outH }
            else if let i = near, abs(xOf(s.splits[i]) - x0) < 20 { drag = .split(i) }
            else { drag = .head }
        }
        let tm = s.t0 + Double(v.location.x / w) * s.span
        switch drag {
        case .inH: m.setIn(tm)
        case .outH: m.setOut(tm)
        case .split(let i): m.moveSplit(i, to: tm)
        case .head, .none: m.scrub(tm)
        }
    }
    private func endDrag() {
        if drag == .head { m.seek(m.head) }
        if case .split = drag { m.sortSplits() }
        drag = nil
    }
    private func pinch(_ mag: CGFloat, at k: CGFloat) {
        if pinchBase == nil { pinchBase = (m.span, m.t0 + Double(k) * m.span) }
        guard let b = pinchBase else { return }
        let span = b.span / Double(max(0.05, mag))
        m.setView(b.center - Double(k) * span, span)
    }
}

// MARK: - fields

/// A time in m:ss.mmm; Return or leaving the field applies it.
private struct EditorTimeField: View {
    var label: String
    var value: Double
    var commit: (Double) -> Void
    @State private var text = ""
    @FocusState private var focus: Bool
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label.uppercased()).font(.compass(12, .bold)).foregroundStyle(t.ink3)
            TextField(label, text: $text)
                .font(.compass(17, .bold).monospacedDigit())
                .keyboardType(.numbersAndPunctuation).autocorrectionDisabled().textInputAutocapitalization(.never)
                .focused($focus).submitLabel(.done)
                .padding(.horizontal, 12).frame(height: 44).slot()
                .onSubmit(apply)
                .onChange(of: focus) { _, on in if !on { apply() } }
                .accessibilityLabel(label + " time, minutes and seconds")
        }
        .onAppear { text = edT(value) }
        .onChange(of: value) { _, v in if !focus { text = edT(v) } }
    }
    private func apply() {
        if let v = edParse(text) { commit(v) } else { text = edT(value) }
    }
}

/// A number (the target BPM); Return or leaving the field applies it.
private struct EditorNumberField: View {
    var label: String
    var value: Double
    var commit: (Double) -> Void
    @State private var text = ""
    @FocusState private var focus: Bool
    @Environment(\.theme) private var t
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label.uppercased()).font(.compass(12, .bold)).foregroundStyle(t.ink3)
            TextField(label, text: $text)
                .font(.compass(17, .bold).monospacedDigit())
                .keyboardType(.decimalPad)
                .focused($focus)
                .padding(.horizontal, 12).frame(height: 44).slot()
                // the decimal pad has no Return key: Done closes it (leaving the field applies the number)
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        Spacer()
                        Button("Done") { focus = false }.font(.compass(17, .bold))
                    }
                }
                .onSubmit(apply)
                .onChange(of: focus) { _, on in if !on { apply() } }
        }
        .onAppear { text = edNum(value, 2) }
        .onChange(of: value) { _, v in if !focus { text = edNum(v, 2) } }
    }
    private func apply() {
        if let v = Double(text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")), v.isFinite { commit(v) }
        text = edNum(value, 2)
    }
}

// MARK: - model

@MainActor final class EditorModel: ObservableObject {
    enum Phase: Equatable { case loading(String), ready, failed(String) }
    struct Snap { var t0, span, dur, inT, outT, head: Double; var splits: [Double] }

    @Published var phase: Phase = .loading("Reading the song…")
    @Published var inT = 0.0
    @Published var outT = 0.0
    @Published var head = 0.0
    @Published var splits: [Double] = []
    @Published var linked = false
    @Published var semi = 0.0
    @Published var tempo = 1.0
    @Published var t0 = 0.0
    @Published var span = 1.0
    @Published var playing = false
    @Published var busy: String?
    @Published var progress: Double?
    @Published var cancellable = false
    @Published var note: String?
    @Published var armed = false

    private(set) var wave: EditorWave?
    private(set) var dur = 0.0
    private(set) var title = ""
    private(set) var versionName = "Original"
    private(set) var bpm: Double?

    private var track: Track?
    private var col: Col?
    /// The decoded song (held by the wave, which is safe to hand to background work).
    private var src: AVAudioPCMBuffer? { wave?.buf }
    private var sr = 44100.0
    private var srcURL: URL?
    private var ownsFile = false
    private var ext = "wav"
    private var engine: AVAudioEngine?
    private var node: AVAudioPlayerNode?
    private var pitchUnit: AVAudioUnitTimePitch?
    private var speedUnit: AVAudioUnitVarispeed?
    private var playFile: AVAudioFile?
    private var playFrom = 0.0
    private var gen = 0
    private var timer: Timer?
    private var flag = EditorCancel()
    private var noteGen = 0
    private var closed = false

    var snap: Snap { Snap(t0: t0, span: span, dur: dur, inT: inT, outT: outT, head: head, splits: splits) }
    var trimmed: Bool { src != nil && (inT > 0.0005 || outT < dur - 0.0005) }
    var ident: Bool { linked ? abs(tempo - 1) < 1e-4 : (abs(semi) < 1e-4 && abs(tempo - 1) < 1e-4) }
    var changed: Bool { trimmed || !ident }
    var dirty: Bool { changed || !splits.isEmpty }
    var statusText: String {
        changed ? "Play to listen. Save renders the result and adds it as a new version."
                : "Nothing to save yet. Trim, or change key or tempo."
    }

    // MARK: open and close

    func open(track t: Track, col c: Col?) async {
        guard track == nil, !closed else { return }
        track = t; col = c; title = t.title; bpm = t.bpm
        versionName = t.versions.first { $0.id == t.fileKey }?.name ?? "Original"
        Player.shared.pause()
        if c?.isCollab == true || c?.archived == true { phase = .failed("This song cannot be edited here. It is read only."); return }
        do {
            let url = try await fetch(t)
            if closed { return }
            let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
            if size > 400_000_000 { phase = .failed("This file is too big to edit here."); return }
            phase = .loading("Reading the song…")
            let w: EditorWave
            do { w = try await Task.detached(priority: .userInitiated) { () throws -> EditorWave in let b = try EditorDSP.load(url); return EditorWave(b) }.value }
            catch { phase = .failed("Compass Music Player cannot read the audio in " + t.title + "."); return }
            if closed { return }
            wave = w; sr = w.sr; dur = Double(w.n) / w.sr
            srcURL = url; ext = url.pathExtension.lowercased()
            inT = 0; outT = dur; head = 0; t0 = 0; span = max(0.02, dur)
            makeEngine()
            phase = .ready
        } catch let e as API.Failure where e.status == 404 && e.message == "This song is not in your cloud yet." {
            phase = .failed(e.message) // written by fetch below
        } catch {
            phase = .failed(FeedAPI.message(error, fallback: "The song could not be opened for editing. Please try again."))
        }
    }

    /// The song's file: the saved copy on this phone, or the original from the cloud (never the small streaming copy).
    private func fetch(_ t: Track) async throws -> URL {
        let key = t.fileKey
        if let f = Offline.shared.file(key) ?? LocalFiles.file(key) { return f } // saved, or kept on this iPhone (no account)
        phase = .loading("Getting the file…")
        guard let u = await Library.shared.links([key])[key] else { throw API.Failure(message: "This song is not in your cloud yet.", status: 404) }
        let (tmp, resp) = try await URLSession.shared.download(from: u)
        var e = (resp.suggestedFilename as NSString?)?.pathExtension.lowercased() ?? ""
        if e.isEmpty { e = (t.versions.first { $0.id == key }?.ext ?? t.ext).lowercased() }
        if e.isEmpty { e = "mp3" }
        let dst = FileManager.default.temporaryDirectory.appendingPathComponent("edit-src-" + UUID().uuidString + "." + e)
        try FileManager.default.moveItem(at: tmp, to: dst)
        ownsFile = true
        return dst
    }

    /// Everything stops and the downloaded copy goes.
    func shutdown() {
        guard !closed else { return }
        closed = true
        flag.on = true
        stopNode()
        engine?.stop(); engine = nil; node = nil; pitchUnit = nil; speedUnit = nil; playFile = nil
        if ownsFile, let u = srcURL { try? FileManager.default.removeItem(at: u) }
        wave = nil
    }

    func arm() {
        armed = true
        say("You have changes that are not saved. Close again to discard them.")
        Task { try? await Task.sleep(nanoseconds: 4_000_000_000); armed = false }
    }

    /// A short message in the footer, for about four seconds.
    func say(_ s: String) {
        note = s; noteGen += 1; let g = noteGen
        Task { try? await Task.sleep(nanoseconds: 4_000_000_000); if noteGen == g { note = nil } }
    }

    // MARK: listening (AVAudioEngine: the file, then time pitch, then varispeed)

    private func makeEngine() {
        guard let url = srcURL, let f = try? AVAudioFile(forReading: url) else { return }
        let e = AVAudioEngine(), n = AVAudioPlayerNode(), p = AVAudioUnitTimePitch(), v = AVAudioUnitVarispeed()
        e.attach(n); e.attach(p); e.attach(v)
        e.connect(n, to: p, format: f.processingFormat)
        e.connect(p, to: v, format: f.processingFormat)
        e.connect(v, to: e.mainMixerNode, format: f.processingFormat)
        e.prepare()
        engine = e; node = n; pitchUnit = p; speedUnit = v; playFile = f
        applyParams()
    }

    private func applyParams() {
        guard let p = pitchUnit, let v = speedUnit else { return }
        if linked { p.rate = 1; p.pitch = 0; v.rate = Float(tempo) }
        else { p.rate = Float(tempo); p.pitch = Float(semi * 100); v.rate = 1 }
    }

    func toggle() { if playing { stopNode() } else { play(from: head) } }

    func play(from s0: Double) {
        guard let e = engine, let n = node, let f = playFile, busy == nil else { return }
        stopNode()
        var s = s0
        if s >= outT - 0.02 || s < inT { s = inT }
        let a = AVAudioFramePosition(s * sr), b = min(f.length, AVAudioFramePosition(outT * sr))
        guard b > a else { return }
        do {
            try AVAudioSession.sharedInstance().setActive(true)
            if !e.isRunning { try e.start() }
        } catch { say("Playback could not start. Please try again."); return }
        Player.shared.pause()
        applyParams()
        gen += 1; let g = gen, me = self
        n.scheduleSegment(f, startingFrame: a, frameCount: AVAudioFrameCount(b - a), at: nil, completionCallbackType: .dataPlayedBack) { _ in
            Task { @MainActor in me.finished(g) }
        }
        n.play()
        playFrom = s; head = s; playing = true
        startTimer()
    }

    private func finished(_ g: Int) {
        guard g == gen else { return }
        playing = false; head = outT; stopTimer()
    }

    private func stopNode() {
        gen += 1
        node?.stop()
        playing = false
        stopTimer()
    }

    private func startTimer() {
        stopTimer()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
    }
    private func stopTimer() { timer?.invalidate(); timer = nil }

    private func tick() {
        guard playing, let n = node, let nt = n.lastRenderTime, let pt = n.playerTime(forNodeTime: nt), pt.sampleRate > 0 else { return }
        head = min(outT, playFrom + Double(pt.sampleTime) / pt.sampleRate)
        if head > t0 + span || head < t0 { setView(head - span * 0.1, span) }
    }

    /// Moves the playhead; playing goes on from there.
    func seek(_ s: Double) {
        head = min(dur, max(0, s))
        if playing { play(from: head) }
    }
    /// Moves the playhead while a finger drags it (playback picks it up when the finger lifts).
    func scrub(_ s: Double) { head = min(dur, max(0, s)) }

    // MARK: trim, split, key and tempo

    func setIn(_ s: Double) { inT = min(max(0, s), outT - 0.01) }
    func setOut(_ s: Double) { outT = max(min(dur, s), inT + 0.01) }

    func autoTrim() {
        guard let b = src, let d = b.floatChannelData else { return }
        let n = Int(b.frameLength), chs = Int(b.format.channelCount), thr = Float(pow(10, -50.0 / 20))
        var first = -1, last = -1
        outer: for i in 0..<n { for c in 0..<chs where abs(d[c][i]) > thr { first = i; break outer } }
        guard first >= 0 else { say("This song is quieter than -50 dBFS all the way through, so there is nothing to trim to."); return }
        outer2: for i in stride(from: n - 1, through: first, by: -1) { for c in 0..<chs where abs(d[c][i]) > thr { last = i; break outer2 } }
        inT = Double(first) / sr; outT = min(dur, Double(last + 1) / sr)
        say("Trimmed " + String(format: "%.2f", inT) + " s from the start and " + String(format: "%.2f", dur - outT) + " s from the end.")
    }

    func addSplit() {
        let s = head
        if s <= inT + 0.02 || s >= outT - 0.02 { say("Put the playhead inside the kept part to add a split point."); return }
        if splits.contains(where: { abs($0 - s) < 0.02 }) { return }
        splits.append(s); splits.sort()
    }
    func removeSplit(_ i: Int) { if splits.indices.contains(i) { splits.remove(at: i) } }
    func clearSplits() { splits = [] }
    func moveSplit(_ i: Int, to s: Double) { if splits.indices.contains(i) { splits[i] = min(max(s, inT + 0.02), outT - 0.02) } }
    func sortSplits() { splits.sort() }

    /// The desktop's aeSetKT: linked, the two move together (tempo = 2^(semitones / 12)).
    func setKT(semi s: Double? = nil, tempo tp: Double? = nil, linked l: Bool? = nil) {
        if let l { linked = l }
        if let s, s.isFinite { semi = min(12, max(-12, s)) }
        if let tp, tp.isFinite { tempo = min(2, max(0.5, tp)) }
        if linked {
            if tp != nil && s == nil { semi = 12 * log2(tempo) } else { tempo = min(2, max(0.5, pow(2, semi / 12))) }
        }
        applyParams()
    }

    // MARK: view

    func setView(_ a: Double, _ s: Double) {
        let sp = min(max(s, min(dur, 0.02)), max(dur, 0.02))
        span = sp; t0 = min(max(0, a), max(0, dur - sp))
    }
    func zoom(_ f: Double) { let c = t0 + span / 2, s = span * f; setView(c - s / 2, s) }
    func fit() { setView(0, dur) }
    func zoomSelection() { let s = max(0.02, outT - inT), mg = s * 0.04; setView(inT - mg, s + 2 * mg) }

    // MARK: save and split

    func cancelWork() { flag.on = true }

    /// The desktop's version name: Trimmed, +2 st, 110% tempo (or 110% speed when linked).
    private func versionLabel() -> String {
        var parts: [String] = []
        if trimmed { parts.append("Trimmed") }
        if !ident {
            if linked { parts.append(String(Int((tempo * 100).rounded())) + "% speed") }
            else {
                if abs(semi) > 1e-4 { parts.append((semi > 0 ? "+" : "") + edNum(semi, 1) + " st") }
                if abs(tempo - 1) > 1e-4 { parts.append(edNum(tempo * 100, 1) + "% tempo") }
            }
        }
        return parts.isEmpty ? "Edited" : parts.joined(separator: ", ")
    }
    private var bits: Int { ["wav", "flac", "aif", "aiff"].contains(ext) ? 24 : 16 }

    func save(_ done: @escaping () -> Void) {
        guard busy == nil, let box = wave, let t = track else { return }
        let src = box.buf
        if !changed { say("Nothing to save yet. Trim, or change key or tempo first."); return }
        stopNode()
        let a = Int((inT * sr).rounded(.down)), b = min(Int(src.frameLength), Int((outT * sr).rounded(.up)))
        let semi = self.semi, tempo = self.tempo, linked = self.linked, plain = ident, bits = self.bits, name = versionLabel()
        let f = EditorCancel(); flag = f
        let me = self
        let report: @Sendable (Double) -> Void = { p in Task { @MainActor in me.progress = p } }
        busy = plain ? "Saving…" : "Rendering…"; progress = plain ? nil : 0; cancellable = !plain
        Task {
            do {
                let (url, d) = try await Task.detached(priority: .userInitiated) { () throws -> (URL, Double) in
                    guard var buf = EditorDSP.slice(box.buf, a, b, fade: true) else { throw EditorDSP.failure("The audio could not be rendered.") }
                    if !plain { buf = try EditorDSP.render(buf, semi: semi, tempo: tempo, linked: linked, cancel: f, progress: report) }
                    let url = FileManager.default.temporaryDirectory.appendingPathComponent("edit-" + UUID().uuidString + ".wav")
                    try EditorDSP.writeWAV(buf, bits: bits, to: url)
                    return (url, Double(buf.frameLength) / buf.format.sampleRate)
                }.value
                busy = Library.shared.guest ? "Saving the new version…" : "Uploading the new version…"; progress = nil; cancellable = false
                try await Library.shared.addVersion(of: t, file: url, name: name, dur: d)
                try? FileManager.default.removeItem(at: url)
                busy = nil
                shutdown(); done()
            } catch {
                busy = nil; progress = nil; cancellable = false
                if error is CancellationError { say("Cancelled.") } else { say(FeedAPI.message(error, fallback: "The new version was not saved. Please try again.")) }
            }
        }
    }

    /// Split: every part (from the start tab, through each split point, to the end tab) becomes a real song with its own
    /// file, named "Title (Part n)", in the same place as this song (the tracklist, Undesignated, Instrumentals, or the
    /// library only), right after it on the tracklist. This song stays as it is.
    func split(_ done: @escaping () -> Void) {
        guard busy == nil, !splits.isEmpty, let box = wave, let t = track else { return }
        stopNode()
        let cuts = [inT] + splits.sorted() + [outT], sr = self.sr, bits = self.bits
        busy = "Splitting…"; progress = nil; cancellable = false
        Task {
            do {
                let parts = try await Task.detached(priority: .userInitiated) { () throws -> [(URL, Double)] in
                    var out: [(URL, Double)] = []
                    for i in 0..<(cuts.count - 1) {
                        let a = Int((cuts[i] * sr).rounded()), b = Int((cuts[i + 1] * sr).rounded())
                        guard let buf = EditorDSP.slice(box.buf, a, b, fade: true) else { throw EditorDSP.failure("The audio could not be split.") }
                        let url = FileManager.default.temporaryDirectory.appendingPathComponent("part-" + UUID().uuidString + ".wav")
                        try EditorDSP.writeWAV(buf, bits: bits, to: url)
                        out.append((url, Double(buf.frameLength) / sr))
                    }
                    return out
                }.value
                let lib = Library.shared
                let c = col.flatMap { lib.col($0.id) } ?? col
                let place: String = c.map { $0.cuts.contains(t.id) ? "cuts" : $0.inst.contains(t.id) ? "inst" : "tracks" } ?? "tracks"
                var made: [String] = []
                for (i, p) in parts.enumerated() {
                    busy = (lib.guest ? "Saving part " : "Uploading part ") + "\(i + 1) of \(parts.count)…"
                    let id = try await lib.addSong(file: p.0, title: t.title + " (Part \(i + 1))", artist: t.artist, dur: p.1, to: c?.id, place: place, reload: false)
                    made.append(id)
                    try? FileManager.default.removeItem(at: p.0)
                }
                if let c, place == "tracks", let i = c.tracks.firstIndex(of: t.id) {
                    var order = c.tracks.filter { !made.contains($0) }
                    order.insert(contentsOf: made, at: min(i + 1, order.count))
                    try await Edits.send([["op": "reorder", "colId": c.id, "order": order]])
                }
                await lib.load()
                busy = nil
                shutdown(); done()
            } catch {
                busy = nil
                await Library.shared.load()
                say(FeedAPI.message(error, fallback: "The split did not finish. Please try again."))
            }
        }
    }
}

/// Stop work in progress (rendering checks it between blocks).
final class EditorCancel: @unchecked Sendable { var on = false }

// MARK: - audio

/// Peaks for drawing: the loudest sample of every block of 256; the samples themselves when zoomed in far.
final class EditorWave: @unchecked Sendable {
    static let block = 256
    let n: Int
    let sr: Double
    let pk: [Float]
    let peak: Float
    /// The samples themselves (32-bit float, at most two channels). Only read after loading.
    let buf: AVAudioPCMBuffer

    init(_ b: AVAudioPCMBuffer) {
        let n = Int(b.frameLength), B = EditorWave.block, nb = max(1, (n + B - 1) / B), chs = Int(b.format.channelCount)
        var p = [Float](repeating: 0, count: nb)
        if let d = b.floatChannelData {
            for c in 0..<chs {
                let x = d[c]
                for k in 0..<nb {
                    let s1 = min(n, (k + 1) * B)
                    var m = p[k]
                    var i = k * B
                    while i < s1 { let v = abs(x[i]); if v > m { m = v }; i += 1 }
                    p[k] = m
                }
            }
        }
        self.n = n; sr = b.format.sampleRate; pk = p; peak = p.max() ?? 0; buf = b
    }

    func peak(_ s0: Int, _ s1: Int) -> Float {
        let a = max(0, s0), b = min(n, max(a + 1, s1))
        guard a < n else { return 0 }
        if b - a < EditorWave.block * 4, let d = buf.floatChannelData {
            var m: Float = 0
            for c in 0..<Int(buf.format.channelCount) { let x = d[c]; var i = a; while i < b { let v = abs(x[i]); if v > m { m = v }; i += 1 } }
            return m
        }
        let b0 = a / EditorWave.block, b1 = min(pk.count, (b + EditorWave.block - 1) / EditorWave.block)
        var m: Float = 0
        var k = b0
        while k < b1 { if pk[k] > m { m = pk[k] }; k += 1 }
        return m
    }
}

enum EditorDSP {
    static func failure(_ s: String) -> API.Failure { API.Failure(message: s, status: 0) }

    /// The whole song as 32-bit float, at most two channels (as the desktop's editor reads it).
    static func load(_ url: URL) throws -> AVAudioPCMBuffer {
        let f = try AVAudioFile(forReading: url)
        let fmt = f.processingFormat
        guard f.length > 0, let full = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(f.length)) else { throw failure("The file is empty.") }
        try f.read(into: full)
        guard full.frameLength > 0 else { throw failure("The file is empty.") }
        if fmt.channelCount <= 2 { return full }
        guard let two = AVAudioFormat(standardFormatWithSampleRate: fmt.sampleRate, channels: 2),
              let out = AVAudioPCMBuffer(pcmFormat: two, frameCapacity: full.frameLength),
              let s = full.floatChannelData, let d = out.floatChannelData else { throw failure("The file could not be read.") }
        out.frameLength = full.frameLength
        for c in 0..<2 { d[c].update(from: s[c], count: Int(full.frameLength)) }
        return out
    }

    /// Samples a..<b, with 3 ms fades where the cut is inside the song (the desktop's aeSlice).
    static func slice(_ s: AVAudioPCMBuffer, _ a0: Int, _ b0: Int, fade: Bool) -> AVAudioPCMBuffer? {
        let len = Int(s.frameLength), a = max(0, min(a0, len)), b = max(a, min(b0, len)), n = b - a
        guard n > 0, let o = AVAudioPCMBuffer(pcmFormat: s.format, frameCapacity: AVAudioFrameCount(n)),
              let src = s.floatChannelData, let dst = o.floatChannelData else { return nil }
        o.frameLength = AVAudioFrameCount(n)
        let f = min(Int((s.format.sampleRate * 0.003).rounded()), n / 2)
        for c in 0..<Int(s.format.channelCount) {
            let d = dst[c]
            d.update(from: src[c] + a, count: n)
            if fade && f > 1 {
                if a > 0 { for i in 0..<f { d[i] *= Float(i) / Float(f) } }
                if b < len { for i in 0..<f { d[n - 1 - i] *= Float(i) / Float(f) } }
            }
        }
        return o
    }

    /// Key and tempo, rendered offline through the same units the preview plays through.
    static func render(_ seg: AVAudioPCMBuffer, semi: Double, tempo: Double, linked: Bool, cancel: EditorCancel, progress: @escaping @Sendable (Double) -> Void) throws -> AVAudioPCMBuffer {
        let fmt = seg.format, sr = fmt.sampleRate, ch = Int(fmt.channelCount)
        let e = AVAudioEngine(), n = AVAudioPlayerNode(), p = AVAudioUnitTimePitch(), v = AVAudioUnitVarispeed()
        e.attach(n); e.attach(p); e.attach(v)
        e.connect(n, to: p, format: fmt)
        e.connect(p, to: v, format: fmt)
        e.connect(v, to: e.mainMixerNode, format: fmt)
        if linked { p.rate = 1; p.pitch = 0; v.rate = Float(tempo) } else { p.rate = Float(tempo); p.pitch = Float(semi * 100); v.rate = 1 }
        try e.enableManualRenderingMode(.offline, format: fmt, maximumFrameCount: 4096)
        try e.start()
        defer { n.stop(); e.stop() }
        n.scheduleBuffer(seg, at: nil, options: [], completionHandler: nil)
        n.play()
        let want = max(1, Int((Double(seg.frameLength) / tempo).rounded()))
        var skip = max(0, Int(((p.latency + v.latency) * sr).rounded()))
        guard let out = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(want)),
              let chunk = AVAudioPCMBuffer(pcmFormat: e.manualRenderingFormat, frameCapacity: e.manualRenderingMaximumFrameCount) else { throw failure("The audio could not be rendered.") }
        var made = 0, shown = -1
        while made < want {
            if cancel.on { throw CancellationError() }
            let ask = AVAudioFrameCount(min(Int(chunk.frameCapacity), want - made + skip))
            let st = try e.renderOffline(ask, to: chunk)
            guard st == .success else { throw failure("The audio could not be rendered.") }
            let got = Int(chunk.frameLength)
            if got == 0 { break }
            var from = 0
            if skip > 0 { let k = min(skip, got); skip -= k; from = k }
            let take = min(got - from, want - made)
            if take > 0, let s = chunk.floatChannelData, let d = out.floatChannelData {
                for c in 0..<ch { (d[c] + made).update(from: s[c] + from, count: take) }
            }
            made += max(0, take)
            let pc = made * 100 / want
            if pc != shown { shown = pc; progress(Double(made) / Double(want)) }
        }
        out.frameLength = AVAudioFrameCount(made)
        return out
    }

    /// A WAV file (16-bit, or 24-bit when the source was lossless, as the desktop's aeBits).
    static func writeWAV(_ b: AVAudioPCMBuffer, bits: Int, to url: URL) throws {
        let s: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: b.format.sampleRate, AVNumberOfChannelsKey: Int(b.format.channelCount),
                                AVLinearPCMBitDepthKey: bits, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]
        let f = try AVAudioFile(forWriting: url, settings: s, commonFormat: .pcmFormatFloat32, interleaved: false)
        try f.write(from: b)
        // the file is finished when `f` goes away at the end of this function
    }
}

// MARK: - drawing

enum EditorDraw {
    /// The time ruler: a labelled tick about every 70 points, and five small ones between.
    static func ruler(_ ctx: GraphicsContext, _ size: CGSize, _ s: EditorModel.Snap, _ t: Theme) {
        guard s.span > 0, size.width > 0 else { return }
        let steps: [Double] = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
        let pxs = Double(size.width) / s.span
        let st = steps.first { $0 * pxs >= 70 } ?? 600
        let dec = st < 0.1 ? 2 : st < 1 ? 1 : 0
        var ticks = Path(), small = Path()
        var tm = (s.t0 / st).rounded(.up) * st
        while tm <= s.t0 + s.span {
            let x = CGFloat((tm - s.t0) * pxs)
            ticks.move(to: CGPoint(x: x, y: size.height * 0.6)); ticks.addLine(to: CGPoint(x: x, y: size.height))
            ctx.draw(Text(edT(tm, dec)).font(.compass(11, .bold).monospacedDigit()).foregroundColor(t.ink3), at: CGPoint(x: x + 3, y: size.height * 0.32), anchor: .leading)
            tm += st
        }
        let sub = st / 5
        tm = (s.t0 / sub).rounded(.up) * sub
        while tm <= s.t0 + s.span {
            let x = CGFloat((tm - s.t0) * pxs)
            small.move(to: CGPoint(x: x, y: size.height * 0.8)); small.addLine(to: CGPoint(x: x, y: size.height))
            tm += sub
        }
        ctx.stroke(ticks, with: .color(t.ink3), lineWidth: 1)
        ctx.stroke(small, with: .color(t.ink3.opacity(0.5)), lineWidth: 1)
    }

    /// The mirrored waveform: the kept part bright, the trimmed parts dim and hatched; the trim tabs, the split points and
    /// the playhead on top.
    static func wave(_ ctx: GraphicsContext, _ size: CGSize, _ s: EditorModel.Snap, _ w: EditorWave, _ t: Theme) {
        guard s.span > 0, size.width > 0 else { return }
        let W = size.width, H = size.height, mid = H / 2
        let gain = 0.94 / Double(max(0.2, w.peak))
        func xOf(_ tm: Double) -> CGFloat { CGFloat((tm - s.t0) / s.span) * W }
        ctx.fill(Path(CGRect(x: 0, y: mid - 0.5, width: W, height: 1)), with: .color(t.line))
        var keep = Path(), cut = Path()
        let cols = Int(W.rounded(.up))
        for x in 0..<cols {
            let ta = s.t0 + Double(x) / Double(W) * s.span, tb = s.t0 + Double(x + 1) / Double(W) * s.span
            if tb < 0 || ta > s.dur { continue }
            let pk = Double(w.peak(Int(ta * w.sr), Int((tb * w.sr).rounded(.up))))
            let h = CGFloat(max(0.5, pk * gain * Double(mid)))
            let r = CGRect(x: CGFloat(x), y: mid - h, width: 1, height: h * 2)
            let c = (ta + tb) / 2
            if c >= s.inT && c <= s.outT { keep.addRect(r) } else { cut.addRect(r) }
        }
        ctx.fill(cut, with: .color(t.ink3.opacity(0.45)))
        ctx.fill(keep, with: .color(t.ink))
        // hatch over the trimmed parts
        func hatch(_ x0: CGFloat, _ x1: CGFloat) {
            let a = max(0, x0), b = min(W, x1)
            guard b - a >= 1 else { return }
            var c2 = ctx
            c2.clip(to: Path(CGRect(x: a, y: 0, width: b - a, height: H)))
            var p = Path()
            var x = a - H
            while x < b + H { p.move(to: CGPoint(x: x, y: H)); p.addLine(to: CGPoint(x: x + H, y: 0)); x += 8 }
            c2.stroke(p, with: .color(t.ink3.opacity(0.35)), lineWidth: 1.2)
        }
        hatch(0, xOf(s.inT))
        hatch(xOf(s.outT), W)
        // split points
        for sp in s.splits {
            let x = xOf(sp)
            guard x >= -2 && x <= W + 2 else { continue }
            var p = Path(); p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: H))
            ctx.stroke(p, with: .color(t.ink2), style: StrokeStyle(lineWidth: 2, dash: [5, 4]))
            ctx.fill(Path(ellipseIn: CGRect(x: x - 5, y: H - 12, width: 10, height: 10)), with: .color(t.ink2))
        }
        // trim tabs: the start's tab sits inside the kept part on the right, the end's on the left
        for (tm, right) in [(s.inT, true), (s.outT, false)] {
            let x = xOf(tm)
            guard x >= -20 && x <= W + 20 else { continue }
            ctx.fill(Path(CGRect(x: x - 1, y: 0, width: 2, height: H)), with: .color(t.ink))
            let tab = CGRect(x: right ? x : x - 18, y: 0, width: 18, height: 30)
            ctx.fill(Path(roundedRect: tab, cornerRadius: 5), with: .color(t.ink))
            var grip = Path()
            for k in 0..<3 { let y = tab.minY + 10 + CGFloat(k) * 5; grip.move(to: CGPoint(x: tab.minX + 5, y: y)); grip.addLine(to: CGPoint(x: tab.maxX - 5, y: y)) }
            ctx.stroke(grip, with: .color(t.bg), lineWidth: 1.5)
        }
        // the playhead
        let hx = xOf(s.head)
        if hx >= -2 && hx <= W + 2 {
            ctx.fill(Path(CGRect(x: hx - 1, y: 0, width: 2, height: H)), with: .color(t.danger))
            var tri = Path()
            tri.move(to: CGPoint(x: hx - 6, y: H)); tri.addLine(to: CGPoint(x: hx + 6, y: H)); tri.addLine(to: CGPoint(x: hx, y: H - 8)); tri.closeSubpath()
            ctx.fill(tri, with: .color(t.danger))
        }
    }
}

// MARK: - time text

/// m:ss.mmm (the desktop's aeT).
func edT(_ s0: Double, _ d: Int = 3) -> String {
    let s = max(0, s0.isFinite ? s0 : 0)
    var m = Int(s / 60)
    let p = pow(10, Double(d))
    var r = ((s - Double(m) * 60) * p).rounded() / p
    if r >= 60 { r -= 60; m += 1 }
    return d == 0 ? String(format: "%d:%02d", m, Int(r)) : String(format: "%d:%0\(d + 3).\(d)f", m, r)
}

/// "1:02.5", "62.5" or "0:01:02.5" in seconds (the desktop's aeParse).
func edParse(_ str: String) -> Double? {
    let s = str.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
    guard !s.isEmpty else { return nil }
    let parts = s.split(separator: ":", omittingEmptySubsequences: false)
    guard parts.count <= 3 else { return nil }
    var v = 0.0
    for x in parts { guard let n = Double(x), n.isFinite, n >= 0 else { return nil }; v = v * 60 + n }
    return v
}

/// A number with at most `d` decimals and no trailing zeros.
func edNum(_ v: Double, _ d: Int) -> String {
    let p = pow(10, Double(d))
    let r = (v * p).rounded() / p
    return String(format: "%g", r == 0 ? 0 : r)
}
