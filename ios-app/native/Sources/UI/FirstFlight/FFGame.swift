import SceneKit
import UIKit
import GameController

/// What the HUD shows, handed to the main thread once a frame.
struct FFHud {
    var state = "ready"
    var score = 0, best = 0, hp: Float = 100, boost: Float = 100, hurt: Float = 0
    var foeName: String? = nil, foeHp: Float = 0
    var combo = 0, comboDmg = 0
    var popups: [(String, CGPoint, Bool)] = []      // text, screen point, big
    var lock: CGPoint? = nil, lockFar: String? = nil
    var duel = false, holding: String? = nil, carrying = false, flying = false, onFoot = true
    var stats: (Int, Int, Int, Int) = (0, 0, 0, 0)  // buildings, dragons, cars, rivals
    var haptic = 0                                  // 0 none, 1 light, 2 medium, 3 heavy
}

/// Player input, written by the touch controls and the game controller, read once per frame.
final class FFInput {
    enum Ev { case jump(double: Bool), hitDown, hitUp, dodge, grab, fly, lock, tap(CGPoint) }
    let lock = NSLock()
    var stick = SIMD2<Float>(0, 0)   // x right, y forward
    var sprint = false, boostArmed = false
    var look = SIMD2<Float>(0, 0)    // radians of turn to apply
    var guardHeld = false, hitHeld = false
    var events: [Ev] = []
    func push(_ e: Ev) { lock.lock(); events.append(e); lock.unlock() }
}

/// First Flight: the web version's game loop, ported to Swift and SceneKit.
final class FFGame: NSObject, SCNSceneRendererDelegate {
    let scene = SCNScene()
    let city = FFCity()
    let fx = FFFx()
    let camNode = SCNNode()
    let sun = SCNNode()
    let input = FFInput()
    var onHud: ((FFHud) -> Void)?
    private var rend: SCNSceneRenderer?   // the renderer, for projecting points to the screen

    // player
    let PF = FFFighter(isPlayer: true)
    var P: V3 { get { PF.pos } set { PF.pos = newValue } }
    var vel: V3 { get { PF.v } set { PF.v = newValue } }
    var hero: FFHumanoid!
    var prevP = V3(0, 0, 0)
    var state = "ready", time: Float = 0, bonus = 0, best = 0, dragonKills = 0, carHits = 0, rivalKills = 0, foeKOs = 0
    var hp: Float = 100, boost: Float = 100, boostF: Float = 0, boostOn = false, hitAmt: Float = 0, shake: Float = 0, hitStop: Float = 0
    var yaw: Float = 0, pitch: Float = 0, roll: Float = 0, speed: Float = 0
    var onFoot = true, footDown = true, flyMode = false, flying = false, backing = false, slamDive = false, landIntent = false
    var landT: Float = 0, heroT: Float = 0, leapT: Float = 0, launchT: Float = 0, jumpT: Float = 0, dodgeT: Float = 0, dodgeDir = V3(0, 0, -1)
    var groundAmt: Float = 1, airAmt: Float = 0, walkAmt: Float = 0, runAmt: Float = 0, sprintAmt: Float = 0, superAmt: Float = 0, superRamp: Float = 0, walkPh: Float = 0
    var uprightAmt: Float = 1, uprightVel: Float = 0, hmz: Float = 0, hmx: Float = 0, hturn: Float = 0, hpitch: Float = 0, bank: Float = 0, prevYaw: Float = 0, prevPitch: Float = 0
    var dashAmt: Float = 0, dashF: Float = 0, dashS: Float = 0, stLow: Float = 0, backAmt: Float = 0, victoryT: Float = 0
    var punchT: Float = 0, punchSide: Float = 1, actCd: Float = 0, throwPoseT: Float = 0
    var hitClipT: Float = 0, knockClipT: Float = 0, landClip: FFClip? = nil, landClipT: Float = 0, jogT: Float = 0
    var carry: FFCar? = nil, zipCar: FFCar? = nil, zipT: Float = 0
    // camera
    var camYaw: Float = 0, camPitch: Float = -0.05, camPivot = V3(0, 0, 0), camPivV = V3(0, 0, 0), camArmS: Float = 6.4, camHS: Float = 1.1, camSideS: Float = 0
    var camArm: Float = 1, camSnap = true, camSpdS: Float = 0, camUserT: Float = 0, lockSwingT: Float = 0, camHoldA: Float = 0, camHoldY: Float = 0, duelCamAmt: Float = 0, camKick: Float = 0, fov: Float = 62
    // fights
    var foes: [FFFoe] = [], corpses: [FFFoe] = []
    var rival: FFFoe? = nil, farLock: FFFoe? = nil, holdTgt: FFFoe? = nil, lastKO: FFFoe? = nil
    var lastKOT: Float = -9, duelOn = false, duelOff = false, manualLock = false
    var comboN = 0, comboDmg = 0, comboLast: Float = -9, chargeT: Float = 0, dashPressT: Float = -9
    var rivalT: Float = 25, squadT: Float = 30, squadN = 0, dragonT: Float = 3, grabN = 0
    var deathT: Float = 0, deathTilt: Float = 0, deathDown = false
    var moveIds = 0
    // queued input
    var jumpQ = false, jump2 = false, fQ = false, clickQ = false, qQ = false, throwQ = false, lmbDown = false, lmbPressT: Float = -9, lmbUpQ = false
    var shiftQ = false, slamQ = false, launchQ = false, rmbHeld = false, sprint = false, boostArmed = false
    var fb: Float = 0, lr: Float = 0
    // world
    var cars: [FFCar] = [], thrown: [FFThrown] = []
    let carRoot = SCNNode(), foeRoot = SCNNode()
    var sea: SCNNode!
    var clips: [String: FFClip] = [:]
    let heroMix = FFMix()
    private var hud = FFHud()
    private var lastTime: TimeInterval = 0

    static let carPaint: [UInt32] = [0xc8302f, 0x2b62c4, 0xe0b236, 0xe9e7e0, 0x2c8f5f, 0x6b6f78, 0x1e1f24, 0x8b1e2b]
    static let foeTypes: [String: FFFoeType] = [
        "rival": FFFoeType(name: "Rival", hp: 140, score: 1000, grip: 5, pace: 1, vanish: 1, guardK: 1, dmg: 1, rad: 0, hold: 1.3),
        "robot": FFFoeType(name: "Robot", hp: 70, score: 300, grip: 3.6, pace: 1.35, vanish: 0, guardK: 1.4, dmg: 1.25, rad: 0.15, hold: 1.4, scale: 1.1, heavy: 0.32),
        "alien": FFFoeType(name: "Alien raider", hp: 80, score: 350, grip: 4, pace: 0.8, vanish: 0.9, guardK: 0.7, dmg: 0.9, rad: 0, hold: 1.3, scale: 1.05, heavy: 0.12),
        "dragon": FFFoeType(name: "Dragon", hp: 160, score: 500, grip: 5, pace: 1, vanish: 0, guardK: 0, dmg: 1, rad: 4, hold: 9)]

    override init() {
        super.init()
        best = UserDefaults.standard.integer(forKey: "first-flight-best")
        FFHumanoid.preload()
        if let f = FFHumanoid.folder {
            for k in ["jog", "hitChest", "hitKnock", "jumpLand", "ninjaLand", "hook", "throw"] { clips[k] = FFClip(url: f.appendingPathComponent("clip-" + k + ".glb")) }
        }
        buildWorld()
        hero = FFHumanoid(tint: nil, capeColor: UIColor(ffRGB: 0xbd1f27))
        scene.rootNode.addChildNode(hero.node)
        resetWorld()
    }

