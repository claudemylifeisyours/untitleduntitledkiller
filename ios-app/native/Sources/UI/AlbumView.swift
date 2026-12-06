import SwiftUI

/// An album or project page: the cover (with this project's 3D / Flat choice), the round keys, then the songs.
/// Songs are 20% bigger than before; each row ends in ⋯ (no length).
struct AlbumView: View {
    var ref: AlbumRef
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @EnvironmentObject private var player: Player
    @Environment(\.theme) private var t
    @Environment(\.dismiss) private var dismiss
    @State private var art: URL?
    @State private var menuFor: Track?
    @State private var ownedMenu: (Int, String)?
    @State private var showMenu = false
    @State private var recording = false
    @State private var confirmPublish = false
    @State private var publishing = false
    @State private var publishError: String?
    @State private var openDrawer: String?

    struct Row: Identifiable { var id: String; var n: Int; var title: String; var explicit: Bool; var item: QueueItem; var track: Track?; var key: String }

    private var col: Col? { if case .col(let i) = ref { return lib.col(i) }; return nil }
    private var owned: Owned? { if case .owned(let o) = ref { return o }; return nil }
    private var title: String { col?.name ?? owned?.title ?? "" }
    private var artist: String { col?.artistLine ?? owned?.artist ?? "" }
    private var rows: [Row] {
        if let c = col {
            return lib.tracks(of: c).enumerated().map { i, tr in Row(id: tr.id, n: i + 1, title: tr.title, explicit: tr.explicit, item: Offline.item(tr, in: c, art: art), track: tr, key: tr.fileKey) }
        }
        if let o = owned { return o.songs.enumerated().map { i, f in Row(id: f, n: i + 1, title: o.songTitle(f), explicit: false, item: Offline.item(o, file: f, n: i), track: nil, key: Offline.ownedKey(o, n: i)) } }
        return []
    }
    private var subline: String {
        var p = [rows.count == 1 ? "1 song" : "\(rows.count) songs"]
        if let d = col?.targetDate?.prefix(4), !d.isEmpty { p.append(String(d)) }
        let total = col.map { lib.tracks(of: $0).reduce(0) { $0 + $1.dur } } ?? 0
        if total > 0 { p.append(total >= 3600 ? "\(Int(total) / 3600) hr \(Int(total) / 60 % 60) min" : "\(Int(total) / 60) min") }
        return p.joined(separator: " · ")
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                HStack {
                    Button { dismiss() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }.buttonStyle(.key(42))
                    Spacer()
                    if let c = col, isProject(c) {
                        // Record lives in projects only (owner): never on albums (digital or local) or the Converted folder
                        Button { recording = true } label: { Circle().fill(t.danger).frame(width: 16, height: 16) }.buttonStyle(.key(42))
                    }
                    AlbumMenuButton(ref: ref, big: true)
                }.padding(.horizontal, 16)

                // the real case when the album has one in the cloud (the CD Creator's, or the Store author's); else the flat cover
                AlbumArt3D(ref: ref, art: art, showSwitch: true)
                    .frame(width: 300, height: 268)
                    .padding(.top, 8)

                VStack(spacing: 4) {
                    Text(title).font(.compass(25, .heavy)).multilineTextAlignment(.center)
                    Text(artist).font(.compass(18, .bold)).foregroundStyle(t.ink2)
                    Text(subline).font(.compass(14)).foregroundStyle(t.ink3).padding(.top, 2)
                }.padding(.top, 24).padding(.horizontal, 20)

                HStack(spacing: 18) {
                    Button { player.play(rows.map(\.item), at: Int.random(in: 0..<max(1, rows.count)), shuffled: true) } label: { Image(systemName: "shuffle").font(.system(size: 19, weight: .bold)) }.buttonStyle(.key(52))
                    Button { player.play(rows.map(\.item)) } label: { Image(systemName: "play.fill").font(.system(size: 25)) }.buttonStyle(.key(68, silver: true))
                    // Already downloaded: no download key (owner); none without an account (the songs are on this iPhone)
                    if !allSaved && !lib.guest {
                        Button { saveAll() } label: {
                            Image(systemName: "arrow.down").font(.system(size: 19, weight: .bold))
                        }.buttonStyle(.key(52))
                    }
                }.padding(.top, 16).disabled(rows.isEmpty)

                if let c = col, isProject(c), c.co == nil, !lib.guest { // publishing is a cloud feature: not without an account
                    // Publish (owner): white, black text, an oval as wide as shuffle-to-download, under play. It makes a local album.
                    Button { confirmPublish = true } label: {
                        Text(publishing ? "Publishing…" : "Publish").font(.compass(17, .heavy)).foregroundStyle(.black)
                            .frame(width: 52 + 18 + 68 + 18 + 52, height: 46)
                            .background(Capsule().fill(.white))
                    }
                    .buttonStyle(.plain).padding(.top, 14).disabled(publishing || rows.isEmpty)
                    .sheet(isPresented: $confirmPublish) { PublishSheet(project: c) { publish(c) }.compassSheet() }
                }
                if let e = publishError { Text(e).font(.compass(14)).foregroundStyle(t.danger).padding(.top, 8).padding(.horizontal, 24).multilineTextAlignment(.center) }

                LazyVStack(spacing: 0) {
                    ForEach(rows) { r in
                        let on = player.current?.id == r.item.id
                        HStack(spacing: 16) {
                            Text(String(r.n)).font(.system(size: 16, weight: .bold, design: .monospaced)).foregroundStyle(on ? t.accent : t.ink3).frame(width: 24, alignment: .trailing)
                            HStack(spacing: 7) {
                                Text(r.title).font(.compass(20, .bold)).foregroundStyle(on ? t.accent : t.ink).lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                                if r.explicit { ExplicitMark() }
                                if offline.has(r.key) { Image(systemName: "arrow.down.circle.fill").font(.system(size: 13)).foregroundStyle(t.ink3) }
                                if !lib.guest && LocalMigration.isOnThisPhone(r.key) {
                                    Image(systemName: "iphone").font(.system(size: 13, weight: .semibold)).foregroundStyle(t.ink3).accessibilityLabel("On this iPhone")
                                }
                            }
                            Spacer(minLength: 0)
                            Button { if let tr = r.track { menuFor = tr } else { ownedMenu = (r.n - 1, r.id) } } label: {
                                Image(systemName: "ellipsis").font(.system(size: 18, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44)
                            }.buttonStyle(.plain)
                        }
                        .padding(.leading, 22).padding(.trailing, 8).frame(height: 62)
                        .contentShape(Rectangle())
                        .onTapGesture { player.play(rows.map(\.item), at: r.n - 1) }
                        .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .bottom)
                    }
                }.padding(.top, 16)
                if let c = col, isProject(c) { drawers(c) }
                if rows.isEmpty, col != nil { Text(lib.guest ? "No songs in this project yet." : "No songs in the cloud for this project yet.").font(.compass(15)).foregroundStyle(t.ink3).padding(30) }
            }.padding(.bottom, 24)
        }
        .background(t.ground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .task(id: ref.id) { if let c = col { art = await lib.coverURL(c) } else if let o = owned { art = lib.coverURL(o) } }
        .onChange(of: art) { _, u in Wash.shared.open(u) } // Crystal: the open album's colours lead while it is open
        .onDisappear { Wash.shared.open(nil) }
        .sheet(item: $menuFor) { tr in TrackMenu(track: tr, col: col, art: art).compassSheet() }
        .sheet(isPresented: $recording) { Group { if let c = col { RecordSheet(project: c) } }.compassSheet() }
        .sheet(isPresented: Binding(get: { ownedMenu != nil }, set: { if !$0 { ownedMenu = nil } })) {
            Group { if let o = owned, let m = ownedMenu { OwnedSongMenu(o: o, n: m.0, file: m.1) } }.compassSheet() }
    }

    /// The project's folders under the tracklist: Demos (its Undesignated songs marked Demo: recordings land here, and the
    /// folder appears with the first one), Undesignated (the rest of the drawer) and Instrumentals. Tap to open; a song plays
    /// within its folder only, never with the tracklist.
    @ViewBuilder private func drawers(_ c: Col) -> some View {
        let cuts = c.cuts.compactMap(lib.track), inst = c.inst.compactMap(lib.track)
        let folders: [(String, String, [Track])] = [
            // PLACEHOLDER: the server has no folders inside a project yet, so Demos is the desktop's own definition (the
            // Undesignated songs whose status is Demo). A real Demos folder needs a project-folder op from Cosmo.
            ("demos", "Demos", cuts.filter { $0.status == "demo" }),
            ("cuts", "Undesignated", cuts.filter { $0.status != "demo" }),
            ("inst", "Instrumentals", inst)].filter { !$0.2.isEmpty }
        if !folders.isEmpty {
            VStack(spacing: 10) {
                ForEach(folders, id: \.0) { f in
                    let open = openDrawer == f.0
                    VStack(spacing: 0) {
                        Button { withAnimation(.spring(duration: 0.3)) { openDrawer = open ? nil : f.0 } } label: {
                            HStack(spacing: 12) {
                                Image(systemName: f.0 == "demos" ? "mic" : f.0 == "inst" ? "pianokeys" : "tray").font(.system(size: 17, weight: .semibold)).frame(width: 26)
                                Text(f.1).font(.compass(18, .bold))
                                Text(String(f.2.count)).font(.compass(15, .bold)).foregroundStyle(t.ink3)
                                Spacer()
                                Image(systemName: "chevron.right").font(.system(size: 14, weight: .heavy)).rotationEffect(.degrees(open ? 90 : 0)).foregroundStyle(t.ink3)
                            }.foregroundStyle(t.ink).padding(.horizontal, 16).frame(height: 56).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        if open {
                            let items = f.2.map { Offline.item($0, in: c, art: art) }
                            ForEach(Array(f.2.enumerated()), id: \.element.id) { i, tr in
                                HStack(spacing: 12) {
                                    Text(tr.title).font(.compass(18, .bold)).foregroundStyle(player.current?.id == items[i].id ? t.accent : t.ink).lineLimit(3).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true)
                                    Spacer(minLength: 0)
                                    Button { menuFor = tr } label: { Image(systemName: "ellipsis").font(.system(size: 17, weight: .bold)).foregroundStyle(t.ink2).frame(width: 44, height: 44) }.buttonStyle(.plain)
                                }
                                .padding(.leading, 54).padding(.trailing, 6).frame(height: 54).contentShape(Rectangle())
                                .onTapGesture { player.play(items, at: i) }
                                .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top)
                            }
                        }
                    }.island(18)
                }
            }.padding(.horizontal, 16).padding(.top, 22)
        }
    }

    private func publish(_ c: Col) {
        publishing = true; publishError = nil
        Task {
            do { try await lib.publish(c); dismiss() }
            catch { publishError = error.localizedDescription }
            publishing = false
        }
    }

    /// A project, not an album: digital albums have no col, local albums are isLocalAlbum, Converted by Compass is a folder.
    private func isProject(_ c: Col) -> Bool { !c.isLocalAlbum && !c.isFolder && c.name != Library.convertedName }

    private var allSaved: Bool { !rows.isEmpty && rows.allSatisfy { offline.has($0.key) || LocalMigration.isOnThisPhone($0.key) } }
    private func saveAll() {
        let list = rows
        Task { for r in list where !offline.has(r.key) { if let u = try? await r.item.resolve() { try? await offline.save(r.key, from: u) } } }
    }
}

