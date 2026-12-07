import SceneKit
import GLTFKit2
import simd

/// Samson's model (a Tripo mesh on a Mixamo skeleton, loaded with GLTFKit2) driven the way the web version drives it:
/// a procedural rig computes every joint's turn, a few Mixamo clips blend over it, and each model bone is given the
/// same turn away from its own (arms-down) rest pose, all in the hero's space.

// MARK: moves (the web version's table, unchanged)
struct FFMoveDef {
    var dur: Float, wind: Float, hit: Float, reach: Float, dmg: Float
    var kb: Float = 0, kbUp: Float = 0, heavy = false, launcher = false, spike = false, unblockable = false
    var windPose: [String: V3] = [:], strikePose: [String: V3] = [:]
}

enum FFMoves {
    static func mirror(_ p: [String: V3]) -> [String: V3] {
        var o: [String: V3] = [:]
        for (k, v) in p {
            var nk = k
            if k.count == 3, ["sh", "el", "hp", "kn", "an"].contains(String(k.prefix(2))) { nk = String(k.prefix(2)) + (k.hasSuffix("R") ? "L" : "R") }
            o[nk] = V3(v.x, -v.y, -v.z)
        }
        return o
    }
    static let all: [String: FFMoveDef] = {
        var M: [String: FFMoveDef] = [:]
        M["jabR"] = FFMoveDef(dur: 0.3, wind: 0.28, hit: 0.46, reach: 3.0, dmg: 4, windPose: ["shR": V3(-0.25, 0, 0.25), "elR": V3(1.95, 0, 0), "chest": V3(0, -0.35, 0)], strikePose: ["shR": V3(1.62, 0, 0.03), "elR": V3(0.05, 0, 0), "chest": V3(0, 0.42, 0), "spine": V3(0.08, 0.15, 0)])
        M["hookR"] = FFMoveDef(dur: 0.36, wind: 0.3, hit: 0.5, reach: 3.1, dmg: 5, windPose: ["shR": V3(1.0, 0, 1.25), "elR": V3(1.2, 0, 0), "chest": V3(0, -0.55, 0)], strikePose: ["shR": V3(1.4, 0, -0.35), "elR": V3(0.95, 0, 0), "chest": V3(0, 0.6, 0), "spine": V3(0, 0.2, 0)])
        M["kickL"] = FFMoveDef(dur: 0.42, wind: 0.32, hit: 0.52, reach: 3.5, dmg: 6, windPose: ["hpL": V3(1.6, 0, 0), "knL": V3(-1.95, 0, 0), "spine": V3(0.12, 0, 0), "shL": V3(0.3, 0, -0.5), "shR": V3(0.6, 0, 0.5)], strikePose: ["hpL": V3(1.5, 0, 0), "knL": V3(-0.05, 0, 0), "anL": V3(0.4, 0, 0), "spine": V3(0.3, 0, 0), "shL": V3(0.3, 0, -0.7), "shR": V3(0.4, 0, 0.7)])
        let PIm: Float = fPI - 0.1
        M["hammer"] = FFMoveDef(dur: 0.56, wind: 0.42, hit: 0.6, reach: 3.3, dmg: 9, kb: 44, kbUp: -0.35, windPose: ["shR": V3(PIm, 0, -0.25), "shL": V3(PIm, 0, 0.25), "elR": V3(0.7, 0, 0), "elL": V3(0.7, 0, 0), "spine": V3(0.3, 0, 0), "chest": V3(0.25, 0, 0)], strikePose: ["shR": V3(0.95, 0, -0.12), "shL": V3(0.95, 0, 0.12), "elR": V3(0.1, 0, 0), "elL": V3(0.1, 0, 0), "spine": V3(-0.35, 0, 0), "chest": V3(-0.3, 0, 0)])
        M["smash"] = FFMoveDef(dur: 0.6, wind: 0.3, hit: 0.48, reach: 3.5, dmg: 13, kb: 62, kbUp: 0.15, windPose: ["shR": V3(-0.75, 0, 0.3), "elR": V3(2.1, 0, 0), "chest": V3(0, -0.75, 0), "spine": V3(0, -0.3, 0)], strikePose: ["shR": V3(1.62, 0, 0), "elR": V3(0, 0, 0), "chest": V3(0, 0.75, 0), "spine": V3(0.1, 0.3, 0)])
        M["rush"] = FFMoveDef(dur: 0.34, wind: 0.2, hit: 0.4, reach: 3.4, dmg: 7, kb: 34, kbUp: 0.25, windPose: ["shR": V3(-0.3, 0, 0.2), "elR": V3(1.9, 0, 0), "chest": V3(0, -0.4, 0)], strikePose: ["shR": V3(1.65, 0, 0), "elR": V3(0, 0, 0), "chest": V3(0, 0.5, 0)])
        M["wingL"] = FFMoveDef(dur: 0.95, wind: 0.5, hit: 0.62, reach: 7, dmg: 9, kb: 40, kbUp: 0.25)
        M["wingR"] = FFMoveDef(dur: 0.95, wind: 0.5, hit: 0.62, reach: 7, dmg: 9, kb: 40, kbUp: 0.25)
        M["tail"] = FFMoveDef(dur: 1.1, wind: 0.55, hit: 0.66, reach: 8, dmg: 11, kb: 52, kbUp: 0.4)
        M["bite"] = FFMoveDef(dur: 0.75, wind: 0.48, hit: 0.6, reach: 5.5, dmg: 8)
        let PI3: Float = fPI - 0.3
        M["throw"] = FFMoveDef(dur: 0.62, wind: 0.3, hit: 0.5, reach: 3.3, dmg: 10, kb: 52, kbUp: 0.3, unblockable: true, windPose: ["shR": V3(1.5, 0, 0.35), "shL": V3(1.5, 0, -0.35), "elR": V3(0.5, 0, 0), "elL": V3(0.5, 0, 0), "chest": V3(0, -0.5, 0)], strikePose: ["shR": V3(PI3, 0, 0.6), "shL": V3(PI3, 0, -0.2), "elR": V3(0.2, 0, 0), "elL": V3(0.2, 0, 0), "chest": V3(-0.3, 0.6, 0), "spine": V3(-0.2, 0.3, 0)])
        M["heavyR"] = FFMoveDef(dur: 0.5, wind: 0.46, hit: 0.52, reach: 3.9, dmg: 11, kb: 88, kbUp: 0.08, heavy: true,
            windPose: ["shR": V3(-0.95, 0, 0.4), "elR": V3(2.25, 0, 0), "shL": V3(1.1, 0, -0.3), "elL": V3(1.3, 0, 0), "chest": V3(0.12, -0.95, 0), "spine": V3(0.08, -0.4, 0), "hpL": V3(0.55, 0, 0), "knL": V3(-0.7, 0, 0), "hpR": V3(-0.2, 0, 0)],
            strikePose: ["shR": V3(1.66, 0, -0.08), "elR": V3(0, 0, 0), "shL": V3(-0.5, 0, -0.2), "elL": V3(1.6, 0, 0), "chest": V3(-0.05, 0.95, 0), "spine": V3(-0.18, 0.45, 0), "hpR": V3(-0.45, 0, 0), "knR": V3(-0.2, 0, 0), "hpL": V3(0.35, 0, 0), "knL": V3(-0.5, 0, 0)])
        M["launch"] = FFMoveDef(dur: 0.46, wind: 0.36, hit: 0.5, reach: 3.6, dmg: 9, kb: 22, kbUp: 1.05, heavy: true, launcher: true,
            windPose: ["shR": V3(-0.5, 0, 0.35), "elR": V3(2.0, 0, 0), "chest": V3(0.2, -0.5, 0), "spine": V3(0.25, -0.2, 0), "hpL": V3(0.6, 0, 0), "knL": V3(-1.0, 0, 0), "hpR": V3(0.3, 0, 0), "knR": V3(-0.8, 0, 0)],
            strikePose: ["shR": V3(2.75, 0, 0.1), "elR": V3(0.35, 0, 0), "shL": V3(-0.4, 0, -0.2), "chest": V3(-0.35, 0.4, 0), "spine": V3(-0.3, 0.2, 0), "neck": V3(-0.2, 0, 0), "hpR": V3(-0.1, 0, 0), "knR": V3(-0.05, 0, 0)])
        var sp = M["hammer"]!; sp.dur = 0.5; sp.wind = 0.36; sp.hit = 0.5; sp.reach = 3.8; sp.dmg = 12; sp.kb = 80; sp.kbUp = -1.4; sp.heavy = true; sp.spike = true
        M["spike"] = sp
        for (a, b) in [("jabR", "jabL"), ("hookR", "hookL"), ("kickL", "kickR"), ("heavyR", "heavyL")] {
            var m = M[a]!; m.windPose = mirror(m.windPose); m.strikePose = mirror(m.strikePose); M[b] = m
        }
        return M
    }()
    static let pCombo = ["jabR", "jabL", "hookR", "kickL", "hammer"]
}

