import SwiftUI
import AVFoundation
import AudioToolbox

/// Edit audio (owner, Dec 10): one sheet with a Trim page and a Stems page, switched at the bottom. Trim: a strip of
/// the whole song whose box is the kept part (drag the box to move it; it never zooms and grows or shrinks with the
/// trim), the trimmer under it (pinch to zoom; the IN and OUT grips trim, a drag inside moves the needle, a double tap
/// keeps the whole song again), then to IN, play and loop, then speed, pitch and gain. Stems: the whole song and the four
/// stem strips. Save at the top right: a new version or a new song; Export section shares the kept part as a WAV.
/// The colours come from the project's own (the wash), in every theme.
struct EditorView: View {
    var track: Track
    var col: Col?
    init(track: Track, col: Col?) { self.track = track; self.col = col }

    @ObservedObject private var store = ThemeStore.shared
    @ObservedObject private var wash = Wash.shared
    @StateObject private var m = EditorModel()
    @Environment(\.dismiss) private var dismiss
    private var t: Theme { store.theme }

    enum Page: Hashable { case trim, stems }
    @State private var page = Page.trim
    @State private var spanBase: Double?
    @State private var drag: Grip?
    @State private var boxFrom: (inT: Double, x: CGFloat)?
    @State private var wasPlaying = false
    @State private var lastTap = Date.distantPast
    @State private var details = false
    @State private var shareURL: URL?
    enum Grip { case inH, outH, head, miss }

