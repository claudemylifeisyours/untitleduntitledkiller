import SwiftUI
import SceneKit
import UIKit

/// First Flight, native: a SceneKit view at the screen's full resolution with 2x multisampling at up to 120 frames a
/// second while a game runs (nothing is drawn behind the start and score cards), the console-style touch controls over
/// it, and the HUD. Opened from Compass Station.
struct FirstFlightView: UIViewRepresentable {
    func makeUIView(context: Context) -> FFGameView { FFGameView() }
    func updateUIView(_ v: FFGameView, context: Context) {}
}

/// The Compass Movie theme.
enum FFTheme {
    static let ground = UIColor(ffHex: "#06080c"), panel = UIColor(ffHex: "#0f131a"), text = UIColor(ffHex: "#eef3fa"), accent = UIColor(ffHex: "#78bcff")
    static let alarm = UIColor(ffHex: "#ff5a6e")
    static func font(_ s: CGFloat, bold: Bool = true) -> UIFont { UIFont(name: bold ? "Arial-BoldMT" : "ArialMT", size: s) ?? .systemFont(ofSize: s, weight: bold ? .bold : .regular) }
}

final class FFGameView: UIView {
    private var game: FFGame?
    private let scn = SCNView(frame: .zero, options: nil)
    private let controls = FFControlsView()
    private let hudView = FFHudView()
    private let loading = UILabel()
    private let startCard = FFCard(), overCard = FFCard()
    private var lastState = ""
    private let hLight = UIImpactFeedbackGenerator(style: .light), hMed = UIImpactFeedbackGenerator(style: .medium), hHeavy = UIImpactFeedbackGenerator(style: .heavy)

    init() {
        super.init(frame: .zero)
        backgroundColor = FFTheme.ground
        scn.backgroundColor = FFTheme.ground
        scn.antialiasingMode = .multisampling2X
        scn.preferredFramesPerSecond = 120
        scn.rendersContinuously = true
        scn.contentScaleFactor = UIScreen.main.nativeScale   // full native resolution
        scn.isUserInteractionEnabled = false
        addSubview(scn)
        addSubview(hudView)
        addSubview(controls)
        loading.text = "Loading First Flight"; loading.font = FFTheme.font(20); loading.textColor = FFTheme.text; loading.textAlignment = .center
        addSubview(loading)
        startCard.setup(title: "First Flight", lines: [
            "Fly over the island city, take on the rival, robot squads, alien raiders and dragons.",
            "Left thumb: move (push all the way to sprint, tap twice and hold for super speed). Right side: drag to look, tap an enemy to lock on.",
            "Jump (twice to take off), Hit (tap for a combo, hold to charge), Dodge (hold to guard), Grab and Throw. In the air, Jump comes down to land; twice slams down.",
            "Controllers work too: A jump, X hit, B dodge, Y grab, L1 fly, R1 lock, L2 sprint, R2 super speed."], button: "Begin") { [weak self] in self?.setRendering(true); self?.game?.start() }
        overCard.setup(title: "Final Score", lines: [], button: "Fly Again") { [weak self] in self?.setRendering(true); self?.game?.start() }
        addSubview(startCard); addSubview(overCard)
        startCard.isHidden = true; overCard.isHidden = true; controls.isHidden = true; hudView.isHidden = true
        [hLight, hMed, hHeavy].forEach { $0.prepare() }
        DispatchQueue.global(qos: .userInitiated).async {
            let g = FFGame()
            DispatchQueue.main.async { [weak self] in self?.attach(g) }
        }
    }
    required init?(coder: NSCoder) { fatalError() }

    private func attach(_ g: FFGame) {
        game = g
        controls.input = g.input
        g.onHud = { [weak self] h in DispatchQueue.main.async { self?.apply(h) } }
        scn.scene = g.scene
        scn.pointOfView = g.camNode
        scn.delegate = g
        scn.isPlaying = true
        loading.isHidden = true
        startCard.setBest(g.best)
        startCard.isHidden = false
    }

    /// The game draws (and runs) only while it is played or Samson is falling; behind the start and score cards it stops.
    private func setRendering(_ on: Bool) {
        if scn.rendersContinuously != on { scn.rendersContinuously = on }
        if scn.isPlaying != on { scn.isPlaying = on }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        scn.frame = bounds; controls.frame = bounds; hudView.frame = bounds; loading.frame = bounds
        for c in [startCard, overCard] { c.frame = bounds }
    }