struct ExplicitMark: View {
    @Environment(\.theme) private var t
    var body: some View {
        Text("E").font(.compass(10.5, .heavy)).foregroundStyle(t.ink2).frame(width: 17, height: 17)
            .background(RoundedRectangle(cornerRadius: 4).fill(t.keyFill)).overlay(RoundedRectangle(cornerRadius: 4).stroke(t.keyEdge))
    }
}

/// 3D or Flat for this project on the Music Player (owner: chosen per project, in the cover's corner).
struct CoverModeSwitch: View {
    var id: String
    @AppStorage private var flat: Bool
    init(id: String) { self.id = id; _flat = AppStorage(wrappedValue: false, "cover.flat." + id) }
    var body: some View {
        Segmented(items: [(false, "3D"), (true, "Flat")], value: $flat, font: .compass(12.5, .heavy)).frame(width: 112)
    }
    static func isFlat(_ id: String) -> Bool { UserDefaults.standard.bool(forKey: "cover.flat." + id) }
}

/// Publish: what happens, then the key. Partners will also be able to put the album in the Music Store from here
/// (owner: shown, disabled for now).
struct PublishSheet: View {
    var project: Col
    var go: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var store = false
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("\(project.name) becomes a local album in Albums › Local albums.")
                    Text("To change it later, choose Unpublish in its ⋯ menu. It goes to Archived, and a copy comes back to Projects for editing with every version of every song.").foregroundStyle(.secondary)
                }
                Section {
                    // PLACEHOLDER before 1.0: Music Store publishing for Partners (owner: disabled for now)
                    Toggle(isOn: $store) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Also put it in the Music Store")
                            Text("Partners only · Coming soon").font(.footnote).foregroundStyle(.secondary)
                        }
                    }.disabled(true)
                }
            }
            .navigationTitle("Publish").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Publish") { dismiss(); go() }.bold() }
            }
        }.presentationDetents([.medium])
    }
}
