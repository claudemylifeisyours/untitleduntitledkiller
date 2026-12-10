import SwiftUI
import SceneKit
import PhotosUI
import UIKit

/// The Cover window, rebuilt from the desktop's (Select cover…): the cover you are looking at, big; under it when it was
/// added, whether it is the cover art, and Options (Replace picture…, Export cover, Delete cover); then a strip of every
/// cover the project has, the cover art marked with a star, and the album's CD and vinyl after them; at the bottom
/// Upload, Camera and Replace, and Save cover, which makes the cover you are looking at the cover art and closes.
/// Opened by tapping the cover on an album page, or its CD key (owner, Dec 9). Swipe the big cover, or tap the strip, to go through them.
struct CoverSheet: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    /// What the album page shows: the Library's setting, or what was picked here this session (never saved).
    @ObservedObject private var prefs = CoverPrefs.shared
    @State private var sel = 0
    @State private var links: [String: URL] = [:]
    @State private var shareImage: UIImage?
    /// The CD and the vinyl drawn from their models, for the strip.
    @State private var shots: [Item: UIImage] = [:]
    @State private var askDelete = false
    @State private var picking = false
    /// The cover whose picture Replace puts a new one in place of (nil: Upload adds a new cover).
    @State private var replacing: String?
    @State private var camera = false
    @State private var busy: String?
    @State private var error: String?
    /// The Compact page layout has no 3D (owner, Dec 9): the CD and the vinyl show locked, and a tap offers to switch.
    @AppStorage(PageLayout.key) private var layout = PageLayout.compass
    private var compact: Bool { layout == PageLayout.compact }
    @State private var lockedAsk = false
    /// The locked CD or vinyl that was tapped: shown once Switch to Compass has put it back in the window.
    @State private var lockedItem: Item?

    enum Item: Hashable { case cover(String, Double?), store, cd, vinyl }

    private var col: Col? { if case .col(let i) = ref { return lib.col(i) }; return nil }
    /// Covers can be changed on your own projects and local albums (not a collab, an archived project or a store album).
    private var editable: Bool { guard let c = col else { return false }; return c.co == nil && c.archived != true && !c.verified }
    private var hasCamera: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    /// In the desktop's order: the project's covers as they were added, then the CD and the vinyl (the desktop puts the
    /// Creator's cover there).
    private var items: [Item] { Self.list(ref, lib: lib, compact: compact) }
    @MainActor private static func list(_ ref: AlbumRef, lib: Library, compact: Bool) -> [Item] {
        var L: [Item] = []
        if case .col(let i) = ref, let c = lib.col(i) {
            L = c.covers.map { Item.cover($0.id, $0.added) }
            if let m = c.cover, !c.covers.contains(where: { $0.id == m }) { L.insert(.cover(m, nil), at: 0) }
        } else if case .owned = ref { L = [.store] }
        // always both: an album with no saved CD or vinyl shows the one made from its cover, as the page does
        if !compact { L.append(.cd); L.append(.vinyl) }
        return L
    }

    init(ref: AlbumRef) {
        self.ref = ref
        // open on what the album page shows: the cover art (starred), or the CD or the vinyl. Chosen before the window is
        // drawn: set after it appeared, the paging view put it back on Cover 1 (owner, Dec 10)
        _sel = State(initialValue: Self.start(ref, compact: UserDefaults.standard.string(forKey: PageLayout.key) == PageLayout.compact))
    }
    @MainActor private static func start(_ ref: AlbumRef, compact: Bool) -> Int {
        let lib = Library.shared
        let L = list(ref, lib: lib, compact: compact)
        var main: String? = nil
        if case .col(let i) = ref { main = lib.col(i)?.cover }
        let m = CoverPrefs.shared.shown(ref.id)
        let shown: Int? = L.firstIndex { (it: Item) -> Bool in
            switch it {
            case .vinyl: return m == .vinyl
            case .cd: return m == .cd
            case .store: return m == .art
            case .cover(let id, _): return m == .art && id == main
            }
        }
        let star: Int? = L.firstIndex { (it: Item) -> Bool in
            if case .cover(let id, _) = it { return id == main }
            return false
        }
        return shown ?? star ?? 0
    }
    /// The cover art's link (a Store album's cover).
    private var mainArt: URL? {
        if case .owned(let o) = ref { return lib.coverURL(o) }
        return col?.cover.flatMap { links["art:" + $0] }
    }
    private func isMain(_ it: Item) -> Bool { if case .cover(let id, _) = it { return id == col?.cover }; return false }
    /// What the album page shows now.
    private func isShown(_ it: Item) -> Bool {
        let m = prefs.shown(ref.id)
        switch it {
        case .vinyl: return m == .vinyl
        case .cd: return m == .cd
        case .store: return m == .art
        case .cover: return m == .art && isMain(it)
        }
    }

    var body: some View {
        let L = items
        let cur: Item? = L.isEmpty ? nil : L[min(sel, L.count - 1)]
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Close")
            }
            .padding(.leading, 24).padding(.trailing, 20).padding(.top, 18)

            if let cur {
                // the cover you are looking at; a swipe snaps to the next or the previous one
                TabView(selection: $sel) {
                    ForEach(Array(L.enumerated()), id: \.offset) { i, it in
                        // room under the cover for its whole shadow (the page would cut it off)
                        page(it).frame(maxWidth: 340, maxHeight: 340).padding(.horizontal, 30).padding(.top, 10).padding(.bottom, 56).tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: 406)

                meta(cur).padding(.top, -34).padding(.horizontal, 20)
                strip(L)
            } else {
                Text(editable ? "No cover. Upload one or take a photo." : "No cover.").font(.compass(17)).foregroundStyle(t.ink3)
                    .multilineTextAlignment(.center).frame(maxWidth: .infinity, minHeight: 300).padding(.horizontal, 24)
                if compact { strip(L) } // the locked CD and vinyl still show, so the window is never a dead end
            }
            if let e = error { Text(e).font(.compass(15)).foregroundStyle(t.danger).padding(.top, 8).padding(.horizontal, 24).multilineTextAlignment(.center) }
            Spacer(minLength: 0)
            foot(cur)
        }
        .animation(.spring(duration: 0.3), value: sel)
        // the layout changed elsewhere while open: the CD and the vinyl left the window, so keep the choice on a cover
        .onChange(of: compact) { _, c in if c { sel = min(sel, max(items.count - 1, 0)) } }
        .onChange(of: sel) { _, _ in Haptic.tick(); Task { await loadShare() } }
        .task {
            let keys = L.compactMap { (it: Item) -> String? in if case .cover(let id, _) = it { return "art:" + id }; return nil }
            if !keys.isEmpty { links = await lib.links(keys) }
            // where it opens is chosen in init (Self.start)
            await loadShare()
            await loadShots()
        }
        // Apple's own picker with its square crop, so a cover is never stretched (owner, Dec 9: "use the proprietary
        // apple ios tool for it for now")
        .sheet(isPresented: $picking) {
            CoverCamera(source: .photoLibrary) { img in picking = false; if let img { Task { await upload(img) } } else { replacing = nil } }.ignoresSafeArea()
        }
        .fullScreenCover(isPresented: $camera) {
            CoverCamera { img in camera = false; if let img { Task { await upload(img) } } }.ignoresSafeArea()
        }
        .alert("Only available in the Compass layout", isPresented: $lockedAsk) {
            Button("Switch to Compass") {
                withAnimation(.spring(duration: 0.35)) { layout = PageLayout.compass }
                DispatchQueue.main.async { if let it = lockedItem, let k = items.firstIndex(of: it) { sel = k } }
            }
            Button("Cancel", role: .cancel) {}
        } message: { Text("The CD and the vinyl show on album pages in the Compass layout. Switch to use them.") }
        .confirmationDialog("Delete this cover?", isPresented: $askDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { delete(cur) }
        } message: { Text("It comes off " + (col?.name ?? "this project") + " on every device.") }
    }

    // MARK: the cover you are looking at

    @ViewBuilder private func page(_ it: Item) -> some View {
        switch it {
        case .cover(let id, _):
            Cover(url: links["art:" + id], key: "art:" + id).aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(t.line))
                .artShadow(10)
        case .store:
            if case .owned(let o) = ref {
                Cover(url: lib.coverURL(o)).aspectRatio(1, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).artShadow(10)
            }
        // with the cover art's link: an album with no saved CD or vinyl gets one made from it (owner, Dec 9: with none,
        // the vinyl fell back to the flat cover)
        case .cd: AlbumArt3D(ref: ref, fmt: .cd, art: mainArt, ignoreFlat: true)
        case .vinyl: AlbumArt3D(ref: ref, fmt: .vinyl, art: mainArt, ignoreFlat: true)
        }
    }

    /// "Added Dec 1 · Cover art · Options", as under the desktop's big cover.
    private func meta(_ it: Item) -> some View {
        HStack(spacing: 6) {
            Text(caption(it)).font(.compass(16)).foregroundStyle(t.ink2).contentTransition(.opacity)
            if case .cover = it, editable || shareImage != nil {
                Text("·").font(.compass(16)).foregroundStyle(t.ink3)
                Menu {
                    if editable { Button { replace(it) } label: { Label("Replace picture…", systemImage: "photo") } }
                    if let ui = shareImage {
                        ShareLink(item: Image(uiImage: ui), preview: SharePreview((col?.name ?? "Album") + " cover", image: Image(uiImage: ui))) {
                            Label("Export cover", systemImage: "square.and.arrow.down")
                        }
                    }
                    if editable { Button(role: .destructive) { askDelete = true } label: { Label("Delete cover", systemImage: "trash") } }
                } label: { Text("Options").font(.compass(16, .heavy)).foregroundStyle(t.ink) }
            }
        }
        .lineLimit(1).minimumScaleFactor(0.8)
    }
    private func caption(_ it: Item) -> String {
        var p: [String] = []
        switch it {
        case .cover(let id, let added):
            if let a = added { p.append("Added " + Date(timeIntervalSince1970: a > 1e12 ? a / 1000 : a).formatted(.dateTime.month(.abbreviated).day())) }
            else { p.append("Cover " + String((col?.covers.firstIndex { $0.id == id } ?? 0) + 1)) }
            if isMain(it) { p.append("Cover art") }
        case .store: p.append("The album cover")
        case .cd: p.append("The CD")
        case .vinyl: p.append("The vinyl")
        }
        if isShown(it) && !isMain(it) { p.append("On the album page") }
        return p.joined(separator: " · ")
    }

    // MARK: the strip

    @ViewBuilder private func thumb(_ it: Item) -> some View {
        switch it {
        case .cover(let id, _): Cover(url: links["art:" + id], key: "art:" + id)
        case .store: if case .owned(let o) = ref { Cover(url: lib.coverURL(o)) }
        case .cd, .vinyl:
            if let img = shots[it] {
                Image(uiImage: img).resizable().scaledToFit().padding(2)
                    .frame(maxWidth: .infinity, maxHeight: .infinity).background(t.sel)
            } else {
            VStack(spacing: 2) {
                Image(systemName: it == .cd ? "opticaldisc" : "record.circle").font(.system(size: 22, weight: .semibold))
                Text(it == .cd ? "CD" : "Vinyl").font(.compass(12, .heavy))
            }
            .foregroundStyle(t.ink).frame(maxWidth: .infinity, maxHeight: .infinity).background(t.sel)
            }
        }
    }
    /// The CD and the vinyl as the album page shows them: the saved model, else the one made from the cover.
    private func loadShots() async {
        let art: URL? = mainArt
        for (it, f) in [(Item.cd, CaseModels.Fmt.cd), (Item.vinyl, CaseModels.Fmt.vinyl)] where shots[it] == nil {
            var s: SCNScene? = await CaseModels.shared.scene(ref, f)
            if s == nil { s = await CaseModels.shared.made(ref, f, art: art) }
            guard let sc = s else { continue }
            if let img = await ReleaseCD.thumbnail(sc, px: 192) { shots[it] = img }
        }
    }

    private func strip(_ L: [Item]) -> some View {
        ScrollViewReader { sp in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(Array(L.enumerated()), id: \.offset) { i, it in
                        Button { sel = i } label: {
                            thumb(it).frame(width: 64, height: 64)
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .overlay(alignment: .topTrailing) {
                                    // the cover art: a gold star, as on the desktop
                                    if isMain(it) {
                                        Image(systemName: "star.fill").font(.system(size: 9, weight: .bold))
                                            .foregroundStyle(Color(red: 1, green: 0.79, blue: 0.25))
                                            .frame(width: 18, height: 18).background(Circle().fill(.black.opacity(0.65))).padding(3)
                                    }
                                }
                                .opacity(i == sel ? 1 : 0.72)
                                // the desktop's ring: a gap in the panel's colour, then the accent
                                .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).stroke(t.accent, lineWidth: i == sel ? 2.5 : 0).padding(-4.5))
                        }
                        .buttonStyle(.plain).id(i)
                        .accessibilityLabel(label(it)).accessibilityAddTraits(i == sel ? .isSelected : [])
                    }
                    if compact {
                        ForEach([Item.cd, Item.vinyl], id: \.self) { it in
                            Button { lockedItem = it; lockedAsk = true } label: {
                                thumb(it).frame(width: 64, height: 64)
                                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                    .opacity(0.4)
                                    .overlay {
                                        Image(systemName: "lock.fill").font(.system(size: 13, weight: .bold)).foregroundStyle(.white)
                                            .frame(width: 26, height: 26).background(Circle().fill(.black.opacity(0.65)))
                                    }
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(label(it)).accessibilityHint("Only available in the Compass layout")
                        }
                    }
                }
                .padding(.horizontal, 24).padding(.vertical, 12)
            }
            .onChange(of: sel) { _, i in withAnimation(.spring(duration: 0.3)) { sp.scrollTo(i, anchor: .center) } }
        }
        .padding(.top, 6)
    }
    private func label(_ it: Item) -> String {
        switch it {
        case .cover: isMain(it) ? "Cover art" : "Cover"
        case .store: "Album cover"
        case .cd: "CD"
        case .vinyl: "Vinyl"
        }
    }

    // MARK: the foot: Upload, Camera, Replace, Save cover

    private func foot(_ cur: Item?) -> some View {
        VStack(spacing: 12) {
            if editable {
                HStack(spacing: 10) {
                    Button { replacing = nil; picking = true } label: { Label("Upload", systemImage: "photo").frame(maxWidth: .infinity) }.buttonStyle(.key)
                    if hasCamera { Button { replacing = nil; camera = true } label: { Label("Camera", systemImage: "camera").frame(maxWidth: .infinity) }.buttonStyle(.key) }
                    if let cur, case .cover = cur { Button { replace(cur) } label: { Label("Replace", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity) }.buttonStyle(.key) }
                }
                .lineLimit(1).minimumScaleFactor(0.8)
                .disabled(busy != nil)
            }
            if let b = busy {
                HStack(spacing: 8) { ProgressView(); Text(b).font(.compass(15, .bold)).foregroundStyle(t.ink2) }
            }
            if let cur {
                Button { save(cur) } label: { Label(saveTitle(cur), systemImage: "checkmark").frame(maxWidth: .infinity) }
                    .buttonStyle(.silver).disabled(!canSave(cur) || busy != nil)
            }
        }
        .padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 10)
        .overlay(alignment: .top) { Rectangle().fill(t.line).frame(height: 1) }
    }
    private func saveTitle(_ it: Item) -> String {
        switch it { case .cd: "Show the CD"; case .vinyl: "Show the vinyl"; default: "Save cover" }
    }
    /// Another cover can be made the cover art only where covers can be changed.
    private func canSave(_ it: Item) -> Bool { if case .cover = it { return editable || isMain(it) }; return true }

    // MARK: what is done

    /// Save cover (desktop): the cover you are looking at becomes the cover art and the window closes. For the CD or the
    /// vinyl: the album page shows it in place of the cover.
    private func save(_ it: Item) {
        Haptic.done(.success)
        if case .cover(let id, _) = it, editable, !isMain(it), let c = col {
            Task { await lib.apply(["op": "setCover", "colId": c.id, "coverId": id]) }
        }
        let m: CoverPrefs.Mode
        switch it { case .cd: m = .cd; case .vinyl: m = .vinyl; default: m = .art }
        withAnimation(.spring(duration: 0.35)) { prefs.pick(ref.id, m) }
        dismiss()
    }
    private func replace(_ it: Item) {
        guard case .cover(let id, _) = it else { return }
        replacing = id; picking = true
    }
    /// Delete cover: it comes off the project; when it was the cover art, the newest cover left takes its place (the
    /// server's and the desktop's rule).
    private func delete(_ it: Item?) {
        guard let c = col, case .cover(let id, _)? = it else { return }
        Haptic.done(.warning)
        Task {
            await lib.apply(["op": "removeCover", "colId": c.id, "coverId": id])
            let L = items
            sel = L.firstIndex(where: isMain) ?? min(sel, max(0, L.count - 1))
        }
    }
    /// Upload (or a photo from the camera) adds the picture as the cover art; Replace puts it in place of the cover you
    /// are looking at (it stays the cover art if it was).
    private func upload(_ ui: UIImage) async {
        guard let c = col else { return }
        let old = replacing; replacing = nil
        busy = old == nil ? "Adding the cover…" : "Replacing the picture…"; error = nil
        defer { busy = nil }
        do {
            guard let jpg = ui.jpegData(compressionQuality: 0.9) else { error = "That picture could not be read. Choose another one."; return }
            let id = Edits.newId(), f = FileManager.default.temporaryDirectory.appendingPathComponent(id + ".jpg")
            try jpg.write(to: f)
            try await API.upload(key: "art:" + id, file: f, type: "image/jpeg")
            links = await lib.links(["art:" + id]).merging(links) { a, _ in a }
            var ops: [[String: Any]] = []
            if let old {
                ops.append(["op": old == c.cover ? "setCover" : "addCover", "colId": c.id, "coverId": id])
                ops.append(["op": "removeCover", "colId": c.id, "coverId": old])
            } else {
                ops.append(["op": "setCover", "colId": c.id, "coverId": id])
            }
            await lib.apply(ops)
            withAnimation(.spring(duration: 0.35)) {
                sel = items.firstIndex { if case .cover(let k, _) = $0 { return k == id }; return false } ?? sel
            }
            Haptic.done(.success)
            await loadShare()
        } catch { self.error = "The cover could not be uploaded. Try again." }
    }
    /// The selected cover as a picture, for Export cover (Save Image is in the share sheet).
    private func loadShare() async {
        shareImage = nil
        let L = items
        guard L.indices.contains(sel), case .cover(let id, _) = L[sel], let u = links["art:" + id] else { return }
        if u.isFileURL { shareImage = UIImage(contentsOfFile: u.path); return }
        if let (d, _) = try? await URLSession.shared.data(from: u), let ui = UIImage(data: d) { shareImage = ui }
    }
}

