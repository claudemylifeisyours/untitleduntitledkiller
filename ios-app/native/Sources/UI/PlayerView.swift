import SwiftUI

/// The Music Player (owner's reference; laid out like the desktop's):
///  - At the top, CD | 🎨 | Vinyl, ambient: with nothing touched for a few seconds it sheds its glass and fades almost
///    away, and the first touch brings it back. It shows only when the album has a real case in the cloud.
///  - In the middle the album: its real 3D case (the one its author or the user saved; it turns slowly while the music
///    plays), or its flat cover. A case the app would lay out by itself never shows.
///  - The song and artist (never cut short), ⋯ for the song menu.
///  - A progress bar with the times. Previous, play (the white key), next. No volume control (owner).
///  - At the bottom: Queue, Notes and Comments in one glass pill; on the right the DAW key (only when the song has a
///    project on the computer; it opens there through Compass Connect) and Edit.
struct PlayerView: View {
    var close: () -> Void
    @EnvironmentObject private var p: Player
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @ObservedObject private var wash = Wash.shared // Crystal's glow follows the playing cover
    @State private var fmt: Fmt = .cd
    @AppStorage("player.fmt") private var chosenFmt = "" // CD, art or vinyl as last picked: kept from song to song (owner)
    @State private var touched = Date()
    @State private var awake = true
    @State private var sheet: Sheet?
    @State private var menu = false
    @State private var coverSheet = false
    @State private var editor = false
    @State private var note: String?
    @State private var hasCD = false
    @State private var hasVinyl = false

    enum Fmt: Hashable { case cd, cover, vinyl }
    enum Sheet: String, Identifiable { case queue, notes, comments; var id: String { rawValue } }