    // MARK: world
    private func buildWorld() {
        let r = scene.rootNode
        r.addChildNode(city.root); r.addChildNode(fx.root); r.addChildNode(carRoot); r.addChildNode(foeRoot)
        // sky: a cube of gradients from deep blue overhead to the haze at the horizon
        let top = UIColor(ffRGB: 0x2559a6), mid = UIColor(ffRGB: 0x7eb0dc), fog = UIColor(ffRGB: 0xbccddb)
        func side() -> UIImage {
            UIGraphicsImageRenderer(size: CGSize(width: 8, height: 256)).image { c in
                let cs = CGColorSpaceCreateDeviceRGB()
                if let g = CGGradient(colorsSpace: cs, colors: [top.cgColor, mid.cgColor, fog.cgColor, fog.cgColor] as CFArray, locations: [0, 0.32, 0.5, 1]) {
                    c.cgContext.drawLinearGradient(g, start: .zero, end: CGPoint(x: 0, y: 256), options: [])
                }
            }
        }
        func solid(_ c: UIColor) -> UIImage { UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { x in c.setFill(); x.fill(CGRect(x: 0, y: 0, width: 8, height: 8)) } }
        let s = side()
        scene.background.contents = [s, s, solid(top), solid(fog), s, s]
        scene.fogColor = fog; scene.fogStartDistance = 120; scene.fogEndDistance = 1150; scene.fogDensityExponent = 1.4
        // light: a warm sun with shadows that follow Samson, and a cool sky fill
        let amb = SCNLight(); amb.type = .ambient; amb.color = UIColor(red: 0.78, green: 0.84, blue: 0.95, alpha: 1); amb.intensity = 520
        let an = SCNNode(); an.light = amb; r.addChildNode(an)
        let l = SCNLight(); l.type = .directional; l.color = UIColor(ffRGB: 0xffe6c4); l.intensity = 1150
        l.castsShadow = true; l.shadowMode = .forward; l.shadowMapSize = CGSize(width: 2048, height: 2048); l.orthographicScale = 60
        l.shadowSampleCount = 4; l.shadowRadius = 2; l.shadowColor = UIColor(white: 0, alpha: 0.45); l.zNear = 1; l.zFar = 900; l.automaticallyAdjustsShadowProjection = false
        sun.light = l
        sun.simdOrientation = simd_quatf(from: V3(0, 0, -1), to: -V3(-0.55, 0.52, -0.65).norm)
        r.addChildNode(sun)
        // the island: asphalt inside the coast, the sea around it
        var pts: [Float] = [0, 0, 0], idx: [UInt32] = []
        let N = 256
        for i in 0...N {
            let a: Float = Float(i) / Float(N) * 2 * fPI, rr = FFCity.coastR(a)
            pts += [cos(a) * rr, 0, sin(a) * rr]
            if i > 0 { idx += [0, UInt32(i + 1), UInt32(i)] }
        }
        let nv = pts.count / 3
        let nor = (0..<nv).flatMap { _ in [Float(0), Float(1), Float(0)] }
        let gsrc = SCNGeometrySource(data: pts.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .vertex, vectorCount: nv, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
        let gnor = SCNGeometrySource(data: nor.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .normal, vectorCount: nv, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12)
        let ground = SCNGeometry(sources: [gsrc, gnor], elements: [SCNGeometryElement(indices: idx, primitiveType: .triangles)])
        let gm = SCNMaterial(); gm.diffuse.contents = UIColor(ffRGB: 0x6a6c70); gm.lightingModel = .lambert; ground.materials = [gm]
        let gn = SCNNode(geometry: ground); gn.castsShadow = false; r.addChildNode(gn)
        let seaG = SCNPlane(width: 6000, height: 6000)
        let sm = SCNMaterial(); sm.diffuse.contents = UIColor(ffRGB: 0x2f6482); sm.lightingModel = .blinn; sm.specular.contents = UIColor(white: 0.5, alpha: 1); sm.shininess = 0.6; seaG.materials = [sm]
        sea = SCNNode(geometry: seaG); sea.eulerAngles.x = -.pi / 2; sea.position.y = -0.7; sea.castsShadow = false; r.addChildNode(sea)
        // camera
        let cam = SCNCamera(); cam.fieldOfView = 62; cam.zNear = 0.1; cam.zFar = 3200
        camNode.camera = cam; r.addChildNode(camNode)
        for _ in 0..<44 { addCar() }
    }

    private func makeCarNode() -> SCNNode {
        let n = SCNNode()
        let paint = SCNMaterial(); paint.diffuse.contents = UIColor(ffRGB: FFGame.carPaint.randomElement()!); paint.lightingModel = .blinn; paint.specular.contents = UIColor(white: 0.6, alpha: 1)
        let glass = SCNMaterial(); glass.diffuse.contents = UIColor(ffRGB: 0x1c2430); glass.lightingModel = .blinn; glass.specular.contents = UIColor(white: 0.8, alpha: 1)
        let tyre = SCNMaterial(); tyre.diffuse.contents = UIColor(ffRGB: 0x16171a)
        let body = SCNNode(geometry: { let b = SCNBox(width: 1.9, height: 0.75, length: 4.4, chamferRadius: 0.18); b.materials = [paint]; return b }()); body.position.y = 0.72
        let cab = SCNNode(geometry: { let b = SCNBox(width: 1.7, height: 0.6, length: 2.3, chamferRadius: 0.2); b.materials = [glass]; return b }()); cab.position = SCNVector3(0, 1.36, 0.2)
        n.addChildNode(body); n.addChildNode(cab)
        for (x, z) in [(Float(-0.9), Float(-1.4)), (0.9, -1.4), (-0.9, 1.4), (0.9, 1.4)] {
            let c = SCNCylinder(radius: 0.36, height: 0.28); c.materials = [tyre]
            let w = SCNNode(geometry: c); w.eulerAngles.z = .pi / 2; w.simdPosition = V3(x, 0.36, z); n.addChildNode(w)
        }
        n.enumerateHierarchy { c, _ in c.castsShadow = true }
        return n
    }
    private func addCar() { let c = FFCar(node: makeCarNode()); carRoot.addChildNode(c.node); placeCar(c); cars.append(c) }
    private func placeCar(_ c: FFCar) {
        for _ in 0..<12 {
            let axisZ = Bool.random(), dir: Float = Bool.random() ? 1 : -1
            let laneBase: Float = (axisZ ? P.x : P.z) / FFCity.CELL + rnd(-4, 4)
            let lane: Float = laneBase.rounded() * FFCity.CELL + dir * 1.8, along: Float = (axisZ ? P.z : P.x) + rnd(-300, 300)
            let x = axisZ ? lane : along, z = axisZ ? along : lane
            if !FFCity.onIsland(x, z, 40) { continue }
            c.axisZ = axisZ; c.dir = dir; c.speed = rnd(9, 17); c.hidden = false; c.node.isHidden = false
            c.node.simdPosition = V3(x, 0, z)
            c.node.simdOrientation = Q4(angle: axisZ ? (dir > 0 ? 0 : fPI) : (dir > 0 ? fPI / 2 : -fPI / 2), axis: AX_Y)
            return
        }
        c.hidden = true; c.node.isHidden = true; c.node.simdPosition = V3(P.x + 9999, -50, P.z)
    }

    func resetWorld() {
        city.reset(); fx.clear()
        for f in foes { f.node.removeFromParentNode() }; foes.removeAll()
        for c in corpses { c.node.removeFromParentNode() }; corpses.removeAll()
        for t in thrown { t.c.node.removeFromParentNode() }; thrown.removeAll()
        if let c = carry { c.node.removeFromParentNode(); carry = nil }
        while cars.count < 44 { addCar() }
        P = V3(0.5, 1.04, 34); vel = .zero; prevP = P
        var g = 0; while city.solidAt(P.x, P.y, P.z, 3) != nil && g < 40 { P.y += 6; g += 1 }
        for c in cars { placeCar(c) }
        city.update(P.x, P.z)
        camYaw = 0; camPitch = -0.05; camSnap = true; camPivot = .zero
    }

    // MARK: start, death, game over
    func start() {
        resetWorld()
        state = "playing"; boost = 100; bonus = 0; hitAmt = 0; shake = 0; hp = 100; dragonKills = 0; dragonT = 3
        rival = nil; farLock = nil; holdTgt = nil; rivalT = 25; rivalKills = 0; squadT = 30; squadN = 0; foeKOs = 0; throwPoseT = 0; victoryT = 0
        duelOn = false; duelOff = false; comboN = 0; chargeT = 0; hitStop = 0; carHits = 0; punchT = 0; actCd = 0
        PF.move = nil; PF.queued = false; PF.stun = 0; PF.launched = 0; PF.guardOn = false; PF.iframes = 0; PF.dash = 0; PF.pursuit = 0; PF.spin = 0
        onFoot = true; footDown = true; flyMode = false; groundAmt = 1; landIntent = false; deathT = 0; deathTilt = 0; deathDown = false
        clearQueues()
        pop("FIRST FLIGHT", nil, big: true)
    }
    private func clearQueues() { jumpQ = false; fQ = false; clickQ = false; qQ = false; throwQ = false; lmbUpQ = false; shiftQ = false; slamQ = false; launchQ = false; rmbHeld = false }
    private func startDeath() {
        state = "dying"; deathT = 0; deathTilt = 0; deathDown = false; duelOn = false
        if heldFoe() != nil { releaseRival(vel, 0) }; if carry != nil { dropCar() }
        vel *= 0.4; vel.y = max(vel.y, 6); flyMode = false; onFoot = false
        hitStop = 0.35; shake = max(shake, 0.6); hud.haptic = 3
    }
    private func gameOver() {
        state = "over"
        for f in foes { f.node.removeFromParentNode() }; foes.removeAll(); rival = nil
        if bonus > best { best = bonus; UserDefaults.standard.set(best, forKey: "first-flight-best") }
    }

    // MARK: helpers
    func heldFoe() -> FFFoe? { foes.first { $0.held } }
    func isOpen(_ r: FFFoe?) -> Bool { guard let r else { return false }; return !r.dead && !r.held && (r.stun > 0 || r.launched > 0 || r.vuln > 0) }
    func lockOK(_ t: FFFoe?) -> Bool { guard let t else { return false }; return !t.dead && !t.held && foes.contains { $0 === t } }
    func camFwd() -> V3 { dirFrom(camYaw, camPitch) }

    private var popQ: [(String, V3?, Bool)] = []
    func pop(_ s: String, _ at: V3?, big: Bool = false) { popQ.append((s, at, big)) }
    func haptic(_ k: Int) { hud.haptic = max(hud.haptic, k) }
    func ring(_ p: V3, _ size: Float) { fx.ring(p, camNode.simdWorldOrientation, size) }

    func hurt(_ amount: Float) {
        if onFoot && footDown && heldFoe() == nil {
            if amount >= 8 { knockClipT = clips["hitKnock"]?.dur ?? 0 } else if knockClipT <= 0 { hitClipT = clips["hitChest"]?.dur ?? 0 }
        }
        hp -= amount; hitAmt = max(hitAmt, 0.6); shake = max(shake, 0.12); haptic(amount >= 8 ? 3 : 2)
    }

    func viewScore(_ f: FFFoe, _ maxD: Float) -> Float {
        let cp = camNode.simdWorldPosition, d = f.pos - cp, L = max(0.001, d.len)
        if L - f.rad > maxD { return -1 }
        let c = simd_dot(d, camNode.simdWorldFront) / L
        return c < 0.82 ? -1 : c
    }
    func crosshairTarget(_ excl: FFFoe? = nil) -> FFFoe? {
        let cd = camNode.simdWorldFront, cp = camNode.simdWorldPosition
        var best: FFFoe? = nil, ba: Float = 1e9
        for f in foes where lockOK(f) && f !== excl {
            let d = f.pos - cp, L = max(0.001, d.len); if L > 4000 { continue }
            let ang = acos(clampf(simd_dot(d, cd) / L, -1, 1)), tol = max(0.25, atan((f.rad + 2.5) / L))
            if ang < tol && ang < ba { ba = ang; best = f }
        }
        return best
    }
    func viewTarget(_ maxD: Float) -> FFFoe? {
        var best: FFFoe? = nil, bs: Float = -1e9
        for f in foes where lockOK(f) {
            let v = viewScore(f, maxD); if v < 0 { continue }
            let sc = v * 3 - ((P - f.pos).len - f.rad) / maxD
            if sc > bs { bs = sc; best = f }
        }
        return best
    }
    func freeSpot(_ d0: Float, _ d1: Float, _ y0: Float, _ y1: Float, _ r: Float) -> V3 {
        for _ in 0..<30 {
            var q = P + dirFrom(camYaw + rnd(-1.2, 1.2), 0) * rnd(d0, d1); q.y = clampf(P.y + rnd(y0, y1), 30, 230)
            if city.solidAt(q.x, q.y, q.z, r) == nil { return q }
        }
        var q = P + dirFrom(camYaw, 0) * d1; q.y = 245; return q
    }

    // MARK: foes
    @discardableResult
    func makeFoe(_ kind: String, _ pos: V3) -> FFFoe {
        var T = FFGame.foeTypes[kind]!
        if kind == "rival" { T = FFFoeType(name: T.name, hp: 140 + 35 * Float(rivalKills), score: T.score, grip: clampf(5 - Float(rivalKills) * 0.4, 2.6, 5), pace: T.pace, vanish: T.vanish, guardK: T.guardK, dmg: T.dmg, rad: T.rad, hold: T.hold) }
        let r = FFFoe(kind: kind, type: T)
        if kind == "dragon" {
            let d = FFDragon(); r.dragon = d; r.node.addChildNode(d.node); r.ph = rnd(0, 6.28); r.bt = rnd(0, 3); r.next = 2.5
        } else {
            let tint: UIColor = kind == "rival" ? UIColor(red: 0.62, green: 0.72, blue: 1.0, alpha: 1) : kind == "robot" ? UIColor(red: 0.78, green: 0.8, blue: 0.84, alpha: 1) : UIColor(red: 0.55, green: 0.95, blue: 0.7, alpha: 1)
            let b = FFHumanoid(tint: tint, capeColor: kind == "rival" ? UIColor(ffRGB: 0x1d6578) : nil)
            b.node.simdScale = V3(repeating: T.scale)
            r.body = b; r.node.addChildNode(b.node)
        }
        r.pos = pos; r.node.simdPosition = pos; foeRoot.addChildNode(r.node); foes.append(r)
        return r
    }
    func spawnRival() { makeFoe("rival", freeSpot(110, 150, -10, 25, 6)); pop("RIVAL INCOMING", nil, big: true) }
    func spawnSquad() {
        let kind = squadN % 2 == 1 ? "alien" : "robot"; squadN += 1
        let c = freeSpot(120, 170, -5, 20, 8)
        for _ in 0..<2 { makeFoe(kind, c + V3(rnd(-9, 9), rnd(-3, 3), rnd(-9, 9))) }
        pop(kind == "robot" ? "ROBOTS INCOMING" : "ALIEN RAIDERS", nil, big: true)
    }
    func spawnDragon() { makeFoe("dragon", freeSpot(230, 300, 10, 70, 16)); pop("DRAGON", nil, big: true) }
    func removeFoe(_ r: FFFoe, keepBody: Bool = false) {
        if !keepBody { r.node.removeFromParentNode() }
        foes.removeAll { $0 === r }
        if rival === r { rival = nil }
    }
    func makeCorpse(_ r: FFFoe, _ v0: V3) {
        if corpses.count > 8 { corpses.removeFirst().node.removeFromParentNode() }
        let big = r.kind == "dragon", L = v0.len, cap: Float = big ? 60 : 90
        r.cv = L > cap ? v0 / L * cap : v0; r.ct = 0; r.cdown = false
        r.cspin = V3(rnd(-2.5, 2.5), rnd(-1.5, 1.5), rnd(-2.5, 2.5)) * (big ? 0.4 : 1)
        corpses.append(r)
    }
    func killFoe(_ r: FFFoe) {
        let keep = r.held && r.kind != "robot", wasHeld = r.held
        if wasHeld && !keep { r.held = false }
        r.dead = true; hitStop = max(hitStop, 0.12)
        if keep { r.corpseT = 5; r.recoil = 0; r.hurtT = 0 }
        else if r.kind == "robot" { boom(r.pos) }
        else { makeCorpse(r, wasHeld ? vel : r.v) }
        if r.kind == "dragon" { hp = min(100, hp + 25); dragonKills += 1 }
        else if r.kind == "rival" { hp = min(100, hp + 30); rivalKills += 1; rivalT = 35 }
        else { hp = min(100, hp + 8); foeKOs += 1 }
        bonus += r.T.score
        pop(r.T.name.uppercased() + " DOWN  +\(r.T.score)", r.pos); haptic(3)
        if !keep { removeFoe(r, keepBody: r.kind != "robot") }
        if !foes.contains(where: { !$0.dead && ($0.pos - P).len < 80 }) { victoryT = 2.2 }
    }
    func damageRival(_ r: FFFoe?, _ amt: Float, _ kb: V3?) {
        guard let r, !r.dead else { return }
        r.hp -= amt; r.hurtT = 1
        if !r.held { r.stun = max(r.stun, 0.45); r.charging = 0; if let kb { r.v = kb * (r.kind == "dragon" ? 22 : 45) } }
        if r.hp <= 0 { killFoe(r) }
    }
    func pickFoe() -> FFFoe? {
        if let h = heldFoe() { return h }
        if manualLock, let r = rival, !r.dead, foes.contains(where: { $0 === r }) { return r }
        manualLock = false
        if duelOn, let r = rival, !r.dead, foes.contains(where: { $0 === r }), (P - r.pos).len - r.rad < 220 { return r }
        if duelOn { setDuel(false) }
        var best: FFFoe? = nil, bd: Float = 1e9
        for f in foes where !f.dead { let d = (P - f.pos).len - f.rad; if d < bd { bd = d; best = f } }
        return best
    }

    // MARK: moves and hits
    func startMove(_ F: FFFighter, _ type: String, _ x: Float = 0) {
        guard let d = FFMoves.all[type] else { return }
        moveIds += 1; F.move = FFMove(type: type, def: d, x: x, id: moveIds); F.guardOn = false
    }
    func moveP(_ F: FFFighter) -> Float { guard let m = F.move else { return 0 }; return clampf(m.t / m.def.dur, 0, 1) }

    /// During the wind-up the attacker rushes in to striking distance, then the blow lands (or misses) at the hit point.
    func updateMove(_ F: FFFighter, _ D: FFFighter, _ dt: Float) {
        guard var m = F.move else { return }
        m.t += dt * (F.isPlayer ? (m.def.heavy ? 1.2 : 1.32) : 1); F.move = m
        let pr: Float = m.t / m.def.dur, A = F.pos, B = D.pos
        var dvA = B - A; let L = max(0.001, dvA.len); dvA /= L
        let rads = F.rad + D.rad, gy = F.isPlayer ? onFoot : F.gnd > 0.5, vy = F.v.y
        if pr < m.def.hit { F.v = dvA * clampf((L - 2.2 - rads) * 9, -12, 85) } else { F.v *= max(0, 1 - dt * 10) }
        if gy { F.v.y = vy }
        if !m.hitDone && pr >= m.def.hit {
            m.hitDone = true; F.move = m
            tryHit(F, D, m, L - rads)
            if F.isPlayer && m.def.launcher && D.launched > 0 {
                F.move = nil; F.lastMoveEnd = time; liftOff(0); vel = D.v; PF.followT = 0.5; PF.iframes = 0.25; PF.comboIdx = 0
                pop("LAUNCH", D.pos); return
            }
            if F.isPlayer && m.def.spike { F.move = nil; F.lastMoveEnd = time; slamDive = true; vel = V3(vel.x * 0.2, -70, vel.z * 0.2); return }
        }
        if let cm = F.move, cm.id == m.id, pr >= 1 { F.move = nil; F.lastMoveEnd = time }
    }
    func dealDamage(_ D: FFFighter, _ amt: Float) { if D.isPlayer { hurt(amt) } else { damageRival(D as? FFFoe, amt, nil) } }

    func tryHit(_ A: FFFighter, _ D: FFFighter, _ m: FFMove, _ L: Float) {
        let def = m.def, at = A.pos
        let Df = D as? FFFoe, Af = A as? FFFoe
        if L > def.reach || (D.launched > 0.3 && m.type != "rush") { return }
        let vanish = D.isPlayer ? (time - dashPressT < 0.2 && boost >= 20) : (Df?.planVanish ?? false)
        if !vanish && D.iframes > 0 { if D.isPlayer && def.dmg >= 8 { pop("DODGE", D.pos) }; return }
        if vanish && !def.unblockable {
            if D.isPlayer { boost -= 20 } else { Df?.planVanish = false }
            fx.puff(D.pos, 2); ring(D.pos, 2.4)
            let dvB = (D.pos - at).norm; D.pos = at - dvB * 2.6; D.pos.y += 0.4
            D.iframes = 0.3; A.stun = max(A.stun, 0.4); A.move = nil; if D.isPlayer { PF.dash = 0; PF.pursuit = 0 }
            pop("VANISH", D.pos); if D.isPlayer { haptic(1) }
            return
        }
        let dvB = (D.pos - at).norm
        if D.guardOn && !def.unblockable {
            if time - D.guardT < 0.2 {
                A.stun = 0.8; A.move = nil; ring(D.pos, 3.2); hitStop = max(hitStop, 0.072)
                pop("PERFECT GUARD", D.pos); if D.isPlayer { PF.counter = 0.9; haptic(2) }
            } else if def.kb > 0 && !D.isPlayer {
                D.guardOn = false; D.stun = 0.75; D.blocked = 1; D.v += dvB * 18; ring(D.pos, 2.4); hitStop = max(hitStop, 0.048)
                pop("GUARD BREAK", D.pos); haptic(2)
            } else { D.blocked = 1; dealDamage(D, def.dmg * 0.15); D.v += dvB * 8; hitStop = max(hitStop, 0.018); if D.isPlayer { haptic(1) } }
            return
        }
        let pinned = !D.isPlayer && (Df?.splat ?? 0) > 0
        let dmg: Float = def.dmg * (1 + m.x * 0.8) * (Af?.T.dmg ?? 1) * (pinned ? 1.3 : 1)
        dealDamage(D, dmg)
        D.move = nil; D.guardOn = false
        if def.kb > 0 {
            var k: Float = def.kb * (1 + m.x * 0.5)
            if pinned, let Df {   // the wall gives way: straight through it
                k *= 1.5; Df.splat = 0; Df.thrown = true; city.carveAt(D.pos.x + dvB.x * 1.6, D.pos.y + dvB.y * 1.6, D.pos.z + dvB.z * 1.6, 3.2)
                pop("THROUGH THE WALL", D.pos); bonus += 150
            }
            if def.spike { D.v = V3(dvB.x * 14, -k * 1.3, dvB.z * 14) } else { D.v = dvB * k; D.v.y += k * def.kbUp }
            D.launched = D.rad > 2 ? 0.6 : def.launcher ? 0.42 : def.heavy ? 1.5 : 0.9; D.stun = def.launcher ? 1.1 : 0.3; D.spin = 0
            ring(D.pos, def.heavy ? 3.4 : 2.6); hitStop = max(hitStop, def.heavy ? 0.1 : 0.06); shake = max(shake, def.heavy ? 0.65 : 0.5)
            haptic(3)
            if A.isPlayer { lastKO = Df; lastKOT = time; if def.heavy && !pinned { pop("HEAVY", D.pos) } }
        } else if pinned, let Df {
            D.recoil = 1; D.recoilTwist = rnd(-0.6, 0.6); D.v = .zero; D.stun = max(D.stun, 0.7); Df.splat = max(Df.splat, 0.7)
            fx.puff(D.pos + dvB * 0.9, 2); hitStop = max(hitStop, 0.045); shake = max(shake, 0.28); haptic(2)
        } else {
            D.recoil = 1; D.recoilTwist = m.type.hasPrefix("hook") ? (m.type.hasSuffix("R") ? 1 : -1) : rnd(-0.3, 0.3)
            D.v = dvB * 5; D.stun = 0.52; Df?.lastHitT = time
            hitStop = max(hitStop, 0.03); shake = max(shake, 0.18); haptic(2)
        }
        if def.kb > 0 { fx.puff(D.pos, 2) }
        if A.isPlayer { if time - comboLast > 1.4 { comboN = 0; comboDmg = 0 }; comboN += 1; comboDmg += Int(dmg.rounded()); comboLast = time; bonus += 10 * comboN }
        else { comboN = 0 }
    }

    func setDuel(_ on: Bool) {
        if on == duelOn { return }
        duelOn = on; if !on { manualLock = false }
        PF.move = nil; PF.queued = false; chargeT = 0; PF.dash = 0; PF.pursuit = 0
        if on { pop("DUEL", nil, big: true) }
    }
    func chaseTarget() -> FFFoe? {
        if lockOK(farLock) { return farLock }
        guard let r = lastKO, !r.dead, !r.held, time - lastKOT <= 3.2, foes.contains(where: { $0 === r }) else { return nil }
        let d = (P - r.pos).len - r.rad; return d > 5 && d < 450 ? r : nil
    }
    @discardableResult
    func startChase(_ r: FFFoe) -> Bool {
        if boost < 8 { return false }
        boost -= 8; rival = r; manualLock = true; duelOff = false; if !duelOn { setDuel(true) }
        PF.move = nil; PF.pursuit = 1; PF.dash = clampf((P - r.pos).len / 140 + 0.4, 1, 8); PF.iframes = 0.2; camKick = 1; farLock = nil
        PF.dashDir = (r.pos - P).norm; lastKO = nil; fx.puff(P, 2); return true
    }
    func settleSpin(_ sp: Float, _ dt: Float) -> Float { let tgt = (sp / (2 * fPI)).rounded() * 2 * fPI; return abs(sp - tgt) < 0.01 ? 0 : sp + (tgt - sp) * min(1, dt * 7) }
    func liftOff(_ vy: Float) { onFoot = false; footDown = false; flyMode = true; landT = 0; vel.y = max(vel.y, vy) }

    /// Dodge: in a fight it is the dash (and the vanish, timed right); after a knockback it zips you to them; otherwise a sidestep.
    func dodge() {
        if state != "playing" { return }
        PF.guardT = time
        if duelOn { shiftQ = true; dashPressT = time; return }
        if heldFoe() == nil && carry == nil, let c = chaseTarget(), startChase(c) { return }
        if boost < 8 { return }; boost -= 8
        let fwdH = V3(-sin(camYaw), 0, -cos(camYaw)), rgtH = V3(cos(camYaw), 0, -sin(camYaw))
        var d = fwdH * fb + rgtH * lr
        if simd_length_squared(d) < 0.04 { d = -fwdH }
        d = d.norm
        dodgeDir = d; dodgeT = 0.26; PF.dashDir = d; camKick = 0.6; fx.puff(P - V3(0, onFoot ? 0.8 : 0, 0), 2)
    }
    func setHoldTgt(_ t: FFFoe?) { holdTgt = t; guard let t else { return }; camUserT = 0; lockSwingT = 0.45; pop("THROW AT: " + t.T.name.uppercased(), t.pos) }
    func lockToggle() {
        if state != "playing" { return }
        if heldFoe() != nil || carry != nil {
            if lockOK(holdTgt) { holdTgt = nil; pop("TARGET OFF", nil); return }
            guard let t = crosshairTarget(heldFoe()) else { pop("NO TARGET NEAR THE CROSSHAIR", nil); return }
            setHoldTgt(t); return
        }
        if duelOn && !manualLock { manualLock = true; pop("LOCKED", nil); return }
        if duelOn || lockOK(farLock) { setDuel(false); duelOff = true; farLock = nil; pop("LOCK OFF", nil); return }
        lockOn(crosshairTarget())
    }
    func lockOn(_ t: FFFoe?) {
        guard let t else { pop("NO TARGET NEAR THE CROSSHAIR", nil); return }
        if heldFoe() != nil || carry != nil { setHoldTgt(t); return }
        camUserT = 0; lockSwingT = 0.45
        if (P - t.pos).len - t.rad < 30 { farLock = nil; rival = t; manualLock = true; duelOff = false; setDuel(true) }
        else { farLock = t; pop("LOCKED: " + t.T.name.uppercased() + "  \(Int((P - t.pos).len)) M", t.pos) }
    }
    func attackDash(_ L: Float) {
        guard let r = rival else { return }
        PF.move = nil; PF.pursuit = 1; PF.dash = clampf(L / 110 + 0.25, 0.4, 2); PF.dashDir = (r.pos - P).norm; PF.iframes = 0.12; PF.queued = false
        camKick = 0.6; fx.puff(P - V3(0, onFoot ? 0.8 : 0, 0), 1)
    }
    func startHeavy() { PF.move = nil; startMove(PF, PF.heavySide > 0 ? "heavyR" : "heavyL"); PF.heavySide = -PF.heavySide; PF.comboIdx = 0 }

    // MARK: grabbing, carrying and throwing
    func grabbableCar(_ maxD: Float) -> FFCar? {
        let fc = camNode.simdWorldFront; var best: FFCar? = nil, bs: Float = 1e9
        for c in cars where !c.hidden {
            let d4 = c.node.simdPosition - P, d = max(0.001, d4.len), fr = simd_dot(d4, fc) / d
            if d > maxD || (fr < 0.55 && d > 8) { continue }
            let sc = d * (1.8 - fr); if sc < bs { bs = sc; best = c }
        }
        return best
    }
    @discardableResult
    func grabCarNear(_ c: FFCar?) -> Bool {
        guard let best = c, let i = cars.firstIndex(where: { $0 === best }) else { return false }
        cars.remove(at: i); carry = best; best.dmg = 30; best.name = "CAR"; best.lift = 0; addCar()
        pop("CAR", best.node.simdPosition); haptic(2); return true
    }
    /// Tears a chunk out of the wall in front of you.
    func grabChunk() -> Bool {
        let f = dirFrom(yaw, 0)
        for d: Float in [3, 5, 7.5] {
            let x = P.x + f.x * d, z = P.z + f.z * d
            guard let b = city.solidAt(x, P.y, z, 2) else { continue }
            let cx = x + f.x * 1.5, cz = z + f.z * 1.5
            city.carveAt(cx, P.y, cz)
            let g = SCNBox(width: 4.2, height: 4.2, length: 4.2, chamferRadius: 0.1)
            let m = SCNMaterial(); let c = FFCity.color(b); m.diffuse.contents = UIColor(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1); m.lightingModel = .lambert; g.materials = [m]
            let n = SCNNode(geometry: g); n.castsShadow = true; n.simdPosition = V3(cx, P.y, cz); carRoot.addChildNode(n)
            let car = FFCar(node: n); car.dmg = 40; car.name = "CHUNK"; car.lift = 2.6; carry = car
            fx.puff(V3(cx, P.y, cz), 6); shake = max(shake, 0.35); haptic(3)
            pop("BUILDING CHUNK", n.simdPosition); return true
        }
        return false
    }
    func grabSomething() {
        if carry != nil { dropCar(); return }
        var fo: FFFoe? = nil, bd: Float = 1e9
        for r in foes where isOpen(r) { let d = (P - r.pos).len - r.rad; if d < 20 && d < bd { bd = d; fo = r } }
        if let fo { grabRival(fo); return }
        let c = grabbableCar(40)
        if let c, (c.node.simdPosition - P).len < 6 { grabCarNear(c); return }
        if grabChunk() { return }
        if let c { zipCar = c; zipT = 1; fx.puff(P, 1); return }
        pop("NOTHING TO GRAB", nil)
    }
    func dropCar() { guard let c = carry else { return }; thrown.append(FFThrown(c: c, v: vel, life: 6, tgt: nil, homing: false, spin: rnd(-3, 3))); carry = nil }
    func throwCar(_ at: FFFoe? = nil) {
        guard let c = carry else { return }
        let duelT: FFFoe? = duelOn && rival != nil && !(rival!.dead) && !(rival!.held) && viewScore(rival!, 200) > 0 ? rival : nil
        let tgt = at ?? (lockOK(holdTgt) ? holdTgt : nil) ?? duelT ?? viewTarget(150); holdTgt = nil
        let dir = tgt.map { ($0.pos - c.node.simdPosition).norm } ?? camFwd()
        thrown.append(FFThrown(c: c, v: dir * 190, life: 8, tgt: tgt, homing: true, spin: rnd(-6, 6)))
        carry = nil; shake = max(shake, 0.2); haptic(2)
    }
    func boom(_ p: V3) {
        fx.flash(p, 3); fx.puff(p, 5)
        for _ in 0..<8 { let a = rnd(0, 6.28), sp = rnd(10, 30); fx.ember(p, V3(cos(a) * sp, rnd(-8, 20), sin(a) * sp), rnd(0.3, 0.6), 1.5, 5) }
    }
    func grabRival(_ r0: FFFoe? = nil) {
        guard let r = r0 ?? rival, !r.dead else { return }
        if carry != nil { dropCar() }
        rival = r
        r.held = true; r.heldT = 0; r.grip0 = r.T.grip; r.grip = r.grip0 + r.daze * 0.35; r.elbow = 1.1; r.punches = 0; r.hitSet.removeAll(); r.floors = 0
        r.move = nil; r.launched = 0; r.charging = 0; r.comboLeft = 0; r.guardOn = false; r.planVanish = false; r.spin = 0; r.v = .zero
        PF.move = nil; PF.dash = 0; PF.pursuit = 0; PF.queued = false; chargeT = 0
        r.lift = r.kind != "dragon" && grabN % 2 == 1; grabN += 1
        ring(r.pos, 3); hitStop = max(hitStop, 0.048); pop("GRABBED", r.pos); shake = max(shake, 0.3); haptic(2)
    }
    func releaseRival(_ v: V3, _ launch: Float) {
        guard let r = heldFoe() else { return }
        r.held = false; r.lift = false; r.liftA = 0; r.hdS = 0; r.pin = false; r.holdPosed = false; r.v = v; r.iframes = 0.2; r.vuln = 0; r.punches = 0; r.hitSet.removeAll(); r.floors = 0
        if launch > 0 { r.launched = launch; r.stun = 0.3; r.spin = 0 } else { r.stun = 0.5 }
        if r.dead { r.corpseT = 0; makeCorpse(r, r.v); removeFoe(r, keepBody: true) }
    }
    func throwRival(_ power: Float = 1) {
        guard let r = heldFoe() else { return }
        let k = power, tg: FFFoe? = lockOK(holdTgt) ? holdTgt : nil, spd0: Float = (r.kind == "dragon" ? 170 : 230) * k
        var dir = camFwd()
        if let tg { let lead = (r.pos - tg.pos).len / spd0; dir = (tg.pos + tg.v * lead - r.pos).norm }
        releaseRival(dir * spd0 + (tg != nil ? V3(0, 0, 0) : vel) * 0.6, 2.6 + 0.6 * k)
        r.homeTgt = tg; r.homeT = tg != nil ? 1.6 : 0; holdTgt = nil
        r.thrown = true; r.lift = false
        punchT = 0.34; punchSide = 1; throwPoseT = 0.5
        if r.dead { pop("TOSSED", r.pos); return }
        lastKO = r; lastKOT = time; damageRival(r, 6 * k, nil); if r.dead { return }; r.stun = 0.3
        ring(r.pos, 2.6 * k); shake = max(shake, 0.45 * k); hitStop = max(hitStop, 0.048 * k); haptic(3)
        bonus += Int(100 * k); pop(k > 1 ? "SIX-HIT THROW  +\(Int(100 * k))" : "HURLED  +100", r.pos)
    }
    func punchHeld() {
        guard let r = heldFoe() else { return }
        if r.dead { throwRival(0.7); return }
        if r.lift {   // overhead: slam him down
            releaseRival(V3(0, -95, 0) + dirFrom(yaw, 0) * 18, 1.6); r.thrown = true; r.lift = false; damageRival(r, 10, nil)
            punchT = 0.34; actCd = 0.35; throwPoseT = 0.5; lastKO = r; lastKOT = time; shake = max(shake, 0.5); haptic(3)
            pop("SLAM", r.pos); return
        }
        r.punches += 1; punchT = 0.34; punchSide = -punchSide; actCd = 0.26
        if r.pin {   // pinned: each punch drives him into the wall, the sixth goes through it
            let f = dirFrom(yaw, pitch), q = r.pos
            if r.punches >= 6 { city.carveAt(q.x + f.x * 1.4, q.y + f.y * 1.4, q.z + f.z * 1.4, 3.4); throwRival(1.5); bonus += 150; pop("THROUGH THE WALL", q); return }
            damageRival(r, 10, nil); if r.dead { return }
            r.recoil = 1; r.recoilTwist = punchSide; r.hurtT = 1; r.heldT = max(0, r.heldT - 0.6); r.daze = min(12, r.daze + 1)
            fx.puff(q + f * 0.8, 3); shake = max(shake, 0.35); hitStop = max(hitStop, 0.05); bonus += 30; haptic(2)
            pop("WALL PUNCH \(r.punches) / 6", q); return
        }
        if r.punches >= 6 { throwRival(1.3); return }
        damageRival(r, 7, nil); if r.dead { return }
        r.recoil = 1; r.recoilTwist = punchSide; r.hurtT = 1; r.heldT = max(0, r.heldT - 0.4)
        shake = max(shake, 0.25); hitStop = max(hitStop, 0.036); bonus += 20; haptic(2)
        pop("PUNCH \(r.punches) / 6", r.pos)
    }
    func rivalBreaksFree() {
        guard let r = heldFoe() else { return }
        let d = (r.pos - P).norm
        releaseRival(d * 30, 0); r.stun = 0; r.iframes = 0.6; r.next = 0.5
        vel -= d * 35; PF.stun = 0.45; hurt(6)
        ring(r.pos, 3.5); shake = max(shake, 0.4); pop("BROKE FREE", r.pos)
    }
    func holdFoe(_ r: FFFoe, _ dt: Float) {
        r.heldT += dt; r.hurtT = max(0, r.hurtT - dt * 2.5); r.recoil = max(0, r.recoil - dt * 5)
        if r.dead {
            r.corpseT -= dt
            if r.corpseT <= 0 {
                if onFoot || P.y - city.floorAt(P.x, P.y, P.z) < 3 { releaseRival(dirFrom(yaw, 0) * 4 + V3(0, -2, 0), 0); pop("DROPPED", P) } else { throwRival(0.45) }
                return
            }
        }
        let f = dirFrom(yaw, pitch)
        r.liftA += ((r.lift ? 1 : 0) - r.liftA) * min(1, dt * 7)
        // a wall right in front: press him flat against it
        let hd0 = r.holdDist; var hd = hd0; r.pin = false
        if !r.lift && r.kind != "dragon" {
            var d: Float = 0.9
            while d <= hd0 + 1.2 { if city.solidAt(P.x + f.x * d, P.y + f.y * d, P.z + f.z * d, 0.35) != nil { hd = max(0.9, d - 0.55); r.pin = true; break }; d += 0.3 }
        }
        if r.hdS == 0 { r.hdS = r.holdDist }
        r.hdS += (hd - r.hdS) * min(1, dt * 12)
        let hq = hero.node.simdOrientation
        r.pos = P + f * (r.hdS * (1 - r.liftA))
        if r.liftA > 0.01 { r.pos += hq.act(V3(0, 1.1, 0.02)) * r.liftA }
        r.v = vel
        if !r.dead { r.elbow -= dt }
        if r.elbow <= 0 && !r.dead { r.elbow = rnd(0.8, 1.3) * (1 + r.daze * 0.12); hurt(3 * r.T.dmg); shake = max(shake, 0.15) }
        if r.heldT > r.grip && !r.dead { rivalBreaksFree(); return }
        r.node.simdPosition = r.pos
        if let d = r.dragon {
            r.node.simdOrientation = Q4(angle: yaw + fPI, axis: AX_Y) * Q4(angle: -pitch, axis: AX_X)
            r.fq = r.node.simdOrientation
            if !r.holdPosed { dragonPose(r, d, dt); r.holdPosed = true }
            return
        }
        var q = hq * Q4(angle: fPI, axis: AX_Y)
        if r.liftA > 0.01 { let lq = hq * Q4(angle: -fPI / 2, axis: AX_Z) * Q4(angle: fPI / 2, axis: AX_Y); q = simd_slerp(q, lq, r.liftA) }
        if r.pin && r.liftA < 0.5 { q = q * Q4(angle: 0.28 + r.recoil * 0.25, axis: AX_X) }
        r.node.simdOrientation = q
        r.yaw = yaw + fPI; r.pitch = 0; r.mz = 0; r.mx = 0
        var o = FFPose(); o.up = 1; o.hurt = 1; o.recoil = r.recoil; o.recoilTwist = r.recoilTwist; o.dead = r.dead ? 1 : 0
        r.body?.pose(o, dt: dt); r.body?.retarget(nil)
    }

    // MARK: input
    private func readInput(_ dt: Float) {
        input.lock.lock()
        let ev = input.events; input.events.removeAll()
        var st = input.stick, lk = input.look; input.look = .zero
        var spr = input.sprint, ba = input.boostArmed, gd = input.guardHeld, hh = input.hitHeld
        input.lock.unlock()
        // a game controller, when one is connected
        if let pad = GCController.current?.extendedGamepad {
            let ls = SIMD2<Float>(pad.leftThumbstick.xAxis.value, pad.leftThumbstick.yAxis.value)
            if simd_length(ls) > 0.12 { st = ls }
            let rs = SIMD2<Float>(pad.rightThumbstick.xAxis.value, pad.rightThumbstick.yAxis.value)
            if simd_length(rs) > 0.1 { lk += SIMD2<Float>(rs.x, rs.y) * 2.6 * dt; camUserT = 1; lockSwingT = 0 }
            spr = spr || pad.leftTrigger.isPressed || pad.leftThumbstickButton?.isPressed == true
            ba = ba || pad.rightTrigger.isPressed
            gd = gd || pad.buttonB.isPressed && padB > 0.18
            hh = hh || pad.buttonX.isPressed
            if FFGame.edge(pad.buttonA.isPressed, &padA) { handleJump() }
            if FFGame.edge(pad.buttonX.isPressed, &padX) { handle(.hitDown) }
            if !pad.buttonX.isPressed && padXWas { handle(.hitUp) }; padXWas = pad.buttonX.isPressed
            if FFGame.edge(pad.buttonB.isPressed, &padBDown) { handle(.dodge) }
            padB = pad.buttonB.isPressed ? padB + dt : 0
            if FFGame.edge(pad.buttonY.isPressed, &padY) { handle(.grab) }
            if FFGame.edge(pad.leftShoulder.isPressed, &padLB) { handle(.fly) }
            if FFGame.edge(pad.rightShoulder.isPressed, &padRB) { handle(.lock) }
        }
        fb = clampf(st.y, -1, 1); lr = clampf(st.x, -1, 1)
        sprint = spr || simd_length(st) > 0.92; boostArmed = ba && sprint
        rmbHeld = gd; lmbDown = hh
        if lk.x != 0 || lk.y != 0 {
            camYaw -= lk.x; camPitch = clampf(camPitch + lk.y, -1.35, 1.35)
            if abs(lk.x) + abs(lk.y) > 0.004 { camUserT = 1; lockSwingT = 0 }
        }
        for e in ev { handle(e) }
    }
    private var padA = false, padX = false, padXWas = false, padBDown = false, padB: Float = 0, padY = false, padLB = false, padRB = false, lastJumpT: Float = -9
    private static func edge(_ on: Bool, _ was: inout Bool) -> Bool { let e = on && !was; was = on; return e }
    func handleJump() { let d = time - lastJumpT < 0.32; lastJumpT = d ? -9 : time; handle(.jump(double: d)) }

    private func handle(_ e: FFInput.Ev) {
        guard state == "playing" else { return }
        switch e {
        case .jump(let dbl):
            if !onFoot && flyMode || (duelOn && !onFoot) {
                if dbl { slamQ = true; landIntent = false } else { landIntent = true }   // in the air: Jump comes down to land; twice slams down
            } else { jump2 = dbl; jumpQ = true }
        case .hitDown: clickQ = true; lmbPressT = time; chargeT = 0
        case .hitUp: lmbUpQ = true
        case .dodge: dodge()
        case .grab:
            if heldFoe() != nil || carry != nil { throwQ = true } else { qQ = true }
        case .fly: fQ = true; landIntent = false
        case .lock: lockToggle()
        case .tap(let pt):
            // tapping an enemy locks on to them
            guard let v = rend else { return }
            var best: FFFoe? = nil, bd: CGFloat = 70
            for f in foes where lockOK(f) {
                let s = v.projectPoint(SCNVector3(f.pos.x, f.pos.y, f.pos.z)); if s.z > 1 || s.z < 0 { continue }
                let d = hypot(CGFloat(s.x) - pt.x, CGFloat(s.y) - pt.y) - CGFloat(f.rad * 6); if d < bd { bd = d; best = f }
            }
            if let best { lockOn(best) }
        }
    }

    // MARK: frame
    func renderer(_ renderer: SCNSceneRenderer, updateAtTime t: TimeInterval) {
        rend = renderer
        let raw: Float = lastTime == 0 ? 1 / 60 : Float(t - lastTime); lastTime = t
        let dt = min(0.05, max(0.0001, raw))
        let sdt = hitStop > 0 ? dt * 0.3 : dt; hitStop = max(0, hitStop - dt)
        readInput(dt)
        update(sdt)
        publishHud()
    }

    private func publishHud() {
        hud.state = state; hud.score = bonus; hud.best = best; hud.hp = hp; hud.boost = boost
        hud.hurt = state == "playing" ? min(0.6, hitAmt * 0.7) : 0
        let hd = heldFoe()
        let rv: FFFoe? = hd == nil && rival != nil && !(rival!.dead) && (P - rival!.pos).len < 90 ? rival : nil
        if let bar = hd ?? rv { hud.foeName = bar.T.name; hud.foeHp = clampf(bar.hp / bar.maxHp, 0, 1) } else { hud.foeName = nil }
        hud.combo = time - comboLast < 1.4 ? comboN : 0; hud.comboDmg = comboDmg
        hud.duel = duelOn; hud.holding = hd.map { ($0.dead ? "OUT COLD: " : $0.pin ? "PINNED: " : $0.lift ? "LIFTING: " : "HOLDING: ") + $0.T.name.uppercased() }
        hud.carrying = carry != nil; hud.flying = flyMode && !onFoot; hud.onFoot = onFoot
        hud.stats = (city.piercedCount, dragonKills, carHits, rivalKills)
        hud.lock = nil; hud.lockFar = nil
        if let v = rend {
            let tgt: FFFoe? = duelOn ? rival : lockOK(farLock) ? farLock : lockOK(holdTgt) ? holdTgt : nil
            if let tgt, state == "playing" {
                let s = v.projectPoint(SCNVector3(tgt.pos.x, tgt.pos.y, tgt.pos.z))
                if s.z > 0 && s.z < 1 { hud.lock = CGPoint(x: CGFloat(s.x), y: CGFloat(s.y)) }
                if tgt !== rival || !duelOn { hud.lockFar = "\(Int((P - tgt.pos).len)) M" }
            }
            hud.popups = popQ.map { p in
                if let w = p.1 { let s = v.projectPoint(SCNVector3(w.x, w.y, w.z)); if s.z > 0 && s.z < 1 { return (p.0, CGPoint(x: CGFloat(s.x), y: CGFloat(s.y)), p.2) } }
                return (p.0, CGPoint(x: -1, y: -1), p.2)
            }
        }
        popQ.removeAll()
        let h = hud; hud.haptic = 0; hud.popups = []
        onHud?(h)
    }

    func update(_ dt: Float) {
        time += dt
        let playing = state == "playing", over = state == "over"
        if playing { rival = pickFoe() }
        let rHeld = playing && heldFoe() != nil
        let held: FFFoe? = rHeld && rival?.kind == "dragon" ? rival : nil
        hitAmt = max(0, hitAmt - dt * 1.6); shake = max(0, shake - dt * 1.4)
        prevP = P
        var smash = false, upTarget: Float = 1

        if state == "dying" {
            let fy = city.floorAt(P.x, P.y - 0.3, P.z) + 0.3
            if !deathDown {
                vel.y -= 30 * dt; vel.x *= max(0, 1 - dt * 0.6); vel.z *= max(0, 1 - dt * 0.6); P += vel * dt
                deathTilt = min(fPI / 2, deathTilt + dt * 2.2)
                if P.y <= fy { P.y = fy; deathDown = true; fx.puff(V3(P.x, fy, P.z), 8); shake = max(shake, 0.6); vel = .zero; deathTilt = fPI / 2; haptic(3) }
            }
            camYaw += dt * 0.25; camPitch += (-0.5 - camPitch) * min(1, dt * 1.5); speed = vel.len; boostOn = false
        } else if !playing {
            camYaw += dt * (over ? 0.15 : 0.12); camPitch += (-0.12 - camPitch) * min(1, dt)
            vel *= max(0, 1 - dt * 3); speed = vel.len
            yaw = lerpAngle(yaw, camYaw, min(1, dt * 3)); boostOn = false
        } else {
            updateLockAndDuel(held: held, rHeld: rHeld)
            if duelOn, rival != nil { smash = duelStep(dt) } else { smash = freeStep(dt, held: held, rHeld: rHeld, upTarget: &upTarget) }
            if duelOn { upTarget = PF.dash > 0 && PF.pursuit > 0 ? 0 : 1 }
            if hitAmt < 0.05 && held == nil && !rHeld { hp = min(100, hp + (duelOn ? 0.5 : 2) * dt) }
        }
        if playing && smash { smashThrough() }
        city.update(P.x, P.z)
        updateCars(dt); updateThrown(dt); updateFoes(dt); updateCorpses(dt)
        if playing && hp <= 0 { hp = 0; startDeath() }
        if state == "dying" { deathT += dt; if deathT > 3.2 { gameOver() } }
        fx.update(dt) { [unowned self] p in self.city.floorAt(p.x, p.y + 0.5, p.z) }
        sea.simdPosition = V3(floor(P.x / 200) * 200, -0.7, floor(P.z / 200) * 200)
        poseHero(dt, upTarget: upTarget, rHeld: rHeld)
        if let c = carry {
            c.node.simdPosition = hero.node.simdPosition + hero.node.simdOrientation.act(V3(0, 1.12 + c.lift, 0))
            c.node.simdOrientation = hero.node.simdOrientation * Q4(angle: fPI / 2, axis: AX_Y)
        }
        // the sun's shadow box follows Samson
        sun.simdPosition = P + V3(-0.55, 0.52, -0.65).norm * 400
        updateCamera(dt, held: held, rHeld: rHeld)
    }

    private func updateLockAndDuel(held: FFFoe?, rHeld: Bool) {
        if let r = rival, !r.dead {
            let Lr = (P - r.pos).len
            if !duelOn && !duelOff && carry == nil && held == nil && !rHeld && !(flying && speed > 25) && zipCar == nil {   // only someone right in front of you, close, and on screen
                var cand: FFFoe? = nil, cd: Float = 10
                for f in foes where !f.dead && !f.held { let d = (P - f.pos).len - f.rad; if d < cd && viewScore(f, 12) > 0.9 { cd = d; cand = f } }
                if let cand { rival = cand; setDuel(true) }
            }
            if duelOn, let r2 = rival {
                let far = Lr - r2.rad > 60 && !(r2.launched > 0 && Lr < 170) && !(PF.pursuit > 0 && PF.dash > 0) && !(r2.splat > 0 && Lr < 200)
                if far || held != nil || rHeld { if manualLock && held == nil && !rHeld { farLock = r2 }; setDuel(false) }
            }
            if duelOff && Lr - r.rad > 30 { duelOff = false }
        } else { if duelOn { setDuel(false) }; duelOff = false }
        if farLock != nil && (!lockOK(farLock) || held != nil || rHeld) { farLock = nil }
        if let fl = farLock, !duelOn, (P - fl.pos).len - fl.rad < 25 { rival = fl; manualLock = true; duelOff = false; farLock = nil; setDuel(true) }
    }

    // MARK: free movement (on foot or flying)
    private func freeStep(_ dt: Float, held: FFFoe?, rHeld: Bool, upTarget: inout Float) -> Bool {
        lmbUpQ = false; shiftQ = false; chargeT = 0; PF.guardOn = false; PF.move = nil
        if PF.launched > 0 { PF.launched -= dt; PF.spin += dt * 11 } else { PF.spin = settleSpin(PF.spin, dt) }
        PF.stun = max(0, PF.stun - dt)
        let fwdC = camFwd(), fwdH = V3(-sin(camYaw), 0, -cos(camYaw)), rgtH = V3(cos(camYaw), 0, -sin(camYaw))
        if held != nil || rHeld { if onFoot { onFoot = false; footDown = false }; flyMode = true }
        if leapT > 0 { leapT -= dt; vel.x *= 0.6; vel.z *= 0.6; landT = 1; if leapT <= 0 { takeOffNow() } }
        heroT = max(0, heroT - dt); if heroT > 0.45 && onFoot { vel.x = 0; vel.z = 0 }   // hold the landing pose
        if fQ { fQ = false; if held != nil || rHeld { } else if onFoot { takeOff() } else { dropOut() } }
        if jumpQ {
            jumpQ = false
            if onFoot && footDown && !jump2 { vel.y = sprint ? 19 : 14; footDown = false; jumpT = 0.25 }   // super jump
            else if onFoot && (jump2 || !footDown) { takeOff() }   // second tap, or Jump in mid-air: fly
        }
        jumpT = max(0, jumpT - dt)
        let kDn = landIntent && !onFoot
        let superRun = onFoot && sprint && boostArmed && boost > 0, sonic = flyMode && sprint && boostArmed && boost > 0
        boostOn = superRun || sonic
        var wish = V3(0, 0, 0)
        if flyMode {
            wish = fwdC * fb + rgtH * lr
            if kDn { wish.y -= 1 }
            if sonic && fb <= 0 && lr == 0 { wish = fwdC }   // supersonic with the stick at rest rockets you along the camera
        } else { wish = fwdH * fb + rgtH * lr }
        let moving = simd_length_squared(wish) > 0.01; if simd_length_squared(wish) > 1 { wish = wish.norm }
        if boostOn { boost = max(0, boost - (superRun ? 14 : 22) * dt) } else { boost = min(100, boost + (flyMode ? 6 : 18) * dt) }
        boostF += ((sonic ? 1 : 0) - boostF) * min(1, dt * 4)
        superRamp += ((superRun && moving ? 1 : 0) - superRamp) * min(1, dt * (superRun && moving ? 0.9 : 4))
        let hsNow = vel.hlen
        var top: Float
        if flyMode { top = sonic ? 130 : sprint ? 72 : 30 } else if superRun { top = lerpf(14, 42, superRamp) } else { top = sprint ? 11.5 : 5.2 }
        top *= held != nil ? 0.85 : rHeld ? 0.9 : 1
        let bk: Float
        if flyMode { bk = moving ? 3.2 : 2.6 } else if footDown { bk = moving ? (hsNow > 16 ? 2.4 : sprint ? 6 : 10) : (hsNow > 12 ? 1.8 : 12) } else { bk = 1.5 }
        let blend = min(1, dt * bk)
        launchT = max(0, launchT - dt)
        if launchT > 0 { vel.y += 6 * dt }   // the leap carries for a moment before flight control takes over
        else {
            vel.x += (wish.x * top - vel.x) * blend; vel.z += (wish.z * top - vel.z) * blend
            if onFoot { vel.y = max(-70, vel.y - 34 * dt) } else { vel.y += (wish.y * top - vel.y) * blend }
        }
        if slamDive && !onFoot { vel.x *= 0.9; vel.z *= 0.9; vel.y = min(vel.y, -120) }
        if dodgeT > 0 { dodgeT -= dt; let q = clampf(dodgeT / 0.26, 0, 1), sp2: Float = (onFoot ? 12 : 18) + (onFoot ? 34 : 48) * q * q; vel.x = dodgeDir.x * sp2; vel.z = dodgeDir.z * sp2 }
        speed = vel.len
        let hsp = vel.hlen, alongH: Float = -(vel.x * sin(camYaw) + vel.z * cos(camYaw)) / max(0.001, hsp), alongC = simd_dot(vel, fwdC)
        backing = !onFoot && held == nil && !rHeld && hsp > (backing ? 1.5 : 2.5) && alongH < (backing ? -0.2 : -0.35) && alongC < 0
        let fThr: Float = flying ? 11 : 16
        flying = !backing && ((flyMode && (alongC > fThr || hsp > fThr || (sonic && moving))) || ((held != nil || rHeld) && speed > (flying ? 9 : 12)))
        let smash = (!onFoot && speed > 5) || superRun   // moving in the air (or at super speed) you go through buildings
        P += vel * dt
        if !onFoot && !smash && city.solidAt(P.x, P.y, P.z, 0.7) != nil { P = prevP; vel *= 0.2 }
        // the floor is the street, a roof, or the top of the blocks below inside a broken building
        let fyv = city.floorAt(P.x, prevP.y - 1.04, P.z), onBld = fyv > 0.5
        let sea = !onBld && !FFCity.onIsland(P.x, P.z)
        var fl0: Float = 0.6
        if onBld { fl0 = fyv + 1.04 } else if !sea { fl0 = 1.04 } else if superRun { fl0 = 1.6 } else if onFoot || (flyMode && (kDn || vel.y < -14)) { fl0 = -0.62 }
        let wasDown = footDown
        footDown = false
        // coming down onto the ground slowly in flight lands on its own; Jump in flight comes straight down to land
        let autoLand = flyMode && held == nil && !rHeld && vel.y <= 0.5 && speed < 12 && P.y - fl0 < 1.2
        let landing = onFoot || (flyMode && held == nil && !rHeld && (kDn || vel.y < -14 || autoLand))
        let crash = P.y <= fl0 && onBld && (rHeld ? -vel.y > 14 : -vel.y > 45)
        if crash {
            city.carveAt(P.x, fyv - 0.35, P.z, 4); shake = max(shake, 0.35); vel.y *= 0.85; haptic(2)
        } else if P.y <= fl0 && landing {
            if vel.y < -12 && !wasDown {
                let hard = -vel.y
                landClip = (hard > 34 || slamDive ? clips["ninjaLand"] : clips["jumpLand"]); landClipT = 0
                fx.puff(V3(P.x, fl0 - 0.8, P.z), hard > 30 ? 9 : 4); shake = max(shake, min(0.7, hard * 0.012)); landT = min(1, hard / 30); haptic(hard > 34 ? 3 : 2)
                if hard > 34 || slamDive { shockLand(fl0 - 1.04, slamDive ? max(hard, 85) : hard); heroT = 1.25; if slamDive { pop("LAND SLAM", nil, big: true); bonus += 50 } }
                slamDive = false
            }
            P.y = fl0; vel.y = max(0, vel.y); footDown = true
            if !onFoot { onFoot = true; flyMode = false; flying = false; landIntent = false }
        } else if P.y < fl0 { P.y = fl0; vel.y = max(0, vel.y) }   // skimming the street in flight
        groundAmt += ((onFoot && footDown ? 1 : 0) - groundAmt) * min(1, dt * 10)
        airAmt += ((onFoot && !footDown ? 1 : 0) - airAmt) * min(1, dt * 8)
        if onFoot && !superRun && city.solidAt(P.x, P.y - 0.3, P.z, 0.45) != nil { P.x = prevP.x; P.z = prevP.z; vel.x = 0; vel.z = 0 }
        if onFoot && vel.y > 0 && city.solidAt(P.x, P.y + 0.85, P.z, 0.3) != nil { P.y = prevP.y; vel.y = 0 }   // ceiling
        let hs = vel.hlen
        walkAmt += (clampf(hs / 4.6, 0, 1) * groundAmt - walkAmt) * min(1, dt * 8); runAmt += (clampf((hs - 5.5) / 4, 0, 1) * groundAmt - runAmt) * min(1, dt * 6)
        sprintAmt += (clampf((hs - 8.2) / 2.2, 0, 1) * groundAmt - sprintAmt) * min(1, dt * 6); superAmt += (clampf((hs - 14) / 12, 0, 1) * groundAmt - superAmt) * min(1, dt * 5)
        walkPh += hs * dt * fPI / lerpf(1.25, 2.1, runAmt) / (superRun ? 2.4 : 1)
        if P.y > 420 { P.y = 420; vel.y = min(0, vel.y) }
        // facing: on foot you face where you run; hovering faces the camera; flying faces the flight line
        var ty = camYaw, tp = camPitch
        if !flying { tp = 0; if onFoot { ty = vel.hlen > 0.8 ? atan2(-vel.x, -vel.z) : yaw } else { ty = vel.hlen > 2.5 && !backing ? atan2(-vel.x, -vel.z) : camYaw } }
        else if held == nil && !rHeld && speed > 7 {
            let d = vel / speed
            tp = asin(clampf(d.y, -1, 1)); ty = d.hlen > 0.15 ? atan2(-d.x, -d.z) : yaw
        }
        yaw = lerpAngle(yaw, ty, min(1, dt * (onFoot ? 12 : flying ? 7 : 8))); pitch += (tp - pitch) * min(1, dt * 7)
        let lat = simd_dot(vel, V3(cos(camYaw), 0, -sin(camYaw)))
        roll += (clampf(-lat * 0.012, -0.6, 0.6) - roll) * min(1, dt * 5)
        upTarget = flying ? 0 : 1
        // actions: grab takes something or lets go; Hit punches, or throws what you carry
        if qQ { qQ = false; zipCar = nil; if rHeld { releaseRival(vel, 0) } else { grabSomething() } }
        if let zc = zipCar {
            zipT -= dt
            if zipT <= 0 || !cars.contains(where: { $0 === zc }) || carry != nil { zipCar = nil }
            else {
                var d = zc.node.simdPosition - P; d.y += 1.2; let l = d.len
                if onFoot { onFoot = false; footDown = false; flyMode = true }
                vel = d.norm * min(70, l * 9 + 10)
                if l < 4.5 { vel *= 0.1; grabCarNear(zc); zipCar = nil }
            }
        }
        if throwQ {
            throwQ = false
            if rHeld { throwRival() }
            else if carry != nil { throwCar(); punchT = 0.34; punchSide = 1; actCd = 0.35; throwPoseT = 0.5 }
            else if let t = frontFoe(12) { rival = t; manualLock = true; duelOff = false; setDuel(true); startHeavy() }
        }
        actCd = max(0, actCd - dt); punchT = max(0, punchT - dt)
        if slamQ { slamQ = false; if !onFoot && held == nil && !rHeld { slamDive = true; flyMode = true; vel = V3(vel.x * 0.2, -120, vel.z * 0.2) } }
        if slamDive && onFoot { slamDive = false }
        if clickQ, let fl = farLock, lockOK(fl), carry == nil, heldFoe() == nil { clickQ = false; farLock = nil; if !startChase(fl) { farLock = fl } }
        if clickQ { clickQ = false; if actCd <= 0 { doAction() } }
        stLow += (0 - stLow) * min(1, dt * 6)
        return smash
    }
    private func takeOff() { if footDown && leapT <= 0 && heroT < 0.3 { leapT = 0.14; landT = 1 } else { takeOffNow() } }
    private func takeOffNow() {   // spring off the ground straight into flight
        let wasDown = footDown; onFoot = false; footDown = false; flyMode = true; landT = 0; launchT = wasDown ? 0.5 : 0; landIntent = false
        if wasDown {
            vel = dirFrom(camYaw, max(camPitch, 0.5)) * 40; vel.y = max(vel.y, 32)
            fx.puff(P - V3(0, 1, 0), 7); shake = max(shake, 0.45); haptic(2)
        }
    }
    private func dropOut() { flyMode = false; onFoot = true; footDown = false }
    func frontFoe(_ maxD: Float) -> FFFoe? {
        let fc = camFwd(); var bs: Float = 1e9, tgt: FFFoe? = nil
        for r in foes where !r.dead && !r.held {
            let d2 = r.pos - P, L = max(0.001, d2.len), d = L - r.rad, fr = simd_dot(d2, fc) / L, sc = d * (1.6 - fr)
            if d < maxD && (fr > 0.2 || d < 3) && sc < bs { bs = sc; tgt = r }
        }
        return tgt
    }
    func doAction() {
        if heldFoe() != nil { punchHeld(); return }
        if carry != nil { throwCar(); actCd = 0.35; punchT = 0.34; punchSide = 1; return }
        punchT = 0.34; actCd = 0.34; punchSide = -punchSide
        let fc = camFwd(); var bs: Float = 1e9, tgt: FFFoe? = nil, bd: Float = 1e9
        for r in foes where !r.dead {
            let d2 = r.pos - P, L = max(0.001, d2.len), d = L - r.rad, fr = simd_dot(d2, fc) / L, sc = d * (1.6 - fr)
            if d < 40 && (fr > 0.6 || d < 3) && sc < bs { bs = sc; bd = d; tgt = r }
        }
        guard let tgt else { return }
        rival = tgt; manualLock = true; duelOff = false; farLock = nil; setDuel(true); punchT = 0
        if bd > 4 { attackDash((P - tgt.pos).len) } else { startMove(PF, FFMoves.pCombo[0]); PF.comboIdx = 1 }
    }

    // MARK: duel (hand to hand)
    private func duelStep(_ dt: Float) -> Bool {
        guard let rv = rival else { return false }
        let vy0 = vel.y
        duelPlayer(dt, rv)
        if slamDive && !onFoot && duelOn { vel.x *= 0.9; vel.z *= 0.9; vel.y = min(vel.y, -80) }
        if duelOn && onFoot {   // ground fight: gravity, jumps, run speed; moves and dashes still close the gap
            let chase = PF.dash > 0 && PF.pursuit > 0
            if !chase { vel.y = vy0 - 32 * dt }
            if jumpQ && footDown && !jump2 && (PF.move != nil || (PF.comboIdx > 0 && time - PF.lastMoveEnd < 0.8)) && (P - rv.pos).len < 7 + rv.rad && rv.kind != "dragon" { jumpQ = false; launchQ = true }
            if jumpQ { jumpQ = false; if jump2 || !footDown { liftOff(14) } else { vel.y = 15; footDown = false; jumpT = 0.25 } }
            if fQ { fQ = false; liftOff(16) }
            let hs0 = vel.hlen, cap: Float = PF.move != nil || PF.dash > 0 ? 1e9 : sprint ? 13 : 9
            if hs0 > cap { vel.x *= cap / hs0; vel.z *= cap / hs0 }
            pitch *= max(0, 1 - dt * 10)
        } else { jumpQ = false; if fQ { fQ = false; landIntent = true } }
        speed = vel.len
        boostF += ((PF.dash > 0 && PF.pursuit == 1 ? 1 : 0) - boostF) * min(1, dt * 6)
        P += vel * dt
        let fyv = city.floorAt(P.x, prevP.y - 1.04, P.z) + 1.04
        if onFoot {
            if P.y <= fyv { if !footDown && vy0 < -14 { landT = min(1, -vy0 / 30); fx.puff(V3(P.x, fyv - 0.8, P.z), 3) }; P.y = fyv; vel.y = max(0, vel.y); footDown = true } else if P.y - fyv > 0.08 { footDown = false }
            if city.solidAt(P.x, P.y - 0.3, P.z, 0.45) != nil && !(PF.dash > 0) { P.x = prevP.x; P.z = prevP.z; vel.x = 0; vel.z = 0 }
        } else {
            if P.y < fyv { P.y = fyv; vel.y = max(0, vel.y) }
            let rGnd = rv.pos.y - city.floorAt(rv.pos.x, rv.pos.y, rv.pos.z) < 2.6 && !(rv.launched > 0)
            if (landIntent || slamDive || (rGnd && vel.y <= 0.5 && PF.move == nil)) && P.y - fyv < (slamDive ? 3 : 1.6) && PF.dash <= 0 {   // near the street: land and keep fighting on foot
                let hardL = slamDive || vel.y < -30; onFoot = true; footDown = true; flyMode = false; P.y = fyv; vel.y = 0; landT = hardL ? 1 : 0.6; fx.puff(V3(P.x, fyv - 0.8, P.z), 3); landIntent = false
                if hardL { shockLand(fyv - 1.04, 80); pop("LAND SLAM", nil, big: true) }; slamDive = false
            }
        }
        if P.y > 420 { P.y = 420; vel.y = min(0, vel.y) }
        roll *= 0.9
        let hs = vel.hlen, gOn: Float = onFoot && footDown && PF.move == nil ? 1 : 0
        groundAmt += ((onFoot && footDown ? 1 : 0) - groundAmt) * min(1, dt * 10); airAmt += ((onFoot && !footDown ? 1 : 0) - airAmt) * min(1, dt * 8)
        walkAmt += (clampf(hs / 4.6, 0, 1) * gOn - walkAmt) * min(1, dt * 8); runAmt += (clampf((hs - 5.5) / 4, 0, 1) * gOn - runAmt) * min(1, dt * 6)
        sprintAmt += (clampf((hs - 10) / 2.5, 0, 1) * gOn - sprintAmt) * min(1, dt * 6); superAmt += (0 - superAmt) * min(1, dt * 5)
        walkPh += hs * dt * fPI / lerpf(1.25, 2.1, runAmt); landT = max(0, landT - dt * 2.5)
        stLow += ((groundAmt > 0.5 && PF.move == nil ? 1 : 0) - stLow) * min(1, dt * 6)
        return !onFoot
    }

    private func duelPlayer(_ dt: Float, _ rv: FFFoe) {
        let R = rv.pos; var dvA = R - P; let L = max(0.001, dvA.len); dvA /= L
        PF.iframes = max(0, PF.iframes - dt)
        var fy = atan2(-dvA.x, -dvA.z); let dhs = vel.hlen
        if PF.move == nil && PF.dash <= 0 && !rmbHeld && chargeT <= 0 && PF.stun <= 0 && PF.launched <= 0 && dhs > 4 {
            let d = lerpAngle(0, atan2(-vel.x, -vel.z) - fy, 1); if abs(d) < 2.2 { fy += clampf(d, -1.05, 1.05) * clampf((dhs - 4) / 10, 0, 1) }
        }
        yaw = lerpAngle(yaw, fy, min(1, dt * 12)); pitch += (asin(clampf(dvA.y, -1, 1)) - pitch) * min(1, dt * 10)
        flying = PF.dash > 0 && PF.pursuit > 0; boostOn = false
        PF.guardOn = rmbHeld && PF.move == nil && PF.stun <= 0 && PF.launched <= 0 && PF.dash <= 0
        if PF.launched > 0 { PF.launched -= dt; PF.spin += dt * 11; vel *= max(0, 1 - dt * 0.9); clickQ = false; lmbUpQ = false; shiftQ = false; qQ = false; chargeT = 0; return }
        PF.spin = settleSpin(PF.spin, dt)
        if PF.stun > 0 { PF.stun -= dt; vel *= max(0, 1 - dt * 6); clickQ = false; return }
        var rPerp = V3(-dvA.z, 0, dvA.x).norm
        if simd_length_squared(rPerp) < 0.01 { rPerp = V3(1, 0, 0) }
        if shiftQ {
            shiftQ = false
            let canCancel = PF.move == nil || PF.move!.hitDone
            if let ct = chaseTarget(), canCancel { startChase(ct) }
            else if canCancel && boost >= 10 {   // dodges can cancel the recovery of a swing
                PF.move = nil; PF.lastMoveEnd = time
                var dd = dvA * fb + rPerp * lr; if onFoot { dd.y = 0 }
                PF.pursuit = 0
                if simd_length_squared(dd) < 0.01 { dd = dvA; if L > 8 { PF.pursuit = 1 } }
                PF.dashDir = dd.norm; PF.dash = PF.pursuit > 0 ? 1.2 : 0.26; PF.dash0 = PF.dash; PF.iframes = 0.16; boost -= 10; camKick = 1
                ring(P, 1.2)
            }
        }
        if qQ {
            qQ = false
            var og: FFFoe? = nil, od: Float = 1e9
            for f in foes where isOpen(f) { let d2 = (P - f.pos).len - f.rad; if d2 < 6 && d2 < od { od = d2; og = f } }
            if let og { grabRival(og); return }
            if carry != nil { dropCar() }
            else if isOpen(rv) && L < 60 && boost >= 10 { boost -= 10; PF.move = nil; PF.pursuit = 2; PF.dash = 1.2; PF.dashDir = dvA; PF.iframes = 0.1 }
            else if PF.move == nil && L < 3.6 + rv.rad { startMove(PF, "throw") }
            else if PF.move == nil || PF.move!.hitDone {
                if let c = grabbableCar(40) { PF.move = nil; PF.grabCar = c; PF.pursuit = 3; PF.dash = 0.8; PF.iframes = 0.15; fx.puff(P, 1) }
                else if !grabChunk() { pop("NOTHING TO GRAB", nil) }
            }
        }
        if carry != nil && (clickQ || throwQ || lmbUpQ) {   // carrying something in a fight: attack or throw hurls it at him
            clickQ = false; throwQ = false; lmbUpQ = false; chargeT = 0; PF.move = nil
            throwCar(rv); punchT = 0.34; punchSide = 1; throwPoseT = 0.5; hitStop = max(hitStop, 0.03)
        }
        PF.counter = max(0, PF.counter - dt)
        if clickQ && PF.counter > 0 && PF.move == nil {   // counter: a free heavy blow straight after a perfect guard
            clickQ = false; PF.counter = 0; startMove(PF, "smash", 0.7); PF.move?.t = 0.6 * 0.3 * 0.9; PF.comboIdx = 0
            pop("COUNTER", rv.pos)
        }
        if clickQ {
            clickQ = false; if PF.followT > 0 && PF.move == nil { PF.followT = 0 }
            if PF.dash > 0 && PF.pursuit > 0 { PF.queued = true }
            else if rv.launched > 0 && L > 5 && L < 160 && boost >= 15 { boost -= 15; PF.pursuit = 1; PF.dash = 1.4; PF.dashDir = dvA; PF.iframes = 0.1 }
            else if PF.move != nil { PF.queued = true; PF.queuedH = false }
            else if onFoot && R.y - P.y > 3.5 && L < 60 { liftOff(20); PF.pursuit = 1; PF.dash = 1.2; PF.dashDir = dvA; PF.iframes = 0.1 }   // he is above you: up after him
            else if L - rv.rad > 5.5 && L < 150 { attackDash(L) }   // out of reach: dash in and strike
            else { let i = time - PF.lastMoveEnd < 0.8 ? PF.comboIdx : 0; startMove(PF, FFMoves.pCombo[i]); PF.comboIdx = (i + 1) % FFMoves.pCombo.count }
        }
        if launchQ { launchQ = false; if PF.move == nil || PF.move!.hitDone { PF.move = nil; startMove(PF, "launch"); PF.comboIdx = 0 } }
        if slamQ && onFoot { slamQ = false }
        if slamQ && !onFoot {   // twice in the air: spike him into the ground and dive after him
            slamQ = false
            if L < 6 + rv.rad && (PF.move == nil || PF.move!.hitDone) { PF.move = nil; startMove(PF, "spike"); PF.comboIdx = 0 }
            else { slamDive = true; vel = V3(vel.x * 0.2, -110, vel.z * 0.2) }
        }
        if throwQ {   // heavy blow: anywhere in the string, then the combo carries on
            throwQ = false
            if (PF.dash > 0 && PF.pursuit > 0) || PF.move != nil { PF.queuedH = true; PF.queued = false }
            else if L < 3.6 + rv.rad && rv.kind != "dragon" { startMove(PF, "throw") }
            else { startHeavy() }
        }
        if lmbDown && carry == nil && !PF.heavyHeld && time - lmbPressT > 0.2 && (PF.comboIdx > 0 || PF.move != nil) && time - PF.lastMoveEnd < 0.9 && (PF.move == nil || PF.move!.hitDone) { PF.heavyHeld = true; chargeT = 0; startHeavy() }   // tap, tap, hold: heavy finisher
        if lmbDown && carry == nil && !PF.heavyHeld && PF.move == nil && time - lmbPressT > 0.32 { chargeT += dt }
        if !lmbDown && PF.heavyHeld && !lmbUpQ { PF.heavyHeld = false }
        if lmbUpQ {
            lmbUpQ = false
            if PF.heavyHeld { PF.heavyHeld = false; chargeT = 0 }
            else if chargeT > 0.05 { startMove(PF, "smash", clampf(chargeT / 0.9, 0, 1)); PF.move?.t = 0.6 * 0.3 * 0.9; PF.comboIdx = 0 }
            chargeT = 0
        }
        if let m = PF.move, PF.queued || PF.queuedH, moveP(PF) > 0.5, m.hitDone {
            PF.move = nil; PF.lastMoveEnd = time
            if PF.queuedH { startHeavy() } else { let i = PF.comboIdx; startMove(PF, FFMoves.pCombo[i]); PF.comboIdx = (i + 1) % FFMoves.pCombo.count }
            PF.queued = false; PF.queuedH = false
        }
        if let m = PF.move, m.hitDone, moveP(PF) > 0.72, abs(fb) > 0.3 || abs(lr) > 0.3 { PF.move = nil; PF.lastMoveEnd = time }   // walk out of the follow-through
        if PF.dash > 0 {
            PF.dash -= dt
            if PF.pursuit == 3 {   // zip to a car and take it
                if let c = PF.grabCar, cars.contains(where: { $0 === c }) {
                    let d3 = c.node.simdPosition - P, l3 = d3.len
                    vel = d3.norm * max(70, l3 / 0.16)
                    if l3 < 4 + 70 * dt { vel *= 0.1; PF.dash = 0; PF.pursuit = 0; PF.grabCar = nil; grabCarNear(c) }
                } else { PF.dash = 0; PF.pursuit = 0; PF.grabCar = nil }
            } else if PF.pursuit > 0 {
                let dB = R - P, l2 = dB.len, cs: Float = PF.pursuit == 1 ? max(150, rv.v.len * 1.2 + 50) : 110, stopAt: Float = (PF.pursuit == 2 ? 4 : 2.6) + rv.rad
                vel = dB.norm * min(cs, max(0, l2 - stopAt) / max(dt, 0.001))   // arrive exactly at striking distance
                if l2 - stopAt < 0.8 {
                    let g = PF.pursuit == 2; PF.dash = 0; PF.pursuit = 0; vel *= 0.15
                    if g { if isOpen(rv) { grabRival(); return } }
                    else if PF.queuedH { PF.queuedH = false; PF.queued = false; startHeavy() } else { PF.queued = false; startMove(PF, "rush"); PF.move?.t = 0.34 * 0.2 }
                }
            } else {
                let q = clampf(PF.dash / max(0.01, PF.dash0), 0, 1); vel = PF.dashDir * (18 + 52 * q * q); if onFoot { vel.y = min(vel.y, 0) }
            }
            if PF.dash <= 0 { PF.pursuit = 0 }
        } else if PF.move != nil { updateMove(PF, rv, dt) }
        else if PF.followT > 0 {   // rising with him after the launcher
            PF.followT -= dt; let tv = rv.v + dvA * clampf((L - 2.6 - rv.rad) * 8, -20, 40); vel = simd_mix(vel, tv, V3(repeating: min(1, dt * 14)))
        } else {
            var wish = dvA * fb + rPerp * lr; if onFoot { wish.y = 0 } else if landIntent { wish.y -= 1 }
            if simd_length_squared(wish) > 1 { wish = wish.norm }
            let wsp: Float = onFoot ? (PF.guardOn ? 4 : chargeT > 0 ? 3 : sprint ? 13 : 8) : (PF.guardOn ? 8 : chargeT > 0 ? 6 : 20)
            let vy1 = vel.y
            vel = simd_mix(vel, wish * wsp, V3(repeating: expK(dt, onFoot ? 12 : 8))); if onFoot { vel.y = vy1 }
        }
        boost = min(100, boost + (PF.dash > 0 ? 0 : 16) * dt)
    }

    // MARK: smashing through buildings, shockwaves
    private func smashThrough() {
        let seg = (P - prevP).len, steps = max(1, Int(ceil(seg / 1))), prw: Float = speed > 30 ? 6.6 : 3.6
        let rHeld = heldFoe()
        var n = 0
        for s in 1...steps {
            let q = prevP + (P - prevP) * (Float(s) / Float(steps))
            n += city.carveAt(q.x, q.y, q.z, prw)
            if let r = rHeld { let f = dirFrom(yaw, pitch); n += city.carveAt(q.x + f.x * (r.holdDist + 0.3), q.y + f.y * (r.holdDist + 0.3), q.z + f.z * (r.holdDist + 0.3), 3.6) }
        }
        if n > 0 {
            fx.puff(P, min(4, 1 + n / 8)); shake = max(shake, 0.25)
            for _ in 0..<min(6, n / 3 + 1) { fx.chunk(P + V3(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)), vel * 0.4 + V3(rnd(-8, 8), rnd(0, 10), rnd(-8, 8)), V3(rnd(0.4, 1.2), rnd(0.3, 0.8), rnd(0.4, 1.2))) }
            haptic(1)
            if let r = rHeld, !r.dead { damageRival(r, Float(n) * 0.3, nil); r.grip = min(r.grip0 + 8, r.grip + 0.5); r.heldT = max(0, r.heldT - 0.3); r.daze = min(12, r.daze + 1); bonus += 40 }
        }
    }

