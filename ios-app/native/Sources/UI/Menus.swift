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
    @State private var name = ""
    @State private var editingTitle = false
    @FocusState private var titleFocus: Bool
    @State private var busy: String?
    @State private var deleting = false
    @State private var licensed: String?
    @State private var moveTo = false
    @State private var moving = false
    @State private var trackScreen = false
    @State private var editor = false
    @State private var addTo = false
    @State private var snippet = false
    @State private var sharing = false
    /// Swiping the menu up shows every option (owner, Dec 7); the compact menu opens part way.
    @State private var detent: PresentationDetent = .island
    /// Screenshots only: open already swiped up.
    var demoMore = false

    /// compacted (owner, Dec 7: "menus are too convoluted on mobile"; Dec 8: simpler): Details, Remove from project,
    /// Delete song. Built step by step: one long `+` chain is too slow for the type checker.
    private var compactRows: [MenuRow] {
        // Details opens the song's own screen (the old Track Menu…): Details & credits, Status, Notes, Export,
        // Versions / Replace Track, Instrumentals, Alternates and Project files are all there (owner, Dec 8: simpler)
        var r: [MenuRow] = [MenuRow(sym: "list.bullet.rectangle", title: "Details", chevron: true) { trackScreen = true }]
        // the desktop's Remove from project moves the song to the project's Undesignated (tr-remove); from Undesignated,
        // or from a local album, it leaves. Delete song under it (trashTrack) takes it out of everything.
        if let c0 = col {
            let id = tr.id, c = lib.col(c0.id) ?? c0
            let leaves = c.isLocalAlbum || c.cuts.contains(id)
            let op: [String: Any] = leaves ? ["op": "removeTrack", "colId": c.id, "trackId": id] : ["op": "moveToCuts", "colId": c.id, "trackId": id]
            r.append(MenuRow(sym: "xmark", title: c.isLocalAlbum ? "Remove from album" : "Remove from project") {
                finish(open: .col(c.id)) { await lib.apply(op) } })
        }
        if !lib.guest { r.append(MenuRow(sym: "trash", title: "Delete song", danger: true) { deleting = true }) }
        // no More options: what was under it (Replace audio, Make it a project) is in Track Menu… now (owner, Dec 8)
        return r
    }

    /// Play next, Share, Edit, the DAW and the source, Move, Duplicate, Add to project, Download. No Play (tapping the row
    /// plays) and no Rename (tap the title) (owner, Dec 8: simpler). No Add to queue (owner, Dec 8).
    private var firstRows: [MenuRow] {
        var r: [MenuRow] = [MenuRow(sym: "text.line.first.and.arrowtriangle.forward", title: "Play next") { Player.shared.playNext([item]); dismiss() }]
        // from the iPhone's music library: play only, nothing that copies or sends it (owner, Dec 10: piracy and policy)
        if ITunesMarks.locked(track: tr.id) {
            // Share stays, dimmed: a tap says the album is licensed and points to the Compass Music Store (owner, Dec 10)
            r.append(MenuRow(sym: "link", title: "Share…", note: "Licensed") { licensed = ITunesMarks.album(track: tr.id) ?? "" })
            return r
        }
        if !lib.guest { r.append(MenuRow(sym: "link", title: "Share…") { sharing = true }) }
        // the editor is back, simpler (owner, Dec 8)
        if !lib.guest { r.append(MenuRow(sym: "slider.horizontal.3", title: "Edit audio") { editor = true }) } // owner, Dec 10: "Edit audio", not "Edit…"
        r += dawRows
        if let s = tr.src { r.append(MenuRow(sym: "link", title: "Open on \(s.name)") { if let u = URL(string: s.url) { UIApplication.shared.open(u) } }) }
        // Move (desktop's Move ›): the tracklist or a disc, Undesignated, Instrumentals, Alternates, or another project
        let movable: Bool = (col.map { !$0.isLocalAlbum } ?? false) || isUndes
        if movable { r.append(MenuRow(sym: "arrow.right.square", title: "Move…", chevron: true) { moving = true }) }
        if !lib.guest {
            // Duplicate copies the song in place, in the same project, with one tap; a copy elsewhere is Add to project
            // (owner, Dec 8: simpler)
            if let c0 = col {
                r.append(MenuRow(sym: "plus.square.on.square", title: "Duplicate") { duplicate(into: lib.col(c0.id) ?? c0) })
            }
            r.append(MenuRow(sym: "plus.rectangle.on.folder", title: "Add to project…", chevron: true) { addTo = true })
        }
        return r + downloadRows
    }
    private var tr: Track { lib.track(track.id) ?? track }
    private var item: QueueItem { Offline.item(tr, in: col, art: art) }
    /// A pick that finishes something (owner, Dec 8: "close the menu and take you to what you did"): the menu and any
    /// window over it close at once, the change is made behind them, then the page where it shows opens.
    private func finish(open: AlbumRef? = nil, _ work: @escaping () async -> Void) {
        moving = false; moveTo = false; addTo = false
        DispatchQueue.main.async { dismiss() }
        Task {
            await work()
            guard let r = open else { return }
            try? await Task.sleep(for: .milliseconds(350))
            NotificationCenter.default.post(name: .compassOpenAlbum, object: r)
        }
    }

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
                            .onTapGesture { name = tr.title; editingTitle = true; DispatchQueue.main.async { titleFocus = true } }
                            .accessibilityAddTraits(.isButton).accessibilityHint("Rename")
                    }
                    if !(tr.artist.isEmpty && (col?.artistLine ?? "").isEmpty) {
                        Text(tr.artist.isEmpty ? (col?.artistLine ?? "") : tr.artist).font(.compass(14.5)).foregroundStyle(t.ink2).lineLimit(1)
                    }
                    // the status at the end of the line: a tap moves it on, Demo › Unmixed › Final (owner, Dec 8: simpler)
                    HStack(spacing: 4) {
                        if !details_.isEmpty { Text(details_ + " ·").font(.compass(12.5)).foregroundStyle(t.ink3).lineLimit(1) }
                        Text(statusName).font(.compass(12.5, .bold)).foregroundStyle(t.accent).lineLimit(1)
                            .contentShape(Rectangle())
                            .onTapGesture { Haptic.tick(); cycleStatus() }
                            .accessibilityAddTraits(.isButton).accessibilityLabel("Status: \(statusName)").accessibilityHint("Changes the status")
                    }
                }
                Spacer(minLength: 0)
            }.padding(.horizontal, 12).padding(.bottom, 10)
            if let b = busy { Text(b).font(.compass(14)).foregroundStyle(t.ink2).padding(.bottom, 6) }
            Rectangle().fill(t.line).frame(height: 1).padding(.horizontal, 8).padding(.bottom, 5)

            MenuGroup(rows: firstRows)
            MenuGroup(rows: compactRows, divider: false)
        }
        .presentationDetents([.island, .large], selection: $detent)
        .onChange(of: detent) { _, d in withAnimation(.easeOut(duration: 0.2)) { moreOpen = d == .large } }
        .onChange(of: moreOpen) { _, o in if o { detent = .large } }
        .onAppear { if demoMore { moreOpen = true } }
        .deleteSong(tr, isPresented: $deleting, busy: $busy) { dismiss() }
        .licensedAlert($licensed)
        .fullScreenCover(isPresented: $editor) { EditorView(track: tr, col: col) }
        .sheet(isPresented: $trackScreen) { TrackMenuScreen(track: tr, col: col).compassSheet().menuDetents() }
        .sheet(isPresented: $sharing) { ShareLinkSheet(kind: .track(tr, col), extras: [
            ("scissors", "Snippet…", { after { snippet = true } })]).compassSheet() }
        .sheet(isPresented: $addTo) { ProjectPicker(title: "Add \(tr.title) to", exclude: col?.id) { o in
            finish(open: .col(o.id)) { await lib.apply(["op": "addTrack", "colId": o.id, "track": trackPayload(tr)]) } }.compassSheet() }
        .sheet(isPresented: $snippet) { SnippetSheet(track: tr, col: col).compassSheet() }
        .sheet(isPresented: $moving) {
            CompassSheet {
                MenuGroup(rows: placeRows + (lib.guest ? [] : [MenuRow(sym: "arrow.right.square", title: col == nil ? "To a project…" : "Another project…", chevron: true) {
                    moving = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { moveTo = true } }]), divider: !folderRows.isEmpty)
                if !folderRows.isEmpty { MenuGroup(rows: folderRows, divider: false) }
            }.menuDetents()
        }
        .sheet(isPresented: $moveTo) { ProjectPicker(title: "Move \(tr.title) to", exclude: col?.id) { o in
            // a song in no project (Songs › Undesignated) only goes onto the picked project's tracklist
            finish(open: .col(o.id)) { await lib.apply(["op": "addTrack", "colId": o.id, "track": trackPayload(tr)]); if let c = col { await lib.apply(["op": "removeTrack", "colId": c.id, "trackId": tr.id]) } } }.compassSheet() }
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
        // the status is shown on its own after this line, as a key (statusName)
        return c.joined(separator: " · ")
    }
    /// The song's status as the header shows it; a song with none counts as a Demo (as cycleStatus does).
    private var statusName: String { (tr.status ?? "demo").capitalized }
    /// Open in <DAW> on the computer (Compass Connect): not without an account.
    /// Closes the share window, then does `f` (a second window cannot open over one that is closing).
    private func after(_ f: @escaping () -> Void) { sharing = false; Task { try? await Task.sleep(for: .milliseconds(450)); f() } }
    private var dawRows: [MenuRow] {
        guard !lib.guest else { return [] }
        // only for a song with a linked project (owner, Dec 8: simpler; the row that only said how to link one is gone)
        guard let d = tr.daw else { return [] }
        return [MenuRow(sym: "desktopcomputer", title: "Open in \(d.name)", img: "daw-" + d.id, note: "On your computer") { openDAW(d) }]
    }
    /// Already downloaded: no Download row (owner); the badge on the title says it is on the phone. Without an account, or
    /// for a song whose audio is kept on this iPhone, it is here already: no Download row either.
    private var downloadRows: [MenuRow] {
        if lib.guest || offline.has(tr.fileKey) || LocalMigration.isOnThisPhone(tr.fileKey) { return [] }
        return [MenuRow(sym: "arrow.down.circle", title: offline.busy.contains(tr.fileKey) ? "Downloading…" : "Download") { download() }]
    }
    /// Where the song can go in its project, from where it is now (desktop trackMenuBase `place`): the tracklist (or one
    /// of its discs), Undesignated, Instrumentals, Alternates. Shown in the Move sheet with Another project….
    /// On no project's tracklist: Undesignated, where its song folders are.
    private var isUndes: Bool { !lib.cloud.cols.contains { !$0.isFolder && $0.tracks.contains(tr.id) } }
    /// Undesignated's song folders (desktop ud-dir): into one, out of its folder, or a new folder with this song in it.
    private var folderRows: [MenuRow] {
        guard isUndes, !lib.guest else { return [] }
        let id = tr.id, dirs = lib.cloud.cutDirs, mine = dirs.first { $0.ids.contains(id) }
        func go(_ op: [String: Any]) { finish(open: .folder(FolderView.songsId)) { await lib.apply(op) } }
        var r = dirs.filter { $0.id != mine?.id }.map { f in MenuRow(sym: "folder", title: "Move to " + f.name) { go(["op": "moveToCutFolder", "trackId": id, "folderId": f.id]) } }
        if let m = mine { r.append(MenuRow(sym: "folder.badge.minus", title: "Out of " + m.name) { go(["op": "moveToCutFolder", "trackId": id]) }) }
        // made at once as "New folder", with this song in it; no name to type first (owner, Dec 8: simpler)
        r.append(MenuRow(sym: "folder.badge.plus", title: "New folder") {
            go(["op": "newCutFolder", "folderId": Edits.newId(), "name": "New folder", "trackIds": [id], "at": Int(Date().timeIntervalSince1970 * 1000)]) })
        return r
    }
    private var placeRows: [MenuRow] {
        guard let c0 = col, !c0.isLocalAlbum, let c = lib.col(c0.id) else { return [] }
        let id = tr.id
        let here = c.tracks.contains(id) ? "tracks" : c.cuts.contains(id) ? "cuts" : c.inst.contains(id) ? "inst" : c.alt.contains(id) ? "alt" : ""
        let outOp = here == "cuts" ? "moveFromCuts" : here == "inst" ? "moveFromInst" : "moveFromAlt"
        func go(_ op: [String: Any]) { finish(open: .col(c.id)) { await lib.apply(op) } }
        var r: [MenuRow] = []
        let discs = c.hasDiscs ? (c.discs ?? []).filter { $0.video != true } : []
        if here == "tracks" {
            let now = c.discId(of: id)
            for d in discs where d.id != now {
                r.append(MenuRow(sym: "opticaldisc", title: "Move to \(c.discLabel(d))") { go(["op": "moveTrackDisc", "colId": c.id, "trackId": id, "discId": d.id]) })
            }
        } else if here.isEmpty {
            // in none of this project's lists (Songs › Undesignated): onto its tracklist (owner, Dec 8)
            r.append(MenuRow(sym: "list.number", title: "Move to the tracklist of \(c.name)") { go(["op": "addTrack", "colId": c.id, "track": trackPayload(tr)]) })
        } else {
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
                finish(open: .col(c.id)) { if here != "cuts" { await lib.apply(toCuts) }; await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "demo"]]) } })
        }
        if !(here == "cuts" && !demo) {
            r.append(MenuRow(sym: "tray.and.arrow.down", title: "Move to Undesignated") {
                finish(open: .col(c.id)) {
                    if here != "cuts" { await lib.apply(toCuts) }
                    // a song with no status counts as a Demo on the desktop: it leaves Demos with a status of its own
                    if ((lib.track(id) ?? tr).status ?? "demo") == "demo" { await lib.apply(["op": "setTrackMeta", "trackId": id, "fields": ["status": "unmixed"]]) }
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
    private func duplicate(into o: Col) {
        let t = tr, from = col
        finish(open: .col(o.id)) {
            do { try await Library.shared.duplicate(t, from: from, to: o) }
            catch { Uploads.shared.say(FeedAPI.message(error, fallback: "The song could not be duplicated. Please try again.")) }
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
    /// Called when the share window finishes (shared or cancelled), so files made for it can be deleted.
    var done: (() -> Void)? = nil
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let vc = UIActivityViewController(activityItems: items, applicationActivities: nil)
        let finish = done
        // an extension opened and cancelled reports (type, false) while the window stays open: keep the file then
        vc.completionWithItemsHandler = { type, completed, _, _ in if completed || type == nil { finish?() } }
        return vc
    }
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
    /// Featured artists, as the desktop's Features window (owner, Dec 10): a name, its Compass @handle when picked from
    /// Compass people, and where it is named ("title", "artist" or "none").
    struct Feat: Identifiable, Hashable { var name: String; var handle: String; var place: String; var id: String { name.lowercased() } }
    struct Hit: Identifiable, Hashable { var handle: String; var name: String; var id: String { handle } }
    @State private var feats: [Feat] = []
    @State private var featQuery = ""
    @State private var featHits: [Hit] = []
    private var typed: String {
        var q = featQuery.trimmingCharacters(in: .whitespaces)
        while q.hasPrefix("@") { q.removeFirst() }
        return q
    }
    private static let day: DateFormatter = { let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }()
    var body: some View {
        NavigationStack {
            Form {
                Section("Song") { TextField("Artist", text: $artist); TextField("Tempo (BPM)", text: $bpm).keyboardType(.decimalPad); TextField("Key", text: $key); Toggle("Explicit", isOn: $explicit) }
                featuresSection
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
            feats = track.features.map { Feat(name: $0, handle: track.featHandle[$0] ?? "", place: track.place(of: $0)) }
        }
        .task(id: featQuery) { await searchPeople() }
    }

    private var featuresSection: some View {
        Section {
            ForEach($feats) { $f in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(f.name).font(.compass(16, .bold))
                            Text(f.handle.isEmpty ? "Name only" : "@" + f.handle).font(.compass(13.5)).foregroundStyle(.secondary)
                        }
                        Spacer(minLength: 0)
                        Button { removeFeat(f.id) } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 20)).foregroundStyle(.secondary) }
                            .buttonStyle(.borderless).accessibilityLabel("Remove \(f.name)")
                    }
                    Picker("Where \(f.name) is named", selection: $f.place) {
                        Text("In the title").tag("title")
                        Text("Under the title").tag("artist")
                        Text("Not named").tag("none")
                    }
                    .pickerStyle(.segmented).labelsHidden()
                }
                .padding(.vertical, 2)
            }
            TextField("Add a featured artist", text: $featQuery)
                .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done)
                .onSubmit { addFeat(typed, handle: "") }
            ForEach(featHits) { h in
                Button { addFeat(h.name, handle: h.handle) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(h.name).font(.compass(16, .bold))
                        Text("@" + h.handle).font(.compass(13.5)).foregroundStyle(.secondary)
                    }
                }
            }
            if !typed.isEmpty && !feats.contains(where: { $0.id == typed.lowercased() }) {
                Button { addFeat(typed, handle: "") } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Add “\(typed)”").font(.compass(16, .bold))
                        Text("as a name (no account)").font(.compass(13.5)).foregroundStyle(.secondary)
                    }
                }
            }
        } header: { Text("Features") } footer: { Text("Type a name to find people on Compass, or add any name.") }
    }
    private func addFeat(_ name: String, handle: String) {
        let n = name.trimmingCharacters(in: .whitespaces)
        guard !n.isEmpty, !feats.contains(where: { $0.id == n.lowercased() }), feats.count < 10 else { return }
        feats.append(Feat(name: n, handle: handle, place: "artist"))
        featQuery = ""; featHits = []
    }
    private func removeFeat(_ id: String) { feats.removeAll { $0.id == id } }
    /// Compass people for the typed name (GET /v1/search?type=users, as the desktop), a moment after typing stops.
    private func searchPeople() async {
        let q = typed
        guard !q.isEmpty, !lib.guest else { featHits = []; return }
        try? await Task.sleep(for: .milliseconds(220))
        if Task.isCancelled { return }
        guard let j = try? await API.json("/v1/search?type=users&q=" + (q.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? q)) else { return }
        if Task.isCancelled || q != typed { return }
        let users: [[String: Any]] = (j["users"] as? [[String: Any]]) ?? []
        var out: [Hit] = []
        for u in users {
            guard let h = u["handle"] as? String, !h.isEmpty, u["me"] as? Bool != true, !feats.contains(where: { $0.handle == h }) else { continue }
            let a: String = (u["artist"] as? String) ?? ""
            let n: String = (u["name"] as? String) ?? ""
            out.append(Hit(handle: h, name: !a.isEmpty ? a : (!n.isEmpty ? n : h)))
            if out.count == 6 { break }
        }
        featHits = out
    }
    private func save() {
        var f: [String: Any] = ["artist": artist, "key": key,
                                "meta": ["genre": genre, "year": year, "isrc": isrc, "label": label, "copyright": copyright, "explicit": explicit,
                                         "recorded": recorded.map(Self.day.string) ?? ""]]
        if let b = Double(bpm.replacingOccurrences(of: ",", with: ".")) { f["bpm"] = b }
        // featured artists, as the desktop's fxSave writes them (the server needs Cosmo's setTrackMeta update to keep them)
        f["features"] = feats.map(\.name)
        var hs: [String: String] = [:], pl: [String: String] = [:]
        for x in feats { pl[x.name] = x.place; if !x.handle.isEmpty { hs[x.name] = x.handle } }
        f["featHandle"] = hs; f["featPlace"] = pl; f["featInTitle"] = false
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
        .presentationDetents([.island, .large])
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
                MenuRow(sym: "bubble.left.and.bubble.right", title: "Send a preview in Messages") { sending = true }], divider: false)
            // Change version and Details are hidden until they work (owner, Dec 8: simpler)
        }.presentationDetents([.island, .large])
        .sheet(isPresented: $sending) { SendInMessagesSheet(text: "", what: "a preview of " + o.songTitle(file), preview: (o, n, file)).compassSheet() }
    }
}

