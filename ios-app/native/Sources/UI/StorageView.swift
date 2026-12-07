import SwiftUI

/// Settings › Storage (owner: "manage their storage, cloud or local: what's taking the most space, what can be deleted
/// from the device and what's backed up"). The cloud's use against the plan (GET /v1/cloud/files: every file with its
/// size), this iPhone's (downloads, songs kept only here, cached covers), and every project and album by size with where
/// its songs are. Downloads of songs that are in the cloud can be removed here; songs kept only on this iPhone are marked
/// as not backed up and are never deleted from this page. Taking songs out of the cloud stays on the computer (it keeps
/// a copy there; the phone may not).
struct StorageView: View {
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @Environment(\.theme) private var t
    @State private var cloud: [String: Int64] = [:]
    @State private var used: Int64 = 0
    @State private var limit: Int64 = 0
    @State private var phone: [String: Int64] = [:]   // key → bytes of its file on this iPhone (downloads and kept-here songs)
    @State private var local: Set<String> = []        // keys whose file is kept here only (no cloud copy needed to play)
    @State private var covers: Int64 = 0
    @State private var loading = true
    @State private var err: String?
    @State private var filter = Filter.all
    @State private var ask: Row?

    enum Filter: String, CaseIterable, Identifiable { case all = "All", phone = "On this iPhone", unsafe = "Not backed up"; var id: String { rawValue } }

    struct Row: Identifiable {
        var c: Col
        var keys: [String]          // its songs' files
        var cloudBytes: Int64
        var phoneBytes: Int64
        var up: Int                 // songs in the cloud
        var here: Int               // songs with a file on this iPhone
        var notBacked: Int          // songs only on this iPhone
        var removable: [String]     // downloads whose song is safe in the cloud
        var id: String { c.id }
    }

    private var rows: [Row] {
        // in steps: one long chain took the compiler too long to type-check (Intel Macs)
        let all: [Row] = lib.cloud.cols.filter { !$0.isFolder }.map { (c: Col) -> Row in
            let ids = c.tracks + c.cuts + c.inst
            var keys: [String] = []
            for id in ids { keys.append(id); if let tr = lib.track(id) { keys += tr.versions.map(\.id) } }
            keys = Array(Set(keys))
            let songs = ids.compactMap(lib.track)
            let inCloud: (String) -> Bool = { cloud[$0] != nil }
            var cb: Int64 = 0
            for k in keys { cb += (cloud[k] ?? 0) + (cloud["s:" + k] ?? 0) }
            for cv in c.covers { cb += cloud["art:" + cv.id] ?? 0 }
            var pb: Int64 = 0
            for k in keys { pb += phone[k] ?? 0 }
            let up: Int = songs.filter { inCloud($0.fileKey) }.count
            let here: Int = songs.filter { phone[$0.fileKey] != nil }.count
            let notBacked: Int = songs.filter { (t: Track) -> Bool in
                guard phone[t.fileKey] != nil, !inCloud(t.fileKey) else { return false }
                return lib.guest || local.contains(t.fileKey)
            }.count
            let removable: [String] = keys.filter { offline.has($0) && inCloud($0) }
            return Row(c: c, keys: keys, cloudBytes: cb, phoneBytes: pb, up: up, here: here, notBacked: notBacked, removable: removable)
        }
        let shown: [Row] = all.filter { (r: Row) -> Bool in
            switch filter {
            case .all: return r.cloudBytes + r.phoneBytes > 0 || !r.keys.isEmpty
            case .phone: return r.phoneBytes > 0
            default: return r.notBacked > 0
            }
        }
        return shown.sorted { (a: Row, b: Row) -> Bool in
            let sa = a.cloudBytes + a.phoneBytes, sb = b.cloudBytes + b.phoneBytes
            return sa != sb ? sa > sb : a.c.name < b.c.name
        }
    }
    private var phoneTotal: Int64 { phone.values.reduce(0, +) + covers }