    func shockLand(_ y: Float, _ power: Float) {
        let k = clampf(power / 60, 0.5, 1.4), R: Float = 16 * k, p = V3(P.x, y + 0.4, P.z)
        ring(p, 4.5 * k); fx.puff(V3(P.x, y + 0.3, P.z), 10)
        for i in 0..<22 {   // chunks of pavement kicked up in a ring
            let a: Float = Float(i) / 22 * 6.283 + rnd(0, 0.2)
            fx.chunk(V3(P.x + cos(a) * 2.5, y + 0.3, P.z + sin(a) * 2.5), V3(cos(a) * rnd(8, 18) * k, rnd(7, 16) * k, sin(a) * rnd(8, 18) * k), V3(rnd(0.4, 1.3), rnd(0.2, 0.5), rnd(0.4, 1.3)))
        }
        shake = max(shake, 0.7 * k); haptic(3)
        var i = cars.count - 1
        while i >= 0 {   // nearby cars flip into the air
            let c = cars[i]
            if !c.hidden {
                let dx = c.node.simdPosition.x - P.x, dz = c.node.simdPosition.z - P.z, d = hypot2(dx, dz)
                if d < R { cars.remove(at: i); thrown.append(FFThrown(c: c, v: V3(dx / max(d, 0.01) * 16, 16 + 10 * (1 - d / R), dz / max(d, 0.01) * 16), life: 4, tgt: nil, homing: false, spin: rnd(-4, 4))); addCar() }
            }
            i -= 1
        }
        for r in foes where !r.dead && !r.held && (r.pos - P).len < R + 4 + r.rad {
            var kb = r.pos - P; kb.y = 0.6; damageRival(r, 10 * k, kb.norm); if !r.dead { r.stun = 0.9 }
        }
        if power > 45 { pop("SHOCKWAVE", p) }
    }

