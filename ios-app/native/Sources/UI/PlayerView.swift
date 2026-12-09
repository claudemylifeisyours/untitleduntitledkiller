import SwiftUI

/// The Music Player (owner's reference; laid out like the desktop's):
///  - At the top, CD | 🎨 | Vinyl, ambient: with nothing touched for a few seconds it sheds its glass and fades almost
///    away, and the first touch brings it back. It shows only when the album has a real case in the cloud.
///  - In the middle the album: its real 3D case (the one its author or the user saved; it turns slowly while the music
///    plays), or its flat cover. A case the app would lay out by itself never shows.
///  - The song and artist (never cut short), ⋯ for the song menu.
///  - A progress bar with the times. Previous, play (the white key), next. No volume control (owner).
///  - At the bottom: Queue and Notes in one glass pill (Comments hidden until the server has them); on the right the
///    devices key (only when another device can play), the DAW key (only when the song has a project and the computer
///    is online; it opens there through Compass Connect) and Edit.
struct PlayerView: View {
    var close: () -> Void
    @EnvironmentObject private var p: Player
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @ObservedObject private var hub = Hub.shared // Compass Connect: another device may be the one playing
    @Environment(\.accessibilityReduceMotion) private var stillMotion
    @State private var devicesOpen = false
    @ObservedObject private var wash = Wash.shared // Crystal's glow follows the playing cover
    @ObservedObject private var prefs = CoverPrefs.shared // the Library's cover setting: the switch follows it (owner, Dec 8)
    @State private var fmt: Fmt = .cd
    @AppStorage("player.fmt") private var chosenFmt = "" // CD, art or vinyl as last picked: kept from song to song (owner)
    /// The format picked on the switch in this session: it holds from song to song until the app closes, over the album's
    /// own cover setting, which is left as it is (owner, Dec 8: the pick lasted one song).
    private static var sessionFmt: Fmt?
    /// The album's square on screen: a sideways swipe that starts on its lower half skips (the case turns on the upper half).
    /// In a box, not drawn: it moves on every frame of a pull down, and the player does not redraw for it.
    @State private var artBox = FrameBox()
    @State private var touched = Date()
    @State private var awake = true
    @State private var sheet: Sheet?
    @State private var menu = false
    @State private var coverSheet = false
    /// Where the format switch's pill is while a finger moves it (nil: on the chosen format).
    @State private var fmtDrag: CGFloat?
    @State private var editor = false
    @State private var note: String?
    @State private var hasCD = false
    @State private var hasVinyl = false

    enum Fmt: Hashable { case cd, cover, vinyl }
    enum Sheet: String, Identifiable { case queue, notes, comments; var id: String { rawValue } }

