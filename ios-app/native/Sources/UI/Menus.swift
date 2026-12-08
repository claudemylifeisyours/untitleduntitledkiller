import SwiftUI
import UniformTypeIdentifiers
import AVFoundation
import LinkPresentation

/// One row of a Compass menu, as in the desktop's menus: a plain icon, the label, a side note.
struct MenuRow: Identifiable {
    /// Stable between renders (a fresh UUID each time made SwiftUI rebuild every row): the title and symbol, or `key`
    /// where titles can repeat (versions with the same name).
    var id: String { key ?? title + "|" + sym }
    var sym: String
    var title: String
    /// A picture from the asset catalogue shown instead of the symbol (the DAW's own icon), when the app has it.
    var img: String? = nil
    var note: String? = nil
    var chevron = false
    /// Not available yet: shown dimmed with the note "Not available yet".
    var soon = false
    /// Shown but cannot be chosen (the note says why).
    var off = false
    var danger = false
    /// Names the row when its title is not unique in its group.
    var key: String? = nil
    /// A drop-down instead of an action: each choice's name, whether it is the current one, and what it does.
    var choices: [(String, Bool, () -> Void)]? = nil
    var run: () -> Void = {}
}

/// A group of rows, as in the desktop's menus: plain icons, no boxes, a hairline between groups. The sheet itself is the
/// one panel (no card per group).
struct MenuGroup: View {
    var rows: [MenuRow]
    var divider = true
    @Environment(\.theme) private var t
    var body: some View {
        VStack(spacing: 0) {
            ForEach(rows) { r in
                if let cs = r.choices {
                    // a drop-down row (owner: the cover choice with "Use global")
                    Menu {
                        ForEach(Array(cs.enumerated()), id: \.offset) { _, c in
                            Button(action: c.2) { if c.1 { Label(c.0, systemImage: "checkmark") } else { Text(c.0) } }
                        }
                    } label: { rowLabel(r, dropDown: true) }
                    .buttonStyle(MenuRowStyle())
                } else {
                Button(action: r.run) { rowLabel(r) }
                .buttonStyle(MenuRowStyle()).disabled(r.soon || r.off).opacity(r.soon || r.off ? 0.5 : 1)
                }
            }
            if divider { Rectangle().fill(t.line).frame(height: 1).padding(.vertical, 5).padding(.horizontal, 8) }
        }
    }
    private func rowLabel(_ r: MenuRow, dropDown: Bool = false) -> some View {
                    HStack(spacing: 14) {
                        Group {
                            if let i = r.img, UIImage(named: i) != nil { Image(i).resizable().scaledToFit().frame(width: 22, height: 22) }
                            else { Image(systemName: r.sym).font(.system(size: 17, weight: .medium)).foregroundStyle(r.danger ? t.danger : t.ink2) }
                        }.frame(width: 24)
                        Text(r.title).font(.compass(16.5)).foregroundStyle(r.danger ? t.danger : t.ink)
                        Spacer(minLength: 6)
                        if let n = r.note ?? (r.soon ? "Not available yet" : nil) { Text(n).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(3).multilineTextAlignment(.trailing) }
                        if dropDown { Image(systemName: "chevron.up.chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(t.ink3) }
                        else if r.chevron { Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(t.ink3) }
                    }
                    .padding(.horizontal, 12).frame(minHeight: 46).contentShape(Rectangle())
    }
}

/// A row lights up while pressed, as on the desktop.
struct MenuRowStyle: ButtonStyle {
    @Environment(\.theme) private var t
    func makeBody(configuration c: Configuration) -> some View {
        c.label.background(Capsule().fill(t.sel.opacity(c.isPressed ? 1 : 0)))
            .onChange(of: c.isPressed) { _, down in if down { Haptic.tap() } }
    }
}

/// A sheet in the Compass look: one solid panel.
struct CompassSheet<Content: View>: View {
    @ViewBuilder var content: Content
    @Environment(\.theme) private var t
    var body: some View {
        ScrollView { VStack(spacing: 0) { content }.padding(.horizontal, 10).padding(.top, 18).padding(.bottom, 30) }
            // the sheet's own background only: a second panel here stopped short of the sheet's edges in a part-way sheet
            // (owner, Dec 7: a lighter box inside the menu)
            .modifier(SheetBackground())
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(24)
            .environment(\.theme, t)
    }
}

// MARK: - a song in the cloud

struct TrackMenu: View {
    var track: Track
    var col: Col?
    var art: URL?
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var moreOpen = false
    @State private var versions = false
    @State private var renaming = false
    @State private var name = ""
    @State private var editingTitle = false
    @FocusState private var titleFocus: Bool
    @State private var exportURL: URL?
    @State private var busy: String?
    @State private var deleting = false
    @State private var moveTo = false
    @State private var moving = false
    @State private var trackScreen = false
    @State private var editor = false
    @State private var newFolder: String?
    @State private var addTo = false
    @State private var dupTo = false
    @State private var snippet = false
    @State private var sharing = false
    @State private var notes = false
    /// Swiping the menu up shows every option (owner, Dec 7); the compact menu opens part way.
    @State private var detent: PresentationDetent = .fraction(0.7)
    /// Screenshots only: open already swiped up.
    var demoMore = false

    /// compacted (owner, Dec 7: "menus are too convoluted on mobile"): Share holds the link, Messages, Snippet
    /// and Export; the rarer actions fold under More options; the editor, cut on Dec 7, is back under Edit… (owner, Dec 8).
    /// Built step by step: one long `+` chain is too slow for the type checker.
    /// The desktop's middle block (trackMenuBase, Cosmo's drift audit, Dec 8): Details, Notes, Share, Status, then Move;
    /// Duplicate and Add to project stay in view (owner, Dec 7).
    private var compactRows: [MenuRow] {
        let written: String? = (tr.lyrics ?? "").isEmpty ? nil : "Written"
        // Details lives in Track Menu… only (owner, Dec 8; iOS only)
        var r: [MenuRow] = [MenuRow(sym: "note.text", title: "Notes…", note: written) { notes = true }]
        // Export (owner, Dec 8): the audio file as it is, to any app; Share is the link
        r.append(MenuRow(sym: "square.and.arrow.up.on.square", title: "Export", note: tr.ext.uppercased()) { export() })
        if !lib.guest { r.append(MenuRow(sym: "link", title: "Share…") { sharing = true }) }
        // Status moved to Track Menu…, under Details (owner, Dec 8; iOS only)
        // Move (desktop's Move ›): the tracklist or a disc, Undesignated, Instrumentals, Alternates, or another project
        if (col.map { !$0.isLocalAlbum } ?? false) || isUndes { r.append(MenuRow(sym: "arrow.right.square", title: "Move…", chevron: true) { moving = true }) }
        if !lib.guest {
            r.append(MenuRow(sym: "plus.square.on.square", title: "Duplicate", chevron: true) { dupTo = true })
            r.append(MenuRow(sym: "plus.rectangle.on.folder", title: "Add to project…", chevron: true) { addTo = true })
        }
        // the desktop's Remove from project moves the song to the project's Undesignated (tr-remove); from Undesignated,
        // or from a local album, it leaves. Delete song under it (trashTrack) takes it out of everything.
        if let c0 = col {
            let id = tr.id, c = lib.col(c0.id) ?? c0
            let leaves = c.isLocalAlbum || c.cuts.contains(id)
            let op: [String: Any] = leaves ? ["op": "removeTrack", "colId": c.id, "trackId": id] : ["op": "moveToCuts", "colId": c.id, "trackId": id]
            r.append(MenuRow(sym: "xmark", title: c.isLocalAlbum ? "Remove from album" : "Remove from project") {
                Task { await lib.apply(op); dismiss() } })
        }
        if !lib.guest { r.append(MenuRow(sym: "trash", title: "Delete song", danger: true) { deleting = true }) }
        // no More options: what was under it (Replace audio, Make it a project) is in Track Menu… now (owner, Dec 8)
        return r
    }

    /// The desktop's first block: Play, Rename, Play next, Track Menu, the DAW, the source, Versions / Replace Track;
    /// then Download (iOS only). No Add to queue (owner, Dec 8).
    private var firstRows: [MenuRow] {
        var r: [MenuRow] = [MenuRow(sym: "play.fill", title: "Play") { Player.shared.play([item]); dismiss() }]
        if !lib.guest { r.append(MenuRow(sym: "pencil", title: "Rename") { name = tr.title; editingTitle = true; titleFocus = true }) }
        r.append(MenuRow(sym: "text.line.first.and.arrowtriangle.forward", title: "Play next") { Player.shared.playNext([item]); dismiss() })
        // the desktop's Track Menu… (owner, Dec 7): the song's own screen of folders
        r.append(MenuRow(sym: "folder", title: "Track Menu…", chevron: true) { trackScreen = true })
        // the editor is back, simpler (owner, Dec 8)
        if !lib.guest { r.append(MenuRow(sym: "slider.horizontal.3", title: "Edit…") { editor = true }) }
        r += dawRows
        if let s = tr.src { r.append(MenuRow(sym: "link", title: "Open on \(s.name)") { if let u = URL(string: s.url) { UIApplication.shared.open(u) } }) }
        let vCount: String? = tr.versions.isEmpty ? nil : String(tr.versions.count + 1)
        r.append(MenuRow(sym: "point.3.connected.trianglepath.dotted", title: "Versions / Replace Track", note: vCount, chevron: true) { versions = true })
        return r + downloadRows
    }
    private var tr: Track { lib.track(track.id) ?? track }
    private var item: QueueItem { Offline.item(tr, in: col, art: art) }

    var body: some View {
        CompassSheet {
            // the song at the top (owner: the desktop's menu, not a big logo with chips): its cover, the title (tap to
            // rename it in place), the artist, and its details in one quiet line
            HStack(spacing: 12) {
                Cover(url: art).frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    if editingTitle {
                        TextField("Title", text: $name)
                            .font(.compass(18, .bold)).focused($titleFocus).submitLabel(.done)
                            .padding(.horizontal, 8).frame(minHeight: 36).slot(8)
                            .onSubmit(saveTitle)
                            .onChange(of: titleFocus) { _, on in if !on { saveTitle() } }
                    } else {
                        Text(tr.title).font(.compass(18, .bold)).lineLimit(3)
                            .contentShape(Rectangle())
                            .onTapGesture { name = tr.title; editingTitle = true; titleFocus = true }
                            .accessibilityAddTraits(.isButton).accessibilityHint("Rename")
                    }
                    if !(tr.artist.isEmpty && (col?.artistLine ?? "").isEmpty) {
                        Text(tr.artist.isEmpty ? (col?.artistLine ?? "") : tr.artist).font(.compass(14.5)).foregroundStyle(t.ink2).lineLimit(1)
                    }
                    if !details_.isEmpty { Text(details_).font(.compass(12.5)).foregroundStyle(t.ink3).lineLimit(1) }
                }
                Spacer(minLength: 0)
            }.padding(.horizontal, 12).padding(.bottom, 10)
            if let b = busy { Text(b).font(.compass(14)).foregroundStyle(t.ink2).padding(.bottom, 6) }
            Rectangle().fill(t.line).frame(height: 1).padding(.horizontal, 8).padding(.bottom, 5)

            MenuGroup(rows: firstRows)
            MenuGroup(rows: compactRows, divider: false)
        }
        .presentationDetents([.fraction(0.7), .large], selection: $detent)
        .onChange(of: detent) { _, d in withAnimation(.easeOut(duration: 0.2)) { moreOpen = d == .large } }
        .onChange(of: moreOpen) { _, o in if o { detent = .large } }
        .onAppear { if demoMore { moreOpen = true } }
        .deleteSong(tr, isPresented: $deleting, busy: $busy) { dismiss() }
        .fullScreenCover(isPresented: $editor) { EditorView(track: tr, col: col) }
        .sheet(isPresented: $trackScreen) { TrackMenuScreen(track: tr, col: col).compassSheet().menuDetents() }
        .sheet(isPresented: $notes) { NotesSheet(track: tr).compassSheet() }
        .sheet(isPresented: $versions) { VersionsView(track: tr).compassSheet() }
        .sheet(isPresented: $sharing) { ShareLinkSheet(kind: .track(tr, col), extras: [
            ("scissors", "Snippet…", { after { snippet = true } })]).compassSheet() }
        .sheet(isPresented: $addTo) { ProjectPicker(title: "Add \(tr.title) to", exclude: col?.id) { o in
            Task { await lib.apply(["op": "addTrack", "colId": o.id, "track": trackPayload(tr)]); await lib.load(); busy = "Added to \(o.name)." } }.compassSheet() }
        .sheet(isPresented: $snippet) { SnippetSheet(track: tr, col: col).compassSheet() }
        .sheet(isPresented: $moving) {
            CompassSheet {
                MenuGroup(rows: placeRows + (lib.guest || col == nil ? [] : [MenuRow(sym: "arrow.right.square", title: "Another project…", chevron: true) {
                    moving = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { moveTo = true } }]), divider: !folderRows.isEmpty)
                if !folderRows.isEmpty { MenuGroup(rows: folderRows, divider: false) }
            }.menuDetents()
            .alert("New folder", isPresented: Binding(get: { newFolder != nil }, set: { if !$0 { newFolder = nil } })) {
                TextField("Name", text: Binding(get: { newFolder ?? "" }, set: { newFolder = $0 }))
                Button("Create") {
                    let n = String((newFolder ?? "").trimmingCharacters(in: .whitespaces).prefix(120)), id = tr.id
                    Task { await lib.apply(["op": "newCutFolder", "folderId": Edits.newId(), "name": n.isEmpty ? "New folder" : n, "trackIds": [id], "at": Int(Date().timeIntervalSince1970 * 1000)]); dismiss() }
                    newFolder = nil
                }
                Button("Cancel", role: .cancel) { newFolder = nil }
            }
        }
        .sheet(isPresented: $dupTo) { ProjectPicker(title: "Duplicate \(tr.title) into", first: col) { o in duplicate(into: o) }.compassSheet() }
        .sheet(isPresented: $moveTo) { ProjectPicker(title: "Move \(tr.title) to", exclude: col?.id) { o in
            guard let c = col else { return }
            Task { await lib.apply(["op": "addTrack", "colId": o.id, "track": trackPayload(tr)]); await lib.apply(["op": "removeTrack", "colId": c.id, "trackId": tr.id]); await lib.load(); dismiss() } }.compassSheet() }
        .sheet(item: $exportURL) { u in ShareSheet(items: [u]).compassSheet() }
        .alert("Rename", isPresented: $renaming) {
            TextField("Title", text: $name)
            Button("Save") { let n = name.trimmingCharacters(in: .whitespaces); if !n.isEmpty { Task { await lib.apply(["op": "renameTrack", "trackId": tr.id, "title": n]) } } }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// Opens the song's DAW project on the account's computer (Compass Connect, as the phone web app).
    private func openDAW(_ d: Track.DAW) {
        Task {
            busy = "Asking your computer to open it…"
            do { let pc = try await Hub.shared.openInDAW(trackId: tr.id); busy = "Opening in \(d.name) on \(pc)." }
            catch { busy = error.localizedDescription }
        }
    }

    private func saveTitle() {
        guard editingTitle else { return }
        editingTitle = false
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if !n.isEmpty, n != tr.title { Task { await lib.apply(["op": "renameTrack", "trackId": tr.id, "title": n]) } }
    }

    private var details_: String {
        var c: [String] = []
        if tr.dur > 0 { c.append(clock(tr.dur)) }
        if let k = tr.key, !k.isEmpty { c.append(k) }
        if let b = tr.bpm, b > 0 { c.append("\(Int(b.rounded())) BPM") }
        if let s = tr.status { c.append(s.capitalized) }
        return c.joined(separator: " · ")
    }
    /// Open in <DAW> on the computer (Compass Connect): not without an account.
    /// Closes the share window, then does `f` (a second window cannot open over one that is closing).
    private func after(_ f: @escaping () -> Void) { sharing = false; Task { try? await Task.sleep(for: .milliseconds(450)); f() } }
    private var dawRows: [MenuRow] {
        guard !lib.guest else { return [] }
        // always there (owner, Dec 7): a song with no linked project says how to link one
        guard let d = tr.daw else { return [MenuRow(sym: "desktopcomputer", title: "Open in FL Studio", img: "daw-fl", note: "Link a project on your computer") {}] }
        return [MenuRow(sym: "desktopcomputer", title: "Open in \(d.name)", img: "daw-" + d.id, note: "On your computer") { openDAW(d) }]
    }
    /// Already downloaded: no Download row (owner); the badge on the title says it is on the phone. Without an account, or
    /// for a song whose audio is kept on this iPhone, it is here already: no Download row either.
    private var downloadRows: [MenuRow] {
        if lib.guest || offline.has(tr.fileKey) || LocalMigration.isOnThisPhone(tr.fileKey) { return [] }
        return [MenuRow(sym: "arrow.down.circle", title: offline.busy.contains(tr.fileKey) ? "Downloading…" : "Download") { download() }]
    }
    /// Share (a cloud feature): not without an account.
    private var shareRows: [MenuRow] { lib.guest ? [] : [MenuRow(sym: "square.and.arrow.up", title: "Share…") { sharing = true }] }
    /// Where the song can go in its project, from where it is now (desktop trackMenuBase `place`): the tracklist (or one
    /// of its discs), Undesignated, Instrumentals, Alternates. Shown in the Move sheet with Another project….
    /// On no project's tracklist: Undesignated, where its song folders are.
    private var isUndes: Bool { !lib.cloud.cols.contains { !$0.isFolder && $0.tracks.contains(tr.id) } }
    /// Undesignated's song folders (desktop ud-dir): into one, out of its folder, or a new folder with this song in it.
    private var folderRows: [MenuRow] {
        guard isUndes, !lib.guest else { return [] }
        let id = tr.id, dirs = lib.cloud.cutDirs, mine = dirs.first { $0.ids.contains(id) }
        func go(_ op: [String: Any]) { Task { await lib.apply(op); dismiss() } }
        var r = dirs.filter { $0.id != mine?.id }.map { f in MenuRow(sym: "folder", title: "Move to " + f.name) { go(["op": "moveToCutFolder", "trackId": id, "folderId": f.id]) } }
        if let m = mine { r.append(MenuRow(sym: "folder.badge.minus", title: "Out of " + m.name) { go(["op": "moveToCutFolder", "trackId": id]) }) }
        r.append(MenuRow(sym: "folder.badge.plus", title: "New folder…") { newFolder = "" })
        return r
    }
    private var placeRows: [MenuRow] {
        guard let c0 = col, !c0.isLocalAlbum, let c = lib.col(c0.id) else { return [] }
        let id = tr.id
        let here = c.tracks.contains(id) ? "tracks" : c.cuts.contains(id) ? "cuts" : c.inst.contains(id) ? "inst" : c.alt.contains(id) ? "alt" : ""
        let outOp = here == "cuts" ? "moveFromCuts" : here == "inst" ? "moveFromInst" : "moveFromAlt"
        func go(_ op: [String: Any]) { Task { await lib.apply(op); dismiss() } }
        var r: [MenuRow] = []
        let discs = c.hasDiscs ? (c.discs ?? []).filter { $0.video != true } : []
        if here == "tracks" {
            let now = c.discId(of: id)
            for d in discs where d.id != now {
                r.append(MenuRow(sym: "opticaldisc", title: "Move to \(c.discLabel(d))") { go(["op": "moveTrackDisc", "colId": c.id, "trackId": id, "discId": d.id]) })
            }
        } else if !here.isEmpty {
            if discs.isEmpty { r.append(MenuRow(sym: "list.number", title: "Move to the tracklist") { go(["op": outOp, "colId": c.id, "trackId": id, "to": "tracks"]) }) }
            for d in discs { r.append(MenuRow(sym: "opticaldisc", title: "Move to \(c.discLabel(d))") { go(["op": outOp, "colId": c.id, "trackId": id, "to": "tracks", "disc": d.id]) }) }
        }
        // Demos is Undesignated's songs marked Demo (the desktop's own definition, see AlbumView); Move is the way to
        // the folders and other projects now that dragging a song off the list is cut (owner, Dec 8)
        let toCuts: [String: Any] = here == "tracks" || here.isEmpty ? ["op": "moveToCuts", "colId": c.id, "trackId": id] : ["op": outOp, "colId": c.id, "trackId": id, "to": "cuts"]
        // the song as the library has it now: the menu's copy can be older (owner, Dec 8: Undesignated sent it to Demos)
        let demo = (lib.track(id) ?? tr).status == "demo"
        if !(here == "cuts" && demo) {
            r.append(MenuRow(sym: "mic", title: "Move to Demos") {
                Task { if here != "cuts" { await lib.apply(toCuts) }; await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "demo"]]); dismiss() } })
        }
        if !(here == "cuts" && !demo) {
            r.append(MenuRow(sym: "tray.and.arrow.down", title: "Move to Undesignated") {
                Task {
                    if here != "cuts" { await lib.apply(toCuts) }
                    // a song with no status counts as a Demo on the desktop: it leaves Demos with a status of its own
                    if ((lib.track(id) ?? tr).status ?? "demo") == "demo" { await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "unmixed"]]) }
                    dismiss()
                } })
        }
        if here != "inst" { r.append(MenuRow(sym: "pianokeys", title: "Move to Instrumentals") { go(["op": "moveToInst", "colId": c.id, "trackId": id]) }) }
        if here != "alt" { r.append(MenuRow(sym: "square.stack", title: "Move to Alternates") { go(["op": "moveToAlt", "colId": c.id, "trackId": id]) }) }
        return r
    }
    private func cycleStatus() {
        let order = ["demo", "unmixed", "final"], cur = order.firstIndex(of: tr.status ?? "demo") ?? 0
        Task { await lib.apply(["op": "setTrackMeta", "trackId": tr.id, "fields": ["status": order[(cur + 1) % 3]]]) }
    }
    private func download() { Task { busy = "Downloading…"; if let u = try? await item.resolve() { try? await offline.save(tr.fileKey, from: u) }; busy = nil } }
    private func export() {
        Task {
            busy = "Preparing the file…"
            // the original file (not the streaming copy); a failure keeps its message on screen
            guard let u = await FileExport.song(tr) else { busy = "The file could not be downloaded."; return }
            exportURL = u; busy = nil
        }
    }
    private func duplicate(into o: Col) {
        Task {
            busy = "Duplicating \(tr.title)…"
            do { try await lib.duplicate(tr, from: col, to: o); busy = o.id == col?.id ? "Duplicated \(tr.title)." : "Duplicated \(tr.title) into \(o.name)." }
            catch { busy = error.localizedDescription }
        }
    }
}