    // MARK: cars and thrown things
    private func updateCars(_ dt: Float) {
        for c in cars {
            if c.hidden { if Float.random(in: 0..<1) < dt { placeCar(c) }; continue }
            var p = c.node.simdPosition
            if c.axisZ { p.z += c.dir * c.speed * dt } else { p.x += c.dir * c.speed * dt }
            c.node.simdPosition = p
            if abs(p.x - P.x) > 380 || abs(p.z - P.z) > 380 || !FFCity.onIsland(p.x, p.z, 30) { placeCar(c) }
        }
    }
    private func updateThrown(_ dt: Float) {
        var i = thrown.count - 1
        while i >= 0 {
            var t = thrown[i]; let n = t.c.node; t.life -= dt
            if t.homing, let tg = t.tgt, lockOK(tg) {
                let want = (tg.pos - n.simdPosition).norm * 190
                t.v = simd_mix(t.v, want, V3(repeating: expK(dt, 3.5)))
            } else if !t.homing { t.v.y -= 40 * dt }
            n.simdPosition += t.v * dt
            n.simdOrientation = n.simdOrientation * Q4(angle: t.spin * dt, axis: V3(1, 0, 0.7).norm)
            var done = false
            if t.homing {
                for r in foes where !r.dead && !r.held && (n.simdPosition - r.pos).len < 8 + r.rad * 1.6 {
                    boom(n.simdPosition); done = true; carHits += 1; bonus += 150
                    pop(t.c.name + " HIT  +150", r.pos)
                    damageRival(r, t.c.dmg, t.v.norm); if !r.dead { r.launched = max(r.launched, 0.5) }
                    break
                }
            }
            let p = n.simdPosition
            if !done && (t.life <= 0 || p.y < (FFCity.onIsland(p.x, p.z) ? 0.1 : -0.6) || city.solidAt(p.x, p.y, p.z, 1.5) != nil) {
                boom(p); if t.homing { city.carveAt(p.x, p.y, p.z) }; done = true
            }
            if done { n.removeFromParentNode(); thrown.remove(at: i) } else { thrown[i] = t }
            i -= 1
        }
    }