// MARK: - an album or project

struct AlbumMenuButton: View {
    var ref: AlbumRef
    var big = false
    /// A round key of this size (the Compact page's top bar; owner, Dec 9).
    var key: CGFloat? = nil
    @State private var ask: QuickAsk?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @AppStorage(PageLayout.key) private var layout = PageLayout.compass
    @AppStorage(PageLayout.listKey) private var list = false
    // the small menu (owner: "context should display like this"); More options in it opens the full menu
    var body: some View {
        Menu {
            // no cover choice here: Library cards follow the Library's ⋯ key (owner, Dec 7)
            QuickMenuItems(sections: QuickMenu.sections(ref, lib: lib) { k in ask = QuickAsk(kind: k, ref: ref) })
            // on the project or album page's own ⋯ key: the layout for every page, kept for the next session (owner, Dec 12)
            if big || key != nil {
                Section {
                    Menu {
                        Picker("Pages", selection: Binding(get: { layout }, set: { PageLayout.set($0) })) {
                            Label("Compass", systemImage: "opticaldisc").tag(PageLayout.compass)
                            Label("Compact", systemImage: "rectangle.compress.vertical").tag(PageLayout.compact)
                        }
                        Picker("Library", selection: $list) {
                            Label("Grid", systemImage: "square.grid.2x2").tag(false)
                            Label("List", systemImage: "list.bullet").tag(true)
                        }
                    } label: { Label("View Settings", systemImage: "slider.horizontal.below.rectangle") }
                }
            }
        } label: {
            if big || key != nil { Image(systemName: "ellipsis").font(.system(size: key == nil ? 17 : 15, weight: .bold)) }
            // a 44-point target that takes the old 28 points in the card's layout
            else { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44).contentShape(Rectangle()) }
        }
        .modifier(MenuKeyLook(big: big, key: key))
        .accessibilityLabel(name.isEmpty ? "More" : "More for " + name)
        .quickMenuHost($ask)
    }
    private var name: String {
        switch ref {
        case .col(let id), .folder(let id): return lib.col(id)?.name ?? ""
        case .owned(let o): return o.title
        }
    }
}

