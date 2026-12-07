import SceneKit
import UIKit

/// Dust puffs, impact rings, explosion flashes, embers and pavement chunks, from fixed pools of nodes.
final class FFFx {
    let root = SCNNode()
    private struct P { var n: SCNNode; var v = V3(0, 0, 0); var age: Float = 9; var life: Float = 1; var s0: Float = 1; var s1: Float = 1; var a: Float = 1; var g: Float = 0; var spin = V3(0, 0, 0); var drag: Float = 0 }
    private var puffs: [P] = [], rings: [P] = [], flashes: [P] = [], embers: [P] = [], debris: [P] = []
    private var ip = 0, ir = 0, iF = 0, ie = 0, id = 0

    init() {
        func pool(_ n: Int, _ make: () -> SCNNode) -> [P] { (0..<n).map { _ in let x = make(); x.isHidden = true; root.addChildNode(x); return P(n: x) } }
        let dust = SCNMaterial(); dust.diffuse.contents = UIColor(red: 0.82, green: 0.8, blue: 0.76, alpha: 1); dust.lightingModel = .lambert; dust.writesToDepthBuffer = false
        let dustG = SCNSphere(radius: 1); dustG.segmentCount = 10; dustG.materials = [dust]
        puffs = pool(90) { SCNNode(geometry: dustG) }
        let ringM = SCNMaterial(); ringM.diffuse.contents = UIColor(ffRGB: 0xd8dde4); ringM.lightingModel = .constant; ringM.blendMode = .add; ringM.writesToDepthBuffer = false; ringM.isDoubleSided = true
        let ringG = SCNTorus(ringRadius: 1, pipeRadius: 0.07); ringG.materials = [ringM]
        rings = pool(8) { let o = SCNNode(geometry: ringG); return o }
        let flashM = SCNMaterial(); flashM.diffuse.contents = UIColor(red: 1, green: 0.7, blue: 0.3, alpha: 1); flashM.lightingModel = .constant; flashM.blendMode = .add; flashM.writesToDepthBuffer = false
        let flashG = SCNSphere(radius: 1); flashG.materials = [flashM]
        flashes = pool(8) { SCNNode(geometry: flashG) }
        let emM = SCNMaterial(); emM.diffuse.contents = UIColor(ffRGB: 0xff6a1a); emM.lightingModel = .constant; emM.blendMode = .add; emM.writesToDepthBuffer = false
        let emG = SCNSphere(radius: 1); emG.segmentCount = 8; emG.materials = [emM]
        embers = pool(120) { SCNNode(geometry: emG) }
        let dbM = SCNMaterial(); dbM.diffuse.contents = UIColor(ffRGB: 0x4a4a4e); dbM.lightingModel = .lambert
        let dbG = SCNBox(width: 1, height: 1, length: 1, chamferRadius: 0); dbG.materials = [dbM]
        debris = pool(120) { SCNNode(geometry: dbG) }
    }

    func puff(_ p: V3, _ n: Int) {
        for _ in 0..<n {
            var q = puffs[ip]; ip = (ip + 1) % puffs.count
            q.n.simdPosition = p + V3(rnd(-1, 1), rnd(0, 0.6), rnd(-1, 1)); q.v = V3(rnd(-3, 3), rnd(1, 4), rnd(-3, 3)); q.age = 0; q.life = rnd(0.7, 1.3)
            q.s0 = rnd(0.5, 1.0); q.s1 = rnd(2.2, 3.6); q.a = 0.55; q.g = 0; q.drag = 2; q.n.isHidden = false
            puffs[(ip - 1 + puffs.count) % puffs.count] = q
        }
    }
    func ring(_ p: V3, _ camQ: Q4, _ size: Float) {
        if size < 2.3 { return }
        var q = rings[ir]; ir = (ir + 1) % rings.count
        q.n.simdPosition = p; q.n.simdOrientation = camQ * Q4(angle: fPI / 2, axis: AX_X); q.age = 0; q.life = 0.32; q.s0 = size * 0.8 * 0.7 * 0.35; q.s1 = size * 0.8 * 0.7 * 1.95; q.a = 0.5; q.n.isHidden = false
        rings[(ir - 1 + rings.count) % rings.count] = q
    }
    func flash(_ p: V3, _ size: Float) {
        var q = flashes[iF]; iF = (iF + 1) % flashes.count
        q.n.simdPosition = p; q.age = 0; q.life = 0.35; q.s0 = size * 0.4; q.s1 = size * 1.6; q.a = 0.9; q.n.isHidden = false
        flashes[(iF - 1 + flashes.count) % flashes.count] = q
    }
    func ember(_ p: V3, _ v: V3, _ life: Float, _ s0: Float, _ s1: Float, _ g: Float = 0) {
        var q = embers[ie]; ie = (ie + 1) % embers.count
        q.n.simdPosition = p; q.v = v; q.age = 0; q.life = life; q.s0 = s0 * 0.25; q.s1 = s1 * 0.25; q.a = 0.85; q.g = g; q.drag = 0.5; q.n.isHidden = false
        embers[(ie - 1 + embers.count) % embers.count] = q
    }
    func chunk(_ p: V3, _ v: V3, _ s: V3) {
        var q = debris[id]; id = (id + 1) % debris.count
        q.n.simdPosition = p; q.v = v; q.age = 0; q.life = rnd(1.6, 2.6); q.n.simdScale = s; q.s0 = 1; q.s1 = 1; q.a = 1; q.g = 30
        q.spin = V3(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)); q.n.isHidden = false
        debris[(id - 1 + debris.count) % debris.count] = q
    }

    func update(_ dt: Float, floor: @escaping (V3) -> Float) {
        func step(_ arr: inout [P], scale: Bool) {
            for i in 0..<arr.count where arr[i].age < arr[i].life {
                arr[i].age += dt
                let k: Float = min(1, arr[i].age / arr[i].life)
                if arr[i].age >= arr[i].life { arr[i].n.isHidden = true; continue }
                arr[i].v.y -= arr[i].g * dt
                arr[i].v *= max(0, 1 - arr[i].drag * dt)
                var p = arr[i].n.simdPosition + arr[i].v * dt
                if arr[i].g > 0 { let fy = floor(p) + 0.2; if p.y < fy { p.y = fy; arr[i].v = arr[i].v * 0.4; arr[i].v.y = abs(arr[i].v.y) * 0.3 } }
                arr[i].n.simdPosition = p
                if scale { let s = lerpf(arr[i].s0, arr[i].s1, 1 - (1 - k) * (1 - k)); arr[i].n.simdScale = V3(s, s, s) }
                else { arr[i].n.simdOrientation = arr[i].n.simdOrientation * Q4(angle: arr[i].spin.len * dt, axis: arr[i].spin.norm) }
                arr[i].n.opacity = CGFloat(arr[i].a * (1 - k) * (scale ? 1 : 1.0))
            }
        }
        step(&puffs, scale: true); step(&rings, scale: true); step(&flashes, scale: true); step(&embers, scale: true); step(&debris, scale: false)
    }

    func clear() {
        for i in 0..<puffs.count { puffs[i].age = 9; puffs[i].n.isHidden = true }
        for i in 0..<rings.count { rings[i].age = 9; rings[i].n.isHidden = true }
        for i in 0..<flashes.count { flashes[i].age = 9; flashes[i].n.isHidden = true }
        for i in 0..<embers.count { embers[i].age = 9; embers[i].n.isHidden = true }
        for i in 0..<debris.count { debris[i].age = 9; debris[i].n.isHidden = true }
    }
}