    // MARK: foes
    private func updateFoes(_ dt: Float) {
        guard state == "playing" else { return }
        let alive = foes.filter { !$0.dead }.count
        if !foes.contains(where: { $0.kind == "rival" }) { rivalT -= dt; if rivalT <= 0 { spawnRival(); rivalT = 35 } }
        squadT -= duelOn ? dt * 0.3 : dt
        if squadT <= 0 { squadT = rnd(42, 58); if alive < 3 { spawnSquad() } }
        if !duelOn { dragonT -= dt }
        if dragonT <= 0 { dragonT = rnd(30, 45); if !foes.contains(where: { $0.kind == "dragon" }) && alive < 3 { spawnDragon() } }
        playerBusy = heldFoe() != nil || PF.move != nil || PF.dash > 0 || time - comboLast < 1.3 || chargeT > 0.05
        let ord = foes.filter { !$0.dead && !$0.held }.sorted { simd_length_squared($0.pos - P) < simd_length_squared($1.pos - P) }
        for (i, f) in ord.enumerated() { f.active = i < 3 }
        for r in foes {
            if r.dead { if r.held { holdFoe(r, dt) }; continue }
            if !foes.contains(where: { $0 === r }) { continue }
            // flying into a foe at speed: a body slam, or at supersonic speed you snatch them out of the air
            if !duelOn && !r.held && heldFoe() == nil && carry == nil && flying && (boostOn || speed > 80) && (P - r.pos).len < r.rad * 1.6 + 3.5 {
                damageRival(r, 8, nil); if r.dead { continue }; grabRival(r); ring(r.pos, 3); shake = max(shake, 0.5); pop("SUPERSONIC GRAB", r.pos); continue
            }
            if !duelOn && !r.held && flying && speed > 35 && r.slamCd <= 0 && (P - r.pos).len < r.rad + 2.6 {
                r.slamCd = 1; damageRival(r, 14, vel.norm); if r.dead { continue }; r.launched = max(r.launched, 0.5)
                ring(r.pos, 2.4); shake = max(shake, 0.4); hitStop = max(hitStop, 0.048); pop("BODY SLAM", r.pos); haptic(3)
            }
            r.slamCd = max(0, r.slamCd - dt); if !r.held && !(r.launched > 0) { r.daze = max(0, r.daze - dt * 0.35) }
            if r.kind == "dragon" { updateDragonFoe(r, dt) } else { updateHumanoidFoe(r, dt) }
        }
    }
    private var playerBusy = false