// MARK: Mixamo clips
final class FFClip {
    let names: [String]
    private let parent: [Int], lq: [Q4], lt: [V3], order: [Int]
    private var restInv: [Q4] = []
    private struct Track { let node: Int; let rot: Bool; let times: [Float]; let vals: [Float]; var k: Int }
    private var tracks: [Track] = []
    private(set) var dur: Float = 0
    private(set) var impact: Float = 0
    private(set) var hipsDy: Float = 0
    private let hips: Int, restHipsY: Float
    private var L: [Q4], wq: [Q4], wp: [V3]
    private(set) var out: [Q4]

    static let aims: [(String, String, V3)] = [("RightArm", "RightForeArm", V3(-0.14, -1, 0)), ("RightForeArm", "RightHand", V3(-0.1, -1, 0)), ("LeftArm", "LeftForeArm", V3(0.14, -1, 0)), ("LeftForeArm", "LeftHand", V3(0.1, -1, 0)),
                                               ("RightUpLeg", "RightLeg", V3(-0.02, -1, 0)), ("RightLeg", "RightFoot", V3(0, -1, 0)), ("LeftUpLeg", "LeftLeg", V3(0.02, -1, 0)), ("LeftLeg", "LeftFoot", V3(0, -1, 0))]

    init?(url: URL) {
        guard let bin = try? Data(contentsOf: url), bin.count > 28 else { return nil }
        let bytes = [UInt8](bin)
        func u32(_ o: Int) -> Int { Int(bytes[o]) | Int(bytes[o + 1]) << 8 | Int(bytes[o + 2]) << 16 | Int(bytes[o + 3]) << 24 }
        let jl = u32(12)
        guard let G = (try? JSONSerialization.jsonObject(with: bin.subdata(in: 20..<(20 + jl)))) as? [String: Any],
              let nodes = G["nodes"] as? [[String: Any]], let accs = G["accessors"] as? [[String: Any]], let bvs = G["bufferViews"] as? [[String: Any]],
              let anims = G["animations"] as? [[String: Any]], let an = anims.first else { return nil }
        let b0 = 20 + jl + 8
        func acc(_ i: Int) -> [Float] {
            let a = accs[i], bv = bvs[a["bufferView"] as? Int ?? 0]
            let n = ["SCALAR": 1, "VEC3": 3, "VEC4": 4][a["type"] as? String ?? "SCALAR"] ?? 1
            let off = b0 + (bv["byteOffset"] as? Int ?? 0) + (a["byteOffset"] as? Int ?? 0), cnt = (a["count"] as? Int ?? 0) * n
            var r = [Float](repeating: 0, count: cnt)
            _ = r.withUnsafeMutableBytes { bin.copyBytes(to: $0, from: off..<(off + cnt * 4)) }
            return r
        }
        func f(_ any: Any?, _ d: [Float]) -> [Float] { (any as? [NSNumber])?.map { $0.floatValue } ?? d }
        names = nodes.map { $0["name"] as? String ?? "" }
        lq = nodes.map { let r = f($0["rotation"], [0, 0, 0, 1]); return simd_quatf(ix: r[0], iy: r[1], iz: r[2], r: r[3]) }
        lt = nodes.map { let t = f($0["translation"], [0, 0, 0]); return V3(t[0], t[1], t[2]) }
        var par = [Int](repeating: -1, count: nodes.count)
        for (i, n) in nodes.enumerated() { for c in (n["children"] as? [Int] ?? []) { par[c] = i } }
        parent = par
        var ord: [Int] = []
        func visit(_ i: Int) { ord.append(i); for c in (nodes[i]["children"] as? [Int] ?? []) { visit(c) } }
        for i in 0..<nodes.count where par[i] < 0 { visit(i) }
        order = ord
        L = lq; wq = lq; wp = lt; out = lq
        hips = names.firstIndex(of: "mixamorig:Hips") ?? 0
        restHipsY = lt[hips].y
        // aligned rest: the same arms-down, legs-straight rest the hero model is given
        var restL = lq
        world(restL)
        for (b, c, d) in FFClip.aims {
            guard let ib = names.firstIndex(of: "mixamorig:" + b), let ic = names.firstIndex(of: "mixamorig:" + c) else { continue }
            let dir = (wp[ic] - wp[ib]).norm, R = simd_quatf(from: dir, to: d.norm)
            let nw = R * wq[ib], p = parent[ib]
            restL[ib] = (p >= 0 ? wq[p].inverse : Q4(angle: 0, axis: AX_Y)) * nw
            world(restL)
        }
        restInv = wq.map { $0.inverse }
        let samplers = an["samplers"] as? [[String: Any]] ?? []
        for ch in (an["channels"] as? [[String: Any]] ?? []) {
            guard let tg = ch["target"] as? [String: Any], let node = tg["node"] as? Int, let path = tg["path"] as? String,
                  let si = ch["sampler"] as? Int, si < samplers.count, let inp = samplers[si]["input"] as? Int, let outp = samplers[si]["output"] as? Int else { continue }
            if path != "rotation" && !(path == "translation" && node == hips) { continue }
            let times = acc(inp)
            dur = max(dur, times.last ?? 0)
            tracks.append(Track(node: node, rot: path == "rotation", times: times, vals: acc(outp), k: 0))
        }
        // the moment of impact in landing clips: the lowest the hips get in the back two-thirds
        if let ht = tracks.first(where: { $0.node == hips && !$0.rot }) {
            var mn: Float = 1e9
            for k in 0..<ht.times.count where ht.times[k] > dur * 0.3 && ht.vals[k * 3 + 1] < mn { mn = ht.vals[k * 3 + 1]; impact = ht.times[k] }
        }
    }