    private var item: QueueItem? { p.current }
    private var shownTitle: String { hub.remote?.state.title ?? item?.title ?? "" }
    private var shownArtist: String { hub.remote?.state.artist ?? item?.artist ?? "" }
    private var shownPlaying: Bool { hub.remote.map { !$0.state.paused } ?? p.playing }
    private var track: Track? { item?.trackId.flatMap(lib.track) }
    /// The song's name pulled sideways (a dial: swipe it away for the next or the previous song).
    @State private var titleDX: CGFloat = 0
    @GestureState private var titlePull: CGFloat = 0
    private var fromVerified: Bool { item?.release != nil || item?.colId.flatMap(lib.col)?.verified == true }
    private var col: Col? { item?.colId.flatMap(lib.col) }
    private var ref: AlbumRef? {
        if let c = item?.colId { return .col(c) }
        if let r = item?.release, let o = lib.owned.first(where: { $0.release == r }) { return .owned(o) }
        return nil
    }

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 22)
            island
            Spacer(minLength: 12)
            // Queue, Notes, Comments and Edit float outside the island, over the page (owner's reference)
            bottomBar.padding(.horizontal, 18).padding(.bottom, 6)
                .contentShape(Rectangle()) // a tap between the keys stays on the player (the backdrop behind closes it)
        }
        .foregroundStyle(t.ink)
        .overlay(alignment: .top) { if let n = note { Text(n).font(.compass(15, .bold)).padding(.horizontal, 16).padding(.vertical, 10).island(14).padding(.top, 60).transition(.opacity) } }
        .onChange(of: hub.toast) { _, m in if let m { show(m) } }
        .sheet(isPresented: $devicesOpen) { DevicesSheet().compassSheet([.medium]) } // half height only: a full sheet shrank the player behind it (owner, Dec 8)
        .touchWatch { wake() } // any touch wakes the controls; a SwiftUI drag here held back scrolls and sliders
        .task(id: item?.id) { await findCases() }
        // the Library's Covers setting changed: the switch drops this session's pick and shows the new setting
        .onChange(of: prefs.global) { _, _ in Self.sessionFmt = nil; Task { await findCases() } }
        .task { while !Task.isCancelled { try? await Task.sleep(for: .seconds(1)); if awake, Date().timeIntervalSince(touched) > 3.5 { withAnimation(.easeOut(duration: 0.6)) { awake = false } } } }
        .sheet(item: $sheet) { s in
            Group {
                switch s {
                case .queue: QueueSheet()
                case .notes: NotesSheet(track: track)
                case .comments: CommentsSheet(track: track)
                }
            }.compassSheet()
        }
        .sheet(isPresented: $menu) { if let tr = track { TrackMenu(track: tr, col: col, art: item?.art).compassSheet().menuDetents() } }
        .fullScreenCover(isPresented: $editor) { if let tr = track { EditorView(track: tr, col: col) } }
    }

    /// The island (owner): CD or Vinyl, the album, the song and artist under it, the scrubber with the times, then the keys.
    /// Its handle sits just inside its top edge: tap it, or pull the island down, to close.
    private var island: some View {
        VStack(spacing: 0) {
            // the handle, inside the island's top edge, with the album straight under it (owner: no empty band there)
            Capsule().fill(t.ink.opacity(0.55)).frame(width: 46, height: 5)
                .padding(.top, 8).padding(.bottom, 11).padding(.horizontal, 30).contentShape(Rectangle())
                .onTapGesture { close() }
                .accessibilityAddTraits(.isButton).accessibilityLabel("Close")

            if hasCD || hasVinyl { formatSwitch }

            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay { stage }
                .background(GeometryReader { g in Color.clear.onAppear { artBox.rect = g.frame(in: .global) }.onChange(of: g.frame(in: .global)) { _, f in artBox.rect = f } })
                // room for the turning case's near corners, which reach a little past its square
                .padding(.top, hasCD || hasVinyl ? 22 : 0)
            songBlock

            VStack(spacing: 6) {
                if let r = hub.remote {
                    // the other device's place, moved on a second at a time between its reports
                    TimelineView(.periodic(from: .now, by: 1)) { _ in
                        let pos: Double = hub.position(r.state)
                        let dur: Double = r.state.duration
                        VStack(spacing: 6) {
                            // drawn when the place moves (each second here), not every frame: it stands still between reports
                            DialWave(peaks: [], time: { pos }, duration: dur, seek: { _ = hub.drive(.seek($0)) }, playing: false, place: pos).frame(height: 44)
                            LCD(text: clock(pos) + " / " + clock(dur), size: 14)
                        }
                    }
                } else {
                    DialWave(peaks: p.peaks, time: { p.playing ? p.liveTime : p.time }, duration: p.duration, seek: { p.seek($0) }, playing: p.playing, place: p.time).frame(height: 44)
                    LCD(text: clock(p.time) + " / " + clock(p.duration), size: 14)
                    if let at = p.sleepAt {
                        TimelineView(.periodic(from: .now, by: 15)) { c in
                            Text(sleepText(at, now: c.date)).font(.compass(13)).foregroundStyle(t.ink3)
                        }
                    } else if p.sleepAtEnd {
                        Text("Sleep at end of song").font(.compass(13)).foregroundStyle(t.ink3)
                    }
                }
            }.padding(.top, 20)

            HStack(spacing: 0) {
                // shuffle and repeat at the ends, as on the web app's player (lit when on)
                Button { Haptic.tick(); p.toggleShuffle() } label: {
                    Image(systemName: "shuffle").font(.system(size: 17, weight: .bold)).foregroundStyle(p.shuffle ? t.ink : t.ink3)
                }.buttonStyle(.plain).frame(width: 44, height: 44).accessibilityLabel(p.shuffle ? "Shuffle on" : "Shuffle off")
                Spacer()
                Button { p.previous() } label: { Image(systemName: "backward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54))
                Spacer()
                Button { p.toggle() } label: { if p.waiting && hub.remote == nil { ProgressView() } else { PlayPauseIcon(playing: shownPlaying, font: .system(size: 30)) } }.buttonStyle(.key(76, silver: true))
                Spacer()
                Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54))
                Spacer()
                Button { Haptic.tick(); p.cycleRepeat() } label: {
                    Image(systemName: p.repeatMode == .one ? "repeat.1" : "infinity").font(.system(size: 17, weight: .bold)).foregroundStyle(p.repeatMode == .off ? t.ink3 : t.ink) // looping the project: the infinity sign (owner)
                }.buttonStyle(.plain).frame(width: 44, height: 44)
                    .accessibilityLabel(p.repeatMode == .off ? "Repeat off" : p.repeatMode == .all ? "Repeat all" : "Repeat this song")
            }.padding(.horizontal, 4).padding(.top, 16)
        }
        .padding(.horizontal, 20).padding(.bottom, 20)
        // the cover's glow is Crystal's only (Movie and Classic ignore the wash)
        .background(ZStack { t.ground; if t.clear { RadialGradient(colors: [wash.c1.opacity(0.35), .clear], center: .init(x: 0.5, y: 0.3), startRadius: 0, endRadius: 360) } })
        .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 36, style: .continuous).strokeBorder(t.ink.opacity(0.14), lineWidth: 1))
        .shadow(color: .black.opacity(0.55), radius: 28, y: 12)
        .padding(.horizontal, 12)
    }

    /// The song's name, its artist and the song's ⋯ key, with the shade behind them (split from island so it type-checks).
    private var titleFade: Double { 1 - min(0.85, Double(abs(titleDX + titlePull)) / 240) }
    private var titleText: Text {
        var x = Text(shownTitle)
        if fromVerified { x = x + Text("\u{00A0}") + Text(Image(uiImage: VerifiedSealPic.image)).baselineOffset(VerifiedSealPic.offset(capsOf: 21)) }
        if item?.explicit == true { x = x + Text("  ") + Text(Image(systemName: "e.square.fill")).foregroundColor(t.ink3) }
        return x
    }
    private var songBlock: some View {
        // the song and artist under the album (owner)
        ZStack(alignment: .trailing) {
            VStack(spacing: 3) {
                // a song from a verified (digital) album carries the green seal after its name (owner)
                titleText
                    .font(.compass(21, .bold)).lineLimit(4).fixedSize(horizontal: false, vertical: true)
                Text(shownArtist).font(.compass(16)).foregroundStyle(t.ink3).lineLimit(2)
                if let r = hub.remote {
                    Label("Playing on " + r.device.name, systemImage: "hifispeaker.2").font(.compass(15, .bold)).foregroundStyle(t.ink).lineLimit(1).padding(.top, 2)
                }
            }
            .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.horizontal, 40)
            // swipe the song's name away like a dial: the next or the previous song, as the cover (owner, Dec 8)
            .offset(x: titleDX + titlePull)
            .opacity(titleFade)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 12)
                .updating($titlePull) { v, st, _ in
                    if abs(v.translation.width) > abs(v.translation.height) { st = v.translation.width }
                }
                .onEnded { v in titleSwipe(v) })
            if track != nil {
                Button { menu = true } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(44))
                    .accessibilityLabel("Song menu")
            }
        }.padding(.top, 16)
        // from the song's name down, the island fades to solid black (dark) or white (light) (owner, Dec 8 red line)
        .background(alignment: .top) { PageShade(start: 30, span: 180, side: 20) }
    }

    // MARK: the album

    @ViewBuilder private var stage: some View {
        if let ref, fmt != .cover, (fmt == .cd ? hasCD : hasVinyl) {
            // the player shows the chosen CD or vinyl even when the album page is set to Flat
            AlbumArt3D(ref: ref, fmt: fmt == .vinyl ? .vinyl : .cd, art: item?.art, turning: false, ignoreFlat: true).id(ref.id + (fmt == .vinyl ? "v" : "c")) // never turns on its own: a tap flips or spins it (owner)
                // swipe sideways: the next or the previous song, as on the cover (owner, Dec 8). Only from the lower half,
                // where the case never turns, so the 3D drag on the upper half stays as it is.
                .simultaneousGesture(DragGesture(minimumDistance: 24, coordinateSpace: .global).onEnded { v in caseSwipe(v) })
        } else {
            // swipe the cover: the next or the previous song (owner), its cover sliding in beside; tap: the cover sheet
            // (every cover, the CD and the vinyl), as on the album page
            CoverSwipe(current: item?.art, before: p.previousItem?.art, after: p.nextItem?.art, id: item?.id ?? "",
                       next: { p.next() }, previous: { p.previous(restart: false) },
                       tap: { if ref != nil { coverSheet = true } })
                .sheet(isPresented: $coverSheet) { if let ref { CoverSheet(ref: ref).compassSheet() } }
        }
    }

    /// The song's name let go: far or fast enough, it slides off, the song changes and the new name slides in from the
    /// other side; else it springs back.
    private func titleSwipe(_ v: DragGesture.Value) {
        let w: CGFloat = v.translation.width
        let flick: CGFloat = v.predictedEndTranslation.width
        guard abs(w) > abs(v.translation.height) else { return }
        var still = Transaction(); still.disablesAnimations = true
        withTransaction(still) { titleDX = w }
        let goNext: Bool = w < -70 || flick < -220
        let goBack: Bool = w > 70 || flick > 220
        guard goNext || goBack else { withAnimation(.spring(duration: 0.35, bounce: 0.3)) { titleDX = 0 }; return }
        Haptic.tap()
        let away: CGFloat = goNext ? -360 : 360
        withAnimation(.easeOut(duration: 0.16), completionCriteria: .removed) { titleDX = away } completion: {
            if goNext { p.next() } else { p.previous(restart: false) }
            var t = Transaction(); t.disablesAnimations = true
            withTransaction(t) { titleDX = -away }
            withAnimation(.spring(duration: 0.35, bounce: 0.2)) { titleDX = 0 }
        }
    }

    /// A sideways swipe on the CD or vinyl that started on its lower half: the next or the previous song.
    private func caseSwipe(_ v: DragGesture.Value) {
        let dx: CGFloat = v.translation.width
        let dy: CGFloat = v.translation.height
        let art: CGRect = artBox.rect
        guard art != .zero, v.startLocation.y > art.midY else { return }
        guard abs(dx) > 50, abs(dx) > abs(dy) * 1.5 else { return }
        Haptic.tap()
        if dx < 0 { p.next() } else { p.previous(restart: false) }
    }

    private func findCases() async {
        guard let ref else { hasCD = false; hasVinyl = false; return }
        async let cd = CaseModels.shared.scene(ref, .cd)
        async let vin = CaseModels.shared.scene(ref, .vinyl)
        let (c, v) = await (cd, vin)
        hasCD = c != nil || item?.art != nil; hasVinyl = v != nil || item?.art != nil // never authored: made from the cover (owner, Dec 7)
        // picked on the switch this session: it holds, where this album has it (owner, Dec 8)
        if let pick = Self.sessionFmt {
            let can: Bool = pick == .cover || (pick == .cd && hasCD) || (pick == .vinyl && hasVinyl)
            if can { fmt = pick; return }
        }
        // the album's cover setting, its own or the Library's, as on its page (owner, Dec 7: the player showed the CD
        // while the page showed the vinyl)
        switch CoverPrefs.shared.shown(ref.id) {
        case .art: fmt = .cover
        case .cd where hasCD: fmt = .cd
        case .vinyl where hasVinyl: fmt = .vinyl
        default: fmt = hasVinyl ? .vinyl : hasCD ? .cd : .cover
        }
    }

    // MARK: CD | 🎨 | Vinyl (ambient)

    /// The formats in the switch, left to right.
    private var fmts: [Fmt] { (hasCD ? [.cd] : []) + [.cover] + (hasVinyl ? [.vinyl] : []) }
    private func fmtWidth(_ f: Fmt) -> CGFloat { f == .cover ? 38 : 70 }

    /// A tap picks; a finger on the switch moves the pill with it, like the sliders in Control Center (owner: "allow for
    /// physical swiping", "like that but with snap"): it stretches a little past the ends, ticks at each option it
    /// crosses, and springs onto the nearest one when let go.
    private var formatSwitch: some View {
        let L = fmts, gap: CGFloat = 2
        let lefts = L.indices.map { i in L[..<i].reduce(0) { $0 + fmtWidth($1) + gap } }
        let mids = L.indices.map { lefts[$0] + fmtWidth(L[$0]) / 2 }
        let total = (lefts.last ?? 0) + fmtWidth(L.last ?? .cover)
        let nearest = { (x: CGFloat) -> Int in mids.indices.min { abs(mids[$0] - x) < abs(mids[$1] - x) } ?? 0 }
        let cur = L.firstIndex(of: fmt) ?? 0
        let x = fmtDrag ?? mids[cur]
        let hot = nearest(x)
        // the pill's width eases from one option's to the next as it moves between them
        let w: CGFloat = {
            guard let i = mids.lastIndex(where: { $0 <= x }), i + 1 < mids.count else { return fmtWidth(L[hot]) }
            let k = (x - mids[i]) / max(1, mids[i + 1] - mids[i])
            return fmtWidth(L[i]) + (fmtWidth(L[i + 1]) - fmtWidth(L[i])) * k
        }()
        return ZStack(alignment: .leading) {
            if awake { SegPill().frame(width: w, height: 38).offset(x: x - w / 2) }
            HStack(spacing: gap) {
                ForEach(L, id: \.self) { f in
                    fmtLabel(f, on: L[hot] == f).foregroundStyle(L[hot] == f ? (awake ? t.segInk : t.ink) : t.ink3).frame(width: fmtWidth(f), height: 38)
                }
            }
        }
        .frame(width: total, height: 38)
        .padding(.vertical, 3) // 44 points to touch
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { v in
                wake()
                guard fmtDrag != nil || abs(v.translation.width) > 3 else { return } // still a tap
                // past the ends it follows at a quarter of the finger's pace, then springs back
                let lo = mids.first ?? 0, hi = mids.last ?? 0, p = v.location.x
                let nx = p < lo ? lo - (lo - p) * 0.25 : p > hi ? hi + (p - hi) * 0.25 : p
                if nearest(nx) != nearest(fmtDrag ?? mids[cur]) { Haptic.tick() }
                if fmtDrag == nil { withAnimation(.spring(duration: 0.18)) { fmtDrag = nx } } else { fmtDrag = nx }
            }
            .onEnded { v in
                let i = nearest(fmtDrag ?? v.location.x)
                if fmtDrag == nil && L[i] != fmt { Haptic.tick() }
                choose(L[i]); withAnimation(.spring(duration: 0.34, bounce: 0.3)) { fmt = L[i]; fmtDrag = nil }
            })
        .font(.compass(12.5, .bold)).kerning(1.2)
        .padding(.horizontal, 3)
        .modifier(Ambient(awake: awake))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Show")
        .accessibilityValue(fmt == .cd ? "CD" : fmt == .vinyl ? "Vinyl" : "Cover art")
        .accessibilityAdjustableAction { d in
            let i = cur + (d == .increment ? 1 : -1)
            if L.indices.contains(i) { choose(L[i]); withAnimation(.spring(duration: 0.3)) { fmt = L[i] } }
        }
    }
    /// CD, art or vinyl as picked: kept from song to song (owner).
    private func choose(_ f: Fmt) { chosenFmt = f == .cd ? "cd" : f == .vinyl ? "vinyl" : "cover"; Self.sessionFmt = f }
    @ViewBuilder private func fmtLabel(_ f: Fmt, on: Bool) -> some View {
        switch f {
        case .cd: LogoDisc(color: on ? t.ink : t.ink3).frame(width: 30, height: 30) // the Compass CD logo, not the word (owner)
        case .cover: Image(systemName: "paintpalette").font(.system(size: 15, weight: .semibold))
        case .vinyl: Text("VINYL")
        }
    }
    private func wake() { touched = Date(); if !awake { withAnimation(.easeOut(duration: 0.25)) { awake = true } } }

    // MARK: bottom bar

    private var bottomBar: some View {
        HStack(spacing: 10) {
            HStack(spacing: 4) {
                barIcon("text.badge.plus", "Queue") { sheet = .queue }
                // Notes and Comments belong to a library song: none for a digital album's song (no track)
                if track != nil { barIcon("doc.text", "Notes") { sheet = .notes } }
                sleepMenu
                // Comments hidden until the server has song comments (owner, Dec 8: hide what does not work yet)
                // the editor sits with the queue and notes; the right side is the devices key (owner, Dec 8)
                if !lib.guest, track != nil { barIcon("slider.horizontal.3", "Edit") { editor = true } }
            }
            .padding(5).compassSurface(Capsule(), theme: t, fill: t.panel)
            Spacer(minLength: 0)
            if !lib.guest { // always there, so playback sync can be found (owner, Dec 8: "put playback sync button back")
                // Compass Connect: pick the device that plays (the web app's devices key)
                Button { devicesOpen = true } label: {
                    Image(systemName: "hifispeaker.2").font(.system(size: 20, weight: .semibold)).foregroundStyle(hub.syncReady ? Color.green : hub.remote == nil ? t.ink3 : t.ink).frame(width: 50, height: 50)
                        .contentShape(Circle()) // the whole key: a tap beside the glyph fell through to the backdrop and closed the player
                }
                .buttonStyle(.plain).compassSurface(Circle(), theme: t, fill: t.panel)
                .overlay {
                    // another device is online: the key flashes green during playback, steady green when paused (owner, Dec 8); steady with Reduce Motion
                    if hub.syncReady {
                        if shownPlaying && !stillMotion {
                            Circle().stroke(Color.green, lineWidth: 2.5)
                                .phaseAnimator([false, true]) { c, on in c.opacity(on ? 1 : 0.15) } animation: { _ in .easeInOut(duration: 0.7) }
                                .allowsHitTesting(false)
                        } else {
                            Circle().stroke(Color.green, lineWidth: 2.5).allowsHitTesting(false)
                        }
                    }
                }
                .accessibilityLabel(hub.syncReady ? "Devices, playback sync available" : "Devices")
            }
            if !lib.guest, hub.computer != nil, let d = track?.daw { // Compass Connect: not without an account, and only with the computer online (owner, Dec 8)
                Button { openDAW(d) } label: {
                    // the DAW's own icon when the app has it (the FL Studio logo, as on the desktop), else its initials
                    Group {
                        if UIImage(named: "daw-" + d.id) != nil { Image("daw-" + d.id).resizable().scaledToFit().frame(height: 26) }
                        else { Text(String(d.name.prefix(2)).uppercased()).font(.compass(15, .bold)).foregroundStyle(t.ink) }
                    }
                    .frame(width: 50, height: 50)
                }
                .buttonStyle(.plain).compassSurface(Circle(), theme: t, fill: t.panel)
                .accessibilityLabel("Open in \(d.name) on your computer")
            }
        }
    }
    /// The sleep timer: the music pauses after a while, or at the end of the song.
    private var sleepMenu: some View {
        let on: Bool = p.sleepAt != nil || p.sleepAtEnd
        return Menu {
            Section("Sleep timer") {
                ForEach([15, 30, 45, 60], id: \.self) { m in Button("\(m) minutes") { p.sleep(after: Double(m)) } }
                Button("End of song") { p.sleepAtSongEnd() }
                Button("Off") { p.sleep(after: nil) }
            }
        } label: {
            Image(systemName: on ? "moon.zzz.fill" : "moon.zzz").font(.system(size: 18, weight: .semibold)).foregroundStyle(t.ink)
                .frame(width: 46, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(on ? "Sleep timer on" : "Sleep timer")
    }
    private func sleepText(_ at: Date, now: Date) -> String {
        let m: Int = max(1, Int((at.timeIntervalSince(now) / 60).rounded(.up)))
        return "Sleep in \(m) min"
    }
    private func barIcon(_ sym: String, _ name: String, _ go: @escaping () -> Void) -> some View {
        Button(action: go) { Image(systemName: sym).font(.system(size: 18, weight: .semibold)).frame(width: 46, height: 44).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(name)
    }

    private func openDAW(_ d: Track.DAW) {
        guard let id = track?.id else { return }
        Task {
            do { let pc = try await Hub.shared.openInDAW(trackId: id); show("Opening in \(d.name) on \(pc).") }
            catch { show(error.localizedDescription) }
        }
    }
    private func show(_ s: String) {
        withAnimation { note = s }
        Task { try? await Task.sleep(for: .seconds(3)); withAnimation { if note == s { note = nil } } }
    }
}

/// Ambient panels (owner): untouched for a few seconds, a panel sheds its glass and fades almost away; a touch brings it back.
struct Ambient: ViewModifier {
    var awake: Bool
    @Environment(\.theme) private var t
    func body(content: Content) -> some View {
        content
            // a faint tint of the ink and a hairline, not a dark sunken bar: it blends into the island (owner: "blend it better")
            .background {
                Capsule().fill(t.ink.opacity(t.dark ? 0.06 : 0.05))
                    .overlay(Capsule().strokeBorder(t.ink.opacity(0.09), lineWidth: 1))
                    .opacity(awake ? 1 : 0)
            }
            .opacity(awake ? 1 : 0.3)
    }
}

// MARK: - The bottom bar's sheets

/// What plays next. Tap a song to play it.
struct QueueSheet: View {
    @EnvironmentObject private var p: Player
    @Environment(\.theme) private var t
    var body: some View {
        NavigationStack {
            List {
                // by place, in the order they play (shuffled too): the same song can be in the queue twice
                ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                    Button { p.jump(to: r.i) } label: {
                        HStack(spacing: 12) {
                            Cover(url: r.q.art, px: CoverCache.small).frame(width: 44, height: 44).clipShape(RoundedRectangle(cornerRadius: 6))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(r.q.title).font(.compass(16, .bold)).foregroundStyle(r.i == p.index ? t.ink : t.ink2).lineLimit(2)
                                Text(r.q.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                            }
                            Spacer()
                            if r.i == p.index { Image(systemName: "speaker.wave.2.fill").foregroundStyle(t.ink) }
                        }
                    }.listRowBackground(Color.clear)
                    .deleteDisabled(r.i == p.index)
                }
                // swipe a song left to take it out; drag the handles to change the order (as on the web app)
                .onDelete { set in
                    let gone: [Int] = set.compactMap { rows.indices.contains($0) ? rows[$0].i : nil }
                    for i in gone.sorted(by: >) { p.remove(at: i) }
                }
                .onMove { from, to in p.move(from: from, to: to) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Queue").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Clear Up Next") { p.clearUpNext() }.disabled((p.playOrder.firstIndex(of: p.index) ?? p.playOrder.count) + 1 >= p.playOrder.count)
                }
                ToolbarItem(placement: .topBarLeading) { EditButton() }
            }
        }
        .presentationDetents([.island, .large])
    }
    /// Each song's place in the queue, in the order they play.
    private var rows: [(i: Int, q: QueueItem)] {
        var out: [(i: Int, q: QueueItem)] = []
        for i in p.playOrder where p.queue.indices.contains(i) { out.append((i, p.queue[i])) }
        return out
    }
}

