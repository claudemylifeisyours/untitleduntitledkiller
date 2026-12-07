import SwiftUI
import PhotosUI

/// The cover sheet, as on the phone web app and the desktop (owner: "clicking on 2d cover should allow u to cycle between
/// the different covers to display as main and cds and even sleeve vinyl to be displayed instead"). Tap the flat cover on
/// an album page or in the Music Player. Every cover the project has had, newest first, then its CD and its vinyl, one
/// page each: swipe between them (they snap) or tap the strip. A cover can be made the main one, shared or removed, and
/// a new one added; the CD or the vinyl can be shown on the album page in place of the cover.
struct CoverSheet: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    /// The album page's choice for this album (the same keys as AlbumArt3D): the cover, or the case in 3D.
    @AppStorage private var threeD: Bool
    @AppStorage private var vinyl: Bool
    @State private var sel = 0
    @State private var placed = false
    @State private var links: [String: URL] = [:]
    @State private var shareImage: UIImage?
    @State private var askRemove = false
    @State private var photo: PhotosPickerItem?
    @State private var busy: String?
    @State private var error: String?

    init(ref: AlbumRef) {
        self.ref = ref
        _threeD = AppStorage(wrappedValue: false, "cover.3d." + ref.id)
        _vinyl = AppStorage(wrappedValue: false, "cover.vinyl." + ref.id)
    }

    enum Item: Hashable { case cover(String, Double?), store, cd, vinyl }

    private var col: Col? { if case .col(let i) = ref { return lib.col(i) }; return nil }
    /// Covers can be changed on your own projects and local albums (not a collab, an archived project or a store album).
    private var editable: Bool { guard let c = col else { return false }; return c.co == nil && c.archived != true && !c.verified }

    private var items: [Item] {
        var L: [Item] = []
        if let c = col {
            L = c.covers.reversed().map { Item.cover($0.id, $0.added) }
            if let m = c.cover, !c.covers.contains(where: { $0.id == m }) { L.insert(.cover(m, nil), at: 0) }
        } else if case .owned = ref { L = [.store] }
        if CaseModels.shared.has(ref, .cd) { L.append(.cd) }
        if CaseModels.shared.has(ref, .vinyl) { L.append(.vinyl) }
        return L
    }
    /// What the album page shows now.
    private var shown: Item? {
        if threeD && vinyl && CaseModels.shared.has(ref, .vinyl) { return .vinyl }
        if threeD && CaseModels.shared.has(ref, .cd) { return .cd }
        if case .owned = ref { return .store }
        guard let c = col, let m = c.cover else { return nil }
        return Item.cover(m, c.covers.first { $0.id == m }?.added)
    }
    private func isShown(_ it: Item) -> Bool {
        switch (it, shown) {
        case (.cover(let a, _), .cover(let b, _)?): return a == b
        default: return it == shown
        }
    }

    var body: some View {
        let L = items
        VStack(spacing: 0) {
            HStack {
                Text("Cover").font(.compass(24, .heavy))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Close")
            }
            .padding(.horizontal, 20).padding(.top, 18)

            if L.isEmpty {
                Text("This album has no cover yet.").font(.compass(16)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, minHeight: 300)
            } else {
                // one page each; a swipe snaps to the next or the previous one
                TabView(selection: $sel) {
                    ForEach(Array(L.enumerated()), id: \.offset) { i, it in
                        page(it).padding(.horizontal, 34).padding(.vertical, 12).tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: 360)

                Text(caption(L[min(sel, L.count - 1)])).font(.compass(15, .bold)).foregroundStyle(t.ink3)
                    .contentTransition(.opacity).padding(.top, 4).padding(.horizontal, 20).multilineTextAlignment(.center)

                strip(L)
                actions(L[min(sel, L.count - 1)])
            }
            if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.danger).padding(.top, 10).padding(.horizontal, 24).multilineTextAlignment(.center) }
            Spacer(minLength: 0)
        }
        .animation(.spring(duration: 0.3), value: sel)
        .onChange(of: sel) { _, _ in UISelectionFeedbackGenerator().selectionChanged(); Task { await loadShare() } }
        .task {
            let keys = L.compactMap { (it: Item) -> String? in if case .cover(let id, _) = it { return "art:" + id }; return nil }
            if !keys.isEmpty { links = await lib.links(keys) }
            // open on what the album page shows
            if !placed { placed = true; sel = L.firstIndex(where: isShown) ?? 0 }
            await loadShare()
        }
        .onChange(of: photo) { _, p in if let p { Task { await add(p) } } }
        .confirmationDialog("Remove this cover?", isPresented: $askRemove, titleVisibility: .visible) {
            Button("Remove cover", role: .destructive) { remove(L) }
        } message: { Text("It is removed from this project on every device.") }
    }

    // MARK: pages

    @ViewBuilder private func page(_ it: Item) -> some View {
        switch it {
        case .cover(let id, _):
            Cover(url: links["art:" + id], key: "art:" + id).aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(t.line))
                .shadow(color: .black.opacity(0.45), radius: 18, y: 10)
        case .store:
            if case .owned(let o) = ref {
                Cover(url: lib.coverURL(o)).aspectRatio(1, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous)).shadow(color: .black.opacity(0.45), radius: 18, y: 10)
            }
        case .cd: AlbumArt3D(ref: ref, fmt: .cd, art: nil, ignoreFlat: true)
        case .vinyl: AlbumArt3D(ref: ref, fmt: .vinyl, art: nil, ignoreFlat: true)
        }
    }

    @ViewBuilder private func thumb(_ it: Item) -> some View {
        switch it {
        case .cover(let id, _): Cover(url: links["art:" + id], key: "art:" + id)
        case .store: if case .owned(let o) = ref { Cover(url: lib.coverURL(o)) }
        case .cd, .vinyl:
            VStack(spacing: 2) {
                Image(systemName: it == .cd ? "opticaldisc" : "record.circle").font(.system(size: 22, weight: .semibold))
                Text(it == .cd ? "CD" : "Vinyl").font(.compass(11, .heavy))
            }
            .foregroundStyle(t.ink).frame(maxWidth: .infinity, maxHeight: .infinity).background(t.sel)
        }
    }

    private func strip(_ L: [Item]) -> some View {
        ScrollViewReader { sp in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(Array(L.enumerated()), id: \.offset) { i, it in
                        Button { sel = i } label: {
                            thumb(it).frame(width: 58, height: 58)
                                .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).stroke(i == sel ? t.accent : t.line, lineWidth: i == sel ? 3 : 1))
                                .scaleEffect(i == sel ? 1.08 : 1)
                        }
                        .buttonStyle(.plain).id(i)
                        .accessibilityLabel(label(it)).accessibilityAddTraits(i == sel ? .isSelected : [])
                    }
                }
                .padding(.horizontal, 20).padding(.vertical, 10)
            }
            .onChange(of: sel) { _, i in withAnimation(.spring(duration: 0.3)) { sp.scrollTo(i, anchor: .center) } }
        }
        .padding(.top, 8)
    }

    // MARK: what can be done

    @ViewBuilder private func actions(_ it: Item) -> some View {
        VStack(spacing: 10) {
            switch it {
            case .cover(let id, _):
                if editable && id != col?.cover {
                    Button { setMain(id) } label: { Text("Set as main cover") }.buttonStyle(.silver)
                } else if threeD {
                    Button { show(it) } label: { Text("Show the cover on the album page") }.buttonStyle(.silver)
                }
                HStack(spacing: 10) {
                    if let ui = shareImage {
                        ShareLink(item: Image(uiImage: ui), preview: SharePreview(col?.name ?? "Cover", image: Image(uiImage: ui))) {
                            Label("Share", systemImage: "square.and.arrow.up")
                        }.buttonStyle(.key)
                    }
                    if editable { Button(role: .destructive) { askRemove = true } label: { Label("Remove", systemImage: "trash") }.buttonStyle(.key) }
                }
            case .store:
                if threeD { Button { show(it) } label: { Text("Show the cover on the album page") }.buttonStyle(.silver) }
            case .cd, .vinyl:
                if !isShown(it) {
                    Button { show(it) } label: { Text(it == .cd ? "Show the CD on the album page" : "Show the vinyl on the album page") }.buttonStyle(.silver)
                }
            }
            if editable {
                PhotosPicker(selection: $photo, matching: .images) {
                    Label(busy ?? "Add a cover", systemImage: "photo.badge.plus")
                }
                .buttonStyle(.key).disabled(busy != nil)
            }
        }
        .padding(.top, 14).padding(.horizontal, 24)
    }

    private func label(_ it: Item) -> String {
        switch it { case .cover: "Cover"; case .store: "Album cover"; case .cd: "CD"; case .vinyl: "Vinyl" }
    }
    private func caption(_ it: Item) -> String {
        var p: [String] = []
        switch it {
        case .cover(let id, let added):
            p.append(added.map { "Added " + Self.day.string(from: Date(timeIntervalSince1970: ($0 > 1e12 ? $0 / 1000 : $0))) } ?? "In your cloud")
            if id == col?.cover { p.append("Main cover") }
        case .store: p.append("The album cover")
        case .cd: p.append("The CD")
        case .vinyl: p.append("The vinyl")
        }
        if isShown(it) { p.append("On the album page") }
        return p.joined(separator: " · ")
    }
    private static let day: DateFormatter = { let f = DateFormatter(); f.dateStyle = .long; f.timeStyle = .none; return f }()

    private func setMain(_ id: String) {
        guard let c = col else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        withAnimation(.spring(duration: 0.35)) { threeD = false }
        Task { await lib.apply(["op": "setCover", "colId": c.id, "coverId": id]) }
    }
    private func show(_ it: Item) {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        withAnimation(.spring(duration: 0.35)) {
            switch it {
            case .cd: threeD = true; vinyl = false
            case .vinyl: threeD = true; vinyl = true
            default: threeD = false
            }
        }
    }
    private func remove(_ L: [Item]) {
        guard let c = col, case .cover(let id, _)? = L.indices.contains(sel) ? L[sel] : nil else { return }
        // as the web app: when the main cover goes, the newest one left becomes the main one (done by the edit rules)
        Task { await lib.apply(["op": "removeCover", "colId": c.id, "coverId": id]); sel = max(0, sel - 1) }
    }
    private func add(_ p: PhotosPickerItem) async {
        guard let c = col else { return }
        busy = lib.guest ? "Saving the cover…" : "Uploading the cover…"; error = nil
        defer { busy = nil; photo = nil }
        do {
            guard let d = try await p.loadTransferable(type: Data.self), let ui = UIImage(data: d),
                  let jpg = ui.jpegData(compressionQuality: 0.9) else { error = "That picture could not be read. Choose another one."; return }
            let coverId = Edits.newId(), f = FileManager.default.temporaryDirectory.appendingPathComponent(coverId + ".jpg")
            try jpg.write(to: f)
            try await API.upload(key: "art:" + coverId, file: f, type: "image/jpeg")
            await lib.apply(["op": "setCover", "colId": c.id, "coverId": coverId])
            links = await lib.links(["art:" + coverId]).merging(links) { a, _ in a }
            withAnimation(.spring(duration: 0.35)) { threeD = false; sel = 0 }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        } catch { self.error = "The cover could not be uploaded. Try again." }
    }
    /// The selected cover as a picture, for Share (Save Image is in the share sheet).
    private func loadShare() async {
        shareImage = nil
        let L = items
        guard L.indices.contains(sel), case .cover(let id, _) = L[sel], let u = links["art:" + id] else { return }
        if u.isFileURL { shareImage = UIImage(contentsOfFile: u.path); return }
        if let (d, _) = try? await URLSession.shared.data(from: u), let ui = UIImage(data: d) { shareImage = ui }
    }
}