    private func world(_ Lq: [Q4]) {
        for i in order {
            let p = parent[i]
            if p < 0 { wq[i] = Lq[i]; wp[i] = lt[i] } else { wq[i] = wq[p] * Lq[i]; wp[i] = wq[p].act(lt[i]) + wp[p] }
        }
    }

    /// Samples at time t (looped or clamped); fills out with each bone's turn from the aligned rest, in clip space.
    func sample(_ t0: Float, loop: Bool) {
        guard dur > 0 else { return }
        let t: Float = loop ? (t0.truncatingRemainder(dividingBy: dur) + dur).truncatingRemainder(dividingBy: dur) : clampf(t0, 0, dur)
        L = lq
        var hy = restHipsY
        for ti in 0..<tracks.count {
            let ts = tracks[ti].times
            guard ts.count > 0 else { continue }
            var k = tracks[ti].k
            if k >= ts.count - 1 || ts[k] > t { k = 0 }
            while k < ts.count - 2 && ts[k + 1] < t { k += 1 }
            tracks[ti].k = k
            let k1 = min(ts.count - 1, k + 1)
            let f: Float = k1 == k ? 0 : clampf((t - ts[k]) / (ts[k1] - ts[k]), 0, 1)
            let v = tracks[ti].vals
            if tracks[ti].rot {
                let qa = simd_quatf(ix: v[k * 4], iy: v[k * 4 + 1], iz: v[k * 4 + 2], r: v[k * 4 + 3])
                let qb = simd_quatf(ix: v[k1 * 4], iy: v[k1 * 4 + 1], iz: v[k1 * 4 + 2], r: v[k1 * 4 + 3])
                L[tracks[ti].node] = simd_slerp(qa, qb, f)
            } else {
                hy = v[k * 3 + 1] + (v[k1 * 3 + 1] - v[k * 3 + 1]) * f
            }
        }
        world(L)
        for i in 0..<names.count { out[i] = wq[i] * restInv[i] }
        hipsDy = hy - restHipsY
    }
}

/// A blend of clips: bone name -> turn, in hero space.
final class FFMix {
    var map: [String: Q4] = [:]
    var w: Float = 0, dy: Float = 0
    static let PI = Q4(angle: fPI, axis: AX_Y)
    func mix(_ list: [(FFClip?, Float, Float, Bool, Bool)]) {
        w = 0; dy = 0
        var tw: Float = 0
        for (c0, t, wt, loop, useDy) in list {
            guard let c = c0, wt > 0.001 else { continue }
            c.sample(t, loop: loop)
            let f: Float = wt / (tw + wt)
            for i in 0..<c.names.count where c.names[i].hasPrefix("mixamorig:") {
                let cq = FFMix.PI * c.out[i] * FFMix.PI.inverse
                if tw == 0 || map[c.names[i]] == nil { map[c.names[i]] = cq } else { map[c.names[i]] = simd_slerp(map[c.names[i]]!, cq, f) }
            }
            if useDy { dy += c.hipsDy * wt }
            tw += wt
        }
        w = min(1, tw); if tw > 1 { dy /= tw }
    }
}

/// What the procedural rig is asked to show this frame (the web version's pose options).
struct FFPose {
    var up: Float = 1, spd: Float = 0, boost: Float = 0, t: Float = 0
    var mz: Float = 0, mx: Float = 0, turn: Float = 0, pitchUp: Float = 0
    var hold: Int = 0, stance: Float = 0, guardOn = false, charge: Float = 0
    var move: String? = nil, moveP: Float = 0, launched = false
    var punch: Float = 0, side: Float = 1, dashK: Float = 0, dashS: Float = 0
    var hurt: Float = 0, look: (Float, Float)? = nil, back: Float = 0
    var recoil: Float = 0, recoilTwist: Float = 0, blocked: Float = 0
    var ground: Float = 0, walk: Float = 0, wph: Float = 0, run: Float = 0, sprint: Float = 0, superRun: Float = 0
    var land: Float = 0, air: Float = 0, hero: Float = 0, dead: Float = 0, victory: Float = 0
}