    private func apply(_ h: FFHud) {
        let playing = h.state == "playing"
        if h.state != lastState {
            lastState = h.state
            startCard.isHidden = h.state != "ready"
            overCard.isHidden = h.state != "over"
            if h.state == "over" {
                overCard.setScore(h.score, best: h.best, stats: [("Buildings broken", h.stats.0), ("Dragons", h.stats.1), ("Car hits", h.stats.2), ("Rivals", h.stats.3)])
            }
            controls.isHidden = !playing; hudView.isHidden = !(playing || h.state == "dying")
            setRendering(playing || h.state == "dying")
            if !playing { controls.reset() }
        }
        hudView.apply(h)
        controls.setContext(holding: h.holding != nil || h.carrying, inAir: h.flying || !h.onFoot)
        switch h.haptic { case 1: hLight.impactOccurred(); case 2: hMed.impactOccurred(); case 3: hHeavy.impactOccurred(); default: break }
    }
}

// MARK: touch controls
/// Left half: a floating stick that appears where the thumb lands. Right half: drag to look, tap an enemy to lock on.
/// A diamond of four face buttons for the right thumb, and two small ones (Fly, Lock) above it. Nothing in the middle.
final class FFControlsView: UIView {
    weak var input: FFInput?
    private struct Btn { let id: String; let view: FFButtonView; var center: CGPoint = .zero; var r: CGFloat }
    private var btns: [Btn] = []
    private var btnTouch: [UITouch: Int] = [:]
    private var stickTouch: UITouch?, stickOrigin = CGPoint.zero
    private var lookTouch: UITouch?, lookStart = CGPoint.zero, lookPrev = CGPoint.zero, lookT0: TimeInterval = 0, lookMoved = false
    private var lastStickEnd: TimeInterval = -9, lastJump: TimeInterval = -9
    private let base = UIView(), knob = UIView()
    private let stickR: CGFloat = 62
    private let lookSens: Float = 0.0058

    override init(frame: CGRect) {
        super.init(frame: frame)
        isMultipleTouchEnabled = true
        for (id, label, r) in [("jump", "JUMP", CGFloat(36)), ("hit", "HIT", 36), ("dodge", "DODGE", 36), ("grab", "GRAB", 36), ("fly", "FLY", 25), ("lock", "LOCK", 25)] {
            let v = FFButtonView(label: label, radius: r); addSubview(v); btns.append(Btn(id: id, view: v, r: r))
        }
        base.layer.borderWidth = 2; base.layer.borderColor = FFTheme.text.withAlphaComponent(0.35).cgColor; base.backgroundColor = UIColor(white: 0, alpha: 0.18)
        base.frame.size = CGSize(width: stickR * 2, height: stickR * 2); base.layer.cornerRadius = stickR; base.isUserInteractionEnabled = false
        knob.frame.size = CGSize(width: 58, height: 58); knob.layer.cornerRadius = 29; knob.backgroundColor = FFTheme.text.withAlphaComponent(0.45); knob.isUserInteractionEnabled = false
        knob.layer.borderWidth = 1.5; knob.layer.borderColor = FFTheme.accent.withAlphaComponent(0.8).cgColor
        addSubview(base); addSubview(knob)
        base.alpha = 0.35; knob.alpha = 0.35
    }
    required init?(coder: NSCoder) { fatalError() }

    override func layoutSubviews() {
        super.layoutSubviews()
        let s = safeAreaInsets, W = bounds.width, H = bounds.height
        let d: CGFloat = 66, c = CGPoint(x: W - max(s.right, 16) - 30 - d, y: H - max(s.bottom, 12) - 26 - d)
        let pos: [String: CGPoint] = ["hit": CGPoint(x: c.x - d, y: c.y), "dodge": CGPoint(x: c.x + d, y: c.y), "jump": CGPoint(x: c.x, y: c.y + d), "grab": CGPoint(x: c.x, y: c.y - d),
                                      "fly": CGPoint(x: c.x - d - 6, y: c.y - d - 30), "lock": CGPoint(x: c.x + d + 6, y: c.y - d - 30)]
        for i in btns.indices { btns[i].center = pos[btns[i].id] ?? .zero; btns[i].view.center = btns[i].center }
        if stickTouch == nil { placeStick(restPoint(), CGPoint.zero) }
    }
    private func restPoint() -> CGPoint { CGPoint(x: max(safeAreaInsets.left, 16) + 40 + stickR, y: bounds.height - max(safeAreaInsets.bottom, 12) - 30 - stickR) }
    private func placeStick(_ o: CGPoint, _ k: CGPoint) { base.center = o; knob.center = CGPoint(x: o.x + k.x, y: o.y + k.y) }