    /// The project's colour, light enough to read on the dark sheet (dark enough on the light one).
    private var ac: Color { t.dark ? wash.c1.mix(0.55, with: .white) : wash.c1.mix(0.7, with: .black) }
    /// The four stems' colours, all from the project's two colours.
    private var stemColors: [Color] {
        let w: Color = t.dark ? .white : .black
        return [wash.c1.mix(0.85, with: w), wash.c2.mix(0.6, with: w), wash.c1.mix(0.4, with: w), wash.c1.mix(0.5, with: wash.c2).mix(0.75, with: w)]
    }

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
                    VStack(spacing: 12) {
                        if page == .trim { trimPage } else { stemsPage }
                        Spacer(minLength: 0)
                        status
                        Segmented(items: [(Page.trim, "Trim"), (Page.stems, "Stems")], value: $page)
                            .frame(height: 42).padding(.horizontal, 16).padding(.bottom, 8)
                    }
                }
            }
        }
        .environment(\.theme, t)
        .font(.compass(17))
        .foregroundStyle(t.ink)
        .tint(ac)
        .preferredColorScheme(t.dark ? .dark : .light)
        .task { await m.open(track: Library.shared.track(track.id) ?? track, col: col.flatMap { Library.shared.col($0.id) } ?? col) }
        .onDisappear { m.shutdown() }
        .onChange(of: page) { _, p in
            // Stems plays the whole song; back on Trim the needle goes back inside the kept part
            m.whole = p == .stems
            if p == .trim && (m.head < m.inT || m.head > m.outT) { m.seek(m.inT) }
        }
        .sheet(isPresented: $details) { TrackMenuScreen(track: Library.shared.track(track.id) ?? track, col: col).environmentObject(Library.shared).compassSheet().menuDetents() }
        .sheet(item: Binding(get: { shareURL.map { ShareItem(url: $0) } }, set: { shareURL = $0?.url })) { it in
            ShareSheet(items: [it.url]) { try? FileManager.default.removeItem(at: it.url) }
        }
    }

    // MARK: header: close, the song, Save

    private var header: some View {
        VStack(spacing: 10) {
            HStack(alignment: .center, spacing: 10) {
                // with unsaved changes the first press asks, the second closes
                Button { askClose() } label: {
                    Image(systemName: m.armed ? "trash" : "xmark").font(.system(size: 16, weight: .bold))
                }
                .buttonStyle(.round(40)).accessibilityLabel(m.armed ? "Discard changes" : "Close")
                VStack(spacing: 2) {
                    Text(m.title.isEmpty ? track.title : m.title).font(.compass(18, .bold)).lineLimit(1)
                    if !subline.isEmpty { Text(subline).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1) }
                }.frame(maxWidth: .infinity)
                saveMenu
            }
            HStack(spacing: 8) {
                if let k = track.key, !k.isEmpty { chip(k) }
                if let b = m.bpm, b > 0 { chip(edNum(b, 0) + " BPM") }
                Button { details = true } label: { chip("Settings") }.buttonStyle(.plain).accessibilityLabel("Song details")
            }
        }
        .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 10)
    }
    private var subline: String {
        let album = col?.name ?? ""
        let artist = track.artist.isEmpty ? (col?.artistLine ?? "") : track.artist
        return [album, artist].filter { !$0.isEmpty }.joined(separator: " • ")
    }
    private func chip(_ s: String) -> some View {
        Text(s).font(.compass(14, .bold).monospacedDigit()).foregroundStyle(t.ink)
            .padding(.horizontal, 12).frame(height: 32)
            .compassSurface(RoundedRectangle(cornerRadius: 11, style: .continuous), theme: t)
    }

    /// Save opens its menu; a pick closes the editor once it is done.
    private var saveMenu: some View {
        Menu {
            Button { m.save(.version) { dismiss() } } label: { Label("Save as new version", systemImage: "square.and.arrow.down") }
            Button { m.save(.track(col?.id)) { dismiss() } } label: { Label("Save as new track", systemImage: "plus") }
            if page == .trim {
                Section("Export") {
                    Button { m.export { shareURL = $0 } } label: { Label("Export section", systemImage: "square.and.arrow.up") }
                    Button {} label: { Label("Export stems", systemImage: "square.3.layers.3d") }.disabled(true)
                }
            } else {
                Button {} label: { Label("Export stems", systemImage: "square.3.layers.3d") }.disabled(true)
            }
        } label: {
            Text("Save").font(.compass(16, .bold)).foregroundStyle(t.mainInk)
                .padding(.horizontal, 18).frame(height: 40)
                .compassSurface(Capsule(), theme: t, prominent: true)
        }
        .disabled(m.busy != nil || m.phase != .ready)
        .accessibilityLabel("Save")
    }

    // MARK: Trim

    private var trimPage: some View {
        VStack(spacing: 8) {
            overview.frame(height: 32)
            trimmer.frame(height: 150)
            HStack {
                Text(edT(m.inT, 1)); Spacer()
                Text(edT(m.outT - m.inT, 1)).font(.compass(17, .bold).monospacedDigit()).foregroundStyle(t.ink)
                Spacer(); Text(edT(m.outT, 1))
            }.font(.compass(13, .bold).monospacedDigit()).foregroundStyle(t.ink3)
            transport.padding(.top, 4)
            VStack(spacing: 8) {
                TickSlider(label: "Speed", value: Binding(get: { m.tempo * 100 }, set: { m.setKT(tempo: $0 / 100) }), range: 50...200, step: 1, home: 100,
                           shown: edNum(m.tempo * 100, 0) + "%", tint: ac)
                TickSlider(label: "Pitch", value: Binding(get: { m.semi }, set: { m.setKT(semi: $0) }), range: -12...12, step: 1, home: 0,
                           shown: (m.semi > 0.05 ? "+" : "") + edNum(m.semi, 0) + " st", tint: ac)
                TickSlider(label: "Gain", value: $m.fx.gain, range: -12...12, step: 0.5, home: 0,
                           shown: (m.fx.gain > 0.05 ? "+" : "") + edNum(m.fx.gain, 1) + " dB", tint: ac)
            }
            .padding(10).island(22)
        }
        .padding(.horizontal, 16)
    }

    /// The whole song, never zoomed; the box is the kept part. Drag it to move the kept part (its length stays).
    private var overview: some View {
        let w = m.wave, th = t, a = ac, s = EditorModel.Snap(t0: 0, span: max(0.02, m.dur), dur: m.dur, inT: m.inT, outT: m.outT, head: m.head)
        return GeometryReader { g in
            Canvas { ctx, size in if let w { EditorDraw.overview(ctx, size, s, w, th, a) } }
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0)
                    .onChanged { v in
                        let W = max(1, g.size.width), len = m.outT - m.inT
                        if boxFrom == nil {
                            // a touch outside the box first brings the box under the finger
                            let x0 = v.startLocation.x, xa = CGFloat(m.inT / max(0.02, m.dur)) * W, xb = CGFloat(m.outT / max(0.02, m.dur)) * W
                            if x0 < xa || x0 > xb { m.moveSelection(m.inT, m.outT, by: Double(x0 / W) * m.dur - (m.inT + len / 2)) }
                            boxFrom = (m.inT, x0); wasPlaying = m.playing; Haptic.tick()
                        }
                        if let f = boxFrom { m.moveSelection(f.inT, f.inT + len, by: Double((v.location.x - f.x) / W) * m.dur) }
                        m.follow()
                    }
                    .onEnded { _ in
                        boxFrom = nil
                        // moving the window starts the song again at its new IN (owner, Dec 10)
                        if wasPlaying || m.playing { m.play(from: m.inT) } else { m.scrub(m.inT) }
                    })
        }
        .accessibilityElement()
        .accessibilityLabel("Kept part of the song")
        .accessibilityValue(edT(m.inT, 1) + " to " + edT(m.outT, 1))
        .accessibilityAdjustableAction { d in m.moveSelection(m.inT, m.outT, by: d == .increment ? 1 : -1); m.follow() }
    }

    /// The trimmer: pinch to zoom; the grips trim; a drag inside the kept part moves the needle; a double tap keeps the
    /// whole song again.
    private var trimmer: some View {
        let w = m.wave, th = t, a = ac, paused = !m.playing
        return GeometryReader { g in
            TimelineView(.animation(minimumInterval: nil, paused: paused)) { _ in
                let s = EditorModel.Snap(t0: m.t0, span: m.span, dur: m.dur, inT: m.inT, outT: m.outT, head: m.liveHead)
                Canvas { ctx, size in if let w { EditorDraw.trimmer(ctx, size, s, w, th, a, grips: true) } }
            }
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { v in trimChanged(v, width: g.size.width) }
                .onEnded { v in trimEnded(v) })
            .simultaneousGesture(MagnifyGesture()
                .onChanged { v in
                    if spanBase == nil { spanBase = m.span }
                    let c = m.t0 + m.span / 2
                    let sp = min(max(min(2, m.dur), (spanBase ?? m.span) / Double(max(0.05, v.magnification))), max(0.02, m.dur))
                    m.setView(c - sp / 2, sp)
                }
                .onEnded { _ in spanBase = nil })
        }
        .accessibilityElement()
        .accessibilityLabel("Trim. Drag the grips at either end.")
        .accessibilityValue(edT(m.inT, 1) + " to " + edT(m.outT, 1))
    }

    private func trimChanged(_ v: DragGesture.Value, width: CGFloat) {
        let W = max(1, width), at = { (x: CGFloat) in m.t0 + Double(x / W) * m.span }
        if drag == nil {
            let x0 = v.startLocation.x, xi = CGFloat((m.inT - m.t0) / m.span) * W, xo = CGFloat((m.outT - m.t0) / m.span) * W
            // each grip answers about 12 points past its edge (it is drawn 14 wide, inside the kept part)
            if x0 > xi - 12 && x0 < xi + 26 && abs(x0 - xi) <= abs(x0 - xo) { drag = .inH; Haptic.tick() }
            else if x0 > xo - 26 && x0 < xo + 12 { drag = .outH; Haptic.tick() }
            else if x0 > xi && x0 < xo { drag = .head; wasPlaying = m.playing; if m.playing { m.toggle() } }
            else { drag = .miss }
        }
        switch drag {
        case .inH: m.setIn(at(v.location.x))
        case .outH: m.setOut(at(v.location.x))
        case .head: m.scrub(min(m.outT, max(m.inT, at(v.location.x))))
        default: break
        }
    }
    private func trimEnded(_ v: DragGesture.Value) {
        let tap = abs(v.translation.width) < 6 && abs(v.translation.height) < 6
        if tap && Date().timeIntervalSince(lastTap) < 0.32 {
            // a double tap keeps the whole song again (owner, Dec 10)
            lastTap = .distantPast; m.setIn(0); m.setOut(m.dur); m.fit(); Haptic.hold()
            if drag == .head && wasPlaying { m.play(from: m.head) }
            drag = nil; return
        }
        if tap { lastTap = Date() }
        if drag == .head { if wasPlaying { m.play(from: m.head) } else { m.seek(m.head) } }
        if drag == .inH && (m.playing || m.head < m.inT) { m.seek(m.inT) }
        drag = nil
    }

    // MARK: transport: to IN, play, loop

    private var transport: some View {
        HStack(spacing: 10) {
            Button { m.seek(page == .trim ? m.inT : 0) } label: { Image(systemName: "backward.end.fill").font(.system(size: 18, weight: .semibold)) }
                .buttonStyle(WideKey(theme: t)).accessibilityLabel("To the start")
            Button { m.toggle() } label: { PlayPauseIcon(playing: m.playing, font: .system(size: 22, weight: .semibold)) }
                .buttonStyle(WideKey(theme: t, main: true)).accessibilityLabel(m.playing ? "Pause" : "Play")
            Button { m.loop.toggle(); Haptic.tick() } label: { Image(systemName: "repeat").font(.system(size: 18, weight: .bold)) }
                .buttonStyle(WideKey(theme: t, on: m.loop ? ac : nil)).accessibilityLabel("Loop").accessibilityAddTraits(m.loop ? .isSelected : [])
        }
    }

    // MARK: Stems

    private var stemsPage: some View {
        let w = m.wave, th = t, a = ac, paused = !m.playing
        return VStack(spacing: 10) {
            GeometryReader { g in
                TimelineView(.animation(minimumInterval: nil, paused: paused)) { _ in
                    let s = EditorModel.Snap(t0: 0, span: max(0.02, m.dur), dur: m.dur, inT: 0, outT: m.dur, head: m.liveHead)
                    Canvas { ctx, size in if let w { EditorDraw.trimmer(ctx, size, s, w, th, a, grips: false) } }
                }
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0)
                    .onChanged { v in
                        if drag == nil { drag = .head; wasPlaying = m.playing; if m.playing { m.toggle() } }
                        m.scrub(Double(v.location.x / max(1, g.size.width)) * m.dur)
                    }
                    .onEnded { _ in drag = nil; if wasPlaying { m.play(from: m.head) } else { m.seek(m.head) } })
            }
            .frame(height: 150)
            .accessibilityElement().accessibilityLabel("Song position").accessibilityValue(edT(m.head) + " of " + edT(m.dur))
            transport.padding(.top, 4)
            HStack(spacing: 8) {
                ForEach(0..<4, id: \.self) { i in StemStrip(name: EditorModel.stemNames[i], color: stemColors[i], level: m.split ? 0.7 : 0, off: m.muted[i] || (m.solo != nil && m.solo != i)) { held in
                    if !m.split { m.say("Splitting into stems is not on iPhone yet."); return }
                    if held { m.solo = m.solo == i ? nil : i } else { m.muted[i].toggle() }
                } }
            }
            .padding(10).island(22)
        }
        .padding(.horizontal, 16)
    }

    // MARK: status

    @ViewBuilder private var status: some View {
        if let b = m.busy {
            HStack(spacing: 10) {
                if let p = m.progress { ProgressView(value: p).frame(width: 90) } else { ProgressView() }
                Text(b).font(.compass(14, .bold)).foregroundStyle(t.ink2)
                if m.cancellable { Button("Cancel") { m.cancelWork() }.buttonStyle(.key) }
            }.padding(.horizontal, 16)
        } else if let n = m.note {
            Text(n).font(.compass(14)).foregroundStyle(t.ink).multilineTextAlignment(.center).padding(.horizontal, 16)
        }
    }

    // MARK: actions

    private func askClose() {
        if m.busy != nil { if m.cancellable { m.cancelWork() }; return }
        if m.phase == .ready && m.dirty && !m.armed { m.arm(); return }
        close()
    }
    private func close() { m.shutdown(); dismiss() }
}