/// One humanoid: the Samson model with its own skeleton, posed by the rig.
final class FFHumanoid {
    let node = SCNNode()          // the body: the game places and turns it
    private let model = SCNNode()
    private struct Link { let key: String?; let name: String; let bone: SCNNode; let rest: Q4 }
    private var links: [Link] = []
    private var J: [String: V3] = [:], JV: [String: V3] = [:]
    private var wnS: Float = 12, zS: Float = 0.62
    private(set) var chestW = Q4(angle: 0, axis: AX_Y)
    private var spine2: SCNNode?
    let cape: SCNNode?
    private var hinges: [SCNNode] = []
    private var capeT: Float = 0
    static let keys = ["spine", "chest", "neck", "head", "shR", "elR", "shL", "elL", "hpR", "knR", "anR", "hpL", "knL", "anL"]

    private static var asset: GLTFAsset?
    static let folder = Bundle.main.url(forResource: "FirstFlight", withExtension: nil)

    /// Reads samson.glb once (call off the main thread first).
    static func preload() { if asset == nil, let u = folder?.appendingPathComponent("samson.glb") { asset = try? GLTFAsset(url: u, options: [:]) } }

    init(tint: UIColor?, capeColor: UIColor?) {
        FFHumanoid.preload()
        if let a = FFHumanoid.asset, let sc = GLTFSCNSceneSource(asset: a).defaultScene {
            for c in sc.rootNode.childNodes { model.addChildNode(c) }
        }
        // Tripo faces +z, 1 unit tall, feet at 0; the rig faces -z, about 1.9 m tall, feet 1.04 m below its centre
        model.eulerAngles.y = .pi; model.scale = SCNVector3(1.9, 1.9, 1.9); model.position.y = -1.04
        node.addChildNode(model)
        model.enumerateHierarchy { n, _ in
            n.castsShadow = true
            for m in n.geometry?.materials ?? [] {
                m.lightingModel = .blinn; m.specular.contents = UIColor(white: 0.18, alpha: 1); m.shininess = 0.25; m.isDoubleSided = true
                m.metalness.contents = nil; m.roughness.contents = nil
                if let tint { m.multiply.contents = tint }
            }
        }
        if let capeColor {
            // a cloth cape: a tapered strip of three panels that swings back with speed (the web version simulates cloth)
            let c = SCNNode()
            var prev = c
            for i in 0..<3 {
                let w0: CGFloat = 0.46 + CGFloat(i) * 0.1
                let p = SCNPlane(width: w0, height: 0.42)
                let m = SCNMaterial(); m.diffuse.contents = capeColor; m.isDoubleSided = true; m.lightingModel = .lambert; p.materials = [m]
                let hinge = SCNNode(); hinge.position.y = i == 0 ? 0 : -0.42
                let panel = SCNNode(geometry: p); panel.position.y = -0.21; panel.castsShadow = true
                hinge.addChildNode(panel); prev.addChildNode(hinge); prev = hinge
                hinges.append(hinge)
            }
            node.addChildNode(c); cape = c
        } else { cape = nil }
        setupLinks()
    }

    private func bone(_ n: String) -> SCNNode? { model.childNode(withName: "mixamorig:" + n, recursively: true) }
    private func relQ(_ o: SCNNode) -> Q4 { node.simdWorldOrientation.inverse * o.simdWorldOrientation }
    private func relP(_ o: SCNNode) -> V3 { node.simdConvertPosition(o.simdWorldPosition, from: nil) }
    private func setRel(_ o: SCNNode, _ q: Q4) { o.simdWorldOrientation = node.simdWorldOrientation * q }

    private func setupLinks() {
        guard bone("Hips") != nil else { return }
        // bring the T-pose arms down to the rig's rest (hanging a touch out from the body) and straighten the legs
        func aim(_ b: String, _ c: String, _ d: V3) {
            guard let nb = bone(b), let nc = bone(c) else { return }
            let dir = (relP(nc) - relP(nb)).norm
            setRel(nb, simd_quatf(from: dir, to: d.norm) * relQ(nb))
        }
        aim("RightArm", "RightForeArm", V3(0.14, -1, 0)); aim("RightForeArm", "RightHand", V3(0.1, -1, 0))
        aim("LeftArm", "LeftForeArm", V3(-0.14, -1, 0)); aim("LeftForeArm", "LeftHand", V3(-0.1, -1, 0))
        aim("RightUpLeg", "RightLeg", V3(0.02, -1, 0)); aim("RightLeg", "RightFoot", V3(0, -1, 0))
        aim("LeftUpLeg", "LeftLeg", V3(-0.02, -1, 0)); aim("LeftLeg", "LeftFoot", V3(0, -1, 0))
        let MAP: [(String?, String)] = [(nil, "Hips"), ("spine", "Spine"), ("spine", "Spine1"), ("chest", "Spine2"), ("chest", "LeftShoulder"), ("chest", "RightShoulder"), ("neck", "Neck"), ("head", "Head"),
                                        ("shR", "RightArm"), ("elR", "RightForeArm"), ("elR", "RightHand"), ("shL", "LeftArm"), ("elL", "LeftForeArm"), ("elL", "LeftHand"),
                                        ("hpR", "RightUpLeg"), ("knR", "RightLeg"), ("anR", "RightFoot"), ("hpL", "LeftUpLeg"), ("knL", "LeftLeg"), ("anL", "LeftFoot")]
        func depth(_ o: SCNNode) -> Int { var d = 0; var p = o.parent; while let q = p { d += 1; p = q.parent }; return d }
        links = MAP.compactMap { e in bone(e.1).map { Link(key: e.0, name: "mixamorig:" + e.1, bone: $0, rest: relQ($0)) } }.sorted { depth($0.bone) < depth($1.bone) }
        spine2 = bone("Spine2")
        for k in FFHumanoid.keys { J[k] = .zero; JV[k] = .zero }
    }