func safeName(_ s: String) -> String { String(s.map { "/\\:*?\"<>|".contains($0) ? "_" : $0 }).trimmingCharacters(in: .whitespaces) }

extension URL: @retroactive Identifiable { public var id: String { absoluteString } }

/// Copies a picked file into this app's temporary folder (the picker's link only lasts while it's open).
enum ImportedFile {
    static func copy(_ u: URL) throws -> URL {
        let ok = u.startAccessingSecurityScopedResource(); defer { if ok { u.stopAccessingSecurityScopedResource() } }
        let dst = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "-" + u.lastPathComponent)
        try FileManager.default.copyItem(at: u, to: dst); return dst
    }
}

struct ShareSheet: UIViewControllerRepresentable {
    var items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: items, applicationActivities: nil) }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}

/// A link that Messages sends as a card (owner, Dec 8: "send as a card like this", as Spotify's links do): the cover,
/// the title and the site, handed to the share window so the card does not wait on the page's own preview.
final class LinkCard: NSObject, UIActivityItemSource {
    let url: URL
    private let meta = LPLinkMetadata()
    init(url: URL, title: String, image: UIImage?) {
        self.url = url
        meta.originalURL = url; meta.url = url; meta.title = title
        if let image { meta.imageProvider = NSItemProvider(object: image) }
    }
    func activityViewControllerPlaceholderItem(_ c: UIActivityViewController) -> Any { url }
    func activityViewController(_ c: UIActivityViewController, itemForActivityType type: UIActivity.ActivityType?) -> Any? { url }
    func activityViewControllerLinkMetadata(_ c: UIActivityViewController) -> LPLinkMetadata? { meta }
}