/// The song's notes and lyrics (the song's lyrics field, as on the desktop).
struct NotesSheet: View {
    var track: Track?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    var body: some View {
        NavigationStack {
            TextEditor(text: $text).font(.compass(17)).scrollContentBackground(.hidden).padding(.horizontal, 14)
                .overlay(alignment: .topLeading) { if text.isEmpty { Text("Notes and lyrics for this song").font(.compass(17)).foregroundStyle(t.ink3).padding(.horizontal, 19).padding(.top, 8).allowsHitTesting(false) } }
                .disabled(track == nil)
                .navigationTitle("Notes").navigationBarTitleDisplayMode(.inline)
        }
        .onAppear { text = track?.lyrics ?? "" }
        // saved when the sheet closes, no Save key (owner, Dec 8: simpler)
        .onDisappear { save() }
        .presentationDetents([.island, .large])
    }
    private func save() {
        guard let tr = track, text != (tr.lyrics ?? "") else { return }
        let id: String = tr.id
        let lyrics: String = text
        Task { await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["lyrics": lyrics]]) }
    }
}

/// Comments on the song.
struct CommentsSheet: View {
    var track: Track?
    @Environment(\.theme) private var t
    var body: some View {
        NavigationStack {
            // PLACEHOLDER before 1.0: song comments need a server route for library songs (only Store comments exist today)
            VStack(spacing: 10) {
                Image(systemName: "bubble.left.and.bubble.right").font(.system(size: 34)).foregroundStyle(t.ink3)
                Text("Comments on songs are not available yet.").font(.compass(17, .bold))
                Text("They will appear here when the Compass server supports them.").font(.compass(15)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
            }.padding(30).frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle("Comments").navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.island, .large])
    }
}

