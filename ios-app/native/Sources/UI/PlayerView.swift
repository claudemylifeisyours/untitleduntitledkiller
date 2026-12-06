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
    @State private var pull: CGFloat = 0 // how far the sheet is pulled down
    @State private var fmt: Fmt = .cd
    @State private var touched = Date()
    @State private var awake = true
    @State private var sheet: Sheet?
    @State private var menu = false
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
            // the grabber: tap it or pull it down to close (owner: it did nothing)
            Capsule().fill(t.ink.opacity(0.25)).frame(width: 40, height: 5).padding(.vertical, 12)
                .frame(maxWidth: .infinity).contentShape(Rectangle())
                .onTapGesture { close() }
                .accessibilityAddTraits(.isButton).accessibilityLabel("Close")
            if hasCD || hasVinyl { formatSwitch.padding(.top, 10) } else { Color.clear.frame(height: 44) }

            // the album fills the width and takes the height left over, so nothing bunches up in the middle of a tall
            // phone with empty space below (owner)
            stage.frame(maxWidth: .infinity, maxHeight: .infinity).padding(.top, 10).padding(.bottom, 14)

            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    (Text(item?.title ?? "") + (item?.explicit == true ? Text("  ") + Text(Image(systemName: "e.square.fill")).foregroundColor(t.ink3) : Text("")))
                        .font(.compass(24, .bold)).lineLimit(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true)
                    Text(item?.artist ?? "").font(.compass(18, .bold)).foregroundStyle(t.ink3).lineLimit(2)
                }
                Spacer(minLength: 0)
                if track != nil {
                    Button { menu = true } label: { Image(systemName: "ellipsis").font(.system(size: 20, weight: .bold)) }.buttonStyle(.key(40))
                }
            }.padding(.horizontal, 24)

            VStack(spacing: 4) {
                Scrubber(progress: p.duration > 0 ? p.time / p.duration : 0, height: 4, knob: 14) { p.seek($0 * p.duration) }
                HStack { LCD(text: clock(p.time), size: 13); Spacer(); LCD(text: "-" + clock(max(0, p.duration - p.time)), size: 13) }
            }.padding(.horizontal, 24).padding(.top, 14)

            HStack(spacing: 0) {
                Spacer()
                Button { p.previous() } label: { Image(systemName: "backward.end.fill").font(.system(size: 26)) }.buttonStyle(.key(58))
                Spacer()
                Button { p.toggle() } label: { Image(systemName: p.playing ? "pause.fill" : "play.fill").font(.system(size: 32)) }.buttonStyle(.key(82, silver: true))
                Spacer()
                Button { p.next() } label: { Image(systemName: "forward.end.fill").font(.system(size: 26)) }.buttonStyle(.key(58))
                Spacer()
            }.padding(.horizontal, 24).padding(.top, 20)

            bottomBar.padding(.horizontal, 18).padding(.top, 26).padding(.bottom, 10)
        }
        .foregroundStyle(t.ink)
        .background(ZStack { t.ground; RadialGradient(colors: [Wash.shared.c1.opacity(0.35), .clear], center: .init(x: 0.5, y: 0.3), startRadius: 0, endRadius: 360) }.ignoresSafeArea())
        .overlay(alignment: .top) { if let n = note { Text(n).font(.compass(15, .bold)).padding(.horizontal, 16).padding(.vertical, 10).island(14).padding(.top, 60).transition(.opacity) } }
        .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in wake() })
        .offset(y: pull)
        .simultaneousGesture(DragGesture(minimumDistance: 12)
            .onChanged { v in if v.translation.height > 0 && abs(v.translation.height) > abs(v.translation.width) { pull = v.translation.height } }
            .onEnded { v in
                if pull > 110 || v.predictedEndTranslation.height > 320 { close() }
                withAnimation(.spring(duration: 0.3)) { pull = 0 }
            })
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
        .sheet(isPresented: $menu) { if let tr = track { TrackMenu(track: tr, col: col, art: item?.art).compassSheet() } }
        .fullScreenCover(isPresented: $editor) { if let tr = track { EditorView(track: tr, col: col) } }
    }

    // MARK: the album

    @ViewBuilder private var stage: some View {
        if let ref, fmt != .cover, (fmt == .cd ? hasCD : hasVinyl) {
            AlbumArt3D(ref: ref, fmt: fmt == .vinyl ? .vinyl : .cd, art: item?.art, turning: p.playing).id(ref.id + (fmt == .vinyl ? "v" : "c"))
        } else {
            Cover(url: item?.art).aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 10)).shadow(color: .black.opacity(0.6), radius: 26, y: 18)
                .padding(.horizontal, 24)
        }
    }

    private func findCases() async {
        guard let ref else { hasCD = false; hasVinyl = false; return }
        async let cd = CaseModels.shared.scene(ref, .cd)
        async let vin = CaseModels.shared.scene(ref, .vinyl)
        let (c, v) = await (cd, vin)
        hasCD = c != nil; hasVinyl = v != nil
        fmt = col?.mainFmt == "vinyl" && hasVinyl ? .vinyl : hasCD ? .cd : hasVinyl ? .vinyl : .cover
    }

    // MARK: CD | 🎨 | Vinyl (ambient)

    private var formatSwitch: some View {
        HStack(spacing: 2) {
            if hasCD { seg(.cd) { Text("CD") } }
            seg(.cover) { Image(systemName: "paintpalette").font(.system(size: 15, weight: .semibold)) }
            if hasVinyl { seg(.vinyl) { Text("VINYL") } }
        }
        .font(.compass(12.5, .bold)).kerning(1.2)
        .padding(3)
        .modifier(Ambient(awake: awake))
        .onTapGesture { wake() }
    }
    private func seg<L: View>(_ f: Fmt, @ViewBuilder _ label: () -> L) -> some View {
        Button { wake(); withAnimation(.spring(duration: 0.3)) { fmt = f } } label: {
            label().foregroundStyle(fmt == f ? t.ink : t.ink3).frame(minWidth: f == .cover ? 34 : 70, minHeight: 30)
                .background { if fmt == f && awake { RoundedRectangle(cornerRadius: 8, style: .continuous).fill(t.sel) } }
        }.buttonStyle(.plain)
    }
    private func wake() { touched = Date(); if !awake { withAnimation(.easeOut(duration: 0.25)) { awake = true } } }

    // MARK: bottom bar

    private var bottomBar: some View {
        HStack(spacing: 10) {
            HStack(spacing: 4) {
                barIcon("text.badge.plus", "Queue") { sheet = .queue }
                barIcon("doc.text", "Notes") { sheet = .notes }
                if !lib.guest { barIcon("bubble.left", "Comments") { sheet = .comments } } // song comments are a cloud feature
            }
            .padding(5).compassSurface(Capsule(), theme: t, fill: t.panel)
            Spacer(minLength: 0)
            if !lib.guest, let d = track?.daw { // Compass Connect: not without an account
                Button { openDAW(d) } label: {
                    Text(d.id == "fl" ? "FL" : String(d.name.prefix(2)).uppercased())
                        .font(.compass(15, .bold)).foregroundStyle(d.id == "fl" ? Color(hex: 0xff9b1a) : t.ink)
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
        Button(action: go) { Image(systemName: sym).font(.system(size: 18, weight: .semibold)).frame(width: 46, height: 40).contentShape(Rectangle()) }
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
            .background { Capsule().fill(.clear).compassSurface(RoundedRectangle(cornerRadius: 11, style: .continuous), theme: t).opacity(awake ? 1 : 0) }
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
                ForEach(Array(p.queue.enumerated()), id: \.element.id) { i, q in
                    Button { p.play(p.queue, at: i) } label: {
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
                }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Queue").navigationBarTitleDisplayMode(.inline)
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