/// Details & credits: what the desktop's Details window edits (setTrackMeta).
struct TrackDetails: View {
    var track: Track
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @State private var artist = ""; @State private var bpm = ""; @State private var key = ""; @State private var genre = ""; @State private var year = ""
    @State private var isrc = ""; @State private var label = ""; @State private var copyright = ""; @State private var explicit = false
    /// when the song was recorded, kept as "yyyy-MM-dd" in its meta (owner, Dec 8: in place of the lyrics)
    @State private var recorded: Date?
    private static let day: DateFormatter = { let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }()
    var body: some View {
        NavigationStack {
            Form {
                Section("Song") { TextField("Artist", text: $artist); TextField("Tempo (BPM)", text: $bpm).keyboardType(.decimalPad); TextField("Key", text: $key); Toggle("Explicit", isOn: $explicit) }
                Section("Release") { TextField("Genre", text: $genre); TextField("Year", text: $year).keyboardType(.numberPad); TextField("ISRC", text: $isrc); TextField("Label", text: $label); TextField("Copyright", text: $copyright) }
                Section("Recording") {
                    if let r = recorded {
                        DatePicker("Recording date", selection: Binding(get: { r }, set: { recorded = $0 }), in: ...Date(), displayedComponents: .date)
                        Button("Remove recording date", role: .destructive) { recorded = nil }
                    } else {
                        Button("Add recording date") { recorded = Date() }
                    }
                }
            }
            .navigationTitle("Details & credits").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.bold() }
            }
        }
        .onAppear {
            artist = track.artist; bpm = track.bpm.map { String(format: "%g", $0) } ?? ""; key = track.key ?? ""; recorded = track.meta?.recorded.flatMap(Self.day.date)
            genre = track.meta?.genre ?? ""; year = track.meta?.year ?? ""; isrc = track.meta?.isrc ?? ""; label = track.meta?.label ?? ""; copyright = track.meta?.copyright ?? ""; explicit = track.explicit
        }
    }
    private func save() {
        var f: [String: Any] = ["artist": artist, "key": key,
                                "meta": ["genre": genre, "year": year, "isrc": isrc, "label": label, "copyright": copyright, "explicit": explicit,
                                         "recorded": recorded.map(Self.day.string) ?? ""]]
        if let b = Double(bpm.replacingOccurrences(of: ",", with: ".")) { f["bpm"] = b }
        Task { await lib.apply(["op": "setTrackMeta", "trackId": track.id, "fields": f]); dismiss() }
    }
}