private struct ShareItem: Identifiable { let url: URL; var id: String { url.path } }

/// The transport's wide keys: a rounded block, the main one (play) silver, an on key ringed in the project's colour.
struct WideKey: ButtonStyle {
    var theme: Theme
    var main = false
    var on: Color? = nil
    func makeBody(configuration c: Configuration) -> some View {
        let t = theme, pressed = c.isPressed, shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return c.label
            .foregroundStyle(main ? t.mainInk : (on ?? t.ink))
            .frame(maxWidth: .infinity).frame(height: 52)
            .compassSurface(shape, theme: t, prominent: main, pressed: pressed)
            .overlay(shape.strokeBorder(on ?? .clear, lineWidth: 1.5))
            .contentShape(shape)
            .scaleEffect(pressed ? 0.95 : 1)
            .animation(pressed ? .spring(duration: 0.12) : .spring(duration: 0.3, bounce: 0.4), value: pressed)
            .onChange(of: pressed) { _, down in if down { Haptic.tap() } }
    }
}

/// One stem: a tall strip in its colour with a level ladder and its name. Tap mutes; press and hold solos.
struct StemStrip: View {
    var name: String
    var color: Color
    var level: Double
    var off: Bool
    var act: (Bool) -> Void
    @Environment(\.theme) private var t
    var body: some View {
        let c: Color = off ? t.ink3.opacity(0.5) : color
        VStack(spacing: 0) {
            Capsule().fill(c).frame(height: 4).padding(.horizontal, 12).padding(.top, 10)
            Spacer(minLength: 8)
            VStack(spacing: 6) {
                ForEach(0..<11, id: \.self) { k in
                    let lit: Bool = Double(11 - k) <= level * 11
                    Capsule().fill(lit ? c : t.ink3.opacity(0.25)).frame(width: 18, height: 3)
                }
            }
            Spacer(minLength: 8)
            VStack(spacing: 5) {
                Text(name).font(.compass(12, .bold)).foregroundStyle(off ? t.ink3 : t.ink).lineLimit(1).minimumScaleFactor(0.7)
                Circle().fill(off ? t.ink3.opacity(0.4) : color).frame(width: 7, height: 7)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 7)
            .background(RoundedRectangle(cornerRadius: 11, style: .continuous).fill(Color.black.opacity(0.22)))
            .padding(5)
        }
        .frame(maxWidth: .infinity).frame(height: 200)
        .compassSurface(RoundedRectangle(cornerRadius: 16, style: .continuous), theme: t)
        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .onTapGesture { Haptic.tick(); act(false) }
        .onLongPressGesture(minimumDuration: 0.4) { Haptic.hold(); act(true) }
        .accessibilityElement().accessibilityLabel(name).accessibilityValue(off ? "Muted" : "On")
        .accessibilityAddTraits(.isButton).accessibilityHint("Tap to mute. Press and hold to solo.")
    }
}

