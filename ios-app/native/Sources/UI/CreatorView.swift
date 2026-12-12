import SwiftUI
import SceneKit
import PhotosUI
import CryptoKit

/// The Creator (owner, Dec 12; preview docs/previews/ios-creator-preview.html): a sidebar page where a project gets its
/// CD (Printer, CD100) or 12 in vinyl, made with the desktop's Simple tools. The design is the desktop's own JSON
/// (CreatorDoc), drawn by CreatorRender and shown in 3D by CreatorScene.
struct CreatorView: View {
    var close: () -> Void
    var openSide: () -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var lib = Library.shared
    @ObservedObject private var store = CreatorStore.shared
    /// New CD / New vinyl: which project (true: vinyl).
    @State private var choosing: Choice?
    @State private var editing: Edit?
    /// A project with both a CD and a vinyl: which to open.
    @State private var both: Col?

    struct Choice: Identifiable { var vinyl: Bool; var id: String { vinyl ? "v" : "c" } }
    struct Edit: Identifiable { var col: Col; var vinyl: Bool; var id: String { col.id + (vinyl ? "|v" : "|c") } }

    private var projects: [Col] {
        let all = lib.cloud.cols.filter { !$0.isFolder && !$0.isLocalAlbum && $0.archived != true }
        return all.filter { store.design($0.id) != nil } + all.filter { store.design($0.id) == nil }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                // a page: no back key, the sidebar is the way out (CLAUDE.md)
                Button { close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { openSide() } } label: {
                    Image(systemName: "line.3.horizontal").font(.system(size: 18, weight: .bold))
                }.buttonStyle(.key(42)).accessibilityLabel("Menu")
                VStack(alignment: .leading, spacing: 0) {
                    Text("Creator").font(.compass(26, .bold))
                    Text("CDs and vinyls for your projects").font(.compass(14)).foregroundStyle(t.ink3)
                }
                Spacer()
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        newKey("New CD", "opticaldisc") { choosing = Choice(vinyl: false) }
                        newKey("New vinyl", "record.circle") { choosing = Choice(vinyl: true) }
                    }
                    Text("YOUR PROJECTS").font(.compass(13, .heavy)).tracking(1).foregroundStyle(t.ink3)
                    if projects.isEmpty {
                        Text("No projects yet. Make one on the Library page, then give it a CD or a vinyl here.")
                            .font(.compass(15)).foregroundStyle(t.ink3).padding(.vertical, 20)
                    }
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                        ForEach(projects) { c in
                            Button { open(c) } label: { CreatorTile(col: c) }.buttonStyle(.plain)
                        }
                    }
                }.padding(.bottom, 30)
            }
        }
        .padding(.horizontal, 16).padding(.top, 8)
        .foregroundStyle(t.ink)
        .background(t.ground.ignoresSafeArea())
        .task { await store.refresh() }
        .sheet(item: $choosing) { ch in
            CreatorPick(vinyl: ch.vinyl, projects: projects) { c in choosing = nil; DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { editing = Edit(col: c, vinyl: ch.vinyl) } }
                .compassSheet()
        }
        .confirmationDialog(both?.name ?? "", isPresented: Binding(get: { both != nil }, set: { if !$0 { both = nil } }), titleVisibility: .visible, presenting: both) { c in
            Button("CD") { editing = Edit(col: c, vinyl: false) }
            Button("Vinyl") { editing = Edit(col: c, vinyl: true) }
            Button("Cancel", role: .cancel) {}
        }
        .fullScreenCover(item: $editing) { e in CreatorEditor(col: e.col, vinyl: e.vinyl, close: { editing = nil }) }
    }

    private func newKey(_ title: String, _ icon: String, _ tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            VStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 22, weight: .semibold))
                Text(title).font(.compass(15, .bold))
            }.frame(maxWidth: .infinity, minHeight: 84)
        }.buttonStyle(.key)
    }

    /// A project with a CD and a vinyl asks which; one with only a vinyl opens it; else its CD (made now if none).
    private func open(_ c: Col) {
        let cd = store.hasCD(c.id), v = store.hasVinyl(c.id)
        if cd && v { both = c } else { editing = Edit(col: c, vinyl: v && !cd) }
    }
}

/// A project on the Creator page: its design's front, or "No design yet".
struct CreatorTile: View {
    var col: Col
    @Environment(\.theme) private var t
    @ObservedObject private var store = CreatorStore.shared
    /// The front as last drawn: kept in memory and on the phone, so the grid shows at once (owner, Dec 12: the tiles
    /// sat blank; pictures are cached as the covers are)
    @State private var pic: UIImage?
    @State private var cover: URL?

