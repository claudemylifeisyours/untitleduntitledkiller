# Third-party code in Compass Music Player

Libraries that ship inside the app (`desktop/app/lib/`, copied into the installer as is). The web version loads the same
versions from cdnjs or jsDelivr; `desktop/make-page.js` swaps those addresses for the local files, so the desktop app never
loads code from a CDN.

| File | Library | Version | Licence | Used for |
|---|---|---|---|---|
| `lame.min.js` | [lamejs](https://github.com/zhuker/lamejs) (a JavaScript port of LAME) | 1.2.1 | **LGPL-3.0** | MP3 export in the converter, and the MP3 streaming copies for phones (bh-stream) |
| `mp4-muxer.js` | [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) | 5.1.3 | MIT | video export |
| `three.min.js`, `GLTFLoader.js`, `GLTFExporter.js` | [three.js](https://github.com/mrdoob/three.js) | r128 / 0.128.0 | MIT | the 3D CD case |
| `jszip.min.js` | [JSZip](https://github.com/Stuk/jszip) | 3.10.1 | MIT (or GPL-3.0) | zips |
| `jsQR.js` | [jsQR](https://github.com/cozmo/jsQR) | 1.4.0 | Apache-2.0 | reading QR codes |
| `qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 1.4.4 | MIT | making QR codes |

## lamejs (LGPL)

lamejs is LGPL-3.0, so it stays a separate, unmodified file (`desktop/app/lib/lame.min.js`, the official 1.2.1 build) that
the app loads at run time: in the page with a script tag (the converter), and for streaming copies as the text of a Web
Worker (`strmWorker` in index.html). Anyone can swap that file for their own build of lamejs. Its source and licence:
https://github.com/zhuker/lamejs (LAME itself: https://lame.sourceforge.io). Keep this note and the file unmodified when
updating it; a new version only needs the same `lamejs.Mp3Encoder(channels, rate, kbps)` interface.

## What uses the MP3 encoder

- **Streaming copies (bh-stream):** every song uploaded to the cloud that isn't an MP3 also gets a 192 kbps, 44.1 kHz stereo
  MP3 under `s:<key>`. Share links, the phone app and chats play it (iPhones can't play 32-bit float WAV); downloads always
  give the original. Songs already in the cloud get theirs in idle time.
- **Converter:** links, videos and audio files → MP3.

## Stem splitting (Split stems…)

- **htdemucs** (Hybrid Transformer Demucs, Demucs v4), MIT licence, Meta AI (Alexandre Défossez et al.): https://github.com/facebookresearch/demucs
- Desktop: the single-file ONNX export `htdemucs_fp16weights.onnx` from https://huggingface.co/adowu/htdemucs-onnx, pinned to revision
  `e6b688a9a9f977e2efaba79d0f18b9b0cfc606ea`, SHA-256 `d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a`. The Windows build
  downloads it and checks the hash (`.github/workflows/build-windows.yml`); it goes into the installer's resources and is never committed.
- Web and phone: the 21-piece browser export from https://huggingface.co/monteslu/htdemucs-web-onnx (MIT), pinned to revision
  `a4a57cc0cf707e5b9a3e6ad3c2c4b21fcbe608c1`; every piece's SHA-256 is in `page/stems-engine.js` and checked before it is cached.
- **ONNX Runtime** (MIT, Microsoft): `onnxruntime-node` 1.22.0 in the desktop app (DirectML on Windows), `onnxruntime-web` 1.20.1 from cdn.jsdelivr.net in the browser.