/// The Music Player's flat cover, between the covers of the songs either side (owner: "allow for swiping in cover to
/// switch to next or previous song"). It follows the finger; let go past a third of its width (or with a flick) and it
/// snaps on to that song, else it springs back. Where there is no song that way it only gives a little.
struct CoverSwipe: View {
    var current: URL?
    var before: URL?
    var after: URL?
    /// The song shown: when it changes the cover is back in the middle.
    var id: String
    var next: () -> Void
    var previous: () -> Void
    var tap: () -> Void
    /// Where the cover was let go, for the snap on or back.
    @State private var dx: CGFloat = 0
    /// The finger's pull while it is down. It goes back to nothing by itself when a swipe is cut short (the sheet's own
    /// drag or a call took it), which left the cover stuck halfway (owner, Dec 8: "the other cover will remain").
    @GestureState private var pull: (x: CGFloat, sideways: Bool?) = (0, nil)

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, gap: CGFloat = 28, off = dx + pull.x
            ZStack {
                if off > 0, before != nil { card(before).offset(x: off - w - gap) }
                card(current).offset(x: off).scaleEffect(1 - min(1, abs(off) / w) * 0.06)
                if off < 0, after != nil { card(after).offset(x: off + w + gap) }
            }
            .frame(width: w, height: g.size.height)
            .contentShape(Rectangle())
            .onTapGesture(perform: tap)
            .gesture(DragGesture(minimumDistance: 10)
                .updating($pull) { v, st, _ in
                    if st.sideways == nil { st.sideways = abs(v.translation.width) > abs(v.translation.height) }
                    guard st.sideways == true else { return }
                    st.x = damped(v.translation.width)
                }
                .onEnded { v in
                    guard abs(v.translation.width) > abs(v.translation.height) else { return }
                    var t = Transaction(); t.disablesAnimations = true
                    withTransaction(t) { self.dx = damped(v.translation.width) } // the pull ends here; the cover stays where it was let go
                    let dx = self.dx, flick = v.predictedEndTranslation.width
                    let goNext = after != nil && (dx < -w / 3 || flick < -w * 0.7)
                    let goBack = before != nil && (dx > w / 3 || flick > w * 0.7)
                    if goNext || goBack {
                        Haptic.tap()
                        // no bounce, and the song changes only once the slide is over: a spring still moving when the
                        // cover was put back left the last cover showing at the edge (owner, Dec 8, circled)
                        withAnimation(.easeOut(duration: 0.22), completionCriteria: .removed) { self.dx = goNext ? -(w + gap) : w + gap } completion: {
                            var t = Transaction(); t.disablesAnimations = true
                            withTransaction(t) { goNext ? next() : previous(); self.dx = 0 }
                        }
                    } else {
                        withAnimation(.spring(duration: 0.35, bounce: 0.35)) { self.dx = 0 }
                    }
                })
        }
        .aspectRatio(1, contentMode: .fit)
        // the new song's cover has slid into the middle: it is the current one now, with no jump
        .onChange(of: id) { _, _ in var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { dx = 0 } }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cover")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction(named: "Next song") { next() }
        .accessibilityAction(named: "Previous song") { previous() }
        .accessibilityAction { tap() }
    }

    /// Nothing that way: it only gives a little.
    private func damped(_ x: CGFloat) -> CGFloat { (x < 0 && after == nil) || (x > 0 && before == nil) ? x * 0.25 : x }

    private func card(_ u: URL?) -> some View {
        Cover(url: u).aspectRatio(1, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .shadow(color: .black.opacity(0.5), radius: 18, y: 10)
    }
}