    private var sub: String {
        let cd = store.hasCD(col.id), v = store.hasVinyl(col.id)
        return cd && v ? "CD · Vinyl" : cd ? "CD" : v ? "Vinyl" : "No design yet"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ZStack {
                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(t.panel2)
                Group {
                    if let pic = pic ?? CreatorTiles.memory(key) { Image(uiImage: pic).resizable().aspectRatio(1, contentMode: .fit) }
                    // not drawn yet, or a picture of the design could not be had: the project's cover, never a blank card
                    else if col.cover != nil { Cover(url: cover, key: col.cover.map { "art:" + $0 }, px: CoverCache.small) }
                    else if store.design(col.id) == nil {
                        VStack(spacing: 4) {
                            Text("No design yet").font(.compass(13)).foregroundStyle(t.ink3)
                            Text("Make a CD").font(.compass(14, .bold)).foregroundStyle(t.accent)
                        }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 4)).padding(14)
            }.aspectRatio(1, contentMode: .fit)
            VStack(alignment: .leading, spacing: 1) {
                Text(col.name).font(.compass(16, .bold)).lineLimit(1)
                Text(sub).font(.compass(13)).foregroundStyle(t.ink3)
            }.padding(.horizontal, 4)
        }
        .padding(8).island(16)
        .task(id: key) { await draw() }
    }

    /// Changes whenever the design does (its content, not a counter: the same design keeps its picture across launches).
    private var key: String { CreatorTiles.key(col.id, store.design(col.id)) }

    private func draw() async {
        if col.cover != nil, cover == nil { cover = await Library.shared.coverURL(col) }
        let k = key
        if let m = CreatorTiles.memory(k) { pic = m; return }
        if let d = await CreatorTiles.disk(k) { pic = d; return }
        guard let full = store.design(col.id) else { pic = nil; return }
        let cd = full["front"] != nil
        guard let d: CJSON = cd ? full : full["vinyl"] as? CJSON else { pic = nil; return }
        let sheet: CSheet = cd ? .front : .vFront
        let im = await store.images(for: d)
        // a design whose pictures did not all come is not drawn half empty: the cover shows until they do
        guard CreatorStore.imageKeys(d).allSatisfy({ im[$0] != nil }) else { return }
        let px: CGFloat = 360 / sheet.size.width
        let out = await Task.detached(priority: .utility, operation: { CreatorRender.sheet(sheet, design: d, px: px, mode: .real, images: im) }).value
        CreatorTiles.keep(out, k)
        pic = out
    }
}

/// The Creator grid's pictures: in memory, and as JPEGs in Caches, under the project and a hash of its design.
@MainActor enum CreatorTiles {
    private static var mem: [String: UIImage] = [:]
    private static let dir: URL = {
        let u = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("creator-tiles", isDirectory: true)
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }()
    static func key(_ colId: String, _ d: CJSON?) -> String {
        guard let d, let j = try? JSONSerialization.data(withJSONObject: d, options: [.sortedKeys]) else { return colId + "-none" }
        let h = SHA256.hash(data: j).prefix(10).map { String(format: "%02x", $0) }.joined()
        return colId.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "_", options: .regularExpression) + "-" + h
    }
    static func memory(_ k: String) -> UIImage? { mem[k] }
    static func disk(_ k: String) async -> UIImage? {
        let f = dir.appendingPathComponent(k + ".jpg")
        let img: UIImage? = await Task.detached(priority: .userInitiated) { () -> UIImage? in
            guard let i = UIImage(contentsOfFile: f.path) else { return nil }
            return i.preparingForDisplay() ?? i
        }.value
        if let img { mem[k] = img }
        return img
    }
    static func keep(_ img: UIImage, _ k: String) {
        mem[k] = img
        let f = dir.appendingPathComponent(k + ".jpg")
        Task.detached(priority: .utility) { if let j = img.jpegData(compressionQuality: 0.88) { try? j.write(to: f, options: .atomic) } }
    }
}

/// New CD / New vinyl: which project it is for.
struct CreatorPick: View {
    var vinyl: Bool
    var projects: [Col]
    var pick: (Col) -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var store = CreatorStore.shared
    var body: some View {
        CompassSheet {
            VStack(alignment: .leading, spacing: 12) {
                Text(vinyl ? "New vinyl" : "New CD").font(.compass(24, .heavy)).padding(.horizontal, 6)
                Text("Which project is it for?").font(.compass(15)).foregroundStyle(t.ink3).padding(.horizontal, 6)
                VStack(spacing: 0) {
                    ForEach(projects) { c in
                        let has = vinyl ? store.hasVinyl(c.id) : store.hasCD(c.id)
                        Button { pick(c) } label: {
                            HStack {
                                Text(c.name).font(.compass(17, .bold)).lineLimit(1)
                                Spacer()
                                if has { Text(vinyl ? "Has a vinyl" : "Has a CD").font(.compass(13)).foregroundStyle(t.ink3) }
                                Image(systemName: "chevron.right").font(.system(size: 13, weight: .bold)).foregroundStyle(t.ink3)
                            }.padding(.horizontal, 14).frame(minHeight: 52).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
                    }
                }.island(16)
            }
        }
    }
}

// MARK: Editor

/// One project's CD or vinyl: the 3D case or a Flat part with the printer's guides, part chips, and the Simple tools.
struct CreatorEditor: View {
    let col: Col
    let vinyl: Bool
    var close: () -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var store = CreatorStore.shared