/// Every version of a song, newest first; the one that plays is ticked. Replace Track (owner, Dec 8: the menu's old
/// Replace audio): the picked file is added as the newest version and plays; the one before stays in the list.
struct VersionsView: View {
    var track: Track
    @State private var picking = false
    @State private var busy: String?
    @State private var vRename = false
    @State private var vName = ""
    @State private var vDelete = false
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    private var tr: Track { lib.track(track.id) ?? track }
    var body: some View {
        CompassSheet {
            Text("Versions / Replace Track").font(.compass(24, .heavy)).frame(maxWidth: .infinity, alignment: .leading)
            MenuGroup(rows: [MenuRow(sym: "waveform.badge.plus", title: "Replace Track", note: "Upload a new version") { picking = true }])
            if let b = busy { Text(b).font(.compass(14)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 6) }
            let active = tr.fileKey
            MenuGroup(rows: tr.versions.reversed().map { v in
                MenuRow(sym: v.id == active ? "checkmark.circle.fill" : "circle", title: v.name ?? "Version", note: v.added.map { Date(timeIntervalSince1970: $0 / 1000).formatted(date: .abbreviated, time: .omitted) }, key: v.id) {
                    Task { await lib.apply(["op": "setActiveVersion", "trackId": tr.id, "versionId": v.id]) } }
            } + [MenuRow(sym: active == tr.id ? "checkmark.circle.fill" : "circle", title: "Original") {
                Task { await lib.apply(["op": "setActiveVersion", "trackId": tr.id, "versionId": tr.id]) } }])
            // the one that plays can be renamed or deleted (the web's Versions sheet); the original stays
            if let v = tr.versions.first(where: { $0.id == active }) {
                MenuGroup(rows: [
                    MenuRow(sym: "pencil", title: "Rename this version") { vName = v.name ?? ""; vRename = true },
                    MenuRow(sym: "trash", title: "Delete this version", danger: true) { vDelete = true }], divider: false)
                    .alert("Rename version", isPresented: $vRename) {
                        TextField("Name", text: $vName)
                        Button("Cancel", role: .cancel) {}
                        Button("Rename") { let n = vName.trimmingCharacters(in: .whitespaces); if !n.isEmpty { Task { await lib.apply(["op": "renameVersion", "trackId": tr.id, "versionId": v.id, "name": n]); await lib.load() } } }
                    }
                    .confirmationDialog("Delete \(v.name ?? "this version")?", isPresented: $vDelete, titleVisibility: .visible) {
                        Button("Delete version", role: .destructive) { Task { await lib.apply(["op": "deleteVersion", "trackId": tr.id, "versionId": v.id]); await lib.load() } }
                    } message: { Text("The original and the other versions stay.") }
            }
        }
        .presentationDetents([.medium, .large])
        .fileImporter(isPresented: $picking, allowedContentTypes: [.audio, .movie]) { r in if case .success(let u) = r { replace(u) } }
    }
    private func replace(_ picked: URL) {
        Task {
            busy = lib.guest ? "Saving the new version…" : "Uploading the new version…"
            do {
                let f = try ImportedFile.copy(picked)
                let d = (try? await AVURLAsset(url: f).load(.duration).seconds) ?? 0
                try await lib.addVersion(of: tr, file: f, name: "Version \(tr.versions.count + 2)", dur: d)
                busy = "The new version plays now. The earlier ones are below."
            } catch { busy = error.localizedDescription }
        }
    }
}

