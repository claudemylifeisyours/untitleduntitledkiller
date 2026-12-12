import UIKit
import SceneKit
import AVFoundation

/// The Creator's Showcase video, as the desktop's (index.html: exportShowcase, showcasePose, SHOW_KEYS, showcaseDialog,
/// encodeMP4, showAudio). One calm take that ends where it began, so it loops: CD 18 s, vinyl 26 s.
///
/// CD: the front with the disc inside, a slow turn to the back (the view moves in and holds, so the tray card can be
/// read), round to the front, then the case opens and the disc comes out, turning a little; the disc goes back, the
/// case closes, and the front shows again.
/// Vinyl: the jacket front, a turn to the back (held close), round to the front, then the record slides out of the
/// jacket's open edge; the view moves onto it, it turns over to side B, and it goes back in. The phone's vinyl has no
/// inner sleeve (owner, Dec 8), so the desktop's sleeve steps are left out and the record comes straight out.
///
/// Drawn offscreen (SCNRenderer) frame by frame at 30 fps into an H.264 .mp4 in the temporary folder (HEVC if the
/// size is too big for H.264), on the desktop's studio backdrop with its soft floor and shadow. A song can be laid
/// under it, from a start point, with a short fade in and a fade out.
@MainActor enum CreatorShowcase {
    // MARK: the desktop's settings (SHOW_SIZES, SHOW_RES, SHOW_Q, the Length row)

    /// The picture's shape (desktop SHOW_SIZES).
    enum Ratio: String, CaseIterable, Identifiable, Sendable {
        case square = "1:1", fourThree = "4:3", tall = "9:16", wide = "16:9"
        var id: String { rawValue }
        var label: String { self == .square ? "Square" : rawValue }
        var k: Double {
            switch self {
            case .square: return 1
            case .fourThree: return 4.0 / 3
            case .tall: return 9.0 / 16
            case .wide: return 16.0 / 9
            }
        }
    }
    /// The short side of the picture, in pixels (desktop SHOW_RES): 4:3 at 4K is 2880 × 2160, 9:16 is 2160 × 3840.
    static let resolutions: [(px: Int, label: String)] = [(720, "720p"), (1080, "1080p"), (1440, "1440p"), (2160, "4K")]
    /// Desktop SHOW_Q. Small keeps the file under 18 MB; the others set bits per pixel.
    enum Quality: String, CaseIterable, Identifiable, Sendable {
        case small, standard, high, maximum
        /// The phone's only one (owner, Dec 12: "Medium", every video under 20 MB whatever its size, length and music)
        case medium
        var id: String { rawValue }
        var label: String {
            switch self {
            case .small: return "Small"
            case .standard: return "Standard"
            case .high: return "High"
            case .maximum: return "Maximum"
            case .medium: return "Medium"
            }
        }
        /// Shown under Small, as on the desktop.
        var note: String? { self == .small ? "under 18 MB" : self == .medium ? "under 20 MB" : nil }
        fileprivate var bitsPerPixel: Double? {
            switch self {
            case .small, .medium: return nil
            case .standard: return 0.07
            case .high: return 0.14
            case .maximum: return 0.25
            }
        }
    }
    /// Length: nil is one take (Default, 18 s or 26 s); 15 or 30 seconds pace the take faster or slower, or repeat
    /// it, so the video still ends where it began.
    static let lengths: [Double] = [15, 30]

    struct Options: Sendable {
        var ratio: Ratio = .wide
        var short: Int = 1080
        var length: Double? = nil
        var quality: Quality = .medium
        /// A song file on the phone (any format AVFoundation reads), and where its part starts, in seconds.
        var song: URL? = nil
        var songStart: Double = 0
        /// The light studio (white backdrop and floor) instead of the dark one, as the desktop follows the app's mode.
        var light = false
        init() {}
    }

    enum Failure: LocalizedError {
        case noGPU, writer(String)
        var errorDescription: String? {
            switch self {
            case .noGPU: return "This phone can't draw the video."
            case .writer(let s): return "The video could not be made (" + s + ")."
            }
        }
    }