    /// Shared: tumbling after a launch carves through buildings; hitting a wall side-on sticks him there, dazed.
    private func tumble(_ r: FFFoe, _ dt: Float) {
        r.launched -= dt; r.spin += dt * (r.kind == "dragon" ? 5 : 12); r.v *= max(0, 1 - dt * (r.thrown ? 0.3 : 0.9)); r.v.y -= (r.thrown ? 4 : 6) * dt
        if let t = r.homeTgt, r.homeT > 0 {
            r.homeT -= dt
            if !lockOK(t) { r.homeTgt = nil } else { let sp = r.v.len; r.v = simd_mix(r.v, (t.pos - r.pos).norm * sp, V3(repeating: expK(dt, 7))) }
        }
        if r.thrown && simd_length_squared(r.v) > 625 {
            for o in foes where o !== r && !o.dead && !o.held && !(o.hitBy === r && time - o.hitByT < 0.6) {
                let d4 = o.pos - r.pos, tt = clampf(simd_dot(d4, r.v) / simd_length_squared(r.v), 0, dt * 1.5)
                if (d4 - r.v * tt).len < r.rad + o.rad + 1.8 { r.pos += r.v * (tt * 0.9); foeCollide(r, o); if r.dead { return }; break }
            }
        }
        let spd = r.v.len, hz = r.v.hlen
        let la: Float = (spd * dt + 6.6 + 0.6) / max(spd, 0.001)
        if !r.thrown && r.kind != "dragon" && spd > 14 && hz > abs(r.v.y) && city.solidAt(r.pos.x + r.v.x * la, r.pos.y + r.v.y * la, r.pos.z + r.v.z * la, 0.55) != nil {
            let s1 = r.v.norm
            var k = 0
            while k < 40 && city.solidAt(r.pos.x + s1.x * 0.9, r.pos.y + s1.y * 0.9, r.pos.z + s1.z * 0.9, 0.55) == nil { r.pos += s1 * 0.4; k += 1 }
            r.splatN = -s1; r.v = .zero; r.launched = 0; r.stun = max(r.stun, 1.5); r.splat = 1.5; r.spin = 0
            damageRival(r, 6, nil); if r.dead { return }
            fx.puff(r.pos - r.splatN, 4); hitStop = max(hitStop, 0.06); shake = max(shake, 0.4); pop("WALL SPLAT", r.pos); haptic(2)
            return
        }
        let steps = max(1, Int(ceil(r.v.len * dt / 1.2)))
        var broke = 0
        for k in 1...steps { let q = r.pos + r.v * (dt * Float(k) / Float(steps)); broke += city.carveAt(q.x, q.y, q.z, 3.6) }
        if broke > 0 {
            r.daze = min(12, r.daze + 1); r.pendStun = min(4, r.pendStun + 0.4)
            damageRival(r, min(12, Float(broke) * 0.25), nil); shake = max(shake, 0.3); fx.puff(r.pos, 2)
            if r.dead { return }
        }
        if r.launched <= 0 && r.pendStun > 0 && !r.dead { r.stun = max(r.stun, r.pendStun); r.pendStun = 0 }
    }
    private func foeCollide(_ a: FFFoe, _ o: FFFoe) {
        let scale: [String: Float] = ["samson": 7, "rival": 6, "robot": 4, "alien": 3, "dragon": 8]
        let spd = a.v.len, sa = scale[a.kind] ?? 4, so = scale[o.kind] ?? 4, w: Float = Float(pow(2.0, Double((sa - so) / 2)))
        let dmg: Float = ((14 + spd * 0.1) * clampf(w, 0.35, 2.5)).rounded()
        o.hitBy = a; o.hitByT = time; a.homeTgt = nil; o.move = nil; o.guardOn = false; o.charging = 0
        if o.kind != "dragon" { o.v = a.v * (0.7 * clampf(w, 0.4, 1.2)); o.v.y += 12; o.launched = 1.2; o.thrown = true; o.stun = 0.4; o.spin = 0 }
        else { o.stun = max(o.stun, 0.8); o.v += a.v * 0.15 }
        a.v *= 0.4; a.v.y += 6
        let mid = (a.pos + o.pos) * 0.5
        ring(mid, 3.4); hitStop = max(hitStop, 0.09); shake = max(shake, 0.5); fx.puff(mid, 3); haptic(3)
        bonus += 150; comboN += 1; comboLast = time; pop("COLLISION  -\(Int(dmg))", mid)
        damageRival(o, dmg, nil); damageRival(a, (dmg * 0.5).rounded(), nil)
        if !o.dead && foes.contains(where: { $0 === o }) { lastKO = o; lastKOT = time }
    }
    private func floorFoe(_ r: FFFoe, _ minY: Float) {
        if r.pos.y >= minY { return }
        if r.launched > 0 && r.v.y < -35 {   // slammed into the street
            if r.kind == "robot" { boom(r.pos) } else { fx.puff(V3(r.pos.x, minY - 0.8, r.pos.z), 8); let keep = P; P = r.pos; shockLand(r.pos.y - 2.2, 55); P = keep }
            city.carveAt(r.pos.x, minY, r.pos.z); shake = max(shake, 0.5); damageRival(r, 10, nil); if r.dead { return }
            r.stun = 0.6; r.launched = 0; pop("SLAMMED", r.pos)
        }
        r.pos.y = minY; r.v.y = max(0, r.v.y)
    }