/// The ⋯ key's look: the round key on a page, a plain dot row on a card.
private struct MenuKeyLook: ViewModifier {
    var big: Bool
    var key: CGFloat?
    func body(content: Content) -> some View {
        if let k = key { content.buttonStyle(.round(k)) }
        else if big { content.buttonStyle(.key(42)) } else { content.buttonStyle(.plain).padding(-8) }
    }
}

struct AlbumMenu: View {
    var ref: AlbumRef
    @State private var busy: String?
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @Environment(\.dismiss) private var dismiss
    @State private var details = false
    @State private var renaming = false
    @State private var newName = ""
    @State private var pRename = false
    @State private var pName = ""
    @State private var pFolder: Col?
    @State private var confirmUndes = false
    @State private var pSettings: Col?
    @State private var pPublish: Col?
    var body: some View {
        CompassSheet {
            switch ref {
            case .folder(let id):
                if let f = lib.col(id) {
                    // the desktop's folder menu (owner): rename, pin, move, ungroup. Share folder is hidden until it works
                    // (owner, Dec 8: simpler)
                    Text(f.name).font(.compass(23, .heavy))
                    MenuGroup(rows: [
                        MenuRow(sym: "pencil", title: "Rename folder") { newName = f.name; renaming = true },
                        MenuRow(sym: f.pinned == true ? "pin.slash" : "pin", title: f.pinned == true ? "Unpin folder" : "Pin folder") {
                            Task { await lib.apply(["op": "pinProject", "colId": id, "on": f.pinned != true]); dismiss() } },
                        MenuRow(sym: "folder", title: "Move folder…", chevron: true) { pFolder = f }])
                    // inside another folder: back out to it (desktop "Move out of <parent>")
                    if let p = lib.folders.first(where: { $0.kids.contains(id) }) {
                        MenuGroup(rows: [MenuRow(sym: "folder.badge.minus", title: "Move out of " + p.name) {
                            Task { await lib.apply(["op": "moveOutOfFolder", "colId": id]); dismiss() } }])
                    }
                    // Ungroup (owner, Dec 8: simpler; Empty folder and Disband folder in one): its projects go back to
                    // the shelf and the folder goes. Nothing is deleted, so no question first. A folder is never deleted
                    // with its content (owner, Dec 7).
                    MenuGroup(rows: [MenuRow(sym: "folder.badge.minus", title: "Ungroup") {
                        Task { await lib.apply(["op": "disbandFolder", "folderId": id]); dismiss() } }], divider: false)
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
                    + (PlayActions.items(owned: o).indices.allSatisfy { offline.has(Offline.ownedKey(o, n: $0)) } ? [] : [MenuRow(sym: "arrow.down.circle", title: "Download") { download(owned: o) }]))
                // Ownership & history is hidden until it works (owner, Dec 8: simpler)
                MenuGroup(rows: [MenuRow(sym: "info.circle", title: "Album details") { details = true }], divider: false)
            case .col(let id):
                if let c = lib.col(id) {
                    Text(c.name).font(.compass(23, .heavy))
                    // (owner, Dec 8: simpler) only what the small menu does not have: no rows that are not available yet
                    // (Insights, Notes, Comments, Collaborate, Distribute, Sort, Edit 3D cover), no Post to feed, and none
                    // the small menu already has (Share, Add to queue, Pin, Move, Duplicate, Delete)
                    let manage: [MenuRow] = manageRows(c)
                    if !manage.isEmpty { MenuGroup(rows: manage) }
                    if !lib.guest && Self.canPublish(c) {
                        // Publish (moved here from the album page's key, owner): it makes a local album
                        MenuGroup(rows: [MenuRow(sym: "arrow.up.circle", title: "Publish…", note: busy) { pPublish = c }])
                    }
                    MenuGroup(rows: arrangeRows(c))
                    if c.isQuickAlbum && c.archived != true {
                        // a quick album: back to a project to change it any way you like (owner)
                        MenuGroup(rows: [MenuRow(sym: "square.stack", title: "Convert to project", note: busy) { toProject(c) }])
                    } else if c.isLocalAlbum && c.archived != true && !lib.guest {
                        MenuGroup(rows: [MenuRow(sym: "arrow.uturn.backward", title: "Unpublish", note: busy) { unpublish(c) }])
                    }
                    MenuGroup(rows: downloadRows(c) + [
                        MenuRow(sym: "info.circle", title: c.isLocalAlbum ? "Album details" : "Project details") { details = true }], divider: false)
                }
            }
        }
        .presentationDetents([.island, .large])
        .sheet(isPresented: $details) { AlbumDetails(ref: ref).compassSheet() }
        .sheet(item: $pFolder) { c in FolderPicker(col: c) { dismiss() }.compassSheet() }
        .sheet(item: $pSettings) { c in ProjectSettingsSheet(id: c.id).compassSheet() }
        .sheet(item: $pPublish) { c in PublishSheet(project: c) { publish(c) }.compassSheet([.medium]) }
        .alert("Rename", isPresented: $pRename) {
            TextField("Name", text: $pName)
            Button("Cancel", role: .cancel) {}
            Button("Rename") { if case .col(let id) = ref { let n = pName.trimmingCharacters(in: .whitespaces); if !n.isEmpty { Task { await lib.apply(["op": "renameProject", "colId": id, "name": n]) } } } }
        }
        .confirmationDialog("Move to Undesignated?", isPresented: $confirmUndes, titleVisibility: .visible) {
            Button("Move to Undesignated") { if case .col(let id) = ref, let c = lib.col(id) { moveToUndes(c) } }
        } message: { Text("Its songs go into a Library › Undesignated folder, and the project is archived as it is.") }
    }
}