/// A row slider with tick marks, as in the reference: the name on the left, the value on the right, a line for the
/// thumb. Drag anywhere on it; a double tap puts it back.
struct TickSlider: View {
    var label: String
    @Binding var value: Double
    var range: ClosedRange<Double>
    var step: Double
    var home: Double
    var shown: String
    var tint: Color? = nil
    @Environment(\.theme) private var t
    @State private var from: Double?
    var body: some View {
        HStack(spacing: 10) {
            Text(label).font(.compass(15, .bold)).foregroundStyle(t.ink2).frame(width: 82, alignment: .leading)
            GeometryReader { g in
                let W = g.size.width, k = CGFloat((value - range.lowerBound) / (range.upperBound - range.lowerBound))
                ZStack(alignment: .leading) {
                    HStack(spacing: 0) {
                        ForEach(0..<13, id: \.self) { i in
                            Capsule().fill(t.ink3.opacity(0.6)).frame(width: 1.5, height: i % 6 == 0 ? 18 : 12)
                            if i < 12 { Spacer(minLength: 0) }
                        }
                    }
                    Capsule().fill(tint ?? t.ink).frame(width: 4, height: 30).offset(x: k * W - 2)
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0)
                    .onChanged { v in
                        if from == nil { from = value }
                        let span = range.upperBound - range.lowerBound
                        let raw = (from ?? value) + Double(v.translation.width / max(1, W)) * span
                        let snapped = (raw / step).rounded() * step
                        let nv = min(range.upperBound, max(range.lowerBound, snapped))
                        if nv != value { value = nv; if nv == home { Haptic.tick() } }
                    }
                    .onEnded { _ in from = nil })
                .onTapGesture(count: 2) { value = home }
            }
            Text(shown).font(.compass(14, .bold).monospacedDigit()).foregroundStyle(t.ink2).frame(width: 66, alignment: .trailing)
        }
        .padding(.horizontal, 12).frame(height: 48)
        .background(RoundedRectangle(cornerRadius: 12).fill(t.panel2.opacity(0.6)))
        .accessibilityElement()
        .accessibilityLabel(label).accessibilityValue(shown)
        .accessibilityAdjustableAction { d in value = min(range.upperBound, max(range.lowerBound, value + (d == .increment ? step : -step))) }
    }
}