    func setContext(holding: Bool, inAir: Bool) {
        btns.first { $0.id == "grab" }?.view.setLabel(holding ? "THROW" : "GRAB")
        btns.first { $0.id == "jump" }?.view.setLabel(inAir ? "LAND" : "JUMP")
        btns.first { $0.id == "fly" }?.view.setLabel(inAir ? "WALK" : "FLY")
    }

    func reset() {
        btnTouch.removeAll(); stickTouch = nil; lookTouch = nil
        for b in btns { b.view.setPressed(false) }
        if let i = input { i.lock.lock(); i.stick = .zero; i.sprint = false; i.boostArmed = false; i.guardHeld = false; i.hitHeld = false; i.lock.unlock() }
        placeStick(restPoint(), .zero); base.alpha = 0.35; knob.alpha = 0.35
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let inp = input else { return }
        for t in touches {
            let p = t.location(in: self), now = t.timestamp
            if let i = btns.firstIndex(where: { hypot($0.center.x - p.x, $0.center.y - p.y) < $0.r + 10 }), !btnTouch.values.contains(i) {
                btnTouch[t] = i; btns[i].view.setPressed(true)
                switch btns[i].id {
                case "jump": let dbl = now - lastJump < 0.32; lastJump = dbl ? -9 : now; inp.push(.jump(double: dbl))
                case "hit": inp.lock.lock(); inp.hitHeld = true; inp.lock.unlock(); inp.push(.hitDown)
                case "dodge": inp.lock.lock(); inp.guardHeld = true; inp.lock.unlock(); inp.push(.dodge)
                case "grab": inp.push(.grab)
                case "fly": inp.push(.fly)
                default: inp.push(.lock)
                }
                continue
            }
            if p.x < bounds.width / 2 && stickTouch == nil {
                stickTouch = t; stickOrigin = p; placeStick(p, .zero); base.alpha = 1; knob.alpha = 1
                if now - lastStickEnd < 0.3 { inp.lock.lock(); inp.boostArmed = true; inp.lock.unlock() }   // tap twice and hold: super speed
            } else if p.x >= bounds.width / 2 && lookTouch == nil {
                lookTouch = t; lookStart = p; lookPrev = p; lookT0 = now; lookMoved = false
            }
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard let inp = input else { return }
        for t in touches {
            let p = t.location(in: self)
            if t == stickTouch {
                var dx = p.x - stickOrigin.x, dy = p.y - stickOrigin.y
                let l = hypot(dx, dy)
                if l > stickR {   // the base follows the thumb when it runs past the edge
                    stickOrigin.x = p.x - dx / l * stickR; stickOrigin.y = p.y - dy / l * stickR; dx = dx / l * stickR; dy = dy / l * stickR
                }
                placeStick(stickOrigin, CGPoint(x: dx, y: dy))
                let v = SIMD2<Float>(Float(dx / stickR), Float(-dy / stickR))
                inp.lock.lock(); inp.stick = v; inp.sprint = simd_length(v) > 0.92; inp.lock.unlock()
            } else if t == lookTouch {
                let dx = Float(p.x - lookPrev.x), dy = Float(p.y - lookPrev.y); lookPrev = p
                if hypot(p.x - lookStart.x, p.y - lookStart.y) > 10 { lookMoved = true }
                inp.lock.lock(); inp.look += SIMD2<Float>(dx * lookSens, -dy * lookSens); inp.lock.unlock()
            }
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, tapOK: true) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, tapOK: false) }
    private func end(_ touches: Set<UITouch>, tapOK: Bool) {
        guard let inp = input else { return }
        for t in touches {
            if let i = btnTouch.removeValue(forKey: t) {
                btns[i].view.setPressed(false)
                if btns[i].id == "hit" { inp.lock.lock(); inp.hitHeld = false; inp.lock.unlock(); inp.push(.hitUp) }
                if btns[i].id == "dodge" { inp.lock.lock(); inp.guardHeld = false; inp.lock.unlock() }
            } else if t == stickTouch {
                stickTouch = nil; lastStickEnd = t.timestamp
                inp.lock.lock(); inp.stick = .zero; inp.sprint = false; inp.boostArmed = false; inp.lock.unlock()
                placeStick(restPoint(), .zero); base.alpha = 0.35; knob.alpha = 0.35
            } else if t == lookTouch {
                lookTouch = nil
                if tapOK && !lookMoved && t.timestamp - lookT0 < 0.3 { inp.push(.tap(t.location(in: self))) }
            }
        }
    }
}