/// Camera (desktop: Take a cover photo): one photo, cut to a square from its middle ("Square photos work best").
struct CoverCamera: UIViewControllerRepresentable {
    var source: UIImagePickerController.SourceType = .camera
    var done: (UIImage?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(done: done) }
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let p = UIImagePickerController()
        p.sourceType = source
        if source == .camera { p.cameraCaptureMode = .photo }
        p.allowsEditing = true // the system's square crop: move and scale the picture inside the square
        p.delegate = context.coordinator
        return p
    }
    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let done: (UIImage?) -> Void
        init(done: @escaping (UIImage?) -> Void) { self.done = done }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            let img: UIImage? = (info[.editedImage] as? UIImage) ?? (info[.originalImage] as? UIImage)
            done(img.map(Self.square))
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { done(nil) }
        /// The middle square, at most 1600 pixels a side (as the desktop's camera).
        static func square(_ img: UIImage) -> UIImage {
            let w = img.size.width, h = img.size.height, s = min(w, h), out = min(s * img.scale, 1600)
            let f = UIGraphicsImageRendererFormat(); f.scale = 1
            return UIGraphicsImageRenderer(size: CGSize(width: out, height: out), format: f).image { _ in
                let k = out / s
                img.draw(in: CGRect(x: (s - w) / 2 * k, y: (s - h) / 2 * k, width: w * k, height: h * k))
            }
        }
    }
}