    enum Tool: String, Identifiable { case layouts, text, background; var id: String { rawValue } }

    /// The whole design (the CD's panels, the vinyl under .vinyl), as saved.
    @State private var full: CJSON = [:]
    @State private var src: CSource?
    @State private var imgs: [String: UIImage] = [:]
    @State private var part: CPart
    @State private var flat = false
    @State private var scene: SCNScene?
    @State private var tool: Tool?
    @State private var selected: String?
    @State private var flatImg: UIImage?
    @State private var flatWidth: CGFloat = 0
    @State private var photo: PhotosPickerItem?
    @State private var picking = false
    @State private var note: String?
    @State private var loaded = false
    @State private var saveTask: Task<Void, Never>?
    @State private var sceneTask: Task<Void, Never>?
    @State private var flatTask: Task<Void, Never>?
    @State private var dragFrom: (id: String, x: Double, y: Double)?
    @State private var pinchFrom: (id: String, w: Double, size: Double)?

    init(col: Col, vinyl: Bool, close: @escaping () -> Void) {
        self.col = col; self.vinyl = vinyl; self.close = close
        _part = State(initialValue: vinyl ? .vFront : .front)
    }

    // MARK: the design

    /// The design being edited: the CD's, or the vinyl's.
    private var doc: CJSON { vinyl ? (full["vinyl"] as? CJSON ?? [:]) : full }
    private func setDoc(_ d: CJSON) {
        if vinyl { full["vinyl"] = d } else { var n = d; n["vinyl"] = full["vinyl"]; full = n }
        changed()
    }
    private var sheet: CSheet { part.sheet }
    private var panel: CJSON { doc[sheet.rawValue] as? CJSON ?? ["bg": "#ffffff", "layers": [CJSON]()] }
    private func setPanel(_ p: CJSON) {
        var d = doc; d[sheet.rawValue] = p
        if part == .spines { d[CSheet.spineR.rawValue] = p } // the right spine follows the left one
        setDoc(d)
    }
    private var layers: [CJSON] { panel["layers"] as? [CJSON] ?? [] }
    private func setLayers(_ ls: [CJSON]) { var p = panel; p["layers"] = ls; setPanel(p) }
    private func layer(_ id: String?) -> CJSON? { id.flatMap { i in layers.first { $0["id"] as? String == i } } }
    private func edit(_ id: String, _ f: (inout CJSON) -> Void) {
        var ls = layers
        guard let i = ls.firstIndex(where: { $0["id"] as? String == id }) else { return }
        f(&ls[i]); setLayers(ls)
    }
    static func num(_ v: Any?, _ d: Double = 0) -> Double {
        if let n = v as? NSNumber { return n.doubleValue }
        if let n = v as? Double { return n }
        if let n = v as? Int { return Double(n) }
        return d
    }

    // MARK: view