/// A round, translucent chrome button.
final class FFButtonView: UIView {
    private let label = UILabel()
    private let grad = CAGradientLayer()
    init(label text: String, radius r: CGFloat) {
        super.init(frame: CGRect(x: 0, y: 0, width: r * 2, height: r * 2))
        isUserInteractionEnabled = false
        layer.cornerRadius = r; clipsToBounds = true
        grad.frame = bounds; grad.colors = [UIColor(white: 0.85, alpha: 0.34).cgColor, UIColor(white: 0.35, alpha: 0.26).cgColor, UIColor(white: 0.12, alpha: 0.3).cgColor]
        grad.locations = [0, 0.5, 1]; layer.addSublayer(grad)
        layer.borderWidth = 1.5; layer.borderColor = UIColor(white: 0.92, alpha: 0.55).cgColor
        label.text = text; label.font = FFTheme.font(r > 30 ? 13 : 11); label.textColor = FFTheme.text; label.textAlignment = .center
        label.frame = bounds; label.adjustsFontSizeToFitWidth = true; label.minimumScaleFactor = 0.7
        label.layer.shadowColor = UIColor.black.cgColor; label.layer.shadowOpacity = 0.8; label.layer.shadowRadius = 2; label.layer.shadowOffset = .zero
        addSubview(label)
        isAccessibilityElement = true; accessibilityLabel = text.capitalized
    }
    required init?(coder: NSCoder) { fatalError() }
    func setLabel(_ s: String) { if label.text != s { label.text = s; accessibilityLabel = s.capitalized } }
    func setPressed(_ on: Bool) {
        layer.borderColor = (on ? FFTheme.accent : UIColor(white: 0.92, alpha: 0.55)).cgColor
        transform = on ? CGAffineTransform(scaleX: 0.92, y: 0.92) : .identity
        alpha = on ? 1 : 0.92
    }
}

