# Brief: the sounds of Compass

**Compass Music Player** is a desktop music app (Windows) for artists and listeners. You browse projects and albums, and every album is also a CD: the app has a 3D CD case you can open, a disc you can take out, and a CD Player screen where you load a disc and it plays.

The look is **Y2K chrome tech**: silver plastic, brushed metal, glossy keys, like a 2000s Discman, a silver PS2 or a chrome flip phone. The buttons on screen are drawn as raised keys that press in. **The sounds are what make those keys feel real.**

## What you're making

The sounds of one physical object: a high-quality portable CD player. Every sound should feel like it comes from the same device, held in your hands:

- **Buttons** are small plastic keys with a firm, short travel. Satisfying, never clicky-cheap, never loud.
- **The disc** is a motor and a laser: spin-up, little servo chirps, spin-down.
- **The case/lid** is a hinge and a latch.
- **Alerts** are what the player's tiny LCD would beep: rare, short, polite.

People will hear the button and tick sounds hundreds of times a day. Those must stay pleasant on the thousandth press: short, soft attack, no harsh highs, no ringing.

Avoid: game/UI "bleeps", sci-fi whooshes, phone notification tones, anything musical in key (the app is playing someone's music at the same time), and anything with reverb.

References: a Sony Discman D-series lid and keys, a car CD changer loading a disc, the PS2 disc tray. The placeholders in `placeholders/` have the right timing but are synthesized, so they sound fake. Your job is to make them sound real.

## Each sound

### button-press-click.wav (Buttons, about 0.10 s)
When: Any ordinary button pressed (a small plastic key going down).
Feel: A small, firm plastic key going down and bottoming out. Dry, short, a little "thock" in the body. Not a mouse click, not a typewriter.

### menu-select-tick.wav (Buttons, about 0.06 s)
When: Choosing a tab, a sidebar item or one option of a set (lighter than a button).
Feel: Lighter and shorter than the button click. A rocker or jog switch moving one notch. You hear this a lot (tabs, sidebar, options), so it must never get tiring.

### switch-on.wav (Buttons, about 0.12 s)
When: A switch turned on.
Feel: A slide switch moving to ON: two tiny clicks close together, the second slightly brighter.

### switch-off.wav (Buttons, about 0.12 s)
When: A switch turned off.
Feel: The same switch moving to OFF: the mirror of switch-on, the second click slightly duller.

### play-press.wav (Play, pause and skip, about 0.30 s)
When: The Play key on the player.
Feel: The Play key on a 2000s Discman: key press, then the faint start of the motor and laser servo waking up.

### pause-press.wav (Play, pause and skip, about 0.10 s)
When: The Pause key.
Feel: The Pause key: a key press, maybe the smallest hint of the motor easing off. No beep.

### track-skip.wav (Play, pause and skip, about 0.15 s)
When: Next or previous song.
Feel: Next / previous track: a quick key press with a tiny electronic tick as the laser jumps.

### cd-tray-open.wav (Disc and case, about 0.70 s)
When: The CD case / lid opening.
Feel: The CD lid unlatching and swinging open: latch click, short mechanical whirr, the lid settling at the top.

### cd-tray-close.wav (Disc and case, about 0.65 s)
When: The CD case / lid closing.
Feel: The lid closing: short movement, then a satisfying latch snap.

### disc-load-spin-up.wav (Disc and case, about 1.20 s)
When: A disc going in and spinning up before it plays.
Feel: A disc going in and spinning up: seating click, the motor ramping up, a couple of soft servo chirps as it finds the track. This is the signature sound of the app; make it feel good.

### disc-eject-spin-down.wav (Disc and case, about 0.95 s)
When: A disc spinning down and coming out.
Feel: The disc spinning down and popping up: motor winding down, then the release clunk.

### error-beep.wav (Alerts, about 0.35 s)
When: Something could not be done.
Feel: The player refusing: a short, polite two-note low beep, like an LCD player's "NO DISC". Never harsh.

### task-done-chime.wav (Alerts, about 0.30 s)
When: An export, download or upload finished.
Feel: A finished export/upload/download: a small, bright two-note confirmation. Pleasant, not a phone notification.

## Delivery

Exact file names, WAV 48 kHz / 24-bit, mono, starting within 5 ms, peak at or below -3 dBFS. Full specs and how to test in the app are in `README.md`. Put finished files in `new-sounds/`.