    private func updateHumanoidFoe(_ r: FFFoe, _ dt: Float) {
        let target = r === rival
        if r.held { holdFoe(r, dt); return }
        r.t += dt
        if r.stun > 0 || r.launched > 0 { r.vuln = 1.1 } else { r.vuln = max(0, r.vuln - dt) }
        if r.stun <= 0 { r.splat = 0 }
        var rTo = P - r.pos; let L = max(0.001, rTo.len); rTo /= L
        r.iframes = max(0, r.iframes - dt); r.hurtT = max(0, r.hurtT - dt * 2.5)
        let idx = Float(foes.firstIndex(where: { $0 === r }) ?? 0)
        if r.launched > 0 { tumble(r, dt); if r.dead { return } }
        else if r.stun > 0 { r.stun -= dt; r.v *= max(0, 1 - dt * 6); if r.splat > 0 { r.splat -= dt; r.v = .zero } }
        else if let m = r.move, !target, playerBusy, moveP(r) < m.def.hit { r.move = nil; r.comboLeft = 0; r.lastMoveEnd = time }
        else if r.move != nil { updateMove(r, PF, dt) }
        else {
            // reading Samson's swing: vanish, guard (sometimes perfectly) or sidestep
            if target, let pm = PF.move, pm.id != r.readId, L < 6, moveP(PF) < pm.def.hit {
                r.readId = pm.id; let x = Float.random(in: 0..<1), lvl: Float = r.kind == "rival" ? Float(min(rivalKills, 4)) : 1
                let fresh: Float = time - r.lastHitT < 0.8 ? 0.3 : 1
                let pv: Float = (0.05 + (comboN >= 3 ? 0.08 : 0) + lvl * 0.02) * r.T.vanish * fresh, pg: Float = (0.18 + lvl * 0.06) * r.T.guardK * fresh, pd: Float = 0.07 * fresh
                if x < pv { r.planVanish = true }
                else if x < pv + pg { r.guardOn = true; r.guardT = Float.random(in: 0..<1) < 0.3 * r.T.guardK ? time : time - 1; r.guardHold = rnd(0.45, 0.8) }
                else if x < pv + pg + pd { r.iframes = 0.25; r.v = V3(-rTo.z, 0, rTo.x).norm * (Bool.random() ? 40 : -40) }
            }
            if PF.move == nil { r.planVanish = false }
            if r.guardOn { r.guardHold -= dt; if r.guardHold <= 0 { r.guardOn = false } }
            // the target closes to fighting range; the others circle wider and wait their turn
            let rPerp = V3(-rTo.z, 0, rTo.x).norm
            let m3 = Float(Int(idx) % 3)
            let ringR: Float = target ? 4.5 : r.active ? 9 + m3 * 2 : 18 + m3 * 4
            let want: Float = L > 40 ? 85 : clampf((L - ringR) * 4, -12, 40)
            var rDes = rTo * want + rPerp * (L < 18 ? sin(r.t * 1.3 + idx) * 9 : 0)
            if !(onFoot && (target || r.active)) { rDes.y += sin(r.t * 0.9) * 2 }
            r.v = simd_mix(r.v, rDes, V3(repeating: expK(dt, 4)))
            // attacks: a telegraphed smash, or a 2-4 hit rush combo
            if r.charging > 0 {
                r.charging -= dt; r.v *= 0.9
                if r.charging <= 0 { r.charging = 0; startMove(r, "smash", 0.3); r.move?.t = 0.6 * 0.3 * 0.9 }
            } else if !r.guardOn && PF.launched <= 0 && (r.active || target) && (target || !playerBusy) {
                if !(target && time - comboLast < 0.7) { r.next -= dt * (target ? 1 : 0.5) }
                if r.comboLeft > 0 && time - r.lastMoveEnd > 0.06 {
                    r.comboLeft -= 1
                    startMove(r, r.comboLeft == 0 && Float.random(in: 0..<1) < 0.4 + r.T.heavy ? "hammer" : ["jabR", "jabL", "hookR", "kickL", "hookL"].randomElement()!)
                } else if r.next <= 0 && L < 16 {
                    r.next = (rnd(1.1, 2.3) - (r.kind == "rival" ? Float(min(rivalKills, 4)) * 0.12 : 0)) * r.T.pace
                    if Float.random(in: 0..<1) < 0.18 + r.T.heavy { r.charging = 0.9 }
                    else { r.comboLeft = 1 + Int.random(in: 0..<3); startMove(r, "jabR") }
                }
            }
        }
        if r.dead { return }
        r.pos += r.v * dt
        let rfl = city.floorAt(r.pos.x, r.pos.y, r.pos.z) + 1.04 * r.T.scale, walkDown = onFoot && (target || r.active) && r.launched <= 0
        if walkDown && r.pos.y > rfl + 0.05 { r.v.y -= 30 * dt }
        floorFoe(r, walkDown || r.pos.y < 10 || (r.launched > 0 && r.v.y < -20) ? rfl : 10); if r.dead { return }
        r.gnd += ((walkDown && r.pos.y - rfl < 0.6 ? 1 : 0) - r.gnd) * min(1, dt * 8)
        r.hsp = r.v.hlen; r.wph += r.hsp * dt * fPI / 1.6
        if r.launched <= 0 { r.thrown = false }
        let ty = atan2(-rTo.x, -rTo.z), tp = asin(clampf(rTo.y, -1, 1))
        r.yaw = lerpAngle(r.yaw, ty, min(1, dt * 10)); r.pitch += (tp - r.pitch) * min(1, dt * 8)
        r.up = lerpf(r.up, L < 35 ? 1 : 0, expK(dt, 4))
        r.recoil = max(0, r.recoil - dt * 3.5); r.blocked = max(0, r.blocked - dt * 5)
        let rmz = clampf(simd_dot(r.v, V3(-sin(r.yaw), 0, -cos(r.yaw))) / 25, -1, 1), rmx = clampf(simd_dot(r.v, V3(cos(r.yaw), 0, -sin(r.yaw))) / 25, -1, 1)
        r.mz = lerpf(r.mz, rmz, min(1, dt * 6)); r.mx = lerpf(r.mx, rmx, min(1, dt * 6))
        var q = Q4(angle: r.yaw, axis: AX_Y) * Q4(angle: lerpf(r.pitch - fPI / 2, clampf(r.pitch, -0.5, 0.5) * 0.6 - 0.08 - 0.28 * r.mz, r.up), axis: AX_X)
        q = q * Q4(angle: -0.2 * r.mx * r.up, axis: AX_Z)
        if r.launched <= 0 { r.spin = settleSpin(r.spin, dt) }
        if r.spin != 0 { q = q * Q4(angle: r.spin, axis: AX_X) }
        r.node.simdPosition = r.pos; r.node.simdOrientation = q
        var o = FFPose()
        o.up = r.up; o.spd = clampf(r.v.len / 60, 0, 1); o.t = r.t; o.hurt = max(r.hurtT, r.stun > 0 ? 1 : 0); o.stance = L < 20 ? 1 : 0; o.guardOn = r.guardOn
        o.charge = r.charging > 0 ? 1 - r.charging / 0.9 : 0; o.move = r.move?.type; o.moveP = moveP(r); o.launched = r.launched > 0
        o.recoil = r.recoil; o.recoilTwist = r.recoilTwist; o.blocked = r.blocked; o.mz = r.mz * (1 - r.gnd); o.mx = r.mx * (1 - r.gnd)
        o.ground = r.gnd; o.walk = clampf(r.hsp / 4.6, 0, 1) * r.gnd; o.wph = r.wph; o.run = clampf((r.hsp - 5.5) / 4, 0, 1) * r.gnd
        r.body?.pose(o, dt: dt); r.body?.retarget(nil)
        if L > 700 { removeFoe(r); if r.kind == "rival" { rivalT = 6 } }
    }