// MARK: HUD
final class FFHudView: UIView {
    private let score = UILabel(), scoreCap = UILabel()
    private let hpBar = FFBar(color: FFTheme.alarm), boostBar = FFBar(color: FFTheme.accent), foeBar = FFBar(color: FFTheme.alarm)
    private let hpCap = UILabel(), boostCap = UILabel(), foeCap = UILabel(), combo = UILabel(), status = UILabel()
    private let reticle = UIView(), lockDist = UILabel(), xhair = UIView()
    private let hurt = CAGradientLayer()
    private var lastScore = -1

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        hurt.type = .radial; hurt.colors = [UIColor(red: 0.9, green: 0.2, blue: 0.23, alpha: 0).cgColor, UIColor(red: 0.63, green: 0.12, blue: 0.14, alpha: 0.6).cgColor]
        hurt.locations = [0.45, 1]; hurt.startPoint = CGPoint(x: 0.5, y: 0.5); hurt.endPoint = CGPoint(x: 1, y: 1); hurt.opacity = 0
        layer.addSublayer(hurt)
        func cap(_ l: UILabel, _ t: String) { l.text = t; l.font = FFTheme.font(12); l.textColor = FFTheme.text.withAlphaComponent(0.85); shadow(l) }
        cap(scoreCap, "SCORE"); cap(hpCap, "HEALTH"); cap(boostCap, "BOOST"); cap(foeCap, "")
        score.font = FFTheme.font(34); score.textColor = FFTheme.text; shadow(score)
        combo.font = FFTheme.font(18); combo.textColor = FFTheme.accent; combo.textAlignment = .center; shadow(combo)
        status.font = FFTheme.font(14); status.textColor = FFTheme.text; status.textAlignment = .center; shadow(status)
        foeCap.textAlignment = .center
        reticle.frame.size = CGSize(width: 56, height: 56); reticle.layer.cornerRadius = 28; reticle.layer.borderWidth = 3; reticle.layer.borderColor = FFTheme.accent.cgColor
        reticle.layer.shadowColor = FFTheme.accent.cgColor; reticle.layer.shadowOpacity = 0.7; reticle.layer.shadowRadius = 6; reticle.layer.shadowOffset = .zero
        lockDist.font = FFTheme.font(13); lockDist.textColor = FFTheme.accent; lockDist.textAlignment = .center; shadow(lockDist)
        xhair.frame.size = CGSize(width: 12, height: 12); xhair.layer.cornerRadius = 6; xhair.layer.borderWidth = 1.5; xhair.layer.borderColor = FFTheme.text.withAlphaComponent(0.55).cgColor
        for v in [score, scoreCap, hpCap, boostCap, foeCap, combo, status, lockDist, hpBar, boostBar, foeBar, reticle, xhair] as [UIView] { addSubview(v) }
    }
    required init?(coder: NSCoder) { fatalError() }
    private func shadow(_ l: UILabel) { l.layer.shadowColor = UIColor.black.cgColor; l.layer.shadowOpacity = 0.85; l.layer.shadowRadius = 4; l.layer.shadowOffset = .zero }

    override func layoutSubviews() {
        super.layoutSubviews()
        let s = safeAreaInsets, W = bounds.width
        hurt.frame = bounds
        let left = max(s.left, 12) + 56   // clear of the back button
        scoreCap.frame = CGRect(x: left, y: 8, width: 200, height: 16); score.frame = CGRect(x: left, y: 22, width: 260, height: 40)
        let right = W - max(s.right, 12) - 180
        hpCap.frame = CGRect(x: right, y: 10, width: 180, height: 16); hpBar.frame = CGRect(x: right, y: 28, width: 180, height: 10)
        boostCap.frame = CGRect(x: right, y: 44, width: 180, height: 16); boostBar.frame = CGRect(x: right, y: 62, width: 180, height: 10)
        foeCap.frame = CGRect(x: W / 2 - 130, y: 10, width: 260, height: 16); foeBar.frame = CGRect(x: W / 2 - 120, y: 28, width: 240, height: 10)
        combo.frame = CGRect(x: W / 2 - 200, y: 44, width: 400, height: 24); status.frame = CGRect(x: W / 2 - 220, y: 68, width: 440, height: 20)
        xhair.center = CGPoint(x: W / 2, y: bounds.height / 2)
    }

    func apply(_ h: FFHud) {
        if h.score != lastScore { lastScore = h.score; score.text = NumberFormatter.localizedString(from: NSNumber(value: h.score), number: .decimal) }
        hpBar.value = CGFloat(h.hp / 100); boostBar.value = CGFloat(h.boost / 100)
        hpBar.fill.backgroundColor = h.hp < 30 ? FFTheme.alarm : UIColor(ffHex: "#d8e2ee")
        foeCap.isHidden = h.foeName == nil; foeBar.isHidden = h.foeName == nil
        if let n = h.foeName { foeCap.text = n.uppercased(); foeBar.value = CGFloat(h.foeHp) }
        combo.text = h.combo >= 2 ? "\(h.combo) HITS   \(h.comboDmg) DAMAGE" : nil
        status.text = h.holding ?? (h.carrying ? "CARRYING: HIT OR THROW TO HURL IT" : nil)
        CATransaction.begin(); CATransaction.setDisableActions(true); hurt.opacity = Float(h.hurt); CATransaction.commit()
        if let p = h.lock { reticle.isHidden = false; reticle.center = p; lockDist.isHidden = h.lockFar == nil; lockDist.text = h.lockFar; lockDist.frame = CGRect(x: p.x - 60, y: p.y + 30, width: 120, height: 18) }
        else { reticle.isHidden = true; lockDist.isHidden = true }
        xhair.isHidden = h.duel || h.state != "playing"
        for (t, p, big) in h.popups { popup(t, p, big) }
    }

    private func popup(_ text: String, _ p0: CGPoint, _ big: Bool) {
        let l = UILabel(); l.text = text; l.font = FFTheme.font(big ? 30 : 20); l.textColor = big ? FFTheme.text : FFTheme.accent; l.textAlignment = .center; shadow(l)
        l.sizeToFit()
        let p = p0.x < 0 ? CGPoint(x: bounds.width / 2, y: bounds.height * (big ? 0.3 : 0.36)) : p0
        l.center = p; addSubview(l)
        UIView.animate(withDuration: big ? 1.3 : 0.8, delay: big ? 0.3 : 0, options: [.curveEaseOut]) { l.alpha = 0; l.center.y -= big ? 20 : 44 } completion: { _ in l.removeFromSuperview() }
    }
}