    static let fps = 30
    /// One take, in seconds (desktop SHOW_T).
    static func take(vinyl: Bool) -> Double { vinyl ? 26 : 18 }
    /// The video's length.
    static func seconds(_ o: Options, vinyl: Bool) -> Double { o.length ?? take(vinyl: vinyl) }
    /// Pixel size (desktop showDims): even numbers, the short side as chosen.
    static func dims(_ r: Ratio, _ short: Int) -> (w: Int, h: Int) {
        let k = r.k, s = Double(short)
        let w = k >= 1 ? s * k : s, h = k >= 1 ? s : s / k
        return (Int((w / 2).rounded()) * 2, Int((h / 2).rounded()) * 2)
    }
    /// Bits per second (desktop showRate and vidRate).
    static func bitrate(_ q: Quality, _ w: Int, _ h: Int, seconds sec: Double, music: Bool = false) -> Int {
        if q == .medium {
            // 20 MB less a little for the .mp4's own boxes, less the music (AAC 192 kbps), spread over the length; never
            // more than the picture needs (Maximum's 0.25 bits per pixel)
            let budget = 20e6 * 0.92 * 8 / max(1, sec) - (music ? 192e3 : 0)
            return Int(max(4e5, min(budget, Double(w * h * fps) * 0.25)).rounded(.down))
        }
        guard let b = q.bitsPerPixel else { return Int(max(4e5, min(8e6, (18e6 * 0.85 * 8 / max(1, sec)).rounded(.down)))) }
        return Int(max(1e6, min(80e6, (Double(w * h * fps) * b).rounded())))
    }
    /// Whole takes paced to fill the length (desktop showPaced).
    static func paced(vinyl: Bool, seconds dur: Double) -> (takes: Int, pace: Double) {
        let T = take(vinyl: vinyl), n = max(1, Int((dur / T).rounded()))
        return (n, Double(n) * T / dur)
    }
    /// The line under the settings, as on the desktop: "1920 × 1080 · 18 s · about 13 MB (5.7 Mbps)".
    static func summary(_ o: Options, vinyl: Bool) -> String {
        let (w, h) = dims(o.ratio, o.short), sec = seconds(o, vinyl: vinyl), rate = bitrate(o.quality, w, h, seconds: sec, music: o.song != nil)
        let mb = (Double(rate) * sec / 8 + (o.song != nil ? 192e3 * sec / 8 : 0)) / 1e6
        return "\(w) × \(h) · \(Int(sec.rounded())) s · about \(mb < 1 ? 1 : Int(mb.rounded())) MB (" + String(format: "%.1f", Double(rate) / 1e6) + " Mbps)"
    }
    /// The pace note under Length (desktop: "One take of the animation." / "The take is repeated 2 times and sped up to fit 30 seconds.").
    static func paceNote(_ o: Options, vinyl: Bool) -> String {
        let sec = seconds(o, vinyl: vinyl), p = paced(vinyl: vinyl, seconds: sec)
        if p.takes == 1 && abs(p.pace - 1) < 0.01 { return "One take of the animation." }
        return (p.takes > 1 ? "The take is repeated \(p.takes) times" : "The take is") + (p.pace > 1.01 ? " and sped up " : " and slowed down ") + "to fit \(Int(sec.rounded())) seconds."
    }
    /// The file's name, as on the desktop: "<Project> - CD showcase 16x9 1080p.mp4".
    static func fileName(project: String, vinyl: Bool, _ o: Options) -> String {
        let (w, h) = dims(o.ratio, o.short)
        let safe = project.replacingOccurrences(of: "[\\\\/:*?\"<>|]", with: "-", options: .regularExpression)
        return "\(safe) - \(vinyl ? "Vinyl" : "CD") showcase \(o.ratio.rawValue.replacingOccurrences(of: ":", with: "x")) \(min(w, h))p.mp4"
    }

    // MARK: render