    var body: some View {
        let list = rows, top = max(1, list.map { max($0.cloudBytes, $0.phoneBytes) }.max() ?? 1)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if !lib.guest {
                    Meter(title: "Compass cloud", icon: "icloud", value: used, limit: limit,
                          note: loading ? "Checking your cloud…" : limit > 0 ? "\(Self.b(used)) of \(Self.b(limit)) used" : "\(Self.b(used)) used")
                }
                Meter(title: "This iPhone", icon: "iphone", value: phoneTotal, limit: 0,
                      note: "\(Self.b(phoneTotal)) · songs \(Self.b(phone.values.reduce(0, +))), covers \(Self.b(covers))")
                if let err { Text(err).font(.compass(15)).foregroundStyle(t.danger) }
                HStack(spacing: 4) {
                    ForEach(Filter.allCases) { f in
                        let on = filter == f
                        Button { withAnimation(.spring(duration: 0.25)) { filter = f } } label: {
                            Text(f.rawValue).font(.compass(14, .bold)).lineLimit(1).minimumScaleFactor(0.8)
                                .foregroundStyle(on ? t.segInk : t.ink2).frame(maxWidth: .infinity, minHeight: 36)
                                .background { if on { SegPill() } }.contentShape(Capsule())
                        }.buttonStyle(.plain)
                    }
                }
                .padding(4).background(Capsule().fill(t.field)).overlay(Capsule().strokeBorder(t.line, lineWidth: 1))
                Text(lib.guest ? "Without an account your songs are kept only on this iPhone. Sign in to back them up."
                     : "Biggest first. Removing a download frees room on this iPhone; the song stays in your cloud and plays from there.")
                    .font(.compass(14)).foregroundStyle(t.ink3)
                if list.isEmpty && !loading {
                    Text(filter == .unsafe ? "Everything on this iPhone is backed up." : "Nothing here.")
                        .font(.compass(16)).foregroundStyle(t.ink3).frame(maxWidth: .infinity).padding(.top, 20)
                }
                LazyVStack(spacing: 10) { ForEach(list) { r in RowView(r: r, top: top, guest: lib.guest) { ask = r } } }
                cacheRow
            }
            .padding(16)
        }
        .background(t.ground.ignoresSafeArea())
        .navigationTitle("Storage").navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .confirmationDialog(ask.map { "Remove the downloads of \($0.c.name)?" } ?? "", isPresented: Binding(get: { ask != nil }, set: { if !$0 { ask = nil } }), titleVisibility: .visible) {
            if let r = ask {
                Button("Remove Downloads (\(Self.b(r.removable.reduce(0) { $0 + (phone[$1] ?? 0) })))", role: .destructive) {
                    for k in r.removable { offline.remove(k) }
                    Task { await scanPhone() }
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { Text("The songs stay in your Compass cloud and play from there.") }
    }

    private var cacheRow: some View {
        HStack(spacing: 12) {
            Image(systemName: "photo.stack").font(.system(size: 18, weight: .semibold)).frame(width: 44, height: 44).foregroundStyle(t.ink2)
            VStack(alignment: .leading, spacing: 2) {
                Text("Cached covers").font(.compass(16, .bold)).foregroundStyle(t.ink)
                Text("\(Self.b(covers)) · fetched again when needed").font(.compass(13)).foregroundStyle(t.ink3)
            }
            Spacer()
            Button("Clear") { CoverCache.shared.clearDisk(); Task { await scanPhone() } }.buttonStyle(.key).disabled(covers == 0)
        }
        .padding(12).background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
    }

    private func load() async {
        await scanPhone()
        guard !lib.guest else { loading = false; return }
        do {
            let j = try await API.json("/v1/cloud/files")
            var m: [String: Int64] = [:]
            for f in j["files"] as? [[Any]] ?? [] { if let k = f.first as? String, let n = (f.last as? NSNumber)?.int64Value { m[k] = n } }
            cloud = m
            used = (j["bytes"] as? NSNumber)?.int64Value ?? m.values.reduce(0, +)
            limit = (j["limit"] as? NSNumber)?.int64Value ?? 0
            err = nil
        } catch { err = (error as? API.Failure)?.message ?? "Your cloud did not answer. Pull down to try again." }
        loading = false
    }

    private func scanPhone() async {
        let r = await Task.detached(priority: .userInitiated) { () -> ([String: Int64], Set<String>, Int64) in
            let fm = FileManager.default, sup = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            func files(_ d: URL) -> [(String, Int64)] {
                ((try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.fileSizeKey])) ?? []).map {
                    ($0.deletingPathExtension().lastPathComponent, Int64((try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)) }
            }
            var m: [String: Int64] = [:]
            for (k, n) in files(sup.appendingPathComponent("Offline", isDirectory: true)) { m[k, default: 0] += n }
            let kept = files(LocalFiles.dir)
            for (k, n) in kept { m[k, default: 0] += n }
            let cov = files(fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("covers", isDirectory: true)).reduce(Int64(0)) { $0 + $1.1 }
            return (m, Set(kept.map(\.0)), cov)
        }.value
        // the kept-here files are named with ':' and '/' as '_' (LocalFiles.name): map them back to song keys
        var p = r.0, l = Set<String>()
        for tr in lib.cloud.cols.flatMap({ $0.tracks + $0.cuts + $0.inst }).compactMap(lib.track) {
            for k in [tr.id] + tr.versions.map(\.id) {
                let n = LocalFiles.name(k)
                if n != k, let v = r.0[n] { p[k] = v; p[n] = nil }
                if r.1.contains(n) { l.insert(k) }
            }
        }
        phone = p; local = l.union(LocalMigration.phoneOnly); covers = r.2
    }

    static func b(_ n: Int64) -> String { ByteCountFormatter.string(fromByteCount: n, countStyle: .file) }

    private struct Meter: View {
        var title: String, icon: String, value: Int64, limit: Int64, note: String
        @Environment(\.theme) private var t
        var body: some View {
            VStack(alignment: .leading, spacing: 8) {
                Label(title, systemImage: icon).font(.compass(17, .bold)).foregroundStyle(t.ink)
                if limit > 0 {
                    let f = min(1, Double(value) / Double(limit))
                    GeometryReader { g in
                        Capsule().fill(t.field).overlay(alignment: .leading) {
                            Capsule().fill(f > 0.9 ? t.danger : t.accent).frame(width: max(6, g.size.width * f))
                        }
                    }.frame(height: 10)
                }
                Text(note).font(.compass(14)).foregroundStyle(t.ink2)
            }
            .padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(t.panel2))
        }
    }

    private struct RowView: View {
        var r: Row, top: Int64, guest: Bool
        var remove: () -> Void
        @EnvironmentObject private var lib: Library
        @Environment(\.theme) private var t
        @State private var art: URL?
        var body: some View {
            let songs = r.c.tracks.count + r.c.cuts.count + r.c.inst.count
            HStack(alignment: .top, spacing: 12) {
                Cover(url: art, key: r.c.cover.map { "art:" + $0 }).frame(width: 52, height: 52)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 5) {
                    Text(r.c.name).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    status(songs)
                    if r.cloudBytes > 0 { bar("icloud", r.cloudBytes, t.accent) }
                    if r.phoneBytes > 0 { bar("iphone", r.phoneBytes, t.ink2) }
                    if !r.removable.isEmpty {
                        Button("Remove downloads", action: remove).buttonStyle(.key).padding(.top, 2)
                    }
                }
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
            .task(id: r.c.cover) { art = await lib.coverURL(r.c) }
        }
        @ViewBuilder private func status(_ songs: Int) -> some View {
            if r.notBacked > 0 {
                Label(r.notBacked == songs ? "Only on this iPhone · not backed up" : "\(r.notBacked) of \(songs) songs only on this iPhone · not backed up",
                      systemImage: "exclamationmark.triangle.fill").font(.compass(13, .bold)).foregroundStyle(t.danger)
            } else if guest || songs == 0 {
                Text(songs == 0 ? "No songs" : "\(songs) songs").font(.compass(13)).foregroundStyle(t.ink3)
            } else {
                Label(r.up == songs ? "All songs backed up in the cloud" : r.up > 0 ? "\(r.up) of \(songs) songs in the cloud" : "Name, cover and tracklist only",
                      systemImage: r.up == songs ? "checkmark.icloud" : "icloud").font(.compass(13)).foregroundStyle(t.ink3)
            }
            if r.here > 0 && !guest { Text("\(r.here) of \(songs) on this iPhone").font(.compass(13)).foregroundStyle(t.ink3) }
        }
        private func bar(_ icon: String, _ n: Int64, _ c: Color) -> some View {
            HStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 12, weight: .semibold)).foregroundStyle(t.ink3).frame(width: 18)
                GeometryReader { g in
                    Capsule().fill(t.field).overlay(alignment: .leading) { Capsule().fill(c).frame(width: max(4, g.size.width * Double(n) / Double(top))) }
                }.frame(height: 6)
                Text(StorageView.b(n)).font(.compass(13, .bold)).foregroundStyle(t.ink2).monospacedDigit().frame(minWidth: 64, alignment: .trailing)
            }
        }
    }
}