final class FFBar: UIView {
    let fill = UIView()
    var value: CGFloat = 1 { didSet { setNeedsLayout() } }
    init(color: UIColor) {
        super.init(frame: .zero)
        backgroundColor = UIColor(white: 1, alpha: 0.18); layer.cornerRadius = 5; clipsToBounds = true
        fill.backgroundColor = color; addSubview(fill)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() { super.layoutSubviews(); fill.frame = CGRect(x: 0, y: 0, width: bounds.width * max(0, min(1, value)), height: bounds.height) }
}

// MARK: start and game-over cards
final class FFCard: UIView {
    private let panel = UIView(), stack = UIStackView(), title = UILabel(), big = UILabel(), bestL = UILabel(), go = UIButton(type: .custom)
    private var action: (() -> Void)?
    private let goGrad = CAGradientLayer()

    func setup(title t: String, lines: [String], button: String, action a: @escaping () -> Void) {
        action = a
        backgroundColor = UIColor(white: 0, alpha: 0.45)
        panel.backgroundColor = FFTheme.panel.withAlphaComponent(0.94); panel.layer.cornerRadius = 14; panel.layer.borderWidth = 1; panel.layer.borderColor = FFTheme.accent.withAlphaComponent(0.35).cgColor
        addSubview(panel)
        stack.axis = .vertical; stack.spacing = 8; stack.alignment = .fill
        panel.addSubview(stack)
        title.text = t; title.font = FFTheme.font(30); title.textColor = FFTheme.text
        stack.addArrangedSubview(title)
        big.font = FFTheme.font(40); big.textColor = FFTheme.accent; big.isHidden = true
        stack.addArrangedSubview(big)
        for s in lines {
            let l = UILabel(); l.text = s; l.font = FFTheme.font(14, bold: false); l.textColor = FFTheme.text.withAlphaComponent(0.9); l.numberOfLines = 0
            stack.addArrangedSubview(l)
        }
        bestL.font = FFTheme.font(13); bestL.textColor = FFTheme.text.withAlphaComponent(0.7)
        stack.addArrangedSubview(bestL)
        // the silver main button
        go.setTitle(button, for: .normal); go.titleLabel?.font = FFTheme.font(18); go.setTitleColor(UIColor(ffHex: "#0b0e14"), for: .normal)
        go.layer.cornerRadius = 10; go.clipsToBounds = true; go.layer.borderWidth = 1; go.layer.borderColor = UIColor(white: 1, alpha: 0.8).cgColor
        goGrad.colors = [UIColor(ffHex: "#f4f6f9").cgColor, UIColor(ffHex: "#c3cad3").cgColor, UIColor(ffHex: "#9aa3ae").cgColor]
        go.layer.insertSublayer(goGrad, at: 0)
        go.heightAnchor.constraint(equalToConstant: 50).isActive = true
        go.addTarget(self, action: #selector(tap), for: .touchUpInside)
        stack.setCustomSpacing(14, after: bestL)
        stack.addArrangedSubview(go)
    }
    @objc private func tap() { action?() }
    func setBest(_ b: Int) { bestL.text = b > 0 ? "Best score: " + NumberFormatter.localizedString(from: NSNumber(value: b), number: .decimal) : nil; bestL.isHidden = b <= 0 }
    func setScore(_ s: Int, best b: Int, stats: [(String, Int)]) {
        big.isHidden = false; big.text = NumberFormatter.localizedString(from: NSNumber(value: s), number: .decimal)
        for v in stack.arrangedSubviews where v.tag == 7 { v.removeFromSuperview() }
        let row = UIStackView(); row.axis = .horizontal; row.distribution = .fillEqually; row.spacing = 10; row.tag = 7
        for (k, v) in stats {
            let l = UILabel(); l.numberOfLines = 2; l.textColor = FFTheme.text; l.font = FFTheme.font(13, bold: false)
            l.text = "\(v)\n\(k)"; row.addArrangedSubview(l)
        }
        if let i = stack.arrangedSubviews.firstIndex(of: big) { stack.insertArrangedSubview(row, at: i + 1) }
        setBest(b)
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        let w = min(520, bounds.width - 48)
        let fit = stack.systemLayoutSizeFitting(CGSize(width: w - 48, height: UIView.layoutFittingCompressedSize.height), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel)
        let h = min(bounds.height - 24, fit.height + 40)
        panel.frame = CGRect(x: (bounds.width - w) / 2, y: (bounds.height - h) / 2, width: w, height: h)
        stack.frame = CGRect(x: 24, y: 20, width: w - 48, height: h - 40)
        stack.layoutIfNeeded()
        goGrad.frame = go.bounds
    }
}
