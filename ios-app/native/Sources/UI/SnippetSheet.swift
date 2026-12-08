import SwiftUI
import AVFoundation

/// Snippet (owner, Dec 7): pick a part of a song (start and end, over its waveform), hear it, and share it. The part is cut
/// on the phone to AAC (m4a), uploaded as snip:<id> and given a song link (POST /v1/shares {kind: track, ref: snip:<id>}).
/// The link plays the part only, even with downloads off (share.js). One key, Share snippet: it cuts, copies the link and
/// opens Send… (any app); then Send… again, Messages or Copy link.
///   SnippetSheet(track: t, col: c)
struct SnippetSheet: View {
    var track: Track
    var col: Col?
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @State private var file: URL?
    @State private var dur: Double = 0
    @State private var peaks: [Float] = []
    @State private var a: Double = 0
    @State private var b: Double = 30
    @State private var busy: String? = "Getting the song…"
    @State private var err: String?
    @State private var link: String?
    @State private var player: AVAudioPlayer?
    @State private var playing = false
    @State private var stopAt: Task<Void, Never>?
    @State private var sending: URL?
    @State private var msg = false

    private static let minLen = 3.0

    var body: some View {
        CompassSheet {
            Text("Snippet").font(.compass(24, .heavy)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12)
            Text(track.title).font(.compass(15)).foregroundStyle(t.ink3).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 14)
            if let l = link { shareRows(l) }
            else if dur > 0 { picker }
            if let s = busy { Text(s).font(.compass(15)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
            if let e = err { Text(e).font(.compass(15, .bold)).foregroundStyle(t.danger).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
        }
        .presentationDetents([.island, .large])
        .task { await load() }
        .onDisappear { stop() }
        .sheet(item: $sending) { u in ShareSheet(items: [u]) }
        .sheet(isPresented: $msg) { SendInMessagesSheet(text: "\(track.title) (snippet) · \(fmt(a))–\(fmt(b))\n\(link ?? "")", what: "\(track.title) snippet").compassSheet() }
    }

    // MARK: picking the part

    private var picker: some View {
        VStack(spacing: 14) {
            GeometryReader { g in
                let w = g.size.width, x0 = w * a / dur, x1 = w * b / dur
                ZStack(alignment: .leading) {
                    HStack(alignment: .center, spacing: 2) {
                        ForEach(Array(peaks.enumerated()), id: \.offset) { i, p in
                            let at = Double(i) / Double(max(1, peaks.count)) * dur
                            Capsule().fill(at >= a && at <= b ? t.accent : t.ink3.opacity(0.45)).frame(height: max(3, CGFloat(p) * g.size.height))
                        }
                    }.frame(maxHeight: .infinity)
                    RoundedRectangle(cornerRadius: 6).stroke(t.accent, lineWidth: 2).frame(width: max(4, x1 - x0)).offset(x: x0)
                    // measured in the waveform's space (in the handle's own, which moves with it, the drag jumped)
                    grip.offset(x: x0 - 22).gesture(DragGesture(coordinateSpace: .named("snip")).onChanged { v in a = min(max(0, v.location.x / w * dur), b - Self.minLen) })
                    grip.offset(x: x1 - 22).gesture(DragGesture(coordinateSpace: .named("snip")).onChanged { v in b = max(min(dur, v.location.x / w * dur), a + Self.minLen) })
                }
                .contentShape(Rectangle())
                .coordinateSpace(name: "snip")
            }
            .frame(height: 90).padding(.horizontal, 22)
            HStack {
                Text("Start " + fmt(a)).font(.compass(15, .bold).monospacedDigit())
                Spacer()
                Text(fmt(b - a)).font(.compass(15).monospacedDigit()).foregroundStyle(t.ink3)
                Spacer()
                Text("End " + fmt(b)).font(.compass(15, .bold).monospacedDigit())
            }.padding(.horizontal, 14)
            // one main key (owner, Dec 8): cut, copy the link and open Send; no ±1 s keys
            Button { create() } label: { Label("Share snippet", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity) }
                .buttonStyle(.silver).disabled(busy != nil).padding(.horizontal, 10)
            Button { playing ? stop() : preview() } label: { Label(playing ? "Stop" : "Preview", systemImage: playing ? "stop.fill" : "play.fill").frame(maxWidth: .infinity) }
                .buttonStyle(.key).padding(.horizontal, 10)
            Text("The link plays only this part. Nobody can download the song from it.").font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12)
        }
    }

    private var handle: some View {
        Capsule().fill(t.ink).frame(width: 22, height: 96).overlay(Capsule().fill(t.bg).frame(width: 4, height: 30)).shadow(radius: 2)
    }
    /// The handle with a 44 pt wide touch area around it.
    private var grip: some View { handle.frame(width: 44).contentShape(Rectangle()) }

    // MARK: the link

    private func shareRows(_ l: String) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "link").foregroundStyle(t.ink3)
                Text(l.replacingOccurrences(of: "https://", with: "")).font(.compass(15).monospaced()).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: 0)
            }.padding(12).background(RoundedRectangle(cornerRadius: 12).stroke(t.line)).padding(.horizontal, 10)
            // Send… again is the main key; Messages and Copy link beside it (owner, Dec 8)
            Button { sending = URL(string: l) } label: { Label("Send…", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity) }
                .buttonStyle(.silver).padding(.horizontal, 10)
            HStack(spacing: 10) {
                Button { msg = true } label: { Label("Messages", systemImage: "bubble.left.and.bubble.right").frame(maxWidth: .infinity) }.buttonStyle(.key)
                Button { UIPasteboard.general.string = l; busy = "Link copied." } label: { Label("Copy link", systemImage: "doc.on.doc").frame(maxWidth: .infinity) }.buttonStyle(.key)
            }.padding(.horizontal, 10)
            Text("\(fmt(a))–\(fmt(b)) of \(track.title)").font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12)
        }
    }

    // MARK: work

    private func load() async {
        guard file == nil else { return }
        do {
            let key = track.fileKey
            // the downloaded copy first, so a song kept on the phone needs no connection; the file type is the playing version's
            let kept: URL? = await MainActor.run { Offline.shared.file(key) ?? LocalFiles.file(key) }
            let online = await MainActor.run { Net.shared.online }
            let keptExt = kept.map { $0.pathExtension } ?? ""
            let ext = keptExt.isEmpty ? (track.versions.first(where: { $0.id == key })?.ext ?? track.ext) : keptExt
            let dst = FileManager.default.temporaryDirectory.appendingPathComponent("snipsrc-" + key.replacingOccurrences(of: ":", with: "_") + "." + ext)
            if !FileManager.default.fileExists(atPath: dst.path) {
                if let f = kept { try FileManager.default.copyItem(at: f, to: dst) }
                else {
                    guard online else { throw API.Failure(message: "Making a snippet needs a connection.", status: 0) }
                    guard let u = await lib.links([track.fileKey])[track.fileKey] else { throw API.Failure(message: "This song is not in the cloud yet.", status: 404) }
                    let (tmp, _) = try await URLSession.shared.download(from: u)
                    try FileManager.default.moveItem(at: tmp, to: dst)
                }
            }
            let d = try await AVURLAsset(url: dst).load(.duration).seconds
            guard d.isFinite, d > Self.minLen else { throw API.Failure(message: "This song is too short for a snippet.", status: 400) }
            let p = await Task.detached(priority: .userInitiated) { Self.peaks(dst, bars: 64) }.value
            file = dst; dur = d; peaks = p
            let mid = d > 60 ? d * 0.33 : 0 // start a third of the way in on longer songs, where the hook usually is
            a = mid; b = min(d, mid + 30)
            busy = nil
        } catch { busy = nil; err = error.localizedDescription }
    }

    private nonisolated static func peaks(_ url: URL, bars: Int) -> [Float] {
        guard let f = try? AVAudioFile(forReading: url) else { return Array(repeating: 0.3, count: bars) }
        let total = f.length, step = max(1, total / AVAudioFramePosition(bars)), chunk = AVAudioFrameCount(min(step, 4096))
        guard let buf = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: chunk) else { return [] }
        var out: [Float] = []
        for i in 0..<bars {
            f.framePosition = AVAudioFramePosition(i) * step
            guard (try? f.read(into: buf, frameCount: chunk)) != nil, let ch = buf.floatChannelData?[0] else { out.append(0); continue }
            var m: Float = 0
            for j in 0..<Int(buf.frameLength) { m = max(m, abs(ch[j])) }
            out.append(m)
        }
        let top = max(out.max() ?? 1, 0.01)
        return out.map { max(0.06, $0 / top) }
    }

    private func preview() {
        guard let f = file else { return }
        if player == nil { player = try? AVAudioPlayer(contentsOf: f) }
        guard let p = player else { return }
        p.currentTime = a; p.play(); playing = true
        stopAt?.cancel()
        let len = b - a
        stopAt = Task { try? await Task.sleep(for: .seconds(len)); if !Task.isCancelled { stop() } }
    }

    private func stop() { stopAt?.cancel(); player?.pause(); playing = false }

    private func create() {
        guard let f = file else { return }
        stop(); err = nil; busy = "Cutting the snippet…"
        Task {
            do {
                let out = FileManager.default.temporaryDirectory.appendingPathComponent("snip-" + Edits.newId() + ".m4a")
                guard let ex = AVAssetExportSession(asset: AVURLAsset(url: f), presetName: AVAssetExportPresetAppleM4A) else { throw API.Failure(message: "This song cannot be cut on this iPhone.", status: 400) }
                ex.timeRange = CMTimeRange(start: CMTime(seconds: a, preferredTimescale: 600), end: CMTime(seconds: b, preferredTimescale: 600))
                ex.outputURL = out; ex.outputFileType = .m4a
                await ex.export()
                guard ex.status == .completed else { throw ex.error ?? API.Failure(message: "The snippet could not be cut.", status: 500) }
                defer { try? FileManager.default.removeItem(at: out) }
                busy = "Uploading…"
                let key = "snip:" + Edits.newId(), name = track.title + " (snippet)"
                try await API.upload(key: key, file: out, type: "audio/mp4")
                busy = "Making the link…"
                var body: [String: Any] = ["kind": "track", "ref": key, "title": name, "artist": track.artist,
                                           "items": [["id": key, "key": key, "title": name, "dur": Int((b - a).rounded()), "ext": "m4a"]]]
                if let c = col?.cover { body["cover"] = "art:" + c }
                let j: [String: Any]
                do { j = try await API.json("/v1/shares", method: "POST", body: body) }
                catch let e as API.Failure where e.status == 409 { body["cover"] = NSNull(); j = try await API.json("/v1/shares", method: "POST", body: body) } // the cover is not in the cloud yet
                guard let u = (j["share"] as? [String: Any])?["url"] as? String else { throw API.Failure(message: "The link could not be made.", status: 500) }
                // Share snippet: the link is copied and Send opens at once (owner, Dec 8)
                UIPasteboard.general.string = u
                link = u; busy = "Link copied."
                sending = URL(string: u)
            } catch { busy = nil; err = error.localizedDescription }
        }
    }

    private func fmt(_ s: Double) -> String { let n = Int(s.rounded(.down)); return String(format: "%d:%02d", n / 60, n % 60) }
}