// MARK: - a song on a digital album

struct OwnedSongMenu: View {
    var o: Owned
    var n: Int
    var file: String
    @State private var sending = false
    @EnvironmentObject private var offline: Offline
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let it = Offline.item(o, file: file, n: n), key = Offline.ownedKey(o, n: n)
        CompassSheet {
            HStack(spacing: 12) {
                Cover(url: Library.shared.coverURL(o)).frame(width: 54, height: 54).clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(o.songTitle(file)).font(.compass(18, .bold)).lineLimit(3)
                    Text(o.title + " · " + o.artist).font(.compass(14)).foregroundStyle(t.ink3).lineLimit(2)
                }
                Spacer(minLength: 0)
            }.padding(.horizontal, 12).padding(.bottom, 10)
            MenuGroup(rows: (offline.has(key) ? [] : [
                MenuRow(sym: "arrow.down.circle", title: "Download") { Task { if let u = try? await it.resolve() { try? await offline.save(key, from: u) } } }]) + [
                MenuRow(sym: "text.line.first.and.arrowtriangle.forward", title: "Play next") { Player.shared.playNext([it]); dismiss() },
                MenuRow(sym: "text.badge.plus", title: "Add to queue") { Player.shared.addToQueue([it]); dismiss() },
                MenuRow(sym: "bubble.left.and.bubble.right", title: "Send a preview in Messages") { sending = true }])
            MenuGroup(rows: [MenuRow(sym: "point.3.connected.trianglepath.dotted", title: "Change version", soon: true), MenuRow(sym: "info.circle", title: "Details", soon: true)])
        }.presentationDetents([.medium, .large])
        .sheet(isPresented: $sending) { SendInMessagesSheet(text: "", what: "a preview of " + o.songTitle(file), preview: (o, n, file)).compassSheet() }
    }
}

// MARK: - an album or project

struct AlbumMenuButton: View {
    var ref: AlbumRef
    var big = false
    @State private var ask: QuickAsk?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    // the small menu (owner: "context should display like this"); More options in it opens the full menu
    var body: some View {
        Menu {
            // no cover choice here: Library cards follow the Library's ⋯ key (owner, Dec 7)
            QuickMenuItems(sections: QuickMenu.sections(ref, lib: lib) { k in ask = QuickAsk(kind: k, ref: ref) })
        } label: {
            if big { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)) }
            // a 44-point target that takes the old 28 points in the card's layout
            else { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44).contentShape(Rectangle()) }
        }
        .modifier(MenuKeyLook(big: big))
        .accessibilityLabel("More")
        .quickMenuHost($ask)
    }
}

/// The ⋯ key's look: the round key on a page, a plain dot row on a card.
private struct MenuKeyLook: ViewModifier {
    var big: Bool
    func body(content: Content) -> some View {
        if big { content.buttonStyle(.key(42)) } else { content.buttonStyle(.plain).padding(-8) }
    }
}