    /// Joint targets for a frame: a port of the web version's poseHumanoid, joint for joint.
    func pose(_ o: FFPose, dt: Float) {
        let up = o.up, fl: Float = 1 - up, b = o.boost, bob: Float = sin(o.t * 2.1), mz = o.mz, mx = o.mx
        var T: [String: V3] = [:]
        let hov: [String: V3] = [
            "spine": V3(0.04 - mz * 0.06, 0, -mx * 0.05), "chest": V3(0.02 + bob * 0.012, 0, 0), "neck": V3(0.04, 0, 0), "head": V3(0.02, 0, 0),
            "shR": V3(0.06 + mz * 0.12, 0, 0.17), "elR": V3(0.32, 0, 0), "shL": V3(0.04 + mz * 0.12, 0, -0.17), "elL": V3(0.36, 0, 0),
            "hpR": V3(0.14 - mz * 0.25 + bob * 0.03, 0, 0.04), "knR": V3(-0.38, 0, 0), "anR": V3(-0.55, 0, 0),
            "hpL": V3(-0.04 - mz * 0.2 - bob * 0.03, 0, -0.04), "knL": V3(-0.78, 0, 0), "anL": V3(-0.62, 0, 0)]
        let s13: Float = sin(o.t * 1.3), s17: Float = sin(o.t * 1.7), sk: Float = max(o.spd, b)
        let knRf: Float = lerpf(-0.42, -0.12, sk) + sin(o.t * 1.7 + 0.6) * 0.05
        let knLf: Float = lerpf(-0.62, -0.3, sk) - max(0, sin(o.t * 1.7 + 2.2)) * 0.06
        let fly: [String: V3] = [
            "spine": V3(0.02, 0, s13 * 0.03), "chest": V3(0.08 + sin(o.t * 2.6) * 0.012, 0, -s13 * 0.025), "neck": V3(0.42, 0, 0), "head": V3(0.42, 0, 0),
            "shR": V3(-0.32 - 0.12 * b, 0, 0.06 - 0.03 * b), "elR": V3(0.18, 0, 0), "shL": V3(-0.32 - 0.12 * b, 0, -0.06 + 0.03 * b), "elL": V3(0.18, 0, 0),
            "hpR": V3(-0.06 + s17 * 0.04, 0, 0.03), "knR": V3(knRf, 0, 0), "anR": V3(-0.9, 0, 0),
            "hpL": V3(0.02 - s17 * 0.04, 0, -0.03), "knL": V3(knLf, 0, 0), "anL": V3(-0.95, 0, 0)]
        for k in FFHumanoid.keys { T[k] = simd_mix(hov[k]!, fly[k]!, V3(repeating: fl)) }
        func add(_ k: String, _ i: Int, _ v: Float) { T[k]![i] += v }
        func set(_ k: String, _ v: V3) { T[k] = v }
        func blend(_ P: [String: V3], _ w: Float) { for (k, v) in P { T[k] = simd_mix(T[k]!, v, V3(repeating: w)) } }
        // fast-flight turns and pitch
        let tn = o.turn * fl, pu = o.pitchUp * fl
        add("chest", 2, 0.26 * tn); add("spine", 2, 0.16 * tn); add("neck", 1, 0.32 * tn); add("head", 2, 0.12 * tn)
        add("hpR", 2, 0.24 * tn); add("hpL", 2, 0.24 * tn)
        add("knL", 0, -0.35 * max(0, tn)); add("knR", 0, -0.35 * max(0, -tn))
        add("shR", 2, 0.22 * max(0, -tn)); add("shL", 2, -0.22 * max(0, tn))
        add("chest", 0, 0.22 * pu); add("spine", 0, 0.12 * pu); add("hpR", 0, 0.32 * max(0, pu)); add("hpL", 0, 0.32 * max(0, pu))
        let dive = max(0, -pu)
        add("shR", 0, 0.5 * dive); add("shL", 0, 0.5 * dive); add("elR", 0, -0.1 * dive); add("elL", 0, -0.1 * dive); add("neck", 0, 0.15 * dive)
        // both arms overhead to hold a car or a dragon (in flight that is straight ahead); 2 = gripping an enemy in front
        let w: Float = min(1, Float(o.hold))
        if w > 0 {
            let gq: Float = o.hold > 1 ? clampf((up - 0.3) / 0.4, 0, 1) : 0
            let hR = V3(lerpf(fPI - 0.12, 1.38, gq), 0, lerpf(0.28, 0.32, gq)), hL = V3(lerpf(fPI - 0.12, 1.38, gq), 0, lerpf(-0.28, -0.32, gq))
            T["shR"] = simd_mix(T["shR"]!, hR, V3(repeating: w)); T["shL"] = simd_mix(T["shL"]!, hL, V3(repeating: w))
            T["elR"] = simd_mix(T["elR"]!, V3(0.3, 0, 0), V3(repeating: w)); T["elL"] = simd_mix(T["elL"]!, V3(0.3, 0, 0), V3(repeating: w))
        }
        var fast = false
        let st = o.stance
        if st > 0 {
            let sw: Float = sin(o.t * 3) * 0.05
            blend(["shR": V3(1.0 + sw, 0, 0.35), "elR": V3(2.0, 0, 0), "shL": V3(1.15 + sw, 0, -0.3), "elL": V3(2.1, 0, 0), "hpR": V3(0.3, 0, 0.06), "knR": V3(-0.7, 0, 0), "hpL": V3(-0.12, 0, -0.06), "knL": V3(-0.35, 0, 0), "spine": V3(0.1, 0, 0), "head": V3(-0.05, 0, 0)], st)
        }
        if o.guardOn { set("shR", V3(1.35, 0, -0.55)); set("elR", V3(1.8, 0, 0)); set("shL", V3(1.35, 0, 0.55)); set("elL", V3(1.8, 0, 0)); add("head", 0, -0.2); add("spine", 0, 0.15); fast = true }
        if o.charge > 0, let W2 = FFMoves.all["smash"]?.windPose { blend(W2, min(1, o.charge * 3)); add("shR", 0, sin(o.t * 40) * 0.03 * o.charge) }
        if let mt = o.move, let M = FFMoves.all[mt] {
            let pm = o.moveP, hold: Float = min(0.94, M.hit + 0.16)
            let keys = Set(M.windPose.keys).union(M.strikePose.keys)
            for k in keys {
                let b0 = T[k]!, wp = M.windPose[k] ?? b0, s2 = M.strikePose[k] ?? wp
                if pm < M.wind { T[k] = simd_mix(b0, wp, V3(repeating: smooth3(pm / M.wind))) }
                else if pm < M.hit { T[k] = simd_mix(wp, s2, V3(repeating: smooth3((pm - M.wind) / (M.hit - M.wind)))) }
                else if pm < hold { T[k] = s2 } else { T[k] = simd_mix(s2, b0, V3(repeating: smooth3((pm - hold) / (1 - hold)))) }
            }
            // whole-body mechanics for every strike: sink into the wind-up, step and drive through on the hit
            let aW: Float = pm < M.wind ? smooth3(pm / M.wind) : pm < M.hit ? 1 - smooth3((pm - M.wind) / (M.hit - M.wind)) : 0
            let aS: Float = pm < M.wind ? 0 : pm < M.hit ? smooth3((pm - M.wind) / (M.hit - M.wind)) : pm < hold ? 1 : 1 - smooth3((pm - hold) / (1 - hold))
            let gB: Float = o.ground * up, hv: Float = M.heavy ? 1.5 : 1
            if !keys.contains("hpL") && !keys.contains("hpR") {
                add("hpR", 0, (0.22 * aW - 0.18 * aS) * hv * gB); add("knR", 0, -(0.4 * aW + 0.1 * aS) * hv * gB)
                add("hpL", 0, (0.25 * aW + 0.38 * aS) * hv * gB); add("knL", 0, -(0.45 * aW + 0.32 * aS) * hv * gB)
                add("hpR", 0, 0.25 * aW * (1 - gB)); add("knR", 0, -0.5 * aW * (1 - gB)); add("hpL", 0, 0.4 * aS * (1 - gB)); add("knL", 0, -0.35 * aS * (1 - gB))
            }
            add("spine", 0, 0.1 * aW * hv - 0.14 * aS * hv); add("head", 0, 0.08 * aS)
            fast = true
        }
        if o.launched { add("spine", 0, -0.4); add("chest", 0, -0.3); set("shR", V3(0.6, 0, 1.2)); set("shL", V3(0.6, 0, -1.2)); add("hpR", 0, 0.5); add("hpL", 0, 0.2); add("knR", 0, -0.8); add("knL", 0, -0.5) }
        if o.punch > 0 && o.punch < 1 {
            fast = true
            let p = o.punch, sd = o.side, sk = sd > 0 ? "shR" : "shL", ek = sd > 0 ? "elR" : "elL"
            let wind = (lerpf(-0.45, 2.0, fl), lerpf(1.9, 1.9, fl)), hit = (lerpf(fPI / 2 + 0.12, fPI, fl), lerpf(0.04, 0.02, fl))
            var sh: Float, el: Float, tw: Float
            if p < 0.3 { let s = smooth3(p / 0.3); sh = lerpf(T[sk]!.x, wind.0, s); el = lerpf(T[ek]!.x, wind.1, s); tw = 0.38 * s }
            else if p < 0.55 { let s = smooth3((p - 0.3) / 0.25); sh = lerpf(wind.0, hit.0, s); el = lerpf(wind.1, hit.1, s); tw = lerpf(0.38, -0.5, s) }
            else { let s = smooth3((p - 0.55) / 0.45); sh = lerpf(hit.0, T[sk]!.x, s); el = lerpf(hit.1, T[ek]!.x, s); tw = lerpf(-0.5, 0, s) }
            T[sk] = V3(sh, 0, sd * lerpf(0.05, 0.02, fl)); T[ek] = V3(el, 0, 0)
            let c = T["chest"]!; T["chest"] = V3(c.x, -sd * tw * lerpf(1, 0.4, fl), c.z - sd * tw * 0.3 * fl)
            T["spine"]!.y = -sd * tw * 0.4
        }
        if o.dashK > 0.01 && o.move == nil {
            blend(["shR": V3(-0.5, 0, 0.28), "elR": V3(0.9, 0, 0), "shL": V3(-0.5, 0, -0.28), "elL": V3(0.9, 0, 0), "hpR": V3(0.35, 0, 0.05), "knR": V3(-0.9, 0, 0), "hpL": V3(0.1, 0, -0.05), "knL": V3(-0.5, 0, 0), "neck": V3(0.15, 0, 0), "head": V3(0.1, 0, 0)], o.dashK * 0.85)
            add("chest", 1, 0.25 * o.dashS * o.dashK); fast = true
        }
        let hr = o.hurt
        if hr > 0 { add("chest", 0, -0.4 * hr); add("head", 0, -0.3 * hr); add("shR", 2, 0.4 * hr); add("shL", 2, -0.4 * hr) }
        if let lk = o.look {
            let ly: Float = lk.0 * (0.45 + 0.55 * up), lp = lk.1
            add("neck", 1, ly * 0.5); add("head", 1, ly * 0.45); add("chest", 1, ly * 0.12 * up); add("neck", 0, lp * 0.18); add("head", 0, lp * 0.5)
        }
        let bk = clampf(o.back, 0, 1) * up
        if bk > 0.01 {
            add("spine", 0, 0.22 * bk); add("chest", 0, 0.12 * bk); add("neck", 0, -0.12 * bk); add("head", 0, -0.2 * bk)
            add("hpR", 0, 0.55 * bk); add("hpL", 0, 0.3 * bk); add("knR", 0, -0.55 * bk); add("knL", 0, -0.8 * bk); add("anR", 0, 0.3 * bk); add("anL", 0, 0.3 * bk)
            add("shR", 2, 0.16 * bk); add("shL", 2, -0.16 * bk); add("shR", 0, 0.25 * bk); add("shL", 0, 0.25 * bk); add("elR", 0, 0.35 * bk); add("elL", 0, 0.35 * bk)
        }
        let rc = o.recoil
        if rc > 0 {
            add("spine", 0, 0.22 * rc); add("chest", 0, 0.34 * rc); add("head", 0, 0.5 * rc); add("neck", 1, 0.55 * rc * o.recoilTwist)
            add("shR", 2, 0.5 * rc); add("shL", 2, -0.5 * rc); add("elR", 0, 0.4 * rc); add("elL", 0, 0.4 * rc)
            add("hpR", 0, 0.35 * rc); add("hpL", 0, 0.2 * rc); add("knR", 0, -0.4 * rc); add("knL", 0, -0.3 * rc); fast = true
        }
        if o.blocked > 0 { add("shR", 0, -0.35 * o.blocked); add("shL", 0, -0.35 * o.blocked); add("chest", 0, 0.15 * o.blocked); fast = true }
        let gd = o.ground * up
        if gd > 0 { groundPose(&T, o, gd, mz) }
        let ai = clampf(o.air, 0, 1) * up
        if ai > 0 { blend(["hpR": V3(0.55, 0, 0.1), "knR": V3(-0.9, 0, 0), "hpL": V3(0.2, 0, -0.1), "knL": V3(-0.5, 0, 0), "shR": V3(0.5, 0, 0.75), "shL": V3(0.4, 0, -0.75), "elR": V3(0.4, 0, 0), "elL": V3(0.4, 0, 0), "spine": V3(0.08, 0, 0)], ai) }
        let hk = clampf(o.hero / 0.45, 0, 1) * gd
        if hk > 0 {   // superhero landing: right knee down, left foot planted forward, right fist on the ground, head up last
            let lift = clampf((1.25 - o.hero) / 0.6, 0, 1)
            blend(["spine": V3(-0.5, 0, 0), "chest": V3(-0.3, 0, 0), "neck": V3(0.1 + 0.25 * lift, 0, 0), "head": V3(-0.25 + 0.75 * lift, 0, 0),
                   "hpR": V3(-0.05, 0, 0.12), "knR": V3(-1.62, 0, 0), "anR": V3(0.55, 0, 0), "hpL": V3(1.55, 0, -0.08), "knL": V3(-1.62, 0, 0), "anL": V3(0.12, 0, 0),
                   "shR": V3(1.25, 0, 0.12), "elR": V3(0.15, 0, 0), "shL": V3(-0.45, 0, -0.55), "elL": V3(0.35, 0, 0)], hk)
        }
        if gd > 0.5 && o.walk < 0.1 && hk <= 0 {
            let sw: Float = sin(o.t * 0.7) * gd
            add("hpR", 2, 0.03 * sw); add("hpL", 2, 0.03 * sw); add("spine", 2, -0.025 * sw); add("chest", 2, 0.015 * sw); add("knR", 0, -0.06 * max(0, sw)); add("knL", 0, -0.06 * max(0, -sw))
        }
        if o.dead > 0 {
            for (k, v) in ["spine": V3(0.05, 0, 0.05), "chest": V3(0.1, 0, 0), "neck": V3(0.25, 0.3, 0), "head": V3(0.3, 0.4, 0), "shR": V3(0.3, 0, 1.2), "elR": V3(0.5, 0, 0), "shL": V3(0.6, 0, -1.0), "elL": V3(0.9, 0, 0),
                           "hpR": V3(0.15, 0, 0.12), "knR": V3(-0.2, 0, 0), "anR": V3(0.4, 0, 0), "hpL": V3(0.55, 0, -0.1), "knL": V3(-1.1, 0, 0), "anL": V3(0.3, 0, 0)] { T[k] = v }
        }
        let vk = min(1, o.victory)
        if vk > 0 { blend(["shR": V3(0.62, 0, -0.38), "elR": V3(1.95, 0, 0), "shL": V3(0.62, 0, 0.38), "elL": V3(1.95, 0, 0), "head": V3(0.12, 0, 0), "chest": V3(0.06, 0, 0), "spine": V3(0, 0, 0), "hpR": V3(0.05, 0, 0.04), "knR": V3(-0.2, 0, 0), "hpL": V3(-0.05, 0, -0.04), "knL": V3(-0.35, 0, 0)], vk) }
        let br: Float = sin(o.t * 1.7) * up
        add("chest", 0, 0.018 * br); add("shR", 2, 0.02 * br); add("shL", 2, -0.02 * br); add("neck", 0, -0.012 * br)
        // limbs further from the core lag behind it a little more (a damped spring per joint)
        wnS += ((fast ? 30 : 12) - wnS) * min(1, dt * (fast ? 20 : 5)); zS += ((fast ? 0.74 : 0.64) - zS) * min(1, dt * 8)
        let ns2 = max(1, Int(ceil(dt * wnS / 0.35))), hh: Float = dt / Float(ns2)
        for k in FFHumanoid.keys {
            var r = J[k] ?? .zero, v = JV[k] ?? .zero
            let lag: Float = (k.hasPrefix("el") || k.hasPrefix("kn") || k.hasPrefix("an")) ? 0.8 : 1
            let w0: Float = wnS * lag, tgt = T[k]!
            for _ in 0..<ns2 { v += (w0 * w0 * (tgt - r) - 2 * zS * w0 * v) * hh; r += v * hh }
            J[k] = r; JV[k] = v
        }
        capeT += dt
        capeSpd = o.spd; capeUp = up
    }
    private var capeSpd: Float = 0, capeUp: Float = 1