    /// Makes the video. `scene` is the Creator's own 3D (CreatorScene.jewel or .sleeve, as CaseView shows it); it is
    /// copied, never changed. `progress` runs on the main actor, 0 to 1. The file is in the temporary folder, named
    /// `name` (or "Showcase.mp4"), ready for a share sheet. Cancel the task to stop.
    static func render(scene: SCNScene, vinyl: Bool, name: String? = nil, options o: Options = Options(),
                       progress: @escaping (Double) -> Void) async throws -> URL {
        let url = try await renderOnce(scene: scene, vinyl: vinyl, name: name, options: o, scale: 1) { p in progress(o.quality == .medium ? p * 0.9 : p) }
        // Medium is a promise (under 20 MB): an encoder that ran over makes it again, smaller (as the desktop does)
        let bytes = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.doubleValue ?? 0
        guard o.quality == .medium, bytes > 20e6 else { progress(1); return url }
        let again = try await renderOnce(scene: scene, vinyl: vinyl, name: name, options: o, scale: 20e6 / bytes * 0.88) { p in progress(0.9 + p * 0.1) }
        progress(1)
        return again
    }

    private static func renderOnce(scene: SCNScene, vinyl: Bool, name: String?, options o: Options, scale: Double,
                                   progress: @escaping (Double) -> Void) async throws -> URL {
        let (W, H) = dims(o.ratio, o.short)
        let T = take(vinyl: vinyl), dur = seconds(o, vinyl: vinyl), pace = paced(vinyl: vinyl, seconds: dur).pace
        let N = Int((Double(fps) * dur).rounded())
        guard let device = MTLCreateSystemDefaultDevice() else { throw Failure.noGPU }
        let stage = Stage(scene, vinyl: vinyl, light: o.light)
        stage.fit = Float(max(1, (16.0 / 9) / (Double(W) / Double(H)))) // a narrower picture stands the camera further back
        let r = SCNRenderer(device: device, options: nil)
        r.scene = stage.scene; r.pointOfView = stage.camera; r.autoenablesDefaultLighting = false

        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("showcase", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let final = dir.appendingPathComponent(name ?? "Showcase.mp4")
        let silent = o.song == nil ? final : dir.appendingPathComponent("picture-" + UUID().uuidString + ".mp4")
        try? FileManager.default.removeItem(at: silent)

        let writer = try AVAssetWriter(outputURL: silent, fileType: .mp4)
        let rate = max(400_000, Int(Double(bitrate(o.quality, W, H, seconds: dur, music: o.song != nil)) * scale))
        var settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
            AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: rate, AVVideoMaxKeyFrameIntervalKey: fps * 2,
                                              AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel] as [String: Any],
        ]
        if !writer.canApply(outputSettings: settings, forMediaType: .video) {
            settings[AVVideoCodecKey] = AVVideoCodecType.hevc
            settings[AVVideoCompressionPropertiesKey] = [AVVideoAverageBitRateKey: rate, AVVideoMaxKeyFrameIntervalKey: fps * 2] as [String: Any]
        }
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        input.expectsMediaDataInRealTime = false
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
        ])
        writer.add(input)
        guard writer.startWriting() else { throw Failure.writer(writer.error?.localizedDescription ?? "start") }
        writer.startSession(atSourceTime: .zero)

        let size = CGSize(width: W, height: H), share: Double = o.song == nil ? 1 : 0.85
        do {
            for i in 0..<N {
                try Task.checkCancellation()
                stage.pose((Double(i) / Double(fps) * pace).truncatingRemainder(dividingBy: T))
                let img = r.snapshot(atTime: Double(i) / Double(fps), with: size, antialiasingMode: .multisampling4X)
                while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 2_000_000) }
                guard let pool = adaptor.pixelBufferPool, let pb = pixels(img, pool, W, H) else { throw Failure.writer("frame") }
                guard adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: CMTimeScale(fps))) else {
                    throw Failure.writer(writer.error?.localizedDescription ?? "frame")
                }
                if i % 6 == 0 { progress(Double(i) / Double(N) * share); await Task.yield() }
            }
        } catch {
            writer.cancelWriting(); try? FileManager.default.removeItem(at: silent); throw error
        }
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw Failure.writer(writer.error?.localizedDescription ?? "finish") }
        guard let song = o.song else { progress(1); return final }
        // the music: a second pass copies the picture as it is and adds the song's part (if it can't be read, the
        // video comes without music, as on the desktop)
        do {
            try await addMusic(video: silent, song: song, start: o.songStart, seconds: dur, to: final)
            try? FileManager.default.removeItem(at: silent)
        } catch {
            try? FileManager.default.removeItem(at: final)
            try FileManager.default.moveItem(at: silent, to: final)
        }
        progress(1)
        return final
    }

    /// The owner's two videos from one export (owner, Dec 12): a square one (1:1) and an Instagram story (9:16), in
    /// that order, with the same length, resolution, quality and music. `progress` runs 0 to 1 across both. The Shape
    /// choice is not used.
    static func renderBoth(scene: SCNScene, vinyl: Bool, project: String, options o: Options = Options(),
                           progress: @escaping (Double) -> Void) async throws -> [URL] {
        var out: [URL] = []
        for (i, r) in [Ratio.square, .tall].enumerated() {
            var oi = o; oi.ratio = r
            let u = try await render(scene: scene, vinyl: vinyl, name: fileName(project: project, vinyl: vinyl, oi), options: oi) { p in
                progress((Double(i) + p) / 2)
            }
            out.append(u)
        }
        return out
    }

    /// A frame into the writer's pixel buffer.
    private static func pixels(_ img: UIImage, _ pool: CVPixelBufferPool, _ W: Int, _ H: Int) -> CVPixelBuffer? {
        var out: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &out) == kCVReturnSuccess, let pb = out else { return nil }
        let cg: CGImage? = img.cgImage ?? {
            let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
            return UIGraphicsImageRenderer(size: CGSize(width: W, height: H), format: f).image { _ in img.draw(in: CGRect(x: 0, y: 0, width: W, height: H)) }.cgImage
        }()
        guard let cg else { return nil }
        CVPixelBufferLockBaseAddress(pb, [])
        defer { CVPixelBufferUnlockBaseAddress(pb, []) }
        guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: W, height: H, bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: W, height: H))
        return pb
    }

    // MARK: music (desktop showAudio: 48 kHz stereo, a 0.04 s fade in, a fade out of up to 0.8 s, AAC 192 kbps)

    private static func addMusic(video: URL, song: URL, start: Double, seconds dur: Double, to out: URL) async throws {
        let vAsset = AVURLAsset(url: video), sAsset = AVURLAsset(url: song)
        guard let vTrack = try await vAsset.loadTracks(withMediaType: .video).first,
              let aSrc = try await sAsset.loadTracks(withMediaType: .audio).first else { throw Failure.writer("song") }
        let songLen = try await sAsset.load(.duration).seconds
        let s0 = max(0, min(start, max(0, songLen - 0.1))), len = min(dur, songLen - s0)
        guard len > 0.1 else { throw Failure.writer("song") }
        let sec = { (s: Double) in CMTime(seconds: s, preferredTimescale: 48000) }
        let comp = AVMutableComposition()
        guard let ca = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { throw Failure.writer("song") }
        try ca.insertTimeRange(CMTimeRange(start: sec(s0), duration: sec(len)), of: aSrc, at: .zero)
        let p = AVMutableAudioMixInputParameters(track: ca)
        p.setVolumeRamp(fromStartVolume: 0, toEndVolume: 1, timeRange: CMTimeRange(start: .zero, duration: sec(0.04)))
        let fo = min(0.8, dur / 3)
        p.setVolumeRamp(fromStartVolume: 1, toEndVolume: 0, timeRange: CMTimeRange(start: sec(max(0.05, len - fo)), duration: sec(min(fo, len - 0.05))))
        let mix = AVMutableAudioMix(); mix.inputParameters = [p]

        let vr = try AVAssetReader(asset: vAsset)
        let vo = AVAssetReaderTrackOutput(track: vTrack, outputSettings: nil); vr.add(vo)
        let ar = try AVAssetReader(asset: comp)
        let ao = AVAssetReaderAudioMixOutput(audioTracks: [ca], audioSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
            AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
        ])
        ao.audioMix = mix; ar.add(ao)

        try? FileManager.default.removeItem(at: out)
        let w = try AVAssetWriter(outputURL: out, fileType: .mp4)
        let hint = try await vTrack.load(.formatDescriptions).first
        let vi = AVAssetWriterInput(mediaType: .video, outputSettings: nil, sourceFormatHint: hint)
        let ai = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192000,
        ])
        vi.expectsMediaDataInRealTime = false; ai.expectsMediaDataInRealTime = false
        w.add(vi); w.add(ai)
        guard vr.startReading(), ar.startReading(), w.startWriting() else { throw Failure.writer("music") }
        w.startSession(atSourceTime: .zero)
        // both at once: the .mp4 is interleaved, so one input waits for the other
        async let a: Void = pump(vo, into: vi, label: "showcase.video")
        async let b: Void = pump(ao, into: ai, label: "showcase.audio")
        _ = await (a, b)
        await w.finishWriting()
        guard w.status == .completed, vr.status != .failed, ar.status != .failed else { throw Failure.writer("music") }
    }

    nonisolated private static func pump(_ o: AVAssetReaderOutput, into i: AVAssetWriterInput, label: String) async {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            var done = false
            i.requestMediaDataWhenReady(on: DispatchQueue(label: label)) {
                guard !done else { return }
                while i.isReadyForMoreMediaData {
                    guard let s = o.copyNextSampleBuffer(), i.append(s) else {
                        done = true; i.markAsFinished(); c.resume(); return
                    }
                }
            }
        }
    }

    // MARK: the take (desktop SHOW_KEYS; [second, value], eased between with smootherstep, each value held until the next)

    typealias Keys = [(Double, Double)]
    static func key(_ K: Keys?, _ t: Double) -> Double {
        guard let K, let f = K.first else { return 0 }
        if t <= f.0 { return f.1 }
        for i in 1..<K.count {
            let (t1, v1) = K[i], (t0, v0) = K[i - 1]
            if t <= t1 { let x = (t - t0) / (t1 - t0); return v0 + (v1 - v0) * x * x * x * (x * (x * 6 - 15) + 10) }
        }
        return K[K.count - 1].1
    }
    /// Desktop SHOW_KEYS.cd, as is (distances in the desktop's units: the case is 14.2 across).
    static let cdKeys: [String: Keys] = [
        "turn": [(1, 0), (3.4, .pi), (5.8, .pi), (8.2, .pi * 2)],
        "dz": [(2.2, 0), (3.6, -12), (5.6, -12), (7.4, 0)],
        "lid": [(8.8, 0), (9.9, 1), (16.2, 1), (17.2, 0)],
        "out": [(9.7, 0), (11.2, 1), (15, 1), (16.4, 0)],
        "spin": [(10.4, 0), (15.2, -2)],
        "sway": [(9.6, 0), (12.4, 0.12), (15.2, -0.06), (17.6, 0)],
    ]
    /// Desktop SHOW_KEYS.vinyl without the inner sleeve (distances in the desktop's units: the jacket is 12.6 across).
    /// "out" is the record leaving the jacket (the desktop's sleeve timing); "fc" is what the view centres on:
    /// 0 the jacket, 1 the jacket and the record, 2 the record.
    static let vinylKeys: [String: Keys] = [
        "turn": [(1, 0), (3.4, .pi), (5.8, .pi), (8.2, .pi * 2)],
        "out": [(8.6, 0), (10.4, 1), (21.6, 1), (23.4, 0)],
        "fc": [(8.6, 0), (10.4, 1), (12.6, 1), (14.2, 2), (19.6, 2), (21.2, 1), (21.6, 1), (23.4, 0)],
        "dz": [(2.2, 0), (3.6, -8), (5.6, -8), (7.4, 0), (14.2, 0), (15.4, -8), (18.6, -8), (19.6, 0)],
        "flip": [(16, 0), (17.4, .pi)],
        "spin": [(14, 0), (19.6, -2.4)],
        "sway": [(14.2, 0), (15.8, 0.1), (18.6, -0.08), (20.4, 0)],
    ]

    /// The copied model in the studio, posed for any moment of the take.
    final class Stage {
        let scene = SCNScene()
        let camera = SCNNode()
        /// turns the model about the part in view
        let turn = SCNNode()
        let model: SCNNode
        let lid: SCNNode?, rec: SCNNode?
        let recHome: SCNVector3, recEuler: SCNVector3
        let shadow = SCNNode(), floor = SCNNode()
        let vinyl: Bool
        /// one of the desktop's units in this model's units (CD: 14.2 → 1.42; vinyl: 12.6 → 1)
        let u: Float
        /// the case or jacket's middle, in the model's own units
        let mid: SIMD3<Float>
        /// the jacket's half width and the record's radius (vinyl)
        let hw: Float, rad: Float
        var fit: Float = 1

        init(_ src: SCNScene, vinyl: Bool, light: Bool) {
            self.vinyl = vinyl
            let m = src.rootNode.clone(), recN = m.childNode(withName: "Record", recursively: true)
            model = m
            lid = m.childNode(withName: "Lid", recursively: true)
            rec = recN
            let home = recN?.position ?? SCNVector3Zero
            recHome = home; recEuler = recN?.eulerAngles ?? SCNVector3Zero
            func box(_ n: SCNNode) -> (SIMD3<Float>, SIMD3<Float>) {
                let (a, b) = n.boundingBox
                var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), hi = -lo
                for i in 0..<8 {
                    let p = m.simdConvertPosition(SIMD3<Float>(i & 1 == 0 ? a.x : b.x, i & 2 == 0 ? a.y : b.y, i & 4 == 0 ? a.z : b.z), from: n)
                    lo = simd_min(lo, p); hi = simd_max(hi, p)
                }
                return (lo, hi)
            }
            let ref = vinyl ? (m.childNode(withName: "Jacket", recursively: true) ?? m) : m
            if !vinyl, let r = recN { r.position = home } // the disc home before measuring
            let (lo, hi) = box(ref), centre = (lo + hi) / 2, half = (hi.x - lo.x) / 2
            mid = centre
            hw = half
            if let r = recN { let (a, b) = box(r); rad = max(b.x - a.x, b.y - a.y) / 2 } else { rad = half * 0.95 }
            u = vinyl ? (hi.x - lo.x) / 12.6 : (hi.x - lo.x) / 14.2
            if vinyl, let r = recN { r.position.x = centre.x } // in the jacket at the start

            turn.addChildNode(m); scene.rootNode.addChildNode(turn)
            let cam = SCNCamera(); cam.fieldOfView = 28; cam.zNear = 0.01; cam.zFar = 200
            camera.camera = cam; scene.rootNode.addChildNode(camera)

            // the desktop's studio: a soft radial backdrop, a floor that fades out, a soft shadow under the case
            scene.background.contents = Stage.radial(1024, centreY: 0.42, radius: 0.75,
                                                     stops: light ? [(0, 0xffffff, 1), (0.5, 0xe9ecf0, 1), (1, 0xc9cfd7, 1)]
                                                                  : [(0, 0x4a4a50, 1), (0.45, 0x232326, 1), (1, 0x0a0a0b, 1)])
            func flat(_ img: UIImage, _ w: Float, _ h: Float, _ y: Float, _ node: SCNNode, opacity: CGFloat = 1) {
                let g = SCNPlane(width: CGFloat(w * u), height: CGFloat(h * u)), mt = SCNMaterial()
                mt.diffuse.contents = img; mt.lightingModel = .constant; mt.writesToDepthBuffer = false; mt.blendMode = .alpha
                g.materials = [mt]; node.geometry = g; node.eulerAngles.x = -.pi / 2; node.position.y = y * u; node.opacity = opacity
                scene.rootNode.addChildNode(node)
            }
            flat(Stage.radial(512, centreY: 0.5, radius: 0.5, stops: light ? [(0, 0xffffff, 1), (0.55, 0xe2e6ec, 0.9), (1, 0xc8ced6, 0)]
                                                                         : [(0, 0x46464c, 1), (0.55, 0x242428, 0.9), (1, 0x0c0c0d, 0)]),
                 90, 90, -6.6, floor)
            flat(Stage.radial(256, centreY: 0.5, radius: 0.5, stops: [(0, 0, 0.75), (0.6, 0, 0.25), (1, 0, 0)]), 24, 9, -6.55, shadow,
                 opacity: light ? 0.55 : 1)
            floor.renderingOrder = -2; shadow.renderingOrder = -1
            // light as the app's own 3D (CaseView.stage), with the desktop studio's cool rim from behind on the left
            let amb = SCNNode(); amb.light = SCNLight(); amb.light!.type = .ambient; amb.light!.intensity = 190
            let key = SCNNode(); key.light = SCNLight(); key.light!.type = .directional; key.light!.intensity = 780; key.eulerAngles = SCNVector3(-0.5, -0.6, 0)
            let fill = SCNNode(); fill.light = SCNLight(); fill.light!.type = .directional; fill.light!.intensity = 240; fill.eulerAngles = SCNVector3(-0.2, 0.9, 0)
            let rim = SCNNode(); rim.light = SCNLight(); rim.light!.type = .directional; rim.light!.intensity = 300
            rim.light!.color = UIColor(red: 0.87, green: 0.91, blue: 1, alpha: 1); rim.eulerAngles = SCNVector3(-0.4, -2.3, 0)
            [amb, key, fill, rim].forEach { $0.light!.castsShadow = false; scene.rootNode.addChildNode($0) }
        }

        func pose(_ t: Double) {
            let K = vinyl ? CreatorShowcase.vinylKeys : CreatorShowcase.cdKeys
            func g(_ k: String) -> Float { Float(CreatorShowcase.key(K[k], t)) }
            let ry = g("turn") + g("sway")
            turn.eulerAngles = SCNVector3(0.05, ry, 0)
            var pan: Float = 0, back = g("dz"), focus: Float = 0
            if vinyl {
                let out = g("out"), xr = hw + rad + 0.5 * u, x = mid.x + out * xr
                if let r = rec {
                    r.position = SCNVector3(x, recHome.y, recHome.z)
                    r.eulerAngles = SCNVector3(recEuler.x, recEuler.y + g("flip"), recEuler.z + g("spin"))
                    r.isHidden = out < 0.02 // home, it is inside the jacket: hidden, so it never shows through its back
                }
                let fc = max(0, min(2, g("fc"))), F: [Float] = [0, (-hw + xr + rad) / 2, xr]
                let i = min(1, Int(fc)); focus = F[i] + (F[i + 1] - F[i]) * (fc - Float(i))
                let lo = -hw, hi = max(hw, out * xr + rad), m = (lo + hi) / 2
                shadow.scale.x = max(1, (hi - lo) / (13 * u)); shadow.position.x = (m - focus) * cos(ry)
            } else {
                let lidv = g("lid"), out = g("out")
                lid?.eulerAngles.y = -1.95 * lidv
                if let r = rec {
                    r.position = SCNVector3(recHome.x + out * 15 * u, recHome.y, recHome.z + (sin(out * .pi) * 2.6 + out * 0.4) * u)
                    r.eulerAngles = SCNVector3(recEuler.x, recEuler.y, recEuler.z + g("spin"))
                }
                pan = (out * 6.5 - lidv * 2.5) * u
                back += out * 16 + lidv * 8
                shadow.scale.x = 1 + 0.9 * out; shadow.position.x = out * 6 * u
            }
            // the part in view sits in the middle and turns about its own centre
            model.simdPosition = -(mid + SIMD3<Float>(focus, 0, 0))
            camera.position = SCNVector3(pan, 0, (44 + back) * u * fit)
        }

        /// A radial gradient picture (centre across the middle, centreY down from the top; radius in widths).
        static func radial(_ n: Int, centreY: CGFloat, radius: CGFloat, stops: [(CGFloat, Int, CGFloat)]) -> UIImage {
            let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = false
            let s = CGFloat(n)
            return UIGraphicsImageRenderer(size: CGSize(width: s, height: s), format: f).image { r in
                let colors = stops.map { UIColor(red: CGFloat(($0.1 >> 16) & 255) / 255, green: CGFloat(($0.1 >> 8) & 255) / 255,
                                                 blue: CGFloat($0.1 & 255) / 255, alpha: $0.2).cgColor } as CFArray
                let locs = stops.map { $0.0 }
                guard let g = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: locs) else { return }
                let c = CGPoint(x: s / 2, y: s * centreY)
                r.cgContext.drawRadialGradient(g, startCenter: c, startRadius: 0, endCenter: c, endRadius: s * radius, options: [.drawsAfterEndLocation])
            }
        }
    }
}