struct AlbumMenu: View {
    var ref: AlbumRef
    @State private var busy: String?
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @Environment(\.dismiss) private var dismiss
    @State private var details = false
    @State private var confirmDelete = false
    @State private var renaming = false
    @State private var newName = ""
    @State private var confirmDisband = false
    @State private var pRename = false
    @State private var pName = ""
    @State private var pFolder: Col?
    @State private var confirmUndes = false
    @State private var pShare: Col?
    @State private var pPost: Col?
    @State private var pSettings: Col?
    @State private var pPublish: Col?
    var body: some View {
        CompassSheet {
            switch ref {
            case .folder(let id):
                if let f = lib.col(id) {
                    // the desktop's folder menu (owner): rename, share, pin, move, empty, delete
                    Text(f.name).font(.compass(23, .heavy))
                    MenuGroup(rows: [
                        MenuRow(sym: "pencil", title: "Rename folder") { newName = f.name; renaming = true },
                        MenuRow(sym: "link", title: "Share folder", soon: true),
                        MenuRow(sym: f.pinned == true ? "pin.slash" : "pin", title: f.pinned == true ? "Unpin folder" : "Pin folder") {
                            Task { await lib.apply(["op": "pinProject", "colId": id, "on": f.pinned != true]); dismiss() } },
                        MenuRow(sym: "folder", title: "Move folder…", chevron: true) { pFolder = f },
                        MenuRow(sym: "folder", title: "Empty folder", off: lib.kids(of: f).isEmpty) {
                            let ops = lib.kids(of: f).map { ["op": "moveOutOfFolder", "colId": $0.id] as [String: Any] }
                            Task { await lib.apply(ops); dismiss() } }])
                    // inside another folder: back out to it (desktop "Move out of <parent>")
                    if let p = lib.folders.first(where: { $0.kids.contains(id) }) {
                        MenuGroup(rows: [MenuRow(sym: "folder.badge.minus", title: "Move out of " + p.name) {
                            Task { await lib.apply(["op": "moveOutOfFolder", "colId": id]); dismiss() } }])
                    }
                    // Disband only (owner, Dec 7): a folder is never deleted with its content; its projects go back to the shelf
                    MenuGroup(rows: [MenuRow(sym: "folder.badge.minus", title: "Disband folder…") { confirmDisband = true }])
                        .confirmationDialog("Disband \(f.name)?", isPresented: $confirmDisband, titleVisibility: .visible) {
                            Button("Disband folder") {
                                Task { await lib.apply(["op": "disbandFolder", "folderId": id]); dismiss() }
                            }
                            Button("Cancel", role: .cancel) {}
                        } message: { Text("Its projects go back to your Library. Nothing in it is deleted.") }
                        .alert("Rename folder", isPresented: $renaming) {
                            TextField("Name", text: $newName)
                            Button("Cancel", role: .cancel) {}
                            Button("Rename") {
                                let n = newName.trimmingCharacters(in: .whitespaces)
                                if !n.isEmpty { Task { await lib.apply(["op": "renameFolder", "folderId": id, "name": n]); dismiss() } }
                            }
                        }
                }
            case .owned(let o):
                Text(o.title).font(.compass(23, .heavy))
                MenuGroup(rows: [
                    MenuRow(sym: "play.fill", title: "Play") { PlayActions.play(owned: o); dismiss() },
                    MenuRow(sym: "shuffle", title: "Shuffle") { PlayActions.play(owned: o, shuffle: true); dismiss() },
                    MenuRow(sym: "text.badge.plus", title: "Add to queue") { Player.shared.addToQueue(PlayActions.items(owned: o)); dismiss() }]
                    + (PlayActions.items(owned: o).indices.allSatisfy { offline.has(Offline.ownedKey(o, n: $0)) } ? [] : [MenuRow(sym: "arrow.down.circle", title: "Download") { let L = PlayActions.items(owned: o); Task { for (i, it) in L.enumerated() { let k = Offline.ownedKey(o, n: i); if !offline.has(k), let u = try? await it.resolve() { try? await offline.save(k, from: u) } } } }]))
                MenuGroup(rows: [MenuRow(sym: "info.circle", title: "Album details") { details = true }, MenuRow(sym: "clock.arrow.circlepath", title: "Ownership & history", soon: true)])
            case .col(let id):
                if let c = lib.col(id) {
                    Text(c.name).font(.compass(23, .heavy))
                    // the web app's project menu (owner: everything the phone web app has): rename, duplicate, folders, Undesignated
                    MenuGroup(rows: manageRows(c))
                    // Without an account: no Insights, Comments, profile, sharing, collaboration or distribution (all cloud)
                    MenuGroup(rows: lib.guest ? [MenuRow(sym: "note.text", title: "Notes", soon: true)] : [
                        MenuRow(sym: "chart.bar", title: "Insights", soon: true),
                        MenuRow(sym: "note.text", title: "Notes", soon: true),
                        MenuRow(sym: "bubble.left", title: "Comments", soon: true)])
                    if !lib.guest {
                        MenuGroup(rows: [
                            MenuRow(sym: "person.crop.circle", title: "Post to feed") { pPost = c },
                            MenuRow(sym: "square.and.arrow.up", title: "Share…", off: c.isLocalAlbum && c.verified) { pShare = c },
                        ] + (Self.canPublish(c) ? [
                            // Publish (moved here from the album page's key, owner): it makes a local album
                            MenuRow(sym: "arrow.up.circle", title: "Publish…", note: busy) { pPublish = c },
                        ] : []) + [
                            MenuRow(sym: "person.2", title: "Collaborate", chevron: true, soon: true)])
                    }
                    MenuGroup(rows: arrangeRows(c))
                    MenuGroup(rows: (lib.guest || lib.tracks(of: c).allSatisfy { offline.has($0.fileKey) || LocalMigration.isOnThisPhone($0.fileKey) } ? [] : [
                        MenuRow(sym: "arrow.down.circle", title: "Download") { Task { let L = await PlayActions.items(col: c); for (tr, it) in zip(lib.tracks(of: c), L) where !offline.has(tr.fileKey) { if let u = try? await it.resolve() { try? await offline.save(tr.fileKey, from: u) } } } }]) + [
                        MenuRow(sym: "text.badge.plus", title: "Add to queue") { Task { Player.shared.addToQueue(await PlayActions.items(col: c)); dismiss() } },
                        MenuRow(sym: "info.circle", title: c.isLocalAlbum ? "Album details" : "Project details") { details = true }])
                    if c.isQuickAlbum && c.archived != true {
                        // a quick album: back to a project to change it any way you like (owner)
                        MenuGroup(rows: [MenuRow(sym: "square.stack", title: "Convert to project", note: busy) { toProject(c) }])
                    } else if c.isLocalAlbum && c.archived != true && !lib.guest {
                        MenuGroup(rows: [MenuRow(sym: "arrow.uturn.backward", title: "Unpublish", note: busy) { unpublish(c) }])
                    }
                    MenuGroup(rows: [MenuRow(sym: "trash", title: c.isLocalAlbum ? "Delete album" : "Delete project", danger: true) { confirmDelete = true }])
                }
            }
        }
        .presentationDetents([.large])
        .sheet(isPresented: $details) { AlbumDetails(ref: ref).compassSheet() }
        .sheet(item: $pFolder) { c in FolderPicker(col: c) { dismiss() }.compassSheet() }
        .sheet(item: $pShare) { c in ShareLinkSheet(kind: .project(c)).compassSheet() }
        .sheet(item: $pSettings) { c in ProjectSettingsSheet(id: c.id).compassSheet() }
        .sheet(item: $pPost) { c in FeedComposer(onPosted: { _ in }, draftCol: c).compassSheet() }
        .sheet(item: $pPublish) { c in PublishSheet(project: c) { publish(c) }.compassSheet() }
        .alert("Rename", isPresented: $pRename) {
            TextField("Name", text: $pName)
            Button("Cancel", role: .cancel) {}
            Button("Rename") { if case .col(let id) = ref { let n = pName.trimmingCharacters(in: .whitespaces); if !n.isEmpty { Task { await lib.apply(["op": "renameProject", "colId": id, "name": n]) } } } }
        }
        .confirmationDialog("Move to Undesignated?", isPresented: $confirmUndes, titleVisibility: .visible) {
            Button("Move to Undesignated") { if case .col(let id) = ref, let c = lib.col(id) { moveToUndes(c) } }
        } message: { Text("Its songs go into a Library › Undesignated folder, and the project is archived as it is.") }
        .confirmationDialog(lib.guest ? "Delete this from this iPhone? It cannot be undone." : "Delete this from your library on every device?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { if case .col(let id) = ref { Task { await lib.apply(["op": "deleteProject", "colId": id]); dismiss() } } }
        }
    }
}