    private func groundPose(_ T: inout [String: V3], _ o: FFPose, _ gd: Float, _ mz: Float) {
        let wa = clampf(o.walk, 0, 1) * gd, ws: Float = sin(o.wph), wc: Float = cos(o.wph)
        var G: [String: V3] = ["spine": V3(0.02, 0, 0), "hpR": V3(0.02, 0, 0.07), "knR": V3(-0.04, 0, 0), "anR": V3(0.02, 0, 0), "hpL": V3(0.02, 0, -0.07), "knL": V3(-0.04, 0, 0), "anL": V3(0.02, 0, 0)]
        let sn: Float = clampf(o.stance, 0, 1) * (o.move != nil ? 0 : 1) * (1 - 0.6 * clampf(o.walk, 0, 1))
        let SG: [String: V3] = ["spine": V3(0.1, 0, 0), "hpR": V3(0.42, 0, 0.13), "knR": V3(-0.8, 0, 0), "anR": V3(0.32, 0, 0), "hpL": V3(-0.2, 0, -0.13), "knL": V3(-0.42, 0, 0), "anL": V3(0.22, 0, 0)]
        for (k, v) in SG { G[k] = simd_mix(G[k]!, v, V3(repeating: sn)) }
        let gl: Float = gd * (o.move != nil ? 0.25 : 1)
        for (k, v) in G {
            var tv = v; if k == "spine" { tv.x += mz * 0.08 }
            T[k] = simd_mix(T[k]!, tv, V3(repeating: k == "spine" ? gd : gl))
        }
        func add(_ k: String, _ i: Int, _ v: Float) { T[k]![i] += v }
        func lx(_ k: String, _ i: Int, _ v: Float, _ w: Float) { T[k]![i] = lerpf(T[k]![i], v, w) }
        let ru = clampf(o.run, 0, 1) * gd, am: Float = 1 + 0.75 * ru
        if wa > 0.01 {
            add("hpR", 0, 0.5 * am * ws * wa + 0.15 * ru); add("knR", 0, -(0.1 + (0.85 + 0.7 * ru) * max(0, wc)) * wa); add("anR", 0, 0.18 * am * max(0, -ws) * wa)
            add("hpL", 0, -(0.5 * am * ws * wa - 0.15 * ru)); add("knL", 0, -(0.1 + (0.85 + 0.7 * ru) * max(0, -wc)) * wa); add("anL", 0, 0.18 * am * max(0, ws) * wa)
            lx("shR", 0, -0.38 * am * ws + 0.15 * ru, wa); lx("shL", 0, 0.38 * am * ws + 0.15 * ru, wa); lx("shR", 2, 0.1, wa); lx("shL", 2, -0.1, wa)
            lx("elR", 0, 0.25 + 1.15 * ru + 0.2 * max(0, -ws), wa); lx("elL", 0, 0.25 + 1.15 * ru + 0.2 * max(0, ws), wa)
            add("spine", 1, 0.07 * am * ws * wa); add("chest", 1, -0.1 * am * ws * wa); add("spine", 0, -(0.03 + 0.2 * ru) * wa); add("head", 0, 0.12 * ru * wa)
            let sp = clampf(o.sprint, 0, 1) * wa, sup = clampf(o.superRun, 0, 1) * wa
            if sp > 0.01 {
                add("hpR", 0, 0.5 * ws * sp + 0.38 * sp); add("hpL", 0, -(0.5 * ws * sp - 0.38 * sp))
                add("knR", 0, -(0.55 * max(0, wc) + 0.9 * max(0, -ws)) * sp); add("knL", 0, -(0.55 * max(0, -wc) + 0.9 * max(0, ws)) * sp)
                add("anR", 0, 0.35 * max(0, -ws) * sp); add("anL", 0, 0.35 * max(0, ws) * sp)
                lx("shR", 0, -1.05 * ws + 0.4, sp); lx("shL", 0, 1.05 * ws + 0.4, sp); lx("shR", 2, 0.2, sp); lx("shL", 2, -0.2, sp)
                lx("elR", 0, 1.35 + 0.35 * max(0, ws), sp); lx("elL", 0, 1.35 + 0.35 * max(0, -ws), sp)
                add("spine", 0, -0.22 * sp); add("chest", 0, -0.08 * sp); add("neck", 0, 0.22 * sp); add("head", 0, 0.32 * sp); add("chest", 1, -0.16 * ws * sp); add("spine", 1, 0.08 * ws * sp)
            }
            if sup > 0.01 {
                add("spine", 0, -0.1 * sup); add("chest", 0, -0.06 * sup); add("neck", 0, 0.2 * sup); add("head", 0, 0.3 * sup)
                lx("shR", 0, -0.65 + 0.12 * ws, sup); lx("shR", 2, 0.24, sup); lx("elR", 0, 0.3, sup)
                lx("shL", 0, -0.65 - 0.12 * ws, sup); lx("shL", 2, -0.24, sup); lx("elL", 0, 0.3, sup)
                add("hpR", 0, 0.2 * ws * sup); add("hpL", 0, -0.2 * ws * sup)
            }
        }
        let ld = min(1, o.land) * gd
        if ld > 0 { add("hpR", 0, 0.9 * ld); add("knR", 0, -1.5 * ld); add("anR", 0, 0.6 * ld); add("hpL", 0, 0.7 * ld); add("knL", 0, -1.3 * ld); add("anL", 0, 0.55 * ld); add("spine", 0, -0.3 * ld); add("head", 0, 0.2 * ld); add("shR", 2, 0.5 * ld); add("shL", 2, -0.5 * ld) }
    }