/// The equalizer's curve: what the five bands do together, with a dot on each band to drag up or down.
struct EQCurve: View {
    var gains: [Double]
    var off: Bool
    var set: (Int, Double) -> Void
    @Environment(\.theme) private var t
    @State private var band: Int?
    private static func x(_ f: Double, _ W: CGFloat) -> CGFloat { CGFloat(log10(f / 20) / log10(1000)) * W }
    private static func y(_ db: Double, _ H: CGFloat) -> CGFloat { H / 2 - CGFloat(db / 12) * (H / 2 - 12) }
    var body: some View {
        GeometryReader { g in
            let W = g.size.width, H = g.size.height
            ZStack {
                Canvas { ctx, size in
                    let grid: [Double] = [-12, -6, 0, 6, 12]
                    for db in grid {
                        let gy: CGFloat = Self.y(db, size.height)
                        let gh: CGFloat = db == 0 ? 1 : 0.5
                        ctx.fill(Path(CGRect(x: 0, y: gy, width: size.width, height: gh)), with: .color(t.line))
                    }
                    var p = Path()
                    for i in 0...120 {
                        let f: Double = 20.0 * Foundation.pow(1000.0, Double(i) / 120.0)
                        let db: Double = off ? 0.0 : EditorFX.response(gains, at: f)
                        let clamped: Double = Swift.max(-12.0, Swift.min(12.0, db))
                        let px: CGFloat = Self.x(f, size.width)
                        let py: CGFloat = Self.y(clamped, size.height)
                        let pt = CGPoint(x: px, y: py)
                        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                    }
                    ctx.stroke(p, with: .color(off ? t.ink3 : t.ink), lineWidth: 2)
                }
                ForEach(0..<5, id: \.self) { i in
                    Circle().fill(off ? t.ink3 : t.ink).frame(width: 18, height: 18)
                        .overlay(Circle().stroke(t.bg, lineWidth: 2))
                        .position(x: Self.x(EditorFX.freqs[i], W), y: Self.y(off ? 0 : gains[i], H))
                    Text(EditorFX.labels[i]).font(.compass(11, .bold)).foregroundStyle(t.ink3)
                        .position(x: Self.x(EditorFX.freqs[i], W), y: H - 6)
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { v in
                    guard !off else { return }
                    if band == nil { band = (0..<5).min { abs(Self.x(EditorFX.freqs[$0], W) - v.startLocation.x) < abs(Self.x(EditorFX.freqs[$1], W) - v.startLocation.x) } }
                    guard let b = band else { return }
                    let db = (Double((H / 2 - v.location.y) / (H / 2 - 12)) * 12).rounded()
                    let nv = min(12, max(-12, db))
                    if nv != gains[b] { set(b, nv); if nv == 0 { Haptic.tick() } }
                }
                .onEnded { _ in band = nil })
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Equalizer")
    }
}

/// The editor's effects, all heard live and rendered on Save. The EQ is the desktop's (index.html EQF / EQP).
struct EditorFX: Equatable {
    static let freqs: [Double] = [60, 230, 910, 3600, 14000]
    static let labels = ["60", "230", "910", "3.6k", "14k"]
    struct Preset { var key: String; var name: String; var g: [Double] }
    static let presets: [Preset] = [
        Preset(key: "flat", name: "Flat", g: [0, 0, 0, 0, 0]), Preset(key: "bass", name: "Bass boost", g: [6, 3, 0, 0, 1]),
        Preset(key: "vocal", name: "Vocal", g: [-2, -1, 3, 4, 1]), Preset(key: "bright", name: "Bright", g: [-1, 0, 1, 3, 5]),
        Preset(key: "night", name: "Late night", g: [3, 1, -1, -3, -4]), Preset(key: "car", name: "Car", g: [5, 2, -1, 2, 3])]
    static func presetName(_ k: String) -> String { presets.first { $0.key == k }?.name ?? "Custom" }

    var eq: [Double] = [0, 0, 0, 0, 0]
    var preset = "flat"
    var eqBypass = false
    var gain = 0.0
    var threshold = 0.0
    var mode = 1
    var makeup = true
    var compBypass = false
    var feedback = 30.0
    var note = 1
    var delayMix = 0.0
    var delayBypass = false
    var space = 0
    var damping = 50.0
    var reverbMix = 0.0
    var reverbBypass = false

    var eqOn: Bool { !eqBypass && eq.contains { abs($0) > 0.01 } }
    var compOn: Bool { !compBypass && threshold < -0.5 }
    var delayOn: Bool { !delayBypass && delayMix > 0.5 }
    var reverbOn: Bool { !reverbBypass && reverbMix > 0.5 }
    var active: Bool { eqOn || abs(gain) > 0.05 || compOn || delayOn || reverbOn }
    /// For the version's name ("EQ Vocal, Reverb").
    var label: [String] {
        var p: [String] = []
        if eqOn { p.append("EQ " + Self.presetName(preset)) }
        if abs(gain) > 0.05 { p.append((gain > 0 ? "+" : "") + edNum(gain, 1) + " dB") }
        if compOn { p.append("Compressed") }
        if delayOn { p.append("Delay") }
        if reverbOn { p.append("Reverb") }
        return p
    }

    /// The five bands' effect at one frequency, in dB (RBJ biquads at 48 kHz: shelves at the ends, peaks with Q 1.1 between,
    /// as the desktop's BiquadFilters).
    static func response(_ g: [Double], at f: Double) -> Double {
        var sum = 0.0
        for i in 0..<5 where abs(g[i]) > 0.01 { sum += band(i, g[i], f) }
        return sum
    }
    private static func band(_ i: Int, _ gain: Double, _ f: Double) -> Double {
        let fs = 48000.0, A = pow(10, gain / 40), w0 = 2 * Double.pi * freqs[i] / fs
        let cw = cos(w0), sw = sin(w0)
        var b0 = 0.0, b1 = 0.0, b2 = 0.0, a0 = 0.0, a1 = 0.0, a2 = 0.0
        if i == 0 || i == 4 {
            let sq: Double = 2 * sqrt(A) * (sw / 2 * sqrt(2.0))
            let ap: Double = A + 1, am: Double = A - 1
            if i == 0 {
                b0 = A * (ap - am * cw + sq); b1 = 2 * A * (am - ap * cw); b2 = A * (ap - am * cw - sq)
                a0 = ap + am * cw + sq; a1 = -2 * (am + ap * cw); a2 = ap + am * cw - sq
            } else {
                b0 = A * (ap + am * cw + sq); b1 = -2 * A * (am + ap * cw); b2 = A * (ap + am * cw - sq)
                a0 = ap - am * cw + sq; a1 = 2 * (am - ap * cw); a2 = ap - am * cw - sq
            }
        } else {
            let al: Double = sw / (2 * 1.1)
            b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A
            a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A
        }
        let w = 2 * Double.pi * f / fs, c1 = cos(w), s1 = sin(w), c2 = cos(2 * w), s2 = sin(2 * w)
        let nr: Double = b0 + b1 * c1 + b2 * c2, ni: Double = b1 * s1 + b2 * s2
        let dr: Double = a0 + a1 * c1 + a2 * c2, di: Double = a1 * s1 + a2 * s2
        return 10 * log10((nr * nr + ni * ni) / max(1e-12, dr * dr + di * di))
    }
}

/// The chain the editor plays and renders through: time pitch, varispeed, EQ (with the gain), compressor, delay, reverb.
final class EditorUnits {
    let pitch = AVAudioUnitTimePitch(), speed = AVAudioUnitVarispeed(), eq = AVAudioUnitEQ(numberOfBands: 5), delay = AVAudioUnitDelay()
    let comp = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_DynamicsProcessor,
                                                                                      componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
    let reverb = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Reverb2,
                                                                                        componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
    private var all: [AVAudioNode] { [pitch, speed, eq, comp, delay, reverb] }

    func wire(_ e: AVAudioEngine, from n: AVAudioNode, format f: AVAudioFormat) {
        for u in all { e.attach(u) }
        var last: AVAudioNode = n
        for u in all { e.connect(last, to: u, format: f); last = u }
        e.connect(last, to: e.mainMixerNode, format: f)
        for (i, b) in eq.bands.enumerated() {
            b.filterType = i == 0 ? .lowShelf : i == 4 ? .highShelf : .parametric
            b.frequency = Float(EditorFX.freqs[i]); b.bandwidth = 1.27; b.bypass = false
        }
    }

    /// Latency the units add (skipped at the start of an offline render).
    var latency: Double { all.reduce(0) { $0 + $1.latency } }

    func set(semi: Double, tempo: Double, linked: Bool, fx: EditorFX, bpm: Double?) {
        if linked { pitch.rate = 1; pitch.pitch = 0; speed.rate = Float(tempo) } else { pitch.rate = Float(tempo); pitch.pitch = Float(semi * 100); speed.rate = 1 }
        for (i, b) in eq.bands.enumerated() { b.gain = Float(fx.eqBypass ? 0 : fx.eq[i]) }
        eq.globalGain = Float(fx.gain)
        // compression: Soft, Medium, Hard as less and less headroom; makeup gives back about what it takes
        comp.bypass = !fx.compOn
        let room: [Float] = [12, 6, 2], back: [Double] = [0.25, 0.4, 0.5]
        p(comp, kDynamicsProcessorParam_Threshold, Float(fx.threshold))
        p(comp, kDynamicsProcessorParam_HeadRoom, room[fx.mode])
        p(comp, kDynamicsProcessorParam_AttackTime, 0.01)
        p(comp, kDynamicsProcessorParam_ReleaseTime, 0.15)
        p(comp, kDynamicsProcessorParam_OverallGain, fx.makeup ? Float(-fx.threshold * back[fx.mode]) : 0)
        // delay: a note at the song's tempo (120 BPM when it has none)
        delay.bypass = !fx.delayOn
        let beat = 60 / max(40, bpm ?? 120), notes: [Double] = [2, 1, 0.5, 0.25]
        delay.delayTime = min(2, beat * notes[fx.note])
        delay.feedback = Float(fx.feedback)
        delay.wetDryMix = Float(fx.delayMix)
        // reverb: Plate, Room or Hall as decay and size; damping shortens the highs' decay
        reverb.bypass = !fx.reverbOn
        let decay: [Float] = [1.6, 0.7, 3.2], size: [Float] = [0.03, 0.02, 0.08]
        p(reverb, kReverb2Param_DryWetMix, Float(fx.reverbMix))
        p(reverb, kReverb2Param_DecayTimeAt0Hz, decay[fx.space])
        p(reverb, kReverb2Param_DecayTimeAtNyquist, max(0.01, decay[fx.space] * Float(1 - 0.9 * fx.damping / 100)))
        p(reverb, kReverb2Param_MaxDelayTime, size[fx.space])
    }
    private func p<I: BinaryInteger>(_ u: AVAudioUnitEffect, _ id: I, _ v: Float) {
        AudioUnitSetParameter(u.audioUnit, AudioUnitParameterID(id), kAudioUnitScope_Global, 0, v, 0)
    }
}

// MARK: - model

@MainActor final class EditorModel: ObservableObject {
    enum Phase: Equatable { case loading(String), ready, failed(String) }
    struct Snap { var t0, span, dur, inT, outT, head: Double }

    @Published var phase: Phase = .loading("Reading the song…")
    @Published var inT = 0.0
    @Published var outT = 0.0
    @Published var head = 0.0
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
    /// Loop: the kept part (the whole song on Stems) plays again from its start.
    @Published var loop = false
    /// Stems plays the whole song, not the kept part.
    @Published var whole = false
    /// Stems: split yet, and which are muted or soloed (tap mutes, press and hold solos).
    @Published var split = false
    @Published var muted = [false, false, false, false]
    @Published var solo: Int?
    static let stemNames = ["Vocals", "Drums", "Bass", "Other"]
    enum SaveKind { case version, track(String?) }
    /// The effects (Adjust's gain and everything under FX), heard at once.
    @Published var fx = EditorFX() { didSet { applyParams() } }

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
    private var units: EditorUnits?
    /// Hold to loop: where the loop starts and how long it is, while it plays.
    private var loopLen: Double?
    private var playFile: AVAudioFile?
    private var playFrom = 0.0
    private var gen = 0
    private var timer: Timer?
    private var flag = EditorCancel()
    private var noteGen = 0
    private var closed = false

    var snap: Snap { Snap(t0: t0, span: span, dur: dur, inT: inT, outT: outT, head: head) }
    /// Where the playhead is this instant: the engine's own time while it plays (head is published only a few times a
    /// second; the waveforms read this every frame). Read only: the engine is never changed here.
    var liveHead: Double {
        guard playing, let n = node, let nt = n.lastRenderTime, let pt = n.playerTime(forNodeTime: nt), pt.sampleRate > 0 else { return head }
        let at = Double(pt.sampleTime) / pt.sampleRate
        if let L = loopLen, L > 0 { return playFrom + at.truncatingRemainder(dividingBy: L) }
        return min(hi, playFrom + at)
    }
    /// What plays: the kept part, or the whole song on Stems.
    var lo: Double { whole ? 0 : inT }
    var hi: Double { whole ? dur : outT }
    var trimmed: Bool { src != nil && (inT > 0.0005 || outT < dur - 0.0005) }
    var ident: Bool { linked ? abs(tempo - 1) < 1e-4 : (abs(semi) < 1e-4 && abs(tempo - 1) < 1e-4) }
    var changed: Bool { trimmed || !ident || fx.active }
    var dirty: Bool { changed }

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
        // offline there is no link, which read as "not in your cloud yet"
        guard Net.shared.online else { throw API.Failure(message: "Download this song to edit it without a connection.", status: 0) }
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
        engine?.stop(); engine = nil; node = nil; units = nil; playFile = nil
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
        let e = AVAudioEngine(), n = AVAudioPlayerNode(), u = EditorUnits()
        e.attach(n)
        u.wire(e, from: n, format: f.processingFormat)
        e.prepare()
        engine = e; node = n; units = u; playFile = f
        applyParams()
    }

    private func applyParams() {
        units?.set(semi: semi, tempo: tempo, linked: linked, fx: fx, bpm: bpm)
    }

    /// A pause keeps the exact place where the sound stops (the published head ticks only a few times a second).
    func toggle() {
        if playing { let h = liveHead; stopNode(); if h != head { head = h } } else { play(from: head) }
    }

    func play(from s0: Double) {
        guard let e = engine, let n = node, let f = playFile, busy == nil else { return }
        stopNode()
        var s = s0
        if s >= hi - 0.02 || s < lo { s = lo }
        let a = AVAudioFramePosition(s * sr), b = min(f.length, AVAudioFramePosition(hi * sr))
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
        if loop { play(from: lo); return }
        playing = false; head = hi; stopTimer()
    }

    private func stopNode() {
        gen += 1
        node?.stop()
        loopLen = nil
        playing = false
        stopTimer()
    }

    private func startTimer() {
        stopTimer()
        // four times a second: the waveforms follow the engine every frame on their own (liveHead)
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
    }
    private func stopTimer() { timer?.invalidate(); timer = nil }

    private func tick() {
        guard playing else { return }
        let h = liveHead
        if h != head { head = h }
        if loopLen != nil { return }
        if head > t0 + span || head < t0 { setView(head - span * 0.1, span) }
    }

    /// Hold to loop: while held, the beat or two under the playhead (one bar at the song's tempo, two seconds without
    /// one) repeats; let go and the song plays on from where the loop was.
    func holdLoop(_ on: Bool) {
        guard let e = engine, let n = node, let f = playFile, let w = wave, busy == nil else { return }
        if !on {
            guard loopLen != nil else { return }
            let h = liveHead
            loopLen = nil
            play(from: h)
            return
        }
        let len = min(4, bpm.map { 4 * 60 / max(40, $0) } ?? 2)
        let now = liveHead
        let a = min(max(inT, now), max(inT, outT - 0.05)), b = min(outT, a + len)
        guard b - a > 0.05, w.buf.format.channelCount == f.processingFormat.channelCount,
              let seg = EditorDSP.slice(w.buf, Int(a * sr), Int(b * sr), fade: false) else { return }
        stopNode()
        do {
            try AVAudioSession.sharedInstance().setActive(true)
            if !e.isRunning { try e.start() }
        } catch { say("Playback could not start. Please try again."); return }
        Player.shared.pause()
        applyParams()
        n.scheduleBuffer(seg, at: nil, options: [.loops], completionHandler: nil)
        n.play()
        playFrom = a; head = a; loopLen = b - a; playing = true
        startTimer()
    }

    /// Moves the playhead; playing goes on from there.
    func seek(_ s: Double) {
        head = min(dur, max(0, s))
        if playing { play(from: head) }
    }
    /// Moves the playhead while a finger drags it (playback picks it up when the finger lifts).
    func scrub(_ s: Double) { head = min(dur, max(0, s)) }

    // MARK: trim, key and tempo (split and auto trim removed: owner, Dec 8: simpler)

    func setIn(_ s: Double) { inT = min(max(0, s), outT - 0.01) }
    func setOut(_ s: Double) { outT = max(min(dur, s), inT + 0.01) }
    /// The kept part moved whole, its length the same, never past either end of the song.
    func moveSelection(_ a: Double, _ b: Double, by d: Double) {
        let len = b - a, s = min(max(0, a + d), max(0, dur - len))
        inT = s; outT = s + len
    }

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
    /// Zoomed in, the trimmer keeps the kept part in the middle while it moves.
    func follow() { if span < dur - 0.01 { setView((inT + outT) / 2 - span / 2, span) } }
    func zoomSelection() { let s = max(0.02, outT - inT), mg = s * 0.04; setView(inT - mg, s + 2 * mg) }

    // MARK: save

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
        parts += fx.label
        return parts.isEmpty ? "Edited" : parts.joined(separator: ", ")
    }
    private var bits: Int { ["wav", "flac", "aif", "aiff"].contains(ext) ? 24 : 16 }