    var body: some View {
        VStack(spacing: 10) {
            header
            Segmented(items: [(false, "3D"), (true, "Flat")], value: $flat).frame(maxWidth: 200)
            ZStack {
                if !loaded { ProgressView() }
                else if flat { flatView } else { threeD }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            if let note { Text(note).font(.compass(14, .bold)).foregroundStyle(t.ink2).transition(.opacity) }
            chips
            toolBar
        }
        .padding(.horizontal, 14).padding(.top, 8)
        .foregroundStyle(t.ink)
        .background(t.ground.ignoresSafeArea())
        .task { await load() }
        .onChange(of: part) { _, _ in selected = nil; renderFlat() }
        .onChange(of: flat) { _, _ in renderFlat() }
        .sheet(item: $tool) { tl in
            toolPanel(tl)
                .compassSheet([.height(340), .large])
                .presentationBackgroundInteraction(.enabled(upThrough: .height(340)))
                .presentationDragIndicator(.visible)
        }
        .photosPicker(isPresented: $picking, selection: $photo, matching: .images)
        .onChange(of: photo) { _, it in if let it { Task { await addPhoto(it) } } }
        .onDisappear { saveNow() }
    }

    private var header: some View {
        HStack(spacing: 10) {
            Button { saveNow(); close() } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                .buttonStyle(.key(40)).accessibilityLabel("Close")
            Spacer(minLength: 4)
            VStack(spacing: 1) {
                Text(col.name).font(.compass(17, .bold)).lineLimit(1)
                Text((vinyl ? "Vinyl" : "Printer (CD100)") + (col.artistLine.isEmpty ? "" : " · " + col.artistLine) + " · " + part.name)
                    .font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
            }
            Spacer(minLength: 4)
            Button("Done") { saveNow(); close() }.buttonStyle(.silver)
        }
    }

    private var threeD: some View {
        VStack(spacing: 6) {
            if let scene {
                CaseView(scene: scene)
                    .shadow(color: t.dark ? Color.white.opacity(0.22) : .clear, radius: 1.2)
            } else { ProgressView().frame(maxHeight: .infinity) }
            Text("Drag to turn · tap to turn around").font(.compass(13)).foregroundStyle(t.ink3)
        }
    }

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(vinyl ? CPart.vinyl : CPart.cd) { p in
                    Button { part = p; Haptic.tap() } label: {
                        Text(p.name).font(.compass(14, .bold)).foregroundStyle(part == p ? t.bg : t.ink)
                            .padding(.horizontal, 14).frame(minHeight: 34)
                            .background(Capsule().fill(part == p ? t.ink : Color.clear))
                            .overlay(Capsule().stroke(part == p ? Color.clear : t.ink.opacity(0.35), lineWidth: 1.5))
                    }.buttonStyle(.plain)
                }
            }.padding(.horizontal, 2)
        }
    }

    private var toolBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                toolKey("Layouts", "square.grid.2x2") { tool = .layouts }
                toolKey("Photo", "photo") { photo = nil; picking = true }
                toolKey("Text", "textformat") { tool = .text }
                toolKey("Background", "paintbrush") { tool = .background }
                toolKey("Song list", "list.number") { songList() }
                toolKey(isMain ? "Main" : "Make main", isMain ? "star.fill" : "star") { toggleMain() }
            }.padding(.horizontal, 2)
        }.padding(.bottom, 6)
    }
    private func toolKey(_ n: String, _ icon: String, _ tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            VStack(spacing: 5) {
                Image(systemName: icon).font(.system(size: 19, weight: .semibold))
                Text(n).font(.compass(12, .bold)).lineLimit(1)
            }.frame(width: 72, height: 60)
        }.buttonStyle(.key).disabled(!loaded)
    }

    // MARK: Flat

    /// Edit-mode sheets carry 3 mm of bleed (CreatorRender.bleed).
    private static let B: CGFloat = 3
    private var flatView: some View {
        GeometryReader { g in
            let k = sheet, sz = k.size
            let fit = min(g.size.width / (sz.width + 2 * Self.B), g.size.height / (sz.height + 2 * Self.B))
            let w = (sz.width + 2 * Self.B) * fit, h = (sz.height + 2 * Self.B) * fit
            ZStack(alignment: .topLeading) {
                if let flatImg { Image(uiImage: flatImg).resizable().frame(width: w, height: h) }
                else { Rectangle().fill(t.panel2).frame(width: w, height: h) }
                Canvas { ctx, _ in guides(ctx, k, fit) }.frame(width: w, height: h).allowsHitTesting(false)
            }
            .frame(width: w, height: h)
            .contentShape(Rectangle())
            .gesture(SpatialTapGesture().onEnded { v in selected = hit(v.location, fit)?["id"] as? String; Haptic.tap() })
            .simultaneousGesture(DragGesture(minimumDistance: 3).onChanged { v in drag(v, fit) }.onEnded { _ in dragFrom = nil })
            .simultaneousGesture(MagnifyGesture().onChanged { v in pinch(v.magnification) }.onEnded { _ in pinchFrom = nil })
            .position(x: g.size.width / 2, y: g.size.height / 2)
            .onAppear { if flatWidth != w { flatWidth = w; renderFlat() } }
            .onChange(of: w) { _, n in flatWidth = n; renderFlat() }
        }
        .overlay(alignment: .bottomTrailing) {
            if let s = selected, layer(s) != nil {
                Button { setLayers(layers.filter { $0["id"] as? String != s }); selected = nil; Haptic.tick() } label: {
                    Image(systemName: "trash").font(.system(size: 16, weight: .bold)).frame(width: 40, height: 40)
                }.buttonStyle(.key(40)).accessibilityLabel("Delete layer").padding(6)
            }
        }
        .overlay(alignment: .bottom) { legend.padding(.bottom, -22) }
        .padding(.bottom, 24)
    }

    private var legend: some View {
        HStack(spacing: 12) {
            let disc = sheet == .disc
            dot(Color(hex: 0xe0457b), disc ? "Trim 120 mm" : "Trim")
            dot(Color(hex: 0x2fb35a), disc ? "Print 23–118 mm" : "Safe")
            dot(Color(hex: 0x2f7fde), disc || sheet.isDisc ? "Hole" : "Bleed ⅛ in")
        }.font(.compass(12, .bold)).foregroundStyle(t.ink3)
    }
    private func dot(_ c: Color, _ s: String) -> some View { HStack(spacing: 4) { RoundedRectangle(cornerRadius: 2).fill(c).frame(width: 9, height: 9); Text(s) } }

    /// The CD100 guides: bleed 3.175 mm (blue), trim (pink), safe 3.175 mm inside the trim (green); the disc's trim
    /// 120 mm, printable ring 23–118 mm and 15 mm hole; a vinyl label's trim, safe and spindle hole.
    private func guides(_ ctx: GraphicsContext, _ k: CSheet, _ s: CGFloat) {
        let pink = Color(hex: 0xe0457b), green = Color(hex: 0x2fb35a), blue = Color(hex: 0x2f7fde)
        let dash = StrokeStyle(lineWidth: 1, dash: [4, 3])
        let o = Self.B, sz = k.size
        func r(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: (x + o) * s, y: (y + o) * s, width: w * s, height: h * s) }
        func circle(_ d: CGFloat) -> Path { Path(ellipseIn: r(sz.width / 2 - d / 2, sz.height / 2 - d / 2, d, d)) }
        if k == .disc {
            ctx.stroke(circle(120), with: .color(pink), style: dash)
            ctx.stroke(circle(118), with: .color(green), style: dash)
            ctx.stroke(circle(23), with: .color(green), style: dash)
            ctx.stroke(circle(15), with: .color(blue), style: dash)
        } else if k.isDisc {
            ctx.stroke(circle(sz.width), with: .color(pink), style: dash)
            ctx.stroke(circle(sz.width - 2 * 3.175), with: .color(green), style: dash)
            ctx.stroke(circle(k.hole * 2), with: .color(blue), style: dash)
        } else {
            ctx.stroke(Path(r(-3.175, -3.175, sz.width + 6.35, sz.height + 6.35).insetBy(dx: 0.5, dy: 0.5)), with: .color(blue), style: dash)
            ctx.stroke(Path(r(0, 0, sz.width, sz.height)), with: .color(pink), style: dash)
            if sz.height > 12 { ctx.stroke(Path(r(3.175, 3.175, sz.width - 6.35, sz.height - 6.35)), with: .color(green), style: dash) }
        }
        // the chosen layer
        if let L = layer(selected) {
            let w = CGFloat(Self.num(L["w"])), h = CreatorRender.height(L)
            var p = Path(CGRect(x: -w / 2 * s, y: -h / 2 * s, width: w * s, height: h * s))
            p = p.applying(CGAffineTransform(rotationAngle: CGFloat(Self.num(L["rot"])) * .pi / 180))
                .applying(CGAffineTransform(translationX: (CGFloat(Self.num(L["x"])) + o) * s, y: (CGFloat(Self.num(L["y"])) + o) * s))
            ctx.stroke(p, with: .color(t.accent), lineWidth: 2)
        }
    }

    /// The top layer under a point of the Flat view.
    private func hit(_ pt: CGPoint, _ s: CGFloat) -> CJSON? {
        layers.reversed().first { $0["hidden"] as? Bool != true && $0["type"] as? String != "adj" && $0["locked"] as? Bool != true && inside($0, pt, s) }
    }
    private func inside(_ L: CJSON, _ pt: CGPoint, _ s: CGFloat) -> Bool {
        let mx = Double(pt.x / s - Self.B), my = Double(pt.y / s - Self.B)
        let a = -Self.num(L["rot"]) * .pi / 180, dx = mx - Self.num(L["x"]), dy = my - Self.num(L["y"])
        let lx = dx * cos(a) - dy * sin(a), ly = dx * sin(a) + dy * cos(a)
        let w = Self.num(L["w"]), h = Double(CreatorRender.height(L))
        return abs(lx) <= w / 2 + 1 && abs(ly) <= h / 2 + 1
    }

    private func drag(_ v: DragGesture.Value, _ s: CGFloat) {
        if dragFrom == nil {
            // the chosen layer keeps the finger when it is under it, even below another
            let cur = layer(selected)
            let start: CJSON? = cur.flatMap { inside($0, v.startLocation, s) ? $0 : nil } ?? hit(v.startLocation, s)
            guard let L = start, let id = L["id"] as? String else { return }
            selected = id; dragFrom = (id, Self.num(L["x"]), Self.num(L["y"]))
        }
        guard let f = dragFrom else { return }
        edit(f.id) { l in
            l["x"] = (f.x + Double(v.translation.width / s) * 10).rounded() / 10
            l["y"] = (f.y + Double(v.translation.height / s) * 10).rounded() / 10
        }
    }

    private func pinch(_ m: CGFloat) {
        if pinchFrom == nil {
            guard let L = layer(selected), let id = L["id"] as? String else { return }
            pinchFrom = (id, Self.num(L["w"], 10), Self.num(L["size"], 4))
        }
        guard let f = pinchFrom else { return }
        let k = max(0.1, min(8, Double(m)))
        edit(f.id) { l in
            l["w"] = (f.w * k * 10).rounded() / 10
            if l["type"] as? String == "text" { l["size"] = max(0.8, (f.size * k * 10).rounded() / 10) }
        }
    }

    // MARK: drawing, the 3D case, saving

    /// After every change: the Flat part at once, the 3D case and the save a moment later.
    private func changed() {
        renderFlat()
        rebuild(delay: true)
        saveTask?.cancel()
        let id = col.id, d = full
        saveTask = Task { try? await Task.sleep(for: .milliseconds(700)); if Task.isCancelled { return }; store.save(id, d) }
    }
    private func saveNow() {
        guard loaded, saveTask != nil else { return }
        saveTask?.cancel(); saveTask = nil
        store.save(col.id, full)
    }

    private func renderFlat() {
        guard flat, flatWidth > 0 else { return }
        let k = sheet, d = doc, im = imgs
        let px: CGFloat = max(2, min(14, flatWidth * UIScreen.main.scale / (k.size.width + 2 * Self.B)))
        flatTask?.cancel()
        flatTask = Task {
            let i = await Task.detached(priority: .userInitiated) { CreatorRender.sheet(k, design: d, px: px, mode: .edit, images: im) }.value
            if !Task.isCancelled { flatImg = i }
        }
    }

    private func rebuild(delay: Bool) {
        sceneTask?.cancel()
        let d = doc, v = vinyl
        sceneTask = Task {
            if delay { try? await Task.sleep(for: .milliseconds(350)); if Task.isCancelled { return } }
            let got = await store.images(for: d)
            if Task.isCancelled { return }
            imgs.merge(got) { a, _ in a }
            let s: SCNScene = await Task.detached(priority: .userInitiated) {
                v ? CreatorScene.sleeve(CreatorScene.vinylPrints(d, got)) : CreatorScene.jewel(CreatorScene.cdPrints(d, got), design: d)
            }.value
            if !Task.isCancelled { scene = s }
        }
    }

    private func load() async {
        let s = await store.source(col); src = s
        var f = store.design(col.id) ?? [:], made = false
        if vinyl {
            if f["vinyl"] as? CJSON == nil { f["vinyl"] = CreatorDoc.autoVinyl(s); made = true }
            f["vinyl"] = CreatorDoc.normalised(f["vinyl"] as? CJSON ?? [:], vinyl: true)
        } else {
            if f["front"] == nil { let v = f["vinyl"]; f = CreatorDoc.autoDesign(s); f["vinyl"] = v; made = true }
            let v = f["vinyl"]; f = CreatorDoc.normalised(f, vinyl: false); f["vinyl"] = v
        }
        full = f
        imgs = await store.images(for: vinyl ? (f["vinyl"] as? CJSON ?? [:]) : f)
        loaded = true
        if made { store.save(col.id, f) } // a new design: the project has it from now on
        rebuild(delay: false)
        renderFlat()
    }

    private func say(_ s: String) {
        withAnimation { note = s }
        Task { try? await Task.sleep(for: .seconds(2)); withAnimation { if note == s { note = nil } } }
    }

    // MARK: tools

    /// This CD or vinyl as the project's main version: shown first everywhere the project shows a case.
    private var isMain: Bool { store.main(col.id) == (vinyl ? "vinyl" : "cd") }
    private func toggleMain() {
        if isMain { store.setMain(col.id, nil); say("No main version: the Library's setting decides") }
        else { saveNow(); store.setMain(col.id, vinyl ? "vinyl" : "cd"); say((vinyl ? "The vinyl" : "The CD") + " is now the main version of " + col.name) }
        Haptic.done(.success)
    }

    private func songList() {
        guard let src else { return }
        setDoc(CreatorDoc.refreshSongs(doc, src, vinyl: vinyl))
        Haptic.done(.success); say("Song list updated from the project")
    }

    /// Photo: the part's cover picture is replaced; with none, the photo is added over the part.
    private func addPhoto(_ it: PhotosPickerItem) async {
        defer { photo = nil }
        guard let data = try? await it.loadTransferable(type: Data.self), let img = UIImage(data: data), let got = store.addImage(img) else {
            say("The photo could not be added."); return
        }
        imgs[got.key] = img
        if let cov = layers.first(where: { $0["type"] as? String == "img" && $0["sm"] as? String == "cover" }), let id = cov["id"] as? String {
            edit(id) { l in l["src"] = got.key; l["ar"] = got.ar; l["name"] = "Photo"; l.removeValue(forKey: "crop") }
            selected = id
        } else {
            let sz = sheet.size
            let l = CreatorDoc.img(got.key, ["name": "Photo", "x": Double(sz.width) / 2, "y": Double(sz.height) / 2, "w": Double(min(sz.width, sz.height)), "ar": got.ar])
            setLayers(layers + [l]); selected = l["id"] as? String
        }
        flat = true; Haptic.done(.success)
    }

    @ViewBuilder private func toolPanel(_ tl: Tool) -> some View {
        switch tl {
        case .layouts: CreatorLayouts(vinyl: vinyl, src: src, imgs: imgs, apply: applyLayout)
        case .text: textPanel
        case .background: backgroundPanel
        }
    }

    private func applyLayout(_ id: String) {
        guard let src else { return }
        // a photo put on the front here stays (the layout is drawn with it)
        let fk = vinyl ? CSheet.vFront : CSheet.front
        let mine = ((doc[fk.rawValue] as? CJSON)?["layers"] as? [CJSON] ?? []).first { $0["sm"] as? String == "cover" && ($0["src"] as? String)?.hasPrefix("cdimg:") == true }
        var s = src
        if let k = mine?["src"] as? String { s.cover = k }
        let nd = CreatorDoc.normalised(CreatorDoc.build(id, s, vinyl: vinyl), vinyl: vinyl)
        if vinyl { setDoc(nd) }
        else { var n = nd; if let m = full["$"] { n["$"] = m }; setDoc(n) }
        selected = nil; Haptic.tick()
    }

    // MARK: Text

    private var texts: [CJSON] { layers.filter { $0["type"] as? String == "text" } }
    /// The text being edited: the chosen layer if it is text, else the part's first.
    private var textId: String? { (layer(selected)?["type"] as? String == "text" ? selected : nil) ?? texts.first?["id"] as? String }
    private func field<T>(_ key: String, _ def: T) -> Binding<T> {
        Binding(get: { (layer(textId)?[key] as? T) ?? def }, set: { v in if let id = textId { edit(id) { $0[key] = v } } })
    }
    private var sizeField: Binding<Double> {
        Binding(get: { Self.num(layer(textId)?["size"], 4) }, set: { v in if let id = textId { edit(id) { $0["size"] = (v * 10).rounded() / 10 } } })
    }
    private var boldField: Binding<Bool> {
        Binding(get: { Self.num(layer(textId)?["weight"], 400) >= 600 }, set: { v in if let id = textId { edit(id) { $0["weight"] = v ? 700 : 400 } } })
    }
    private func colorField(_ get: @escaping () -> String?, _ set: @escaping (String) -> Void) -> Binding<Color> {
        Binding(get: { Color(uiColor: CreatorRender.color(get() ?? "#ffffff")) }, set: { c in
            var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
            UIColor(c).getRed(&r, green: &g, blue: &b, alpha: &a)
            set(CreatorDoc.hex(Double(r * 255), Double(g * 255), Double(b * 255)))
        })
    }
    private var swatches: [String] {
        var out = ["#ffffff", "#111111"] + (src?.palette ?? [])
        for c in ["#e0393e", "#2f6fde", "#f2c230"] where !out.contains(c) { out.append(c) }
        return out
    }

    private var textPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Text").font(.compass(20, .heavy))
                    Spacer()
                    Text(part.name).font(.compass(14)).foregroundStyle(t.ink3)
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(texts.indices, id: \.self) { i in
                            let L = texts[i], id = L["id"] as? String
                            Button { selected = id } label: {
                                Text(((L["sm"] as? String).map { $0.capitalized } ?? L["name"] as? String ?? (L["text"] as? String ?? "Text")).prefix(18))
                                    .font(.compass(13, .bold)).foregroundStyle(id == textId ? t.bg : t.ink).lineLimit(1)
                                    .padding(.horizontal, 12).frame(minHeight: 30)
                                    .background(Capsule().fill(id == textId ? t.ink : Color.clear))
                                    .overlay(Capsule().stroke(t.ink.opacity(0.35), lineWidth: id == textId ? 0 : 1.2))
                            }.buttonStyle(.plain)
                        }
                        Button { addText() } label: { Label("Add text", systemImage: "plus").font(.compass(13, .bold)).padding(.horizontal, 12).frame(minHeight: 30) }
                            .buttonStyle(.plain).overlay(Capsule().stroke(t.ink.opacity(0.35), lineWidth: 1.2))
                    }.padding(1)
                }
                if textId == nil {
                    Text("No text on this part yet. Add text to put words on it.").font(.compass(15)).foregroundStyle(t.ink3)
                } else {
                    TextField("Text", text: field("text", ""), axis: .vertical).lineLimit(1...6)
                        .font(.compass(17)).padding(12).island(12)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(CreatorFonts.offered, id: \.self) { f in
                                let on = (layer(textId)?["font"] as? String ?? "Archivo") == f
                                Button { if let id = textId { edit(id) { $0["font"] = f } } } label: {
                                    Text(f).font(Font(CreatorFonts.font(f, weight: 400, italic: false, size: 15) as CTFont))
                                        .foregroundStyle(on ? t.bg : t.ink).padding(.horizontal, 12).frame(minHeight: 34)
                                        .background(Capsule().fill(on ? t.ink : t.panel2))
                                }.buttonStyle(.plain)
                            }
                        }.padding(1)
                    }
                    HStack(spacing: 10) {
                        Toggle(isOn: boldField) { Image(systemName: "bold") }.toggleStyle(.button)
                        Toggle(isOn: field("italic", false)) { Image(systemName: "italic") }.toggleStyle(.button)
                        Toggle(isOn: field("caps", false)) { Image(systemName: "textformat.size.larger") }.toggleStyle(.button)
                        Picker("Align", selection: field("align", "center")) {
                            Image(systemName: "text.alignleft").tag("left")
                            Image(systemName: "text.aligncenter").tag("center")
                            Image(systemName: "text.alignright").tag("right")
                        }.pickerStyle(.segmented)
                    }.tint(t.ink)
                    HStack(spacing: 10) {
                        Image(systemName: "textformat.size.smaller").foregroundStyle(t.ink3)
                        Slider(value: sizeField, in: 1...(vinyl ? 60 : 30))
                        Image(systemName: "textformat.size.larger").foregroundStyle(t.ink3)
                    }
                    colorRow(current: layer(textId)?["color"] as? String, pick: { c in if let id = textId { edit(id) { $0["color"] = c } } },
                             binding: colorField({ layer(textId)?["color"] as? String }, { c in if let id = textId { edit(id) { $0["color"] = c } } }))
                }
            }.padding(18)
        }
        .foregroundStyle(t.ink)
    }

    private func addText() {
        let sz = sheet.size
        let ink = CreatorDoc.ink(panel["bg"] as? String ?? "#ffffff")
        let l = CreatorDoc.text("Text", ["size": Double(min(8, max(2.5, sz.height / 12))), "color": ink, "x": Double(sz.width) / 2, "y": Double(sz.height) / 2, "w": Double(sz.width) - 16])
        setLayers(layers + [l]); selected = l["id"] as? String; Haptic.tick()
    }

    private func colorRow(current: String?, pick: @escaping (String) -> Void, binding: Binding<Color>, extra: [(String, String)] = []) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(extra, id: \.0) { e in
                    Button { pick(e.0) } label: {
                        Text(e.1).font(.compass(13, .bold)).padding(.horizontal, 12).frame(minHeight: 34)
                            .background(Capsule().fill(current == e.0 ? t.ink.opacity(0.18) : t.panel2))
                    }.buttonStyle(.plain)
                }
                ForEach(swatches, id: \.self) { c in
                    Button { pick(c) } label: {
                        Circle().fill(Color(uiColor: CreatorRender.color(c))).frame(width: 32, height: 32)
                            .overlay(Circle().stroke(t.ink.opacity(0.3), lineWidth: 1))
                            .overlay(Circle().stroke(t.accent, lineWidth: current?.lowercased() == c.lowercased() ? 3 : 0).padding(-4))
                    }.buttonStyle(.plain).accessibilityLabel("Colour " + c)
                }
                ColorPicker("More colours", selection: binding, supportsOpacity: false).labelsHidden()
            }.padding(5)
        }
    }

    // MARK: Background

    private var backgroundPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Background").font(.compass(20, .heavy))
                Spacer()
                Text(part.name).font(.compass(14)).foregroundStyle(t.ink3)
            }
            let extra: [(String, String)] = sheet == .disc ? [("silver", "Silver")] : part == .spines ? [("none", "As the back")] : []
            colorRow(current: panel["bg"] as? String, pick: { c in var p = panel; p["bg"] = c; setPanel(p) },
                     binding: colorField({ panel["bg"] as? String }, { c in var p = panel; p["bg"] = c; setPanel(p) }), extra: extra)
            Text(sheet == .disc ? "Silver is the bare disc: what you print on it shows over the foil." : "The colour behind everything on this part, out to the bleed.")
                .font(.compass(14)).foregroundStyle(t.ink3)
            Spacer()
        }
        .padding(18)
        .foregroundStyle(t.ink)
    }
}