    /// The rig joints' turns in the hero's space (each joint's turn composed down its chain from the body).
    private func worldTurns() -> [String: Q4] {
        func e(_ k: String) -> Q4 { qEuler(J[k] ?? .zero) }
        var W: [String: Q4] = [:]
        W["spine"] = e("spine"); W["chest"] = W["spine"]! * e("chest"); W["neck"] = W["chest"]! * e("neck"); W["head"] = W["neck"]! * e("head")
        W["shR"] = W["chest"]! * e("shR"); W["elR"] = W["shR"]! * e("elR"); W["shL"] = W["chest"]! * e("shL"); W["elL"] = W["shL"]! * e("elL")
        W["hpR"] = e("hpR"); W["knR"] = W["hpR"]! * e("knR"); W["anR"] = W["knR"]! * e("anR")
        W["hpL"] = e("hpL"); W["knL"] = W["hpL"]! * e("knL"); W["anL"] = W["knL"]! * e("anL")
        return W
    }

    /// Hands the pose (and any clip blend) to the model's bones.
    func retarget(_ mix: FFMix?) {
        let W = worldTurns(), mw = mix?.w ?? 0
        chestW = W["chest"]!
        for l in links {
            var dq = l.key.flatMap { W[$0] } ?? Q4(angle: 0, axis: AX_Y)
            if mw > 0.001, let cq = mix?.map[l.name] { dq = simd_slerp(dq, cq, mw) }
            setRel(l.bone, dq * l.rest)
        }
        if let cape, let s2 = spine2 {
            // pinned at the back of the collar, swept back by speed with a ripple
            var p = relP(s2); p.y += 0.28; p.z += 0.12
            cape.simdPosition = p
            let sw: Float = 0.25 + 1.15 * capeSpd * (1 - capeUp * 0.4)
            // the rig faces -z, so a turn about -x swings the hem back (+z)
            cape.simdOrientation = chestW * Q4(angle: -(sw * 0.5 + 0.05), axis: AX_X)
            for (i, h) in hinges.enumerated() {
                let fl: Float = sin(capeT * (5 + capeSpd * 10) + Float(i) * 0.9) * (0.06 + 0.12 * capeSpd)
                h.simdOrientation = Q4(angle: -((i == 0 ? 0 : sw * 0.3) + fl), axis: AX_X)
            }
        }
    }
}