    /// Renders what you hear (the kept part, key, tempo and gain) to a WAV, then hands it on.
    private func render(_ busyText: String, _ use: @escaping @MainActor (URL, Double, String) async throws -> Void) {
        guard busy == nil, let box = wave else { return }
        stopNode()
        let src = box.buf
        let a = Int((inT * sr).rounded(.down)), b = min(Int(src.frameLength), Int((outT * sr).rounded(.up)))
        let semi = self.semi, tempo = self.tempo, linked = self.linked, fx = self.fx, bpm = self.bpm, plain = ident && !fx.active, bits = self.bits, name = versionLabel()
        let f = EditorCancel(); flag = f
        let me = self
        let report: @Sendable (Double) -> Void = { p in Task { @MainActor in me.progress = p } }
        busy = plain ? "Saving…" : "Rendering…"; progress = plain ? nil : 0; cancellable = !plain
        Task {
            do {
                let (url, d) = try await Task.detached(priority: .userInitiated) { () throws -> (URL, Double) in
                    guard var buf = EditorDSP.slice(box.buf, a, b, fade: true) else { throw EditorDSP.failure("The audio could not be rendered.") }
                    if !plain { buf = try EditorDSP.render(buf, semi: semi, tempo: tempo, linked: linked, fx: fx, bpm: bpm, cancel: f, progress: report) }
                    let url = FileManager.default.temporaryDirectory.appendingPathComponent("edit-" + UUID().uuidString + ".wav")
                    try EditorDSP.writeWAV(buf, bits: bits, to: url)
                    return (url, Double(buf.frameLength) / buf.format.sampleRate)
                }.value
                busy = busyText; progress = nil; cancellable = false
                try await use(url, d, name)
                busy = nil
            } catch {
                busy = nil; progress = nil; cancellable = false
                if error is CancellationError { say("Cancelled.") } else { say(FeedAPI.message(error, fallback: "That did not work. Please try again.")) }
            }
        }
    }