/// Compass Connect: the account's online devices; tap one to play there, or This iPhone to take playback back.
struct DevicesSheet: View {
    @ObservedObject private var hub = Hub.shared
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss

    private var others: [Hub.Device] { hub.devices.filter { $0.online && $0.canPlay && $0.sync } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Play on").font(.compass(22, .bold)).foregroundStyle(t.ink)
            // just the devices: the Playback sync switch lives in Settings; picking a device turns sync on (owner, Dec 8: simpler)
            row("iphone", "This iPhone", "Phone", hub.remote == nil) { Task { await hub.transfer(to: nil) }; dismiss() }
            ForEach(others) { d in
                row(icon(d), d.name, d.label, hub.remote?.device.id == d.id) { playOn(d) }
            }
            if others.isEmpty {
                Text("No other device is online. Open Compass Music Player on another device signed in to this account.").font(.compass(16)).foregroundStyle(t.ink3)
            }
            Spacer(minLength: 0)
        }
        .padding(20).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(t.ground.ignoresSafeArea())
        .task { await hub.refresh() }
    }

    /// Plays on that device, turning Playback sync on first when it is off (the same call as the Settings switch).
    private func playOn(_ d: Hub.Device) {
        if !hub.syncOn { hub.setSync(true) }
        Task { await hub.transfer(to: d) }
        dismiss()
    }

    private func icon(_ d: Hub.Device) -> String {
        switch d.kind {
        case "desktop": return "desktopcomputer"
        case "phone": return "iphone"
        case "tv": return "tv"
        default: return "globe"
        }
    }

    private func row(_ sym: String, _ name: String, _ label: String, _ on: Bool, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            HStack(spacing: 14) {
                Image(systemName: sym).font(.system(size: 22, weight: .semibold)).frame(width: 34)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(.compass(17, .bold)).lineLimit(1)
                    Text(label).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                }
                Spacer(minLength: 0)
                if on { Image(systemName: "checkmark").font(.system(size: 17, weight: .bold)) }
            }
            .foregroundStyle(t.ink).padding(.horizontal, 16).frame(minHeight: 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).compassSurface(RoundedRectangle(cornerRadius: 18, style: .continuous), theme: t, fill: t.panel)
        .accessibilityLabel(name + (on ? ", playing here" : ""))
    }
}