extension AlbumMenu {
    /// Project settings and Move to Undesignated (the web's phoneProjMenu / edProjMenu). A project is renamed by tapping
    /// its name on its page, so Rename is here for a local album only; Duplicate and Move to folder are in the small menu
    /// (owner, Dec 8: simpler).
    func manageRows(_ c: Col) -> [MenuRow] {
        guard c.co == nil, c.archived != true else { return [] }
        var r: [MenuRow] = []
        if c.isLocalAlbum { r.append(MenuRow(sym: "pencil", title: "Rename") { pName = c.name; pRename = true }) }
        if !c.isLocalAlbum {
            r.append(MenuRow(sym: "gearshape", title: "Project settings", chevron: true) { pSettings = c })
            // only for a one-song project (owner, Dec 8: not for albums and projects)
            if !lib.guest && (c.tracks.count + c.cuts.count + c.inst.count + c.alt.count) == 1 {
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
    /// Out of its folder, Archive, and the cover. Distribute, Sort and Edit 3D cover are hidden until they work, and Pin is
    /// in the small menu (owner, Dec 8: simpler).
    func arrangeRows(_ c: Col) -> [MenuRow] {
        var rows: [MenuRow] = []
        // in a folder: take it out (owner: "3 dots for projects so I can remove them from folders")
        if let f = lib.folders.first(where: { $0.kids.contains(c.id) }) ?? (c.parent.flatMap { lib.col($0) }) {
            rows.append(MenuRow(sym: "folder.badge.minus", title: "Remove from " + f.name) {
                Task { await lib.apply(["op": "moveOutOfFolder", "colId": c.id]); dismiss() } })
        }
        // Archive (owner): any project or album goes to Archived as it is, and comes back from there
        let restoring = c.archived == true
        rows.append(MenuRow(sym: restoring ? "tray.and.arrow.up" : "archivebox", title: restoring ? "Restore from Archived" : "Archive") {
            Task { @MainActor in
                await lib.apply(["op": "archiveProject", "colId": c.id, "on": !restoring])
                Haptic.done(.success); dismiss()
                Uploads.shared.say((restoring ? "Restored " : "Archived ") + c.name)
            } })
        // the page's cover: the Library's setting; a choice here lasts until the app closes, never saved (owner, Dec 9)
        let cp = CoverPrefs.shared, cid = ref.id, cur = cp.shown(cid)
        rows.append(MenuRow(sym: "opticaldisc", title: "Cover", note: CoverPrefs.name(cur),
            choices: CoverPrefs.choices.map { m in (CoverPrefs.name(m), cur == m, { cp.pick(cid, m); lib.objectWillChange.send() }) }))
        return rows
    }
    /// Download, while a song of it is not on this iPhone yet (not without an account).
    func downloadRows(_ c: Col) -> [MenuRow] {
        let songs: [Track] = lib.tracks(of: c)
        let here: Bool = songs.allSatisfy { offline.has($0.fileKey) || LocalMigration.isOnThisPhone($0.fileKey) }
        if lib.guest || here { return [] }
        return [MenuRow(sym: "arrow.down.circle", title: "Download") { download(col: c) }]
    }
    /// The menu closes at once and the download goes on behind it (AlbumDownload).
    func download(col c: Col) { dismiss(); AlbumDownload.col(c) }
    func download(owned o: Owned) { dismiss(); AlbumDownload.owned(o) }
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
    /// Share on something from the iPhone's music library: it says why it can't be shared (Apple licenses it to play,
    /// not to share) and points to the Compass Music Store (owner, Dec 10: "snitch on the album for being a license").
    func licensedAlert(_ album: Binding<String?>) -> some View {
        modifier(LicensedAlert(album: album))
    }
    /// Delete song, with its question (owner, Dec 8: in the song's menu under Remove from project, and in Track Menu).
    func deleteSong(_ tr: Track, isPresented: Binding<Bool>, busy: Binding<String?>, done: @escaping () -> Void) -> some View {
        // an alert in the middle of the screen: a confirmation dialog on the whole sheet floated over the top of it,
        // pointing at nothing (owner, Dec 10)
        alert("Delete \(tr.title)?", isPresented: isPresented) {
            Button("Cancel", role: .cancel) {}
            Button("Delete song", role: .destructive) {
                // the menu closes at once; a failure shows on the island (owner, Dec 8: close on a finishing action)
                done()
                Task {
                    do { try await Library.shared.trash(tr); Uploads.shared.say("Deleted " + tr.title) }
                    catch { Uploads.shared.say(FeedAPI.message(error, fallback: "The song could not be deleted. Please try again.")) }
                }
            }
        } message: { Text("It leaves every project and Undesignated, with all its versions, and goes to Recently deleted.") }
    }
}

/// A whole album or project to this iPhone, from its ⋯ menu or its held card's menu, with word on the island when it
/// starts and ends. The card's play key shows a ring while it runs (Offline.albums).
@MainActor enum AlbumDownload {
    /// Whether a song of it is not on this iPhone yet (never without an account).
    static func needed(_ c: Col) -> Bool {
        let lib = Library.shared, off = Offline.shared
        if lib.guest || off.albums.contains(AlbumRef.col(c.id).id) { return false }
        let songs: [Track] = lib.tracks(of: c)
        return !songs.allSatisfy { off.has($0.fileKey) || LocalMigration.isOnThisPhone($0.fileKey) }
    }
    static func needed(_ o: Owned) -> Bool {
        let off = Offline.shared
        if off.albums.contains(AlbumRef.owned(o).id) { return false }
        return !Library.shared.guest && !o.songs.indices.allSatisfy { off.has(Offline.ownedKey(o, n: $0)) }
    }
    static func col(_ c: Col) {
        let name = c.name, rid = AlbumRef.col(c.id).id, off = Offline.shared
        if off.albums.contains(rid) { return }
        guard Net.shared.online else { Uploads.shared.say("Downloading needs a connection."); return }
        keepLooks(.col(c.id), art: nil, col: c)
        off.albums.insert(rid)
        Uploads.shared.say("Downloading \(name)…")
        Task { @MainActor in
            let library = Library.shared
            let tracks = library.tracks(of: c)
            let L = await PlayActions.items(col: c)
            var failed = false
            // a song already on this iPhone (kept, not only saved for offline) is not downloaded again, as on the album page
            for (tr, it) in zip(tracks, L) where !off.has(tr.fileKey) && !LocalMigration.isOnThisPhone(tr.fileKey) {
                do {
                    let u = try await it.resolve()
                    try await off.save(tr.fileKey, from: u)
                } catch { failed = true }
            }
            off.albums.remove(rid)
            Uploads.shared.say(failed ? "Some songs of \(name) could not be downloaded. Please try again." : "\(name) is on this iPhone.")
        }
    }
    /// The cover, the CD and the vinyl go with the songs, so the album shows them offline too (as the album page's
    /// download; owner, Dec 8).
    private static func keepLooks(_ ref: AlbumRef, art: URL?, col: Col?) {
        Task { @MainActor in
            var a: URL? = art
            if a == nil, let c = col { a = await Library.shared.coverURL(c) }
            if let u = a {
                let k = CoverCache.key(u)
                if await CoverCache.shared.disk(k) == nil { _ = await CoverCache.shared.fetch(u, key: k) }
                if let id = col?.cover { _ = await CoverCache.shared.fetch(u, key: "art:" + id) }
            }
            _ = await CaseModels.shared.scene(ref, .cd)
            _ = await CaseModels.shared.scene(ref, .vinyl)
        }
    }
    static func owned(_ o: Owned) {
        let name = o.title, L = PlayActions.items(owned: o), rid = AlbumRef.owned(o).id, off = Offline.shared
        if off.albums.contains(rid) { return }
        guard Net.shared.online else { Uploads.shared.say("Downloading needs a connection."); return }
        keepLooks(.owned(o), art: Library.shared.coverURL(o), col: nil)
        off.albums.insert(rid)
        Uploads.shared.say("Downloading \(name)…")
        Task { @MainActor in
            var failed = false
            for (i, it) in L.enumerated() {
                let k = Offline.ownedKey(o, n: i)
                if off.has(k) { continue }
                do {
                    let u = try await it.resolve()
                    try await off.save(k, from: u)
                } catch { failed = true }
            }
            off.albums.remove(rid)
            Uploads.shared.say(failed ? "Some songs of \(name) could not be downloaded. Please try again." : "\(name) is on this iPhone.")
        }
    }
}

struct LicensedAlert: ViewModifier {
    /// The Apple Music album's project id: set to ask.
    @Binding var album: String?
    @State private var shown = false
    @State private var name = ""
    @State private var store: StoreMatch.Release?
    @Environment(\.openURL) private var openURL
    func body(content: Content) -> some View {
        content
            // its name and artist are looked up in the Compass Music Store first, so the alert says whether it can be bought
            // there (owner, Dec 12)
            .onChange(of: album) { _, id in
                guard let id else { return }
                let c = Library.shared.col(id)
                name = c?.name ?? "This album"
                if let known = StoreMatch.known(id) { store = known.id.isEmpty ? nil : known; shown = true; return }
                // imported before the lookup ran: looked up now
                Task { store = await StoreMatch.remember(id, title: c?.name ?? "", artist: c?.artistLine ?? ""); shown = true }
            }
            .alert("This album is licensed to you", isPresented: Binding(get: { shown }, set: { if !$0 { shown = false; album = nil } })) {
                if let r = store, let u = URL(string: Config.api.absoluteString + "/#/album/" + r.id) {
                    Button("Buy in the Compass Music Store") { openURL(u) }
                    Button("OK", role: .cancel) {}
                } else {
                    Button("OK", role: .cancel) {}
                }
            } message: {
                if store != nil {
                    Text("You don't own a copy of \(name): it came from your Apple Music library, which is a license to play it. Buy it in the Compass Music Store to share it, or import your own copy from Files.")
                } else {
                    Text("You don't own a copy of \(name): it came from your Apple Music library, which is a license to play it. To share it or upload it to other people or devices, import your own copy from Files.")
                }
            }
    }
}

/// An album's counterpart in the Compass Music Store, by its name and artist: GET /v1/store lists every release on sale
/// (fetched once per launch). Names are compared without case, punctuation and edition words ("Deluxe", "EP", "Remastered").
@MainActor enum StoreMatch {
    struct Release { var id: String; var title: String; var artist: String }
    private static var list: [Release]?
    private static let key = "itunes.store"
    /// What the lookup found for an imported album: a release, an empty id for none, nil when not looked up yet.
    static func known(_ colId: String) -> Release? {
        guard let m = UserDefaults.standard.dictionary(forKey: key) as? [String: [String]], let v = m[colId], v.count == 3 else { return nil }
        return Release(id: v[0], title: v[1], artist: v[2])
    }
    /// Looks it up and keeps the answer on this iPhone (a failed fetch keeps nothing, so it is tried again later).
    @discardableResult static func remember(_ colId: String, title: String, artist: String) async -> Release? {
        let r = await find(title: title, artist: artist)
        guard list != nil else { return r }
        var m = (UserDefaults.standard.dictionary(forKey: key) as? [String: [String]]) ?? [:]
        m[colId] = r.map { [$0.id, $0.title, $0.artist] } ?? ["", "", ""]
        UserDefaults.standard.set(m, forKey: key)
        return r
    }
    static func find(title: String, artist: String) async -> Release? {
        if list == nil, let d = try? await API.json("/v1/store"), let rs = d["releases"] as? [[String: Any]] {
            list = rs.compactMap { r in
                guard let id = r["id"] as? String, let t = r["title"] as? String else { return nil }
                return Release(id: id, title: t, artist: r["artist"] as? String ?? "")
            }
        }
        let t = norm(title), a = norm(artist)
        guard !t.isEmpty else { return nil }
        return (list ?? []).first { norm($0.title) == t && (a.isEmpty || norm($0.artist) == a || norm($0.artist).contains(a) || a.contains(norm($0.artist))) }
    }
    nonisolated static func norm(_ s: String) -> String {
        var x = s.lowercased().folding(options: .diacriticInsensitive, locale: nil)
        x = x.replacingOccurrences(of: #"[\(\[][^\)\]]*(deluxe|edition|remaster|expanded|explicit|clean|version|ep|single)[^\)\]]*[\)\]]"#, with: "", options: .regularExpression)
        x = x.replacingOccurrences(of: #"\s-\s(ep|single)$"#, with: "", options: .regularExpression)
        return x.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) }.map(String.init).joined()
    }
}
