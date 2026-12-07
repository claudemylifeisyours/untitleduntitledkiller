import SceneKit
import UIKit

/// Everyone who fights: Samson (the player) and every foe share these fields, as in the web version.
struct FFMove {
    var type: String
    var def: FFMoveDef
    var t: Float = 0
    var hitDone = false
    var x: Float = 0
    var id: Int
}

class FFFighter {
    let isPlayer: Bool
    var pos = V3(0, 0, 0), v = V3(0, 0, 0)
    var move: FFMove? = nil
    var stun: Float = 0, launched: Float = 0, iframes: Float = 0, spin: Float = 0
    var guardOn = false, guardT: Float = -9
    var rad: Float = 0, blocked: Float = 0, recoil: Float = 0, recoilTwist: Float = 0
    var comboIdx = 0, lastMoveEnd: Float = -9, queued = false, queuedH = false
    var gnd: Float = 0
    // the player's own
    var dash: Float = 0, dash0: Float = 0.26, dashDir = V3(0, 0, -1), pursuit = 0, followT: Float = 0, counter: Float = 0, heavyHeld = false, heavySide: Float = 1
    var grabCar: FFCar? = nil
    init(isPlayer: Bool) { self.isPlayer = isPlayer }
}

struct FFFoeType {
    let name: String, hp: Float, score: Int, grip: Float, pace: Float, vanish: Float, guardK: Float, dmg: Float, rad: Float, hold: Float
    var scale: Float = 1, heavy: Float = 0
}

final class FFFoe: FFFighter {
    let kind: String
    let T: FFFoeType
    var hp: Float, maxHp: Float
    let node = SCNNode()
    var body: FFHumanoid? = nil
    var dragon: FFDragon? = nil
    var t: Float = 0, yaw: Float = 0, pitch: Float = 0, hurtT: Float = 0, vuln: Float = 0
    var dead = false, held = false, active = false
    var guardHold: Float = 0, comboLeft = 0, next: Float = 2, charging: Float = 0, planVanish = false, readId = -1
    var holdDist: Float, punches = 0, grip0: Float = 4, grip: Float = 4, heldT: Float = 0, elbow: Float = 1.1
    var lift = false, liftA: Float = 0, hdS: Float = 0, pin = false
    var daze: Float = 0, splat: Float = 0, splatN = V3(0, 0, 0), thrown = false
    var homeTgt: FFFoe? = nil, homeT: Float = 0, pendStun: Float = 0
    weak var hitBy: FFFoe? = nil
    var hitByT: Float = -9, slamCd: Float = 0, lastHitT: Float = -9, corpseT: Float = 0
    var up: Float = 0, mz: Float = 0, mx: Float = 0, wph: Float = 0, hsp: Float = 0
    var hitSet = Set<String>(), floors = 0
    var fq = Q4(angle: 0, axis: AX_Y), ph: Float = 0, bt: Float = 0
    var holdPosed = false
    // corpse
    var cv = V3(0, 0, 0), cspin = V3(0, 0, 0), ct: Float = 0, cdown = false, crest = Q4(angle: 0, axis: AX_Y)

    init(kind: String, type: FFFoeType) {
        self.kind = kind; T = type; hp = type.hp; maxHp = type.hp; holdDist = type.hold
        super.init(isPlayer: false)
        rad = type.rad
        next = rnd(1.4, 2.6)
    }
}

final class FFCar {
    let node: SCNNode
    var axisZ = true, dir: Float = 1, speed: Float = 12, hidden = false
    var dmg: Float = 30, name = "CAR", lift: Float = 0
    init(node: SCNNode) { self.node = node }
}

struct FFThrown {
    let c: FFCar
    var v: V3, life: Float
    weak var tgt: FFFoe?
    var homing: Bool, spin: Float
}

/// The dragon: a sculpted body of ellipsoids and limbs, membrane wings and a six-segment tail (the web version builds its
/// body from a signed-distance field; this is the same shape from primitives).
final class FFDragon {
    let node = SCNNode()
    let wl = SCNNode(), wr = SCNNode()
    var tail: [SCNNode] = []
    static let mouth = V3(0, 1.0, -12.9)