extension AlbumMenu {
    /// Rename, Duplicate, Move to folder, Move to Undesignated (the web's phoneProjMenu / edProjMenu).
    func manageRows(_ c: Col) -> [MenuRow] {
        guard c.co == nil, c.archived != true else { return [] }
        var r = [MenuRow(sym: "pencil", title: "Rename") { pName = c.name; pRename = true }]
        if !lib.guest {
            r.append(MenuRow(sym: "plus.square.on.square", title: c.isLocalAlbum ? "Duplicate album" : "Duplicate project") {
                Task { await lib.apply(["op": "duplicateProject", "colId": c.id, "newId": Edits.newId()]); await lib.load(); dismiss() } })
        }
        if !c.isLocalAlbum {
            r.append(MenuRow(sym: "gearshape", title: "Project settings", chevron: true) { pSettings = c })
            r.append(MenuRow(sym: "folder", title: "Move to folder…", chevron: true) { pFolder = c })
            if !lib.guest && !(c.tracks.isEmpty && c.cuts.isEmpty) {
                r.append(MenuRow(sym: "tray.and.arrow.down", title: "Move to Undesignated…") { confirmUndes = true })
            }
        }
        return r
    }
    /// Its songs into an Undesignated folder named "<name> (undesignated)", then the project is archived (projectToCutFolder).
    func moveToUndes(_ c: Col) {
        Task {
            await lib.apply(["op": "projectToCutFolder", "colId": c.id, "folderId": Edits.newId(), "name": c.name + " (undesignated)"])
            await lib.load(); dismiss()
        }
    }
    /// Distribute, pin, sort and the cover. Without an account no Distribute and no 3D cover (both are cloud features).
    func arrangeRows(_ c: Col) -> [MenuRow] {
        var rows: [MenuRow] = []
        if !lib.guest { rows.append(MenuRow(sym: "dot.radiowaves.left.and.right", title: "Distribute", chevron: true, soon: true)) }
        // in a folder: take it out (owner: "3 dots for projects so I can remove them from folders")
        if let f = lib.folders.first(where: { $0.kids.contains(c.id) }) ?? (c.parent.flatMap { lib.col($0) }) {
            rows.append(MenuRow(sym: "folder.badge.minus", title: "Remove from " + f.name) {
                Task { await lib.apply(["op": "moveOutOfFolder", "colId": c.id]); dismiss() } })
        }
        // Archive (owner): any project or album goes to Archived as it is, and comes back from there
        rows.append(MenuRow(sym: c.archived == true ? "tray.and.arrow.up" : "archivebox", title: c.archived == true ? "Restore from Archived" : "Archive") {
            Task { await lib.apply(["op": "archiveProject", "colId": c.id, "on": c.archived != true]) } })
        rows.append(MenuRow(sym: c.pinned == true ? "pin.slash" : "pin", title: c.pinned == true ? "Unpin" : "Pin to the top") {
            Task { await lib.apply(["op": "pinProject", "colId": c.id, "on": c.pinned != true]) } })
        rows.append(MenuRow(sym: "arrow.up.arrow.down", title: "Sort", chevron: true, soon: true))
        // the Library card follows the Library's cover setting unless this page turns that off; then it shows this page's
        // own choice (owner, Dec 7)
        let tid = ref.id, own = CoverPrefs.shared.tileOwn(tid)
        rows.append(MenuRow(sym: "square.grid.2x2", title: "Library icon", note: own ? "This page's cover" : "Library setting") {
            if !own && !CoverPrefs.shared.hasOwn(tid) { CoverPrefs.shared.setOwn(tid, CoverPrefs.shared.shown(tid)) }
            CoverPrefs.shared.setTileOwn(tid, !own); lib.objectWillChange.send() })
        // the page's cover: the Library's setting ("Use global") or its own, saved for this page only (owner, Dec 7)
        let cp = CoverPrefs.shared, cid = ref.id, mine = cp.hasOwn(cid), cur = cp.shown(cid)
        let name: (CoverPrefs.Mode) -> String = { $0 == .art ? "Flat cover" : $0.rawValue }
        rows.append(MenuRow(sym: "opticaldisc", title: "Cover", note: mine ? name(cur) : "Global (" + name(cp.global) + ")",
            choices: [("Use global", !mine, { UserDefaults.standard.set(false, forKey: "cover.own." + cid); cp.setTileOwn(cid, false); lib.objectWillChange.send() })]
                + CoverPrefs.choices.map { m in (name(m), mine && cur == m, { cp.setOwn(cid, m); lib.objectWillChange.send() }) }))
        if !lib.guest {
            // 3D editing comes later (owner); a quick album has to become a project first
            rows.append(c.isQuickAlbum
                ? MenuRow(sym: "cube", title: "Edit 3D cover", note: "Convert to project first", off: true)
                : MenuRow(sym: "cube", title: "Edit 3D cover", soon: true))
        }
        return rows
    }
    /// A project of your own (not an album, a folder, a collab, an archived project or Converted by Compass).
    static func canPublish(_ c: Col) -> Bool { !c.isLocalAlbum && !c.isFolder && c.co == nil && c.archived != true && c.name != Library.convertedName }
    func publish(_ c: Col) {
        busy = "Publishing…"
        Task { do { try await lib.publish(c); busy = nil; dismiss() } catch { busy = error.localizedDescription } }
    }
    /// Unpublish: the album to Archived, a copy back in Projects to edit (with all its songs' versions).
    func unpublish(_ c: Col) {
        busy = "Working…"
        Task { do { _ = try await lib.unpublish(c); dismiss() } catch { busy = error.localizedDescription } }
    }
    /// Convert to project: the quick album becomes a project (same songs and cover), editable any way.
    func toProject(_ c: Col) {
        busy = "Working…"
        Task { do { try await lib.albumToProject(c); dismiss() } catch { busy = error.localizedDescription } }
    }
}