    /// Save as a new version (it becomes the one that plays) or as a new song in the same project; then the editor closes.
    func save(_ kind: SaveKind, _ done: @escaping () -> Void) {
        guard let t = track else { return }
        if !changed { say("Nothing to save yet. Trim, or change speed, pitch or gain first."); return }
        let up = Library.shared.guest ? "Saving…" : "Uploading…"
        render(up) { [weak self] url, d, name in
            switch kind {
            case .version: try await Library.shared.addVersion(of: t, file: url, name: name, dur: d)
            case .track(let colId):
                let title = t.title + " (" + name + ")"
                _ = try await Library.shared.addSong(file: url, title: title, artist: t.artist, dur: d, to: colId)
            }
            try? FileManager.default.removeItem(at: url)
            self?.shutdown(); done()
        }
    }

    /// Export section: the kept part as a WAV, for the share sheet (which deletes it when it closes).
    func export(_ share: @escaping @MainActor (URL) -> Void) {
        guard let t = track else { return }
        render("Preparing…") { url, _, _ in
            let named = url.deletingLastPathComponent().appendingPathComponent(t.title.replacingOccurrences(of: "/", with: "-") + " (" + edT(self.inT, 1).replacingOccurrences(of: ":", with: ".") + ").wav")
            try? FileManager.default.removeItem(at: named)
            try FileManager.default.moveItem(at: url, to: named)
            share(named)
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

    /// Key, tempo and the effects, rendered offline through the same units the preview plays through.
    static func render(_ seg: AVAudioPCMBuffer, semi: Double, tempo: Double, linked: Bool, fx: EditorFX, bpm: Double?, cancel: EditorCancel, progress: @escaping @Sendable (Double) -> Void) throws -> AVAudioPCMBuffer {
        let fmt = seg.format, sr = fmt.sampleRate, ch = Int(fmt.channelCount)
        let e = AVAudioEngine(), n = AVAudioPlayerNode(), u = EditorUnits()
        e.attach(n)
        u.wire(e, from: n, format: fmt)
        u.set(semi: semi, tempo: tempo, linked: linked, fx: fx, bpm: bpm)
        try e.enableManualRenderingMode(.offline, format: fmt, maximumFrameCount: 4096)
        try e.start()
        defer { n.stop(); e.stop() }
        n.scheduleBuffer(seg, at: nil, options: [], completionHandler: nil)
        n.play()
        let want = max(1, Int((Double(seg.frameLength) / tempo).rounded()))
        var skip = max(0, Int((u.latency * sr).rounded()))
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
    /// Bars every 3 points, 1 point wide (owner, Dec 10: thinner), as tall as the loudest sample under them.
    private static func bars(_ s: EditorModel.Snap, _ w: EditorWave, _ W: CGFloat, _ H: CGFloat, scale: CGFloat) -> (keep: Path, cut: Path) {
        let mid = H / 2, gain = 0.94 / Double(max(0.2, w.peak))
        var keep = Path(), cut = Path()
        var x: CGFloat = 1
        while x < W - 1 {
            let ta = s.t0 + Double(x - 1) / Double(W) * s.span, tb = s.t0 + Double(x + 2) / Double(W) * s.span
            if tb >= 0 && ta <= s.dur {
                let pk = Double(w.peak(Int(max(0, ta) * w.sr), Int((min(s.dur, tb) * w.sr).rounded(.up))))
                let h = max(1, CGFloat(pk * gain) * mid * scale)
                let r = CGRect(x: x, y: mid - h, width: 1, height: h * 2)
                let c = (ta + tb) / 2
                if c >= s.inT && c <= s.outT { keep.addRoundedRect(in: r, cornerSize: CGSize(width: 0.5, height: 0.5)) } else { cut.addRect(r) }
            }
            x += 3
        }
        return (keep, cut)
    }

    /// The whole song in a thin strip; the kept part in a box of the project's colour.
    static func overview(_ ctx: GraphicsContext, _ size: CGSize, _ s: EditorModel.Snap, _ w: EditorWave, _ t: Theme, _ ac: Color) {
        guard s.span > 0, size.width > 0 else { return }
        let W = size.width, H = size.height
        let b = bars(s, w, W, H, scale: 0.8)
        ctx.fill(b.cut, with: .color(t.ink3.opacity(0.5)))
        ctx.fill(b.keep, with: .color(t.ink))
        let xa = CGFloat(s.inT / s.span) * W, xb = CGFloat(s.outT / s.span) * W
        let box = CGRect(x: xa, y: 1.25, width: max(12, xb - xa), height: H - 2.5)
        ctx.fill(Path(roundedRect: box, cornerRadius: 7), with: .color(ac.opacity(0.14)))
        ctx.stroke(Path(roundedRect: box, cornerRadius: 7), with: .color(ac), lineWidth: 2.5)
    }

    /// The trimmer: the kept part bright, the rest dim and shaded; the IN and OUT grips in the project's colour with
    /// arrows, inside the kept part; the needle on top. Without grips (Stems) the whole song is bright.
    static func trimmer(_ ctx: GraphicsContext, _ size: CGSize, _ s: EditorModel.Snap, _ w: EditorWave, _ t: Theme, _ ac: Color, grips: Bool) {
        guard s.span > 0, size.width > 0 else { return }
        let W = size.width, H = size.height
        func xOf(_ tm: Double) -> CGFloat { CGFloat((tm - s.t0) / s.span) * W }
        ctx.fill(Path(CGRect(x: 0, y: 0, width: W, height: H)), with: .color(Color.black.opacity(0.22)))
        let b = bars(s, w, W, H, scale: 0.62)
        ctx.fill(b.cut, with: .color(t.ink3.opacity(0.35)))
        ctx.fill(b.keep, with: .color(t.ink))
        let xa = xOf(s.inT), xb = xOf(s.outT)
        if grips {
            if xa > 0 { ctx.fill(Path(CGRect(x: 0, y: 0, width: min(W, xa), height: H)), with: .color(Color.black.opacity(0.4))) }
            if xb < W { ctx.fill(Path(CGRect(x: max(0, xb), y: 0, width: W - max(0, xb), height: H)), with: .color(Color.black.opacity(0.4))) }
        }
        // the needle
        let hx = xOf(s.head)
        if hx >= -2 && hx <= W + 2 { ctx.fill(Path(CGRect(x: hx - 1, y: 0, width: 2, height: H)), with: .color(t.ink.opacity(0.9))) }
        guard grips else { return }
        let gw: CGFloat = 14
        for (x, isIn) in [(xa, true), (xb - gw, false)] {
            guard x > -gw && x < W else { continue }
            let r = CGRect(x: x, y: 0, width: gw, height: H)
            ctx.fill(Path(roundedRect: r, cornerRadius: 6), with: .color(ac))
            var ch = Path()
            let cx = r.midX, cy = r.midY, d: CGFloat = isIn ? 1 : -1
            ch.move(to: CGPoint(x: cx + 2 * d, y: cy - 6)); ch.addLine(to: CGPoint(x: cx - 2 * d, y: cy)); ch.addLine(to: CGPoint(x: cx + 2 * d, y: cy + 6))
            ctx.stroke(ch, with: .color(Color.black.opacity(0.85)), style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
        }
    }

    /// The trim tabs' colour: amber, so they never read as the blue playhead or the red marker.
    static let trim = Color(hex: 0xffc531)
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

    /// The mirrored waveform: the kept part bright, the trimmed parts dim and hatched; the trim tabs and the
    /// playhead on top.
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
        // the kept part tinted, so the selection reads at a glance (owner, Dec 8: "more apparent")
        let ka = max(0, xOf(s.inT)), kb = min(W, xOf(s.outT))
        if kb > ka { ctx.fill(Path(CGRect(x: ka, y: 0, width: kb - ka, height: H)), with: .color(EditorDraw.trim.opacity(0.14))) }
        // trim tabs in amber, apart from the blue playhead, top and bottom: the start's sit inside the kept part on the right, the end's on
        // the left
        for (tm, right) in [(s.inT, true), (s.outT, false)] {
            let x = xOf(tm)
            guard x >= -30 && x <= W + 30 else { continue }
            ctx.fill(Path(CGRect(x: x - 1.5, y: 0, width: 3, height: H)), with: .color(EditorDraw.trim))
            let tw: CGFloat = 24, th = min(40, H * 0.3)
            for top in [true, false] {
                let tab = CGRect(x: right ? x - 1.5 : x - tw + 1.5, y: top ? 0 : H - th, width: tw, height: th)
                ctx.fill(Path(roundedRect: tab, cornerRadius: 6), with: .color(EditorDraw.trim))
                var grip = Path()
                for k in -1...1 { let y = tab.midY + CGFloat(k) * 5; grip.move(to: CGPoint(x: tab.minX + 6, y: y)); grip.addLine(to: CGPoint(x: tab.maxX - 6, y: y)) }
                ctx.stroke(grip, with: .color(.black.opacity(0.7)), lineWidth: 2)
            }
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