    private var item: QueueItem? { p.current }
    private var track: Track? { item?.trackId.flatMap(lib.track) }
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
        }
        .foregroundStyle(t.ink)
        .overlay(alignment: .top) { if let n = note { Text(n).font(.compass(15, .bold)).padding(.horizontal, 16).padding(.vertical, 10).island(14).padding(.top, 60).transition(.opacity) } }
        .touchWatch { wake() } // any touch wakes the controls; a SwiftUI drag here held back scrolls and sliders
        .task(id: item?.id) { await findCases() }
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
    /// Its handle sits on its top edge: tap it, or pull the island down, to close.
    private var island: some View {
        VStack(spacing: 0) {
            if hasCD || hasVinyl { formatSwitch.padding(.top, 4) }

            Color.clear.aspectRatio(1, contentMode: .fit).frame(maxWidth: .infinity)
                .overlay { stage }
                // the art's place on screen: RootView's pull-to-close ignores drags that start here (they turn the 3D case)
                .background { GeometryReader { g in Color.clear.preference(key: PlayerArtFrameKey.self, value: g.frame(in: .global)) } }
                .padding(.top, 16)
            // the song and artist under the album (owner)
            ZStack(alignment: .trailing) {
                VStack(spacing: 3) {
                    (Text(item?.title ?? "") + (item?.explicit == true ? Text("  ") + Text(Image(systemName: "e.square.fill")).foregroundColor(t.ink3) : Text("")))
                        .font(.compass(21, .bold)).lineLimit(4).fixedSize(horizontal: false, vertical: true)
                    Text(item?.artist ?? "").font(.compass(16)).foregroundStyle(t.ink3).lineLimit(2)
                }
                .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.horizontal, 40)
                if track != nil {
                    Button { menu = true } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(44))
                        .accessibilityLabel("Song menu")
                }
            }.padding(.top, 16)

            VStack(spacing: 6) {
                Scrubber(progress: p.duration > 0 ? p.time / p.duration : 0, height: 4, knob: 14) { p.seek($0 * p.duration) }
                LCD(text: clock(p.time) + " / " + clock(p.duration), size: 14)
            }.padding(.top, 20)

            HStack(spacing: 0) {
                // shuffle and repeat at the ends, as on the web app's player (lit when on)
                Button { UISelectionFeedbackGenerator().selectionChanged(); p.toggleShuffle() } label: {
                    Image(systemName: "shuffle").font(.system(size: 17, weight: .bold)).foregroundStyle(p.shuffle ? t.ink : t.ink3)
                }.buttonStyle(.plain).frame(width: 44, height: 44).accessibilityLabel(p.shuffle ? "Shuffle on" : "Shuffle off")
                Spacer()
                Button { p.previous() } label: { Image(systemName: "backward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54))
                Spacer()
                Button { p.toggle() } label: { if p.waiting { ProgressView() } else { PlayPauseIcon(playing: p.playing, font: .system(size: 30)) } }.buttonStyle(.key(76, silver: true))
                Spacer()
                Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 24)) }.buttonStyle(.key(54))
                Spacer()
                Button { UISelectionFeedbackGenerator().selectionChanged(); p.cycleRepeat() } label: {
                    Image(systemName: p.repeatMode == .one ? "repeat.1" : "repeat").font(.system(size: 17, weight: .bold)).foregroundStyle(p.repeatMode == .off ? t.ink3 : t.ink)
                }.buttonStyle(.plain).frame(width: 44, height: 44)
                    .accessibilityLabel(p.repeatMode == .off ? "Repeat off" : p.repeatMode == .all ? "Repeat all" : "Repeat this song")
            }.padding(.horizontal, 4).padding(.top, 16)
        }
        .padding(.horizontal, 20).padding(.top, 26).padding(.bottom, 20)
        // the cover's glow is Crystal's only (Movie and Classic ignore the wash)
        .background(ZStack { t.ground; if t.clear { RadialGradient(colors: [wash.c1.opacity(0.35), .clear], center: .init(x: 0.5, y: 0.3), startRadius: 0, endRadius: 360) } })
        .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 36, style: .continuous).strokeBorder(t.ink.opacity(0.14), lineWidth: 1))
        .shadow(color: .black.opacity(0.55), radius: 28, y: 12)
        .overlay(alignment: .top) {
            // the handle, on the island's top edge
            Capsule().fill(t.ink.opacity(0.55)).frame(width: 46, height: 6)
                .padding(.vertical, 12).padding(.horizontal, 30).contentShape(Rectangle())
                .offset(y: -18)
                .onTapGesture { close() }
                .accessibilityAddTraits(.isButton).accessibilityLabel("Close")
        }
        .padding(.horizontal, 12)
    }

    // MARK: the album

    @ViewBuilder private var stage: some View {
        if let ref, fmt != .cover, (fmt == .cd ? hasCD : hasVinyl) {
            // the player shows the chosen CD or vinyl even when the album page is set to Flat
            AlbumArt3D(ref: ref, fmt: fmt == .vinyl ? .vinyl : .cd, art: item?.art, turning: false, ignoreFlat: true).id(ref.id + (fmt == .vinyl ? "v" : "c")) // never turns on its own: a tap flips or spins it (owner)
        } else {
            Cover(url: item?.art).aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous)).shadow(color: .black.opacity(0.5), radius: 18, y: 10)
                // tap: the cover sheet (every cover, the CD and the vinyl), as on the album page
                .contentShape(Rectangle())
                .onTapGesture { if ref != nil { coverSheet = true } }
                .sheet(isPresented: $coverSheet) { if let ref { CoverSheet(ref: ref).compassSheet() } }
        }
    }

    private func findCases() async {
        guard let ref else { hasCD = false; hasVinyl = false; return }
        async let cd = CaseModels.shared.scene(ref, .cd)
        async let vin = CaseModels.shared.scene(ref, .vinyl)
        let (c, v) = await (cd, vin)
        hasCD = c != nil; hasVinyl = v != nil
        // the pick stays for the next song (it went back to CD on each new song, owner); where the album hasn't got it,
        // its own main format
        switch chosenFmt {
        case "cover": fmt = .cover
        case "vinyl" where hasVinyl: fmt = .vinyl
        case "cd" where hasCD: fmt = .cd
        default: fmt = col?.mainFmt == "vinyl" && hasVinyl ? .vinyl : hasCD ? .cd : hasVinyl ? .vinyl : .cover
        }
    }

    // MARK: CD | 🎨 | Vinyl (ambient)

    private var formatSwitch: some View {
        HStack(spacing: 2) {
            if hasCD { seg(.cd) { LogoDisc(color: fmt == .cd ? t.ink : t.ink3).frame(width: 30, height: 30).accessibilityLabel("CD") } } // the Compass CD logo, not the word (owner)
            seg(.cover) { Image(systemName: "paintpalette").font(.system(size: 15, weight: .semibold)) }
            if hasVinyl { seg(.vinyl) { Text("VINYL") } }
        }
        .font(.compass(12.5, .bold)).kerning(1.2)
        .padding(.horizontal, 3) // each segment adds its own 3 above and below: 44 points to tap
        .modifier(Ambient(awake: awake))
        .onTapGesture { wake() }
    }
    private func seg<L: View>(_ f: Fmt, @ViewBuilder _ label: () -> L) -> some View {
        Button { wake(); chosenFmt = f == .cd ? "cd" : f == .vinyl ? "vinyl" : "cover"; withAnimation(.spring(duration: 0.3)) { fmt = f } } label: {
            label().foregroundStyle(fmt == f ? t.ink : t.ink3).frame(minWidth: f == .cover ? 38 : 70, minHeight: 38)
                .background { if fmt == f && awake { Capsule().fill(t.sel) } }
                .padding(.vertical, 3).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
    private func wake() { touched = Date(); if !awake { withAnimation(.easeOut(duration: 0.25)) { awake = true } } }

    // MARK: bottom bar

    private var bottomBar: some View {
        HStack(spacing: 10) {
            HStack(spacing: 4) {
                barIcon("text.badge.plus", "Queue") { sheet = .queue }
                // Notes and Comments belong to a library song: none for a digital album's song (no track)
                if track != nil { barIcon("doc.text", "Notes") { sheet = .notes } }
                if !lib.guest && track != nil { barIcon("bubble.left", "Comments") { sheet = .comments } } // song comments are a cloud feature
            }
            .padding(5).compassSurface(Capsule(), theme: t, fill: t.panel)
            Spacer(minLength: 0)
            if !lib.guest, let d = track?.daw { // Compass Connect: not without an account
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
            if track != nil {
                Button { editor = true } label: {
                    Label("Edit", systemImage: "pencil").font(.compass(16, .bold)).padding(.horizontal, 18).frame(height: 50)
                }
                .buttonStyle(.plain).compassSurface(Capsule(), theme: t, fill: t.panel)
            }
        }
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
            .background { Capsule().fill(.clear).compassSurface(Capsule(), theme: t).opacity(awake ? 1 : 0) }
            .opacity(awake ? 1 : 0.3)
    }
}

/// The Music Player's album art, in global coordinates (RootView keeps the pull-to-close off it).
struct PlayerArtFrameKey: PreferenceKey {
    static var defaultValue: CGRect = .zero
    static func reduce(value: inout CGRect, nextValue: () -> CGRect) { let n = nextValue(); if n != .zero { value = n } }
}

// MARK: - The bottom bar's sheets

/// What plays next. Tap a song to play it.
struct QueueSheet: View {
    @EnvironmentObject private var p: Player
    @Environment(\.theme) private var t
    var body: some View {
        NavigationStack {
            List {
                // by place: the same song can be in the queue twice
                ForEach(Array(p.queue.enumerated()), id: \.offset) { i, q in
                    Button { p.jump(to: i) } label: {
                        HStack(spacing: 12) {
                            Cover(url: q.art).frame(width: 44, height: 44).clipShape(RoundedRectangle(cornerRadius: 6))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(q.title).font(.compass(16, .bold)).foregroundStyle(i == p.index ? t.ink : t.ink2).lineLimit(2)
                                Text(q.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                            }
                            Spacer()
                            if i == p.index { Image(systemName: "speaker.wave.2.fill").foregroundStyle(t.ink) }
                        }
                    }.listRowBackground(Color.clear)
                    .deleteDisabled(i == p.index)
                }
                // swipe a song left to take it out; drag the handles to change the order (as on the web app)
                .onDelete { set in for i in set.sorted(by: >) { p.remove(at: i) } }
                .onMove { from, to in p.move(from: from, to: to) }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Queue").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Clear") { p.clearUpNext() }.disabled(p.queue.count <= max(0, p.index) + 1)
                }
                ToolbarItem(placement: .topBarLeading) { EditButton() }
            }
        }
        .presentationDetents([.medium, .large])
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
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save") {
                            if let tr = track { Task { await lib.apply(["op": "setTrackMeta", "trackId": tr.id, "fields": ["lyrics": text]]) } }
                            dismiss()
                        }.disabled(track == nil || text == (track?.lyrics ?? ""))
                    }
                }
        }
        .onAppear { text = track?.lyrics ?? "" }
        .presentationDetents([.medium, .large])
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
        .presentationDetents([.medium])
    }
}