    private func dragonPose(_ d: FFFoe, _ g: FFDragon, _ dt: Float) {
        var swL: Float = 0, swR: Float = 0, tailS: Float = 0
        if let m = d.move {
            let pr = moveP(d), def = m.def
            let s: Float = pr < def.wind ? smooth3(pr / def.wind) : pr < def.hit ? 1 - 2 * smooth3((pr - def.wind) / (def.hit - def.wind)) : -1 + smooth3((pr - def.hit) / (1 - def.hit))
            if m.type == "wingL" { swL = s } else if m.type == "wingR" { swR = s } else if m.type == "tail" { tailS = s }
        }
        let flap: Float = sin(time * (d.held ? 14 : d.move != nil ? 2.5 : 5) + d.ph), hurt2: Float = d.stun > 0 ? 0.5 : 0
        g.wl.simdOrientation = qEuler(V3(0, swL * 0.95, -flap * 0.55 * (1 - abs(swL)) - max(0, swL) * 0.6 + hurt2))
        g.wr.simdOrientation = qEuler(V3(0, -swR * 0.95, flap * 0.55 * (1 - abs(swR)) + max(0, swR) * 0.6 - hurt2))
        for (k, seg) in g.tail.enumerated() {
            let a: Float = tailS != 0 ? tailS * (0.35 + Float(k) * 0.12) : sin(time * (d.held ? 9 : 2.6) + Float(k) * 0.8 + d.ph) * (d.held ? 0.32 : 0.2)
            seg.simdOrientation = Q4(angle: a, axis: AX_Y)
        }
    }
    private func updateDragonFoe(_ d: FFFoe, _ dt: Float) {
        guard let g = d.dragon else { return }
        if d.held { holdFoe(d, dt); return }
        d.t += dt
        if d.stun > 0 || d.launched > 0 { d.vuln = 1.1 } else { d.vuln = max(0, d.vuln - dt) }
        var rTo = P - d.pos; let L = max(0.001, rTo.len); rTo /= L
        d.iframes = max(0, d.iframes - dt); d.hurtT = max(0, d.hurtT - dt * 2.5)
        if d.launched > 0 { tumble(d, dt); if d.dead { return } }
        else if d.stun > 0 { d.stun -= dt; d.v *= max(0, 1 - dt * 5) }
        else if d.move != nil { updateMove(d, PF, dt) }
        else {
            let rPerp = V3(-rTo.z, 0, rTo.x).norm
            var rDes: V3
            if L > 70 { rDes = rTo * (L > 160 ? 34 : 16); rDes.y = clampf(P.y + 14 - d.pos.y, -8, 8) }
            else { let want = clampf((L - d.rad - 7) * 3, -10, 26); rDes = rTo * want + rPerp * (sin(d.t * 0.7 + d.ph) * 10); rDes.y += clampf(P.y + 3 - d.pos.y, -10, 10) * 0.8 }
            d.v = simd_mix(d.v, rDes, V3(repeating: expK(dt, 2.2)))
            // fire breath at middle range
            let fwd = d.node.simdOrientation.act(V3(0, 0, -1)), mouth = d.node.simdPosition + d.node.simdOrientation.act(FFDragon.mouth)
            d.bt += dt
            if (d.active || d === rival) && !(playerBusy && d !== rival) && L > 16 && L < 170 && d.bt.truncatingRemainder(dividingBy: 5) < 1.7 {
                for _ in 0..<2 { fx.ember(mouth, fwd * 70 + V3(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)), 0.75, 3, 12) }
                let rel = P - mouth, along = simd_dot(rel, fwd)
                if PF.iframes <= 0 && along > 0 && along < 58 && (rel - fwd * along).len < 3.5 + along * 0.16 { hurt(14 * dt) }
            }
            // melee: one of four telegraphed attacks
            d.next -= dt
            if (d.active || d === rival) && (d === rival || !playerBusy) && L < d.rad + 10 && d.next <= 0 && PF.launched <= 0 {
                d.next = rnd(1.5, 2.6); let x = Float.random(in: 0..<1)
                startMove(d, x < 0.33 ? "wingL" : x < 0.66 ? "wingR" : x < 0.86 ? "tail" : "bite")
            }
        }
        if d.dead { return }
        d.pos += d.v * dt
        floorFoe(d, 14); if d.dead { return }
        if d.launched <= 0 { d.thrown = false }
        // face Samson; tumble when launched
        let look = (P - d.pos).norm
        let want = Q4(angle: atan2(-look.x, -look.z), axis: AX_Y) * Q4(angle: asin(clampf(look.y, -1, 1)), axis: AX_X)
        d.fq = simd_slerp(d.fq, want, expK(dt, d.move != nil ? 4 : 1.8))
        if d.launched <= 0 { d.spin = settleSpin(d.spin, dt) }
        var q = d.fq
        if d.spin != 0 { q = q * Q4(angle: d.spin, axis: AX_Z) }
        if d.recoil > 0 { q = q * Q4(angle: d.recoil * 0.3, axis: AX_Z) }; d.recoil = max(0, d.recoil - dt * 3)
        d.node.simdPosition = d.pos; d.node.simdOrientation = q
        dragonPose(d, g, dt)
        if L > 900 { removeFoe(d) }
    }

    private func updateCorpses(_ dt: Float) {
        var i = corpses.count - 1
        while i >= 0 {
            let c = corpses[i]; c.ct += dt
            if !c.cdown {
                c.cv.y -= 30 * dt; c.cv.x *= max(0, 1 - dt * 0.4); c.cv.z *= max(0, 1 - dt * 0.4)
                if c.kind == "dragon" || c.cv.len > 40 { city.carveAt(c.pos.x, c.pos.y, c.pos.z, 4) }
                c.pos += c.cv * dt
                c.cspin *= max(0, 1 - dt * 0.5)
                c.node.simdOrientation = c.node.simdOrientation * qEuler(c.cspin * dt)
                let big = c.kind == "dragon", fy = city.floorAt(c.pos.x, c.pos.y, c.pos.z) + (big ? 2.2 : 0.3)
                if c.pos.y <= fy {
                    c.pos.y = fy; c.cdown = true; fx.puff(V3(c.pos.x, fy, c.pos.z), big ? 12 : 5)
                    if big { let keep = P; P = c.pos; shockLand(c.pos.y - 2.2, 45); P = keep } else if (c.pos - P).len < 60 { shake = max(shake, 0.2) }
                    let ya: Float = atan2(c.cv.x, c.cv.z) + rnd(-0.5, 0.5)
                    c.crest = Q4(angle: ya, axis: AX_Y) * Q4(angle: big ? (Bool.random() ? fPI / 2 : -fPI / 2) : fPI / 2, axis: big ? AX_Z : AX_X)
                    c.cv = .zero
                }
            } else { c.node.simdOrientation = simd_slerp(c.node.simdOrientation, c.crest, expK(dt, 6)) }
            c.node.simdPosition = c.pos
            if let b = c.body { var o = FFPose(); o.t = c.ct; o.dead = 1; b.pose(o, dt: dt); b.retarget(nil) }
            if c.ct > 14 { c.node.removeFromParentNode(); corpses.remove(at: i) }
            i -= 1
        }
    }

    // MARK: Samson's pose and the camera
    private func poseHero(_ dt: Float, upTarget: Float, rHeld: Bool) {
        let w: Float = 7.5, z: Float = 0.9
        uprightVel += (w * w * (upTarget - uprightAmt) - 2 * z * w * uprightVel) * dt; uprightAmt = clampf(uprightAmt + uprightVel * dt, 0, 1); if uprightAmt == 0 || uprightAmt == 1 { uprightVel *= 0.5 }
        let mz = clampf(simd_dot(vel, V3(-sin(yaw), 0, -cos(yaw))) / 17, -1, 1), mx = clampf(simd_dot(vel, V3(cos(yaw), 0, -sin(yaw))) / 17, -1, 1)
        hmz += (mz - hmz) * min(1, dt * 5); hmx += (mx - hmx) * min(1, dt * 5)
        let yawRate = clampf(lerpAngle(0, yaw - prevYaw, 1) / max(dt, 0.001), -4, 4); prevYaw = yaw
        let pitchRate = clampf((pitch - prevPitch) / max(dt, 0.001), -3, 3); prevPitch = pitch
        let fastK = clampf(speed / 30, 0, 1)
        hturn += ((flying ? clampf(yawRate / 2.2, -1, 1) * fastK : 0) - hturn) * min(1, dt * 6)
        hpitch += ((flying ? clampf(pitchRate / 1.5, -1, 1) * fastK : 0) - hpitch) * min(1, dt * 5)
        bank += ((flying ? clampf(-yawRate * (0.3 + 0.22 * boostF), -1.25, 1.25) * clampf(speed / 25, 0.3, 1) : 0) - bank) * min(1, dt * 5)
        let dashK: Float = PF.dash > 0 ? 1.8 : 1
        let hoverLean: Float = duelOn ? clampf(pitch, -0.5, 0.5) * 0.6 - 0.1 - 0.26 * hmz * dashK : (-0.2 * hmz - 0.03) * (1 - groundAmt)
        let xRot = lerpf(pitch - fPI / 2, hoverLean, uprightAmt)
        var pos = P
        pos.y -= 0.1 * stLow
        let bobY: Float = sin(time * 2.1) * 0.05 * uprightAmt * (1 - groundAmt)
        let crouchY: Float = max(0.32 * min(1, landT), 0.46 * clampf(heroT / 0.45, 0, 1)) * groundAmt
        let stepY: Float = 0.05 * walkAmt * (1 - abs(cos(walkPh)))
        pos.y += bobY - crouchY - stepY
        var q = Q4(angle: yaw, axis: AX_Y) * Q4(angle: xRot, axis: AX_X)
        // bank (yaw-pitch-roll order, as the web version's 'YXZ' Euler)
        q = q * (Q4(angle: bank * (1 - uprightAmt), axis: AX_Y) * Q4(angle: -0.16 * hmx * uprightAmt * dashK * (1 - groundAmt), axis: AX_Z))
        if PF.spin != 0 { q = q * Q4(angle: PF.spin, axis: AX_X) }
        if let m = PF.move, state == "playing" {   // strikes turn the whole body: coil on the wind-up, hips through on the hit
            let d = m.def, pm = moveP(PF), hold: Float = min(0.94, d.hit + 0.16), ty = m.type
            let aW: Float = pm < d.wind ? smooth3(pm / d.wind) : pm < d.hit ? 1 - smooth3((pm - d.wind) / (d.hit - d.wind)) : 0
            let aS: Float = pm < d.wind ? 0 : pm < d.hit ? smooth3((pm - d.wind) / (d.hit - d.wind)) : pm < hold ? 1 : 1 - smooth3((pm - hold) / (1 - hold))
            let rightish = ty.hasSuffix("R") || ty.hasPrefix("smash") || ty.hasPrefix("rush") || ty.hasPrefix("launch") || ty.hasPrefix("hammer") || ty.hasPrefix("throw")
            let sd: Float = rightish ? 1 : ty.hasSuffix("L") ? -1 : 0, hv: Float = d.heavy ? 1.6 : 1, kick: Float = ty.hasPrefix("kick") ? 0.4 : 1
            q = q * Q4(angle: sd * (-0.26 * aW + 0.34 * aS) * hv * kick, axis: AX_Y)
            pos.y -= 0.1 * aW * hv * groundAmt; pos += dirFrom(yaw, 0) * ((0.28 * aS - 0.1 * aW) * hv)
        }
        do {
            let on: Float = (PF.dash > 0 && PF.pursuit == 0) || dodgeT > 0 ? 1 : 0, fw = V3(-sin(yaw), 0, -cos(yaw))
            let tf: Float = on > 0 ? PF.dashDir.x * fw.x + PF.dashDir.z * fw.z : 0, ts: Float = on > 0 ? PF.dashDir.x * -fw.z + PF.dashDir.z * fw.x : 0
            let kk = min(1, dt * (on > 0 ? 16 : 7)); dashAmt += (on - dashAmt) * kk; dashF += (tf - dashF) * kk; dashS += (ts - dashS) * kk
            if dashAmt > 0.01 { q = q * (Q4(angle: -0.32 * dashF * dashAmt, axis: AX_X) * Q4(angle: -0.42 * dashS * dashAmt, axis: AX_Z)) }
        }
        let rl: Float = (0.08 * runAmt + 0.2 * sprintAmt + 0.34 * superAmt) * groundAmt   // runner's lean from the feet
        if rl > 0.002 && state == "playing" { q = q * Q4(angle: -rl, axis: AX_X); pos += dirFrom(yaw, 0) * (sin(rl) * 1.04) }
        if state == "dying" || (state == "over" && deathDown) { q = Q4(angle: yaw, axis: AX_Y) * Q4(angle: deathTilt, axis: AX_X); if deathDown { pos.y = P.y } }
        PF.recoil = max(0, PF.recoil - dt * 3.5); PF.blocked = max(0, PF.blocked - dt * 5); victoryT = max(0, victoryT - dt); landT = max(0, landT - dt * 2.2)
        backAmt += ((backing || (duelOn && hmz < -0.35) ? 1 : 0) - backAmt) * min(1, dt * 5)
        var look: (Float, Float)? = nil
        do {
            var ly = camYaw, lp = camPitch + 0.12
            if duelOn, let r = rival { let d = r.pos - P; ly = atan2(-d.x, -d.z); lp = atan2(d.y, d.hlen) }
            let ay = lerpAngle(0, ly - yaw, 1), ap = lp - pitch * (1 - uprightAmt)
            let lf: Float = heroT <= 0 ? clampf((2.8 - abs(ay)) / 0.8, 0, 1) : 0
            if lf > 0 { look = (clampf(ay, -1.3, 1.3) * lf, clampf(ap, -0.65, 0.65) * lf) }
        }
        let hf = heldFoe()
        var o = FFPose()
        o.dashK = dashAmt; o.dashS = dashS; o.up = uprightAmt; o.spd = clampf(speed / 46, 0, 1); o.boost = boostF; o.t = time
        o.punch = !duelOn && punchT > 0 ? 1 - punchT / 0.34 : 0; o.side = punchSide
        o.hold = rHeld ? (hf?.lift == true ? 1 : 2) : carry != nil ? 1 : 0
        o.hurt = max(min(1, hitAmt * 1.2), PF.stun > 0 ? 1 : 0); o.mz = hmz; o.mx = hmx; o.turn = hturn; o.pitchUp = hpitch
        o.stance = duelOn ? 1 : 0; o.guardOn = duelOn && PF.guardOn; o.charge = duelOn ? clampf(chargeT / 0.9, 0, 1) : 0
        o.move = PF.move?.type; o.moveP = moveP(PF); o.launched = PF.launched > 0
        o.recoil = PF.recoil; o.recoilTwist = PF.recoilTwist; o.blocked = PF.blocked; o.ground = groundAmt; o.land = landT
        o.dead = state == "dying" || (state == "over" && deathDown) ? 1 : 0
        o.walk = walkAmt; o.wph = walkPh; o.run = runAmt; o.sprint = sprintAmt; o.superRun = superAmt; o.air = airAmt; o.hero = heroT; o.back = backAmt; o.look = look
        o.victory = !duelOn && PF.move == nil && carry == nil && !rHeld && uprightAmt > 0.6 ? min(1, victoryT * 2) : 0
        hero.node.simdPosition = pos; hero.node.simdOrientation = q
        hero.pose(o, dt: dt)
        // Mixamo clips over the procedural pose: the run, landings, hits, the hook and the throw
        let hsP = vel.hlen, up = uprightAmt * (state == "playing" ? 1 : 0)
        jogT += dt * clampf(hsP / 3.8, 0.5, 2.4)
        hitClipT = max(0, hitClipT - dt); knockClipT = max(0, knockClipT - dt); throwPoseT = max(0, throwPoseT - dt)
        if let lc = landClip { landClipT += dt; if lc.impact + landClipT > lc.dur || !onFoot { landClip = nil } }
        var L: [(FFClip?, Float, Float, Bool, Bool)] = []
        var shot: Float = 0
        if let m = PF.move, m.type == "hookR", let c = clips["hook"] { L.append((c, moveP(PF) * c.dur, up, false, false)); shot = up }
        else if throwPoseT > 0, let c = clips["throw"] { let ww = up * clampf(throwPoseT / 0.1, 0, 1); L.append((c, c.dur * (0.35 + 0.65 * (1 - throwPoseT / 0.5)), ww, false, false)); shot = ww }
        else if knockClipT > 0, let c = clips["hitKnock"] { let ww = up * clampf(knockClipT / 0.15, 0, 1); L.append((c, c.dur - knockClipT, ww, false, true)); shot = ww }
        else if hitClipT > 0, let c = clips["hitChest"] { let ww = up * clampf(hitClipT / 0.1, 0, 1); L.append((c, c.dur - hitClipT, ww, false, false)); shot = ww }
        else if let c = landClip { let rem = c.dur - c.impact - landClipT, ww = groundAmt * clampf(rem / 0.25, 0, 1) * clampf(landClipT / 0.04, 0, 1); L.append((c, c.impact + landClipT, ww, false, true)); shot = ww }
        let loops: Float = (1 - shot) * (PF.move != nil || PF.launched > 0 || heroT > 0 ? 0 : 1)
        L.append((clips["jog"], jogT, groundAmt * walkAmt * (1 - sprintAmt) * (duelOn ? 0 : 1) * loops * up, true, true))
        heroMix.mix(L)
        hero.retarget(heroMix)
        hero.node.simdPosition.y += clampf(heroMix.dy, -0.8, 0.3) * 0.9
    }

    private func updateCamera(_ dt: Float, held: FFFoe?, rHeld: Bool) {
        let playing = state == "playing"
        camUserT = max(0, camUserT - dt); lockSwingT = max(0, lockSwingT - dt)
        // lock-on: while you have deliberately locked someone (or picked a throw target), the camera settles behind Samson
        // looking at them; turning the view yourself overrides it
        let lt: FFFoe? = playing ? (duelOn && rival != nil && !(rival!.dead) && !(rival!.held) ? rival : lockOK(holdTgt) ? holdTgt : lockOK(farLock) ? farLock : nil) : nil
        if let lt, camUserT <= 0, lockSwingT > 0 || duelOn {
            let d = lt.pos - P, L = max(0.001, d.len), ty = atan2(-d.x, -d.z), tp = clampf(asin(clampf(d.y / L, -1, 1)) * 0.6 - 0.14, -0.7, 0.45)
            let k: Float = lockSwingT > 0 ? 8 : 1.6
            camYaw = lerpAngle(camYaw, ty, expK(dt, k)); camPitch += (tp - camPitch) * expK(dt, 3.5)
        }
        let duelCam = duelOn && rival != nil && !(rival!.dead)
        let back = dirFrom(camYaw, camPitch)
        if simd_length_squared(camPivot) == 0 || simd_length_squared(camPivot - P) > 900 { camPivot = P; camPivV = .zero }
        else if dt > 0 {   // critically damped follow (SmoothDamp)
            let st: Float = duelCam ? 0.1 : 0.06, o: Float = 2 / st, x: Float = o * dt
            let e: Float = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
            let d2 = camPivot - P, t3 = (camPivV + d2 * o) * dt
            camPivV = (camPivV - t3 * o) * e
            camPivot = P + (d2 + t3) * e
            camSpdS += (speed - camSpdS) * min(1, dt * 2.5)
            let lag = (camPivot - P).len, cap: Float = 2.5 + camSpdS * 0.03
            if lag > cap { camPivot = simd_mix(camPivot, P, V3(repeating: (lag - cap) / lag * expK(dt, 10))) }
        }
        camHoldA += ((held != nil ? 9 : carry != nil ? 3.5 : rHeld ? -1.6 : 0) - camHoldA) * min(1, dt * 2)
        camHoldY += ((held != nil ? 3 : rHeld ? -0.25 : 0) - camHoldY) * min(1, dt * 2)
        duelCamAmt += ((duelCam ? 1 : 0) - duelCamAmt) * min(1, dt * 1.2)
        let armT: Float = max(2.4, 5.6 + camHoldA), hT: Float = 1.15 + camHoldY, sdT: Float = 0.5
        let ek: Float = camSnap ? 1 : expK(dt, 3)
        camArmS += (armT - camArmS) * ek; camHS += (hT - camHS) * ek; camSideS += (sdT - camSideS) * ek
        var cp = camPivot - back * camArmS; cp.y += camHS
        cp += V3(cos(camYaw), 0, -sin(camYaw)) * camSideS
        // spring arm: only something actually between Samson and the camera pulls it in
        var head = camPivot; head.y += 0.8
        var fr: Float = 1
        if city.solidAt(head.x, head.y, head.z, 0.2) == nil {
            for k in 1...16 { let t: Float = Float(k) / 16; let q = head + (cp - head) * t; if city.solidAt(q.x, q.y, q.z, 0.15) != nil { fr = max(0.15, Float(k - 1) / 16); break } }
        }
        if camSnap { camArm = fr } else if fr < camArm - 0.08 { camArm += (fr - camArm) * min(1, dt * 10) } else if fr > camArm + 0.08 { camArm += (fr - camArm) * min(1, dt * 0.9) }
        cp = head + (cp - head) * camArm
        cp.y = max(cp.y, city.floorAt(cp.x, cp.y, cp.z) + 0.8)
        camSnap = false
        var look = camPivot + back * 14; look.y += 0.7
        camNode.simdPosition = cp
        camNode.simdLook(at: look, up: AX_Y, localFront: V3(0, 0, -1))
        if shake > 0 {   // a smooth, small shake on the view angle; half strength in fights so the view stays readable
            let a: Float = min(0.45, shake) * 0.018 * (duelCam ? 0.5 : 1), t = time
            camNode.simdOrientation = camNode.simdOrientation * Q4(angle: a * (sin(t * 37.1) * 0.6 + sin(t * 61.7) * 0.4), axis: AX_X) * Q4(angle: a * (sin(t * 43.3 + 1) * 0.6 + sin(t * 71.9) * 0.4), axis: AX_Y)
        }
        camKick = max(0, camKick - dt * 3)
        let f: Float = 62 + boostF * 12
        if abs(fov - f) > 0.05 { fov = f; camNode.camera?.fieldOfView = CGFloat(f) }
    }
}