/// Layouts: the desktop's eight Simple layouts, each drawn on this project's front; a tap redraws the whole design.
struct CreatorLayouts: View {
    var vinyl: Bool
    var src: CSource?
    var imgs: [String: UIImage]
    var apply: (String) -> Void
    @Environment(\.theme) private var t
    @State private var thumbs: [String: UIImage] = [:]
    @State private var picked: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Layouts").font(.compass(20, .heavy))
                    Spacer()
                    Text(vinyl ? "Vinyl" : "CD").font(.compass(14)).foregroundStyle(t.ink3)
                }
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 12) {
                    ForEach(CreatorDoc.layouts) { l in
                        Button { picked = l.id; apply(l.id) } label: {
                            VStack(spacing: 5) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 6).fill(t.panel2)
                                    if let i = thumbs[l.id] { Image(uiImage: i).resizable().clipShape(RoundedRectangle(cornerRadius: 6)) }
                                }
                                .aspectRatio(1, contentMode: .fit)
                                .overlay(RoundedRectangle(cornerRadius: 7).stroke(t.accent, lineWidth: picked == l.id ? 3 : 0).padding(-2))
                                Text(l.name).font(.compass(12, .bold)).foregroundStyle(picked == l.id ? t.accent : t.ink2).lineLimit(1)
                            }
                        }.buttonStyle(.plain)
                    }
                }
                Text("A layout redraws every part from your project: its cover, name, artist and songs.").font(.compass(14)).foregroundStyle(t.ink3)
            }.padding(18)
        }
        .foregroundStyle(t.ink)
        .task { await draw() }
    }
    private func draw() async {
        guard let src else { return }
        let k: CSheet = vinyl ? .vFront : .front, im = imgs, v = vinyl
        for l in CreatorDoc.layouts {
            let id = l.id
            let i = await Task.detached(priority: .userInitiated) { CreatorRender.sheet(k, design: CreatorDoc.build(id, src, vinyl: v), px: 180 / k.size.width, mode: .real, images: im) }.value
            thumbs[id] = i
        }
    }
}