/// Project settings (desktop edProjSettings): its type, which drawers show on its page, and whether it shows in your
/// activity. Each change is saved at once (setProjectMeta).
struct ProjectSettingsSheet: View {
    var id: String
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            Form {
                if let c = lib.col(id) {
                    Section("Type") {
                        Picker("Type", selection: Binding(get: { c.type ?? "album" }, set: { set(["type": $0]) })) {
                            ForEach(["album", "ep", "mixtape", "single"], id: \.self) { Text($0 == "ep" ? "EP" : $0.capitalized).tag($0) }
                        }
                    }.listRowBackground(t.panel2)
                    Section {
                        Toggle("Show Undesignated", isOn: Binding(get: { !c.cutsHidden }, set: { set(["cutsHidden": !$0]) }))
                        Toggle("Show Instrumentals", isOn: Binding(get: { !c.instHidden }, set: { set(["instHidden": !$0]) }))
                    } header: { Text("Drawers on this project's page") }.listRowBackground(t.panel2)
                    if !lib.guest {
                        Section {
                            Toggle("Show in my activity", isOn: Binding(get: { c.actShow }, set: { set(["actShow": $0]) }))
                        } footer: { Text("Friends see when you work on this project.") }.listRowBackground(t.panel2)
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .foregroundStyle(t.ink)
            .toggleStyle(.compass)
            .navigationTitle("Project settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.buttonStyle(KeyStyle(silver: true)) } }
        }
    }
    private func set(_ f: [String: Any]) { Task { await lib.apply(["op": "setProjectMeta", "colId": id, "fields": f]) } }
}

/// Album details: every field the desktop keeps (owner: a local album's ⋯ shows its metadata). Editable on projects and local albums.
struct AlbumDetails: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""; @State private var artists = ""; @State private var type = "album"; @State private var date = ""; @State private var desc = ""
    @State private var m: [String: String] = [:]
    @State private var dateError: String?
    @Environment(\.theme) private var t
    private let metaKeys = [("genre", "Genre"), ("label", "Record label"), ("copyright", "© Copyright"), ("phono", "℗ Sound recording"), ("upc", "UPC / EAN"), ("cat", "Catalog number")]
    var body: some View {
        NavigationStack {
            Form {
                switch ref {
                case .folder: EmptyView()
                case .owned(let o):
                    Section("Digital album") { LabeledContent("Title", value: o.title); LabeledContent("Artist", value: o.artist); LabeledContent("Songs", value: String(o.songs.count)) }
                case .col(let id):
                    if let c = lib.col(id) {
                        Section(c.isLocalAlbum ? "Local album" : "Project") {
                            TextField("Title", text: $name); TextField("Artists (comma between names)", text: $artists)
                            Picker("Type", selection: $type) { ForEach(["album", "ep", "mixtape", "single"], id: \.self) { Text($0 == "ep" ? "EP" : $0.capitalized).tag($0) } }
                            TextField("Release date (YYYY-MM-DD)", text: $date)
                            if let e = dateError { Text(e).foregroundStyle(t.danger) }
                            LabeledContent("Songs", value: String(c.tracks.count))
                        }
                        Section("Label, copyright and codes") { ForEach(metaKeys, id: \.0) { k in TextField(k.1, text: Binding(get: { m[k.0] ?? "" }, set: { m[k.0] = $0 })) } }
                        if c.isLocalAlbum { Section("Description") { TextEditor(text: $desc).frame(minHeight: 100) } }
                    }
                }
            }
            .navigationTitle("Details").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                if case .col = ref { ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.bold() } }
            }
        }
        .onAppear {
            if case .col(let id) = ref, let c = lib.col(id) {
                name = c.name; artists = c.artists.joined(separator: ", "); type = c.type ?? "album"; date = c.targetDate ?? ""; desc = c.desc ?? ""; m = c.meta ?? [:]
            }
        }
    }
    private func save() {
        guard case .col(let id) = ref, let c = lib.col(id) else { return }
        var f: [String: Any] = ["artists": artists.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }, "type": type, "meta": m]
        let d = date.trimmingCharacters(in: .whitespaces)
        // a date in another form is not dropped silently: say how to write it, and save nothing until it is right
        if d.isEmpty { f["targetDate"] = NSNull() }
        else if d.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil { f["targetDate"] = d }
        else { dateError = "Enter the date as YYYY-MM-DD."; return }
        dateError = nil
        if c.isLocalAlbum { f["desc"] = desc }
        Task {
            let n = name.trimmingCharacters(in: .whitespaces)
            if !n.isEmpty && n != c.name { await lib.apply(["op": "renameProject", "colId": id, "name": n]) }
            await lib.apply(["op": "setProjectMeta", "colId": id, "fields": f]); await lib.load(); dismiss()
        }
    }
}


extension View {
    /// Delete song, with its question (owner, Dec 8: in the song's menu under Remove from project, and in Track Menu).
    func deleteSong(_ tr: Track, isPresented: Binding<Bool>, busy: Binding<String?>, done: @escaping () -> Void) -> some View {
        confirmationDialog("Delete \(tr.title)?", isPresented: isPresented, titleVisibility: .visible) {
            Button("Delete song", role: .destructive) {
                busy.wrappedValue = "Deleting…"
                Task { do { try await Library.shared.trash(tr); busy.wrappedValue = nil; done() } catch { busy.wrappedValue = FeedAPI.message(error, fallback: "The song could not be deleted. Please try again.") } }
            }
        } message: { Text("It leaves every project and Undesignated, with all its versions. On your computer it goes to Recently deleted.") }
    }
}
