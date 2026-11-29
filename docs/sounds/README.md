# Compass Music Player: sound effects

These are the sounds of Compass Music Player: its buttons, the CD and its case. Right now they are **placeholders**, synthesized by the app. Your recordings replace them.

- `PROMPT.md`: what you're making and how each sound should feel. Read this first.
- `placeholders/`: the current placeholder sounds, one file per sound, already named correctly. Listen to them for timing; don't copy their character.
- `new-sounds/`: **put your finished sounds here**, using exactly the same file names.
- `sound-list.csv`: the same list as below, for a spreadsheet.

## The sounds

| File name | Group | What it's for | Placeholder length | Good length |
|---|---|---|---|---|
| `button-press-click.wav` | Buttons | Any ordinary button pressed (a small plastic key going down) | 0.10 s | 0.05–0.25 s |
| `menu-select-tick.wav` | Buttons | Choosing a tab, a sidebar item or one option of a set (lighter than a button) | 0.06 s | 0.03–0.19 s |
| `switch-on.wav` | Buttons | A switch turned on | 0.12 s | 0.06–0.28 s |
| `switch-off.wav` | Buttons | A switch turned off | 0.12 s | 0.06–0.28 s |
| `play-press.wav` | Play, pause and skip | The Play key on the player | 0.30 s | 0.15–0.55 s |
| `pause-press.wav` | Play, pause and skip | The Pause key | 0.10 s | 0.05–0.25 s |
| `track-skip.wav` | Play, pause and skip | Next or previous song | 0.15 s | 0.07–0.32 s |
| `cd-tray-open.wav` | Disc and case | The CD case / lid opening | 0.70 s | 0.35–1.15 s |
| `cd-tray-close.wav` | Disc and case | The CD case / lid closing | 0.65 s | 0.33–1.08 s |
| `disc-load-spin-up.wav` | Disc and case | A disc going in and spinning up before it plays | 1.20 s | 0.60–1.90 s |
| `disc-eject-spin-down.wav` | Disc and case | A disc spinning down and coming out | 0.95 s | 0.47–1.52 s |
| `error-beep.wav` | Alerts | Something could not be done | 0.35 s | 0.17–0.62 s |
| `task-done-chime.wav` | Alerts | An export, download or upload finished | 0.30 s | 0.15–0.55 s |

The **group** matters: people can switch each group off in Settings › Sounds (Buttons, Play/pause/skip, Disc and case, Alerts), or all sounds at once. So a sound should never be the only signal that something happened.

## File specs

| | |
|---|---|
| Format | **WAV**, uncompressed PCM (OGG or MP3 also load, but send WAV) |
| Sample rate | **48 kHz** (44.1 kHz is fine) |
| Bit depth | **24-bit** (16-bit is fine) |
| Channels | **Mono**. Stereo only if the stereo is part of the sound (for example the lid opening across). |
| Peak | No higher than **-3 dBFS**. No clipping. |
| Loudness | Matched to each other by ear: a button click and the disc load should feel like the same device. As a guide, short clicks peak around -8 to -6 dBFS, motor sounds around -10 dBFS, alerts around -14 dBFS. The app sets the overall volume (Settings › Sounds › Volume). |
| Start | The sound starts **within 5 ms** of the file's start. No silence before it: buttons must feel instant. |
| End | Fade out naturally; trim the tail once it's below about -60 dBFS. No long reverb tails. |
| Length | See "Good length" above. Buttons are short because people press them quickly, often many times in a row. |
| Size | Under 300 KB each (that's plenty at these lengths). |
| Effects | Dry, close, like you're holding the player. No room reverb, no music, no voice. |

## Names: the rule that makes it work

The app looks for each sound **by its file name**. Use exactly the names in the table (lower case, hyphens, `.wav`). If a file is missing, the app keeps using its placeholder for that one sound, so you can deliver them one at a time.

Want two versions of one sound? Name the spare `button-press-click (alt).wav`; only the exact name is used, so it won't get picked up by mistake.

## How a new sound gets into the app

1. Make the sound and save it with its exact file name.
2. **Hear it in the app yourself, no build needed:** in Compass, open Settings › Sounds › Custom sounds › **Open folder**, copy your file in, then restart Compass. Your file replaces the placeholder right away, on your computer only.
3. When it's right, put it in `new-sounds/` in this folder, zip the whole folder, and send it back.
4. The files are then added to the app's built-in `sounds/` folder and ship to everyone with the next update. Until then everyone else hears the placeholder.

Checklist before sending:
- [ ] Exact file names from the table
- [ ] WAV, 48 kHz (or 44.1), 24-bit (or 16), mono
- [ ] Starts within 5 ms, no clipping, peak at or below -3 dBFS
- [ ] Tried in Compass through the Custom sounds folder