    init() {
        let skin = SCNMaterial(); skin.diffuse.contents = UIColor(ffRGB: 0x2f8a58); skin.lightingModel = .blinn; skin.specular.contents = UIColor(white: 0.25, alpha: 1)
        let belly = SCNMaterial(); belly.diffuse.contents = UIColor(ffRGB: 0xd9a35a); belly.lightingModel = .lambert
        let dark = SCNMaterial(); dark.diffuse.contents = UIColor(ffRGB: 0x1d5e40); dark.lightingModel = .lambert
        let horn = SCNMaterial(); horn.diffuse.contents = UIColor(ffRGB: 0xe8dcc0); horn.lightingModel = .lambert
        func ell(_ c: V3, _ r: V3, _ m: SCNMaterial) {
            let s = SCNSphere(radius: 1); s.segmentCount = 20; s.materials = [m]
            let n = SCNNode(geometry: s); n.simdPosition = c; n.simdScale = r; n.castsShadow = true; node.addChildNode(n)
        }
        func limb(_ a: V3, _ b: V3, _ ra: Float, _ rb: Float, _ m: SCNMaterial, _ par: SCNNode? = nil) {
            let L = (b - a).len
            let g = SCNCone(topRadius: CGFloat(rb), bottomRadius: CGFloat(ra), height: CGFloat(L)); g.radialSegmentCount = 14; g.materials = [m]
            let n = SCNNode(geometry: g); n.simdPosition = (a + b) * 0.5
            n.simdOrientation = simd_quatf(from: AX_Y, to: (b - a).norm); n.castsShadow = true; (par ?? node).addChildNode(n)
        }
        ell(V3(0, 0, 0), V3(2.3, 2.05, 5.0), skin); ell(V3(0, -0.25, -3.1), V3(2.25, 2.2, 2.6), skin); ell(V3(0, 0.15, 3.5), V3(1.85, 1.75, 2.4), skin)
        ell(V3(0, -1.15, -0.2), V3(1.85, 1.15, 4.4), belly)
        limb(V3(0, 0.5, -4.8), V3(0, 1.6, -8.1), 1.45, 1.0, skin); limb(V3(0, 1.6, -8.1), V3(0, 1.75, -9.5), 1.0, 0.95, skin)
        ell(V3(0, 1.95, -10.3), V3(1.12, 0.98, 1.45), skin)
        limb(V3(0, 1.65, -10.9), V3(0, 1.25, -12.7), 0.78, 0.42, skin); limb(V3(0, 1.0, -10.2), V3(0, 0.72, -12.35), 0.66, 0.32, belly)
        for sx: Float in [1, -1] {
            ell(V3(sx * 0.58, 2.42, -10.65), V3(0.34, 0.24, 0.62), dark); ell(V3(sx * 0.78, 1.45, -10.35), V3(0.42, 0.46, 0.75), skin)
            limb(V3(sx * 0.6, 2.5, -10.0), V3(sx * 0.9, 3.4, -8.6), 0.22, 0.04, horn)
            limb(V3(sx * 1.45, -1.1, -3.0), V3(sx * 1.95, -2.7, -3.7), 0.68, 0.46, skin); limb(V3(sx * 1.95, -2.7, -3.7), V3(sx * 1.8, -3.55, -2.7), 0.46, 0.34, dark)
            limb(V3(sx * 1.35, -0.9, 3.3), V3(sx * 1.95, -2.55, 4.6), 0.85, 0.52, skin); limb(V3(sx * 1.95, -2.55, 4.6), V3(sx * 1.7, -3.45, 3.0), 0.52, 0.36, dark)
            ell(V3(sx * 1.75, 1.25, -2.0), V3(0.7, 0.75, 1.2), skin)
        }
        // wings: an arm, a hand of four long fingers, and a membrane between them
        for (side, w) in [(Float(-1), wl), (Float(1), wr)] {
            w.simdPosition = V3(side * 1.6, 1.3, -2.0); node.addChildNode(w)
            let R = V3(0, 0, -1.0), El = V3(5.6, 0.9, -0.7), Wr = V3(10.2, 0.6, 0.1), B = V3(0.6, -0.1, 3.7)
            let F = [V3(14.8, 0.2, 1.4), V3(12.8, -0.1, 4.0), V3(9.2, -0.2, 5.5), V3(5.2, -0.1, 5.3)]
            var tris: [V3] = []
            for i in 0..<3 { tris += [Wr, F[i], F[i + 1]] }
            tris += [El, Wr, F[3], El, F[3], B, R, El, B]
            let pts = tris.map { V3($0.x * side, $0.y, $0.z) - V3(0, 0, 0) }
            var verts: [Float] = []; for p in pts { verts += [p.x, p.y, p.z] }
            let src = SCNGeometrySource(data: verts.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: pts.count, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
            let nor = [Float](repeating: 0, count: pts.count * 3).enumerated().map { $0.offset % 3 == 1 ? Float(1) : Float(0) }
            let ns = SCNGeometrySource(data: nor.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .normal, vectorCount: pts.count, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
            let el = SCNGeometryElement(indices: (0..<UInt16(pts.count)).map { $0 }, primitiveType: .triangles)
            let g = SCNGeometry(sources: [src, ns], elements: [el])
            let mem = SCNMaterial(); mem.diffuse.contents = UIColor(ffRGB: 0x24684a); mem.isDoubleSided = true; mem.lightingModel = .lambert; g.materials = [mem]
            let wn = SCNNode(geometry: g); wn.castsShadow = true; w.addChildNode(wn)
            let bone = SCNMaterial(); bone.diffuse.contents = UIColor(ffRGB: 0x1d4a34)
            func sv(_ p: V3) -> V3 { V3(p.x * side, p.y, p.z) }
            limb(sv(R), sv(El), 0.28, 0.2, bone, w); limb(sv(El), sv(Wr), 0.22, 0.15, bone, w)
            for f in F { limb(sv(Wr), sv(f), 0.12, 0.05, bone, w) }
        }
        // tail: six tapering segments, each hinged on the last
        var par = node, z: Float = 5.6, r: Float = 1.2
        for _ in 0..<6 {
            let seg = SCNNode(); seg.simdPosition = par === node ? V3(0, 0.1, z) : V3(0, 0, 2.2)
            par.addChildNode(seg)
            let g = SCNCone(topRadius: CGFloat(r * 0.75), bottomRadius: CGFloat(r), height: 2.4); g.materials = [skin]
            let n = SCNNode(geometry: g); n.eulerAngles.x = .pi / 2; n.simdPosition = V3(0, 0, 1.1); n.castsShadow = true; seg.addChildNode(n)
            tail.append(seg); par = seg; r *= 0.75; z = 0
        }
    }
}
