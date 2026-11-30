// Compass on the phone (/app): the desktop Music Player, laid out for a phone. Listening and downloading only (no uploads, no CD Creator):
// Library (digital albums, local albums, projects and folders from your cloud library), Search, the CD Player (viewer), Store and your account.
// Themes follow the desktop (Movie, Crystal, Red Bitch, Green Dickhead, Unnamed Bitch or Classic), light or dark, read from your profile (you can change them here too).
// Playing (bh-stream): songs play from their MP3 streaming copy (s:<key>) when the desktop has made one (plinks); downloads and
// zips always get the original, and an MP3 original is saved as a WAV made in the browser (src/wav.js).
import { wavBytes, mp3Rate, toWav } from './wav.js';
import { E2E_PAGE } from './e2e-page.js'; // bh-web-messages: shared/e2e.js as a page script (window.CompassE2E), made by scripts/e2e-page.mjs
import { inkGuardJS } from './inkguard.js'; // bh-contrast: text checks the background it sits on
import { callsWebJS } from './calls-web.js'; // voice and video calls in the browser and on the phone (src/calls-web.js)
export const mobilePage = cfg => `<!doctype html><html lang="en" data-skin="crystal" data-tone="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b0b0c"><meta name="apple-mobile-web-app-capable" content="yes">
<title>Compass</title>
<style>
/* ---------- themes (same names as the desktop) ---------- */
:root { --safe-b: env(safe-area-inset-bottom, 0px); --ok: #3ccf7a; --r: 16px;
  --bg: #0b0b0c; --bgimg: none; --panel: #151517; --panel2: #1e1e21; --line: #2a2a2e; --ink: #f4f4f2; --ink2: #b9b9bd; --ink3: #808086; --acc: #f4f4f2; --onacc: #0b0b0c;
  --btn: #1e1e21; --btnhi: transparent; --btnsh: none; --bar: rgba(11,11,12,.94); --glass: none; }
html[data-skin="classic"][data-tone="light"] { --bg: #ececea; --panel: #fff; --panel2: #e2e2e0; --line: #d4d4d1; --ink: #121214; --ink2: #45454a; --ink3: #7a7a80; --acc: #121214; --onacc: #fff; --btn: #e2e2e0; --bar: rgba(236,236,234,.94); }
html[data-skin="crystal"] { --bg: #10152a; --bgimg: radial-gradient(120% 70% at 10% 0%, rgba(125,162,255,.35), transparent 60%), radial-gradient(90% 60% at 100% 30%, rgba(231,182,255,.22), transparent 60%), linear-gradient(180deg, #1b2236, #0b0f1d);
  --panel: rgba(255,255,255,.07); --panel2: rgba(255,255,255,.11); --line: rgba(255,255,255,.14); --ink: #eef2ff; --ink2: rgba(230,236,255,.8); --ink3: rgba(214,222,250,.6); --acc: #7da2ff; --onacc: #0b1020;
  --btn: rgba(255,255,255,.12); --btnhi: rgba(255,255,255,.35); --btnsh: 0 8px 24px -12px rgba(0,0,0,.6); --bar: rgba(20,26,46,.72); --glass: blur(22px) saturate(1.5); }
html[data-skin="crystal"][data-tone="light"] { --bg: #e8edfb; --bgimg: radial-gradient(120% 70% at 10% 0%, rgba(125,162,255,.45), transparent 60%), radial-gradient(90% 60% at 100% 30%, rgba(231,182,255,.45), transparent 60%), linear-gradient(180deg, #eef2fd, #dfe5f7);
  --panel: rgba(255,255,255,.55); --panel2: rgba(255,255,255,.7); --line: rgba(40,60,110,.14); --ink: #141a2c; --ink2: rgba(20,26,44,.75); --ink3: rgba(20,26,44,.55); --acc: #3d63d8; --onacc: #fff;
  --btn: rgba(255,255,255,.7); --btnhi: #fff; --bar: rgba(238,242,253,.78); }
html[data-skin="dk"] { --bg: #0b0f17; --bgimg: radial-gradient(100% 50% at 50% -10%, rgba(120,140,170,.25), transparent 70%), linear-gradient(180deg, #121722, #07090e);
  --panel: #131821; --panel2: #1b212d; --line: #2a3140; --ink: #e8f0fa; --ink2: rgba(232,240,250,.86); --ink3: rgba(222,233,247,.66); --acc: #c9ced6; --onacc: #0b0f17;
  --btn: linear-gradient(180deg, #3a4150, #1a1f29); --btnhi: rgba(255,255,255,.28); --btnsh: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(0,0,0,.5), 0 3px 8px -3px rgba(0,0,0,.8); --bar: rgba(11,15,23,.92); }
html[data-skin="dk"][data-tone="light"] { --bg: #d6dbe2; --bgimg: radial-gradient(100% 50% at 50% -10%, rgba(255,255,255,.95), transparent 70%), linear-gradient(180deg, #e6e9ee, #c3c9d2);
  --panel: #eef0f3; --panel2: #dfe3e9; --line: #b8c0cb; --ink: #10151f; --ink2: #333b48; --ink3: #5d6675; --acc: #10151f; --onacc: #fff;
  --btn: linear-gradient(180deg, #ffffff, #cfd5dc); --btnhi: #fff; --btnsh: inset 0 1px 0 #fff, 0 1px 0 #9aa3ae, 0 3px 6px -3px rgba(30,45,70,.45); --bar: rgba(214,219,226,.92); }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; } html, body { margin: 0; height: 100%; background: var(--bg); background-image: var(--bgimg); background-attachment: fixed; color: var(--ink); font: 15px/1.4 Arial, Helvetica, sans-serif; overscroll-behavior: none; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; } [hidden] { display: none !important; }
#view { position: fixed; inset: 0 0 calc(66px + var(--safe-b)) 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 120px; }

/* ---------- header, chips, sort row ---------- */
.top { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; } .top h1 { margin: 0; font-size: 21px; font-weight: 800; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.logo svg { width: 30px; height: 30px; } .logo { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; flex: none; }
.ib { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); flex: none; } .ib:active { transform: scale(.94); }
.chips { display: flex; gap: 8px; overflow-x: auto; margin: -8px -16px -14px; padding: 8px 16px 30px; scroll-padding-inline: 16px; scrollbar-width: none; } /* room above and below so the chips' shadows aren't cut off */
@media (min-width: 900px) { .chips { margin: -10px -8px -16px; padding: 10px 8px 30px; } /* owner: room for the chips' drop shadow: the row scrolls sideways, so anything outside its padding is clipped into a box */ } /* next to the sidebar: don't slide under it */ .chips::-webkit-scrollbar { display: none; }
.chip { flex: none; height: 34px; padding: 0 15px; border-radius: 17px; background: var(--btn); box-shadow: var(--btnsh); color: var(--ink2); font-weight: 700; font-size: 13.5px; -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); } .chip.on { background: var(--acc); color: var(--onacc); }
.sortrow { display: flex; align-items: center; justify-content: space-between; margin: 0 0 12px; color: var(--ink2); font-size: 13.5px; font-weight: 700; } .sortrow button { display: inline-flex; align-items: center; gap: 6px; height: 32px; }
/* ---------- cards ---------- */
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px 14px; }
.card { position: relative; min-width: 0; text-align: left; } .card .art { position: relative; display: block; width: 100%; aspect-ratio: 1; border-radius: var(--r); background: var(--panel2) center/cover; box-shadow: 0 12px 26px -16px rgba(0,0,0,.7); overflow: hidden; }
.card .meta { display: grid; grid-template-columns: minmax(0, 1fr) 28px; align-items: start; margin-top: 8px; } .card b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 14.5px; line-height: 1.25; }
.card small, .row small { display: flex; align-items: center; gap: 4px; color: var(--ink3); font-size: 12.5px; margin-top: 2px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.more { width: 28px; height: 28px; display: grid; place-items: center; color: var(--ink2); border-radius: 8px; }
.pbtn { position: absolute; right: 8px; bottom: 8px; width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; color: #fff; background: rgba(30,30,32,.72); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); }
.aw { position: relative; } .coll { display: grid !important; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 6px; padding: 8px; background: var(--panel) !important; } .coll i { display: block; border-radius: 9px; background: var(--panel2) center/cover; min-height: 0; }
.list { display: flex; flex-direction: column; gap: 4px; } .row { display: grid; grid-template-columns: 58px minmax(0, 1fr) 28px; gap: 12px; align-items: center; padding: 5px 0; text-align: left; } .row .art { width: 58px; height: 58px; border-radius: 10px; background: var(--panel2) center/cover; overflow: hidden; display: block; } .row .art.coll { padding: 3px; gap: 2px; } .row .art.coll i { border-radius: 3px; } .row b { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 14.5px; }
.seal { color: var(--ok); flex: none; vertical-align: -2px; } .pin { flex: none; opacity: .8; }
.dlb { position: absolute; left: 8px; top: 8px; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: rgba(0,0,0,.45); color: #fff; }
/* ---------- sealed digital albums: a new copy arrives wrapped; its owner taps Open album once (that is when the sale counts) ---------- */
.art.sealed { position: relative; overflow: hidden; } .art.sealed::before { content: ''; position: absolute; inset: 0; background: inherit; background-size: cover; filter: brightness(.5) saturate(.6); }
.sealwrap { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; background: linear-gradient(125deg, rgba(255,255,255,.2) 0%, rgba(255,255,255,0) 26%, rgba(255,255,255,0) 58%, rgba(255,255,255,.13) 72%, rgba(255,255,255,0) 86%), linear-gradient(180deg, rgba(6,8,12,.08), rgba(6,8,12,.34)); box-shadow: inset 0 0 0 1px rgba(238,243,250,.26), inset 0 1px 0 rgba(255,255,255,.35); transition: opacity .6s ease, transform .7s cubic-bezier(.2,.7,.2,1); }
.sealwrap::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 15%; margin-top: -7.5%; background: linear-gradient(180deg, #fbfcfd 0%, #e2e7ec 46%, #b9c1cb 52%, #dfe4e9 100%); box-shadow: 0 1px 0 rgba(0,0,0,.35), 0 -1px 0 rgba(255,255,255,.5), 0 6px 14px -6px rgba(0,0,0,.6); opacity: .92; } /* the silver band round the case */
.sealtag { position: absolute; left: 8px; top: 8px; z-index: 1; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 13px; background: rgba(6,8,12,.84); color: #eef3fa; border: 1px solid rgba(120,188,255,.55); font: 700 12.5px/1 Arial, sans-serif; letter-spacing: .02em; white-space: nowrap; box-shadow: 0 4px 10px -4px rgba(0,0,0,.7); }
.sealtag::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #78bcff; box-shadow: 0 0 6px #78bcff; }
.row .art .sealtag { display: none; } .sealtxt { color: #78bcff; font-weight: 700; } html[data-tone="light"] .sealtxt { color: #1f6fd6; }
.openkey { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-width: 230px; height: 58px; padding: 0 30px; border-radius: 29px; color: #0b0f17; font: 700 18.5px/1 Arial, sans-serif; letter-spacing: .01em; cursor: pointer;
  background: linear-gradient(180deg, #ffffff 0%, #f1f4f7 22%, #d4dae1 48%, #b7bfc9 51%, #dbe0e6 80%, #f7f9fb 100%); border: 1px solid #6f7884; box-shadow: inset 0 1px 0 #fff, inset 0 -2px 3px rgba(0,0,0,.18), 0 0 0 1px rgba(0,0,0,.35), 0 10px 24px -10px rgba(0,0,0,.8); transition: transform .15s ease, filter .15s ease; }
.openkey svg { width: 22px; height: 22px; } .openkey:active:not(:disabled) { transform: scale(.97); filter: brightness(.94); } .openkey:disabled { opacity: .7; cursor: default; } .openkey:focus-visible { outline: 3px solid #78bcff; outline-offset: 3px; }
html[data-tone="light"] .openkey { border-color: #5d6675; box-shadow: inset 0 1px 0 #fff, inset 0 -2px 3px rgba(0,0,0,.14), 0 1px 0 #6f7884, 0 8px 18px -8px rgba(28,40,60,.55); }
.alb .sealnote { max-width: 360px; margin: 12px auto 0 !important; font-size: 15px; line-height: 1.45; color: var(--ink2); } .alb .sealhead { margin-top: 8px !important; font-size: 15px; }
.alb.opening .sealwrap { opacity: 0; transform: scale(1.06); } .alb.opening .art.sealed::before { filter: none; transition: filter .7s ease; } .alb.opening .openkey, .alb.opening .sealnote, .alb.opening .sealhead { opacity: 0; transition: opacity .35s ease; }
.alb .songs.reveal li, .alb .acts.reveal { animation: sealIn .45s ease-out both; } .alb .songs.reveal li { animation-delay: calc(var(--i, 0) * 45ms + 80ms); } @keyframes sealIn { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .sealwrap, .alb.opening .art.sealed::before, .alb.opening .openkey { transition: none !important; } .alb.opening .sealwrap { transform: none; } .alb .songs.reveal li, .alb .acts.reveal { animation: none; } }
/* ---------- album / project page ---------- */
.back { display: inline-flex; align-items: center; gap: 4px; color: var(--ink2); margin-bottom: 8px; height: 36px; font-weight: 700; } .phead { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; } .phead .back { margin-bottom: 0; } .cvth { width: 34px; height: 34px; border-radius: 8px; background-size: cover; background-position: center; display: block; box-shadow: 0 0 0 1px var(--line); }
.alb { text-align: center; } .alb .plogo { display: block; max-width: min(55vw, 200px); max-height: 64px; object-fit: contain; margin: 0 auto 8px; } .pw-logo { display: block; max-width: 240px; max-height: 72px; object-fit: contain; margin: 0 0 8px; } .alb .art { width: min(70vw, 300px); aspect-ratio: 1; margin: 4px auto 16px; border-radius: 18px; background: var(--panel2) center/cover; box-shadow: 0 24px 50px -24px #000; display: block; } .alb h2 { margin: 0; font-size: 22px; } .alb p { margin: 4px 0; color: var(--ink2); }
.acts { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin: 16px 0 10px; }
.acts { align-items: center; gap: 14px; } /* same keys as the desktop app: round CD key with the Compass logo, round white play */
.acts.pacts { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 10px; } .pacts > .pa-l, .pacts > .pa-r { display: flex; align-items: center; gap: 10px; } .pacts .rkey, .pacts .rplay { flex-shrink: 0; } .pacts > .pa-l { justify-content: flex-end; } .pacts > .pa-r { justify-content: flex-start; } .acts.pacts .rkey.cdk { padding: 0 13px 0 10px; gap: 5px; font-size: 14px; } @media (max-width: 350px) { .acts.pacts .rkey.cdk span { display: none; } .acts.pacts .rkey.cdk { width: 48px; padding: 0; justify-content: center; } } /* very narrow phones: the CD key is round */ /* the project's keys: Play stays in the middle */
.pdw h3 { margin-bottom: 2px; } .pdw .pdw-sub { margin: 0 8px 12px; opacity: .7; font-size: 16px; font-weight: 600; } .pdw .pdw-b { margin: 0 0 6px; } .pdw-f { display: flex; align-items: center; gap: 14px; width: 100%; padding: 14px 8px; border: 0; border-radius: 12px; background: none; color: inherit; font: 600 17px/1.2 Arial, sans-serif; text-align: left; cursor: pointer; } .pdw-f:active { background: rgba(127,127,127,.15); } .pdw-f small { margin-left: auto; opacity: .6; font-size: 15px; }
.pdw-cov { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; } .pdw-cov button { position: relative; aspect-ratio: 1; border: 0; border-radius: 10px; background: rgba(127,127,127,.2) center/cover no-repeat; cursor: pointer; } .pdw-cov i { position: absolute; left: 6px; bottom: 6px; padding: 2px 7px; border-radius: 99px; background: rgba(0,0,0,.6); color: #fff; font: 700 11px Arial, sans-serif; font-style: normal; } .pdw-none { opacity: .7; margin: 8px 0 14px; } .pdw-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; } .pdw-t { position: relative; min-width: 0; } .pdw-tb { display: flex; flex-direction: column; align-items: stretch; gap: 6px; width: 100%; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; text-align: center; } .pdw-ic { position: relative; display: grid; place-items: center; aspect-ratio: 1; border-radius: 10px; background: rgba(127,127,127,.16); color: var(--acc, #78bcff); } .pdw-ic small { position: absolute; left: 7px; top: 5px; font: 700 12px Arial, sans-serif; color: var(--ink3); } .pdw-tb b { font: 600 13px/1.25 Arial, sans-serif; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; } .pdw-td { position: absolute; right: 5px; top: 5px; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: rgba(0,0,0,.45); color: #fff; cursor: pointer; } .pdw-td svg { width: 16px; height: 16px; } .pdw-ic.pdw-dic { background: none; } .pdw-disc { position: absolute; inset: 4%; border-radius: 50%; background-color: #c9ced6; background-size: cover; background-position: center; -webkit-mask: radial-gradient(circle, transparent 0 9%, #000 9.5%); mask: radial-gradient(circle, transparent 0 9%, #000 9.5%); box-shadow: 0 6px 14px -6px rgba(0,0,0,.55); } .pdw-disc::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle, transparent 0 15%, rgba(255,255,255,.55) 15.5% 16.5%, transparent 17%), conic-gradient(from 30deg, rgba(255,255,255,.28), transparent 18%, rgba(255,255,255,.18) 40%, transparent 58%, rgba(255,255,255,.25) 78%, transparent); mix-blend-mode: screen; } .pdw-dic small { z-index: 1; left: 2px; top: 0; } .pdw-t.on .pdw-ic.pdw-dic { outline: none; } .pdw-dic::before { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 3px solid transparent; } .pdw-t.on .pdw-dic::before { border-color: var(--acc, #2f6fd6); } #sheet > div.pdw-re { animation: none; } .pdw-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 36px; } .pdw-selb { padding: 6px 16px; min-height: 0; font-size: 15px; } .pdw-bar { position: sticky; bottom: 0; display: flex; gap: 10px; padding: 10px 0 4px; } .pdw-bar:empty { display: none; } .pdw-bar .btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.pdw-ck { position: absolute; right: 6px; top: 6px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; border: 2px solid #fff; background: rgba(0,0,0,.35); color: #fff; font: 700 14px Arial, sans-serif; } .pdw-ck svg { width: 14px; height: 14px; } .on > .pdw-ck, .on .pdw-ck { background: var(--acc, #2f6fd6); border-color: var(--acc, #2f6fd6); }
.pdw-cov button.on, .pdw-t.on .pdw-ic { outline: 3px solid var(--acc, #2f6fd6); outline-offset: 2px; } .picking .pdw-tb, .pdw-cov.picking button { -webkit-touch-callout: none; user-select: none; } .pdw-up { display: inline-flex; align-items: center; gap: 8px; }
.rkey, .rplay { display: inline-grid; place-items: center; border-radius: 50%; border: 0; cursor: pointer; transition: transform .2s cubic-bezier(.3,1.6,.5,1), box-shadow .15s; -webkit-tap-highlight-color: transparent; }
.rkey { width: 48px; height: 48px; color: #e8edf4; background: linear-gradient(180deg, #2a3039, #161a20); box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 0 0 1px rgba(255,255,255,.06), 0 6px 16px -6px rgba(0,0,0,.7); }
.rkey.cdk { width: auto; height: 48px; padding: 0 20px 0 14px; border-radius: 999px; display: inline-flex; align-items: center; gap: 9px; font: 700 15px/1 Arial, sans-serif; letter-spacing: .02em; } .nptop .cdk.npcd { height: 40px; padding: 0 15px 0 11px; gap: 7px; font-size: 14px; } /* Now Playing: the same CD pill as the album page, a size smaller */ /* the desktop's CD pill: Compass logo + CD */
.rplay { width: 60px; height: 60px; color: #0b0d11; background: linear-gradient(180deg, #ffffff, #dfe3e8); box-shadow: inset 0 -2px 0 rgba(0,0,0,.08), 0 8px 20px -8px rgba(0,0,0,.6); }
.rplay svg { margin-left: 2px; } .rplay[data-on="true"] svg { margin-left: 0; } .rkey:active, .rplay:active { transform: scale(.92); }
html[data-tone="light"] .rkey { color: #2b3038; background: linear-gradient(180deg, #ffffff, #e6e9ee); box-shadow: inset 0 1px 0 #fff, 0 0 0 1px rgba(0,0,0,.08), 0 6px 14px -8px rgba(20,30,45,.45); } html[data-tone="light"] .rplay { color: #fff; background: linear-gradient(180deg, #2a3039, #12161c); }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 44px; padding: 0 20px; border-radius: 22px; background: var(--acc); color: var(--onacc); font-weight: 700; } .btn.ghost { background: var(--btn); color: var(--ink); box-shadow: var(--btnsh); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); } .btn:active { transform: scale(.97); } .btn[disabled] { opacity: .5; }
.songs { list-style: none; margin: 10px 0 0; padding: 0; text-align: left; } .songs li { display: grid; grid-template-columns: minmax(0, 1fr) 36px; align-items: center; border-bottom: 1px solid var(--line); }
.songs li > :is(button, .psd):first-child { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 12px 2px; text-align: left; min-width: 0; } .songs li b { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; }
.songs li span { color: var(--ink3); text-align: right; }
/* the playing song, like the desktop: a raised row, the title in the play colour, little moving bars in place of the number, and a small nudge when it starts */
:root { --play: var(--acc); } html[data-skin="dk"] { --play: #78bcff; } html[data-skin="dk"][data-tone="light"] { --play: #1f6fd6; }
.songs li { transition: background-color .25s ease, box-shadow .25s ease; } .songs li.on { border-radius: 12px; } .songs li > :is(button, .psd):first-child { padding-left: 8px; }
.songs li.on { background: linear-gradient(145deg, color-mix(in srgb, var(--ink) 10%, transparent), color-mix(in srgb, var(--ink) 4%, transparent)); box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 22%, transparent), inset 0 -1px 0 color-mix(in srgb, #000 16%, transparent), 0 6px 16px -10px rgba(0,0,0,.45); border-bottom-color: transparent; }
.songs li.on b { color: var(--play) !important; }
.songs li.on > button:first-child > span:first-child { position: relative; color: transparent; }
.songs li.on > button:first-child > span:first-child::after { content: ''; position: absolute; right: 1px; top: 50%; width: 15px; height: 14px; margin-top: -7px; background: linear-gradient(var(--play), var(--play)) 0 100% / 3px 40% no-repeat, linear-gradient(var(--play), var(--play)) 6px 100% / 3px 90% no-repeat, linear-gradient(var(--play), var(--play)) 12px 100% / 3px 60% no-repeat; animation: rowEq .9s ease-in-out infinite; }
.songs li.on.paused > button:first-child > span:first-child::after { animation-play-state: paused; }
@keyframes rowEq { 0%, 100% { background-size: 3px 40%, 3px 90%, 3px 60%; } 33% { background-size: 3px 95%, 3px 45%, 3px 80%; } 66% { background-size: 3px 60%, 3px 70%, 3px 30%; } }
@media (prefers-reduced-motion: reduce) { .songs li.on > button:first-child > span:first-child::after { animation: none; } } .songs li.on b { color: var(--acc); } .songs li.wait { opacity: .45; } .songs .sdl { width: 36px; height: 36px; display: grid; place-items: center; color: var(--ink3); }
.disc-h { display: flex; align-items: center; gap: 8px; margin: 22px 2px 2px; font-weight: 800; font-size: 15px; text-align: left; } .disc-h svg { width: 18px; height: 18px; } .disc-play { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); } .disc-play:active { transform: scale(.9); } /* compact, quiet disc headers: small caps label, a small disc key without a plate, and a hairline */
.disc-h { gap: 6px; margin: 14px 2px 0; padding: 0 0 4px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); border-bottom: 1px solid var(--line); }
.disc-h + .songs { margin-top: 0; } .disc-play { width: 24px; height: 24px; margin-left: -3px; background: none !important; box-shadow: none !important; color: var(--ink3); } .disc-play svg { width: 15px; height: 15px; } .disc-play:active { opacity: .6; } /* tap the disc to play that disc */ .disc-h small { color: var(--ink3); font-weight: 400; font-size: 12.5px; }
.upl { color: #f5a623; font-size: 12px; font-weight: 400; white-space: nowrap; }
/* ---------- sheet (the ⋯ menu, settings) ---------- */
/* the small name / confirm dialog (Rename, New folder, Delete…) on phones: its wide-screen look lives in the min-width: 900px block */
@media (max-width: 899.98px) { #fdlg { position: fixed; inset: 0; z-index: 60; display: flex; align-items: flex-start; justify-content: center; padding: calc(12vh + var(--safe-t, 0px)) 14px 14px; background: rgba(0,0,0,.55); } #fdlg[hidden] { display: none; }
  .fdlg-box { width: min(520px, 100%); padding: 18px 18px 18px; border-radius: 22px; border: 1px solid var(--line); background-color: var(--bg); background-image: var(--bgimg); box-shadow: 0 30px 70px -25px #000; }
  .fdlg-box .cvm-h { display: flex; align-items: center; gap: 12px; } .fdlg-box .cvm-h h2 { flex: 1; margin: 0; font-size: 21px; } .fdlg-box p { margin: 12px 0 0; color: var(--ink2); font-size: 16px; line-height: 1.45; }
  .fdlg-in { display: block; width: 100%; height: 52px; margin-top: 16px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 700 18px Arial, Helvetica, sans-serif; } .fdlg-in:focus { outline: 2px solid var(--acc); }
  .fdlg-box .cvm-foot { display: flex; gap: 10px; margin-top: 18px; } .fdlg-box .cvm-foot .grow { display: none; } .fdlg-box .cvm-foot .btn { flex: 1; height: 50px; font-size: 16px; justify-content: center; } .fdlg-box .btn.bad { background: linear-gradient(180deg, #ff6a6a, #c42727); color: #fff; } }
#sheet { position: fixed; inset: 0; z-index: 40; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; } #sheet > div { width: 100%; max-width: 560px; margin: 0 auto; padding: 8px 10px calc(14px + var(--safe-b)); border-radius: 20px 20px 0 0; background: var(--panel); background-color: var(--bg); background-image: var(--bgimg); box-shadow: 0 -10px 40px rgba(0,0,0,.4); max-height: 82vh; overflow-y: auto; animation: up .22s ease-out; }
@keyframes up { from { transform: translateY(30px); opacity: .4; } }
#sheet h3 { margin: 10px 8px 6px; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink3); } #sheet .si { display: flex; align-items: center; gap: 12px; width: 100%; height: 50px; padding: 0 10px; border-radius: 12px; font-weight: 700; text-align: left; } .si > svg { width: 20px; height: 20px; flex: none; } /* every menu icon the same size, so the labels line up */ #sheet .si:active { background: var(--panel2); } #sheet .si.on::after { content: '✓'; margin-left: auto; color: var(--acc); } #sheet .si-r { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; color: var(--ink3); font-weight: 400; } #sheet .si-r small { font-size: 14px; } #sheet .si-r svg { width: 15px; height: 15px; } #sheet .si.on:has(.si-r)::after { margin-left: 10px; }
/* paid checkout (bh-charts): the buy step in the sheet: the Turnstile check, then Stripe Checkout */
#sheet .buy { padding: 8px 18px calc(18px + var(--safe-b)); } .buy-top { display: flex; gap: 14px; align-items: center; margin: 4px 0 10px; } .buy-art { width: 76px; height: 76px; border-radius: 10px; flex: none; background: var(--panel2) center/cover; }
.buy-top b { display: block; font-size: 19px; } .buy-top small { color: var(--ink2); font-size: 14px; } .buy-price { margin: 6px 0 0; font-size: 24px; font-weight: 700; } .buy-price small { font-size: 13px; color: var(--ink2); font-weight: 400; }
.buy-fine { color: var(--ink2); font-size: 14.5px; margin: 0 0 4px; line-height: 1.45; } .buy-cf { min-height: 72px; display: flex; justify-content: center; align-items: center; margin: 10px 0 4px; } #sheet .buy .btn { width: 100%; margin-top: 8px; }
.buy-msg { color: #ff8a8a; font-weight: 700; margin: 8px 0 0; } .buy-msg:empty { display: none; } html[data-tone="light"] .buy-msg { color: #b3261e; }
#sheet .grab { width: 40px; height: 5px; border-radius: 3px; background: var(--line); margin: 2px auto 6px; }
/* ---------- bh-onboard: first-visit walkthrough (start) ---------- above the page, bars and sheets (40); under toasts (50) */
#walk { position: fixed; inset: 0; z-index: 45; display: grid; place-items: center; padding: 16px 16px calc(16px + var(--safe-b)); background: rgba(0,0,0,.55); }
html[data-tone="light"] #walk { background: rgba(20,26,38,.4); } #walk[hidden] { display: none; }
.wk-card { transition: opacity .18s ease; } .wk-card.wk-fade { opacity: 0; transition-duration: .12s; } @media (prefers-reduced-motion: reduce) { .wk-card { transition: none; } }
.wk-card { width: min(420px, 100%); max-height: calc(100dvh - 32px); overflow-y: auto; padding: 18px 20px 16px; border-radius: 22px; border: 1px solid var(--line); background-color: var(--bg); background-image: var(--bgimg); color: var(--ink); box-shadow: 0 24px 60px -20px rgba(0,0,0,.6); text-align: left; }
.wk-top { display: flex; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 700; color: var(--ink2); }
.wk-dots { display: flex; gap: 6px; } .wk-dots i { width: 22px; height: 5px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 22%, transparent); } .wk-dots i.was { background: color-mix(in srgb, var(--ink) 50%, transparent); } .wk-dots i.on { background: var(--ink); }
.wk-ic { width: 56px; height: 56px; margin: 18px 0 10px; border-radius: 16px; display: grid; place-items: center; background: var(--panel2); color: var(--ink); } .wk-ic svg { width: 30px; height: 30px; }
.wk-card h2 { margin: 0 0 8px; font-size: 24px; line-height: 1.2; color: var(--ink); } .wk-card p { margin: 0; font-size: 16.5px; line-height: 1.5; color: var(--ink); }
.wk-act { margin-top: 14px; }
.wk-foot { display: flex; align-items: center; gap: 8px; margin-top: 20px; } .wk-grow { flex: 1; } .wk-foot .btn { height: 44px; }
.wk-skip { height: 44px; padding: 0 10px; font-weight: 700; color: var(--ink2); }
/* ---------- bh-onboard: first-visit walkthrough (end) ---------- */
.tic { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; overflow: hidden; flex: none; box-shadow: inset 0 0 0 1px rgba(128,128,128,.4); } .tic svg { width: 70%; height: 70%; } .sw { display: inline-flex; gap: 3px; } .sw i { width: 14px; height: 14px; border-radius: 50%; border: 1px solid rgba(128,128,128,.4); }
/* ---------- mini player + bottom tabs ---------- */
#mini { position: fixed; left: 8px; right: 8px; bottom: calc(72px + var(--safe-b)); z-index: 6; display: grid; grid-template-columns: 44px minmax(0, 1fr) 40px 40px; gap: 8px; align-items: center; height: 54px; padding: 5px 6px 5px 5px; border-radius: 27px; background: var(--bar); box-shadow: 0 10px 30px -10px rgba(0,0,0,.6); border: 1px solid var(--line); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); overflow: hidden; }
.getapp { display: none; } @media (min-width: 900px) { html:not(.is-phone):not(.side-off) .getapp:not([hidden]) { display: flex; position: fixed; left: 12px; bottom: 96px; width: calc(var(--side, 240px) - 24px); align-items: center; gap: 9px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 700 14px/1.2 Arial, sans-serif; cursor: pointer; z-index: 30; } .getapp:hover { border-color: var(--hl); } }
#mini { grid-template-columns: 44px minmax(0, 1fr) 40px 40px 40px; } #mini.remote { border-color: color-mix(in srgb, #3ddc97 55%, var(--line)); } .hubon { color: #3ddc97 !important; } html[data-tone="light"] .hubon, html[data-tone="light"] #np .hubbar { color: #0b7a49 !important; } #mini .hubon { display: flex !important; align-items: center; gap: 4px; font-weight: 700; } #mini .hubon svg { width: 13px; height: 13px; flex: none; } /* bh-connect: Playing on another device */
#np .hubbar { margin-top: auto; display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 46px; border-radius: 14px; border: 0; background: color-mix(in srgb, #3ddc97 18%, var(--panel2)); color: #3ddc97; font: 700 15px Arial, sans-serif; } .si .hubon { margin-left: auto; font-weight: 700; }
#mini .disc { width: 44px; height: 44px; border-radius: 50%; background: var(--panel2) center/cover; position: relative; } #mini .disc::after { content: ''; position: absolute; inset: 40%; border-radius: 50%; background: var(--bar); } #mini.live .disc { animation: spin 6s linear infinite; } @keyframes spin { to { transform: rotate(360deg); } }
#mini .mt { text-align: left; min-width: 0; } #mini b { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; } #mini small { font-size: 12px; color: var(--ink3); display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#mini .ib { width: 40px; height: 40px; border-radius: 50%; background: none; box-shadow: none; } #mini .ring { --p: 0; width: 44px; height: 44px; border-radius: 50%; padding: 2.5px; background: conic-gradient(var(--ink) calc(var(--p) * 1%), color-mix(in srgb, var(--ink) 16%, transparent) 0); } #mini .ring .disc { width: 39px; height: 39px; display: block; } /* song progress: a ring around the cover */
nav { position: fixed; left: 0; right: 0; bottom: 0; height: calc(66px + var(--safe-b)); padding-bottom: var(--safe-b); display: grid; grid-template-columns: repeat(3, 1fr); align-items: center; background: var(--bar); border-top: 1px solid var(--line); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); z-index: 5; }
nav > :is([data-go="search"], [data-go="account"]) { display: none; } /* phones: search and your profile live in the top bar; the bottom bar is Library, the disc in the middle, Store */
.side-x { display: none; } .top .me-btn { width: 38px; height: 38px; padding: 0; overflow: hidden; border-radius: 50%; background: none !important; box-shadow: 0 0 0 1px var(--line) !important; border: 0 !important; } .me-btn .av, .me-btn img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
nav button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; height: 100%; font-size: 10.5px; color: var(--ink3); font-weight: 700; } nav button.on { color: var(--ink); } nav .mid svg { width: 44px; height: 44px; } nav .mid span { display: none; }
/* ---------- wide screens (the web app on a computer): the bottom bar becomes a sidebar ---------- */
@media (max-width: 899px) { .side-x { display: none !important; } }
html.is-phone .side-x { display: none !important; } .side-x[hidden] { display: none !important; }
@media (hover: none) and (pointer: coarse) and (max-width: 1100px) { .side-x { display: none !important; } } /* touch phones, also in a browser's "Desktop site" mode */ /* phones (also in Request Desktop Website, ~980 px wide): no sidebar toggle */
@media (min-width: 900px) {
  :root { --side: 232px; } html.side-off { --side: 0px; } html.side-off nav { display: none !important; }
  html #cd { left: var(--side); } /* the CD Player keeps the sidebar next to it, like the desktop app */
  .side-x { position: fixed; z-index: 40; top: 18px; left: calc(var(--side) - 46px); width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px; color: var(--ink3); background: none; border: 0; cursor: pointer; } .side-x:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); }
  html.side-off #view { padding-left: max(56px, calc((100vw - var(--side)) / 2 - 560px)) !important; } /* the Show sidebar tab never covers the page */
  html.side-off .side-x { left: 12px; top: 50%; transform: translateY(-50%); width: 26px; height: 56px; border-radius: 0 10px 10px 0; background: var(--panel); box-shadow: 0 6px 18px -8px rgba(0,0,0,.5); }
  nav > :is([data-go="search"], [data-go="account"]) { display: flex !important; } nav { top: 0; bottom: 0; right: auto; width: var(--side); height: auto; padding: 22px 14px; display: flex; flex-direction: column; align-items: stretch; gap: 4px; border-top: 0; border-right: 1px solid var(--line); }
  nav button { flex-direction: row; justify-content: flex-start; gap: 14px; height: 48px; padding: 0 14px; border-radius: 12px; font-size: 15px; color: var(--ink2); }
  nav button svg { width: 22px; height: 22px; flex: none; }
  nav button:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
  nav button.on { background: color-mix(in srgb, var(--ink) 11%, transparent); color: var(--ink); }
  nav .mid svg { width: 22px; height: 22px; } nav .mid span { display: inline; } /* the CD Player is an ordinary item here */
  #view { left: var(--side); bottom: 0; padding-bottom: 140px; padding-left: max(28px, calc((100vw - var(--side)) / 2 - 560px)) !important; padding-right: max(28px, calc((100vw - var(--side)) / 2 - 560px)) !important; }
  #mini { left: calc(var(--side) + (100vw - var(--side)) / 2) !important; bottom: 20px; width: min(620px, calc(100vw - var(--side) - 48px)); transform: translateX(-50%); height: 62px; border-radius: 31px; grid-template-columns: 50px minmax(0, 1fr) 44px 44px 44px; }
  #mini .ring { width: 50px; height: 50px; } #mini .ring .disc { width: 45px; height: 45px; } #mini b { font-size: 15px; } #mini small { font-size: 13px; } #mini .ib svg { width: 24px; height: 24px; }
  .grid { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)) !important; gap: 26px 20px; }
  .card b { font-size: 15.5px; } .card small, .row small { font-size: 13.5px; }
  .pbtn { width: 44px; height: 44px; right: 10px; bottom: 10px; border-radius: 50%; } .pbtn svg { width: 22px; height: 22px; }
  .ib { width: 42px; height: 42px; } .ib svg { width: 21px; height: 21px; }
  .chip { height: 38px; padding: 0 18px; font-size: 14.5px; border-radius: 19px; }
  #cd, #np { left: var(--side); }
  #sheet { left: var(--side); align-items: center; } #sheet > div { border-radius: 20px; max-width: 480px; }
}
/* ---------- CD Player (viewer) ---------- */
#cd { position: fixed; inset: 0; z-index: 20; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; background: var(--bg); background-image: radial-gradient(120% 80% at 50% 20%, rgba(255,255,255,.08), transparent 70%), var(--bgimg); color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; padding-bottom: calc(180px + var(--safe-b)); touch-action: none; }
#cd .x { position: absolute; top: calc(12px + env(safe-area-inset-top, 0px)); left: 12px; } #cd .dsel { position: absolute; top: calc(12px + env(safe-area-inset-top, 0px)); right: 12px; display: flex; gap: 8px; }
#cd.grid-on > * { flex-shrink: 0; } /* nothing squeezes when there are many discs */
#cd.grid-on { justify-content: flex-start; padding: calc(12px + env(safe-area-inset-top, 0px)) 16px calc(150px + var(--safe-b)); overflow-y: auto; touch-action: pan-y; }
.cdg-top { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 1100px; } #cd .cdg-top .x { position: static; } .cdg-h { font-size: 20px; } .grow { flex: 1; }
.cdg-tools { display: flex; gap: 8px; width: 100%; max-width: 1100px; margin: 14px 0 10px; } .cdg-tools input { font-size: 16px !important; flex: 1; min-width: 0; height: 40px; border-radius: 20px; padding: 0 16px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: inherit; box-shadow: inset 0 1px 3px rgba(0,0,0,.35); }
.cdg-tools select { height: 40px; border-radius: 20px; padding: 0 12px; border: 1px solid var(--line); background: var(--btn); color: var(--ink); font: inherit; font-weight: 700; }
.cdg-f { width: 100%; max-width: 1100px; margin: 0 0 8px; padding: 0; }
.cdg { width: 100%; max-width: 1100px; display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 22px 16px; }
.cdg-i { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; min-width: 0; padding: 8px 4px; border-radius: 14px; animation: cdgIn .2s ease-out both; animation-delay: calc(var(--n) * 25ms); } .cdg-i:active { transform: scale(.96); } .cdg-i.now { background: color-mix(in srgb, var(--ink) 8%, transparent); }
@keyframes cdgIn { from { opacity: 0; transform: translateY(3px); } }
.cdg-i b { font-size: 14px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 6px; } .cdg-i small { font-size: 12.5px; color: var(--ink3); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jc { position: relative; width: 100%; max-width: 160px; aspect-ratio: 1.1; border-radius: 4px; background: linear-gradient(135deg, rgba(255,255,255,.5), rgba(255,255,255,.12)); box-shadow: 0 2px 4px rgba(0,0,0,.3), 0 16px 30px -14px rgba(0,0,0,.85), inset 0 0 0 1px rgba(255,255,255,.35); transform: perspective(500px) rotateY(-14deg); }
.jc-art { position: absolute; top: 4%; bottom: 4%; left: 10%; right: 3%; background: #222 center/cover; } .jc-hinge { position: absolute; left: 2.5%; top: 3%; bottom: 3%; width: 5%; background: linear-gradient(90deg, rgba(255,255,255,.55), rgba(255,255,255,.15)); border-radius: 2px; } .jc-gloss { position: absolute; inset: 0; background: linear-gradient(115deg, rgba(255,255,255,.4), transparent 36%, transparent 72%, rgba(255,255,255,.12)); border-radius: 4px; }
.cdtop-l { position: absolute; top: calc(12px + env(safe-area-inset-top, 0px)); left: 12px; display: flex; gap: 8px; z-index: 2; } #cd .cdtop-l .x { position: static; }
.cdhint { margin: 6px 16px 0; font-size: 12.5px; color: var(--ink3); text-align: center; max-width: 420px; }
.cdfmt { position: relative; display: inline-flex; padding: 3px; margin: 10px 0 0; border-radius: 999px; background: color-mix(in srgb, var(--panel) 90%, transparent); border: 1px solid var(--line); box-shadow: inset 0 1px 3px rgba(0,0,0,.3); }
.cdfmt button { position: relative; z-index: 1; min-width: 84px; height: 34px; padding: 0 18px; border-radius: 999px; font-size: 14.5px; font-weight: 700; color: var(--ink2); transition: color .2s; } .cdfmt button.on { color: var(--onacc); }
.cdfmt .th { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc(50% - 3px); border-radius: 999px; background: var(--acc); box-shadow: 0 1px 3px rgba(0,0,0,.35); transition: transform .2s cubic-bezier(.3,1.2,.45,1); } .cdfmt.r .th { transform: translateX(100%); }
.jc.vin { background: none; box-shadow: none; border-radius: 0; } .jc.vin .jc-art { top: 6%; bottom: 6%; left: 0; right: 20%; border-radius: 2px; box-shadow: 0 2px 4px rgba(0,0,0,.3), 0 16px 30px -14px rgba(0,0,0,.85), inset 0 0 0 1px rgba(255,255,255,.12); } /* the same footprint as a jewel case, so the titles line up */
.jc-rec { position: absolute; top: 8%; bottom: 8%; right: 0; aspect-ratio: 1; border-radius: 50%; background: conic-gradient(from 20deg, transparent, rgba(255,255,255,.16), transparent 22%, transparent 50%, rgba(255,255,255,.16), transparent 72%), repeating-radial-gradient(circle, #101012 0 1.5px, #1b1b1f 1.5px 3px); box-shadow: 0 6px 16px -6px rgba(0,0,0,.8), inset 0 0 0 1px rgba(255,255,255,.22); } .jc-lab { position: absolute; inset: 33%; border-radius: 50%; background: #333 center/cover; }
.cdtools { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 10px 0 2px; } .cdtools .btn { height: 36px; padding: 0 14px; font-size: 13.5px; } .cdtools .btn.on { background: var(--acc); color: var(--onacc); }
.cdlist { width: min(520px, calc(100vw - 32px)); max-height: 30vh; overflow-y: auto; margin-top: 8px; border-radius: 14px; background: color-mix(in srgb, var(--panel) 88%, transparent); box-shadow: 0 2px 4px rgba(0,0,0,.25), 0 14px 32px -14px rgba(0,0,0,.7); touch-action: pan-y; }
.cdlist ol { list-style: none; margin: 0; padding: 6px; } .cdlist button { display: flex; gap: 12px; width: 100%; padding: 10px 12px; border-radius: 10px; text-align: left; font-weight: 600; } .cdlist button:active { background: var(--line); } .cdlist span { width: 22px; text-align: right; color: var(--ink3); font-variant-numeric: tabular-nums; }
.case.open .front { transform: translateZ(1px) rotateY(-112deg); transform-origin: left center; transition: transform .6s cubic-bezier(.2,.8,.3,1); } .case .front { transition: transform .5s cubic-bezier(.2,.8,.3,1); transform-origin: left center; }
@media (min-width: 900px) { .cdg { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); } .cdlist { position: absolute; right: 24px; top: 80px; width: 320px; max-height: calc(100vh - 300px); margin: 0; } }
#cd > * { flex-shrink: 0; } #cd.has3d { padding-bottom: calc(28px + var(--safe-b)); justify-content: flex-start; } #cd.has3d #cdcap { margin-top: auto; } /* owner: the song and the controls sit at the bottom; the case fills the room above them */ #cd.lt3d { color: #12161d; } #cd.lt3d .cap span + span, #cd.lt3d .cdt { color: rgba(18,22,29,.65); } /* dark text on the light studio */
#cd.has3d .case { height: auto !important; flex: 1 1 auto !important; min-height: 180px; width: 100% !important; } /* the 3D case gets all the room between the title and the controls */
.cd3d { position: absolute; inset: 0; width: 100% !important; height: 100% !important; display: block; touch-action: none; z-index: 0; } #cd > :not(.cd3d) { position: relative; z-index: 1; } #cd > .cdtop-l, #cd > .dsel { position: absolute; z-index: 2; } /* the studio is the whole screen */
.case { --w: 300px; --h: 264px; --d: 22px; width: var(--w); height: var(--h); perspective: 1100px; }
.case .o { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform .08s linear; }
.case .f { position: absolute; backface-visibility: hidden; -webkit-backface-visibility: hidden; } .case .front { inset: 0; transform: translateZ(1px); border-radius: 4px; background: linear-gradient(135deg, rgba(255,255,255,.45), rgba(255,255,255,.1)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.35); overflow: hidden; }
.case .front .cart { position: absolute; top: 3%; bottom: 3%; left: 9%; right: 2.5%; background: #222 center/cover; } .case .front .hinge { position: absolute; left: 2%; top: 2%; bottom: 2%; width: 5%; background: linear-gradient(90deg, rgba(255,255,255,.55), rgba(255,255,255,.15)); border-radius: 2px; }
.case .front .gloss { position: absolute; inset: 0; background: linear-gradient(115deg, rgba(255,255,255,.35), transparent 38%, transparent 70%, rgba(255,255,255,.1)); }
.case .cback { inset: 0; transform: rotateY(180deg) translateZ(1px); background: #15151a center/cover; border-radius: 4px; overflow: hidden; box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.case .cback .bk { position: absolute; inset: 0; padding: 9% 10%; background: linear-gradient(180deg, rgba(10,10,12,.82), rgba(10,10,12,.92)); color: #f2f2f2; font-size: 10px; line-height: 1.45; text-align: left; overflow: hidden; } .case .cback .bk b { display: block; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; margin-bottom: 8px; text-align: center; } .case .cback .bk ol { margin: 0; padding-left: 16px; } .case .cback .bk small { position: absolute; left: 10%; bottom: 6%; font-size: 9px; opacity: .7; } .case .cback.kit .bk { display: none; }
.cdc { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 22px calc(22px + var(--safe-b)); }
.cdc input { width: 100%; accent-color: var(--acc); } .cdt { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink3); margin-top: 2px; }
.cdb { display: flex; justify-content: center; align-items: center; gap: 30px; margin-top: 8px; } .cdb button { width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); } .cdb .pp { width: 66px; height: 66px; background: var(--acc); color: var(--onacc); }
.cap.cap-top { margin: 56px 0 2vh; } .cap { margin-top: 5vh; min-height: 2.7em; text-align: center; font-weight: 700; font-size: clamp(15px, 4.2vw, 20px); line-height: 1.35; } .cap span { display: block; } .cap span + span { font-weight: 400; color: var(--ink2); font-size: .85em; }
/* ---------- Now Playing ---------- */
#np { position: fixed; inset: 0; z-index: 18; background: var(--bg); background-image: var(--bgimg); display: flex; flex-direction: column; padding: calc(12px + env(safe-area-inset-top, 0px)) 22px calc(26px + var(--safe-b)); animation: up .22s ease-out; }
#np .nptop { display: flex; align-items: center; justify-content: space-between; } #np .nptop small { color: var(--ink3); font-weight: 700; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; }
#np .np-stage { position: relative; width: min(84vw, 380px, 44vh); aspect-ratio: 1; margin: 4vh auto 3vh; touch-action: pan-y; } #np .np-stage > .npart { position: absolute; inset: 0; margin: 0; width: 100%; will-change: transform; } #np .npart { width: min(84vw, 380px, 44vh); aspect-ratio: 1; margin: 4vh auto 3vh; border-radius: 18px; background: var(--panel2) center/cover; box-shadow: 0 30px 60px -28px #000; }
#np .npart { position: relative; display: block; } #np .npart.np3d { background: none !important; box-shadow: none; border-radius: 0; } #np .npart canvas { position: absolute; inset: -8%; width: 116% !important; height: 116% !important; display: block; touch-action: none; cursor: grab; } /* 3D CD on Now Playing: a bit of room round the case for the float and the tilt */
#np h2 { margin: 0; font-size: 22px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } #np p { margin: 2px 0 0; color: var(--ink2); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
#np input[type=range] { width: 100%; margin: 22px 0 2px; accent-color: var(--acc); height: 28px; } #np .npt { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink3); font-variant-numeric: tabular-nums; }
#np .npb { display: flex; align-items: center; justify-content: center; gap: 28px; margin-top: 14px; } #np .npb button { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); } #np .npb button svg { width: 22px; height: 22px; } #np .npb .pp { width: 76px; height: 76px; background: var(--acc); color: var(--onacc); } #np .npb .pp svg { width: 28px; height: 28px; }
#np .npx { display: flex; justify-content: center; gap: 10px; margin-top: auto; padding-top: 18px; }
/* ---------- misc ---------- */
.empty { text-align: center; color: var(--ink2); padding: 60px 10px; } .faint { color: var(--ink3); }
.signin { text-align: center; padding-top: 16vh; } .signin h1 { font-size: 30px; margin: 10px 0 6px; } .signin p { color: var(--ink2); margin: 0 0 22px; }
.search { display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 14px; border-radius: 14px; background: var(--btn); box-shadow: var(--btnsh); margin-bottom: 14px; } .search input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--ink); font: inherit; font-size: 16px; }
.av { display: grid; place-items: center; border-radius: 50%; object-fit: cover; background: var(--panel2); color: var(--ink); font-weight: 800; flex: none; }
.acc-top { display: flex; align-items: center; gap: 16px; margin: 6px 0 22px; } .av-pick { position: relative; padding: 0; border: 0; background: none; border-radius: 50%; cursor: pointer; flex: none; } .av-pick .av { display: block; } .av-cam { position: absolute; right: -2px; bottom: -2px; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--acc, #78bcff); color: #06080c; box-shadow: 0 0 0 3px var(--bg, #06080c); } .acc-top h2 { margin: 0; font-size: 22px; } .acc-top p { margin: 2px 0 0; color: var(--ink2); }
.fld { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: var(--ink3); } .inrow { display: flex; align-items: center; gap: 4px; height: 46px; padding: 0 14px; border-radius: 12px; background: var(--panel2); color: var(--ink2); font-size: 16px; text-transform: none; letter-spacing: 0; font-weight: 700; }
.inrow input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--ink); font: inherit; font-size: 16px; } .lab { margin: 18px 0 8px; font-size: 12px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: var(--ink3); }
.rolechips { display: flex; flex-wrap: wrap; gap: 8px; }
.acc-box { margin-top: 18px; padding: 14px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); } .acc-box p { margin: 4px 0 0; color: var(--ink2); font-size: 13.5px; }
/* bh-cloudset: the Cloud library section of Settings */
.cs { max-width: 760px; } .cs .acc-box > b, .cs-row b { font-size: 16px; } .cs-row { display: flex; align-items: center; gap: 12px; } .cs-row > div { flex: 1; min-width: 0; }
.cs-bar { height: 8px; border-radius: 4px; background: var(--panel2); margin-top: 10px; overflow: hidden; } .cs-bar i { display: block; height: 100%; background: var(--acc); border-radius: 4px; }
.cs-sw { flex: none; width: 56px; height: 32px; border-radius: 16px; background: var(--panel2); border: 1px solid var(--line); position: relative; cursor: pointer; }
.cs-sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: var(--ink2); transition: left .18s, background .18s; }
.cs-sw[aria-checked="true"] { background: var(--acc); border-color: var(--acc); } .cs-sw[aria-checked="true"]::after { left: 27px; background: var(--onacc); }
.cs-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; background: var(--ink3); } .cs-dot.on { background: #46c46e; }
.cs-seg { display: inline-flex; border-radius: 12px; background: var(--panel2); padding: 3px; gap: 3px; margin-top: 10px; flex-wrap: wrap; } .cs-seg button { min-height: 36px; padding: 0 12px; border-radius: 9px; font-size: 14px; font-weight: 600; color: var(--ink2); }
.cs-seg button.on { background: var(--acc); color: var(--onacc); }
.cs-p { padding: 14px 0; border-top: 1px solid var(--line); } .cs-p:first-of-type { border-top: 0; } .cs-p b { display: block; font-size: 15.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cs-p small { display: block; color: var(--ink2); font-size: 13.5px; margin-top: 2px; }
.cs-p .btn { height: 38px; font-size: 14px; margin-top: 10px; } .cs-p .cs-acts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.empty .btn { margin-top: 14px; }
.msg { min-height: 20px; margin-top: 8px; text-align: center; font-size: 13.5px; } .msg.ok { color: var(--ok); } .msg.bad { color: #ff6b6b; }
.toast { position: fixed; left: 50%; bottom: calc(140px + var(--safe-b)); transform: translateX(-50%); background: var(--acc); color: var(--onacc); padding: 10px 16px; border-radius: 12px; font-weight: 700; z-index: 50; max-width: 90vw; text-align: center; }
.sec-h { margin: 22px 0 10px; font-size: 17px; font-weight: 800; }
/* ---------- Song Details sheet (bh-details): the ⋯ on a project song ---------- */
/* Compass's own look, the same as the desktop (bh-restyle): the song on a spinning mini CD with its waveform on a glass strip,
   the rows as one menu with chrome keys for icons, and the versions as a timeline */
#dsw { position: fixed; inset: 0; z-index: 35; background: rgba(0,0,0,.5); display: flex; align-items: flex-end; justify-content: center; --hl: var(--acc); }
html[data-skin="dk"] #dsw { --hl: #78bcff; } html[data-skin="dk"][data-tone="light"] #dsw { --hl: #1f6fd6; }
.dsw-box { position: relative; width: 100%; max-height: calc(100% - 28px - env(safe-area-inset-top, 0px)); overflow-y: auto; overscroll-behavior: contain; border-radius: 22px 22px 0 0; background: var(--panel); background-color: var(--bg); background-image: var(--bgimg); box-shadow: 0 -10px 40px rgba(0,0,0,.45); padding-bottom: var(--safe-b); }
.dsw-box.dsw-in { animation: up .22s ease-out; }
.dsw-l { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 56px 22px 22px; text-align: center; border-bottom: 1px solid var(--line); background: radial-gradient(70% 46% at 50% 30%, color-mix(in srgb, var(--hl) 14%, transparent), transparent 72%); }
.dsw-x { position: absolute; left: 14px; top: 14px; }
/* the mini CD: a silver Compass disc that turns while this song plays (the shadow stays on the still holder) */
.dsw-cd { position: relative; flex: none; width: 132px; height: 132px; margin: 0 0 8px; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0,0,0,.22), 0 18px 32px -16px rgba(0,0,0,.7); }
.dsw-disc { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; color: #161c25; animation: dswSpin 3.6s linear infinite paused;
  background: radial-gradient(circle, transparent 0 8%, rgba(0,0,0,.3) 8.5% 9.5%, rgba(255,255,255,.7) 10% 15.5%, rgba(0,0,0,.16) 16% 16.6%, transparent 17% 33%, rgba(0,0,0,.14) 33.4% 34%, transparent 34.5% 97.5%, rgba(0,0,0,.28) 98%),
    conic-gradient(from 25deg, #dfe5ec, #98a1ad, #f6f8fb, #b2bac5, #e9edf2, #8b94a0, #f2f5f8, #a8b1bc, #dfe5ec); }
.dsw-disc::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 200deg, rgba(255,110,190,.3), rgba(110,190,255,.3), rgba(130,255,180,.24), rgba(255,225,110,.26), rgba(255,110,190,.3)); mix-blend-mode: soft-light; -webkit-mask: radial-gradient(circle, transparent 0 34%, #000 35%); mask: radial-gradient(circle, transparent 0 34%, #000 35%); }
.dsw-disc.cmark { border-radius: 0 !important; background: conic-gradient(from 40deg, #f6f8fb, #aab2bd, #ffffff, #8d95a0, #eef1f5, #b6bdc7, #f6f8fb) !important; box-shadow: none !important; -webkit-mask: var(--m) center / contain no-repeat; mask: var(--m) center / contain no-repeat; } .dsw-disc.cmark::before, .dsw-disc.cmark::after { display: none !important; } .dsw-cd { filter: drop-shadow(0 10px 16px rgba(0,0,0,.35)); box-shadow: none !important; border-radius: 0 !important; background: none !important; } .dsw-cd::before, .dsw-cd::after { display: none !important; }
.dsw-disc svg { position: absolute; left: 50%; top: 50%; width: 56%; height: 56%; transform: translate(-50%, -50%); opacity: .82; }
.dsw-disc.on { animation-play-state: running; } @keyframes dswSpin { to { transform: rotate(360deg); } } @media (prefers-reduced-motion: reduce) { .dsw-disc { animation: none; } }
.dsw-title { margin: 0; font-size: 24px; font-weight: 800; line-height: 1.2; color: var(--ink); overflow-wrap: anywhere; }
.dsw-meta { margin: 0; font-size: 16px; font-weight: 700; color: var(--ink2); }
/* source tags (bh-srctag): who a song came from */
.srcchip { display: inline-flex; align-items: center; gap: 6px; flex: none; max-width: 210px; min-width: 0; margin-left: 8px; padding: 2px 9px 2px 3px; border-radius: 999px; background: var(--btn, var(--panel2)); box-shadow: var(--btnsh, none); color: var(--ink); font: 700 13px Arial, Helvetica, sans-serif; text-align: left; cursor: pointer; vertical-align: middle; }
.srcchip > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--ink) !important; text-align: left !important; }
.srcchip .srcav { width: 18px; height: 18px; border-radius: 50%; flex: none; display: grid; place-items: center; background: center/cover no-repeat #3a5f8a; color: #fff; font: 800 10px Arial, sans-serif; font-style: normal; }
.srcchip.src-ds { margin: 10px auto 0; padding: 4px 12px 4px 4px; font-size: 15px; max-width: 300px; } .srcchip.src-ds .srcav { width: 22px; height: 22px; }
.songs li em.srcwrap { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; font-style: normal; } .songs li em.srcwrap b { max-width: 100%; } .songs li em.srcwrap .srcchip { margin-left: 0; }
/* the waveform on a see-through glass strip: an edge and a sheen, no shadow and no blur of its own */
.dsw-strip { display: flex; flex-direction: column; gap: 6px; width: 100%; margin-top: 8px; padding: 11px 13px 9px; border-radius: 14px; background: linear-gradient(180deg, rgba(255,255,255,.1), rgba(255,255,255,.025)); border: 1px solid rgba(255,255,255,.13); }
html[data-tone="light"] .dsw-strip { background: linear-gradient(180deg, rgba(255,255,255,.78), rgba(255,255,255,.38)); border-color: rgba(20,30,45,.14); }
.dsw-wave { display: block; width: 100%; height: 76px; margin: 0; color: var(--ink3); --on: var(--hl); touch-action: none; cursor: pointer; }
.dsw-file { margin: 0; max-width: 100%; font: 13.5px/1.5 ui-monospace, Menlo, Consolas, monospace; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-more { height: 38px; padding: 0 18px; font-size: 14px; margin-top: 4px; }
.dsw-r { display: flex; flex-direction: column; gap: 10px; padding: 16px 16px 22px; }
.dsw-h { margin: 4px 4px 0; font-size: 13px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ink2); }
/* one menu, grouped by thin rules */
.dsw-menu { display: flex; flex-direction: column; padding: 6px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); }
.dsw-grp { display: flex; flex-direction: column; gap: 2px; } .dsw-grp + .dsw-grp { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); }
.dsw-row, .dsw-share > button:first-child { display: flex; align-items: center; gap: 13px; width: 100%; min-height: 50px; padding: 0 12px 0 8px; border-radius: 9px; text-align: left; font-size: 16px; font-weight: 700; color: var(--ink); }
.dsw-row:active, .dsw-share > button:first-child:active { background: var(--panel2); }
.dsw-row > span:not(.dsw-ik), .dsw-share > button:first-child > span:not(.dsw-ik) { flex: 1; min-width: 0; }
.dsw-row > small { font-size: 14px; font-weight: 700; color: var(--ink2); } .dsw-row > svg { flex: none; color: var(--ink3); }
/* icons sit on small chrome keys */
.dsw-ik { width: 30px; height: 30px; flex: none; display: grid; place-items: center; border-radius: 9px; color: var(--ink); background: var(--btn); box-shadow: inset 0 1px 0 var(--btnhi), 0 0 0 1px var(--line); }
html[data-skin="dk"] .dsw-ik { box-shadow: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(0,0,0,.5), 0 0 0 1px #07090c; } html[data-skin="dk"][data-tone="light"] .dsw-ik { box-shadow: inset 0 1px 0 #fff, 0 0 0 1px #9aa3ae; }
.dsw-ik svg { width: 17px; height: 17px; }
.dsw-row.dsw-share { gap: 8px; padding: 0 6px 0 0; } .dsw-share .btn { height: 36px; padding: 0 14px; font-size: 13.5px; flex: none; }
.dsw-s { display: flex; flex-direction: column; gap: 14px; padding: 14px 18px calc(22px + var(--safe-b)); }
.dsw-top { display: flex; justify-content: space-between; } .dsw-sub { margin: -6px 0 0; font-size: 15px; color: var(--ink2); }
/* Key and BPM: square chrome keys, not pills */
.dsw-chips { display: flex; flex-wrap: wrap; gap: 10px; } .dsw-chip { display: inline-flex; align-items: center; height: 40px; padding: 0 14px; border-radius: 10px; background: var(--btn); box-shadow: inset 0 1px 0 var(--btnhi), 0 0 0 1px var(--line); font-size: 15px; font-weight: 700; color: var(--ink); }
html[data-skin="dk"] .dsw-chip { box-shadow: var(--btnsh); }
.dsw-tech { display: flex; flex-wrap: wrap; gap: 4px 0; margin: 0; min-height: 21px; font: 14px/1.5 ui-monospace, Menlo, Consolas, monospace; color: var(--ink2); } .dsw-tech span + span::before { content: '•'; padding: 0 9px; color: var(--ink3); }
.dsw-player { display: flex; align-items: center; gap: 16px; } .dsw-player .dsw-strip { flex: 1; min-width: 0; margin: 0; padding: 8px 12px; } .dsw-player .dsw-wave { height: 56px; } .dsw-play { flex: none; width: 56px; height: 56px; } .dsw-play:disabled { opacity: .45; }
/* versions: a timeline, newest on top; the active one has a lit dot and an accent badge */
.dsw-vlist { position: relative; display: flex; flex-direction: column; gap: 2px; padding-top: 2px; }
.dsw-vlist::before { content: ''; position: absolute; left: 17px; top: 32px; bottom: 32px; width: 2px; border-radius: 1px; background: var(--line); }
.dsw-ver { position: relative; display: flex; align-items: center; gap: 6px; padding: 0 6px 0 40px; min-height: 64px; border-radius: 12px; }
.dsw-ver::before { content: ''; position: absolute; left: 13px; top: 50%; width: 10px; height: 10px; margin-top: -5px; border-radius: 50%; background: var(--ink3); }
.dsw-ver.on { background: color-mix(in srgb, var(--hl) 10%, transparent); }
.dsw-ver.on::before { left: 11px; width: 14px; height: 14px; margin-top: -7px; background: var(--hl); box-shadow: 0 0 0 4px color-mix(in srgb, var(--hl) 28%, transparent); }
.dsw-vn { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dsw-vtag { flex: none; padding: 1px 8px; border-radius: 6px; font: 800 11.5px/17px Arial, sans-serif; letter-spacing: .03em; white-space: nowrap; color: var(--hl); background: color-mix(in srgb, var(--hl) 15%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hl) 50%, transparent); }
.dsw-vmain { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; padding: 12px 0 11px; } .dsw-vmain b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 15px/1.35 ui-monospace, Menlo, Consolas, monospace; } .dsw-vmain small { font-size: 13.5px; color: var(--ink2); }
.dsw-vm { background: none; box-shadow: none; color: var(--ink); }
#dsw :is(.ib, .btn, .rplay), #cvm :is(.ib, .btn) { -webkit-backdrop-filter: none; backdrop-filter: none; } /* the sheet is solid: no blur inside it (a see-through key with its own blur shows a ghost box) */
.dsw-foot { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; } .dsw-wide { width: 100%; height: 50px; font-size: 16px; }
.dsw-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .dsw-stat { display: flex; flex-direction: column; gap: 2px; padding: 15px 16px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); } .dsw-stat b { font-size: 23px; } .dsw-stat span { font-size: 14px; font-weight: 600; color: var(--ink2); }
.dsw-note { padding: 14px 16px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); font-size: 16px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.songs li.has-more { grid-template-columns: minmax(0, 1fr) 36px 40px; } .songs li.has-more:has(> .sshr) { grid-template-columns: minmax(0, 1fr) 36px 36px 40px; } .songs .smore { width: 40px; height: 40px; display: grid; place-items: center; color: var(--ink2); }
@media (min-width: 900px) {
  #dsw { left: var(--side); align-items: center; }
  .dsw-box { width: min(900px, calc(100% - 48px)); max-height: calc(100% - 48px); border-radius: 22px; padding-bottom: 0; } .dsw-box.dsw-s { width: min(580px, calc(100% - 48px)); padding: 16px 24px 24px; }
  .dsw-main { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); min-height: 560px; }
  .dsw-l { justify-content: center; padding: 64px 30px 34px; border-bottom: 0; border-right: 1px solid var(--line); } .dsw-cd { width: 172px; height: 172px; margin-bottom: 10px; } .dsw-strip { margin-top: 10px; } .dsw-l .dsw-wave { height: 84px; }
  .dsw-r { padding: 22px 22px 26px; background: color-mix(in srgb, var(--panel2) 40%, transparent); } .dsw-row:hover, .dsw-share > button:first-child:hover { background: var(--panel2); } .dsw-row.dsw-share:hover { background: none; }
  .dsw-ver:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); } .dsw-ver.on:hover { background: color-mix(in srgb, var(--hl) 14%, transparent); }
}
button.dsw-chip { gap: 8px; } button.dsw-chip svg { color: inherit; opacity: .7; } .dsw-chipin { gap: 6px; padding-right: 5px; } .dsw-chipin input { width: 104px; height: 30px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font: 700 15px Arial, sans-serif; }
button.dsw-vmain { text-align: left; color: var(--ink); cursor: pointer; } .dsw-vmain input { min-width: 0; height: 34px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font: 700 15px ui-monospace, Menlo, Consolas, monospace; }
.dsw-bar { display: block; height: 5px; margin-top: 6px; border-radius: 3px; background: var(--line); overflow: hidden; } .dsw-bar i { display: block; height: 100%; background: var(--hl); transition: width .2s; }
.dsw-upc { box-shadow: inset 0 0 0 1px var(--line); } .dsw-upc::before { background: none; box-shadow: inset 0 0 0 2px var(--ink3); } #dsw.dsw-drop .dsw-vlist { outline: 2px dashed var(--hl); outline-offset: 6px; border-radius: 14px; }
.dsw-foot .btn[disabled] { opacity: .5; } body:has(> #dsw:not([hidden])) > .toast { bottom: auto; top: calc(16px + env(safe-area-inset-top, 0px)); } /* toasts above the sheet, not over its buttons */
.albsec + .albsec { margin-top: 26px; } .albsec-h { display: flex; align-items: center; gap: 8px; margin: 4px 0 12px; padding: 4px 2px; font-size: 18px; color: var(--ink); background: none; border: 0; } .albsec-h b { font-weight: 800; } .albsec-h .seal { display: inline-grid; width: 18px; height: 18px; } .albsec-h .seal svg { width: 18px; height: 18px; } .albsec-h .n { color: var(--ink3); font-size: 14px; font-weight: 700; } .albsec-h .chev { display: inline-grid; color: var(--ink3); transform: rotate(90deg); transition: transform .2s; } .albsec-h .chev svg { width: 16px; height: 16px; } .albsec-h[aria-expanded="false"] .chev { transform: rotate(-90deg); }
/* ---------- web editing + project page on wide screens (desktop browsers): Compass's own project page, like the desktop app's (bh-restyle):
   a hero with a colour wash from the project's colours, the cover as a CD in its jewel case, PROJECT · type, the title, a meta line,
   the round keys (Play, CD, Download, Shuffle, Share, ⋯), a dashed drop zone, then a track table (#, Title, Status, Date, Length) ---------- */
@media (min-width: 900px) {
  .pw { position: relative; max-width: 1100px; margin: 0 auto; --hl: var(--acc); }
  html[data-skin="dk"] .pw { --hl: #78bcff; } html[data-skin="dk"][data-tone="light"] .pw { --hl: #1f6fd6; }
  .pw > :not(.pw-wash) { position: relative; z-index: 1; }
  .pw-wash { position: fixed; z-index: 0; top: 0; left: var(--side); right: 0; height: 640px; pointer-events: none; background: radial-gradient(110% 80% at 16% -12%, color-mix(in srgb, var(--w1) 40%, transparent), transparent 66%), radial-gradient(80% 70% at 94% -4%, color-mix(in srgb, var(--w2) 28%, transparent), transparent 62%); }
  html[data-tone="light"] .pw-wash { opacity: .7; }
  .pw-top { display: flex; align-items: center; gap: 10px; margin: 0 0 14px; } .pw-top .grow { flex: 1; } #edst { font-size: 13.5px; margin-right: 6px; }
  .rb { width: 44px; height: 44px; border-radius: 50%; } .rb svg { width: 20px; height: 20px; } .rb[disabled] { opacity: .45; cursor: default; }
  .pw-q { display: flex; align-items: center; gap: 8px; width: 300px; height: 44px; padding: 0 16px; border-radius: 22px; background: var(--btn); box-shadow: var(--btnsh); color: var(--ink2); }
  .pw-q input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--ink); font: inherit; font-size: 16px; }
  .pw-hero { display: grid; grid-template-columns: 232px minmax(0, 1fr); gap: 52px; align-items: end; padding: 4px 0 28px; }
  /* the cover as a CD in its case: the disc peeks out on the right, the case has a hinge on the left and a glare across */
  .pw-l { position: relative; width: 232px; }
  .pw-l::before { content: ''; position: absolute; z-index: 0; top: 6%; right: -17%; width: 88%; aspect-ratio: 1; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0,0,0,.25);
    background: radial-gradient(circle, color-mix(in srgb, var(--bg) 100%, transparent) 0 8%, rgba(0,0,0,.3) 8.5% 9.5%, rgba(255,255,255,.7) 10% 15.5%, transparent 16% 33%, rgba(0,0,0,.14) 33.4% 34%, transparent 34.5% 97.5%, rgba(0,0,0,.28) 98%), conic-gradient(from 25deg, #dfe5ec, #98a1ad, #f6f8fb, #b2bac5, #e9edf2, #8b94a0, #f2f5f8, #a8b1bc, #dfe5ec); }
  .pw-cov { position: relative; z-index: 1; display: block; width: 100%; aspect-ratio: 1; padding: 0; border: 0; border-radius: 4px; background: var(--panel2) center/cover; box-shadow: 0 0 0 1px rgba(255,255,255,.2), 0 28px 50px -26px rgba(0,0,0,.85); overflow: hidden; }
  html[data-tone="light"] .pw-cov { box-shadow: 0 0 0 1px rgba(20,30,45,.16), 0 28px 50px -28px rgba(30,45,70,.6); }
  .pw-cov::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 9%; background: linear-gradient(90deg, rgba(255,255,255,.36), rgba(255,255,255,.1) 60%, rgba(0,0,0,.2)); border-right: 1px solid rgba(255,255,255,.3); pointer-events: none; }
  .pw-cov::after { content: ''; position: absolute; inset: 0; background: linear-gradient(115deg, transparent 36%, rgba(255,255,255,.14) 46%, transparent 58%); pointer-events: none; }
  .pw-cov.can { cursor: pointer; } .pw-cov.can span { position: absolute; z-index: 1; inset: auto 0 0 0; padding: 14px; font-weight: 800; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.6)); opacity: 0; transition: opacity .15s; text-align: center; } .pw-cov.can:hover span, .pw-cov.can:focus-visible span { opacity: 1; }
  .pw-r { min-width: 0; padding-bottom: 2px; }
  .pw-kick { margin: 0 0 8px; color: var(--ink2); font-size: 13px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
  .pw-title { display: block; width: 100%; margin: 0 0 0 -8px; padding: 2px 8px; border: 0; border-radius: 12px; background: none; color: var(--ink); font: 800 clamp(38px, 4vw, 54px)/1.08 Arial, Helvetica, sans-serif; letter-spacing: -.01em; overflow-wrap: anywhere; }
  input.pw-title { text-overflow: ellipsis; } input.pw-title:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); } input.pw-title:focus { outline: 2px solid var(--hl); background: var(--panel); }
  .pw-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 10px 0 0; color: var(--ink2); font-size: 16px; } .pw-sub .upl { font-size: 14px; }
  .pw-art { width: auto; min-width: 7ch; max-width: 100%; margin-left: -6px; padding: 3px 6px; border: 0; border-radius: 8px; background: none; color: var(--ink); font: inherit; font-weight: 700; field-sizing: content; }
  .pw-art::placeholder { color: var(--ink3); } .pw-art:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); } .pw-art:focus { outline: 2px solid var(--hl); background: var(--panel); }
  .pw-acts { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 22px; } .rplay.pw-play { width: 60px; height: 60px; } .rplay.pw-play svg { width: 24px; height: 24px; } .rplay[disabled], .rkey[disabled] { opacity: .45; cursor: default; }
  .pw-acts .rkey { width: 46px; height: 46px; } .pw-acts .rkey svg { width: 20px; height: 20px; } .pw-acts .rkey.cdk { width: auto; height: 46px; } .pw-acts .rkey.cdk svg { width: 24px; height: 24px; }
  .pw-ask { margin-top: 16px; }
  /* Add tracks: a dashed drop zone with a round key, like the desktop's add and drop places */
  .pw-add { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 74px; margin: 0 0 22px; padding: 12px 18px; border-radius: 16px; border: 2px dashed color-mix(in srgb, var(--ink) 24%, transparent); background: color-mix(in srgb, var(--panel) 55%, transparent); color: var(--ink); text-align: left; }
  .pw-add:hover, .pw-add:focus-visible { border-color: var(--hl); background: color-mix(in srgb, var(--hl) 9%, transparent); outline: 0; }
  .pw-add .rkey { width: 44px; height: 44px; flex: none; } .pw-add .rkey svg { width: 20px; height: 20px; } .pw-add b { display: block; font-size: 16.5px; } .pw-add small { display: block; margin-top: 2px; color: var(--ink2); font-size: 14px; }
  /* the track table: the desktop's columns */
  .pw-th, .pw-row { display: grid; grid-template-columns: 44px minmax(0, 1fr) 120px 104px 64px 40px; gap: 12px; align-items: center; }
  .pw-th { margin: 0 0 4px; padding: 0 8px 9px 6px; border-bottom: 1px solid var(--line); color: var(--ink2); font-size: 12.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; } .pw-th > :first-child { text-align: center; } .pw-th .r { text-align: right; }
  .pw-list { list-style: none; margin: 0; padding: 0; }
  .pw-row { position: relative; min-height: 60px; padding: 6px 8px 6px 6px; border-radius: 10px; }
  .pw-row:hover, .pw-row:focus-within { background: color-mix(in srgb, var(--ink) 6%, transparent); } .pw-row.on { background: color-mix(in srgb, var(--hl) 11%, transparent); }
  .pw-n { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; color: var(--ink2); font-size: 15.5px; font-variant-numeric: tabular-nums; }
  .pw-n .pi, .pw-n .eq { display: none; } .pw-row:hover .pw-n:not([disabled]) .nn { display: none; } .pw-row:hover .pw-n:not([disabled]) .pi { display: grid; color: var(--ink); }
  .pw-row.on .pw-n .nn { display: none; } .pw-row.on:not(:hover) .pw-n .eq { display: flex; } .pw-row.on .pw-tt b { color: var(--hl); }
  .pw-n .eq { align-items: flex-end; gap: 2px; height: 16px; } .pw-n .eq i { width: 3px; height: 100%; border-radius: 1px; background: var(--hl); animation: pweq .9s ease-in-out infinite; transform-origin: bottom; } .pw-n .eq i:nth-child(2) { animation-delay: -.3s; } .pw-n .eq i:nth-child(3) { animation-delay: -.6s; }
  .pw-row.paused .pw-n .eq i { animation-play-state: paused; } @keyframes pweq { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1); } }
  .pw-tt { min-width: 0; cursor: default; } .pw-tl { display: flex; align-items: center; gap: 8px; min-width: 0; } .pw-tt b { display: block; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 16.5px; font-weight: 700; } .pw-tt small { display: block; min-height: 18px; margin-top: 2px; color: var(--ink2); font-size: 14px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .pw-tt input { width: 100%; margin: -4px 0 -4px -6px; padding: 3px 6px; border: 0; border-radius: 8px; outline: 2px solid var(--hl); background: var(--panel); color: var(--ink); font: 700 16.5px Arial, Helvetica, sans-serif; }
  .pw-glb { display: grid; place-items: center; flex: none; color: var(--ink2); }
  .pw-st { justify-self: start; display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px 0 9px; border-radius: 8px; color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); font-size: 13.5px; font-weight: 700; white-space: nowrap; }
  .pw-st::before { content: ''; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--ink2); } .pw-st.s-unmixed::before { border-color: #f5a623; background: conic-gradient(#f5a623 0 50%, transparent 0); } .pw-st.s-final::before { border-color: var(--ok); background: var(--ok); }
  .pw-d, .pw-len { color: var(--ink2); font-size: 14.5px; font-variant-numeric: tabular-nums; white-space: nowrap; } .pw-len { text-align: right; }
  .pw-row .more { width: 36px; height: 36px; border-radius: 50%; } .pw-row .more:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); }
  .pw-row.wait { opacity: .55; } .pw-row[draggable="true"] { cursor: grab; } .pw-row.drag { opacity: .35; }
  .pw-row.drop-b::before, .pw-row.drop-a::after { content: ''; position: absolute; left: 8px; right: 8px; height: 3px; border-radius: 2px; background: var(--hl); } .pw-row.drop-b::before { top: -2px; } .pw-row.drop-a::after { bottom: -2px; }
  .pw-bar { display: block; height: 6px; margin-top: 7px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 14%, transparent); overflow: hidden; } .pw-bar i { display: block; height: 100%; border-radius: 3px; background: var(--hl); transition: width .2s; }
  .pw-row.up .pw-tt small { font-variant-numeric: tabular-nums; } .pw-row.bad .pw-tt small { color: #ff6b6b; font-weight: 700; } .pw-spin { width: 18px; height: 18px; border-radius: 50%; border: 2.5px solid color-mix(in srgb, var(--ink) 20%, transparent); border-top-color: var(--hl); animation: spin .8s linear infinite; }
  /* disc headers carry the Compass disc, like the desktop's */
  .pw-disc { display: flex; align-items: center; gap: 10px; margin: 24px 0 4px; padding: 6px 8px 8px; border-bottom: 1px solid var(--line); border-radius: 10px 10px 0 0; color: var(--ink); font-size: 15.5px; font-weight: 800; }
  .pw-th + .pw-disc { margin-top: 6px; } .pw-disc > svg { width: 22px; height: 22px; flex: none; color: var(--ink2); }
  .pw-disc button { padding: 4px 6px; margin-left: -6px; border-radius: 8px; font-weight: 800; } .pw-disc button:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
  .pw-disc input { width: 240px; padding: 4px 6px; border: 0; border-radius: 8px; outline: 2px solid var(--hl); background: var(--panel); color: var(--ink); font: 800 15.5px Arial, sans-serif; }
  .pw-disc.drop { background: color-mix(in srgb, var(--hl) 18%, transparent); color: var(--ink); } .pw-disc + .pw-list:empty::after { content: 'Drag songs here'; display: block; padding: 14px; color: var(--ink2); font-size: 14px; }
  /* compact, quiet disc headers (owner: "too in the way"): small caps label, thin icon, a hairline */
  .pw-disc { gap: 7px; margin: 14px 0 2px; padding: 3px 8px 5px; border-radius: 0; color: var(--ink2); font-size: 12.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; } .pw-th + .pw-disc { margin-top: 2px; }
  .pw-disc > svg { width: 15px; height: 15px; color: var(--ink3); } .pw-disc button { padding: 2px 5px; margin-left: -5px; font-weight: 700; letter-spacing: inherit; text-transform: inherit; } .pw-disc small { text-transform: none; letter-spacing: 0; font-weight: 400; }
  .pw-disc input { font: 700 13px Arial, sans-serif; letter-spacing: .04em; text-transform: none; }
  .pw-empty { margin-top: 8px; padding: 34px 16px; border-radius: 14px; border: 2px dashed var(--line); text-align: center; color: var(--ink2); font-size: 16px; }
  .pw-warn { display: flex; align-items: center; gap: 12px; margin: 0 0 22px; padding: 12px 16px; border-radius: 14px; border: 1px solid color-mix(in srgb, #ff6b6b 55%, transparent); background: color-mix(in srgb, #ff6b6b 14%, var(--bg)); font-weight: 700; font-size: 15.5px; } .pw-warn span { flex: 1; }
  .pw-new { height: 42px; padding: 0 18px; font-size: 15px; } .pw-new svg { width: 18px; height: 18px; }
  /* the desktop's project page layout (owner: "use this desktop layout but keep those icons and buttons"): compact header, discs in a two-column grid */
  .pw-hero { grid-template-columns: 200px minmax(0, 1fr); gap: 34px; align-items: end; padding: 0 0 26px; } .pw-l { width: 200px; } .pw-l::before { display: none; }
  .pw-kick { display: flex; align-items: center; gap: 10px; margin: 0 0 6px; font-size: 13px; } .pw-kick button, .pw-kick > span:first-child { padding: 3px 6px; margin-left: -6px; border-radius: 7px; color: var(--ink2); font: inherit; letter-spacing: inherit; text-transform: inherit; } .pw-kick button:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
  .pw-cloud { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px 0 7px; border-radius: 12px; color: var(--hl); background: color-mix(in srgb, var(--hl) 13%, transparent); font-size: 12px; letter-spacing: .06em; }
  .pw-title { font-size: clamp(34px, 3.4vw, 48px); } .pw-sub { margin-top: 6px; font-size: 15.5px; } .pw-acts { margin-top: 18px; gap: 10px; }
  .pw-discs { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px 40px; align-items: start; } .pw-dk { min-width: 0; }
  @media (min-width: 1200px) { .pw-discs.two { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .pw-discs .pw-disc { margin: 10px 0 4px; padding: 4px 4px 7px 8px; gap: 9px; color: var(--ink); font-size: 15px; font-weight: 800; letter-spacing: 0; text-transform: none; border-bottom: 1px solid var(--line); }
  .pw-discs .pw-disc > svg { width: 18px; height: 18px; color: var(--ink2); } .pw-discs .pw-disc button[data-discren] { font-weight: 800; } .pw-discs .pw-disc small { color: var(--ink2); font-size: 13.5px; font-weight: 400; } .pw-disc .grow { flex: 1; }
  .pw-disc .more { width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; color: var(--ink2); } .pw-disc .more:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); color: var(--ink); }
  .pw-disc + .pw-list:empty::after { content: 'Drag songs here.'; }
  .pw-discs.two .pw-row { grid-template-columns: 40px minmax(0, 1fr) 100px 92px 46px 36px; gap: 10px; } .pw-discs.two .pw-st { padding: 0 9px 0 8px; font-size: 13px; }
  .pw-adddisc { grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 8px; height: 48px; margin-top: 14px; border-radius: 12px; border: 2px dashed color-mix(in srgb, var(--ink) 22%, transparent); color: var(--ink2); font-size: 15px; font-weight: 700; }
  .pw-adddisc:hover, .pw-adddisc:focus-visible { border-color: var(--hl); color: var(--ink); background: color-mix(in srgb, var(--hl) 8%, transparent); outline: 0; } .pw-adddisc svg { width: 18px; height: 18px; }
  .pw-ups { margin-top: 12px; }
  .pw-tl .daw-tag { margin-left: -2px; } .songs b .daw-tag { margin-left: 10px; vertical-align: -3px; } .daw-tag { display: inline-grid; place-items: center; flex: none; width: 24px; height: 24px; margin-left: 6px; vertical-align: middle; border-radius: 6px; color: var(--ink2); cursor: pointer; } .daw-tag:hover, .daw-tag:focus-visible { background: color-mix(in srgb, var(--ink) 10%, transparent); outline: 0; } .daw-tag svg { width: 15px; height: 15px; } .daw-tag img { display: block; }
  #eddrop { position: fixed; inset: 14px 14px 14px calc(var(--side) + 14px); z-index: 30; display: grid; place-items: center; border: 3px dashed var(--acc); border-radius: 24px; background: color-mix(in srgb, var(--bg) 78%, transparent); color: var(--ink); font-size: 24px; font-weight: 800; pointer-events: none; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
  /* Cover window (bh-restyle): the preview in a clear jewel case, the project's covers on a filmstrip along the bottom */
  #cvm { position: fixed; inset: 0 0 0 var(--side); z-index: 45; display: grid; place-items: center; padding: 24px; background: rgba(0,0,0,.55); --hl: var(--acc); }
  html[data-skin="dk"] #cvm { --hl: #78bcff; } html[data-skin="dk"][data-tone="light"] #cvm { --hl: #1f6fd6; }
  .cvm-box { width: min(760px, 100%); max-height: calc(100vh - 48px); overflow-y: auto; padding: 20px 24px 22px; border-radius: 22px; border: 1px solid var(--line); background-color: var(--bg); background-image: var(--bgimg); box-shadow: 0 40px 90px -30px #000; } #cvm.in .cvm-box { animation: up .2s ease-out; }
  .cvm-h { display: flex; align-items: center; gap: 12px; } .cvm-h h2 { flex: 1; margin: 0; font-size: 22px; }
  .cvm-main { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: "c" "strip"; gap: 16px; margin-top: 10px; }
  .cvm-strip { grid-area: strip; display: flex; gap: 12px; min-width: 0; overflow-x: auto; overflow-y: hidden; padding: 18px 14px; border-radius: 8px; scrollbar-width: thin;
    background: repeating-linear-gradient(90deg, rgba(255,255,255,.3) 0 7px, transparent 7px 16px) 10px 5px / calc(100% - 20px) 5px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,.3) 0 7px, transparent 7px 16px) 10px calc(100% - 5px) / calc(100% - 20px) 5px no-repeat, linear-gradient(180deg, #161a21, #0b0e13); }
  html[data-tone="light"] .cvm-strip { background: repeating-linear-gradient(90deg, rgba(255,255,255,.95) 0 7px, transparent 7px 16px) 10px 5px / calc(100% - 20px) 5px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,.95) 0 7px, transparent 7px 16px) 10px calc(100% - 5px) / calc(100% - 20px) 5px no-repeat, linear-gradient(180deg, #c3cad3, #aeb6c1); }
  .cvm-th { flex: none; width: 72px; height: 72px; border-radius: 3px; background: #222 center/cover; opacity: .72; } .cvm-th:hover { opacity: .95; } .cvm-th.on { opacity: 1; box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--hl); }
  .cvm-c { grid-area: c; min-width: 0; min-height: 420px; text-align: center; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .cvm-jc { position: relative; display: block; width: min(372px, 100%); padding: 10px 10px 10px 32px; border-radius: 6px; border: 1px solid rgba(255,255,255,.3); background: linear-gradient(135deg, rgba(255,255,255,.3), rgba(255,255,255,.05) 42%, rgba(255,255,255,.13)), #1a1f27; box-shadow: 0 24px 44px -22px rgba(0,0,0,.8); }
  html[data-tone="light"] .cvm-jc { border-color: rgba(20,30,45,.2); background: linear-gradient(135deg, rgba(255,255,255,.95), rgba(255,255,255,.35) 42%, rgba(255,255,255,.7)), #dde2e8; box-shadow: 0 24px 44px -24px rgba(30,45,70,.55); }
  .cvm-jc::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: linear-gradient(115deg, transparent 34%, rgba(255,255,255,.16) 44%, transparent 56%); }
  .cvm-hinge { position: absolute; left: 8px; top: 9px; bottom: 9px; width: 14px; border-radius: 3px; background: repeating-linear-gradient(180deg, rgba(255,255,255,.42) 0 2px, rgba(255,255,255,.08) 2px 6px); }
  html[data-tone="light"] .cvm-hinge { background: repeating-linear-gradient(180deg, rgba(20,30,45,.3) 0 2px, rgba(20,30,45,.06) 2px 6px); }
  .cvm-pv { width: 100%; aspect-ratio: 1; border-radius: 1px; background: #222 center/cover; overflow: hidden; } .cvm-pv video { width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
  .cvm-cap { margin: 14px 0 0; color: var(--ink2); font-size: 15px; } .cvm-cap button { color: var(--ink); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
  .cvm-opt { position: absolute; left: 50%; transform: translateX(-50%); bottom: 64px; z-index: 2; min-width: 220px; padding: 6px; border-radius: 14px; border: 1px solid var(--line); background-color: var(--bg); background-image: var(--bgimg); box-shadow: 0 18px 40px -12px #000; text-align: left; }
  .cvm-opt button { display: block; width: 100%; text-align: left; padding: 11px 12px; border-radius: 10px; font-weight: 700; font-size: 15px; } .cvm-opt button:hover { background: var(--panel2); } .cvm-opt button[disabled] { opacity: .4; }
  .cvm-feat { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; width: min(440px, 100%); margin: 0 auto; } .cvm-feat button { aspect-ratio: 1; border-radius: 4px; background: var(--panel2) center/cover; box-shadow: 0 0 0 1px var(--line); } .cvm-feat button:hover { box-shadow: 0 0 0 3px var(--hl); }
  .cvm-err { min-height: 20px; margin: 8px 0 0; color: #ff6b6b; font-weight: 700; }
  .cvm-foot { display: flex; align-items: center; gap: 10px; margin-top: 16px; } .cvm-foot .grow { flex: 1; } .cvm-foot .btn svg { width: 18px; height: 18px; } .cvm-foot .btn.on { background: var(--acc); color: var(--onacc); }
  /* bh-zipimp: Match to an Untitled link (in the cover window's frame) */
  .utw .utw-s { margin: 6px 0 0; color: var(--ink2); font-size: 15px; } .utw-row { display: flex; gap: 10px; align-items: center; margin-top: 12px; } .utw-row .search { flex: 1; margin: 0; }
  .utw-top { display: flex; flex-wrap: wrap; gap: 18px; margin-top: 14px; } .utw-covs { display: flex; gap: 12px; } .utw-covs figure { margin: 0; text-align: center; } .utw-covs figcaption { margin-top: 4px; font-size: 13px; color: var(--ink2); }
  .utw-cv { display: block; width: 112px; height: 112px; border-radius: 6px; object-fit: cover; background: var(--panel2) center/cover; box-shadow: 0 0 0 1px var(--line); }
  .utw-opts { flex: 1; min-width: 240px; display: flex; flex-direction: column; gap: 8px; } .utw-o { display: flex; gap: 10px; align-items: flex-start; font-size: 15px; } .utw-o input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--hl); } .utw-o span { display: flex; flex-direction: column; } .utw-o small { color: var(--ink2); font-size: 13.5px; } .utw-o input:disabled + span { opacity: .6; }
  .utw-h { margin: 16px 0 6px; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink2); }
  .utw-list { list-style: none; margin: 0; padding: 0; max-height: 260px; overflow-y: auto; border: 1px solid var(--line); border-radius: 12px; } .utw-list li { display: flex; gap: 12px; align-items: center; padding: 8px 14px; border-top: 1px solid var(--line); } .utw-list li:first-child { border-top: 0; }
  .utw-n { width: 24px; text-align: right; color: var(--ink2); font-variant-numeric: tabular-nums; } .utw-t { flex: 1; min-width: 0; display: flex; flex-direction: column; } .utw-t b { overflow-wrap: anywhere; } .utw-t small { color: var(--ink2); font-size: 13.5px; } .utw-list li.miss small { font-style: italic; }
  .cvm-done { min-width: 110px; background: linear-gradient(180deg, #ffffff, #dfe3e8) !important; color: #0b0d11 !important; box-shadow: inset 0 -2px 0 rgba(0,0,0,.08), 0 6px 16px -8px rgba(0,0,0,.6); }
}
/* ===== link sharing (bh-share): the share window, and the share keys on the project page and song rows ===== */
#sheet > .shw { padding: 8px 18px calc(18px + var(--safe-b)); font-size: 16px; }
.shw-head { display: flex; align-items: center; gap: 14px; margin: 6px 0 12px; } .shw-head > div { flex: 1; min-width: 0; display: flex; flex-direction: column; } .shw-head b { font-size: 20px; } .shw-head span { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .shw-head small { color: var(--ink2); font-size: 14px; }
.shw-cov { width: 64px; height: 64px; border-radius: 12px; flex: none; background: var(--panel2) center/cover; }
.shw-p { margin: 4px 0 14px; line-height: 1.45; } .shw-hint { font-size: 13.5px; margin: 10px 0 0; }
.shw-note { margin: 10px 0; padding: 12px 14px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); line-height: 1.45; } .shw-note .btn { display: flex; width: max-content; height: 40px; margin-top: 10px; }
.shw-big { width: 100%; height: 50px; font-size: 16px; } .shw-row2 { display: flex; gap: 10px; margin-top: 10px; } .shw-row2 > .btn { flex: 1; }
.shw-link { padding: 13px 14px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); overflow: hidden; } .shw-link code { font: 700 15px/1.3 Arial, sans-serif; word-break: break-all; } .shw-link.off { opacity: .6; }
.shw .lab { margin: 18px 0 8px; } .shw .rolechips { display: grid; grid-template-columns: 1fr 1fr; } .shw .chip { height: auto; min-height: 46px; padding: 8px 12px; font-size: 14.5px; white-space: normal; line-height: 1.2; } .shw a.btn { text-decoration: none; }
.shw-set { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 0 0; margin-top: 14px; border-top: 1px solid var(--line); } .shw-set small { display: block; color: var(--ink2); font-size: 13.5px; } .shw-set .btn { height: 38px; padding: 0 16px; flex: none; }
.shw-sw { position: relative; width: 52px; height: 30px; border-radius: 15px; background: var(--panel2); border: 1px solid var(--line); flex: none; } .shw-sw i { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; background: var(--ink2); transition: transform .25s; } .shw-sw[aria-checked="true"] { background: var(--acc); } .shw-sw[aria-checked="true"] i { transform: translateX(22px); background: var(--onacc); }
.shw-danger { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); } .shw-off { color: #ff6b6b !important; } html[data-tone="light"] .shw-off { color: #c0262d !important; }
.shw button[disabled] { opacity: .55; }
.shw .rolechips.n3 { grid-template-columns: 1fr 1fr 1fr; }
.shw-pk { list-style: none; margin: 0; padding: 4px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); }
.shw-pk li { display: flex; align-items: center; gap: 6px; } .shw-pk li + li { border-top: 1px solid var(--line); }
.shw-pk .pk { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 6px 8px; background: none; border: 0; color: var(--ink); font: inherit; font-size: 16px; text-align: left; }
.shw-pk .pk b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .shw-pk .pk small { color: var(--ink2); font-size: 14px; flex: none; } .shw-pk li:not(.on) .pk b { color: var(--ink2); font-weight: 400; }
.shw-pk .box { width: 24px; height: 24px; flex: none; border-radius: 7px; border: 2px solid var(--line); display: grid; place-items: center; color: #06080c; } .shw-pk .on .box { background: var(--acc); border-color: var(--acc); }
.shw-pk .mv { width: 40px; height: 40px; flex: none; border-radius: 10px; background: var(--btn); box-shadow: var(--btnsh); border: 0; color: var(--ink); display: grid; place-items: center; }
.shw-in { width: 100%; box-sizing: border-box; height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel2); color: var(--ink); font: inherit; font-size: 16px; }
.shw-pkbar { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; } .shw-pkbar small { color: var(--ink2); font-size: 14px; } .shw-pkbar button { background: none; border: 0; color: var(--acc); font: inherit; font-weight: 700; padding: 6px 0; }
.shw-ln { padding: 12px 14px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); margin-top: 8px; } .shw-ln.off { opacity: .65; } .shw-ln b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .shw-ln small { display: block; color: var(--ink2); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; }
.shw-ln .shw-row2 > .btn { height: 40px; }
.songs li:has(> .sshr) { grid-template-columns: minmax(0, 1fr) 36px 36px; } .songs .sshr { width: 36px; height: 36px; display: grid; place-items: center; color: var(--ink3); }
/* ===== end of link sharing ===== */
/* ===== folders (bh-folders): icons, the folder page header, drag and drop, the icon window ===== */
.fic-w { position: relative; overflow: hidden; } .fic-w > svg.fic, .fic-w > img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; object-fit: cover; }
.fempty { display: grid !important; place-items: center; color: var(--ink3); background: var(--panel2) !important; } .fempty > svg { width: 44%; height: 44%; }
.fh { display: flex; flex-direction: column; gap: 16px; align-items: center; text-align: center; margin: 2px 0 22px; } /* phones: like the album page, the icon on top */ .fh-icb { flex: none; display: block; border-radius: 18px; }
.fh-ic { position: relative; display: block; width: min(56vw, 220px); height: min(56vw, 220px); border-radius: 18px; overflow: hidden; background: var(--panel2) center/cover; box-shadow: 0 2px 4px rgba(0,0,0,.25), 0 18px 40px -20px rgba(0,0,0,.85); }
.fh-t { min-width: 0; flex: 1; } .fh-k { margin: 0; font-size: 12.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); }
.fh h1, .fh-name { display: block; width: 100%; margin: 2px 0 0; padding: 0; border: 0; background: none; color: var(--ink); font: 800 26px/1.15 Arial, Helvetica, sans-serif; overflow-wrap: anywhere; }
.fh-sub { margin: 5px 0 0; color: var(--ink2); font-size: 15px; } .fh-acts { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 14px; flex-wrap: wrap; }
.fout { display: none; } #sheet .si.danger { color: #ff6b6b; } html[data-tone="light"] #sheet .si.danger { color: #c0262d; } #sheet .sep { height: 1px; margin: 6px 8px; background: var(--line); }
[data-fdrag] { cursor: grab; } .card.dragging, .row.dragging { opacity: .4; } .card.over .art, .row.over .art { outline: 3px solid var(--acc); outline-offset: 3px; } .back.over { color: var(--ink); outline: 3px solid var(--acc); outline-offset: 2px; border-radius: 12px; }
.fh { position: relative; } body.fdrag .fout { position: fixed; top: calc(env(safe-area-inset-top, 0px) + 10px); left: calc(var(--side, 0px) + 16px); right: 16px; z-index: 60; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 18px; border-radius: 20px; border: 2px dashed var(--ink3); background: color-mix(in srgb, var(--bg) 82%, transparent); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); color: var(--ink); font-size: 19px; font-weight: 700; } .fout.over { border-color: var(--acc) !important; } /* over the header while you drag: nothing below moves */
[data-fdrag] { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; } .card.over .art, .row.over .art { transform: scale(1.04); box-shadow: 0 0 0 6px color-mix(in srgb, var(--acc) 35%, transparent); } .fgh { position: fixed; z-index: 90; width: 84px; height: 84px; margin: -42px 0 0 -42px; border-radius: 12px; pointer-events: none; opacity: .92; box-shadow: 0 10px 30px rgba(0,0,0,.45); transform: scale(1.06); background-size: cover; overflow: hidden; } .fgh > * { display: block; width: 100%; height: 100%; }
@media (min-width: 900px) {
  .fh { flex-direction: row; align-items: center; text-align: left; gap: 34px; margin: 4px 0 30px; } .fh-acts { justify-content: flex-start; } .fh-ic { width: 220px; height: 220px; border-radius: 20px; } .fh-icb.can { cursor: pointer; position: relative; }
  .fh-icb.can::after { content: 'Change icon'; position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); padding: 7px 14px; border-radius: 18px; background: rgba(8,10,14,.74); color: #fff; font-size: 14px; font-weight: 700; white-space: nowrap; opacity: 0; transition: opacity .15s; } .fh-icb.can:hover::after, .fh-icb.can:focus-visible::after { opacity: 1; }
  .fh h1, .fh-name { font-size: 40px; } input.fh-name { margin-left: -8px; padding: 2px 8px; border-radius: 12px; width: calc(100% + 8px); } input.fh-name:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); } input.fh-name:focus { outline: 2px solid var(--acc); background: var(--panel); }
  .fh-sub { font-size: 17px; } .fh-acts { gap: 14px; margin-top: 18px; }
  .fnew { margin-left: 8px; }
  #fim, #fdlg { position: fixed; inset: 0 0 0 var(--side); z-index: 46; display: grid; place-items: center; padding: 24px; background: rgba(0,0,0,.55); }
  .fdlg-box { width: min(520px, 100%); } .fdlg-box p { margin: 12px 0 0; color: var(--ink2); font-size: 16px; line-height: 1.45; } .fdlg-in { display: block; width: 100%; height: 50px; margin-top: 16px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 700 18px Arial, Helvetica, sans-serif; } .fdlg-in:focus { outline: 2px solid var(--acc); }
  .fdlg-box .btn.bad { background: linear-gradient(180deg, #ff6a6a, #c42727); color: #fff; } .fdlg-box .cvm-foot .btn { height: 46px; font-size: 15.5px; }
  .fim-box { width: min(820px, 100%); } .fim-main { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 28px; margin-top: 16px; }
  .fim-pv { position: relative; display: block; width: 240px; height: 240px; border-radius: 20px; overflow: hidden; background: var(--panel2) center/cover; box-shadow: 0 2px 4px rgba(0,0,0,.25), 0 26px 50px -26px rgba(0,0,0,.85); } .fim-cap { margin: 12px 0 0; font-size: 15px; color: var(--ink3); } .fim-cap b { display: block; color: var(--ink); font-size: 18px; }
  .fim-opts { min-width: 0; max-height: min(62vh, 540px); overflow-y: auto; padding: 2px; } .fim-opts .lab { margin: 0 0 10px; } .fim-opts .lab ~ .lab { margin-top: 18px; }
  .fim-cols, .fim-emo, .fim-gl, .fim-pics { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .fim-col { width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(180deg, color-mix(in srgb, var(--c) 82%, #fff), color-mix(in srgb, var(--c) 72%, #000)); box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 0 0 1px rgba(0,0,0,.25); } .fim-col.on { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--ink); }
  .fim-e, .fim-g { width: 46px; height: 46px; border-radius: 12px; display: grid; place-items: center; font-size: 26px; line-height: 1; color: var(--ink); background: var(--panel2); } .fim-e:hover, .fim-g:hover { box-shadow: inset 0 0 0 1px var(--ink3); } .fim-e.on, .fim-g.on, .fim-p.on { box-shadow: inset 0 0 0 2px var(--ink); }
  .fim-p { width: 58px; height: 58px; border-radius: 10px; background: var(--panel2) center/cover; box-shadow: 0 0 0 1px var(--line); } .fim-p.on { box-shadow: 0 0 0 3px var(--ink); }
  .fim-in { width: 120px; height: 46px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 20px Arial, sans-serif; text-align: center; } .fim-in:focus { outline: 2px solid var(--acc); }
}
/* ===== end folders ===== */

/* ---------- Night Shift (Green Dickhead), Glass Red (Red Bitch) and Unnamed Bitch: the desktop's newer styles, light or dark.
   Play and pause keys carry the style's accent; every other key keeps the style's own material ---------- */
html[data-skin="nightshift"] { --bg: #121212; --bgimg: linear-gradient(180deg, #262626 0, #121212 340px, #121212);
  --panel: #181818; --panel2: #262626; --line: #2c2c2c; --ink: #ffffff; --ink2: rgba(255,255,255,.84); --ink3: rgba(255,255,255,.72); --acc: #ffffff; --onacc: #000;
  --btn: #2a2a2a; --btnhi: transparent; --btnsh: none; --bar: rgba(0,0,0,.96);
  --play: #1ed760; --pk-bg: #1ed760; --pk-ink: #000; --pk-sh: 0 8px 20px -8px rgba(0,0,0,.7); }
html[data-skin="nightshift"][data-tone="light"] { --bg: #ffffff; --bgimg: linear-gradient(180deg, #ececec 0, #ffffff 340px, #ffffff);
  --panel: #f6f6f6; --panel2: #ececec; --line: #dcdcdc; --ink: #000; --ink2: #333; --ink3: #555; --acc: #000; --onacc: #fff;
  --btn: #ececec; --bar: rgba(255,255,255,.96); --play: #0a7a35; --pk-sh: 0 6px 16px -8px rgba(0,0,0,.4); }
html[data-skin="glassred"] { --bg: #1c1c1e; --bgimg: linear-gradient(180deg, #252527, #1c1c1e 360px, #1c1c1e);
  --panel: #2c2c2e; --panel2: #3a3a3c; --line: #3d3d40; --ink: #f5f5f7; --ink2: rgba(245,245,247,.85); --ink3: rgba(245,245,247,.72); --acc: #f5f5f7; --onacc: #1d1d1f;
  --btn: rgba(255,255,255,.12); --btnhi: transparent; --btnsh: none; --bar: rgba(30,30,32,.74); --glass: blur(24px) saturate(1.8);
  --play: #ff4f6a; --pk-bg: #fa2d48; --pk-ink: #fff; --pk-sh: 0 8px 20px -8px rgba(250,45,72,.6); }
html[data-skin="glassred"][data-tone="light"] { --bg: #ffffff; --bgimg: none;
  --panel: #ffffff; --panel2: #f2f2f7; --line: #e0e0e5; --ink: #1d1d1f; --ink2: #3f3f44; --ink3: #5e5e64; --acc: #1d1d1f; --onacc: #fff;
  --btn: rgba(0,0,0,.06); --bar: rgba(250,250,252,.78); --play: #d6153a; --pk-sh: 0 6px 16px -6px rgba(250,45,72,.55); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) :is(#dsw, .pw, #cvm) { --hl: var(--play); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) .rkey { color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) :is(.rplay, .pbtn, #mini #mp, #np .npb .pp, .cdb .pp) { border-radius: 50%; color: var(--pk-ink); background: var(--pk-bg); border: 0; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: var(--pk-sh); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) #mini #mp { width: 38px; height: 38px; box-shadow: none; }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) :is(.rplay, .pbtn, #mini #mp, #np .npb .pp, .cdb .pp):active:not(:disabled) { filter: brightness(.92); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) #mini .ring { background: conic-gradient(var(--play) calc(var(--p) * 1%), color-mix(in srgb, var(--ink) 16%, transparent) 0); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) :is(#np input[type=range], .cdc input) { accent-color: var(--play); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"]) nav button.on { color: var(--play); }
html[data-skin="unnamed"] { --bg: #0b0b0d; --bgimg: none;
  --panel: #141417; --panel2: #1e1e24; --line: #2a2a31; --ink: #f6f6f8; --ink2: rgba(246,246,248,.84); --ink3: rgba(246,246,248,.72); --acc: #b9a4ff; --onacc: #0b0b0d;
  --btn: #202026; --btnhi: transparent; --btnsh: none; --bar: rgba(16,16,19,.88); --glass: blur(24px) saturate(1.6);
  --play: #b9a4ff; --pk-bg: #f6f6f8; --pk-ink: #0b0b0d; --pk-sh: 0 8px 24px -10px rgba(0,0,0,.7); }
html[data-skin="unnamed"][data-tone="light"] { --bg: #fafafb; --bgimg: none;
  --panel: #ffffff; --panel2: #f1f1f4; --line: #e3e3e9; --ink: #0e0e13; --ink2: #34343c; --ink3: #5a5a64; --acc: #5b3fd6; --onacc: #fff;
  --btn: #ffffff; --bar: rgba(255,255,255,.9); --play: #5b3fd6; --pk-bg: #0e0e13; --pk-ink: #fff; --pk-sh: 0 6px 16px -8px rgba(20,20,40,.4); }
html[data-skin="pudding"] { --bg: #1a0f0b; --bgimg: none;
  --panel: #261712; --panel2: #31201a; --line: #4a3126; --ink: #f9ecdc; --ink2: rgba(249,236,220,.88); --ink3: rgba(249,236,220,.74); --acc: #f0b85a; --onacc: #2a160d;
  --btn: #5b3a2b; --btnhi: transparent; --btnsh: inset 0 1px 0 rgba(255,226,190,.3), 0 3px 0 rgba(240,170,90,.32), 0 7px 12px -5px rgba(240,170,90,.34); --bar: rgba(30,18,13,.92);
  --play: #f0b85a; --pk-bg: linear-gradient(180deg, #f8d58c, #f0b85a); --pk-ink: #2a160d; --pk-sh: inset 0 1px 0 rgba(255,255,255,.6), 0 4px 0 rgba(240,170,80,.4), 0 8px 16px -4px rgba(240,170,80,.5); }
html[data-skin="pudding"][data-tone="light"] { --bg: #fbf3e2; --bgimg: none;
  --panel: #fffaf0; --panel2: #f6ead2; --line: #e6d4ae; --ink: #3a2418; --ink2: #5a3a28; --ink3: #6e4d3a; --acc: #c9782a; --onacc: #fff;
  --btn: #fffdf6; --btnsh: inset 0 1px 0 #fff, 0 3px 0 rgba(224,160,70,.4), 0 7px 12px -5px rgba(224,160,70,.4); --bar: rgba(255,250,240,.94);
  --play: #a85d14; --pk-bg: linear-gradient(180deg, #f6c36d, #e8a54b); --pk-ink: #2b1608; --pk-sh: inset 0 1px 0 rgba(255,255,255,.8), 0 4px 0 rgba(214,150,60,.45), 0 8px 16px -4px rgba(214,150,60,.55); }
html[data-skin="pudding"] :is(.btn, .rkey, .ib) { border-radius: 14px; }
html[data-skin="pudding"] :is(.btn, .rkey, .ib, .rplay, .pbtn, #np .npb .pp):active:not(:disabled) { transform: translateY(3px); box-shadow: inset 0 2px 5px rgba(20,8,3,.35), 0 1px 0 rgba(240,170,90,.3); filter: none; }
html[data-skin="soundboard"] { --bg: #0a0908; --bgimg: none;
  --panel: #151210; --panel2: #1e1a17; --line: #342c26; --ink: #f4ecdb; --ink2: rgba(244,236,219,.86); --ink3: rgba(244,236,219,.72); --acc: #e0b865; --onacc: #14100d;
  --btn: #2a2420; --btnhi: transparent; --btnsh: inset 0 1px 0 rgba(255,240,210,.18), 0 2px 5px rgba(0,0,0,.6); --bar: rgba(15,12,10,.95);
  --play: #e0b865; --pk-bg: linear-gradient(180deg, #fbf3dc, #d6c697); --pk-ink: #1a1410; --pk-sh: 0 0 0 3px #0a0908, 0 0 0 5px #e0b865; }
html[data-skin="soundboard"][data-tone="light"] { --bg: #efe5cf; --bgimg: none;
  --panel: #f9f2e0; --panel2: #eee3c8; --line: #d3c49f; --ink: #1f1810; --ink2: #3b2f20; --ink3: #5a4a35; --acc: #8a5a14; --onacc: #fff;
  --btn: #f4ead0; --btnsh: inset 0 1px 0 #fff, 0 2px 4px rgba(60,40,10,.25); --bar: rgba(249,242,224,.95);
  --play: #8a5a14; --pk-bg: linear-gradient(180deg, #4a4038, #17120e); --pk-ink: #f4ecdb; --pk-sh: 0 0 0 3px #efe5cf, 0 0 0 5px #8a5a14; }
html[data-skin="soundboard"] :is(.rplay, .pbtn, #np .npb .pp) { outline: 2px dotted var(--acc); outline-offset: 6px; }
html[data-skin="soundboard"] #mini .ring { background: repeating-conic-gradient(var(--play) 0 4deg, transparent 4deg 9deg); }
html[data-skin="soundboard"] :is(#np input[type=range], .cdc input) { height: 8px; background: repeating-linear-gradient(105deg, var(--acc) 0 2px, transparent 2px 5px); border-radius: 5px; }
html[data-skin="unnamed"] :is(nav, #mini) { -webkit-backdrop-filter: blur(24px) saturate(1.6); backdrop-filter: blur(24px) saturate(1.6); }
html[data-skin="unnamed"] :is(.btn, .rkey, .ib) { border-radius: 999px; }
html[data-skin="glassred"] :is(nav, #mini) { -webkit-backdrop-filter: blur(24px) saturate(1.8); backdrop-filter: blur(24px) saturate(1.8); }

/* readable project page (owner): bigger song titles, roomier rows, stronger secondary text */
.pw-row { min-height: 56px; } .pw-tt b { font-size: 16.5px !important; } .pw-tt small { font-size: 13.5px !important; color: var(--ink2) !important; } .pw-d, .pw-len { font-size: 14px !important; color: var(--ink2) !important; } .pw-st { font-size: 13px !important; } .pw-disc { font-size: 13.5px !important; color: var(--ink) !important; }
/* project view switch (bottom right) and the simple view: big cover left, title, play/shuffle and one plain list on the right */
.pw-view { position: fixed; right: 22px; bottom: 22px; z-index: 30; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); }
.pw.simple { display: grid; grid-template-columns: minmax(240px, 400px) minmax(0, 560px); column-gap: 48px; justify-content: center; align-items: start; }
.pw.simple > * { grid-column: 2; } .pw.simple > .pw-wash { grid-column: 1 / -1; grid-row: 1; } .pw.simple > .pw-view { grid-column: auto; } .pw.simple > .pw-top { grid-column: 1 / -1; grid-row: 1; }
.pw.simple .pw-hero { display: contents; } .pw.simple .pw-l { grid-column: 1; grid-row: 2 / span 3; position: sticky; top: 24px; } .pw.simple .pw-l .pw-cov { width: 100% !important; height: auto !important; aspect-ratio: 1; }
.pw.simple .pw-r { grid-column: 2; grid-row: 2; } .pw.simple > .pw-discs { grid-row: 3; } .pw.simple > .pw-list { grid-row: 4; } .pw.simple .pw-kick, .pw.simple #pwdl, .pw.simple #pwshare, .pw.simple #pwadd, .pw.simple .pw-cloud { display: none !important; } .pw.simple .pw-title { font-size: 30px !important; }
.pw.simple .pw-discs { grid-template-columns: 1fr !important; } .pw.simple .pw-st { display: none !important; } .pw.simple .pw-dk { width: auto !important; } .pw.simple .pw-l { width: 100% !important; max-width: 400px; } .pw.simple .pw-l .pw-cov { width: 100% !important; max-width: 400px; border-radius: 14px; }
.pw.simple .pw-row { grid-template-columns: 34px minmax(0, 1fr) 36px !important; row-gap: 0 !important; min-height: 58px; } .pw.simple .pw-n { grid-row: 1 / span 2; } .pw.simple .pw-tt { grid-column: 2; grid-row: 1; } .pw.simple .pw-tt small, .pw.simple .pw-len { display: none !important; }
.pw.simple .pw-d { display: block !important; grid-column: 2; grid-row: 2; font-size: 13px !important; color: var(--ink3) !important; } .pw.simple .pw-row > .more { grid-column: 3; grid-row: 1 / span 2; } .pw.simple .pw-disc { border-bottom: 0 !important; margin-top: 14px; }

/* the cover is just the picture (owner: no case strip or shine); "Change cover" only while pointing at it; no cloud badge (everything here is in the cloud) */
.pw-cov::before, .pw-cov::after { content: none !important; display: none !important; } .pw-cov { border-radius: 10px !important; }
.pw-cov.can span { visibility: hidden; } .pw-cov.can:hover span, .pw-cov.can:focus-visible span { visibility: visible; } .pw-cloud { display: none !important; }
/* bh-addlib: the undesignated drawer under a project's tracklist, and Add to library from a share link (/app?add=<id>) */
.cuts { margin: 16px 0 0; } .cuts-h { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 22px; font: inherit; font-weight: 700; font-size: 15px; color: var(--ink2); background: transparent; border: 1px solid color-mix(in srgb, var(--ink) 22%, transparent); -webkit-touch-callout: none; user-select: none; } .cuts-h svg { transition: transform .2s; } .cuts.open .cuts-h svg { transform: rotate(90deg); }
.cuts-list { list-style: none; margin: 10px 0 0; padding: 6px 0; border-radius: 14px; border: 2px dashed color-mix(in srgb, var(--ink) 18%, transparent); } .cuts-list li { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 8px 0 14px; } .cuts-list li b { display: block; font-size: 16px; } .cuts-list li small { display: block; color: var(--ink2); font-size: 13px; } .cuts-list li .grow { flex: 1; min-width: 0; } .cuts-list .cuts-empty { color: var(--ink2); font-size: 14px; padding: 8px 14px; }
/* bh-instrumentals: the Instrumentals drawer next to Undesignated: the two handles side by side, an open drawer's list full width below */
.drawers { display: grid; grid-template-columns: auto auto minmax(0, 1fr); column-gap: 10px; row-gap: 0; align-items: start; margin: 16px 0 0; } .drawers > .cuts { display: contents; }
.drawers .cuts-h { grid-row: 1; justify-self: start; white-space: nowrap; } @media (max-width: 600px) { .drawers { column-gap: 8px; } .drawers .cuts-h { padding: 0 12px; gap: 5px; font-size: 14px; } } .drawers .cuts:not(.instd) .cuts-h { grid-column: 1; } .drawers .instd .cuts-h { grid-column: 2; } .drawers > .cuts:only-child .cuts-h { grid-column: 1; }
.drawers .cuts-list { grid-column: 1 / -1; } .drawers .cuts:not(.instd) .cuts-list { grid-row: 2; } .drawers .instd .cuts-list { grid-row: 3; }
.cuts.drop .cuts-h, .cuts.drop .cuts-list { border-color: var(--acc); background: color-mix(in srgb, var(--acc) 14%, transparent); }
.cuts-list li.dr-row { cursor: pointer; border-radius: 10px; padding-left: 6px; } .cuts-list li.dr-row.on { background: color-mix(in srgb, var(--ink) 9%, transparent); } .cuts-list li.dr-row.on b { color: var(--play, var(--acc)); }
.dr-n { flex: none; width: 30px; height: 36px; display: grid; place-items: center; color: var(--ink3); font-weight: 700; font-size: 14px; background: none !important; box-shadow: none !important; } .dr-add { padding: 6px 10px 8px !important; min-height: 0 !important; } .dr-add .btn { display: inline-flex; align-items: center; gap: 6px; }
.cuts-list li.up { cursor: default; } .cuts-list li.up .pw-bar { display: block; height: 4px; margin-top: 4px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 14%, transparent); } .cuts-list li.up .pw-bar i { display: block; height: 100%; border-radius: 2px; background: var(--acc); }
.inst-of { display: inline; padding: 0; margin: 0; border: 0; min-height: 0; height: auto; background: none !important; box-shadow: none !important; font: inherit; color: var(--acc); text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px; cursor: pointer; } .inst-of:focus-visible, .inst-chip:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; border-radius: 4px; }
.inst-chip { display: inline-flex; align-items: center; height: 20px; margin-left: 8px; padding: 0 8px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent); background: color-mix(in srgb, var(--acc) 14%, transparent) !important; box-shadow: none !important; color: var(--ink); font: 700 11.5px Arial, sans-serif; vertical-align: 2px; }
.songs li > .psd:first-child { cursor: pointer; } .songs li > .psd:first-child:focus-visible { outline: 2px solid var(--acc); outline-offset: -2px; border-radius: 10px; }
.disc-solo { display: inline-flex; align-items: center; margin-left: 8px; padding: 2px 9px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--ink) 22%, transparent); color: var(--ink2); font-size: 12px; font-weight: 700; white-space: nowrap; } .disc-h .grow { flex: 1; } .disc-h .dmore { width: 36px; height: 36px; display: grid; place-items: center; color: var(--ink2); background: none !important; box-shadow: none !important; }
/* Library: the row under Projects | Albums (All songs · Undesignated), plain small links like the desktop's */
.lsub { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 2px 2px 12px; } .lsub button { padding: 4px 2px; font-size: 15px; font-weight: 700; color: var(--ink2); background: none !important; box-shadow: none !important; border-bottom: 2px solid transparent; } .lsub button.on { color: var(--ink); border-bottom-color: var(--acc); }
.ud-dirs { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 6px; } .ud-dir { display: inline-flex; align-items: center; border-radius: 12px; background: var(--btn); box-shadow: var(--btnsh); } .ud-dir .more { width: 36px; height: 44px; display: grid; place-items: center; color: var(--ink2); background: none !important; box-shadow: none !important; }
.ud-dirb { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 6px 0 14px; color: var(--ink); background: none !important; box-shadow: none !important; } .ud-dirb b { font-size: 15px; } .ud-dirb small { color: var(--ink2); font-size: 13px; } .ud-dirb svg { width: 20px; height: 20px; } .ud-new { border-radius: 12px; border: 1px dashed color-mix(in srgb, var(--ink) 28%, transparent); padding-right: 14px; }
.ud-note { font-size: 13.5px; margin: 6px 2px 4px; } .ud-g { margin-top: 14px; } .ud-h { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 2px; text-align: left; color: var(--ink); background: none !important; box-shadow: none !important; } .ud-h b { font-size: 17px; } .ud-h small { color: var(--ink2); font-size: 13px; }
.ud-cov { flex: none; width: 44px; height: 44px; border-radius: 8px; display: grid; place-items: center; background-size: cover; background-position: center; color: var(--ink2); box-shadow: 0 2px 8px rgba(0,0,0,.3); }
.ud-top { display: flex; align-items: center; margin-bottom: 6px; } .ud-top .grow { flex: 1; } .ud-art { display: grid !important; place-items: center; color: var(--ink2); } .ud-art svg { width: 64px; height: 64px; }
.pw.simple .daw-tag { display: none !important; } /* simple view: no DAW icons on the songs */
.pw-row[data-tid] { cursor: pointer; }

/* project rows like untitled.stream (owner): no motion at all; the playing song is marked only by its bars; the row under the pointer gets a quiet rounded highlight; instant response */
.pw-row, .pw-row * { transition: none !important; animation-duration: 0s; } .pw-row { border-radius: 8px; }
.pw-row.on { background: transparent !important; box-shadow: none !important; } .pw-row:hover, .pw-row.on:hover { background: color-mix(in srgb, var(--ink) 7%, transparent) !important; }
.pw-row.on .pw-tt b { color: var(--ink) !important; } .pw-row .pw-n .eq i { animation-duration: .9s; }

/* cover window, plain (owner): no film-strip edges, no jewel-case frame; just the cover and a simple row of thumbnails */
html .cvm-strip { background: none !important; padding: 10px 2px !important; } html .cvm-th { border-radius: 8px; opacity: .8; } html .cvm-th.on { box-shadow: 0 0 0 2px var(--hl) !important; }
html .cvm-jc { padding: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; } html .cvm-jc::after, html .cvm-hinge { display: none !important; } html .cvm-pv { border-radius: 12px !important; box-shadow: 0 18px 40px -22px rgba(0,0,0,.55); }
/* ---------- bh-playerbar: one player design (the desktop's): the wide mini player is the waveform pill, phones keep a compact
   pill with a thin progress line, and Now Playing and the CD screen use the compact controls with a thin timeline ---------- */
#mini .mw, #mini .mtime, #mini .mx, #mini .mline { display: none; }
#mini .mline { position: absolute; left: 24px; right: 24px; bottom: 0; height: 2px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 16%, transparent); pointer-events: none; overflow: hidden; } #mini .mline i { position: absolute; inset: 0; background: var(--ink); transform: scaleX(0); transform-origin: left center; }
@media (max-width: 899px) { #mini .mline { display: block; } #mini .ring { order: -3; } #mini .mt { order: -2; } #mini #mdev { order: -1; } }
#mini .pbx-rep, .pbx .pbx-rep { position: relative; } :is(#mini, .pbx) .pbx-rep i { display: none; position: absolute; right: 7px; top: 7px; min-width: 12px; height: 12px; padding: 0 2px; border-radius: 6px; font: 800 8.5px/12px Arial, sans-serif; font-style: normal; background: var(--hl, var(--acc)); color: var(--onacc, #000); } :is(#mini, .pbx) .pbx-rep.one i { display: block; }
:is(#mini, .pbx) [data-pb][aria-pressed="true"] { color: var(--hl, var(--acc)) !important; }
@media (min-width: 900px) {
  #mini { left: calc(var(--side) + 16px) !important; right: 16px; width: auto; transform: none; bottom: 16px; height: 66px; border-radius: 33px; padding: 7px 14px 7px 8px; display: flex; gap: 10px; overflow: visible; box-shadow: 0 16px 36px -18px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.06); }
  #mini .ring { flex: none; padding: 0; background: none !important; } #mini.live .disc { animation: none; } #mini .disc::after { display: none; } /* calm: only the playhead moves */
  #mini .mt { flex: 0 1 220px; min-width: 110px; } #mini .mt b { font-size: 15px; color: var(--ink); } #mini .mt small { font-size: 13px; color: var(--ink2); }
  #mini .mw { display: block; position: relative; flex: 1 1 auto; min-width: 90px; height: 40px; margin: 0 6px; cursor: pointer; touch-action: none; }
  #mini .mtime { display: inline; flex: none; font: 600 13px/1 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--ink2); white-space: nowrap; font-variant-numeric: tabular-nums; } #mini #mt0 { color: var(--ink); }
  #mini .mx { display: grid; } #mini .ib { flex: none; width: 38px; height: 38px; color: var(--ink); } #mini .ib svg { width: 20px; height: 20px; } #mini #mp { width: 44px; height: 44px; margin: 0 2px; } #mini #mp svg { width: 20px; height: 20px; }
  #mini .msep { display: block; flex: none; width: 1px; height: 22px; margin: 0 4px; background: var(--line); }
  #mini .mvol { display: flex; align-items: center; flex: none; } #mini #mvol { width: 84px; accent-color: var(--ink); }
  #mini.remote .mhub { display: none; }
  #mini .ib:not(#mp) { background: none !important; box-shadow: none !important; border-color: transparent !important; }
  #mini #mp { color: #0b0d11; background: linear-gradient(180deg, #ffffff, #dfe3e8); box-shadow: inset 0 -2px 0 rgba(0,0,0,.08), 0 6px 14px -6px rgba(0,0,0,.6); } :where(html[data-tone="light"]) #mini #mp { color: #fff; background: linear-gradient(180deg, #2a3039, #12161c); } /* the main key, like the project page's (styles with their own play key keep it) */
  body:has(#mini:not([hidden])) .pw-view { bottom: 100px; } /* the project view switch sits above the bar */
}
@media (min-width: 900px) and (max-width: 1180px) { #mini .msep, #mini #mvol, #mini .msl, #mini #mt1 { display: none; } #mini .mt { flex-basis: 160px; } }
#mini .mw-c { position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; color: var(--ink); } #mini .mw-base { opacity: .3; }
#mini .mw-on { position: absolute; inset: 0; clip-path: inset(0 100% 0 0); pointer-events: none; }
#mini .mw-head { position: absolute; inset: 1px 0; pointer-events: none; will-change: transform; } #mini .mw-head::before { content: ''; position: absolute; left: -1px; top: 0; bottom: 0; width: 2px; border-radius: 2px; background: var(--hl, var(--acc)); }
#mini .mw::after { content: ''; position: absolute; top: 4px; bottom: 4px; left: var(--hx, 0); width: 1px; background: var(--ink3); opacity: 0; pointer-events: none; } #mini .mw.hov::after { opacity: .55; }
#mini .mw-tip { position: absolute; left: 0; bottom: calc(100% + 10px); padding: 3px 8px; border-radius: 7px; font: 700 12.5px/1.3 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--ink); background: var(--panel2); border: 1px solid var(--line); white-space: nowrap; pointer-events: none; opacity: 0; } #mini .mw-tip.on { opacity: 1; }
/* (B): shuffle · previous · big round play · next · repeat, and the thin timeline under it */
.pbx { display: flex !important; align-items: center; justify-content: space-between !important; gap: 0 !important; width: 100%; max-width: 380px; margin-left: auto !important; margin-right: auto !important; }
.pbx > button:not(.pp) { width: 48px !important; height: 48px !important; background: none !important; box-shadow: none !important; border: 0 !important; color: var(--ink) !important; } .pbx > button:not(.pp) svg { width: 24px !important; height: 24px !important; }
.pbx > button.pbx-sm { color: var(--ink3) !important; } .pbx > button.pbx-sm svg { width: 21px !important; height: 21px !important; }
.pbx > .pp { width: 70px !important; height: 70px !important; border-radius: 50%; } .pbx > .pp svg { width: 28px !important; height: 28px !important; }
.tl { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 520px; margin: 0 auto; }
.tl-t { flex: none; min-width: 38px; font: 600 13px/1 Arial, sans-serif; font-variant-numeric: tabular-nums; color: var(--ink2); } .tl-a { text-align: right; } .tl-b { text-align: left; }
.tl-bar { --f: 0; position: relative; flex: 1; height: 24px; cursor: pointer; touch-action: none; outline: none; }
.tl-bar::before, .tl-fill { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 22%, transparent); }
.tl-fill { background: var(--ink); clip-path: inset(0 calc(100% - var(--f) * 100%) 0 0 round 2px); }
.tl-th { position: absolute; left: 0; right: 0; top: 50%; height: 0; transform: translateX(calc(var(--f) * 100%)); pointer-events: none; }
.tl-th::before { content: ''; position: absolute; left: -6px; top: -6px; width: 12px; height: 12px; border-radius: 50%; background: var(--ink); box-shadow: 0 1px 4px rgba(0,0,0,.45); opacity: 0; transform: scale(.4); transition: opacity .12s, transform .12s; }
@media (hover: hover) { .tl-bar:hover .tl-th::before { opacity: 1; transform: none; } } .tl.drag .tl-th::before, .tl-bar:focus-visible .tl-th::before { opacity: 1; transform: none; }
.tl-bar:focus-visible::before { box-shadow: 0 0 0 2px color-mix(in srgb, var(--hl, var(--ink)) 55%, transparent); }
#np .npb.pbx { margin-top: 26px; } #np .tl { margin-top: 14px; } #np .npx { padding-top: 22px; }
.cdc .cdb.pbx { margin-top: 0; } .cdc .tl { margin-top: 10px; } #cd.lt3d .tl-t { color: rgba(18,22,29,.7); }
.pbq-n { width: 20px; flex: none; text-align: center; font-size: 13px; color: var(--ink3); font-variant-numeric: tabular-nums; } .pbq-now { margin-left: auto; color: var(--hl, var(--acc)); font-weight: 700; }
/* ---------- end bh-playerbar ---------- */
/* ---------- bh-motion: one motion system (Liquid Glass feel). Curves and times are variables; only transform, opacity and filter move; reduced motion turns it all off ---------- */
:root { --spring: cubic-bezier(.2,.9,.25,1.15); --spring-soft: cubic-bezier(.3,1.2,.4,1); --spring-press: cubic-bezier(.3,1.6,.5,1); --ease-out: cubic-bezier(.22,1,.36,1); --ease-in: cubic-bezier(.5,0,.9,.6);
  --d-press: 90ms; --d-fast: 180ms; --d-med: 300ms; --d-slow: 480ms; --d-page: 360ms; --stagger: 28ms; }
@media (prefers-reduced-motion: reduce) { :root { --d-press: .01ms; --d-fast: .01ms; --d-med: .01ms; --d-slow: .01ms; --d-page: .01ms; --stagger: 0ms; } *, *::before, *::after { animation-duration: .01ms !important; animation-delay: 0s !important; transition-duration: .01ms !important; } }
@keyframes m-toast { from { opacity: 0; transform: translateX(-50%) translateY(16px) scale(.94); } }
@keyframes m-sheet { from { opacity: 0; transform: translateY(14px) scale(.96); } }
.toast { animation: m-toast var(--d-slow) var(--spring) backwards; transition: opacity var(--d-fast) var(--ease-out), transform var(--d-fast) var(--ease-out); } .toast.out { opacity: 0; transform: translateX(-50%) translateY(8px) scale(.96); }
html #sheet > div, html #np { animation: none; } html #np { transform-origin: 50% 100%; } /* the sheet and Now Playing are moved by the motion script (once, when they open: a repaint while open does not replay) */
#sheet { -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); } #fdlg { -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
#sheet .grab { position: relative; touch-action: none; cursor: grab; } #sheet .grab::before { content: ''; position: absolute; inset: -14px -70px; } /* a big grab area: drag it down to close the sheet */
.dsw-box.dsw-in { animation: m-sheet var(--d-slow) var(--spring) backwards; }
:where(.btn, .chip, .si, .rplay, .pbtn, nav button, #mini button, .back) { transition: transform var(--d-fast) var(--spring-press); } :where(.btn, .chip, .si, .rplay, .pbtn, nav button, #mini button, .back):active:not(:disabled) { transform: scale(.95); transition-duration: var(--d-press); }
.chip { transition: background-color var(--d-fast) var(--ease-out), color var(--d-fast) var(--ease-out), transform var(--d-fast) var(--spring-press); }
.cs-sw::after { left: 3px; transition: transform var(--d-slow) var(--spring), background var(--d-med); } .cs-sw[aria-checked="true"]::after { left: 3px; transform: translateX(24px); } .cs-sw { transition: background var(--d-med) var(--ease-out), border-color var(--d-med); }
.shw-sw i { transition: transform var(--d-slow) var(--spring), background var(--d-med); } .shw-sw { transition: background var(--d-med) var(--ease-out); }
nav::before { content: ''; position: absolute; left: 0; top: 0; width: var(--iw, 0px); height: var(--ih, 0px); transform: translate(var(--ix, 0px), var(--iy, 0px)); border-radius: 16px; background: color-mix(in srgb, var(--ink) 11%, transparent); opacity: 0; pointer-events: none; z-index: -1; } /* the bar's highlight slides to the page you pick */
nav.nt-on::before { opacity: 1; } nav.nt-go::before { transition: transform var(--d-slow) var(--spring), opacity var(--d-fast); } nav.nt-on button.on { background: none; }
/* ---------- bh-artist-web: the Artist profile, profiles (X and Instagram), the Artist profile editor ---------- */
:root { --vpl: 16px; --vpr: 16px; }
@media (min-width: 900px) { :root { --vpl: max(28px, calc((100vw - var(--side)) / 2 - 560px)); --vpr: var(--vpl); } html.side-off { --vpl: max(56px, calc((100vw - var(--side)) / 2 - 560px)); } }
.ap, .pf, .aed, #sheet .pfe, #sheet .aed-ts { --hl: var(--acc); } html[data-skin="dk"] :is(.ap, .pf, .aed, #sheet .pfe, #sheet .aed-ts) { --hl: #78bcff; } html[data-skin="dk"][data-tone="light"] :is(.ap, .pf, .aed, #sheet .pfe, #sheet .aed-ts) { --hl: #1f6fd6; }
.ap { --apacc: var(--hl); position: relative; }
.pf .btn.sm, .aed .btn.sm, #sheet .pfe .btn.sm, #sheet .aed-ts .btn.sm { height: 38px; padding: 0 16px; font-size: 14.5px; } .btn.sm svg { width: 17px; height: 17px; flex: none; }
.art-link { display: inline-flex; align-items: center; gap: 3px; color: inherit; font: inherit; font-weight: 700; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 3px; cursor: pointer; } .art-link svg { width: 15px; height: 15px; flex: none; }
.sec-h .art-link { text-decoration: none; } .sec-h .art-link:hover { text-decoration: underline; }
/* the floating keys over the hero; the bar fills in once you scroll past it */
.ap-bar, .pf-bar { position: fixed; z-index: 8; top: 0; left: var(--side, 0px); right: 0; display: flex; align-items: center; gap: 8px; padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 10px; pointer-events: none; transition: background .2s, box-shadow .2s; }
.ap-bar > *, .pf-bar > * { pointer-events: auto; }
.ap-bt { flex: 1; min-width: 0; text-align: center; font-size: 17px; font-weight: 800; color: var(--ink); opacity: 0; transition: opacity .2s; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none !important; }
.ap-bar.solid, .pf-bar.solid { background: var(--bar); -webkit-backdrop-filter: blur(18px) saturate(1.3); backdrop-filter: blur(18px) saturate(1.3); box-shadow: 0 1px 0 var(--line); } .ap-bar.solid .ap-bt, .pf-bar.solid .ap-bt { opacity: 1; }
.ap-fb { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; flex: none; color: #fff; background: rgba(8,10,14,.46); -webkit-backdrop-filter: blur(12px) saturate(1.4); backdrop-filter: blur(12px) saturate(1.4); box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 0 0 1px rgba(255,255,255,.08), 0 4px 14px -6px rgba(0,0,0,.6); }
.ap-fb svg { width: 20px; height: 20px; } .ap-fb:active { transform: scale(.93); }
.ap-bar.solid .ap-fb, .pf-bar.solid .ap-fb { color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); }
.ap-nodata { padding-top: 64px; }
/* the hero: a big picture that fades into the page (without one: the newest cover, large and blurred, with the cover on top) */
.ap-hero { position: relative; margin: calc(-12px - env(safe-area-inset-top, 0px)) calc(-1 * var(--vpr)) 0 calc(-1 * var(--vpl)); height: min(64vh, 128vw, 560px); overflow: hidden; -webkit-mask-image: linear-gradient(180deg, #000 0, #000 50%, rgba(0,0,0,.6) 72%, transparent 100%); mask-image: linear-gradient(180deg, #000 0, #000 50%, rgba(0,0,0,.6) 72%, transparent 100%); }
.ap-ph { position: absolute; inset: 0; background: var(--panel2) center / cover no-repeat; }
html[data-tone="light"] .ap-hero { -webkit-mask-image: linear-gradient(180deg, #000 0, #000 40%, rgba(0,0,0,.32) 68%, transparent 92%); mask-image: linear-gradient(180deg, #000 0, #000 40%, rgba(0,0,0,.32) 68%, transparent 92%); } /* light: the photo is gone before the name, so dark text stays sharp */
.ap-ph::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.4), rgba(0,0,0,0) 24%); }
.ap-ph.ap-blur { inset: -50px; filter: blur(40px) saturate(1.4) brightness(.8); }
.ap-ph.ap-none { background: radial-gradient(80% 70% at 50% 30%, color-mix(in srgb, var(--apacc) 50%, transparent), transparent 72%), var(--panel); }
.ap-cov { position: absolute; left: 50%; top: calc(62px + env(safe-area-inset-top, 0px)); width: min(54vw, 250px); aspect-ratio: 1; transform: translateX(-50%); border-radius: 16px; background: var(--panel2) center / cover; box-shadow: 0 34px 60px -26px rgba(0,0,0,.9), 0 0 0 1px rgba(255,255,255,.1); }
.ap-noimg .ap-hero { height: min(58vh, 118vw, 480px); }
.ap-head { position: relative; z-index: 1; margin-top: -92px; text-align: center; }
.ap-name { margin: 0 auto; max-width: 900px; font-size: clamp(36px, 10.5vw, 48px); line-height: 1.04; font-weight: 800; letter-spacing: -.01em; color: var(--ink); text-shadow: 0 2px 22px color-mix(in srgb, var(--bg) 75%, transparent); overflow-wrap: anywhere; }
.ap-ver { display: inline-grid; place-items: center; vertical-align: .1em; margin-left: 8px; } .ap-ver svg { width: 26px; height: 26px; color: #78bcff; } html[data-tone="light"] .ap-ver svg { color: #1f6fd6; }
.ap-tag { margin: 8px auto 0; max-width: 560px; color: var(--ink2); font-size: 16.5px; line-height: 1.4; }
.ap-acts { display: flex; align-items: center; justify-content: center; gap: 34px; margin: 24px 0 34px; }
.ap-k { position: relative; display: grid; justify-items: center; } .ap-k small { position: absolute; top: calc(100% + 7px); white-space: nowrap; font-size: 13px; font-weight: 700; color: var(--ink2); }
.ap-acts .rkey { width: 56px; height: 56px; } .ap-acts .rkey svg { width: 28px; height: 28px; } .ap-acts .rkey[aria-disabled="true"] { opacity: .55; }
.ap-acts .rkey.on { outline: 2px solid var(--apacc); outline-offset: 3px; }
.rplay.ap-play { width: 78px; height: 78px; } .rplay.ap-play svg { width: 30px; height: 30px; }
.ap-fc { margin: 0; color: var(--ink3); font-size: 14.5px; font-weight: 700; }
.ap-sec { margin: 32px 0 0; } .ap-h { margin: 0 0 12px; font-size: 22px; font-weight: 800; display: flex; align-items: center; gap: 10px; } .ap-h::before { content: ''; width: 4px; height: 20px; border-radius: 2px; background: var(--apacc); flex: none; }
.ap-latest { display: flex; align-items: center; gap: 16px; width: 100%; padding: 12px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); text-align: left; color: var(--ink); }
.ap-latest:active { transform: scale(.99); } .ap-latest > svg { flex: none; color: var(--ink3); }
.ap-lc { width: 112px; height: 112px; flex: none; border-radius: 12px; background: var(--panel2) center / cover; box-shadow: 0 12px 26px -14px rgba(0,0,0,.7); }
.ap-lt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; } .ap-lt small { font-size: 12.5px; font-weight: 800; letter-spacing: .07em; color: var(--ink3); }
.ap-lt b { font-size: 19px; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .ap-lt > span { color: var(--ink2); font-size: 15px; }
.ap-lt em { font-style: normal; font-size: 13.5px; font-weight: 700; color: var(--ink2); margin-top: 4px; display: inline-flex; gap: 5px; align-items: center; } .ap-lt em .seal { color: var(--ok); }
.ap-top { display: grid; } .ap-row { display: grid; grid-template-columns: minmax(0, 1fr) 42px; align-items: center; border-bottom: 1px solid color-mix(in srgb, var(--line) 75%, transparent); }
.ap-row:last-child { border-bottom: 0; }
.ap-rb { display: flex; align-items: center; gap: 13px; padding: 8px 2px; min-width: 0; text-align: left; color: var(--ink); }
.ap-rc { position: relative; width: 54px; height: 54px; flex: none; border-radius: 8px; background: var(--panel2) center / cover; overflow: hidden; }
.ap-rt { min-width: 0; display: flex; flex-direction: column; } .ap-rt b { font-size: 16.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .ap-rt small { color: var(--ink3); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.ap-more { width: 42px; height: 42px; display: grid; place-items: center; color: var(--ink2); border-radius: 50%; } .ap-more:active { background: var(--panel2); }
.ap-row.on .ap-rt b { color: var(--hl); }
.ap-eq { display: none; position: absolute; inset: 0; background: rgba(0,0,0,.5); } .ap-row.on .ap-eq { display: block; }
.ap-eq::before { content: ''; position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; transform: translate(-50%, -50%); background: linear-gradient(#fff, #fff) 0 100% / 4px 60% no-repeat, linear-gradient(#fff, #fff) 7px 100% / 4px 100% no-repeat, linear-gradient(#fff, #fff) 14px 100% / 4px 40% no-repeat; animation: apEq .9s ease-in-out infinite; }
.ap-row.paused .ap-eq::before { animation: none; } @keyframes apEq { 50% { background-size: 4px 30%, 4px 55%, 4px 95%; } }
@media (prefers-reduced-motion: reduce) { .ap-eq::before { animation: none; } }
.ap-albs { display: grid; grid-template-columns: 1fr 1fr; gap: 20px 14px; }
.ap-alb { text-align: left; min-width: 0; color: var(--ink); } .ap-ac { display: block; width: 100%; aspect-ratio: 1; border-radius: 14px; background: var(--panel2) center / cover; box-shadow: 0 14px 28px -18px rgba(0,0,0,.75); margin-bottom: 9px; }
.ap-alb:active .ap-ac { transform: scale(.98); } .ap-alb b { display: flex; align-items: center; gap: 5px; font-size: 15.5px; line-height: 1.25; } .ap-alb b .seal { color: var(--ok); } .ap-alb small { display: block; color: var(--ink3); font-size: 13.5px; margin-top: 2px; }
.ap-ab { padding: 18px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); }
.ap-bio { margin: 0 0 14px; font-size: 16.5px; line-height: 1.5; white-space: pre-line; color: var(--ink); overflow-wrap: anywhere; }
.ap-ab ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 11px; } .ap-ab li { display: flex; align-items: center; gap: 10px; color: var(--ink2); font-size: 15.5px; min-width: 0; } .ap-ab li svg { flex: none; color: var(--ink3); width: 18px; height: 18px; }
.ap-ab li b { color: var(--ink); } .ap-ab a, .ap-lnk { color: var(--ink); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--apacc); overflow-wrap: anywhere; }
/* one Artist profile: rows of covers, play keys on the albums you own, the Social profile card, the Edit mode's extra fields */
.ap-kp small { top: calc(100% - 5px); } .ap-acts { gap: clamp(12px, 4vw, 34px); } .ap-acts .rkey { width: 52px; height: 52px; }
.ap-rows { display: flex; gap: 14px; overflow-x: auto; padding: 2px 2px 14px; margin: 0 -2px; scroll-snap-type: x proximity; scrollbar-width: thin; } .ap-rows > .ap-alb { flex: none; width: 150px; scroll-snap-align: start; }
.ap-alb { display: block; } .ap-albw { position: relative; } .ap-ac-b, .ap-albt { display: block; width: 100%; padding: 0; border: 0; background: none; text-align: left; color: var(--ink); font: inherit; cursor: pointer; } .ap-albt { margin-top: 8px; } .ap-albt b { display: flex; align-items: center; gap: 5px; font-size: 15.5px; line-height: 1.25; } .ap-albt small { display: flex; align-items: center; gap: 5px; color: var(--ink2); font-size: 13.5px; margin-top: 2px; }
.ap-ac-b:active .ap-ac { transform: scale(.98); } .ap-cdc .ap-ac { border-radius: 50%; }
.rplay.ap-pk { position: absolute; right: 8px; bottom: 8px; width: 42px; height: 42px; z-index: 1; } .rplay.ap-pk svg { width: 20px; height: 20px; }
.ap-row { position: relative; } .rplay.ap-pk.sm { right: auto; bottom: auto; left: 13px; top: 50%; margin-top: -17px; width: 34px; height: 34px; } .rplay.ap-pk.sm svg { width: 15px; height: 15px; }
.ap-soc { margin: 32px 0 0; padding: 18px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); display: grid; gap: 12px; }
.ap-soc-k { font-size: 12.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--ink2); }
.ap-soc-id { display: flex; align-items: center; gap: 14px; } .ap-soc-av { width: 72px; height: 72px; flex: none; border-radius: 50%; background: var(--panel2) center / cover; display: grid; place-items: center; font-size: 28px; font-weight: 800; color: var(--ink); box-shadow: 0 0 0 1px var(--line); }
.ap-soc-id b { display: flex; align-items: center; gap: 6px; font-size: 21px; line-height: 1.2; overflow-wrap: anywhere; } .ap-soc-id small { display: block; margin-top: 2px; color: var(--ink2); font-size: 15px; }
.ap-soc .soc-lks { display: grid; gap: 8px; } .ap-soc .soc-lk { display: flex; align-items: center; gap: 9px; color: var(--ink2); } .ap-soc .soc-lk a { color: var(--ink); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--apacc, var(--hl)); overflow-wrap: anywhere; }
.ap-soc-b { display: flex; flex-wrap: wrap; gap: 8px; } .ap-soc-c { margin: 0; color: var(--ink2); font-size: 15.5px; } .ap-soc-c b { color: var(--ink); font-size: 17px; } .ap-soc .ap-bio { margin: 0; }
.aed .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .aed .two > * { min-width: 0; } .aed .two input { width: 100%; min-width: 0; } @media (max-width: 640px) { .aed .two { grid-template-columns: minmax(0, 1fr); gap: 0; } } .aed-av { width: 84px; height: 84px; flex: none; border-radius: 50%; background: var(--panel2) center / cover; display: grid; place-items: center; font-size: 30px; font-weight: 800; box-shadow: 0 0 0 1px var(--line); }
.aed textarea { width: 100%; min-height: 88px; padding: 12px; border-radius: 12px; background: var(--panel2); color: var(--ink); border: 1px solid var(--line); font: 16px/1.4 Arial, Helvetica, sans-serif; resize: vertical; }
@media (min-width: 900px) {
  .ap-cols { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 0 40px; align-items: start; } .ap-soc { position: sticky; top: 76px; }
  .ap-head { text-align: left; } .ap-head .ap-name { margin: 0; } .ap-head .ap-tag { margin-left: 0; } .ap-acts { justify-content: flex-start; }
}
@media (min-width: 900px) {
  .ap-hero { height: min(60vh, 540px); } .ap-noimg .ap-hero { height: min(54vh, 470px); } .ap-cov { width: 250px; top: 56px; }
  .ap-bar, .pf-bar { padding: 14px 18px; } .ap-fb { width: 44px; height: 44px; }
  .ap-head { margin-top: -118px; } .ap-name { font-size: 66px; } .ap-tag { font-size: 18px; }
  .ap-main { display: grid; grid-template-columns: minmax(300px, 1fr) minmax(0, 1.7fr); gap: 0 40px; align-items: start; } .ap-main.one { grid-template-columns: minmax(0, 1fr); }
  .ap-main .ap-latest { flex-direction: column; align-items: stretch; padding: 16px; } .ap-main .ap-latest .ap-lc { width: 100%; height: auto; aspect-ratio: 1; } .ap-main .ap-latest > svg { display: none; }
  .ap-albs { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 28px 22px; }
  .ap-ab { max-width: 780px; }
}
/* ---------- profiles ---------- */
.pf { position: relative; max-width: 820px; margin: 0 auto; }
.pf-ban { position: relative; margin: calc(-12px - env(safe-area-inset-top, 0px)) calc(-1 * var(--vpr)) 0 calc(-1 * var(--vpl)); aspect-ratio: 3 / 1; background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--hl) 55%, transparent), transparent 60%), linear-gradient(135deg, var(--panel2), var(--panel)); background-size: cover; background-position: center; background-repeat: no-repeat; }
.pf-ban::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.34), rgba(0,0,0,0) 48%); pointer-events: none; }
.pf-banpick { position: absolute; z-index: 1; right: 12px; bottom: 12px; width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: rgba(8,10,14,.55); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); box-shadow: 0 0 0 1px rgba(255,255,255,.14); }
.pf-row { position: relative; z-index: 1; display: flex; align-items: flex-end; gap: 12px; margin-top: -48px; min-height: 60px; pointer-events: none; } .pf-row > * { pointer-events: auto; } /* the header's camera key stays tappable */
.pf-av { flex: none; border-radius: 50%; padding: 0; } .pf-av .av { width: 96px !important; height: 96px !important; border-radius: 50%; object-fit: cover; box-shadow: 0 0 0 4px var(--bg); display: grid; place-items: center; font-size: 38px; }
.pf-av .av-cam { right: 0; bottom: 2px; }
.pf-row .grow { flex: 1; } .pf-edit, .pf-fol { height: 42px; padding: 0 20px; font-size: 15.5px; margin-bottom: 2px; } .pf-fol.on { background: var(--btn); color: var(--ink); box-shadow: var(--btnsh); }
.pf-name { margin: 12px 0 0; font-size: 27px; line-height: 1.15; font-weight: 800; overflow-wrap: anywhere; } .pf-name .ap-ver svg { width: 23px; height: 23px; } .pf-name .ap-ver { margin-left: 6px; }
.pf-h { margin: 3px 0 0; color: var(--ink3); font-size: 16px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .pf-fy.fr { background: color-mix(in srgb, var(--acc, #78bcff) 24%, transparent); color: var(--ink); }
.pf-cnt button { color: inherit; font: inherit; padding: 0; background: none; border: 0; } .pf-cnt button b { color: var(--ink); }
.ppls { display: flex; flex-direction: column; } .ppl { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line, rgba(127,127,127,.2)); }
.ppl-m { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; text-align: left; color: var(--ink); } .ppl-m .av { width: 46px; height: 46px; flex: none; display: grid; place-items: center; font-size: 18px; font-weight: 800; border-radius: 50%; object-fit: cover; }
.ppl-m > span { min-width: 0; display: flex; flex-direction: column; } .ppl-m b, .ppl-m small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .ppl-m b { font-size: 16px; display: flex; align-items: center; gap: 4px; } .ppl-m small { color: var(--ink3); font-size: 14px; }
.ppl-fol { flex: none; min-width: 100px; } .ppl-fol.on { background: transparent; color: var(--ink); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink) 40%, transparent); }
.sr-seg { position: static; margin: 0 0 12px; background: none; } .pf-tabs { overflow-x: auto; scrollbar-width: none; } .pf-tabs::-webkit-scrollbar { display: none; } .pf-tabs button { flex: 1 0 auto; padding: 0 14px; } .sr-posts { display: flex; flex-direction: column; } .sr-post { display: block; width: 100%; text-align: left; color: inherit; } .pf-fy { font-size: 12.5px; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: var(--panel2); color: var(--ink2); }
.pf-bio { margin: 12px 0 0; font-size: 16.5px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
.pf-pav, .pf-av { position: relative; } .pres-dot.av { position: absolute; right: 0; bottom: 0; width: 22%; height: 22%; min-width: 9px; min-height: 9px; margin: 0; background: #22b455; box-shadow: none; border: 2px solid var(--bg, #0b0b0c); box-sizing: content-box; transform: translate(12%, 12%); } .pf-av .pres-dot.av { border-width: 3px; } .po-ac { color: var(--ink2); }
.pres-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #1f9d57; box-shadow: 0 0 0 2px var(--bg, #fff); margin-left: 6px; vertical-align: middle; flex: none; }
.pf-act { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 10px 0 0; color: var(--ink2); font-size: 15px; } .pf-act .pres-st.on { color: var(--ink); font-weight: 700; } .pf-act .pres-dot { margin: 0 6px 0 0; } .pf-act.faint { color: var(--ink3); }
.pf-pres { margin-top: 12px; }
.pf-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 10px 0 0; color: var(--ink3); font-size: 15px; } .pf-meta:empty { display: none; } .pf-meta > span { display: inline-flex; align-items: center; gap: 5px; min-width: 0; } .pf-meta svg { flex: none; }
.pf-meta a { color: var(--ink); font-weight: 700; text-decoration: none; overflow-wrap: anywhere; } .pf-meta a:hover { text-decoration: underline; }
.pf-cnt { display: flex; gap: 18px; margin: 10px 0 0; color: var(--ink3); font-size: 15.5px; } .pf-cnt b { color: var(--ink); }
.pf-art { display: flex; align-items: center; gap: 12px; width: 100%; margin-top: 16px; padding: 10px 14px 10px 10px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line); text-align: left; color: var(--ink); }
.pf-artic { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--btn); box-shadow: var(--btnsh); flex: none; } .pf-artic svg { width: 26px; height: 26px; }
.pf-art > span:nth-child(2) { flex: 1; min-width: 0; } .pf-art small { display: block; color: var(--ink3); font-size: 12.5px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; } .pf-art b { display: block; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pf-ap { margin-top: 16px; } .pf-ap .cs-row b { font-size: 16.5px; } .pf-apb { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.pf-tabs { position: sticky; top: calc(60px + env(safe-area-inset-top, 0px)); z-index: 3; display: flex; margin: 22px calc(-1 * var(--vpr)) 0 calc(-1 * var(--vpl)); background: var(--bar); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); border-bottom: 1px solid var(--line); }
.pf-tabs button { flex: 1; height: 52px; font-size: 16px; font-weight: 700; color: var(--ink3); position: relative; } .pf-tabs button[aria-selected="true"] { color: var(--ink); }
.pf-tabs button[aria-selected="true"]::after { content: ''; position: absolute; left: 50%; bottom: -1px; width: 58px; height: 4px; border-radius: 2px; transform: translateX(-50%); background: var(--hl); }
.pf-tab { padding-top: 14px; min-height: 240px; }
.pf-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; margin: -14px calc(-1 * var(--vpr)) 0 calc(-1 * var(--vpl)); }
.pf-cell { position: relative; aspect-ratio: 1; padding: 0; background: var(--panel2); overflow: hidden; } .pf-cell > span { position: absolute; inset: 0; background: center / cover no-repeat; transition: transform .25s; } .pf-cell:hover > span { transform: scale(1.04); }
.pf-cell.sealed > span { filter: brightness(.55) saturate(.6); } .pf-seal { position: absolute; left: 6px; bottom: 6px; font-style: normal; font-size: 12px; font-weight: 800; padding: 3px 7px; border-radius: 6px; background: rgba(0,0,0,.62); color: #fff; }
/* Albums grid: the small 3D jewel case with the green verified seal at the bottom right of the tile; a neutral disc when there is no cover (or it won't load) */
.pf-cell.pf-c3 { display: grid; place-items: center; } .pf-cell.pf-c3 > .jc { position: relative; inset: auto; width: 72%; max-width: none; aspect-ratio: 1.1; background: linear-gradient(135deg, rgba(255,255,255,.5), rgba(255,255,255,.12)); transition: transform .25s; } .pf-cell.pf-c3:hover > .jc { transform: perspective(500px) rotateY(-8deg) translateY(-3px); }
.pf-cell.pf-c3 .jc-art { overflow: hidden; background: linear-gradient(135deg, #3b3f47, #1b1d21); } .pf-cell.pf-c3 .pf-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.jc-art.ph::after, .pf-cell.pf-c3 .jc-art:not(:has(.pf-img))::after { content: ''; position: absolute; left: 50%; top: 50%; width: 46%; aspect-ratio: 1; transform: translate(-50%, -50%); border-radius: 50%; background: radial-gradient(circle, transparent 0 14%, rgba(255,255,255,.16) 15% 60%, rgba(255,255,255,.07) 61%); }
.pf-vs { position: absolute; right: 6px; bottom: 6px; z-index: 2; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--panel); color: #2fcf4f; box-shadow: 0 1px 4px rgba(0,0,0,.45); pointer-events: none; } .pf-vs svg { display: block; }
.pf-empty { text-align: center; padding: 48px 12px; color: var(--ink2); font-size: 15.5px; } .pf-empty b { display: block; font-size: 20px; color: var(--ink); margin-bottom: 6px; } .pf-empty p { margin: 0; }
.pf-post { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--line); }
.pf-post.sng { position: relative; padding-left: 12px; background: linear-gradient(90deg, color-mix(in srgb, var(--acc) 8%, transparent), transparent 70%); }
.pf-post.sng::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--acc); opacity: .85; }
.pf-pav .av { width: 46px !important; height: 46px !important; border-radius: 50%; object-fit: cover; display: grid; place-items: center; }
.pf-phd { margin: 0; font-size: 15.5px; } .pf-phd small { color: var(--ink3); font-size: 14.5px; font-weight: 400; } .pf-pt { margin: 4px 0 0; font-size: 16.5px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
/* bh-feed-earth: the name and its badge, then @username and time under it (not X's one bold line); person badges: green Verified, red Founder of Compass */
.pf-phd small { display: block; margin-top: 1px; } .wb { display: inline-grid; place-items: center; vertical-align: -3px; margin-left: 5px; cursor: help; } .wb svg { display: block; color: inherit !important; }
.wb-v { color: #2fcf4f; } .wb-f { color: #e0232e; } html[data-tone="light"] .wb-v { color: #16943a; } html[data-tone="light"] .wb-f { color: #c81424; } .ap-ver.wb { margin-left: 8px; }
.msb-d { padding: 4px 10px; border-radius: 99px; border: 1px solid currentColor; background: none; color: inherit; font: inherit; font-weight: 700; }
.msb { --a: var(--sb-acc, var(--acc)); --k: var(--sb-ink, var(--ink)); display: flex; gap: 12px; align-items: center; margin-top: 10px; padding: 10px; border-radius: 16px; color: var(--k); background: var(--sb-grad, var(--panel2)); border: 1px solid var(--line); }
.msb-c { width: 64px; height: 64px; flex: none; border-radius: 10px; background: center/cover no-repeat rgba(127,127,127,.25); }
.msb-c.zoom { position: relative; padding: 0; border: 0; cursor: zoom-in; overflow: hidden; } .msb-zm { position: absolute; right: 4px; bottom: 4px; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; color: #fff; background: rgba(0,0,0,.55); }
.msb-c.zoom:focus-visible { outline: 3px solid var(--acc); outline-offset: 2px; }
.msb-cv { grid-template-columns: minmax(0, 1fr); justify-items: center; align-content: center; gap: 14px; padding: 16px; } .msb-cv img { width: auto; max-width: min(100%, 1400px); max-height: 66vh; border-radius: 12px; }
.msb-cvt { margin: 0; color: #fff; font-size: 17px; text-align: center; } .msb-cvb { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; } .msb-cvb .btn { height: 50px; font-size: 16px; }
.msb-m { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; } .msb-m b, .msb-m small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .msb-m small { opacity: .8; }
.msb-r { display: flex; align-items: center; gap: 8px; } .msb-p { width: 38px; height: 38px; flex: none; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--a); color: var(--sb-on, var(--onacc)); }
.msb-s { flex: 1; min-width: 40px; accent-color: var(--a); } .msb-t { font-size: 12px; opacity: .8; font-variant-numeric: tabular-nums; }
.msb-f { display: flex; align-items: center; gap: 8px; font-size: 12px; opacity: .9; } .msb-l { margin-left: auto; padding: 4px 10px; border-radius: 99px; border: 1px solid currentColor; background: none; color: inherit; font: inherit; font-weight: 700; }
.pf-pimgs { display: grid; gap: 4px; margin-top: 10px; border-radius: 14px; overflow: hidden; } .pf-pimgs.n2, .pf-pimgs.n3, .pf-pimgs.n4 { grid-template-columns: 1fr 1fr; } .pf-pimgs img { width: 100%; height: 100%; max-height: 440px; object-fit: cover; display: block; background: var(--panel2); }
.pf-pimgs.n1 { display: block; width: -moz-fit-content; width: fit-content; max-width: 100%; } .pf-pimgs.n1 img { width: auto; height: auto; max-height: min(60vh, 520px); max-width: 100%; object-fit: contain; border-radius: 14px; } .pf-pimgs { max-width: 100%; }
.pf-moreb { display: flex; margin: 18px auto 0; }
/* bh-social-x: reposts, quotes, polls, link cards, hashtags and mentions, the post's buttons, Bookmarks */
.mp-ctx { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; margin: -4px 0 -6px 26px; font-size: 13.5px; font-weight: 700; color: var(--ink3); }
.mp-at, .mp-tag { display: inline; padding: 0; border: 0; background: none; font: inherit; font-weight: 700; color: var(--acc); cursor: pointer; } .pf-pt a { color: var(--acc); font-weight: 700; text-decoration: none; overflow-wrap: anywhere; }
.mp-q { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 14px; cursor: pointer; } .mp-q.un { cursor: default; color: var(--ink3); font-size: 14.5px; }
.mp-qh { display: flex; align-items: center; gap: 6px; font-size: 14.5px; min-width: 0; white-space: nowrap; } .mp-qh small { color: var(--ink3); overflow: hidden; text-overflow: ellipsis; } .mp-qh .av { width: 20px !important; height: 20px !important; border-radius: 50%; font-size: 10px; display: grid; place-items: center; }
.mp-qt { margin: 4px 0 0; font-size: 15px; line-height: 1.4; white-space: pre-line; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; } .mp-qi { margin-top: 8px; aspect-ratio: 2; border-radius: 10px; background: center/cover no-repeat var(--panel2); }
.mp-card { display: block; margin-top: 10px; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; color: var(--ink); text-decoration: none; } .mp-ci { display: block; aspect-ratio: 1.91; background: center/cover no-repeat var(--panel2); border-bottom: 1px solid var(--line); }
.mp-ct { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px 11px; } .mp-ct small { color: var(--ink3); font-size: 13px; } .mp-ct b { font-size: 15.5px; } .mp-ct span { color: var(--ink2); font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mp-pl { margin-top: 10px; display: flex; flex-direction: column; gap: 7px; } .mp-po { width: 100%; padding: 10px 14px; border-radius: 99px; border: 1.5px solid var(--acc); background: none; color: var(--acc); font: 700 15.5px Arial, Helvetica, sans-serif; }
.mp-po:disabled { opacity: .7; border-color: var(--line); color: var(--ink2); } .mp-pr { position: relative; display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 12px; border-radius: 8px; overflow: hidden; font-size: 15.5px; }
.mp-pr i { position: absolute; inset: 0 auto 0 0; border-radius: 8px; background: color-mix(in srgb, var(--ink) 14%, transparent); } .mp-pr.top i { background: color-mix(in srgb, var(--acc) 38%, transparent); } .mp-pr span, .mp-pr b { position: relative; } .mp-pr span { flex: 1; min-width: 0; } .mp-pr.top span, .mp-pr.top b { font-weight: 800; }
.mp-pf { margin: 0; font-size: 13.5px; color: var(--ink3); }
.mp-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin: 8px 0 0 -8px; } .mp-a { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 44px; min-height: 40px; padding: 0 9px; border: 0; border-radius: 99px; background: none; color: var(--ink2); font: 700 13.5px Arial, Helvetica, sans-serif; } button.mp-a:active { background: color-mix(in srgb, var(--acc) 14%, transparent); color: var(--acc); } span.mp-a { color: var(--ink3); padding: 0 9px; }
.mp-a.on { color: var(--acc); } .mp-a.on svg { fill: currentColor; } .mp-a.rp.on svg { fill: color-mix(in srgb, currentColor 22%, transparent); } .mp-a.bm { margin-left: auto; min-width: 40px; }
.mp-a .fx-p { position: absolute; width: 0; height: 0; pointer-events: none; color: var(--acc); }
.mp-a.fx-like svg { animation: fxLike .45s cubic-bezier(.22,1,.36,1); } .mp-a.fx-shout svg { animation: fxShout .45s cubic-bezier(.22,1,.36,1); } .mp-a.fx-save svg { animation: fxSave .42s cubic-bezier(.3,1.4,.5,1); }
.fx-p.burst { margin: -2px 0 0 -2px; width: 4px; height: 4px; border-radius: 50%; box-shadow: 0 -14px, 12px -7px, 12px 7px, 0 14px, -12px 7px, -12px -7px; animation: fxBurst .45s cubic-bezier(.22,1,.36,1) both; }
.fx-p.wave { margin: -8px 0 0 3px; width: 16px; height: 16px; border-radius: 50%; border-right: 2px solid currentColor; animation: fxWave .45s ease-out both; } .fx-p.wave.w2 { animation-delay: .08s; }
@keyframes fxLike { 0% { transform: scale(1); } 28% { transform: scale(1.5); } 55% { transform: scale(.88); } 100% { transform: scale(1); } }
@keyframes fxBurst { 0% { opacity: 1; transform: scale(.3); } 100% { opacity: 0; transform: scale(1.25); } }
@keyframes fxShout { 0% { transform: scale(1); } 30% { transform: scale(1.22) translateX(1px); } 100% { transform: scale(1); } }
@keyframes fxWave { 0% { opacity: .9; transform: translateX(0) scale(.5); } 100% { opacity: 0; transform: translateX(9px) scale(1.5); } }
@keyframes fxSave { 0% { transform: translateY(0); } 30% { transform: translateY(-8px) scale(1.1); } 60% { transform: translateY(1.5px) scale(.94, 1.06); } 80% { transform: translateY(-1px); } 100% { transform: none; } }
.mp-note { margin: 0; padding: 10px 0; color: var(--ink2); font-size: 14.5px; border-bottom: 1px solid var(--line); }
.pf-sh { margin: 4px 0 6px; font-size: 30px; font-weight: 800; }
.pf-set .acc-box > b { font-size: 16.5px; } .pf-set .acc-box p { font-size: 14.5px; }
@media (min-width: 900px) {
  .pf .pf-bar { position: absolute; top: 8px; left: 0; right: 0; padding: 12px; } .pf .pf-bar .ap-bt { display: none; } .pf .pf-bar.solid { background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; } .pf .pf-bar.solid .ap-fb { color: #fff; background: rgba(8,10,14,.46); box-shadow: none; }
  .pf .pf-bar::before { content: ''; flex: 1; order: 1; } .pf .pf-bar > :not(#pfback, #bmback, .ap-bt) { order: 2; }
  .pf.ap-nodata .pf-bar .ap-bt { display: block; flex: 0 1 auto; text-align: left; font-size: 22px; } /* ui-social: Saved (and a missing profile) keep their title and Back on the left */
  .pf-ban { margin: 8px 0 0; border-radius: 22px; overflow: hidden; } .pf-row { margin-top: -56px; padding-left: 20px; } .pf-av .av { width: 124px !important; height: 124px !important; font-size: 48px; }
  .pf-name, .pf-h, .pf-bio, .pf-meta, .pf-cnt { padding-left: 4px; }
  .pf-tabs { top: 0; margin: 24px 0 0; } .pf-grid { margin: 0; gap: 8px; } .pf-cell { border-radius: 12px; }
}
.pf .av-cam, .pfe-av .av-cam { background: var(--acc); color: var(--onacc); }
/* the Edit profile sheet */
#sheet > .pfe { padding: 8px 18px calc(18px + var(--safe-b)); max-height: 92vh; }
.pfe-top { display: flex; align-items: center; gap: 10px; margin: 4px 0 14px; } .pfe-top b { flex: 1; text-align: center; font-size: 18px; }
.pfe-pics { position: relative; margin-bottom: 54px; } .pfe-ban { aspect-ratio: 3 / 1; border-radius: 14px; background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--hl) 55%, transparent), transparent 60%), linear-gradient(135deg, var(--panel2), var(--panel)); background-size: cover; background-position: center; }
.pfe-picb { position: absolute; right: 8px; top: 8px; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; } .pfe-picb .btn { background: rgba(8,10,14,.6); color: #fff; box-shadow: none; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); }
.pfe-av { position: absolute; left: 14px; bottom: -46px; } .pfe-av .av { width: 88px !important; height: 88px !important; box-shadow: 0 0 0 4px var(--bg); font-size: 34px; }
.pfe .fld { margin-top: 14px; } .pfe textarea, .aed textarea { width: 100%; min-height: 88px; padding: 12px 14px; border-radius: 12px; background: var(--panel2); color: var(--ink); border: 0; outline: 0; font: 16px/1.45 Arial, Helvetica, sans-serif; resize: vertical; text-transform: none; letter-spacing: 0; }
.pfe .inrow:focus-within, .pfe textarea:focus, .aed .inrow:focus-within { box-shadow: 0 0 0 2px var(--hl); }
.pfe .lab { margin-top: 16px; } .pfe .msg { margin-top: 12px; }
/* ---------- the Artist profile editor (You › Artist profile) ---------- */
.aed { max-width: 760px; } .aed .acc-box > b { font-size: 16.5px; display: block; } .aed .acc-box > p { font-size: 14.5px; } .aed-f { margin-top: 14px; } .aed .aed-note { margin: 10px 0 0; font-size: 14px; }
.aed-warn { margin: 12px 0 0; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, #ffb020 18%, var(--panel)); border: 1px solid color-mix(in srgb, #ffb020 55%, var(--line)); font-weight: 700; }
.aed-hero { position: relative; margin-top: 12px; height: 200px; border-radius: 14px; background: var(--panel2) center / cover no-repeat; overflow: hidden; display: flex; align-items: flex-end; justify-content: center; }
.aed-hero::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.1), rgba(0,0,0,0) 40%, rgba(0,0,0,.6)); } .aed-hero.none { filter: blur(0); } .aed-hero.none::before { content: ''; position: absolute; inset: 0; -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); }
.aed-hn { position: relative; z-index: 1; margin: 0 12px 14px; color: #fff; font-size: 28px; font-weight: 800; text-shadow: 0 2px 14px rgba(0,0,0,.75); text-align: center; }
.aed-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.aed input[type="range"] { width: 100%; height: 30px; accent-color: var(--hl); }
.aed-acc { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; } .aed-sw { width: 38px; height: 38px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,.2), 0 0 0 1px var(--line); position: relative; flex: none; } .aed-sw.on { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--ink); }
.aed-pick { background: conic-gradient(#ff5a5f, #ffb020, #3ccf7a, #2fb6e6, #78bcff, #b07cff, #ff7ac6, #ff5a5f); overflow: hidden; cursor: pointer; } .aed-pick input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
.aed .chip.on { box-shadow: 0 0 0 2px var(--hl); }
.aed-sel { width: 100%; height: 48px; margin-top: 10px; padding: 0 12px; border-radius: 12px; background: var(--panel2); color: var(--ink); border: 1px solid var(--line); font: 16px Arial, Helvetica, sans-serif; }
.aed-top { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 8px; counter-reset: t; } .aed-top li { display: grid; grid-template-columns: 22px 46px minmax(0, 1fr) 38px 38px; gap: 10px; align-items: center; counter-increment: t; } .aed-top li::before { content: counter(t); color: var(--ink3); font-weight: 800; text-align: center; }
.aed-tc { width: 46px; height: 46px; border-radius: 8px; background: var(--panel2) center / cover; } .aed-tt { min-width: 0; } .aed-tt b, .aed-tt small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .aed-tt small { color: var(--ink3); font-size: 13.5px; }
.aed-top .ib { width: 38px; height: 38px; } .aed-top .ib[disabled] { opacity: .35; }
.aed-sec { padding: 12px 0 0; } .aed-sec > span { flex: 1; font-weight: 700; font-size: 15.5px; }
.aed .chips { margin: 8px 0 0; padding: 4px 2px 8px; }
.aed-cdp { margin-top: 10px; height: 160px; border-radius: 14px; display: grid; place-items: center; box-shadow: inset 0 0 0 1px var(--line); color: #f2f6fb; font-weight: 800; font-size: 14px; } .aed-cdp.lt { color: #0e131b; }
.aed-cdd { width: 92px; height: 92px; border-radius: 50%; background: radial-gradient(circle, transparent 0 11%, rgba(255,255,255,.95) 11.5% 15%, transparent 15.5%), conic-gradient(from 20deg, #c3cad4, #f6f8fb, #98a2af, #eef1f5, #b6bec9, #f6f8fb, #c3cad4); box-shadow: 0 12px 26px -10px rgba(0,0,0,.7), inset 0 0 0 1px rgba(0,0,0,.12); }
.aed-cols { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 12px; } .aed-cols label { display: flex; align-items: center; gap: 8px; font-weight: 700; color: var(--ink2); } .aed-cols input[type="color"] { width: 50px; height: 38px; border: 1px solid var(--line); padding: 2px; background: var(--panel2); border-radius: 10px; cursor: pointer; }
.aed-foot { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; } .aed-foot .btn { flex: 1; min-width: 160px; }
#sheet > .aed-ts { padding: 8px 14px calc(14px + var(--safe-b)); max-height: 88vh; } .aed-ts .pfe-top { position: sticky; top: -8px; z-index: 1; padding: 6px 0 10px; background: var(--bg); margin: 0; }
#sheet .aed-tsi .aed-tn { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; box-shadow: inset 0 0 0 2px var(--line); font-size: 13px; } #sheet .aed-tsi.pick .aed-tn { background: var(--hl); color: var(--bg); box-shadow: none; }
#sheet .aed-tsi > span:last-child { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
/* the artist's CD Player: only their CDs, over the background they picked */
#cd.artbg.bgdk { --ink: #f2f6fb; --ink2: rgba(242,246,251,.84); --ink3: rgba(242,246,251,.66); --panel: rgba(255,255,255,.08); --panel2: rgba(255,255,255,.13); --line: rgba(255,255,255,.18); --acc: #eef3fa; --onacc: #06080c; --btn: linear-gradient(180deg, #3a4150, #1a1f29); --btnsh: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(0,0,0,.5), 0 3px 8px -3px rgba(0,0,0,.8); color: var(--ink); }
#cd.artbg.bglt { --ink: #0e131b; --ink2: rgba(14,19,27,.8); --ink3: rgba(14,19,27,.62); --panel: rgba(255,255,255,.55); --panel2: rgba(255,255,255,.78); --line: rgba(14,19,27,.16); --acc: #10151f; --onacc: #fff; --btn: linear-gradient(180deg, #ffffff, #dde2e8); --btnsh: inset 0 1px 0 #fff, 0 1px 0 rgba(0,0,0,.16), 0 3px 6px -3px rgba(30,45,70,.4); color: var(--ink); }
.cdg-sub { display: block; font-size: 13px; font-weight: 700; color: var(--ink3); letter-spacing: .04em; text-transform: uppercase; }
/* ---------- end bh-artist-web ---------- */
.pcrop { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; background: rgba(0,0,0,.62); padding: 16px; }
.pcrop-box { background: var(--panel, #0f131a); color: var(--ink, #eef3fa); border: 1px solid var(--line, #2a3240); border-radius: 18px; padding: 18px 20px; box-shadow: 0 30px 80px -20px rgba(0,0,0,.8); display: flex; flex-direction: column; gap: 12px; max-width: calc(100vw - 32px); font-family: Arial, Helvetica, sans-serif; }
.pcrop-box h3 { margin: 0; font-size: 19px; }
.pcrop-box p { margin: -6px 0 0; font-size: 14px; color: var(--ink2, #b7c2d3); }
.pcrop-fr { position: relative; overflow: hidden; border-radius: 12px; background: #000; cursor: grab; touch-action: none; align-self: center; }
.pcrop-fr:active { cursor: grabbing; }
.pcrop-fr img { position: absolute; max-width: none; user-select: none; pointer-events: none; }
.pcrop-fr.round::after { content: ''; position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 9999px rgba(0,0,0,.55); pointer-events: none; outline: 2px solid rgba(255,255,255,.85); outline-offset: -2px; }
.pcrop-fr:not(.round)::after { content: ''; position: absolute; inset: 0; border: 2px solid rgba(255,255,255,.85); border-radius: 12px; pointer-events: none; }
.pcrop-z { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 18px; }
.pcrop-z input { flex: 1; accent-color: var(--acc, #78bcff); }
.pcrop-z button, .pcrop-act button { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line, #3d4a5e); background: var(--panel2, #171d27); color: inherit; font: 700 15px Arial, Helvetica, sans-serif; cursor: pointer; }
.pcrop-act { display: flex; justify-content: flex-end; gap: 8px; }
.pcrop-act .pcrop-ok { background: linear-gradient(#ffffff, #d6dce4 48%, #b5bfcb 52%, #e6eaef); color: #0b0f17; border-color: #8792a3; }
.aed-hm { width: 40px; height: 50px; border-radius: 8px; background: center/cover; flex: none; }
/* ---------- bh-web-messages (start) ---------- */
/* Messages (web and phone): the chat list and one chat side by side on wide screens; on a phone the list, or the chat full screen */
html.wm-page #view { padding: 0 !important; overflow: hidden; }
.wm { position: absolute; inset: 0; display: flex; font-size: 16.5px; }
.wm.setup { display: block; } .wm-s { height: 100%; overflow-y: auto; padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 100px; }
.wm-l { width: 100%; min-width: 0; overflow-y: auto; padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 96px; }
.wm-c { flex: 1; min-width: 0; display: flex; flex-direction: column; position: relative; }
@media (max-width: 899.98px) { .wm.open .wm-l { display: none; } .wm:not(.open) .wm-c { display: none; }
  html.wm-conv nav, html.wm-conv #mini { display: none !important; } html.wm-conv #view { bottom: 0; } }
@media (min-width: 900px) { .wm-l { width: 390px; flex: none; border-right: 1px solid var(--line); padding: 22px 18px 40px; }
  .wm-back { display: none !important; } .wm-l .top .logo, .wm-l .top [data-go] { display: none; } .wm-s { padding: 28px 40px 60px; }
  html.wm-page:has(#mini:not([hidden])) .wm { bottom: 96px; } .wm-hb { display: none !important; } }
/* the Messages button and its unread count (phones: top bar; computers: the sidebar) */
[data-go="messages"] { position: relative; } .wm-badge { position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: #ff4d5e; color: #fff; font: 700 12px/20px Arial, sans-serif; font-style: normal; text-align: center; box-shadow: 0 0 0 2px var(--bg); }
nav [data-go="messages"] .wm-badge { position: static; margin-left: auto; box-shadow: none; } @media (max-width: 899.98px) { nav > :is([data-go="messages"], [data-go="settings"], [data-go="cd"]) { display: none; } } /* phones: the bar is Library, The Stream (waterfall) and Store; Messages is a part of The Stream, and the CD Player opens from an album */ /* below the sidebar breakpoint the bottom bar is a 3-column grid (Library, the disc, Store); Messages and Settings live in the header there, not as a wrapped 4th item */
/* setup and unlock */
.wm-setup { max-width: 460px; margin: 8px auto; display: flex; flex-direction: column; gap: 8px; } .wm-setup > svg { color: var(--acc); margin: 10px 0 0; } .wm-setup h2 { margin: 6px 0 0; font-size: 24px; }
.wm-setup p { margin: 0; color: var(--ink2); line-height: 1.5; font-size: 16.5px; } .wm-setup .btn { height: 52px; font-size: 17px; } .wm-note2 { font-size: 14.5px !important; }
.wm-lab { display: block; margin: 12px 0 6px; font-weight: 700; font-size: 15px; color: var(--ink2); }
.wm-in { display: block; width: 100%; height: 52px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 17px Arial, Helvetica, sans-serif; outline: 0; } textarea.wm-in { height: auto; min-height: 70px; padding: 12px 14px; resize: vertical; line-height: 1.4; }
.wm-in:focus, .wm-inrow:focus-within { border-color: var(--acc); box-shadow: 0 0 0 2px color-mix(in srgb, var(--acc) 35%, transparent); }
.wm-err { color: #ff8a8a; font-weight: 700; margin: 6px 0 0 !important; min-height: 0; } .wm-err:empty { display: none; } html[data-tone="light"] .wm-err { color: #b3261e; }
.wm-main { width: 100%; margin-top: 12px; height: 52px !important; font-size: 17px; }
.wm-spin { display: inline-block; width: 18px; height: 18px; border-radius: 50%; border: 2.5px solid color-mix(in srgb, var(--ink) 25%, transparent); border-top-color: var(--ink); animation: spin .8s linear infinite; vertical-align: -3px; } .wm-spin.big { width: 34px; height: 34px; align-self: center; margin: 30px 0 4px; }
/* the chat list */
.wm-fold { margin-bottom: -6px !important; }
.wm-reqb, .wm-arch { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 12px; margin: 4px 0 6px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line); text-align: left; }
.wm-reqb span, .wm-arch span { flex: 1; min-width: 0; } .wm-reqb b { display: block; font-size: 16.5px; } .wm-reqb small { color: var(--ink2); font-size: 14.5px; } .wm-arch { background: none; color: var(--ink2); font-weight: 700; }
.wm-rows { display: flex; flex-direction: column; gap: 2px; }
/* bh-msgui: header (title, padlock, one filter, one New message button), Search, plain rows */
html.wm-page .top { gap: 6px; } html.wm-page .top h1 { flex: 0 1 auto; } .wm-sp { flex: 1; } .wm-lock { display: inline-flex; align-items: center; flex: none; padding: 2px; color: var(--ink3); }
.wm-fsort { display: inline-flex; align-items: center; gap: 6px; flex: none; height: 38px; max-width: 150px; padding: 0 9px 0 13px; gap: 4px; border-radius: 19px; background: var(--btn); box-shadow: var(--btnsh); color: var(--ink); font: 700 14.5px Arial, Helvetica, sans-serif; } .wm-fsort > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .wm-fsort > svg { flex: none; } .wm-fsort.on { box-shadow: var(--btnsh), 0 0 0 2px var(--acc); }
.wm-fsort .wm-n { min-width: 20px; height: 20px; font-size: 12px; line-height: 20px; padding: 0 5px; flex: none; }
@media (max-width: 899.98px) { html.wm-page .top .logo, html.wm-page .top [data-go="search"] { display: none; } }
.wm-lsearch { margin: 0 0 8px; } .wm-sf { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; border-radius: 22px; background: var(--panel); border: 1px solid var(--line); color: var(--ink3); } .wm-sf:focus-within { border-color: var(--acc); box-shadow: 0 0 0 2px color-mix(in srgb, var(--acc) 30%, transparent); color: var(--ink2); }
.wm-sf input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; color: var(--ink); font: 17px Arial, Helvetica, sans-serif; } .wm-sf input::placeholder { color: var(--ink3); } .wm-qx { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; color: var(--ink3); } .wm-qx[hidden] { display: none; }
.wm-avw { position: relative; display: inline-flex; } .wm-on { position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; border-radius: 50%; background: #1f9d57; box-shadow: 0 0 0 2.5px var(--bg); }
.wm-rt b { display: flex; align-items: center; gap: 5px; } .wm-rt b .wb { flex: none; display: inline-flex; } .wm-row.unread .wm-rt small { color: var(--ink); font-weight: 700; } .wm-row.unread .wm-rr time { color: var(--acc); font-weight: 700; }
.wm-rr span { gap: 6px; } .wm-row .more { color: var(--ink3); } @media (hover: hover) { .wm-row .more { opacity: 0; } .wm-row:hover .more, .wm-row .more:focus-visible { opacity: 1; } }
.wm-row.req { grid-template-columns: minmax(0, 1fr) 32px; } .wm-rq2 { grid-column: 1 / -1; display: flex; gap: 8px; padding: 0 8px 10px 74px; } .wm-rq2 .btn { height: 40px; padding: 0 18px; font-size: 15px; }
.wm-fsh .si > span { flex: 1; } .wm-fsh .si > .wm-n { flex: none; } .wm-hr { height: 1px; margin: 6px 10px; background: var(--line); } .wm-quiet { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); } .wm-quiet .si { color: var(--ink2); }
.wm-row { display: grid; grid-template-columns: minmax(0, 1fr) 32px; align-items: center; border-radius: 16px; } .wm-row.on { background: color-mix(in srgb, var(--ink) 9%, transparent); }
.wm-rm { display: grid; grid-template-columns: 54px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 9px 4px 9px 8px; text-align: left; min-width: 0; }
.wm-rt { min-width: 0; } .wm-rt b, .wm-rt small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-rt b { font-size: 17px; } .wm-rt small { color: var(--ink2); font-size: 15px; margin-top: 2px; }
.wm-rr { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; color: var(--ink3); font-size: 13px; } .wm-rr span { display: flex; align-items: center; gap: 4px; min-height: 22px; }
.wm-n { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: var(--acc); color: var(--onacc); font: 700 13px/22px Arial, sans-serif; font-style: normal; text-align: center; } .wm-n.mu { background: color-mix(in srgb, var(--ink) 30%, transparent); color: var(--bg); }
.wm-typ { color: var(--acc) !important; font-style: italic; } .wm-pubt { font-style: normal; font-size: 11.5px; font-weight: 700; padding: 1px 6px; border-radius: 6px; background: color-mix(in srgb, #ffb020 25%, transparent); color: var(--ink); vertical-align: 2px; }
.wm-av { width: 54px; height: 54px; border-radius: 50%; flex: none; display: grid; place-items: center; object-fit: cover; background: var(--panel2) center/cover; color: var(--ink); font-weight: 800; font-size: 21px; overflow: hidden; }
.wm-av.sm { width: 40px; height: 40px; font-size: 16px; } .wm-av.big { width: 88px; height: 88px; font-size: 34px; } .wm-av.grp { background-color: color-mix(in srgb, var(--acc) 22%, var(--panel2)); }
.wm-empty { padding: 30px 12px; text-align: center; color: var(--ink2); font-size: 16px; line-height: 1.5; }
.wm-pick0 { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 12px; color: var(--ink2); text-align: center; padding: 20px; } .wm-pick0 p { margin: 0; font-size: 17px; }
/* one chat */
.wm-ch { display: flex; align-items: center; gap: 8px; padding: calc(8px + env(safe-area-inset-top, 0px)) 10px 8px; border-bottom: 1px solid var(--line); background: var(--bar); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); z-index: 2; }
.wm-chm { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; } .wm-chm .wm-av { width: 42px; height: 42px; font-size: 17px; }
.wm-chm span { min-width: 0; } .wm-chm b, .wm-chm small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-chm b { font-size: 17.5px; } .wm-chm small { font-size: 13.5px; color: var(--ink2); }
.wm-e2e svg, .wm-noe2e svg { vertical-align: -2px; } .wm-noe2e { color: #ffb020 !important; font-weight: 700; } html[data-tone="light"] .wm-noe2e { color: #8a5a00 !important; }
.wm-ttlh { color: var(--acc); display: grid; place-items: center; }
.wm-cb { flex: 1; overflow-y: auto; padding: 10px 12px 16px; display: flex; flex-direction: column; -webkit-overflow-scrolling: touch; }
.wm-start { align-self: center; max-width: 520px; margin: 8px auto; padding: 9px 14px; border-radius: 14px; background: color-mix(in srgb, var(--panel2) 80%, transparent); color: var(--ink2); font-size: 14.5px; text-align: center; line-height: 1.45; }
.wm-start svg { vertical-align: -3px; } .wm-start.pub { color: var(--ink); background: color-mix(in srgb, #ffb020 22%, var(--panel)); } .wm-start.warn { color: var(--ink); background: color-mix(in srgb, #ff4d5e 20%, var(--panel)); }
.wm-lnk { text-decoration: underline; font-weight: 700; } .wm-older { align-self: center; margin: 6px 0; }
.wm-day { align-self: center; margin: 12px 0 4px; } .wm-day span { padding: 4px 12px; border-radius: 12px; background: color-mix(in srgb, var(--panel2) 85%, transparent); color: var(--ink2); font-size: 13.5px; font-weight: 700; }
/* calls (src/calls-web.js): header buttons, call lines, the incoming-call card and the call screen */
.wc-hb.on { color: var(--ok); }
.wc-line { align-self: center; margin: 8px 0; } .wc-pill { display: inline-flex; align-items: center; gap: 8px; padding: 7px 13px; border-radius: 99px; background: color-mix(in srgb, var(--panel2) 90%, transparent); color: var(--ink); font-size: 14px; }
.wc-pill b { font-weight: 700; } .wc-pill small { color: var(--ink2); font-size: 12.5px; } .wc-line.miss .wc-pill { color: #e5484d; } .wc-line.miss .wc-pill small { color: var(--ink2); } html[data-tone="light"] .wc-line.miss .wc-pill { color: #c42b31; }
.wc-back { border: 0; border-radius: 99px; padding: 5px 11px; font-weight: 700; font-size: 13px; font-family: inherit; background: var(--acc); color: var(--onacc); cursor: pointer; }
#wc-in { position: fixed; z-index: 90; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 20px; background: var(--panel); color: var(--ink); border: 1px solid var(--line); box-shadow: 0 18px 44px -14px rgba(0,0,0,.6); }
@media (min-width: 900px) { #wc-in { top: auto; left: auto; right: 20px; bottom: 20px; width: 380px; } }
.wc-who { display: flex; align-items: center; gap: 12px; min-width: 0; } .wc-who .wc-av { width: 52px; height: 52px; font-size: 20px; } .wc-who > span:not(.wm-av) { display: flex; flex-direction: column; min-width: 0; } .wc-who b { font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .wc-who small { color: var(--ink2); font-size: 14px; }
.wc-acts { display: flex; gap: 10px; } .wc-acts .wc-btn { flex: 1; flex-direction: row; justify-content: center; border-radius: 14px; height: 48px; width: auto; }
.wc-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border: 0; cursor: pointer; font-weight: 700; font-size: 12.5px; font-family: inherit; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); border-radius: 18px; min-width: 64px; height: 64px; padding: 0 10px; }
.wc-btn.on { background: var(--ink); color: var(--bg); } .wc-btn.red { background: #d93a3f; color: #fff; } .wc-btn.green { background: #1f9d58; color: #fff; }
#wc { position: fixed; inset: 0; z-index: 90; background: var(--bg); color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden; }
#wc .wc-rv { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
#wc .wc-lv { position: absolute; z-index: 2; right: 14px; top: calc(14px + env(safe-area-inset-top, 0px)); width: 28vw; max-width: 160px; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 14px; border: 2px solid rgba(255,255,255,.55); background: #000; transform: scaleX(-1); }
.wc-mid { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 0 20px; } .wc-mid .wc-av { width: 112px; height: 112px; font-size: 44px; }
.wc-mid b { font-size: 26px; } .wc-mid small { font-size: 17px; color: var(--ink2); } #wc.vid .wc-mid { position: absolute; z-index: 2; left: 14px; top: calc(14px + env(safe-area-inset-top, 0px)); align-items: flex-start; text-align: left; padding: 8px 12px; border-radius: 14px; background: var(--panel); color: var(--ink); } #wc.vid .wc-mid .wc-av { display: none; } #wc.vid .wc-mid b { font-size: 17px; } #wc.vid .wc-mid small { font-size: 14px; } #wc.vid #wc-avs { display: none; }
#wc.big .wc-mid { background: rgba(0,0,0,.6); color: #fff; } #wc.big .wc-mid small { color: #e8e8ee; }
.wc-min { position: absolute; z-index: 3; left: 10px; bottom: calc(112px + var(--safe-b)); } .wc-min { width: 44px; height: 44px; border: 0; border-radius: 50%; background: rgba(0,0,0,.55); color: #fff; display: none; place-items: center; cursor: pointer; }
.wc-bar { position: absolute; z-index: 3; left: 0; right: 0; bottom: 0; display: flex; justify-content: center; gap: 12px; padding: 16px 12px calc(20px + var(--safe-b)); background: linear-gradient(to top, color-mix(in srgb, var(--bg) 92%, transparent), transparent); flex-wrap: wrap; }
#wc.big .wc-bar { background: linear-gradient(to top, rgba(0,0,0,.7), transparent); } #wc.big .wc-btn:not(.red):not(.on) { background: rgba(255,255,255,.22); color: #fff; }
#wc .wc-bar .wc-btn.red { width: 72px; }
#wc.min { inset: auto; top: calc(8px + env(safe-area-inset-top, 0px)); left: 8px; right: 8px; height: 64px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); box-shadow: 0 12px 30px -10px rgba(0,0,0,.6); flex-direction: row; }
#wc.min .wc-rv, #wc.min .wc-lv, #wc.min .wc-mid, #wc.min .wc-min { display: none !important; } #wc.min .wc-bar { position: static; background: none !important; padding: 6px 10px; flex-wrap: nowrap; width: 100%; justify-content: space-between; align-items: center; }
#wc.min .wc-btn { height: 48px; min-width: 48px; padding: 0; border-radius: 50%; background: var(--btn) !important; color: var(--ink) !important; } #wc.min .wc-btn.on { background: var(--ink) !important; color: var(--bg) !important; } #wc.min .wc-btn.red { background: #d93a3f !important; color: #fff !important; } #wc.min .wc-btn span { display: none; } .wc-mini { font-weight: 800; font-size: 17px; flex: 1; padding-left: 6px; }
#wc:not(.min) .wc-min { display: grid; }
.toast { z-index: 100; }
.wm-m { display: flex; flex-direction: column; align-items: flex-start; margin-top: 3px; } .wm-m.first { margin-top: 10px; } .wm-m.me { align-items: flex-end; }
.wm-who { margin: 0 12px 3px; font-size: 13.5px; font-weight: 700; color: var(--acc); }
.wm-bub { position: relative; max-width: min(80%, 580px); padding: 9px 13px 6px; border-radius: 19px; background: var(--panel2); color: var(--ink); cursor: pointer; overflow-wrap: anywhere; box-shadow: 0 1px 1px rgba(0,0,0,.12); }
.wm-m.me .wm-bub { background: var(--acc); color: var(--onacc); } .wm-m.first:not(.me) .wm-bub { border-top-left-radius: 7px; } .wm-m.first.me .wm-bub { border-top-right-radius: 7px; }
.wm-m.pend .wm-bub { opacity: .65; } .wm-m.pend.bad .wm-bub { outline: 2px solid #ff4d5e; opacity: 1; } .wm-m.flash .wm-bub { animation: wmFlash 1.4s ease; } @keyframes wmFlash { 30% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--acc) 60%, transparent); } }
.wm-t { display: block; white-space: pre-wrap; font-size: 16.5px; line-height: 1.42; } .wm-t a { color: inherit; text-decoration: underline; } .wm-t mark { background: #ffd34d; color: #111; border-radius: 3px; }
.wm-meta { display: flex; justify-content: flex-end; align-items: center; gap: 6px; margin-top: 2px; font-size: 12.5px; opacity: .78; } .wm-meta i { font-style: normal; display: inline-flex; align-items: center; gap: 2px; } .wm-tk.read { color: inherit; opacity: 1; } .wm-tk svg { vertical-align: -3px; }
.wm-faint { opacity: .75; } .wm-pinm { position: absolute; top: -7px; right: -5px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--bg); color: var(--acc); box-shadow: 0 0 0 1px var(--line); }
.wm-fw { display: block; font-size: 13.5px; opacity: .85; margin-bottom: 3px; } .wm-fw svg { vertical-align: -2px; }
.wm-rq { display: block; width: 100%; text-align: left; margin: 0 0 5px; padding: 5px 9px; border-left: 3px solid currentColor; border-radius: 8px; background: color-mix(in srgb, currentColor 12%, transparent); }
.wm-rq b, .wm-rq span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-rq b { font-size: 13.5px; } .wm-rq span { font-size: 14.5px; opacity: .9; }
.wm-img { display: block; width: min(300px, 62vw); min-height: 120px; margin: 2px 0 4px; border-radius: 13px; overflow: hidden; background: color-mix(in srgb, currentColor 10%, transparent); color: inherit; font-size: 14px; } .wm-img img { display: block; width: 100%; height: 100%; object-fit: cover; } .wm-img.busy { animation: wmPulse 1.2s ease-in-out infinite; } @keyframes wmPulse { 50% { opacity: .55; } }
.wm-voice, .wm-aud, .wm-file { display: flex; align-items: center; gap: 10px; min-width: min(270px, 64vw); margin: 2px 0 2px; }
.wm-ap { width: 42px; height: 42px; flex: none; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, currentColor 16%, transparent); } .wm-ap svg { margin-left: 1px; }
.wm-vw { flex: 1; min-width: 0; overflow: hidden; display: flex; align-items: center; gap: 2px; height: 30px; } .wm-vw i { flex: 1; min-width: 2px; border-radius: 2px; background: currentColor; opacity: .38; } .wm-vw i.on { opacity: 1; }
.wm-voice small { font-size: 13px; min-width: 32px; flex: none; } .wm-voice { padding-right: 2px; } .wm-vs { min-width: 40px; height: 28px; border-radius: 14px; font: 700 13px Arial, sans-serif; background: color-mix(in srgb, currentColor 14%, transparent); }
.wm-am { flex: 1; min-width: 0; } .wm-am b, .wm-am small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-am b { font-size: 15.5px; } .wm-am small { font-size: 13px; opacity: .85; }
.wm-abar { display: block; height: 3px; margin-top: 5px; border-radius: 2px; background: color-mix(in srgb, currentColor 22%, transparent); overflow: hidden; } .wm-abar b { display: block; height: 100%; background: currentColor; }
.wm-fi { position: relative; width: 42px; height: 50px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; flex: none; } .wm-fi em { font: 700 10px Arial, sans-serif; font-style: normal; letter-spacing: .03em; } .wm-fi.sm { width: 34px; height: 34px; }
.ib.sm { width: 34px; height: 34px; border-radius: 10px; } .wm-bub .ib.sm { background: color-mix(in srgb, currentColor 14%, transparent); box-shadow: none; color: inherit; }
.wm-poll { min-width: min(280px, 66vw); } .wm-poll > b { display: block; font-size: 16.5px; } .wm-poll > small { display: block; font-size: 13px; opacity: .85; margin-bottom: 6px; }
.wm-po { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 44px; margin-top: 6px; padding: 0 12px; border-radius: 12px; overflow: hidden; background: color-mix(in srgb, currentColor 10%, transparent); text-align: left; }
.wm-po.on { box-shadow: inset 0 0 0 2px currentColor; } .wm-pb { position: absolute; left: 0; top: 0; bottom: 0; background: color-mix(in srgb, currentColor 18%, transparent); } .wm-pt { position: relative; display: flex; align-items: center; gap: 8px; font-size: 15.5px; } .wm-po em { position: relative; font-style: normal; font-weight: 700; font-size: 14px; }
.wm-pr { width: 16px; height: 16px; border-radius: 50%; border: 2px solid currentColor; opacity: .7; } .wm-pu { margin-top: 8px; font-size: 14px; text-decoration: underline; }
.wm-rx { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 6px 0; } .wm-rc { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 10px; border-radius: 15px; background: var(--panel2); border: 1px solid var(--line); font-size: 16px; } .wm-rc b { font-size: 13.5px; } .wm-rc.on { border-color: var(--acc); background: color-mix(in srgb, var(--acc) 22%, var(--panel2)); }
.wm-jl { display: inline-flex; align-items: center; gap: 6px; margin: 4px 0; padding: 6px 12px; border-radius: 12px; background: color-mix(in srgb, currentColor 14%, transparent); font-weight: 700; }
/* above the messages: pins and search; above the composer: replying, editing, recording */
.wm-pinb { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--line); background: var(--panel); } .wm-pinj { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; color: var(--ink); } .wm-pinj svg { color: var(--acc); flex: none; }
.wm-pinj span, .wm-rp span { min-width: 0; flex: 1; } .wm-pinj b, .wm-pinj small, .wm-rp b, .wm-rp small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-pinj b, .wm-rp b { font-size: 14px; color: var(--acc); } .wm-pinj small, .wm-rp small { font-size: 15px; color: var(--ink2); }
.wm-search { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--line); background: var(--panel); color: var(--ink2); } .wm-search input { flex: 1; min-width: 0; height: 40px; border: 0; outline: 0; background: none; color: var(--ink); font: 17px Arial, sans-serif; } #wm-qn { font-size: 14px; white-space: nowrap; }
.wm-bar.on { border-top: 1px solid var(--line); background: var(--panel); } .wm-rp { display: flex; align-items: center; gap: 10px; padding: 8px 12px; } .wm-rp > svg { color: var(--acc); flex: none; }
.wm-rec { display: flex; align-items: center; gap: 10px; padding: 8px 12px; } .wm-rec span { flex: 1; color: var(--ink2); } .wm-rec b { font-variant-numeric: tabular-nums; font-size: 17px; } .wm-dot { width: 12px; height: 12px; border-radius: 50%; background: #ff3b4e; animation: wmPulse 1s infinite; } .wm-rec .btn { height: 40px; }
.wm-comp { display: flex; align-items: flex-end; gap: 8px; padding: 8px 10px calc(8px + var(--safe-b)); border-top: 1px solid var(--line); background: var(--bar); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); }
.wm-tw { flex: 1; min-width: 0; border-radius: 22px; background: var(--panel); border: 1px solid var(--line); } .wm-tw:focus-within { border-color: var(--acc); }
#wm-text { display: block; width: 100%; min-height: 44px; max-height: 160px; padding: 11px 16px; border: 0; outline: 0; resize: none; background: none; color: var(--ink); font: 17px/1.3 Arial, Helvetica, sans-serif; }
.wm-comp .ib { width: 44px; height: 44px; border-radius: 50%; } #wm-mic.rec { background: #ff3b4e; color: #fff; }
.wm-send { width: 46px; height: 46px; flex: none; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(180deg, #ffffff, #d4dae1 48%, #b7bfc9 52%, #e6eaef); color: #0b0f17; box-shadow: inset 0 1px 0 #fff, 0 0 0 1px rgba(0,0,0,.3), 0 4px 10px -4px rgba(0,0,0,.6); } .wm-send:active { transform: scale(.94); }
.wm-pc { display: flex; align-items: center; gap: 10px; padding: 8px 8px 0 10px; } .wm-pc img { width: 46px; height: 46px; border-radius: 10px; object-fit: cover; } .wm-pc span { flex: 1; min-width: 0; } .wm-pc b, .wm-pc small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-pc small { color: var(--ink2); font-size: 13.5px; }
.wm-reqbar { padding: 12px 14px calc(12px + var(--safe-b)); border-top: 1px solid var(--line); background: var(--panel); text-align: center; } .wm-reqbar p { margin: 0 0 10px; color: var(--ink2); font-size: 15.5px; } .wm-reqbar div { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; } .wm-reqbar .btn { min-width: 110px; }
.btn.danger { color: #ff6b78; } .btn.danger:not(.ghost) { background: linear-gradient(180deg, #ff6a6a, #c42727); color: #fff; } html[data-tone="light"] .btn.ghost.danger { color: #b3261e; } #sheet .si.danger { color: #ff6b78; } html[data-tone="light"] #sheet .si.danger { color: #b3261e; } .btn.sm { height: 36px; padding: 0 14px; font-size: 14.5px; }
/* sheets */
#sheet > .wm-sh { padding: 8px 14px calc(16px + var(--safe-b)); max-height: 88vh; } .wm-sh .si { font-size: 16.5px; } .wm-p { color: var(--ink2); font-size: 16px; line-height: 1.5; margin: 6px 6px 10px; }
.wm-emo { display: flex; justify-content: space-between; gap: 4px; padding: 4px 2px 10px; } .wm-emo button { width: 44px; height: 44px; border-radius: 50%; font-size: 26px; display: grid; place-items: center; } .wm-emo button:active { background: var(--panel2); }
.wm-form { padding: 0 4px 4px; } .wm-btns { display: flex; gap: 10px; margin: 6px; } .wm-btns .btn { flex: 1; height: 50px; }
.wm-inrow { display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel); color: var(--ink3); margin-top: 6px; } .wm-in2 { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; color: var(--ink); font: 17px Arial, sans-serif; }
.wm-ppl { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; } .wm-pr0 { display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 12px; text-align: left; } .wm-pr0:active, .wm-pr0:hover { background: var(--panel2); } .wm-pr0 b, .wm-pr0 small { display: block; } .wm-pr0 small { color: var(--ink2); font-size: 14px; }
.wm-gsel { display: flex; flex-wrap: wrap; gap: 6px; } .wm-gsel:empty { display: none; }
.wm-chk { display: flex; gap: 12px; align-items: flex-start; margin: 14px 0 4px; cursor: pointer; } .wm-chk input { width: 22px; height: 22px; margin-top: 2px; accent-color: var(--acc); flex: none; } .wm-chk b { display: block; } .wm-chk small { display: block; color: var(--ink2); font-size: 14.5px; line-height: 1.4; margin-top: 2px; }
.wm-pick { display: flex; flex-direction: column; gap: 2px; max-height: 52vh; overflow-y: auto; margin: 4px 0 8px; } .wm-fwr { display: flex; align-items: center; gap: 12px; padding: 7px 8px; border-radius: 12px; cursor: pointer; } .wm-fwr span { flex: 1; min-width: 0; font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-fwr input { width: 22px; height: 22px; accent-color: var(--acc); }
.wm-info .wm-ih { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 6px 0 10px; } .wm-ih h2 { margin: 4px 0 0; font-size: 22px; } .wm-ih p { margin: 0; color: var(--ink2); font-size: 14.5px; }
.wm-info .btn.ghost { margin: 10px 0 4px; } .wm-mem { display: flex; flex-direction: column; gap: 2px; } .wm-mr { display: flex; align-items: center; gap: 10px; padding: 6px 4px; } .wm-mr > span { flex: 1; min-width: 0; } .wm-mr b, .wm-mr small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-mr small { color: var(--ink2); font-size: 13.5px; }
.wm-role { font-style: normal; font-size: 12.5px; font-weight: 700; padding: 2px 8px; border-radius: 8px; background: color-mix(in srgb, var(--acc) 22%, transparent); }
.wm-inv { display: flex; align-items: center; gap: 6px; padding: 8px 4px; border-bottom: 1px solid var(--line); } .wm-inv span { flex: 1; min-width: 0; } .wm-inv b { display: block; font-size: 13.5px; overflow-wrap: anywhere; } .wm-inv small { color: var(--ink2); font-size: 13px; }
.wm-sn { font: 700 22px/1.6 ui-monospace, Menlo, Consolas, monospace; letter-spacing: .04em; text-align: center; margin: 8px 6px 14px; color: var(--ink); }
.wm-jc { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 4px 6px; } .wm-jc h2 { margin: 6px 0 0; font-size: 22px; } .wm-jc p { margin: 0; color: var(--ink2); }
.wm-iv { position: fixed; inset: 0; z-index: 70; background: rgba(0,0,0,.88); display: grid; place-items: center; } .wm-iv img { max-width: 96vw; max-height: 90vh; border-radius: 10px; } .wm-iv .ib { position: absolute; top: calc(14px + env(safe-area-inset-top, 0px)); right: 14px; }
/* cards for new messages (in the app; there are no push notifications) */
#wm-nt { position: fixed; z-index: 55; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
@media (min-width: 900px) { #wm-nt { top: auto; left: auto; right: 20px; bottom: 20px; width: 360px; } }
.wm-card { pointer-events: auto; display: flex; align-items: center; gap: 6px; padding: 10px 8px 10px 12px; border-radius: 18px; background-color: var(--bg); background-image: var(--bgimg); border: 1px solid var(--line); box-shadow: 0 16px 40px -12px rgba(0,0,0,.6); color: var(--ink); animation: up .22s ease-out; }
.wm-cm { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; } .wm-cm .wm-av { width: 44px; height: 44px; font-size: 18px; } .wm-cm span { min-width: 0; } .wm-cm b, .wm-cm small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .wm-cm small { color: var(--ink2); font-size: 15px; } .wm-cx { width: 34px; height: 34px; }
/* ---------- bh-web-messages (end) ---------- */
/* ---------- The Stream (replaces Social): Feed | Stream | Communities | Messages ---------- */
.stm-seg { display: flex; gap: 6px; margin: 4px 0 14px; padding: 4px; border-radius: 22px; background: var(--panel); border: 1px solid var(--line); }
.stm-seg button { flex: 1; min-width: 0; height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 18px; font-weight: 800; font-size: 14px; color: var(--ink2); white-space: nowrap; position: relative; }
.stm-seg button svg { width: 17px; height: 17px; flex: none; } .stm-seg button.on { background: var(--acc); color: var(--onacc); }
@media (max-width: 420px) { .stm-seg button span { display: none; } .stm-seg button.on span { display: inline; } .stm-seg button { flex: 1 1 0; } .stm-seg button.on { flex: 2.4 1 0; } }
.stm-seg .wm-badge { position: absolute; top: 2px; right: 6px; }
.stm-chips { display: flex; gap: 8px; overflow-x: auto; margin: 0 -16px 12px; padding: 2px 16px 6px; scrollbar-width: none; } .stm-chip { flex: none; height: 36px; padding: 0 16px; border-radius: 18px; background: var(--btn); box-shadow: var(--btnsh); color: var(--ink2); font-weight: 700; font-size: 14px; } .stm-chip.on { background: var(--acc); color: var(--onacc); }
.stm-card { margin: 0 0 16px; padding: 14px 16px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); } .stm-card h3 { margin: 0 0 8px; font-size: 18px; }
.stm-sr { display: flex; align-items: center; gap: 12px; padding: 7px 0; } .stm-sr .av { width: 46px; height: 46px; flex: none; } .stm-sn { flex: 1; min-width: 0; } .stm-sn b { display: flex; align-items: center; gap: 6px; font-size: 16px; } .stm-sn small { display: block; color: var(--ink2); font-size: 13.5px; }
.stm-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; } .stm-tag { padding: 6px 14px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); font-weight: 800; font-size: 15px; color: var(--ink); text-align: left; } .stm-tag small { display: block; font-weight: 400; color: var(--ink2); font-size: 12.5px; }
.stm-tr { display: flex; align-items: center; gap: 10px; padding: 5px 0; } .stm-tr > b { width: 18px; text-align: center; color: var(--ink2); } .stm-tt { flex: 1; min-width: 0; } .stm-tt b { display: block; font-size: 15px; } .stm-tt small { color: var(--ink2); }
/* the playing look (web and phone): a play key whose song is playing wears the accent ring; waveform progress is the played part in the accent, the bar under the playhead part-filled, the rest dim, and a playhead line while the song is the current one */
.pp-live:is(.msb-p, .stm-pl, .rplay, .wm-ap, .pbtn) { outline: 2px solid var(--acc); outline-offset: 2px; }
.stm-pl { width: 32px; height: 32px; flex: none; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--acc); color: var(--onacc); }
.stm-wave .stm-bars { position: relative; --pd: color-mix(in srgb, var(--ink3) 45%, transparent); }
.stm-wave .stm-bars i, .stm-wave .stm-bars i.on { opacity: 1; background: linear-gradient(90deg, var(--acc) var(--f, 0%), var(--pd) var(--f, 0%)); }
.stm-wave .stm-bars::after { content: ''; position: absolute; top: -3px; bottom: -3px; left: var(--p, 0%); width: 2px; margin-left: -1px; border-radius: 1px; background: var(--acc); opacity: 0; transition: left .3s linear, opacity .2s; pointer-events: none; }
.msb.pp-on .stm-bars::after, .msb:has(.msb-p.pp-live) .stm-bars::after { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .stm-wave .stm-bars::after { transition: none; } }
@media (max-width: 560px) { .msbw .msb-r { flex-wrap: wrap; row-gap: 6px; } html .msbw .msb-r > .stm-wave, html .stm .msbw .msb-r > .stm-wave { order: 5; flex: 1 1 100%; } .msbw .msb-td { margin-left: auto; } } /* a narrow card: the key and the times on top, the whole waveform below (it used to run off the card) */
.stm-pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 10px 0 0; font-size: 14px; color: var(--ink2); } .stm-pick b { color: var(--ink); }
.stm-pw { border-bottom: 1px solid var(--line); } .stm-pw .pf-post { border-bottom: 0; padding-bottom: 6px; }
.stm-x { padding: 0 0 12px 58px; }
.stm-wave { position: relative; height: 54px; margin: 4px 0 0; } .stm-bars { display: flex; align-items: center; gap: 2px; height: 36px; margin-top: 10px; cursor: pointer; } .stm-bars i { flex: 1; min-width: 2px; border-radius: 2px; background: var(--ink3); opacity: .6; } .stm-bars i.on { background: var(--acc); opacity: 1; }
.stm-mk { position: absolute; top: 0; width: 20px; height: 20px; margin-left: -10px; border-radius: 50%; overflow: hidden; border: 2px solid var(--bg); padding: 0; background: var(--panel2); } .stm-mk .av, .stm-mk img { width: 100%; height: 100%; display: block; font-size: 9px; }
.stm-pop { position: absolute; left: 0; right: 0; bottom: -4px; pointer-events: none; } .stm-pop span { display: inline-block; max-width: 100%; padding: 4px 12px; border-radius: 99px; background: var(--ink); color: var(--bg); font-size: 13.5px; }
.stm-tcrow { display: flex; align-items: center; gap: 8px; margin: 12px 0 4px; } .stm-tcrow input { flex: 1; min-width: 0; height: 40px; padding: 0 14px; border-radius: 20px; background: var(--panel2); border: 1px solid var(--line); color: var(--ink); font-size: 15px; }
.stm-tip { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 16px; border-radius: 19px; background: var(--btn); box-shadow: var(--btnsh); color: var(--ink); font-weight: 800; font-size: 14px; margin-top: 6px; } .stm-tip svg { width: 18px; height: 18px; } .stm-tip.on { color: var(--acc); }
.stm-dlg { position: fixed; inset: 0; z-index: 60; display: flex; align-items: flex-end; justify-content: center; background: rgba(0,0,0,.55); } @media (min-width: 700px) { .stm-dlg { align-items: center; } }
.stm-db { width: min(460px, 100%); max-height: 92vh; overflow: auto; padding: 22px 18px calc(22px + var(--safe-b)); border-radius: 22px 22px 0 0; background: var(--panel); border: 1px solid var(--line); color: var(--ink); } @media (min-width: 700px) { .stm-db { border-radius: 22px; } }
.stm-db h3 { margin: 0 0 14px; font-size: 21px; } .stm-amts { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; } .stm-amts button { height: 44px; padding: 0 18px; border-radius: 22px; background: var(--btn); box-shadow: var(--btnsh); font-weight: 800; color: var(--ink); } .stm-amts button.on { background: var(--acc); color: var(--onacc); }
.stm-db label { display: block; margin: 10px 0; font-weight: 700; font-size: 14.5px; color: var(--ink2); } .stm-db input, .stm-db textarea, .stm-f input, .stm-f textarea { display: block; width: 100%; margin-top: 6px; padding: 11px 14px; border-radius: 14px; background: var(--panel2); border: 1px solid var(--line); color: var(--ink); font: inherit; font-size: 16px; }
.stm-err { color: #ff6b78; font-weight: 700; min-height: 20px; margin: 6px 0; } html[data-tone="light"] .stm-err { color: #b3261e; } .stm-row2 { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.stm-sq { display: flex; gap: 8px; margin-bottom: 12px; } .stm-sq input { flex: 1; min-width: 0; height: 44px; padding: 0 16px; border-radius: 22px; background: var(--panel); border: 1px solid var(--line); color: var(--ink); font-size: 16px; }
.stm-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 16px 0 8px; font-size: 18px; }
.stm-rels { display: flex; gap: 12px; overflow-x: auto; margin: 0 -16px; padding: 0 16px 8px; scrollbar-width: none; } .stm-rel { flex: none; width: 116px; text-align: left; color: var(--ink); } .stm-rel i { display: block; width: 116px; height: 116px; border-radius: 12px; background: var(--panel2) center/cover; margin-bottom: 4px; } .stm-rel b { display: block; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .stm-rel small { color: var(--ink2); }
.stm-cc { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; margin-bottom: 10px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line); text-align: left; color: var(--ink); } .stm-cav { width: 52px; height: 52px; border-radius: 14px; flex: none; background: var(--panel2) center/cover; display: grid; place-items: center; font-weight: 800; font-size: 22px; } .stm-cav.big { width: 72px; height: 72px; margin-top: -36px; border: 3px solid var(--bg); }
.stm-cm { flex: 1; min-width: 0; } .stm-cm b { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 16px; } .stm-cm small { display: block; color: var(--ink2); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; } .stm-off { padding: 1px 9px; border-radius: 99px; font-size: 11.5px; font-weight: 800; background: var(--acc); color: var(--onacc); }
.stm-ban { height: 120px; border-radius: 16px; background: var(--panel2) center/cover; } .stm-ctop { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 0 4px; margin-bottom: 8px; } .stm-ctop h2 { margin: 0; font-size: 22px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.stm-rules { margin: 8px 0; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--line); } .stm-rules summary { font-weight: 800; } .stm-mod { display: flex; gap: 8px; padding: 0 0 10px 58px; flex-wrap: wrap; } .stm-mem { margin: 8px 0; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--line); } .stm-mr { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 5px 0; }
.stm-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .stm-tiles div { padding: 12px 14px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); } .stm-tiles small { display: block; color: var(--ink2); font-size: 13.5px; } .stm-tiles b { font-size: 24px; }
.stm-note { color: var(--ink2); line-height: 1.5; font-size: 15px; } .stm-conn { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line); margin: 10px 0; }
.stm-tp { padding: 10px 0; border-bottom: 1px solid var(--line); } .stm-tp b { font-size: 16px; } .stm-tp small { display: block; color: var(--ink2); font-size: 13.5px; line-height: 1.5; }
.stm-cb { position: relative; display: inline-flex; align-items: center; gap: 6px; max-width: 200px; padding: 2px 10px 2px 3px; margin-left: 8px; border-radius: 99px; background: var(--panel2); border: 1px solid var(--line); color: var(--ink); font-size: 13px; font-weight: 700; vertical-align: middle; cursor: pointer; }
.stm-cb b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .stm-cbi { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--panel) center/cover; font: 800 11px Arial, sans-serif; font-style: normal; }
.stm-cb.sm { padding: 1px 8px 1px 2px; margin-left: 6px; font-size: 11.5px; max-width: 140px; } .stm-cb.sm .stm-cbi { width: 16px; height: 16px; font-size: 9px; } .pf .stm-cb { margin: 8px 0 0; }
.stm-cb::after { content: attr(data-tip); position: absolute; left: 0; top: calc(100% + 6px); z-index: 30; min-width: 150px; max-width: 250px; white-space: pre-line; padding: 8px 12px; border-radius: 12px; background: var(--ink); color: var(--bg); font-size: 13px; font-weight: 700; line-height: 1.4; opacity: 0; pointer-events: none; transform: translateY(-3px); transition: opacity .12s, transform .12s; }
.stm-cb:hover::after, .stm-cb:focus-visible::after, .stm-cb.open::after { opacity: 1; transform: none; }
.stm-cb::after { display: none !important; } /* the card clipped the old popup; #cbtip floats above everything instead */
#cbtip { position: fixed; z-index: 9999; min-width: 160px; max-width: 280px; white-space: pre-line; padding: 10px 14px; border-radius: 12px; background: var(--panel, #0f131a); color: var(--ink, #eef3fa); border: 1px solid var(--line, rgba(255,255,255,.14)); font: 700 14px/1.45 Arial, sans-serif; box-shadow: 0 14px 30px -10px rgba(0,0,0,.6); pointer-events: none; opacity: 0; transform: translateY(-3px); transition: opacity .12s, transform .12s; }
#cbtip.on { opacity: 1; transform: none; } #cbtip b { display: block; font-size: 15px; margin-bottom: 2px; } #cbtip span { color: var(--faint, var(--muted, #9aa6b6)); font-weight: 700; }

/* de-Twitter: posts are cards, music leads, the profile opens with a music-first header */
.stm .stm-pw { margin: 0 0 14px; padding: 12px 12px 10px; border: 1px solid var(--line); border-radius: 22px; background: var(--panel); box-shadow: var(--btnsh); }
.stm .stm-pw .pf-post { grid-template-columns: 52px minmax(0, 1fr); padding: 4px 0 6px; } .stm .stm-pw .pf-pav .av, .stm .stm-pw .pf-pav img { width: 52px; height: 52px; } .stm .stm-pw .pf-phd b { font-size: 17px; }
/* the Stream's song post: one flat player (cover, play, waveform with times at its ends, small icon actions) */
.msb.msbw { --a: var(--acc); --k: var(--ink); align-items: flex-start; gap: 12px; margin-top: 8px; padding: 6px 0 0; background: none; border: 0; border-radius: 0; color: var(--ink); }
.msbw .msb-c { width: 88px; height: 88px; border-radius: 10px; } .msbw .msb-m { align-self: stretch; justify-content: space-between; gap: 4px; } .msbw .msb-m b { font-size: 16px; } .msbw .msb-m small { font-size: 14px; color: var(--ink2); }
.msbw .msb-r { gap: 8px; padding-top: 6px; } .msbw .msb-p { width: 38px; height: 38px; background: var(--acc); color: var(--onacc); } .msbw .msb-t, .msbw .msb-td { font-size: 12px; color: var(--ink3); opacity: 1; font-variant-numeric: tabular-nums; }
.msbw .stm-wave, .stm .msbw .stm-wave { flex: 1; min-width: 0; height: 34px; margin: 0; } .msbw .stm-bars, .stm .msbw .stm-bars { height: 100%; margin: 0; touch-action: pan-y; user-select: none; } .msbw .stm-mk { top: -11px; width: 12px; height: 12px; margin-left: -8px; box-sizing: content-box; }
.msbw .stm-bars i, .stm .msbw .stm-bars i { min-width: 1px; } .msbw .stm-bars { gap: 1.5px; } .msbw .msb-m, .msbw .msb-r { min-width: 0; }
.msbw .msb-f { gap: 2px 10px; min-height: 36px; } .msbw .msb-n { color: var(--ink3); opacity: 1; } .grow { flex: 1; }
.msb-ib { width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 50%; background: none; color: var(--ink3); } .msb-ib:active { background: color-mix(in srgb, var(--acc) 14%, transparent); color: var(--acc); } .msb-ib.on { color: var(--acc); }
.msbw .stm-tcrow { margin: 4px 0 0; } .msbw .stm-tcrow input { height: 36px; }
.msbw .msb-img { display: none; }
.stm .stm-pw .msb { margin-top: 12px; } .stm .stm-pw .msb-c { width: 112px; height: 112px; } .stm .stm-pw .msbw { margin-top: 8px; } .stm .stm-pw .msbw .msb-c { width: 96px; height: 96px; }
.stm .stm-pw .mp-acts { padding-top: 6px; border-top: 1px solid var(--line); } .stm .stm-pw .mp-a { color: var(--ink2); } .stm .stm-pw .mp-a.on { color: var(--acc); }
.stm .stm-x { padding: 0 2px 6px; } .stm .stm-bars { height: 52px; margin-top: 18px; } .stm .stm-wave { height: 78px; }
.stm .stm-tip { background: var(--acc); color: var(--onacc); box-shadow: none; } .stm .stm-tip.on { background: var(--btn); color: var(--acc); box-shadow: var(--btnsh); }
.pf .pf-ban { aspect-ratio: 2 / 1; border-radius: 0 0 26px 26px; } .pf .pf-av .av { width: 112px !important; height: 112px !important; border-radius: 30px; }
.pf .pf-name { font-size: 31px; letter-spacing: -.02em; } .pf .pf-cnt { flex-wrap: wrap; gap: 8px; } .pf .pf-cnt button { padding: 7px 15px; border-radius: 99px; background: var(--btn); box-shadow: var(--btnsh); }
.pf .pf-tabs button { border-radius: 99px; background: var(--btn); box-shadow: var(--btnsh); margin: 0 4px 4px 0; } .pf .pf-post { margin: 0 0 12px; padding: 14px; border: 1px solid var(--line); border-radius: 20px; background: var(--panel); }
.stm-feat { display: flex; gap: 14px; margin: 16px 0 0; padding: 14px; border-radius: 22px; background: var(--panel); border: 1px solid var(--line); } .stm-fc { flex: none; width: 112px; height: 112px; border-radius: 16px; background: var(--panel2) center/cover; display: grid; place-items: center; }
.stm-ft { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 3px; } .stm-ft small { font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ink2); font-size: 12px; } .stm-ft b { font-size: 21px; overflow-wrap: anywhere; } .stm-ft span { color: var(--ink2); }
.nl-w, .nl-n { font-style: normal; } .nl-n { display: none; } @media (max-width: 899.98px) { .nl-w { display: none; } .nl-n { display: inline; } }
</style></head><body>
<main id="view"></main>
<div id="mini" hidden></div>
<nav id="nav"></nav><button class="getapp" id="getapp" type="button" hidden></button><button class="side-x" id="sidex" type="button"></button>
<div id="np" hidden></div><div id="cd" hidden></div><div id="sheet" hidden></div>
<audio id="audio" preload="metadata"></audio>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
<script>${E2E_PAGE}</script>
<script>var __name = __name || (f => f); /* the worker bundler wraps copied functions in __name(...) */
/* bh-stream: WAV downloads (src/wav.js) */
${wavBytes.toString()}
${mp3Rate.toString()}
${toWav.toString()}
/* bh-contrast: the contrast guard (src/inkguard.js). The page, the mini player, the tabs, Now playing, the CD Player and sheets check
   the background their text really sits on (the project's colour wash, the theme's gradients) and switch to a readable ink if needed. */
${inkGuardJS}
var INK = inkGuard({ layers: '.pw-wash', regions: [{ sel: '#view' }, { sel: '#mini:not([hidden])' }, { sel: '#nav' }, { sel: '#np:not([hidden])' }, { sel: '#cd:not([hidden])' }, { sel: '#sheet:not([hidden]) > div' }, { sel: '#walk:not([hidden]) .wk-card' } /* bh-onboard */],
  watch: [['html', { attributes: true, attributeFilter: ['data-skin', 'data-tone', 'style'] }], ['body', { attributes: true, attributeFilter: ['class', 'style'] }], ['#view, #mini, #np, #cd, #sheet', { childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] }]] });
firebase.initializeApp(${JSON.stringify(cfg)});
const auth = firebase.auth(), $ = s => document.querySelector(s), A = $('#audio'), V = $('#view');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const I = { // 2D icons
  mp: '<svg width="44" height="44" viewBox="0 0 100 100" aria-hidden="true"><path d="M50.73 81.62 L49.15 80.91 L47.57 80.14 L46.00 79.31 L44.43 78.42 L42.87 77.47 L41.33 76.47 L39.81 75.41 L38.31 74.30 L36.83 73.13 L35.38 71.92 L33.96 70.67 L32.57 69.37 L31.22 68.04 L29.90 66.67 L28.63 65.26 L27.40 63.82 L26.22 62.35 L25.08 60.86 L24.00 59.35 L22.97 57.82 L22.00 56.27 L21.08 54.70 L20.22 53.13 L19.42 51.55 L18.69 49.97 L18.02 48.39 L17.41 46.81 L16.88 45.24 L16.41 43.68 L16.01 42.13 L15.67 40.60 L15.41 39.09 L15.22 37.59 L15.10 36.13 L15.06 34.69 L15.08 33.29 L15.18 31.91 L15.34 30.58 L15.58 29.28 L15.89 28.03 L16.27 26.83 L16.72 25.67 L17.23 24.56 L17.82 23.50 L18.47 22.49 L19.18 21.55 L19.96 20.66 L20.79 19.83 L21.69 19.06 L22.65 18.36 L23.66 17.72 L24.73 17.15 L25.84 16.64 L27.01 16.21 L28.23 15.84 L29.48 15.54 L30.79 15.31 L32.13 15.16 L33.50 15.07 L34.91 15.06 L36.36 15.12 L37.83 15.25 L39.32 15.45 L40.84 15.72 M49.27 18.38 L50.85 19.09 L52.43 19.86 L54.00 20.69 L55.57 21.58 L57.13 22.53 L58.67 23.53 L60.19 24.59 L61.69 25.70 L63.17 26.87 L64.62 28.08 L66.04 29.33 L67.43 30.63 L68.78 31.96 L70.10 33.33 L71.37 34.74 L72.60 36.18 L73.78 37.65 L74.92 39.14 L76.00 40.65 L77.03 42.18 L78.00 43.73 L78.92 45.30 L79.78 46.87 L80.58 48.45 L81.31 50.03 L81.98 51.61 L82.59 53.19 L83.12 54.76 L83.59 56.32 L83.99 57.87 L84.33 59.40 L84.59 60.91 L84.78 62.41 L84.90 63.87 L84.94 65.31 L84.92 66.71 L84.82 68.09 L84.66 69.42 L84.42 70.72 L84.11 71.97 L83.73 73.17 L83.28 74.33 L82.77 75.44 L82.18 76.50 L81.53 77.51 L80.82 78.45 L80.04 79.34 L79.21 80.17 L78.31 80.94 L77.35 81.64 L76.34 82.28 L75.27 82.85 L74.16 83.36 L72.99 83.79 L71.77 84.16 L70.52 84.46 L69.21 84.69 L67.87 84.84 L66.50 84.93 L65.09 84.94 L63.64 84.88 L62.17 84.75 L60.68 84.55 L59.16 84.28" fill="none" stroke="currentColor" stroke-width="6.6" stroke-linecap="butt"/><ellipse cx="50.00" cy="50.00" rx="4.4" ry="2.9" transform="rotate(45 50.00 50.00)" fill="currentColor"/></svg>', // the Compass Music Player logo (same as the desktop)
  logo: '<svg width="30" height="30" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><circle cx="32" cy="32" r="22"/><path d="M41 23 35.5 35.5 23 41l5.5-12.5z" fill="currentColor" stroke="none"/><circle cx="32" cy="32" r="3" fill="var(--bg)" stroke="none"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  gear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>',
  next: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M5 5v14l10-7zM17 5h2v14h-2z"/></svg>', prev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M19 5v14L9 12zM5 5h2v14H5z"/></svg>',
  more: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  dl: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg>',
  cd: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>',
  lib: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4v16M9 4v16M14 4l6 16"/></svg>',
  store: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  user: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  grid: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
  list: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  sort: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chevL: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>', chevR: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>',
  pin: '<svg class="pin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/></svg>',
  unseal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 7.6-1.7"/><path d="M12 14.5v2.5"/></svg>',
  seal: '<svg class="seal" width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7.5 12.5l3 3 6-6.5" stroke="#0b0b0c" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' };
const song = n => n.split(/[\\/]/).pop().replace(/\\.[^.]+$/, '').replace(/^\\d+\\s*[-.]?\\s*/, ''), isImg = n => /^cover\\./i.test(n);
const coverUrl = id => '/v1/store/' + encodeURIComponent(id) + '/cover', MOVIE = 'sxteen-ways-movie';
let st = { tab: 'library', chip: localStorage.getItem('chip') === 'albums' ? 'albums' : 'projects', /* two choices only: Projects or Albums */ sort: localStorage.getItem('sort') || 'recent', layout: localStorage.getItem('layout') || 'grid', mine: null, store: null, cloud: null, open: null, proj: null, folder: null, acct: false, q: '' };
let Q = { list: [], i: -1, rel: null, t: null };
const toast = t => { const e = document.createElement('div'); e.className = 'toast'; e.textContent = t; document.body.appendChild(e); setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 220); }, 2400); };
async function api(path, body) { const u = auth.currentUser; const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { ...(u ? { Authorization: 'Bearer ' + await u.getIdToken() } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.sealed = !!j.sealed; e.status = r.status; throw e; } return j; }
const sealedT = t => !!t && t.redeemed === null; /* a copy nobody has opened yet (an older server sends no redeemed at all: open) */
async function loadMine() { st.mine = auth.currentUser ? (await api('/v1/tokens')).tokens : []; applyTheme(); dcWarmSoon(); if (!st.store) loadStore().catch(() => {}); /* the Store's covers are made ahead too */ }
async function loadStore() { const j = await api('/v1/store'); st.store = j.releases; st.pay = j.pay || null; dcWarmSoon(); }

/* ---------- themes: the desktop's Movie, Crystal, Red Bitch, Green Dickhead, Unnamed Bitch and Classic, light or dark ---------- */
const THEMES = [['crystal', 'Crystal', ['#7da2ff', '#e7b6ff', '#1b2236']], ['dk', 'Movie', ['#0b0f17', '#c9ced6', '#3a7be0']], ['glassred', 'Red Bitch', ['#f5f5f7', '#fa2d48', '#1c1c1e']], ['nightshift', 'Green Dickhead', ['#121212', '#2a2a2a', '#1ed760']], ['unnamed', 'Unnamed Bitch', ['#0b0b0d', '#26262c', '#b9a4ff']], ['pudding', 'Pudding Cap', ['#1a0f0b', '#f0b85a', '#fbf3e2']], ['soundboard', 'Soundboard', ['#0a0908', '#e0b865', '#efe5cf']], ['classic', 'Classic', ['#131315', '#27272b', '#f4f4f2']]];
/* circular theme icons (owner). Movie: the sxteen ways Movie cover. Crystal and Classic: the Compass logo (ours). PLACEHOLDER before 1.0 (docs/placeholders.md): Apple Music, Spotify and a plain U (Untitled) stand in for Red Bitch, Green Dickhead and Unnamed Bitch (trademarks): replace with our own. */
const THEME_IC = { dk: 'background:url(data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBAUEBAYFBQUGBgYHCQ4JCQgICRINDQoOFRIWFhUSFBQXGiEcFxgfGRQUHScdHyIjJSUlFhwpLCgkKyEkJST/2wBDAQYGBgkICREJCREkGBQYJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCT/wAARCACgAKADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6Wu7ITg4rGvPD0VyP3qksOhPNdNtx1qKXHauyliJw+FnFVw8Jr3keb674ZubpWtY2aKJl/gJH4Vwuu/DyfT7dp47xiFGeRgivd5Id+WK5x0rj/G+mXV3Zv5Azx0HevoctzarGcYJ2XU+ezHK6bhKok2+h88anahAd04lI49xXN3kD8nmu7vbOC0unF9DIpGenGKx5JbeXKGEEZ+9iv0WjVutNT5WhXdPocaY3Iwc4HrURQg4Ndv8A2LDfoqW8ZEhOAoGSxrsPD/wIu7qBr7VphZ26qX28FtoGST2AHqazxWZYbDQ560rHr4SrPEvlpRbZ4swUHaetO8rK9KpatrlneeIZ00eFU06KQxwvks84B/1jE+vYAADPStaJCVHvWWWZlTx8HOCskzvxVGVBqMnqUWi9OBSeXg4xyauOmOcU+2vE0y5ivJIY5oomDSRuoYOmfmGPpmu3ES9nTlUSvZXsZ05c0lHuZLAlwp556Vf8lrmaCDcqjbubPbua7Txv4BTTNYhTTlYLfRC5somOVu4yM7oHP3iAeYz8w7bhXHiPynupRztG1SPUn/6xrkyvMaGNpudF+q6o1xVKdF8s1Z9DQ0JxNrlvtVtqZmLJyRjnNR+LNVW+1ue4RwQe6qQG98Z4rW+G1mJPEKM0D3OFGYlZQW5GR83B47Vn+PY7T/hLb82iEReacqGDAHPQHA47V1e0viOW2tjihGPtvREttqn/ABTqWJcoJZCQqqAMdye5PSuz8BackSMwlQH0JwTXCao1u9xbCBysSxL8rNkoe4zgfyrUE/2W2ElpPOrgdVU4qq9B1KXLHTmOSbs1Lu7nrM0fzrGxZlBGWWpPDulR6vrjQGCaSEZDMjMGXj27dufWvJLfxlq6fu2mL89WyDXoPwo8YPD4ghF1uVpSyiUOccjoR0PIHWvAxuXV6GHnOLu0uhvGSdWKqKyufQcGqxToCGz9DVpJI5O+DXlWlXd7oZNnfyTb1OUPXIrqbHxLCGCs+GIzhhg18FiMtcH7mqPo8Nmsai/eaPsdaUA78VRu7dWBzyKhh1eNyDuBHsavCRJlyprg5ZU3qehzxqLQ4nXvCtrqZy0CZz1I61y118PNOibaIfmfoR2r1S8VIYXlYcKM1zkup29/oj6xpirfhI2kiSNwPOI7A9Ocda9nC5lWhG0ZOx4+KyyjOV2lcqeBvhtbaMRcTxpLOTlcjhBV740zHS/hL4maFikj2TRbh1O7Cn9Ca1/h54v0/wAbeG4dVsCwOTHPG4w0Ug6qR2xXM/tGSmL4Sa0R3VR+teJjMZVxNR1Kruz3cHhKWGpqnSWh8W+DbJLm4XcvyqM8e9dheQC1k245FUPh5YrLC5Vd3AyfSug1FfMckKPQHFfqfDdNUsHFLrqfFZninLGSj0RguytkYINQyR7lK4BBq5Jb5c46etR+Wyn7pwK+iaTVmKM10PqLwH4X0n4lfA3QNL1yEyoLURpMpxLBJGSodG6qw29a8J8f+DtX8NavLoesgSaiQ01pfIuF1iFep9p1H3h/EOev3vov4CxmL4XaSvbdMQPYytVD9o600y6+GV614v8Ap8LrLpkittkiuQcqyt2759q/EKGLq4DFOpRdmm1667H286UcRSSmtz5/+FOm2WseI4re/hlnjkyF8sj5Tjrz17VzfiGCOPXL9IuY0nYJu5ONxp3gLxFfzaxNPpjCC+RGkaRVO1mx8xUY4BOevAz2qK9tblL6VLtXjl34kDDBU98jtX6zlmLWLf1hPSUVp1T1ufHVaTo1pRfTr9wwvGsiEx57kHvXQNDMyIqX6SLIitGlumRz1Vu4I96xPJ3zFG6DGCPSu/8ABGk+erbCp7ZYZxXo4yqqUOd9DhqtOyW5geLNI03T7m2j0u5luGEa+ezDA3452+o/Cuv+Dq3Qv5la2iktijHe8eSr/wAO09ieR24zzWjdfDyJ2MzE4bnnqa6f4aeGbrTdfwlujWTRnc75BVsjlcf/AKq+ex+aUpYGVNSu7dTbD0qrrQjKNtT0jUNNttRAdgoI6H0rite8J63JKXsZ43jx0fn8vSuzhaOICNnK4/WrHmwBflfmvg6GKqYd+7r6o+hxGEpYle/o/Jnn8D+KbK3T/iVqUjGPkI5rsPDs9/dQrJdQmDjkVozXyW8DPJgxIpZvlzgDrwOateH9S03XdPi1HTbiG4tn5RomBH4+h9u1Z4vHc8bOCT8jXBZf7Od1UbS6Ox5F+1Z4hvdB+GQt7V5YZNUuVtSY2KlY8FmyR67QMdOTVP8AZ0mmv/DM9u5JhgKxoD0AxjA/Ktj9rHS/7Q+FM1wFy1ncxzA+g5B/nTP2aLa2bwIJUbLvM27n6YrnwdXlpVL+X5nVjaXNUpW6N/ka/gewHgv4j6rpg+Sy8Qxm+tx/CLiPiVfxVg34NVz9oS1a7+E2uKoyVi3/AJVf+IdmthpcPiCIHz9EnTUAR1Ma8Sj8YmkH5VqeOrGPxF4D1a3hIljurJ2jZeQw25BFcddqUuZdTsoJxjyvofGnwpimlgfyIzIzAcLz2rtNW0G5tkBmhdN3IZl6+1RfsvRxzahfWkqDzYkI57YOP6V7P4n8LzaqmFGcdK+8y7OI0oUqb2tufDZll1SdarWjvfb7j55lsZEJ+XFVGgbeOO9esX/w7vk3OqZHpWUfBE5cLJCV5ySR2FfUQzeg483Mjy4uvGSjKDuz3X4Q2rWnw70dHGC0bP8AmxNfPn7UXj19T8SLoFpLmCzXa4B4Lnr/AIfTNfRl/qdv4E+HxvJiEWwslCj1bbgD86+H4Eu/Gvi+S5cNLJcTGQ985PH+fevybB0XisUkurufo+Jqxw9C8uiNTwfplzp+ly3cLrHNKrRswX59rDBGfTmvTtY8G3+qeAtC8XizlvbKWxjF40C77mxdRtMgX/lrEcZKHleSp7V1/gj4cW1rosn9pQgv2Vu1eteBtNj0rwjpllGBsSHgexJP9a97OsbToypRwjtKndXXXY8fKKU63tJ117s7O33nx/a6JKL2PayTwzJ5sM0J3pMnOGU9xxj1B4IBGK9r8BeC2jtkupRtycgY6/Wrni/QPCfw08Uw61fXi2Oh6q0u7T0iL7LzbkyRAcqGUHcoGCQD1xXY+E9Z0rxHpi3WjzrPaglUdBwcVriOJauLw6hazW7BZLGnX55O66GNqul3t1PHFCg2DqRWTb3GpaV43EcEaPFBaKZY/NKkgk9F3AE9DnBru76K5srea4t4hLIqkqjdCa4qaXUbqzn1Se1hS8Vlxsj2tjPK5PJGKwwlZ1ItO1rW+bM8bS9m043ve/yRRuvHc0r5Nu6LnGcYq3P4rhdY/nYgYJAP9a7C88MWD2pEsEZYeornF8MWMxKSRBMEgYNaU8ThJq6i1Y82rhcbTdnNO5s6JrNvfxK8UnygYKt1rC00/wDCAePUmgwuheIphFOg4W3uz9x8dg5yD/tEf3q29N8M2VsMo/I560nirwzHrWgXenpIVeSM+VIp5jkHKN9QwB/CvKxMaMm1A9rByrwUZTtp2J/jXpn9rfDDX7bGT9mZgPcV5P8Aslas03h+8sy2RGyOM9sjB/lXtEs7eJfhy006/vbzTN0i+jmP5h+ea+YP2Y9Wl0jxTe6cGGyQvGVJx91jiuLAxc3On3T/AA1PQzCShGFR9JL8dP1PrLU7WPULCe2lAaOaNo3HqpBB/Q0vh7T1sfDenac2WWC0jt+e4VAv8hREHuI9oON/Fcr8TPilYeAbVbOEpNqkqZjh6iJegZse/QdTXNU/lOqltzM+ZbO9ufhL8b9X0+IbYvtTYB6MknzD+dfS+m+I11K2Sf7oYAnNfKep2utfEPx6t9bJLeatO43hRk8dMnoAB6cD1NfVv9hWHhvwxFJqV7ZWMUMKiW7u5AkYbHPXGa9mLhRw8YYhWknp6f8ADni1IVK+Jc8M/da17X/4YurdW93+7UqT9RSnRbe4uYEO1mZxwPTqf5V4zYajYah4tt7fw38R/D2pebMB9iMrW7vz0RiCrH2719CWmnQaYpupW2iOMlmY8KMZJrmxGIpKP7mT18jpw+Fqud68Vp2dzwr9q/xm0Fnp/hGzlxJcf6RcAHovRR/6EfwFc/8As/8AgB5Wm1u5g+SNQIifXjH5CvNvG/iOf4g/Em+1FNzpPceVAMZ2xjhR/wB8gfma+uvAeljRtAtLARKjKgLAetbYO+Hw0qy3lov1/D8zLHNV8RGh0Wr/AE/H8idYZbi2a38sgt8gOPXiurjSOytFUkJFCmMnoABUVvApZXKjC9Pc1zvxX1STR/h5rl5ESrpbMAR2zxXlV6vO7nq4ej7ONj5e+OHj+Xx34peC2DSWttvt7dR2BBBP1bv7YHevXf2fNL1Tw94XaO8iaOCVt8asORxzXhPwg0uTxJ4ktt/I+8xxnJPzE19ZGNobdIVlKKBjAr3Y0IUcKoW96e/pf/M8eWInVxL/AJYfn/wxstf+erKuMDqfSsGLW01G4uNMSzYFDnzSMBh7Vh+NE1mLSmbS7xYEx84I+Y/Q9q1/C3h69utItZry68u5VPmaLnd9TUrDUqVH20pLV2W90+4pYqrVr+xhF6avs0dHefvVJ7Vzd+32fOVbHtWxc3E6pwtZF60sinoc9MCscLHl32Ixs01puczqPiJ7RsW4mz9cjNRHxTq4hBVW9eRnNJrWi3M0qoh8st24rn7zwlqyuIopmJb+EPivpKFLDTiuZr5nylaviozfLe3keveC5ze+D5o2GNjTx49ASWA/Jq+UvgvBcn4zT2ECn/j7nL8fdQEkk19R/Cuzns9Bu7K75kS4w3OesaVd8NfDjw14P1C91XTbEJe3h3T3Dnc7dOB6DgHA718e6qw+Jm4a2ukffql9Zw0FPqk3+ZT+Ifj6x+Gvhs384Wa/nzFZWmcGV8d/RR1Y9hXyRJq2o+LvEEtxdTtd315Jvkkzg88ZA7ccKOw+tTfFPxpqXjPxlfXF2zO6ytbW8AztgjVuEH16se5OOma6X4V+ALmbUbaaeGTDuGMmOQeterk2XqV8VW2Wv9eb6ff2PPzfGcsfq9Ld6f15d/8Ahz374beCNG8D+H/tzQxxSiDzbm4cchQMkZ9B3r5g+Jnj6/8Aip4klupXkNhFIY7Czz8kSdmx0MjDksegIA9vpv4238/h34SaqtujTSyxLb/LknDH5jx7Zr55+BXg46/rKy3cbbLcbmDLjJ6n9TXDhIrFYiVStstTpxk/qeGUKK1ei9TlYvhVrf2ddQitWQj51baSBj69a9b1P4+zt8ELqDUg0evG4Ojsc5LAJkuT/ugj36969ouIYPINt5aKoXAAGBXyP8V/BmsW/iy8QWso05p1niIA2MxUAn6/KB+ddWKw9PEwToU7ST6a3Xf5HHhMZUoVHHEzTi1vtZ6afP8AQj+EGnLqPimxNzJHFGZ1VnkOBknoPUk8Ad+K+wvGHijS/h34Zm1zU1maKPbHFBEMyXEh4VFHqf5ZrwDwd8MXi8C3t3cB4pWgcxkDB6ZBHuDgj6V1nxy1CTxH+zdpetTN/pEkdpck/wC2U5/mazzdeyjTpReiWvr1/Q2ymca86la2ras+61t+NzzTUvir458XaxLqy6xd6aEO61srKZlhiA6Lx98+rsCCegxXsXhzxtL8avhB4k0+5iEetWUD29ygGA7bdyuB2zggj1B7YrgfgJoFr4hs57q4RXcKFwR616f4T8L2Hwl0/wAb+JruQJaXO2bB/upHjH1LEj8RWOOw1ClRjyP3tPmmrmuBxdatWmpL3Fe3qnY+cvgFrv8AZ/iGOIEqwYKQRyOxFfXEMaXvzFjuA/Ovib4avI3jfzYl2LPclhnouTmvtbTLaXamCeg7V3TlzYOlN6NXX3P/AIJxqPLjasFs7P57foJfWb3SrbiPf8wJB7gVtJN9lt1SJAAoxtAp0UOSNw59aspAgHOK8upWulF7I9OnSs3JdTMiuGcEFVYehqC5hi2ErGAx7U59YshxtA+lVJtSsyc7SfxraEJXvY4qlWny2ckzAbSr261ISXCt5Y4AB4ArTvvD5ltVWKVgw5znmpH1azjPKSflmmSeIrWIZCk+xrulOvJpxWx5kYYWKkpSvfzNLwBCbXT79ZH3Mt0ysx/2UUc/lUWkfFPwzrviE6BaXbNdncE3ABZCvUDmlspf7O8B6hqDDY0sVzd/TduI/TFfFXhe61W71GW80y8eK+triS6hw2Pn3dPxAxXjwoyxVaUY76s+jnWhhaEXL4VZHZ/HPwjJ4M+KJkSP/Qb7/TLU9ipOJE+qnB+hNdp4b07UrFtJvDA6wTXVuit/DhpVGePrXW+ONKi+O3wWtNc06NW1uxT7VAuORMgxLEf94ZGPpXA/CPxxb33htNFumYTWdzBcQhzyUWVWIPuMEH6V6mW4+pHC1cKlum/ws/8AM83NMFGeJo4h7Jr89P8AL7j0D9rWfyvhksRB2yXSgkdvSuE/ZvtTa2092Dwwwfzr0P8AatsXvPhRczoM/Zp0kOPSvKvgprV9baMwijaRD6CoyOHtPawW7X6oniGr7KFOb2Uj1y78TTajdX9lp1pdT39oMmBY/nKnowBxlT6g/rXkPj3xx4g0mHd4g8O6lBbK3Ek1oVUHt83Susl1C8m8e+HNT2tFJbX8cZIGC0chCMp9uQcewq1+2Y8x8HaHEkpSM35d1B+8QuF/LJNb4nFYjL6qpxS1Sa0uc2BwmFzOj7WfNo2mrln4dfEuz8ZeFb+xa0mtpLW3dBvUAP8AKenriqXxFs7i6/ZR0aOCNnZbK0dgOu0LkmuL+CtrNb6Nf3axbolt3GfQYr3rw/qekaB8FNEvtchSaxh0u3LROgbeSgwoB6k5rjzenycknvJXfqd2TVE/aQW0XZeiOI/Zf8Majpvhu4vNQtHgNwy+QkgwSmPvEdgc8etVf2oZdf1GTRvCunxudNuEe7nCDm4kQ8Kf9lRliB1/AV5Z4m+N/jnxJqDwabqDeHNNiYi2stLOzao6b5AMs3sMAfpXoHw78RN8YNEuvh343nuF1yBPtOl6v0uEK/MDuH8a5ByPvLnuDXFW9rO1Wa02+49GiqUG6VN66v7zmPgP8PF1bVv7RnAaCBs47k57/wA6+powIEATHAxXgnhbxnffDXWbzwn4ts4odWjcSPdwjbHfQnhbhR69mHrz617LZ6vDe2yzW8gdHGQQa9KvJ16cJQXuLT59f67HlULUK041H771+XS39bmlPeNg44qjJdXe47CQDToy0jZzxV+G3R056+9cvu090djbnszzhmnIYCQ5H40kcl0TyxwO5FXZYhGCoGBVZkdgOcCvoYyTPhpQcXuSDVWgXaVRz71Nb3v9pssAiG5uBheM9BVMWoZsHqK6jwjo/wDpKzuowvzdPyrmxc6dKk5dTvy2nWr14wb93r6DPi3eL4f+FWr7DtCWohX8cCvkj4S6RPfXbNGu4kdB+dfRv7VWqfYfhm9qrYa7nVAPX/Oa8Z+CVgwR5wCMkkEVy8OxtXlV/lR7fEtTlwvJ3aR6L8F9bn8FePLrwrfhorDXd1xZ7uAtyo+dR/vDn6iuC+M3hWb4XfE7+1LBDHpWrs13CAPlVz/ro/8A2YfjXRfETS9QNrDqunu/27T5Vu7Vs9JEOQPxGR+NekeOdHtvjl8GrfUtMC/bmgXULE90nUcp+PzKazzSDw2KWIp7S1+fVf13KyPErGYN0Km8dH6dH/XVGqWtPi78JrqyjkV5bq0MLj+7KF4/Pg/jXhH7Pt5Po2pXPh3VIxGrs8WZBjEsZwyH3HB+hFcd4M8feJvDoEmh381rc2/LW7DcsignKMp4JU5HuO44I7G28SaF8QtbfVtOv9O8NeJr0qL/AErU2ZbDUpFGBLDMOYpcccjPOCDznCMfqlVVF/DmtH5f5o660PrlF0n/ABIv8V+jX5nsPiXwxFb3Wk6hB8xXULXcB6GZK5H9srP/AAiuiY/5/P8ACvUPBnhO+j0GzTXQBdRusu1Z/OUbWDL8+BnoO1eX/tlA/wDCKaIw7Xn+Fc+Mr+1qRtK9tL/M1y/DewpNOPLd3tv0OY+Fcdwngu452xyQMDj6Guz+L26D9mLTwhIIs7Mcf7grj/hXNI3guW3UZLRnGPoa7r40Wxh/ZsghcYaOztAR7hRXp5/vT9P0R5PDjvOv6/rI8h+BPhK18TzGe8DOEAzgdhjivYdb8EWnhnxR4b8VaVH5MltfRW9wg/jhlPlnP0LA/n61w/7L+nTzW0s6AiNAM5r6H1LSotQhhhZQ2ZomP/AXDf8AstPMMS4040r6OKuvPcnAYdTrzr21UtH5LSyPNf2pfBK654E/4SWzjxqmgN5yuo5eBuJEPtjB/CsL9n3VW8R+FWIuC0kBCkMfavYfiWYf+EA8QCfHltYyqc+64r5c/ZhvJ7bUJ7aNmETqcjPB5NcWWSm+elF6NX+7U785jFRp1mtYyX46f5P5H1DZEuNuQGFasMLBe/Nc9FMLebPJPetm21MsBxgfSprwluhYatFq0tzlmszna4xilGmK9b8wEp+aLrUfkID9wCupYmVjzXgY37mNHp8Nq3mTyKig5ZmIAArttOt0gtwyDG8A/h2rlte0Cz17SbnTrtXMM8ZRscEe4PYg8g+orivht8R7nwvrLeAfGd03nxtt07UZjhbhCflVie/YH1+X0zx4yU6kVLoj08thToydPZvbzOW/bB1Ei30LTgeHkMpH0/8A1VF8F9Fjh8PJMwOWArF/a0uRceOtDsQ2SsBYj0zmvU/hzoX2TwrZ8Y3puruyqoqeGqS6tpf19xwZ9F1a9KkvN/d/w5ZvdHgvrR4cH5hjpnmoPgMtxoM3iPwjcBhFZXK3toD2hnySB7B1f866T7E6jg4+lW/C+kJb61Pf7AJWtxEzf3huyAfpz+dRjqqnQ5W9ndE5TRlSxKklurP9P68z5g+PnhqL4dfFRb61XZYa1/pkaKOEkJ2yr9Dw1Jqnwpj8UaYNSsF2u65baOG+o711X7Yyh9W8M+o34/Wuz+FWnSN4StGZScqMflXTlNdLB1KdRJxutH5iz2NSOKpToScZNPbyPGvhlN458A+OtDsf7Y1KPSJr6KCa0MrNCyMwUjY2QOvbFeuftg2hm+HlncgcQXik/jXTaj4egku9PnkgTet7bsGI5/1q1P8AtF6G2u/CXW4o03SW6C4Uf7prycwjRjUToKyt66nsZVWr1qL+sfEnb5HlvwOuNLtPDX2jUJY4YlGDJM4Rc+nPevWvido9v49+E2qafoVxb3wMH7lraQSKzJ2BB614b8BdJsfGPha50y+SKaIjlJFB59eatHSfFfwI159W0B2udGkfNxaElkkX3Hr/ALQ+Yf7Q4r0cyoyxHLOm7+6tOu3TueVlOLp4WU6VVWvJ+90vfZ9vK5r/ALM+heIbPT7k3URt7EhSsmciQnsPcYII6g8V9F2lt5agtnI6Z6/WsjwP4o0bxloEOs6MsaRT8yxgANHJ/ErY7+/cYPes74kfErTfAGls8jpNqEikwW27/wAeb0UeteRiMTKrZS6JI97D4OFFylHq2/vOF/aY8cJpfhk+G7SQG9vgDIoPKp2B+p/QVwv7OXgucJJqbIyxD5VY8Zritmq/EnxYZrmV5ZZ5MyP/AHQfbtxwB2HuTX1V4U0i18M6Jb2MRXEajPqTXp4elLCUXUkvelovJf1/Wh4uMrxxtdUIv3I6v16L+u3mTjStnJOfxqwlsqfebFPe6EnAGPxpjZJya53KT3OhQpx+FEh3DvSbmBzVsxe1N8k1jzovlZD55AwUBrh/ib4AsfHelGJ4hHeRAmGYAblPp7g+h4rvDD6Ck8n1q6dRQd0ZVaTqR5b28+q80fC/jbRfFWneLrJvEUt3cvDttYpZcsNij5QG/oefc9a+yPBF1/xTGnZj/wCWKj9Kta14U0zXofLvrSOXHRiORV3TdNi060jtYlwkShVHtW8p0VScYX1d7dvmc6WJniIzq20i1dddVuumxchWKfjyzV61tlgDEDBb+Vcz4qk12HRbp/DtzDb34TKedEHQ+2Ox9DyPY15J4c/aevfD93/ZHxE0aWOVDtF/ZR/e92jz+qE/QVwVITceZL3T2MPVpKXI373b/LuZf7YkJF/4Ym7bmX+dekfCzcPBunkDjZXlH7T/AI+8JeNfC2g33h/W7S/lhvPmiRsSRrj+JDhh+Ir1D4JXS3/gOxdTnau0114OdsPOPmn+Z5+aQf1qjLykvyZ1d0ry3dhGy4DXcZ/I7v6V1Go2EOqWFzY3ChobiNonB7gjFc1danYadqlsb65ht44VkuJJJXCrGqrgsSeAPmrlvEX7SXgbSoX/ALLvTrU44UWwIjz/AL54/LNceId5I9LAq1NvzPGvhtpF98NfiVqnh65JWCC58lieyNzE/wDusDjPqMelfRlxpsGo2rRTxLLG4wQRmvlfxR4s8S+OvHcPie13WV4sP2VEhXhYck7WUj5uv8f4DgGvqrwhcT3Wg2b3cZScxgOCOc4r0k60KEZTVraL8/wPFqxw88XOEJJ8yu15rT8dPuPAPF+r+J/gLrl03hdIjp2todomjLpbyjksqjqcEkDp1zwK4vTrTxL8Q9U8+d7m6uJmDSTy8kn19M+gHA9zzX2Dqmg2WuWr215BFNGwwQwqvoXgnTPD8Wyyto09x1pUq+HjN15q8u3S/f8Ar5F1KWNlSWGpNcv83W3a34b+pw3w++G1v4UtVkkjVrkjJJGcfj613IiJPIrXNiT2AoFgQazrY51Zc0mVh8s9jHlivXz9TMjtSSMoaspbH3q+toRwSaf9mHrXNKvc7oYRroL5dJ5dTYo21zcx2+zRAYqb5NWdtJtp8zE6KK3k0hhq1soKU+cl0EU2gByCM5rlfFXwz0DxZCyX9lGzN/GF5rtdlJs9q0p4idN3iznrYGnVXLUVz5i8UfsmwzSNLpN1sGcqpOMfnkV6n8HfBmoeCvDp0q/bc6OSreor0nZ7Unlgdq2eLvFrlSb6rT/gHOstanGTnJqOybv0t6/ieOfF/wCCz/EK6GoHVL3MUYjSyVgsPBzk8ZJJ9T6Vx3hn9m+eJ1a7kWFRwdvLY+vX9a+lPLB6igRAdqqjjXSXuxV+9tSK+WOs9aklHsnocR4X+F+h+G1XybVHkH8bDJrsY7aJAFAxiptgpdorGtiKlV3m7nThsDSoK1OKQwQqOhpwUDuaUKKXZ71hc61C2yDOOmaXe1G0jvRyKk01FDP3xS7j6UmaXNBSP//Z) center/cover', crystal: 'background:linear-gradient(135deg,rgba(255,255,255,.55) 0 9%,transparent 9% 30%,rgba(255,255,255,.2) 30% 42%,transparent 42%),conic-gradient(from 25deg,#7da2ff,#e7b6ff,#bfe9ff,#7da2ff,#5b6b8a,#e7b6ff,#7da2ff);color:#fff', classic: 'background:#131315;color:#f4f4f2',
  glassred: 'background:#fa2d48', nightshift: 'background:#121212', unnamed: 'background:#0b0b0d', pudding: 'background:radial-gradient(circle at 50% 30%,#5a3727,#2a150d 75%)', soundboard: 'background:radial-gradient(circle at 50% 30%,#2b2420,#0a0908 78%)' };
const THEME_SVG = { glassred: '<svg viewBox="-4 -4 32 32"><path fill="#fff" d="M23.994 6.124a9.23 9.23 0 00-.24-2.19c-.317-1.31-1.062-2.31-2.18-3.043a5.022 5.022 0 00-1.877-.726 10.496 10.496 0 00-1.564-.15c-.04-.003-.083-.01-.124-.013H5.986c-.152.01-.303.017-.455.026-.747.043-1.49.123-2.193.4-1.336.53-2.3 1.452-2.865 2.78-.192.448-.292.925-.363 1.408-.056.392-.088.785-.1 1.18 0 .032-.007.062-.01.093v12.223c.01.14.017.283.027.424.05.815.154 1.624.497 2.373.65 1.42 1.738 2.353 3.234 2.801.42.127.856.187 1.293.228.555.053 1.11.06 1.667.06h11.03a12.5 12.5 0 001.57-.1c.822-.106 1.596-.35 2.295-.81a5.046 5.046 0 001.88-2.207c.186-.42.293-.87.37-1.324.113-.675.138-1.358.137-2.04-.002-3.8 0-7.595-.003-11.393zm-6.423 3.99v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/></svg>', nightshift: '<svg viewBox="-3 -3 30 30"><path fill="#1ed760" d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg>', unnamed: '<svg viewBox="0 0 24 24"><path d="M7.5 5.5v7.2a4.5 4.5 0 009 0V5.5" fill="none" stroke="#b9a4ff" stroke-width="2.6" stroke-linecap="round"/></svg>',
  pudding: '<svg viewBox="0 0 40 40"><rect x="6" y="14" width="28" height="20" rx="7" fill="#f0aa5a" opacity=".6"/><rect x="7.5" y="6" width="25" height="22" rx="7" fill="#fbefc8"/><circle cx="20" cy="17" r="6" fill="none" stroke="#4a2a1b" stroke-width="2.4" stroke-dasharray="26 6"/><circle cx="20" cy="17" r="1.8" fill="#4a2a1b"/></svg>',
  soundboard: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#e8dcc0" stroke="#e0b865" stroke-width="3"/>' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => { const a = (62 + i * 29) * Math.PI / 180; return '<circle cx="' + (50 + 31 * Math.cos(a)).toFixed(1) + '" cy="' + (50 + 31 * Math.sin(a)).toFixed(1) + '" r="6.4" fill="#14100d"/>'; }).join('') + '<circle cx="50" cy="50" r="13" fill="#14100d" stroke="#e0b865" stroke-width="2.5"/></svg>' };
const themeIc = k => '<span class="tic" style="' + (THEME_IC[k] || '') + '">' + (k === 'crystal' || k === 'classic' ? I.mp.replace(/width="44" height="44"/, 'width="22" height="22"') : THEME_SVG[k] || '') + '</span>';
const ownsMovie = () => (st.mine || []).some(t => t.release === MOVIE);
const themeOk = k => k !== 'dk' || ownsMovie();
/* owner: themes are for the desktop app and phones. A computer's browser uses the plain look, light or dark; themes you claim there work in the desktop app and on your phone */
const THEME_DEV = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);
function themePick() { if (!THEME_DEV) return 'classic'; const loc = localStorage.getItem('skin'), pr = (st.prof || {}).skin; for (const k of [loc, pr]) if (k && THEMES.some(t => t[0] === k) && themeOk(k)) return k; /* a deleted style (in this browser or on the profile) falls through to Movie */ return 'dk'; /* owner: Movie is the default theme */ }
function tonePick() { const loc = localStorage.getItem('tone'), pr = (st.prof || {}).tone; const k = loc || pr || 'auto'; return k === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : k; }
function applyTheme() { const r = document.documentElement; r.dataset.skin = themePick(); r.dataset.tone = tonePick(); const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(r).getPropertyValue('--bg').trim() || '#0b0b0c'; }
matchMedia('(prefers-color-scheme: light)').addEventListener && matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);
applyTheme();

/* ---------- profile (shared with the desktop) ---------- */
const FS = 'https://firestore.googleapis.com/v1/projects/' + ${JSON.stringify(cfg.projectId)} + '/databases/(default)/documents';
const ROLES = [['listener', 'Listener'], ['artist', 'Artist'], ['producer', 'Producer'], ['manager', 'Manager']];
async function fsReq(path, opt = {}) { const r = await fetch(FS + path, { ...opt, headers: { Authorization: 'Bearer ' + await auth.currentUser.getIdToken(), 'Content-Type': 'application/json' } }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error((j.error && j.error.message) || 'Error ' + r.status); e.status = r.status; throw e; } return j; }
const profKey = () => 'compass.prof.' + auth.currentUser.uid;
const profCache = () => { try { return JSON.parse(localStorage.getItem(profKey()) || 'null'); } catch (e) { return null; } };
const profKeep = p => { try { localStorage.setItem(profKey(), JSON.stringify(p)); } catch (e) { } };
function report(what, e) { api('/v1/log', { app: 'web', what, detail: String((e && (e.status ? e.status + ' ' : '') + (e.message || e)) || '') }).catch(() => {}); }
async function nameFromList() { const r = await fsReq(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'usernames' }], where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: auth.currentUser.uid } } } } }) });
  const names = (Array.isArray(r) ? r : []).filter(x => x.document && ((x.document.fields || {}).held || {}).stringValue !== '1').map(x => ({ n: x.document.name.split('/').pop(), at: ((x.document.fields || {}).at || {}).stringValue || '' })); const prev = (profCache() || {}).username; if (prev && names.some(x => x.n === prev)) return prev; names.sort((a, b) => a.at.localeCompare(b.at) || a.n.localeCompare(b.n)); return names.length ? names[0].n : null; } // reserved names are never shown as yours
/* one profile: the Compass server's, the same here, on the desktop app and in messages. The old copy (kept by the phone and the
   desktop separately, so usernames, pictures and roles drifted apart) fills in whatever the server profile lacks, once per account. */
async function apiM(method, path, body) { const u = auth.currentUser; const r = await fetch(path, { method, headers: { ...(u ? { Authorization: 'Bearer ' + await u.getIdToken() } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.status = r.status; e.code = j.code || null; e.data = j; throw e; } return j; }
const PROF_SKINS = ['crystal', 'dk', 'nightshift', 'glassred', 'unnamed', 'pudding', 'soundboard', 'classic'];
/* Instagram and TikTok (031) on profiles and Artist profiles */
function socLinksM(o, tag) { if (!o) return ''; const sv = d => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const one = (h, url, d, n) => h ? '<' + tag + ' class="soc-lk">' + sv(d) + '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + n + '">@' + esc(h) + '</a></' + tag + '>' : '';
  return one(o.instagram, 'https://www.instagram.com/' + encodeURIComponent(o.instagram || '') + '/', 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.3 6.7h.01', 'Instagram')
    + one(o.tiktok, 'https://www.tiktok.com/@' + encodeURIComponent(o.tiktok || ''), 'M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.6 2.2 4.4 5 4.6', 'TikTok'); }
const profMap = p => ({ uid: p.uid, username: p.handle || '', roles: (p.roles || []).join(','), avatar: p.avatar || '', banner: p.banner || '', name: p.name || '', bio: p.bio || '', location: p.location || '', website: p.website || '', instagram: p.instagram || '', tiktok: p.tiktok || '', artist: p.artist || '', artist_on: !!p.artist_on, artist_next: p.artist_next || null, verified: !!p.verified, founder: p.founder, private: !!p.private, joined: p.joined || null, counts: p.counts || {}, skin: p.skin || '', tone: p.tone || '' });
async function oldProfile() { try { const j = await fsReq('/users/' + auth.currentUser.uid); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, v.stringValue ?? null])); } catch (e) { return {}; } }
async function loadProfile() { const u = auth.currentUser; st.profErr = null; let p = null;
  for (let i = 0; i < 3; i++) { try { p = (await apiM('GET', '/v1/me/profile')).profile; break; } catch (e) { st.profErr = e; if (i < 2) await new Promise(r => setTimeout(r, 700 * (i + 1))); } }
  if (!p) { report('profile-read', st.profErr); st.prof = profCache() || {}; st.profOk = false; applyTheme(); return st.prof; } st.profErr = null; st.profOk = true;
  const mk = 'compass.profmoved.' + u.uid; let moved = false; try { moved = localStorage.getItem(mk) === '1'; } catch (e) { }
  if (!moved && (!p.handle || !(p.roles || []).length || !p.avatar)) { const o = await oldProfile(), keep = j => { if (j && j.profile) p = j.profile; };
    if (!p.handle && o.username) await apiM('POST', '/v1/me/handle', { handle: o.username }).then(keep).catch(() => {});
    const roles = String(o.roles || '').split(',').filter(x => ROLES.some(r => r[0] === x)); if (!(p.roles || []).length && roles.length) await apiM('PUT', '/v1/me/profile', { roles }).then(keep).catch(() => {});
    if (!p.avatar && /^data:image\\/(jpeg|png|webp);base64,/.test(o.avatar || '')) await apiM('POST', '/v1/me/avatar', { data: o.avatar }).then(j => { p = { ...p, avatar: j.avatar }; }).catch(() => {});
    try { localStorage.setItem(mk, '1'); } catch (e) { } }
  st.prof = profMap(p); profKeep(st.prof); applyTheme(); return st.prof; }
async function saveProfile(p) { const b = {}, clear = [];
  /* fx-profloss: never save before the profile has loaded (empty boxes used to erase it); send only what changed; an emptied field is an explicit clear */
  if (st.profOk === false) { loadProfile().then(() => { if (st.profOk) render(); }).catch(() => {}); throw new Error("Your profile hasn't loaded yet, so nothing was saved. Check your connection and try again."); }
  const was = st.prof || {}, put = (k, v) => { const old = k === 'roles' ? String(was.roles || '') : was[k] || ''; if (String(v == null ? '' : v) === String(old)) return; if (v == null || v === '' || (Array.isArray(v) && !v.length)) clear.push(k); else b[k] = v; };
  if ('roles' in p) { const r = String(p.roles || '').split(',').filter(Boolean), o = String(was.roles || '').split(',').filter(Boolean); if (r.slice().sort().join() !== o.slice().sort().join()) { if (r.length) b.roles = r; else clear.push('roles'); } }
  for (const k of ['name', 'bio', 'location', 'website', 'instagram', 'tiktok', 'artist']) if (k in p) { let v = p[k]; if (k === 'instagram' || k === 'tiktok') { if (String(v || '').replace(/^@/, '') === (was[k] || '')) continue; } put(k, v); }
  if ('skin' in p && PROF_SKINS.includes(p.skin)) b.skin = p.skin; if ('tone' in p) b.tone = p.tone === 'light' || p.tone === 'dark' ? p.tone : null;
  if (clear.length) b.clear = clear;
  if (!Object.keys(b).length) return; const j = await apiM('PUT', '/v1/me/profile', b).catch(e => { report('profile-save', e); throw e; }); const was2 = st.prof; st.prof = profMap(j.profile); profKeep(st.prof); mMeChanged(was2, st.prof); }
async function claimName(raw) { const n = String(raw || '').trim().replace(/^@+/, '').toLowerCase(); if (!/^[a-z0-9_.]{2,20}$/.test(n)) throw new Error('Use 2 to 20 letters, numbers, _ or .'); if (n === st.prof.username) return n;
  const j = await apiM('POST', '/v1/me/handle', { handle: n }); const was = st.prof; st.prof = profMap(j.profile); profKeep(st.prof); mMeChanged(was, st.prof); return st.prof.username; }
/* after you edit your name, @handle, bio or picture: every cached author on screen (feeds, threads, profiles, songs) shows the new values at once, not after a reload */
function mMeChanged(old, nu) {
  const oh = old && old.username, nh = nu && nu.username; if (!oh || !nu) return; const seen = new WeakSet(); let n = 0;
  const walk = (o, d) => { if (!o || typeof o !== 'object' || d > 9 || seen.has(o) || o === nu || o === old) return; seen.add(o);
    if (!Array.isArray(o) && o.handle === oh && ('name' in o || 'avatar' in o || 'bio' in o)) { n++; o.handle = nh; o.name = nu.name || ''; if ('avatar' in o) o.avatar = nu.avatar || null; if ('bio' in o) o.bio = nu.bio || ''; if ('banner' in o) o.banner = nu.banner || null; }
    if (Array.isArray(o)) { for (const x of o) walk(x, d + 1); return; } for (const k in o) { if (typeof o[k] === 'object') walk(o[k], d + 1); } };
  try { walk(MPX, 0); walk(MSB.posts, 0); walk(STM, 0); walk(st.pfo, 0); walk(st.bmC, 0); if (st.uview === oh) st.uview = nh; } catch (e) { }
  try { if (typeof render === 'function' && (n || oh !== nh)) { const y = V.scrollTop; render(); V.scrollTop = y; } } catch (e) { }
}
/* a picture from this phone: square, 400 px; WebP where the browser makes it, else JPEG (Safari) */
async function picSquare(file, size = 400) { const bm = await createImageBitmap(file), k = size / Math.min(bm.width, bm.height), cv = document.createElement('canvas'); cv.width = cv.height = size;
  cv.getContext('2d').drawImage(bm, (size - bm.width * k) / 2, (size - bm.height * k) / 2, bm.width * k, bm.height * k); if (bm.close) bm.close(); let d = cv.toDataURL('image/webp', .86); if (!/^data:image\\/webp/.test(d)) d = cv.toDataURL('image/jpeg', .86); return d; }
/* ---------- picture crop: size and place a picture before it's saved (owner: "allow us to size the profiles") ----------
   picCrop(file, { w, h, round, title }) shows the picture in a frame of the output's shape (a circle guide for a profile picture).
   Drag to move it, the slider, the mouse wheel or a pinch to zoom, Fit to start again. Resolves a w×h canvas, or null on Cancel.
   Written without template literals so the same code runs in the web app (backend/token-server/src/mobile.js). */
function picCrop(file, o) {
  o = o || {}; var W = o.w || 400, H = o.h || 400;
  return new Promise(function (resolve) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
    img.onload = function () {
      var vw = Math.min(innerWidth - 48, o.round ? 380 : W >= H ? 560 : 420), fw = Math.round(Math.min(vw, W >= H ? vw : vw * W / H)), fh = Math.round(fw * H / W);
      if (fh > innerHeight - 260) { fh = Math.max(160, innerHeight - 260); fw = Math.round(fh * W / H); }
      var base = Math.max(fw / img.naturalWidth, fh / img.naturalHeight), z = 1, x = 0, y = 0; /* z: zoom on top of "cover"; x, y: offset of the picture's centre from the frame's, in frame pixels */
      var ov = document.createElement('div'); ov.className = 'pcrop'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', o.title || 'Size your picture');
      ov.innerHTML = '<div class="pcrop-box"><h3>' + (o.title || 'Size your picture') + '</h3><p>Drag to move it. Zoom with the slider or the mouse wheel.</p>'
        + '<div class="pcrop-fr' + (o.round ? ' round' : '') + '" style="width:' + fw + 'px;height:' + fh + 'px"><img alt="" draggable="false"></div>'
        + '<div class="pcrop-z"><span aria-hidden="true">−</span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"><span aria-hidden="true">+</span><button type="button" class="pcrop-fit">Fit</button></div>'
        + '<div class="pcrop-act"><button type="button" class="pcrop-no">Cancel</button><button type="button" class="pcrop-ok">Use picture</button></div></div>';
      document.body.appendChild(ov);
      var fr = ov.querySelector('.pcrop-fr'), im = fr.querySelector('img'), sl = ov.querySelector('input'); im.src = url;
      var clamp = function () { var s = base * z, iw = img.naturalWidth * s, ih = img.naturalHeight * s, mx = Math.max(0, (iw - fw) / 2), my = Math.max(0, (ih - fh) / 2); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); };
      var paint = function () { clamp(); var s = base * z; im.style.width = img.naturalWidth * s + 'px'; im.style.height = img.naturalHeight * s + 'px'; im.style.left = (fw / 2 + x - img.naturalWidth * s / 2) + 'px'; im.style.top = (fh / 2 + y - img.naturalHeight * s / 2) + 'px'; sl.value = z; };
      var zoomTo = function (nz, cx, cy) { nz = Math.max(1, Math.min(4, nz)); if (cx == null) { cx = 0; cy = 0; } x = cx - (cx - x) * nz / z; y = cy - (cy - y) * nz / z; z = nz; paint(); };
      paint();
      var pts = {}, last = null;
      fr.addEventListener('pointerdown', function (e) { fr.setPointerCapture(e.pointerId); pts[e.pointerId] = { x: e.clientX, y: e.clientY }; last = null; e.preventDefault(); });
      fr.addEventListener('pointermove', function (e) { if (!pts[e.pointerId]) return; var ids = Object.keys(pts), p = pts[e.pointerId];
        if (ids.length === 1) { x += e.clientX - p.x; y += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; paint(); return; }
        p.x = e.clientX; p.y = e.clientY; var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y); if (last) zoomTo(z * d / last); last = d; });
      var up = function (e) { delete pts[e.pointerId]; last = null; }; fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
      fr.addEventListener('wheel', function (e) { e.preventDefault(); var r = fr.getBoundingClientRect(); zoomTo(z * Math.pow(1.0015, -e.deltaY), e.clientX - r.left - fw / 2, e.clientY - r.top - fh / 2); }, { passive: false });
      sl.addEventListener('input', function () { zoomTo(+sl.value); });
      ov.querySelector('.pcrop-fit').onclick = function () { z = 1; x = 0; y = 0; paint(); };
      var done = function (ok) { removeEventListener('keydown', key, true); var cv = null;
        if (ok) { cv = document.createElement('canvas'); cv.width = W; cv.height = H; var k = W / fw, s = base * z * k, g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
          g.drawImage(img, W / 2 + x * k - img.naturalWidth * s / 2, H / 2 + y * k - img.naturalHeight * s / 2, img.naturalWidth * s, img.naturalHeight * s); }
        ov.remove(); URL.revokeObjectURL(url); resolve(cv); };
      var key = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(false); } if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); done(true); } };
      addEventListener('keydown', key, true);
      ov.querySelector('.pcrop-no').onclick = function () { done(false); }; ov.querySelector('.pcrop-ok').onclick = function () { done(true); };
      ov.addEventListener('pointerdown', function (e) { if (e.target === ov) done(false); });
      setTimeout(function () { ov.querySelector('.pcrop-ok').focus(); }, 0);
    };
    img.src = url;
  });
}
/* a cropped canvas as WebP (JPEG where the browser can't make WebP), under max bytes */
function picOut(cv, max) { var qs = [0.88, 0.78, 0.66, 0.52, 0.4]; for (var i = 0; i < qs.length; i++) { var d = cv.toDataURL('image/webp', qs[i]); if (d.indexOf('data:image/webp') !== 0) d = cv.toDataURL('image/jpeg', qs[i]); if (d.length * 0.75 < max) return d; } throw new Error('That picture is too big'); }
async function setAvatar(file) { const cv = await picCrop(file, { w: 400, h: 400, round: true, title: 'Size your profile picture' }); if (!cv) return null; const d = picOut(cv, 290 * 1024), j = await apiM('POST', '/v1/me/avatar', { data: d }), was = { ...st.prof }; st.prof.avatar = j.avatar; profKeep(st.prof); mMeChanged(was, st.prof); return j.avatar; }
const avatar = (sz = 34) => { const u = auth.currentUser; if (!u) return '<span class="av" style="width:' + sz + 'px;height:' + sz + 'px">' + I.user + '</span>';
  const pp = st.prof && st.prof.avatar; if (pp) return '<img class="av" src="' + esc(pp) + '" alt="" style="width:' + sz + 'px;height:' + sz + 'px;object-fit:cover">';
  return u.photoURL ? '<img class="av" src="' + esc(u.photoURL) + '" alt="" referrerpolicy="no-referrer" style="width:' + sz + 'px;height:' + sz + 'px">' : '<span class="av" style="width:' + sz + 'px;height:' + sz + 'px">' + esc((u.displayName || u.email || '?')[0].toUpperCase()) + '</span>'; };

/* ---------- cloud library (the desktop syncs it; the phone reads it) ---------- */
async function loadCloud() { const [lib, info] = await Promise.all([api('/v1/cloud/library'), api('/v1/cloud')]); st.cloud = lib.empty ? { cols: [], tracks: [] } : lib; st.cinfo = info; st.clinks = st.clinks || {};
  if (auth.currentUser) await edLoad(lib).catch(e => report('edits-load', e)); /* edits made here that the computer hasn't applied yet */
  await links(st.cloud.cols.flatMap(c => [c.cover && 'art:' + c.cover, c.icon && c.icon.kind === 'cover' && 'art:' + c.icon.id]).filter(Boolean)).catch(() => {}); } /* bh-folders: folder icons too */
const tkey = t => (t.ver && (t.versions || []).some(v => v.id === t.ver)) ? t.ver : t.id;
async function links(keys, fresh) { dcWarmSoon(); st.clinks = st.clinks || {}; st.clinkAt = st.clinkAt || {}; const old = Date.now() - 5 * 3600e3; /* cloud links last 6 hours: older ones are fetched again */ const need = keys.filter(k => k && (fresh || !st.clinks[k] || (st.clinkAt[k] || 0) < old)); if (need.length) { const r = await api('/v1/cloud/links', { keys: need }); Object.assign(st.clinks, r.links); const now = Date.now(); for (const k of Object.keys(r.links || {})) st.clinkAt[k] = now; } return st.clinks; }
/* bh-stream: links for playing. Each song's MP3 streaming copy when there is one, else the original (phones can't play 32-bit WAV) */
async function plinks(keys, fresh) { st.plinks = st.plinks || {}; st.plinkAt = st.plinkAt || {}; const old = Date.now() - 5 * 3600e3, need = keys.filter(k => k && (fresh || !st.plinks[k] || (st.plinkAt[k] || 0) < old));
  if (need.length) { const r = await api('/v1/cloud/links', { keys: need, play: true }); Object.assign(st.plinks, r.links); const now = Date.now(); for (const k of Object.keys(r.links || {})) st.plinkAt[k] = now; } return st.plinks; }
const colArt = c => { const k = c && c.cover ? 'art:' + c.cover : null; return k && (st.clinks || {})[k] ? "background-image:url('" + st.clinks[k] + "')" : c ? 'background:linear-gradient(135deg,hsl(' + ((c.h1 || 200) % 360) + ' 45% 35%),hsl(' + ((c.h2 || 260) % 360) + ' 45% 22%))' : ''; };
const colOf = id => (st.cloud && st.cloud.cols || []).find(c => c.id === id);
const colTracks = c => { const T = (c.tracks || []).map(id => st.cloud.tracks.find(t => t.id === id)).filter(Boolean), D = Array.isArray(c.discs) ? c.discs : []; if (D.length < 2) return T;
  const of = c.discOf || {}, disc = id => Math.max(0, D.findIndex(x => x.id === of[id])); return T.map((t, i) => [disc(t.id), i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]); }; /* songs in disc order (Disc 1, then Bonus, then Demos), the order the page shows and Play plays */
const verified = c => !!(c.srvTok || c.verified);
function discGroups(c, T) { const D = Array.isArray(c.discs) ? c.discs : []; if (D.length < 2) return [{ name: '', list: T }]; const of = c.discOf || {}, first = D[0].id;
  return D.map((d, i) => ({ id: d.id, solo: !!d.solo, name: d.name || 'Disc ' + (i + 1), list: T.filter(t => (D.some(x => x.id === of[t.id]) ? of[t.id] : first) === d.id) })).filter(g => g.list.length); }
function fileDiscs(files) { const m = new Map(); for (const f of files) { const k = (/^(dis[ck]\s*\d+|cd\s*\d+)[\\/]/i.exec(f) || [])[1] || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(f); } return m.size < 2 ? [{ name: '', list: files }] : [...m].map(([k, list]) => ({ name: k.replace(/^dis[ck]\s*/i, 'Disc ').replace(/^cd\s*/i, 'Disc '), list })); }

/* everything in your Library, as cards: digital albums (owned copies), local albums, projects and folders */
function items() { const out = [], cols = (st.cloud && st.cloud.cols) || [], inFolder = new Set(cols.filter(c => c.type === 'folder').flatMap(f => f.kids || []));
  for (const t of st.mine || []) out.push({ kind: 'dig', id: t.release, title: t.title, sub: t.artist, art: "background-image:url('" + coverUrl(t.release) + "')", seal: 1, sealed: sealedT(t), when: t.minted || 0, grp: 'albums' });
  for (const c of cols) { if (c.archived || c.cdOnly || c.example || (c.mine && verified(c)) || (inFolder.has(c.id) && !st.folder)) continue; if (st.folder && !(colOf(st.folder).kids || []).includes(c.id)) continue;
    if (c.type === 'folder') { const ks = (c.kids || []).map(colOf).filter(Boolean); out.push({ kind: 'folder', id: c.id, title: c.name, sub: 'Folder · ' + ks.length + (ks.length === 1 ? (c.mine ? ' album' : ' project') : (c.mine ? ' albums' : ' projects')), kids: ks, pin: c.pinned, when: c.created || 0, grp: 'projects' }); continue; }
    const n = (c.tracks || []).length; out.push({ kind: 'col', id: c.id, title: c.name, sub: (c.artists && c.artists[0]) || (c.mine ? 'Album' : n + (n === 1 ? ' song' : ' songs')), art: colArt(c), pin: c.pinned, when: c.created || 0, grp: c.mine ? 'albums' : 'projects', off: c.inCloud === false }); }
  if (st.folder) return out.filter(x => x.kind !== 'dig');
  return out; }
const sorted = L => { const by = st.sort; return [...L].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (by === 'name' ? a.title.localeCompare(b.title) : by === 'artist' ? (a.sub || '').localeCompare(b.sub || '') : (b.when || 0) - (a.when || 0))); };
/* covers (as in the desktop app): what is shown is a display copy (webp, or jpeg where the browser can't make webp) at the size it is shown, made once in this browser
   from the full file and kept (Cache API), and decoded ahead in memory (newest DC.max). The full file is only fetched to make the copy, or to download it. */
const DC = { mem: new Map(), q: new Map(), max: 90, run: 0, wait: [] };
const dcPx = el => { const w = (el.offsetWidth || 160) * Math.min(3, devicePixelRatio || 1); return w <= 256 ? 256 : w <= 512 ? 512 : 1024; };
const dcId = u => { const L = st.clinks || {}; for (const k in L) if (L[k] === u) return 'k:' + k; return u; }; /* cloud links change, the cover id they point at does not */
function dcUrlOf(el) { const s = el.style.backgroundImage || '', i = s.indexOf('url('); if (i < 0) return ''; let u = s.slice(i + 4, s.indexOf(')', i)).trim(); if (u[0] === '"' || u[0] === "'") u = u.slice(1, -1); return u; }
const dcSlot = () => new Promise(r => { if (DC.run < 2) { DC.run++; r(); } else DC.wait.push(r); }); /* two copies made at once at most: phones have little memory */
const dcFree = () => { const n = DC.wait.shift(); if (n) n(); else DC.run--; };
async function dcMake(id, u, px) {
  const ck = location.origin + '/__dc/' + px + '/' + encodeURIComponent(id); let c = null, r = null, b = null;
  try { c = await caches.open('dc1'); r = await c.match(ck); if (r && !id.startsWith('k:') && Date.now() - (+r.headers.get('x-made') || 0) > 6 * 3600e3) r = null; if (r) b = await r.blob(); } catch (e) { }
  if (!b) { await dcSlot();
    try { const hd = u.indexOf('/v1/store/') > 0 && auth.currentUser ? { headers: { Authorization: 'Bearer ' + await auth.currentUser.getIdToken() } } : undefined, rs = await fetch(u, hd); if (!rs.ok) throw new Error('cover ' + rs.status); const full = await rs.blob(), bm = await createImageBitmap(full), k = Math.min(1, px / Math.min(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bm, 0, 0, w, h); bm.close && bm.close();
      b = await new Promise(res => cv.toBlob(res, 'image/webp', .9)); if (!b || b.type !== 'image/webp') b = await new Promise(res => cv.toBlob(res, 'image/jpeg', .9)); cv.width = cv.height = 0;
    } finally { dcFree(); }
    if (!b) throw new Error('no copy'); if (c) c.put(ck, new Response(b, { headers: { 'content-type': b.type, 'x-made': String(Date.now()) } })).catch(() => {}); }
  const url = URL.createObjectURL(b), im = new Image(); im.src = url; try { await im.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; } return { url, im };
}
function dcGet(id, u, px) { const k = px + '|' + id, e = DC.mem.get(k); if (e) { DC.mem.delete(k); DC.mem.set(k, e); return Promise.resolve(e); }
  if (!DC.q.has(k)) DC.q.set(k, dcMake(id, u, px).then(e => { DC.q.delete(k); DC.mem.set(k, e); dcTrim(); return e; }, er => { DC.q.delete(k); throw er; })); return DC.q.get(k); }
function dcTrim() { if (DC.mem.size <= DC.max) return; const used = new Set([...document.querySelectorAll('[data-dck]')].map(e => e.dataset.dck));
  for (const [k, e] of [...DC.mem]) { if (DC.mem.size <= DC.max) break; if (used.has(k)) continue; DC.mem.delete(k); URL.revokeObjectURL(e.url); e.im.src = ''; } }
const dcWarmSoon = () => { clearTimeout(dcWarm.t); dcWarm.t = setTimeout(dcWarm, 400); };
function dcWarm() { const L = st.clinks || {}, us = Object.keys(L).filter(k => k.indexOf('art:') === 0).map(k => L[k]); (st.mine || []).forEach(t => us.push(location.origin + coverUrl(t.release))); (st.store || []).forEach(r => { if (r.cover) us.push(location.origin + r.cover); });
  let i = 0; const next = () => { if (i >= us.length) return; const u = us[i++], id = dcId(u); Promise.all([256, 512].map(px => dcGet(id, u, px).catch(() => {}))).then(() => (window.requestIdleCallback || setTimeout)(next)); }; next(); next(); } /* every cover is made and decoded ahead, so pages open with their pictures already there */
function dcEl(el) {
  let u = dcUrlOf(el); if (u && u[0] === '/' && u[1] !== '/') u = location.origin + u; /* Store covers are same-site paths; unlisted ones need the owner's sign-in */ if (!/^https?:/.test(u) || el.dataset.dcno === u) return; /* already a copy, or the copy failed: the original stays */
  const id = dcId(u), px = dcPx(el), k = px + '|' + id, e = DC.mem.get(k); el.dataset.dck = k;
  if (e) { DC.mem.delete(k); DC.mem.set(k, e); el.style.backgroundImage = 'url("' + e.url + '")'; return; } /* decoded already: shows in this frame */
  /* no copy yet: the original stays on screen (never a blank); the copy replaces it once ready */
  dcGet(id, u, px).then(x => { if (el.dataset.dck !== k || !el.isConnected) return; el.style.backgroundImage = 'url("' + x.url + '")'; })
    .catch(() => { if (el.dataset.dck !== k) return; el.dataset.dcno = u; });
}
const dcScan = n => { if (!(n instanceof Element)) return; if (n.style && n.style.backgroundImage) dcEl(n); n.querySelectorAll('[style*="background-image"]').forEach(dcEl); };
/* runs before the browser draws what was just put on the page, so originals are swapped out before they load */
new MutationObserver(ms => { for (const m of ms) { if (m.type === 'attributes') dcScan(m.target); else m.addedNodes.forEach(dcScan); } }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
function artHTML(x, cls) { if (x.kind === 'folder') return fArt(colOf(x.id), cls); /* bh-folders: its icon, or its projects' covers */ if (x.sealed) return '<span class="' + cls + ' sealed" style="' + x.art + '"><i class="sealwrap"></i><i class="sealtag">New · Sealed</i></span>'; /* sealed: wrapped, with its badge */ return '<span class="' + cls + '" style="' + x.art + '">' + (x.off ? '<i class="dlb" title="On your computer, not uploaded to the cloud">' + I.dl + '</i>' : '') + '</span>'; }
function cardHTML(x) { const sub = (x.pin ? I.pin : '') + '<span>' + esc(x.sub || '') + '</span>' + (x.sealed && st.layout === 'list' ? '<span class="sealtxt">· New · Sealed</span>' : ''), key = 'data-k="' + x.kind + ':' + esc(x.id) + '"';
  const dk = (x.kind === 'col' || x.kind === 'folder') && fDragOk(colOf(x.id)) ? ' draggable="true" data-fdrag="' + esc(x.id) + '" data-fdrop="' + esc(x.id) + '"' : ''; /* bh-folders: drag onto another to make a folder */
  if (st.layout === 'list') return '<div class="row"' + dk + '><button ' + key + ' data-open="1" style="display:contents">' + artHTML(x, 'art') + '<span style="min-width:0;text-align:left"><b>' + esc(x.title) + (x.seal ? ' ' + I.seal : '') + '</b><small>' + sub + '</small></span></button><button class="more" ' + key + ' data-more="1" aria-label="More">' + I.more + '</button></div>';
  return '<div class="card"' + dk + '><div class="aw"><button ' + key + ' data-open="1" style="display:block;width:100%">' + artHTML(x, 'art') + '</button>' + (!x.sealed && (x.kind !== 'folder' || fSongs(colOf(x.id))) ? '<button class="pbtn" ' + key + ' data-playk="1" aria-label="Play ' + esc(x.title) + '">' + I.play + '</button>' : '') + '</div><div class="meta"><button ' + key + ' data-open="1" style="text-align:left;min-width:0"><b>' + esc(x.title) + (x.seal ? ' ' + I.seal : '') + '</b><small>' + sub + '</small></button><button class="more" ' + key + ' data-more="1" aria-label="More">' + I.more + '</button></div></div>'; }
const findItem = k => { const [kind, ...r] = k.split(':'), id = r.join(':'); return items().find(x => x.kind === kind && x.id === id) || (st.store || []).map(s => ({ kind: 'store', id: s.id, title: s.title, sub: s.artist })).find(x => kind === 'store' && x.id === id); };

/* ---------- screens ---------- */
const header = (title, extra = '') => '<div class="top"><span class="logo">' + I.mp + '</span><h1>' + esc(title) + '</h1>' + extra + wmHeadBtn() /* bh-web-messages */ + '<button class="ib" data-go="search" aria-label="Search">' + I.search + '</button>' + (st.acct ? '<button class="ib" data-settings="1" aria-label="Settings">' + I.gear + '</button>' : '<button class="ib me-btn" data-go="account" aria-label="Your profile">' + avatar(32) + '</button>') + '</div>'; /* like Twitter: your picture top right opens your profile; on your profile it's Settings */
let cdHeld = false, cdHoldT = 0;
document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('nav [data-go="cd"]'); if (!b) return; cdHeld = false; clearTimeout(cdHoldT); cdHoldT = setTimeout(() => { cdHeld = true; if (navigator.vibrate) navigator.vibrate(12); openDiscs(); }, 450); }, true);
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => document.addEventListener(t, () => clearTimeout(cdHoldT), true));
const cdShown = () => { const c = document.getElementById('cd'); return !!c && !c.hidden; };
const navAt = () => cdShown() ? 'cd' : st.acct || st.cset ? 'account' : st.tab; /* exactly one sidebar item is lit: the CD Player while it is open (All discs or a disc), else the page */
function cdHide() { cdArtOff(); const c = $('#cd'); if (!c || c.hidden) return; c.hidden = true; c.innerHTML = ''; c.classList.remove('grid-on'); c.onclick = null; cdD = null; }
/* Get desktop app (owner): Windows installer or the Mac .dmg, through /download/<platform> (the server finds the newest build) */
function getAppSheet() { const ua = navigator.userAgent || '', mac = /Mac/.test(ua) && !/iPhone|iPad/.test(ua), win = /Win/.test(ua), go = k => { location.href = '/download/' + k; };
  sheet('Get Compass Music Player', [{ label: 'Windows' + (win ? ' (this computer)' : ''), icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>', run: () => go('windows') }, { label: 'Mac with Apple silicon (M1 or later)' + (mac ? ' (likely this Mac)' : ''), icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>', run: () => go('mac-arm') }, { label: 'Mac with Intel', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>', run: () => go('mac-intel') }, { label: 'The Mac version is a test build: the first time, right-click the app and choose Open.', disabled: true }]); }
(function () { const b = document.getElementById('getapp'); if (!b) return; b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg><span>Get desktop app</span>'; b.onclick = getAppSheet; b.hidden = false; })();
function renderNav() { const t = [['search', I.search.replace('20', '22').replace('20', '22'), 'Search'], ['library', I.lib, 'Library'], ['stream', SI.stream, '<i class="nl-w">The Stream</i><i class="nl-n">Stream</i>'], ['cd', I.mp, ''], ['store', I.store, 'Store'], ['messages', I.chat || '', 'Messages'] /* bh-web-messages */, ['account', I.user, 'You'], ...(document.documentElement.classList.contains('is-phone') ? [] : [['settings', I.gear, 'Settings']])]; /* computer screens: Settings in the sidebar (owner) */
  $('#nav').innerHTML = t.map(([k, ic, l]) => '<button data-go="' + k + '" class="' + (k === 'cd' ? 'mid' : '') + (k === navAt() ? ' on' : '') + '" aria-label="' + (k === 'stream' ? 'The Stream' : (l || 'CD Player')) + '">' + ic + '<span>' + (l || 'CD Player') + '</span></button>').join(''); wmBadge(); /* bh-web-messages */ }
/* computer screens: hide or show the sidebar (remembered), like the desktop app's arrow */
(function sideToggle() { const b = document.getElementById('sidex'); if (!b) return; if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) { document.documentElement.classList.add('is-phone'); document.documentElement.classList.remove('side-off'); b.hidden = true; return; } /* phones never get the wide sidebar toggle */ const paint = () => { const off = document.documentElement.classList.contains('side-off'); b.innerHTML = off ? I.chevR : I.chevL; b.setAttribute('aria-label', off ? 'Show sidebar' : 'Hide sidebar'); b.title = off ? 'Show sidebar' : 'Hide sidebar'; };
  let off = false; try { off = localStorage.getItem('sideOff') === '1'; } catch (e) {} document.documentElement.classList.toggle('side-off', off); paint();
  b.onclick = () => { const now = !document.documentElement.classList.contains('side-off'); document.documentElement.classList.toggle('side-off', now); try { localStorage.setItem('sideOff', now ? '1' : '0'); } catch (e) {} paint(); dispatchEvent(new Event('resize')); }; })();
function render() { wmPage(false); /* bh-web-messages: leaves the Messages page's layout unless it is shown below */ renderNav(); mini();
  if (st.cset && auth.currentUser) return renderCloudSet();
  if (st.bmk) return renderBookmarks(); /* bh-social-x: #/bookmarks */
  if (st.artist) return renderArtist(); /* bh-artist-web: #/artist/<handle> */
  if (st.uview) return renderUser(); /* #/u/<handle> */
  if (st.openRouted && st.open) return renderAlbum(); /* #/album/<id>, from an Artist profile or a profile */
  if (st.acct) return renderAccount();
  if (st.proj) return renderProject(st.proj);
  if (st.open) return renderAlbum();
  if (st.tab === 'stream') return stmRender(); /* The Stream: Feed, Stream, Communities (Messages is its own tab) */
  if (st.tab === 'messages') return wmRender(); /* bh-web-messages */
  if (st.tab === 'store') return renderStore();
  if (st.tab === 'search') return renderSearch();
  if (!auth.currentUser) { V.innerHTML = header('Music Player') + '<div class="signin"><h1>Compass Music Player</h1><p>Your albums and projects, anywhere.</p><button class="btn" id="si">Sign in with Google</button></div>'; $('#si').onclick = signIn; return; }
  if (!st.mine || !st.cloud) { V.innerHTML = header('Music Player') + '<div class="empty">Loading…</div>'; Promise.all([st.mine ? 0 : loadMine(), st.cloud ? 0 : loadCloud().catch(e => { report('cloud-read', e); st.cloud = { cols: [], tracks: [] }; })]).then(render).catch(e => { V.innerHTML = header('Music Player') + '<div class="empty">' + esc(e.message) + '</div>'; }); return; }
  if (st.lsub === 'undes') { renderUndes(); return udWire(); } if (st.lsub === 'songs') return renderSongsAll(); if (st.lsub === 'phone') return renderPhoneSongs(); /* bh-sendphone */ /* bh-instrumentals: the row under Projects | Albums */
  renderLibrary(); }
function renderLibrary() {
  if (st.folder && !colOf(st.folder)) st.folder = null; /* disbanded or deleted meanwhile */
  const f = st.folder && colOf(st.folder), all = items(), chips = [['albums', 'Albums'], ['projects', 'Projects']]; /* owner: Albums first on web and phone */
  let L = f ? all : all.filter(x => x.grp === (st.chip === 'albums' ? 'albums' : 'projects'));
  L = f ? sorted(L) : st.chip === 'albums' ? [...sorted(L.filter(x => x.kind === 'dig')), ...sorted(L.filter(x => x.kind !== 'dig'))] : sorted(L); /* albums: digital albums first, then local ones */ const sortName = { recent: 'Recents', name: 'Name', artist: 'Artist' }[st.sort];
  V.innerHTML = (f ? '<button class="back" data-up="1">' + I.chevL + ' ' + esc(f.parent && colOf(f.parent) ? colOf(f.parent).name : 'Library') + '</button>' + fHero(f) : header('Music Player', edNewBtn())) /* bh-folders: icon, name, Play, Shuffle, Share */
    + (f ? '' : '<div class="chips">' + chips.map(([k, l]) => '<button class="chip' + (st.chip === k ? ' on' : '') + '" data-chip="' + k + '">' + l + '</button>').join('') + '</div>' + lsubRow())
    + '<div class="sortrow"><button data-sort="1">' + I.sort + ' ' + sortName + '</button><button data-layout="1" aria-label="Show as ' + (st.layout === 'grid' ? 'a list' : 'a grid') + '">' + (st.layout === 'grid' ? I.list : I.grid) + '</button></div>'
    + (L.length || f ? (!f && st.chip === 'albums' ? albSections(L) : '<div class="' + (st.layout === 'grid' ? 'grid' : 'list') + '">' + L.map(cardHTML).join('') + '</div>') : '<div class="empty"><p><b>Nothing here</b></p><p>Albums from the Store and projects in your cloud library appear here.</p><button class="btn" data-cset="1">Turn on cloud library</button></div>')
    + (st.cinfo && st.cinfo.limit && !f ? '<p class="faint" style="text-align:center;font-size:12.5px;margin-top:22px">Cloud: ' + (st.cinfo.bytes / 1024 ** 3).toFixed(2) + ' GB of ' + (st.cinfo.limit / 1024 ** 3).toFixed(0) + ' GB</p>' : ''); }
/* Albums tab: digital albums and local albums in their own sections, like the desktop Library; each folds away */
function albSections(L) { const box = st.layout === 'grid' ? 'grid' : 'list', D = L.filter(x => x.kind === 'dig'), O = L.filter(x => x.kind !== 'dig');
  const sec = (k, title, mark, A) => { if (!A.length) return ''; const shut = localStorage.getItem('albsec.' + k) === '0'; return '<section class="albsec"><button class="albsec-h" data-albsec="' + k + '" aria-expanded="' + !shut + '"><b>' + title + '</b>' + mark + '<span class="n">' + A.length + '</span><span class="chev">' + I.chevL + '</span></button>' + (shut ? '' : '<div class="' + box + '">' + A.map(cardHTML).join('') + '</div>') + '</section>'; };
  return sec('dig', 'Digital albums', '<span class="seal">' + I.seal + '</span>', D) + sec('local', 'Local albums', '', O); }
/* People and posts (GET /v1/search): asked a moment after you stop typing; Library and Store are searched here as before */
function srvSearch(q) { const S0 = st.sr; if (!q.trim()) { clearTimeout(srvSearch.t); st.sr = null; return; } if (S0 && S0.q === q) return; clearTimeout(srvSearch.t); /* the same search again (a re-render) leaves the one on its way alone */
  st.sr = { q, busy: true, users: (S0 && S0.users) || [], posts: (S0 && S0.posts) || [], err: null };
  srvSearch.t = setTimeout(async () => { const R = st.sr; if (!R || R.q !== q) return;
    try { const j = await api('/v1/search?type=all&q=' + encodeURIComponent(q)); if (st.sr !== R) return; R.users = j.users || []; R.posts = j.posts || []; R.more = !!j.moreUsers; R.next = j.next || null; R.err = null; }
    catch (e) { if (st.sr !== R) return; R.users = []; R.posts = []; R.err = e.status === 503 ? 'Search isn’t available yet' : e.message; }
    R.busy = false; if (st.tab === 'search' && !st.acct && !st.uview) srPaint(); }, 250); }
function pplRow(x) { return '<div class="ppl"><button class="ppl-m" data-uh="' + esc(x.handle) + '">' + avHTML(x.avatar, x.name || x.handle) + '<span><b>' + esc(x.name || x.handle) + whoB(x, 15) + '</b><small>@' + esc(x.handle) + (x.artist ? ' · ' + esc(x.artist) : '') + '</small></span></button>'
  + (x.me ? '<span class="pf-fy">You</span>' : x.friend ? '<span class="pf-fy fr">Friends</span>' : x.followsYou ? '<span class="pf-fy">Follows you</span>' : '')
  + (x.me || !auth.currentUser ? '' : '<button class="btn sm ppl-fol' + (x.following ? ' on' : '') + '" data-ufol="' + esc(x.handle) + '">' + (x.following === 'ok' ? 'Following' : x.following === 'pending' ? 'Requested' : x.followsYou ? 'Follow back' : 'Follow') + '</button>') + '</div>'; }
function pplWire(root, list, repaint) { root.querySelectorAll('[data-uh]').forEach(b => b.onclick = () => rGo('#/u/' + encodeURIComponent(b.dataset.uh)));
  root.querySelectorAll('[data-ufol]').forEach(b => b.onclick = () => { const x = list.find(y => y.handle === b.dataset.ufol); if (x) pplFollow(x, repaint); }); }
async function pplFollow(x, repaint) { if (!auth.currentUser) return signIn();
  const go = async del => { try { const j = del ? await apiM('DELETE', '/v1/follow/' + encodeURIComponent(x.handle)) : await apiM('POST', '/v1/follow/' + encodeURIComponent(x.handle)); x.following = j.following || null; x.friend = x.following === 'ok' && !!x.followsYou;
      if (!del) toast(j.friend ? 'You and @' + x.handle + ' are friends now' : j.following === 'pending' ? 'Follow request sent' : 'Following @' + x.handle); if (st.pubC) { delete st.pubC[x.handle]; if (st.prof && st.prof.username) delete st.pubC[st.prof.username]; } } catch (e) { toast(e.message); } repaint(); };
  if (x.following) return sheet((x.following === 'pending' ? 'Cancel your follow request to @' : 'Unfollow @') + x.handle + '?', [{ label: x.following === 'pending' ? 'Cancel request' : 'Unfollow', danger: true, icon: AI.following, run: () => go(true) }]);
  go(false); }
function srPaint() { const el = $('#srv-res'); if (!el) return; const R = st.sr, t = st.sqt || 'all'; if (!R) { el.innerHTML = ''; return; }
  const us = R.users || [], ps = R.posts || [];
  el.innerHTML = (t !== 'posts' && us.length ? '<p class="sec-h">People</p><div class="ppls">' + us.map(pplRow).join('') + '</div>' : '')
    + (t !== 'people' && ps.length ? '<p class="sec-h">Posts</p><div class="sr-posts">' + ps.map(x => '<div class="sr-post" role="link" tabindex="0" data-uh2="' + esc(x.author.handle) + '">' + postHTML(x, x.author) + '</div>').join('') + '</div>' : '')
    + (R.err ? '<div class="empty">' + esc(R.err) + '</div>' : R.busy && !us.length && !ps.length ? '<div class="empty faint">Searching…</div>' : (t === 'people' && !us.length) || (t === 'posts' && !ps.length) ? '<div class="empty">' + (t === 'posts' && R.q.trim().length < 2 ? 'Type at least two letters to search posts.' : 'No ' + (t === 'people' ? 'people' : 'posts') + ' for “' + esc(R.q) + '”.') + '</div>' : '');
  pplWire(el, us, srPaint); el.querySelectorAll('[data-uh2]').forEach(b => b.onclick = e => { if (e.target.closest('.msb, button.msb-p, input')) return; rGo('#/u/' + encodeURIComponent(b.dataset.uh2)); }); }
function renderSearch() { const q = st.q.trim().toLowerCase(), L = q ? items().filter(x => (x.title + ' ' + (x.sub || '')).toLowerCase().includes(q)) : [], S = q && st.store ? st.store.filter(r => (r.title + ' ' + r.artist).toLowerCase().includes(q)) : [];
  if (!st.store) loadStore().then(() => st.tab === 'search' && render()).catch(() => {}); if (auth.currentUser && (!st.mine || !st.cloud)) { Promise.all([st.mine ? 0 : loadMine(), st.cloud ? 0 : loadCloud().catch(() => { st.cloud = { cols: [], tracks: [] }; })]).then(() => st.tab === 'search' && render()); }
  const t = st.sqt || 'all'; srvSearch(st.q);
  V.innerHTML = header('Search') + '<label class="search">' + I.search + '<input id="sq" type="search" placeholder="People, posts, albums, projects" value="' + esc(st.q) + '" autocomplete="off" aria-label="Search people, posts, albums and projects"></label>'
    + '<div class="pf-tabs sr-seg" role="tablist">' + [['all', 'All'], ['people', 'People'], ['posts', 'Posts']].map(([k, l]) => '<button role="tab" data-sqt="' + k + '" aria-selected="' + (t === k) + '" class="' + (t === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    + '<div id="srv-res"></div>'
    + (q && t === 'all' ? (L.length ? '<p class="sec-h">Your Library</p><div class="list">' + L.map(x => cardHTML({ ...x })).join('') + '</div>' : '') + (S.length ? '<p class="sec-h">Store</p><div class="list">' + S.map(r => '<div class="row"><button data-store="' + esc(r.id) + '" style="display:contents"><span class="art" style="background-image:url(\\'' + coverUrl(r.id) + '\\')"></span><span style="min-width:0;text-align:left"><b>' + esc(r.title) + '</b><small>' + esc(r.artist) + '</small></span></button><span></span></div>').join('') + '</div>' : '') + (!L.length && !S.length && !(st.sr && ((st.sr.users || []).length || (st.sr.posts || []).length || st.sr.busy)) ? '<div class="empty">No matches.</div>' : '') : q ? '' : '<div class="empty faint">Find people by @username, name or artist name, posts by their words or a song’s title, and albums in your Library and the Store.</div>');
  srPaint(); V.querySelectorAll('[data-sqt]').forEach(b => b.onclick = () => { st.sqt = b.dataset.sqt; render(); });
  const inp = $('#sq'); inp.oninput = () => { st.q = inp.value; const p = inp.selectionStart; render(); const n = $('#sq'); n.focus(); try { n.setSelectionRange(p, p); } catch (e) { } }; if (!q) inp.focus(); }
const lay = st.layout;
function renderStore() {
  if (!st.store) { V.innerHTML = header('Store') + '<div class="empty">Loading…</div>'; loadStore().then(render).catch(e => { V.innerHTML = header('Store') + '<div class="empty">' + esc(e.message) + '</div>'; }); return; }
  const byArtist = {}; for (const r of st.store) (byArtist[r.artist] = byArtist[r.artist] || []).push(r);
  V.innerHTML = header('Store') + (st.store.length ? Object.entries(byArtist).map(([a, rs]) => '<p class="sec-h">' + ((u => u ? '<button class="art-link" data-artist="' + esc(u) + '">' + esc(a) + I.chevR + '</button>' : esc(a))((rs.find(r => r.artist_user) || {}).artist_user)) + '</p><div class="grid">' + rs.map(r => '<div class="card"><button data-store="' + esc(r.id) + '" style="display:block;width:100%"><span class="art" style="background-image:url(\\'' + coverUrl(r.id) + '\\')"></span></button><div class="meta"><button data-store="' + esc(r.id) + '" style="text-align:left;min-width:0"><b>' + esc(r.title) + ((st.mine || []).some(t => t.release === r.id) ? ' ' + I.seal : '') + '</b><small>' + (r.free ? 'Free' : '$' + (r.price / 100).toFixed(2)) + '</small></button></div></div>').join('') + '</div>').join('') : '<div class="empty">The Store is empty.</div>'); }
function renderAlbum() {
  const id = st.open, own = (st.mine || []).find(t => t.release === id), rel = (st.store || []).find(r => r.id === id);
  if (!own && !rel && !st.store) { loadStore().then(render); V.innerHTML = '<div class="empty">Loading…</div>'; return; }
  const title = own ? own.title : rel ? rel.title : '', artist = own ? own.artist : rel ? rel.artist : '', songs = own ? own.files.filter(n => !isImg(n)) : rel ? (rel.songs || []) : [];
  if (own && !st.store && !st.storeAsk) { st.storeAsk = true; loadStore().then(() => { if (st.open === id) render(); }).catch(() => { }); } /* the artist link needs the Store's listing */
  const backKey = '<button class="back" data-back="1">' + I.chevL + ' ' + (st.openRouted && st.albFrom ? esc(st.albFrom) : st.tab === 'store' ? 'Store' : st.tab === 'search' ? 'Search' : 'Library') + '</button>';
  if (sealedT(own)) { /* sealed: the wrapped cover and one key, Open album; songs, Play and Download come after it is opened */
    V.innerHTML = backKey + '<div class="alb"><span class="art sealed" style="background-image:url(\\'' + coverUrl(id) + '\\')"><i class="sealwrap"></i></span><h2>' + esc(title) + '</h2><p>' + (rel && rel.artist_user ? '<button class="art-link" data-artist="' + esc(rel.artist_user) + '">' + esc(artist) + '</button>' : esc(artist)) + '</p>'
      + '<p class="sealhead"><span class="sealtxt">New · Sealed</span>' + (own.no ? ' · #' + own.no + (own.size ? ' of ' + own.size : '') : '') + '</p>'
      + '<div class="acts"><button class="openkey" id="unseal">' + I.unseal + '<span>Open album</span></button></div>'
      + '<p class="sealnote">' + (songs.length ? songs.length + (songs.length === 1 ? ' song' : ' songs') + ' inside. ' : '') + 'Open it once to play and download it on all your devices.</p></div>';
    $('#unseal').onclick = () => unsealAlbum(id); return; }
  V.innerHTML = backKey + '<div class="alb"><span class="art" style="background-image:url(\\'' + coverUrl(id) + '\\')"></span><h2>' + esc(title) + '</h2><p>' + (rel && rel.artist_user ? '<button class="art-link" data-artist="' + esc(rel.artist_user) + '">' + esc(artist) + '</button>' : esc(artist)) + '</p>'
    + (own ? '<p style="color:var(--ok)">' + I.seal + ' Verified Digital Album' + (own.no ? ' #' + own.no + (own.size ? ' of ' + own.size : '') : '') + '</p>' : '')
    + '<div class="acts">' + (own ? '<button class="rkey" id="dla" aria-label="Download" title="Download">' + I.dl + '</button><button class="rplay" id="pl" aria-label="Play" title="Play">' + I.play.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + '</button><button class="rkey cdk" id="cdv" aria-label="CD Player" title="CD Player">' + I.mp.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + '<span>CD</span></button>' : rel && rel.free ? '<button class="btn" id="get">' + (auth.currentUser ? 'Get · Free' : 'Sign in to get it') + '</button>' : rel && rel.checkout && rel.size && rel.minted >= rel.size ? '<button class="btn ghost" disabled>Sold out</button>' : rel && rel.checkout && st.buyWait === id ? '<button class="btn ghost" disabled>Confirming your payment…</button>' : rel && rel.checkout ? '<button class="btn" id="buy">' + (auth.currentUser ? 'Buy ' : 'Sign in to buy · ') + money(rel.price) + '</button>' : rel ? '<button class="btn ghost" disabled>' + money(rel.price) + ' · coming soon</button>' : '') + '</div>'
    + fileDiscs(songs).map(g => (g.name ? '<p class="disc-h"><button class="disc-play" data-song="' + songs.indexOf(g.list[0]) + '"' + (own ? '' : ' disabled') + ' aria-label="Play ' + esc(g.name) + '">' + I.mp + '</button>' + esc(g.name) + '</p>' : '') + '<ol class="songs">' + g.list.map((n, k) => { const i = songs.indexOf(n); return '<li class="' + (Q.rel === id && Q.i === i ? 'on' : '') + '"><button data-song="' + i + '"' + (own ? '' : ' disabled') + '><span>' + (k + 1) + '</span><b>' + esc(song(n.split(/[\\/]/).pop())) + '</b><span></span></button>' + (own ? '<button class="sdl" data-sdl="' + i + '" aria-label="Download ' + esc(song(n)) + '">' + I.dl + '</button>' : '<span></span>') + '</li>'; }).join('') + '</ol>').join('') + '</div>';
  if (own && st.revealed === id) { const a = V.querySelector('.alb .acts'); if (a) a.classList.add('reveal'); V.querySelectorAll('.alb .songs').forEach(o => { o.classList.add('reveal'); o.querySelectorAll('li').forEach((li, k) => li.style.setProperty('--i', Math.min(k, 14))); }); } /* just opened: the songs come in */
  if (own) { $('#pl').onclick = () => { if (pageLive()) return A.paused ? A.play() : A.pause(); playAlbum(own, 0); }; paintPl(); $('#cdv').onclick = () => openCD(discFor('dig:' + id)); $('#dla').onclick = () => downloadAlbum(own); V.querySelectorAll('[data-song]').forEach(b => b.onclick = () => playAlbum(own, +b.dataset.song)); V.querySelectorAll('[data-sdl]').forEach(b => b.onclick = () => downloadDigital(own, [songs[+b.dataset.sdl]])); }
  const by = $('#buy'); if (by) by.onclick = () => auth.currentUser ? buySheet(rel) : signIn(); /* paid: the buy step, then Stripe Checkout */
  const g = $('#get'); if (g) g.onclick = async () => { if (!auth.currentUser) return signIn(); g.disabled = true; try { await api('/v1/claim', { release: id }); st.mine = null; await loadMine(); toast('Added to your Library. Open it to play.'); render(); V.scrollTop = 0; const k = $('#unseal'); if (k) k.focus(); } catch (e) { g.disabled = false; toast(e.message); } }; }
/* ---------- paid checkout (bh-charts): the Turnstile check, then Stripe Checkout; the copy arrives, sealed, once Stripe tells the server ---------- */
const money = c => '$' + ((+c || 0) / 100).toFixed(2);
function buySheet(rel) { const s = $('#sheet'), key = st.pay && st.pay.turnstile; if (!key) return toast('Checkout is not available right now. You have not been charged.');
  s.hidden = false; s.innerHTML = '<div class="buy" role="dialog" aria-label="Buy ' + esc(rel.title) + '"><div class="grab"></div><h3>Buy</h3><div class="buy-top"><span class="buy-art" style="background-image:url(\\'' + coverUrl(rel.id) + '\\')"></span><div><b>' + esc(rel.title) + '</b><small>' + esc(rel.artist) + ' · Digital album</small><p class="buy-price">' + money(rel.price) + ' <small>USD</small></p></div></div>'
    + '<p class="buy-fine">One verified copy for your account, numbered. Payment is by card through Stripe, and a US billing address is asked for. The album arrives in your Library sealed; open it there to play.</p><div class="buy-cf" id="cfw"></div><button class="btn" id="buygo" disabled>Continue to payment</button><button class="btn ghost" id="buyno">Cancel</button><p class="buy-msg" id="buymsg" role="alert"></p></div>';
  const go = $('#buygo'), m = $('#buymsg'); let tok = '';
  const draw = () => { if (!$('#cfw')) return; try { turnstile.render('#cfw', { sitekey: key, action: 'checkout', callback: t => { tok = t; go.disabled = false; }, 'expired-callback': () => { tok = ''; go.disabled = true; }, 'error-callback': () => { m.textContent = 'The security check could not load. Close this and try again.'; } }); } catch (e) { m.textContent = 'The security check could not load. Close this and try again.'; } };
  if (window.turnstile) draw(); else { window.__cfReady = draw; if (!document.getElementById('cfjs')) { const sc = document.createElement('script'); sc.id = 'cfjs'; sc.async = true; sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__cfReady'; sc.onerror = () => { sc.remove(); m.textContent = 'The security check could not load. Check your connection and try again.'; }; document.head.appendChild(sc); } } /* the script loads only when checkout is on */
  $('#buyno').onclick = () => { s.hidden = true; }; s.onclick = e => { if (e.target === s) s.hidden = true; };
  go.onclick = async () => { go.disabled = true; m.textContent = ''; go.textContent = 'Opening checkout…';
    try { const r = await api('/v1/store/checkout', { release: rel.id, turnstileToken: tok, from: 'web' }); location.href = r.url; }
    catch (e) { m.textContent = e.message; go.textContent = 'Continue to payment'; tok = ''; try { turnstile.reset('#cfw'); } catch (x) { } } }; }
async function buyReturn() { /* back from Stripe: /app?bought=<release> (paid) or /app?buycancel=<release> */
  let q; try { q = new URLSearchParams(location.search); } catch (e) { return; } const id = q.get('bought') || '', no = q.get('buycancel') || ''; if ((!id && !no) || buyReturn.done) return; buyReturn.done = true;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
  st.tab = 'store'; st.proj = null; st.folder = null; st.acct = false;
  if (no) { st.open = no; render(); V.scrollTop = 0; return toast('Payment cancelled. You have not been charged.'); }
  st.open = id; st.buyWait = id; render(); V.scrollTop = 0; toast('Payment received. Your album is on its way.');
  const has = () => (st.mine || []).some(t => t.release === id);
  for (let i = 0; i < 20 && !has(); i++) { try { st.mine = null; await loadMine(); } catch (e) { } if (!has()) await new Promise(r => setTimeout(r, 2000)); } /* the copy is made when Stripe tells the server, usually within seconds */
  st.buyWait = null; if (st.open === id) { render(); V.scrollTop = 0; }
  toast(has() ? 'It is in your Library, sealed. Open it to play.' : 'Your payment went through. The album appears in your Library within a few minutes.'); }
/* the owner opens a sealed copy: the server records it (that is the moment the sale counts), then the wrap comes off and the songs come in */
async function unsealAlbum(id) { const t = (st.mine || []).find(m => m.release === id); if (!sealedT(t)) { if (st.open === id) render(); return; }
  const b = $('#unseal'); if (b) { b.disabled = true; b.lastChild.textContent = 'Opening…'; }
  try { const r = await api('/v1/tokens/' + encodeURIComponent(t.id) + '/redeem', {}); t.redeemed = r.redeemed || Date.now(); }
  catch (e) { report('album-open', e); if (b) { b.disabled = false; b.lastChild.textContent = 'Open album'; } return toast("Couldn't open it: " + (e.message || e)); }
  const alb = st.open === id && V.querySelector('.alb'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (alb && !calm) { alb.classList.add('opening'); await new Promise(r => setTimeout(r, 720)); }
  st.revealed = id; if (st.open === id && !st.proj && !st.acct) render(); st.revealed = null; toast(t.title + ' is open'); }
function renderProject(id) {
  if (edWide()) return renderProjectWide(id); /* computers: the wide project page (and editing) */
  const c = colOf(id); if (!c) { st.proj = null; return render(); } const T = colTracks(c);
  st.have = st.have || {}; const known = T.every(t => tkey(t) in st.have);
  if (!known || (st.haveAt || 0) < Date.now() - 5000) { const ks = T.map(tkey); api('/v1/cloud/have', { keys: ks }).then(r => { const h = new Set(r.have || []); ks.forEach(k => { st.have[k] = h.has(k); }); st.haveAt = Date.now(); if (st.proj === id) renderProject(id); }).catch(() => {}); }
  const cl = t => st.have[tkey(t)] !== false, rel = relayable(c), ready = t => cl(t) || rel, missing = T.filter(t => !ready(t)).length, off = c.inCloud === false, local = T.filter(t => !cl(t)).length /* bh-connect: songs only on your computer play through it while it is on */; st.asked = st.asked || {};
  clearTimeout(st.haveT); if (missing) st.haveT = setTimeout(() => { if (st.proj === id) { st.haveAt = 0; renderProject(id); } }, 5000);
  V.innerHTML = '<div class="phead"><button class="back" data-back="1">' + I.chevL + ' ' + (st.folder ? esc((colOf(st.folder) || {}).name || 'Folder') : 'Library') + '</button><button class="ib" id="pmore" aria-label="Project menu" title="More">' + I.more + '</button></div><div class="alb"><span class="art" style="' + colArt(c) + '"></span>' + logoImg(c, 'plogo') + '<h2>' + esc(c.name) + '</h2><p>' + esc((c.artists && c.artists[0]) || '') + (c.artists && c.artists[0] ? ' · ' : '') + T.length + (T.length === 1 ? ' song' : ' songs') + (missing ? ' · <span class="upl">' + (off ? (st.asked[id] ? 'waiting for your computer' : missing + ' on your computer · Computer offline') : missing + ' still uploading') + '</span>' : rel && local ? ' · <span class="upl hubon">On your computer · available while it is on</span>' : '') + '</p>'
    + (T.length > missing ? '<div class="acts pacts"><span class="pa-l"><button class="rkey" id="dla" aria-label="Download" title="Download">' + I.dl + '</button><button class="rkey" id="pdw" aria-label="Content Drawer" title="Content Drawer">' + PMI.folder + '</button></span><button class="rplay" id="pl" aria-label="Play" title="Play">' + I.play.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + '</button><span class="pa-r"><button class="rkey cdk" id="cdv" aria-label="CD Player" title="CD Player">' + I.mp.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + '<span>CD</span></button>' + shwBtn('project', id, id, 'rkey', 'Share') + '</span></div>' : '') /* owner: Download, Content Drawer, Play (centred), CD, Share */
    + (off && missing ? '<div class="acts">' + (cloudFullNow() ? '<button class="btn ghost" id="getcs">Get cloud storage</button>' : '<button class="btn ghost" id="ask">' + (st.asked[id] ? 'Requested' : 'Request from computer') + '</button>') + '</div>' : '')
    + discGroups(c, T).map(g => { const sRel = g.solo ? 'pd:' + id + ':' + g.id : ''; /* bh-instrumentals: a disc off album playback is its own list */ return (g.name ? '<p class="disc-h"><button class="disc-play" data-ps="' + T.indexOf(g.list.find(ready) || g.list[0]) + '" aria-label="Play ' + esc(g.name) + '">' + I.mp + '</button>' + esc(g.name) + (g.solo ? SOLO_NOTE : '') + '<span class="grow"></span><button class="more dmore" data-dmore="' + esc(g.id) + '" aria-label="Options for ' + esc(g.name) + '">' + I.more + '</button></p>' : '') + '<ol class="songs">' + g.list.map((t, n) => { const i = T.indexOf(t), nest = insNest(t); return '<li class="has-more ' + ((Q.rel === 'p:' + id && Q.list[Q.i] && Q.list[Q.i].k === tkey(t)) || (sRel && qOn(sRel, t)) ? 'on' : '') + (ready(t) ? '' : ' wait') + '"' + (sRel ? ' data-qrel="' + sRel + '" data-qk="' + esc(tkey(t)) + '"' : '') + ' data-tid="' + esc(t.id) + '">' + (nest ? '<div class="psd" role="button" tabindex="0" data-ps="' + i + '">' : '<button data-ps="' + i + '" ' + (ready(t) ? '' : 'disabled') + '>') + '<span>' + (n + 1) + '</span>' + (srcOf(t) ? '<em class="srcwrap"><b>' + insTitle(t) + '</b>' + srcChip(t, '') + '</em>' : '<b>' + insTitle(t) + '</b>') + /* bh-srctag */ (cl(t) ? '<span></span>' : ready(t) ? '<small class="upl hubon">On your computer</small>' : '<small class="upl">' + (off ? 'Computer offline' : 'Uploading…') + '</small>') + (nest ? '</div>' : '</button>') + (cl(t) ? '<button class="sdl" data-pdl="' + i + '" aria-label="Download ' + esc(t.title) + '">' + I.dl + '</button>' : '<span></span>') + (ready(t) ? shwBtn('track', t.id, id, 'sshr', 'Share ' + t.title) : '') + '<button class="smore" data-pmore="' + i + '" aria-label="Details for ' + esc(t.title) + '" title="Details">' + I.more + '</button></li>'; }).join('') + '</ol>'; }).join('') + '</div>' + drawersHTML(c);
  cutsWire(c); /* bh-addlib */ $('#pmore').onclick = () => phoneProjMenu(c, T.filter(ready)); if ($('#pl')) { $('#pl').onclick = () => { if (pageLive()) return A.paused ? A.play() : A.pause(); playCol(c, 0, true); }; paintPl(); $('#cdv').onclick = () => openCD(discFor('col:' + id)); $('#dla').onclick = () => downloadCol(c, T.filter(ready)); $('#pdw').onclick = () => pDrawer(c); }
  dawWire(T); try { plinks(T.filter(ready).map(tkey)).catch(() => {}); } catch (e) { } V.querySelectorAll('[data-ps]').forEach(b => b.onclick = e => { if (e.target.closest('.inst-of, .inst-chip')) return; playCol(c, +b.dataset.ps); }); V.querySelectorAll('[data-dmore]').forEach(b => b.onclick = () => { const g = edGroups(c, colTracks(c), true).find(x => x.id === b.dataset.dmore); if (!g) return; const R = g.list.filter(ready), sr = discSoloRow(c, g); sheet(g.name, [...(R.length ? [{ label: 'Play ' + g.name, icon: I.play, run: () => playCol(c, T.indexOf(R[0])) }] : []), ...(sr ? [sr] : [])]); }); /* bh-instrumentals: a disc's ⋯ */ V.querySelectorAll('[data-pdl]').forEach(b => b.onclick = () => downloadCol(c, [T[+b.dataset.pdl]])); V.querySelectorAll('[data-pmore]').forEach(b => b.onclick = () => songMenu(c, T[+b.dataset.pmore])); /* ⋯: the song menu, the same as on a computer and the desktop app (bh-trackmenu); Details… is in it */
  if ($('#getcs')) $('#getcs').onclick = getStorageSheet;
  if ($('#ask')) $('#ask').onclick = async () => { // the songs are only on a computer: ask it to send them to the cloud on its next sync
    if (cloudFullNow()) return getStorageSheet(); try { const u = auth.currentUser, h = { Authorization: 'Bearer ' + await u.getIdToken(), 'Content-Type': 'application/json' }; const q = await (await fetch('/v1/cloud/requests', { headers: h })).json(); const list = (q.requests || []).filter(x => x.id !== id); list.push({ id, at: Date.now() });
      const r = await fetch('/v1/cloud/requests', { method: 'PUT', headers: h, body: JSON.stringify(list) }); if (!r.ok) throw new Error('Error ' + r.status); st.asked[id] = true; toast('Asked your computer to send ' + c.name + ' to the cloud.'); renderProject(id); } catch (e) { report('download-ask', e); toast("Couldn't ask: " + (e.message || e)); } }; }
/* the phone's simple Content Drawer (owner): a project's Cover Art and Songs, nothing more. Tap a cover to download it or use it; tap a song to play it */
const pdwNote = () => dswSvg('M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0z', 34);
const PDS = { on: false, sel: new Set(), at: '' }; /* the drawer's selection: Select (or hold a tile) to pick several, then Download them together */
function pDrawer(c, f) { const s = $('#sheet'); if (!s || !c) return; const T = colTracks(c), inCl = t => (st.have || {})[tkey(t)] !== false;
  const at = c.id + '/' + (f || ''); if (PDS.at !== at) { PDS.at = at; PDS.on = false; PDS.sel.clear(); }
  const ids = [...new Set([c.cover, ...[...(c.covers || [])].reverse().map(x => x.id)].filter(Boolean))], n = f === 'cov' ? ids.length : f === 'songs' ? T.length : 0, on = i => PDS.sel.has(String(i));
  const fold = (k, label, n) => '<button class="pdw-f" data-pdw="' + k + '">' + PMI.folder + '<b>' + label + '</b><small>' + n + '</small></button>', tick = i => PDS.on ? '<span class="pdw-ck" aria-hidden="true">' + (on(i) ? I.check || '✓' : '') + '</span>' : '';
  let body;
  if (f === 'cov') body = (ids.length ? '<div class="pdw-cov' + (PDS.on ? ' picking' : '') + '">' + ids.map((x, i) => '<button class="' + (on(i) ? 'on' : '') + '" data-pdc="' + i + '" aria-pressed="' + (PDS.on ? on(i) : false) + '" aria-label="Cover ' + (i + 1) + '" style="background-image:url(&quot;' + esc((st.clinks || {})['art:' + x] || '') + '&quot;)">' + (x === c.cover ? '<i>In use</i>' : '') + tick(i) + '</button>').join('') + '</div>' : '<p class="pdw-none">No cover art yet.</p>') + (coverCan(c) && !PDS.on ? '<button class="btn ghost pdw-up" id="pdwup">' + EI.up + ' Upload cover</button>' : '');
  else if (f === 'songs') body = T.length ? '<div class="pdw-grid' + (PDS.on ? ' picking' : '') + '">' + T.map((t, i) => '<div class="pdw-t' + (on(i) ? ' on' : '') + '"><button class="pdw-tb" data-pds="' + i + '" aria-pressed="' + (PDS.on ? on(i) : false) + '" aria-label="' + (PDS.on ? 'Select ' : 'Play ') + esc(t.title || 'Untitled') + '"><span class="pdw-ic pdw-dic"><span class="pdw-disc" style="' + colArt(c) + '"></span><small>' + (i + 1) + '</small>' + tick(i) + '</span><b>' + esc(t.title || 'Untitled') + '</b></button>' + (inCl(t) && !PDS.on ? '<button class="pdw-td" data-pdd="' + i + '" aria-label="Download ' + esc(t.title || '') + '" title="Download">' + I.dl + '</button>' : '') + '</div>').join('') + '</div>' : '<p class="pdw-none">No songs yet.</p>'; /* owner: songs as icons on a grid, like the covers */
  else body = fold('cov', 'Cover Art', ids.length) + fold('songs', 'Songs', T.length);
  const bar = f && n ? '<div class="pdw-bar">' + (PDS.on ? '<button class="btn ghost" data-pdall="1">' + (PDS.sel.size === n ? 'Select none' : 'Select all') + '</button><button class="btn" data-pdget="1"' + (PDS.sel.size ? '' : ' disabled') + '>' + I.dl + ' Download' + (PDS.sel.size ? ' ' + PDS.sel.size : '') + '</button>' : '') + '</div>' : '';
  const again = !s.hidden && !!s.querySelector('.pdw'); /* already open: redraw in place, no slide-up again */ s.hidden = false; s.innerHTML = '<div class="pdw' + (again ? ' pdw-re' : '') + '" role="dialog" aria-label="Content Drawer"><div class="grab"></div><div class="pdw-top">' + (f ? '<button class="back pdw-b" data-pdw="">' + I.chevL + ' Content Drawer</button>' : '<span></span>') + (f && n ? '<button class="btn ghost pdw-selb" data-pdsel="1">' + (PDS.on ? 'Done' : 'Select') + '</button>' : '') + '</div><h3>' + (f === 'cov' ? 'Cover Art' : f === 'songs' ? 'Songs' : 'Content Drawer') + '</h3><p class="pdw-sub">' + (PDS.on ? (PDS.sel.size ? PDS.sel.size + ' selected' : 'Tap to select') : esc(c.name)) + '</p>' + body + bar + '</div>';
  if (f === 'cov' && ids.some(x => !(st.clinks || {})['art:' + x])) links(ids.map(x => 'art:' + x)).then(() => { if (!s.hidden && s.querySelector('.pdw-cov')) pDrawer(c, 'cov'); }).catch(() => {});
  const pick = i => { const k = String(i); PDS.sel.has(k) ? PDS.sel.delete(k) : PDS.sel.add(k); pDrawer(c, f); };
  let hold = null, held = false; /* hold a tile (half a second) to start selecting with it */
  s.onpointerdown = e => { const b = e.target.closest('[data-pdc],[data-pds]'); held = false; clearTimeout(hold); if (!b || PDS.on) return; hold = setTimeout(() => { held = true; PDS.on = true; PDS.sel.clear(); PDS.sel.add(b.dataset.pdc !== undefined ? b.dataset.pdc : b.dataset.pds); try { navigator.vibrate && navigator.vibrate(15); } catch (x) { } pDrawer(c, f); }, 500); };
  s.onpointerup = s.onpointercancel = () => clearTimeout(hold); s.oncontextmenu = e => { if (e.target.closest('[data-pdc],[data-pds]')) e.preventDefault(); };
  s.onclick = async e => { if (held) { held = false; return; } const b = e.target.closest('[data-pdw],[data-pdc],[data-pds],[data-pdd],[data-pdsel],[data-pdall],[data-pdget],#pdwup');
    if (!b) { if (e.target === s) s.hidden = true; return; }
    if (b.dataset.pdsel) { PDS.on = !PDS.on; PDS.sel.clear(); return pDrawer(c, f); }
    if (b.dataset.pdall) { if (PDS.sel.size === n) PDS.sel.clear(); else for (let i = 0; i < n; i++) PDS.sel.add(String(i)); return pDrawer(c, f); }
    if (b.dataset.pdget) { const pk = [...PDS.sel].map(Number).sort((a, b) => a - b); if (!pk.length) return; s.hidden = true; PDS.on = false; PDS.sel.clear();
      if (f === 'songs') { const L = pk.map(i => T[i]).filter(Boolean), ok = L.filter(inCl); if (ok.length < L.length) toast((L.length - ok.length) + (L.length - ok.length === 1 ? ' song is' : ' songs are') + ' not in your cloud yet'); return ok.length && downloadCol(c, ok); }
      for (const i of pk) { const id = ids[i]; if (!id) continue; Object.assign(CV, { c, items: [{ kind: 'cloud', id }], sel: 0 }); try { await cvOption('dl'); } catch (x) { } } return; }
    if (b.id === 'pdwup') { s.hidden = true; return coverUpload(c); }
    if (b.dataset.pdw !== undefined) return pDrawer(c, b.dataset.pdw);
    if (PDS.on && (b.dataset.pds !== undefined || b.dataset.pdc !== undefined)) return pick(b.dataset.pds !== undefined ? b.dataset.pds : b.dataset.pdc);
    if (b.dataset.pds !== undefined) { s.hidden = true; return playCol(c, +b.dataset.pds); }
    if (b.dataset.pdd !== undefined) { s.hidden = true; return downloadCol(c, [T[+b.dataset.pdd]]); }
    const id = ids[+b.dataset.pdc]; if (!id) return;
    const L = [...(c.covers || [])].reverse().map(x => ({ kind: 'cloud', id: x.id, added: x.added })); L.push({ kind: 'grad' }); const k = L.findIndex(x => x.id === id);
    sheet('Cover', [{ label: 'Download cover', icon: I.dl, run: () => { Object.assign(CV, { c, items: [{ kind: 'cloud', id }], sel: 0 }); cvOption('dl'); } },
      ...(coverCan(c) && id !== c.cover && k >= 0 ? [{ label: 'Use as cover', icon: EI.img, run: async () => { await coverSet(c, L, k); toast('Cover updated'); if (st.proj === c.id) renderProject(c.id); } }] : []),
      { label: 'Back to Cover Art', icon: PMI.folder, run: () => pDrawer(c, 'cov') }]); }; }
/* renderAccount (You): the profile, in bh-artist-web below */

/* ---------- sheets: the ⋯ menu, sort, settings ---------- */
function sheet(title, rows) { const s = $('#sheet'); s.hidden = false; s.innerHTML = '<div><div class="grab"></div>' + (title ? '<h3>' + esc(title) + '</h3>' : '') + rows.map((r, i) => r.head ? '<h3>' + esc(r.head) + '</h3>' : r.sep ? '<div class="sep"></div>' : '<button class="si' + (r.on ? ' on' : '') + (r.danger ? ' danger' : '') + '" data-si="' + i + '"' + (r.disabled ? ' disabled style="opacity:.45"' : '') + '>' + (r.icon || '') + '<span>' + esc(r.label) + '</span>' + (r.right || '') + '</button>').join('') + '</div>';
  s.onclick = e => { const b = e.target.closest('[data-si]'); if (b) { const r = rows[+b.dataset.si]; s.hidden = true; if (r.run) r.run(); return; } if (e.target === s) s.hidden = true; }; }
function moreSheet(k) { const x = findItem(k); if (!x) return; const rows = [];
  if (x.kind === 'folder') return fMenu(colOf(x.id)); /* bh-folders */
  if (x.kind === 'dig' && x.sealed) return sheet(x.title, [{ label: 'Open album', icon: I.unseal.replace('width="22" height="22"', 'width="20" height="20"'), run: () => { openItem(x); unsealAlbum(x.id); } }]); /* sealed: nothing to play or download until it is opened */
  else if (x.kind === 'col') { /* owner (after Untitled's): Share project · Add to queue, Pin project, Move project, Duplicate project · Delete project.
      Rename, Settings and Export are in the project's own ⋯ menu. The same on phones (verCan, not edCan: these change the Library, not the project). */ const c = colOf(x.id), can = verCan(c), noun = c.mine ? 'album' : 'project';
    rows.push({ label: 'Share ' + noun, icon: PMI.link, run: () => openShareW('project', x.id) }, { sep: 1 });
    rows.push({ label: 'Add to queue', icon: PMI.queue, run: () => colQueue(c) });
    if (can) rows.push({ label: c.pinned ? 'Unpin project' : 'Pin project', icon: PMI.pin, run: () => { edOp({ op: 'pinProject', colId: c.id, on: !c.pinned }); render(); toast(c.pinned ? 'Pinned ' + c.name : 'Unpinned ' + c.name); } });
    if (can) { const up = c.parent && colOf(c.parent), F = (st.cloud.cols || []).filter(f => isFold(f) && f.id !== c.parent && !fRule(st.cloud, c, f)), mv = [];
      if (up) mv.push({ label: 'Out of ' + up.name, icon: I.chevL, run: () => fOut(c) }); F.forEach(f => mv.push({ label: f.name, icon: I.lib, run: () => { edOp({ op: 'moveIntoFolder', colId: c.id, folderId: f.id }); render(); toast(c.name + ' added to ' + f.name); } }));
      rows.push({ label: 'Move project', icon: PMI.folder, disabled: !mv.length, run: () => sheet('Move ' + c.name + ' to', mv) });
      rows.push({ label: 'Duplicate project', icon: PMI.copy, run: () => { const id = edId() + edId(); edOp({ op: 'duplicateProject', colId: c.id, newId: id }); render(); toast('Duplicated ' + c.name + ' (same songs)'); } });
      rows.push({ sep: 1 }, ...(c.mine ? [] : [{ label: 'Move to Undesignated…', icon: I.x, run: () => projUndes(c) }]), { label: 'Delete project', icon: PMI.trash, danger: 1, run: () => edDelete(c) }); } } /* bh-instrumentals: Move to Undesignated */
  else { rows.push({ label: 'Play', icon: I.play, run: () => playItem(x) }, { label: 'Open CD Player', icon: I.mp, run: () => openCD(discFor(k)) }, { label: 'Export', icon: I.dl, run: () => x.kind === 'dig' ? downloadAlbum(st.mine.find(t => t.release === x.id)) : downloadCol(colOf(x.id)) }); } /* no Open row: tapping the item opens it */
  sheet(x.title, rows); }
function settingsSheet() { const sk = themePick(), loc = localStorage.getItem('tone') || (st.prof || {}).tone || 'auto';
  sheet('Settings', [{ head: 'Theme' }, ...(!THEME_DEV ? [{ label: 'Themes are in the desktop app and on your phone. Get the desktop app', icon: I.gear, run: getAppSheet }] : THEMES.map(([k, l, sw]) => ({ label: l + (themeOk(k) ? '' : ' (comes with Movie by sxteen ways)'), on: sk === k, disabled: !themeOk(k), icon: themeIc(k), run: () => { localStorage.setItem('skin', k); applyTheme(); render(); } }))),
    { head: 'Playback and cloud' }, { label: 'Playback sync: ' + (hubSyncOn() ? 'On' : 'Off'), icon: DEVI, run: () => { const on = !hubSyncOn(); try { localStorage.setItem('compass.hubSync', on ? '1' : '0'); } catch (e) { } hubResync(); toast(on ? 'Playback sync is on' : 'Playback sync is off'); } }, { label: 'Cloud library settings', icon: I.lib, run: () => auth.currentUser ? csOpen() : signIn() }, { label: 'Get desktop app', icon: I.gear, run: getAppSheet },
    { head: 'Light or dark' }, ...[['auto', 'Match this phone'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => ({ label: l, on: loc === k, run: () => { localStorage.setItem('tone', k); applyTheme(); render(); } })),
    { label: 'Undesignated drawer: ' + (cutsOff() ? 'Off' : 'On'), icon: I.lib, run: () => { try { if (cutsOff()) localStorage.removeItem('cutsOff'); else localStorage.setItem('cutsOff', '1'); } catch (e) { } render(); toast(cutsOff() ? 'Undesignated drawers hidden' : 'Undesignated drawers shown'); } }, /* bh-addlib */
    { label: 'Instrumentals drawer: ' + (instOff() ? 'Off' : 'On'), icon: I.lib, run: () => { try { if (instOff()) localStorage.removeItem('instOff'); else localStorage.setItem('instOff', '1'); } catch (e) { } render(); toast(instOff() ? 'Instrumentals drawers hidden' : 'Instrumentals drawers shown'); } }, /* bh-instrumentals */
    { label: 'Use my desktop theme', icon: I.logo.replace(/30/g, '20'), run: () => { localStorage.removeItem('skin'); localStorage.removeItem('tone'); applyTheme(); render(); toast('Following your desktop theme'); } },
    { head: 'Now Playing' }, { label: '3D CD on Now Playing', on: np3dOn(), icon: I.mp.replace(/width="\\d+" height="\\d+"/, 'width="20" height="20"'), run: () => { localStorage.setItem('np3d', np3dOn() ? '0' : '1'); toast(np3dOn() ? '3D CD on Now Playing is on' : '3D CD on Now Playing is off'); if (!$('#np').hidden) npPaint(true); } },
    { head: 'Cloud library' }, { label: 'Cloud library', icon: I.lib, run: () => { if (!auth.currentUser) return signIn(); csOpen(); } }, /* bh-cloudset */
    { head: 'Help' }, { label: 'Show the walkthrough again', icon: I.logo.replace(/30/g, '20'), run: () => walkStart() }, /* bh-onboard */
    { head: 'Account' }, { label: auth.currentUser ? 'Your account' : 'Sign in', icon: I.user, run: () => { if (!auth.currentUser) return signIn(); st.acct = true; render(); } }]); }

/* ===== bh-onboard: first-visit walkthrough (start) =====
   After the first sign-in in this browser, four short cards: your library from the cloud, playing on your devices, the CD Player and
   the desktop app. Remembered in localStorage (compass.walk); Settings › Show the walkthrough again replays it. It changes nothing.
   Enter: next · Esc: skip. (This code sits inside the page's template string: no backticks or dollar-brace here.) */
const WALK = { i: 0, fade: 0 };
(function () { if (document.getElementById('walk')) return; const d = document.createElement('div'); d.id = 'walk'; d.hidden = true; document.body.appendChild(d); })();
const walkSeen = () => { try { return !!localStorage.getItem('compass.walk'); } catch (e) { return true; } };
const walkPhone = () => document.documentElement.classList.contains('is-phone') || !matchMedia('(min-width: 900px)').matches;
const WALK_CARDS = [
  { t: 'Your library, from the cloud', ic: I.lib, p: () => 'Projects and albums you sync from Compass Music Player on your computer appear here. Play them, download them or share them.' },
  { t: 'Play on your devices', ic: () => DEVI, p: () => 'With Playback sync on, your phone and computer each show what the other plays and can control it. It is off until you turn it on in Settings.' },
  { t: 'The CD Player', ic: I.cd, p: () => (walkPhone() ? 'Tap the disc in the middle of the bar' : 'Choose CD Player in the sidebar') + ' to see your albums as CDs in 3D. Load one and press play.' },
  { t: 'Get the desktop app', ic: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    p: () => 'Add your music, design CDs in the CD Creator and send your library to the cloud with Compass Music Player for Windows or Mac.', act: ['Download the desktop app', () => { walkClose(); getAppSheet(); }] }];
function walkAuto() { if (!auth.currentUser || walkSeen() || !$('#walk').hidden) return; if (!$('#sheet').hidden) return setTimeout(walkAuto, 1500); walkStart(); }
function walkStart() { const w = $('#walk'); WALK.i = 0; w.hidden = false; $('#sheet').hidden = true; walkPaint(true); }
function walkClose() { const w = $('#walk'); if (!w || w.hidden) return; w.hidden = true; w.innerHTML = ''; clearTimeout(WALK.fade); try { localStorage.setItem('compass.walk', String(Date.now())); } catch (e) { } }
function walkGo(d) { const j = WALK.i + d; if (j < 0) return; if (j >= WALK_CARDS.length) return walkClose(); WALK.i = j; walkPaint(true); }
function walkPaint(fresh) { const w = $('#walk'), C = WALK_CARDS[WALK.i], n = WALK_CARDS.length, last = WALK.i === n - 1;
  const html = '<div class="wk-card" role="dialog" aria-modal="true" aria-labelledby="wk-h"><div class="wk-top"><span>' + (WALK.i + 1) + ' of ' + n + '</span><span class="wk-dots" aria-hidden="true">' + WALK_CARDS.map((x, j) => '<i class="' + (j === WALK.i ? 'on' : j < WALK.i ? 'was' : '') + '"></i>').join('') + '</span></div>'
    + '<div class="wk-ic" aria-hidden="true">' + (typeof C.ic === 'function' ? C.ic() : C.ic) + '</div><h2 id="wk-h">' + esc(C.t) + '</h2><p>' + esc(C.p()) + '</p>'
    + (C.act ? '<button class="btn ghost wk-act" data-wk="act">' + esc(C.act[0]) + '</button>' : '')
    + '<div class="wk-foot"><button class="wk-skip" data-wk="skip">Skip</button><span class="wk-grow"></span>' + (WALK.i ? '<button class="btn ghost" data-wk="back">Back</button>' : '') + '<button class="btn" data-wk="next">' + (last ? 'Done' : 'Next') + '</button></div></div>';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, old = w.querySelector('.wk-card'), soft = fresh && !calm && !!old;
  const put = () => { w.innerHTML = html; const c = w.querySelector('.wk-card'), b = w.querySelector('[data-wk="next"]'); if (b) b.focus({ preventScroll: true }); if (soft) { c.classList.add('wk-fade'); requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove('wk-fade'))); } try { INK.soon(); } catch (e) { } };
  if (!soft) return put(); old.classList.add('wk-fade'); clearTimeout(WALK.fade); WALK.fade = setTimeout(put, 140); } /* a calm fade of the card between steps; the dimmed page stays */
document.addEventListener('click', e => { const w = $('#walk'); if (!w || w.hidden) return; const b = e.target.closest && e.target.closest('[data-wk]'); if (!b) return; const k = b.dataset.wk;
  if (k === 'next') walkGo(1); else if (k === 'back') walkGo(-1); else if (k === 'skip') walkClose(); else if (k === 'act') { const a = WALK_CARDS[WALK.i].act; if (a) a[1](); } });
document.addEventListener('keydown', e => { const w = $('#walk'); if (!w || w.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); walkClose(); }
  else if (e.key === 'Enter') { const a = document.activeElement; if (a && a.dataset && a.dataset.wk && a.dataset.wk !== 'next' && a.matches(':focus-visible')) return; e.preventDefault(); e.stopImmediatePropagation(); walkGo(1); } }, true);
auth.onAuthStateChanged(u => { if (u) setTimeout(walkAuto, 1400); }); /* after sign-in, once per browser */
/* ===== bh-onboard: first-visit walkthrough (end) ===== */
/* ===================== Cloud library in Settings (bh-cloudset) =====================
   The same controls as the desktop's Settings, for any client: storage and plan, the cloud library switch (an account setting,
   GET/PUT /v1/cloud/settings, which the desktop applies on start and on every sync, or at once over Compass Connect: 'cloud-on'),
   each project's Sync to cloud / Keep on this computer (setProjectMeta noCloud in the edit log, applied by the desktop), and
   Remove from cloud (its songs come out of the cloud now; the project stays on the computer). */
function csOpen() { st.csFrom = st.acct ? 'You' : st.tab === 'store' ? 'Store' : st.tab === 'search' ? 'Search' : 'Library'; st.cset = true; render(); V.scrollTop = 0; csLoad(); }
async function csLoad() { st.csErr = ''; try { const [s, i] = await Promise.all([api('/v1/cloud/settings'), api('/v1/cloud')]); st.csS = s; st.cinfo = i; } catch (e) { st.csErr = e.message; } if (!st.cloud) { try { await loadCloud(); } catch (e) { } } if (st.cset) render(); }
const csGB = b => (b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 1 : 2) + ' GB';
const csAgo = t => { const m = (Date.now() - t) / 60e3; return m < 1 ? 'just now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString(); };
const csPlan = i => i.plan === 'trial' ? 'Free trial' + (i.trialEnds ? (i.trialEnds > Date.now() ? ' · ends ' : ' · ended ') + new Date(i.trialEnds).toLocaleDateString() : '') : (i.plan ? i.plan.charAt(0).toUpperCase() + i.plan.slice(1) + ' plan' : 'Plan') + (i.planUntil ? ' · until ' + new Date(i.planUntil).toLocaleDateString() : '');
const csOn = () => !!(st.csS && st.csS.on);
const csScope = () => (st.csS && st.csS.scope) || 'pick';
const csCols = () => ((st.cloud && st.cloud.cols) || []).filter(c => c && c.type !== 'folder' && !c.mine && !c.example && !c.offList);
const csWant = c => !c.local && (csScope() === 'all' || !!c.cloud || !!c.inCloud);
function csDevHTML() { const d = ((HUB.snap && HUB.snap.devices) || []).filter(x => x.kind === 'desktop' && !x.self).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || (b.lastSeen || 0) - (a.lastSeen || 0))[0], i = st.cinfo || {};
  const sync = i.libraryAt ? 'Last sync ' + csAgo(i.libraryAt) : 'Not synced yet';
  if (!d) return '<span class="cs-dot"></span>No computer connected · ' + sync;
  return '<span class="cs-dot' + (d.online ? ' on' : '') + '"></span>' + esc(d.name) + ' · ' + (d.online ? 'Online' : 'Offline' + (d.lastSeen ? ', last seen ' + csAgo(d.lastSeen) : '')) + ' · ' + sync; }
function renderCloudSet() { const i = st.cinfo || {}, S = st.csS, on = csOn(), L = csCols(), pct = i.limit ? Math.min(100, (i.bytes || 0) / i.limit * 100) : 0;
  const pend = S && S.by && S.by !== 'desktop' && S.at && (!i.libraryAt || i.libraryAt < S.at) ? '<p>Saved. Compass Music Player on your computer applies it ' + (hubDesktop() ? 'now.' : 'the next time it opens.') + '</p>' : '';
  V.innerHTML = '<div class="top"><button class="back" data-csback="1">' + I.chevL + ' ' + esc(st.csFrom || 'Library') + '</button></div><div class="cs"><h1 style="margin:6px 0 4px">Cloud library</h1>'
    + '<div class="acc-box"><b>Storage</b><p>' + (i.limit ? csGB(i.bytes || 0) + ' of ' + csGB(i.limit) + ' used' : 'Loading…') + '</p>' + (i.limit ? '<div class="cs-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div><p>' + esc(csPlan(i)) + '</p>' : '') + '</div>'
    + '<div class="acc-box"><div class="cs-row"><div><b>Cloud library</b><p>' + (!S ? 'Loading…' : on ? 'On. The songs and files of the projects you choose are uploaded from your computer.' : 'Off. Names, covers and tracklists still sync. Turn this on to upload songs as well.') + '</p></div>'
    + '<button class="cs-sw" id="cssw" role="switch" aria-checked="' + on + '" aria-label="Cloud library"' + (S ? '' : ' disabled') + '></button></div>' + pend
    + (on ? '<div class="cs-seg" role="radiogroup" aria-label="What syncs">' + [['pick', 'Chosen projects'], ['all', 'Full sync']].map(([k, l]) => '<button role="radio" aria-checked="' + (csScope() === k) + '" class="' + (csScope() === k ? 'on' : '') + '" data-csscope="' + k + '">' + l + '</button>').join('') + '</div>' : '') + '</div>'
    + '<div class="acc-box"><b>Your computer</b><p id="csdev">' + csDevHTML() + '</p></div>'
    + '<div class="acc-box"><b>Projects</b>' + (!st.cloud ? '<p>Loading…</p>' : !L.length ? '<p>No projects yet. Projects made in Compass Music Player on your computer appear here.</p>' : L.map(csRow).join('')) + '</div>'
    + (st.csErr ? '<p class="msg bad">' + esc(st.csErr) + '</p>' : '') + '</div>'; }
function csRow(c) { const want = csWant(c), only = !!c.remote, st0 = only ? 'Only in the cloud' : c.inCloud ? (c.local ? 'In the cloud · kept on this computer from now on' : 'In the cloud') : c.local ? 'Kept on this computer' : want ? (csOn() ? 'Waiting to upload' : 'Uploads when the cloud library is on') : 'On this computer';
  return '<div class="cs-p"><b>' + esc(c.name || 'Untitled project') + '</b><small>' + esc(((c.artists || [])[0] ? c.artists[0] + ' · ' : '') + st0) + '</small>'
    + (only ? '' : '<div class="cs-acts"><div class="cs-seg" role="radiogroup" aria-label="Where ' + esc(c.name || 'this project') + ' lives">' + [['cloud', 'Sync to cloud', want], ['local', 'Keep on this computer', !want]].map(([k, l, o]) => '<button role="radio" aria-checked="' + o + '" class="' + (o ? 'on' : '') + '" data-cssync="' + k + '" data-id="' + esc(c.id) + '">' + l + '</button>').join('') + '</div>'
    + (c.inCloud ? '<button class="btn ghost" data-csrm="' + esc(c.id) + '">Remove from cloud</button>' : '') + '</div>') + '</div>'; }
async function csSet(on) { const prev = st.csS; st.csS = { ...(prev || {}), on }; render();
  try { st.csS = await edCall('PUT', '/v1/cloud/settings', { on, by: hubMobile ? 'phone' : 'web' }); } catch (e) { st.csS = prev; render(); return toast(e.message); }
  const d = hubDesktop(); if (on && d) hubSend(d.id, 'cloud-on').catch(() => {});
  toast(on ? (d ? 'The cloud library is on. ' + d.name + ' is turning it on now.' : 'The cloud library is on. It starts the next time Compass Music Player opens on your computer.') : 'The cloud library is off. Nothing was deleted.'); render(); }
async function csScopeSet(k) { try { st.csS = await edCall('PUT', '/v1/cloud/settings', { scope: k, by: hubMobile ? 'phone' : 'web' }); render(); toast(k === 'all' ? 'Full sync: every project goes to the cloud' : 'Only the projects you choose sync now'); } catch (e) { toast(e.message); } }
function csSync(id, k) { const c = colOf(id); if (!c || csWant(c) === (k === 'cloud')) return; edOp({ op: 'setProjectMeta', colId: id, fields: { noCloud: k === 'local' } }); render();
  toast(k === 'local' ? c.name + ' stays on your computer. Copies already in the cloud stay until you remove them.' : c.name + (csOn() ? ' will sync to the cloud.' : ' will sync once the cloud library is on.')); }
function csKeys(c) { const L = st.cloud || {}, T = new Map((L.tracks || []).map(t => [t.id, t])), keys = x => { const k = []; (x.tracks || []).forEach(id => { const t = T.get(id); k.push(id); ((t && t.versions) || []).forEach(v => { if (v && v.id) k.push(v.id); }); }); return k; };
  const others = new Set(csCols().filter(o => o !== c && o.inCloud && !o.local).flatMap(keys)); return keys(c).filter(k => !others.has(k)).concat(['cd3d:' + c.id, 'cd3dv:' + c.id]); }
function csRemove(id) { const c = colOf(id); if (!c) return;
  sheet('Remove ' + (c.name || 'this project') + ' from the cloud?', [{ head: 'Its songs and files are deleted from the cloud and free up space. The project stays on your computer, and its name, cover and tracklist stay in your list.' },
    { label: 'Remove from cloud', danger: true, icon: EI.trash, run: async () => { try { const r = await edCall('POST', '/v1/cloud/remove', { keys: csKeys(c) }); edOp({ op: 'setProjectMeta', colId: id, fields: { noCloud: true } }); c.inCloud = false; st.cinfo = { ...(st.cinfo || {}), bytes: r.bytes, limit: r.limit || (st.cinfo || {}).limit };
      render(); toast(c.name + ' is out of the cloud (freed ' + csGB(r.freed || 0) + '). It stays on your computer.'); } catch (e) { toast(e.message); } } }, { label: 'Cancel' }]); }
document.addEventListener('click', e => { const t = e.target; if (!st.cset || !t.closest) return;
  if (t.closest('[data-csback]')) { st.cset = false; render(); return; }
  if (t.closest('#cssw')) return csSet(!csOn());
  const sc = t.closest('[data-csscope]'); if (sc) return csScopeSet(sc.dataset.csscope);
  const sy = t.closest('[data-cssync]'); if (sy) return csSync(sy.dataset.id, sy.dataset.cssync);
  const rm = t.closest('[data-csrm]'); if (rm) return csRemove(rm.dataset.csrm); });

/* ===================== Song Details sheet (bh-details) =====================
   The ⋯ on a song in a project opens the same Details sheet as the desktop app (same rows, order and wording), with only what
   works here. On a computer (wide screen) your own projects can be edited like the desktop: Add new version (upload), make a
   version the active one, Rename / Export version / Delete version, Key and BPM; each change is an op in the cloud's edit log
   that the desktop applies. Phones keep it view-only. Rows with nothing behind them on the web are left out. */
const DSW = { pk: {}, peaks: {}, info: {}, raf: 0, c: null, t: null, screen: 'main', qadd: null, ren: null, edit: null, up: null };
const dswSvg = (d, sz) => '<svg width="' + (sz || 20) + '" height="' + (sz || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
const DSWI = { share: dswSvg('M12 3v12M7 8l5-5 5 5M5 14v6h14v-6'), link: dswSvg('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', 15), chart: dswSvg('M4 20V11M10 20V5M16 20v-8M21 20H3'),
  note: dswSvg('M6 3h9l4 4v14H6zM15 3v4h4'), queue: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5l9 7-9 7zM17 5h2v14h-2z"/></svg>', dl: dswSvg('M12 4v11M7 10l5 5 5-5M5 20h14'), chev: dswSvg('M9 6l6 6-6 6', 15),
  tools: dswSvg('M4 6h16M4 12h16M4 18h16'), x: dswSvg('M6 6l12 12M18 6 6 18'), pen: dswSvg('M4 20h4L19 9l-4-4L4 16z', 13), plus: dswSvg('M12 5v14M5 12h14', 17), trash: dswSvg('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'),
  up: dswSvg('M12 16V5M7.5 9.5 12 5l4.5 4.5M5 20h14'), move: dswSvg('M5 12h14M13 6l6 6-6 6'), copy: dswSvg('M8 8h12v12H8zM4 16V4h12'), vers: dswSvg('M12 3 3 8l9 5 9-5zM3 13l9 5 9-5'), st: dswSvg('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'), sheet: dswSvg('M5 4h14v16H5zM8 9h8M8 13h8M8 17h5') };
const dswVers = t => [{ id: t.id, name: 'Original', orig: true, added: t.added, dur: t.dur, note: t.note }].concat(t.versions || []);
const dswCur = t => dswVers(t).find(v => v.id === t.ver) || dswVers(t)[0];
const dswLen = s => { s = Math.round(s || 0); const m = Math.floor(s / 60), r = s % 60; return m ? m + 'm ' + r + 's' : r + 's'; };
const dswKey = k => String(k || '').replace(/ ?major$/i, ' Maj').replace(/ ?minor$/i, ' Min');
const dswWhen = ts => ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const dswReady = t => (st.have || {})[tkey(t)] !== false;
const dswCan = () => !!(DSW.c && edCan(DSW.c));
const dswVer = () => !!(DSW.c && verCan(DSW.c));
const dswOn = () => !!(DSW.c && DSW.t && Q.rel === 'p:' + DSW.c.id && Q.i >= 0 && Q.list[Q.i] && Q.list[Q.i].k === tkey(DSW.t));
const dswTech = t => { const f = DSW.info[tkey(t)] || {}, v = dswCur(t); return [f.sr ? +(f.sr / 1000).toFixed(1) + ' kHz' : '', f.bits ? f.bits + '-bit' : '', f.fmt || String(v.ext || t.ext || '').toUpperCase(), f.size || v.size ? ((f.size || v.size) / 1048576).toFixed(1) + ' MB' : ''].filter(Boolean).map(x => '<span>' + esc(x) + '</span>').join(''); };
const DSW_KEY = /^([A-Ga-g]) *(#|b|♯|♭)? *([Mm]aj(?:or)?|MAJ(?:OR)?|[Mm]in(?:or)?|MIN(?:OR)?|m|M)?$/;
function dswKeyClean(v) { v = String(v || '').trim(); if (!v) return ''; const m = DSW_KEY.exec(v); if (!m) return null; const acc = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2] || ''; return m[1].toUpperCase() + acc + (m[3] === 'm' || /^min/i.test(m[3] || '') ? ' minor' : ' major'); }
function dswMain(c, t) {
  const row = (k, icon, label, small, more, cls) => '<button class="dsw-row' + (cls ? ' ' + cls : '') + '" data-dsw="' + k + '"><span class="dsw-ik">' + icon + '</span><span>' + esc(label) + '</span>' + (small ? '<small>' + esc(small) + '</small>' : '') + (more ? DSWI.chev : '') + '</button>';
  const card = rows => rows.filter(Boolean).length ? '<div class="dsw-grp">' + rows.filter(Boolean).join('') + '</div>' : '';
  const ready = dswReady(t), can = dswCan(), qOk = ready && !dswOn(), cur = dswCur(t), meta = [cur.dur || t.dur ? dswLen(cur.dur || t.dur) : '', dswKey(t.key), t.bpm ? t.bpm + ' BPM' : ''].filter(Boolean).join(' • ');
  return '<div class="dsw-main"><section class="dsw-l"><button class="ib dsw-x" data-dsw="close" aria-label="Close">' + I.x + '</button><span class="dsw-cd" aria-hidden="true"><span class="dsw-disc cmark' + (dswOn() && !A.paused ? ' on' : '') + '" style="--m:' + cmarkMask() + '"></span></span><h2 class="dsw-title">' + esc(t.title) + '</h2><p class="dsw-meta">' + esc(meta) + '</p>' + srcChip(t, 'src-ds')
    + '<div class="dsw-strip"><canvas class="dsw-wave" aria-label="Waveform"></canvas><p class="dsw-file">' + esc(ready ? (cur.orig ? 'Original' : cur.name) + ' · ' + String(cur.ext || t.ext || 'mp3').toUpperCase() : 'Still on your computer') + '</p></div>'
    + '<button class="btn ghost dsw-more" data-dsw="info">More info</button></section><section class="dsw-r"><h3 class="dsw-h">Details</h3><div class="dsw-menu">'
    + (ready && typeof openShareW === 'function' ? '<div class="dsw-grp"><div class="dsw-row dsw-share"><button data-dsw="share"><span class="dsw-ik">' + DSWI.share + '</span><span>Share</span></button><button class="btn ghost" data-dsw="copylink">' + DSWI.link + ' Copy link</button></div></div>' : '')
    + card([row('insights', DSWI.chart, 'Insights', (t.plays || 0) + ((t.plays || 0) === 1 ? ' play' : ' plays'), 1), cur.note ? row('notes', DSWI.note, 'Notes', '1 note', 1) : '', dswVer() ? row('replace', DSWI.up, 'Replace audio') : '', ready ? row('queue', DSWI.queue, 'Add to queue') : '']) /* bh-trackmenu: Untitled's cards; Comments, Split stems and Post to profile have nothing behind them here, so they are left out */
    + card([ready ? row('export', DSWI.dl, 'Export') : '', can && songMoveRows(c, t).length ? row('move', DSWI.move, 'Move', '', 1) : '', can ? row('dup', DSWI.copy, 'Duplicate', '', 1) : ''])
    + card([dawOf(t) ? row('daw', dawOf(t).icon, 'Open in ' + dawOf(t).name, dawOf(t).file) : '', can ? row('tools', DSWI.tools, 'More tools', '', 1) : '']) + card([can ? row('remove', DSWI.x, 'Remove from project') : '']) + '</div></section></div>';
}
function dswSub(c, t, sc) {
  const top = '<div class="dsw-top"><button class="ib" data-dsw="back" aria-label="Back">' + I.chevL + '</button><button class="ib" data-dsw="close" aria-label="Close">' + I.x + '</button></div>', done = '<div class="dsw-foot"><button class="btn dsw-wide" data-dsw="' + (sc === 'info' ? 'close' : 'back') + '">Done</button></div>';
  if (sc === 'insights') { const p = t.plays || 0, s = t.listened || 0, hm = v => { v = Math.round(v); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60); return h ? h + 'h ' + m + 'm' : m ? m + 'm' : v + 's'; }, day = ts => ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    const tile = (v, l) => '<div class="dsw-stat"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>', np = (st.cloud.cols || []).filter(o => (o.tracks || []).includes(t.id) && o.type !== 'folder').length;
    return top + '<h2 class="dsw-title">Insights</h2><p class="dsw-sub">' + esc(t.title) + ' · plays from your computer</p><div class="dsw-stats">' + tile(String(p), p === 1 ? 'play' : 'plays') + tile(s ? hm(s) : '–', 'time listened') + tile(p ? hm(s / p) : '–', 'average per play') + tile(day(t.lastPlayed) || 'Never', 'last played') + tile(day(t.added) || '–', 'added') + tile(String(np), np === 1 ? 'project' : 'projects') + '</div>' + done; }
  if (sc === 'notes') { const v = dswCur(t); return top + '<h2 class="dsw-title">Notes</h2><p class="dsw-sub">For ' + esc(v.orig ? 'the original' : v.name) + '. Change notes on your computer.</p><div class="dsw-note">' + esc(v.note || '') + '</div>' + done; }
  const can = dswCan(), vc = dswVer(), on = dswOn() && !A.paused, cur = dswCur(t);
  const chip = (k, label, val) => DSW.edit === k ? '<label class="dsw-chip dsw-chipin">' + label + ': <input id="dsw-' + k + '" value="' + esc(val) + '" maxlength="' + (k === 'bpm' ? 3 : 12) + '"' + (k === 'bpm' ? ' inputmode="numeric"' : '') + ' aria-label="' + label + '" autocomplete="off" spellcheck="false"></label>'
    : can ? '<button class="dsw-chip" data-dsw="chip" data-k="' + k + '" title="Change">' + label + ': ' + esc(val || '–') + DSWI.pen + '</button>' : '<span class="dsw-chip">' + label + ': ' + esc(val || '–') + '</span>';
  const U = DSW.up && DSW.up.tid === t.id ? DSW.up : null;
  const vcard = v => { const act = v.id === cur.id, name = esc(v.orig ? 'Original' : v.name || 'Version'), sub = esc([dswWhen(v.added), v.dur ? fmt(v.dur) : ''].filter(Boolean).join(' · '));
    const tag = act ? '<span class="dsw-vtag">Active Version</span>' : ''; /* a timeline: the active version has a lit dot and a small accent badge */
    return '<div class="dsw-ver' + (act ? ' on' : '') + '">'
      + (DSW.ren === v.id ? '<span class="dsw-vmain"><span class="dsw-vn"><input id="dsw-vname" value="' + esc(v.name) + '" maxlength="120" aria-label="Version name" autocomplete="off" spellcheck="false">' + tag + '</span><small>' + sub + '</small></span>'
        : vc ? '<button class="dsw-vmain" data-dsw="vset" data-v="' + esc(v.id) + '"' + (act ? ' aria-current="true"' : '') + ' title="' + (act ? 'Active version' : 'Make this the active version') + '"><span class="dsw-vn"><b>' + name + '</b>' + tag + '</span><small>' + sub + '</small></button>' : '<span class="dsw-vmain"><span class="dsw-vn"><b>' + name + '</b>' + tag + '</span><small>' + sub + '</small></span>')
      + '<button class="ib dsw-vm" data-dsw="vmenu" data-v="' + esc(v.id) + '" aria-label="Options for ' + name + '">' + I.more + '</button></div>'; };
  return top + '<h2 class="dsw-title">' + esc(t.title) + '</h2><div class="dsw-chips">' + chip('key', 'Key', dswKey(t.key)) + chip('bpm', 'BPM', t.bpm ? String(t.bpm) : '') + '</div>'
    + '<p class="dsw-tech">' + dswTech(t) + '</p><div class="dsw-player"><button class="rplay dsw-play" data-dsw="play" aria-label="' + (on ? 'Pause' : 'Play') + '"' + (dswReady(t) ? '' : ' disabled') + '>' + (on ? I.pause : I.play).replace(/width="16" height="16"/, 'width="22" height="22"') + '</button><div class="dsw-strip"><canvas class="dsw-wave" aria-label="Waveform"></canvas></div></div>'
    + '<h3 class="dsw-h">Versions</h3><div class="dsw-vlist">' + (U ? '<div class="dsw-ver dsw-upc"><span class="dsw-vmain"><b>' + esc(U.name) + '</b><small id="dswup">' + esc(dswUpTxt(U)) + '</small><i class="dsw-bar"><i style="width:' + Math.round(U.pct * 100) + '%"></i></i></span></div>' : '') + dswVers(t).slice().reverse().map(vcard).join('') + '</div>'
    + '<div class="dsw-foot">' + (vc ? '<button class="btn ghost dsw-wide" data-dsw="vadd"' + (U ? ' disabled' : '') + '>' + DSWI.plus + ' Add new version</button><input type="file" id="dsw-file" accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.aif,.aiff" hidden>' : '') + '<button class="btn dsw-wide" data-dsw="close">Done</button></div>';
}
const dswUpTxt = u => u.pct >= 1 ? 'Uploaded' : 'Uploading… ' + Math.round(u.pct * 100) + '% of ' + edBytes(u.size);
function dswEl() { let d = $('#dsw'); if (d) return d; d = document.createElement('div'); d.id = 'dsw'; d.hidden = true; document.body.appendChild(d);
  d.addEventListener('click', e => { if (e.target === d) return dswClose(); const b = e.target.closest('[data-dsw]'); if (b && !b.disabled) dswAct(b.dataset.dsw, b); });
  d.addEventListener('pointerdown', e => { const cv = e.target.closest('canvas.dsw-wave'); if (!cv || !DSW.t || !dswReady(DSW.t)) return; const r = cv.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (dswOn() && A.duration) { A.currentTime = f * A.duration; dswDraw(); return; } const T = colTracks(DSW.c); playCol(DSW.c, T.indexOf(DSW.t)).then(() => { const go = () => { if (A.duration) A.currentTime = f * A.duration; }; if (A.readyState >= 1) go(); else A.addEventListener('loadedmetadata', go, { once: true }); }); });
  d.addEventListener('change', e => { if (e.target.id === 'dsw-file') { const f = e.target.files[0]; e.target.value = ''; if (f) dswAddVersion(f); } });
  d.addEventListener('keydown', e => { const i = e.target; if (!/^dsw-(key|bpm|vname)$/.test(i.id || '')) return; if (e.key === 'Enter') { e.preventDefault(); dswCommit(i, true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.dataset.done = '1'; DSW.edit = DSW.ren = null; dswOpen(DSW.c, DSW.t, 'info'); } });
  d.addEventListener('focusout', e => { const i = e.target; if (/^dsw-(key|bpm|vname)$/.test(i.id || '')) dswCommit(i, false); });
  /* drop an audio file on the versions screen: a new version (not a new song in the project behind it) */
  d.addEventListener('dragover', e => { if (!(e.dataTransfer && [...e.dataTransfer.types].includes('Files'))) return; e.preventDefault(); e.stopPropagation(); if (DSW.screen === 'info' && dswVer()) { e.dataTransfer.dropEffect = 'copy'; d.classList.add('dsw-drop'); clearTimeout(DSW.dropT); DSW.dropT = setTimeout(() => d.classList.remove('dsw-drop'), 200); } else e.dataTransfer.dropEffect = 'none'; });
  d.addEventListener('drop', e => { if (!(e.dataTransfer && [...e.dataTransfer.types].includes('Files'))) return; e.preventDefault(); e.stopPropagation(); d.classList.remove('dsw-drop'); if (DSW.screen === 'info' && dswVer() && !DSW.up) { const f = [...e.dataTransfer.files][0]; if (f) dswAddVersion(f); } });
  return d; }
function dswOpen(c, t, sc) { if (!c || !t) return; if (DSW.t !== t) { DSW.ren = DSW.edit = null; } DSW.c = c; DSW.t = t; DSW.screen = sc || 'main'; const d = dswEl(), was = !d.hidden; d.hidden = false;
  d.innerHTML = '<div class="dsw-box' + (DSW.screen === 'main' ? '' : ' dsw-s') + (was ? '' : ' dsw-in') + '" role="dialog" aria-modal="true" aria-label="' + esc(t.title) + ' details">' + (DSW.screen === 'main' ? dswMain(c, t) : dswSub(c, t, DSW.screen)) + '</div>';
  dswLoad(t); dswDraw(); dswLoop(); const i = d.querySelector('#dsw-key, #dsw-bpm, #dsw-vname'); if (i) setTimeout(() => { i.focus(); i.select(); }, 30); }
function dswRe() { if (DSW.t && !$('#dsw').hidden) { const t = (st.cloud.tracks || []).find(x => x.id === DSW.t.id); if (t) dswOpen(DSW.c, t, DSW.screen); else dswClose(); } }
function dswClose() { const d = $('#dsw'); if (d) { d.hidden = true; d.innerHTML = ''; } DSW.t = null; DSW.ren = DSW.edit = null; }
function dswCommit(i, enter) { if (!i.isConnected || i.dataset.done || !DSW.t) return; const t = DSW.t, v = i.value.trim();
  if (i.id === 'dsw-key') { const k = dswKeyClean(v); if (k === null) { toast('Use a key like C, F# minor or Db major'); if (enter) return; } else if (k !== (t.key || '')) edOp({ op: 'setTrackMeta', trackId: t.id, fields: { key: k } }); }
  else if (i.id === 'dsw-bpm') { const n = Math.round(+v); if (v && !(n >= 20 && n <= 300)) { toast('BPM is a number from 20 to 300'); if (enter) return; } else if ((v ? n : 0) !== (+t.bpm || 0)) edOp({ op: 'setTrackMeta', trackId: t.id, fields: { bpm: v ? n : 0 } }); }
  else if (i.id === 'dsw-vname') { const o = (t.versions || []).find(x => x.id === DSW.ren); if (o && v && v !== o.name) edOp({ op: 'renameVersion', trackId: t.id, versionId: o.id, name: v.slice(0, 120) }); }
  i.dataset.done = '1'; DSW.edit = DSW.ren = null; if (enter) dswOpen(DSW.c, t, 'info'); else setTimeout(() => { if (i.isConnected) dswOpen(DSW.c, t, 'info'); }, 0); }
async function dswAddVersion(f) { const c = DSW.c, t = DSW.t, repl = DSW.repl, was = dswCur(t || {}); DSW.repl = false; if (!c || !t || !dswVer() || DSW.up) return; if (!isAudio(f)) return toast('Choose an audio file (MP3, WAV, FLAC, M4A or OGG)');
  const ci = st.cinfo; if (ci && ci.canUpload === false) return toast(ci.plan === 'trial' ? 'Your free cloud trial has ended. Choose a plan to continue uploading.' : 'Your cloud plan has ended. Choose a plan to continue uploading.');
  if (ci && ci.limit && ci.bytes + f.size > ci.limit) return toast('This file needs ' + edBytes(f.size) + ', but your cloud has ' + edBytes(Math.max(0, ci.limit - ci.bytes)) + ' available. Free up space or choose a larger plan.');
  const u = DSW.up = { id: edId(), tid: t.id, file: f, name: song(f.name) || f.name, size: f.size, ext: AUDIO_EXT.includes(extOf(f.name)) ? extOf(f.name) : 'mp3', pct: 0 }; dswRe();
  const paint = () => { const s = $('#dswup'), b = $('#dsw .dsw-bar i'); if (s) s.textContent = dswUpTxt(u); if (b) b.style.width = Math.round(u.pct * 100) + '%'; };
  try { const dur = await edDur(f); if (u.size > 40e6) { const tick = setInterval(paint, 300); try { await edBig(u); } finally { clearInterval(tick); } } else await edXhr(u, 'PUT', '/v1/cloud/file/' + encodeURIComponent(u.id), f, f.type || 'application/octet-stream', p => { u.pct = p; paint(); });
    (st.have = st.have || {})[u.id] = true; DSW.up = null;
    edOp({ op: 'addVersion', trackId: t.id, version: { id: u.id, name: u.name, ext: u.ext, dur, size: u.size, added: Date.now() } }); edOp({ op: 'setActiveVersion', trackId: t.id, versionId: u.id });
    toast(repl ? 'Replaced the audio for ' + t.title + '. ' + (was.orig ? 'Original' : was.name) + ' is kept under Versions.' : 'Version added: ' + u.name); api('/v1/cloud').then(x => { st.cinfo = x; }).catch(() => {}); dswRe(); if (st.proj) renderProject(st.proj); }
  catch (e) { DSW.up = null; report('web-version', e); toast(edErrText(e)); dswRe(); } }
async function dswLoad(t) { const k = tkey(t); if (DSW.pk[k] || DSW.peaks[k] || !dswReady(t)) return;
  DSW.peaks[k] = (async () => { await links([k]); const r = await fetch(st.clinks[k]); if (!r.ok) throw new Error('Error ' + r.status); const ab = await r.arrayBuffer(), u = new Uint8Array(ab), dv = new DataView(ab), s4 = o => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]), v = dswVers(t).find(x => x.id === k) || {}, f = { size: ab.byteLength, fmt: String(v.ext || t.ext || '').toUpperCase() };
    try { if (s4(0) === 'RIFF' && s4(8) === 'WAVE') { f.fmt = 'WAV'; let p = 12; while (p + 8 <= u.length) { const sz = dv.getUint32(p + 4, true); if (s4(p) === 'fmt ') { f.sr = dv.getUint32(p + 12, true); f.bits = dv.getUint16(p + 22, true); break; } p += 8 + sz + (sz & 1); } } else if (s4(0) === 'fLaC') { f.fmt = 'FLAC'; f.sr = (u[18] << 12) | (u[19] << 4) | (u[20] >> 4); f.bits = (((u[20] & 1) << 4) | (u[21] >> 4)) + 1; } } catch (e) { }
    DSW.info[k] = f; dswTechPaint(); const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext, buf = await new Ctx(1, 1, 44100).decodeAudioData(ab.slice(0));
    const N = 150, len = buf.length, per = Math.max(1, Math.floor(len / N)), d = buf.getChannelData(0), out = []; let mx = 0; for (let i = 0; i < N; i++) { let m = 0; const s0 = i * per, s1 = Math.min(len, s0 + per), sp = Math.max(1, Math.floor((s1 - s0) / 500)); for (let s = s0; s < s1; s += sp) { const x = d[s] < 0 ? -d[s] : d[s]; if (x > m) m = x; } out.push(m); if (m > mx) mx = m; }
    DSW.pk[k] = out.map(x => mx ? x / mx : 0); dswDraw(); })().catch(() => { DSW.pk[k] = null; });
}
function dswTechPaint() { const e = $('#dsw .dsw-tech'); if (e && DSW.t) e.innerHTML = dswTech(DSW.t); }
function dswDraw() { if (!DSW.t) return; const P = DSW.pk[tkey(DSW.t)], on = dswOn(), prog = on && A.duration ? Math.min(1, A.currentTime / A.duration) : 0;
  document.querySelectorAll('#dsw canvas.dsw-wave').forEach(cv => { const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1, w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (!w || !h) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = cv.getContext('2d'), cs = getComputedStyle(cv), base = cs.color, hi = cs.getPropertyValue('--on').trim() || base; x.clearRect(0, 0, w, h);
    if (!P) { x.globalAlpha = .5; x.fillStyle = base; x.fillRect(0, h / 2 - dpr, w, 2 * dpr); x.globalAlpha = 1; return; }
    const N = P.length, bw = w / N, gap = Math.max(1, bw * .28); for (let i = 0; i < N; i++) { const bh = Math.max(2 * dpr, P[i] * h * .92); x.fillStyle = (i + .5) / N <= prog ? hi : base; x.fillRect(i * bw + gap / 2, (h - bh) / 2, Math.max(1, bw - gap), bh); }
    if (on) { x.fillStyle = hi; x.fillRect(Math.min(w - 2 * dpr, prog * w), 0, 2 * dpr, h); } }); }
function dswLoop() { if (DSW.raf) return; let last = ''; const tick = () => { if (!DSW.t || $('#dsw').hidden) { DSW.raf = 0; return; } const on = dswOn(), k = on + ':' + Math.round((A.currentTime || 0) * 8) + ':' + A.paused;
  if (k !== last) { last = k; dswDraw(); ppPaint(); const dc = $('#dsw .dsw-disc'); if (dc) dc.classList.toggle('on', on && !A.paused); }
  DSW.raf = requestAnimationFrame(tick); }; DSW.raf = requestAnimationFrame(tick); }
async function dswCopyLink(t, c) { try { const r = await shwApi('GET', '/v1/shares?ref=' + encodeURIComponent(t.id) + '&kind=track'); if (r.share && !r.share.disabled) return shwCopy(r.share.url); } catch (e) { } openShareW('track', t.id, c.id); }
async function dswAct(a, b) { const c = DSW.c, t = DSW.t; if (!c || !t) return;
  if (a === 'daw') return dawSheet(t);
  if (a === 'close') return dswClose(); if (a === 'back') { DSW.edit = DSW.ren = null; return dswOpen(c, t, 'main'); } if (a === 'info' || a === 'insights' || a === 'notes') return dswOpen(c, t, a);
  if (a === 'share') return openShareW('track', t.id, c.id); if (a === 'copylink') return dswCopyLink(t, c);
  if (a === 'export') return downloadCol(c, [t]);
  if (a === 'play') { if (dswOn()) return A.paused ? A.play() : A.pause(); return playCol(c, colTracks(c).indexOf(t)); }
  if (a === 'queue') { await songQueue(c, t); return dswOpen(c, t, DSW.screen); }
  if (dswVer()) { /* versions (bh-trackmenu): on phones too */
    if (a === 'vset') { const id = b.dataset.v; if (id !== dswCur(t).id) { edOp({ op: 'setActiveVersion', trackId: t.id, versionId: id }); toast('Now using ' + (id === t.id ? 'Original' : (t.versions.find(v => v.id === id) || {}).name)); if (st.proj) renderProject(st.proj); } return dswOpen(c, t, 'info'); }
    if (a === 'vadd' || a === 'replace') { if (a === 'replace') dswOpen(c, t, 'info'); DSW.repl = a === 'replace'; const f = $('#dsw-file'); if (f) f.click(); return; } }
  if (!dswCan() && a !== 'vmenu') return;
  if (a === 'move') return songMove(c, t);
  if (a === 'dup') return songDupSheet(c, t);
  if (a === 'tools') { const T = colTracks(c), here = edDiscOf(c, t.id), rows = [{ label: 'Rename', icon: EI.pen, run: () => { dswClose(); edRename(c, t.id); } }];
    if ((c.discs || []).length > 1) edGroups(c, T, true).filter(g => g.id !== here).forEach(g => rows.push({ label: 'Move to ' + g.name, icon: I.cd, run: () => { edMoveDisc(c, t.id, g.id); dswRe(); } }));
    if ((c.tracks || []).includes(t.id)) rows.push({ label: 'Move to undesignated', icon: I.x, run: () => { dswClose(); cutsIn(c, t); } }, { label: 'Move to instrumentals', icon: PMI.link, run: () => { dswClose(); insIn(c, t); } }); /* bh-addlib, bh-instrumentals */
    return sheet(t.title, rows); }
  if (a === 'remove') { edOp({ op: 'removeTrack', colId: c.id, trackId: t.id }); toast('Removed ' + t.title + (ED.web ? '' : '. It stays in Songs on your computer.')); dswClose(); return renderProject(c.id); }
  if (a === 'chip') { DSW.edit = b.dataset.k; DSW.ren = null; return dswOpen(c, t, 'info'); }
  if (a === 'vmenu') { const v = dswVers(t).find(o => o.id === b.dataset.v); if (!v) return; const ed = dswVer() && !v.orig, rows = [];
    if (v.id === dswCur(t).id) rows.push({ label: 'Active version', icon: I.play, disabled: true }); else if (dswVer()) rows.push({ label: 'Make active', icon: I.play, run: () => dswAct('vset', { dataset: { v: v.id } }) });
    if (ed) rows.push({ label: 'Rename', icon: EI.pen, run: () => { DSW.ren = v.id; DSW.edit = null; dswOpen(c, t, 'info'); } });
    rows.push({ label: 'Export', icon: I.dl, run: async () => { try { await links([v.id]); if (!st.clinks[v.id]) throw new Error('This version has not been uploaded to the cloud'); toast('Downloading…'); await saveSong(v.id, (t.title + (v.orig ? '' : ' - ' + v.name)).replace(/[:*?"<>|/]/g, ''), v.ext || t.ext || 'mp3'); toast('Downloaded'); } catch (e) { toast(e.message || 'Download failed'); } } });
    if (ed) rows.push({ label: 'Delete', icon: EI.trash, danger: 1, run: () => sheet('Delete ' + v.name + '?', [{ label: 'Delete version', icon: EI.trash, run: () => { edOp({ op: 'deleteVersion', trackId: t.id, versionId: v.id }); toast('Version deleted'); dswOpen(c, t, 'info'); if (st.proj) renderProject(st.proj); } }, { label: 'Cancel', icon: I.x, run: () => {} }]) });
    return sheet(v.orig ? 'Original' : v.name, rows); } }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && DSW.t && $('#sheet').hidden && !/^dsw-/.test((e.target && e.target.id) || '')) dswClose(); });
addEventListener('resize', () => { if (DSW.t) dswDraw(); });
/* =================== end Song Details sheet (bh-details) =================== */
/* ===== link sharing (bh-share) =====================================================================
   The same share window as the desktop, on the same routes (/v1/shares). The web app shares what is already in
   your cloud: songs that are still only on your computer upload from the desktop app first.
   No template-literal syntax in here: this whole script sits inside one. */
I.share = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6h14v-6"/></svg>';
const SHW = { x: null };
async function shwApi(method, path, body) { const u = auth.currentUser; const r = await fetch(path, { method: method, headers: Object.assign({ Authorization: 'Bearer ' + await u.getIdToken() }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(function () { return {}; }); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j; }
function shwInfo(kind, id, cid) {
  const c = colOf(cid || id); if (!c) return null; const durOf = function (t) { const v = (t.versions || []).find(function (v) { return v.id === t.ver; }); return Math.round((v && v.dur) || t.dur || 0); };
  const item = function (t) { return { id: t.id, title: t.title || 'Untitled', key: tkey(t), dur: durOf(t) }; };
  if (kind === 'folder') return isFold(c) ? fShareInfo(c, item) : null; /* bh-folders */
  const base = { kind: kind, id: id, c: c, cover: c.cover ? 'art:' + c.cover : null, artist: (c.artists && c.artists[0]) || '' };
  if (kind === 'track') { const t = st.cloud.tracks.find(function (x) { return x.id === id; }); if (!t) return null; return Object.assign(base, { title: t.title || 'Untitled', artist: t.artist || base.artist, items: [item(t)] }); }
  const T = colTracks(c), G = discGroups(c, T); /* bh-sharepick: disc names, so a link can share some discs */
  return Object.assign(base, { title: c.name, items: T.map(function (t) { const g = G.length > 1 ? G.find(function (g) { return g.list.indexOf(t) >= 0; }) : null; return g ? Object.assign(item(t), { d: g.name }) : item(t); }) });
}
/* bh-sharepick: what to share. Whole project (it follows the project), some discs (they follow those discs) or a custom
   list in any order (it keeps its songs; songs taken out of the project drop out). Each choice is its own link; the server
   keeps the chosen part (sel) every time the project's songs are sent. Same as shrPick in the desktop app. */
const shwDiscs = I0 => Array.from(new Set(I0.items.map(function (i) { return i.d; }).filter(Boolean)));
function shwPick(I0, sel) { if (sel.mode === 'discs') return I0.items.filter(function (i) { return i.d && sel.discs.indexOf(i.d) >= 0; });
  return sel.ids.map(function (id) { return I0.items.find(function (i) { return i.id === id; }); }).filter(Boolean).map(function (x) { const y = Object.assign({}, x); delete y.d; return y; }); }
function shwPk(X, I0) { const P = X.pick || (X.pick = { discs: [], order: [], on: [], title: I0.title + ' (selection)' }), ids = I0.items.map(function (i) { return i.id; });
  P.order = P.order.filter(function (id) { return ids.indexOf(id) >= 0; }).concat(ids.filter(function (id) { return P.order.indexOf(id) < 0; })); return P; }
function shwSelNow(X, I0) { const P = shwPk(X, I0); if (X.mode === 'discs') { const d = shwDiscs(I0).filter(function (n) { return P.discs.indexOf(n) >= 0; }); return d.length ? { mode: 'discs', discs: d } : null; }
  const ids = P.order.filter(function (id) { return P.on.indexOf(id) >= 0; }); return ids.length ? { mode: 'custom', ids: ids } : null; }
const shwItemSig = items => JSON.stringify(items.map(function (i) { return [i.id, i.title, i.key, Math.round(i.dur || 0), i.d || '']; }));
const shwSelTxt = sh => (sh.sel.mode === 'discs' ? sh.sel.discs.join(', ') : 'Custom') + ' · ' + (sh.items || []).length + ((sh.items || []).length === 1 ? ' song' : ' songs');
const SHW_UP = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>', SHW_OK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>';
function shwSelPaint(X, I0) {
  const P = shwPk(X, I0), sel = shwSelNow(X, I0), want = sel ? shwPick(I0, sel) : [], dis = X.busy ? ' disabled' : '', box = function (on) { return '<span class="box">' + (on ? SHW_OK : '') + '</span>'; };
  const miss = want.filter(function (i) { return (X.need || []).indexOf(i.key) >= 0; }).length; let h = '';
  if (X.mode === 'discs') h += '<p class="lab">Discs to share</p><ul class="shw-pk">' + shwDiscs(I0).map(function (d) { const on = P.discs.indexOf(d) >= 0, n = I0.items.filter(function (i) { return i.d === d; }).length;
      return '<li class="' + (on ? 'on' : '') + '"><button class="pk" role="checkbox" aria-checked="' + on + '" data-shwa="pd" data-k="' + esc(d) + '">' + box(on) + '<b>' + esc(d) + '</b><small>' + n + (n === 1 ? ' song' : ' songs') + '</small></button></li>'; }).join('') + '</ul><p class="faint shw-hint">The link follows these discs: songs added to them later are shared too.</p>';
  else { const non = P.on.length;
    h += '<p class="lab">Title</p><input class="shw-in" id="shwst" maxlength="200" value="' + esc(P.title) + '" aria-label="Title of the shared list">'
      + '<div class="shw-pkbar"><p class="lab">Songs and order</p><small>' + (non ? non + (non === 1 ? ' song' : ' songs') + ' · ' : '') + '<button data-shwa="pall">' + (non === I0.items.length ? 'Clear' : 'Select all') + '</button></small></div>'
      + '<ol class="shw-pk">' + P.order.map(function (id, k) { const t = I0.items.find(function (i) { return i.id === id; }), on = P.on.indexOf(id) >= 0;
        return '<li class="' + (on ? 'on' : '') + '"><button class="pk" role="checkbox" aria-checked="' + on + '" data-shwa="pt" data-k="' + esc(id) + '">' + box(on) + '<b>' + esc(t.title) + '</b><small>' + (t.dur ? fmt(t.dur) : '') + '</small></button><button class="mv" data-shwa="up" data-k="' + esc(id) + '" aria-label="Move ' + esc(t.title) + ' up"' + (k ? '' : ' disabled') + '>' + SHW_UP + '</button><button class="mv" data-shwa="dn" data-k="' + esc(id) + '" aria-label="Move ' + esc(t.title) + ' down"' + (k < P.order.length - 1 ? '' : ' disabled') + '>' + SHW_UP.replace('m6 15 6-6 6 6', 'm6 9 6 6 6-6') + '</button></li>'; }).join('') + '</ol>'
      + '<p class="faint shw-hint">The link keeps these songs in this order. Songs taken out of the project drop out of it.</p>'; }
  if (miss) h += '<p class="shw-note">' + (miss === 1 ? '1 of these songs is' : miss + ' of these songs are') + ' still only on your computer. Open Compass Music Player there to upload ' + (miss === 1 ? 'it' : 'them') + ', then share.</p>';
  return h + '<button class="btn shw-big" style="margin-top:14px" data-shwa="mksel"' + (X.busy || !sel || miss ? ' disabled' : '') + '>' + (X.busy ? 'Creating link…' : sel ? 'Create link for ' + want.length + (want.length === 1 ? ' song' : ' songs') : X.mode === 'discs' ? 'Pick a disc' : 'Pick songs') + '</button>';
}
function shwLinksPaint(X) { const L = (X.links || []).filter(function (x) { return x.sel; }); if (!L.length) return ''; const dis = X.busy ? ' disabled' : '';
  return '<div class="shw-danger"><p class="lab" style="margin-top:0">Links for parts of this project</p>' + L.slice().reverse().map(function (x) { return '<div class="shw-ln' + (x.disabled ? ' off' : '') + '"><b>' + esc(x.title) + '</b><small>' + esc(shwSelTxt(x)) + ' · ' + (x.disabled ? 'Off' : esc(x.url.replace(/^https?:[/][/]/, ''))) + '</small><div class="shw-row2">'
    + (x.disabled ? '<button class="btn ghost" data-shwa="lon" data-k="' + x.id + '"' + dis + '>Turn on</button>' : '<button class="btn" data-shwa="lcopy" data-k="' + x.id + '">Copy link</button><button class="btn ghost shw-off" data-shwa="loff" data-k="' + x.id + '"' + dis + '>Turn off</button>') + '</div></div>'; }).join('') + '</div>'; }
const shwBtn = function (kind, id, cid, cls, label) { return '<button class="' + cls + '" data-shw="' + kind + '" data-id="' + esc(id) + '" data-cid="' + esc(cid || '') + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + I.share + '</button>'; };
async function openShareW(kind, id, cid) {
  if (!auth.currentUser) return signIn(); const I0 = shwInfo(kind, id, cid); if (!I0) return toast('There is nothing to share'); if (verified(I0.c)) return toast('Digital albums can’t be shared'); if (I0.c.mine && kind === 'folder') return toast('Album folders can’t be shared'); if (!I0.items.length) return toast('Add songs first');
  SHW.x = { kind: kind, id: id, cid: cid || id, share: undefined, need: null, busy: '', err: '', arm: '', mode: 'whole', pick: null, links: [] }; shwPaint();
  const X = SHW.x; try { const keys = Array.from(new Set(I0.items.map(function (i) { return i.key; }).concat(I0.cover ? [I0.cover] : [], (I0.groups || []).map(function (g) { return g.cover; }).filter(Boolean))));
    const r = await Promise.all([shwApi('GET', '/v1/shares?ref=' + encodeURIComponent(id) + '&kind=' + kind), shwApi('POST', '/v1/cloud/have', { keys: keys })]);
    const have = new Set(r[1].have || []); X.share = r[0].share; X.links = (r[0].shares || []).filter(function (x) { return x.sel; }); X.need = keys.filter(function (k) { return !have.has(k); });
    const audio = new Set(I0.items.map(function (i) { return i.key; })), audioOk = !X.need.some(function (k) { return audio.has(k); });
    if (X.share && audioOk) { const b = shwBody(I0, have); if (shwSig(X.share) !== shwSig(b)) X.share = (await shwApi('POST', '/v1/shares', b)).share; }
    for (const L of X.links) { if (L.disabled) continue; const want = shwPick(I0, L.sel); /* selection links follow the project too */
      if (want.length && !want.some(function (i) { return X.need.indexOf(i.key) >= 0; }) && shwItemSig(want) !== shwItemSig(L.items || [])) { try { Object.assign(L, (await shwApi('PUT', '/v1/shares/' + L.id, { items: I0.items })).share); } catch (e) { } } } }
  catch (e) { X.err = e.message; if (X.share === undefined) X.share = null; if (X.need === null) X.need = []; }
  if (SHW.x === X) shwPaint(); }
function shwBody(I0, have) { const ok = function (k) { return k && !(SHW.x && (SHW.x.need || []).indexOf(k) >= 0) ? k : null; }; /* a project cover not in the cloud is left out */
  return Object.assign({ kind: I0.kind, ref: I0.id, title: I0.title, artist: I0.artist, cover: I0.cover && (!have || have.has(I0.cover)) ? I0.cover : null, items: I0.items, skin: themePick() }, I0.kind === 'folder' ? { folder: { groups: I0.groups.map(function (g) { return Object.assign({}, g, { cover: ok(g.cover) }); }), icon: I0.icon } } : {}); }
async function shwDo(fn, msg) { const X = SHW.x; if (!X || X.busy) return; X.busy = 'y'; X.err = ''; shwPaint(); try { const r = await fn(); if (r && r.share) X.share = r.share; if (msg) toast(msg); } catch (e) { X.err = e.message; } X.busy = ''; if (SHW.x === X) shwPaint(); }
function shwCopy(url) { if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { toast('Press and hold the link to copy it'); }); else toast('Press and hold the link to copy it'); }
function shwPaint() {
  const X = SHW.x, s = $('#sheet'); if (!X) { s.hidden = true; return; } const I0 = shwInfo(X.kind, X.id, X.cid); if (!I0) return; const sh = X.share, n = I0.items.length, dis = X.busy ? ' disabled' : '';
  const missing = (X.need || []).filter(function (k) { return I0.items.some(function (i) { return i.key === k; }); }).length;
  let h = '<div class="shw"><div class="grab"></div><div class="shw-head">' + (X.kind === 'folder' ? fArt(I0.c, 'shw-cov') : '<span class="shw-cov" style="' + colArt(I0.c) + '"></span>') + '<div><b>Share ' + (X.kind === 'folder' ? 'folder' : X.kind === 'project' ? 'project' : 'song') + '</b><span>' + esc(I0.title) + '</span><small>' + esc([X.kind === 'folder' ? 'Folder · ' + I0.groups.length + (I0.groups.length === 1 ? ' project · ' : ' projects · ') + n + (n === 1 ? ' song' : ' songs') : X.kind === 'project' ? n + (n === 1 ? ' song' : ' songs') : 'Song', I0.artist].filter(Boolean).join(' · ')) + '</small></div><button class="ib" data-shwx="1" aria-label="Close">' + I.x + '</button></div>';
  const disc = X.kind === 'project' && shwDiscs(I0).length > 1; if (X.mode === 'discs' && !disc) X.mode = 'whole';
  if (sh !== undefined && X.kind === 'project') h += '<p class="lab" style="margin-top:4px">What to share</p><div class="rolechips' + (disc ? ' n3' : '') + '">' + [['whole', 'Whole project']].concat(disc ? [['discs', 'Discs']] : [], [['custom', 'Custom']]).map(function (m) { return '<button class="chip' + (X.mode === m[0] ? ' on' : '') + '" data-shwa="mode" data-k="' + m[0] + '" aria-pressed="' + (X.mode === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>';
  if (sh === undefined) h += '<p class="shw-p faint">Checking your cloud…</p>';
  else if (X.kind === 'project' && X.mode !== 'whole') h += shwSelPaint(X, I0);
  else if (!sh) h += '<p class="shw-p">Anyone with the link can listen in any browser, on any phone or computer.</p>' + (missing && X.kind === 'folder' ? '<p class="shw-note">' + fNeedTxt(I0, X.need) + ' Open Compass Music Player on your computer to upload ' + (missing === 1 ? 'it' : 'them') + ', then share.</p>' : missing ? '<p class="shw-note">' + (n === 1 ? 'This song is' : missing === n ? 'These songs are' : missing === 1 ? '1 of these songs is' : missing + ' of these songs are') + ' still only on your computer. Open Compass Music Player there to upload ' + (missing === 1 ? 'it' : 'them') + ', then share.</p>' : '<button class="btn shw-big" data-shwa="make"' + dis + '>' + (X.busy ? 'Creating link…' : 'Create link') + '</button>');
  else {
    h += '<p class="lab">Link</p><div class="shw-link' + (sh.disabled ? ' off' : '') + '"><code>' + esc(sh.url.replace(/^https?:[/][/]/, '')) + '</code></div>'
      + '<div class="shw-row2"><button class="btn shw-big" data-shwa="copy"' + (sh.disabled ? ' disabled' : '') + '>Copy link</button>' + (navigator.share && !sh.disabled ? '<button class="btn ghost shw-big" data-shwa="send">Send…</button>' : '') + '</div>'
      + (sh.disabled ? '<div class="shw-note"><b>This link is off.</b> Anyone who opens it sees “This link is off”. <button class="btn ghost" data-shwa="on"' + dis + '>Turn on</button></div>' : '')
      + '<p class="lab">Who has access</p><div class="rolechips"><button class="chip' + (sh.requireAccount ? '' : ' on') + '" data-shwa="anyone"' + dis + '>Anyone with the link</button><button class="chip' + (sh.requireAccount ? ' on' : '') + '" data-shwa="signed"' + dis + '>Only people signed in</button></div>'
      + '<div class="shw-set"><span><b>Allow downloads</b><small>Listeners can save the ' + (n === 1 ? 'audio file' : 'audio files') + '.</small></span><button class="shw-sw" role="switch" aria-checked="' + !!sh.allowDownload + '" aria-label="Allow downloads" data-shwa="dl"' + dis + '><i></i></button></div>'
      + '<div class="shw-set"><span><b>Let people add to their library</b><small>Signed-in listeners can copy ' + (n === 1 ? 'the song' : 'the songs') + ' (with details and DAW file names) into their own Compass Music Player.</small></span><button class="shw-sw" role="switch" aria-checked="' + !!sh.allowAdd + '" aria-label="Let people add to their library" data-shwa="add"' + dis + '><i></i></button></div>'
      + '<div class="shw-set"><span><b>' + (sh.plays || 0) + (sh.plays === 1 ? ' play' : ' plays') + '</b><small>Since the link was created.</small></span>' + (sh.disabled ? '' : '<a class="btn ghost" href="' + esc(sh.url) + '" target="_blank" rel="noopener">Open page</a>') + '</div>'
      + '<div class="shw-row2 shw-danger"><button class="btn ghost" data-shwa="reset"' + dis + '>' + (X.arm === 'reset' ? 'Tap again to reset' : 'Reset link') + '</button>' + (sh.disabled ? '' : '<button class="btn ghost shw-off" data-shwa="off"' + dis + '>' + (X.arm === 'off' ? 'Tap again to turn off' : 'Disable link') + '</button>') + '</div>'
      + '<p class="faint shw-hint">Reset makes a new link and the old one stops working. Disable turns the link off until you turn it back on.</p>';
  }
  if (X.err) h += '<p class="msg bad">' + esc(X.err) + '</p>';
  if (sh !== undefined && X.kind === 'project') h += shwLinksPaint(X);
  const sy = s.firstChild ? s.firstChild.scrollTop : 0; s.hidden = false; s.innerHTML = h + '</div>'; if (s.firstChild) s.firstChild.scrollTop = sy;
  const ti = $('#shwst'); if (ti) ti.oninput = function () { shwPk(X, I0).title = ti.value; };
  s.onclick = function (e) { if (e.target === s || e.target.closest('[data-shwx]')) { SHW.x = null; s.hidden = true; return; } const b = e.target.closest('[data-shwa]'); if (b) shwAct(b.dataset.shwa, b); };
}
function shwAct(a, el) {
  const X = SHW.x; if (!X) return; const sh = X.share, I0 = shwInfo(X.kind, X.id, X.cid), k = el && el.dataset.k;
  if (a === 'mode') { X.mode = k; X.err = ''; return shwPaint(); } /* bh-sharepick */
  if (['pd', 'pt', 'pall', 'up', 'dn'].indexOf(a) >= 0) { const P = shwPk(X, I0), tog = function (A, v) { const i = A.indexOf(v); if (i >= 0) A.splice(i, 1); else A.push(v); };
    if (a === 'pd') tog(P.discs, k); if (a === 'pt') tog(P.on, k); if (a === 'pall') P.on = P.on.length === I0.items.length ? [] : I0.items.map(function (i) { return i.id; });
    if (a === 'up' || a === 'dn') { const i = P.order.indexOf(k), j = i + (a === 'up' ? -1 : 1); if (i < 0 || j < 0 || j >= P.order.length) return; P.order.splice(j, 0, P.order.splice(i, 1)[0]); }
    shwPaint(); if (a === 'up' || a === 'dn') { const b = document.querySelector('#sheet [data-shwa="' + a + '"][data-k="' + CSS.escape(k) + '"]'); if (b && !b.disabled) b.focus(); } return; }
  if (a === 'mksel') { const sel = shwSelNow(X, I0); if (!sel) return; const title = sel.mode === 'custom' ? (shwPk(X, I0).title.trim() || I0.title + ' (selection)') : I0.title + ' (' + sel.discs.join(', ') + ')';
    return shwDo(async function () { const b = Object.assign(shwBody(I0, new Set(X.need.indexOf(I0.cover) < 0 && I0.cover ? [I0.cover] : [])), { title: title, sel: sel }); const r = await shwApi('POST', '/v1/shares', b); X.links = X.links.concat([r.share]); shwCopy(r.share.url); }); }
  if (a === 'lcopy' || a === 'loff' || a === 'lon') { const L = X.links.find(function (x) { return x.id === k; }); if (!L) return; if (a === 'lcopy') return shwCopy(L.url);
    return shwDo(async function () { Object.assign(L, (await (a === 'loff' ? shwApi('DELETE', '/v1/shares/' + L.id) : shwApi('PUT', '/v1/shares/' + L.id, { disabled: false }))).share); }, a === 'loff' ? 'Link turned off.' : 'Link turned on.'); }
  if (a === 'make') return shwDo(async function () { const r = await shwApi('POST', '/v1/shares', shwBody(I0, new Set(I0.items.map(function (i) { return i.key; }).concat(X.need.indexOf(I0.cover) < 0 && I0.cover ? [I0.cover] : [])))); shwCopy(r.share.url); return r; });
  if (!sh) return;
  if (a === 'copy') return shwCopy(sh.url);
  if (a === 'send') return navigator.share({ title: I0.title, url: sh.url }).catch(function () {});
  if (a === 'anyone' || a === 'signed') return shwDo(function () { return shwApi('PUT', '/v1/shares/' + sh.id, { requireAccount: a === 'signed' }); }, a === 'signed' ? 'Only signed-in users can listen.' : 'Anyone with the link can listen.');
  if (a === 'add') return shwDo(function () { return shwApi('PUT', '/v1/shares/' + sh.id, { allowAdd: !sh.allowAdd }); }, sh.allowAdd ? 'People can’t add it to their library now' : 'Signed-in listeners can add it to their library'); /* bh-addlib */
  if (a === 'dl') return shwDo(function () { return shwApi('PUT', '/v1/shares/' + sh.id, { allowDownload: !sh.allowDownload }); }, sh.allowDownload ? 'Downloads are off' : 'Listeners can download.');
  if (a === 'on') return shwDo(function () { return shwApi('PUT', '/v1/shares/' + sh.id, { disabled: false }); }, 'Link turned on.');
  if (a === 'reset' || a === 'off') { if (X.arm !== a) { X.arm = a; shwPaint(); setTimeout(function () { if (X.arm === a) { X.arm = ''; shwPaint(); } }, 4000); return; } X.arm = '';
    return shwDo(function () { return a === 'off' ? shwApi('DELETE', '/v1/shares/' + sh.id) : shwApi('POST', '/v1/shares/' + sh.id + '/reset'); }, a === 'off' ? 'Link turned off.' : 'New link created. The previous link no longer works.'); }
}
document.addEventListener('click', function (e) { const b = e.target.closest && e.target.closest('[data-shw]'); if (b) { e.stopPropagation(); openShareW(b.dataset.shw, b.dataset.id, b.dataset.cid); } }, true);
/* ===== end of link sharing ===== */

/* ---------- playback ---------- */
function openItem(x) { if (x.kind === 'dig') { st.open = x.id; st.proj = null; } else if (x.kind === 'folder') { st.folder = x.id; } else if (x.kind === 'col') { st.proj = x.id; st.open = null; } render(); V.scrollTop = 0; }
function playItem(x) { if (x.kind === 'dig') { const t = st.mine.find(m => m.release === x.id); if (sealedT(t)) return openItem(x); /* sealed: its page, with Open album */ if (t) playAlbum(t, 0); } else if (x.kind === 'col') { const c = colOf(x.id); if (c) playCol(c, 0, true); } else if (x.kind === 'folder') { const f = colOf(x.id); if (f) playFolder(f); } }
function sealedStop(t, e) { if (e && e.sealed && t) t.redeemed = null; if (!sealedT(t)) return false; st.open = t.release; st.proj = null; render(); V.scrollTop = 0; toast('Open this album first'); return true; } /* a sealed copy: its page, where Open album is */
async function albumQ(t) { if (Q.rel !== t.release) { const r = await api('/v1/stream', { release: t.release }); Q = { rel: t.release, t: { title: t.title, artist: t.artist, art: "background-image:url('" + coverUrl(t.release) + "')", cover: location.origin + coverUrl(t.release) }, list: t.files.filter(n => !isImg(n)).map((n, k) => ({ n: song(n), url: r.urls[n], file: n, id: 'r:' + t.release + ':' + k })), i: -1 }; } }
async function playAlbum(t, i) { if (sealedStop(t)) return; if (hubDrive() && !HUB.here) { const L = t.files.filter(n => !isImg(n)); hubCtl('play', { colId: 'r:' + t.release, trackIds: L.map((n, k) => 'r:' + t.release + ':' + k), index: i }); return; } /* bh-connect2: another device is the player */ try { await albumQ(t); playAt(i); } catch (e) { if (!sealedStop(t, e)) toast(e.message); } }
async function playCol(c, i, whole) { if (whole || !(i >= 0)) i = albFirst(c); const t0 = colTracks(c)[i]; { const sd = t0 && soloOf(c, t0.id); if (sd) { const g = edGroups(c, colTracks(c), true).find(x => x.id === sd.id), ids = g.list.map(t => t.id); return playIds(c, ids, ids.indexOf(t0.id), 'pd:' + c.id + ':' + sd.id, c.name + ' · ' + g.name); } } /* bh-instrumentals: a disc off album playback plays alone */
  if (hubDrive() && !HUB.here) { const A0 = albT(c); hubCtl('play', { colId: c.id, trackIds: A0.map(t => t.id), index: Math.max(0, A0.indexOf(t0)) }); return; } /* bh-connect: another device is the player */ try { { const T0 = colTracks(c); if (Q.rel === 'p:' + c.id && T0[i]) { const j = Q.list.findIndex(x => x.k === tkey(T0[i])); if (j >= 0) return playAt(j); } } /* same project: no network trip, instant */ const T = albT(c), have = st.have || {}, rl = relayable(c), R = T.filter(t => have[tkey(t)] !== false || rl); if (!R.length) return toast(onlyOnMsg()); await plinks(R.map(tkey));
  Q = { rel: 'p:' + c.id, t: { title: c.name, artist: (c.artists && c.artists[0]) || '', art: colArt(c), cover: (st.clinks || {})['art:' + c.cover] || '' }, list: R.map(t => ({ n: t.title, k: tkey(t), id: t.id, url: have[tkey(t)] === false ? null : st.plinks[tkey(t)], relay: have[tkey(t)] === false, ext: t.ext })), i: -1 }; if (t0 && R.indexOf(t0) < 0 && R.length) toast(onlyOnMsg() + ' ' + R[0].title + ' plays first.'); /* owner: it looked like it played the wrong disc */ playAt(Math.max(0, R.indexOf(t0))); } catch (e) { toast(e.message); } }
/* like Spotify / Apple Music: tapping the song that's playing starts it over at once (no reload); the page never rebuilds, only the playing row's highlight moves */
/* the Compass disc mark as a mask, filled with polished silver (the song's CD in the Details sheet) */
const cmarkMask = () => cmarkMask.v || (cmarkMask.v = "url('data:image/svg+xml," + encodeURIComponent(I.mp.replace(/<svg [^>]*?viewBox/, '<svg xmlns="http://www.w3.org/2000/svg" viewBox').replace(/currentColor/g, '#000').replace(/stroke-width="[0-9.]+"/, 'stroke-width="9.5"')) + "')");
function nudgeRow(el) { if (el && el.classList && el.classList.contains('pw-row')) return; if (!el || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return; el.animate([{ transform: 'none' }, { transform: 'translateX(3px)' }, { transform: 'translateX(-1.5px)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' }); } /* only the song that just started moves, a little (same as the desktop) */
/* the album or project page's big key: Pause while this page's music plays, Play otherwise (like Apple Music / Spotify) */
const pageLive = () => Q.i >= 0 && !!Q.list[Q.i] && ((st.open && Q.rel === st.open) || (st.proj && Q.rel === 'p:' + st.proj));
function paintPw() { ppPaint(); } /* rule: a page's main play key always shows the playback state (ppPaint) */
function paintPl() { ppPaint(); apPaint(); }
/* Library cards: the play key shows Pause while that album or project plays */
const cardRel = k => { const i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1); return kind === 'dig' ? id : kind === 'folder' ? 'f:' + id : 'p:' + id; };
function paintCards() { ppPaint(); }
/* ---------- play keys (web and phone): ONE helper paints every play button from the player's state ----------
   PPM lists the keys: a selector, and whether that button's song is the one playing now. ppPaint flips each: the play or pause icon,
   the Play or Pause word in its label and title, and .pp-live (the playing look). It runs on play, pause, end and track change
   (the audio elements, ppSoon) and after any page is drawn (the observer below), so no page paints its own keys. */
const ppOn = f => { try { return !!f(); } catch (e) { return null; } }; /* null: not known yet (the script is still loading) */
const PPM = [
  ['.msb-p', b => { const x = b.closest('.msb'); return !!x && !!MSB.a && MSB.id === x.dataset.msb && !MSB.a.paused; }],
  ['.stm-pl', b => !!MSB.a && MSB.id === b.dataset.k && !MSB.a.paused],
  ['[data-playk]', b => Q.i >= 0 && !A.paused && cardRel(b.dataset.k) === Q.rel],
  ['#pwplay, #pl', () => pageLive() && !A.paused],
  ['#cdpp', () => Q.rel === cdD.rel && Q.i >= 0 && !A.paused],
  ['[data-fplay]', b => Q.i >= 0 && !A.paused && Q.rel === 'f:' + b.dataset.fplay],
  ['#applay', () => Q.i >= 0 && !A.paused && Q.rel === 'a:' + st.artist],
  ['[data-apk]', b => Q.i >= 0 && !A.paused && Q.rel === b.dataset.apk],
  ['[data-apkr]', b => { const ar = st.artC && st.artC[st.artist], t = ar && ar.data && (ar.data.top || [])[+b.dataset.apkr], cur = Q.i >= 0 ? Q.list[Q.i] : null, rel = 'a:' + st.artist; return !A.paused && !!cur && !!t && cur.file === t.song && (Q.rel === rel ? cur.rel === t.release : Q.rel === t.release); }],
  ['.dsw-play', () => dswOn() && !A.paused],
  ['.wm-ap[data-wm="play"]', b => !!WA.a && WA.id === b.dataset.k && !WA.a.paused],
];
const PPSEL = PPM.map(x => x[0]).join(',');
function ppPaint(root) {
  for (const [sel, f] of PPM) for (const b of root ? [...(root.matches(sel) ? [root] : []), ...root.querySelectorAll(sel)] : document.querySelectorAll(sel)) { const live = ppOn(() => f(b)); if (live === null) continue;
    if (b.dataset.pp === (live ? '1' : '0') && b.classList.contains('pp-live') === live) continue;
    b.dataset.pp = live ? '1' : '0'; b.dataset.on = String(live); b.classList.toggle('pp-live', live);
    const sv = b.querySelector('svg'), pa = sv && sv.querySelector('path'), d = pa ? pa.getAttribute('d') : '', k = sv && sv.querySelector('rect') ? 'pause' : d === 'M7 4.5v15l13-7.5z' ? 'play' : d === 'M8 5v14M16 5v14' ? 'pause' : ''; /* only a play or pause icon changes */
    if (k && k !== (live ? 'pause' : 'play')) { const t = document.createElement('div'); t.innerHTML = b.classList.contains('wm-ap') ? wi(live ? 'pause' : 'play', +sv.getAttribute('width') || 18) : live ? I.pause : I.play; const n = t.firstElementChild; if (n) { n.setAttribute('width', sv.getAttribute('width') || '20'); n.setAttribute('height', sv.getAttribute('height') || '20'); sv.replaceWith(n); } }
    for (const a of ['aria-label', 'title']) { const v = b.getAttribute(a); if (v && (v.indexOf('Play') === 0 || v.indexOf('Pause') === 0)) b.setAttribute(a, (live ? 'Pause' : 'Play') + v.slice(v.indexOf('Pause') === 0 ? 5 : 4)); } }
}
let ppQ = 0, ppR = [], ppAll = false; const ppSoon = root => { if (root) ppR.push(root); else ppAll = true; if (!ppQ) ppQ = requestAnimationFrame(() => { ppQ = 0; const r = ppR, all = ppAll; ppR = []; ppAll = false; if (all) return ppPaint(); for (const n of r) if (n.isConnected) ppPaint(n); }); }; /* a page just drawn: only the new nodes; an audio event: the whole page */
new MutationObserver(ms => { for (const x of ms) for (const n of x.addedNodes) if (n.nodeType === 1 && (n.matches(PPSEL) || n.querySelector(PPSEL))) ppSoon(n); }).observe(document.body, { childList: true, subtree: true });
function markPlaying(nudge) { paintCards(); const on = Q.i >= 0 && Q.list[Q.i]; V.querySelectorAll('.songs li.on, .pw-row.on').forEach(x => x.classList.remove('on', 'paused')); if (!on) return; let el = null;
  if (st.open && Q.rel === st.open) { const b = V.querySelector('.songs [data-song="' + Q.i + '"]'); el = b && b.closest('li'); }
  else if (st.proj && Q.rel === 'p:' + st.proj) { const c = colOf(st.proj), T = c ? colTracks(c) : [], j = T.findIndex(t => tkey(t) === on.k); if (j >= 0) { const b = V.querySelector('.songs [data-ps="' + j + '"]'); el = (b && b.closest('li')) || V.querySelector('.pw-row[data-tid="' + CSS.escape(T[j].id) + '"]'); } }
  if (!el && Q.rel) el = [...V.querySelectorAll('[data-qrel]')].find(r => r.dataset.qrel === Q.rel && r.dataset.qk === on.k) || null; /* bh-instrumentals: a drawer, a solo disc, Library › Undesignated */
  V.querySelectorAll('[data-qrel].on').forEach(x => { if (x !== el) x.classList.remove('on', 'paused'); });
  if (el) { el.classList.add('on'); el.classList.toggle('paused', A.paused); if (nudge) nudgeRow(el); } paintPl(); }
function restartNow() { A.currentTime = 0; if (A.paused) A.play().catch(() => {}); mini(); markPlaying(true); cdRefresh(); }
function playAt(i) { if (i < 0 || i >= Q.list.length) return; { const x = Q.list[i]; if (x.relay && !x.url) { Q.i = i; mini(); relayUrl(x.k, x.n).then(u => { x.url = u; if (Q.list[Q.i] === x) { A.src = u; A.play().catch(() => {}); mini(); if (st.open || st.proj) markPlaying(true); } }).catch(e => toast(e.message)); return; } } /* bh-connect: only on your computer */ if (i === Q.i && A.src && A.readyState > 0) { if (A.paused) { A.play().catch(() => {}); return; } return restartNow(); } /* like the desktop: the paused song resumes, the playing song starts over */ Q.i = i; A.src = Q.list[i].url; A.play().catch(() => {}); mini(); if (st.open || st.proj) markPlaying(true); cdRefresh();
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: Q.list[i].n, artist: Q.t.artist, album: Q.t.title, artwork: Q.t.cover ? [{ src: Q.t.cover, sizes: '512x512' }] : [] }); navigator.mediaSession.setActionHandler('nexttrack', () => playAt(Q.i + 1)); navigator.mediaSession.setActionHandler('previoustrack', () => playAt(Q.i - 1));
    const H = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch (e) { } }; H('play', () => A.play()); H('pause', () => A.pause());
    H('seekto', d => { if (d && d.seekTime != null) A.currentTime = d.seekTime; }); H('seekbackward', d => { A.currentTime = Math.max(0, A.currentTime - ((d && d.seekOffset) || 10)); }); H('seekforward', d => { A.currentTime = Math.min(A.duration || 0, A.currentTime + ((d && d.seekOffset) || 10)); }); } if (!$('#np').hidden) npPaint(true); }
function mini() { const m = $('#mini'); if (hubRemote()) return hubPaint(); /* bh-connect: another device plays */ if (Q.i < 0 || !Q.list[Q.i]) { m.hidden = true; return; } m.hidden = false; m.classList.toggle('live', !A.paused); pbQueue();
  const key = Q.i + '|' + Q.list[Q.i].n + '|' + (Q.list[Q.i].art || Q.t.art); // same song: only swap the play/pause icon, nothing redraws
  if (m.dataset.k === key && $('#mp')) { if ($('#mp').dataset.s !== String(A.paused)) { $('#mp').innerHTML = A.paused ? I.play : I.pause; $('#mp').dataset.s = String(A.paused); } mwPaint(); return; }
  m.dataset.k = key;
  m.innerHTML = miniHTML({ art: Q.list[Q.i].art || Q.t.art, title: Q.list[Q.i].n, sub: [Q.t.title, Q.t.artist].filter(Boolean).join(' · ') }); $('#mp').dataset.s = String(A.paused); $('#mp').innerHTML = A.paused ? I.play : I.pause; /* bh-playerbar: the waveform pill on wide screens, the compact pill on phones */
  $('#mp').onclick = () => A.paused ? A.play() : A.pause(); $('#mn').onclick = () => playAt(Q.i + 1); $('#mt').onclick = openNP; m.querySelector('.ring').onclick = openNP; $('#mdev').onclick = hubSheet; miniWire(m); }
const curDisc = () => Q.rel && Q.rel.startsWith('a:') ? discFor('dig:' + ((Q.list[Q.i] || {}).rel || '')) : Q.rel && Q.rel.startsWith('p:') ? discFor('col:' + Q.rel.slice(2)) : discFor('dig:' + Q.rel);
function openNP() { if (Q.i < 0 && !hubRemote()) return; /* wide screens never show Now Playing (owner: "This screen is dead"): the playing project or album page instead; phones keep it */
  if (PBW.wide.matches) { const R = hubRemote(), cid = R && R.s.colId ? String(R.s.colId) : '', r = R ? (cid.startsWith('r:') ? cid.slice(2) : cid ? 'p:' + cid : '') : Q.rel || '', go = x => { if (st.acct) st.acct = false; try { cdHide(); } catch (e) { } if (st.tab !== 'library') st.tab = 'library'; return openItem(x); };
    if (/^[pf]:/.test(r) && colOf(r.slice(2))) return go({ kind: r[0] === 'f' ? 'folder' : 'col', id: r.slice(2) }); if (r && !/^[pfh]:/.test(r) && (st.mine || []).some(t => t.release === r)) return go({ kind: 'dig', id: r });
    if (R) hubSheet(); return; } const n = $('#np'); n.hidden = false; n._i = null; npPaint(true); } /* opening never slides */
function npPaint(full) { const n = $('#np'); if (!n.hidden && hubRemote()) return hubPaint(); if (n.dataset.remote) { n.dataset.remote = ''; full = true; } if (n.hidden || Q.i < 0 || !Q.list[Q.i]) return; const d = A.duration || 0, t = A.currentTime || 0;
  if (full || !n.firstChild) { n.innerHTML = '<div class="nptop"><button class="ib" id="npx" aria-label="Close">' + I.chevL.replace('m15 5-7 7 7 7', 'm5 9 7 7 7-7') + '</button><small>Now playing</small><button class="rkey cdk npcd" id="npcd" aria-label="CD Player" title="CD Player">' + I.mp.replace(/width="\\d+" height="\\d+"/, 'width="20" height="20"') + '<span>CD</span></button></div><div class="np-stage" id="npstage"><span class="npart" id="npart" style="' + (Q.list[Q.i].art || Q.t.art) + '"></span></div><h2 id="npn"></h2><p id="npa"></p>' + pbxHTML('npb') + tlHTML('nptl') + '<div class="npx"><button class="btn ghost" id="npdev">' + DEVI + ' Devices</button><button class="btn ghost" id="npdl">' + I.dl + ' Download song</button></div>';
    np3d($('#npart')); npSwipe(); $('#npdev').onclick = hubSheet;
    $('#npx').onclick = () => { n.hidden = true; n.innerHTML = ''; }; $('#npcd').onclick = () => { n.hidden = true; n.innerHTML = ''; openCD(curDisc()); };
    tlWire($('#nptl')); pbMarks(); /* bh-playerbar: the keys are data-pb */
    $('#npdl').onclick = () => { const it = Q.list[Q.i]; if (it.k) return saveSong(it.k, safeName(it.n || 'song'), it.ext).then(() => toast('Downloaded')).catch(e => toast(e.message)); /* bh-stream: the original, never the streaming copy */ saveFile(it.url, it.file ? it.file.split(/[\\/]/).pop() : (it.n || 'song').replace(/[\\/:*?"<>|]/g, '') + '.' + (it.ext || 'mp3')).then(() => toast('Downloaded')).catch(e => toast(e.message)); }; }
  if (n._i != null && n._i !== Q.i) { const dir = Q.i > n._i ? 1 : -1, was = n._i; n._i = Q.i; if (n._swipedTo === Q.i) n._swipedTo = null; else { n._swipedTo = null; npSlide(dir, was); } } n._i = Q.i;
  $('#npn').textContent = Q.list[Q.i].n; $('#npa').textContent = [Q.t.artist, Q.t.title].filter(Boolean).join(' · '); { const pp = n.querySelector('.npb .pp'), h = A.paused ? I.play : I.pause; if (pp.innerHTML !== h) pp.innerHTML = h; }
  tlSet($('#nptl'), t, d); }
/* owner: swipe the cover to the next or previous song (it follows the finger, the neighbour's cover comes in from the side); the same slide plays when a song ends or Next/Previous is pressed */
const npArt = i => (Q.list[i] && (Q.list[i].art || Q.t.art)) || '';
function npGhost(a, artStyle) { const g = document.createElement('span'); g.className = 'npart np-ghost'; g.setAttribute('style', artStyle); a.parentNode.appendChild(g); return g; }
function npSlide(dir, was) { const a = $('#npart'); if (!a || a.classList.contains('np3d') || matchMedia('(prefers-reduced-motion: reduce)').matches) { if (a && !a.classList.contains('np3d')) a.setAttribute('style', npArt(Q.i)); return; }
  const w = a.offsetWidth + 28, g = npGhost(a, npArt(was)); a.setAttribute('style', npArt(Q.i)); a.style.transition = g.style.transition = 'none'; a.style.transform = 'translateX(' + dir * w + 'px)'; g.style.transform = 'translateX(0)';
  requestAnimationFrame(() => requestAnimationFrame(() => { a.style.transition = g.style.transition = 'transform .32s cubic-bezier(.2,.8,.2,1)'; a.style.transform = 'translateX(0)'; g.style.transform = 'translateX(' + -dir * w + 'px)'; setTimeout(() => { g.remove(); a.style.transition = a.style.transform = ''; }, 360); })); }
function npSwipe() { const st0 = $('#npstage'); if (!st0) return; let x0 = null, y0 = 0, dx = 0, g = null, to = -1, t0 = 0;
  const a = () => $('#npart'), clear = () => { if (g) g.remove(); g = null; to = -1; };
  st0.onpointerdown = e => { const el = a(); if (!el || el.classList.contains('np3d') || Q.i < 0) return; x0 = e.clientX; y0 = e.clientY; dx = 0; t0 = performance.now(); el.style.transition = 'none'; try { st0.setPointerCapture(e.pointerId); } catch (er) { } };
  st0.onpointermove = e => { if (x0 == null) return; const el = a(); dx = e.clientX - x0; if (Math.abs(e.clientY - y0) > Math.abs(dx) + 12 && !g) { x0 = null; el.style.transform = ''; return; }
    const want = dx < 0 ? Q.i + 1 : Q.i - 1, ok = want >= 0 && want < Q.list.length, w = el.offsetWidth + 28, d = ok ? dx : dx / 3;
    if (ok && to !== want) { clear(); to = want; g = npGhost(el, npArt(want)); g.style.transition = 'none'; } else if (!ok) clear();
    el.style.transform = 'translateX(' + d + 'px)'; if (g) g.style.transform = 'translateX(' + (d + (dx < 0 ? w : -w)) + 'px)'; };
  st0.onpointerup = st0.onpointercancel = () => { if (x0 == null) return; x0 = null; const el = a(), w = el.offsetWidth + 28, fast = Math.abs(dx) > 40 && performance.now() - t0 < 260, go = g && to >= 0 && (Math.abs(dx) > w * .28 || fast);
    const T = 'transform .28s cubic-bezier(.2,.8,.2,1)'; el.style.transition = T; if (g) g.style.transition = T;
    if (go) { const dir = dx < 0 ? 1 : -1, i = to; el.style.transform = 'translateX(' + -dir * w + 'px)'; g.style.transform = 'translateX(0)';
      setTimeout(() => { const n = $('#np'); n._swipedTo = i; el.setAttribute('style', npArt(i)); el.style.transition = 'none'; el.style.transform = ''; clear(); playAt(i); }, 290); }
    else { el.style.transform = 'translateX(0)'; if (g) g.style.transform = 'translateX(' + (dx < 0 ? w : -w) + 'px)'; setTimeout(clear, 300); } };
}
A.onplay = A.onpause = () => { mini(); cdSync(); npPaint(); markPlaying(); ppPaint(); }; A.onloadedmetadata = () => npPaint(); A.onended = async () => { if (Q.rep === 'one') { A.currentTime = 0; A.play().catch(() => {}); return; } try { await Promise.race([qPoll(), new Promise(r => setTimeout(r, 1200))]); } catch (e) { } /* a change to the list lands before the next song is chosen */ if (Q.i + 1 >= Q.list.length && Q.rep === 'all') return playAt(0); playAt(Q.i + 1); }; /* repeat comes with playback moved from the desktop (bh-connect3) */ A.ontimeupdate = () => { mwPaint(); /* bh-playerbar */ const c = $('#cdcap'); if (c) c.innerHTML = cap(); cdSync(); npPaint();
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && A.duration && isFinite(A.duration)) { try { navigator.mediaSession.setPositionState({ duration: A.duration, position: Math.min(A.currentTime, A.duration), playbackRate: A.playbackRate || 1 }); } catch (e) { } } };

/* ---------- downloads: save songs to this phone ---------- */
async function saveFile(url, name) { const r = await fetch(url); if (!r.ok) throw new Error('Download failed (' + r.status + ')'); const b = await r.blob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
/* bh-stream: a song from your cloud downloads as its original file; an MP3 original is turned into a WAV here first
   (toWav, from src/wav.js). One toast shows the progress of a big file. */
const ptoast = t => { let e = document.getElementById('ptoast'); if (!e) { e = document.createElement('div'); e.id = 'ptoast'; e.className = 'toast'; document.body.appendChild(e); } e.textContent = t; clearTimeout(ptoast.t); ptoast.t = setTimeout(() => e.remove(), 2600); };
async function songData(key, base, ext) { await links([key]); const url = (st.have || {})[key] === false ? (hubDesktop() ? await relayUrl(key, base) : null) : st.clinks[key]; if (!url && (st.have || {})[key] === false) throw new Error('Computer offline. This song is on your computer only.'); if (!url) throw new Error('This song has not been uploaded to the cloud'); let last = -1;
  const x = await toWav(url, f => { const p = Math.round(f * 100); if (p >= last + 5 && (f < 1 || last >= 0)) { last = p; ptoast('Getting ' + base + ' ready… ' + p + '%'); } });
  const real = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' }[x.blob.type]; /* the file's own kind, if the cloud knows it */
  return { blob: x.blob, name: base + '.' + (x.wav ? 'wav' : real || ext || 'mp3') }; }
async function saveSong(key, base, ext) { const x = await songData(key, base, ext), a = document.createElement('a'); a.href = URL.createObjectURL(x.blob); a.download = x.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
/* ---------- zip: a whole project or album downloads as one .zip (stored as is: audio is already compressed) ---------- */
const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRCT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const safeName = x => String(x || 'file').replace(/[\\\\/:*?"<>|]/g, '').trim() || 'file';
function zipBlob(files) { const enc = new TextEncoder(), parts = [], cen = [], d = new Date(); let off = 0;
  const dd = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), dt = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  for (const f of files) { const nm = enc.encode(f.name), crc = crc32(f.data), n = f.data.length, h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, nm.length, true); parts.push(h, nm, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true); cen.push(c, nm);
    off += 30 + nm.length + n; if (off > 4e9) throw new Error('Too large for a single zip file. Download the songs individually.'); }
  const cs = cen.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, e], { type: 'application/zip' }); }
async function zipDownload(zipName, items) { const out = []; let n = 0;
  for (const it of items) { toast('Getting ' + (++n) + ' of ' + items.length + '…'); if (it.key) { const x = await songData(it.key, it.base, it.ext); out.push({ name: x.name, data: new Uint8Array(await x.blob.arrayBuffer()) }); continue; } /* bh-stream: cloud songs, MP3s as WAV */
    const r = await fetch(it.url); if (!r.ok) throw new Error('Download failed (' + r.status + ')'); out.push({ name: it.name, data: new Uint8Array(await r.arrayBuffer()) }); }
  toast('Making ' + zipName + '…'); const b = zipBlob(out), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = zipName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Downloaded ' + zipName); }
const pad2 = i => String(i + 1).padStart(2, '0');
async function downloadDigital(t, files) { if (!t || sealedStop(t)) return; try { const r = await api('/v1/stream', { release: t.release }), L = (files || t.files.filter(n => !isImg(n))); let n = 0; if (!files && L.length > 1) { const all = [...L, ...t.files.filter(isImg)].filter(f => r.urls[f]); return await zipDownload(safeName((t.artist ? t.artist + ' - ' : '') + (t.title || 'Album')) + '.zip', all.map(f => ({ name: f, url: r.urls[f] }))); } /* the whole album: one zip; one song: just that file */ for (const f of L) { toast('Downloading ' + (++n) + ' of ' + L.length + '…'); await saveFile(r.urls[f], f); } toast('Downloaded ' + L.length + (L.length === 1 ? ' song' : ' songs')); } catch (e) { if (!sealedStop(t, e)) toast(e.message); } }
const downloadAlbum = t => downloadDigital(t);
async function downloadCol(c, T) { if (!c) return; try { T = (T || colTracks(c)).filter(t => (st.have || {})[tkey(t)] !== false); /* saving offline: only songs that are in the cloud (a song that only plays through the computer is never saved) */ if (!T.length) return cloudFullNow() ? getStorageSheet() : toast(onlyOnMsg()); await links(T.map(tkey)); let n = 0; if (T.length > 1) return await zipDownload(safeName(c.name || 'Project') + '.zip', T.map((t, i) => ({ key: tkey(t), base: pad2(i) + ' ' + safeName(t.title || 'song'), ext: t.ext || 'mp3' }))); /* the whole project: one zip (MP3s as WAV, bh-stream) */
  for (const t of T) { toast('Downloading ' + (++n) + ' of ' + T.length + '…'); await saveSong(tkey(t), (t.title || 'song').replace(/[\\\\/:*?"<>|]/g, ''), t.ext || 'mp3'); } toast('Downloaded ' + T.length + (T.length === 1 ? ' song' : ' songs')); } catch (e) { toast(e.message); } }

/* ---------- Send to phone (bh-sendphone): songs the computer sent to this phone are plain downloads, kept on this phone only.
   Nothing is uploaded or shared: they live in this browser's own storage (IndexedDB compass-phone), play offline, and deleting one deletes only this copy. ---------- */
const SP = { items: [], urls: {}, busy: false, last: 0, full: false };
const SPDB = { open() { return this.p = this.p || new Promise((res, rej) => { const r = indexedDB.open('compass-phone', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => { this.p = null; rej(r.error); }; }); },
  async all() { const d = await this.open(); return new Promise((res, rej) => { const q = d.transaction('songs').objectStore('songs').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); },
  async put(v) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('songs', 'readwrite'); t.objectStore('songs').put(v); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error || new Error('Could not save')); }); },
  async del(id) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('songs', 'readwrite'); t.objectStore('songs').delete(id); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); } };
const spMine = () => { const u = auth.currentUser; return u ? SP.items.filter(x => x.uid === u.uid) : []; };
const spUrl = (x, k) => { const key = x.id + (k || ''); if (!SP.urls[key] && x[k ? 'cover' : 'audio']) SP.urls[key] = URL.createObjectURL(x[k ? 'cover' : 'audio']); return SP.urls[key] || ''; };
const spFull = () => 'This phone is full. Free up some space, then open Compass Music Player again to finish downloading.';
const spOnLibrary = () => st.lsub === 'phone' || (!st.proj && !st.open && !st.cset && !st.acct && !st.artist && !st.uview && !st.bmk && st.tab === 'library' && !st.lsub && !st.folder);
async function spLoad() { try { SP.items = (await SPDB.all()).sort((a, b) => (a.got || 0) - (b.got || 0)); } catch (e) { SP.items = []; } }
/* room for a song on this phone: the browser's own estimate, when it gives one */
async function spRoom(size) { try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e && e.quota && e.quota - (e.usage || 0) < size * 1.1 + 20e6) return false; } } catch (e) { } return true; }
/* the computer put songs here: pick them up (on open, when a song-ready message comes, when the page comes back), download each, tell the server it has it */
async function sendsPull(force) {
  if (SP.busy || !auth.currentUser || !HUB.id) return; if (!force && Date.now() - SP.last < 8000) return; SP.busy = true; SP.last = Date.now(); let got = 0;
  try { await spLoad(); const before = spMine().length, r = await api('/v1/hub/sends?device=' + encodeURIComponent(HUB.id)), list = r.sends || [], have = new Set(SP.items.map(x => x.id)), todo = list.filter(s => !have.has(s.id));
    for (const s of list) if (have.has(s.id)) api('/v1/hub/send-done', { id: s.id }).catch(() => {}); /* a confirm that got lost on the way */
    let n = 0; SP.full = false;
    for (const s of todo) { n++;
      try { if (!(await spRoom(s.size || 0))) { SP.full = true; toast(spFull()); break; }
        toast('Downloading ' + n + ' of ' + todo.length + ': ' + (s.title || s.file || 'song'));
        const a = await fetch(s.url); if (!a.ok) throw new Error('Download failed (' + a.status + ')'); const audio = await a.blob(); let cover = null;
        if (s.coverUrl) { try { const c = await fetch(s.coverUrl); if (c.ok) cover = await c.blob(); } catch (e) { } }
        await SPDB.put({ id: s.id, uid: auth.currentUser.uid, title: s.title || s.file || 'Song', artist: s.artist || '', album: s.album || '', from: s.from || '', project: s.project || 'Sent to your phone', file: s.file || '', dur: s.dur || 0, type: audio.type || s.type || 'audio/mpeg', sent: s.sent || 0, got: Date.now(), size: audio.size, audio, cover });
        await api('/v1/hub/send-done', { id: s.id }).catch(() => {}); got++; /* confirmed: the server deletes its copy */
      } catch (e) { if (e && (e.name === 'QuotaExceededError' || /quota|full/i.test(String(e.message)))) { SP.full = true; toast(spFull()); break; } toast('Could not download ' + (s.title || 'a song') + ': ' + e.message); } }
    await spLoad(); if (got) { toast('Downloaded on this phone: ' + got + (got === 1 ? ' song' : ' songs')); } if ((got || spMine().length !== before) && spOnLibrary()) render();
  } catch (e) { } finally { SP.busy = false; } }
const spGroups = () => { const g = new Map(); for (const x of spMine()) { const k = x.project || 'Sent to your phone'; if (!g.has(k)) g.set(k, []); g.get(k).push(x); } return [...g].map(([name, T]) => ({ name, T, from: T[T.length - 1].from, cover: T.find(x => x.cover) || null })); };
function spPlay(x, T, name) { const Lq = T.map(y => ({ n: y.title, k: 'sp:' + y.id, id: '', url: spUrl(y), ext: '' })), c = spUrl(T.find(y => y.cover) || x, 'c');
  Q = { rel: 'sp:' + name, t: { title: name, artist: x.artist || '', art: c ? "background-image:url('" + c + "')" : '', cover: c }, list: Lq, i: -1 }; playAt(T.indexOf(x)); }
function renderPhoneSongs() { const G = spGroups(); if (!G.length) { st.lsub = null; return render(); }
  V.innerHTML = header('Music Player', edNewBtn()) + '<div class="chips">' + [['albums', 'Albums'], ['projects', 'Projects']].map(([k, l]) => '<button class="chip" data-chip="' + k + '">' + l + '</button>').join('') + '</div>' + lsubRow()
    + '<p class="faint" style="font-size:13px;margin:10px 2px 0">These songs were sent from your computer and were downloaded on this phone. They play without internet and stay on this phone only.</p>'
    + (SP.full ? '<p style="color:var(--danger,#ff6b6b);font-size:13.5px;margin:10px 2px 0">' + esc(spFull()) + '</p>' : '')
    + G.map((g, gi) => { const cv = g.cover ? spUrl(g.cover, 'c') : '';
      return '<section class="spg"><div class="sph">' + (cv ? '<img src="' + cv + '" alt="" width="44" height="44" style="border-radius:8px;object-fit:cover;flex:none">' : '<span style="width:44px;height:44px;border-radius:8px;background:var(--panel2,#222);flex:none"></span>') + '<div style="min-width:0"><b>' + esc(g.name) + '</b><div class="faint" style="font-size:12.5px">Sent from ' + esc(g.from || 'your computer') + ' · ' + g.T.length + (g.T.length === 1 ? ' song' : ' songs') + '</div></div></div>'
        + '<ol class="songs">' + g.T.map((x, i) => '<li class="has-more" data-qrel="sp:' + esc(g.name) + '" data-qk="sp:' + esc(x.id) + '"><button data-spplay="' + gi + ':' + i + '"><span>' + (i + 1) + '</span><b>' + esc(x.title) + (x.artist ? ' <small class="faint">' + esc(x.artist) + '</small>' : '') + '</b><span class="spbadge" style="font-size:11px;border:1px solid currentColor;border-radius:99px;padding:1px 7px;white-space:nowrap">On this phone</span></button><button class="smore" data-spmore="' + gi + ':' + i + '" aria-label="More for ' + esc(x.title) + '">' + I.more + '</button></li>').join('') + '</ol></section>'; }).join('');
  const at = s => { const [a, b] = s.split(':').map(Number); return [G[a], G[a].T[b]]; };
  V.querySelectorAll('[data-spplay]').forEach(b => b.onclick = () => { const [g, x] = at(b.dataset.spplay); spPlay(x, g.T, g.name); });
  V.querySelectorAll('[data-spmore]').forEach(b => b.onclick = () => { const [g, x] = at(b.dataset.spmore); sheet(x.title, [{ label: 'Delete from this phone', icon: I.trash, danger: true, run: async () => { try { await SPDB.del(x.id); } catch (e) { return toast(e.message); } for (const k of ['', 'c']) { const u = SP.urls[x.id + k]; if (u) { URL.revokeObjectURL(u); delete SP.urls[x.id + k]; } } if (Q.list[Q.i] && Q.list[Q.i].k === 'sp:' + x.id) { A.pause(); } await spLoad(); toast('Deleted from this phone. Your computer still has it.'); render(); } }]); });
  markPlaying(false); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) sendsPull(); }); /* back on the page: pick up anything sent meanwhile */

/* ---------- CD Player: a jewel case you turn with your finger; arrows go through your discs ---------- */
const fmt = s => { s = Math.floor(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function discs() { return sorted(items().filter(x => x.kind !== 'folder')).map(x => discFor(x.kind + ':' + x.id)).filter(Boolean); }
function discFor(k) { const [kind, ...r] = String(k).split(':'), id = r.join(':');
  if (kind === 'dig') { const t = (st.mine || []).find(m => m.release === id); if (!t || sealedT(t)) return null; /* sealed albums are not discs yet */ return { key: 'dig:' + id, rel: id, title: t.title, artist: t.artist, art: "background-image:url('" + coverUrl(id) + "')", songs: t.files.filter(n => !isImg(n)).map(song), back: '/v1/store/' + encodeURIComponent(id) + '/cd/tray', kit: (() => { const r = (st.store || []).find(x => x.id === id); return r && r.cdkit && r.cdkit.keys ? { keys: r.cdkit.keys, base: '/v1/store/' + encodeURIComponent(id) + '/cd/' } : null; })(), model: (() => { const r = (st.store || []).find(x => x.id === id); return !st.store || (r && r.cdkit && r.cdkit.model) || !r ? '/v1/store/' + encodeURIComponent(id) + '/cd/model' : null; })(), play: i => playAlbum(t, i) }; }
  const c = colOf(id); if (!c) return null; return { key: 'col:' + id, rel: 'p:' + id, title: c.name, artist: (c.artists && c.artists[0]) || '', art: colArt(c), songs: colTracks(c).map(t => t.title), back: null, artKey: c.cover ? 'art:' + c.cover : null, model: () => links(['cd3d:' + id], true).then(L => L['cd3d:' + id] || null).catch(() => null), modelKey: 'cd3d:' + id, vin: vinOf(c), blank: blankOf(c), play: (i, whole) => playCol(c, i, whole) }; }
/* bh-blank-panels: the CD parts left blank on the computer (their Insert turned off). The computer's model already leaves them out;
   the case made here from the cover (before that model is in the cloud) leaves them out too: no booklet, no inside, no back card, a bare silver disc */
function blankOf(c) { const D = st.cloud && st.cloud.cd && st.cloud.cd.designs && st.cloud.cd.designs[c.id]; return D ? ['front', 'inside', 'tray', 'disc'].filter(k => D[k] && D[k].off === true) : []; } // the desktop app uploads each project's real case (and its vinyl: vinOf)
/* bh-mvinyl: a project with a vinyl and a main format (Project details on the computer) has a CD | Vinyl switch. The computer sends the vinyl's 3D
   jacket as cd3dv:<id> and names it in the library list (vinyl3d); until it is there, a jacket is made here from the cover. Blank main format: CD only. */
function vinOf(c) { if (!c) return null; const m = c.mainFmt === 'vinyl' ? 'vinyl' : 'cd'; /* owner: any project with a vinyl can switch; Main format only picks which shows first */ const D = st.cloud && st.cloud.cd && st.cloud.cd.designs, k = 'cd3dv:' + c.id;
  if (!c.vinyl3d && !(D && D[c.id] && D[c.id].vinyl)) return null;
  return { main: m, key: k + '@' + (c.vinyl3d || 'cover'), model: c.vinyl3d ? () => links([k], true).then(L => L[k] || null).catch(() => null) : null }; }
const fmtMap = () => { try { return JSON.parse(localStorage.getItem('cdfmt') || '{}') || {}; } catch (e) { return {}; } };
const fmtOf = d => { if (!d || !d.vin) return 'cd'; const f = fmtMap()[d.rel]; return f === 'cd' || f === 'vinyl' ? f : d.vin.main; }; /* the format you chose for this project last, else its main format */
const fmtSet = (d, f) => { const m = fmtMap(); m[d.rel] = f; try { localStorage.setItem('cdfmt', JSON.stringify(m)); } catch (e) { } };
const modelOf = (d, f) => (f || fmtOf(d)) === 'vinyl' && d.vin ? { ...d, model: d.vin.model, modelKey: d.vin.key, vinyl: true } : d;
let cdD = null;
/* ---------- the real 3D CD: the release's .glb (made by Export for release in the desktop app), drawn with three.js.
   Sized and sharpened per device: phones and low-memory devices get a lower pixel ratio and smaller textures.
   Loaded models stay in memory, so going back to a disc is instant. Without a model, the simple case is shown. ---------- */
const cdRot = { rx: 0, ry: 0, n: 0 }, MODELS = new Map(), cdCase = {};
let threeP = null;
function loadScript(src) { return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.crossOrigin = 'anonymous'; sc.onload = res; sc.onerror = () => rej(new Error('3D library did not load')); document.head.appendChild(sc); }); }
const loadThree = () => threeP = threeP || loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js').then(() => loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js')).catch(e => { threeP = null; throw e; });
function devQ() { const mem = navigator.deviceMemory || 4, phone = matchMedia('(pointer: coarse)').matches, small = Math.min(innerWidth, innerHeight) < 500;
  return { dpr: Math.min(devicePixelRatio || 1, mem < 4 ? 1.5 : 2), aa: !(phone && mem < 4), tex: mem < 4 ? 1024 : phone || small ? 1536 : 2048 }; }
function shrinkTextures(root, max) { const seen = new Set(); root.traverse(o => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap']) { const t = m[k], im = t && t.image; if (!im || seen.has(t)) continue; seen.add(t); const w = im.width || 0, h = im.height || 0; if (Math.max(w, h) <= max) continue; const r = max / Math.max(w, h), cv = document.createElement('canvas'); cv.width = Math.round(w * r); cv.height = Math.round(h * r); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); t.image = cv; t.needsUpdate = true; } }); }
function cdHint(c, d) { if (!d.modelKey || c.hidden || cdD !== d || c.querySelector('.cdhint')) return; const cap = c.querySelector('.cdtools'); if (cap) cap.insertAdjacentHTML('beforebegin', '<p class="cdhint">Open Compass Music Player on your computer with the cloud on, and this CD\u2019s 3D case comes here.</p>'); }
/* a real jewel case built here from the cover (and the back card when the release has one), for discs whose editor case isn't in the cloud yet:
   clear hinged lid, cover insert, black tray with the back card, a printed disc, and the same "Take disc out" animation as the desktop model */
const imgOf = st => { const m = /url\(['"]?([^'")]+)['"]?\)/.exec(st || ''); return m ? m[1] : null; };
function texFrom(url, fallbackStyle, alt) { return new Promise(res => { const T3 = THREE; const done = t => { t.encoding = T3.sRGBEncoding; t.anisotropy = 4; res(t); };
  const paint = () => { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 512, 512); const cols = (fallbackStyle || '').match(/#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)/gi) || ['#3a3f4a', '#15171c']; g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1] || cols[0]); x.fillStyle = g; x.fillRect(0, 0, 512, 512); done(new T3.CanvasTexture(cv)); };
  /* fetched and decoded like the library's covers (any image type, any size), then scaled to a device-sized texture */
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); const bm = await createImageBitmap(await r.blob()); const m = devQ().tex, k = Math.min(1, m / Math.max(bm.width, bm.height)), cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(bm.width * k)); cv.height = Math.max(2, Math.round(bm.height * k)); cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height); bm.close && bm.close(); return new T3.CanvasTexture(cv); };
  (async () => { for (const u of [url, alt]) { if (!u) continue; try { return done(await get(u)); } catch (e) { console.warn('cd art', u, e.message); } } paint(); })(); }); } // the panel, else the cover, else the album's colors
async function jewelCase(d) {
  let art = imgOf(d.art); if (d.artKey) { try { art = (await links([d.artKey], true))[d.artKey] || art; } catch (e) { } } /* a fresh link: the one from when the page opened may have expired */
  const T3 = THREE, W = 14.2, H = 12.5, K = d.kit || {}, has = k => K.keys && K.keys.includes(k) && K.base, B = new Set(d.blank || []);
  /* the CD editor's printed panels when the release has them (front booklet, tray card, disc face, inside), the cover otherwise */
  const cover = await texFrom(has('front') ? K.base + 'front' : art, d.art, art), back = await texFrom(has('tray') ? K.base + 'tray' : null, d.art, art), discArt = has('disc') ? await texFrom(K.base + 'disc', d.art, art) : null, inside = has('inside') ? await texFrom(K.base + 'inside', d.art, art) : null;
  const root = new T3.Group(), clear = new T3.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .06, transparent: true, opacity: .22, clearcoat: 1, clearcoatRoughness: .05, side: T3.DoubleSide, depthWrite: false });
  const black = new T3.MeshStandardMaterial({ color: 0x0d0e10, roughness: .55, metalness: .1 }), paper = m => new T3.MeshStandardMaterial({ map: m, roughness: .62, metalness: 0 });
  const tray = new T3.Mesh(new T3.BoxGeometry(W, H, .62), black); tray.position.z = -.31; root.add(tray);
  if (!B.has('tray')) { const backCard = new T3.Mesh(new T3.PlaneGeometry(W - .5, H - .3), paper(back)); backCard.rotation.y = Math.PI; backCard.position.z = -.63; root.add(backCard); }
  const spine = new T3.Mesh(new T3.BoxGeometry(.5, H, .62), new T3.MeshStandardMaterial({ color: 0x1a1c20, roughness: .4 })); spine.position.set(-W / 2 + .25, 0, -.31); root.add(spine);
  // the disc: printed with the cover, a clear hub
  const discTex = discArt || cover.clone(); discTex.needsUpdate = true; const disc = new T3.Group(); disc.name = 'Disc';
  const face = new T3.Mesh(new T3.CircleGeometry(5.9, 96), B.has('disc') ? new T3.MeshStandardMaterial({ color: 0xc9ccd2, metalness: .9, roughness: .25 }) : paper(discTex)); face.position.z = .07; disc.add(face);
  const edge = new T3.Mesh(new T3.CylinderGeometry(5.9, 5.9, .12, 96, 1, true), new T3.MeshStandardMaterial({ color: 0xc9ccd2, metalness: .9, roughness: .25 })); edge.rotation.x = Math.PI / 2; disc.add(edge);
  const hub = new T3.Mesh(new T3.CircleGeometry(1.1, 48), new T3.MeshStandardMaterial({ color: 0x9aa0a8, metalness: .6, roughness: .3, transparent: true, opacity: .85 })); hub.position.z = .075; disc.add(hub);
  const hole = new T3.Mesh(new T3.CircleGeometry(.4, 32), black); hole.position.z = .08; disc.add(hole);
  disc.position.set(.25, 0, .02); root.add(disc);
  // the lid: hinged on the left, clear plastic with the cover insert under it
  const lidPivot = new T3.Group(); lidPivot.name = 'Lid'; lidPivot.position.set(-W / 2, 0, .2); root.add(lidPivot);
  const lid = new T3.Mesh(new T3.BoxGeometry(W, H, .26), clear); lid.position.set(W / 2, 0, .13); lidPivot.add(lid);
  if (!B.has('front')) { const insert = new T3.Mesh(new T3.PlaneGeometry(W - .9, H - .35), paper(cover)); insert.position.set(W / 2 + .3, 0, .005); lidPivot.add(insert); }
  if (inside && !B.has('inside')) { const ins = new T3.Mesh(new T3.PlaneGeometry(W - .9, H - .35), paper(inside)); ins.rotation.y = Math.PI; ins.position.set(W / 2 + .3, 0, .002); lidPivot.add(ins); } // the booklet's inside shows when the case opens
  const hinge = new T3.Mesh(new T3.BoxGeometry(.55, H, .3), new T3.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .5, roughness: .2, clearcoat: 1 })); hinge.position.set(.28, 0, .13); lidPivot.add(hinge);
  const q = y => new T3.Quaternion().setFromEuler(new T3.Euler(0, y, 0)).toArray();
  const anims = [new T3.AnimationClip('Take disc out', 2, [new T3.QuaternionKeyframeTrack('Lid.quaternion', [0, .9], [...q(0), ...q(-1.95)]), new T3.VectorKeyframeTrack('Disc.position', [0, .9, 1.45, 2], [.25, 0, .02, .25, 0, .02, 7.5, 0, 2.6, 15, 0, .45])])];
  return { scene: root, anims, made: true };
}
async function caseModel(d) { const q = devQ(), mkey = d.modelKey || d.model || d.key; let entry = MODELS.get(mkey);
  await loadThree();
  if (!entry) { const url = d.model ? (typeof d.model === 'function' ? await d.model() : d.model) : null; let g = null;
    if (url) g = await new Promise(res => new THREE.GLTFLoader().load(url, res, undefined, () => res(null)));
    if (g) { shrinkTextures(g.scene, q.tex); entry = { scene: g.scene, anims: g.animations || [] }; if (d.vinyl) vinPrep(entry); MODELS.set(mkey, entry); if (MODELS.size > 6) MODELS.delete(MODELS.keys().next().value); }
    else entry = d.vinyl ? await vinylCase(d) : await jewelCase(d); } // the editor's case isn't in the cloud yet: a real jewel case (or vinyl) made from the cover
  return entry; }
/* the computer's vinyl: its widths (record in and out, for the camera) and the labels drawn over the grooves under them */
function vinPrep(entry) { let kit = null; entry.scene.traverse(o => { if (!kit && o.userData && o.userData.compassKit) kit = o.userData.compassKit;
    [].concat(o.material || []).forEach(m => { if (/^panel:vLabel/.test(m.name || '')) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }); }); });
  entry.vinyl = kit && kit.vinyl && kit.vinyl.wIn > 0 ? kit.vinyl : {}; }
/* a 12 in LP made here from the cover, for a vinyl the computer hasn't sent yet: the jacket, a paper inner sleeve and the record with the cover on
   both labels. Placed like the desktop: the record peeks out of the open edge, and "Take out record" slides it out with jacket and record centred as one */
async function vinylCase(d) {
  let art = imgOf(d.art); if (d.artKey) { try { art = (await links([d.artKey], true))[d.artKey] || art; } catch (e) { } }
  const T3 = THREE, S0 = 12.4, t = .32, R = 6, lr = 2.05, pk = 4.2, out = S0 / 2 + R + .5;
  const cover = await texFrom(art, d.art, art), back = await texFrom(d.back || null, d.art, art), label = cover.clone(); label.needsUpdate = true;
  const root = new T3.Group(), paper = m => new T3.MeshStandardMaterial({ map: m, roughness: .62, metalness: 0 }), card = new T3.MeshStandardMaterial({ color: 0xd8d2c4, roughness: .9 });
  const J = new T3.Group(); J.name = 'Jacket'; root.add(J);
  const f = new T3.Mesh(new T3.PlaneGeometry(S0, S0), paper(cover)); f.position.z = t / 2; J.add(f);
  const b = new T3.Mesh(new T3.PlaneGeometry(S0, S0), paper(back)); b.rotation.y = Math.PI; b.position.z = -t / 2; J.add(b);
  [1, -1].forEach(sy => { const e = new T3.Mesh(new T3.BoxGeometry(S0, .03, t), card); e.position.y = sy * (S0 / 2 - .015); J.add(e); });
  const sp = new T3.Mesh(new T3.BoxGeometry(.03, S0, t), card); sp.position.x = -S0 / 2; J.add(sp);
  const I = new T3.Group(); I.name = 'Sleeve'; root.add(I); const pm = new T3.MeshStandardMaterial({ color: 0xe9e5dc, roughness: .95 });
  [1, -1].forEach(sz => { const p = new T3.Mesh(new T3.PlaneGeometry(S0 - .3, S0 - .3), pm); p.position.z = sz * .1; if (sz < 0) p.rotation.y = Math.PI; I.add(p); });
  const D = new T3.Group(); D.name = 'Record'; root.add(D);
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 512; { const x = gcv.getContext('2d'); x.fillStyle = '#0c0c0e'; x.fillRect(0, 0, 512, 512);
    for (let r = 90; r < 256; r += 1.4) { x.strokeStyle = 'rgba(255,255,255,' + (.02 + .03 * Math.abs(Math.sin(r * .37))).toFixed(3) + ')'; x.lineWidth = .7; x.beginPath(); x.arc(256, 256, r, 0, Math.PI * 2); x.stroke(); }
    [120, 160, 200, 230].forEach(r => { x.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = 1.6; x.beginPath(); x.arc(256, 256, r, 0, Math.PI * 2); x.stroke(); }); }
  const gt = new T3.CanvasTexture(gcv); gt.encoding = T3.sRGBEncoding; const vm = new T3.MeshStandardMaterial({ map: gt, roughness: .3, metalness: .25 });
  [1, -1].forEach(sz => { const m = new T3.Mesh(new T3.RingGeometry(lr * .97, R, 128, 1), vm); m.position.z = sz * .04; if (sz < 0) m.rotation.y = Math.PI; D.add(m); });
  const rim = new T3.Mesh(new T3.CylinderGeometry(R, R, .08, 128, 1, true), new T3.MeshStandardMaterial({ color: 0x0c0c0e, roughness: .35, metalness: .2 })); rim.rotation.x = Math.PI / 2; D.add(rim);
  [1, -1].forEach(sz => { const m = new T3.Mesh(new T3.CircleGeometry(lr, 64), new T3.MeshStandardMaterial({ map: label, roughness: .7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })); m.name = sz > 0 ? 'Side A' : 'Side B'; m.position.z = sz * .046; if (sz < 0) m.rotation.y = Math.PI; D.add(m); });
  const place = da => { const rx = pk + da * (out - pk), lo = Math.min(-S0 / 2, rx - R), hi = Math.max(S0 / 2, rx + R), cx = (lo + hi) / 2; return { J: [-cx, 0, 0], I: [.42 - cx, 0, 0], D: [rx - cx, 0, 0], w: hi - lo }; };
  const ease = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2, N = 12, T = 1.6, times = [], tr = { J: [], I: [], D: [] }; let wOut = 0;
  for (let i = 0; i <= N; i++) { const P = place(ease(i / N)); times.push(i / N * T); tr.J.push(...P.J); tr.I.push(...P.I); tr.D.push(...P.D); wOut = P.w; }
  const P0 = place(0); J.position.set(...P0.J); I.position.set(...P0.I); D.position.set(...P0.D);
  const anims = [new T3.AnimationClip('Take out record', T, [new T3.VectorKeyframeTrack('Record.position', times, tr.D), new T3.VectorKeyframeTrack('Sleeve.position', times, tr.I), new T3.VectorKeyframeTrack('Jacket.position', times, tr.J)])];
  return { scene: root, anims, made: true, vinyl: { wIn: P0.w, wOut, size: S0 } };
}
/* the studio light: soft-box reflections for the glass, key and rim lights (shared by the CD Player and Now Playing) */
function studio(R, scene) { const T3 = THREE, pm = new T3.PMREMGenerator(R), es = new T3.Scene(), sg = new T3.SphereGeometry(30, 32, 16), cols = [], pos = sg.attributes.position;
  for (let i = 0; i < pos.count; i++) { const k = .12 + .75 * Math.max(0, pos.getY(i) / 30); cols.push(k, k, k * 1.03); }
  sg.setAttribute('color', new T3.Float32BufferAttribute(cols, 3)); es.add(new T3.Mesh(sg, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide })));
  [[16, 7, -10, 14, 14], [5, 20, 18, 2, 8], [14, 3, 0, -9, 18]].forEach(([w, h, x, y, z]) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ color: 0xffffff, side: T3.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); });
  scene.environment = pm.fromScene(es, .03).texture; pm.dispose(); es.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  scene.add(new T3.HemisphereLight(0xffffff, 0x333338, .55)); const dl = new T3.DirectionalLight(0xffffff, .9); dl.position.set(6, 10, 14); scene.add(dl);
  const rimL = new T3.DirectionalLight(0xdfe8ff, .7); rimL.position.set(-12, 6, -10); scene.add(rimL); }
async function cd3d(c, d, f) {
  const q = devQ(); let entry; try { entry = await caseModel(modelOf(d, f)); } catch (e) { return; } // no 3D at all on this device: keep the simple case (the vinyl loads only when it is shown)
  if (c.hidden || cdD !== d) return;
  const box = c.querySelector('.case'); if (!box) return;
  const cv = document.createElement('canvas'); cv.className = 'cd3d'; box.style.visibility = 'hidden'; c.classList.add('has3d'); c.prepend(cv); // the case's spot keeps the layout; the 3D case is drawn behind, filling the screen
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: q.aa, alpha: true, powerPreference: 'low-power' }); R.setPixelRatio(q.dpr); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .01, 100), pivot = new THREE.Group(), obj = entry.scene;
  /* the same studio as the desktop viewer: soft-box reflections, key and rim lights, gradient backdrop (no floor or shadow under the case) */
  studio(R, scene);
  const grad = (w, h, paint) => { const k = document.createElement('canvas'); k.width = w; k.height = h; paint(k.getContext('2d'), w, h); const t = new THREE.CanvasTexture(k); t.encoding = THREE.sRGBEncoding; return t; };
  const LT = !cdA && document.documentElement.dataset.tone === 'light'; /* light mode: a light studio (an artist's CD Player: their background) */ if (LT) { R.toneMappingExposure = 1.12; c.classList.add('lt3d'); }
  if (!cdA) scene.background = grad(512, 512, (x, w, h) => { const g = x.createRadialGradient(w / 2, h * .42, 0, w / 2, h * .42, w * .75); if (LT) { g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#e9ecf0'); g.addColorStop(1, '#c9cfd7'); } else { g.addColorStop(0, '#4a4a50'); g.addColorStop(.45, '#232326'); g.addColorStop(1, '#0a0a0b'); } x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const bb = new THREE.Box3().setFromObject(obj), size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
  obj.position.sub(mid); pivot.add(obj); scene.add(pivot);
  /* the studio fills the whole CD Player screen; the case sits in the open space between the title and the controls */
  const fit = () => { const w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight; R.setSize(w, h, false); cam.aspect = w / h;
    const top = (c.querySelector('.cap-top') || { getBoundingClientRect: () => ({ bottom: 90 }) }).getBoundingClientRect().bottom, bot = (c.querySelector('#cdcap') || c.querySelector('.cdfmt') || c.querySelector('.cdtools') || c.querySelector('.cdc') || { getBoundingClientRect: () => ({ top: h - 220 }) }).getBoundingClientRect().top, room = Math.max(160, bot - top), mid = (top + bot) / 2;
    const tv = Math.tan(cam.fov * Math.PI / 360), rH = Math.max(size.x, size.z) * .62, rV = size.y * .62;
    base = Math.max(rV / tv / (room / h * .9), rH / (tv * cam.aspect) / .82); cam.setViewOffset(w, h, 0, (h / 2 - mid), w, h); cam.near = base / 100; cam.far = base * 12; place(); /* far enough for the pulled-back view */ cam.updateProjectionMatrix(); last = -1; };
  let last = -1, mixer = null, act = null, open = false, animTo = 0, base = 1, zoom = 1, zoomTo = 1, lookX = 0, lookXTo = 0;
  const place = () => { cam.position.set(lookX, size.y * .12 * zoom, base * zoom); cam.lookAt(lookX, -size.y * .04, 0); cam.updateProjectionMatrix(); }; // open: the camera pulls back so the lid and the disc fit
  fit(); addEventListener('resize', fit);
  const VW = entry.vinyl ? (entry.vinyl.wIn > 0 ? entry.vinyl : { wIn: size.x, wOut: size.x * 1.8 }) : null, me = {}; cdCase.owner = me; /* a vinyl: Take out record slides the record out; the camera backs off to keep jacket and record in view */
  const full = VW ? entry.anims.find(a => /record/i.test(a.name)) : entry.anims.find(a => /open/i.test(a.name) && !/disc/i.test(a.name)) || entry.anims.find(a => /disc out/i.test(a.name)) || entry.anims[0];
  const lidT = full ? full.tracks.filter(k => /^lid\\b/i.test(k.name.split('.')[0])) : [], clip = lidT.length ? new THREE.AnimationClip('Open case', Math.max(...lidT.map(k => k.times[k.times.length - 1])), lidT) : full; /* Open case: only the lid swings open; the disc stays in */
  if (clip) { mixer = new THREE.AnimationMixer(obj); act = mixer.clipAction(clip); act.clampWhenFinished = true; act.setLoop(THREE.LoopOnce, 1); }
  /* Disc: the disc on its own, centred, always spinning */
  const discObj = VW ? null : obj.getObjectByName('Disc'), V3 = THREE.Vector3; let discOn = false, spinner = null, dHome = null, dAxis = null, hidden = [];
  cdCase.disc = discObj ? on => { if (on === discOn) return; discOn = on; last = -1;
    if (on) { if (open && act) { open = false; act.stop(); off = home; obj.position.copy(home); } zoomTo = .9; lookXTo = 0; pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true);
      dHome = { parent: discObj.parent, p: discObj.position.clone(), q: discObj.quaternion.clone() };
      const box = new THREE.Box3().setFromObject(discObj), sz = box.getSize(new V3()), c0 = box.getCenter(new V3());
      dAxis = sz.x <= sz.y && sz.x <= sz.z ? new V3(1, 0, 0) : sz.y <= sz.z ? new V3(0, 1, 0) : new V3(0, 0, 1);
      spinner = new THREE.Group(); pivot.add(spinner); spinner.position.copy(pivot.worldToLocal(c0)); spinner.updateMatrixWorld(true); spinner.attach(discObj); spinner.position.set(0, 0, 0);
      hidden = []; obj.traverse(o => { if (o.isMesh && o.visible) { let k = o; while (k && k !== discObj) k = k.parent; if (!k) { o.visible = false; hidden.push(o); } } }); }
    else { hidden.forEach(o => { o.visible = true; }); hidden = []; dHome.parent.attach(discObj); discObj.position.copy(dHome.p); discObj.quaternion.copy(dHome.q); pivot.remove(spinner); spinner = null; zoomTo = 1; } } : null;
  { const b = document.getElementById('cddisc'); if (b) b.hidden = !discObj; }
  /* open: the case turns around its spine and the spine sits in the middle of the screen */
  const lidO = obj.getObjectByName('Lid'), home = obj.position.clone(), spineAt = home.clone(); let off = home.clone();
  if (lidO) { pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true); const h = pivot.worldToLocal(lidO.getWorldPosition(new THREE.Vector3())); spineAt.set(home.x - h.x, home.y, home.z - h.z); }
  const clock = new THREE.Clock();
  cdCase.toggle = mixer ? () => { if (discOn) cdCase.disc(false); open = !open; zoomTo = open ? (VW ? Math.max(1, VW.wOut / VW.wIn) : 2.05) : 1; lookXTo = 0; off = open && !VW ? spineAt : home; act.paused = false; act.timeScale = open ? 1 : -1; if (open && act.time === 0) act.reset(); act.play(); animTo = performance.now() + 2600; } : null;
  cdCase.close = () => { if (discOn) cdCase.disc(false); if (mixer && open) cdCase.toggle(); }; cdCase.isOpen = () => open; cdCase.isDisc = () => discOn;
  const loop = () => { if (c.hidden || cdD !== d || !cv.isConnected) { cv.remove(); c.classList.remove('has3d', 'lt3d'); removeEventListener('resize', fit); if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(obj); } if (discOn) cdCase.disc(false); if (cdCase.owner === me) cdCase.toggle = cdCase.close = cdCase.isOpen = cdCase.disc = cdCase.isDisc = cdCase.owner = null; pivot.remove(obj); R.dispose(); return; } // closed: free the GPU, keep the model in memory
    const dt = clock.getDelta(), anim = mixer && performance.now() < animTo; if (anim) mixer.update(dt);
    if (obj.position.distanceToSquared(off) > 1e-10) { obj.position.lerp(off, Math.min(1, dt * 5)); last = -1; }
    if (Math.abs(zoom - zoomTo) > .002 || Math.abs(lookX - lookXTo) > .002) { const k = Math.min(1, dt * 5); zoom += (zoomTo - zoom) * k; lookX += (lookXTo - lookX) * k; place(); last = -1; }
    if (spinner) spinner.rotateOnAxis(dAxis, -Math.min(dt, .05) * 2.4); if (cdRot.n !== last || anim || spinner) { last = cdRot.n; pivot.rotation.set(-cdRot.rx * Math.PI / 180, cdRot.ry * Math.PI / 180, 0); R.render(scene, cam); } requestAnimationFrame(loop); }; // draws only when it turns or the lid moves
  requestAnimationFrame(loop);
}
/* ---------- 3D CD on Now Playing (Settings): the disc's case sits where the cover art is. It floats gently and can be tilted a
   little with a finger; let go and it eases back to facing front. One small renderer, drawn only while Now Playing is open and the
   page is showing; without WebGL or the 3D library the flat cover stays. ---------- */
const np3dOn = () => localStorage.getItem('np3d') === '1';
function np3d(art) { const d = curDisc(); if (!np3dOn() || !d || !art) return; const key = d.key;
  caseModel(modelOf(d)).then(entry => { const n = $('#np');
    if (n.hidden || !art.isConnected || art.querySelector('canvas')) return;
    const cv = document.createElement('canvas'), q = devQ(); let R;
    try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: q.aa, alpha: true, powerPreference: 'low-power' }); } catch (e) { return; } // no WebGL: keep the flat cover
    R.setPixelRatio(q.dpr); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.08; R.setClearColor(0, 0);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, .01, 100), pivot = new THREE.Group(), obj = entry.scene.clone(true); studio(R, scene);
    const bb = new THREE.Box3().setFromObject(obj), size = bb.getSize(new THREE.Vector3()); obj.position.sub(bb.getCenter(new THREE.Vector3())); pivot.add(obj); scene.add(pivot);
    const dist = Math.max(size.x, size.y) * .5 * 1.22 / Math.tan(cam.fov * Math.PI / 360) + size.z / 2; cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.near = dist / 50; cam.far = dist * 4; cam.updateProjectionMatrix();
    const fit = () => { const w = Math.round((art.clientWidth || 1) * 1.16); R.setSize(w, w, false); }; fit(); art.prepend(cv); art.classList.add('np3d'); addEventListener('resize', fit);
    /* drag to tilt, a little; let go and it eases back to the front */
    let tx = 0, ty = 0, gx = 0, gy = 0, sx = 0, sy = 0, held = false; const LIM = 16;
    cv.onpointerdown = e => { held = true; sx = e.clientX - gy / .35; sy = e.clientY - gx / .35; try { cv.setPointerCapture(e.pointerId); } catch (_) { } };
    cv.onpointermove = e => { if (!held) return; gy = Math.max(-LIM, Math.min(LIM, (e.clientX - sx) * .35)); gx = Math.max(-LIM, Math.min(LIM, (e.clientY - sy) * .35)); };
    cv.onpointerup = cv.onpointercancel = () => { held = false; gx = gy = 0; };
    let raf = 0, t0 = performance.now(), prev = t0, skip = false; const phone = matchMedia('(pointer: coarse)').matches;
    const stop = () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); document.removeEventListener('visibilitychange', vis); R.dispose(); R.forceContextLoss && R.forceContextLoss(); cv.remove(); art.classList.remove('np3d'); };
    const vis = () => { if (!document.hidden && !raf) raf = requestAnimationFrame(loop); };
    const loop = now => { raf = 0; if (n.hidden || !cv.isConnected || !np3dOn() || (curDisc() || {}).key !== key) { const again = !n.hidden && art.isConnected && np3dOn(); stop(); if (again) np3d(art); return; }
      if (document.hidden) return; // paused while the page is hidden; picks up again when it shows
      raf = requestAnimationFrame(loop); if (phone && (skip = !skip)) return; // phones draw at half rate
      const dt = Math.min(.1, (now - prev) / 1000), s = (now - t0) / 1000; prev = now; const k = 1 - Math.exp(-dt * (held ? 14 : 4));
      tx += (gx - tx) * k; ty += (gy - ty) * k;
      pivot.position.y = Math.sin(s * 1.1) * size.y * .025; // the float
      pivot.rotation.set((tx + Math.sin(s * .7) * 1.6) * Math.PI / 180, (ty + Math.sin(s * .9 + 1) * 2.2) * Math.PI / 180, Math.sin(s * .6) * .6 * Math.PI / 180);
      R.render(scene, cam); };
    document.addEventListener('visibilitychange', vis); raf = requestAnimationFrame(loop);
  }).catch(() => { }); } // no 3D on this device: the flat cover stays
function capTop() { return cdD ? '<span>' + esc(cdD.title) + '</span><span>' + esc(cdD.artist) + '</span>' : ''; }
function cap() { if (!cdD) return ''; const on = Q.rel === cdD.rel && Q.i >= 0; return on ? '<span>' + esc(Q.list[Q.i].n) + '</span><span>' + fmt(A.currentTime) + ' – ' + fmt(A.duration) + '</span>' : ''; }
function cdSync() { const pp = $('#cdpp'); if (!pp || !cdD) return; const on = Q.rel === cdD.rel && Q.i >= 0; ppPaint(); tlSet($('#cdtl'), on ? A.currentTime : 0, on ? A.duration || 0 : 0); }
function cdRefresh() { if (cdD && !$('#cd').hidden) { const c = $('#cdcap'); if (c) c.innerHTML = cap(); cdSync(); } }
/* ---------- All discs: every disc, searchable and sorted, like the desktop CD Player ---------- */
const cdG = { q: '', sort: localStorage.getItem('cdsort') || 'recent', f: 'all' };
function openDiscs() { cdD = null; const c = $('#cd'); cdBgPaint(c); c.hidden = false; c.classList.add('grid-on'); renderNav(); c.onpointerdown = c.onpointermove = c.onpointerup = null; onresize = null;
  c.innerHTML = '<div class="cdg-top"><button class="ib x" aria-label="Close">' + I.x + '</button><b class="cdg-h">' + (cdA ? esc(cdA.name) + '<small class="cdg-sub">CD Player</small>' : 'All discs') + '</b><span class="grow"></span></div>'
    + '<div class="cdg-tools"><input id="cdgq" type="search" placeholder="Search discs" value="' + esc(cdG.q) + '" autocomplete="off"><select id="cdgs" aria-label="Sort">' + [['recent', 'Recent'], ['name', 'Name'], ['artist', 'Artist']].map(([k, l]) => '<option value="' + k + '"' + (cdG.sort === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>'
    + (cdA ? '' : '<div class="chips cdg-f">' + [['all', 'All discs'], ['albums', 'Albums'], ['projects', 'Projects']].map(([k, l]) => '<button class="chip' + (cdG.f === k ? ' on' : '') + '" data-cdf="' + k + '">' + l + '</button>').join('') + '</div>') + '<div class="cdg" id="cdg"></div>';
  const paint = () => { const q = cdG.q.trim().toLowerCase(), by = cdG.sort;
    let L = items().filter(x => x.kind !== 'folder').filter(x => cdG.f === 'all' || x.grp === cdG.f).filter(x => !q || (x.title + ' ' + (x.sub || '')).toLowerCase().includes(q));
    L = [...L].sort((a, b) => by === 'name' ? a.title.localeCompare(b.title) : by === 'artist' ? (a.sub || '').localeCompare(b.sub || '') : (b.when || 0) - (a.when || 0));
    const D = cdA ? cdA.list.filter(d => !q || (d.title + ' ' + d.artist).toLowerCase().includes(q)).sort((a, b) => by === 'name' ? a.title.localeCompare(b.title) : 0) : L.map(x => discFor(x.kind + ':' + x.id)).filter(Boolean); /* bh-artist-web: an artist's CD Player has only their CDs */
    $('#cdg').innerHTML = D.length ? D.map((d, i) => '<button class="cdg-i' + (Q.rel === d.rel && Q.i >= 0 ? ' now' : '') + '" data-cdk="' + esc(d.key) + '" style="--n:' + Math.min(i, 12) + '">' + (d.vin && d.vin.main === 'vinyl' ? '<span class="jc vin" title="Vinyl"><span class="jc-rec"><span class="jc-lab" style="' + d.art + '"></span></span><span class="jc-art" style="' + d.art + '"><i class="jc-gloss"></i></span></span>' : '<span class="jc"><span class="jc-art" style="' + d.art + '"></span><i class="jc-hinge"></i><i class="jc-gloss"></i></span>') + '<b>' + esc(d.title) + '</b><small>' + esc(d.artist || '') + '</small></button>').join('') : '<p class="faint">' + (q ? 'No discs match.' : 'No discs. Albums and projects appear here.') + '</p>'; };
  paint();
  $('#cdgq').oninput = e => { cdG.q = e.target.value; paint(); }; $('#cdgs').onchange = e => { cdG.sort = e.target.value; localStorage.setItem('cdsort', cdG.sort); paint(); };
  c.onclick = e => { const f = e.target.closest('[data-cdf]'); if (f) { cdG.f = f.dataset.cdf; c.querySelectorAll('[data-cdf]').forEach(b => b.classList.toggle('on', b === f)); paint(); return; }
    const k = e.target.closest('[data-cdk]'); if (k) { const d = cdA ? cdA.list.find(x => x.key === k.dataset.cdk) : discFor(k.dataset.cdk); if (d) openCD(d, true); return; }
    if (e.target.closest('.x')) { c.hidden = true; c.innerHTML = ''; c.classList.remove('grid-on'); c.onclick = null; cdArtOff(); renderNav(); } };
}
function openCD(d, fromGrid) { const c0 = $('#cd'); c0.classList.remove('grid-on'); c0.onclick = null; if (!d) { const L = discs(); d = (Q.rel && L.find(x => x.rel === Q.rel)) || L[0]; } if (!d) return toast('No discs. Albums and projects appear here.'); cdD = d; const c = $('#cd'); cdBgPaint(c); c.hidden = false; renderNav(); const L = cdA ? cdA.list : discs(), at = L.findIndex(x => x.key === d.key), fm = fmtOf(d), vin = fm === 'vinyl';
  c.innerHTML = '<div class="cdtop-l"><button class="ib x" aria-label="Close">' + I.x + '</button><button class="ib cdall" id="cdall" aria-label="All discs" title="All discs">' + I.grid + '</button></div>' + (L.length > 1 ? '<div class="dsel"><button class="ib" id="dprev" aria-label="Previous disc">' + I.chevL + '</button><button class="ib" id="dnext" aria-label="Next disc">' + I.chevR + '</button></div>' : '') + '<div class="cap cap-top">' + capTop() + '</div><div class="case"><div class="o" id="co"><div class="f front"><span class="cart" style="' + d.art + '"></span><i class="hinge"></i><i class="gloss"></i></div><div class="f cback" id="cdback" style="' + d.art + '"><div class="bk"><b>' + esc(d.title) + '</b><ol>' + d.songs.map(n => '<li>' + esc(n) + '</li>').join('') + '</ol><small>' + esc(d.artist) + '</small></div></div></div></div><div class="cap" id="cdcap">' + cap() + '</div>' + (d.vin ? '<div class="cdfmt' + (vin ? ' r' : '') + '" role="group" aria-label="Format"><i class="th"></i>' + [['cd', 'CD'], ['vinyl', 'Vinyl']].map(([k, l]) => '<button data-fmt="' + k + '" aria-pressed="' + (k === fm) + '"' + (k === fm ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div>' : '') + '<div class="cdtools"><button class="btn ghost sm" id="cdopen">' + (vin ? 'Take out record' : 'Open case') + '</button><button class="btn ghost sm" id="cddisc" hidden>Disc</button><button class="btn ghost sm" id="cdflip">Flip</button><button class="btn ghost sm" id="cdreset">Reset</button><button class="btn ghost sm" id="cdsongs">Songs</button></div><div class="cdlist" id="cdlist" hidden><ol>' + d.songs.map((n, i) => '<li><button data-cdi="' + i + '"><span>' + (i + 1) + '</span>' + esc(n) + '</button></li>').join('') + '</ol></div><div class="cdc">' + pbxHTML('cdb', 'cd') + tlHTML('cdtl') + '</div>';
  if (d.back) { const im = new Image(); im.onload = () => { const b = $('#cdback'); if (b) { b.style.backgroundImage = "url('" + im.src + "')"; b.classList.add('kit'); } }; im.src = d.back; }
  if ($('#dprev')) { $('#dprev').onclick = () => openCD(L[(at - 1 + L.length) % L.length]); $('#dnext').onclick = () => openCD(L[(at + 1) % L.length]); }
  $('#cdprev').onclick = () => (A.currentTime > 3 ? (A.currentTime = 0) : playAt(Q.i - 1)); $('#cdnext').onclick = () => playAt(Q.i + 1);
  $('#cdpp').onclick = () => { if (Q.rel !== d.rel || Q.i < 0) return d.play(0, true); A.paused ? A.play() : A.pause(); }; // Load disc: this disc plays from the top
  tlWire($('#cdtl'), () => Q.rel === d.rel && Q.i >= 0); pbMarks(); cdSync(); /* bh-playerbar: the thin timeline; it only moves the song when this disc plays */
  const size = () => { const w = Math.round(Math.min(innerWidth * .74, 340, innerHeight * .4)), cs = c.querySelector('.case'); if (cs) { cs.style.setProperty('--w', w + 'px'); cs.style.setProperty('--h', Math.round(w * .88) + 'px'); cs.style.setProperty('--d', Math.round(w * .075) + 'px'); } }; size(); onresize = size;
  let rx = -6, ry = -22, sx, sy, dragging = false, spin = true; const o = $('#co'), set = () => { o.style.transform = 'rotateX(' + rx + 'deg) rotateY(' + ry + 'deg)'; cdRot.rx = rx; cdRot.ry = ry; cdRot.n++; }; set(); cd3d(c, d, fm); /* every disc is 3D: the editor's case when it's in the cloud, otherwise one made from the cover (a vinyl: the jacket and record) */
  /* spins by default; touching it stops the spin; it spins again after 5 s untouched or when the next song starts (not while the case is open) */
  let touchedAt = 0, songAt = Q.i + '|' + (Q.list[Q.i] || {}).n;
  const tick = () => { if (c.hidden || cdD !== d) return; const now = performance.now(), song = Q.i + '|' + (Q.list[Q.i] || {}).n;
    if (!spin && !dragging && !cdOpen() && !discView() && (now - touchedAt > 5000 || song !== songAt)) spin = true; songAt = song;
    if (spin && !dragging) { ry += .25; set(); } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  const cdOpen = () => !!(cdCase.isOpen && cdCase.isOpen()) || !!(c.querySelector('.case.open')); const discView = () => !!(cdCase.isDisc && cdCase.isDisc());
  c.onpointerdown = e => { if (e.target.closest('button, input, .cdlist, .tl')) return; dragging = true; spin = false; touchedAt = performance.now(); sx = e.clientX; sy = e.clientY; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (!dragging) return; ry += (e.clientX - sx) * .5; rx = Math.max(-40, Math.min(40, rx - (e.clientY - sy) * .4)); sx = e.clientX; sy = e.clientY; set(); };
  c.onpointerup = () => { dragging = false; touchedAt = performance.now(); }; c.querySelector('.x').onclick = () => { const k = cdD && cdD.key; c.hidden = true; c.innerHTML = ''; cdD = null; cdArtOff(); if (k) { const i = k.indexOf(':'); st.tab = 'library'; st.acct = false; openItem({ kind: k.slice(0, i), id: k.slice(i + 1) }); } renderNav(); }; /* owner: closing the player lands on that disc's album or project page */
  $('#cdall').onclick = () => openDiscs();
  $('#cdflip').onclick = () => { spin = false; touchedAt = performance.now(); ry += 180; set(); }; $('#cdreset').onclick = () => { $('#cddisc').classList.remove('on'); $('#cdopen').classList.remove('on'); spin = true; rx = -6; ry = -22; set(); cdCase.close && cdCase.close(); c.querySelector('.case') && c.querySelector('.case').classList.remove('open'); if (vin) $('#cdopen').textContent = 'Take out record'; };
  $('#cddisc').onclick = () => { if (!cdCase.disc) return; const on = !discView(); cdCase.disc(on); $('#cddisc').classList.toggle('on', on); $('#cdopen').classList.remove('on'); spin = !on; rx = on ? -8 : -6; ry = on ? 0 : -22; touchedAt = performance.now(); set(); };
  $('#cdopen').onclick = () => { $('#cddisc').classList.remove('on'); spin = false; touchedAt = performance.now(); ry = vin ? Math.round(ry / 180) * 180 : Math.round(ry / 360) * 360 - 18; rx = -6; set(); /* a record comes out facing the side you were looking at (Flip first for Side B) */ if (cdCase.toggle) cdCase.toggle(); else { const cs = c.querySelector('.case'); if (cs) cs.classList.toggle('open'); } if (vin && cdCase.isOpen) $('#cdopen').textContent = cdCase.isOpen() ? 'Put record back' : 'Take out record'; };
  c.querySelectorAll('[data-fmt]').forEach(b => b.onclick = () => { const k = b.dataset.fmt; if (k === fmtOf(d)) return; fmtSet(d, k); const g = b.parentNode; g.classList.toggle('r', k === 'vinyl'); g.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); setTimeout(() => { if (cdD === d && !c.hidden) openCD({ ...d }); }, 200); }); /* the thumb slides, then the disc screen shows that format (remembered for this project) */
  $('#cdsongs').onclick = () => { const l = $('#cdlist'); l.hidden = !l.hidden; $('#cdsongs').classList.toggle('on', !l.hidden); };
  $('#cdlist').onclick = e => { const b = e.target.closest('[data-cdi]'); if (b) d.play(+b.dataset.cdi); }; }

/* ========== web editing: wide screens only (the web app on a computer). Phones keep the read-only pages above. ==========
   The project page is laid out like Untitled (cover on the left; title, play and the tracklist on the right) for everyone on a
   wide screen; your own projects can be edited there: name, artist, type, cover (Cover window), songs added by drag and drop or
   Add tracks (big files go up in parts), rename, drag to reorder, discs, remove, delete.
   Every change is an op in the cloud's edit log (/v1/cloud/edits) that Compass Music Player on the computer applies (then acks).
   With no desktop library yet the web keeps the library list itself (by: 'web'). Ops are applied here at once, and ops not sent
   yet wait in this browser (localStorage) until they are. */
const WIDE = matchMedia('(min-width: 900px)'), edWide = () => WIDE.matches;
const EI = {
  shuffle: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h4v4M4 20 20 4M20 16v4h-4M14.5 14.5 20 20M4 4l5 5"/></svg>',
  link: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  globe: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>',
  cam: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  up: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 20h14"/></svg>',
  star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
  pen: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  img: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="9" cy="9" r="1.8"/><path d="m20 15-4.5-4.5L5 21"/></svg>',
  trash: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>' };
const ED = { q: [], busy: false, fail: 0, web: false, ups: {}, upq: [], active: 0, stop: false, warn: '', search: '', seq: 0, drag: null, playT: 0 };
const TYPES = { album: 'Album', ep: 'EP', mixtape: 'Mixtape', single: 'Single' };
const edCanB = c => !!(c && auth.currentUser && c.type !== 'folder' && !c.mine && !c.archived && !c.example && !c.cdOnly && !verified(c));
const edCan = c => edWide() && edCanB(c); /* edits here; dragging into folders (edCanB) also works on a phone */
const edId = () => { let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(7))) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]; return s; }; /* the desktop's id shape */
const edKey = () => 'compass.edq.' + (auth.currentUser ? auth.currentUser.uid : '');
const edKeep = () => { try { localStorage.setItem(edKey(), JSON.stringify(ED.q)); } catch (e) { } };
const edDay = ms => { if (!ms) return ''; const d = new Date(ms); return d.toLocaleDateString('en-US', d.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }); };
const edDurTxt = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + 'h ' + m + 'm' : m + 'm ' + (s % 60) + 's'; };
const edBytes = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
const edDiscOf = (c, id) => { const D = c.discs || [], of = c.discOf || {}; return D.some(x => x.id === of[id]) ? of[id] : D[0] && D[0].id; };
function edGroups(c, T, all) { const D = Array.isArray(c.discs) ? c.discs : []; if (D.length < 2) return [{ id: null, name: '', list: T }];
  return D.map((d, i) => ({ id: d.id, name: d.name || 'Disc ' + (i + 1), list: T.filter(t => edDiscOf(c, t.id) === d.id) })).filter(g => all || g.list.length); }
async function edCall(method, path, body) { const r = await fetch(path, { method, headers: { Authorization: 'Bearer ' + await auth.currentUser.getIdToken(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.status = r.status; throw e; } return j; }

/* ---------- the edit log: apply here (the same rules as the desktop), send, keep until sent ---------- */
function edApply(L, o) { L.cols = L.cols || []; L.tracks = L.tracks || []; if (FOLD_OPS.includes(o.op)) return fApply(L, o); /* bh-folders */ const c = o.colId ? L.cols.find(x => x.id === o.colId) : null, t = o.trackId ? L.tracks.find(x => x.id === o.trackId) : null;
  const discs = first => { if (!Array.isArray(c.discs) || !c.discs.length) c.discs = [{ id: first || edId(), name: '' }]; c.discOf = c.discOf || {}; (c.tracks || []).forEach(id => { c.discOf[id] = edDiscOf(c, id); }); };
  switch (o.op) {
    case 'newProject': if (o.col && !L.cols.some(x => x.id === o.col.id)) L.cols.push({ ...o.col, tracks: [], covers: [], cover: null, inCloud: true, vis: 'private' }); break;
    case 'renameProject': if (c) c.name = o.name; break;
    case 'pinProject': if (c) c.pinned = !!o.on; break;
    case 'duplicateProject': if (c && o.newId && !L.cols.some(x => x.id === o.newId)) { const d = JSON.parse(JSON.stringify(c)); d.id = o.newId; d.name = c.name + ' (copy)'; d.created = o.at || Date.now(); delete d.pinned; delete d.parent; L.cols.splice(L.cols.indexOf(c) + 1, 0, d); const f = c.parent && L.cols.find(x => x.id === c.parent); if (f && Array.isArray(f.kids)) { f.kids.push(d.id); d.parent = f.id; } } break;
    case 'setProjectMeta': if (c) { const f = o.fields || {}; if (f.artists) c.artists = f.artists; if (f.type) c.type = f.type; if ('targetDate' in f) { c.targetDate = f.targetDate; c.released = !!f.targetDate; } if ('desc' in f) c.desc = f.desc; if ('cutsHidden' in f) c.cutsHidden = !!f.cutsHidden; if ('instHidden' in f) c.instHidden = !!f.instHidden; if ('actShow' in f) c.actShow = !!f.actShow; if (typeof f.source === 'string' && /^https:\\/\\/(www\\.)?untitled\\.stream\\//i.test(f.source)) c.source = f.source; if ('noCloud' in f) { c.local = !!f.noCloud; c.cloud = !f.noCloud; } if (f.meta) c.meta = { ...(c.meta || {}), ...f.meta }; } break;
    case 'addCover': case 'setCover': if (c) { c.covers = c.covers || []; if (!c.covers.some(x => x.id === o.coverId)) c.covers.push({ id: o.coverId, added: o.at || Date.now() }); if (o.op === 'setCover') c.cover = o.coverId; } break;
    case 'setLogo': if (c) { if (o.logoId) c.logo = 'logo:' + o.logoId; else delete c.logo; } break; /* bh-plogo */
    case 'removeCover': if (c) { c.covers = (c.covers || []).filter(x => x.id !== o.coverId); if (c.cover === o.coverId) c.cover = c.covers.length ? c.covers[c.covers.length - 1].id : null; } break;
    case 'deleteProject': if (c) { L.cols = L.cols.filter(x => x !== c); L.cols.forEach(x => { if (Array.isArray(x.kids)) x.kids = x.kids.filter(k => k !== c.id); }); } break;
    case 'addTrack': if (o.track) { if (!L.tracks.some(x => x.id === o.track.id)) L.tracks.push({ status: 'demo', versions: [], ...o.track }); if (c) { c.tracks = c.tracks || []; if (o.inst) { if (!c.tracks.includes(o.track.id)) { c.cuts = (c.cuts || []).filter(x => x !== o.track.id); c.inst = (c.inst || []).filter(x => x !== o.track.id); c.inst.push(o.track.id); } } else if (!c.tracks.includes(o.track.id)) c.tracks.push(o.track.id); if (!o.inst && o.disc && (c.discs || []).length > 1 && c.discs.some(d => d.id === o.disc)) { discs(); c.discOf[o.track.id] = o.disc; } } } break;
    case 'renameTrack': if (t) t.title = o.title; break;
    case 'clearSource': if (srcOf(t)) t.from = null; break; /* bh-srctag: Remove tag */
    /* bh-addlib: a song added from a share link; the drawer of songs made for a project that aren't on its tracklist (c.cuts) */
    case 'importTrack': if (o.track) { if (!L.tracks.some(x => x.id === o.track.id)) L.tracks.push({ status: 'demo', versions: [], ...o.track }); if (c) { c.tracks = c.tracks || []; if (o.cuts) { if (!c.tracks.includes(o.track.id)) { c.cuts = (c.cuts || []).filter(x => x !== o.track.id); c.cuts.push(o.track.id); } } else if (!c.tracks.includes(o.track.id)) { c.tracks.push(o.track.id); c.cuts = (c.cuts || []).filter(x => x !== o.track.id); } } } break;
    case 'moveToCuts': if (c && t) { c.tracks = (c.tracks || []).filter(x => x !== o.trackId); if (c.discOf) delete c.discOf[o.trackId]; c.cuts = (c.cuts || []).filter(x => x !== o.trackId); c.cuts.push(o.trackId); } break;
    case 'moveFromCuts': if (c && t) { c.cuts = (c.cuts || []).filter(x => x !== o.trackId); c.tracks = c.tracks || []; if (!c.tracks.includes(o.trackId)) c.tracks.push(o.trackId); if (o.disc && (c.discs || []).length > 1 && c.discs.some(d => d.id === o.disc)) { discs(); c.discOf[o.trackId] = o.disc; } } break;
    case 'setTrackMeta': if (t) { const f = o.fields || {}; ['artist', 'bpm', 'key', 'status', 'lyrics'].forEach(k => { if (k in f) t[k] = f[k]; }); if (f.meta) t.meta = { ...(t.meta || {}), ...f.meta }; } break;
    case 'removeTrack': if (c) { c.tracks = (c.tracks || []).filter(x => x !== o.trackId); c.cuts = (c.cuts || []).filter(x => x !== o.trackId); if (c.inst) c.inst = c.inst.filter(x => x !== o.trackId); if (c.discOf) delete c.discOf[o.trackId]; } break; /* bh-instrumentals: out of its drawers too */
    case 'reorder': if (c) { const inC = new Set(c.tracks || []), ord = (o.order || []).filter(id => inC.has(id)), k = new Set(ord); c.tracks = [...ord, ...(c.tracks || []).filter(id => !k.has(id))]; } break;
    case 'moveTrackDisc': if (c && (c.discs || []).length > 1 && c.discs.some(d => d.id === o.discId)) { discs(); c.discOf[o.trackId] = o.discId; } break;
    case 'addDisc': if (c && !(c.discs || []).some(d => d.id === o.discId)) { discs(o.firstId); c.discs.push({ id: o.discId, name: o.name || '' }); } break;
    case 'renameDisc': if (c) { const d = (c.discs || []).find(x => x.id === o.discId); if (d) d.name = o.name; } break;
    case 'moveDisc': if (c && (c.discs || []).length > 1) { const D = c.discs, i = D.findIndex(d => d.id === o.discId), j = i + (o.dir < 0 ? -1 : 1); if (i >= 0 && j >= 0 && j < D.length) { const f = D[0].id; c.discOf = c.discOf || {}; (c.tracks || []).forEach(id => { if (!c.discOf[id]) c.discOf[id] = f; }); [D[i], D[j]] = [D[j], D[i]]; } } break;
    case 'removeDisc': if (c && (c.discs || []).length > 1) { const D = c.discs, i = D.findIndex(d => d.id === o.discId); if (i >= 0) { const f = D[0].id, to = D[i ? i - 1 : 1]; c.discOf = c.discOf || {}; (c.tracks || []).forEach(id => { if (!c.discOf[id]) c.discOf[id] = f; }); Object.keys(c.discOf).forEach(id => { if (c.discOf[id] === o.discId) c.discOf[id] = to.id; }); D.splice(i, 1); if (D.length < 2) { delete c.discs; delete c.discOf; } } } break;
    /* bh-instrumentals: the same rules as the desktop (webEditApply): Instrumentals drawer, links, discs off album playback, Library › Undesignated */
    case 'moveToInst': if (c && t) { c.tracks = (c.tracks || []).filter(x => x !== o.trackId); c.cuts = (c.cuts || []).filter(x => x !== o.trackId); if (c.discOf) delete c.discOf[o.trackId]; c.inst = (c.inst || []).filter(x => x !== o.trackId); c.inst.push(o.trackId); } break;
    case 'moveFromInst': if (c && t && (c.inst || []).includes(o.trackId)) { c.inst = c.inst.filter(x => x !== o.trackId); if (o.to === 'cuts') { c.tracks = (c.tracks || []).filter(x => x !== o.trackId); c.cuts = (c.cuts || []).filter(x => x !== o.trackId); c.cuts.push(o.trackId); } else { c.cuts = (c.cuts || []).filter(x => x !== o.trackId); c.tracks = c.tracks || []; if (!c.tracks.includes(o.trackId)) c.tracks.push(o.trackId); if (o.disc && (c.discs || []).length > 1 && c.discs.some(d => d.id === o.disc)) { discs(); c.discOf[o.trackId] = o.disc; } } } break;
    case 'linkInst': if (t && o.songId !== t.id && L.tracks.some(x => x.id === o.songId)) { t.instOf = Array.isArray(t.instOf) ? t.instOf : []; if (!t.instOf.includes(o.songId)) t.instOf.push(o.songId); } break;
    case 'unlinkInst': if (t && Array.isArray(t.instOf)) { t.instOf = t.instOf.filter(x => x !== o.songId); if (!t.instOf.length) delete t.instOf; } break;
    case 'setDiscPlay': if (c) { const d = (c.discs || []).find(x => x.id === o.discId); if (d) { if (o.on) delete d.solo; else d.solo = true; } } break;
    case 'newCutFolder': { L.cutDirs = Array.isArray(L.cutDirs) ? L.cutDirs : []; if (!L.cutDirs.some(f => f.id === o.folderId)) { const ids = (o.trackIds || []).filter(id => L.tracks.some(x => x.id === id)); L.cutDirs.forEach(f => { f.ids = (f.ids || []).filter(x => !ids.includes(x)); }); L.cutDirs.push({ id: o.folderId, name: o.name, ids, at: o.at || Date.now() }); } break; }
    case 'renameCutFolder': { const f = (L.cutDirs || []).find(x => x.id === o.folderId); if (f) f.name = o.name; break; }
    case 'deleteCutFolder': { const f = (L.cutDirs || []).find(x => x.id === o.folderId); if (f) { L.cutDirs = L.cutDirs.filter(x => x !== f); L.cutLoose = Array.isArray(L.cutLoose) ? L.cutLoose : []; (f.ids || []).forEach(id => { if (!udHomeL(L, id) && !L.cutLoose.includes(id)) L.cutLoose.push(id); }); } break; }
    case 'moveToCutFolder': if (t) { L.cutDirs = Array.isArray(L.cutDirs) ? L.cutDirs : []; L.cutLoose = Array.isArray(L.cutLoose) ? L.cutLoose : []; const f = o.folderId && L.cutDirs.find(x => x.id === o.folderId), was = L.cutDirs.some(x => (x.ids || []).includes(t.id));
      if (f) { L.cutDirs.forEach(x => { x.ids = (x.ids || []).filter(y => y !== t.id); }); f.ids.push(t.id); L.cutLoose = L.cutLoose.filter(x => x !== t.id || !!udHomeL(L, t.id)); } else if (!o.folderId && was) { L.cutDirs.forEach(x => { x.ids = (x.ids || []).filter(y => y !== t.id); }); if (!udHomeL(L, t.id) && !L.cutLoose.includes(t.id)) L.cutLoose.push(t.id); } } break;
    case 'cutFolderToProject': { const f = (L.cutDirs || []).find(x => x.id === o.folderId); if (f && o.newId && !L.cols.some(x => x.id === o.newId)) { const ids = (f.ids || []).filter(id => L.tracks.some(x => x.id === id)), home = ids.map(id => udHomeL(L, id)).find(Boolean);
      ids.forEach(id => udClearL(L, id)); L.cutDirs = L.cutDirs.filter(x => x !== f); const h = Math.floor(Math.random() * 360); L.cols.push({ id: o.newId, name: f.name, type: 'album', artists: home && home.artists ? [...home.artists] : [], tracks: ids, covers: [], cover: null, h1: h, h2: (h + 70) % 360, created: o.at || Date.now(), inCloud: true, vis: 'private' }); } break; }
    case 'projectToCutFolder': if (c && !c.archived) { L.cutDirs = Array.isArray(L.cutDirs) ? L.cutDirs : []; if (!L.cutDirs.some(f => f.id === o.folderId)) { const ids = [...new Set([...colTracksL(L, c), ...(c.cuts || []).filter(id => !(c.tracks || []).includes(id))])].filter(id => L.tracks.some(x => x.id === id));
      L.cutDirs.forEach(f => { f.ids = (f.ids || []).filter(x => !ids.includes(x)); }); L.cutDirs.push({ id: o.folderId, name: o.name || udUniq(L, c.name + ' (undesignated)'), ids, at: o.at || Date.now() }); L.cutLoose = (L.cutLoose || []).filter(x => !ids.includes(x)); c.archived = true; } } break;
    case 'undesToProject': if (c && t) { udClearL(L, t.id); c.tracks = c.tracks || []; if (!c.tracks.includes(t.id)) c.tracks.push(t.id); } break;
    case 'undesRemove': if (t) udClearL(L, t.id); break;
    /* versions (bh-details): the same t.versions / t.ver as the desktop */
    case 'addVersion': if (t && o.version && !(t.versions || []).some(v => v.id === o.version.id)) t.versions = (t.versions || []).concat([o.version]); break;
    case 'setActiveVersion': if (t && (o.versionId === t.id || (t.versions || []).some(v => v.id === o.versionId))) t.ver = o.versionId; break;
    case 'renameVersion': if (t) { const v = (t.versions || []).find(x => x.id === o.versionId); if (v) v.name = o.name; } break;
    case 'deleteVersion': if (t) { t.versions = (t.versions || []).filter(v => v.id !== o.versionId); if (t.ver === o.versionId) t.ver = t.id; } break; }
}
async function edLoad(lib) { /* called by loadCloud: the cloud list, plus edits the computer hasn't applied yet, plus ones not sent yet */
  ED.web = !!(lib.empty || lib.by === 'web'); let q = []; try { q = JSON.parse(localStorage.getItem(edKey()) || '[]'); } catch (e) { } ED.q = Array.isArray(q) ? q : [];
  if (!ED.web) { try { const r = await api('/v1/cloud/edits'); (r.ops || []).forEach(o => edApply(st.cloud, o)); } catch (e) { report('edits-read', e); } }
  ED.q.forEach(o => edApply(st.cloud, o)); if (ED.q.length) edFlush(); qSync(); setTimeout(addFromLink, 0); /* bh-addlib: /app?add=<share id> */ }
function edOp(o) { o.id = 'w' + edId() + edId(); o.at = Date.now(); edApply(st.cloud, o); ED.q.push(o); edKeep(); edFlush(); qSync(); return o; }
/* the playing queue follows the list it came from (a project, a solo disc, a drawer, a folder): a change made here or synced from another device rebuilds what plays next; the song playing keeps playing, songs added by hand stay, shuffle stays shuffled */
function qSrcIds(rel) { const m = /^(p|pd|pi|pu|ud):(.*)$/.exec(rel || ''); if (!m) return null; const k = m[1], r = m[2];
  if (k === 'ud') { const f = udDirs().find(x => x.id === r); return f ? udDirIds(f) : null; }
  const cid = k === 'pd' ? r.split(':')[0] : r, c = colOf(cid); if (!c) return null;
  if (k === 'p') return albT(c).map(t => t.id); if (k === 'pi') return insIds(c); if (k === 'pu') return cutIds(c);
  const g = edGroups(c, colTracks(c), true).find(x => x.id === r.slice(cid.length + 1)); return g ? g.list.map(t => t.id) : null; }
let qBusy = false;
async function qSync() { if (qBusy || Q.i < 0 || !Q.rel || !Q.list[Q.i]) return; const q0 = Q, ids = qSrcIds(Q.rel); if (!ids) return;
  const c = colOf(/^pd:/.test(Q.rel) ? Q.rel.split(':')[1] : Q.rel.slice(Q.rel.indexOf(':') + 1)), rl = relayable(c), have = (st.have = st.have || {});
  const same = () => { const a = Q.list.filter(x => !x.hand).map(x => x.id), w = qWant(ids, have, rl).map(t => t.id); return a.length === w.length && (Q.shuf ? w.every(x => a.includes(x)) : w.every((x, i) => x === a[i])); };
  if (same()) return; qBusy = true;
  try { const tr = ids.map(tById).filter(Boolean), ks = tr.map(tkey).filter(k => !(k in have));
    if (ks.length) try { const r = await api('/v1/cloud/have', { keys: ks }), h = new Set(r.have || []); ks.forEach(k => { have[k] = h.has(k); }); } catch (e) { }
    try { await plinks(qWant(ids, have, rl).map(tkey)); } catch (e) { }
    if (Q !== q0 || Q.i < 0) return; const now = qSrcIds(Q.rel) || ids, W = qWant(now, have, rl), cur = Q.list[Q.i], old = Q.list.filter(x => !x.hand), at = old.indexOf(cur), byId = new Map(old.map(x => [x.id, x]));
    const mk = t => byId.get(t.id) || (k => { const url = have[k] === false ? null : (st.plinks || {})[k] || null; return { n: t.title, k, id: t.id, url, ext: t.ext, relay: !url }; })(tkey(t));
    const hand = Q.list.filter((x, j) => x.hand && x !== cur && j > Q.i); let L;
    if (Q.shuf) { const w = new Set(W.map(t => t.id)); L = Q.list.filter(x => x === cur || (!x.hand && w.has(x.id))); const add = W.filter(t => !L.some(x => x.id === t.id)).map(mk), from = L.indexOf(cur) + 1;
      add.forEach(x => { L.splice(from + Math.floor(Math.random() * (L.length - from + 1)), 0, x); }); L = L.filter(x => !hand.includes(x)); Q.orig = W.map(mk); if (!Q.orig.includes(cur)) Q.orig.splice(Math.max(0, Math.min(Q.orig.length, at)), 0, cur); }
    else { L = W.map(mk); if (!L.includes(cur) && !cur.hand) L.splice(Math.max(0, Math.min(L.length, at)), 0, cur); } /* the song that took its place plays next */
    if (cur.hand && !L.includes(cur)) L.unshift(cur);
    const ci = L.indexOf(cur); L.splice(ci + 1, 0, ...hand); Q.list = L; Q.i = ci; if (DSW.qadd) DSW.qadd = { i: Q.i, n: hand.length }; { try { mini(); npPaint(); if (st.open || st.proj) markPlaying(); } catch (e) { } }
  } finally { qBusy = false; } }
const qWant = (ids, have, rl) => ids.map(tById).filter(t => t && (have[tkey(t)] !== false || rl));
async function qPoll() { if (!auth.currentUser || Q.i < 0 || !/^(p|pd|pi|pu|ud):/.test(Q.rel || '') ) return; try { const info = await api('/v1/cloud'); if (info && info.libraryAt && st.cinfo && info.libraryAt !== st.cinfo.libraryAt) { await loadCloud(); if (st.proj || st.open) { try { render(); } catch (e) { } } } } catch (e) { } await qSync(); } /* a change from the computer or another device: the stamp moved, so the list is read again */
setInterval(qPoll, 30000); /* every 30 s while open; also right before each next song and when the tab comes back */ document.addEventListener('visibilitychange', () => { if (!document.hidden) qPoll(); });
async function edToLib(batch) { /* no computer has saved a library yet: the web keeps the list itself */
  const lib = await api('/v1/cloud/library'); if (!lib.empty && lib.by !== 'web') { ED.web = false; return edCall('POST', '/v1/cloud/edits', { ops: batch }); } /* a computer saved one meanwhile: the log from now on */
  const L = lib.empty ? { cols: [], tracks: [] } : lib; delete L.empty; batch.forEach(o => edApply(L, o)); Object.assign(L, { app: 'Compass', v: 2, by: 'web', at: Date.now() }); await edCall('PUT', '/v1/cloud/library', L); }
async function edFlush() { if (ED.busy || !ED.q.length || !auth.currentUser) return edStatus(); ED.busy = true; edStatus();
  try { while (ED.q.length) { const batch = ED.q.slice(0, 100);
      try { if (ED.web) await edToLib(batch); else await edCall('POST', '/v1/cloud/edits', { ops: batch }); ED.q.splice(0, batch.length); edKeep(); ED.fail = 0; }
      catch (e) { if (e.status === 400 && batch.length > 1 && !ED.web) { if (await edOneByOne(batch)) continue; break; } /* one bad change refused the batch: send them one at a time so only that one is dropped */
        if (e.status === 400 || e.status === 409 || e.status === 413) { ED.q.splice(0, batch.length); edKeep(); ED.warn = e.status === 409 ? e.message : "Some changes could not be saved: " + e.message; report('edits-send', e); st.cloud = null; render(); } /* the cloud said no: show what it has */
        else { ED.fail++; clearTimeout(ED.retry); ED.retry = setTimeout(edFlush, Math.min(30e3, 2e3 * ED.fail)); } break; } } }
  finally { ED.busy = false; edStatus(); } }
/* a batch the cloud refused (400): each change on its own; a refused one is dropped and reported, the rest are kept. true = all sent */
async function edOneByOne(batch) { const bad = [];
  for (const o of batch) { try { await edCall('POST', '/v1/cloud/edits', { ops: [o] }); } catch (e) { if (e.status !== 400 && e.status !== 413) { ED.fail++; clearTimeout(ED.retry); ED.retry = setTimeout(edFlush, Math.min(30e3, 2e3 * ED.fail)); return false; } bad.push(o.op); report('edits-send', e); }
    const i = ED.q.indexOf(o); if (i >= 0) ED.q.splice(i, 1); edKeep(); }
  if (bad.length) { ED.warn = 'One change could not be saved (' + bad.join(', ') + '). Everything else was saved.'; render(); } ED.fail = 0; return true; }
function edStatus() { const e = $('#edst'); if (!e) return; e.textContent = ED.q.length ? (ED.fail ? 'Not saved yet. Trying again…' : 'Saving…') : ED.saidSaved ? 'All changes saved' : ''; if (ED.q.length) ED.saidSaved = true; }
addEventListener('online', () => edFlush());

/* ---------- adding songs: one file at a time per slot, two slots; big files in parts like the desktop ---------- */
const AUDIO_EXT = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aif', 'aiff'], extOf = n => String(n).split('.').pop().toLowerCase();
const isAudio = f => String(f.type || '').indexOf('audio/') === 0 || AUDIO_EXT.includes(extOf(f.name));
const edErrText = e => e.status === 413 ? 'Your cloud storage is full. Free up space or choose a larger plan, then try again.' : (e.message || 'Upload failed');
function edAddFiles(c, files, disc, inst) { files = [...files]; const L = files.filter(isAudio).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!L.length) return toast('Choose audio files (MP3, WAV, FLAC, M4A or OGG)'); if (files.length > L.length) toast(files.length - L.length === 1 ? '1 file wasn’t audio and was skipped' : (files.length - L.length) + ' files weren’t audio and were skipped');
  const i = st.cinfo, need = L.reduce((a, f) => a + f.size, 0);
  if (i && i.canUpload === false) { ED.warn = i.plan === 'trial' ? 'Your free cloud trial has ended. Choose a plan to continue uploading.' : 'Your cloud plan has ended. Choose a plan to continue uploading.'; return renderProject(c.id); }
  if (i && i.limit && i.bytes + need > i.limit) { ED.warn = 'These songs need ' + edBytes(need) + ', but your cloud has ' + edBytes(Math.max(0, i.limit - i.bytes)) + ' available. Free up space or choose a larger plan.'; return renderProject(c.id); }
  if (document.activeElement && V.contains(document.activeElement)) document.activeElement.blur(); /* a name being typed is saved first */
  ED.stop = false; ED.warn = ''; for (const f of L) { const id = edId(); ED.ups[id] = { id, colId: c.id, file: f, name: song(f.name) || f.name, size: f.size, ext: AUDIO_EXT.includes(extOf(f.name)) ? extOf(f.name) : 'mp3', pct: 0, state: 'wait', disc, inst: !!inst, seq: ++ED.seq }; ED.upq.push(id); }
  renderProject(c.id); edPump(); }
function edPump() { while (ED.active < 2 && ED.upq.length && !ED.stop) { const u = ED.ups[ED.upq.shift()]; if (!u) continue; ED.active++; edUpload(u).finally(() => { ED.active--; edPump(); }); } }
const edDur = f => new Promise(res => { const a = new Audio(), u = URL.createObjectURL(f); let done = false; const fin = d => { if (done) return; done = true; URL.revokeObjectURL(u); a.removeAttribute('src'); res(isFinite(d) && d > 0 ? Math.round(d * 10) / 10 : 0); }; a.preload = 'metadata'; a.onloadedmetadata = () => fin(a.duration); a.onerror = () => fin(0); setTimeout(() => fin(0), 8000); a.src = u; });
async function edXhr(u, method, url, body, type, onp) { const tok = await auth.currentUser.getIdToken();
  return new Promise((res, rej) => { const x = new XMLHttpRequest(); if (u) u.xhr = x; x.open(method, url); x.setRequestHeader('Authorization', 'Bearer ' + tok); if (type) x.setRequestHeader('Content-Type', type);
    if (onp) x.upload.onprogress = e => { if (e.lengthComputable) onp(e.loaded / e.total); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) { } if (x.status >= 200 && x.status < 300) return res(j); const e = new Error(j.error || 'Upload failed (' + x.status + ')'); e.status = x.status; rej(e); };
    x.onerror = () => rej(new Error('Upload failed. Check your connection and try again.')); x.onabort = () => { const e = new Error('Cancelled'); e.cancel = true; rej(e); }; x.send(body); }); }
async function edBig(u) { const PART = 16 * 1024 * 1024, f = u.file, s = await edCall('POST', '/v1/cloud/mpu', { key: u.id, size: f.size, type: f.type || 'application/octet-stream' }), parts = [];
  try { for (let n = 1, off = 0; off < f.size; n++, off += PART) { const end = Math.min(f.size, off + PART); parts.push(await edXhr(u, 'PUT', '/v1/cloud/mpu/' + n + '?key=' + encodeURIComponent(u.id) + '&id=' + encodeURIComponent(s.id), f.slice(off, end), 'application/octet-stream', p => { u.pct = (off + p * (end - off)) / f.size; edUpPaint(u); })); }
    await edCall('POST', '/v1/cloud/mpu/done', { key: u.id, id: s.id, parts }); }
  catch (e) { edCall('POST', '/v1/cloud/mpu/abort', { key: u.id, id: s.id }).catch(() => {}); throw e; } }
async function edUpload(u) { u.state = 'up'; edUpPaint(u);
  try { const dur = await edDur(u.file); if (u.state !== 'up') return;
    if (u.size > 40e6) await edBig(u); else await edXhr(u, 'PUT', '/v1/cloud/file/' + encodeURIComponent(u.id), u.file, u.file.type || 'application/octet-stream', p => { u.pct = p; edUpPaint(u); });
    u.state = 'ready'; u.pct = 1; u.dur = dur; edUpPaint(u); edCommit(u.colId);
  } catch (e) { if (e.cancel || !ED.ups[u.id]) { delete ED.ups[u.id]; edCommit(u.colId); if (st.proj) renderProject(st.proj); return; }
    u.state = 'err'; u.err = edErrText(e); report('web-upload', e);
    if (e.status === 413 || e.status === 402) { ED.stop = true; ED.warn = u.err; ED.upq.forEach(id => { const w = ED.ups[id]; if (w) { w.state = 'err'; w.err = 'Not uploaded'; } }); ED.upq = []; }
    edCommit(u.colId); if (st.proj) renderProject(st.proj); } }
function edCommit(colId) { /* songs join the tracklist in the order you added them, each once its file is in the cloud */
  const L = Object.values(ED.ups).filter(u => u.colId === colId).sort((a, b) => a.seq - b.seq); let n = 0;
  for (const u of L) { if (u.state === 'err') continue; if (u.state !== 'ready') break; delete ED.ups[u.id]; (st.have = st.have || {})[u.id] = true; n++;
    edOp({ op: 'addTrack', colId, track: { id: u.id, title: u.name, artist: '', ext: u.ext, dur: u.dur || 0, size: u.size, added: Date.now() }, ...(u.disc ? { disc: u.disc } : {}), ...(u.inst ? { inst: true } : {}) }); }
  if (n) { api('/v1/cloud').then(x => { st.cinfo = x; }).catch(() => {}); if (st.proj === colId) renderProject(colId); } }
function edUpPaint(u) { const r = V.querySelector('[data-up="' + u.id + '"]'); if (!r) return; const b = r.querySelector('.pw-bar i'), s = r.querySelector('small'); if (b) b.style.width = Math.round(u.pct * 100) + '%'; if (s) s.textContent = edUpTxt(u); const n = r.querySelector('.pw-n'); if (n && u.state === 'ready') n.innerHTML = ''; }
const edUpTxt = u => u.state === 'wait' ? 'Waiting…' : u.state === 'ready' ? 'Uploaded' : Math.round(u.pct * 100) + '% of ' + edBytes(u.size);

/* ---------- the project page on a wide screen ---------- */
const DAW_IMG = { fl: '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB8AAAAwCAYAAADpVKHaAAANF0lEQVR42r2YeaxdV3WHv73PudObneE5HuImxnEcZ0CJ0xYI4ATSDIUUUfpcBEREEEgV0UgQChJFfTFUKioVbZVCCaVhalLpXSpEUCpUII4BQaB2moT40Yd5dux4ePN0z73nnD2s1T/uizMndKBbun9c3XP3t9c6v7X2Wgt+TWvPntEUYD679bqP/N01/7npdVvPVTCMYvl1rqfABw7f+p7dX/q9E1ff9uo3Aoz+v4Gf+OB7P/zZG9q8euu2Lnj0eWDzYpuMjmK5cqcFGJ8dVoCZAzNmeHxYm82mAPrc/4zpSLLLNOP80seu/czXf/7tO+8b/82V+yb27Xj/jsr+L+z3L3tyVczY2Ejycs+NjDz7GdVRCxjVuzZ9ZuwP40Xvu/w9ADvev6PyYnukz9pwbCQxphmhGW//6m+dW6vZa8tCd2SZGW618K2Mw8vL4fuHptLvNpvNnFEsu1FAm4ybamrlWz/e/83vPnri/sf/Yd/dL2fxKfjY2Eiya1cz3vy3F2/cdv7gHX2N5O1Dg7VeH5TlVmB+SZmaFexJ8+GNeTjYe90ln5rY/djdT73nq8zu8OT0xz56532PX/yv33j0jaOjo3Y3u+NLeS99JvhP/mnHVRdtGbz3sq1nnLUm6aWvWvPWGpbytjm+nHF83unBo7mdGHDnTRj7j5uvvGjnmq21mz/3uXFRvXP9/fse+4sH9h/7KOMrCw/yYMpuwkvBk1EdtR+46HPygbsve90Vl5z57Rsu3Tq0sec8N1CrGmskKUqx81lp51Zym5diMcZUq0ZJo8869rKlg/nZP/z2g994x63r/vo7Pz2x7d6P/eDtd921Q3/8C2e2vnmrvenKm9i7d+8Lws3oKPZHbD7jnddsfuydrzl/bVmk4RdTrWRyZpoTi23mlh0rWaTTgXYHUENRQKcjrCxKXDgW0jIvb77ltg13/uDH2d/f/+mHbn8RhSY0m/F5ofaJr1/x2Ruu3HDr0rzzk9PLaZoog40GPdWEqEKniMytRLIiMjMXmJ4NzC0IC9ORoqVqU2gMpnZx2n387PPS8VpPckE7E/I2U0UnPrL/y/sffk5oK4B556cu3vjKC4cOnLuxt7e3auWCtafZdYMDtpbWAQiUHHEtjp1s4/LA4WlnZhcCh47memiyZHlOWHt2yhlnGp2dUbuyoJw+nLBmbcryYmT2hKc1Gx7Ol93fTO458LVnHELTRk/j2t7+dOCCjQNceMamBM6gU6oePLrA4cNHmTuyyJMHZrj0DRs4/fI+FlpOQ0hNX08Fmzga/ZZzNtXYcm7dnhwu5Oc/L2TyQK7rl1K2XtxDYiWRyGUu16+e/aqtbylW0ptmx8czwKR5IWX0JpNOMnVw2v7oO3d9/7Txbzz8Jju1IJtSb8/flPKWc3sZOnMzj3U8qiACIQgiyuCahK2bG7xiY1UbNWPynMQ5OHqgwHll43k1Tl8rsVi2MRTVt2lvuWb79u3Xj184HtN7PrLvnqVbXrnntrsemAPqH095+Oqtlt9+yxqz7rVnGS48BzZtZzK09ImJQ3iXmIXlyPJKQBXWDlfYsrHGuqGUaE5jdnHazJ/hNdtQ5dAjLZbnA2s3121jKLH5ii1Vqm9YwY/S5E9TQO+/69HjAN97VeNfLr24f/OaK9dFLt2eyLpLiLVNWmmcxuHHm0wczo3VGksrTucXAjHC8JkVzhyoIJrQ6SyCBq1WEqp1T7WRsHisIG9FBobrJFVbiU5iUrEfXP/abV9JdYTkju3o7z80dMXmS3re1HfVhqgXXZ7I8BVqzCCGukF7mJ53OjGZaS0J5HmktaxUa4bB/gQfhakl5cRMbmbng+ZlJF+OqCg9p9XpLOREL1QaFWMqSErasD68zzICu3cjw6+ofajvsiHkrLVKYxhDDcSBUTCGdrvKyeOB6RPCwrSSryhpajAYjsw4Dh3LzOQRp08ez5k9GTl+pERTi7VQ668SikgoI9ZYo6qq1l6Xml3Eh3Y2NvafVbuWoT6l1p+Q1LvRYAwaVpRKZLA+RHtZIBFc6TGJRdUyu+jN7GLQYycKnTnpaS8Js7OBa+an+FnfIAu9Q9QSIVYToosA1lassaLnpgDrt/Re17u+0aC3Hky9NyWpnsoHxlhA2L7xLKppQpF5fBmxqdLJEiYOdrSTCctzQlgJnFyKvDptc8eWwD8/epQvpxXK3jpGux4UL1R6UkhMwwLUe9JrtC+Fah3SGiCAAwwWT8xPsn2D4ZLNp9MuApXUoqIsT3uO/cIzfciTT5ecnHNskpw/39BGe2vsWGO44YnDarLSRGM1SQ1J1T6V4zI7tpGGrdkdJrGITbq/SARZAJkCmULDCknomNuvP4uewZR2AIsS84hb8bg8MlPAtnrgC+dknG6E3Ct9gzUutp7rp44Fa7AmtWorVow1aqxO2vO3rdmSVMzZmATUW62dRmgMKqHVFVwUkjIzMVvm0k1V8/m39rB1rdEiTWnZlMwm1KuGm07P+eL6JdankZbv6rRijDZ6rd2etU8Mq/uEqaYWUWesNWnV3pdW+riop5ZUQMVEY31fpqqTpFlqSIvuAaTESklsZbx+c9V88+olfnjAMbkEDRe5UAvOMZ5cDbkaUqM4UVC0xypFxfif/uDg6PlveuWa6kD9j2PwJ3qGqp9Pk5QL0gQQUWIgnVowpBVI+8CX3fcTCsgXsWVB7HgaPYn5nXOEq2cKipWo7VwpTYIWShIUMd17S0S1aqFudELBTNz/6G07brz8yUST7//kK/8+laqYLV2AgHOYbAX6hsHNgqmABgglFAVkbWynIOYB5w2FJngLgYiJoFFXg0RRUURFrYE04YeAPrCT9Kqv7fv0UzebVcPZUSAGNZQOXAnZHLgOuBaUHchzyFrQbkPboR2PZAFKUSkEoxDcajWtgKmhosSoSbt7BXwHYHYvunPnznS1a9HUwpkxKsZFgxfIlqFWQrXWjXUJkHegU0LbIVlJyCIhj+oLQaMSg6IRMAZTGTBGBQntaIIkTvTx7z3Jf3SjnMjevbBaVdkYdSgERb2Aj+ACBAdlDnkGrVYX3OmCYyfgs0AohVgKEiF6BZSk3m9stYYET/BRNERC5J4mxAd38rxeIFXVnhCEqhdDGaBegXYJ1oGuurHwaFYiT4M1FAK6ClbB1nqNrTSIPhKdF1eEdD6XrO35KsCDe5Hnwm2M1KJXxAnqIuS+C9TVRJd7NHNIHoidQMi7YAmKCEiI2EoNW+1FESREfOGicdGUQe+9+UlOjI2Q7OYF4BK0Er2qOEHKVbe3y9VPgeYOyT1SRHw7Ep0Syu4+EoSkUsHWB7oXgRp8UWrZLpP5Tiyzgr9SMAeaz+/rupYH1eghFKLqItLx4CL4iBYRaXvUrYJL0VDKKRuSqsU2Bgw8lZUF1+4EimDbpdz9nuMcbI5gX8jqVbj46MTEQgh5RH0kth2SOaTjUCeEdlfdMSixlKcL4GTAdJuerpZ9XkrZypPZLCyVnk++lNUAqfdSRKe1WIr6djQmMSR1UNNNGpJHfCciQQmFdkVoDGr7jVI51SlrVMqVdoxtV8lK+eSNRzlZGyHZ3eRF+7U0+JiFUgZDKSSFqLfBaFBMYpAgxFyILqp4RVwEY58BllNFh8vzGFbalZMr4dHFSe4cGyHZ1Xxhd59yu/O6EEvBl6q+iIRC1GdBfRbwWdBQRpVYxeUJamqIHTxlsa3UsGmKBFG31NLFpVKWc/2jW8DTfLozeQl4OBFLwRVKyIWQC9EroYgqwRBCvynavUa0z6jtN6jFGEhqDWySoiK4dieGpXY6l4W/vPEID+3ZSboL4ssNGGxZyi99GfC5qHcQiojrVHFuyJT5gHGdFFS6yVEFk1iSWgNjLRoDofQxLrbSY/PlvrmD/NnYCMmVe18eDJAWkcfzImCd4HJDpWKIziO+B4N0q4Kn5iVJSlKtdb+LEEJQv9wy09NZa64t77oFvDax5mXcfcrytuPhxU4QX8YkOMU7xRiDMfqMcdFzwIDEoLHdidn0sp1e9u+98QkmxkZIDC8tsmfBV+BnuZMj4oKRoBKcIpKaZ4FtSlKtPz38ESGWZYgzi+mxueKOkV/S3LOTdFfzV3P3Kfjtx8hzp3u1DCpBJASIwa7WBIoxdtXi1XhWRULpmVus/PJ464tvHpfde3aSXrX3pUcgLwgH6BTc28qjCSEalW4zcGp6YNOu2FZLBY3OJ/NLlcNHFu659rH4vv+OwJ4HHwX7byd5YKYTH7EupqoaJQqqugrvgkVViF6ThaXKocNzd79+f3iXjmJHmsivKrDnwS8E04S4XPChVjtgg5gYY9TV5BVDFJEoDfW2mJqzE5Nzd7zmJ+69ujqD+5+CAZIm6NgIybsf4tD1vbo0WDe/29dfs1RqJJWEmlFjitzMHVt45IlDsze+YZ//0v8F+Nlz05FumfOtbclbH7m6f9/E29aXB9/xG52Df7DuoYffOHDru6EOsGfns6eW/5v1X90NPxU5SzOOAAAAAElFTkSuQmCC" width="16" height="24" alt="FL Studio" draggable="false">' }; /* the desktop's FL Studio logo */
const DAWN = { fl: 'FL Studio', ableton: 'Ableton Live', logic: 'Logic Pro', studioone: 'Studio One', reaper: 'REAPER', cubase: 'Cubase', bitwig: 'Bitwig Studio', protools: 'Pro Tools', reason: 'Reason', garageband: 'GarageBand' };
/* a song's DAW project link (t.links / t.linkDef from the desktop): DAW name, icon and the file name only, never the folder it lives in */
const dawOf = t => { const L = t && ((t.links || [])[t.linkDef] || (t.links || [])[0]); if (!L || !L.daw) return null; const name = DAWN[L.daw] || L.daw, file = String(L.path || L.file || '').split(/[\\\\/]/).pop();
  return { name, file, icon: DAW_IMG[L.daw] ? DAW_IMG[L.daw].replace('width="16" height="24"', 'width="12" height="18"') : EI.link }; };
const dawTag = t => { const d = dawOf(t); return d ? '<span class="daw-tag" data-daw="' + esc(t.id) + '" role="button" tabindex="0" title="' + esc(d.name + (d.file ? ': ' + d.file : '')) + '" aria-label="' + esc(d.name + ' project') + '">' + d.icon + '</span>' : ''; };
function dawSheet(t) { const d = dawOf(t); if (!d) return; { const pc = hubSyncOn() && hubDesktop(); if (pc && pc.canOpenDaw) { hubSend(pc.id, 'daw-open', { trackId: t.id }).then(() => toast('Opening on ' + pc.name + '…')).catch(() => {}); return; } } /* bh-connect */ sheet('Open ' + d.name + ' projects with the Compass Music Player desktop app', [...(d.file ? [{ label: d.file, icon: d.icon, disabled: true }] : []), { label: 'Download for Windows', icon: I.dl, run: () => { location.href = '/download/windows'; } }]); }
function dawWire(T) { V.querySelectorAll('[data-daw]').forEach(x => { const go = e => { e.stopPropagation(); e.preventDefault(); dawSheet(T.find(t => t.id === x.dataset.daw)); }; x.onclick = go; x.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') go(e); }; x.ondblclick = e => e.stopPropagation(); }); }
const pwDur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ' hr ' + m + ' min' : m ? m + ' min' + (x ? ' ' + x + ' sec' : '') : x + ' sec'; }; /* the desktop's "8 min 40 sec" */
const pwRel = d => { const t = new Date(d + (String(d).length <= 10 ? 'T12:00' : '')); return (t > Date.now() ? 'Releases ' : 'Released ') + t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const PW_CLOUD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z"/></svg>';
/* ---------- the project's drawers: Undesignated (bh-addlib, c.cuts) and Instrumentals (bh-instrumentals, c.inst) ----------
   Each drawer is its own list: a tap plays that drawer alone, from that song, and the project's own playback never includes it (owner:
   "a disc that's disabled from playing with the main tracklist"). On phones too: the drawers' songs have their menu (verCan, not edCan).
   Links: an instrumental lists the songs it is the instrumental of in t.instOf. It is listed as "Name (Song)": the bracket plays the song. */
const cutsOff = () => { try { return localStorage.getItem('cutsOff') === '1'; } catch (e) { return false; } };
const instOff = () => { try { return localStorage.getItem('instOff') === '1'; } catch (e) { return false; } };
const tById = id => { const T = (st.cloud && st.cloud.tracks) || []; if (tById.T !== T || tById.n !== T.length) { tById.m = new Map(T.map(t => [t.id, t])); tById.T = T; tById.n = T.length; } return tById.m.get(id); };
const cutIds = c => { const on = new Set(c.tracks || []); return [...new Set((c.cuts || []).filter(id => !on.has(id) && tById(id)))]; };
const insIds = c => { if (!c) return []; const on = new Set([...(c.tracks || []), ...(c.cuts || [])]); return [...new Set((c.inst || []).filter(id => !on.has(id) && tById(id)))]; };
const cutsShown = c => !!c && c.type !== 'folder' && !c.mine && !cutsOff() && !c.cutsHidden;
const insShown = c => !!c && c.type !== 'folder' && !c.mine && !instOff() && !c.instHidden;
const insOf = t => t && Array.isArray(t.instOf) ? [...new Set(t.instOf)].filter(id => id !== t.id && tById(id)) : [];
const insFor = t => t ? ((st.cloud && st.cloud.tracks) || []).filter(x => x !== t && Array.isArray(x.instOf) && x.instOf.includes(t.id)) : [];
const insAs = (t, c) => !!t && (insIds(c).includes(t.id) || insOf(t).length > 0);
const CHEV = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
/* a title as listed: an instrumental's own name, then its first song in brackets (a button that plays it); a song with an instrumental gets a label that plays it */
function insTitle(t) { const s = insOf(t).map(tById)[0], it = s ? null : insFor(t)[0];
  return esc(t.title) + (s ? ' (<button class="inst-of" data-insplay="' + esc(s.id) + '" title="Play ' + esc(s.title) + '">' + esc(s.title) + '</button>)' : '') + (it ? '<button class="inst-chip" data-insplay="' + esc(it.id) + '" title="Play the instrumental: ' + esc(it.title) + '">Instrumental</button>' : ''); }
const insNest = t => insOf(t).length > 0 || insFor(t).length > 0; /* the title holds a button: the row can't be one button */
/* discs off album playback (d.solo): playing the project skips them; a tap on one of their songs plays that disc alone */
const soloOf = (c, id) => { const D = Array.isArray(c.discs) ? c.discs : []; if (D.length < 2) return null; const d = D.find(x => x.id === edDiscOf(c, id)); return d && d.solo ? d : null; };
const albT = c => colTracks(c).filter(t => !soloOf(c, t.id)); /* what plays when the project plays */
const albFirst = c => { const T = colTracks(c), have = st.have || {}, rl = relayable(c), A = albT(c), f = A.find(t => have[tkey(t)] !== false || rl) || A[0]; return f ? T.indexOf(f) : 0; };
/* play a list of songs on its own (a drawer, a solo disc, a Library › Undesignated list): rel names the list, so the project's own rows don't light up */
async function playIds(c, ids, i, rel, title) { ids = ids.filter(id => tById(id)); if (!ids.length) return toast('Nothing to play here'); const want = tById(ids[Math.max(0, Math.min(ids.length - 1, i || 0))]);
  if (hubDrive() && !HUB.here) { hubCtl('play', { colId: c ? c.id : null, trackIds: ids, index: ids.indexOf(want.id) }); return; }
  if (Q.rel === rel && Q.list.length) { const j = Q.list.findIndex(x => x.k === tkey(want)); if (j >= 0) return playAt(j); }
  const tr = ids.map(tById), have = (st.have = st.have || {}), rl = c && relayable(c);
  { const ks = tr.map(tkey).filter(k => !(k in have)); if (ks.length) try { const r = await api('/v1/cloud/have', { keys: ks }), h = new Set(r.have || []); ks.forEach(k => { have[k] = h.has(k); }); } catch (e) { } }
  const R = tr.filter(t => have[tkey(t)] !== false || rl); if (!R.length) return toast(onlyOnMsg());
  try { await plinks(R.map(tkey)); } catch (e) { return toast(e.message); }
  Q = { rel, t: { title: title || (c ? c.name : ''), artist: (c && c.artists && c.artists[0]) || '', art: c ? colArt(c) : '', cover: (c && (st.clinks || {})['art:' + c.cover]) || '' }, list: R.map(t => { const k = tkey(t), url = have[k] === false ? null : (st.plinks || {})[k] || null; return { n: t.title, k, id: t.id, url, ext: t.ext, relay: !url }; }), i: -1 };
  if (R.indexOf(want) < 0) toast(onlyOnMsg() + ' ' + R[0].title + ' plays first.'); playAt(Math.max(0, R.indexOf(want))); }
const qOn = (rel, t) => Q.rel === rel && Q.i >= 0 && !!Q.list[Q.i] && Q.list[Q.i].k === tkey(t);
/* where a song is: the project shown first, then any project; its place there */
function insHome(id) { const has = c => c && c.type !== 'folder' && ((c.tracks || []).includes(id) || cutIds(c).includes(id) || insIds(c).includes(id)); const cur = st.proj && colOf(st.proj); return has(cur) ? cur : ((st.cloud && st.cloud.cols) || []).find(has) || null; }
function insPlay(id) { const t = tById(id); if (!t) return; const c = insHome(id); if (!c) return playIds(null, [id], 0, 'h:' + id, t.title);
  if ((c.tracks || []).includes(id)) return playCol(c, colTracks(c).findIndex(x => x.id === id));
  const isI = insIds(c).includes(id), ids = isI ? insIds(c) : cutIds(c); playIds(c, ids, ids.indexOf(id), (isI ? 'pi:' : 'pu:') + c.id, c.name + ' · ' + (isI ? 'Instrumentals' : 'Undesignated')); }
function insGo(id) { const c = insHome(id); if (!c) return toast('That song isn’t in a project'); st.drOpen = st.drOpen || {}; if (insIds(c).includes(id)) st.drOpen['inst:' + c.id] = true; else if (cutIds(c).includes(id)) st.drOpen['cuts:' + c.id] = true;
  st.open = null; st.acct = false; st.lsub = null; st.proj = c.id; render(); setTimeout(() => { const r = V.querySelector('[data-tid="' + CSS.escape(id) + '"], [data-drid="' + CSS.escape(id) + '"]'); if (r) { r.scrollIntoView({ block: 'center' }); if (r.animate) r.animate([{ background: 'color-mix(in srgb, var(--acc) 30%, transparent)' }, { background: 'transparent' }], { duration: 1400 }); } }, 80); }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-insplay]'); if (!b) return; e.preventDefault(); e.stopPropagation(); insPlay(b.dataset.insplay); }, true); /* the bracket and the label play the other song, never the row's */
document.addEventListener('keydown', e => { const d = e.target.closest && e.target.closest('.psd'); if (d && e.target === d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); d.click(); } });
/* the song menu's link rows: Play song / Play instrumental, Go to…, Link…, Unlink… */
function insRows(c, t) { const as = insAs(t, c), L = as ? insOf(t).map(tById) : insFor(t), w = as ? 'song' : 'instrumental', one = L.length === 1, nm = x => '<span class="si-r"><small>' + esc(x.title) + '</small></span>', rows = [];
  if (L.length) rows.push({ label: 'Play ' + w, icon: I.play, right: one ? nm(L[0]) : subR(), run: () => one ? insPlay(L[0].id) : sheet('Play ' + w, L.map(x => ({ label: x.title, icon: I.play, run: () => insPlay(x.id) }))) },
    { label: 'Go to ' + w, icon: DSWI.up, right: one ? nm(L[0]) : subR(), run: () => one ? insGo(L[0].id) : sheet('Go to ' + w, L.map(x => ({ label: x.title, icon: DSWI.up, run: () => insGo(x.id) }))) });
  if (auth.currentUser && (!c || verCan(c))) { rows.push({ label: as ? 'Link to song…' : 'Link instrumental…', icon: PMI.link, run: () => insPick(c, t, as) });
    const un = x => { const o = as ? { trackId: t.id, songId: x.id } : { trackId: x.id, songId: t.id }; edOp({ op: 'unlinkInst', ...o }); if (st.proj) renderProject(st.proj); else render(); toast('Unlinked ' + (as ? t.title + ' from ' + x.title : x.title + ' from ' + t.title)); };
    if (L.length) rows.push({ label: 'Unlink ' + w, icon: DSWI.x, right: one ? nm(L[0]) : subR(), run: () => one ? un(L[0]) : sheet('Unlink ' + w, L.map(x => ({ label: x.title, icon: DSWI.x, run: () => un(x) }))) }); }
  return rows; }
/* Link instrumental… / Link to song…: this project's instrumentals (or songs) first, then any song in the library; a linked one is ticked, and tapping it unlinks */
function insPick(c, t, as) { const linked = x => as ? insOf(t).includes(x.id) : insOf(x).includes(t.id), T = (st.cloud && st.cloud.tracks) || [];
  const mine = c ? (as ? [...(c.tracks || []), ...cutIds(c)] : insIds(c)).map(tById).filter(x => x && x.id !== t.id) : [], seen = new Set(mine.map(x => x.id));
  const rest = T.filter(x => x.id !== t.id && !seen.has(x.id)).sort((a, b) => (linked(b) - linked(a)) || ((b.added || 0) - (a.added || 0))).slice(0, 60);
  const row = x => ({ label: x.title, on: linked(x), icon: linked(x) ? DSWI.x : as ? I.cd : PMI.link, right: x.artist ? '<span class="si-r"><small>' + esc(x.artist) + '</small></span>' : '', run: () => { const [ins, so] = as ? [t, x] : [x, t], was = insOf(ins).includes(so.id);
    edOp({ op: was ? 'unlinkInst' : 'linkInst', trackId: ins.id, songId: so.id }); if (st.proj) renderProject(st.proj); else render(); toast(was ? 'Unlinked ' + ins.title + ' from ' + so.title : 'Linked: ' + ins.title + ' is the instrumental of ' + so.title); } });
  sheet(as ? 'Link ' + t.title + ' to a song' : 'Link an instrumental to ' + t.title, [...(mine.length ? [{ head: as ? 'This project’s songs' : 'This project’s instrumentals' }, ...mine.map(row)] : []), ...(rest.length ? [{ head: mine.length ? 'Other songs in your library' : 'Songs in your library' }, ...rest.map(row)] : [])]); }
function drawerHTML(c, kind) { const isI = kind === 'inst'; if (!(isI ? insShown(c) : cutsShown(c))) return ''; st.drOpen = st.drOpen || {};
  const ids = isI ? insIds(c) : cutIds(c), open = !!st.drOpen[kind + ':' + c.id], can = verCan(c), rel = (isI ? 'pi:' : 'pu:') + c.id, ups = isI ? Object.values(ED.ups).filter(u => u.colId === c.id && u.inst) : [];
  return '<div class="cuts' + (isI ? ' instd' : '') + (open ? ' open' : '') + '"><button class="cuts-h" data-drh="' + kind + '" aria-expanded="' + open + '" title="Right-click or hold for options">' + CHEV + ' ' + (isI ? 'Instrumentals' : 'Undesignated') + ' · ' + ids.length + '</button>'
    + (open ? '<ol class="cuts-list">' + ids.map((id, i) => { const t = tById(id); return '<li class="dr-row' + (qOn(rel, t) ? ' on' + (A.paused ? ' paused' : '') : '') + '" data-qrel="' + rel + '" data-qk="' + esc(tkey(t)) + '" data-drid="' + esc(id) + '" data-drk="' + kind + '" data-dri="' + i + '"><button class="dr-n" aria-label="Play ' + esc(t.title) + '"><span>' + (i + 1) + '</span></button><span class="grow"><b>' + insTitle(t) + '</b>' + (t.artist ? '<small>' + esc(t.artist) + '</small>' : '') + '</span><button class="more" data-drmore="' + esc(id) + '" data-drk="' + kind + '" aria-label="More for ' + esc(t.title) + '">' + I.more + '</button></li>'; }).join('')
      + ups.map(u => '<li class="dr-row up" data-up="' + u.id + '"><span class="grow"><b>' + esc(u.name) + '</b><small>' + edUpTxt(u) + '</small><span class="pw-bar"><i style="width:' + Math.round(u.pct * 100) + '%"></i></span></span></li>').join('')
      + (ids.length || ups.length ? '' : '<li class="cuts-empty">' + (isI ? 'Instrumentals of this project’s songs. Use “Move to instrumentals” in a song’s menu, or add files here.' : 'Songs made for this project that aren’t on the tracklist. Use “Move to undesignated” in a song’s menu.') + '</li>')
      + (isI && can ? '<li class="dr-add"><button class="btn ghost" data-insadd="1">' + EI.plus + ' Add instrumentals…</button></li>' : '') + '</ol>' : '') + '</div>'; }
const drawersHTML = c => { const h = drawerHTML(c, 'cuts') + drawerHTML(c, 'inst'); return h ? '<div class="drawers">' + h + '</div>' : ''; };
const cutsHTML = drawersHTML; /* the old name: both drawers */
function drawerMenu(c, kind) { const isI = kind === 'inst', can = verCan(c), name = isI ? 'Instrumentals' : 'Undesignated', key = isI ? 'instOff' : 'cutsOff', fld = isI ? 'instHidden' : 'cutsHidden';
  sheet(name, [...(isI && can ? [{ label: 'Add instrumentals…', icon: EI.plus, run: () => insAdd(c) }, { sep: 1 }] : []), ...(can ? [{ label: 'Hide in this project', icon: I.x, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { [fld]: true } }); renderProject(c.id); toast('Hidden in ' + c.name + '. Turn it back on in the project’s settings.'); } }] : []),
    { label: 'Hide in all projects', icon: I.x, run: () => { try { localStorage.setItem(key, '1'); } catch (e) { } renderProject(c.id); toast(name + ' drawers hidden. Turn them back on in Settings.'); } }, { sep: 1 }, { label: 'Settings…', icon: I.more, run: () => settingsSheet() }]); }
function insAdd(c) { const f = document.createElement('input'); f.type = 'file'; f.multiple = true; f.accept = 'audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.aif,.aiff'; f.onchange = () => { if (f.files && f.files.length) { st.drOpen = st.drOpen || {}; st.drOpen['inst:' + c.id] = true; edAddFiles(c, f.files, undefined, true); } }; f.click(); }
function drPlay(c, kind, i) { const isI = kind === 'inst', ids = isI ? insIds(c) : cutIds(c), rel = (isI ? 'pi:' : 'pu:') + c.id, t = tById(ids[i]); if (!t) return;
  if (qOn(rel, t)) return A.paused ? A.play() : restartNow(); playIds(c, ids, i, rel, c.name + ' · ' + (isI ? 'Instrumentals' : 'Undesignated')); }
function drRowMenu(c, t, kind) { const isI = kind === 'inst', can = verCan(c), ids = isI ? insIds(c) : cutIds(c), rel = (isI ? 'pi:' : 'pu:') + c.id, on = qOn(rel, t) && !A.paused, rows = [];
  rows.push({ label: on ? 'Pause' : 'Play', icon: on ? I.pause : I.play, run: () => on ? A.pause() : drPlay(c, kind, ids.indexOf(t.id)) }, { label: 'Add to queue', icon: DSWI.queue || PMI.queue, run: () => songQueue(c, t) }, { sep: 1 }, { label: 'Details…', icon: DSWI.sheet, run: () => dswOpen(c, t) });
  const L = insRows(c, t); if (L.length) rows.push({ sep: 1 }, ...L);
  if (can) { rows.push({ sep: 1 }, { label: 'Move to tracklist', icon: DSWI.up, run: () => drOut(c, t, kind) });
    if ((c.discs || []).length > 1) edGroups(c, colTracks(c), true).forEach(g => rows.push({ label: 'Move to ' + g.name, icon: I.cd, run: () => drOut(c, t, kind, g.id) }));
    if (isI) rows.push({ label: 'Move to undesignated', icon: I.x, run: () => { edOp({ op: 'moveFromInst', colId: c.id, trackId: t.id, to: 'cuts' }); renderProject(c.id); toast('Moved to undesignated'); } });
    else rows.push({ label: 'Move to instrumentals', icon: PMI.link, run: () => insIn(c, t) });
    rows.push({ label: 'Remove from project', icon: I.x, run: () => { edOp({ op: 'removeTrack', colId: c.id, trackId: t.id }); renderProject(c.id); toast('Removed ' + t.title + '. It stays in your songs.'); } }); }
  const so = insOf(t).map(tById)[0]; sheet(so ? t.title + ' (' + so.title + ')' : t.title + (isI ? ' · Instrumentals' : ' · Undesignated'), rows); } /* a linked instrumental's menu is headed "Name (Song)" */
function drOut(c, t, kind, disc) { if (kind === 'inst') { edOp({ op: 'moveFromInst', colId: c.id, trackId: t.id, to: 'tracks', ...(disc ? { disc } : {}) }); renderProject(c.id); toast('Moved to the tracklist'); } else cutsOut(c, t.id, disc); }
function cutsWire(c) { /* both drawers: open and close, hold or right-click for options, tap a song to play that drawer alone, ⋯ for its menu */
  V.querySelectorAll('[data-drh]').forEach(h => { let held = 0, tm = 0; const kind = h.dataset.drh;
    h.onclick = () => { if (held) { held = 0; return; } st.drOpen = st.drOpen || {}; const k = kind + ':' + c.id; st.drOpen[k] = !st.drOpen[k]; renderProject(c.id); };
    h.oncontextmenu = e => { e.preventDefault(); drawerMenu(c, kind); };
    h.addEventListener('touchstart', () => { clearTimeout(tm); tm = setTimeout(() => { held = 1; drawerMenu(c, kind); }, 550); }, { passive: true }); ['touchend', 'touchmove', 'touchcancel'].forEach(k => h.addEventListener(k, () => clearTimeout(tm), { passive: true })); });
  V.querySelectorAll('.dr-row[data-drid]').forEach(r => { const kind = r.dataset.drk, t = tById(r.dataset.drid); if (!t) return;
    r.onclick = e => { if (e.target.closest('.more, .inst-of, .inst-chip')) return; drPlay(c, kind, +r.dataset.dri); };
    r.oncontextmenu = e => { e.preventDefault(); drRowMenu(c, t, kind); }; });
  V.querySelectorAll('[data-drmore]').forEach(b => b.onclick = e => { e.stopPropagation(); const t = tById(b.dataset.drmore); if (t) drRowMenu(c, t, b.dataset.drk); });
  V.querySelectorAll('[data-insadd]').forEach(b => b.onclick = () => insAdd(c)); }
function cutsOut(c, id, disc) { edOp({ op: 'moveFromCuts', colId: c.id, trackId: id, ...(disc ? { disc } : {}) }); renderProject(c.id); toast('Moved to the tracklist'); }
function cutsIn(c, t) { edOp({ op: 'moveToCuts', colId: c.id, trackId: t.id }); renderProject(c.id); toast(cutsShown(c) ? 'Moved to undesignated' : 'Moved to undesignated. The drawer is hidden; show it in project settings.'); }
function insIn(c, t) { edOp({ op: 'moveToInst', colId: c.id, trackId: t.id }); renderProject(c.id); toast(insShown(c) ? 'Moved to instrumentals' : 'Moved to instrumentals. The drawer is hidden; show it in project settings.'); }
/* a disc's ⋯ on phones and the web: Play this disc, Play with the album (off: the album skips it) */
function discSoloRow(c, g) { const d = (c.discs || []).find(x => x.id === g.id); if (!d || !verCan(c)) return null; return { label: 'Play with the album', on: !d.solo, icon: I.cd, run: () => { edOp({ op: 'setDiscPlay', colId: c.id, discId: d.id, on: !!d.solo }); renderProject(c.id); toast(d.solo ? g.name + ' plays on its own. Playing ' + c.name + ' skips it.' : g.name + ' plays with the album again'); } }; }
const SOLO_NOTE = '<span class="disc-solo" title="Playing the album skips this disc. Its songs play on their own.">Not in album playback</span>';
/* ---------- Library › Undesignated (bh-instrumentals): every project's undesignated songs, as on the desktop ----------
   The row under Projects | Albums: All songs · Undesignated. Folders (the library's cutDirs, may span projects) come first, then a group per
   project (its header opens it), then songs no project holds (cutLoose). A tap plays the list it is in, alone. Folders: New folder, rename,
   delete (the songs stay undesignated), move songs in and out (the song's ⋯), ⋯ › Convert to project. LSUBS lists the views: adding an
   Instrumentals view later is one entry. */
const udColsL = L => (L.cols || []).filter(c => c.type !== 'folder' && !c.mine && !c.example && !c.archived);
const cutIdsL = c => { const on = new Set(c.tracks || []); return [...new Set((c.cuts || []).filter(id => !on.has(id)))]; };
const udHomeL = (L, id) => udColsL(L).find(c => cutIdsL(c).includes(id)) || null;
function udClearL(L, id) { udColsL(L).forEach(c => { if ((c.cuts || []).includes(id) && !(c.tracks || []).includes(id)) c.cuts = c.cuts.filter(x => x !== id); }); (L.cutDirs || []).forEach(f => { f.ids = (f.ids || []).filter(x => x !== id); }); L.cutLoose = (L.cutLoose || []).filter(x => x !== id); }
const colTracksL = (L, c) => { const D = Array.isArray(c.discs) ? c.discs : [], T = c.tracks || []; return D.length < 2 ? [...T] : D.flatMap(d => T.filter(id => edDiscOf(c, id) === d.id)); };
const udUniq = (L, base) => { const has = n => (L.cutDirs || []).some(f => String(f.name).toLowerCase() === n.toLowerCase()); if (!has(base)) return base; let i = 2; while (has(base + ' ' + i)) i++; return base + ' ' + i; };
const udDirs = () => (st.cloud && Array.isArray(st.cloud.cutDirs) ? st.cloud.cutDirs : []);
const udDirIds = f => (f && f.ids || []).filter(id => tById(id));
function udGroups() { const L = st.cloud || { cols: [] }, inDir = new Set(udDirs().flatMap(f => f.ids || [])), G = [];
  for (const c of udColsL(L)) { const ids = cutIds(c).filter(id => !inDir.has(id)); if (ids.length) G.push({ c, ids }); }
  const seen = new Set(G.flatMap(g => g.ids)), loose = [...new Set(L.cutLoose || [])].filter(id => tById(id) && !inDir.has(id) && !seen.has(id)); if (loose.length) G.push({ c: null, ids: loose }); return G; }
const udCount = () => udGroups().reduce((n, g) => n + g.ids.length, 0) + udDirs().reduce((n, f) => n + udDirIds(f).length, 0); /* what the view lists, as on the desktop */
const udIsUndes = id => udGroups().some(g => g.ids.includes(id)) || udDirs().some(f => udDirIds(f).includes(id));
const udDirOf = id => udDirs().find(f => (f.ids || []).includes(id)) || null;
const LSUBS = [['songs', 'All songs', () => ''], ['undes', 'Undesignated', () => ' · ' + udCount()]];
const lsubRow = () => '<div class="lsub" role="group" aria-label="Library views">' + LSUBS.concat(spMine().length ? [['phone', 'On this phone', () => ' · ' + spMine().length]] : []).map(([k, l, n]) => '<button class="' + (st.lsub === k ? 'on' : '') + '" data-lsub="' + k + '" aria-pressed="' + (st.lsub === k) + '">' + l + n() + '</button>').join('') + '</div>';
function udRow(t, i, rel, list, c) { const nest = insNest(t), on = qOn(rel, t), inner = '<span>' + (i + 1) + '</span><b>' + insTitle(t) + '</b><span></span>';
  return '<li class="has-more' + (on ? ' on' + (A.paused ? ' paused' : '') : '') + '" data-qrel="' + rel + '" data-qk="' + esc(tkey(t)) + '" data-tid="' + esc(t.id) + '">' + (nest ? '<div class="psd" role="button" tabindex="0" data-udplay="' + i + '" data-udlist="' + list + '">' + inner + '</div>' : '<button data-udplay="' + i + '" data-udlist="' + list + '">' + inner + '</button>')
    + '<span></span><button class="smore" data-udmore="' + esc(t.id) + '" data-udc="' + (c ? esc(c.id) : '') + '" aria-label="More for ' + esc(t.title) + '">' + I.more + '</button></li>'; }
function renderUndes() { const L = st.cloud || {}, f = st.udDir && udDirs().find(x => x.id === st.udDir), can = !!auth.currentUser; if (st.udDir && !f) st.udDir = null; const lists = {};
  let h = header('Music Player', edNewBtn()) + '<div class="chips">' + [['albums', 'Albums'], ['projects', 'Projects']].map(([k, l]) => '<button class="chip' + (st.chip === k && !st.lsub ? ' on' : '') + '" data-chip="' + k + '">' + l + '</button>').join('') + '</div>' + lsubRow(); /* owner: Albums first on web and phone */
  if (f) { const ids = udDirIds(f); lists.d = { ids, rel: 'ud:' + f.id, title: f.name, c: null };
    h += '<div class="ud-top"><button class="back" data-udopen="">' + I.chevL + ' Undesignated</button><span class="grow"></span><button class="ib" data-uddirmore="' + esc(f.id) + '" aria-label="Folder options" title="More">' + I.more + '</button></div><div class="alb ud-alb"><span class="art ud-art">' + PMI.folder + '</span><h2>' + esc(f.name) + '</h2><p>' + ids.length + (ids.length === 1 ? ' song' : ' songs') + '</p>'
      + (ids.length ? '<div class="acts"><button class="rplay" data-udplay="0" data-udlist="d" aria-label="Play" title="Play">' + I.play + '</button></div>' : '') + '</div><ol class="songs">' + ids.map((id, i) => udRow(tById(id), i, 'ud:' + f.id, 'd', null)).join('') + '</ol>' + (ids.length ? '' : '<div class="empty"><p>This folder is empty. Use Move to folder in a song’s ⋯.</p></div>'); }
  else { const G = udGroups();
    h += '<div class="ud-dirs">' + udDirs().map(x => '<div class="ud-dir"><button class="ud-dirb" data-udopen="' + esc(x.id) + '">' + PMI.folder + '<b>' + esc(x.name) + '</b><small>' + udDirIds(x).length + '</small></button><button class="more" data-uddirmore="' + esc(x.id) + '" aria-label="Options for ' + esc(x.name) + '">' + I.more + '</button></div>').join('') + (can ? '<button class="ud-dirb ud-new" data-udnew="1">' + EI.plus + '<b>New folder</b></button>' : '') + '</div>'
      + '<p class="faint ud-note">Songs made for your projects that aren’t on their tracklists. Each list plays on its own, never with its project.</p>'
      + (G.map((g, n) => { lists['g' + n] = { ids: g.ids, rel: g.c ? 'pu:' + g.c.id : 'ul:', title: g.c ? g.c.name + ' · Undesignated' : 'Undesignated', c: g.c };
        return '<section class="ud-g">' + (g.c ? '<button class="ud-h" data-udproj="' + esc(g.c.id) + '"><span class="ud-cov" style="' + colArt(g.c) + '"></span><b>' + esc(g.c.name) + '</b><small>' + g.ids.length + (g.ids.length === 1 ? ' song' : ' songs') + '</small></button>' : '<div class="ud-h"><span class="ud-cov">' + PMI.folder + '</span><b>Not in a project</b><small>' + g.ids.length + '</small></div>')
          + '<ol class="songs">' + g.ids.map((id, i) => udRow(tById(id), i, g.c ? 'pu:' + g.c.id : 'ul:', 'g' + n, g.c)).join('') + '</ol></section>'; }).join('') || '<div class="empty"><p><b>No undesignated songs</b></p><p>Songs you move to a project’s Undesignated drawer show here, grouped by project.</p></div>'); }
  V.innerHTML = h; st.udLists = lists; }
function udWire() { const ls = st.udLists || {};
  V.querySelectorAll('[data-udplay]').forEach(b => b.onclick = e => { if (e.target.closest('.inst-of, .inst-chip')) return; const x = ls[b.dataset.udlist]; if (!x) return; const i = +b.dataset.udplay, t = tById(x.ids[i]); if (t && qOn(x.rel, t)) return A.paused ? A.play() : restartNow(); playIds(x.c, x.ids, i, x.rel, x.title); });
  V.querySelectorAll('[data-udproj]').forEach(b => b.onclick = () => { st.lsub = null; st.proj = b.dataset.udproj; render(); V.scrollTop = 0; });
  V.querySelectorAll('[data-udopen]').forEach(b => b.onclick = () => { st.udDir = b.dataset.udopen || null; render(); V.scrollTop = 0; });
  V.querySelectorAll('[data-udmore]').forEach(b => b.onclick = () => { const t = tById(b.dataset.udmore); if (t) udSongMenu(t, colOf(b.dataset.udc)); });
  V.querySelectorAll('[data-uddirmore]').forEach(b => b.onclick = () => udDirMenu(udDirs().find(x => x.id === b.dataset.uddirmore)));
  V.querySelectorAll('.ud-dirb[data-udopen]').forEach(b => b.oncontextmenu = e => { e.preventDefault(); udDirMenu(udDirs().find(x => x.id === b.dataset.udopen)); });
  V.querySelectorAll('[data-udnew]').forEach(b => b.onclick = async () => { const v = await fAsk('New folder', 'New folder', 'Create'); const n = v == null ? '' : String(v).trim().slice(0, 120); if (!n) return; edOp({ op: 'newCutFolder', folderId: edId(), name: udUniq(st.cloud, n) }); render(); toast('Made ' + n); }); }
function udSongMenu(t, c) { const home = c || udHomeL(st.cloud, t.id), f = udDirOf(t.id), can = !!auth.currentUser, rows = [], others = ((st.cloud && st.cloud.cols) || []).filter(o => verCan(o) && o !== home);
  rows.push({ label: 'Play', icon: I.play, run: () => { const b = V.querySelector('[data-tid="' + CSS.escape(t.id) + '"] [data-udplay]'); if (b) b.click(); } });
  if (home) rows.push({ label: 'Details…', icon: DSWI.sheet, run: () => dswOpen(home, t) });
  const L = insRows(home, t); if (L.length) rows.push({ sep: 1 }, ...L);
  if (can) { rows.push({ sep: 1 });
    if (home && verCan(home)) rows.push({ label: 'Move to tracklist', icon: DSWI.up, run: () => { edOp({ op: 'undesToProject', trackId: t.id, colId: home.id }); render(); toast('Moved to the tracklist of ' + home.name); } }, { label: 'Move to instrumentals', icon: PMI.link, run: () => { edOp({ op: 'moveToInst', colId: home.id, trackId: t.id }); edOp({ op: 'undesRemove', trackId: t.id }); render(); toast('Moved to the instrumentals of ' + home.name); } });
    if (others.length) rows.push({ label: 'Move to project', icon: DSWI.move, right: subR(), run: () => sheet('Move ' + t.title + ' to', others.map(o => ({ label: o.name, icon: I.lib, run: () => { edOp({ op: 'undesToProject', trackId: t.id, colId: o.id }); render(); toast('Moved to ' + o.name); } }))) });
    rows.push({ label: 'Move to folder', icon: PMI.folder, right: subR(f ? f.name : ''), run: () => sheet('Move to folder', [...udDirs().map(x => ({ label: x.name, on: x === f, icon: PMI.folder, run: () => { edOp({ op: 'moveToCutFolder', trackId: t.id, folderId: x.id }); render(); toast('Moved to ' + x.name); } })), ...(f ? [{ label: 'Out of ' + f.name, icon: DSWI.x, run: () => { edOp({ op: 'moveToCutFolder', trackId: t.id, folderId: null }); render(); toast('Moved out of ' + f.name); } }] : []), { sep: 1 },
      { label: 'New folder…', icon: EI.plus, run: async () => { const v = await fAsk('New folder', 'New folder', 'Create'); const n = v == null ? '' : String(v).trim().slice(0, 120); if (!n) return; edOp({ op: 'newCutFolder', folderId: edId(), name: udUniq(st.cloud, n), trackIds: [t.id] }); render(); toast('Moved to ' + n); } }]) });
    rows.push({ label: 'Remove from Undesignated', icon: DSWI.x, run: () => { edOp({ op: 'undesRemove', trackId: t.id }); render(); toast('Removed from Undesignated. The song stays in your songs.'); } }); }
  sheet((home ? home.name : 'Not in a project') + ' · Undesignated', rows); }
function udDirMenu(f) { if (!f) return; const n = udDirIds(f).length, can = !!auth.currentUser;
  sheet(f.name, [{ label: 'Open', icon: PMI.folder, run: () => { st.udDir = f.id; render(); } }, ...(n ? [{ label: 'Play', icon: I.play, run: () => playIds(null, udDirIds(f), 0, 'ud:' + f.id, f.name) }] : []), ...(can ? [{ sep: 1 },
    { label: 'Rename', icon: EI.pen, run: async () => { const v = await fAsk('Rename folder', f.name, 'Save'); const nm = v == null ? '' : String(v).trim().slice(0, 120); if (!nm || nm === f.name) return; edOp({ op: 'renameCutFolder', folderId: f.id, name: nm }); render(); } },
    ...(n ? [{ label: 'Convert to project', icon: I.cd, run: async () => { const ok = await fDialog('Convert ' + f.name + ' to a project?', '<p>A new project named ' + esc(f.name) + ' gets its ' + n + (n === 1 ? ' song' : ' songs') + ' as its tracklist, in this order. They leave Undesignated (their old projects’ drawers too), and the folder goes.</p>', [{ label: 'Cancel', value: null }, { label: 'Convert', value: 1, cls: 'cvm-done', main: 1 }]); if (!ok) return; const id = edId(); edOp({ op: 'cutFolderToProject', folderId: f.id, newId: id }); st.udDir = null; st.lsub = null; st.proj = id; render(); toast('Made ' + f.name); } }] : []),
    { label: 'Delete folder', icon: PMI.trash, danger: true, run: async () => { const ok = await fDialog('Delete ' + f.name + '?', '<p>The folder goes. Its songs stay in Undesignated.</p>', [{ label: 'Cancel', value: null }, { label: 'Delete folder', value: 1, cls: 'cvm-done', main: 1 }]); if (!ok) return; edOp({ op: 'deleteCutFolder', folderId: f.id }); if (st.udDir === f.id) st.udDir = null; render(); } }] : [])]); }
/* All songs (the row's first view): every song in the cloud library, newest first; a tap plays from there */
function renderSongsAll() { const T = [...((st.cloud && st.cloud.tracks) || [])].sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, 500), ids = T.map(t => t.id); st.udLists = { a: { ids, rel: 'sa:', title: 'All songs', c: null } };
  V.innerHTML = header('Music Player', edNewBtn()) + '<div class="chips">' + [['albums', 'Albums'], ['projects', 'Projects']].map(([k, l]) => '<button class="chip" data-chip="' + k + '">' + l + '</button>').join('') + '</div>' + lsubRow() /* owner: Albums first on web and phone */
    + '<ol class="songs">' + T.map((t, i) => { const c = insHome(t.id); return udRow(t, i, 'sa:', 'a', c).replace('data-udmore=', 'data-samore='); }).join('') + '</ol>' + (T.length ? '' : '<div class="empty"><p>No songs yet.</p></div>');
  udWire(); V.querySelectorAll('[data-samore]').forEach(b => b.onclick = () => { const t = tById(b.dataset.samore), c = colOf(b.dataset.udc); if (!t) return; if (c) songMenu(c, t); else sheet(t.title, insRows(null, t).length ? insRows(null, t) : [{ label: 'Not in a project', icon: I.x, disabled: true }]); }); }
/* Move to Undesignated (a project's ⋯): its songs into a folder "<name> (undesignated)", then the project is archived as it was. Archive alone only archives. */
async function projUndes(c) { if (!verCan(c)) return; const n = new Set([...colTracks(c).map(t => t.id), ...cutIds(c)]).size, nm = udUniq(st.cloud, c.name + ' (undesignated)');
  const ok = await fDialog('Move ' + c.name + ' to Undesignated?', '<p>Its ' + n + (n === 1 ? ' song goes' : ' songs go') + ' into a Library › Undesignated folder named ' + esc(nm) + ', and the project is archived as it is.</p>', [{ label: 'Cancel', value: null }, { label: 'Move to Undesignated', value: 1, cls: 'cvm-done', main: 1 }]); if (!ok) return;
  const id = edId(); edOp({ op: 'projectToCutFolder', colId: c.id, folderId: id, name: nm }); st.proj = null; st.lsub = 'undes'; st.udDir = id; render(); toast('Archived ' + c.name + '. Its songs are in ' + nm + '.'); }
/* ---------- Add to library from a share link: /app?add=<share id> (bh-addlib) ---------- */
async function addFromLink() { let id = ''; try { id = new URLSearchParams(location.search).get('add') || ''; } catch (e) { } if (!/^[A-Za-z0-9_-]{10,12}$/.test(id) || addFromLink.done) return; addFromLink.done = true;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
  let info; try { info = await edCall('GET', '/v1/shares/' + id + '/add'); } catch (e) { return toast(e.message); }
  const go = async (body, what) => { try { const r = await edCall('POST', '/v1/shares/' + id + '/add', body); if (ED.web) st.cloud = null; else (r.edits || []).forEach(o => edApply(st.cloud, o)); toast(what); render(); } catch (e) { toast(e.message); } };
  const one = info.kind === 'track', n = info.count === 1 ? 'the song' : info.count + ' songs';
  const pick = cuts => sheet(cuts ? 'Add to project (undesignated)' : 'Add to project', [{ label: cuts ? 'Tracklist instead' : 'Undesignated instead', icon: EI.shuffle, run: () => pick(!cuts) }, { sep: 1 }, ...(info.projects || []).map(p => ({ label: p.name, icon: I.lib, run: () => go({ mode: 'project', colId: p.id, cuts }, 'Added ' + n + ' to ' + p.name + (cuts ? ' (undesignated)' : '')) }))]);
  sheet('Add ' + info.title + ' to Library', [one ? { label: 'Create single', icon: I.cd, run: () => go({ mode: 'single' }, 'Added as a single') } : { label: 'Create project', icon: I.lib, run: () => go({ mode: 'album' }, 'Added as a project') },
    ...((info.projects || []).length ? [{ label: 'Add to project', icon: EI.plus, run: () => pick(false) }] : []), { label: 'Add to songs', icon: EI.plus, run: () => go({ mode: 'songs' }, 'Added ' + n + ' to your songs') }]); }
function renderProjectWide(id) {
  const c = colOf(id); if (!c) { st.proj = null; return render(); }
  const a = document.activeElement; if (ED.drag || (a && a.tagName === 'INPUT' && V.contains(a) && V.querySelector('.pw[data-id="' + CSS.escape(id) + '"]'))) { ED.skipped = true; return edPaintOn(c); } /* typing or dragging: the page isn't redrawn under you */
  const T = colTracks(c), can = edCan(c); st.have = st.have || {}; st.asked = st.asked || {};
  const known = T.every(t => tkey(t) in st.have); if (T.length && (!known || (st.haveAt || 0) < Date.now() - 5000)) { const ks = T.map(tkey); api('/v1/cloud/have', { keys: ks }).then(r => { const h = new Set(r.have || []); ks.forEach(k => { st.have[k] = h.has(k); }); st.haveAt = Date.now(); if (st.proj === id) renderProject(id); }).catch(() => {}); }
  const cl = t => st.have[tkey(t)] !== false, rel = relayable(c), ready = t => cl(t) || rel, missing = T.filter(t => !ready(t)).length, off = c.inCloud === false, local = T.filter(t => !cl(t)).length /* bh-connect: songs only on your computer play through it while it is on */;
  clearTimeout(st.haveT); if (missing) st.haveT = setTimeout(() => { if (st.proj === id) { st.haveAt = 0; renderProject(id); } }, 5000);
  const ups = Object.values(ED.ups).filter(u => u.colId === id && !u.inst).sort((x, y) => x.seq - y.seq), secs = T.reduce((s, t) => s + (+t.dur || 0), 0), artist = (c.artists && c.artists[0]) || '';
  const sRel = t => { const d = soloOf(c, t.id); return d ? 'pd:' + id + ':' + d.id : ''; }, on = t => (Q.rel === 'p:' + id && Q.list[Q.i] && Q.list[Q.i].k === tkey(t)) || (!!sRel(t) && qOn(sRel(t), t)); /* bh-instrumentals: solo discs play as their own list */
  const sub = [can ? '<input class="pw-art" data-ed="artist" value="' + esc(artist) + '" placeholder="Add artist" aria-label="Artist" maxlength="100" size="' + Math.max(9, artist.length + 1) + '">' : artist ? '<span>' + esc(artist) + '</span>' : '', '<span>' + T.length + (T.length === 1 ? ' song' : ' songs') + (secs ? ', ' + pwDur(secs) : '') + '</span>', c.targetDate && c.released ? '<span>' + pwRel(c.targetDate) + '</span>' : '', missing ? '<span class="upl">' + (off ? (st.asked[id] ? 'waiting for your computer' : missing + ' on your computer · Computer offline') : missing + ' still uploading') + '</span>' : rel && local ? '<span class="upl hubon">On your computer · available while it is on</span>' : ''].filter(Boolean).join('<span aria-hidden="true">·</span>');
  const ST = { demo: 'Demo', unmixed: 'Unmixed', final: 'Final' }, len = t => { const d = (dswCur(t) || {}).dur || t.dur; return d ? fmt(d) : ''; }; /* the desktop's columns: #, Title (with artist), Status, Date, Length */
  const row = (t, n) => { const i = T.indexOf(t), ok = ready(t), pub = t.vis === 'public' || t.vis === 'link' || t.shared === true, s = ST[t.status] ? t.status : 'demo';
    return '<li class="pw-row' + (on(t) ? ' on' + (A.paused ? ' paused' : '') : '') + (ok ? '' : ' wait') + '" data-tid="' + esc(t.id) + '"' + (sRel(t) ? ' data-qrel="' + sRel(t) + '" data-qk="' + esc(tkey(t)) + '"' : '') + (can ? ' draggable="true"' : '') + '><button class="pw-n" data-pwplay="' + i + '"' + (ok ? '' : ' disabled') + ' aria-label="Play ' + esc(t.title) + '"><span class="nn">' + n + '</span><span class="pi">' + I.play + '</span><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></button>'
      + '<div class="pw-tt" data-pwt="' + i + '"><span class="pw-tl"><b>' + insTitle(t) + '</b>' + dawTag(t) + srcChip(t, '') + (pub ? '<span class="pw-glb" title="Shared">' + EI.globe + '</span>' : '') + '</span><small>' + esc(ok ? t.artist || artist : off ? 'On your computer' : 'Uploading…') + '</small></div>'
      + '<span class="pw-st s-' + s + '">' + ST[s] + '</span><span class="pw-d">' + edDay(t.added) + '</span><span class="pw-len">' + len(t) + '</span>'
      + '<button class="more" data-pwmore="' + esc(t.id) + '" aria-label="More for ' + esc(t.title) + '">' + I.more + '</button></li>'; };
  const uprow = u => '<li class="pw-row up' + (u.state === 'err' ? ' bad' : '') + '" data-up="' + u.id + '"><span class="pw-n">' + (u.state === 'err' ? '!' : u.state === 'ready' ? '' : '<i class="pw-spin"></i>') + '</span><div class="pw-tt"><b>' + esc(u.name) + '</b>' + (u.state === 'err' ? '<small>' + esc(u.err) + '</small>' : '<span class="pw-bar"><i style="width:' + Math.round(u.pct * 100) + '%"></i></span><small>' + edUpTxt(u) + '</small>') + '</div><span></span><span></span><span></span><button class="more" data-upx="' + u.id + '" aria-label="' + (u.state === 'err' ? 'Remove' : 'Cancel upload of') + ' ' + esc(u.name) + '">' + I.x + '</button></li>';
  const G = edGroups(c, T, can), multi = G.length > 1 || (c.discs || []).length > 1, big = I.play.replace('width="16" height="16"', 'width="24" height="24"'), has = T.length > missing, sz = s => s.replace(/width="\\d+" height="\\d+"/, 'width="20" height="20"');
  V.innerHTML = '<div class="pw' + (pwSimple() ? ' simple' : '') + '" data-id="' + esc(id) + '"><button class="pw-view" id="pwview" type="button" title="' + (pwSimple() ? 'Detailed view' : 'Simple view') + '" aria-label="Switch view"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button><div class="pw-wash" aria-hidden="true" style="--w1:hsl(' + ((c.h1 || 200) % 360) + ' 70% 55%);--w2:hsl(' + ((c.h2 || 260) % 360) + ' 70% 50%)"></div>'
    + '<div class="pw-top"><span class="grow"></span><small class="faint" id="edst" aria-live="polite"></small>'
    + '<label class="pw-q"' + (ED.search ? '' : ' hidden') + '>' + I.search + '<input id="pwq" type="search" placeholder="Search this project" value="' + esc(ED.search) + '" aria-label="Search this project"></label>'
    + '<button class="ib rb" id="pwsearch" aria-label="Search tracks" title="Search tracks">' + I.search + '</button></div>'
    + (ED.warn ? '<div class="pw-warn" role="alert"><span>' + esc(ED.warn) + '</span><button class="btn ghost" id="pwwarnx">OK</button></div>' : '')
    + '<section class="pw-hero"><div class="pw-l">' + (can ? '<button class="pw-cov can" id="pwcov" style="' + colArt(c) + '" aria-label="Change cover"><span>Change cover</span></button>' : '<div class="pw-cov" style="' + colArt(c) + '"></div>') + '</div>'
    + '<div class="pw-r"><p class="pw-kick">' + (can ? '<button id="pwtype" title="Project type">' + esc(TYPES[c.type] || 'Album') + ' ›</button>' : '<span>' + esc(TYPES[c.type] || 'Album') + '</span>') + (off ? '' : '<span class="pw-cloud" title="In your Compass cloud">' + PW_CLOUD + 'Cloud</span>') + '</p>' + logoImg(c, 'pw-logo') + (can ? '<input class="pw-title" data-ed="title" value="' + esc(c.name) + '" aria-label="Project name" maxlength="200">' : '<h1 class="pw-title">' + esc(c.name) + '</h1>') + '<p class="pw-sub">' + sub + '</p>'
    + '<div class="pw-acts"><button class="rplay pw-play" id="pwplay" aria-label="Play" title="Play"' + (has ? '' : ' disabled') + '>' + (Q.rel === 'p:' + id && Q.i >= 0 && !A.paused ? I.pause.replace('width="16" height="16"', 'width="24" height="24"') : big) + '</button>'
    + '<button class="rkey" id="pwdw" aria-label="Cover art and songs" title="Cover art and songs">' + PMI.folder + '</button>' /* owner: the folder key on the web's wide project page too */
    + '<button class="rkey cdk" id="pwcd" aria-label="CD Player" title="CD Player"' + (has ? '' : ' disabled') + '>' + I.mp.replace(/width="\\d+" height="\\d+"/, 'width="24" height="24"') + '<span>CD</span></button>'
    + '<button class="rkey" id="pwdl" aria-label="Download" title="Download"' + (has ? '' : ' disabled') + '>' + sz(I.dl) + '</button>'
    + '<button class="rkey" id="pwshuf" aria-label="Shuffle" title="Shuffle"' + (has ? '' : ' disabled') + '>' + EI.shuffle + '</button>'
    + (typeof openShare === 'function' ? '<button class="rkey" id="pwshare" aria-label="Share" title="Share">' + EI.link + '</button>' : has ? shwBtn('project', id, id, 'rkey', 'Share') : '')
    + (can ? '<button class="rkey" id="pwadd" aria-label="Add tracks" title="Add tracks (or drop audio files anywhere)">' + EI.plus + '</button>' : '')
    + '<button class="rkey" id="pwmenu" aria-label="Project menu" title="More">' + sz(I.more) + '</button></div>'
    + (off && missing ? (cloudFullNow() ? '<button class="btn ghost pw-ask" id="getcs">Get cloud storage</button>' : '<button class="btn ghost pw-ask" id="ask">' + (st.asked[id] ? 'Requested' : 'Request from computer') + '</button>') : '') + '</div></section>'
    + (T.length || multi ? '<div class="pw-discs' + (multi ? ' two' : '') + '">' + G.map(g => '<section class="pw-dk">' + (multi && g.id ? '<div class="pw-disc" data-disc="' + g.id + '">' + I.mp.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + (can ? '<button data-discren="' + g.id + '" title="Rename">' + esc(g.name) + '</button>' : '<span>' + esc(g.name) + '</span>') + (((c.discs || []).find(d => d.id === g.id) || {}).solo ? SOLO_NOTE : '') + '<small>' + g.list.length + (g.list.length === 1 ? ' song' : ' songs') + (g.list.length ? ' · ' + pwDur(g.list.reduce((s, t) => s + (+t.dur || 0), 0)) : '') + '</small><span class="grow"></span><button class="more" data-discmore="' + g.id + '" aria-label="More for ' + esc(g.name) + '">' + I.more + '</button></div>' : '') + '<ol class="pw-list" data-disc="' + (g.id || '') + '">' + g.list.map((t, n) => row(t, n + 1)).join('') + '</ol></section>').join('')
      + (can ? '<button class="pw-adddisc" id="pwadddisc">' + EI.plus + ' Add disc</button>' : '') + '</div>' : '')
    + (ups.length ? '<ol class="pw-list pw-ups">' + ups.map(uprow).join('') + '</ol>' : '') + drawersHTML(c)
    + (!T.length && !ups.length ? '<div class="pw-empty">' + (can ? 'Drag audio files here, or use <b>+</b> to add tracks.' : 'No songs.') + '</div>' : '')
    + (can ? '<input type="file" id="pwfile" accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.aif,.aiff" multiple hidden>' : '') + '</div>';
  edStatus(); edFilter(); dawWire(T);
  const firstOk = () => albFirst(c);
  { const dw = $('#pwdw'); if (dw) dw.onclick = () => pDrawer(c); }
  $('#pwplay').onclick = () => { if (Q.rel === 'p:' + id && Q.i >= 0) return A.paused ? A.play() : A.pause(); playCol(c, firstOk(), true); };
  cutsWire(c); /* bh-addlib */ $('#pwshuf').onclick = () => edShuffle(c); document.querySelectorAll('body > .pw-view').forEach(x => x.remove()); document.body.appendChild($('#pwview')); if (!window.__pwvObs) { window.__pwvObs = new MutationObserver(() => { if (!V.querySelector('.pw')) document.querySelectorAll('body > .pw-view').forEach(x => x.remove()); }); window.__pwvObs.observe(V, { childList: true }); } /* fixed to the window, not the page (the page animates) */ $('#pwview').onclick = () => { try { localStorage.setItem('pwSimple', pwSimple() ? '' : '1'); } catch (e) { } renderProject(c.id); }; $('#pwmenu').onclick = () => edProjMenu(c);
  $('#pwcd').onclick = () => { openCD(discFor('col:' + id)); if (cdKeyPlay() && T.some(ready) && !(Q.rel === 'p:' + id && Q.i >= 0 && !A.paused)) playCol(c, firstOk(), true); }; /* owner: the CD Player button also starts the album (right-click or hold it to turn that off) */
  $('#pwcd').oncontextmenu = e => { e.preventDefault(); sheet('CD Player button', [{ label: 'Start playing when opened', on: cdKeyPlay(), run: () => { try { localStorage.setItem('cdKeyPlay', cdKeyPlay() ? '0' : '1'); } catch (x) { } toast(cdKeyPlay() ? 'The CD Player button starts playing' : 'The CD Player button only shows the CD'); } }]); }; $('#pwdl').onclick = () => downloadCol(c, T.filter(ready)); /* the phone page's CD and Download keys */
  if ($('#pwshare')) $('#pwshare').onclick = () => openShare('project', id);
  $('#pwsearch').onclick = () => { const l = V.querySelector('.pw-q'); l.hidden = !l.hidden; if (l.hidden) { ED.search = ''; $('#pwq').value = ''; edFilter(); } else $('#pwq').focus(); };
  $('#pwq').oninput = e => { ED.search = e.target.value; edFilter(); }; $('#pwq').onkeydown = e => { if (e.key === 'Escape') $('#pwsearch').click(); };
  if ($('#pwwarnx')) $('#pwwarnx').onclick = () => { ED.warn = ''; renderProject(id); };
  V.querySelectorAll('[data-pwplay]').forEach(b => b.onclick = () => { const t = T[+b.dataset.pwplay]; if (on(t)) return A.paused ? A.play() : restartNow(); playCol(c, +b.dataset.pwplay); });
  try { plinks(T.map(tkey)).catch(() => {}); } catch (e) { } /* play links fetched as the page opens, so the first play starts at once */ V.querySelectorAll('.pw-row[data-tid]').forEach(r => r.addEventListener('click', e => { if (e.target.closest('button, input, a, .daw-tag, [data-pwt], .more')) return; const t = r.querySelector('[data-pwt]'); if (t) t.click(); })); /* anywhere on the row plays the song */ V.querySelectorAll('[data-pwt]').forEach(b => { b.onclick = () => { const t = T[+b.dataset.pwt]; if (!ready(t)) return; clearTimeout(ED.playT); ED.playT = setTimeout(() => { if (!on(t)) playCol(c, +b.dataset.pwt); else if (A.paused) A.play(); else restartNow(); }, 0); }; /* plays on the click itself; double-click still renames */ if (can) b.ondblclick = () => { clearTimeout(ED.playT); edRename(c, T[+b.dataset.pwt].id); }; }); /* click plays, double-click renames */
  V.querySelectorAll('[data-pwmore]').forEach(b => b.onclick = () => songMenu(c, T.find(t => t.id === b.dataset.pwmore))); /* ⋯ and right-click: the song menu (bh-trackmenu) */
  V.querySelectorAll('.pw-row[data-tid]').forEach(r => r.addEventListener('contextmenu', e => { const t = T.find(x => x.id === r.dataset.tid); if (!t || e.target.closest('input, textarea, [contenteditable="true"]')) return; e.preventDefault(); songMenu(c, t); }));
  V.querySelectorAll('[data-upx]').forEach(b => b.onclick = () => { const u = ED.ups[b.dataset.upx]; if (!u) return; delete ED.ups[u.id]; ED.upq = ED.upq.filter(x => x !== u.id); if (u.xhr) u.xhr.abort(); edCommit(id); renderProject(id); });
  if ($('#getcs')) $('#getcs').onclick = getStorageSheet;
  if ($('#ask')) $('#ask').onclick = async () => { if (cloudFullNow()) return getStorageSheet(); try { const q = await api('/v1/cloud/requests'), list = (q.requests || []).filter(x => x.id !== id); list.push({ id, at: Date.now() }); await edCall('PUT', '/v1/cloud/requests', list); st.asked[id] = true; toast('Asked your computer to send ' + c.name + ' to the cloud.'); renderProject(id); } catch (e) { report('download-ask', e); toast("Couldn't ask: " + (e.message || e)); } };
  V.querySelectorAll('[data-discmore]').forEach(b => b.onclick = () => { const g = G.find(x => x.id === b.dataset.discmore); if (!g) return; const R = g.list.filter(ready), rows = [];
    const D = c.discs || [], i = D.findIndex(d => d.id === g.id);
    if (can) rows.push({ label: 'Rename', icon: EI.pen, run: () => edRenameDisc(c, g.id) });
    rows.push({ label: 'Share', icon: EI.link, run: () => typeof openShare === 'function' ? openShare('project', id) : openShareW('project', id, id) });
    if (R.length) rows.push({ label: 'Export', icon: I.dl, run: () => downloadCol(c, R) }, { label: 'Play ' + g.name, icon: I.play, run: () => playCol(c, T.indexOf(R[0])) });
    { const sr = discSoloRow(c, g); if (sr) rows.push(sr); } /* bh-instrumentals: off: the album skips this disc */
    if (can) { rows.push({ label: 'Add songs to this disc', icon: EI.plus, run: () => { ED.addDisc = g.id; $('#pwfile').click(); } });
      if (i > 0) rows.push({ label: 'Move disc up', icon: I.chevL.replace('m15 5-7 7 7 7', 'm5 15 7-7 7 7'), run: () => { edOp({ op: 'moveDisc', colId: c.id, discId: g.id, dir: -1 }); renderProject(c.id); } });
      if (i >= 0 && i < D.length - 1) rows.push({ label: 'Move disc down', icon: I.chevL.replace('m15 5-7 7 7 7', 'm5 9 7 7 7-7'), run: () => { edOp({ op: 'moveDisc', colId: c.id, discId: g.id, dir: 1 }); renderProject(c.id); } });
      if (D.length > 1) rows.push({ label: 'Remove disc (keep its songs)', icon: I.x, run: () => { edOp({ op: 'removeDisc', colId: c.id, discId: g.id }); renderProject(c.id); toast(g.list.length ? 'Disc removed. Its songs moved to the disc above.' : 'Disc removed'); } }); }
    if (rows.length) sheet(g.name, rows); });
  if (!can) return;
  $('#pwcov').onclick = () => edCoverOpen(c); $('#pwadd').onclick = () => $('#pwfile').click(); $('#pwfile').onchange = e => { const d = ED.addDisc; ED.addDisc = null; edAddFiles(c, e.target.files, d || undefined); e.target.value = ''; };
  const field = (el, commit) => { let was = el.value; el.onkeydown = e => { if (e.key === 'Enter') el.blur(); if (e.key === 'Escape') { el.value = was; el.blur(); } }; el.onblur = () => { const v = el.value.trim(); if (v === was.trim()) return; if (commit(v) !== false) was = v; }; };
  field(V.querySelector('[data-ed="title"]'), v => { if (!v) { V.querySelector('[data-ed="title"]').value = c.name; toast('A project needs a name'); return false; } edOp({ op: 'renameProject', colId: id, name: v }); });
  field(V.querySelector('[data-ed="artist"]'), v => edOp({ op: 'setProjectMeta', colId: id, fields: { artists: [v, ...((c.artists || []).slice(1))].filter(Boolean) } }));
  V.querySelectorAll('[data-discren]').forEach(b => b.onclick = () => edRenameDisc(c, b.dataset.discren));
  $('#pwtype').onclick = () => sheet('Project type', Object.entries(TYPES).map(([k, l]) => ({ label: l, on: c.type === k, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { type: k } }); renderProject(c.id); } })));
  if ($('#pwadddisc')) $('#pwadddisc').onclick = () => edAddDisc(c);
  if (ED.focusTitle) { ED.focusTitle = false; const ti = V.querySelector('[data-ed="title"]'); ti.focus(); ti.select(); }
  /* drag a song to reorder it, or onto another disc */
  const clear = () => V.querySelectorAll('.drop-a, .drop-b, .pw-disc.drop').forEach(x => x.classList.remove('drop-a', 'drop-b', 'drop'));
  V.querySelectorAll('.pw-row[data-tid]').forEach(r => {
    r.ondragstart = e => { ED.drag = r.dataset.tid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.name); requestAnimationFrame(() => r.classList.add('drag')); };
    r.ondragend = () => { ED.drag = null; clear(); r.classList.remove('drag'); if (ED.skipped) { ED.skipped = false; renderProject(id); } };
    r.ondragover = e => { if (!ED.drag || ED.drag === r.dataset.tid) return; e.preventDefault(); const b = r.getBoundingClientRect(), after = e.clientY > b.top + b.height / 2; clear(); r.classList.add(after ? 'drop-a' : 'drop-b'); };
    r.ondrop = e => { if (!ED.drag) return; e.preventDefault(); const after = r.classList.contains('drop-a'), d = ED.drag; ED.drag = null; clear(); edMove(c, d, r.dataset.tid, after); }; });
  V.querySelectorAll('.pw-disc[data-disc]').forEach(h => { h.ondragover = e => { if (!ED.drag) return; e.preventDefault(); clear(); h.classList.add('drop'); }; h.ondrop = e => { if (!ED.drag) return; e.preventDefault(); const d = ED.drag; ED.drag = null; clear(); edMoveDisc(c, d, h.dataset.disc); }; });
  V.querySelectorAll('.drawers .cuts').forEach(d => { d.ondragover = e => { if (!ED.drag) return; e.preventDefault(); clear(); d.classList.add('drop'); }; d.ondragleave = e => { if (!d.contains(e.relatedTarget)) d.classList.remove('drop'); }; d.ondrop = e => { if (!ED.drag) return; e.preventDefault(); const t = tById(ED.drag); ED.drag = null; d.classList.remove('drop'); if (t) (d.classList.contains('instd') ? insIn : cutsIn)(c, t); }; }); /* bh-instrumentals: drop a song on a drawer */
}
function edPaintOn(c) { V.querySelectorAll('.pw-row[data-tid]').forEach(r => { const t = colTracks(c).find(x => x.id === r.dataset.tid), o = !!t && Q.rel === 'p:' + c.id && Q.list[Q.i] && Q.list[Q.i].k === tkey(t); r.classList.toggle('on', o); r.classList.toggle('paused', o && A.paused); }); }
function edFilter() { const q = ED.search.trim().toLowerCase(); V.querySelectorAll('.pw-row[data-tid]').forEach(r => { r.hidden = !!q && !r.querySelector('.pw-tt b').textContent.toLowerCase().includes(q); }); }
function edMove(c, drag, target, after) { /* the dropped song goes before or after the one it was dropped on, and onto that song's disc */
  if ((c.discs || []).length > 1 && edDiscOf(c, drag) !== edDiscOf(c, target)) edOp({ op: 'moveTrackDisc', colId: c.id, trackId: drag, discId: edDiscOf(c, target) });
  const L = c.tracks.filter(x => x !== drag); L.splice(L.indexOf(target) + (after ? 1 : 0), 0, drag); if (L.join() !== c.tracks.join()) edOp({ op: 'reorder', colId: c.id, order: L }); renderProject(c.id); }
function edMoveDisc(c, tid, did) { if (edDiscOf(c, tid) === did) return; edOp({ op: 'moveTrackDisc', colId: c.id, trackId: tid, discId: did });
  const L = c.tracks.filter(x => x !== tid), last = L.map(x => edDiscOf(c, x)).lastIndexOf(did); L.splice(last < 0 ? L.length : last + 1, 0, tid); edOp({ op: 'reorder', colId: c.id, order: L }); renderProject(c.id); }
function edInline(holder, value, commit) { const inp = document.createElement('input'); inp.value = value; inp.maxLength = 200; holder.replaceWith(inp); inp.focus(); inp.select(); let done = false;
  const end = ok => { if (done) return; done = true; const v = inp.value.trim(); if (ok && v && v !== value) commit(v); else renderProject(st.proj); };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') end(false); }; inp.onblur = () => end(true); inp.onclick = e => e.stopPropagation(); }
function edRename(c, tid) { const t = colTracks(c).find(x => x.id === tid), b = V.querySelector('.pw-row[data-tid="' + CSS.escape(tid) + '"] .pw-tt b'); if (!t || !b) return; edInline(b, t.title, v => { edOp({ op: 'renameTrack', trackId: tid, title: v }); renderProject(c.id); }); }
function edRenameDisc(c, did) { const d = (c.discs || []).find(x => x.id === did), b = V.querySelector('[data-discren="' + CSS.escape(did) + '"]'); if (!d || !b) return; edInline(b, d.name || 'Disc ' + (c.discs.indexOf(d) + 1), v => { edOp({ op: 'renameDisc', colId: c.id, discId: did, name: v === 'Disc ' + (c.discs.indexOf(d) + 1) ? '' : v }); renderProject(c.id); }); }
async function edShuffle(c) { const T = colTracks(c), R = albT(c).filter(t => (st.have || {})[tkey(t)] !== false); if (!R.length) return toast(onlyOnMsg());
  await playCol(c, T.indexOf(R[Math.floor(Math.random() * R.length)])); if (Q.rel !== 'p:' + c.id || Q.i < 0) return;
  const cur = Q.list[Q.i], rest = Q.list.filter((x, j) => j !== Q.i); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const k = rest[i]; rest[i] = rest[j]; rest[j] = k; } Q.list = [cur, ...rest]; Q.i = 0; }
function edTrackMenu(c, t) { if (!t) return; const can = edCan(c), T = colTracks(c), i = T.indexOf(t), here = edDiscOf(c, t.id), rows = [{ label: 'Play', icon: I.play, run: () => playCol(c, i) }];
  if (can) { rows.push({ label: 'Rename', icon: EI.pen, run: () => edRename(c, t.id) }); if ((c.discs || []).length > 1) edGroups(c, T, true).filter(g => g.id !== here).forEach(g => rows.push({ label: 'Move to ' + g.name, icon: I.cd, run: () => edMoveDisc(c, t.id, g.id) })); }
  rows.push((st.have || {})[tkey(t)] === false && cloudFullNow() ? { label: 'Get cloud storage', icon: I.dl, run: getStorageSheet } : { label: 'Download', icon: I.dl, run: () => downloadCol(c, [t]) });
  if (can) rows.push({ label: 'Move to undesignated', icon: I.x, run: () => cutsIn(c, t) }); /* bh-addlib */
  if (can) rows.push({ label: 'Remove from project', icon: I.x, run: () => { edOp({ op: 'removeTrack', colId: c.id, trackId: t.id }); toast('Removed ' + t.title + (ED.web ? '' : '. It stays in Songs on your computer.')); renderProject(c.id); } });
  sheet(t.title, rows); }
/* cover tools for the project menus (phone ⋯ at the top, wide ⋯): choose one of the project's covers, upload a new one, download the cover */
const coverCan = c => !!(c && auth.currentUser && c.type !== 'folder' && !c.mine && !c.archived && !c.example && !c.cdOnly && !verified(c));
function coverSet(c, items, sel) { Object.assign(CV, { c, items, sel, removed: new Set(), busy: false, opt: false, feat: false }); return cvDone(); } /* the cover window's own save, without the window */
function coverChoose(c) { const L = [...(c.covers || [])].reverse().map(x => ({ kind: 'cloud', id: x.id, added: x.added })); L.push({ kind: 'grad' });
  links(L.filter(x => x.kind === 'cloud').map(x => 'art:' + x.id)).catch(() => ({})).then(() => sheet('Choose cover', L.map((x, i) => ({ label: x.kind === 'grad' ? 'Colour cover' : x.added ? 'Added ' + edDay(x.added) : 'Cover', icon: '<span class="cvth" style="' + (x.kind === 'grad' ? colArt(c) : "background-image:url('" + ((st.clinks || {})['art:' + x.id] || '') + "')") + '"></span>', on: x.kind === 'grad' ? !c.cover : x.id === c.cover, run: () => coverSet(c, L, i) })))); }
function coverUpload(c) { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.onchange = async () => { const x = f.files && f.files[0]; if (!x) return; if (x.size > 40e6) return toast('That image is too big (over 40 MB).');
  try { toast('Uploading cover…'); const blob = await edSquare(x); await coverSet(c, [{ kind: 'new', blob, url: URL.createObjectURL(blob), added: Date.now() }], 0); toast('Cover updated'); } catch (e) { toast("Couldn't use that image"); } }; f.click(); }
function coverDownload(c) { Object.assign(CV, { c, items: [c.cover ? { kind: 'cloud', id: c.cover } : { kind: 'grad' }], sel: 0 }); return cvOption('dl'); }
const coverRows = c => [...(coverCan(c) ? [{ label: 'Choose cover', icon: EI.img, run: () => coverChoose(c) }, { label: 'Upload new cover', icon: EI.up, run: () => coverUpload(c) }] : []), { label: 'Download cover', icon: I.dl, run: () => coverDownload(c) }];
/* bh-plogo: the project logo (shows on the CD and on shared links): PNG, WebP or SVG (drawn as a PNG), transparency kept, at most 1024 px */
const logoRows = c => coverCan(c) ? [{ label: c.logo ? 'Replace project logo' : 'Upload project logo', icon: EI.up, run: () => logoUpload(c) }, ...(c.logo ? [{ label: 'Remove project logo', icon: EI.trash, run: () => { edOp({ op: 'setLogo', colId: c.id, logoId: null }); renderProject(c.id); toast('Project logo removed'); } }] : [])] : [];
async function logoPrep(f) { const svg = f.type === 'image/svg+xml' || String(f.name || '').toLowerCase().endsWith('.svg'); if (!svg && f.type !== 'image/png' && f.type !== 'image/webp') throw new Error('Use a PNG, WebP or SVG logo');
  const url = URL.createObjectURL(f); try { const im = new Image(); im.src = url; await im.decode(); let w = im.naturalWidth || 1024, h = im.naturalHeight || 1024; if (!svg && w <= 1024 && h <= 1024) return f;
    const z = svg && Math.max(w, h) < 512 ? 1024 / Math.max(w, h) : Math.min(1, 1024 / Math.max(w, h)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * z)); cv.height = Math.max(1, Math.round(h * z)); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
    return await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error("Couldn't read that logo")), f.type === 'image/webp' ? 'image/webp' : 'image/png', .92)); } finally { URL.revokeObjectURL(url); } }
function logoUpload(c) { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/webp,image/svg+xml,.png,.webp,.svg'; f.onchange = async () => { const x = f.files && f.files[0]; if (!x) return; if (x.size > 20e6) return toast('That logo is too big (over 20 MB).');
  try { toast('Uploading project logo…'); const b = await logoPrep(x), id = edId(); await edXhr(null, 'PUT', '/v1/cloud/file/' + encodeURIComponent('logo:' + id), b, b.type || 'image/png'); await links(['logo:' + id], true).catch(() => {}); edOp({ op: 'setLogo', colId: c.id, logoId: id }); renderProject(c.id); toast('Project logo updated'); } catch (e) { toast(e.message && e.message.indexOf('logo') >= 0 ? e.message : "Couldn't use that logo"); report('web-logo', e); } }; f.click(); }
function logoImg(c, cls) { if (!c.logo) return ''; const u = st.clinks && st.clinks[c.logo]; if (!u) { st.logoAsk = st.logoAsk || {}; if (!st.logoAsk[c.logo]) { st.logoAsk[c.logo] = 1; links([c.logo]).then(L => { if (L[c.logo] && st.proj === c.id) renderProject(c.id); }).catch(() => {}); } return ''; }
  return '<img class="' + cls + '" src="' + esc(u) + '" alt="' + esc(c.name + ' logo') + '">'; }
function phoneProjMenu(c, R) { const can = verCan(c); /* owner: projects can be renamed on the phone too (management first) */
  sheet(c.name, [...(can ? [{ label: 'Rename', icon: EI.pen, run: async () => { const v = await fAsk('Rename project', c.name, 'Save'); const n = v == null ? '' : String(v).trim().slice(0, 200); if (!n || n === c.name) return; edOp({ op: 'renameProject', colId: c.id, name: n }); renderProject(c.id); toast('Renamed to ' + n); } }, { label: 'Settings', icon: DSWI.tools, run: () => edProjSettings(c) }, { sep: 1 }] : []), ...coverRows(c), ...logoRows(c), { sep: 1 }, { label: 'Download project (zip)', icon: I.dl, run: () => downloadCol(c, R) }, { label: 'Open CD Player', icon: I.mp.replace(/width="\\d+" height="\\d+"/, 'width="20" height="20"'), run: () => openCD(discFor('col:' + c.id)) }, ...(can ? [{ sep: 1 }, { label: 'Move to Undesignated…', icon: I.x, run: () => projUndes(c) }] : [])]); } /* bh-instrumentals: Move to Undesignated */
const pwSimple = () => { try { return localStorage.getItem('pwSimple') === '1'; } catch (e) { return false; } }; /* simple view of a project (bottom-right eye, like the desktop viewer) */
/* owner: one menu for ⋯, the same order everywhere and like the desktop's: Rename, Settings, Share, Export, then Move and Duplicate */
const edOther = c => (st.cloud.cols || []).filter(o => o.id !== c.id && o.type !== 'folder' && edCan(o));
const cdKeyPlay = () => { try { return localStorage.getItem('cdKeyPlay') !== '0'; } catch (e) { return true; } };
/* bh-trackmenu: one song menu on the web, the phone and the desktop app, after Untitled's: the project name on top · Play, Open in <DAW>, Add to queue ·
   Details…, Rename · Export, Move ›, Duplicate ›, Add to ›, Status ›, Versions › · Move to undesignated, Remove from project. The ⋯ and right-click open it.
   Left out here because nothing on the web is behind them: Edit (the desktop's song editor), Song folder (song folders live on the computer) and Delete (a song is deleted on the computer). */
const TST = { demo: 'Demo', unmixed: 'Unmixed', final: 'Final' };
const verCan = c => !!(c && auth.currentUser && c.type !== 'folder' && !c.mine && !c.archived && !c.example && !c.cdOnly && !verified(c)); /* like edCan, on phones too */
const subR = txt => '<span class="si-r">' + (txt ? '<small>' + esc(txt) + '</small>' : '') + DSWI.chev + '</span>';
const songOn = (c, t) => Q.rel === 'p:' + c.id && Q.i >= 0 && !!Q.list[Q.i] && Q.list[Q.i].k === tkey(t);
/* the project menu's icons (Untitled's look: outlined, 22 px) */
const PMI = { link: dswSvg('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', 22), queue: dswSvg('M4 6h13M4 11h13M4 16h7M17 14v6M14 17h6', 22),
  pin: dswSvg('M12 17v5M8 3h8M9 3v5l-3 5v1h12v-1l-3-5V3', 22), folder: dswSvg('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 22),
  copy: dswSvg('M9 9h11v11H9zM5 15H4V4h11v1', 22), trash: dswSvg('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', 22) };
/* Add to queue for a whole project: its songs that can play, after the one playing (and after songs you already added); nothing playing: it plays */
async function colQueue(c) { const T = albT(c).filter(t => (st.have || {})[tkey(t)] !== false); if (!T.length) return toast('Nothing in ' + c.name + ' can play here yet');
  if (Q.i < 0 || !Q.list[Q.i]) { toast('Playing ' + c.name); return playCol(c, 0, true); }
  try { await plinks(T.map(tkey)); } catch (e) { return toast(e.message); } const n = DSW.qadd && DSW.qadd.i === Q.i ? DSW.qadd.n : 0;
  Q.list.splice(Q.i + 1 + n, 0, ...T.map(t => ({ n: t.title, k: tkey(t), url: st.plinks[tkey(t)], ext: t.ext, hand: 1 }))); DSW.qadd = { i: Q.i, n: n + T.length }; toast('Added ' + c.name + ' to the queue'); }
async function songQueue(c, t) { if (Q.i < 0 || !Q.list[Q.i]) { toast('Playing ' + t.title); return (c.tracks || []).includes(t.id) ? playCol(c, colTracks(c).indexOf(t)) : insPlay(t.id); } try { await plinks([tkey(t)]); } catch (e) { return toast(e.message); } const n = DSW.qadd && DSW.qadd.i === Q.i ? DSW.qadd.n : 0;
  Q.list.splice(Q.i + 1 + n, 0, { n: t.title, k: tkey(t), url: st.plinks[tkey(t)], ext: t.ext, hand: 1 }); DSW.qadd = { i: Q.i, n: n + 1 }; toast('Added ' + t.title + ' to the queue'); }
const songTrack = (t, x) => Object.assign({ id: t.id, title: t.title, artist: t.artist || '', ext: t.ext, dur: t.dur || 0, size: t.size || 0, added: t.added || Date.now() }, x || {});
function songMoveRows(c, t) { const here = edDiscOf(c, t.id), mv = [];
  if ((c.discs || []).length > 1) edGroups(c, colTracks(c), true).filter(g => g.id !== here).forEach(g => mv.push({ label: g.name, icon: I.cd, run: () => { edMoveDisc(c, t.id, g.id); renderProject(c.id); dswRe(); } }));
  edOther(c).forEach(o => mv.push({ label: o.name, icon: I.lib, run: () => { edOp({ op: 'addTrack', colId: o.id, track: songTrack(t) }); edOp({ op: 'removeTrack', colId: c.id, trackId: t.id }); dswClose(); renderProject(c.id); toast('Moved ' + t.title + ' to ' + o.name); } }));
  return mv; }
function songMove(c, t) { const mv = songMoveRows(c, t); if (!mv.length) return toast('Make another project first'); sheet('Move ' + t.title + ' to', mv); }
function songDupSheet(c, t) { const O = edOther(c); sheet('Duplicate ' + t.title, [{ label: 'Here', icon: DSWI.copy, run: () => songDup(c, t, c) }].concat(O.length ? [{ sep: 1 }, { head: 'To another project' }].concat(O.map(o => ({ label: o.name, icon: I.lib, run: () => songDup(c, t, o) }))) : [])); }
/* Duplicate makes a real copy, like the desktop's: the active version's audio goes up again as a new song (the desktop downloads it like any song added here) */
async function songDup(c, t, to) { const ci = st.cinfo; if (ci && ci.canUpload === false) return toast('Your cloud plan has ended. Choose a plan to continue uploading.');
  const k = tkey(t), v = dswCur(t); toast('Duplicating ' + t.title + '…');
  try { await links([k]); if (!st.clinks[k]) throw new Error('This song has not been uploaded to the cloud'); const r = await fetch(st.clinks[k]); if (!r.ok) throw new Error('Could not read ' + t.title + ' (' + r.status + ')'); const blob = await r.blob();
    if (ci && ci.limit && ci.bytes + blob.size > ci.limit) throw new Error('Your cloud storage is full. Free up space or choose a larger plan, then try again.');
    const u = { id: edId(), file: blob, size: blob.size, pct: 0 }; if (u.size > 40e6) await edBig(u); else await edXhr(u, 'PUT', '/v1/cloud/file/' + encodeURIComponent(u.id), blob, blob.type || 'application/octet-stream');
    (st.have = st.have || {})[u.id] = true; const same = to.id === c.id, disc = same && (c.discs || []).length > 1 ? edDiscOf(c, t.id) : null;
    edOp(Object.assign({ op: 'addTrack', colId: to.id, track: songTrack(t, { id: u.id, title: t.title + ' (copy)', ext: v.ext || t.ext || 'mp3', dur: v.dur || t.dur || 0, size: u.size, added: Date.now() }) }, disc ? { disc } : {}));
    const f = {}; ['key', 'bpm', 'status', 'lyrics'].forEach(x => { if (t[x]) f[x] = t[x]; }); if (Object.keys(f).length) edOp({ op: 'setTrackMeta', trackId: u.id, fields: f });
    if (same) { const o = (c.tracks || []).filter(x => x !== u.id), at = o.indexOf(t.id); if (at >= 0) { o.splice(at + 1, 0, u.id); edOp({ op: 'reorder', colId: c.id, order: o }); } } /* the copy sits right after the song, like the desktop's */
    api('/v1/cloud').then(x => { st.cinfo = x; }).catch(() => {}); toast('Duplicated ' + t.title + (same ? '' : ' into ' + to.name)); if (st.proj) renderProject(st.proj); }
  catch (e) { report('web-dup', e); toast(edErrText(e)); } }
function songAddSheet(c, t) { const O = edCan(c) ? edOther(c) : [], ready = dswReady(t);
  sheet('Add ' + t.title + ' to', (ready ? [{ label: 'Queue', icon: DSWI.queue, run: () => songQueue(c, t) }] : []).concat(O.length ? [{ sep: 1 }, { head: 'Another project' }].concat(O.map(o => ({ label: o.name, icon: I.lib, run: () => { edOp({ op: 'addTrack', colId: o.id, track: songTrack(t) }); toast(t.title + ' is in ' + o.name + ' too'); } }))) : [])); }
function songStatus(c, t) { const now = t.status || 'demo'; sheet('Status', Object.keys(TST).map(k => ({ label: TST[k], on: now === k, run: () => { if (now === k) return; edOp({ op: 'setTrackMeta', trackId: t.id, fields: { status: k } }); renderProject(c.id); toast(t.title + ': ' + TST[k]); } }))); }
/* Versions ›: newest first, the active one ticked; tap one to make it active; then Add new version… (upload) and Manage versions… (the versions screen) */
function songVersions(c, t) { const vc = verCan(c), cur = dswCur(t), day = ts => ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  sheet('Versions', dswVers(t).slice().reverse().map(v => ({ label: v.orig ? 'Original' : v.name || 'Version', icon: '<i style="width:20px;flex:none"></i>', on: v.id === cur.id, right: '<span class="si-r"><small>' + esc(day(v.added)) + '</small></span>', disabled: !vc && v.id !== cur.id,
    run: () => { if (!vc || v.id === cur.id) return; edOp({ op: 'setActiveVersion', trackId: t.id, versionId: v.id }); toast('Now using ' + (v.orig ? 'Original' : v.name)); if (st.proj) renderProject(st.proj); dswRe(); } }))
    .concat([{ sep: 1 }], vc ? [{ label: 'Add new version…', icon: DSWI.plus, run: () => { dswOpen(c, t, 'info'); DSW.repl = false; const f = $('#dsw-file'); if (f) f.click(); } }] : [], [{ label: 'Manage versions…', icon: DSWI.sheet, run: () => dswOpen(c, t, 'info') }])); }
/* source tags (bh-srctag): a song saved from someone's chat message or post (in Compass Music Player on a computer) keeps who sent it in
   t.from { kind, handle, artist, name, chatId, msgId, postId, threadId, at }: ids and a name only, never the message's words. Its chip shows
   their artist name, else @username. Tap it: where it came from, View profile, Remove tag. Messages and Social threads are in
   Compass Music Player on a computer, so the way to the message is there; a post opens their profile, where it is. Blocks either way
   (you blocked them, or no such profile for you): the name shows, the profile doesn't open. */
const SRCK = ['dm', 'group', 'channel', 'post', 'reply'], SRCP = {};
const srcOf = t => t && t.from && typeof t.from === 'object' && SRCK.indexOf(t.from.kind) >= 0 ? t.from : null;
const srcName = f => { const P = f.handle && SRCP[f.handle]; return (P && P.artist_on && P.artist) || f.artist || (f.handle ? '@' + f.handle : f.name || 'Someone'); };
const srcWhere = f => ({ dm: 'Sent to you in a message', group: 'Sent in a group', channel: 'Posted in a channel', reply: 'From a reply in The Stream', post: f.threadId ? 'From a thread in The Stream' : 'From a post in Social' })[f.kind];
const srcTracks = () => (st.cloud && st.cloud.tracks) || [];
function srcChip(t, cls) { const f = srcOf(t); if (!f) return ''; srcWarm(f.handle); const nm = srcName(f), P = (f.handle && SRCP[f.handle]) || {}, av = P.avatar || '';
  return '<span class="srcchip' + (cls ? ' ' + cls : '') + '" role="button" tabindex="0" data-srcchip="' + esc(t.id) + '" data-cls="' + esc(cls || '') + '" data-h="' + esc(f.handle || '') + '" title="' + esc(srcWhere(f)) + '" aria-label="' + esc('From ' + nm + '. ' + srcWhere(f)) + '"><i class="srcav"' + (av ? ' style="background-image:url(&quot;' + esc(av) + '&quot;)"' : '') + '>' + (av ? '' : esc(nm.replace(/^@/, '').slice(0, 1).toUpperCase())) + '</i><span>' + esc(nm) + '</span></span>'; }
function srcWarm(h) { if (!h || SRCP[h] || !auth.currentUser) return; SRCP[h] = { handle: h };
  api('/v1/u/' + encodeURIComponent(h)).then(j => { SRCP[h] = j.profile || SRCP[h]; document.querySelectorAll('[data-srcchip]').forEach(el => { if (el.dataset.h !== h) return; const t = srcTracks().find(x => x.id === el.dataset.srcchip); if (t) el.outerHTML = srcChip(t, el.dataset.cls || ''); }); }).catch(e => { SRCP[h] = { handle: h, gone: e.status === 404 }; }); }
async function srcCheck(f) { if (!f.handle) return 'There’s no profile to open for ' + srcName(f) + '.';
  try { const j = await api('/v1/u/' + encodeURIComponent(f.handle)); SRCP[f.handle] = j.profile || SRCP[f.handle]; return j.profile && j.profile.blocked ? 'You blocked ' + srcName(f) + ', so their profile stays closed.' : ''; }
  catch (e) { if (e.status === 404) SRCP[f.handle] = { handle: f.handle, gone: true }; return e.status === 404 ? srcName(f) + '’s profile isn’t available.' : e.message || 'Couldn’t reach Compass. Try again.'; } }
async function srcProfile(f) { const why = await srcCheck(f); if (why) return toast(why); const d = $('#dsw'); if (d && !d.hidden) dswClose(); rGo('#/u/' + encodeURIComponent(f.handle)); }
async function srcPost(f) { /* the post itself is a Feed thread on the computer; here: their profile, where it is, or kindly that it's gone */
  try { await api('/v1/posts/' + encodeURIComponent(f.postId)); } catch (e) { if (e.status !== 404 && e.status !== 403) return toast(e.message || 'Couldn’t reach Compass');
    const title = f.kind === 'reply' ? 'That reply is gone' : 'That post is gone', why = f.handle ? await srcCheck(f) : 'none';
    if (why) return toast(title + '. ' + (why === 'none' ? 'It was deleted, or you can’t see it anymore.' : why));
    return sheet(title, [{ head: 'It was deleted, or you can’t see it anymore.' }, { label: 'View ' + srcName(f) + '’s profile', icon: I.user, run: () => srcProfile(f) }]); }
  toast('It’s under Posts on ' + srcName(f) + '’s profile. Tap the tag in Compass Music Player on your computer to go straight to it.'); srcProfile(f); }
function srcRemove(t) { edOp({ op: 'clearSource', trackId: t.id }); toast('Tag removed from ' + t.title); if (st.proj) renderProject(st.proj); const d = $('#dsw'); if (d && !d.hidden && DSW.t === t && DSW.c) dswOpen(DSW.c, t, DSW.screen); }
function srcSheet(t) { const f = srcOf(t); if (!f) return; const nm = srcName(f), P = f.handle && SRCP[f.handle], b = !!(P && P.blocked), gone = !!(P && P.gone), msg = f.kind === 'dm' || f.kind === 'group' || f.kind === 'channel', rows = [{ head: srcWhere(f) }];
  if (msg) rows.push({ label: 'Go to the message', icon: EI.link, run: () => toast('Messages are in Compass Music Player on your computer. Tap the tag there to go to this one.') });
  else rows.push({ label: f.kind === 'reply' ? 'Open the reply' : f.threadId ? 'Open the thread' : 'Open the post', icon: EI.link, run: () => srcPost(f) });
  if (f.handle) rows.push({ label: b ? 'View profile (blocked)' : gone ? 'Profile not available' : 'View profile', icon: I.user, disabled: b || gone, run: () => srcProfile(f) });
  if (auth.currentUser) rows.push({ sep: 1 }, { label: 'Remove tag', icon: I.x, run: () => srcRemove(t) });
  sheet('From ' + nm, rows); }
/* a tap on a chip opens its sheet, not the row's play or rename (capture: before the row's own handlers) */
['click', 'keydown'].forEach(ev => document.addEventListener(ev, e => { const c = e.target instanceof Element && e.target.closest('[data-srcchip]'); if (!c || (ev === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); e.stopPropagation(); const t = srcTracks().find(x => x.id === c.dataset.srcchip); if (t) srcSheet(t); }, true));
['dblclick', 'contextmenu'].forEach(ev => document.addEventListener(ev, e => { const c = e.target instanceof Element && e.target.closest('[data-srcchip]'); if (!c) return; e.preventDefault(); e.stopPropagation(); if (ev === 'contextmenu') { const t = srcTracks().find(x => x.id === c.dataset.srcchip); if (t) srcSheet(t); } }, true));
function songMenu(c, t) { if (!c || !t) return; const can = edCan(c), ready = dswReady(t), d = dawOf(t), on = songOn(c, t) && !A.paused, cur = dswCur(t), rows = [];
  if (srcOf(t)) rows.push({ label: 'From ' + srcName(srcOf(t)), icon: I.user, run: () => srcSheet(t) }, { sep: 1 }); /* bh-srctag: who sent it, at the top */
  if (ready) rows.push({ label: on ? 'Pause' : 'Play', icon: on ? I.pause : I.play, run: () => on ? A.pause() : songOn(c, t) && A.paused ? A.play() : playCol(c, colTracks(c).indexOf(t)) });
  if (d) rows.push({ label: 'Open in ' + d.name, icon: d.icon, run: () => dawSheet(t) });
  if (ready) rows.push({ label: 'Add to queue', icon: DSWI.queue, run: () => songQueue(c, t) });
  rows.push({ sep: 1 }, { label: 'Details…', icon: DSWI.sheet, run: () => dswOpen(c, t) });
  if (can) rows.push({ label: 'Rename', icon: EI.pen, run: () => edRename(c, t.id) });
  rows.push({ sep: 1 });
  if (ready && (st.have || {})[tkey(t)] !== false) rows.push({ label: 'Export', icon: I.dl, run: () => downloadCol(c, [t]) }); else if (ready && cloudFullNow()) rows.push({ label: 'Get cloud storage', icon: I.dl, run: getStorageSheet });
  if (can && songMoveRows(c, t).length) rows.push({ label: 'Move', icon: DSWI.move, right: subR(), run: () => songMove(c, t) });
  if (can) rows.push({ label: 'Duplicate', icon: DSWI.copy, right: subR(), run: () => songDupSheet(c, t) });
  if (ready || (can && edOther(c).length)) rows.push({ label: 'Add to', icon: DSWI.plus, right: subR(), run: () => songAddSheet(c, t) });
  if (can) rows.push({ label: 'Status', icon: DSWI.st, right: subR(TST[t.status || 'demo']), run: () => songStatus(c, t) });
  rows.push({ label: 'Versions', icon: DSWI.vers, right: subR(cur.orig ? 'Original' : cur.name), run: () => songVersions(c, t) });
  { const L = insRows(c, t); if (L.length) rows.push({ sep: 1 }, ...L); } /* bh-instrumentals: Play song / instrumental, Link…, Unlink… */
  const vc = verCan(c); if (vc || can) rows.push({ sep: 1 }); /* on phones too (verCan): Move to undesignated / instrumentals */
  if (vc && (c.tracks || []).includes(t.id)) rows.push({ label: 'Move to undesignated', icon: I.x, run: () => cutsIn(c, t) }, { label: 'Move to instrumentals', icon: PMI.link, run: () => insIn(c, t) });
  if (can) rows.push({ label: 'Remove from project', icon: I.x, run: () => { edOp({ op: 'removeTrack', colId: c.id, trackId: t.id }); renderProject(c.id); toast('Removed ' + t.title); } });
  if (srcOf(t) && auth.currentUser) rows.push({ label: 'Remove tag', icon: I.x, run: () => srcRemove(t) });
  while (rows.length && rows[rows.length - 1].sep) rows.pop(); while (rows.length && rows[0].sep) rows.shift();
  const so = insOf(t).map(tById)[0]; sheet(so ? t.title + ' (' + so.title + ')' : c.name, rows.filter((r, k) => !(r.sep && rows[k - 1] && rows[k - 1].sep))); }
function edProjMenu(c) { const can = edCan(c), rows = [];
  if (can) rows.push({ label: 'Rename', icon: EI.pen, run: () => { const i = V.querySelector('[data-ed="title"]'); if (i) { i.focus(); i.select(); } } }, { label: 'Settings', icon: DSWI.tools, run: () => edProjSettings(c) });
  rows.push({ label: 'Share', icon: EI.link, run: () => typeof openShare === 'function' ? openShare('project', c.id) : openShareW('project', c.id, c.id) });
  rows.push({ label: 'Export', icon: I.dl, run: () => sheet('Export ' + c.name, [{ label: 'Project (zip)', icon: I.dl, run: () => downloadCol(c) }, { label: 'Cover', icon: I.dl, run: () => coverDownload(c) }]) });
  if (can) rows.push({ label: 'Add tracks', icon: EI.plus, run: () => { const f = $('#pwfile'); if (f) f.click(); } }, { label: 'Change cover', icon: EI.img, run: () => edCoverOpen(c) }, { label: 'Add disc', icon: I.cd, run: () => edAddDisc(c) }); /* bh-addlib */
  rows.push({ label: 'Open CD Player', icon: I.mp.replace('width="44" height="44"', 'width="20" height="20"'), run: () => openCD(discFor('col:' + c.id)) });
  if (verCan(c)) rows.push({ label: 'Move to Undesignated…', icon: I.x, run: () => projUndes(c) }); /* bh-instrumentals */
  if (can) rows.push({ label: 'Delete project', icon: EI.trash, run: () => edDelete(c) });
  sheet(c.name, rows); }
/* the project's settings: type, logo, the undesignated drawer, the Untitled link (what used to sit in the long ⋯ list) */
function edProjSettings(c) { sheet(c.name + ' settings', [
  { label: 'Type: ' + (TYPES[c.type] || 'Album'), icon: I.lib, run: () => sheet('Project type', Object.entries(TYPES).map(([k, l]) => ({ label: l, on: c.type === k, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { type: k } }); renderProject(c.id); } }))) },
  ...logoRows(c), { label: (c.cutsHidden ? 'Show' : 'Hide') + ' undesignated drawer', icon: I.lib, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { cutsHidden: !c.cutsHidden } }); renderProject(c.id); } },
  { label: (c.instHidden ? 'Show' : 'Hide') + ' instrumentals drawer', icon: I.lib, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { instHidden: !c.instHidden } }); renderProject(c.id); } }, /* bh-instrumentals */
  { label: c.actShow ? 'Hide this project from my activity' : 'Show this project in my activity', icon: I.user, run: () => { edOp({ op: 'setProjectMeta', colId: c.id, fields: { actShow: !c.actShow } }); renderProject(c.id); presTick(true); } }, /* bh-presence */
  { label: 'Match to an Untitled link', icon: EI.link, run: () => utwOpen(c) }]); }
/* Match to an Untitled link (bh-zipimp), as on the desktop: the worker reads the Untitled project page, the songs are matched by title,
   a preview shows the order, what did not match and the new cover, and nothing changes until Apply. Wide screens, editable projects. */
const UTW = { c: null, res: null, m: null, busy: false, msg: '', link: '' };
const utFold = s => String(s == null ? '' : s).normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/[\\u2018\\u2019'\\u0060\\u00b4]/g, '').replace(/\\s*&\\s*/g, ' and ');
const UT_FEAT = /\\s*[(\\[{]\\s*(?:feat|ft|featuring|with)\\b\\.?[^)\\]}]*[)\\]}]|\\s+[-–—]?\\s*(?:feat|ft|featuring)\\b\\.?\\s.*$/gi;
const UT_VER = /\\s*[(\\[{][^)\\]}]*\\b(?:demo|final|master(?:ed)?|unmastered|premaster|mix(?:ed|down)?|rough|bounce|wip|draft|explicit|clean|dirty|edit|remaster(?:ed)?|v\\s?\\d+|ver(?:sion)?\\s?\\d*|take\\s?\\d+|alt(?:ernate)?|prod|produced|\\d{2,3}\\s?bpm|copy|\\d{1,2})\\b[^)\\]}]*[)\\]}]/gi;
const UT_VER_END = /(?:\\s+|\\s*[-_–—]\\s*)(?:v\\s?\\d+|ver(?:sion)?\\s?\\d+|final|demo|master(?:ed)?|unmastered|mix\\s?\\d*|rough|bounce|wip|draft|take\\s?\\d+|alt)$/i;
const UT_EXT = /\\.(mp3|wav|m4a|aac|flac|ogg|opus|aif|aiff)$/i;
const utK1 = s => utFold(String(s == null ? '' : s).replace(UT_EXT, '')).replace(UT_FEAT, '').replace(/[^a-z0-9]+/g, ' ').trim();
const utK2 = s => { let x = utFold(String(s == null ? '' : s).replace(UT_EXT, '')).replace(UT_FEAT, '').replace(UT_VER, '').replace(/^\\s*(?:track\\s*)?\\d{1,3}\\s*[-._)\\]]+\\s*|^\\s*0\\d{1,2}\\s+/, '').replace(/_+/g, ' ').trim(); for (let i = 0; i < 3; i++) x = x.replace(UT_VER_END, '').trim(); return x.replace(/[^a-z0-9]+/g, ' ').trim(); };
const utK3 = s => utK2(s).replace(/ /g, '');
function utSim(a, b) { if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0; const bg = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; }, A = bg(a), B = bg(b); let n = 0; for (const [g, k] of A) n += Math.min(k, B.get(g) || 0); return 2 * n / (a.length + b.length - 2); }
function utMatch(c, tracks) {
  const songs = colTracks(c), free = new Set(songs.map(t => t.id)), map = tracks.map(x => ({ n: x.n, title: x.title, tid: null, close: false }));
  for (const f of [utK1, utK2, utK3]) { const idx = new Map(); songs.forEach(t => { if (!free.has(t.id)) return; const k = f(t.title); if (!k) return; const a = idx.get(k) || []; a.push(t.id); idx.set(k, a); });
    for (const m of map) { if (m.tid) continue; const a = idx.get(f(m.title)), id = a && a.find(x => free.has(x)); if (id) { m.tid = id; free.delete(id); } } }
  const pairs = []; map.forEach((m, i) => { if (m.tid) return; const a = utK3(m.title); if (a.length < 4) return; songs.forEach(t => { if (!free.has(t.id)) return; const b = utK3(t.title); if (b.length < 4) return; const s = utSim(a, b); if (s >= .84) pairs.push([s, i, t.id]); }); });
  pairs.sort((x, y) => y[0] - x[0]).forEach(p => { const i = p[1], id = p[2]; if (map[i].tid || !free.has(id)) return; map[i].tid = id; map[i].close = true; free.delete(id); });
  return { map, extra: songs.filter(t => free.has(t.id)).map(t => t.id) };
}
const utT = id => (st.cloud.tracks || []).find(t => t.id === id);
function utwOpen(c) { cvCamStop(); if (UTW.res && UTW.res.url0) URL.revokeObjectURL(UTW.res.url0); Object.assign(UTW, { c, res: null, m: null, busy: false, msg: '', link: c.source && /untitled\\.stream/i.test(c.source) ? c.source : '' });
  let m = $('#cvm'); if (!m) { m = document.createElement('div'); m.id = 'cvm'; document.body.appendChild(m); m.onclick = e => { if (e.target === m) cvClose(); }; }
  m.hidden = false; m.classList.add('in'); utwPaint(); setTimeout(() => m.classList.remove('in'), 250); const i = $('#utwl'); if (i) i.focus(); }
function utwPaint() { const m = $('#cvm'); if (!m || m.hidden) return; const c = UTW.c, R = UTW.res, M = UTW.m;
  let body = '';
  if (R) { const matched = M.map.filter(x => x.tid).length, cur = c.cover && (st.clinks || {})['art:' + c.cover], nameDiff = !!R.title && R.title !== c.name, artNow = (c.artists || []).filter(Boolean).join(', '), artDiff = !!R.artist && R.artist !== artNow;
    const opt = (id, on, dis, label, small) => '<label class="utw-o"><input type="checkbox" id="' + id + '"' + (on && !dis ? ' checked' : '') + (dis ? ' disabled' : '') + '><span><b>' + label + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</span></label>';
    body = '<div class="utw-top"><div class="utw-covs">' + (R.blob ? '<figure><span class="utw-cv" style="' + (cur ? 'background-image:url(&quot;' + esc(cur) + '&quot;)' : '') + '"></span><figcaption>Now</figcaption></figure><figure><img class="utw-cv" src="' + R.url0 + '" alt="The cover on Untitled"><figcaption>On Untitled</figcaption></figure>' : '<p class="utw-s">' + esc(R.coverErr || 'The Untitled page has no cover that can be used.') + '</p>') + '</div><div class="utw-opts">'
      + opt('utw-order', matched > 0, !matched || !R.tracks.length, 'Put the tracklist in Untitled’s order', R.tracks.length ? matched + ' of ' + R.tracks.length + ' songs on Untitled match songs in this project.' : 'Untitled did not list the tracks on this page, so the order cannot be matched.')
      + opt('utw-cover', !!R.blob, !R.blob, 'Use the cover from Untitled', R.blob ? (c.cover ? 'The current cover is kept.' : 'The project has no cover yet.') : 'No cover to use.')
      + (nameDiff ? opt('utw-name', false, false, 'Use the title “' + esc(R.title) + '”', 'Now “' + esc(c.name) + '”') : '')
      + (artDiff ? opt('utw-artist', false, false, 'Use the artist “' + esc(R.artist) + '”', artNow ? 'Now “' + esc(artNow) + '”' : 'The project has no artist yet.') : '') + '</div></div>'
      + (R.tracks.length ? '<h3 class="utw-h">Tracklist on Untitled</h3><ol class="utw-list">' + M.map.map(x => { const t = x.tid && utT(x.tid); return '<li class="' + (t ? (x.close ? 'close' : 'ok') : 'miss') + '"><span class="utw-n">' + x.n + '</span><span class="utw-t"><b>' + esc(x.title) + '</b><small>' + (t ? (x.close ? 'Close match: ' : 'Matches ') + esc(t.title) : 'Not in this project') + '</small></span></li>'; }).join('') + '</ol>' : '')
      + (R.tracks.length && M.extra.length ? '<h3 class="utw-h">In this project, not on Untitled</h3><ul class="utw-list">' + M.extra.map(utT).filter(Boolean).map(t => '<li class="miss"><span class="utw-n">·</span><span class="utw-t"><b>' + esc(t.title) + '</b><small>Stays after the matched songs</small></span></li>').join('') + '</ul>' : ''); }
  m.innerHTML = '<div class="cvm-box utw" role="dialog" aria-modal="true" aria-labelledby="utwh"><div class="cvm-h"><h2 id="utwh">Match to an Untitled link</h2><button class="ib rb" id="cvx" aria-label="Close">' + I.x + '</button></div>'
    + '<p class="utw-s utw-desk"><b>Untitled links can be matched in the desktop app.</b> There, Compass Music Player opens the project in your own Untitled sign-in and reads its tracklist and cover.</p>'
    + '<p class="utw-s">Untitled asks every browser for its own sign-in and a security check, which the web player cannot do, so Look up here works only for a project that Untitled shows to everyone. You can review every change before it is applied to ' + esc(c.name) + '.</p>'
    + '<div class="utw-row"><label class="search"><input id="utwl" type="url" placeholder="https://untitled.stream/library/project/…" value="' + esc(UTW.link) + '" autocomplete="off" spellcheck="false" aria-label="Untitled link"></label><button class="btn ghost" id="utwgo"' + (UTW.busy ? ' disabled' : '') + '>Look up</button></div>'
    + '<p class="utw-s" id="utwst" role="status" aria-live="polite">' + esc(UTW.msg) + '</p>' + body
    + '<div class="cvm-foot"><span class="grow"></span><button class="btn ghost" id="utwno">Cancel</button><button class="btn cvm-done" id="utwok"' + (R && !UTW.busy ? '' : ' disabled') + '>' + (UTW.busy && R ? 'Saving…' : 'Apply') + '</button></div></div>';
  $('#cvx').onclick = cvClose; $('#utwno').onclick = cvClose; $('#utwgo').onclick = utwLook; $('#utwok').onclick = utwApply;
  $('#utwl').oninput = e => { UTW.link = e.target.value; }; $('#utwl').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); utwLook(); } }; }
async function utwLook() { if (UTW.busy) return; const c = UTW.c, link = String(UTW.link || '').trim(), say = s => { UTW.msg = s; const e = $('#utwst'); if (e) e.textContent = s; };
  if (!link) return say('Paste the link to the project on Untitled first.');
  if (!/^(https:\\/\\/)?(www\\.)?untitled\\.stream\\/\\S+$/i.test(link)) return say('That is not an Untitled project link. It starts with https://untitled.stream/');
  UTW.busy = true; say('Reading the project on Untitled…'); const b = $('#utwgo'); if (b) b.disabled = true;
  try { const d = await edCall('POST', '/v1/untitled/peek', { url: link }), tracks = (Array.isArray(d.tracks) ? d.tracks : []).filter(x => x && typeof x.title === 'string' && x.title.trim()).slice(0, 300).map((x, i) => ({ n: i + 1, title: x.title.trim().slice(0, 200) }));
    const R = { title: String(d.title || '').trim().slice(0, 120), artist: String(d.artist || '').trim().slice(0, 120), tracks, url: typeof d.url === 'string' && /^https:\\/\\/(www\\.)?untitled\\.stream\\//i.test(d.url) ? d.url : link, blob: null, url0: '', coverErr: '' };
    if (typeof d.cover === 'string' && /^\\/v1\\/untitled\\/cover\\/[A-Za-z0-9_.-]+$/.test(d.cover)) { say('Downloading the cover…'); try { const r = await fetch(d.cover); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The cover could not be downloaded'); const bl = await r.blob(); if (!/^image\\/(jpeg|png|webp|gif|avif)$/.test(bl.type)) throw new Error('The cover is not a picture that can be used'); R.blob = await edSquare(bl); R.url0 = URL.createObjectURL(R.blob); } catch (e) { R.coverErr = 'The cover could not be used: ' + e.message; } }
    if (UTW.res && UTW.res.url0) URL.revokeObjectURL(UTW.res.url0); UTW.res = R; UTW.m = utMatch(c, tracks); const n = UTW.m.map.filter(x => x.tid).length;
    UTW.msg = 'Found “' + (R.title || 'Untitled project') + '”' + (R.artist ? ' by ' + R.artist : '') + (tracks.length ? ', ' + tracks.length + ' songs (' + n + ' matched)' : '') + '. Review the changes, then choose Apply.';
  } catch (e) { UTW.msg = e.status === 429 ? 'Too many look-ups. Try again in a few minutes.' : e.message || 'Untitled could not be read'; }
  UTW.busy = false; utwPaint(); }
async function utwApply() { const c = UTW.c, R = UTW.res, M = UTW.m; if (!c || !R || UTW.busy) return; const on = id => { const e = $('#' + id); return !!(e && e.checked && !e.disabled); };
  const want = { order: on('utw-order'), cover: on('utw-cover'), name: on('utw-name'), artist: on('utw-artist') }, done = []; UTW.busy = true; utwPaint();
  try { if (want.cover && R.blob) { const id = edId(); await edXhr(null, 'PUT', '/v1/cloud/file/' + encodeURIComponent('art:' + id), R.blob, R.blob.type || 'image/jpeg'); await links(['art:' + id], true).catch(() => {}); edOp({ op: 'addCover', colId: c.id, coverId: id }); edOp({ op: 'setCover', colId: c.id, coverId: id }); done.push('the cover is updated'); }
    if (want.order) { const ids = M.map.map(x => x.tid).filter(id => id && (c.tracks || []).indexOf(id) >= 0); if (ids.length) { const L = ids.concat((c.tracks || []).filter(id => ids.indexOf(id) < 0)); if (L.join() !== (c.tracks || []).join()) edOp({ op: 'reorder', colId: c.id, order: L }); done.push('the tracklist is in Untitled’s order'); } }
    if (want.name && R.title) { edOp({ op: 'renameProject', colId: c.id, name: R.title }); done.push('the title is changed'); }
    if (want.artist && R.artist) { edOp({ op: 'setProjectMeta', colId: c.id, fields: { artists: [R.artist] } }); done.push('the artist is changed'); }
    if (done.length) edOp({ op: 'setProjectMeta', colId: c.id, fields: { source: R.url } });
  } catch (e) { UTW.busy = false; UTW.msg = edErrText(e); utwPaint(); report('web-untitled', e); return; }
  UTW.busy = false; if (R.url0) setTimeout(() => URL.revokeObjectURL(R.url0), 1000); UTW.res = null; cvClose(); renderProject(c.id); toast(done.length ? 'Matched to Untitled: ' + done.join(', ') + '.' : 'Nothing was changed'); }
function edAddDisc(c) { const D = c.discs || [], first = D[0] ? D[0].id : edId(), o = edOp({ op: 'addDisc', colId: c.id, discId: edId(), name: '', ...(D.length ? {} : { firstId: first }) }); renderProject(c.id); toast('Added Disc ' + ((c.discs || []).findIndex(d => d.id === o.discId) + 1) + '. Drag songs onto it.'); }
function edDelete(c) { sheet('Delete ' + c.name + '?', [{ label: ED.web ? 'Delete project' : 'Delete (moves to Recently deleted on your computer)', icon: EI.trash, run: () => { edOp({ op: 'deleteProject', colId: c.id }); if (st.proj === c.id) st.proj = null; render(); toast('Deleted ' + c.name); } }, { label: 'Cancel', icon: I.x, run: () => {} }]); }
function edNew() { const h = Math.floor(Math.random() * 360), o = edOp({ op: 'newProject', col: { id: edId(), name: 'Untitled project', type: 'album', artists: [], h1: h, h2: (h + 70) % 360, created: Date.now() } });
  st.chip = 'projects'; st.folder = null; st.open = null; st.acct = false; st.tab = 'library'; st.proj = o.col.id; ED.focusTitle = true; render(); V.scrollTop = 0; }
const edNewBtn = () => auth.currentUser && edWide() ? '<button class="btn pw-new" data-ednew="1">' + EI.plus + ' New project</button>' + fNewBtn() : ''; /* bh-folders: + New folder */

/* ---------- Cover window: the project's covers on the left, a big preview, Upload / Camera / Featured, Done ---------- */
const CV = { c: null, items: [], sel: 0, removed: new Set(), cam: null, hasCam: false, feat: false, busy: false, opt: false };
const cvStyle = x => !x ? '' : x.kind === 'grad' ? colArt({ h1: CV.c.h1, h2: CV.c.h2 }) : x.kind === 'new' ? "background-image:url('" + x.url + "')" : (st.clinks || {})['art:' + x.id] ? "background-image:url('" + st.clinks['art:' + x.id] + "')" : '';
const PRESETS = [['#7da2ff', '#e7b6ff'], ['#0b0f17', '#3a7be0'], ['#ff8a65', '#7b1fa2'], ['#1b2236', '#78bcff'], ['#f4f4f2', '#9aa3ae'], ['#16a085', '#0b3d2e'], ['#f5a623', '#d0021b'], ['#121214', '#4a4a50']];
async function edCoverOpen(c) { cvCamStop(); Object.assign(CV, { c, feat: false, busy: false, opt: false, removed: new Set() });
  CV.items = [...(c.covers || [])].reverse().map(x => ({ kind: 'cloud', id: x.id, added: x.added })); if (!c.cover || !(c.covers || []).length) CV.items.push({ kind: 'grad' }) /* the colour cover is offered only while the project has no picture cover */; CV.sel = Math.max(0, CV.items.findIndex(x => x.kind === 'cloud' && x.id === c.cover)); if (!c.cover) CV.sel = CV.items.length - 1;
  let m = $('#cvm'); if (!m) { m = document.createElement('div'); m.id = 'cvm'; document.body.appendChild(m); m.onclick = e => { if (e.target === m) cvClose(); }; m.ondragover = e => e.preventDefault(); m.ondrop = e => { e.preventDefault(); const f = [...(e.dataTransfer.files || [])].find(x => String(x.type).indexOf('image/') === 0); if (f) cvFile(f); }; }
  m.hidden = false; m.classList.add('in'); cvPaint(); setTimeout(() => m.classList.remove('in'), 250); links(CV.items.filter(x => x.kind === 'cloud').map(x => 'art:' + x.id)).then(() => { if (!m.hidden) cvPaint(); }).catch(() => {});
  try { CV.hasCam = !!(navigator.mediaDevices && (await navigator.mediaDevices.enumerateDevices()).some(d => d.kind === 'videoinput')); } catch (e) { CV.hasCam = false; } const cb = $('#cvcam'); if (cb) cb.hidden = !CV.hasCam; }
function cvPaint() { const m = $('#cvm'); if (!m || m.hidden) return; const cur = CV.items[CV.sel], vis = (x, i) => !(x.kind === 'cloud' && CV.removed.has(x.id));
  const cap = CV.feat ? 'Pick a ready-made cover' : !cur ? '' : cur.kind === 'grad' ? 'Made from the project’s colours' : cur.kind === 'new' ? 'New · saved when you select Done' : cur.added ? 'Added ' + edDay(cur.added) : 'In your cloud';
  const others = ((st.cloud && st.cloud.cols) || []).filter(x => x !== CV.c && x.cover && (st.clinks || {})['art:' + x.cover]).slice(0, 8);
  m.innerHTML = '<div class="cvm-box" role="dialog" aria-modal="true" aria-labelledby="cvmh"><div class="cvm-h"><h2 id="cvmh">Cover</h2><button class="ib rb" id="cvx" aria-label="Close">' + I.x + '</button></div>'
    + '<div class="cvm-main"><div class="cvm-strip" role="listbox" aria-label="Covers">' + CV.items.map((x, i) => vis(x, i) ? '<button class="cvm-th' + (i === CV.sel && !CV.feat ? ' on' : '') + '" data-cvi="' + i + '" role="option" aria-selected="' + (i === CV.sel) + '" aria-label="' + (x.kind === 'grad' ? 'Colour cover' : 'Cover ' + (i + 1)) + '" style="' + cvStyle(x) + '"></button>' : '').join('') + '</div>'
    + '<div class="cvm-c">' + (CV.feat ? '<div class="cvm-feat">' + others.map(x => '<button data-cvo="' + esc(x.cover) + '" aria-label="Cover of ' + esc(x.name) + '" style="background-image:url(&quot;' + st.clinks['art:' + x.cover] + '&quot;)"></button>').join('') + PRESETS.map((p, i) => '<button data-cvp="' + i + '" aria-label="Colour cover ' + (i + 1) + '" style="background:linear-gradient(135deg,' + p[0] + ',' + p[1] + ')"></button>').join('') + '</div>'
      : '<div class="cvm-jc">' + (CV.cam ? '<div class="cvm-pv"><video id="cvvid" autoplay playsinline muted></video></div>' : '<div class="cvm-pv" style="' + cvStyle(cur) + '"></div>') + '<i class="cvm-hinge" aria-hidden="true"></i></div>')
    + '<p class="cvm-cap">' + esc(cap) + (CV.feat || CV.cam ? '' : ' · <button id="cvopt" aria-haspopup="menu" aria-expanded="' + CV.opt + '">Options</button>') + '</p>'
    + (CV.opt ? '<div class="cvm-opt" role="menu"><button role="menuitem" data-cvop="set">Set as cover</button><button role="menuitem" data-cvop="dl">Download</button><button role="menuitem" data-cvop="rm"' + (cur && cur.kind === 'grad' ? ' disabled' : '') + '>Remove from list</button></div>' : '')
    + '<p class="cvm-err" id="cverr" role="alert"></p></div></div>'
    + '<div class="cvm-foot"><button class="btn ghost" id="cvup">' + EI.up + ' Upload</button><button class="btn ghost' + (CV.cam ? ' on' : '') + '" id="cvcam"' + (CV.hasCam ? '' : ' hidden') + '>' + EI.cam + (CV.cam ? ' Take photo' : ' Camera') + '</button><button class="btn ghost' + (CV.feat ? ' on' : '') + '" id="cvfeat">' + EI.star + ' Featured</button><span class="grow"></span><button class="btn cvm-done" id="cvdone"' + (CV.busy ? ' disabled' : '') + '>' + (CV.busy ? 'Saving…' : 'Done') + '</button></div><input type="file" id="cvfile" accept="image/*" hidden></div>';
  if (CV.cam && $('#cvvid')) $('#cvvid').srcObject = CV.cam;
  $('#cvx').onclick = cvClose; $('#cvup').onclick = () => $('#cvfile').click(); $('#cvfile').onchange = e => { const f = e.target.files[0]; if (f) cvFile(f); };
  $('#cvcam').onclick = cvCam; $('#cvfeat').onclick = () => { cvCamStop(); CV.feat = !CV.feat; CV.opt = false; cvPaint(); }; $('#cvdone').onclick = cvDone;
  m.querySelectorAll('[data-cvi]').forEach(b => b.onclick = () => { cvCamStop(); CV.sel = +b.dataset.cvi; CV.feat = false; CV.opt = false; cvPaint(); });
  if ($('#cvopt')) $('#cvopt').onclick = () => { CV.opt = !CV.opt; cvPaint(); };
  m.querySelectorAll('[data-cvop]').forEach(b => b.onclick = () => cvOption(b.dataset.cvop));
  m.querySelectorAll('[data-cvp]').forEach(b => b.onclick = async () => { const p = PRESETS[+b.dataset.cvp]; cvAdd(await cvGrad(p[0], p[1])); });
  m.querySelectorAll('[data-cvo]').forEach(b => b.onclick = async () => { try { const r = await fetch(st.clinks['art:' + b.dataset.cvo]); if (!r.ok) throw new Error('That cover didn’t load'); cvAdd(await edSquare(await r.blob())); } catch (e) { $('#cverr').textContent = e.message; } }); }
function cvAdd(blob) { CV.items.unshift({ kind: 'new', blob, url: URL.createObjectURL(blob), added: Date.now() }); CV.sel = 0; CV.feat = false; CV.opt = false; cvPaint(); }
async function cvFile(f) { if (String(f.type).indexOf('image/') !== 0) return; if (f.size > 40e6) { const e = $('#cverr'); if (e) e.textContent = 'That image is too big (over 40 MB).'; return; } try { cvAdd(await edSquare(f)); } catch (e) { const er = $('#cverr'); if (er) er.textContent = "Couldn't read that image"; } }
async function edSquare(blob, max = 2000) { const bm = await createImageBitmap(blob), s = Math.min(bm.width, bm.height), n = Math.min(s, max), cv = document.createElement('canvas'); cv.width = cv.height = n;
  cv.getContext('2d').drawImage(bm, (bm.width - s) / 2, (bm.height - s) / 2, s, s, 0, 0, n, n); if (bm.close) bm.close(); return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("Couldn't read that image")), blob.type === 'image/png' ? 'image/png' : 'image/jpeg', .92)); } /* centre square, at most 2000 px */
function cvGrad(a, b) { const cv = document.createElement('canvas'); cv.width = cv.height = 1400; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 1400, 1400); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 1400, 1400); return new Promise(res => cv.toBlob(res, 'image/jpeg', .92)); }
async function cvCam() { if (CV.cam) { const v = $('#cvvid'), w = v.videoWidth, h = v.videoHeight, s = Math.min(w, h); if (!s) return; const n = Math.min(s, 2000), cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'); x.translate(n, 0); x.scale(-1, 1); x.drawImage(v, (w - s) / 2, (h - s) / 2, s, s, 0, 0, n, n); cvCamStop(); cv.toBlob(b => b && cvAdd(b), 'image/jpeg', .92); return; }
  try { CV.cam = await navigator.mediaDevices.getUserMedia({ video: true }); CV.feat = false; CV.opt = false; cvPaint(); } catch (e) { CV.cam = null; const er = $('#cverr'); if (er) er.textContent = "Couldn't open the camera"; } }
function cvCamStop() { if (CV.cam) CV.cam.getTracks().forEach(t => t.stop()); CV.cam = null; }
function cvClose() { cvCamStop(); const m = $('#cvm'); if (m) { m.hidden = true; m.innerHTML = ''; } CV.busy = false; }
async function cvOption(k) { const cur = CV.items[CV.sel]; CV.opt = false; if (!cur) return cvPaint();
  if (k === 'set') return cvDone();
  if (k === 'dl') { try { const url = cur.kind === 'new' ? cur.url : cur.kind === 'grad' ? URL.createObjectURL(await cvGradOf(CV.c)) : (await links(['art:' + cur.id], true))['art:' + cur.id]; await saveFile(url, (CV.c.name || 'cover').replace(/[^A-Za-z0-9 _.-]/g, '') + ' cover.jpg'); } catch (e) { toast(e.message); } return cvPaint(); }
  if (k === 'rm') { if (cur.kind === 'grad') { if (CV.items.filter(x => x.kind !== 'grad' && !(x.kind === 'cloud' && CV.removed.has(x.id))).length) { CV.items.splice(CV.sel, 1); CV.sel = Math.max(0, CV.items.findIndex(x => !(x.kind === 'cloud' && CV.removed.has(x.id)))); } return cvPaint(); } /* the colour cover can be removed while another cover exists */ if (cur.kind === 'new') CV.items.splice(CV.sel, 1); else CV.removed.add(cur.id); CV.sel = Math.max(0, CV.items.findIndex(x => !(x.kind === 'cloud' && CV.removed.has(x.id)))); cvPaint(); } }
const cvGradOf = c => cvGrad('hsl(' + ((c.h1 || 200) % 360) + ',45%,35%)', 'hsl(' + ((c.h2 || 260) % 360) + ',45%,22%)');
async function cvDone() { const c = CV.c, cur = CV.items[CV.sel]; if (CV.busy) return; CV.busy = true; CV.opt = false; cvCamStop(); cvPaint();
  try { const fresh = [], up = async b => { const id = edId(); await edXhr(null, 'PUT', '/v1/cloud/file/' + encodeURIComponent('art:' + id), b, b.type || 'image/jpeg'); fresh.push(id); return id; };
    for (const x of CV.items.filter(x => x.kind === 'new')) x.id = await up(x.blob);
    let pick = cur && cur.kind !== 'grad' ? cur.id : null; if (cur && cur.kind === 'grad' && c.cover) pick = await up(await cvGradOf(c)); /* the colour cover, as a picture, when another cover was on */
    if (fresh.length) await links(fresh.map(id => 'art:' + id), true).catch(() => {});
    fresh.forEach(id => edOp({ op: 'addCover', colId: c.id, coverId: id }));
    [...CV.removed].filter(id => id !== pick).forEach(id => edOp({ op: 'removeCover', colId: c.id, coverId: id }));
    if (pick && pick !== c.cover) edOp({ op: 'setCover', colId: c.id, coverId: pick });
    api('/v1/cloud').then(x => { st.cinfo = x; }).catch(() => {}); cvClose(); renderProject(c.id); }
  catch (e) { CV.busy = false; cvPaint(); const er = $('#cverr'); if (er) er.textContent = edErrText(e); report('web-cover', e); } }

/* ===== folders (bh-folders) ========================================================================================
   The same simple folder flow as Compass Music Player on the desktop (modelled on untitled.stream's). Wide screens only;
   phones show folders (with their icons), play and share them, and stay view-only.
   + New folder; drag a project onto another (a new folder with both) or onto a folder; drag one out on the folder page
   (onto the bar that shows while you drag, or onto Library); the folder ⋯: Open, Rename, Change icon…, Share…,
   Disband folder, Delete folder… (keep the projects, or move them all to Recently deleted).
   Each change is an op in the edit log (cloud.js FOLDER_OPS), applied here at once (fApply) and by the desktop with its
   own folder helpers, so the rules are the same: no folder inside itself, projects and albums don't mix.
   No template-literal syntax in here: this whole script sits inside one. */
const FCOLORS = ['#78bcff', '#5b7cfa', '#b48cff', '#ff7eb6', '#ff5c5c', '#ff9f43', '#ffd166', '#3ccf7a', '#2ec4b6', '#c9ced6', '#3a4150'];
const FEMOJI = ['🔥', '🎵', '🎧', '🎤', '🎸', '🎹', '🥁', '💿', '⭐', '✨', '💎', '👑', '🚀', '🌙', '☀️', '🌊', '🌸', '🍀', '❤️', '💜', '🖤', '🎬', '📼', '🏆'];
const FPATHS = { folder: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z', music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', headphones: 'M4 16v-4a8 8 0 0 1 16 0v4M4 16a2 2 0 0 1 2-2h1.5v6H6a2 2 0 0 1-2-2zM20 16a2 2 0 0 0-2-2h-1.5v6H18a2 2 0 0 0 2-2z', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', heart: 'M12 20.5s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3c0 5.7-8 10.5-8 10.5z', bolt: 'M13 2 4.5 13.5H11L10 22l8.5-11.5H12z', moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', flame: 'M12 21.5a6.5 6.5 0 0 0 6.5-6.5c0-4.5-3.5-7-4.5-11-2.5 2-3.5 4.5-3.5 6.5-1-.8-1.8-2-2-3.5-2 2-3 4.5-3 8a6.5 6.5 0 0 0 6.5 6.5z' };
const FOLD_OPS = ['newFolder', 'renameFolder', 'setFolderIcon', 'moveIntoFolder', 'moveOutOfFolder', 'disbandFolder'];
const fglyph = (g, sz) => '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (FPATHS[g] || FPATHS.folder) + '"/></svg>';
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
function ficonSVG(ic) { /* the same drawing as the desktop and the share page */
  const c = /^#[0-9a-fA-F]{6}$/.test(ic.color || '') ? ic.color : FCOLORS[0], lum = [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16) / 255).reduce((a, v, i) => a + v * [.299, .587, .114][i], 0), ink = lum > .62 ? '#0d121b' : '#ffffff', id = 'fg' + c.slice(1);
  return '<svg class="fic" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + hexMix(c, '#ffffff', .16) + '"/><stop offset="1" stop-color="' + hexMix(c, '#000000', .3) + '"/></linearGradient></defs><rect width="100" height="100" fill="url(#' + id + ')"/>'
    + (ic.kind === 'emoji' ? '<text x="50" y="53" font-size="50" text-anchor="middle" dominant-baseline="middle" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">' + esc(ic.e) + '</text>' : '<g transform="translate(25 25) scale(2.0833)" fill="none" stroke="' + ink + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + (FPATHS[ic.g] || FPATHS.folder) + '"/></g>') + '</svg>'; }
const isFold = c => !!c && c.type === 'folder';
const fKids = f => ((f && f.kids) || []).map(colOf).filter(Boolean);
const fCanB = f => !!(isFold(f) && auth.currentUser && !f.mine && !f.archived), fCan = f => edWide() && fCanB(f); /* folders you can change here */
const fDragOk = c => !!c && (isFold(c) ? fCanB(c) : edCanB(c)); /* what you can drag: your projects and folders */
function fProjects(f, seen) { seen = seen || new Set(); if (!f || seen.has(f.id)) return []; seen.add(f.id); return fKids(f).flatMap(k => isFold(k) ? fProjects(k, seen) : k.mine || k.example ? [] : [k]); } /* every project in it, folders inside it too */
const fSongs = f => fProjects(f).reduce((a, c) => a + (c.tracks || []).length, 0);
const fSub = f => { const n = fKids(f).length, s = fSongs(f); return n + (n === 1 ? ' project' : ' projects') + (s ? ' · ' + s + (s === 1 ? ' song' : ' songs') : ''); };
function fArt(f, cls, icon, url) { /* a folder's face: its icon (a picture, or an emoji or symbol on a colour), else its projects' covers */
  const ic = icon !== undefined ? icon : f && f.icon, u = url || (ic && ic.kind === 'cover' && (st.clinks || {})['art:' + ic.id]);
  if (ic && ic.kind === 'cover' && u) return '<span class="' + cls + '" style="background-image:url(&quot;' + esc(u) + '&quot;)"></span>';
  if (ic && (ic.kind === 'emoji' || ic.kind === 'glyph')) return '<span class="' + cls + ' fic-w">' + ficonSVG(ic) + '</span>';
  const k = fKids(f).slice(0, 4); if (!k.length) return '<span class="' + cls + ' fic-w fempty">' + fglyph('folder', 40) + '</span>';
  while (k.length < 4) k.push(null); return '<span class="' + cls + ' coll">' + k.map(c => '<i style="' + (c ? (isFold(c) ? 'background:var(--panel2)' : colArt(c)) : '') + '"></i>').join('') + '</span>'; }
function fRule(L, c, f) { /* the desktop's rules (intoFolder): no folder inside itself; albums and projects don't mix */
  for (let p = f, n = 0; p && n < 50; p = p.parent && L.cols.find(x => x.id === p.parent), n++) if (p.id === c.id) return 'Can’t put a folder inside itself';
  if (!!c.mine !== !!f.mine && (f.kids || []).some(id => L.cols.some(x => x.id === id))) return c.mine ? 'Albums go in album folders' : 'Projects go in project folders'; return ''; }
function fApply(L, o) { /* called by edApply: the same moves as the desktop's folderFrom, intoFolder, outOfFolder and folderDisband */
  const C = id => L.cols.find(x => x.id === id), unpar = c => { const p = c.parent && C(c.parent); if (p) p.kids = (p.kids || []).filter(x => x !== c.id); delete c.parent; };
  const into = (c, f) => { if (!c || !isFold(f) || c === f || fRule(L, c, f)) return; unpar(c); f.kids = (f.kids || []).filter(x => x !== c.id).concat([c.id]); c.parent = f.id; };
  switch (o.op) {
    case 'newFolder': { if (!o.col || C(o.col.id)) break; const f = Object.assign({}, o.col, { type: 'folder', kids: [], tracks: [], covers: [], cover: null, artists: [], mine: false, vis: 'private' }), A = o.from && C(o.from[0]), B = o.from && C(o.from[1]);
      if (A && B && !isFold(B) && !!A.mine === !!B.mine && !fRule(L, A, B)) { f.mine = !!B.mine; L.cols.splice(L.cols.indexOf(B), 0, f); if (B.parent) { const p = C(B.parent); if (p) p.kids = (p.kids || []).map(x => x === B.id ? f.id : x); f.parent = B.parent; delete B.parent; }
        [B, A].forEach(c => { unpar(c); c.parent = f.id; f.kids.push(c.id); }); }
      else { L.cols.push(f); [A, B].filter(Boolean).forEach(c => into(c, f)); } break; }
    case 'renameFolder': { const f = C(o.folderId); if (isFold(f) && o.name) f.name = o.name; break; }
    case 'setFolderIcon': { const f = C(o.folderId); if (!isFold(f)) break; if (!o.icon) { delete f.icon; break; } f.icon = Object.assign({}, o.icon); if (o.icon.kind === 'cover') { f.covers = f.covers || []; if (!f.covers.some(x => x.id === o.icon.id)) f.covers.push({ id: o.icon.id, added: o.at || Date.now() }); } break; }
    case 'moveIntoFolder': into(C(o.colId), C(o.folderId)); break;
    case 'moveOutOfFolder': { const c = C(o.colId); if (c && c.parent) unpar(c); break; }
    case 'disbandFolder': { const f = C(o.folderId); if (!isFold(f)) break; const up = f.parent && C(f.parent);
      (f.kids || []).map(C).filter(Boolean).forEach(c => { if (up) { c.parent = up.id; up.kids = (up.kids || []).filter(x => x !== c.id).concat([c.id]); } else delete c.parent; });
      if (up) up.kids = (up.kids || []).filter(x => x !== f.id); L.cols = L.cols.filter(x => x !== f); break; } } }
/* ---------- the folder page header: icon, name, how many projects, Play, Shuffle, Share ---------- */
function fHero(f) { const can = fCan(f), n = fKids(f).length;
  return '<div class="fh"><button class="fh-icb' + (can ? ' can' : '') + '" data-fic="' + esc(f.id) + '" aria-label="' + (can ? 'Change icon' : esc(f.name)) + '"' + (can ? '' : ' tabindex="-1"') + '>' + fArt(f, 'fh-ic') + '</button><div class="fh-t"><p class="fh-k">Folder</p>'
    + (can ? '<input class="fh-name" data-fname="' + esc(f.id) + '" value="' + esc(f.name) + '" aria-label="Folder name" maxlength="200">' : '<h1>' + esc(f.name) + '</h1>') + '<p class="fh-sub">' + esc(fSub(f)) + '</p>'
    + '<div class="fh-acts"><button class="rplay" data-fplay="' + esc(f.id) + '" aria-label="Play" title="Play"' + (fSongs(f) ? '' : ' disabled') + '>' + I.play.replace(/width="\\d+" height="\\d+"/, 'width="22" height="22"') + '</button><button class="rkey" data-fshuf="' + esc(f.id) + '" aria-label="Shuffle" title="Shuffle"' + (fSongs(f) ? '' : ' disabled') + '>' + EI.shuffle + '</button>'
    + (f.mine ? '' : '<button class="rkey" data-fshare="' + esc(f.id) + '" aria-label="Share" title="Share">' + I.share + '</button>') + '<button class="rkey" data-fmore="' + esc(f.id) + '" aria-label="More" title="More">' + I.more + '</button></div></div>' + (fCanB(f) ? '<div class="fout">' + I.chevL + ' Drop here to move it out of ' + esc(f.name) + '</div>' : '') + '</div>' + (n ? '' : '<div class="empty"><p><b>This folder is empty</b></p><p>' + (can ? 'Drag projects onto it in your Library.' : 'Add projects to it in Compass Music Player.') + '</p></div>'); }
async function playFolder(f, shuf) { if (hubDrive()) { hubCtl('play', { trackIds: fProjects(f).flatMap(c => colTracks(c)).map(t => t.id).slice(0, 500), index: 0 }); return; } const P = fProjects(f), T = P.flatMap(c => colTracks(c)), have = st.have || {}, R = T.filter(t => have[tkey(t)] !== false); if (!R.length) return toast('Nothing in this folder is in the cloud yet');
  try { await plinks(R.map(tkey)); const L = R.map(t => ({ n: t.title, k: tkey(t), id: t.id, url: st.plinks[tkey(t)], ext: t.ext })); if (shuf) for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), k = L[i]; L[i] = L[j]; L[j] = k; }
    Q = { rel: 'f:' + f.id, t: { title: f.name, artist: '', art: P[0] ? colArt(P[0]) : '', cover: '' }, list: L, i: -1 }; playAt(0); } catch (e) { toast(e.message); } }
/* ---------- the folder ⋯ menu: short, in Untitled's order ---------- */
function fMenu(f) { const can = fCan(f), rows = [], up = f.parent && colOf(f.parent);
  if (st.folder !== f.id) rows.push({ label: 'Open', icon: I.lib, run: () => { st.folder = f.id; st.proj = null; st.open = null; render(); V.scrollTop = 0; } });
  if (can) rows.push({ label: 'Rename', icon: EI.pen, run: () => fRename(f) }, { label: 'Change icon…', icon: EI.img, run: () => fIconOpen(f) });
  if (!f.mine) rows.push({ label: 'Share…', icon: I.share, run: () => openShareW('folder', f.id) });
  if (can) { rows.push({ sep: 1 }); if (up) rows.push({ label: 'Move out of ' + up.name, icon: I.chevL, run: () => fOut(f) }); rows.push({ label: 'Disband folder', icon: I.x, run: () => fDisband(f) }, { sep: 1 }, { label: 'Delete folder…', icon: EI.trash, danger: 1, run: () => fDelete(f) }); }
  sheet(f.name, rows); }
/* small windows: a name to type, or a choice to make (styled like the Cover window) */
function fDialog(title, body, btns, value) { return new Promise(res => { let m = $('#fdlg'); if (!m) { m = document.createElement('div'); m.id = 'fdlg'; document.body.appendChild(m); }
  m.hidden = false; m.innerHTML = '<div class="cvm-box fdlg-box" role="dialog" aria-modal="true" aria-labelledby="fdlgh"><div class="cvm-h"><h2 id="fdlgh">' + esc(title) + '</h2><button class="ib rb" data-fdb="x" aria-label="Close">' + I.x + '</button></div>' + body
    + '<div class="cvm-foot"><span class="grow"></span>' + btns.map((b, i) => '<button class="btn ' + (b.cls || 'ghost') + '" data-fdb="' + i + '">' + esc(b.label) + '</button>').join('') + '</div></div>';
  const inp = m.querySelector('input'), done = v => { m.hidden = true; m.innerHTML = ''; document.removeEventListener('keydown', key, true); res(v); }, val = b => b.value === 'input' ? (inp ? inp.value : '') : b.value;
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } else if (e.key === 'Enter' && inp && document.activeElement === inp) { e.preventDefault(); done(val(btns.find(b => b.main) || btns[btns.length - 1])); } };
  document.addEventListener('keydown', key, true); m.onclick = e => { const b = e.target.closest('[data-fdb]'); if (b) return done(b.dataset.fdb === 'x' ? null : val(btns[+b.dataset.fdb])); if (e.target === m) done(null); };
  if (inp) { inp.value = value || ''; setTimeout(() => { inp.focus(); inp.select(); }, 30); } }); }
const fAsk = (title, value, ok) => fDialog(title, '<input class="fdlg-in" maxlength="200" aria-label="Name" autocomplete="off">', [{ label: 'Cancel', value: null }, { label: ok, value: 'input', cls: 'cvm-done', main: 1 }], value);
async function fNew() { const v = await fAsk('New folder', 'New folder', 'Create'); if (v == null) return; const h = Math.floor(Math.random() * 360), name = String(v).trim().slice(0, 200) || 'New folder';
  edOp({ op: 'newFolder', col: { id: edId(), name, created: Date.now(), h1: h, h2: (h + 70) % 360 } }); st.chip = 'projects'; st.folder = null; render(); toast(name + ' is ready. Drag projects onto it.'); }
async function fRename(f) { const i = V.querySelector('[data-fname="' + CSS.escape(f.id) + '"]'); if (i) { i.focus(); i.select(); return; } const v = await fAsk('Rename folder', f.name, 'Save'); if (v == null || !String(v).trim() || String(v).trim() === f.name) return; edOp({ op: 'renameFolder', folderId: f.id, name: String(v).trim().slice(0, 200) }); render(); }
function fOut(c) { if (!c.parent) return; const p = colOf(c.parent); edOp({ op: 'moveOutOfFolder', colId: c.id }); render(); toast(c.name + ' moved out of ' + (p ? p.name : 'the folder')); }
function fDisband(f) { const n = fKids(f).length, up = f.parent && colOf(f.parent); edOp({ op: 'disbandFolder', folderId: f.id }); if (st.folder === f.id) st.folder = up ? up.id : null; render(); toast(f.name + ' is disbanded. ' + n + (n === 1 ? ' project' : ' projects') + ' moved ' + (up ? 'into ' + up.name : 'out') + '.'); }
async function fDelete(f) { const n = fKids(f).length;
  const v = await fDialog('Delete ' + f.name + '?', '<p>' + (n ? n + (n === 1 ? ' project is' : ' projects are') + ' in this folder. Keep ' + (n === 1 ? 'it' : 'them') + ' in your Library (the folder goes), or move ' + (n === 1 ? 'it' : 'them') + ' to Recently deleted with the folder.' : 'The folder is empty.') + '</p>',
    n ? [{ label: 'Cancel', value: null }, { label: 'Move all to trash', value: 'trash', cls: 'bad' }, { label: 'Keep the projects', value: 'keep', cls: 'cvm-done' }] : [{ label: 'Cancel', value: null }, { label: 'Delete folder', value: 'trash', cls: 'bad' }]);
  if (v === 'keep') return fDisband(f); if (v !== 'trash') return;
  const gone = []; const walk = x => { fKids(x).forEach(k => { if (isFold(k)) walk(k); else if (edCan(k)) { edOp({ op: 'deleteProject', colId: k.id }); gone.push(k); } }); edOp({ op: 'disbandFolder', folderId: x.id }); }; /* projects to Recently deleted (on your computer), then each folder goes */
  const up = f.parent && colOf(f.parent); walk(f); if (st.folder === f.id) st.folder = up ? up.id : null; render(); toast('Deleted ' + f.name + (gone.length ? ' and ' + gone.length + (gone.length === 1 ? ' project' : ' projects') + ' in it' : '')); }
/* ---------- the icon window: like the Cover window. Pick a colour, an emoji or a symbol, or a picture (square-cropped); Done saves ---------- */
const FIM = { f: null, icon: null, blob: null, url: null, busy: false };
function fIconOpen(f) { if (!fCan(f)) return; Object.assign(FIM, { f, icon: f.icon ? Object.assign({}, f.icon) : null, blob: null, url: null, busy: false });
  let m = $('#fim'); if (!m) { m = document.createElement('div'); m.id = 'fim'; document.body.appendChild(m); m.onclick = e => { if (e.target === m) fIconClose(); }; m.ondragover = e => e.preventDefault(); m.ondrop = e => { e.preventDefault(); e.stopPropagation(); const fl = [...((e.dataTransfer && e.dataTransfer.files) || [])].find(x => String(x.type).indexOf('image/') === 0); if (fl) fIconFile(fl); }; }
  m.hidden = false; fIconPaint(); const ks = fIconPics(f).map(id => 'art:' + id); if (ks.length) links(ks).then(() => { if (!m.hidden) fIconPaint(); }).catch(() => {}); }
const fIconPics = f => [...new Set(((f.covers || []).map(x => x.id)).concat(fKids(f).filter(k => !isFold(k) && k.cover).map(k => k.cover)))].slice(0, 12);
function fIconClose() { const m = $('#fim'); if (m) { m.hidden = true; m.innerHTML = ''; } if (FIM.url) URL.revokeObjectURL(FIM.url); FIM.f = null; FIM.url = null; FIM.blob = null; }
function fIconPaint() { const m = $('#fim'), f = FIM.f; if (!m || m.hidden || !f) return; const ic = FIM.icon, sym = ic ? (ic.kind === 'emoji' ? 'e:' + ic.e : ic.kind === 'glyph' ? 'g:' + ic.g : '') : '', L = st.clinks || {};
  const pics = fIconPics(f).filter(id => L['art:' + id]), cap = !ic ? 'Its projects’ covers' : ic.kind === 'cover' ? (FIM.blob ? 'New picture · saved when you press Done' : 'Picture') : ic.kind === 'emoji' ? 'Emoji on colour' : 'Symbol on colour';
  m.innerHTML = '<div class="cvm-box fim-box" role="dialog" aria-modal="true" aria-labelledby="fimh"><div class="cvm-h"><h2 id="fimh">Folder icon</h2><button class="ib rb" id="fimx" aria-label="Close">' + I.x + '</button></div>'
    + '<div class="fim-main"><div>' + fArt(f, 'fim-pv', ic, ic && ic.kind === 'cover' && FIM.blob ? FIM.url : null) + '<p class="fim-cap"><b>' + esc(f.name) + '</b>' + esc(cap) + '</p></div><div class="fim-opts">'
    + '<p class="lab">Colour</p><div class="fim-cols" role="radiogroup" aria-label="Colour">' + FCOLORS.map(c => { const on = !!(ic && ic.color === c); return '<button class="fim-col' + (on ? ' on' : '') + '" data-fimc="' + c + '" role="radio" aria-checked="' + on + '" aria-label="Colour ' + c + '" style="--c:' + c + '"></button>'; }).join('') + '</div>'
    + '<p class="lab">Emoji</p><div class="fim-emo">' + FEMOJI.map(e => '<button class="fim-e' + (sym === 'e:' + e ? ' on' : '') + '" data-fime="' + e + '" aria-label="' + e + '">' + e + '</button>').join('') + '<input class="fim-in" id="fimtype" maxlength="8" placeholder="Type one" aria-label="Type an emoji" autocomplete="off"></div>'
    + '<p class="lab">Symbol</p><div class="fim-gl">' + Object.keys(FPATHS).map(g => '<button class="fim-g' + (sym === 'g:' + g ? ' on' : '') + '" data-fimg="' + g + '" aria-label="' + g + '" title="' + g.charAt(0).toUpperCase() + g.slice(1) + '">' + fglyph(g, 24) + '</button>').join('') + '</div>'
    + (pics.length ? '<p class="lab">Pictures</p><div class="fim-pics">' + pics.map(id => '<button class="fim-p' + (ic && ic.kind === 'cover' && !FIM.blob && ic.id === id ? ' on' : '') + '" data-fimp="' + esc(id) + '" aria-label="Use this picture" style="background-image:url(&quot;' + esc(L['art:' + id]) + '&quot;)"></button>').join('') + '</div>' : '')
    + '<p class="cvm-err" id="fimerr" role="alert"></p></div></div>'
    + '<div class="cvm-foot"><button class="btn ghost" id="fimup">' + EI.up + ' Upload picture</button><button class="btn ghost" id="fimdef"' + (ic ? '' : ' disabled') + '>' + I.grid + ' Use project covers</button><span class="grow"></span><button class="btn cvm-done" id="fimdone"' + (FIM.busy ? ' disabled' : '') + '>' + (FIM.busy ? 'Saving…' : 'Done') + '</button></div><input type="file" id="fimfile" accept="image/*" hidden></div>';
  const color = () => (FIM.icon && FIM.icon.color) || FIM.last || FCOLORS[0], set = i => { if (i && i.color) FIM.last = i.color; FIM.icon = i; if (!i || i.kind !== 'cover') FIM.blob = null; fIconPaint(); };
  $('#fimx').onclick = fIconClose; $('#fimdone').onclick = fIconDone; $('#fimup').onclick = () => $('#fimfile').click(); $('#fimfile').onchange = e => { const fl = e.target.files[0]; if (fl) fIconFile(fl); }; $('#fimdef').onclick = () => set(null);
  m.querySelectorAll('[data-fimc]').forEach(b => b.onclick = () => { const k = b.dataset.fimc, i = FIM.icon; set(i && (i.kind === 'emoji' || i.kind === 'glyph') ? Object.assign({}, i, { color: k }) : { kind: 'glyph', g: 'folder', color: k }); });
  m.querySelectorAll('[data-fime]').forEach(b => b.onclick = () => set({ kind: 'emoji', e: b.dataset.fime, color: color() }));
  m.querySelectorAll('[data-fimg]').forEach(b => b.onclick = () => set({ kind: 'glyph', g: b.dataset.fimg, color: color() }));
  m.querySelectorAll('[data-fimp]').forEach(b => b.onclick = () => set({ kind: 'cover', id: b.dataset.fimp }));
  const t = $('#fimtype'); t.onchange = () => { const v = [...t.value.trim()].slice(0, 2).join(''); if (v) set({ kind: 'emoji', e: v, color: color() }); }; t.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } }; }
async function fIconFile(fl) { if (String(fl.type).indexOf('image/') !== 0) return; if (fl.size > 40e6) { const e = $('#fimerr'); if (e) e.textContent = 'That image is too big (over 40 MB).'; return; }
  try { const b = await edSquare(fl, 1400); if (FIM.url) URL.revokeObjectURL(FIM.url); FIM.blob = b; FIM.url = URL.createObjectURL(b); FIM.icon = { kind: 'cover', id: 'new' }; fIconPaint(); } catch (e) { const er = $('#fimerr'); if (er) er.textContent = 'Couldn’t read that image'; } }
async function fIconDone() { const f = FIM.f; if (!f || FIM.busy) return; let ic = FIM.icon;
  if (JSON.stringify(ic || null) === JSON.stringify(f.icon || null) && !FIM.blob) return fIconClose();
  FIM.busy = true; fIconPaint();
  try { if (ic && ic.kind === 'cover' && FIM.blob) { const id = edId(); await edXhr(null, 'PUT', '/v1/cloud/file/' + encodeURIComponent('art:' + id), FIM.blob, 'image/jpeg'); await links(['art:' + id], true).catch(() => {}); ic = { kind: 'cover', id }; api('/v1/cloud').then(x => { st.cinfo = x; }).catch(() => {}); } /* the picture goes up first, like a cover */
    edOp({ op: 'setFolderIcon', folderId: f.id, icon: ic || null }); fIconClose(); render(); }
  catch (e) { FIM.busy = false; fIconPaint(); const er = $('#fimerr'); if (er) er.textContent = edErrText(e); report('web-folder-icon', e); } }
/* ---------- drag and drop: onto a project makes a folder with both, onto a folder puts it in, onto the bar (or Library) takes it out ---------- */
const FD = { drag: null };
function fTarget(e) { return fTargetEl(e.target); }
function fTargetEl(el) { const t = el && el.closest && el.closest('.fout, [data-up], [data-fdrop]'); if (!t) return null; const c = colOf(FD.drag); if (!c) return null;
  if (t.matches('.fout, [data-up]')) return c.parent ? t : null; const T = colOf(t.dataset.fdrop); return T && T !== c && fDragOk(T) ? t : null; }
function fDragEnd() { FD.drag = null; document.body.classList.remove('fdrag'); document.querySelectorAll('.over, .dragging').forEach(x => x.classList.remove('over', 'dragging')); }
function fDrop(id, t) { const c = colOf(id); if (!c) return;
  if (t.matches('.fout, [data-up]')) return fOut(c);
  const T = colOf(t.dataset.fdrop); if (!T) return;
  if (isFold(T)) { const why = fRule(st.cloud, c, T); if (why) return toast(why); edOp({ op: 'moveIntoFolder', colId: c.id, folderId: T.id }); render(); return toast(c.name + ' added to ' + T.name); }
  if (!!c.mine !== !!T.mine) return toast('An album and a project can’t share a folder'); { const why = fRule(st.cloud, c, T); if (why) return toast(why); }
  const h = Math.floor(Math.random() * 360); edOp({ op: 'newFolder', col: { id: edId(), name: 'New folder', created: Date.now(), h1: h, h2: (h + 70) % 360 }, from: [c.id, T.id] }); render(); toast('New folder with ' + T.name + ' and ' + c.name); }
document.addEventListener('dragstart', e => { const el = e.target.closest && e.target.closest('[data-fdrag]'); if (!el) return; const c = colOf(el.dataset.fdrag); if (!fDragOk(c)) return; if (FD.touchAt && Date.now() - FD.touchAt < 1500) { e.preventDefault(); return; } /* a finger: the long-press drag below does it */
  FD.drag = c.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.name || 'project'); document.body.classList.add('fdrag'); requestAnimationFrame(() => el.classList.add('dragging')); });
document.addEventListener('dragend', fDragEnd);
document.addEventListener('dragover', e => { if (!FD.drag) return; const t = fTarget(e); document.querySelectorAll('.over').forEach(x => { if (x !== t) x.classList.remove('over'); }); if (t) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; t.classList.add('over'); } });
document.addEventListener('drop', e => { if (!FD.drag) return; const t = fTarget(e), id = FD.drag; fDragEnd(); if (!t) return; e.preventDefault(); e.stopPropagation(); fDrop(id, t); }, true);
/* a finger: press and hold a project or folder (about half a second), then drag it; it lifts, the targets light up, let go to drop */
const FT = { t: null, x: 0, y: 0, on: false, el: null, ghost: null, over: null };
function ftClear() { clearTimeout(FT.t); FT.t = null; if (FT.ghost) FT.ghost.remove(); FT.ghost = null; if (FT.over) FT.over.classList.remove('over'); FT.over = null; if (FT.on) fDragEnd(); FT.on = false; FT.el = null; }
function ftMove(x, y) { if (FT.ghost) { FT.ghost.style.left = x + 'px'; FT.ghost.style.top = y + 'px'; }
  const g = FT.ghost; if (g) g.style.display = 'none'; const t = fTargetEl(document.elementFromPoint(x, y)); if (g) g.style.display = '';
  if (FT.over && FT.over !== t) FT.over.classList.remove('over'); FT.over = t; if (t) t.classList.add('over');
  if (V) { if (y < 90) V.scrollTop -= 14; else if (y > innerHeight - 90) V.scrollTop += 14; } }
document.addEventListener('touchstart', e => { ftClear(); FD.touchAt = Date.now(); if (e.touches.length !== 1) return; const el = e.target.closest && e.target.closest('[data-fdrag]'); if (!el || !fDragOk(colOf(el.dataset.fdrag))) return;
  const tc = e.touches[0]; FT.x = tc.clientX; FT.y = tc.clientY; FT.el = el;
  FT.t = setTimeout(() => { FT.t = null; const id = el.dataset.fdrag; if (!fDragOk(colOf(id))) return; FT.on = true; FD.drag = id; document.body.classList.add('fdrag'); el.classList.add('dragging');
    const art = el.querySelector('.art'); const g = document.createElement('div'); g.className = 'fgh'; if (art) g.appendChild(art.cloneNode(true)); document.body.appendChild(g); FT.ghost = g; try { navigator.vibrate && navigator.vibrate(15); } catch (_) { } ftMove(FT.x, FT.y); }, 450); }, { passive: true });
document.addEventListener('touchmove', e => { const tc = e.touches[0]; if (!tc) return; if (FT.on) { e.preventDefault(); FT.x = tc.clientX; FT.y = tc.clientY; ftMove(FT.x, FT.y); return; } if (FT.t && Math.hypot(tc.clientX - FT.x, tc.clientY - FT.y) > 10) { clearTimeout(FT.t); FT.t = null; } }, { passive: false });
document.addEventListener('touchend', e => { if (!FT.on) { clearTimeout(FT.t); FT.t = null; return; } const id = FD.drag, t = FT.over; if (e.cancelable) e.preventDefault(); ftClear(); if (t && id) fDrop(id, t); }, { passive: false });
document.addEventListener('touchcancel', ftClear);
document.addEventListener('contextmenu', e => { if (FT.on || (FT.t && e.target.closest && e.target.closest('[data-fdrag]'))) e.preventDefault(); });
/* ---------- taps: the folder header and its name ---------- */
document.addEventListener('click', e => { const t = e.target; if (!t.closest) return;
  const ic = t.closest('[data-fic]'); if (ic) { const f = colOf(ic.dataset.fic); if (fCan(f)) fIconOpen(f); return; }
  const p = t.closest('[data-fplay], [data-fshuf]'); if (p) { const f = colOf(p.dataset.fplay || p.dataset.fshuf); if (f) playFolder(f, !!p.dataset.fshuf); return; }
  const s = t.closest('[data-fshare]'); if (s) return openShareW('folder', s.dataset.fshare);
  const mo = t.closest('[data-fmore]'); if (mo) { const f = colOf(mo.dataset.fmore); if (f) fMenu(f); return; }
  if (t.closest('[data-fnew]')) fNew(); });
document.addEventListener('change', e => { const i = e.target; if (!i.dataset || !i.dataset.fname) return; const f = colOf(i.dataset.fname), v = i.value.trim().slice(0, 200); if (!f) return; if (!v) { i.value = f.name; return toast('A folder needs a name'); } if (v !== f.name) { edOp({ op: 'renameFolder', folderId: f.id, name: v }); toast('Renamed to ' + v); } });
document.addEventListener('keydown', e => { const i = e.target; if (!i.dataset || !i.dataset.fname) return; if (e.key === 'Enter') { e.preventDefault(); i.blur(); } if (e.key === 'Escape') { const f = colOf(i.dataset.fname); if (f) i.value = f.name; i.blur(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#fim') && !$('#fim').hidden) fIconClose(); });
const fNewBtn = () => '<button class="btn ghost pw-new fnew" data-fnew="1">' + EI.plus + ' New folder</button>';
function fShareInfo(f, item) { /* a folder link: every project in it with songs, each a group; its icon */
  const P = fProjects(f).filter(c => colTracks(c).length).slice(0, 100), ic = f.icon || null;
  return { kind: 'folder', id: f.id, c: f, title: f.name, artist: '', cover: ic && ic.kind === 'cover' ? 'art:' + ic.id : null, icon: ic && ic.kind === 'emoji' ? { color: ic.color, e: ic.e } : ic && ic.kind === 'glyph' ? { color: ic.color, g: ic.g } : null,
    groups: P.map(c => ({ id: c.id, title: c.name || 'Untitled', artist: (c.artists && c.artists[0]) || '', cover: c.cover ? 'art:' + c.cover : null })), items: P.flatMap((c, g) => colTracks(c).map(t => Object.assign(item(t), { g }))) }; }
const fNeedTxt = (I0, need) => { const gs = I0.groups.filter((g, k) => I0.items.some(i => i.g === k && need.indexOf(i.key) >= 0)); return gs.length === 1 ? esc(gs[0].title) + ' is still only on your computer.' : gs.length + ' projects are still only on your computer: ' + esc(gs.slice(0, 3).map(g => g.title).join(', ')) + (gs.length > 3 ? '…' : '') + '.'; };
const shwSig = x => JSON.stringify([x.title, (x.items || []).map(i => [i.id, i.title, i.key, i.g == null ? -1 : i.g]), x.folder ? [(x.folder.groups || []).map(g => [g.id, g.title, g.artist || '', g.cover || null]), x.folder.icon || null] : null]);
/* ===== end folders ===== */

/* ---------- drop audio anywhere on your project's page; Escape closes the Cover window; the layout follows the window's width ---------- */
const edDropOk = e => { const c = st.proj && !st.acct && colOf(st.proj); return !ED.drag && edCan(c) && !($('#cvm') && !$('#cvm').hidden) && e.dataTransfer && [...e.dataTransfer.types].includes('Files'); };
function edDropShow(on) { let d = $('#eddrop'); if (on && !d) { d = document.createElement('div'); d.id = 'eddrop'; d.textContent = 'Drop to add to ' + ((colOf(st.proj) || {}).name || 'this project'); document.body.appendChild(d); } if (!on && d) d.remove(); }
document.addEventListener('dragover', e => { if (!edDropOk(e)) { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files') && edWide()) e.preventDefault(); return; } e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; edDropShow(true); clearTimeout(ED.dropT); ED.dropT = setTimeout(() => edDropShow(false), 200); });
document.addEventListener('drop', e => { if (!edDropOk(e)) { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files') && edWide() && !e.defaultPrevented) e.preventDefault(); return; } e.preventDefault(); edDropShow(false); const t = e.target.closest && e.target.closest('.pw-list[data-disc]'), c = colOf(st.proj); edAddFiles(c, e.dataTransfer.files, t && t.dataset.disc && (c.discs || []).length > 1 ? t.dataset.disc : undefined); });
V.addEventListener('focusout', () => { if (!ED.skipped) return; clearTimeout(ED.redrawT); ED.redrawT = setTimeout(() => { const a = document.activeElement; if (ED.skipped && st.proj && !(a && a.tagName === 'INPUT' && V.contains(a))) { ED.skipped = false; renderProject(st.proj); } }, 300); }); /* what changed while you typed shows once you're done */
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cvm') && !$('#cvm').hidden) cvClose(); });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-ednew]')) edNew(); });
if (WIDE.addEventListener) WIDE.addEventListener('change', () => { if (!WIDE.matches) cvClose(); if (auth.currentUser) render(); });

/* ---------- sign-in and taps ---------- */
function signIn() { const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); auth.signInWithPopup(p).catch(e => { if (/popup-blocked|operation-not-supported/.test(e.code || '')) return auth.signInWithRedirect(p); if (!/popup-closed|cancelled-popup/.test(e.code || '')) toast(e.message); }); }
auth.getRedirectResult().catch(e => toast(e.message));
document.addEventListener('click', e => { const t = e.target;
  if (t.closest('[data-getapp]')) return getAppSheet();
  const g = t.closest('[data-go]'); if (g) { const k = g.dataset.go; if (k === 'settings') return settingsSheet(); if (k === 'cd') { if (cdHeld) { cdHeld = false; return; } cdArtOff(); return Q.i >= 0 && Q.list[Q.i] && !A.paused ? openCD() : openDiscs(); } /* playing (not paused): that song's CD; otherwise every disc */ cdHide(); rClear(); st.pset = false; st.aed = false; if (k === 'account') { st.acct = true; } else { st.tab = k; st.acct = false; } st.open = null; st.proj = null; if (k !== 'library') st.folder = null; render(); V.scrollTop = 0; return; }
  if (t.closest('[data-settings]')) return settingsSheet();
  if (t.closest('[data-cset]')) { if (!auth.currentUser) return signIn(); return csOpen(); }
  const ch = t.closest('[data-chip]'); if (ch) { st.chip = ch.dataset.chip; st.lsub = null; st.udDir = null; localStorage.setItem('chip', st.chip); render(); return; }
  { const ls = t.closest('[data-lsub]'); if (ls) { st.lsub = st.lsub === ls.dataset.lsub ? null : ls.dataset.lsub; st.udDir = null; render(); V.scrollTop = 0; return; } } /* bh-instrumentals: All songs · Undesignated */
  { const h = t.closest('[data-albsec]'); if (h) { const k = 'albsec.' + h.dataset.albsec; localStorage.setItem(k, localStorage.getItem(k) === '0' ? '1' : '0'); render(); return; } }
  if (t.closest('[data-layout]')) { st.layout = st.layout === 'grid' ? 'list' : 'grid'; localStorage.setItem('layout', st.layout); render(); return; }
  if (t.closest('[data-sort]')) return sheet('Sort by', [['recent', 'Recents'], ['name', 'Name'], ['artist', 'Artist']].map(([k, l]) => ({ label: l, on: st.sort === k, run: () => { st.sort = k; localStorage.setItem('sort', k); render(); } })));
  if (t.closest('[data-up]')) { st.folder = null; render(); return; }
  if (t.closest('[data-back]')) { if (st.openRouted) return rBack(); if (st.open) st.open = null; else st.proj = null; render(); return; }
  const mo = t.closest('[data-more]'); if (mo) return moreSheet(mo.dataset.k);
  const pk = t.closest('[data-playk]'); if (pk) { if (cardRel(pk.dataset.k) === Q.rel && Q.i >= 0) { A.paused ? A.play() : A.pause(); return; } const x = findItem(pk.dataset.k); if (x) playItem(x); return; }
  const op = t.closest('[data-open]'); if (op) { const x = findItem(op.dataset.k); if (x) openItem(x); return; }
  { const ar = t.closest('[data-artist]'); if (ar) { rGo('#/artist/' + encodeURIComponent(ar.dataset.artist)); return; } const au = t.closest('[data-auser]'); if (au) { rGo('#/u/' + encodeURIComponent(au.dataset.auser)); return; } } /* bh-artist-web */
  const so = t.closest('[data-store]'); if (so) { st.open = so.dataset.store; render(); V.scrollTop = 0; return; } });
/* ---------- Compass Connect (bh-connect): play on your other devices, and control them, like Spotify Connect ----------
   The hub on the server (src/hub.js) knows this account's devices, which one is playing and what. This page keeps a
   WebSocket to it (or polls every 3 s when sockets fail), reports what it plays, runs commands sent to it, and while another
   device is the active player the mini player and Now Playing show and control that device ("Playing on Windows PC"). */
const HUB = { id: '', snap: null, ws: null, v: 0, back: 2000, pollT: null, pingT: null, pushT: null, waits: {}, on: false, seq: 0, skews: [], follow: null, quiet: 0, handoff: null };
/* bh-connect3: Playback sync (Settings, per device, off until turned on). Off: this page neither shows nor controls your other devices
   and ignores their commands; songs that are only on your computer still play through it. */
const hubSyncOn = () => { try { return localStorage.getItem('compass.hubSync') === '1'; } catch (e) { return false; } }; /* off until you turn it on (owner) */
const HUB_ALWAYS = new Set(['file-req', 'file-ready', 'cloud-on', 'send-ready']);
function hubSkew(now) { const t = Date.now(); HUB.skews = HUB.skews.filter(x => t - x[0] < 600e3).concat([[t, now - t]]).slice(-12); HUB.skew = Math.max(...HUB.skews.map(x => x[1])); } /* server clock: the largest offset seen lately (delays only shrink it) */
const hubNow = () => Date.now() + (HUB.skew || 0);
HUB.id = (() => { const mk = () => 'w' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); try { let x = localStorage.getItem('compass.hubDevice'); if (!x || !/^[A-Za-z0-9_-]{8,64}$/.test(x)) { x = mk(); localStorage.setItem('compass.hubDevice', x); } return x; } catch (e) { return mk(); } })();
const hubUA = navigator.userAgent || '', hubMobile = /iPhone|iPod|Android.*Mobile/.test(hubUA);
const hubOs = () => /iPhone|iPad|iPod/.test(hubUA) ? 'ios' : /Android/.test(hubUA) ? 'android' : /CrOS/.test(hubUA) ? 'chromeos' : /Win/.test(hubUA) ? 'windows' : /Mac/.test(hubUA) ? 'mac' : /Linux/.test(hubUA) ? 'linux' : '';
const hubName = () => /iPhone/.test(hubUA) ? 'iPhone' : /iPad/.test(hubUA) ? 'iPad' : /Android/.test(hubUA) ? (/Mobile/.test(hubUA) ? 'Android phone' : 'Android tablet')
  : ((/Edg[/]/.test(hubUA) ? 'Edge' : /Firefox/.test(hubUA) ? 'Firefox' : /Chrome/.test(hubUA) ? 'Chrome' : /Safari/.test(hubUA) ? 'Safari' : 'Web browser') + (/Mac/.test(hubUA) ? ' on Mac' : /Win/.test(hubUA) ? ' on Windows' : /Linux|CrOS/.test(hubUA) ? ' on ' + (/CrOS/.test(hubUA) ? 'Chromebook' : 'Linux') : ''));
const DEVI = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="12" cy="14" r="3.6"/><circle cx="12" cy="6.6" r=".9" fill="currentColor"/></svg>';
const hubDev = id => ((HUB.snap && HUB.snap.devices) || []).find(d => d.id === id);
const hubLabel = d => d ? (d.kind === 'desktop' ? 'Compass Music Player on ' + d.name : d.name) : 'another device';
const hubShort = d => d ? d.name : 'another device';
const hubDesktop = () => ((HUB.snap && HUB.snap.devices) || []).find(d => d.kind === 'desktop' && d.online && !d.self);
/* songs that were never uploaded: say where they are (the computer's name from Compass Connect when known). Never says download. */
function onlyOnMsg() { const d = ((HUB.snap && HUB.snap.devices) || []).filter(x => x.kind === 'desktop' && !x.self && x.name).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || (b.lastSeen || 0) - (a.lastSeen || 0))[0]; return 'Only on ' + (d ? d.name : 'your computer') + '. Not in your cloud.'; }
/* cloud full (free accounts past their 5 GB, or a plan that ended): the computer cannot upload more, so Request from computer is not offered */
function cloudFullNow() { const i = st.cinfo; return !!i && ((i.limit > 0 && i.bytes >= i.limit) || i.canUpload === false); }
function getStorageSheet() { sheet('Get cloud storage', [{ head: 'Your cloud is full, so these songs stay on your computer.' }, { label: 'Open Cloud library', icon: I.lib, run: () => { if (!auth.currentUser) return signIn(); csOpen(); } }, { label: 'Not now', icon: I.x, run: () => {} }]); }
/* another device is the active player: this page shows and controls it */
/* every client shows what plays on any of your devices and controls it (pause here pauses there), unless Playback sync is off */
function hubRemote() { const s = HUB.snap; if (!hubSyncOn() || !s || !s.active || s.active === HUB.id || !s.state) return null; const d = hubDev(s.active); if (!d || !d.online) return null; return { d, s: s.state }; }
/* starting a new song while another device plays: sent to that device, except the Compass Music Player app on this same computer
   (near): then it plays here and the app stops; pause, next and seek still control whichever one plays (owner: both share it) */
const hubDrive = () => { const R = hubRemote(); return R && !R.d.near ? R : null; };
const hubPos = s => Math.min(s.duration || 1e9, (s.position || 0) + (s.paused ? 0 : Math.max(0, hubNow() - (s.updatedAt || hubNow())) / 1000));
const hubWait = (f, ms) => new Promise(res => { const t0 = Date.now(), k = () => f() ? res(true) : Date.now() - t0 > ms ? res(false) : setTimeout(k, 25); k(); });
const hubSeekTo = x => new Promise(res => { const t = setTimeout(res, 1500); A.addEventListener('seeked', () => { clearTimeout(t); res(); }, { once: true }); A.currentTime = x; });
async function hubStart() { if (HUB.on) return; HUB.on = true;
  try { hubApply(await api('/v1/hub/register', { deviceId: HUB.id, name: hubName(), kind: hubMobile ? 'phone' : 'web', os: hubOs(), sync: hubSyncOn(), canPlay: hubSyncOn(), canOpenDaw: false })); document.documentElement.classList.toggle('hub-off', !hubSyncOn()); } catch (e) { HUB.on = false; return; }
  spLoad().then(() => { sendsPull(true); if (spMine().length && spOnLibrary()) render(); }); hubSock(); clearInterval(HUB.pushT); HUB.pushT = setInterval(() => { if (!A.paused && Q.i >= 0) hubPush(false); }, 10000); }
function hubResync() { hubStop(); HUB.follow = null; hubPaint(); hubStart(); } /* Playback sync switched */
function hubStop() { HUB.on = false; clearTimeout(HUB.pollT); clearInterval(HUB.pingT); clearInterval(HUB.pushT); if (HUB.ws) { try { HUB.ws.close(); } catch (e) { } } HUB.ws = null; HUB.snap = null; }
async function hubSock() { if (!HUB.on || HUB.ws) return;
  try { const t = await api('/v1/hub/ws-ticket', { device: HUB.id }); const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + t.url); HUB.ws = ws;
    ws.onopen = () => { sendsPull(); HUB.back = 2000; clearTimeout(HUB.pollT); clearInterval(HUB.pingT); HUB.pingT = setInterval(() => { try { ws.send(JSON.stringify({ t: 'ping' })); } catch (e) { } }, 20000); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.now) hubSkew(m.now); if (m.t === 'hub') hubApply(m); else if (m.t === 'cmd') { if (hubSyncOn() || HUB_ALWAYS.has(m.cmd)) hubCmd(m); } else if (m.t === 'error' && m.error && !/^ak/.test(m.ref || '')) toast(m.error); };
    ws.onclose = () => { if (HUB.ws === ws) HUB.ws = null; clearInterval(HUB.pingT); if (!HUB.on) return; hubPoll(); setTimeout(hubSock, HUB.back); HUB.back = Math.min(30000, HUB.back * 2); };
  } catch (e) { HUB.ws = null; hubPoll(); setTimeout(hubSock, HUB.back); HUB.back = Math.min(30000, HUB.back * 2); } }
/* no socket: ask every 3 s (the hub keeps commands for a minute) */
function hubPoll() { clearTimeout(HUB.pollT); if (!HUB.on || (HUB.ws && HUB.ws.readyState === 1)) return;
  api('/v1/hub?device=' + encodeURIComponent(HUB.id) + '&v=' + HUB.v).then(hubApply).catch(e => { if (/Register/.test(e.message)) { HUB.on = false; hubStart(); } }).finally(() => { HUB.pollT = setTimeout(hubPoll, 3000); }); }
function hubApply(s) { if (!s || !s.devices) return; const was = HUB.snap; HUB.snap = s; HUB.v = s.v || HUB.v; if (s.now) hubSkew(s.now); if (st.cset && $('#csdev')) $('#csdev').innerHTML = csDevHTML(); /* bh-cloudset */ (s.cmds || []).filter(ev => hubSyncOn() || HUB_ALWAYS.has(ev.cmd)).forEach(hubCmd);
  if (s.active === HUB.id) HUB.follow = null;
  const H = HUB.handoff; if (H && s.active === H.to) { hubHandoffDone(true); toast('Playing on ' + hubShort(hubDev(H.to))); } // moved: this one stops once the other one plays (or has said it plays: handoff-ack)
  // another device started playing (it took over): this one stops, like Spotify
  else if (s.active && s.active !== HUB.id && was && was.active !== s.active && !A.paused && hubRemote()) A.pause();
  hubPaint(); hubWarmSoon(); }
function hubSend(to, cmd, args) { if (HUB.ws && HUB.ws.readyState === 1) { HUB.ws.send(JSON.stringify({ t: 'cmd', ref: (cmd === 'handoff-ack' ? 'ak' : 'c') + (++HUB.seq), to, cmd, args: args || {} })); return Promise.resolve(); }
  return api('/v1/hub/cmd', { device: HUB.id, to, cmd, args: args || {} }).catch(e => { toast(e.message); throw e; }); }
/* what this page plays, for the other devices; claim: playback was started here */
function hubState() { const it = Q.list[Q.i]; if (!it || /^sp:/.test(Q.rel || '')) return null; /* bh-sendphone: songs kept on this phone are not shared with other devices */ const ids = Q.list.map(x => x.id || ''), all = ids.every(Boolean), c = Q.rel && Q.rel.startsWith('p:') ? colOf(Q.rel.slice(2)) : null, alb = Q.rel && !/^[pfh]:/.test(Q.rel) ? Q.rel : null;
  return { colId: c ? c.id : alb ? 'r:' + alb : null, trackId: it.id || null, trackIds: all ? ids : (it.id ? [it.id] : []), index: all ? Q.i : 0, title: it.n || '', artist: Q.t.artist || '', album: Q.t.title || '', cover: c && c.cover ? 'art:' + c.cover : (/^https:/.test(Q.t.cover || '') ? Q.t.cover : ''), position: A.currentTime || 0, duration: isFinite(A.duration) ? A.duration : 0, paused: A.paused, volume: A.volume, muted: A.muted, repeat: Q.rep || 'off', age: 0 }; }
function hubPush(claim) { if (!HUB.on || !HUB.snap || !hubSyncOn() || HUB.quiet) return; if (!claim && HUB.snap.active !== HUB.id) return; const state = hubState(); if (!state) return;
  if (HUB.ws && HUB.ws.readyState === 1) HUB.ws.send(JSON.stringify({ t: 'state', claim: !!claim, state })); else api('/v1/hub/state', { device: HUB.id, claim: !!claim, state }).then(r => { if (r && r.taken && HUB.snap) { HUB.snap.active = HUB.id; hubPaint(); } }).catch(() => {}); }
A.addEventListener('play', () => hubPush(true)); A.addEventListener('pause', () => hubPush(false)); ['ended', 'emptied'].forEach(ev => A.addEventListener(ev, () => ppSoon())); A.addEventListener('seeked', () => hubPush(false));
/* a command from another of your devices */
async function hubCmd(ev) { const a = ev.args || {};
  switch (ev.cmd) {
    case 'repeat': Q.rep = a.mode; hubPush(false); break;
    case 'handoff-ack': hubAckIn(ev.from, a); break;
    case 'play': case 'transfer': await hubPlayIds({ ...a, from: ev.from }); if (ev.cmd === 'transfer') toast('Playing here from ' + (ev.fromName || 'another device')); break;
    case 'pause': A.pause(); break; case 'resume': if (Q.i >= 0) A.play().catch(() => {}); break;
    case 'seek': if (A.duration) A.currentTime = Math.min(a.position, A.duration); break; case 'next': playAt(Q.i + 1); break; case 'prev': playAt(Q.i - 1); break;
    case 'volume': A.volume = a.volume; if (a.muted != null) A.muted = a.muted; hubPush(false); break;
    case 'send-ready': sendsPull(true); break; /* bh-sendphone: the computer sent a song */
    case 'file-ready': { const w = HUB.waits[a.key]; if (w) { delete HUB.waits[a.key]; w(a); } break; }
  } }
/* play songs by their library ids (what another device was playing, or asked for) */
async function hubPlayIds(a, warm) { HUB.here = 1; try { return await hubPlayIds0(a, warm); } finally { HUB.here = 0; } }
/* a digital album you own (bh-connect2): songs are r:<release>:<n> on every device; the phone streams them with /v1/stream */
async function hubPlayAlbum(a, warm) { const id0 = (a.trackIds || [])[a.index || 0] || '', m = /^r:(.+):([0-9]+)$/.exec(id0), rel = m ? m[1] : String(a.colId || '').slice(2);
  if (!st.mine) { try { await loadMine(); } catch (e) { } } const t = (st.mine || []).find(x => x.release === rel); if (!t) { toast("That album isn't in your Library here"); return; }
  if (sealedT(t)) { if (!warm) toast('Open ' + t.title + ' first'); return; } if (warm) { await albumQ(t); return hubWarmSet(a, m ? +m[2] : 0); } if (hubWarmHit(a, m ? +m[2] : 0)) return hubStartAt(a, null, true); hubAck(a, 'loading'); await hubStartAt(a, () => playAlbum(t, m ? +m[2] : 0)); }
async function hubPlayIds0(a, warm) { if (/^r:/.test(String(a.colId || '')) || /^r:/.test(((a.trackIds || [])[0]) || '')) return hubPlayAlbum(a, warm); if (!warm && hubWarmHit(a, null)) return hubStartAt(a, null, true); const T = (st.cloud && st.cloud.tracks) || [], c0 = a.colId ? colOf(a.colId) : null; let ids = a.trackIds && a.trackIds.length ? a.trackIds : c0 ? colTracks(c0).map(t => t.id) : [];
  const tr = ids.map(id => T.find(t => t.id === id)).filter(Boolean); if (!tr.length) { if (!warm) toast("These songs are not in this library"); return; }
  let i = tr.indexOf(T.find(t => t.id === ids[a.index || 0])); if (i < 0) i = 0; const c = c0 || (st.cloud.cols || []).find(x => (x.tracks || []).includes(tr[i].id)), have = (st.have = st.have || {});
  { const ks = tr.map(tkey).filter(k => !(k in have)); if (ks.length) try { const r = await api('/v1/cloud/have', { keys: ks }), h = new Set(r.have || []); ks.forEach(k => { have[k] = h.has(k); }); } catch (e) { } } /* songs only on your computer come through it */
  try { await plinks(tr.map(tkey)); } catch (e) { }
  Q = { rel: c ? 'p:' + c.id : 'h:', t: { title: c ? c.name : '', artist: (c && c.artists && c.artists[0]) || '', art: c ? colArt(c) : '', cover: (c && (st.clinks || {})['art:' + c.cover]) || '' }, list: tr.map(t => { const k = tkey(t), url = have[k] === false ? null : (st.plinks || {})[k] || null; return { n: t.title, k, id: t.id, url, ext: t.ext, relay: !url }; }), i: -1 };
  if (warm) return hubWarmSet(a, i);
  hubAck(a, 'loading'); await hubStartAt(a, () => playAt(i)); }
/* start what another device sent, in step with it (bh-connect3): load it muted and paused, seek to where the sender is now (its
   position plus the time since it was read, in server time), then play; only then does this page claim playback, so the
   sender keeps playing until this one is ready: no gap, no jump */
async function hubStartAt(a, start, warm) { HUB.quiet++; A.muted = true; let failed = false;
  try { if (!warm) { await start(); await hubWait(() => A.src && A.readyState >= 3, 30000); A.pause(); } else if (A.readyState < 2) await hubWait(() => A.readyState >= 2, 8000);
    HUB.warmQ = null; if (a.volume != null) A.volume = a.volume; if (a.repeat) Q.rep = a.repeat;
    const tgt = () => Math.min((a.position || 0) + (!a.paused && a.at ? Math.max(0, hubNow() - a.at) / 1000 : 0), Math.max(0, (A.duration || 1e9) - 0.2)), inBuf = x => { for (let k = 0; k < A.buffered.length; k++) if (A.buffered.start(k) <= x + 0.05 && A.buffered.end(k) > x + 0.8) return true; return false; };
    if (tgt() > 0.05) { if (inBuf(tgt())) A.currentTime = tgt() + 0.03; else { await hubSeekTo(tgt()); if (Math.abs(tgt() - A.currentTime) > 0.2) A.currentTime = tgt() + 0.03; } } /* a warm, buffered place: seek and play at once, no waiting for the seek to finish */
    A.muted = !!a.muted; if (!a.paused) { hubAck(a, 'playing'); await A.play().catch(() => { failed = true; hubAck(a, 'failed'); }); }
  } finally { A.muted = !!a.muted; HUB.quiet--; if (!A.paused) hubPush(true); mini(); } }
/* handoff (bh-handoff): the target tells the source (handoff-ack) it is loading, playing, or could not start; xid names the move */
function hubAck(a, state) { if (a && a.xid && a.from) hubSend(a.from, 'handoff-ack', { xid: a.xid, state }).catch(() => {}); }
function hubFade(done) { const v0 = A.volume, t0 = performance.now(); const k = () => { const f = 1 - (performance.now() - t0) / 40; if (f <= 0 || A.paused) { A.pause(); A.volume = v0; if (done) done(); } else { A.volume = v0 * f; setTimeout(k, 12); } }; k(); }
function hubHandoffDone(stop) { const H = HUB.handoff; if (!H) return; clearTimeout(H.t); HUB.handoff = null; if (H.quiet) HUB.quiet--; if (stop && !H.paused) { HUB.stopped = { pos: A.currentTime, wall: Date.now() }; A.pause(); } else if (stop) HUB.stopped = { pos: A.currentTime, wall: Date.now() }; }
/* this page moved playback away: once the other one says it plays, fade out and pause at once; if it then never shows as the player within 3 s, play on here again */
function hubAckIn(from, a) { const H = HUB.handoff; if (!H || H.to !== from || (H.xid && a.xid !== H.xid)) return; clearTimeout(H.t); const name = hubShort(hubDev(H.to));
  if (a.state === 'loading') { H.t = setTimeout(() => { hubHandoffDone(false); toast(name + ' did not start playing. Still playing here.'); }, 15000); return; }
  if (a.state === 'failed') { hubHandoffDone(false); toast(name + ' could not start playing. Still playing here.'); return; }
  if (H.paused) return; H.paused = true; H.quiet = 1; HUB.quiet++; hubFade(); H.t = setTimeout(() => { const was = HUB.handoff; hubHandoffDone(false); if (was && A.paused) A.play().catch(() => {}); toast(name + ' did not take over. Playing here again.'); }, 3000); }
/* warm (bh-handoff): while another device plays, this page keeps that song ready (its stream link, the first bytes, the place it is at), so moving it here starts at once */
function hubWarmKey(a) { return (a.colId || '') + '|' + (a.trackIds || []).join(',') + '|' + (a.index || 0); }
function hubWarmHit(a, i) { const W = HUB.warmQ; return !!(W && W.q === Q && W.key === hubWarmKey(a) && Q.i >= 0 && A.src && A.readyState >= 1 && (i == null || Q.i === i)); }
function hubWarmSet(a, i) { const x = Q.list[i]; if (!x || !x.url) return; Q.i = i; A.preload = 'auto'; A.muted = false; if (A.src !== x.url) { A.src = x.url; A.load(); } HUB.warmQ = { q: Q, key: hubWarmKey(a) }; HUB.warmAt = Date.now(); }
function hubWarmSoon() { clearTimeout(HUB.warmT); HUB.warmT = setTimeout(hubWarm, 150); }
async function hubWarm() { if (HUB.nowarm || HUB.warming || HUB.here || HUB.quiet || HUB.handoff) return; const R = hubRemote(); if (!R || !A.paused || !R.s.trackIds || !R.s.trackIds.length) return;
  const a = { colId: R.s.colId, trackIds: R.s.trackIds, index: R.s.index }; if (hubWarmHit(a, null)) return; HUB.warming = 1;
  try { await hubPlayIds(a, true); } catch (e) { } finally { HUB.warming = 0; } }
/* keep the buffer where the song is now on the other device (it moves on, or jumps) */
setInterval(() => { try { const W = HUB.warmQ, R = hubRemote(); if (!W || !R || W.q !== Q || !A.paused || HUB.here || HUB.quiet || HUB.handoff) return; const x = hubPos(R.s); let b = false; for (let k = 0; k < A.buffered.length; k++) if (A.buffered.start(k) <= x + 0.05 && A.buffered.end(k) > x + 3) b = true; if (!b && A.readyState >= 1 && Math.abs(A.currentTime - x) > 0.5) A.currentTime = Math.min(x, A.duration || x); } catch (e) { } }, 3000);
/* ---------- songs only on your computer (bh-connect): the desktop sends them on request while it's on; kept 24 h, never counted as cloud storage ---------- */
async function relayUrl(key, name) { try { const r = await api('/v1/hub/relay-link', { key }); return r.url; } catch (e) { if (e.status !== 404) throw e; } /* 404: not sent yet (by status, not wording) */
  const d = hubDesktop(); if (!d) throw new Error('Computer offline. Open Compass Music Player on your computer to play this.');
  ptoast('Getting ' + (name || 'it') + ' from ' + d.name + '…');
  const res = await new Promise((res, rej) => { const t = setTimeout(() => { delete HUB.waits[key]; rej(new Error(d.name + " didn't answer. Is Compass Music Player open?")); }, 90000); HUB.waits[key] = x => { clearTimeout(t); res(x); }; hubSend(d.id, 'file-req', { key }).catch(e => { clearTimeout(t); delete HUB.waits[key]; rej(e); }); });
  if (!res.ok) throw new Error(res.error || "Your computer could not send the file");
  const r = await api('/v1/hub/relay-link', { key }); toast('Ready'); return r.url; }
const relayable = c => !!(c && c.inCloud === false && hubDesktop());
/* ---------- the devices button and sheet ---------- */
function hubSheet() { if (!hubSyncOn()) return sheet('', [{ head: 'Playback sync is off' }, { label: 'Each device plays its own music. Turn it on to see and control what your other devices play.', disabled: true }, { label: 'Turn on Playback sync', icon: DEVI, run: () => { try { localStorage.setItem('compass.hubSync', '1'); } catch (e) { } hubResync(); toast('Playback sync is on'); } }]); /* owner: the devices button stays, and turns sync on */
  const s = HUB.snap, R = hubRemote(), others = ((s && s.devices) || []).filter(d => !d.self && d.online && d.canPlay && d.sync !== false);
  const me = hubMobile ? 'This phone' : 'This browser', rows = [{ head: 'Play on' }, { label: me, icon: DEVI, on: !R, right: !R ? '<small class="hubon">Playing here</small>' : '', run: () => R && hubPull(R) }];
  others.forEach(d => rows.push({ label: hubLabel(d) + (d.near ? ' (this computer)' : ''), icon: DEVI, on: !!R && R.d.id === d.id, right: R && R.d.id === d.id ? '<small class="hubon">' + (R.s.paused ? 'Paused' : 'Playing') + '</small>' : '', run: () => hubTo(d) }));
  if (!others.length) rows.push({ label: 'No other devices are online', disabled: true });
  sheet('', rows); }
/* move what plays to device d (from here, or from the device that is playing now) */
async function hubTo(d) { const R = hubRemote(); if (R && R.d.id === d.id) return;
  // position + at (server time it was read): the target adds what plays meanwhile; this page keeps playing until the target has started
  let args; if (R) args = { colId: R.s.colId, trackIds: R.s.trackIds, index: R.s.index, position: R.s.position || 0, at: R.s.paused ? undefined : R.s.updatedAt, paused: false, volume: R.s.volume, muted: R.s.muted, repeat: R.s.repeat };
  else { const s = hubState(); if (!s || !s.trackIds.length) return toast('Start playback first, then move it to ' + d.name); args = { colId: s.colId, trackIds: s.trackIds, index: s.index, position: A.currentTime, at: A.paused ? undefined : hubNow(), paused: false, volume: s.volume, muted: s.muted, repeat: s.repeat }; }
  if (d.near) HUB.follow = d.id;
  args.xid = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); try { if (!R && !A.paused) { if (HUB.handoff) hubHandoffDone(false); HUB.handoff = { to: d.id, xid: args.xid, t: setTimeout(() => { hubHandoffDone(false); toast(d.name + ' did not start playing. Still playing here.'); }, 15000) }; } await hubSend(d.id, 'transfer', args); if (HUB.handoff && HUB.handoff.xid === args.xid) { toast('Moving to ' + d.name + '…'); } else toast('Playing on ' + d.name); } catch (e) { hubHandoffDone(false); } }
/* bring what another device plays here */
async function hubPull(R) { HUB.follow = null; await hubPlayIds({ colId: R.s.colId, trackIds: R.s.trackIds, index: R.s.index, position: R.s.position || 0, at: R.s.paused ? undefined : R.s.updatedAt, paused: false, volume: R.s.volume, muted: R.s.muted, repeat: R.s.repeat }); hubSend(R.d.id, 'pause').catch(() => {}); } /* the other one stops once this one plays */
function hubCtl(cmd, args) { const R = hubRemote(); if (!R) return false; if (cmd === 'toggle') { cmd = R.s.paused ? 'resume' : 'pause'; R.s.position = hubPos(R.s); R.s.updatedAt = hubNow(); R.s.paused = cmd === 'pause'; } hubSend(R.d.id, cmd, args).catch(() => {}); hubPaint(); return true; }
/* while another device plays: the mini player and Now Playing show it */
function hubPaint() { const R = hubRemote(), m = $('#mini'); document.documentElement.classList.toggle('hub-remote', !!R);
  if (R) { const s = R.s, art = /^r:/.test(s.colId || '') ? "background-image:url('" + coverUrl(s.colId.slice(2)) + "')" : s.cover && s.cover.indexOf('art:') === 0 ? ((st.clinks || {})[s.cover] ? "background-image:url('" + st.clinks[s.cover] + "')" : (colOf(s.colId) ? colArt(colOf(s.colId)) : '')) : s.cover ? "background-image:url('" + s.cover.replace(/'/g, '') + "')" : '';
    if (s.cover && s.cover.indexOf('art:') === 0 && !(st.clinks || {})[s.cover] && !HUB.lk) { HUB.lk = 1; links([s.cover]).then(() => { HUB.lk = 0; hubPaint(); }).catch(() => { HUB.lk = 0; }); }
    m.hidden = false; m.classList.add('remote'); m.classList.toggle('live', !s.paused); const key = 'r|' + s.title + '|' + art + '|' + R.d.id;
    if (m.dataset.k !== key) { m.dataset.k = key; m.innerHTML = miniHTML({ art, title: s.title || 'Playing', sub: 'Playing on ' + hubShort(R.d), hub: true });
      $('#mp').onclick = () => hubCtl('toggle'); $('#mn').onclick = () => hubCtl('next'); $('#mdev').onclick = hubSheet; $('#mt').onclick = openNP; m.querySelector('.ring').onclick = openNP; miniWire(m); }
    $('#mp').innerHTML = s.paused ? I.play : I.pause; mwPaint(); pbMarks();
    hubNp(R, art); clearTimeout(HUB.tickT); HUB.tickT = setTimeout(hubPaint, 1000); return; }
  clearTimeout(HUB.tickT); if (m.classList.contains('remote')) { m.classList.remove('remote'); m.dataset.k = ''; m.innerHTML = ''; } const n = $('#np'); if (n.dataset.remote) { n.dataset.remote = ''; if (Q.i >= 0) npPaint(true); else { n.hidden = true; n.innerHTML = ''; } } mini(); }
function hubNp(R, art) { const n = $('#np'); if (n.hidden) return; const s = R.s, p = hubPos(s);
  if (n.dataset.remote !== R.d.id) { n.dataset.remote = R.d.id; n.innerHTML = '<div class="nptop"><button class="ib" id="npx" aria-label="Close">' + I.chevL.replace('m15 5-7 7 7 7', 'm5 9 7 7 7-7') + '</button><small>Now playing</small><button class="ib" id="npdev" aria-label="Devices" title="Devices">' + DEVI + '</button></div><span class="npart" id="npart"></span><h2 id="npn"></h2><p id="npa"></p>' + pbxHTML('npb') + tlHTML('nptl') + '<button class="hubbar" id="hubbar">' + DEVI + '<span></span></button>';
    $('#npx').onclick = () => { n.hidden = true; n.innerHTML = ''; n.dataset.remote = ''; }; $('#npdev').onclick = hubSheet; $('#hubbar').onclick = hubSheet;
    tlWire($('#nptl')); }
  $('#npart').setAttribute('style', art); $('#npn').textContent = s.title || ''; $('#npa').textContent = [s.artist, s.album].filter(Boolean).join(' · '); n.querySelector('.npb .pp').innerHTML = s.paused ? I.play : I.pause; pbMarks();
  $('#hubbar span').textContent = 'Playing on ' + hubLabel(R.d); tlSet($('#nptl'), p, s.duration || 0); }
/* ---------- bh-playerbar: the player, one design everywhere (owner: "Revamp the waveform progress bar and playback controls. Universal.") ----------
   Wide screens (900 px and up): the mini player is the desktop's bar, one rounded pill: cover · title / project · the song's
   WAVEFORM as the progress strip (grey bars, the played part brighter, a thin accent playhead; click or drag to jump, hover shows
   the time) · 00:01 / 03:02 · previous, play, next · shuffle · repeat · queue · devices · volume. Calm: only the playhead moves.
   The waveform is the song's w (one character per bar, from the desktop) when the cloud library has it, else the one the Details
   sheet read, else a flat line. It is drawn once per song or size; playing only moves a clip and a transform.
   Phones: the mini player stays compact, with a thin progress line along its bottom. Now Playing (phones only; wide screens never
   show it) and the CD screen use the compact controls: shuffle · previous · big round play · next · repeat, and under them
   0:22 ━━━━━━──── 2:03 (a thin rounded bar, the played part in ink, a small round thumb only on hover or while dragging). */
const PBW = { wide: matchMedia('(min-width: 900px)'), rep: localStorage.getItem('mrep') || 'off', shuf: localStorage.getItem('mshuf') === '1', vol: +(localStorage.getItem('mvol') || 1), k: '', ro: null };
const PBI = {
  shuf: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4h4v4M4 20 20 4M20 16v4h-4M14.5 14.5 20 20M4 4l5 5"/></svg>',
  rep: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
  q: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  vol: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  mute: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' };
const pbClock = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : String(m).padStart(2, '0') + ':' + x; };
const pbRepLab = r => r === 'one' ? 'Repeat this song' : r === 'all' ? 'Repeat all' : 'Repeat off';
/* where the time comes from: this player, or the device that plays */
function pbPos() { const R = hubRemote(); return R ? hubPos(R.s) : A.currentTime || 0; }
function pbDur() { const R = hubRemote(); return R ? R.s.duration || 0 : A.duration || 0; }
function pbSeek(x) { const R = hubRemote(); if (R) { if (R.s.duration) { R.s.position = x; R.s.updatedAt = Date.now(); hubCtl('seek', { position: x }); } return; } if (A.duration) A.currentTime = Math.max(0, Math.min(A.duration - .05, x)); }
/* each new queue takes your repeat and shuffle */
function pbQueue() { if (!('rep' in Q)) Q.rep = PBW.rep; if (!('shuf' in Q)) { Q.shuf = false; if (PBW.shuf && Q.list.length > 2) pbShuffle(true); } }
function pbShuffle(on) { const cur = Q.list[Q.i];
  if (on) { Q.orig = Q.list.slice(); const rest = Q.list.filter(x => x !== cur); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const k = rest[i]; rest[i] = rest[j]; rest[j] = k; } Q.list = cur ? [cur].concat(rest) : rest; }
  else if (Q.orig) { const now = Q.list; Q.list = Q.orig.filter(x => now.includes(x)).concat(now.filter(x => !Q.orig.includes(x))); Q.orig = null; }
  if (cur) Q.i = Q.list.indexOf(cur); Q.shuf = on; }
function pbAct(a, b) { const R = hubRemote();
  if (a === 'shuf') { if (R) return toast('Shuffle works on the device that plays'); PBW.shuf = !PBW.shuf; localStorage.setItem('mshuf', PBW.shuf ? '1' : '0'); if (Q.list.length) pbShuffle(PBW.shuf); toast(PBW.shuf ? 'Shuffle on' : 'Shuffle off'); }
  else if (a === 'rep') { const was = R ? R.s.repeat || 'off' : Q.rep || PBW.rep, m = { off: 'all', all: 'one', one: 'off' }[was] || 'all'; if (R) hubCtl('repeat', { mode: m }); else { PBW.rep = Q.rep = m; localStorage.setItem('mrep', m); } toast(pbRepLab(m)); }
  else if (a === 'q') { if (R) return toast('The queue is on the device that plays'); if (Q.i < 0) return; const up = Q.list.map((x, j) => [x, j]).filter(([x, j]) => j > Q.i).slice(0, 30);
    return sheet('Up next', [{ label: Q.list[Q.i].n, icon: A.paused ? I.play : I.pause, right: '<small class="pbq-now">Playing</small>', run: () => { A.paused ? A.play() : A.pause(); } }].concat(up.length ? up.map(([x, j]) => ({ label: x.n, icon: '<span class="pbq-n">' + (j - Q.i) + '</span>', run: () => playAt(j) })) : [{ label: 'Nothing up next', disabled: true }])); }
  else if (a === 'prev') { if (R) return hubCtl('prev'); A.currentTime > 3 ? (A.currentTime = 0) : playAt(Q.i - 1); return; }
  else if (a === 'next') { if (R) return hubCtl('next'); playAt(Q.i + 1); return; }
  else if (a === 'pp') { if (R) return hubCtl('toggle'); A.paused ? A.play() : A.pause(); return; }
  pbMarks(); }
/* the shuffle and repeat keys light up wherever they are */
function pbMarks() { const R = hubRemote(), rep = R ? R.s.repeat || 'off' : Q.rep || PBW.rep, sh = !R && (Q.i >= 0 ? !!Q.shuf : PBW.shuf);
  document.querySelectorAll('[data-pb="shuf"]').forEach(b => { b.setAttribute('aria-pressed', String(sh)); b.title = sh ? 'Shuffle on' : 'Shuffle off'; });
  document.querySelectorAll('[data-pb="rep"]').forEach(b => { b.setAttribute('aria-pressed', String(rep !== 'off')); b.title = pbRepLab(rep); b.setAttribute('aria-label', pbRepLab(rep)); b.classList.toggle('one', rep === 'one'); }); }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-pb]'); if (b) { e.preventDefault(); pbAct(b.dataset.pb, b); } });
/* ---- the compact timeline (B): 0:22 ━━━━──── 2:03 ---- */
function tlHTML(id) { return '<div class="tl" id="' + id + '"><span class="tl-t tl-a">0:00</span><div class="tl-bar" role="slider" tabindex="0" aria-label="Position in the song" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="tl-fill"></i><i class="tl-th"></i></div><span class="tl-t tl-b">0:00</span></div>'; }
function pbxHTML(cls, own) { const k = x => own ? 'id="' + own + x + '"' : 'data-pb="' + x + '"'; /* own: the CD screen's keys (its play loads that disc) */ return '<div class="' + cls + ' pbx"><button class="pbx-sm" data-pb="shuf" aria-label="Shuffle" aria-pressed="false">' + PBI.shuf + '</button><button ' + k('prev') + ' aria-label="Previous song">' + I.prev + '</button><button class="pp" ' + k('pp') + ' aria-label="Play or pause">' + I.play + '</button><button ' + k('next') + ' aria-label="Next song">' + I.next + '</button><button class="pbx-sm pbx-rep" data-pb="rep" aria-label="Repeat" aria-pressed="false">' + PBI.rep + '<i>1</i></button></div>'; }
function tlWire(el, ok) { if (!el) return; const bar = el.querySelector('.tl-bar'); let drag = false; const at = e => { const r = bar.getBoundingClientRect(); return r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0; };
  bar.onpointerdown = e => { const d = pbDur(); if (!d || (ok && !ok())) return; drag = true; el.classList.add('drag'); try { bar.setPointerCapture(e.pointerId); } catch (x) { } tlSet(el, at(e) * d, d, true); e.preventDefault(); e.stopPropagation(); }; /* not a drag of the CD case behind it */
  bar.onpointermove = e => { if (drag) tlSet(el, at(e) * pbDur(), pbDur(), true); };
  bar.onpointerup = e => { if (!drag) return; drag = false; el.classList.remove('drag'); const d = pbDur(); if (d) { pbSeek(at(e) * d); tlSet(el, at(e) * d, d); } };
  bar.onpointercancel = () => { drag = false; el.classList.remove('drag'); };
  bar.onkeydown = e => { const s = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0, d = pbDur(); if (!s || !d || (ok && !ok())) return; e.preventDefault(); e.stopPropagation(); const x = Math.max(0, Math.min(d, pbPos() + s)); pbSeek(x); tlSet(el, x, d); }; }
function tlSet(el, p, d, force) { if (!el || (!force && el.classList.contains('drag'))) return; const f = d ? Math.min(1, Math.max(0, p / d)) : 0, bar = el.querySelector('.tl-bar'), v = f.toFixed(4);
  if (bar.dataset.f !== v) { bar.dataset.f = v; bar.style.setProperty('--f', v); bar.setAttribute('aria-valuenow', Math.round(f * 100)); }
  const a = fmt(p), b = d ? fmt(d) : '0:00', ta = el.querySelector('.tl-a'), tb = el.querySelector('.tl-b'); if (ta.textContent !== a) { ta.textContent = a; bar.setAttribute('aria-valuetext', a + ' of ' + b); } if (tb.textContent !== b) tb.textContent = b; }
/* ---- the wide mini player (A) and the phone's compact one: the same element, two layouts ---- */
function miniHTML(o) { return '<span class="ring" id="mring"><span class="disc" style="' + o.art + '"></span></span><button class="mt" id="mt"><b title="' + esc(o.title) + '">' + esc(o.title) + '</b><small' + (o.hub ? ' class="hubon">' + DEVI + ' ' : ' title="' + esc(o.sub) + '">') + esc(o.sub) + '</small></button>'
  + '<div class="mw" id="mw" role="slider" aria-label="Position in the song" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><canvas class="mw-c mw-base" aria-hidden="true"></canvas><div class="mw-on"><canvas class="mw-c mw-hi" aria-hidden="true"></canvas></div><i class="mw-head" aria-hidden="true"></i><span class="mw-tip" aria-hidden="true"></span></div>'
  + '<span class="mtime"><span id="mt0">00:00</span><span class="msl"> / </span><span id="mt1">00:00</span></span>'
  + '<button class="ib mx" data-pb="prev" aria-label="Previous song" title="Previous">' + I.prev + '</button><button class="ib" id="mp" aria-label="Play or pause"></button><button class="ib" id="mn" aria-label="Next song" title="Next">' + I.next + '</button>'
  + '<i class="msep mx" aria-hidden="true"></i><button class="ib mx mhub" data-pb="shuf" aria-label="Shuffle" aria-pressed="false">' + PBI.shuf + '</button><button class="ib mx pbx-rep" data-pb="rep" aria-label="Repeat" aria-pressed="false">' + PBI.rep + '<i>1</i></button><button class="ib mx mhub" data-pb="q" aria-label="Queue" title="Up next">' + PBI.q + '</button>'
  + '<button class="ib" id="mdev" aria-label="Devices" title="Devices">' + DEVI + '</button><span class="mvol mx mhub"><button class="ib" id="mmute" aria-label="Mute">' + (PBW.vol > 0 ? PBI.vol : PBI.mute) + '</button><input type="range" id="mvol" min="0" max="1" step="0.01" value="' + PBW.vol + '" aria-label="Volume"></span><i class="mline" aria-hidden="true"><i id="mlf"></i></i>'; }
function miniWire(m) { const w = $('#mw'); pbMarks(); if (PBW.wide.matches) A.volume = PBW.vol;
  const v = $('#mvol'), mu = $('#mmute'); v.oninput = () => { PBW.vol = +v.value; A.volume = PBW.vol; localStorage.setItem('mvol', String(PBW.vol)); mu.innerHTML = PBW.vol > 0 ? PBI.vol : PBI.mute; };
  mu.onclick = () => { if (PBW.vol > 0) { PBW.mv = PBW.vol; v.value = 0; } else v.value = PBW.mv || 1; v.oninput(); };
  let drag = false; const at = e => { const r = w.getBoundingClientRect(); return r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0; }, tip = w.querySelector('.mw-tip');
  w.onpointerdown = e => { const d = pbDur(); if (!d || e.button) return; drag = true; try { w.setPointerCapture(e.pointerId); } catch (x) { } pbSeek(at(e) * d); mwPaint(); };
  w.onpointermove = e => { const d = pbDur(), f = at(e), r = w.getBoundingClientRect(); if (drag && d) { pbSeek(f * d); mwPaint(); } if (!d) return tip.classList.remove('on'); tip.textContent = pbClock(f * d); const tw = tip.offsetWidth; tip.style.transform = 'translateX(' + Math.round(Math.min(r.width - tw / 2, Math.max(tw / 2, f * r.width))) + 'px) translateX(-50%)'; tip.classList.add('on'); w.style.setProperty('--hx', (f * 100).toFixed(2) + '%'); w.classList.add('hov'); };
  w.onpointerup = w.onpointercancel = () => { drag = false; }; w.onpointerleave = () => { tip.classList.remove('on'); w.classList.remove('hov'); };
  if (window.ResizeObserver) { PBW.ro = PBW.ro || new ResizeObserver(() => mwDraw()); PBW.ro.disconnect(); PBW.ro.observe(w); } mwDraw(); mwPaint(); }
/* the bars: w from the cloud library, else the Details sheet's, else none (a flat line) */
function mwPeaks() { const R = hubRemote(), it = R ? null : Q.list[Q.i], id = R ? R.s.trackId : it && it.id, k = it && it.k, T = (st.cloud && st.cloud.tracks) || [];
  const t = T.find(x => (id && x.id === id) || (k && tkey(x) === k)), w = t && (t.w || (((t.versions || []).find(v => v.id === tkey(t)) || {}).w));
  if (typeof w === 'string' && w.length >= 8) { const AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', o = []; for (const c of w) o.push(Math.max(0, AB.indexOf(c)) / 63); return o; }
  const dk = k || (t && tkey(t)); return (dk && DSW.pk[dk]) || null; }
function mwDraw() { const w = $('#mw'); if (!w || !w.offsetParent) return; const P = mwPeaks(), r = w.getBoundingClientRect(), dpr = devicePixelRatio || 1, W = Math.round(r.width * dpr), H = Math.round(r.height * dpr); if (!W || !H) return;
  w.dataset.pk = P ? '1' : '';
  w.querySelectorAll('canvas').forEach(cv => { if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const x = cv.getContext('2d'); x.clearRect(0, 0, W, H); x.fillStyle = getComputedStyle(cv).color;
    if (!P) { const lh = Math.max(2, Math.round(2 * dpr)); x.fillRect(0, Math.round((H - lh) / 2), W, lh); return; }
    const step = Math.max(3, Math.round(3 * dpr)), bw = Math.max(1, Math.round(step * .62)), n = Math.floor(W / step);
    for (let i = 0; i < n; i++) { const v = P[Math.min(P.length - 1, Math.floor((i + .5) / n * P.length))] || 0, bh = Math.max(Math.round(2 * dpr), Math.round(Math.pow(v, .8) * H * .9)); x.fillRect(i * step, Math.round((H - bh) / 2), bw, bh); } }); }
function mwPaint() { const m = $('#mini'); if (!m || m.hidden) return; const p = pbPos(), d = pbDur(), f = d ? Math.min(1, Math.max(0, p / d)) : 0, v = (f * 100).toFixed(2);
  if (m.dataset.f !== v) { m.dataset.f = v; const on = m.querySelector('.mw-on'), hd = m.querySelector('.mw-head'), ln = $('#mlf'), w = $('#mw'); if (on) on.style.clipPath = 'inset(0 ' + (100 - f * 100).toFixed(2) + '% 0 0)'; if (hd) hd.style.transform = 'translateX(' + v + '%)'; if (ln) ln.style.transform = 'scaleX(' + f.toFixed(4) + ')'; if (w) w.setAttribute('aria-valuenow', Math.round(f * 100)); }
  const a = pbClock(p), b = pbClock(d), t0 = $('#mt0'), t1 = $('#mt1'); if (t0 && t0.textContent !== a) t0.textContent = a; if (t1 && t1.textContent !== b) t1.textContent = b; }
/* a style or light/dark change recolours the bars; crossing 900 px swaps the layouts (and closes Now Playing: wide screens never show it) */
new MutationObserver(() => requestAnimationFrame(mwDraw)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin', 'data-tone'] });
PBW.wide.addEventListener('change', () => { requestAnimationFrame(mwDraw); const n = $('#np'); if (PBW.wide.matches && n && !n.hidden) { n.hidden = true; n.innerHTML = ''; n.dataset.remote = ''; openNP(); } });
/* ---------- end bh-playerbar ---------- */
/* ===== bh-artist-web: Artist profiles, profiles like X and Instagram, and the Artist profile editor (start) =====
   Routes (pushed with history.pushState, so the browser's back works too): #/artist/<handle> the Artist profile (/artist/<handle> redirects
   here; public, works signed out), #/u/<handle> a profile, #/album/<id> a Store album opened from one of them.
   The social profile (You) is the parent; its artist profile is optional and switched on there (You › Artist profile). */
const AI = {
  follow: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4"/><path d="M2.5 20.5c1.3-3.8 4.2-5.6 7.5-5.6 1.5 0 2.9.4 4.1 1.1M19 14.5v6M16 17.5h6"/></svg>',
  following: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4"/><path d="M2.5 20.5c1.3-3.8 4.2-5.6 7.5-5.6 1.5 0 2.9.4 4.1 1.1M15.5 18.2l2.3 2.3 4.4-4.7"/></svg>',
  pin: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  link: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  cal: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  people: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.4 3.6-5.2 6.5-5.2s5.5 1.8 6.5 5.2M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.9c1.7.7 3 2.4 3.5 5.1"/></svg>',
  cam: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pen: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  up: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>' };
const WSEAL = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.08 14.43 A3 3 0 0 1 18.65 18.65 A3 3 0 0 1 14.43 21.08 A3 3 0 0 1 9.57 21.08 A3 3 0 0 1 5.35 18.65 A3 3 0 0 1 2.92 14.43 A3 3 0 0 1 2.92 9.57 A3 3 0 0 1 5.35 5.35 A3 3 0 0 1 9.57 2.92 A3 3 0 0 1 14.43 2.92 A3 3 0 0 1 18.65 5.35 A3 3 0 0 1 21.08 9.57 A3 3 0 0 1 21.08 14.43Z" fill="currentColor"/><path d="M7.9 12.3l2.8 2.8 5.5-5.8" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/* bh-feed-earth: a person's badge. Compass's founders (founder: true from the server) get a red one, "Founder of Compass"; verified people a green one,
   "Verified". A founder shows only the red one. Hover shows it; a tap or a long press says it. */
const FOUNDER_HANDLES = ['sxteenways', 'tamed']; /* only for a server that doesn't send founder yet; the server's FOUNDERS (src/profiles.js) decides */
const isF = p => !!p && (p.founder != null ? !!p.founder : FOUNDER_HANDLES.indexOf(String(p.handle || '').toLowerCase()) >= 0);
const whoB = (p, n, t2) => !p || !(isF(p) || p.verified) ? '' : (t => '<span class="wb ' + (isF(p) ? 'wb-f' : 'wb-v') + (t2 ? ' ap-ver' : '') + '" role="img" tabindex="0" title="' + t + '" aria-label="' + t + '" data-wb="' + t + '">' + icn(WSEAL, n || 15) + '</span>')(isF(p) ? 'Founder of Compass' : t2 || 'Verified');
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-wb]'); if (!b) return; e.preventDefault(); e.stopPropagation(); toast(b.dataset.wb); }, true);
document.addEventListener('contextmenu', e => { const b = e.target.closest && e.target.closest('[data-wb]'); if (!b) return; e.preventDefault(); toast(b.dataset.wb); });
const icn = (svg, n) => svg.replace(/width="\\d+" height="\\d+"/, 'width="' + n + '" height="' + n + '"');
const bgu = u => "background-image:url('" + esc(u) + "')";
const absU = u => /^\\/[^/]/.test(u || '') ? location.origin + u : u || ''; /* data-dcno: big pictures stay as they are (no small display copy) */
const hexOk = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const hexLum = c => { const n = parseInt(c.slice(1), 16), f = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f((n >> 16) & 255) + .7152 * f((n >> 8) & 255) + .0722 * f(n & 255); };
const nfmt = n => (+n || 0).toLocaleString('en-US');
const ownTok = id => (st.mine || []).find(t => t.release === id && !sealedT(t)) || null; /* an opened copy: it plays */
const msOf = t => typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const dateLong = t => { const d = new Date(msOf(t)); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const ago = t => { const ms = msOf(t), s = (Date.now() - ms) / 1000; if (!isFinite(s)) return ''; if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; if (s < 7 * 86400) return Math.floor(s / 86400) + 'd'; return dateLong(ms); };
const safeHref = u => /^https:\\/\\/[^\\s"'<>]+$/i.test(String(u || '')) ? String(u) : '';
const webShort = u => String(u || '').replace(/^https?:\\/\\//i, '').replace(/\\/$/, '');
const avHTML = (url, name, cls) => url ? '<img class="av' + (cls ? ' ' + cls : '') + '" src="' + esc(url) + '" alt="" referrerpolicy="no-referrer">' : '<span class="av' + (cls ? ' ' + cls : '') + '">' + esc(String(name || '?').replace(/^@/, '').charAt(0).toUpperCase() || '?') + '</span>';
function pickFile(cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp,image/*'; i.hidden = true; document.body.appendChild(i); i.onchange = () => { const f = i.files && i.files[0]; i.remove(); if (f) cb(f); }; i.click(); setTimeout(() => { if (i.isConnected && !i.files.length) i.remove(); }, 120000); }
async function shareLink(url, title) { try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { toast(url); } }

/* ---------- routes ---------- */
let rLast = null;
function routeParse() { const p = (location.hash || '').replace(/^#\\/?/, '').split('/'), k = p[0] || ''; let v = ''; try { v = decodeURIComponent(p[1] || ''); } catch (e) { }
  const hd = v.trim().replace(/^@+/, '').toLowerCase();
  st.artist = k === 'artist' && /^[a-z0-9_.]{2,20}$/.test(hd) ? hd : null; st.uview = k === 'u' && /^[a-z0-9_.]{2,20}$/.test(hd) ? hd : null; st.bmk = k === 'bookmarks'; /* bh-social-x */ if (k === 'stream' || k === 'social' || k === 'feed') st.tab = 'stream'; /* old links to Social and Feed land on The Stream */
  if (k === 'album' && v) { st.open = v; st.openRouted = true; } else if (st.openRouted) { st.open = null; st.openRouted = false; }
  rLast = location.hash || ''; }
function route() { routeParse(); render(); V.scrollTop = (st.scrolls || {})[rLast] || 0; apBarPaint(); }
function rGo(h) { st.scrolls = st.scrolls || {}; st.scrolls[location.hash || ''] = V.scrollTop; if ((location.hash || '') === h) return route();
  try { history.pushState({ cIn: 1 }, '', location.pathname + location.search + h); } catch (e) { location.hash = h; return; } route(); }
function rBack() { if (history.state && history.state.cIn) return history.back(); rHome(st.artist || st.openRouted ? 'store' : null); } /* opened from a link: the Store is the way out */
function rHome(tab) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } routeParse(); if (tab) { st.tab = tab; st.acct = false; } render(); V.scrollTop = 0; }
function rClear() { if (!location.hash && !st.artist && !st.uview && !st.openRouted) return; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } routeParse(); }
const rOn = () => { if ((location.hash || '') !== rLast) route(); };
addEventListener('popstate', rOn); addEventListener('hashchange', rOn);
V.addEventListener('scroll', () => apBarPaint(), { passive: true });
function apBarPaint() { const b = V.querySelector('.ap-bar, .pf-bar'); if (!b) return; const h = V.querySelector('.ap-hero, .pf-ban'); b.classList.toggle('solid', !h || V.scrollTop > Math.max(40, h.offsetHeight - 90)); }

/* ---------- the Artist profile ---------- */
function artData(h) { const C = st.artC = st.artC || {}, key = auth.currentUser ? auth.currentUser.uid : '', c = C[h];
  if (c && (c.key === key || c.busy)) return c; /* signed in or out: asked again, so Follow knows if you follow them */
  const n = C[h] = { key, busy: true, data: c ? c.data : null, err: null };
  api('/v1/artist/' + encodeURIComponent(h)).then(j => { n.data = j; n.err = null; }).catch(e => { n.err = e; if (e.status === 404) n.data = null; }).then(() => { n.busy = false; if (st.artist === h) render(); });
  return n; }
function mineSoon(then) { if (!auth.currentUser || st.mine || st.mineTried) return; st.mineTried = true; loadMine().catch(() => { }).then(then); } /* your albums: what plays, what is "in your library" */
const apBar = ar => '<div class="ap-bar"><button class="ap-fb" id="apback" aria-label="Back" title="Back">' + I.chevL + '</button><b class="ap-bt">' + (ar ? esc(ar.name) : '') + '</b>' + (ar ? '<button class="ap-fb" id="apshare" aria-label="Share" title="Share">' + I.share + '</button><button class="ap-fb" id="apmore" aria-label="More" title="More">' + I.more + '</button>' : '') + '</div>';
function renderArtist() { const h = st.artist, c = artData(h), ar = c.data; mineSoon(() => { if (st.artist === h) render(); });
  if (!ar) { V.innerHTML = '<div class="ap ap-nodata">' + apBar(null) + (c.err ? '<div class="empty"><p><b>' + (c.err.status === 404 ? 'No Artist profile here' : 'This page didn’t load') + '</b></p><p>' + esc(c.err.status === 404 ? 'Nobody on Compass has the Artist profile @' + h + '.' : c.err.message) + '</p><button class="btn" id="apstore">Go to the Store</button></div>' : '<div class="empty">Loading…</div>') + '</div>';
    $('#apback').onclick = rBack; const s = $('#apstore'); if (s) s.onclick = () => rHome('store'); apBarPaint(); return; }
  const P = ar.page || {}, S = P.sections || {}, acc = hexOk(P.accent) ? P.accent : '', R = ar.releases || [], L = ar.latest || R[0] || null, pos = Math.max(0, Math.min(100, P.heroPos == null ? 30 : +P.heroPos || 0)); const HU = (!(PBW.wide && PBW.wide.matches) && ar.heroPhone) || ar.hero, hpos = HU === ar.hero ? pos : 50; /* phones: the phone picture when there is one */
  const hero = HU ? '<i class="ap-ph" data-dcno="' + esc(absU(HU)) + '" style="' + bgu(HU) + ';background-position:50% ' + hpos + '%"></i>' : L ? '<i class="ap-ph ap-blur" style="' + bgu(L.cover || coverUrl(L.id)) + '"></i><span class="ap-cov" style="' + bgu(L.cover || coverUrl(L.id)) + '" role="img" aria-label="' + esc(L.title) + '"></span>' : '<i class="ap-ph ap-none"></i>';
  const fo = ar.following, fLab = ar.self ? 'Edit' : fo === 'ok' ? 'Following' : fo === 'pending' ? 'Requested' : 'Follow', top = S.top === false ? [] : (ar.top || []), cds = (ar.cds || []).length;
  let x = '<div class="ap' + (HU ? '' : ' ap-noimg') + '"' + (acc ? ' style="--apacc:' + acc + '"' : '') + '>' + apBar(ar) + '<div class="ap-hero">' + hero + '</div>'
    + '<div class="ap-head"><h1 class="ap-name">' + esc(ar.name) + whoB(ar, 26, 'Verified artist') + '</h1>' + (P.tagline ? '<p class="ap-tag">' + esc(P.tagline) + '</p>' : '')
    + '<div class="ap-acts"><span class="ap-k"><button class="rkey" id="apcd" aria-label="CD Player: ' + esc(ar.name) + '’s CDs" title="' + (cds ? 'CD Player: ' + cds + (cds === 1 ? ' CD' : ' CDs') : 'No CDs yet') + '"' + (cds ? '' : ' aria-disabled="true"') + '>' + icn(I.mp, 28) + '</button><small>CD Player</small></span>'
    + '<span class="ap-k"><button class="rkey" id="apshuf" aria-label="Shuffle" title="Shuffle the top songs">' + icn(EI.shuffle, 26) + '</button><small>Shuffle</small></span>'
    + '<span class="ap-k ap-kp"><button class="rplay ap-play" id="applay" aria-label="Play" title="Play">' + icn(I.play, 30) + '</button><small id="applbl">Play</small></span>'
    + '<span class="ap-k"><button class="rkey' + (fo === 'ok' ? ' on' : '') + '" id="apfol" aria-label="' + fLab + '" title="' + fLab + '"' + (ar.self ? '' : ' aria-pressed="' + !!fo + '"') + (ar.profile || ar.self ? '' : ' aria-disabled="true"') + '>' + (ar.self ? AI.pen : fo ? AI.following : AI.follow) + '</button><small>' + fLab + '</small></span></div>'
    + (ar.profile ? '<p class="ap-fc">' + nfmt(ar.followers) + (ar.followers === 1 ? ' follower' : ' followers') + '</p>' : '') + '</div>';
  const lat = S.latest !== false && L ? '<section class="ap-sec ap-lat"><h2 class="ap-h">' + (P.featured && L.id === P.featured ? 'Featured' : 'Latest release') + '</h2><button class="ap-latest" data-aalb="' + esc(L.id) + '"><span class="ap-lc" style="' + bgu(L.cover || coverUrl(L.id)) + '"></span><span class="ap-lt"><small>' + esc(dateLong(L.created).toUpperCase()) + '</small><b>' + esc(L.title) + '</b><span>' + (L.songs || []).length + ((L.songs || []).length === 1 ? ' song' : ' songs') + '</span>' + (ownTok(L.id) ? '<em>' + I.seal + ' In your library</em>' : '<em>' + (L.free ? 'Free' : money(L.price)) + ' in the Store</em>') + '</span>' + I.chevR + '</button></section>' : '';
  const tps = top.length ? '<section class="ap-sec ap-tops"><h2 class="ap-h">Top Songs</h2><div class="ap-top">' + top.map((t, i) => '<div class="ap-row" data-apr="' + i + '"><button class="ap-rb" data-aps="' + i + '" aria-label="' + (ownTok(t.release) ? 'Play ' : 'Open the album of ') + esc(t.title) + '"><span class="ap-rc" style="' + bgu(t.cover || coverUrl(t.release)) + '"><i class="ap-eq"></i></span><span class="ap-rt"><b>' + esc(t.title) + '</b><small>' + esc(t.album) + (t.year ? ' · ' + t.year : '') + '</small></span></button>' + (ownTok(t.release) ? '<button class="rplay ap-pk sm" data-apkr="' + i + '" aria-label="Play ' + esc(t.title) + '" title="Play">' + icn(I.play, 15) + '</button>' : '') + '<button class="ap-more" data-apm="' + i + '" aria-label="More for ' + esc(t.title) + '" title="More">' + I.more + '</button></div>').join('') + '</div></section>' : '';
  x += '<div class="ap-cols"><div class="ap-colm">';
  if (lat || tps) x += '<div class="ap-main' + (lat && tps ? '' : ' one') + '">' + lat + tps + '</div>';
  const albCard = (r, sub) => '<div class="ap-alb"><div class="ap-albw"><button class="ap-ac-b" data-aalb="' + esc(r.id) + '" aria-label="Open ' + esc(r.title) + '"><span class="ap-ac" style="' + bgu(r.cover || coverUrl(r.id)) + '"></span></button>' + apPk(r) + '</div><button class="ap-albt" data-aalb="' + esc(r.id) + '"><b>' + esc(r.title) + (ownTok(r.id) ? ' ' + I.seal : '') + '</b><small>' + esc(sub || ((r.created ? new Date(r.created).getFullYear() + ' · ' : '') + (r.songs || []).length + ((r.songs || []).length === 1 ? ' song' : ' songs'))) + '</small></button></div>';
  const rowSec = (title, list, card) => list.length ? '<section class="ap-sec"><h2 class="ap-h">' + title + '</h2><div class="ap-rows">' + list.map(r => card(r)).join('') + '</div></section>' : '';
  if (S.albums !== false && R.length) { const albs = R.filter(r => (r.songs || []).length >= 7), sing = R.filter(r => (r.songs || []).length < 7); /* no release type on the server yet: seven songs or more is an album */ x += rowSec('Albums', albs, r => albCard(r)) + rowSec('Singles & EPs', sing, r => albCard(r)); }
  if (S.cds !== false && cds) x += rowSec('CDs', (ar.releases || []).filter(r => (ar.cds || []).indexOf(r.id) >= 0), r => '<div class="ap-alb ap-cdc"><button class="ap-ac-b" data-acd="' + esc(r.id) + '" aria-label="Open ' + esc(r.title) + ' in the CD Player"><span class="ap-ac" style="' + bgu(r.cover || coverUrl(r.id)) + '"></span></button><button class="ap-albt" data-acd="' + esc(r.id) + '"><b>' + esc(r.title) + '</b><small>' + icn(I.mp, 14) + ' CD Player</small></button></div>');
  if (S.about !== false && (ar.profile || ar.bio || ar.location || ar.website || ar.instagram || ar.tiktok)) { const web = safeHref(ar.website);
    x += '<section class="ap-sec ap-about"><h2 class="ap-h">About</h2><div class="ap-ab">' + (ar.bio ? '<p class="ap-bio">' + esc(ar.bio) + '</p>' : '') + '<ul>' + (ar.location ? '<li>' + AI.pin + '<span>' + esc(ar.location) + '</span></li>' : '') + (web ? '<li>' + AI.link + '<a href="' + esc(web) + '" target="_blank" rel="noopener noreferrer">' + esc(webShort(web)) + '</a></li>' : '') + socLinksM(ar, 'li')
      + (ar.profile ? '<li>' + AI.people + '<span><b>' + nfmt(ar.followers) + '</b> ' + (ar.followers === 1 ? 'follower' : 'followers') + '</span></li>' : '') + (ar.profile ? '<li>' + icn(I.user, 18) + '<button class="ap-lnk" data-auser="' + esc(ar.handle) + '">@' + esc(ar.handle) + '</button></li>' : '') + '</ul></div></section>'; }
  x += rowSec('Appears on', ar.appears || [], r => albCard(r, 'by ' + (r.artist || '')));
  x += '</div>' + apSocial(ar) + '</div>';
  V.innerHTML = x + '</div>'; apWire(ar); apPaint(); apBarPaint(); }
const apPk = r => ownTok(r.id) ? '<button class="rplay ap-pk" data-apk="' + esc(r.id) + '" aria-label="Play ' + esc(r.title) + '" title="Play">' + icn(I.play, 20) + '</button>' : ''; /* albums you own play from here; the others open their Store page */
function apSocial(ar) { const sc = ar.social; if (!sc || !sc.handle) return ''; const fo = ar.following;
  return '<aside class="ap-soc" aria-label="Social profile"><span class="ap-soc-k">Social profile</span><div class="ap-soc-id"><span class="ap-soc-av" style="' + (sc.avatar ? bgu(sc.avatar) : '') + '">' + (sc.avatar ? '' : esc((sc.name || sc.handle).slice(0, 1).toUpperCase())) + '</span><div><b>' + esc(sc.name || '@' + sc.handle) + whoB(sc, 20) + '</b><small>@' + esc(sc.handle) + '</small></div></div>'
    + '<div class="ap-soc-b">' + (ar.self ? '' : '<button class="btn sm' + (fo ? ' ghost' : '') + '" id="apsfol">' + (fo === 'ok' ? 'Following' : fo === 'pending' ? 'Requested' : 'Follow') + '</button><button class="btn ghost sm" id="apsmsg">' + icn(I.chat || I.user, 16) + ' Message</button>') + '<button class="btn ghost sm" data-auser="' + esc(sc.handle) + '">' + icn(I.user, 16) + ' Social profile</button></div>'
    + '<p class="ap-soc-c"><b>' + nfmt(ar.followers) + '</b> ' + (ar.followers === 1 ? 'follower' : 'followers') + '</p>' + (sc.bio ? '<p class="ap-bio">' + esc(sc.bio) + '</p>' : '') + (socLinksM(sc, 'div') ? '<div class="soc-lks">' + socLinksM(sc, 'div') + '</div>' : '') + '</aside>'; }
async function apMessage(ar) { if (!auth.currentUser) return signIn(); rHome('messages'); setTimeout(() => { wmStart(ar.handle).catch(e => toast(e.message || 'Couldn’t start the chat')); }, 350); }
async function apPlayAlb(ar, id) { const t = ownTok(id); if (!t) return apAlbum(ar, id); if (Q.rel === id && Q.i >= 0) { if (A.paused) A.play().catch(() => { }); else A.pause(); return; } playAlbum(t, 0); }
const apShuffle = ar => apPlay(ar, null, true); /* the top songs you own, in a shuffled order (nothing owned: the album to get, like Play) */
function apWire(ar) { $('#apback').onclick = rBack; $('#apshare').onclick = () => shareLink(location.origin + '/artist/' + encodeURIComponent(ar.handle), ar.name + ' on Compass'); $('#apmore').onclick = () => apMore(ar);
  $('#apcd').onclick = () => apCDs(ar); $('#applay').onclick = () => apPlay(ar); $('#apshuf').onclick = () => apShuffle(ar);
  { const f = $('#apsfol'); if (f) f.onclick = () => apFollow(ar); const m = $('#apsmsg'); if (m) m.onclick = () => apMessage(ar); }
  V.querySelectorAll('[data-apk]').forEach(b => b.onclick = () => apPlayAlb(ar, b.dataset.apk)); V.querySelectorAll('[data-apkr]').forEach(b => b.onclick = () => apSong(ar, +b.dataset.apkr)); V.querySelectorAll('[data-acd]').forEach(b => b.onclick = () => apCDs(ar, b.dataset.acd)); $('#apfol').onclick = () => ar.self ? apEdit() : apFollow(ar);
  V.querySelectorAll('[data-aalb]').forEach(b => b.onclick = () => apAlbum(ar, b.dataset.aalb));
  V.querySelectorAll('[data-aps]').forEach(b => b.onclick = () => apSong(ar, +b.dataset.aps));
  V.querySelectorAll('[data-apm]').forEach(b => b.onclick = () => apSongMore(ar, +b.dataset.apm)); }
function apAlbum(ar, id) { st.albFrom = ar.name; rGo('#/album/' + encodeURIComponent(id)); }
function apMore(ar) { const url = location.origin + '/artist/' + encodeURIComponent(ar.handle);
  sheet(ar.name, [{ label: 'Share Artist profile', icon: I.share, run: () => shareLink(url, ar.name + ' on Compass') }, { label: 'Copy link', icon: AI.link, run: () => navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => toast(url)) },
    ...((ar.cds || []).length ? [{ label: 'CD Player', icon: icn(I.mp, 20), run: () => apCDs(ar) }] : []), ...(ar.profile ? [{ label: 'Profile @' + ar.handle, icon: I.user, run: () => rGo('#/u/' + encodeURIComponent(ar.handle)) }] : []),
    ...(ar.self ? [{ label: 'Edit Artist profile', icon: AI.pen, run: apEdit }] : [])]); }
function apEdit() { rClear(); st.acct = true; st.pset = false; st.aed = true; st.aedS = null; st.aedFrom = st.artist || (st.prof && st.prof.username) || null; render(); V.scrollTop = 0; } /* Edit on the Artist profile: its settings, back to the profile */
async function apFollow(ar) { if (!auth.currentUser) return signIn();
  if (!ar.profile) return toast(ar.name + ' hasn’t set up a Compass profile yet, so there is nobody to follow.');
  const go = async del => { const b = $('#apfol'); if (b) b.disabled = true;
    try { if (del) { const was = ar.following; await apiM('DELETE', '/v1/follow/' + encodeURIComponent(ar.handle)); ar.following = null; if (was === 'ok') ar.followers = Math.max(0, (ar.followers || 0) - 1); }
      else { const j = await apiM('POST', '/v1/follow/' + encodeURIComponent(ar.handle)); ar.following = j.following || 'ok'; if (ar.following === 'ok') ar.followers = (ar.followers || 0) + 1; toast(ar.following === 'pending' ? 'Follow request sent' : 'Following ' + ar.name); } }
    catch (e) { toast(e.message); } if (st.pubC) delete st.pubC[ar.handle]; if (st.artist === ar.handle) { const y = V.scrollTop; render(); V.scrollTop = y; } };
  if (ar.following === 'ok') return sheet('Unfollow ' + ar.name + '?', [{ label: 'Unfollow', danger: true, icon: AI.following, run: () => go(true) }]);
  return go(!!ar.following); }
/* Play: the top songs from albums you own (opened); without any, the album in the Store */
const apOwnedTop = ar => (ar.top || []).filter(t => ownTok(t.release));
async function apPlay(ar, at, shuf) { const T = apOwnedTop(ar), rel = 'a:' + ar.handle;
  if (!T.length) { const r = (ar.top && ar.top[0] && ar.top[0].release) || (ar.latest && ar.latest.id) || ((ar.releases || [])[0] || {}).id; if (!r) return toast(ar.name + ' has no songs yet'); toast(auth.currentUser ? 'Get the album to play it' : 'Sign in and get the album to play it'); return apAlbum(ar, r); }
  if (!shuf && at == null && Q.rel === rel && Q.i >= 0 && Q.list[Q.i]) { if (A.paused) A.play().catch(() => { }); else A.pause(); return; }
  if (at != null && Q.rel === rel && Q.list.length === T.length && Q.list[at] && Q.list[at].file === T[at].song) return playAt(at);
  try { const urls = {}; await Promise.all([...new Set(T.map(t => t.release))].map(id => api('/v1/stream', { release: id }).then(j => { urls[id] = j.urls || {}; })));
    const list = T.map(t => { const tk = ownTok(t.release), files = tk.files.filter(n => !isImg(n)), cv = t.cover || coverUrl(t.release); return { n: t.title, url: urls[t.release][t.song], file: t.song, rel: t.release, id: 'r:' + t.release + ':' + Math.max(0, files.indexOf(t.song)), art: bgu(cv), cover: location.origin + cv }; });
    if (!list.some(x => x.url)) return toast('These songs can’t play right now');
    if (shuf) list.sort(() => Math.random() - .5); Q = { rel, t: { title: 'Top Songs', artist: ar.name, art: list[0].art, cover: list[0].cover }, list, i: -1 }; playAt(shuf ? 0 : Math.max(0, at || 0)); }
  catch (e) { toast(e.message); } }
function apSong(ar, i) { const t = (ar.top || [])[i]; if (!t) return; if (!ownTok(t.release)) return apAlbum(ar, t.release); apPlay(ar, apOwnedTop(ar).indexOf(t)); }
function apSongMore(ar, i) { const t = (ar.top || [])[i]; if (!t) return; const own = !!ownTok(t.release);
  sheet(t.title, [own ? { label: 'Play', icon: I.play, run: () => apSong(ar, i) } : { label: 'Get the album', icon: I.store, run: () => apAlbum(ar, t.release) }, { label: 'Go to the album', icon: I.lib, run: () => apAlbum(ar, t.release) },
    ...((ar.cds || []).includes(t.release) ? [{ label: 'Open the CD', icon: icn(I.mp, 20), run: () => apCDs(ar, t.release) }] : []), { label: 'Share Artist profile', icon: I.share, run: () => shareLink(location.origin + '/artist/' + encodeURIComponent(ar.handle), ar.name + ' on Compass') }]); }
function apPaint() { const b = $('#applay'); if (!b || !st.artist) return; const rel = 'a:' + st.artist, cur = Q.i >= 0 ? Q.list[Q.i] : null, on = !!cur && Q.rel === rel && !A.paused;
  ppPaint(); const l = $('#applbl'); if (l) l.textContent = on ? 'Pause' : 'Play';
  const c = st.artC && st.artC[st.artist], ar = c && c.data; if (!ar) return;
  V.querySelectorAll('.ap-row').forEach(r => { const t = (ar.top || [])[+r.dataset.apr], hit = !!cur && !!t && cur.file === t.song && (Q.rel === rel ? cur.rel === t.release : Q.rel === t.release); r.classList.toggle('on', hit); r.classList.toggle('paused', hit && A.paused); }); }

/* ---------- the artist's CD Player: only their CDs, over their own background ---------- */
var cdA = null;
function cdBgOf(ar) { const g = (ar.page && ar.page.cdbg) || {}, c1 = hexOk(g.color) ? g.color : '#0f131a', c2 = hexOk(g.color2) ? g.color2 : '#06080c';
  if (g.kind === 'image' && ar.cdbgImage) return { css: "linear-gradient(180deg, rgba(0,0,0,.2), rgba(0,0,0,.48)), url('" + ar.cdbgImage + "') center / cover no-repeat " + c1, dark: true, img: ar.cdbgImage };
  if (g.kind === 'color') return { css: c1, dark: hexLum(c1) < .2 };
  return { css: 'linear-gradient(160deg, ' + c1 + ', ' + c2 + ')', dark: (hexLum(c1) + hexLum(c2)) / 2 < .2 }; }
function artDisc(r, ar) { const id = r.id, base = '/v1/store/' + encodeURIComponent(id), k = r.cdkit;
  return { key: 'ad:' + id, rel: id, title: r.title, artist: r.artist || ar.name, art: bgu(r.cover || coverUrl(id)), songs: (r.songs || []).map(song), back: base + '/cd/tray', kit: k && k.keys ? { keys: k.keys, base: base + '/cd/' } : null, model: k && k.model ? base + '/cd/model' : null,
    play: i => { const t = (st.mine || []).find(x => x.release === id); if (t) return playAlbum(t, i); cdArtOff(true); toast('Get ' + r.title + ' to play it'); apAlbum(ar, id); } }; }
function apCDs(ar, id) { const ids = ar.cds || [], L = (ar.releases || []).filter(r => ids.includes(r.id)).map(r => artDisc(r, ar));
  if (!L.length) return toast(ar.name + ' has no CDs yet');
  cdA = { handle: ar.handle, name: ar.name, list: L, bg: cdBgOf(ar) }; const one = id && L.find(d => d.rel === id);
  if (one || L.length === 1) openCD(one || L[0]); else openDiscs(); }
function cdBgPaint(c) { if (!c) return; if (!cdA) { if (c.classList.contains('artbg')) { c.style.background = ''; c.classList.remove('artbg', 'bgdk', 'bglt'); delete c.dataset.dcno; } return; }
  if (cdA.bg.img) c.dataset.dcno = absU(cdA.bg.img); else delete c.dataset.dcno; c.style.background = cdA.bg.css; c.classList.add('artbg'); c.classList.toggle('bgdk', cdA.bg.dark); c.classList.toggle('bglt', !cdA.bg.dark); }
function cdArtOff(close) { cdA = null; const c = $('#cd'); if (!c) return; cdBgPaint(c); if (close && !c.hidden) { c.hidden = true; c.innerHTML = ''; c.classList.remove('grid-on'); c.onclick = null; cdD = null; renderNav(); } }

/* ---------- bh-presence: activity status. Optional, on by default; one switch (You > Settings, and your profile) hides all of it. ----------
   A project's name and its songs are sent only for a project that says "Show this project in my activity" (c.actShow, off by default);
   digital albums can show. A hidden name or song is never put in the request. Reports go out when something changes (at most every 4 s)
   and about every 60 s; the server counts 2 minutes without one as gone. */
var PRES_LAB = { library: 'In the Library', cdplayer: 'At the CD Player', launcher: 'In the Launcher', social: 'Browsing Social', store: 'Browsing the Store', creator: 'In the Creator', editing: 'Editing songs', drawer: 'In the Content Drawer' };
function presAgo(at) { const s = Math.max(0, (Date.now() - at) / 1000); return s < 60 ? 'Active just now' : s < 3600 ? 'Active ' + Math.floor(s / 60) + 'm ago' : s < 86400 ? 'Active ' + Math.floor(s / 3600) + 'h ago' : 'Active ' + Math.floor(s / 86400) + 'd ago'; }
function presHTML(a) { if (!a) return '';
  const r = ['<span class="pres-st' + (a.online ? ' on' : '') + '">' + (a.online ? '<i class="pres-dot"></i>Online' : esc(presAgo(a.at))) + '</span>'];
  if (a.online) { if (PRES_LAB[a.kind]) r.push('<span>' + PRES_LAB[a.kind] + '</span>'); if (a.project) r.push('<span>Working on ' + esc(a.project) + '</span>');
    if (a.song) r.push('<span>Listening to ' + esc(a.song) + (a.artist ? ' · ' + esc(a.artist) : '') + '</span>'); else if (a.playing) r.push('<span>Listening</span>'); }
  return '<p class="pf-act" data-pres="' + (a.online ? 'on' : 'off') + '">' + r.join('') + '</p>'; }
function presOwn(a) { const P = st.pres || {}, hid = P.hidden || P.admin;
  return (hid ? '<p class="pf-act faint">Your activity is hidden.</p>' : presHTML(a)) + '<div class="acc-box pf-pres"><div class="cs-row"><div><b>Show my activity</b><p>' + (P.admin ? 'Hidden by an administrator.' : 'Others see when you are online, what you are doing and what you play. Off hides all of it.') + '</p></div><button class="cs-sw" id="pressw" role="switch" aria-checked="' + (!hid) + '" aria-label="Show my activity"' + (P.admin ? ' disabled' : '') + '></button></div></div>'; }
function presPayload() {
  const cd = $('#cd'), kind = st.proj ? 'editing' : st.uview ? 'social' : st.acct ? 'online' : cd && !cd.hidden ? 'cdplayer' : st.tab === 'store' ? 'store' : st.tab === 'search' ? 'social' : st.tab === 'messages' ? 'online' : 'library';
  const body = { kind: kind, dev: 'web' }, pc = st.proj ? colOf(st.proj) : null; if (pc && !pc.mine && pc.actShow && pc.name) body.project = String(pc.name).slice(0, 60);
  const it = Q.i >= 0 ? Q.list[Q.i] : null;
  if (it && !A.paused && !hubRemote()) { body.playing = true; const rel = String(Q.rel || ''); let ok = rel.indexOf(':') < 0 || rel.slice(0, 2) === 'a:';
    if (!ok && (rel.slice(0, 2) === 'p:' || rel.slice(0, 3) === 'pd:')) { const c = colOf(rel.split(':')[1]); ok = !!c && (!!c.mine || !!c.actShow); }
    if (ok && it.n) { body.song = String(it.n).slice(0, 80); const ar = Q.t && Q.t.artist || it.artist; if (ar) body.artist = String(ar).slice(0, 60); } }
  return body; }
async function presLoad() { const P = st.pres = st.pres || {}; if (P.loading) return; P.loading = true; let r = null; try { r = await apiM('GET', '/v1/me/presence'); } catch (e) { } P.loading = false;
  if (r) { P.loaded = true; P.hidden = !!r.hidden; P.admin = !!r.adminHidden; presRepaint(); } else P.retry = Date.now() + 60000; }
function presRepaint() { if (st.acct) render(); }
function presTick(force) { const P = st.pres = st.pres || {}, u = auth.currentUser;
  if (!u) { if (P.loaded || P.last) st.pres = {}; return; }
  if (P.uid && P.uid !== u.uid) { st.pres = { uid: u.uid }; return; } P.uid = u.uid;
  if (!P.loaded) { if (!P.loading && (!P.retry || Date.now() > P.retry)) presLoad(); return; }
  if (P.hidden || P.admin) return;
  const body = presPayload(), s = JSON.stringify(body), now = Date.now(), same = s === P.last;
  if (!force && (same ? now - (P.at || 0) < 55000 : now - (P.at || 0) < 4000)) return;
  P.last = s; P.at = now;
  api('/v1/me/presence', body).then(r => { if (r && r.stored === false) { P.hidden = !!r.hidden; P.admin = !!r.adminHidden; presRepaint(); } }).catch(() => { }); }
async function presToggle() { const P = st.pres = st.pres || {}; if (P.admin) return; const hide = !P.hidden;
  try { await apiM('PUT', '/v1/me/presence', { hidden: hide }); } catch (e) { return toast(e.message || 'Couldn’t change this. Try again.'); }
  P.hidden = hide; P.loaded = true; P.last = ''; toast(hide ? 'Your activity is hidden' : 'Your activity is shown'); presRepaint(); if (!hide) presTick(true); }
setInterval(() => { try { presTick(); } catch (e) { } }, 5000);
addEventListener('pagehide', () => { const P = st.pres; if (P && P.last && !P.hidden && !P.admin && auth.currentUser) { try { api('/v1/me/presence', { bye: true, dev: 'web' }); } catch (e) { } } });

/* ---------- profiles: yours (You) and other people's (#/u/<handle>), one layout ---------- */
function pubData(h) { const C = st.pubC = st.pubC || {}, key = auth.currentUser ? auth.currentUser.uid : '', c = C[h];
  if (c && (c.key === key || c.busy)) return c;
  const n = C[h] = { key, busy: true, data: c ? c.data : null, err: null };
  api('/v1/u/' + encodeURIComponent(h)).then(j => { n.data = j.profile || null; n.err = null; }).catch(e => { n.err = e; }).then(() => { n.busy = false; if (pfShowing(h)) render(); });
  return n; }
const pfShowing = h => st.uview === h || (st.acct && !st.uview && !st.artist && !st.openRouted && !st.pset && !st.aed && !!st.prof && st.prof.username === h);
function postsData(h, tab) { tab = tab || 'posts'; const C = st.postC = st.postC || {}, key = h + '|' + tab; if (C[key]) return C[key]; const c = C[key] = { busy: true, posts: [], next: null, err: null, tab }; postsMore(h, c, true); return c; }
async function postsMore(h, c, first) { c.busy = true;
  try { const j = await api('/v1/u/' + encodeURIComponent(h) + '/posts?tab=' + (c.tab || 'posts') + (!first && c.next ? '&cursor=' + encodeURIComponent(c.next) : '')); c.posts = c.posts.concat(Array.isArray(j.posts) ? j.posts : []); c.next = j.next || null; c.err = null; if (first) c.pinned = j.pinned || null; }
  catch (e) { if (e.status === 404) { c.next = null; c.err = null; } else c.err = e; } /* 404: no posts yet (or the server doesn't have posts yet) */
  c.busy = false; if (pfShowing(h) && st.ptab === (c.tab || 'posts')) pfTabPaint(); }
function renderAccount() { const u = auth.currentUser;
  if (!u) { V.innerHTML = header('You') + '<div class="signin" style="padding-top:8vh"><h1>Your profile</h1><p>Sign in to see your profile, your albums and your projects.</p><button class="btn" id="si">Sign in with Google</button></div>'; $('#si').onclick = signIn; return; }
  if (!st.prof) { V.innerHTML = header('You') + '<div class="empty">Loading…</div>'; loadProfile().then(render); return; }
  if (st.pset) return renderPSet();
  if (st.aed) return renderArtEd();
  const P = st.prof, h = P.username || '', pub = h ? pubData(h) : null, d = (pub && pub.data) || {};
  mineSoon(() => { if (pfShowing(h)) pfTabPaint(); });
  pfRender({ me: true, handle: h, name: P.name || u.displayName || '', avatar: P.avatar || u.photoURL || '', banner: P.banner || d.banner || '', verified: P.verified, founder: P.founder, bio: P.bio, location: P.location, website: P.website, instagram: P.instagram || '', tiktok: P.tiktok || '', joined: P.joined || d.joined,
    counts: d.counts || P.counts || {}, releases: d.releases || [], artist_on: P.artist_on, artist: P.artist, activity: d.activity }); }
function renderUser() { const h = st.uview, P = st.prof;
  if (P && P.username && P.username === h && auth.currentUser) { rClear(); st.acct = true; st.pset = false; st.aed = false; return renderAccount(); } /* your own handle: You */
  const c = pubData(h), o = c.data; mineSoon(() => { if (st.uview === h) render(); }); /* your albums: the theme that comes with them */
  if (!o) { V.innerHTML = '<div class="pf ap-nodata"><div class="pf-bar solid"><button class="ap-fb" id="pfback" aria-label="Back">' + I.chevL + '</button><b class="ap-bt">@' + esc(h) + '</b></div>' + (c.err ? '<div class="empty"><p><b>' + (c.err.status === 404 ? 'This profile doesn’t exist' : 'This profile didn’t load') + '</b></p><p>' + esc(c.err.status === 404 ? 'Nobody has the username @' + h + '.' : c.err.message) + '</p></div>' : '<div class="empty">Loading…</div>') + '</div>'; $('#pfback').onclick = rBack; return; }
  pfRender({ me: false, handle: o.handle, name: o.name, avatar: o.avatar, banner: o.banner, verified: o.verified, founder: o.founder, bio: o.bio, location: o.location, website: o.website, instagram: o.instagram || '', tiktok: o.tiktok || '', joined: o.joined, counts: o.counts || {}, releases: o.releases || [], artist_on: o.artist_on, artist: o.artist,
    activity: o.activity, collection: o.collection || [], collectionHidden: !!o.collectionHidden, limited: !!o.limited, priv: !!o.private, following: o.following || null, followsYou: !!o.followsYou, friend: !!o.friend, blocked: !!o.blocked, self: !!o.me }); }
function pfRender(o) { const tabs = [['posts', 'Posts'], ['replies', 'Replies'], ['media', 'Media']].concat(o.artist_on ? [['songs', 'Songs']] : []).concat(o.me ? [['likes', 'Likes']] : []).concat([['followers', 'Followers'], ['following', 'Following'], ['friends', 'Friends'], ['collection', 'Collection']]).concat((o.releases || []).length ? [['releases', 'Releases']] : []);
  if (!tabs.some(t => t[0] === st.ptab)) st.ptab = 'posts';
  const c = o.counts || {}, web = safeHref(o.website), jd = o.joined ? new Date(msOf(o.joined)) : null, joined = jd && !isNaN(jd) ? jd.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '', fo = o.following;
  const folBtn = o.me || o.self ? '' : '<button class="btn pf-fol' + (fo ? ' on' : '') + '" id="pffol" aria-pressed="' + !!fo + '">' + (fo === 'ok' ? 'Following' : fo === 'pending' ? 'Requested' : o.followsYou ? 'Follow back' : 'Follow') + '</button>';
  let x = '<div class="pf' + (o.me ? ' me' : '') + '"><div class="pf-bar">' + (o.me ? '' : '<button class="ap-fb" id="pfback" aria-label="Back" title="Back">' + I.chevL + '</button>') + '<b class="ap-bt">' + esc(o.name || '@' + o.handle) + '</b>'
    + (o.me ? '<button class="ap-fb" id="pfbmk" aria-label="Saved" title="Saved">' + MI.bm + '</button><button class="ap-fb" data-go="search" aria-label="Search" title="Search">' + I.search + '</button><button class="ap-fb" id="pfset" aria-label="Settings" title="Settings">' + I.gear + '</button>' : '<button class="ap-fb" id="pfshare" aria-label="Share" title="Share">' + I.share + '</button><button class="ap-fb" id="pfmore" aria-label="More" title="More">' + I.more + '</button>') + '</div>'
    + '<div class="pf-ban"' + (o.banner ? ' style="' + bgu(o.banner) + '"' : '') + '>' + (o.me ? '<button class="pf-banpick" id="banpick" aria-label="Change your header picture" title="Change your header picture">' + AI.cam + '</button>' : '') + '</div>'
    + '<div class="pf-row">' + (o.me ? '<button class="av-pick pf-av" id="avpick" title="Change your picture" aria-label="Change your picture">' + avHTML(o.avatar, o.name || o.handle) + (o.activity && o.activity.online ? PDOT : '') + '<span class="av-cam" aria-hidden="true">' + icn(AI.cam, 16) + '</span></button>' : '<span class="pf-av">' + avHTML(o.avatar, o.name || o.handle) + (o.activity && o.activity.online ? PDOT : '') + '</span>') + '<span class="grow"></span>' + (o.me ? '<button class="btn ghost pf-edit" id="pfedit">Edit profile</button>' : folBtn) + '</div>'
    + '<h1 class="pf-name">' + esc(o.name || (o.handle ? '@' + o.handle : 'You')) + whoB(o, 23) + '</h1>' + stmCbFor(o.handle)
    + '<p class="pf-h">' + (o.handle ? (o.activity && o.activity.online && mActText(o.activity) ? '<span class="po-ac" title="@' + esc(o.handle) + '">' + esc(mActText(o.activity)) + '</span>' : '@' + esc(o.handle)) : o.me ? '<button class="ap-lnk" id="pfpick">Pick a username</button>' : '') + (o.friend ? '<span class="pf-fy fr">Friends</span>' : o.followsYou ? '<span class="pf-fy">Follows you</span>' : '') + (o.priv ? '<span class="pf-fy">Private</span>' : '') + '</p>'
    + (o.bio ? '<p class="pf-bio">' + esc(o.bio) + '</p>' : '')
    + '<p class="pf-meta">' + (o.location ? '<span>' + AI.pin + esc(o.location) + '</span>' : '') + (web ? '<span>' + AI.link + '<a href="' + esc(web) + '" target="_blank" rel="noopener noreferrer">' + esc(webShort(web)) + '</a></span>' : '') + socLinksM(o, 'span') + (joined ? '<span>' + AI.cal + 'Joined ' + esc(joined) + '</span>' : '') + '</p>'
    + (o.me ? presOwn(o.activity) : presHTML(o.activity))
    + '<p class="pf-cnt"><button data-ptab="following"><b>' + nfmt(c.following) + '</b> Following</button><button data-ptab="followers"><b>' + nfmt(c.followers) + '</b> ' + (c.followers === 1 ? 'Follower' : 'Followers') + '</button>' + (c.friends != null ? '<button data-ptab="friends"><b>' + nfmt(c.friends) + '</b> ' + (c.friends === 1 ? 'Friend' : 'Friends') + '</button>' : '') + '</p>'
    + (o.artist_on && o.handle ? '<button class="pf-art" data-artist="' + esc(o.handle) + '"><span class="pf-artic">' + icn(I.mp, 26) + '</span><span><small>Artist profile</small><b>' + esc(o.artist || o.name || o.handle) + '</b></span>' + I.chevR + '</button>' : '')
    + (o.me ? pfArtBox(o) : '')
    + (o.limited ? '<div class="pf-empty"><b>' + (o.blocked ? 'You blocked @' + esc(o.handle) : 'This profile is private') + '</b><p>' + (o.blocked ? '' : 'Follow @' + esc(o.handle) + ' to see their posts and albums.') + '</p></div></div>'
      : '<div class="pf-tabs" role="tablist">' + tabs.map(([k, l]) => '<button role="tab" data-ptab="' + k + '" aria-selected="' + (st.ptab === k) + '">' + l + '</button>').join('') + '</div><div class="pf-tab" id="pftab" role="tabpanel"></div></div>');
  V.innerHTML = x; st.pfo = o; pfWire(o); pfTabPaint(); apBarPaint(); }
function pfArtBox(o) { const on = !!o.artist_on;
  return '<div class="acc-box pf-ap"><div class="cs-row"><div><b>Artist profile</b><p>' + (on ? 'On · ' + esc(o.artist || '') + '. Your Artist profile shows your music, your CDs, top songs and albums.' : 'Off. Switch it on to get an Artist profile: a big picture, Play, your CDs, top songs, albums and About.') + '</p></div><button class="cs-sw" id="apsw" role="switch" aria-checked="' + on + '" aria-label="Artist profile"></button></div>'
    + '<div class="pf-apb"><button class="btn ghost sm" id="apedit">' + icn(AI.pen, 17) + ' Edit Artist profile</button>' + (on && o.handle ? '<button class="btn ghost sm" data-artist="' + esc(o.handle) + '">View Artist profile</button>' : '') + '</div></div>'; }
const pfEmpty = (t, p) => '<div class="pf-empty"><b>' + esc(t) + '</b>' + (p ? '<p>' + esc(p) + '</p>' : '') + '</div>';
function pplData(h, k, more) { const C = st.pplC = st.pplC || {}, key = h + ':' + k; let c = C[key]; if (c && !more) return c; if (!c) c = C[key] = { busy: true, users: [], next: null, err: null };
  c.busy = true; api('/v1/u/' + encodeURIComponent(h) + '/' + k + '?limit=50' + (more && c.next ? '&cursor=' + encodeURIComponent(c.next) : '')).then(j => { c.users = c.users.concat(j.users || []); c.next = j.next || null; c.err = null; }).catch(e => { c.err = e; })
    .then(() => { c.busy = false; if (st.pfo && st.pfo.handle === h && st.ptab === k) pfTabPaint(); }); return c; }
document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.classList.contains('pf-img')) { const a = i.parentElement; i.remove(); if (a) a.classList.add('ph'); } }, true);
function pfTabPaint() { const el = $('#pftab'), o = st.pfo; if (!el || !o) return; const k = st.ptab;
  V.querySelectorAll('[data-ptab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.ptab === k)));
  if (k === 'followers' || k === 'following' || k === 'friends') { if (!o.handle) { el.innerHTML = pfEmpty('Nobody yet', 'Pick a username first.'); return; } const c = pplData(o.handle, k);
    el.innerHTML = c.busy && !c.users.length ? '<div class="empty">Loading…</div>' : c.err && !c.users.length ? pfEmpty(c.err.status === 403 ? 'This profile is private' : 'This list didn’t load', c.err.status === 403 ? 'Follow @' + o.handle + ' to see it.' : c.err.message)
      : !c.users.length ? pfEmpty(k === 'friends' ? 'No friends yet' : k === 'followers' ? 'No followers yet' : 'Not following anyone yet', k === 'friends' ? 'Friends are people who follow each other.' : '')
      : '<div class="ppls">' + c.users.map(pplRow).join('') + '</div>' + (c.next ? '<button class="btn ghost pf-moreb" id="pfmoreu"' + (c.busy ? ' disabled' : '') + '>Show more</button>' : '');
    pplWire(el, c.users, pfTabPaint); const mb = $('#pfmoreu'); if (mb) mb.onclick = () => { mb.disabled = true; pplData(o.handle, k, true); }; return; }
  if (['posts', 'replies', 'media', 'songs', 'likes'].indexOf(k) >= 0) { if (!o.handle) { el.innerHTML = pfEmpty('No posts yet', 'Pick a username, and your posts show here.'); return; }
    const c = postsData(o.handle, k), E = { posts: ['No posts yet', o.me ? 'When you post, it shows here.' : '@' + o.handle + ' hasn’t posted yet.'], replies: ['No replies yet', ''], media: ['No photos yet', ''], songs: ['No songs yet', ''], likes: ['No likes yet', 'Only you can see your likes.'] }[k];
    const pin = k === 'posts' && c.pinned ? c.pinned : null, L = pin ? c.posts.filter(p => p.id !== pin.id || p.repost) : c.posts;
    el.innerHTML = c.busy && !c.posts.length ? '<div class="empty">Loading…</div>' : c.posts.length || pin ? (k === 'likes' ? '<p class="mp-note">Only you can see your likes.</p>' : '') + (pin ? postHTML((pin.pinned = true, pin), o) : '') + L.map(p => postHTML(p, o)).join('') + (c.next ? '<button class="btn ghost pf-moreb" id="pfmorep"' + (c.busy ? ' disabled' : '') + '>Show more</button>' : '')
      : c.err ? pfEmpty('Posts didn’t load', c.err.message) : pfEmpty(E[0], E[1]);
    const mb = $('#pfmorep'); if (mb) mb.onclick = () => { mb.disabled = true; postsMore(o.handle, c); }; return; }
  let L;
  if (k === 'collection') { if (!o.me && o.collectionHidden) { el.innerHTML = pfEmpty('This collection is hidden', nfmt((o.counts || {}).collection) + ((o.counts || {}).collection === 1 ? ' album' : ' albums')); return; }
    if (o.me && !st.mine) { el.innerHTML = '<div class="empty">Loading…</div>'; return; }
    const cm = {}; (o.collection || []).forEach(x => { cm[x.release] = x; }); /* the profile's own list carries each cover (an unlisted release's cover is a signed link) */
    L = o.me ? st.mine.map(t => ({ id: t.release, title: t.title, artist: t.artist, sealed: sealedT(t), cover: (cm[t.release] || {}).cover || coverUrl(t.id || t.release), verified: true })) : (o.collection || []).map(t => ({ id: t.release, title: t.title, artist: t.artist, cover: t.cover, verified: t.verified !== false }));
    el.innerHTML = L.length ? '<div class="pf-grid">' + L.map(t => { const cv = t.cover ? t.cover + (t.cover.indexOf('?') < 0 ? '?s=t' : '&s=t') : ''; return '<button class="pf-cell pf-c3' + (t.sealed ? ' sealed' : '') + '" data-palb="' + esc(t.id) + '" aria-label="' + esc(t.title + ' · ' + t.artist + (t.verified ? ', verified album' : '')) + '" title="' + esc(t.title + ' · ' + t.artist) + '"><span class="jc"><span class="jc-art' + (cv ? '' : ' ph') + '">' + (cv ? '<img class="pf-img" src="' + esc(cv) + '" alt="" loading="lazy">' : '') + '</span><i class="jc-hinge"></i><i class="jc-gloss"></i></span>' + (t.sealed ? '<i class="pf-seal">Sealed</i>' : '') + (t.verified ? '<span class="pf-vs" role="img" aria-label="Verified digital album" title="Verified digital album">' + icn(WSEAL, 20) + '</span>' : '') + '</button>'; }).join('') + '</div>'
      : pfEmpty('No albums yet', o.me ? 'Digital albums you get in the Store show here.' : 'Digital albums @' + o.handle + ' owns show here.'); }
  else { L = o.releases || []; el.innerHTML = '<div class="ap-albs">' + L.map(r => '<button class="ap-alb" data-palb="' + esc(r.id) + '"><span class="ap-ac" style="' + bgu(r.cover || coverUrl(r.id)) + '"></span><b>' + esc(r.title) + '</b><small>' + (r.created ? new Date(r.created).getFullYear() + ' · ' : '') + (r.free ? 'Free' : money(r.price)) + '</small></button>').join('') + '</div>'; }
  el.querySelectorAll('[data-palb]').forEach(b => b.onclick = () => { st.albFrom = o.me ? 'Profile' : (o.name || '@' + o.handle); rGo('#/album/' + encodeURIComponent(b.dataset.palb)); }); }
/* the green activity dot sits on the avatar's bottom-right edge; line 2 of a name shows what the person is doing in place of the @handle (the handle is its title) */
const PDOT = '<i class="pres-dot av" title="Online" role="img" aria-label="Online"></i>';
const mActText = a => !a ? '' : a.song ? 'Listening to ' + a.song + (a.artist ? ' · ' + a.artist : '') : a.project ? 'Working on ' + a.project : PRES_LAB[a.kind] || '';
const mHandleLine = (who, hd) => { const t = who && who.online ? mActText(who.activity) : ''; return t ? '<span class="po-ac" title="@' + esc(hd) + '">' + esc(t) + '</span>' : '@' + esc(hd); };
function postHTML(p, o) { const txt = String(p.text != null ? p.text : p.body != null ? p.body : p.content || ''), at = p.at || p.created || p.time || p.ts, who = p.author || p.user || {};
  const imgs = [].concat(p.images || p.media || p.pics || p.image || []).map(m => typeof m === 'string' ? m : m && (m.url || m.src)).filter(u => typeof u === 'string' && /^(\\/v1\\/|https:\\/\\/)[^\\s"'<>]+$/.test(u)).slice(0, 4);
  const nm = who.name || o.name || who.handle || o.handle, hd = who.handle || o.handle, x = !!(p.id && p.author); if (x) MPX[p.id] = { p, o };
  const ctx = p.repost && p.repost.by ? '<p class="mp-ctx">' + icn(MI.rp, 14) + ' ' + esc(p.repost.me ? 'You' : (p.repost.by.name || '@' + p.repost.by.handle)) + ' shouted</p>' : p.pinned ? '<p class="mp-ctx">' + icn(MI.pin, 14) + ' Pinned</p>' : '';
  return '<article class="pf-post' + (p.song ? ' sng' : '') + '"' + (x ? ' data-mp="' + esc(p.id) + '"' : '') + '>' + ctx + '<span class="pf-pav">' + avHTML(who.avatar || o.avatar, nm) + (who.online ? PDOT : '') + '</span><div class="pf-pb"><p class="pf-phd"><b>' + esc(nm) + '</b>' + whoB(who.handle ? who : o, 15) + stmCbHTML(who.community, true) + '<small>' + mHandleLine(who, hd) + (at ? ' · ' + esc(ago(at)) : '') + (p.edited ? ' · Edited' : '') + '</small></p>' + (txt ? '<p class="pf-pt">' + (x ? mText(txt) : esc(txt)) + '</p>' : '')
    + (imgs.length ? '<div class="pf-pimgs n' + imgs.length + '">' + imgs.map(u => '<img src="' + esc(u) + '" alt="" loading="lazy">').join('') + '</div>' : '') + (p.song ? msbHTML(p, o && o.wave) : '')
    + (p.quote ? mQuote(p.quote) : '') + (p.preview && !imgs.length && !p.quote ? mCard(p.preview) : '') + (x ? mActs(p) : '') + '</div></article>'; }
/* bh-social-x: what a post can carry now, and its buttons (reply and like counts, repost, views, bookmark) */
const MPX = {};
const MI = { rp: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21v-3.6A7.6 7.6 0 0 1 2.8 12C2.8 7.4 6 4 10 4c3 0 5.3 1.6 6 4l1.2 3.2h-1.9v2.2h1.3V17h-3.6v4M20 7.5a6.5 6.5 0 0 1 0 8M17.5 10a3 3 0 0 1 0 2"/></svg>',
  bm: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"/></svg>',
  vw: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z"/></svg>',
  re: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 12a8.6 8.6 0 0 1-12.5 7.6L3 21l1.4-5.1A8.6 8.6 0 1 1 21 12z"/></svg>',
  lk: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20.5s-8-4.9-8-11A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9c0 6.1-8 11-8 11z"/></svg>',
  pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M15 3l6 6-3.5 1.5-4 4 .5 4.5-2 2-4-4-5 5 5-5-4-4 2-2 4.5.5 4-4z"/></svg>' };
const mN = n => (n = +n || 0) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\\.0$/, '') + 'K' : n ? String(n) : '';
/* text: @mentions open the profile, #hashtags search for posts with them, https links open */
const mText = t => esc(t).replace(/\\bhttps:\\/\\/[^\\s<]+[^\\s<.,;:!?)'"]/g, u => '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + (u.length > 48 ? u.slice(0, 46) + '…' : u) + '</a>')
  .replace(/(^|[\\s(])@([a-z0-9_.]{2,20})/gi, (m, a, h) => a + '<button class="mp-at" data-mention="' + h.toLowerCase().replace(/\\.+$/, '') + '">@' + h + '</button>');
const mLeft = t => { const s = (t - Date.now()) / 1000; return s <= 0 ? 'Final results' : s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min left' : s < 86400 ? Math.round(s / 3600) + ' h left' : Math.round(s / 86400) + (Math.round(s / 86400) === 1 ? ' day left' : ' days left'); };
function mPoll(p) { const P = p.poll; if (!P || !Array.isArray(P.options)) return ''; const foot = '<p class="mp-pf">' + (P.total || 0) + ((P.total || 0) === 1 ? ' vote' : ' votes') + ' · ' + (P.closed ? 'Final results' : mLeft(P.ends)) + '</p>';
  if (!P.results) { const mine = !!(st.prof && p.author && st.prof.username === p.author.handle), can = !!auth.currentUser && !P.closed && P.voted == null && !mine;
    return '<div class="mp-pl">' + P.options.map((o, i) => '<button class="mp-po" data-mvote="' + esc(p.id) + '" data-i="' + i + '"' + (can ? '' : ' disabled') + '>' + esc(o.text) + '</button>').join('') + foot + '</div>'; }
  const max = Math.max.apply(null, [0].concat(P.options.map(o => o.votes || 0)));
  return '<div class="mp-pl">' + P.options.map((o, i) => { const pct = P.total ? Math.round((o.votes || 0) / P.total * 100) : 0; return '<div class="mp-pr' + (max > 0 && o.votes === max ? ' top' : '') + '"><i style="width:' + pct + '%"></i><span>' + esc(o.text) + (P.voted === i ? ' ✓' : '') + '</span><b>' + pct + '%</b></div>'; }).join('') + foot + '</div>'; }
function mQuote(q) { if (!q || q.unavailable) return '<div class="mp-q un">This post is unavailable.</div>'; const a = q.author || {}, m = (q.media || [])[0];
  return '<div class="mp-q" data-mention="' + esc(a.handle || '') + '"><div class="mp-qh">' + avHTML(a.avatar, a.name || a.handle) + '<b>' + esc(a.name || a.handle) + '</b>' + whoB(a, 13) + '<small>@' + esc(a.handle) + ' · ' + esc(ago(q.created)) + '</small></div>' + (q.text ? '<p class="mp-qt">' + esc(q.text) + '</p>' : '') + (m && m.url ? '<div class="mp-qi" style="' + bgu(m.url) + '"></div>' : '') + '</div>'; }
const mCard = v => !v || !v.title || !safeHref(v.url) ? '' : '<a class="mp-card" href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer">' + (v.image && /^\\/v1\\/pub\\/links\\/[a-f0-9]{24}\\.(webp|jpg|png)$/.test(v.image) ? '<span class="mp-ci" style="' + bgu(v.image) + '"></span>' : '') + '<span class="mp-ct"><small>' + esc(v.site || v.host) + '</small><b>' + esc(v.title) + '</b>' + (v.description ? '<span>' + esc(v.description) + '</span>' : '') + '</span></a>';
/* a post's buttons: compact icons with counts (the label is the title and aria-label); Shout is a repost (the server still calls it repost) */
const mAct1 = (cls, attr, id, on, label, ic, n) => '<button class="mp-a ' + cls + (on ? ' on' : '') + '" ' + attr + '="' + esc(id) + '"' + (cls === 'lk' || cls === 'rp' || cls === 'bm' ? ' aria-pressed="' + !!on + '"' : '') + ' title="' + label + '" aria-label="' + label + (n != null ? ', ' + (n || 0) + ' so far' : '') + '">' + ic + (n != null ? mN(n) : '') + '</button>';
const mActs = p => '<div class="mp-acts"><span class="mp-a" title="Reply" role="img" aria-label="Reply, ' + (p.replies || 0) + ' so far">' + MI.re + mN(p.replies) + '</span>' + mAct1('lk', 'data-mlk', p.id, p.liked, 'Like', MI.lk, p.likes)
  + mAct1('rp', 'data-mrp', p.id, p.reposted, p.reposted ? 'Undo shout' : 'Shout', MI.rp, p.reposts || 0)
  + mAct1('bm', 'data-mbm', p.id, p.bookmarked, p.bookmarked ? 'Remove from Saved' : 'Save', MI.bm) + '</div>';
/* a short press animation (300-500 ms) on the button that was just turned on; it plays on the repainted post. Skipped with the system's reduced motion. */
let MFX = null;
const mFxOn = (id, kind) => { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) MFX = { id, kind, at: Date.now() }; };
function mFxApply(el, id) { if (!MFX || MFX.id !== id || Date.now() - MFX.at > 4000) return; const k = MFX.kind; MFX = null; const b = el.querySelector(k === 'like' ? '.mp-a.lk' : k === 'shout' ? '.mp-a.rp' : '.mp-a.bm'); if (!b) return;
  b.classList.add('fx', 'fx-' + k); if (k === 'like' || k === 'shout') { const ic = b.querySelector('svg'), add = c => { const i = document.createElement('i'); i.className = 'fx-p ' + c; if (ic) { i.style.left = ic.offsetLeft + 9 + 'px'; i.style.top = ic.offsetTop + 9 + 'px'; } b.appendChild(i); }; if (k === 'like') add('burst'); else { add('wave'); add('wave w2'); } }
  setTimeout(() => { b.classList.remove('fx', 'fx-' + k); b.querySelectorAll('.fx-p').forEach(x => x.remove()); }, 560); }
function mRepaint(id) { const X = MPX[id]; if (!X) return; document.querySelectorAll('[data-mp="' + id + '"]').forEach(el => { const d = document.createElement('div'); d.innerHTML = postHTML(X.p, X.o); const n = d.firstElementChild; el.replaceWith(n); mFxApply(n, id); }); }
async function mAct(t) { const id = t.dataset.mrp || t.dataset.mbm || t.dataset.mvote || t.dataset.mlk, X = MPX[id]; if (!X) return; const p = X.p, path = '/v1/posts/' + encodeURIComponent(id);
  if (!auth.currentUser) return signIn();
  try {
    if (t.dataset.mvote) { const j = await apiM('POST', path + '/vote', { choice: +t.dataset.i }); p.poll = j.poll; toast('Vote counted'); }
    else if (t.dataset.mlk) { const j = await apiM(p.liked ? 'DELETE' : 'POST', path + '/like'); p.liked = j.liked; p.likes = j.likes; if (j.liked) mFxOn(id, 'like'); }
    else if (t.dataset.mbm) { const j = await apiM(p.bookmarked ? 'DELETE' : 'POST', path + '/bookmark'); p.bookmarked = j.bookmarked; if (j.bookmarked) mFxOn(id, 'save'); toast(j.bookmarked ? 'Saved' : 'Removed from Saved');
      if (st.bmk && st.bmC && !j.bookmarked) { st.bmC.posts = st.bmC.posts.filter(x => x.id !== id); return renderBookmarks(); } }
    else if (t.dataset.mrp) { const j = await apiM(p.reposted ? 'DELETE' : 'POST', path + '/repost'); p.reposted = j.reposted; p.reposts = j.reposts; if (j.reposted) mFxOn(id, 'shout'); toast(j.reposted ? 'Shouted. Your followers see it in their feed.' : 'Shout undone'); }
  } catch (e) { toast(e.message); }
  mRepaint(id); }
/* taps on a post's links and buttons (before the row's own tap) */
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-mention],[data-htag],[data-mrp],[data-mbm],[data-mvote],[data-mlk]'); if (!t) return; e.preventDefault(); e.stopPropagation();
  if (t.dataset.mention != null) { if (t.dataset.mention) rGo('#/u/' + encodeURIComponent(t.dataset.mention)); return; }
  if (t.dataset.htag) { rClear(); st.acct = false; st.pset = false; st.aed = false; st.open = null; st.proj = null; st.tab = 'search'; st.q = '#' + t.dataset.htag; st.sqt = 'posts'; st.sr = null; render(); V.scrollTop = 0; return; }
  mAct(t); }, true);
/* Bookmarks (#/bookmarks): posts you saved; only you see them */
function renderBookmarks() { const top = '<div class="pf ap-nodata"><div class="pf-bar solid"><button class="ap-fb" id="bmback" aria-label="Back">' + I.chevL + '</button><b class="ap-bt">Saved</b></div>';
  if (!auth.currentUser) { V.innerHTML = top + '<div class="empty"><p><b>Sign in to see what you saved</b></p><button class="btn" id="si">Sign in with Google</button></div></div>'; $('#si').onclick = signIn; $('#bmback').onclick = rBack; return; }
  const c = st.bmC && st.bmC.uid === auth.currentUser.uid ? st.bmC : (st.bmC = { uid: auth.currentUser.uid, busy: true, posts: [], next: null, err: null }); if (c.busy && !c.started) { c.started = true; bmMore(c, true); }
  V.innerHTML = top + '<p class="mp-note">Only you can see what you save.</p>' + (c.busy && !c.posts.length ? '<div class="empty">Loading…</div>' : c.err && !c.posts.length ? pfEmpty('Saved didn’t load', c.err.message) : !c.posts.length ? pfEmpty('Save posts for later', 'Tap Save on a post to keep it here.')
    : c.posts.map(p => postHTML(p, p.author || {})).join('') + (c.next ? '<button class="btn ghost pf-moreb" id="bmmore">Show more</button>' : '')) + '</div>';
  $('#bmback').onclick = rBack; const mb = $('#bmmore'); if (mb) mb.onclick = () => { mb.disabled = true; bmMore(c); }; }
async function bmMore(c, first) { c.busy = true; try { const j = await api('/v1/me/bookmarks' + (!first && c.next ? '?cursor=' + encodeURIComponent(c.next) : '')); c.posts = first ? (j.posts || []) : c.posts.concat(j.posts || []); c.next = j.next || null; c.err = null; } catch (e) { c.err = e; } c.busy = false; if (st.bmk) renderBookmarks(); }
/* song posts (bh-songposts): their own small player, in the post's theme ("current" = this app's theme). Playing it pauses the
   app's player and the app's player playing stops it. A play counts after 30 s (or the whole of a shorter song). */
const MSB = { a: null, id: null, heard: 0, last: 0, counted: false, posts: {} };
const msbHex = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
/* a song post in the Stream and Feed: one player. Cover, play, the waveform (played bars in the accent, tap or drag to seek) with the times at its ends, timed comments as avatar dots on it, small icon actions */
function msbWave(p, url) { const s = p.song, dur = s.duration || 1, on = MSB.id === p.id && MSB.a, pos = on ? MSB.a.currentTime || 0 : 0, playing = on && !MSB.a.paused, mine = !!(st.prof && p.author && st.prof.username === p.author.handle), T = STM.tc[p.id] || [];
  const ib = (cls, attr, ic, label) => '<button class="msb-ib' + cls + '" ' + attr + ' title="' + esc(label) + '" aria-label="' + esc(label) + '">' + ic + '</button>';
  const IBC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8.6 8.6 0 0 1-12.5 7.6L3 21l1.4-5.1A8.6 8.6 0 1 1 21 12zM12 8.5v5M9.5 11h5"/></svg>', IBL = icn(I.lib, 18), IBK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>', IBD = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
  return '<div class="msb msbw" data-msb="' + esc(p.id) + '" data-url="' + esc(url) + '">' + (s.cover ? '<button class="msb-c zoom" style="' + bgu(s.cover) + '" aria-label="Open the cover of ' + esc(s.title || 'the song') + ', full size" title="Open the cover"></button>' : '<span class="msb-c"></span>')
    + '<div class="msb-m"><b>' + esc(s.title || '') + '</b><small>' + esc(s.artist || (p.author || {}).name || '') + '</small>'
    + '<div class="msb-r"><button class="msb-p" aria-label="' + (playing ? 'Pause' : 'Play') + '" title="' + (playing ? 'Pause' : 'Play') + '">' + icn(playing ? I.pause : I.play, 18) + '</button><span class="msb-t">' + fmt(pos) + '</span>'
    + '<div class="stm-wave" data-wave="' + esc(p.id) + '" data-dur="' + dur + '"><div class="stm-bars" data-stm="wseek" data-k="' + esc(p.id) + '" role="slider" tabindex="0" aria-label="Position in ' + esc(s.title) + '" aria-valuemin="0" aria-valuemax="' + Math.round(dur) + '" aria-valuenow="' + Math.round(pos) + '" style="--p:' + (Math.round(Math.min(1, pos / dur) * 10000) / 100) + '%">' + stmBars(p.id).map((h, i, all) => { const v = Math.max(0, Math.min(1, pos / dur * all.length - i)); return '<i style="height:' + Math.round(h * 100) + '%;--f:' + Math.round(v * 100) + '%"' + (v > 0 ? ' class="on"' : '') + '></i>'; }).join('') + '</div><span class="stm-mks">' + stmMarks(p.id) + '</span><div class="stm-pop" aria-live="polite"></div></div><span class="msb-td">' + fmt(dur) + '</span></div>'
    + '<div class="msb-f"><span class="msb-n">' + (s.plays ? s.plays + (s.plays === 1 ? ' play' : ' plays') : '') + '</span>' + (T.length ? '<span class="msb-n" title="' + T.length + ' timed comment' + (T.length === 1 ? '' : 's') + '">' + T.length + ' comment' + (T.length === 1 ? '' : 's') + '</span>' : '') + '<span class="grow"></span>'
    + (auth.currentUser ? ib('', 'data-stm="tcopen" data-k="' + esc(p.id) + '"', IBC, 'Comment at ' + fmt(pos)) + ib(s.saved ? ' on msb-l' : ' msb-l', '', s.saved ? IBK : IBL, s.saved ? 'In your library. Tap to remove it' : 'Add to your library') : '')
    + (s.download || mine ? ib(' msb-d', '', IBD, 'Download ' + (s.title || 'the song')) : '') + '</div></div></div>'; }
const msbUrl = p => { const u = p && p.song && p.song.url; return typeof u === 'string' && u.indexOf('/v1/pub/songs/') === 0 && /^[A-Za-z0-9_./-]+$/.test(u) ? u : ''; };
function msbHTML(p, wave) { const s = p.song, th = s.theme || {}; MSB.posts[p.id] = p;
  const v = th.kind !== 'current' && msbHex(th.bg) && msbHex(th.accent) && msbHex(th.text) ? '--sb-grad:linear-gradient(135deg, ' + th.bg + ', ' + (msbHex(th.bg2) || th.bg) + ');--sb-acc:' + th.accent + ';--sb-ink:' + th.text + ';--sb-on:' + th.bg : '';
  const url = typeof s.url === 'string' && s.url.indexOf('/v1/pub/songs/') === 0 && /^[A-Za-z0-9_./-]+$/.test(s.url) ? s.url : ''; /* no backslashes: this code sits in a template literal */
  if (wave) { if (STM.tc[p.id] == null) setTimeout(stmWaves, 0); return msbWave(p, url); }
  return '<div class="msb" data-msb="' + esc(p.id) + '" data-url="' + esc(url) + '" style="' + v + '">' + (s.cover ? '<button class="msb-c zoom" style="' + bgu(s.cover) + '" aria-label="Open the cover of ' + esc(s.title || 'the song') + ', full size" title="Open the cover"><i class="msb-zm" aria-hidden="true">' + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>' + '</i></button>' : '<span class="msb-c"></span>') + '<div class="msb-m"><b>' + esc(s.title || '') + '</b><small>' + esc(s.artist || '') + '</small>'
    + '<div class="msb-r"><button class="msb-p" aria-label="Play">' + icn(I.play, 18) + '</button><input type="range" class="msb-s" min="0" max="' + (Math.round((s.duration || 1) * 10) / 10) + '" step="0.1" value="0" aria-label="Position"><span class="msb-t">' + fmt(s.duration) + '</span></div>'
    + '<div class="msb-f"><span class="msb-n">' + (s.plays ? s.plays + (s.plays === 1 ? ' play' : ' plays') : '') + '</span>' + (auth.currentUser ? '<button class="msb-l">' + (s.saved ? 'In your library' : 'Add to library') + '</button>' : '') + (s.download || (st.prof && p.author && st.prof.username === p.author.handle) ? '<button class="msb-d" aria-label="Download ' + esc(s.title || 'the song') + '">Download</button>' : '') + '</div></div></div>'; }
/* ui-social: a song post's cover, full screen, with Download cover (the full-size picture the post has). Esc, Close or a tap outside the picture closes it */
const msbCoverName = (p, u) => { const s = p.song || {}, m = String(u).split('?')[0].match(/[.](png|jpe?g|webp)$/i); return ([s.artist || (p.author || {}).name, s.title].filter(Boolean).join(' - ').replace(/[:*?"<>|/]+/g, '').trim().slice(0, 80) || 'Song') + ' cover.' + (m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg'); };
function msbCover(p, from) { const s = p.song; if (!s || !s.cover) return; const d = document.createElement('div'); d.className = 'wm-iv msb-cv'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Cover of ' + (s.title || 'the song'));
  d.innerHTML = '<img src="' + esc(s.cover) + '" alt="Cover of ' + esc(s.title || 'the song') + '"><p class="msb-cvt"><b>' + esc(s.title || '') + '</b>' + (s.artist ? ' · ' + esc(s.artist) : '') + '</p><div class="msb-cvb"><button class="btn" data-cv="dl">' + icn(I.dl, 18) + ' Download cover</button><button class="btn ghost" data-cv="x">Close</button></div>';
  const key = e => { if (e.key === 'Escape') close(); }, close = () => { d.remove(); document.removeEventListener('keydown', key); if (from && from.isConnected) from.focus(); };
  d.onclick = e => { const bt = e.target.closest('[data-cv]'); if (bt && bt.dataset.cv === 'dl') { saveFile(s.cover, msbCoverName(p, s.cover)).then(() => toast('Cover saved')).catch(() => toast('Couldn’t download the cover. Try again.')); return; } if (!bt && e.target.tagName === 'IMG') return; close(); };
  document.addEventListener('keydown', key); document.body.appendChild(d); d.querySelector('[data-cv="dl"]').focus(); }
/* bh-feed-earth: download a post's song. A big song also has its original: a sheet asks Original (lossless, NN MB) or Compressed (MP3, NN MB).
   The server gives a short-lived link only when the post allows downloads (or is yours) and you may see the post. */
async function msbDl(p, file) { const s = p.song || {}, mb = n => ((n || 0) / 1048576).toFixed(1) + ' MB';
  if (!file && s.original) return sheet('Download ' + (s.title || 'the song'), [{ label: 'Original (' + (s.original.lossless ? 'lossless' : String(s.original.type || 'file').replace('audio/', '').replace('mpeg', 'mp3').toUpperCase()) + ', ' + mb(s.original.size) + ')', icon: I.dl, run: () => msbDl(p, 'original') }, { label: 'Compressed (MP3, ' + mb(s.size) + ')', icon: I.dl, run: () => msbDl(p, 'song') }]);
  try { const j = await apiM('POST', '/v1/posts/' + encodeURIComponent(p.id) + '/download', { file: file === 'original' ? 'original' : 'song' }); toast('Downloading ' + j.name + ' (' + mb(j.size) + ')…'); const a = document.createElement('a'); a.href = j.url; a.download = j.name; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { toast(e.message || 'Couldn’t start the download. Try again.'); } }
function msbPaint() { ppPaint(); }
/* the waveform's progress: bars before the playhead in the accent, the bar under it part-filled, the rest dim; --p moves the playhead line */
function msbWaveSet(w, f) { f = Math.max(0, Math.min(1, f)); const bs = w.querySelectorAll('i'), x = f * bs.length;
  for (let i = 0; i < bs.length; i++) { const v = Math.max(0, Math.min(1, x - i)), q = Math.round(v * 100) + '%'; if (bs[i].dataset.f !== q) { bs[i].dataset.f = q; bs[i].style.setProperty('--f', q); bs[i].classList.toggle('on', v > 0); } }
  w.style.setProperty('--p', (f * 100).toFixed(2) + '%'); }
function msbTick() { const a = MSB.a; if (!a || !MSB.id) return; const t = a.currentTime || 0;
  document.querySelectorAll('.msb[data-msb="' + MSB.id + '"]').forEach(b => { const r = b.querySelector('.msb-s'), x = b.querySelector('.msb-t'), w = b.querySelector('.stm-bars'), d = b.querySelector('.msb-td');
    if (r && !MSB.drag) r.value = t; if (x && !MSB.drag) x.textContent = fmt(t);
    if (w && !MSB.drag) { const dur = (isFinite(a.duration) && a.duration > 0 ? a.duration : 0) || +(w.parentElement.dataset.dur) || 1; msbWaveSet(w, t / dur); w.setAttribute('aria-valuenow', String(Math.round(t))); if (d && isFinite(a.duration) && a.duration > 0) d.textContent = fmt(a.duration); } }); }
function msbAudio() { if (MSB.a) return MSB.a; const a = MSB.a = new Audio(); a.preload = 'none';
  a.addEventListener('play', () => { const m = $('#audio'); if (m && !m.paused) m.pause(); msbPaint(); }); a.addEventListener('pause', msbPaint); a.addEventListener('emptied', msbPaint);
  a.addEventListener('ended', () => { if (!MSB.counted && MSB.heard >= (a.duration || 0) * .85) msbCount(); a.currentTime = 0; msbPaint(); });
  a.addEventListener('timeupdate', () => { const t = a.currentTime, d = t - MSB.last; if (d > 0 && d < 1.5) MSB.heard += d; MSB.last = t; if (!MSB.counted && MSB.heard >= Math.min(30, a.duration > 1 ? a.duration - .5 : 30)) msbCount();
    msbTick(); });
  a.addEventListener('seeked', () => msbTick()); a.addEventListener('loadedmetadata', () => msbTick());
  const m = $('#audio'); if (m) m.addEventListener('play', () => { if (!a.paused) a.pause(); }); return a; }
async function msbCount() { MSB.counted = true; if (!auth.currentUser || !MSB.id) return; try { const j = await apiM('POST', '/v1/posts/' + encodeURIComponent(MSB.id) + '/play', { source: 'profile' }); document.querySelectorAll('.msb[data-msb="' + MSB.id + '"] .msb-n').forEach(e => { e.textContent = j.plays ? j.plays + (j.plays === 1 ? ' play' : ' plays') : ''; }); } catch (e) { } }
function msbPlay(b, at) { const a = msbAudio(), id = b.dataset.msb; if (!b.dataset.url) return toast('This song can’t be played');
  if (MSB.id !== id) { a.pause(); MSB.id = id; MSB.heard = 0; MSB.last = 0; MSB.counted = false; a.src = b.dataset.url; } else if (at == null) { if (!a.paused) { a.pause(); return; } }
  if (at != null) { const go = () => { try { a.currentTime = at; } catch (e) { } }; if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true }); }
  a.play().catch(() => toast('Couldn’t play this song')); }
document.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('.msb'); if (!b) return;
  if (e.target.closest('.msb-p')) { msbPlay(b); return; }
  if (e.target.closest('.msb-d')) { const p = MSB.posts[b.dataset.msb]; if (p) msbDl(p); return; }
  { const cv = e.target.closest('.msb-c.zoom'); if (cv) { const p = MSB.posts[b.dataset.msb]; if (p) msbCover(p, cv); return; } }
  const l = e.target.closest('.msb-l'); if (l) { const p = MSB.posts[b.dataset.msb]; if (!p) return; const on = !p.song.saved;
    try { await apiM(on ? 'POST' : 'DELETE', '/v1/posts/' + encodeURIComponent(p.id) + '/save', on ? {} : undefined); p.song.saved = on; if (b.classList.contains('msbw')) { l.classList.toggle('on', on); l.innerHTML = on ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>' : icn(I.lib, 18); l.title = on ? 'In your library. Tap to remove it' : 'Add to your library'; l.setAttribute('aria-label', l.title); } else l.textContent = on ? 'In your library' : 'Add to library'; toast(on ? 'Added to your library. It shows in Compass Music Player on your computer.' : 'Removed from your library'); } catch (x) { toast(x.message || 'Couldn’t do that'); } } });
document.addEventListener('input', e => { const r = e.target; if (!(r.classList && r.classList.contains('msb-s'))) return; const b = r.closest('.msb'); MSB.drag = true; clearTimeout(MSB.dt); MSB.dt = setTimeout(() => { MSB.drag = false; }, 300);
  if (MSB.id === b.dataset.msb && MSB.a) MSB.a.currentTime = +r.value; else msbPlay(b, +r.value); });
function pfWire(o) { V.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => { st.ptab = b.dataset.ptab; pfTabPaint(); }); { const bm = $('#pfbmk'); if (bm) bm.onclick = () => rGo('#/bookmarks'); }
  if (o.me) { $('#pfset').onclick = () => { st.pset = true; render(); V.scrollTop = 0; }; $('#pfedit').onclick = pfEditSheet; const pk = $('#pfpick'); if (pk) pk.onclick = pfEditSheet;
    $('#avpick').onclick = () => pickFile(f => pfPic('avatar', f)); $('#banpick').onclick = () => pickFile(f => pfPic('banner', f)); $('#pressw').onclick = presToggle; $('#apsw').onclick = () => apSwitch(!st.prof.artist_on); $('#apedit').onclick = apEdit; return; }
  $('#pfback').onclick = rBack; const url = location.origin + '/app#/u/' + encodeURIComponent(o.handle);
  $('#pfshare').onclick = () => shareLink(url, (o.name || '@' + o.handle) + ' on Compass');
  $('#pfmore').onclick = () => sheet(o.name || '@' + o.handle, [{ label: 'Share profile', icon: I.share, run: () => shareLink(url, (o.name || '@' + o.handle) + ' on Compass') }, ...(o.artist_on ? [{ label: 'Artist profile', icon: icn(I.mp, 20), run: () => rGo('#/artist/' + encodeURIComponent(o.handle)) }] : [])]);
  const f = $('#pffol'); if (f) f.onclick = () => pfFollow(o); }
async function pfFollow(o) { if (!auth.currentUser) return signIn();
  const go = async del => { const b = $('#pffol'); if (b) b.disabled = true;
    try { if (del) await apiM('DELETE', '/v1/follow/' + encodeURIComponent(o.handle)); else { const j = await apiM('POST', '/v1/follow/' + encodeURIComponent(o.handle)); toast(j.following === 'pending' ? 'Follow request sent' : 'Following ' + (o.name || '@' + o.handle)); } } catch (e) { toast(e.message); }
    if (st.pubC) delete st.pubC[o.handle]; if (st.artC) delete st.artC[o.handle]; if (st.prof && st.prof.username && st.pubC) delete st.pubC[st.prof.username]; if (st.uview === o.handle) render(); };
  if (o.following === 'ok') return sheet('Unfollow ' + (o.name || '@' + o.handle) + '?', [{ label: 'Unfollow', danger: true, icon: AI.following, run: () => go(true) }]);
  go(!!o.following); }
/* your pictures: the round picture (setAvatar: 400 × 400) and the header (1500 × 500), saved at once */
async function picBanner(file) { const bm = await createImageBitmap(file), W = 1500, H = 500, k = Math.max(W / bm.width, H / bm.height), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  cv.getContext('2d').drawImage(bm, (W - bm.width * k) / 2, (H - bm.height * k) / 2, bm.width * k, bm.height * k); if (bm.close) bm.close();
  let q = .86, d = ''; for (let i = 0; i < 6; i++) { d = cv.toDataURL('image/webp', q); if (d.indexOf('data:image/webp') !== 0) d = cv.toDataURL('image/jpeg', q); if (d.length * .75 < 860 * 1024) break; q -= .1; } return d; }
async function pfPic(kind, f) { toast(kind === 'avatar' ? 'Saving your picture…' : 'Saving your header…');
  try { if (kind === 'avatar') await setAvatar(f); else { const cv = await picCrop(f, { w: 1500, h: 500, title: 'Size your header picture' }); if (!cv) return; const j = await apiM('POST', '/v1/me/banner', { data: picOut(cv, 880 * 1024) }); st.prof.banner = j.banner || ''; profKeep(st.prof); }
    if (st.pubC && st.prof.username) delete st.pubC[st.prof.username]; toast(kind === 'avatar' ? 'Profile picture saved' : 'Header picture saved'); }
  catch (x) { report(kind, x); toast('Couldn’t save the picture: ' + (x.message || x)); }
  if ($('#pfe') && !$('#sheet').hidden) pfEditPaint(); render(); }
function pfEditSheet() { if (st.profOk === false) { toast('Loading your profile...'); loadProfile().then(() => { if (st.profOk) pfEditSheet(); else toast("Couldn't load your profile. Check your connection and try again."); }).catch(() => toast("Couldn't load your profile. Try again.")); return; } const P = st.prof, s = $('#sheet'), roles = String(P.roles || '').split(',').filter(Boolean), fld = (l, inner) => '<label class="fld">' + l + '<span class="inrow">' + inner + '</span></label>'; s.hidden = false;
  s.innerHTML = '<div class="pfe" id="pfe" role="dialog" aria-label="Edit profile"><div class="grab"></div><div class="pfe-top"><button class="btn ghost sm" id="pfex">Cancel</button><b>Edit profile</b><button class="btn sm" id="pfes">Save</button></div>'
    + '<div class="pfe-pics"><div class="pfe-ban" id="pfeban"></div><div class="pfe-picb"><button class="btn sm" id="pfebanc">' + AI.cam + ' Header</button><button class="btn sm" id="pfebanx" hidden>Remove</button></div><button class="av-pick pfe-av" id="pfeav" aria-label="Change your picture" title="Change your picture"></button></div>'
    + fld('Name', '<input id="pfen" maxlength="50" value="' + esc(P.name || '') + '" autocomplete="name" placeholder="Your name">')
    + fld('Username', '<span>@</span><input id="pfeu" maxlength="20" value="' + esc(P.username || '') + '" placeholder="yourname" autocomplete="off" autocapitalize="none" spellcheck="false">')
    + '<label class="fld">Bio<textarea id="pfeb" maxlength="160" rows="3" placeholder="A few words about you">' + esc(P.bio || '') + '</textarea></label>'
    + fld('Location', '<input id="pfel" maxlength="30" value="' + esc(P.location || '') + '" placeholder="City, country">')
    + fld('Website', '<input id="pfew" maxlength="100" value="' + esc(P.website || '') + '" placeholder="example.com" inputmode="url" autocapitalize="none" spellcheck="false">')
    + fld('Instagram', '<input id="pfeig" maxlength="80" value="' + esc(P.instagram ? '@' + P.instagram : '') + '" placeholder="@name or link" autocapitalize="none" spellcheck="false">')
    + fld('TikTok', '<input id="pfett" maxlength="80" value="' + esc(P.tiktok ? '@' + P.tiktok : '') + '" placeholder="@name or link" autocapitalize="none" spellcheck="false">')
    + '<p class="lab">I am a</p><div class="rolechips">' + ROLES.map(([k, l]) => '<button class="chip' + (roles.includes(k) ? ' on' : '') + '" data-prole="' + k + '" aria-pressed="' + roles.includes(k) + '">' + l + '</button>').join('') + '</div>'
    + '<div class="msg" id="pfem" role="alert"></div></div>';
  pfEditPaint(); s.onclick = e => { if (e.target === s) s.hidden = true; }; $('#pfex').onclick = () => { s.hidden = true; };
  s.querySelectorAll('[data-prole]').forEach(b => b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-pressed', String(b.classList.contains('on'))); });
  $('#pfeav').onclick = () => pickFile(f => pfPic('avatar', f)); $('#pfebanc').onclick = () => pickFile(f => pfPic('banner', f));
  $('#pfebanx').onclick = async () => { try { await apiM('DELETE', '/v1/me/banner'); st.prof.banner = ''; profKeep(st.prof); if (st.pubC && st.prof.username) delete st.pubC[st.prof.username]; pfEditPaint(); render(); toast('Header picture removed'); } catch (e) { toast(e.message); } };
  $('#pfes').onclick = async () => { const m = $('#pfem'), b = $('#pfes'), un = $('#pfeu').value.trim(); m.textContent = 'Saving…'; m.className = 'msg'; b.disabled = true;
    try { if (un || st.prof.username) await claimName(un); await saveProfile({ name: $('#pfen').value.trim(), bio: $('#pfeb').value, location: $('#pfel').value.trim(), website: $('#pfew').value.trim(), instagram: $('#pfeig').value.trim(), tiktok: $('#pfett').value.trim(), roles: [...s.querySelectorAll('[data-prole].on')].map(x => x.dataset.prole).join(',') });
      if (st.pubC && st.prof.username) delete st.pubC[st.prof.username]; m.textContent = 'Saved'; m.className = 'msg ok'; setTimeout(() => { if ($('#pfe')) s.hidden = true; render(); }, 500); }
    catch (e) { m.textContent = e.message; m.className = 'msg bad'; b.disabled = false; } }; }
function pfEditPaint() { const P = st.prof, bn = $('#pfeban'), bx = $('#pfebanx'), av = $('#pfeav'); if (!bn) return;
  bn.style.backgroundImage = P.banner ? "url('" + P.banner + "')" : ''; bx.hidden = !P.banner;
  av.innerHTML = avHTML(P.avatar || (auth.currentUser && auth.currentUser.photoURL), P.name || P.username) + '<span class="av-cam" aria-hidden="true">' + icn(AI.cam, 16) + '</span>'; }
/* Settings (the gear on your profile): what the old You page had */
function renderPSet() { const u = auth.currentUser, i = st.cinfo || {};
  V.innerHTML = '<button class="back" id="psback">' + I.chevL + ' Profile</button><div class="pf-set aed"><h1 class="pf-sh">Settings</h1><p class="faint" style="margin:0">' + esc(u.email || '') + '</p>'
    + (THEME_DEV ? '<div class="acc-box"><b>Theme</b><p>' + esc((THEMES.find(t => t[0] === themePick()) || [])[1] || '') + ' · ' + (tonePick() === 'light' ? 'Light' : 'Dark') + '. It follows Compass Music Player on your computer; change it here for this device.</p><button class="btn ghost sm" data-settings="1" style="margin-top:10px">Change theme</button></div>' : '<div class="acc-box"><b>Theme</b><p>' + (tonePick() === 'light' ? 'Light' : 'Dark') + '. Themes you get here (some come with albums) work in the Compass Music Player desktop app and on your phone.</p><button class="btn ghost sm" data-settings="1" style="margin-top:10px">Light or dark</button></div>')
    + '<div class="acc-box"><div class="cs-row"><div><b>Playback sync</b><p>Off by default: each device plays its own music. Turn it on to share playback with your computer and other devices: each shows what the other plays and can control it. Songs that are only on your computer still play either way.</p></div><button class="cs-sw" id="hubsw" role="switch" aria-checked="' + hubSyncOn() + '" aria-label="Playback sync"></button></div></div>'
    + '<div class="acc-box"><div class="cs-row"><div><b>Show my activity</b><p>' + ((st.pres || {}).admin ? 'Hidden by an administrator.' : 'Others see when you are online, what you do and what you play; off hides all of it. A project’s name shows only if that project allows it.') + '</p></div><button class="cs-sw" id="pressw2" role="switch" aria-checked="' + !((st.pres || {}).hidden || (st.pres || {}).admin) + '" aria-label="Show my activity"' + ((st.pres || {}).admin ? ' disabled' : '') + '></button></div></div>'
    + '<div class="acc-box"><b>Cloud library</b><p>' + (i.limit ? (i.bytes / 1024 ** 3).toFixed(2) + ' GB of ' + (i.limit / 1024 ** 3).toFixed(0) + ' GB used' : 'Your projects on every device.') + '</p><button class="btn ghost sm" data-cset="1" style="margin-top:10px">Manage cloud library</button></div>'
    + '<div class="acc-box"><b>Desktop app</b><p>Compass Music Player for Windows and Mac: the CD Creator, your projects and DAW files.</p><button class="btn sm" data-getapp="1" style="margin-top:10px">Get desktop app</button></div>'
    + '<button class="btn ghost" id="out" style="width:100%;margin-top:18px">Sign out</button></div>';
  $('#psback').onclick = () => { st.pset = false; render(); V.scrollTop = 0; };
  $('#hubsw').onclick = () => { const on = !hubSyncOn(); try { localStorage.setItem('compass.hubSync', on ? '1' : '0'); } catch (e) { } $('#hubsw').setAttribute('aria-checked', String(on)); hubResync(); toast(on ? 'Playback sync is on' : 'Playback sync is off on this device'); };
  $('#pressw2').onclick = presToggle;
  $('#out').onclick = () => auth.signOut().then(() => { st.acct = false; st.pset = false; st.prof = null; render(); });
  if (!st.cinfo) api('/v1/cloud').then(x => { st.cinfo = x; if (st.acct && st.pset) render(); }).catch(() => { }); }

/* ---------- your artist profile: switch it on, the artist name (once a year), and the Artist profile editor ---------- */
function apMeSet(j) { st.meArt = j; Object.assign(st.prof, { artist_on: !!j.artist_on, artist: j.artist || '', artist_next: j.artist_next || null }); profKeep(st.prof);
  const h = st.prof.username; if (h) { if (st.artC) delete st.artC[h]; if (st.pubC) delete st.pubC[h]; } }
async function apSwitch(on) { const P = st.prof; if (!P.username) { toast('Pick a username first'); return pfEditSheet(); }
  if (on && !P.artist) { st.aed = true; st.aedS = null; st.aedNeed = true; render(); V.scrollTop = 0; return; } /* an artist profile needs an artist name */
  const b = $('#apsw'); if (b) { b.setAttribute('aria-checked', String(on)); b.disabled = true; }
  try { apMeSet(await apiM('PUT', '/v1/me/artist', { artist_on: on })); toast(on ? 'Your artist profile is on' : 'Your artist profile is off'); } catch (e) { toast(e.message); }
  if (st.acct && !st.aed) render(); }
const ACCS = ['#78bcff', '#ff5a5f', '#ffb020', '#3ccf7a', '#b07cff', '#ff7ac6', '#eef3fa'];
const PAGE0 = { tagline: '', accent: '', heroPos: 30, featured: '', top: [], sections: { latest: true, top: true, albums: true, cds: true, about: true }, cdbg: { kind: 'gradient', color: '#0f131a', color2: '#06080c' } };
async function aedLoad() { if (aedLoad.busy) return; aedLoad.busy = true; const h = st.prof.username; let me = null, rels = [], err = null;
  try { me = await apiM('GET', '/v1/me/artist'); } catch (e) { err = e; }
  if (h) { try { rels = (await api('/v1/artist/' + encodeURIComponent(h))).releases || []; } catch (e) { } }
  aedLoad.busy = false;
  if (!me) st.aedS = { err: err || new Error('Your artist profile didn’t load') };
  else { const pg = Object.assign(JSON.parse(JSON.stringify(PAGE0)), JSON.parse(JSON.stringify(me.page || {}))); pg.sections = Object.assign({}, PAGE0.sections, pg.sections); pg.cdbg = Object.assign({}, PAGE0.cdbg, pg.cdbg); pg.top = Array.isArray(pg.top) ? pg.top : [];
    st.aedS = { me, rels, hero: me.hero || null, heroPhone: me.heroPhone || null, cdbg: me.cdbg || null, avatar: me.avatar || null, d: { artist_on: !!me.artist_on, artist: me.artist || '', bio: me.bio || '', location: me.location || '', website: me.website || '', instagram: me.instagram ? '@' + me.instagram : '', tiktok: me.tiktok ? '@' + me.tiktok : '', page: pg }, msg: null }; }
  if (st.acct && st.aed) render(); }
function aedClose() { const f = st.aedFrom; st.aed = false; st.aedS = null; st.aedNeed = false; st.aedFrom = null; if (f) { st.acct = false; rGo('#/artist/' + encodeURIComponent(f)); return; } render(); V.scrollTop = 0; }
const aedRe = () => { const y = V.scrollTop; renderArtEd(); V.scrollTop = y; };
function renderArtEd() { const P = st.prof, S = st.aedS, back = '<button class="back" id="aedback">' + I.chevL + (st.aedFrom ? ' Artist profile' : ' Profile') + '</button>';
  if (!S || S.err) { V.innerHTML = back + (S ? '<div class="empty"><p><b>Your artist profile didn’t load</b></p><p>' + esc(S.err.message) + '</p><button class="btn" id="aedretry">Try again</button></div>' : '<div class="empty">Loading…</div>'); $('#aedback').onclick = aedClose; if (S) $('#aedretry').onclick = () => { st.aedS = null; render(); }; else aedLoad(); return; }
  const d = S.d, g = d.page, sec = g.sections, cb = g.cdbg, next = S.me.artist_next, rels = S.rels, songs = [];
  rels.forEach(r => (r.songs || []).forEach(f => songs.push({ r: r.id, s: f, t: song(f), a: r.title, cover: r.cover || coverUrl(r.id) })));
  const r0 = rels.find(r => r.id === g.featured) || rels[0], heroBg = S.hero ? bgu(S.hero) + ';background-position:50% ' + g.heroPos + '%' : r0 ? bgu(r0.cover || coverUrl(r0.id)) : '';
  V.innerHTML = back + '<div class="aed"><h1 class="pf-sh">Artist profile</h1>' + (st.aedNeed && !d.artist ? '<p class="aed-warn">Give your artist profile a name, switch it on and save.</p>' : '')
    + (P.username ? '' : '<p class="aed-warn">Pick a username first (Edit profile): your Artist profile lives at /artist/your-username.</p>')
    + '<div class="acc-box"><div class="cs-row"><div><b>Artist profile</b><p>' + (d.artist_on ? 'On: anyone can open your Artist profile' + (P.username ? ' at /artist/' + esc(P.username) : '') + '.' : 'Off: you have no Artist profile. Your profile stays as it is.') + '</p></div><button class="cs-sw" id="aedon" role="switch" aria-checked="' + d.artist_on + '" aria-label="Artist profile on"></button></div>'
    + '<label class="fld aed-f">Artist name<span class="inrow"><input id="aedname" maxlength="50" value="' + esc(d.artist) + '" placeholder="The name on your releases" autocomplete="off"></span></label>'
    + '<p class="aed-note">The Store shows this name on your releases. It can change once a year.' + (next ? ' <b>Your next change: ' + esc(dateLong(next)) + '.</b>' : S.me.artist ? ' You can change it now.' : ' Your first name is free to set now.') + '</p></div>'
    + '<div class="acc-box"><b>Picture and about</b><p>The Artist profile has its own picture, bio and links. Your Social profile keeps its own: changing one never changes the other.</p>'
    + '<div class="aed-row"><span class="aed-av" id="aedav" style="' + (S.avatar ? bgu(S.avatar) : '') + '">' + (S.avatar ? '' : esc((d.artist || P.name || '?').slice(0, 1).toUpperCase())) + '</span><button class="btn ghost sm" id="aedavc">' + AI.cam + (S.avatar ? ' Change picture' : ' Add picture') + '</button>' + (S.avatar ? '<button class="btn ghost sm" id="aedavx">Remove</button>' : '') + '</div>'
    + '<label class="fld aed-f">Bio<textarea id="aedbio" maxlength="160" rows="3" placeholder="Who you are, in a few lines">' + esc(d.bio) + '</textarea></label>'
    + '<div class="two"><label class="fld aed-f">From<span class="inrow"><input id="aedloc" maxlength="30" value="' + esc(d.location) + '" placeholder="City" autocomplete="off"></span></label><label class="fld aed-f">Website<span class="inrow"><input id="aedweb" maxlength="100" value="' + esc(d.website) + '" placeholder="https://" autocomplete="off"></span></label></div>'
    + '<div class="two"><label class="fld aed-f">Instagram<span class="inrow"><input id="aedig" maxlength="80" value="' + esc(d.instagram) + '" placeholder="@name" autocomplete="off"></span></label><label class="fld aed-f">TikTok<span class="inrow"><input id="aedtt" maxlength="80" value="' + esc(d.tiktok) + '" placeholder="@name" autocomplete="off"></span></label></div></div>'
    + '<div class="acc-box"><b>Hero picture</b><p>The big picture at the top of your Artist profile. Without one, your newest cover is shown, large and blurred.</p><div class="aed-hero' + (S.hero ? '' : ' none') + '" id="aedhero" style="' + heroBg + '"><span class="aed-hn">' + esc(d.artist || P.name || '') + '</span></div>'
    + '<div class="aed-row"><button class="btn ghost sm" id="aedheroc">' + AI.cam + (S.hero ? ' Change picture' : ' Add picture') + '</button>' + (S.hero ? '<button class="btn ghost sm" id="aedherox">Remove</button>' : '') + '</div>'
    + '<div class="aed-row"><b style="flex:1 1 100%">Phone picture</b>' + (S.heroPhone ? '<span class="aed-hm" style="' + bgu(S.heroPhone) + '"></span>' : '') + '<button class="btn ghost sm" id="aedhmc">' + AI.cam + (S.heroPhone ? ' Change' : ' Add a tall picture for phones') + '</button>' + (S.heroPhone ? '<button class="btn ghost sm" id="aedhmx">Remove</button>' : '') + '</div>'
    + (S.hero ? '<label class="fld aed-f">Focus · top to bottom<input type="range" id="aedpos" min="0" max="100" step="1" value="' + g.heroPos + '" aria-label="Hero picture focus, top to bottom"></label>' : '') + '</div>'
    + '<div class="acc-box"><label class="fld">Tagline<span class="inrow"><input id="aedtag" maxlength="120" value="' + esc(g.tagline) + '" placeholder="A line under your name"></span></label>'
    + '<p class="lab">Accent colour</p><div class="aed-acc">' + ACCS.map(c => '<button class="aed-sw' + (g.accent === c ? ' on' : '') + '" data-acc="' + c + '" style="background:' + c + '" aria-label="Accent ' + c + '" aria-pressed="' + (g.accent === c) + '"></button>').join('')
    + '<label class="aed-sw aed-pick' + (g.accent && ACCS.indexOf(g.accent) < 0 ? ' on' : '') + '" title="Any colour"' + (g.accent && ACCS.indexOf(g.accent) < 0 ? ' style="background:' + g.accent + '"' : '') + '><input type="color" id="aedacc" value="' + (g.accent || '#78bcff') + '" aria-label="Any accent colour"></label><button class="chip' + (g.accent ? '' : ' on') + '" data-acc="">Theme colour</button></div></div>'
    + '<div class="acc-box"><b>Featured release</b><p>The release card under your name.</p><select class="aed-sel" id="aedfeat" aria-label="Featured release"><option value="">Newest release (automatic)</option>' + rels.map(r => '<option value="' + esc(r.id) + '"' + (g.featured === r.id ? ' selected' : '') + '>' + esc(r.title) + '</option>').join('') + '</select></div>'
    + '<div class="acc-box"><div class="cs-row"><div><b>Top Songs</b><p>' + (g.top.length ? g.top.length + ' of 10 picked, shown in this order.' : 'Automatic: the first songs of your most-owned albums. Choose up to 10 to pick them yourself.') + '</p></div><button class="btn ghost sm" id="aedtopc"' + (songs.length ? '' : ' disabled') + '>Choose</button></div>'
    + (g.top.length ? '<ol class="aed-top">' + g.top.map((x, i) => { const s = songs.find(y => y.r === x.r && y.s === x.s); return '<li><span class="aed-tc" style="' + (s ? bgu(s.cover) : '') + '"></span><span class="aed-tt"><b>' + esc(s ? s.t : song(x.s)) + '</b><small>' + esc(s ? s.a : x.r) + '</small></span><button class="ib" data-tup="' + i + '" aria-label="Move up"' + (i ? '' : ' disabled') + '>' + AI.up + '</button><button class="ib" data-tx="' + i + '" aria-label="Remove">' + I.x + '</button></li>'; }).join('') + '</ol>' : '') + '</div>'
    + '<div class="acc-box"><b>Sections</b><p>What your Artist profile shows.</p>' + [['latest', 'Latest release'], ['top', 'Top Songs'], ['albums', 'Albums, Singles & EPs'], ['cds', 'CDs'], ['about', 'About']].map(([k, l]) => '<div class="cs-row aed-sec"><span>' + l + '</span><button class="cs-sw" data-sec="' + k + '" role="switch" aria-checked="' + (sec[k] !== false) + '" aria-label="' + l + '"></button></div>').join('') + '</div>'
    + '<div class="acc-box"><b>CD Player background</b><p>Behind your CDs when people open your CD Player.</p><div class="chips aed-kind">' + [['color', 'Colour'], ['gradient', 'Gradient'], ['image', 'Picture']].map(([k, l]) => '<button class="chip' + (cb.kind === k ? ' on' : '') + '" data-kind="' + k + '" aria-pressed="' + (cb.kind === k) + '">' + l + '</button>').join('') + '</div>'
    + '<div class="aed-cdp" id="aedcdp"><span class="aed-cdd"></span></div>'
    + (cb.kind === 'image' ? '<div class="aed-row"><button class="btn ghost sm" id="aedcdc">' + AI.cam + (S.cdbg ? ' Change picture' : ' Add picture') + '</button>' + (S.cdbg ? '<button class="btn ghost sm" id="aedcdx">Remove</button>' : '') + '</div>' + (S.cdbg ? '' : '<p class="aed-note">Until you add one, the colours below are used.</p>') : '')
    + (cb.kind === 'image' && S.cdbg ? '' : '<div class="aed-cols"><label>' + (cb.kind === 'color' ? 'Colour' : 'From') + '<input type="color" id="aedc1" value="' + cb.color + '"></label>' + (cb.kind === 'color' ? '' : '<label>To<input type="color" id="aedc2" value="' + cb.color2 + '"></label>') + '</div>') + '</div>'
    + '<div class="aed-foot"><button class="btn" id="aedsave">Save</button>' + (P.username ? '<button class="btn ghost" id="aedview">View Artist profile</button>' : '') + '</div><div class="msg' + (S.msg ? ' ' + S.msg.c : '') + '" id="aedmsg" role="alert">' + esc(S.msg ? S.msg.t : '') + '</div></div>';
  aedWire(); aedCdPaint(); }
function aedCdPaint() { const el = $('#aedcdp'), S = st.aedS; if (!el || !S) return; const bg = cdBgOf({ page: S.d.page, cdbgImage: S.cdbg }); if (bg.img) el.dataset.dcno = absU(bg.img); el.style.background = bg.css; el.classList.toggle('lt', !bg.dark); }
function aedWire() { const S = st.aedS, d = S.d, g = d.page, on = (id, ev, f) => { const e = $('#' + id); if (e) e[ev] = f; };
  on('aedback', 'onclick', aedClose);
  on('aedon', 'onclick', () => { d.artist_on = !d.artist_on; $('#aedon').setAttribute('aria-checked', String(d.artist_on)); S.msg = null; });
  on('aedname', 'oninput', e => { d.artist = e.target.value; const n = V.querySelector('.aed-hn'); if (n) n.textContent = d.artist || st.prof.name || ''; });
  on('aedpos', 'oninput', e => { g.heroPos = +e.target.value; const h = $('#aedhero'); if (h) h.style.backgroundPosition = '50% ' + g.heroPos + '%'; });
  on('aedtag', 'oninput', e => { g.tagline = e.target.value; });
  on('aedbio', 'oninput', e => { d.bio = e.target.value; }); on('aedloc', 'oninput', e => { d.location = e.target.value; }); on('aedweb', 'oninput', e => { d.website = e.target.value; }); on('aedig', 'oninput', e => { d.instagram = e.target.value; }); on('aedtt', 'oninput', e => { d.tiktok = e.target.value; });
  on('aedavc', 'onclick', () => pickFile(f => aedPic('avatar', f))); on('aedavx', 'onclick', () => aedPicDel('avatar'));
  on('aedacc', 'oninput', e => { g.accent = e.target.value; const p = e.target.parentNode; p.style.background = g.accent; V.querySelectorAll('.aed-acc .on').forEach(x => x.classList.remove('on')); p.classList.add('on'); });
  on('aedfeat', 'onchange', e => { g.featured = e.target.value; });
  on('aedc1', 'oninput', e => { g.cdbg.color = e.target.value; aedCdPaint(); }); on('aedc2', 'oninput', e => { g.cdbg.color2 = e.target.value; aedCdPaint(); });
  on('aedheroc', 'onclick', () => pickFile(f => aedPic('hero', f))); on('aedherox', 'onclick', () => aedPicDel('hero')); on('aedhmc', 'onclick', () => pickFile(f => aedPic('herom', f))); on('aedhmx', 'onclick', () => aedPicDel('herom'));
  on('aedcdc', 'onclick', () => pickFile(f => aedPic('cdbg', f))); on('aedcdx', 'onclick', () => aedPicDel('cdbg'));
  on('aedtopc', 'onclick', aedTopSheet); on('aedsave', 'onclick', aedSave); on('aedview', 'onclick', () => rGo('#/artist/' + encodeURIComponent(st.prof.username)));
  V.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => { g.accent = b.dataset.acc; aedRe(); });
  V.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => { const k = b.dataset.sec; g.sections[k] = g.sections[k] === false; b.setAttribute('aria-checked', String(g.sections[k])); });
  V.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { g.cdbg.kind = b.dataset.kind; aedRe(); });
  V.querySelectorAll('[data-tup]').forEach(b => b.onclick = () => { const i = +b.dataset.tup; if (i > 0) { const t = g.top.splice(i, 1)[0]; g.top.splice(i - 1, 0, t); aedRe(); } });
  V.querySelectorAll('[data-tx]').forEach(b => b.onclick = () => { g.top.splice(+b.dataset.tx, 1); aedRe(); }); }
function aedTopSheet() { const S = st.aedS, g = S.d.page, s = $('#sheet'); s.hidden = false;
  const paint = () => { const box = s.firstChild, y = box ? box.scrollTop : 0;
    s.innerHTML = '<div class="aed-ts" role="dialog" aria-label="Top Songs"><div class="grab"></div><div class="pfe-top"><button class="btn ghost sm" id="tsauto">Automatic</button><b>Top Songs · ' + g.top.length + ' of 10</b><button class="btn sm" id="tsdone">Done</button></div>'
      + S.rels.map(r => '<h3>' + esc(r.title) + '</h3>' + (r.songs || []).map(f => { const i = g.top.findIndex(x => x.r === r.id && x.s === f); return '<button class="si aed-tsi' + (i >= 0 ? ' pick' : '') + '" data-tr="' + esc(r.id) + '" data-ts="' + esc(f) + '" aria-pressed="' + (i >= 0) + '"><span class="aed-tn">' + (i >= 0 ? i + 1 : '') + '</span><span>' + esc(song(f)) + '</span></button>'; }).join('')).join('') + '</div>';
    if (s.firstChild) s.firstChild.scrollTop = y; };
  const done = () => { s.hidden = true; s.onclick = null; aedRe(); };
  paint(); s.onclick = e => { if (e.target === s) return done(); if (e.target.closest('#tsdone')) return done(); if (e.target.closest('#tsauto')) { g.top = []; return paint(); }
    const b = e.target.closest('[data-tr]'); if (!b) return; const i = g.top.findIndex(x => x.r === b.dataset.tr && x.s === b.dataset.ts);
    if (i >= 0) g.top.splice(i, 1); else if (g.top.length >= 10) return toast('Up to 10 songs'); else g.top.push({ r: b.dataset.tr, s: b.dataset.ts }); paint(); }; }
/* the hero and the CD Player background: the picture itself (WebP or JPEG, under 3 MB), sent as it is */
async function picBlob(file, max) { const bm = await createImageBitmap(file), k = Math.min(1, max / Math.max(bm.width, bm.height)), cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(bm.width * k)); cv.height = Math.max(2, Math.round(bm.height * k));
  cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height); if (bm.close) bm.close();
  const make = (t, q) => new Promise(r => cv.toBlob(r, t, q)); let q = .86, b = null;
  for (let i = 0; i < 6; i++) { b = await make('image/webp', q); if (!b || b.type !== 'image/webp') b = await make('image/jpeg', q); if (b && b.size < 2.9e6) break; q -= .12; } return b; }
async function aedPic(kind, f) { const S = st.aedS, key = kind === 'herom' ? 'heroPhone' : kind;
  let b = null; if (kind === 'hero' || kind === 'herom' || kind === 'avatar') { const cv = await picCrop(f, kind === 'hero' ? { w: 2400, h: 900, title: 'Size your hero picture (wide screens)' } : kind === 'avatar' ? { w: 600, h: 600, round: true, title: 'Size your Artist profile picture' } : { w: 1080, h: 1350, title: 'Size your hero picture for phones' }); if (!cv) return;
    for (const q of [.86, .74, .6, .48]) { b = await new Promise(r => cv.toBlob(r, 'image/webp', q)); if (!b || b.type !== 'image/webp') b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); if (b && b.size < 2.9e6) break; } }
  toast(kind === 'cdbg' ? 'Saving the background…' : kind === 'avatar' ? 'Saving your picture…' : 'Saving your hero picture…');
  try { if (!b) b = await picBlob(f, kind === 'hero' ? 2400 : 2000); const u = auth.currentUser; if (!b) throw new Error('That picture could not be read');
    const r = await fetch('/v1/me/artist/' + kind, { method: 'PUT', headers: { Authorization: 'Bearer ' + await u.getIdToken(), 'Content-Type': b.type }, body: b }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status); S[key] = j.url || null; S.me[key] = j.url || null; apMeSet(S.me); toast(kind === 'cdbg' ? 'Background picture saved' : kind === 'avatar' ? 'Artist picture saved' : 'Hero picture saved'); }
  catch (e) { report('artist-' + kind, e); toast('Couldn’t save the picture: ' + (e.message || e)); }
  if (st.aed && st.aedS === S) aedRe(); }
async function aedPicDel(kind) { const S = st.aedS, key = kind === 'herom' ? 'heroPhone' : kind; try { await apiM('DELETE', '/v1/me/artist/' + kind); S[key] = null; S.me[key] = null; apMeSet(S.me); toast('Picture removed'); } catch (e) { toast(e.message); } if (st.aed && st.aedS === S) aedRe(); }
async function aedSave() { const S = st.aedS, d = S.d, b = $('#aedsave'), m = $('#aedmsg'), name = d.artist.trim().replace(/\\s+/g, ' '); b.disabled = true; m.className = 'msg'; m.textContent = 'Saving…'; let nameErr = null;
  if (name !== (S.me.artist || '')) { try { apMeSet(S.me = Object.assign(S.me, await apiM('PUT', '/v1/me/artist', { artist: name }))); } catch (e) { nameErr = e; } } /* the name first: a refused name (once a year) still saves the rest */
  try { const body = { artist_on: !!d.artist_on, page: d.page }, was = { bio: S.me.bio || '', location: S.me.location || '', website: S.me.website || '', instagram: S.me.instagram ? '@' + S.me.instagram : '', tiktok: S.me.tiktok ? '@' + S.me.tiktok : '' };
    Object.keys(was).forEach(k => { const v = String(d[k] || '').trim(); if (v !== was[k]) body[k] = v; }); /* only what changed is sent */
    const j = await apiM('PUT', '/v1/me/artist', body); S.me = Object.assign(S.me, j); apMeSet(S.me); d.artist = nameErr ? d.artist : (j.artist || ''); d.artist_on = !!j.artist_on; if (j.page) { d.page = Object.assign(d.page, j.page); } st.aedNeed = false;
    S.msg = nameErr ? { c: 'bad', t: nameErr.message + ' Everything else was saved.' } : { c: 'ok', t: 'Saved' }; }
  catch (e) { S.msg = { c: 'bad', t: (nameErr ? nameErr.message + ' ' : '') + e.message }; }
  if (st.aed && st.aedS === S) aedRe(); }
/* ===== bh-artist-web (end) ===== */
/* ===== bh-web-messages (start) ===== */
/* Messages on the web and the phone (owner: "social platform needs to be added to the web and mobile"). The desktop's end-to-end
   encrypted chats (index.html msg* and tg*) with the same server routes (src/messages.js), the same crypto (shared/e2e.js, put into
   this page as window.CompassE2E by src/e2e-page.js) and the same message format, so the desktop app and a browser talk to each other.
   Keys: this browser is one of your devices. IndexedDB 'compass-msg' (this site only), store 'kv': keys:<uid> = { identity, device }
   as CryptoKeys that can't be exported (the identity from the PIN backup is re-imported non-extractable before it is stored); names:,
   meta:, skeys:, known:, e2e:, ikeys: as on the desktop. Nothing secret is ever sent in plain form; the PIN backup is the shared one.
   Live: a WebSocket to the open chat (ws-ticket), and the chat list polled every 3 s while Messages shows (every 21 s elsewhere, for
   the cards that pop up on new messages). Calls (src/calls-web.js): one-to-one voice and video from a chat's header, same worker routes and
   end-to-end encrypted signaling as the desktop app. Public channels say they are not encrypted. */
var WM = null, WMJ = null, WMU = 0; /* WMJ: an invite link this page was opened with (/app?join=<code>#<key>); WMU: the badge before messages are unlocked here */
const wmE = () => window.CompassE2E;
const WIC = { lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', send: 'M4 12 20 4l-6 16-3-7z', mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', plus: 'M12 5v14M5 12h14',
  reply: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v4', fwd: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0-6 6v4', smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01', pin: 'M12 17v5M6 17h12l-2-5V4H8v8z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', copy: 'M8 8h12v12H8zM4 16V4h12', file: 'M14 3H6v18h12V7zM14 3v4h4', poll: 'M5 20V10M12 20V4M19 20v-7',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M10 2h4', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5', back: 'm15 5-7 7 7 7',
  check: 'M5 12l5 5L20 7', checks: 'M2 12l5 5L17 7M12 16l1 1 9-10', people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c1-4 4-6 7-6s6 2 7 6M16 3a4 4 0 0 1 0 8M22 21c-.5-3-2-5-4-5.5', chan: 'M3 10v4h3l7 5V5L6 10zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14',
  book: 'M6 3h12v18l-6-4-6 4z', arch: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', x: 'M6 6l12 12M18 6 6 18', play: 'M7 4.5v15l13-7.5z', pause: 'M8 5v14M16 5v14',
  down: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14', chevd: 'M6 9l6 6 6-6', link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  song: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8', fold: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20h4', mute: 'M6 16V11a6 6 0 0 1 9-5M18 11v5l2 2H8M10 20h4M3 3l18 18', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18', chat: 'M4 5h16v11H9l-5 4z' };
const wi = (k, n) => '<svg width="' + (n || 20) + '" height="' + (n || 20) + '" viewBox="0 0 24 24" fill="' + (k === 'play' ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + WIC[k] + '"/></svg>';
I.chat = wi('chat', 22);
/* ---------- The Stream (replaces Social): Feed | Stream | Communities | Messages ----------
   One tab with four parts. Feed = posts (For you, Following, Compass Picks, Suggested artists, Trending). Stream = songs only. Communities = public groups.
   Messages = the existing Messages tab. Worker: src/stream.js and src/communities.js. No backslashes or backticks here: this code sits in a template literal. */
const SI = { stream: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16M8 4v9M12 4v12M16 4v8M3 19c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0 3 1.5 4.5 0"/></svg>',
  feed: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 10h8M8 14h5M21 12a8.6 8.6 0 0 1-12.5 7.6L3 21l1.4-5.1A8.6 8.6 0 1 1 21 12z"/></svg>',
  music: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/></svg>',
  people: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 20a6.5 6.5 0 0 0-2-4.6"/></svg>',
  dollar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>' };
const STM = { sub: 'feed', feed: 'foryou', F: {}, sug: null, trend: null, songs: { row: 'new', q: '', tag: '', posts: [], next: null, loaded: false, busy: false, err: '' }, comm: { tab: 'discover', q: '', list: [], next: null, loaded: false, busy: false, err: '', cur: null, make: false }, tc: {}, last: {}, sent: {}, sentAt: 0, cfg: null, earn: null, tip: null };
const stmUsd = c => '$' + ((+c || 0) / 100).toFixed(2);

/* ---- the community badge: picture and name; tap or long-press shows the rank or role and the join date ---- */
STM.cb = {};
const stmCbDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function stmCbHTML(c, small) { if (!c || !c.slug) return ''; const t = c.label + ' · joined ' + stmCbDate(c.since);
  return '<span class="stm-cb' + (small ? ' sm' : '') + '" tabindex="0" role="button" data-stmcb="' + esc(c.slug) + '" data-tip="' + esc(c.name) + '&#10;' + esc(t) + '" aria-label="' + esc(c.name) + ', ' + esc(t) + '"><i class="stm-cbi" style="' + (c.avatar ? bgu(c.avatar) : '') + '">' + (c.avatar ? '' : esc(c.name.slice(0, 1).toUpperCase())) + '</i><b>' + esc(c.name) + '</b></span>'; }
function stmCbFor(h) { h = String(h || '').toLowerCase(); if (!h || !auth.currentUser) return ''; const v = STM.cb[h]; if (v === undefined) { STM.cb[h] = false; api('/v1/u/' + encodeURIComponent(h) + '/community').then(j => { STM.cb[h] = j.community || null; }).catch(() => { STM.cb[h] = null; }).then(() => { if (STM.cb[h] && st.uview === h) render(); }); return ''; } return v ? stmCbHTML(v) : ''; }
(function () { let tm = null; const show = b => { document.querySelectorAll('.stm-cb.open').forEach(x => { if (x !== b) x.classList.remove('open'); }); b.classList.toggle('open'); clearTimeout(tm); if (b.classList.contains('open')) tm = setTimeout(() => b.classList.remove('open'), 5000); };
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.stm-cb'); if (!b) { document.querySelectorAll('.stm-cb.open').forEach(x => x.classList.remove('open')); return; } e.preventDefault(); e.stopPropagation(); if (b.classList.contains('open') && b.dataset.stmcb) { b.classList.remove('open'); st.tab = 'stream'; STM.sub = 'comm'; st.acct = false; st.uview = null; STM.comm.cur = null; render(); stmCommOpen(b.dataset.stmcb); return; } show(b); }, true);
  document.addEventListener('contextmenu', e => { const b = e.target.closest && e.target.closest('.stm-cb'); if (b) { e.preventDefault(); show(b); } }); })();
async function stmJoin(slug, name, leave) { try { await apiM('POST', '/v1/communities/' + encodeURIComponent(slug) + '/join', leave ? { leave: true } : {}); STM.cb = {}; toast('Joined ' + (name || 'the community') + '.'); return true; }
  catch (e) { const d = e.data || {}; if (d.code === 'one_community' && d.current) { if (confirm('Leave ' + d.current.name + ' and join ' + (name || 'this community') + '? You can be in one community at a time.')) return stmJoin(slug, name, true); return false; } toast(e.message || 'Couldn’t join'); return false; } }
const stmShown = () => st.tab === 'stream' && !st.acct && !st.cset && !st.bmk && !st.artist && !st.uview && !st.open && !st.proj;
const stmMe = () => (st.prof && st.prof.username) || '';
function stmSeg() { const n = typeof wmUnreadN === 'function' ? wmUnreadN() : 0;
  return '<nav class="stm-seg" id="stm-seg" aria-label="The Stream sections">' + [['feed', 'Feed', SI.feed], ['stream', 'Stream', SI.music], ['comm', 'Communities', SI.people]].map(a => '<button class="' + (STM.sub === a[0] ? 'on' : '') + '" data-stm="sub" data-k="' + a[0] + '" aria-pressed="' + (STM.sub === a[0]) + '" aria-label="' + a[1] + '">' + a[2] + '<span>' + a[1] + '</span></button>').join('')
    + '<button data-go="messages" aria-label="Messages' + (n ? ', ' + n + ' unread' : '') + '">' + icn(I.chat, 17) + '<span>Messages</span>' + (n ? '<i class="wm-badge">' + (n > 99 ? '99+' : n) + '</i>' : '') + '</button></nav>'; }
function stmRender() {
  if (!auth.currentUser) { V.innerHTML = header('The Stream') + '<div class="signin"><h1>The Stream</h1><p>Posts, songs and communities from people on Compass Music Player.</p><button class="btn" id="si">Sign in with Google</button></div>'; $('#si').onclick = signIn; return; }
  if (!st.prof) { V.innerHTML = header('The Stream') + '<div class="empty">Loading…</div>'; if (!stmRender.busy) { stmRender.busy = true; loadProfile().catch(() => { }).then(() => { st.prof = st.prof || {}; stmRender.busy = false; if (stmShown()) render(); }); } return; }
  if (STM.sub === 'earn') { V.innerHTML = header('Earnings') + '<button class="back" data-stm="sub" data-k="feed">' + I.chevL + ' The Stream</button><div class="stm" id="stm">' + stmEarnHTML() + '</div>'; if (!STM.earn) stmEarnLoad(true); return; }
  const art = st.prof && st.prof.artist_on;
  V.innerHTML = header('The Stream', art ? '<button class="ib" data-stm="earn" aria-label="Earnings" title="Earnings">' + SI.dollar + '</button>' : '') + stmSeg() + '<div class="stm" id="stm">' + (STM.sub === 'feed' ? stmFeedHTML() : STM.sub === 'stream' ? stmSongsHTML() : stmCommHTML()) + '</div>';
  if (STM.sub === 'feed') stmFeedEnsure(); else if (STM.sub === 'stream') stmSongsEnsure(); else stmCommEnsure(); stmWaves(); }
const stmRepaint = () => { if (stmShown()) { const y = V.scrollTop; render(); V.scrollTop = y; } };
/* ---- Feed ---- */
const stmKey = () => STM.feed === 'following' ? 'following' : STM.feed === 'picks' ? 'picks' : 'foryou';
function stmPostBox(p) { return (p.pick ? '<p class="stm-pick">' + I.pin.replace('width="18" height="18"', 'width="15" height="15"') + '<b>Compass Pick</b>' + (p.pick.note ? '<span>' + esc(p.pick.note) + '</span>' : '') + '</p>' : '') + postHTML(p, { wave: true }) + stmPostX(p); }
function stmPostX(p) { const a = p.author || {}; let x = '';
  if (a.artist && a.handle && a.handle !== stmMe()) { const s = STM.sent[a.handle]; x += '<button class="stm-tip' + (s ? ' on' : '') + '" data-stm="tip" data-k="' + esc(a.handle) + '" data-post="' + esc(p.id) + '" aria-label="' + (s ? 'You tipped ' + stmUsd(s) + '. Tip again' : 'Tip ' + esc(a.name || a.handle)) + '">' + SI.dollar + '<span>' + (s ? 'You tipped ' + stmUsd(s) : 'Tip') + '</span></button>'; }
  return x ? '<div class="stm-x">' + x + '</div>' : ''; }
const stmFmt = s => !(s >= 0) || !isFinite(s) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function stmBars(id) { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } let x = (h >>> 0) || 1, v = .5; const r = () => (x = Math.imul(x ^ x >>> 15, 2246822519) >>> 0, x / 4294967296); return Array.from({ length: 56 }, () => { v = Math.max(.14, Math.min(1, v + (r() - .5) * .7)); return v; }); } /* a stable picture drawn from the post id, not from the audio */
function stmMarks(id) { const T = STM.tc[id] || [], p = MSB.posts[id], dur = (p && p.song && p.song.duration) || 1; return T.map(c => '<button class="stm-mk" style="left:' + Math.min(98, c.at / dur * 100).toFixed(1) + '%" data-stm="tcshow" data-k="' + esc(id) + '" data-id="' + esc(c.id) + '" title="' + stmFmt(c.at) + ' ' + esc(c.author.handle) + ': ' + esc(c.text) + '" aria-label="Comment at ' + stmFmt(c.at) + ' by ' + esc(c.author.handle) + ': ' + esc(c.text) + '">' + avHTML(c.author.avatar, c.author.name || c.author.handle) + '</button>').join(''); }
async function stmTcLoad(id) { if (STM.tc[id] != null || STM.tcBusy) return; STM.tcBusy = true; try { const j = await api('/v1/posts/' + encodeURIComponent(id) + '/tcomments'); STM.tc[id] = j.comments || []; } catch (e) { STM.tc[id] = []; } STM.tcBusy = false;
  document.querySelectorAll('.stm-wave[data-wave="' + id + '"] .stm-mks').forEach(m => { m.innerHTML = stmMarks(id); }); stmWaves(); }
function stmWaves() { const ids = [...document.querySelectorAll('.stm-wave[data-wave]')].map(w => w.dataset.wave).filter(id => STM.tc[id] == null); if (ids.length && !STM.tcBusy) stmTcLoad(ids[0]); }
async function stmTcAdd(id) { const i = document.getElementById('stm-tci-' + id), text = i ? i.value.trim() : ''; if (!text) return toast('Write a comment first.'); const at = MSB.id === id && MSB.a ? MSB.a.currentTime || 0 : 0;
  try { const j = await apiM('POST', '/v1/posts/' + encodeURIComponent(id) + '/tcomments', { at: Math.round(at * 10) / 10, text }); (STM.tc[id] = STM.tc[id] || []).push(j.comment); STM.tc[id].sort((a, b) => a.at - b.at); if (i) { const r = i.closest('.stm-tcrow'); if (r) r.remove(); } document.querySelectorAll('.stm-wave[data-wave="' + id + '"] .stm-mks').forEach(m => { m.innerHTML = stmMarks(id); }); }
  catch (e) { toast(e.message || 'Couldn’t add the comment'); } }
function stmPop(id, c) { document.querySelectorAll('.stm-wave[data-wave="' + id + '"] .stm-pop').forEach(e => { e.innerHTML = '<span><b>' + stmFmt(c.at) + '</b> @' + esc(c.author.handle) + ' ' + esc(c.text) + '</span>'; clearTimeout(e._t); e._t = setTimeout(() => { e.innerHTML = ''; }, 4500); }); }
setInterval(() => { if (!stmShown() || !MSB.id || !MSB.a) return; const id = MSB.id, ws = document.querySelectorAll('.stm-wave[data-wave="' + id + '"]'); if (!ws.length) return; const t = MSB.a.currentTime || 0, last = STM.last[id] == null ? t : STM.last[id]; STM.last[id] = t;
  if (t < last) return; for (const c of STM.tc[id] || []) if (c.at > last && c.at <= t) stmPop(id, c); }, 350);
/* drag the waveform to seek (a plain tap is the wseek action) */
document.addEventListener('pointerdown', e => { const bars = e.target.closest && e.target.closest('.stm-bars[data-stm="wseek"]'); if (!bars || e.button) return; const k = bars.dataset.k, p = MSB.posts[k], b = document.querySelector('.msb[data-msb="' + k + '"]'); if (!p || !b) return;
  const r = bars.getBoundingClientRect(), dur = p.song.duration || 0, x0 = e.clientX; let moved = false; const frac = ev => Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1)));
  const mv = ev => { if (!moved && Math.abs(ev.clientX - x0) < 6) return; moved = true; MSB.drag = true; const f = frac(ev); msbWaveSet(bars, f); const t = b.querySelector('.msb-t'); if (t) t.textContent = fmt(f * dur); };
  const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!moved) return; MSB.drag = false; MSB.wskip = Date.now(); msbPlay(b, frac(ev) * dur); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); });
function stmSugHTML() { const L = STM.sug; if (!L || !L.length) return ''; return '<section class="stm-card" aria-label="Suggested artists"><h3>Suggested artists</h3>' + L.map(a => '<div class="stm-sr"><button data-mention="' + esc(a.handle) + '" aria-label="' + esc(a.name || a.handle) + '">' + avHTML(a.avatar, a.name || a.handle) + '</button><div class="stm-sn"><b>' + esc(a.name || a.handle) + whoB(a, 15) + '</b><small>' + (a.mutual ? 'Followed by ' + a.mutual + (a.mutual === 1 ? ' person' : ' people') + ' you follow' : a.followers ? a.followers + (a.followers === 1 ? ' follower' : ' followers') : 'New on Compass Music Player') + '</small></div><button class="btn sm' + (a.followed ? ' ghost' : '') + '" data-stm="follow" data-k="' + esc(a.handle) + '" aria-pressed="' + !!a.followed + '">' + (a.followed ? 'Following' : 'Follow') + '</button></div>').join('') + '</section>'; }
function stmTrendHTML() { const T = STM.trend; if (!T || (!(T.tags || []).length && !(T.songs || []).length)) return ''; return '<section class="stm-card" aria-label="Trending"><h3>Trending today</h3>' + ((T.tags || []).length ? '<div class="stm-tags">' + T.tags.map(t => '<button class="stm-tag" data-stm="tag" data-k="' + esc(t.tag) + '">#' + esc(t.tag) + '<small>' + t.people + (t.people === 1 ? ' person' : ' people') + '</small></button>').join('') + '</div>' : '')
  + (T.songs || []).map((p, i) => '<div class="stm-tr"><b>' + (i + 1) + '</b>' + (msbUrl(p) ? '<button class="stm-pl" data-stm="tpl" data-k="' + esc(p.id) + '" aria-label="Play ' + esc(p.song.title) + '" title="Play">' + icn(I.play, 16) + '</button>' : '') + '<span class="stm-tt"><b>' + esc(p.song.title) + '</b><small>' + esc(p.song.artist || (p.author || {}).name || '') + ' · ' + (p.song.plays || 0) + ' plays</small></span></div>').join('') + '</section>'; }
function stmFeedHTML() { const k = stmKey(), F = STM.F[k] || {};
  const tabs = '<div class="stm-chips" role="tablist" aria-label="Feed">' + [['foryou', 'For you'], ['following', 'Following'], ['picks', 'Compass Picks']].map(a => '<button class="stm-chip' + (k === a[0] ? ' on' : '') + '" role="tab" aria-selected="' + (k === a[0]) + '" data-stm="feedtab" data-k="' + a[0] + '">' + a[1] + '</button>').join('') + '</div>';
  const ex = k === 'foryou' ? stmSugHTML() + stmTrendHTML() : k === 'picks' ? stmTrendHTML() : '';
  const empty = k === 'picks' ? 'No Compass Picks yet. Posts the Compass team picks show up here, with a short note.' : k === 'following' ? 'Your feed is quiet. Follow people to see their posts here.' : 'Nothing for you yet. Follow a few people to make it yours.';
  return tabs + ex + (F.err && !(F.posts || []).length ? '<div class="empty"><p>' + esc(F.err) + '</p></div>' : !F.loaded ? '<div class="empty">Loading…</div>' : !(F.posts || []).length ? '<div class="empty"><p>' + empty + '</p></div>' : F.posts.map(stmPostBox).join('') + (F.next ? '<div style="text-align:center;margin:14px"><button class="btn ghost" data-stm="more">Show more</button></div>' : '')); }
async function stmFeedLoad(more) { const k = stmKey(), F = STM.F[k] || (STM.F[k] = { posts: [], next: null, loaded: false, busy: false }); if (F.busy || (more && !F.next)) return; F.busy = true;
  try { const j = await api((k === 'picks' ? '/v1/stream/picks?x=1' : '/v1/feed?tab=' + k) + (more ? '&cursor=' + encodeURIComponent(F.next) : '')); F.err = ''; F.posts = more ? F.posts.concat(j.posts.filter(p => !F.posts.some(q => q.id === p.id))) : j.posts; F.next = j.next || null; } catch (e) { F.err = e.message || 'Couldn’t load the feed'; }
  F.busy = false; F.loaded = true; stmRepaint(); }
function stmFeedEnsure() { const k = stmKey(), F = STM.F[k]; if (!F || (!F.loaded && !F.busy)) stmFeedLoad(); if (STM.sug == null && !STM.sugBusy) { STM.sugBusy = true; api('/v1/stream/suggested').then(j => { STM.sug = j.artists || []; }).catch(() => { STM.sug = []; }).then(() => { STM.sugBusy = false; stmRepaint(); }); }
  if (STM.trend == null && !STM.trendBusy) { STM.trendBusy = true; api('/v1/stream/trending').then(j => { STM.trend = j; (j.songs || []).forEach(p => { MSB.posts[p.id] = p; }); }).catch(() => { STM.trend = { tags: [], songs: [] }; }).then(() => { STM.trendBusy = false; stmRepaint(); }); }
  if (!STM.sentAt) stmSentLoad(); }
async function stmSentLoad() { STM.sentAt = Date.now(); try { const j = await api('/v1/me/tips/sent'), m = {}; for (const t of j.tips || []) if (t.status === 'paid' && t.to && t.to.handle) m[t.to.handle] = (m[t.to.handle] || 0) + t.gross; STM.sent = m; stmRepaint(); } catch (e) { } }
/* ---- Tips ---- */
async function stmTipOpen(handle, post) { let C = STM.cfg; if (!C) { try { C = STM.cfg = await api('/v1/tips/config'); } catch (e) { C = { on: false, amounts: [], min: 100, max: 50000 }; } }
  STM.tip = { handle, post, amount: C.amounts[1] || 500 }; let d = document.getElementById('stm-dlg'); if (d) d.remove(); d = document.createElement('div'); d.id = 'stm-dlg'; d.className = 'stm-dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Tip @' + handle);
  d.innerHTML = '<div class="stm-db"><h3>Tip @' + esc(handle) + '</h3>' + (C.on ? '<div class="stm-amts" role="group" aria-label="Amount">' + C.amounts.map(a => '<button data-stm="tipamt" data-k="' + a + '" class="' + (a === STM.tip.amount ? 'on' : '') + '" aria-pressed="' + (a === STM.tip.amount) + '">' + stmUsd(a) + '</button>').join('') + '</div>'
    + '<label>Other amount ($)<input id="stm-tipc" type="number" inputmode="decimal" min="' + C.min / 100 + '" max="' + C.max / 100 + '" step="0.5" placeholder="' + (C.min / 100).toFixed(2) + ' to ' + (C.max / 100).toFixed(0) + '"></label><label>Message (optional)<input id="stm-tipm" maxlength="140" placeholder="Say something kind"></label><p class="stm-note">Payment is by card through Stripe, in US dollars.</p><p class="stm-err" id="stm-tipe" role="alert"></p><div class="stm-row2"><button class="btn ghost" data-stm="tipx">Cancel</button><button class="btn" data-stm="tipgo">Continue to payment</button></div>'
    : '<p class="stm-note">Tips are not available yet.</p><div class="stm-row2"><button class="btn" data-stm="tipx">Close</button></div>') + '</div>'; document.body.appendChild(d); }
async function stmTipGo() { const T = STM.tip, C = STM.cfg, c = document.getElementById('stm-tipc'), e = document.getElementById('stm-tipe'), m = document.getElementById('stm-tipm'); if (!T || !C) return; const cents = c && c.value ? Math.round(parseFloat(c.value) * 100) : T.amount;
  if (!Number.isInteger(cents) || cents < C.min || cents > C.max) { e.textContent = 'Choose an amount from ' + stmUsd(C.min) + ' to ' + stmUsd(C.max) + '.'; return; }
  try { const j = await apiM('POST', '/v1/tips/checkout', Object.assign(T.post ? { post: T.post } : { artist: T.handle }, { amount: cents, message: m ? m.value.trim() : '', from: 'web' })); if (!j.url) throw new Error('Couldn’t start the payment.'); location.href = j.url; } catch (er) { e.textContent = er.message || 'Couldn’t start the payment.'; } }
const stmTipClose = () => { const d = document.getElementById('stm-dlg'); if (d) d.remove(); };
function stmTipReturn() { let q; try { q = new URLSearchParams(location.search); } catch (e) { return; } const to = q.get('tipped') || '', setup = q.get('tipsetup') || ''; if (!to && !setup && !q.get('tipcancel')) return;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { } if (to) { toast('Thank you. Your tip to @' + to + ' was sent.'); setTimeout(stmSentLoad, 2500); } else if (setup) { st.tab = 'stream'; STM.sub = 'earn'; STM.earn = null; if (auth.currentUser) render(); } }
/* ---- earnings ---- */
async function stmEarnLoad(refresh) { try { STM.earn = { d: await api('/v1/me/tips' + (refresh ? '?refresh=1' : '')) }; } catch (e) { STM.earn = { err: e.message || 'Couldn’t load your earnings' }; } if (stmShown() && STM.sub === 'earn') render(); }
function stmEarnHTML() { const E = STM.earn; if (!E) return '<div class="empty">Loading…</div>'; if (E.err) return '<div class="empty"><p>' + esc(E.err) + '</p></div>'; const d = E.d, b = d.balance, c = d.cut;
  const s = !d.on ? 'Tips are not available yet.' : d.connect === 'ready' ? 'Payouts are on. Stripe sends your balance when it is over ' + stmUsd(b.minPayout) + '.' : d.connect === 'pending' ? 'Stripe still needs a few details before it can pay you.' : 'Connect a payout account with Stripe to receive your tips.';
  return '<div class="stm-tiles"><div><small>Available</small><b>' + stmUsd(b.available) + '</b></div><div><small>Paid out</small><b>' + stmUsd(b.paidOut) + '</b></div><div><small>Gross tips</small><b>' + stmUsd(b.gross) + '</b></div><div><small>Your share</small><b>' + stmUsd(b.net) + '</b></div></div>'
    + '<p class="stm-note">Stripe takes its fee first. Compass Music Player keeps ' + c.pct + '% of the rest' + (c.subscribed ? ' (you are on a paid plan)' : ' (' + c.paid + '% on a paid plan)') + '. You keep the remainder.</p>'
    + '<div class="stm-conn"><span class="stm-note" style="flex:1 1 200px">' + esc(s) + '</span>' + (d.on ? '<button class="btn sm' + (d.connect === 'ready' ? ' ghost' : '') + '" data-stm="getpaid">' + SI.dollar + (d.connect === 'none' ? 'Get paid' : d.connect === 'pending' ? 'Finish setup' : 'Stripe account') + '</button>' + (d.connect === 'ready' && b.available >= b.minPayout ? '<button class="btn sm" data-stm="payout">Pay out now</button>' : '') + '<button class="btn sm ghost" data-stm="earnr" aria-label="Check Stripe again">Refresh</button>' : '') + '</div>'
    + '<label class="check" style="display:flex;gap:8px;align-items:center;margin:10px 0;font-weight:700"><input type="checkbox" data-stm="accept" ' + (d.accepting ? 'checked' : '') + '> Accept tips' + (d.paused ? ' (paused by Compass)' : '') + '</label>'
    + (d.tips.length ? d.tips.map(t => '<div class="stm-tp"><b>' + stmUsd(t.gross) + '</b> from @' + esc((t.from || {}).handle || '?') + ' <small>' + esc(ago(t.created)) + (t.message ? ' · ' + esc(t.message) : '') + '</small><small>Stripe fee ' + stmUsd(t.fee) + (t.feeEstimated ? ' (estimate)' : '') + ' · Compass cut ' + stmUsd(t.cut) + ' (' + t.cutPct + '%) · <b>You get ' + stmUsd(t.net) + '</b> · ' + esc(t.status === 'paid' ? t.payout : t.status) + '</small></div>').join('') : '<div class="empty"><p>No tips yet. A Tip button shows on your posts and profile.</p></div>'); }
/* ---- Stream: songs only ---- */
function stmSongsEnsure() { const G = STM.songs; if (!G.loaded && !G.busy) stmSongsLoad(); if (STM.trend == null && !STM.trendBusy) { STM.trendBusy = true; api('/v1/stream/trending').then(j => { STM.trend = j; }).catch(() => { STM.trend = { tags: [], songs: [] }; }).then(() => { STM.trendBusy = false; stmRepaint(); }); } if (!STM.sentAt) stmSentLoad(); }
async function stmSongsLoad(more) { const G = STM.songs; if (G.busy || (more && !G.next)) return; G.busy = true; const row = G.q ? 'new' : G.row;
  try { const j = await api('/v1/stream/songs?row=' + encodeURIComponent(row) + (G.q ? '&q=' + encodeURIComponent(G.q) : '') + (G.tag && row === 'tag' ? '&tag=' + encodeURIComponent(G.tag) : '') + (more ? '&cursor=' + encodeURIComponent(G.next) : '')); G.err = ''; const ps = (j.posts || []).filter(p => p.song); G.posts = more ? G.posts.concat(ps.filter(p => !G.posts.some(q => q.id === p.id))) : ps; G.next = j.next || null; } catch (e) { G.err = e.message || 'Couldn’t load songs'; }
  G.busy = false; G.loaded = true; stmRepaint(); }
function stmSongsHTML() { const G = STM.songs, T = STM.trend || { tags: [] }, rel = (st.store || []).filter(r => r.listed !== false).slice(0, 10);
  return '<div class="stm-sq" role="search"><input id="stm-sq" value="' + esc(G.q) + '" placeholder="Search songs, artists or #tags" autocomplete="off" aria-label="Search songs"><button class="btn sm" data-stm="sq">Search</button></div>'
    + '<div class="stm-chips" role="group" aria-label="Browse">' + [['new', 'New songs'], ['trending', 'Trending'], ['picks', 'Compass Picks']].map(a => '<button class="stm-chip' + (!G.q && G.row === a[0] ? ' on' : '') + '" data-stm="row" data-k="' + a[0] + '" aria-pressed="' + (!G.q && G.row === a[0]) + '">' + a[1] + '</button>').join('') + (T.tags || []).slice(0, 6).map(t => '<button class="stm-chip' + (!G.q && G.row === 'tag' && G.tag === t.tag ? ' on' : '') + '" data-stm="row" data-k="tag:' + esc(t.tag) + '">#' + esc(t.tag) + '</button>').join('') + '</div>'
    + (rel.length && !G.q && G.row === 'new' ? '<h3 class="stm-h">New in the Store</h3><div class="stm-rels">' + rel.map(r => '<button class="stm-rel" data-stm="album" data-k="' + esc(r.id) + '"><i style="' + (r.cover ? bgu(r.cover) : '') + '"></i><b>' + esc(r.title) + '</b><small>' + esc(r.artist) + '</small></button>').join('') + '</div>' : '')
    + '<h3 class="stm-h">' + (G.q ? 'Results for “' + esc(G.q) + '”' : G.row === 'trending' ? 'Trending songs' : G.row === 'picks' ? 'Compass Picks' : G.row === 'tag' ? '#' + esc(G.tag) : 'New songs') + '</h3>'
    + (G.err && !G.posts.length ? '<div class="empty"><p>' + esc(G.err) + '</p></div>' : !G.loaded ? '<div class="empty">Loading…</div>' : !G.posts.length ? '<div class="empty"><p>' + (G.q ? 'No songs match that search.' : 'No songs here yet.') + '</p></div>' : G.posts.map(stmPostBox).join('') + (G.next ? '<div style="text-align:center;margin:14px"><button class="btn ghost" data-stm="more">Show more</button></div>' : '')); }
/* ---- Communities ---- */
function stmCommEnsure() { const C = STM.comm; if (!C.cur && !C.loaded && !C.busy) stmCommLoad(); }
async function stmCommLoad(more) { const C = STM.comm; if (C.busy || (more && !C.next)) return; C.busy = true; try { const j = await api('/v1/communities?tab=' + C.tab + (C.q ? '&q=' + encodeURIComponent(C.q) : '') + (more ? '&cursor=' + encodeURIComponent(C.next) : '')); C.err = ''; C.list = more ? C.list.concat(j.communities) : j.communities; C.next = j.next || null; } catch (e) { C.err = e.message || 'Couldn’t load communities'; } C.busy = false; C.loaded = true; stmRepaint(); }
async function stmCommOpen(slug) { const C = STM.comm; C.cur = { slug, loaded: false, posts: [], next: null, members: null }; C.make = false; stmRepaint(); let a = null, b = null, err = '';
  try { [a, b] = await Promise.all([api('/v1/communities/' + encodeURIComponent(slug)), api('/v1/communities/' + encodeURIComponent(slug) + '/posts')]); } catch (e) { err = e.message || 'Couldn’t open this community'; }
  const X = C.cur; if (!X || X.slug !== slug) return; X.loaded = true; if (err) X.err = err; else { X.d = a; X.posts = b.posts || []; X.next = b.next || null; } stmRepaint(); }
const stmCommCard = c => '<button class="stm-cc" data-stm="copen" data-k="' + esc(c.slug) + '"><span class="stm-cav" style="' + (c.avatar ? bgu(c.avatar) : '') + '">' + (c.avatar ? '' : esc(c.name.slice(0, 1).toUpperCase())) + '</span><span class="stm-cm"><b>' + esc(c.name) + (c.official ? ' <span class="stm-off">Official</span>' + whoB(c.owner, 15) : '') + '</b><small>' + esc(c.about || 'No description yet') + '</small><small>' + c.members + (c.members === 1 ? ' member' : ' members') + (c.tag ? ' · #' + esc(c.tag) : '') + '</small></span><span class="btn sm' + (c.role ? ' ghost' : '') + '" data-stm="' + (c.role ? 'copen' : 'cjoin') + '" data-k="' + esc(c.slug) + '" role="button">' + (c.role ? 'Open' : 'Join') + '</span></button>';
function stmCommHTML() { const C = STM.comm; if (C.cur) return stmCommDetail(C.cur); if (C.make) return stmCommMake();
  return '<div class="stm-sq" role="search"><input id="stm-cq" value="' + esc(C.q) + '" placeholder="Search communities" autocomplete="off" aria-label="Search communities"><button class="btn sm" data-stm="cq">Search</button><button class="btn sm" data-stm="cmake" aria-label="New community">' + SI.plus + ' New</button></div>'
    + '<div class="stm-chips" role="group" aria-label="Communities">' + [['discover', 'Discover'], ['mine', 'Joined'], ['official', 'Official']].map(a => '<button class="stm-chip' + (C.tab === a[0] ? ' on' : '') + '" data-stm="ctab" data-k="' + a[0] + '" aria-pressed="' + (C.tab === a[0]) + '">' + a[1] + '</button>').join('') + '</div>'
    + (C.err && !C.list.length ? '<div class="empty"><p>' + esc(C.err) + '</p></div>' : !C.loaded ? '<div class="empty">Loading…</div>' : !C.list.length ? '<div class="empty"><p>' + (C.tab === 'mine' ? 'You have not joined a community yet.' : 'No communities match.') + '</p></div>' : C.list.map(stmCommCard).join('') + (C.next ? '<div style="text-align:center;margin:14px"><button class="btn ghost" data-stm="more">Show more</button></div>' : '')); }
function stmCommMake() { return '<button class="back" data-stm="cback">' + I.chevL + ' Communities</button><h3 class="stm-h">New community</h3><div class="stm-f"><label>Name<input id="stm-cn" maxlength="50" autocomplete="off"></label><label>Description<textarea id="stm-ca" maxlength="300" rows="3"></textarea></label><label>Tag (optional)<input id="stm-ct" maxlength="30" placeholder="#synthwave"></label><label>Rules (optional)<textarea id="stm-cr" maxlength="1000" rows="3"></textarea></label>'
  + (st.prof && st.prof.artist_on ? '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="stm-co" style="width:auto;margin:0"> Official community for my artist profile (shows my seal)</label>' : '') + '<p class="stm-err" id="stm-ce" role="alert"></p><div class="stm-row2"><button class="btn ghost" data-stm="cback">Cancel</button><button class="btn" data-stm="cmk">Create</button></div></div>'; }
function stmCommEdit(X) { const E = X.edit, own = E.role === 'owner', pic = k => E[k + 'New'] === undefined ? E[k] : E[k + 'New'], av = pic('avatar'), bn = pic('banner');
  return '<button class="back" data-stm="cecancel">' + I.chevL + ' Back</button><h3 class="stm-h">Edit community</h3><div class="stm-f">'
    + '<div class="stm-ban" style="' + (bn ? bgu(bn) : '') + '"></div><div class="stm-row2" style="margin-top:8px"><button class="btn sm ghost" data-stm="cepic" data-k="banner">' + (bn ? 'Change banner' : 'Add a banner') + '</button>' + (bn ? '<button class="btn sm ghost" data-stm="cerm" data-k="banner">Remove banner</button>' : '') + '</div>'
    + '<div style="display:flex;align-items:center;gap:12px;margin:10px 0"><span class="stm-cav big" style="' + (av ? bgu(av) : '') + '">' + (av ? '' : esc((E.name || '?').slice(0, 1).toUpperCase())) + '</span><button class="btn sm ghost" data-stm="cepic" data-k="avatar">' + (av ? 'Change picture' : 'Add a picture') + '</button>' + (av ? '<button class="btn sm ghost" data-stm="cerm" data-k="avatar">Remove</button>' : '') + '</div>'
    + '<label>Name<input id="stm-en" maxlength="50" autocomplete="off" value="' + esc(E.name) + '"' + (own ? '' : ' disabled') + '></label><label>Description<textarea id="stm-ea" maxlength="300" rows="3">' + esc(E.about) + '</textarea></label><label>Tag (optional)<input id="stm-et" maxlength="30" placeholder="#synthwave" value="' + esc(E.tag ? '#' + E.tag : '') + '"></label><label>Rules (optional)<textarea id="stm-er" maxlength="1000" rows="3">' + esc(E.rules) + '</textarea></label>'
    + '<p class="stm-err" id="stm-ee" role="alert"></p><div class="stm-row2"><button class="btn ghost" data-stm="cecancel">Cancel</button><button class="btn" data-stm="cesave">Save</button></div>'
    + (own ? '<div style="margin-top:18px;padding-top:12px;border-top:1px solid var(--line)"><button class="btn ghost danger" data-stm="cedel">Delete community</button><p class="stm-note" style="margin:6px 0 0">Deleting removes it for everyone.</p></div>' : '') + '</div>'; }
function stmEditSync(X) { const E = X.edit, g = id => { const n = document.getElementById(id); return n ? n.value : null; }, n = g('stm-en'); if (n !== null && E.role === 'owner') E.name = n; for (const a of [['about', 'stm-ea'], ['tag', 'stm-et'], ['rules', 'stm-er']]) { const v = g(a[1]); if (v !== null) E[a[0]] = a[0] === 'tag' ? v.replace(/^#/, '') : v; } }
function stmPickImg() { return new Promise(res => { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp,image/*'; f.onchange = () => res(f.files && f.files[0] || null); f.click(); }); }
function stmCommDetail(X) { if (X.edit && X.d) return stmCommEdit(X); const back = '<button class="back" data-stm="cback">' + I.chevL + ' Communities</button>'; if (X.err) return back + '<div class="empty"><p>' + esc(X.err) + '</p></div>'; if (!X.loaded || !X.d) return back + '<div class="empty">Loading…</div>';
  const c = X.d.community, role = X.d.role, mod = role === 'owner' || role === 'mod', banned = X.d.banned;
  return back + '<div class="stm-ban" style="' + (c.banner ? bgu(c.banner) : '') + '"></div><div class="stm-ctop"><span class="stm-cav big" style="' + (c.avatar ? bgu(c.avatar) : '') + '">' + (c.avatar ? '' : esc(c.name.slice(0, 1).toUpperCase())) + '</span><div class="stm-cm"><h2>' + esc(c.name) + (c.official ? ' <span class="stm-off">Official</span>' + whoB(c.owner, 18) : '') + '</h2><small>' + c.members + (c.members === 1 ? ' member' : ' members') + (c.tag ? ' · #' + esc(c.tag) : '') + ' · by @' + esc(c.owner.handle) + '</small></div></div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' + (banned ? '<span class="stm-note">You are banned from this community</span>' : role ? (c.channel ? '<button class="btn sm" data-stm="cchat" data-k="' + esc(c.channel) + '">' + icn(I.chat, 17) + ' Chat</button>' : '') + (role === 'owner' ? '' : '<button class="btn sm ghost" data-stm="cleave" data-k="' + esc(c.slug) + '">Leave</button>') : '<button class="btn sm" data-stm="cjoin" data-k="' + esc(c.slug) + '">Join</button>') + (mod ? '<button class="btn sm ghost" data-stm="cmem" data-k="' + esc(c.slug) + '">' + SI.people + ' Members</button>' : '') + (mod ? '<button class="btn sm ghost" data-stm="cedit">Edit</button>' : '') + '</div>'
    + (c.about ? '<p class="stm-note" style="color:var(--ink)">' + mText(c.about) + '</p>' : '') + (c.rules ? '<details class="stm-rules"><summary>Rules</summary><p class="stm-note">' + esc(c.rules) + '</p></details>' : '') + (X.members ? stmMembersHTML(X, role) : '')
    + ((X.d.pinned || []).length ? '<h3 class="stm-h">Pinned</h3>' + X.d.pinned.map(p => stmPostBox(p) + (mod ? '<div class="stm-mod"><button class="btn sm ghost" data-stm="cpin" data-k="' + esc(p.id) + '" data-pin="0">Unpin</button></div>' : '')).join('') : '')
    + (role && !banned ? '<div class="stm-f" style="margin-top:12px"><textarea id="stm-cpt" rows="2" maxlength="2000" placeholder="Post to ' + esc(c.name) + '" aria-label="Post to this community"></textarea><div class="stm-row2"><button class="btn sm" data-stm="cpost">Post</button></div></div>' : '')
    + '<h3 class="stm-h">Posts</h3>' + (!X.posts.length ? '<div class="empty"><p>No posts yet.' + (role ? ' Be the first.' : ' Join to post.') + '</p></div>' : X.posts.map(p => stmPostBox(p) + (mod ? '<div class="stm-mod"><button class="btn sm ghost" data-stm="cpin" data-k="' + esc(p.id) + '" data-pin="1">Pin</button><button class="btn sm ghost danger" data-stm="cdel" data-k="' + esc(p.id) + '">Remove from community</button></div>' : '')).join('') + (X.next ? '<div style="text-align:center;margin:14px"><button class="btn ghost" data-stm="cmore">Show more</button></div>' : '')); }
const stmMembersHTML = (X, role) => '<div class="stm-mem">' + ((X.members.list || []).map(m => '<div class="stm-mr"><b>@' + esc(m.handle) + '</b>' + whoB(m, 14) + '<small>' + esc(m.label || m.role) + (m.banned ? ', banned' : '') + ' · joined ' + stmCbDate(m.since) + '</small><span style="flex:1"></span>' + (!m.banned && (role === 'owner' || m.role === 'member') ? '<button class="btn sm ghost" data-stm="crank" data-k="' + esc(m.handle) + '" data-rank="' + esc(m.rank || '') + '">Rank</button>' : '') + (role === 'owner' && !m.banned && m.role !== 'owner' ? '<button class="btn sm ghost" data-stm="ctransfer" data-k="' + esc(m.handle) + '">Make owner</button>' : '') + (m.role === 'owner' ? '' : m.banned ? '<button class="btn sm ghost" data-stm="cm" data-k="' + esc(m.handle) + '" data-a="unban">Unban</button>' : (role === 'owner' ? '<button class="btn sm ghost" data-stm="cm" data-k="' + esc(m.handle) + '" data-a="' + (m.role === 'mod' ? 'unmod' : 'mod') + '">' + (m.role === 'mod' ? 'Remove moderator' : 'Make moderator') + '</button>' : '') + '<button class="btn sm ghost" data-stm="cm" data-k="' + esc(m.handle) + '" data-a="remove">Remove</button><button class="btn sm ghost danger" data-stm="cm" data-k="' + esc(m.handle) + '" data-a="ban">Ban</button>')).join('') || '<small>Loading…</small>') + '</div>';
async function stmDo(m, p, b, ok) { try { const j = await apiM(m, p, b); return j || {}; } catch (e) { toast(e.message || 'Couldn’t do that'); return null; } }
async function stmAct(a, k, el, e) { const C = STM.comm, X = C.cur;
  switch (a) {
    case 'sub': { const again = STM.sub === k && !C.cur && !C.make; STM.sub = k; C.cur = null; C.make = false; if (again && (k === 'feed' || k === 'stream')) { /* pressing the section you are on reloads it: fresh posts, back to the top, a brief loading state */ if (k === 'feed') STM.F = {}; else STM.songs = Object.assign({}, STM.songs, { posts: [], next: null, loaded: false, busy: false }); V.scrollTop = 0; } return render(); }
    case 'earn': STM.sub = 'earn'; STM.earn = null; return render();
    case 'feedtab': STM.feed = k; V.scrollTop = 0; return render();
    case 'more': if (STM.sub === 'stream') return stmSongsLoad(true); if (STM.sub === 'comm') return stmCommLoad(true); return stmFeedLoad(true);
    case 'follow': { const x = (STM.sug || []).find(s => s.handle === k); const j = await stmDo('POST', '/v1/follow/' + encodeURIComponent(k), {}); if (j && x) { x.followed = true; STM.F = {}; stmRepaint(); toast('Following @' + k); } return; }
    case 'tag': STM.sub = 'stream'; STM.songs = Object.assign({}, STM.songs, { row: 'tag', tag: k, q: '', posts: [], next: null, loaded: false, busy: false }); return render();
    case 'tip': return stmTipOpen(k, el.dataset.post);
    case 'tipx': return stmTipClose();
    case 'tipamt': { const c = document.getElementById('stm-tipc'); if (c) c.value = ''; STM.tip.amount = +k; document.querySelectorAll('#stm-dlg .stm-amts button').forEach(b => { const on = +b.dataset.k === +k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); return; }
    case 'tipgo': return stmTipGo();
    case 'tcadd': return stmTcAdd(k);
    case 'tpl': { const p = STM.trend && (STM.trend.songs || []).find(x => x.id === k); if (!p) return; MSB.posts[k] = p; return msbPlay({ dataset: { msb: k, url: msbUrl(p) } }); } /* a Trending row: plays the song in the same player the song cards use */
    case 'tcopen': { const m = el.closest('.msb-m'); if (!m) return; const old = m.querySelector('.stm-tcrow'); if (old) { old.remove(); return; } const p = MSB.posts[k], pos = MSB.id === k && MSB.a ? MSB.a.currentTime || 0 : 0, d = document.createElement('div'); d.className = 'stm-tcrow';
      d.innerHTML = '<input id="stm-tci-' + esc(k) + '" maxlength="140" placeholder="Comment at ' + stmFmt(pos) + '" aria-label="Comment on this moment of ' + esc(p ? p.song.title : 'the song') + '" data-tcin="' + esc(k) + '"><button class="btn sm" data-stm="tcadd" data-k="' + esc(k) + '">Comment</button>'; m.appendChild(d); const i = d.querySelector('input'); if (i) i.focus(); return; }
    case 'tcshow': { const c = (STM.tc[k] || []).find(x => x.id === el.dataset.id); if (c) { stmPop(k, c); const b = document.querySelector('.msb[data-msb="' + k + '"]'); if (b) msbPlay(b, Math.max(0, c.at - 1)); } return; }
    case 'wseek': { if (MSB.wskip && Date.now() - MSB.wskip < 400) return; const p = MSB.posts[k], b = document.querySelector('.msb[data-msb="' + k + '"]'), r = el.getBoundingClientRect(); if (!p || !b || !r.width || !e) return; return msbPlay(b, Math.max(0, Math.min(p.song.duration || 0, (e.clientX - r.left) / r.width * (p.song.duration || 0)))); }
    case 'getpaid': { const j = await stmDo('POST', '/v1/me/tips/connect', { from: 'web' }); if (j && j.url) location.href = j.url; return; }
    case 'payout': { const j = await stmDo('POST', '/v1/me/tips/payout', {}); if (j) toast(j.sent ? 'Payout sent: ' + stmUsd(j.amount) : j.skipped || 'Nothing to pay out'); return stmEarnLoad(true); }
    case 'earnr': STM.earn = null; render(); return;
    case 'accept': { const j = await stmDo('POST', '/v1/me/tips/settings', { on: !!el.checked }); if (!j) el.checked = !el.checked; return; }
    case 'sq': { const i = document.getElementById('stm-sq'); STM.songs = Object.assign({}, STM.songs, { q: i ? i.value.trim() : '', posts: [], next: null, loaded: false, busy: false }); return render(); }
    case 'row': { const t = String(k).indexOf('tag:') === 0; STM.songs = Object.assign({}, STM.songs, { q: '', row: t ? 'tag' : k, tag: t ? k.slice(4) : '', posts: [], next: null, loaded: false, busy: false }); return render(); }
    case 'album': { st.tab = 'store'; st.open = k; return render(); }
    case 'ctab': C.tab = k; C.list = []; C.loaded = false; C.next = null; return render();
    case 'cq': { const i = document.getElementById('stm-cq'); C.q = i ? i.value.trim() : ''; C.list = []; C.loaded = false; C.next = null; return render(); }
    case 'cmake': C.make = true; return render();
    case 'cback': C.cur = null; C.make = false; C.loaded = false; C.list = []; return render();
    case 'copen': return stmCommOpen(k);
    case 'cjoin': { const cc = C.list.find(x => x.slug === k) || (C.cur && C.cur.d && C.cur.d.community); if (!await stmJoin(k, cc && cc.name)) return; if (C.cur && C.cur.slug === k) return stmCommOpen(k); C.loaded = false; C.list = []; return stmCommLoad(); }
    case 'cleave': { if (!confirm('Leave this community?')) return; const j = await stmDo('POST', '/v1/communities/' + encodeURIComponent(k) + '/leave', {}); if (j) stmCommOpen(k); return; }
    case 'cchat': st.tab = 'messages'; st.acct = false; render(); toast('Open the channel @' + k + ' from New message, then Join a channel.'); return;
    case 'cmk': { const g = id => (document.getElementById(id) || {}).value || '', er = document.getElementById('stm-ce'); const body = { name: g('stm-cn').trim(), about: g('stm-ca').trim(), tag: g('stm-ct').trim(), rules: g('stm-cr').trim(), official: !!(document.getElementById('stm-co') || {}).checked }; const mk = b => apiM('POST', '/v1/communities', b); let j = null; try { j = await mk(body); } catch (x) { const d = x.data || {}; if (d.code === 'one_community' && d.current && confirm('Leave ' + d.current.name + ' and start ' + (body.name || 'a new community') + '? You can be in one community at a time.')) { try { j = await mk(Object.assign({}, body, { leave: true })); } catch (y) { if (er) er.textContent = y.message || 'Couldn’t make it'; return; } } else { if (er) er.textContent = x.message || 'Couldn’t make it'; return; } } STM.cb = {}; C.make = false; return stmCommOpen(j.community.slug); }
    case 'cpost': { const t = document.getElementById('stm-cpt'), text = t ? t.value.trim() : ''; if (!text || !X) return toast('Write something first.'); const j = await stmDo('POST', '/v1/posts', { text, community: X.d.community.id }); if (j && j.post) { X.posts.unshift(j.post); stmRepaint(); } return; }
    case 'cmore': { try { const j = await api('/v1/communities/' + encodeURIComponent(X.slug) + '/posts?cursor=' + encodeURIComponent(X.next)); X.posts = X.posts.concat(j.posts); X.next = j.next || null; stmRepaint(); } catch (x) { } return; }
    case 'cdel': { if (!confirm('Remove this post from the community? It stays on its author’s profile.')) return; const j = await stmDo('DELETE', '/v1/communities/' + encodeURIComponent(X.slug) + '/posts/' + encodeURIComponent(k)); if (j) { X.posts = X.posts.filter(p => p.id !== k); stmRepaint(); } return; }
    case 'cpin': { const j = await stmDo('POST', '/v1/communities/' + encodeURIComponent(X.slug) + '/pins', { post: k, pin: el.dataset.pin === '1' }); if (j) stmCommOpen(X.slug); return; }
    case 'cedit': { const c = X && X.d && X.d.community; if (!c) return; X.edit = { role: X.d.role, name: c.name, about: c.about || '', tag: c.tag || '', rules: c.rules || '', avatar: c.avatar, banner: c.banner }; return stmRepaint(); }
    case 'cecancel': if (X) X.edit = null; return stmRepaint();
    case 'cepic': { stmEditSync(X); const f = await stmPickImg(); if (!f || !X.edit) return; const av = k === 'avatar', cv = await picCrop(f, av ? { w: 600, h: 600, round: true, title: 'Size the community picture' } : { w: 1500, h: 500, title: 'Size the community banner' }); if (!cv || !X.edit) return; try { X.edit[k + 'New'] = picOut(cv, av ? 900 * 1024 : 1.2e6); } catch (x) { return toast('That picture is too big'); } return stmRepaint(); }
    case 'cerm': stmEditSync(X); X.edit[k + 'New'] = null; return stmRepaint();
    case 'cesave': { stmEditSync(X); const E = X.edit, c = X.d.community, er = document.getElementById('stm-ee'), body = {}; if (E.role === 'owner' && E.name.trim() !== c.name) body.name = E.name.trim(); if (E.about.trim() !== (c.about || '')) body.about = E.about.trim(); if (E.rules.trim() !== (c.rules || '')) body.rules = E.rules.trim(); if (E.tag.trim() !== (c.tag || '')) body.tag = E.tag.trim();
      for (const q of ['avatar', 'banner']) if (E[q + 'New'] !== undefined) body[q] = E[q + 'New'] === null ? null : { data: E[q + 'New'] };
      if (!Object.keys(body).length) { X.edit = null; return stmRepaint(); } try { await apiM('PUT', '/v1/communities/' + encodeURIComponent(X.slug), body); } catch (x) { if (er) er.textContent = x.message || 'Couldn’t save the changes.'; return; } STM.cb = {}; toast('Community saved.'); return stmCommOpen(X.slug); }
    case 'cedel': { stmEditSync(X); if (!confirm('Delete ' + X.edit.name + '? It disappears for everyone and its members are released. Posts remain on their authors’ profiles.')) return; const j = await stmDo('DELETE', '/v1/communities/' + encodeURIComponent(X.slug)); if (!j) return; STM.cb = {}; toast('Community deleted.'); C.cur = null; C.make = false; C.loaded = false; C.list = []; return render(); }
    case 'cmem': { X.members = { list: [] }; stmRepaint(); try { const j = await api('/v1/communities/' + encodeURIComponent(X.slug) + '/members'); X.members = { list: j.members || [] }; } catch (x) { X.members = { list: [] }; } return stmRepaint(); }
    case 'crank': { const cur = el.dataset.rank || ''; const v = prompt('Rank for @' + k + ' (up to 24 characters, like Producer). Leave it empty to clear.', cur); if (v === null) return; const j = await stmDo('POST', '/v1/communities/' + encodeURIComponent(X.slug) + '/members/' + encodeURIComponent(k), { action: 'rank', rank: v.trim() }); if (j) { STM.cb = {}; return stmAct('cmem', X.slug, el); } return; }
    case 'ctransfer': { if (!confirm('Make @' + k + ' the owner? You become a moderator.')) return; const j = await stmDo('POST', '/v1/communities/' + encodeURIComponent(X.slug) + '/transfer', { handle: k }); if (j) { STM.cb = {}; stmCommOpen(X.slug); } return; }
    case 'cm': { const act = el.dataset.a; if ((act === 'ban' || act === 'remove') && !confirm((act === 'ban' ? 'Ban' : 'Remove') + ' @' + k + '?')) return; const j = await stmDo('POST', '/v1/communities/' + encodeURIComponent(X.slug) + '/members/' + encodeURIComponent(k), { action: act }); if (j) return stmAct('cmem', X.slug, el); return; }
  } }
document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-stm]'); if (!t) return; if (t.matches('input[type="checkbox"]')) return; e.preventDefault(); stmAct(t.dataset.stm, t.dataset.k, t, e); });
document.addEventListener('change', e => { const t = e.target; if (t && t.dataset && t.dataset.stm === 'accept') stmAct('accept', null, t, e); });
document.addEventListener('keydown', e => { const t = e.target; if (!(t instanceof Element)) return; if (e.key === 'Enter') { if (t.dataset && t.dataset.tcin) { e.preventDefault(); stmTcAdd(t.dataset.tcin); } else if (t.id === 'stm-sq') { e.preventDefault(); stmAct('sq'); } else if (t.id === 'stm-cq') { e.preventDefault(); stmAct('cq'); } } if (e.key === 'Escape') stmTipClose(); });
stmTipReturn();
const WM_EMO = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🙏', '🎧'], WM_EMO_RE = /^\\p{Extended_Pictographic}[\\p{Extended_Pictographic}‍️\\u{1F3FB}-\\u{1F3FF}]{0,7}$/u, WM_MAXRX = 3;
const WM_TTL = [[0, 'Off'], [864e5, '1 day'], [7 * 864e5, '1 week']], WM_INV = [[3600e3, '1 hour'], [864e5, '1 day'], [7 * 864e5, '1 week'], [0, 'Never']];
const WM_FOLD = [['all', 'All'], ['personal', 'Personal'], ['groups', 'Groups'], ['channels', 'Channels'], ['unread', 'Unread']];
const WM_MAXF = 25 * 1024 * 1024 - 64 * 1024, WM_AUD = /\\.(mp3|m4a|aac|wav|flac|ogg|opus|aiff?)$/i; /* the server takes 25 MB of ciphertext; encryption adds 16 bytes a megabyte */
const WM_PHONE = () => !matchMedia('(min-width: 900px)').matches;

/* ---------- keys on this device ---------- */
const WDB = { open() { return this.p = this.p || new Promise((res, rej) => { const r = indexedDB.open('compass-msg', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => { this.p = null; rej(r.error); }; }); },
  async get(k) { const d = await this.open(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async put(k, v) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); } };
const wmSave = (k, v) => { if (WM) WDB.put(k + ':' + WM.uid, v).catch(() => {}); };
const wmSame = (a, b) => !!a && !!b && a.sign.x === b.sign.x && a.sign.y === b.sign.y && a.ecdh.x === b.ecdh.x && a.ecdh.y === b.ecdh.y;
/* the identity stays usable on this device but can no longer be exported from it (a script on this page can use it, not copy it) */
const wmLock = async k => wmE().importKeys(await wmE().exportKeys(k), { extractable: false });
const wmDevName = () => { const ua = navigator.userAgent || '', b = /Edg\\//.test(ua) ? 'Edge' : /Firefox\\//.test(ua) ? 'Firefox' : /Chrome\\//.test(ua) ? 'Chrome' : /Safari\\//.test(ua) ? 'Safari' : 'browser'; return 'Compass Music Player · ' + (THEME_DEV ? 'phone' : 'web') + ' (' + b + ')'; };
async function wmInit(force) {
  const u = auth.currentUser; if (!u || !wmE()) return; if (WM && WM.uid === u.uid && !force && WM.st !== 'err') return;
  wmSockClose();
  WM = { uid: u.uid, st: 'busy', box: 'inbox', folder: 'all', chats: [], reqs: [], msgs: {}, keys: {}, plain: new Map(), names: {}, skeys: {}, known: {}, changed: {}, meta: {}, e2eSeen: {}, metaN: {}, metaT: {}, ikeys: {}, imgs: {}, files: {}, people: {}, drafts: {}, reply: {}, editing: {}, pend: {}, open: null, since: 0, n: 0, prefs: null };
  wmPaint();
  try {
    const r = await apiM('GET', '/v1/msg/identity'), server = r.identity; WM.banned = r.banned ? r.bannedText || 'Your account can’t send messages.' : null; const local = await WDB.get('keys:' + u.uid).catch(() => null); WM.server = server;
    const got = await Promise.all(['names', 'skeys', 'known', 'meta', 'e2e', 'metan', 'ikeys'].map(k => WDB.get(k + ':' + u.uid).then(v => v || {}).catch(() => ({}))));
    [WM.names, WM.skeys, WM.known, WM.meta, WM.e2eSeen, WM.metaN, WM.ikeys] = got;
    if (!server) { WM.st = 'new'; return wmPaint(); }
    if (local && local.identity && wmSame(local.identity.pub, server)) { WM.id = local.identity; WM.dev = local.device; await wmDevice(); return wmReady(); }
    await wmBackupInfo(); WM.st = WM.backup.exists && !WM.backup.locked ? 'pin' : 'locked'; wmPaint();
  } catch (e) { if (WM) { WM.st = 'err'; WM.err = e.message || String(e); wmPaint(); } }
}
function wmReady() { WM.st = 'ready'; WM.busyText = ''; wmPaint(); wmRefresh(true).then(() => { if (WMJ) wmJoinLook(WMJ); }); }
async function wmBackupInfo() { WM.backup = await apiM('GET', '/v1/msg/backup').catch(() => ({ exists: false })); }
/* this browser as a device of the account: made once, certified by the identity, registered (again) with the server */
async function wmDevice() {
  const E = wmE();
  for (let i = 0; i < 2; i++) {
    if (!WM.dev) WM.dev = await E.createDevice();
    try { await apiM('POST', '/v1/msg/devices', Object.assign({}, WM.dev.pub, { cert: await E.certifyDevice(WM.id, WM.dev.pub), name: wmDevName() })); await WDB.put('keys:' + WM.uid, { identity: WM.id, device: WM.dev }); return; }
    catch (e) { if (i === 0 && /taken|signed by/i.test(e.message || '')) { WM.dev = null; continue; } throw e; } /* removed elsewhere: a new device */
  }
}
async function wmSetup(pin) {
  const E = wmE(); WM.st = 'busy'; WM.busyText = 'Making your keys…'; wmPaint();
  try {
    const id = await E.createIdentity(WM.uid); await apiM('POST', '/v1/msg/identity', { ecdh: id.pub.ecdh, sign: id.pub.sign, reset: !!WM.resetting });
    WM.busyText = 'Saving the PIN backup…'; wmPaint(); let bad = null;
    try { await apiM('PUT', '/v1/msg/backup', await E.createPinBackup(id, pin)); } catch (e) { bad = e; }
    WM.id = await wmLock(id); WM.server = id.pub; WM.dev = null; await wmDevice(); WM.resetting = false;
    if (bad) toast('Messages are on, but the PIN backup didn’t save: ' + (bad.message || 'try again later')); else toast('Encrypted messages are on');
    wmReady();
  } catch (e) { WM.st = 'new'; WM.pinErr = e.message || String(e); wmPaint(); }
}
async function wmRestore(pin) {
  const E = wmE(), B = WM.backup || {}; WM.st = 'busy'; WM.busyText = 'Checking your PIN…'; wmPaint();
  try {
    const v = await E.pinVerifier(pin, B.vsalt, B.iter); let r;
    try { r = await apiM('POST', '/v1/msg/backup/unlock', { verifier: v }); }
    catch (e) { await wmBackupInfo(); WM.st = WM.backup.locked ? 'locked' : 'pin'; WM.pinErr = WM.backup.locked ? 'Too many wrong PINs. The backup is locked.' : 'That PIN isn’t right. ' + wmPl(WM.backup.triesLeft, 'try', 'tries') + ' left.'; return wmPaint(); }
    const id = await E.openPinBackup(pin, r); if (!wmSame(id.pub, WM.server)) throw new Error('This backup is from older keys. Reset your message keys to start again.');
    WM.id = await wmLock(id); WM.dev = null; await wmDevice(); WM.pinErr = ''; toast('Your messages are unlocked on this ' + (THEME_DEV ? 'phone' : 'browser')); wmReady();
  } catch (e) { WM.st = 'pin'; WM.pinErr = e.message || String(e); wmPaint(); }
}

/* ---------- small helpers ---------- */
const wmPl = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');
const wmChat = id => WM ? WM.chats.concat(WM.reqs).find(c => c.id === id) || null : null;
const wmAdmin = c => !!c && (c.role === 'owner' || c.role === 'admin');
const wmMulti = c => !!c && (c.kind === 'group' || c.kind === 'channel');
const wmCanPost = c => !!c && (c.kind !== 'channel' || wmAdmin(c));
const wmCanPin = c => !!c && (!wmMulti(c) || wmAdmin(c));
const wmPub = c => !!c && c.kind === 'channel' && !!c.public;
const wmOther = c => (c.members || []).find(x => x.uid !== WM.uid) || {};
const wmAct = c => Math.max(c.last ? c.last.at : 0, c.created || 0);
const wmSt = id => WM.msgs[id] || (WM.msgs[id] = { list: [], ver: 0, more: false, loaded: false, pending: [] });
const wmMsg = (chatId, id) => { const s = WM.msgs[chatId]; return s && s.list.find(x => x.id === id); };
const wmP = m => m && WM.plain.get(m.id + ':' + m.ver);
const wmFmt = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const wmBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const wmTime = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const wmDay = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? 'Today' : new Date(n - 864e5).toDateString() === d.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }); };
const wmTtlName = t => (WM_TTL.find(x => x[0] === t) || [0, 'Off'])[1];
const wmName = c => c.kind === 'self' ? 'Saved Messages' : wmPub(c) ? (c.title || '@' + c.handle) : c.kind === 'channel' ? (WM.names[c.id] || 'Private channel') : c.kind === 'group' ? (WM.names[c.id] || (c.members || []).filter(x => x.uid !== WM.uid).map(x => x.handle ? '@' + x.handle : 'someone').join(', ') || 'Group') : (h => h ? ((WM.people[h] || {}).name || '@' + h) : 'Someone')(wmOther(c).handle);
const wmWho = (c, uid) => { if (uid === WM.uid) return 'You'; const x = (c && c.members || []).find(y => y.uid === uid), h = x && x.handle; return h ? ((WM.people[h] || {}).name || '@' + h) : c && c.kind === 'channel' ? wmName(c) : 'Someone'; };
function wmPerson(h) { if (!h || WM.people[h]) return; WM.people[h] = { handle: h }; api('/v1/u/' + encodeURIComponent(h)).then(j => { if (!WM) return; WM.people[h] = j.profile || { handle: h }; wmPaintList(); wmPaintHead(); }).catch(() => {}); }
function wmAv(c, cls) { cls = 'wm-av' + (cls ? ' ' + cls : '');
  if (c.kind === 'self') return '<span class="' + cls + ' grp">' + wi('book', 22) + '</span>';
  const ph = wmPhoto(c); if (ph) return '<span class="' + cls + ' grp" style="background-image:url(\\'' + ph + '\\')"></span>';
  if (wmMulti(c)) return '<span class="' + cls + ' grp">' + wi(c.kind === 'channel' ? 'chan' : 'people', 22) + '</span>';
  const h = wmOther(c).handle, p = h ? WM.people[h] || {} : {}; return avHTML(p.avatar, p.name || h || '?', cls); }
/* a group's photo: an encrypted attachment that doesn't expire; its key is in the newest meta message (a public channel's is public) */
function wmPhoto(c) { if (!c.photo || !c.photo.att) return null;
  const ref = c.public ? (c.photo.ref ? Object.assign({}, c.photo.ref, { id: c.photo.att }) : null) : (WM.meta[c.id] && WM.meta[c.id].photo && WM.meta[c.id].photo.id === c.photo.att ? WM.meta[c.id].photo : null); if (!ref) return null;
  const u = WM.imgs[ref.id]; if (u && !/^(busy|gone)$/.test(u)) return u; if (!u) wmImg(ref, c.id).then(() => { wmPaintList(); wmPaintHead(); }); return null; }
/** May this device send a public channel's messages unencrypted? true: yes; false: encrypt; null: refuse (it was encrypted before). */
function wmPlainOk(c) { if (!c) return false; if (!wmPub(c)) { if (!WM.e2eSeen[c.id]) { WM.e2eSeen[c.id] = 1; wmSave('e2e', WM.e2eSeen); } return false; } return WM.e2eSeen[c.id] ? null : true; }

/* ---------- what a message says, checked field by field (the desktop's msgParse) ---------- */
const wmRefOk = f => !!f && typeof f === 'object' && typeof f.id === 'string' && /^[A-Za-z0-9_-]{16,40}$/.test(f.id) && typeof f.k === 'string' && f.size >= 0 && f.cs > 0 && typeof f.hash === 'string';
const wmAudType = (t, name) => /^audio\\/[\\w.+-]{1,40}$/.test(t || '') ? t : ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff' })[((String(name || '').match(/\\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase()] || 'audio/mpeg';
function wmFileRef(f) { if (!wmRefOk(f)) return null; return { id: f.id, k: f.k, size: +f.size, cs: +f.cs, hash: f.hash, kind: 'file', type: /^[\\w.+-]{1,40}\\/[\\w.+-]{1,80}$/.test(f.type || '') ? f.type : 'application/octet-stream', name: String(f.name || 'File').replace(/[\\u0000-\\u001f\\\\/:*?"<>|]/g, '_').slice(0, 200) || 'File' }; }
function wmAudRef(f) { if (!wmRefOk(f)) return null; return { id: f.id, k: f.k, size: +f.size, cs: +f.cs, hash: f.hash, kind: 'audio', type: wmAudType(f.type, f.name), name: String(f.name || 'Song').replace(/[\\u0000-\\u001f]/g, '').slice(0, 200), dur: f.dur > 0 ? +f.dur : null }; }
function wmVoiceRef(v) { const f = wmFileRef(Object.assign({}, v, { name: 'Voice message' })); if (!f) return null; return Object.assign(f, { kind: 'voice', type: /^audio\\/(webm|ogg|mp4)/.test(v.type || '') ? String(v.type).slice(0, 60) : 'audio/webm', dur: v.dur > 0 ? Math.min(3600, +v.dur) : null, wave: Array.isArray(v.wave) ? v.wave.slice(0, 64).map(x => Math.max(0, Math.min(100, x | 0))) : [] }); }
function wmImgRef(p) { const f = wmFileRef(Object.assign({}, p, { name: 'photo' })); return f ? Object.assign(f, { kind: 'img', type: /^image\\/(webp|jpeg|png)$/.test(p.type) ? p.type : 'image/webp', w: +p.w || 0, h: +p.h || 0 }) : null; }
function wmParse(kind, j) {
  j = j && typeof j === 'object' ? j : {}; const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  const out = { kind, text: s(j.text, 20000), img: j.img ? wmImgRef(j.img) : null, file: j.file && j.file.kind === 'file' ? wmFileRef(j.file) : wmAudRef(j.file), name: typeof j.name === 'string' ? j.name.slice(0, 80) : null };
  if (j.reply && typeof j.reply.id === 'string') out.reply = { id: s(j.reply.id, 64), sender: s(j.reply.sender, 128), snippet: s(j.reply.snippet, 160) };
  if (j.fwd && typeof j.fwd === 'object') out.fwd = { name: typeof j.fwd.name === 'string' ? j.fwd.name.slice(0, 80) : null, at: +j.fwd.at || null };
  if (j.voice) out.voice = wmVoiceRef(j.voice);
  if (j.poll && typeof j.poll.q === 'string' && Array.isArray(j.poll.opts)) out.poll = { q: s(j.poll.q, 300), opts: j.poll.opts.slice(0, 10).map(o => s(o, 100)), multi: !!j.poll.multi };
  if (j.nf) out.nf = true;
  if (kind === 'react') { out.hidden = true; out.react = { to: s(j.to, 64), e: WM_EMO_RE.test(s(j.e, 16)) ? j.e : '', on: j.on !== false }; } /* an emoji, never text */
  if (kind === 'vote') { out.hidden = true; out.vote = { to: s(j.to, 64), opts: Array.isArray(j.opts) ? j.opts.filter(i => Number.isInteger(i) && i >= 0 && i < 10).slice(0, 10) : [] }; }
  if (kind === 'meta') { out.hidden = true; out.about = s(j.about, 500); out.photo = j.photo ? wmImgRef(j.photo) : null; }
  return out;
}
function wmPreview(p) { if (!p) return ''; if (p.deleted) return 'Message deleted'; if (p.bad) return 'Couldn’t decrypt this message';
  return (p.fwd ? 'Forwarded: ' : '') + (p.text || (p.voice ? 'Voice message' + (p.voice.dur ? ' (' + wmFmt(p.voice.dur) + ')' : '') : p.poll ? 'Poll: ' + p.poll.q : p.file ? (p.file.kind === 'file' ? 'File: ' + p.file.name : 'Audio: ' + p.file.name) : p.img ? 'Photo' : '')); }

/* ---------- keys of a chat, senders, decrypting ---------- */
async function wmKeys(chatId, fresh) {
  let k = WM.keys[chatId]; if (k && !fresh && Date.now() - k.at < 60e3) return k;
  const r = await apiM('GET', '/v1/msg/chats/' + chatId + '/keys'); k = Object.assign(await wmE().verifiedRecipients(r), { list: r, at: Date.now() }); WM.keys[chatId] = k;
  let ch = false; for (const m of r.members) if (m.identity && m.uid !== WM.uid) { const was = WM.known[m.uid]; if (was && was !== m.identity.sign.x) WM.changed[m.uid] = true; if (was !== m.identity.sign.x) { WM.known[m.uid] = m.identity.sign.x; ch = true; } }
  if (ch) wmSave('known', WM.known); return k; }
async function wmSender(m) {
  let k = await wmKeys(m.chatId); if (k.senders.has(m.device)) return k.senders.get(m.device);
  k = await wmKeys(m.chatId, true); if (k.senders.has(m.device)) return k.senders.get(m.device);
  const r = await apiM('GET', '/v1/msg/keys/' + encodeURIComponent(m.sender)).catch(() => null); if (!r) return null; /* someone who has left the chat */
  const d = (r.devices || []).find(x => x.id === m.device); if (d && r.identity && r.identity.id === '@' + m.sender && await wmE().verifyDevice(r.identity, d, d.cert)) { k.senders.set(d.id, d); return d; }
  return null; }
async function wmOpen(m) {
  const key = m.id + ':' + m.ver; if (WM.plain.has(key)) return WM.plain.get(key);
  let out; const E = wmE();
  if (m.kind === 'tomb' || m.deleted) out = { deleted: true };
  else try {
    const sender = await wmSender(m); if (!sender) throw new Error('Unknown sender');
    const c = wmChat(m.chatId), plain = wmPub(c) && !m.wrapped && !m.idWrapped && !m.skey;
    const useId = !m.wrapped && !!m.idWrapped, me = useId ? WM.id : WM.dev, msg = Object.assign({}, m, { wrapped: m.wrapped || m.idWrapped });
    if (m.kind === 'skey') { const rec = await E.acceptSenderKey({ me, msg, sender }); WM.skeys[m.chatId + '|' + rec.device + '|' + rec.keyId] = rec; wmSave('skeys', WM.skeys); out = { hidden: true }; }
    else {
      let pt; if (plain) pt = await E.openPlain({ msg: m, sender });
      else if (m.skey && m.skey.n != null && !msg.wrapped) { const rec = WM.skeys[m.chatId + '|' + m.device + '|' + m.skey.keyId]; if (!rec) throw new Error('No sender key'); pt = await E.groupDecrypt({ record: rec, msg: m, sender }); }
      else pt = await E.decryptMessage({ me, msg, sender });
      const j = JSON.parse(E.text(pt)); if (plain && j.k !== m.kind) throw new Error('Kind changed'); /* the kind is signed inside a plain message */
      out = wmParse(m.kind, j);
      if (m.kind === 'meta') {
        if (out.name && (!WM.names[m.chatId + ':at'] || WM.names[m.chatId + ':at'] <= m.seq)) { WM.names[m.chatId] = out.name; WM.names[m.chatId + ':at'] = m.seq; wmSave('names', WM.names); }
        const was = WM.meta[m.chatId]; if (!was || (was.at || 0) <= m.seq) { WM.meta[m.chatId] = { about: out.about || '', photo: out.photo || null, at: m.seq }; wmSave('meta', WM.meta); }
      }
    }
  } catch (e) { out = { bad: true }; }
  WM.plain.set(key, out); return out; }

/* ---------- the chat list ---------- */
async function wmRefresh(full) {
  if (!WM || WM.st !== 'ready' || WM.listBusy) return; WM.listBusy = true;
  try {
    const dev = encodeURIComponent(WM.dev.id), since = full ? 0 : WM.since, both = full || WM.n++ % 4 === 0 || WM.box === 'requests';
    const [a, q] = await Promise.all([apiM('GET', '/v1/msg/chats?box=inbox&device=' + dev + (since ? '&since=' + since : '')).catch(e => ({ err: e })), both ? apiM('GET', '/v1/msg/chats?box=requests&device=' + dev).catch(e => ({ err: e })) : null]);
    if (a.err && /Register this device/i.test(a.err.message || '')) await wmDevice().catch(() => {});
    if (a.chats) { for (const c of a.chats) wmPlainOk(c);
      if (full) WM.chats = a.chats.slice(); else for (const c of a.chats) { const i = WM.chats.findIndex(x => x.id === c.id); if (i >= 0) WM.chats[i] = c; else WM.chats.push(c); }
      WM.reqs = WM.reqs.filter(x => !a.chats.some(c => c.id === x.id)); WM.chats.sort((x, y) => y.updated - x.updated); WM.since = a.now - 3000; }
    if (q && q.chats) WM.reqs = q.chats;
    const all = WM.chats.concat(WM.reqs);
    for (const c of all) if (c.last) await wmOpen(c.last).catch(() => {});
    wmNotify();
    for (const c of all) { wmPerson(wmOther(c).handle); if (c.kind === 'group') (c.members || []).slice(0, 60).forEach(x => wmPerson(x.handle)); }
    for (const c of all) if ((c.kind === 'group' || (c.kind === 'channel' && !c.public)) && !WM.names[c.id] && !(WM.msgs[c.id] && WM.msgs[c.id].loaded)) await wmLoad(c.id).catch(() => {}); /* its name is in an encrypted message */
    for (const c of all) if ((c.kind === 'group' || (c.kind === 'channel' && !c.public)) && !WM.meta[c.id]) await wmMetaFetch(c).catch(() => {});
    if (full || !WM.prefs) { wmPrefsLoad().catch(() => {}); apiM('GET', '/v1/msg/settings').then(r => { if (WM) WM.fwdNobody = r.fwd === 'nobody'; }).catch(() => {}); }
    wmMetaCheck();
    const o = WM.open && wmChat(WM.open), s = o && WM.msgs[o.id];
    if (o && s && o.ver > s.ver) await wmLoad(o.id);
    else if (o && a.chats && a.chats.some(c => c.id === o.id)) { const ce = $('#wm-c'); if (ce && ce.dataset.chat !== wmConvKey(o)) wmPaintConv(); else { wmPaintHead(); wmPaintBody(); wmPaintPins(); } }
    else if (WM.open && !o && full) { WM.open = null; wmPaint(); } /* removed from it, or it was deleted */
  } finally { if (WM) WM.listBusy = false; }
  wmPaintList(); wmBadge();
}
const wmConvKey = c => c.id + ':' + c.state + ':' + wmCanPost(c) + ':' + (wmCanPost(c) ? '' : c.muted);
async function wmLoad(chatId, older) {
  const s = wmSt(chatId); if (s.busy) return; s.busy = true;
  try {
    const dev = encodeURIComponent(WM.dev.id), first = !s.loaded || older, minSeq = s.list.length ? s.list[0].seq : 1e15; let r;
    try { r = await apiM('GET', '/v1/msg/chats/' + chatId + '/messages?device=' + dev + '&' + (first ? 'before=' + (older ? minSeq : 1e15) + '&limit=80' : 'after=' + s.ver + '&limit=200')); }
    catch (e) { if (!s.loaded) s.err = e.message || 'Couldn’t load messages'; return; }
    for (const m of r.messages) { await wmOpen(m); const i = s.list.findIndex(x => x.id === m.id); if (i >= 0) s.list[i] = m; else s.list.push(m); }
    if (r.hidden && r.hidden.length) { const h = new Set(r.hidden); s.list = s.list.filter(x => !h.has(x.id)); } /* deleted for me, on another of my devices too */
    if (r.views) for (const m of s.list) if (r.views[m.id] != null) m.views = r.views[m.id];
    s.list.sort((a, b) => a.seq - b.seq); s.pending = (s.pending || []).filter(p => !s.list.some(x => x.id === p.id));
    if (first && !older) { s.ver = Math.max(s.ver, r.ver || 0); s.more = !!r.more; } else if (older) s.more = !!r.more; else s.ver = Math.max(s.ver, r.ver || 0, ...r.messages.map(x => x.ver));
    s.loaded = true; s.err = null;
  } finally { s.busy = false; }
  if (WM.open === chatId) { if (older) WM.keepPos = true; wmPaintHead(); wmPaintBody(); wmRead(chatId); wmPaintPins(); }
}
function wmRead(chatId) {
  const s = WM.msgs[chatId], c = WM.chats.find(x => x.id === chatId); if (!s || !s.list.length || document.hidden || !wmShown() || WM.open !== chatId) return;
  const top = s.list[s.list.length - 1].seq; if (c && c.unread === 0 && (c.lastRead || 0) >= top) return; if (s.readAt >= top) return; s.readAt = top;
  if (c) { c.unread = 0; c.lastRead = top; } apiM('POST', '/v1/msg/chats/' + chatId + '/read', { seq: top }).then(() => { wmPaintList(); wmBadge(); }).catch(() => {}); }

/* ---------- sending: encrypted for every member device (or, with { id }, an edit). A public channel's are signed, not encrypted,
   and only ever in a chat this device never saw as encrypted. ---------- */
async function wmSend(chatId, body, atts, opt) {
  const E = wmE(), c = wmChat(chatId), kind = body.kind || 'msg', pl = Object.assign({}, body), plain = wmPlainOk(c), editId = opt && opt.id; delete pl.kind;
  if (plain === null) throw new Error('This chat was end-to-end encrypted and now says it is public. Compass Music Player won’t send anything unencrypted to it.');
  if (WM.fwdNobody && kind === 'msg') pl.nf = 1; if (plain) pl.k = kind;
  for (let i = 0; i < 2; i++) {
    let env;
    if (plain) env = await E.signPlain({ chatId, id: editId, kind, from: WM.dev, plaintext: JSON.stringify(pl) });
    else { const K = await wmKeys(chatId, i > 0); env = await E.encryptMessage({ chatId, id: editId, from: WM.dev, to: K.recipients, kind, plaintext: JSON.stringify(pl) }); }
    try { const r = await apiM('POST', '/v1/msg/chats/' + chatId + '/messages' + (editId ? '/' + editId + '/edit' : ''), Object.assign({ id: env.id, device: WM.dev.id, kind: env.kind, ct: env.ct, sig: env.sig }, plain ? { plain: true } : { keys: env.keys }, atts && atts.length ? { atts } : {}));
      WM.plain.set(env.id + ':' + r.ver, wmParse(kind, pl)); return Object.assign({ id: env.id }, r); }
    catch (e) { if (i || !/changed|Encrypt again|Register this device/i.test(e.message || '')) throw e; if (/Register this device/i.test(e.message)) await wmDevice(); }
  } }
async function wmTok() { return 'Bearer ' + await auth.currentUser.getIdToken(); }
async function wmPut(chatId, blob, q) { const r = await fetch('/v1/msg/chats/' + encodeURIComponent(chatId) + '/att' + (q || ''), { method: 'PUT', headers: { Authorization: await wmTok(), 'Content-Type': 'application/octet-stream' }, body: blob }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Couldn’t upload it (' + r.status + ')'); return j; }
async function wmUp(chatId, bytes, q) { const x = await wmE().encryptAttachment(bytes), j = await wmPut(chatId, x.blob, q); return Object.assign({ id: j.att }, x.ref); }
async function wmRaw(chatId, att) { const r = await fetch('/v1/msg/chats/' + encodeURIComponent(chatId) + '/att/' + encodeURIComponent(att), { headers: { Authorization: await wmTok() } }); if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Couldn’t download it'); } return new Uint8Array(await r.arrayBuffer()); }
async function wmAttBytes(chatId, ref) { return wmE().decryptAttachment(await wmRaw(chatId, ref.id), ref); }
async function wmSendNow() {
  const chatId = WM.open, t = $('#wm-text'), text = ((t && t.value) || '').trim(), pend = WM.pend[chatId], ed = WM.editing[chatId]; if (!chatId) return;
  if (ed) { if (!text && !ed.keep) return; delete WM.editing[chatId]; WM.drafts[chatId] = ''; if (t) { t.value = ''; wmGrow(t); } wmPaintBar();
    try { await wmSend(chatId, Object.assign({}, ed.body, { text }), null, { id: ed.id }); await wmLoad(chatId); toast('Message edited'); } catch (e) { toast(e.message || 'Couldn’t edit it'); } return; }
  if (!text && !pend) return;
  const rp = wmTakeReply(chatId), s = wmSt(chatId), tmp = { id: 'tmp' + Date.now(), text, pend: pend ? (pend.kind === 'img' ? 'Photo' : pend.name) : null, at: Date.now() };
  s.pending.push(tmp); WM.drafts[chatId] = ''; delete WM.pend[chatId]; if (t) { t.value = ''; wmGrow(t); } wmPaintBody(true); wmPaintPend();
  try {
    let atts = null; const extra = {};
    if (pend) { const up = await wmUp(chatId, new Uint8Array(await pend.blob.arrayBuffer())); atts = [up.id];
      if (pend.kind === 'img') { extra.img = Object.assign(up, { type: pend.type, w: pend.w, h: pend.h }); WM.imgs[up.id] = pend.url; }
      else { extra.file = Object.assign(up, { kind: pend.kind, type: pend.type, name: pend.name }, pend.kind === 'audio' && pend.dur ? { dur: Math.round(pend.dur * 10) / 10 } : {}); WM.files[up.id] = { blob: pend.blob, url: pend.url }; } }
    if (rp) extra.reply = rp;
    const sent = await wmSend(chatId, Object.assign({ text }, extra), atts); tmp.id = sent.id; await wmLoad(chatId);
  } catch (e) { tmp.failed = e.message || 'Not sent'; wmPaintBody(); toast(tmp.failed); }
  wmRefresh(); }

/* ---------- attachments: pictures, any file, songs, voice ---------- */
async function wmImg(img, chatId) {
  if (!img || (WM.imgs[img.id] && WM.imgs[img.id] !== 'gone')) return; if (WM.imgs[img.id] === 'gone' && Date.now() - ((WM.imgFail || {})[img.id] || 0) < 15e3) return; WM.imgs[img.id] = 'busy';
  try { const bytes = await wmAttBytes(chatId || WM.open, img), url = URL.createObjectURL(new Blob([bytes], { type: /^image\\/(webp|jpeg|png|gif)$/.test(img.type) ? img.type : 'image/webp' })); WM.imgs[img.id] = url;
    document.querySelectorAll('.wm-img[data-k="' + img.id + '"]').forEach(b => { b.innerHTML = '<img src="' + url + '" alt="Picture">'; b.classList.remove('busy'); }); }
  catch (e) { WM.imgs[img.id] = 'gone'; (WM.imgFail = WM.imgFail || {})[img.id] = Date.now(); document.querySelectorAll('.wm-img[data-k="' + img.id + '"]').forEach(b => { b.classList.remove('busy'); b.textContent = /expired/i.test(e.message || '') ? 'This picture expired' : 'Picture unavailable'; }); } }
async function wmPrepPic(f) { const bm = await createImageBitmap(f), k = Math.min(1, 2048 / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bm, 0, 0, w, h); if (bm.close) bm.close(); let b = null;
  for (const q of [0.86, 0.74, 0.6]) { b = await new Promise(r => cv.toBlob(r, 'image/webp', q)); if (!b || b.type !== 'image/webp') b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); if (b && b.size < 3e6) break; }
  if (!b) throw new Error('Couldn’t read that picture'); return { kind: 'img', blob: b, type: b.type, w, h, url: URL.createObjectURL(b), name: 'Photo', size: b.size }; }
const wmDur = url => new Promise(res => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(isFinite(a.duration) ? a.duration : null); a.onerror = () => res(null); a.src = url; setTimeout(() => res(null), 4000); });
async function wmAttach(f) { if (!f || !WM || !WM.open) return; const id = WM.open;
  if (/^image\\/(jpeg|png|webp|gif|heic|heif|avif)/.test(f.type)) { try { WM.pend[id] = await wmPrepPic(f); } catch (e) { return toast('Couldn’t read that picture'); } return wmPaintPend(); }
  if (f.size > WM_MAXF) return toast('Files sent in a chat can be up to 25 MB.'); if (!f.size) return toast('That file is empty');
  const url = URL.createObjectURL(f), aud = /^audio\\//.test(f.type) || WM_AUD.test(f.name || '');
  WM.pend[id] = { kind: aud ? 'audio' : 'file', blob: f, name: f.name || (aud ? 'Song' : 'File'), type: aud ? wmAudType(f.type, f.name) : f.type || 'application/octet-stream', size: f.size, url, dur: aud ? await wmDur(url) : null }; wmPaintPend(); const t = $('#wm-text'); if (t) t.focus(); }
function wmPickFile() { const i = document.createElement('input'); i.type = 'file'; i.id = 'wm-file'; i.hidden = true; document.body.appendChild(i); i.onchange = () => { const f = i.files && i.files[0]; i.remove(); if (f) wmAttach(f); }; i.click(); setTimeout(() => { if (i.isConnected) i.remove(); }, 300000); }
/* a song from your cloud library: its MP3 streaming copy when there is one (phones play it; it's smaller), encrypted and sent like any song */
async function wmSongSheet() { wmSheet('<p class="wm-p">Loading your library…</p>', 'Send a song');
  if (!st.cloud) await loadCloud().catch(() => { st.cloud = { cols: [], tracks: [] }; });
  const T = (st.cloud.tracks || []).filter(t => t.title && (st.have || {})[tkey(t)] !== false).slice(0, 400);
  wmSheet(T.length ? '<div class="wm-pick">' + T.map(t => '<button class="si" data-wm="songsend" data-k="' + esc(t.id) + '">' + wi('song') + '<span>' + esc(t.title) + '</span></button>').join('') + '</div>' : '<p class="wm-p">No songs in your cloud library yet. Songs you upload from Compass Music Player on your computer show here.</p>', 'Send a song from your library'); }
async function wmSongSend(id) { const t = (st.cloud.tracks || []).find(x => x.id === id); if (!t || !WM.open) return; wmClose(); const chat = WM.open; ptoast('Getting ' + t.title + ' ready…');
  try { const k = tkey(t); await plinks([k]); const r = await fetch(st.plinks[k]); if (!r.ok) throw new Error('This song isn’t in your cloud'); const b = await r.blob(); if (b.size > WM_MAXF) throw new Error('This song is over 25 MB. Share it from your cloud instead.');
    const mp3 = /mpeg/.test(b.type) || !/^audio\\//.test(b.type) && /\\.mp3$/i.test(st.plinks[k].split('?')[0]), ext = mp3 ? 'mp3' : t.ext || 'wav', url = URL.createObjectURL(b);
    WM.pend[chat] = { kind: 'audio', blob: b, name: t.title + '.' + ext, type: mp3 ? 'audio/mpeg' : wmAudType(b.type, '.' + ext), size: b.size, url, dur: t.dur || await wmDur(url) }; if (WM.open === chat) wmPaintPend(); }
  catch (e) { toast(e.message || 'Couldn’t get that song'); } }
function wmFileById(id) { for (const v of WM.plain.values()) { if (v && v.file && v.file.id === id) return v.file; if (v && v.voice && v.voice.id === id) return v.voice; } return null; }
const wmChatOfAtt = id => { for (const c of Object.keys(WM.msgs)) for (const m of WM.msgs[c].list) { const p = wmP(m); if (p && ((p.file && p.file.id === id) || (p.voice && p.voice.id === id))) return c; } return WM.open; };
async function wmFileGet(id) { const f = wmFileById(id); if (!f) throw new Error('Unavailable'); const have = WM.files[id]; if (have && have.url) return have;
  WM.files[id] = 'busy'; wmAudPaint(id);
  try { const bytes = await wmAttBytes(wmChatOfAtt(id), f), blob = new Blob([bytes], { type: f.type }); WM.files[id] = { blob, url: URL.createObjectURL(blob) }; wmAudPaint(id); return WM.files[id]; }
  catch (e) { WM.files[id] = 'gone'; wmAudPaint(id); setTimeout(() => { if (WM && WM.files[id] === 'gone') delete WM.files[id]; }, 15e3); throw e; } }
const WA = { a: new Audio(), id: null, speed: 1 }; WA.a.preload = 'auto';
async function wmPlay(id) {
  if (WA.id === id && WA.a.src) { if (WA.a.paused) { if (!A.paused) A.pause(); WA.a.play().catch(() => toast('Couldn’t play this')); } else WA.a.pause(); return; }
  let g; try { g = await wmFileGet(id); } catch (e) { return toast(/expired/i.test(e.message || '') ? 'This expired. Files sent in chats last one week.' : 'Couldn’t open this'); }
  const was = WA.id, f = wmFileById(id); WA.a.pause(); WA.id = id; WA.a.src = g.url; WA.a.playbackRate = WA.a.defaultPlaybackRate = f && f.kind === 'voice' ? WA.speed : 1; if (was) wmAudPaint(was); if (!A.paused) A.pause(); WA.a.play().catch(() => toast('Couldn’t play this')); }
['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata'].forEach(ev => WA.a.addEventListener(ev, () => { if (!WA.id || !WM) return; if (ev === 'ended') WA.a.currentTime = 0; wmAudPaint(WA.id); }));
A.addEventListener('play', () => { if (!WA.a.paused) WA.a.pause(); });
async function wmSaveFile(id) { const f = wmFileById(id); if (!f) return; let g; try { g = await wmFileGet(id); } catch (e) { return toast(/expired/i.test(e.message || '') ? 'This file expired. Files sent in chats last one week.' : 'Couldn’t download this file'); }
  const a = document.createElement('a'); a.href = g.url; a.download = f.kind === 'voice' ? 'Voice message.' + (/mp4/.test(f.type) ? 'm4a' : /ogg/.test(f.type) ? 'ogg' : 'webm') : f.name; document.body.appendChild(a); a.click(); a.remove(); toast('Saved ' + a.download); }
/* voice messages: tap the microphone to record (MediaRecorder: Opus in WebM, or AAC in MP4 on iPhone), then Send or Cancel */
async function wmRecStart() {
  if (WM.rec || WM.recBusy || !WM.open) return; const chatId = WM.open; WM.recBusy = true; let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { WM.recBusy = false; return toast('Compass Music Player can’t use the microphone. Allow it for this site in your browser’s settings.'); }
  WM.recBusy = false; const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!type) { stream.getTracks().forEach(t => t.stop()); return toast('Recording isn’t available in this browser'); }
  const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 }), R = WM.rec = { rec, stream, type, chunks: [], t0: Date.now(), chatId };
  rec.ondataavailable = e => { if (e.data && e.data.size) R.chunks.push(e.data); }; rec.onstop = () => wmRecDone(R); rec.start(200);
  R.tick = setInterval(() => { const t = $('#wm-rect'); if (t) t.textContent = wmFmt((Date.now() - R.t0) / 1000); if (Date.now() - R.t0 > 15 * 60e3) wmRecStop(true); }, 250); wmPaintBar(); }
function wmRecStop(send) { const R = WM && WM.rec; if (!R) return; R.cancel = !send; clearInterval(R.tick); try { R.rec.stop(); } catch (e) { wmRecDone(R); } }
async function wmRecDone(R) {
  if (R.done) return; R.done = true; if (WM.rec === R) WM.rec = null; R.stream.getTracks().forEach(t => t.stop()); wmPaintBar();
  const held = (Date.now() - R.t0) / 1000; if (R.cancel) return toast('Voice message cancelled'); if (held < 0.6) return toast('That was too short to send');
  const base = R.type.split(';')[0], blob = new Blob(R.chunks, { type: base }); let wave = [], dur = held;
  try { const ac = new (window.AudioContext || window.webkitAudioContext)(), buf = await ac.decodeAudioData(await blob.arrayBuffer()); if (buf.duration && isFinite(buf.duration)) dur = buf.duration; wave = wmWave(buf.getChannelData(0), 48); ac.close(); } catch (e) { }
  const s = wmSt(R.chatId), tmp = { id: 'tmp' + Date.now(), text: '', pend: 'Voice message', at: Date.now() }; s.pending.push(tmp); if (WM.open === R.chatId) wmPaintBody(true);
  try { const up = await wmUp(R.chatId, new Uint8Array(await blob.arrayBuffer())), voice = { id: up.id, k: up.k, size: up.size, cs: up.cs, hash: up.hash, type: R.type, dur: Math.round(dur * 10) / 10, wave };
    WM.files[up.id] = { url: URL.createObjectURL(blob), blob }; const rp = wmTakeReply(R.chatId);
    const sent = await wmSend(R.chatId, Object.assign({ voice }, rp ? { reply: rp } : {}), [up.id]); tmp.id = sent.id; await wmLoad(R.chatId); }
  catch (e) { tmp.failed = e.message || 'Not sent'; if (WM.open === R.chatId) wmPaintBody(); toast(tmp.failed); }
  wmRefresh(); }
function wmWave(d, n) { const out = [], step = Math.max(1, Math.floor(d.length / n)); let max = 0; for (let i = 0; i < n; i++) { let s = 0; const a = i * step, b = Math.min(d.length, a + step); for (let j = a; j < b; j++) s += d[j] * d[j]; const v = Math.sqrt(s / Math.max(1, b - a)); out.push(v); if (v > max) max = v; } return out.map(v => Math.round(max ? 10 + 90 * v / max : 10)); }

/* ---------- reacting, voting, replying, editing, deleting, pinning, jumping, forwarding ---------- */
function wmTally(s) { const rx = {}, votes = {};
  for (const m of s.list) { const p = wmP(m); if (!p) continue;
    if (p.react && p.react.to && p.react.e) { const r = rx[p.react.to] || (rx[p.react.to] = new Map()), z = r.get(p.react.e) || new Set(); if (p.react.on) z.add(m.sender); else z.delete(m.sender); if (z.size) r.set(p.react.e, z); else r.delete(p.react.e); }
    if (p.vote && p.vote.to) (votes[p.vote.to] || (votes[p.vote.to] = new Map())).set(m.sender, p.vote.opts); }
  return { rx, votes }; }
async function wmReact(chatId, id, e) { const s = WM.msgs[chatId]; if (!s) return; const r = wmTally(s).rx[id], had = !!(r && r.get(e) && r.get(e).has(WM.uid));
  if (!had && r && [...r.values()].filter(z => z.has(WM.uid)).length >= WM_MAXRX) return toast('You can add up to ' + WM_MAXRX + ' reactions to a message');
  await wmSend(chatId, { kind: 'react', to: id, e, on: !had }); await wmLoad(chatId); }
async function wmVote(chatId, id, i, clear) { const s = WM.msgs[chatId], p = wmP(wmMsg(chatId, id)); if (!p || !p.poll) return; const cur = (wmTally(s).votes[id] || new Map()).get(WM.uid) || [];
  const opts = clear ? [] : p.poll.multi ? (cur.includes(i) ? cur.filter(x => x !== i) : cur.concat([i]).sort()) : [i]; if (!clear && !p.poll.multi && cur.length === 1 && cur[0] === i) return;
  await wmSend(chatId, { kind: 'vote', to: id, opts }); await wmLoad(chatId); }
function wmReplyStart(id) { const m = wmMsg(WM.open, id), p = wmP(m); if (!m || !p) return; delete WM.editing[WM.open]; WM.reply[WM.open] = { id, sender: m.sender, snippet: wmPreview(p).slice(0, 140) }; wmPaintBar(); const t = $('#wm-text'); if (t) t.focus(); }
function wmTakeReply(chatId) { const r = WM.reply[chatId]; if (r) { delete WM.reply[chatId]; wmPaintBar(); } return r || null; }
function wmEditStart(id) { const m = wmMsg(WM.open, id), p = wmP(m); if (!m || !p) return; delete WM.reply[WM.open]; const body = {};
  for (const k of ['img', 'file', 'voice', 'reply', 'fwd']) if (p[k]) body[k] = p[k]; WM.editing[WM.open] = { id, body, p, keep: !!(p.img || p.file) };
  const t = $('#wm-text'); if (t) { t.value = p.text || ''; WM.drafts[WM.open] = t.value; wmGrow(t); t.focus(); } wmPaintBar(); }
async function wmDelete(chatId, id, forAll) {
  await apiM('POST', '/v1/msg/chats/' + chatId + '/messages/' + id + '/' + (forAll ? 'delete' : 'hide'), {});
  if (!forAll) { const s = WM.msgs[chatId]; if (s) s.list = s.list.filter(x => x.id !== id); wmPaintBody(); toast('Deleted for you'); } else { await wmLoad(chatId); toast('Deleted for everyone'); } wmRefresh(); }
async function wmPin(chatId, id, pin) { const r = await apiM('POST', '/v1/msg/chats/' + chatId + '/pins', { message: id, pin }); const c = wmChat(chatId); if (c) c.pins = r.pins; wmPaintPins(); wmPaintBody(); toast(pin ? 'Pinned' : 'Unpinned'); }
async function wmJump(id) { const chatId = WM.open, s = WM.msgs[chatId]; if (!s) return; let n = 0;
  while (!s.list.some(x => x.id === id) && s.more && n++ < 15) await wmLoad(chatId, true);
  if (!s.list.some(x => x.id === id)) return toast('That message isn’t here anymore'); WM.jumpTo = id; wmPaintBody(); }
async function wmForward(srcChat, id, targets) {
  const m = wmMsg(srcChat, id), p = wmP(m), src = wmChat(srcChat); if (!m || !p || p.deleted || p.bad) return;
  const name = p.fwd ? p.fwd.name : p.nf ? null : src && src.kind === 'channel' ? wmName(src) : m.sender === WM.uid ? (st.prof && st.prof.username ? '@' + st.prof.username : null) : (h => h ? '@' + h : null)(((src && src.members || []).find(x => x.uid === m.sender) || {}).handle);
  let ok = 0;
  for (const to of targets) {
    try { const atts = [], body = { text: p.text || '', fwd: { name, at: m.at } }, again = async ref => { const raw = await wmRaw(srcChat, ref.id), j = await wmPut(to, new Blob([raw])); atts.push(j.att); return Object.assign({}, ref, { id: j.att }); }; /* still encrypted, same key */
      if (p.img) body.img = await again(p.img); if (p.file) body.file = await again(p.file); if (p.voice) body.voice = await again(p.voice); if (p.poll) body.poll = p.poll;
      await wmSend(to, body, atts); ok++; } catch (e) { toast(e.message || 'Couldn’t forward it'); } }
  if (ok) toast(ok === 1 ? 'Forwarded' : 'Forwarded to ' + ok + ' chats'); wmRefresh(); if (targets.includes(WM.open)) wmLoad(WM.open); }

/* ---------- starting chats; Saved Messages; groups and channels ---------- */
async function wmStart(handle) {
  const h = String(handle || '').trim().replace(/^@/, '').toLowerCase(), err = t => { const e = $('#wm-err'); if (e) e.textContent = t; else toast(t); };
  if (!/^[a-z0-9_.]{2,20}$/.test(h)) return err('Type a username, like @name'); if (st.prof && h === st.prof.username) return err('That’s you');
  let r; try { r = await apiM('POST', '/v1/msg/chats', { kind: 'dm', with: '@' + h }); }
  catch (e) { return err(/not set up/i.test(e.message || '') ? '@' + h + ' hasn’t turned on messages yet' : /Select a recipient/i.test(e.message || '') ? '@' + h + ' doesn’t exist' : e.message || 'Couldn’t start the chat'); }
  const c = r.chat; if (!WM.chats.some(x => x.id === c.id)) WM.chats.unshift(c); wmPerson(h); wmClose(); WM.box = 'inbox'; wmOpenChat(c.id); }
async function wmSaved() { let c = WM.chats.find(x => x.kind === 'self'); if (!c) { const r = await apiM('POST', '/v1/msg/chats', { kind: 'self' }); c = r.chat; if (!WM.chats.some(x => x.id === c.id)) WM.chats.unshift(c); } WM.box = 'inbox'; wmOpenChat(c.id); }
async function wmGroup() {
  const name = (($('#wm-gname') || {}).value || '').trim().slice(0, 60), who = (WM.gsel || []).slice(); if (!who.length) { $('#wm-err').textContent = 'Add at least one person'; return; }
  let r; try { r = await apiM('POST', '/v1/msg/chats', { kind: 'group', members: who.map(x => '@' + x) }); } catch (e) { $('#wm-err').textContent = e.message || 'Couldn’t make the group'; return; }
  const c = r.chat; WM.chats.unshift(c); wmClose(); WM.gsel = [];
  if (name) { WM.names[c.id] = name; wmSave('names', WM.names); await wmMetaSend(c.id, { name }).catch(() => {}); }
  const sk = (r.skipped || []).map(x => x.who).filter(Boolean); if (sk.length) toast('Not added: ' + sk.join(', ') + ' (no messages, not allowed or unknown)');
  WM.box = 'inbox'; wmOpenChat(c.id); }
async function wmMakeChannel() {
  const name = (($('#wm-cname') || {}).value || '').trim(), about = (($('#wm-cabout') || {}).value || '').trim(), pub = !!(($('#wm-cpub') || {}).checked), handle = (($('#wm-chandle') || {}).value || '').trim().replace(/^@/, ''), err = t => { $('#wm-err').textContent = t; };
  if (!name) return err('Name the channel'); if (pub && !/^[a-z][a-z0-9_]{4,31}$/i.test(handle)) return err('Pick a username: 5 to 32 letters, digits or _, starting with a letter');
  let r; try { r = await apiM('POST', '/v1/msg/chats', pub ? { kind: 'channel', public: true, handle, title: name, about } : { kind: 'channel', public: false }); } catch (e) { return err(e.message || 'Couldn’t make the channel'); }
  const c = r.chat; WM.chats.unshift(c); wmClose();
  if (!pub) { WM.names[c.id] = name; wmSave('names', WM.names); await wmMetaSend(c.id, { name, about }).catch(() => {}); }
  WM.box = 'inbox'; wmOpenChat(c.id); toast(pub ? 'Public channel made: @' + c.handle : 'Private channel made. Invite people with a link (channel info).'); }
/** "compass:join/<code>#<key>", ".../app?join=<code>#<key>", "compass:channel/<handle>" or "@handle" */
function wmParseLink(s) { s = String(s || '').trim(); let m = s.match(/join[\\/=]([A-Za-z0-9_-]{8,40})(?:#([A-Za-z0-9_-]{20,60}))?/); if (m) return { code: m[1], key: m[2] || null };
  m = s.match(/(?:channel\\/|^@)([A-Za-z0-9_]{5,32})$/) || s.match(/^([A-Za-z][A-Za-z0-9_]{4,31})$/); return m ? { handle: m[1] } : null; }
const wmLink = (code, key) => location.origin + '/app?join=' + code + (key ? '#' + key : '');
async function wmJoinLook(s) { WMJ = null; const L = typeof s === 'string' ? wmParseLink(s) : s, J = WM.join = { busy: true };
  wmJoinPaint(); if (!L) { J.busy = false; J.err = 'Paste an invite link or a channel’s @username'; return wmJoinPaint(); }
  try { const r = await apiM('GET', L.code ? '/v1/msg/join/' + L.code : '/v1/msg/channels/' + encodeURIComponent(L.handle)); J.link = L; J.card = r.card;
    if (L.key && r.card.preview) { try { const E = wmE(), pv = r.card.preview; J.name = JSON.parse(E.text(await E.decryptAttachment(E.unb64u(pv.blob), Object.assign({}, pv, { k: L.key })))); } catch (e) { } } }
  catch (e) { J.err = e.message || 'Couldn’t open that link'; }
  J.busy = false; wmJoinPaint(); }
function wmJoinPaint() { const J = WM.join || {}, c = J.card; let h;
  if (J.busy) h = '<p class="wm-p"><span class="wm-spin"></span> Opening the link…</p>';
  else if (!c) h = '<div class="wm-form"><label class="wm-lab" for="wm-jl">Invite link or channel @username</label><input class="wm-in" id="wm-jl" autocomplete="off" placeholder="Paste the link"><p class="wm-err" id="wm-err">' + esc(J.err || '') + '</p><button class="btn wm-main" data-wm="joinlook">Open</button></div>';
  else { const nm = c.public ? (c.title || '@' + c.handle) : (J.name && J.name.name) || (c.kind === 'channel' ? 'Private channel' : 'Group');
    h = '<div class="wm-jc"><span class="wm-av big grp">' + wi(c.kind === 'channel' ? 'chan' : 'people', 30) + '</span><h2>' + esc(nm) + '</h2><p>' + esc(c.kind === 'channel' ? wmPl(c.count, 'subscriber') : wmPl(c.count, 'member')) + (c.public ? ' · Public channel, not end-to-end encrypted' : ' · End-to-end encrypted') + '</p>'
      + ((c.about || (J.name && J.name.about)) ? '<p class="wm-p">' + esc(c.about || J.name.about) + '</p>' : '') + '<p class="wm-err" id="wm-err">' + esc(J.err || '') + '</p>'
      + (c.member ? '<button class="btn wm-main" data-wm="joingo">Open</button>' : '<button class="btn wm-main" data-wm="joingo">' + (c.kind === 'channel' ? 'Subscribe' : 'Join group') + '</button>') + '</div>'; }
  wmSheet(h, 'Join'); }
async function wmJoinGo() { const J = WM.join; if (!J || !J.link) return; J.busy = true; wmJoinPaint(); let r;
  try { r = await apiM('POST', J.link.code ? '/v1/msg/join/' + J.link.code : '/v1/msg/channels/' + encodeURIComponent(J.link.handle) + '/join', {}); } catch (e) { J.busy = false; J.err = e.message || 'Couldn’t join'; return wmJoinPaint(); }
  const c = r.chat; if (J.name && J.name.name && !WM.names[c.id]) { WM.names[c.id] = J.name.name; wmSave('names', WM.names); }
  const i = WM.chats.findIndex(x => x.id === c.id); if (i >= 0) WM.chats[i] = c; else WM.chats.unshift(c); WM.join = null; wmClose(); WM.box = 'inbox'; wmOpenChat(c.id);
  toast(r.already ? 'You’re already in it' : c.kind === 'channel' ? 'Subscribed' : 'Joined'); wmRefresh(); }

/* ---------- groups and channels: the meta message (name, description, photo key) ---------- */
async function wmMetaSend(chatId, patch) { const c = wmChat(chatId), cur = WM.meta[chatId] || {}, body = Object.assign({ kind: 'meta', name: WM.names[chatId] || null, about: cur.about || '', photo: cur.photo || null }, patch);
  await wmSend(chatId, body); WM.names[chatId] = body.name; WM.meta[chatId] = { about: body.about, photo: body.photo, at: 1e15 }; WM.metaN[chatId] = (c && c.count) || 0; WM.metaT[chatId] = Date.now();
  wmSave('names', WM.names); wmSave('meta', WM.meta); wmSave('metan', WM.metaN); }
/* someone joined an encrypted group since its meta message was sent: they can't read the old one, so an admin's device sends it again */
function wmMetaCheck() { for (const c of WM.chats) { if (!(c.kind === 'group' || (c.kind === 'channel' && !c.public)) || !wmAdmin(c) || !WM.names[c.id]) continue;
  if (WM.metaN[c.id] == null) { WM.metaN[c.id] = c.count || 0; continue; }
  if ((c.count || 0) > WM.metaN[c.id] && Date.now() - (WM.metaT[c.id] || 0) > 30e3) { WM.metaT[c.id] = Date.now(); wmMetaSend(c.id, {}).catch(() => {}); } else if ((c.count || 0) < WM.metaN[c.id]) WM.metaN[c.id] = c.count || 0; } }
async function wmMetaFetch(c) { WM.metaTried = WM.metaTried || {}; if (WM.metaTried[c.id]) return; WM.metaTried[c.id] = 1;
  const r = await apiM('GET', '/v1/msg/chats/' + c.id + '/messages?device=' + encodeURIComponent(WM.dev.id) + '&kind=meta'); if (r.messages[0]) { await wmOpen(r.messages[0]); wmPaintList(); wmPaintHead(); } }
/* ---------- chat folders: encrypted with your identity, the same on all your devices ---------- */
async function wmPrefsLoad() { const r = await apiM('GET', '/v1/msg/prefs'); if (!r.blob) { WM.prefs = WM.prefs || { v: 1, folders: [] }; return wmPaintList(); }
  try { const p = await wmE().openForSelf(WM.id, r.blob); WM.prefs = { v: 1, folders: Array.isArray(p.folders) ? p.folders.slice(0, 20).map(f => ({ id: String(f.id).slice(0, 20), name: String(f.name || 'Folder').slice(0, 24), chats: Array.isArray(f.chats) ? f.chats.filter(x => typeof x === 'string').slice(0, 500) : [] })) : [] }; } catch (e) { WM.prefs = WM.prefs || { v: 1, folders: [] }; }
  wmPaintList(); }
async function wmPrefsSave() { await apiM('PUT', '/v1/msg/prefs', { blob: await wmE().sealForSelf(WM.id, WM.prefs) }); }
function wmInFolder(c, f) { if (!f || f === 'all') return true; if (f === 'personal') return c.kind === 'dm' || c.kind === 'self'; if (f === 'groups') return c.kind === 'group'; if (f === 'channels') return c.kind === 'channel'; if (f === 'unread') return c.unread > 0;
  const cf = ((WM.prefs && WM.prefs.folders) || []).find(x => x.id === f); return cf ? cf.chats.includes(c.id) : true; }
function wmListChats() { const arch = WM.box === 'archived', f = WM.folder || 'all';
  return WM.chats.filter(c => !!c.archived === arch && (arch || wmInFolder(c, f))).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.pinned && b.pinned ? a.pinned - b.pinned : 0) || wmAct(b) - wmAct(a)); }

/* ---------- live: a WebSocket to the open chat; polling does the rest ---------- */
function wmSockClose() { const S = WM && WM.ws; if (S) { S.closing = true; try { S.ws.close(); } catch (e) { } WM.ws = null; } }
async function wmSock() {
  if (!WM || WM.st !== 'ready' || WM.wsOff || !WM.open) return wmSockClose(); if (WM.ws && WM.ws.chat === WM.open) return; wmSockClose();
  const chat = WM.open, S = WM.ws = { chat }; let t;
  try { t = await apiM('POST', '/v1/msg/chats/' + chat + '/ws-ticket', { device: WM.dev.id }); } catch (e) { if (WM && WM.ws === S) WM.ws = null; return; }
  if (!WM || WM.ws !== S) return;
  const ws = S.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + t.url);
  ws.onmessage = e => { let ev; try { ev = JSON.parse(e.data); } catch (x) { return; } if (!WM || WM.open !== chat) return;
    if (ev.t === 'message' || ev.t === 'edit' || ev.t === 'delete') wmLoad(chat); else if (ev.t === 'typing' || ev.t === 'read' || ev.t === 'chat' || ev.t === 'members') wmRefresh(); };
  ws.onclose = e => { if (!WM || S.closing) return; if (WM.ws === S) WM.ws = null; if (e.code === 4003) return wmRefresh(true); if (e.code === 1006 && !S.opened) WM.wsFail = (WM.wsFail || 0) + 1; if ((WM.wsFail || 0) > 3) WM.wsOff = true; /* live updates are off here: polling */ else setTimeout(wmSock, 3000); };
  ws.onopen = () => { S.opened = true; WM.wsFail = 0; }; }
const WMT = { n: 0, typed: 0 };
setInterval(() => { if (!auth.currentUser || document.hidden) return; WMT.n++;
  if (WM && WM.st === 'ready') { if (wmShown() || WMT.n % 7 === 0) wmRefresh().catch(() => {}); if (wmShown() && WM.open && !WM.ws) wmSock(); else if (!wmShown() && WM.ws) wmSockClose(); }
  else if (WMT.n % 20 === 1) wmUnreadFetch(); }, 3000);
function wmUnreadFetch() { apiM('GET', '/v1/msg/unread').then(r => { WMU = (r.unread || 0) + (r.requests || 0); wmBadge(); }).catch(() => {}); }
const wmShown = () => st.tab === 'messages' && !!document.getElementById('wm') && !st.acct && !st.cset;
/* a card in the corner for a new message in a chat that isn't on screen (no push notifications) */
function wmNotify() { const seen = WM.lastSeen || (WM.lastSeen = {}), base = !WM.ntBase; WM.ntBase = true;
  for (const c of WM.chats.concat(WM.reqs)) { const l = c.last; if (!l) continue; const was = seen[c.id]; seen[c.id] = l.id;
    if (base || was === l.id || l.sender === WM.uid || c.muted || l.kind !== 'msg') continue;
    if (wmShown() && !document.hidden) continue; /* Messages is on screen: the list and the chat show it already */
    const p = wmP(l); if (!p || p.hidden || p.deleted) continue; wmCard(c, l, p); } }
function wmCard(c, l, p) { let box = document.getElementById('wm-nt'); if (!box) { box = document.createElement('div'); box.id = 'wm-nt'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  while (box.children.length >= 3) box.firstChild.remove();
  const d = document.createElement('div'); d.className = 'wm-card'; d.dataset.chat = c.id;
  d.innerHTML = '<button class="wm-cm" data-wm="ntopen" data-k="' + esc(c.id) + '">' + wmAv(c) + '<span><b>' + esc(wmName(c)) + (wmMulti(c) && c.kind !== 'channel' ? ' · ' + esc(wmWho(c, l.sender)) : '') + '</b><small>' + esc(c.state === 'request' ? 'Message request: ' + wmPreview(p) : wmPreview(p)) + '</small></span></button><button class="ib wm-cx" data-wm="ntclose" aria-label="Close">' + wi('x', 16) + '</button>';
  box.appendChild(d); setTimeout(() => d.remove(), 9000); }

/* ---------- the page ---------- */
function wmPage(on) { const r = document.documentElement; r.classList.toggle('wm-page', !!on); r.classList.toggle('wm-conv', !!on && !!(WM && WM.st === 'ready' && WM.open)); }
function wmHeadBtn() { if (!auth.currentUser || st.tab === 'messages') return ''; const n = wmUnreadN(); return '<button class="ib wm-hb" data-go="messages" aria-label="Messages' + (n ? ', ' + n + ' unread' : '') + '">' + I.chat + (n ? '<i class="wm-badge">' + (n > 99 ? '99+' : n) + '</i>' : '') + '</button>'; }
function wmUnreadN() { if (!auth.currentUser) return 0; if (WM && WM.st === 'ready') return WM.chats.reduce((n, c) => n + (c.muted ? 0 : c.unread || 0), 0) + WM.reqs.length; return WMU; }
function wmBadge() { const n = wmUnreadN(); document.querySelectorAll('[data-go="messages"]').forEach(b => { let i = b.querySelector('.wm-badge'); if (!n) { if (i) i.remove(); return; } if (!i) { i = document.createElement('i'); i.className = 'wm-badge'; b.appendChild(i); } i.textContent = n > 99 ? '99+' : String(n); }); }
function wmRender() {
  if (!auth.currentUser) { wmPage(false); V.innerHTML = header('Messages') + '<div class="signin"><h1>Messages</h1><p>Sign in to message people, privately and end-to-end encrypted.</p><button class="btn" id="si">Sign in with Google</button></div>'; $('#si').onclick = signIn; return; }
  if (!wmE()) { V.innerHTML = header('Messages') + '<div class="empty">Encrypted messages aren’t available in this browser.</div>'; return; }
  if (!WM || WM.uid !== auth.currentUser.uid) { wmInit(); }
  wmPage(true); const fresh = !document.getElementById('wm'); if (fresh) V.innerHTML = '<div class="wm" id="wm"><section class="wm-l" id="wm-l"></section><section class="wm-c" id="wm-c"></section></div>';
  wmPaint(fresh); } /* a re-render keeps the open chat (and what is being typed) */
function wmPaint(full) {
  wmBadge(); const root = document.getElementById('wm'); if (!root || !WM) return;
  document.documentElement.classList.toggle('wm-conv', WM.st === 'ready' && !!WM.open);
  if (WM.st !== 'ready') { root.className = 'wm setup'; root.innerHTML = '<section class="wm-s">' + header('Messages') + wmSetupHTML() + '</section>'; wmWireSetup(); return; }
  if (!document.getElementById('wm-l')) { root.innerHTML = '<section class="wm-l" id="wm-l"></section><section class="wm-c" id="wm-c"></section>'; }
  root.className = 'wm' + (WM.open ? ' open' : ''); wmPaintList(); const ce = $('#wm-c'), c = WM.open && wmChat(WM.open);
  if (full || !c || !ce || ce.dataset.chat !== wmConvKey(c)) wmPaintConv(); }
function wmSetupHTML() { const M = WM, dev = THEME_DEV ? 'phone' : 'browser';
  if (!M || M.st === 'busy') return '<div class="wm-setup"><span class="wm-spin big"></span><p>' + esc((M && M.busyText) || 'Opening your messages…') + '</p></div>';
  if (M.st === 'err') return '<div class="wm-setup">' + wi('info', 40) + '<p>' + esc(M.err || 'Something went wrong') + '</p><button class="btn wm-main" data-wm="retry">Try again</button></div>';
  if (M.st === 'new') return '<div class="wm-setup">' + wi('lock', 40) + '<h2>' + (M.resetting ? 'Reset your message keys' : 'Turn on encrypted messages') + '</h2><p>Messages are end-to-end encrypted: only you and the people you talk to can read them, not even Compass. This ' + dev + ' makes its own keys and keeps them here.</p><p>Choose a messages PIN (4 to 12 digits). You need it to read your messages on a new phone or computer.</p>'
    + '<label class="wm-lab" for="wm-pin">Messages PIN</label><input class="wm-in" id="wm-pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="12"><label class="wm-lab" for="wm-pin2">PIN again</label><input class="wm-in" id="wm-pin2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="12">'
    + '<p class="wm-err">' + esc(M.pinErr || '') + '</p><button class="btn wm-main" data-wm="setup">' + (M.resetting ? 'Reset and turn on' : 'Turn on messages') + '</button>' + (M.resetting ? '<button class="btn ghost" data-wm="unreset">Cancel</button>' : '') + '</div>';
  const B = M.backup || {};
  if (M.st === 'pin') return '<div class="wm-setup">' + wi('lock', 40) + '<h2>Unlock your messages</h2><p>Your account already has encrypted messages. Enter your messages PIN to read them on this ' + dev + '.</p><label class="wm-lab" for="wm-pinu">Messages PIN</label><input class="wm-in" id="wm-pinu" type="password" inputmode="numeric" autocomplete="current-password" maxlength="64">'
    + '<p class="wm-err">' + esc(M.pinErr || '') + '</p><p class="wm-note2">' + esc(wmPl(B.triesLeft == null ? 10 : B.triesLeft, 'try', 'tries')) + ' left. After 10 wrong PINs the backup locks.</p><button class="btn wm-main" data-wm="unlock">Unlock</button><button class="btn ghost" data-wm="reset">Forgot your PIN?</button></div>';
  return '<div class="wm-setup">' + wi('lock', 40) + '<h2>' + (B.exists ? 'Your message backup is locked' : 'No message backup') + '</h2><p>' + (B.exists ? 'Too many wrong PINs were tried, so the backup of your message keys is locked.' : 'Your messages were turned on on another device without a PIN backup, so this ' + dev + ' can’t read them.') + ' You can reset your message keys: you keep your chats and contacts, but messages sent before can’t be read anymore, on any device.</p>' + '<p class="wm-err">' + esc(M.pinErr || '') + '</p><button class="btn wm-main" data-wm="reset">Reset message keys</button></div>'; }
function wmWireSetup() { const go = () => { const u = $('#wm-pinu'); if (u) return wmDo('unlock'); if ($('#wm-pin2')) wmDo('setup'); };
  document.querySelectorAll('#wm .wm-in').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); }
/* bh-msgui: the chat list. One filter (All, Unread, Requests, Groups, Channels, then your folders, Saved Messages and the archive), one New message button, a Search field, plain rows. */
const wmPostLink = t => /^\\S+$/.test(t) && /(^compass:post\\/|\\/post\\/|\\/p\\/[\\w-]{6,})/i.test(t);
function wmPrevLine(c) {
  const p = c.last ? wmP(c.last) : null, mine = c.last && c.last.sender === WM.uid && c.kind !== 'channel';
  if (!c.last) return c.state === 'request' ? 'Wants to message you' : c.kind === 'self' ? 'Notes only you can read' : c.kind === 'group' ? 'Group created' : c.kind === 'channel' ? 'Channel created' : 'No messages yet';
  if (!p) return '…';
  const f = p.file, text = String(p.text || '').trim();
  const t = p.deleted || p.bad || p.voice || p.poll || p.fwd ? wmPreview(p) : f && f.kind === 'file' ? (/^audio\\//.test(f.type || '') || /\\.(mp3|m4a|wav|flac|ogg|aiff?)$/i.test(f.name || '') ? 'Sent a song' : 'Sent a file') : p.img && !text ? 'Sent a photo' : wmPostLink(text) ? 'Sent a post' : wmPreview(p);
  return (mine ? 'You: ' : wmMulti(c) && c.kind !== 'channel' ? wmWho(c, c.last.sender) + ': ' : '') + t.replace(/\\s+/g, ' '); }
/* the green dot: only where the person shares their activity; asked once a minute at most */
function wmPresOn(c) { const h = c.kind === 'dm' ? wmOther(c).handle : ''; if (!h) return false; const P = WM.pres = WM.pres || {}, v = P[h];
  if (!v || Date.now() - v.at > 60e3) { if (!v || !v.busy) { P[h] = { at: Date.now(), busy: true, on: v ? v.on : false }; api('/v1/u/' + encodeURIComponent(h)).then(j => { const on = !!(j && j.activity && j.activity.online), was = P[h] && P[h].on; P[h] = { at: Date.now(), on }; if (on !== was && WM && WM.st === 'ready') wmPaintRows(); }).catch(() => { P[h] = { at: Date.now(), on: false }; }); } }
  return !!(P[h] && P[h].on); }
const wmFilterCur = () => WM.box === 'requests' ? 'requests' : WM.box === 'archived' ? 'archived' : (WM.folder || 'all');
function wmFilterLabel(k) { if (k === 'requests') return 'Requests'; if (k === 'archived') return 'Archived'; const f = WM_FOLD.find(x => x[0] === k) || ((WM.prefs && WM.prefs.folders) || []).map(x => [x.id, x.name]).find(x => x[0] === k); return f ? f[1] : 'All'; }
function wmFilter(k) { wmClose(); if (k === 'requests') { WM.box = 'requests'; WM.folder = 'all'; wmRefresh(); } else if (k === 'archived') { WM.box = 'archived'; WM.folder = 'all'; } else { WM.box = 'inbox'; WM.folder = k || 'all'; } wmPaintList(); }
function wmFilterSheet() { const cur = wmFilterCur(), F = ((WM.prefs && WM.prefs.folders) || []), reqN = WM.reqs.length, archN = WM.chats.filter(c => c.archived).length;
  const it = (k, l, n) => '<button class="si" data-wm="filter" data-k="' + esc(k) + '"' + (cur === k ? ' aria-current="true"' : '') + '><span>' + esc(l) + '</span>' + (n ? '<i class="wm-n">' + n + '</i>' : '') + (cur === k ? wi('check', 18) : '') + '</button>';
  wmSheet('<div class="wm-fsh">' + [['all', 'All'], ['unread', 'Unread'], ['requests', 'Requests', reqN], ['groups', 'Groups'], ['channels', 'Channels']].map(x => it(x[0], x[1], x[2])).join('') + '<div class="wm-hr"></div>' + it('personal', 'Personal') + F.map(f => it(f.id, f.name)).join('')
    + '<button class="si" data-wm="folders"><span>New folder…</span></button><div class="wm-hr"></div><button class="si" data-wm="saved">' + wi('book') + '<span>Saved Messages</span></button><button class="si" data-wm="filter" data-k="archived">' + wi('arch') + '<span>Archived chats' + (archN ? ' (' + archN + ')' : '') + '</span>' + (cur === 'archived' ? wi('check', 18) : '') + '</button></div>', 'Show'); }
function wmPaintRows() {
  const el = $('#wm-rows'); if (!el || !WM || WM.st !== 'ready') return; const box = WM.box, q = String(WM.q || '').trim().toLowerCase();
  let L = box === 'requests' ? WM.reqs.slice().sort((a, b) => wmAct(b) - wmAct(a)) : wmListChats(); const total = L.length;
  if (q) L = L.filter(c => wmName(c).toLowerCase().includes(q) || (wmOther(c).handle || '').toLowerCase().includes(q) || wmPrevLine(c).toLowerCase().includes(q));
  const top = box === 'archived' ? '<button class="wm-arch" data-wm="filter" data-k="all">' + wi('back', 18) + '<span>Archived chats</span></button>' : '';
  el.innerHTML = top + (L.length ? L.map(wmRow).join('') : '<div class="wm-empty">' + (q && total ? 'No chats match “' + esc(WM.q.trim()) + '”.' : box === 'requests' ? 'No message requests. People you don’t follow land here first.' : box === 'archived' ? 'No archived chats.' : WM.folder === 'unread' ? 'You’re all caught up.' : WM.folder !== 'all' ? 'No chats here.' : 'No chats yet. Use the New message button to start one.') + '</div>'); }
function wmPaintList() {
  const el = $('#wm-l'); if (!el || !WM || WM.st !== 'ready') return; const box = WM.box, reqN = WM.reqs.length, k = wmFilterCur();
  if (!el.querySelector('#wm-lh')) { el.innerHTML = '<div id="wm-lh"></div><div class="wm-lsearch"><label class="wm-sf">' + wi('search', 18) + '<input id="wm-lq" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="Search" aria-label="Search chats"><button class="wm-qx" data-wm="lqx" aria-label="Clear search" hidden>' + wi('x', 16) + '</button></label></div><div class="wm-rows" id="wm-rows"></div>';
    $('#wm-lq').oninput = e => { WM.q = e.target.value; const x = $('#wm-l .wm-qx'); if (x) x.hidden = !WM.q; wmPaintRows(); }; }
  const qi = $('#wm-lq'); if (qi && qi.value !== (WM.q || '') && document.activeElement !== qi) qi.value = WM.q || ''; const qx = $('#wm-l .wm-qx'); if (qx) qx.hidden = !WM.q;
  const head = header('Messages', '<span class="wm-lock" role="img" title="Encrypted: only the people in a chat can read it. Not even Compass can." aria-label="Encrypted">' + wi('lock', 15) + '</span><span class="wm-sp"></span><button class="wm-fsort' + (k !== 'all' ? ' on' : '') + '" data-wm="filters" aria-haspopup="dialog" aria-label="Show ' + esc(wmFilterLabel(k)) + (reqN ? ', ' + wmPl(reqN, 'request') : '') + '. Choose what to show"><span>' + esc(wmFilterLabel(k)) + '</span>' + (reqN && k !== 'requests' ? '<i class="wm-n" title="' + wmPl(reqN, 'message request') + '">' + reqN + '</i>' : '') + wi('chevd', 14) + '</button><button class="ib" data-wm="new" aria-label="New message" title="New message">' + wi('edit') + '</button>');
  $('#wm-lh').innerHTML = head + (WM.banned ? '<div class="wm-start warn">' + wi('ban', 15) + ' ' + esc(WM.banned) + '</div>' : ''); wmPaintRows(); }
function wmRow(c) { const typing = (c.members || []).some(m => m.typing), req = c.state === 'request', h = c.kind === 'dm' ? wmOther(c).handle : '', P = h ? WM.people[h] || { handle: h } : null, id = esc(c.id);
  const prev = typing ? 'typing…' : wmPrevLine(c);
  return '<div class="wm-row' + (WM.open === c.id ? ' on' : '') + (c.unread ? ' unread' : '') + (req ? ' req' : '') + '" data-chat="' + id + '"><button class="wm-rm" data-wm="open" data-k="' + id + '"><span class="wm-avw">' + wmAv(c) + (wmPresOn(c) ? '<i class="wm-on" role="img" aria-label="Online" title="Online"></i>' : '') + '</span><span class="wm-rt"><b>' + esc(wmName(c)) + (P ? whoB(P, 14) + stmCbFor(h) : '') + (wmPub(c) ? ' <i class="wm-pubt">Public</i>' : '') + '</b><small' + (typing ? ' class="wm-typ"' : '') + '>' + esc(prev) + '</small></span><span class="wm-rr"><time>' + (c.last ? esc(ago(c.last.at)) : '') + '</time><span>' + (c.pinned ? wi('pin', 14) : '') + (c.muted ? wi('mute', 14) : '') + (c.unread ? '<i class="wm-n' + (c.muted ? ' mu' : '') + '">' + (c.unread > 99 ? '99+' : c.unread) + '</i>' : '') + '</span></span></button><button class="more" data-wm="rowmenu" data-k="' + id + '" aria-label="More for ' + esc(wmName(c)) + '">' + I.more + '</button>'
    + (req ? '<div class="wm-rq2"><button class="btn" data-wm="racc" data-k="' + id + '">Accept</button><button class="btn ghost" data-wm="rdel" data-k="' + id + '">Delete</button></div>' : '') + '</div>'; }
function wmOpenChat(id) { WM.open = id; WM.search = null; wmPaint(true); wmSockClose(); wmLoad(id).then(() => wmSock()); const c = wmChat(id); if (c && c.kind === 'dm') wmKeys(id).then(() => wmPaintBody()).catch(() => {}); }
function wmPaintConv() {
  const el = $('#wm-c'); if (!el) return; const c = WM.open && wmChat(WM.open);
  if (!c) { el.dataset.chat = ''; el.innerHTML = '<div class="wm-pick0">' + wi('chat', 44) + '<p>Pick a chat, or start a new one.</p><button class="btn" data-wm="new">New message</button></div>'; return; }
  el.dataset.chat = wmConvKey(c);
  el.innerHTML = '<header class="wm-ch" id="wm-ch"></header><div id="wm-pinb"></div><div id="wm-sq"></div><div class="wm-cb" id="wm-cb" role="log" aria-label="Messages"></div><div class="wm-bar" id="wm-bar"></div>' + wmComposer(c);
  const t = $('#wm-text'); if (t) { t.value = WM.drafts[c.id] || ''; wmGrow(t);
    t.oninput = () => { WM.drafts[c.id] = t.value; wmGrow(t); if (Date.now() - WMT.typed > 4000 && t.value) { WMT.typed = Date.now(); apiM('POST', '/v1/msg/chats/' + c.id + '/typing', {}).catch(() => {}); } };
    t.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !THEME_DEV) { e.preventDefault(); wmSendNow(); } if (e.key === 'Escape') { if (WM.editing[c.id]) { delete WM.editing[c.id]; t.value = ''; wmPaintBar(); } else if (WM.reply[c.id]) wmTakeReply(c.id); } };
    t.onpaste = e => { const f = [...(e.clipboardData && e.clipboardData.files || [])][0]; if (f) { e.preventDefault(); wmAttach(f); } }; }
  wmPaintHead(); wmPaintPins(); wmPaintSearch(); wmPaintBody(true); wmPaintBar(); wmPaintPend(); }
function wmComposer(c) {
  if (c.state === 'request') { const o = wmOther(c), nm = wmMulti(c) ? 'You were added to this ' + (c.kind === 'channel' ? 'channel' : 'group') + '.' : (o.handle ? '@' + o.handle : 'Someone') + ' wants to message you.';
    return '<div class="wm-reqbar"><p>' + esc(nm) + ' They won’t know you’ve seen it until you accept.</p><div><button class="btn" data-wm="accept">Accept</button><button class="btn ghost" data-wm="decline">Delete</button><button class="btn ghost danger" data-wm="block">Block</button></div></div>'; }
  if (!wmCanPost(c)) return '<div class="wm-reqbar sub"><p>' + (wmPub(c) ? 'Public channel. Posts are signed but not end-to-end encrypted.' : 'Only admins post in this channel.') + '</p><div><button class="btn ghost" data-wm="mute">' + (c.muted ? 'Unmute' : 'Mute') + '</button></div></div>';
  return '<div class="wm-comp"><button class="ib" data-wm="attach" aria-label="Attach">' + wi('plus', 22) + '</button><div class="wm-tw"><div id="wm-pend"></div><textarea id="wm-text" rows="1" placeholder="' + (c.kind === 'channel' ? 'Broadcast a post' : 'Message') + '" aria-label="Message" enterkeyhint="send"></textarea></div><button class="ib" id="wm-mic" data-wm="mic" aria-label="Record a voice message">' + wi('mic', 22) + '</button><button class="wm-send" data-wm="send" aria-label="Send">' + wi('send', 22) + '</button></div>'; }
function wmGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight + 2) + 'px'; }
function wmPaintHead() {
  const el = $('#wm-ch'), c = WM && WM.open && wmChat(WM.open); if (!el || !c) return;
  const typing = (c.members || []).filter(m => m.typing), pub = wmPub(c);
  const sub = typing.length ? (wmMulti(c) ? wmWho(c, typing[0].uid) + ' is typing…' : 'typing…') : pub ? 'Public channel · not end-to-end encrypted' : c.kind === 'self' ? 'Only you · end-to-end encrypted' : wmMulti(c) ? (c.kind === 'channel' ? wmPl(c.count || 0, 'subscriber') : wmPl(c.count || (c.members || []).length, 'member')) + ' · end-to-end encrypted' : (o => o.handle ? '@' + o.handle + ' · ' : '')(wmOther(c)) + 'end-to-end encrypted';
  el.innerHTML = '<button class="ib wm-back" data-wm="back" aria-label="Back to chats">' + wi('back') + '</button><button class="wm-chm" data-wm="info" aria-label="Chat info">' + wmAv(c) + '<span><b>' + esc(wmName(c)) + '</b><small class="' + (typing.length ? 'wm-typ' : pub ? 'wm-noe2e' : 'wm-e2e') + '">' + (typing.length ? '' : wi(pub ? 'globe' : 'lock', 13)) + ' ' + esc(sub) + '</small></span></button>' + (c.ttl ? '<span class="wm-ttlh" title="Messages disappear ' + wmTtlName(c.ttl) + ' after they’re sent">' + wi('timer', 18) + '</span>' : '') + (window.wcHeadBtns ? wcHeadBtns(c) : '') + '<button class="ib" data-wm="search" aria-label="Search this chat">' + wi('search') + '</button><button class="ib" data-wm="info" aria-label="Chat info">' + wi('info') + '</button>'; }
const WM_LINK = /(compass:join\\/[A-Za-z0-9_-]{8,40}(?:#[A-Za-z0-9_-]{20,60})?|compass:channel\\/[A-Za-z0-9_]{5,32}|https?:\\/\\/[^\\s<>"]+\\/app\\?join=[A-Za-z0-9_-]{8,40}(?:#[A-Za-z0-9_-]{20,60})?)|(https:\\/\\/[^\\s<>"]+)/g;
const wmText = t => esc(t).replace(WM_LINK, (m, j, u) => j ? '<button class="wm-jl" data-wm="joinlink" data-k="' + j + '">' + wi('link', 14) + ' ' + (/channel\\//.test(j) ? 'Open channel @' + j.split('/').pop() : 'Join by invite link') + '</button>' : '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>');
const wmMark = (html, q) => { if (!q) return html; const re = new RegExp(esc(q).replace(/[.*+?^(){}|[\\]\\\\$]/g, '\\\\$&'), 'gi'); return html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, t) => tag || t.replace(re, x => '<mark>' + x + '</mark>')); };
function wmPaintBody(stick) {
  const el = $('#wm-cb'), c = WM && WM.open && wmChat(WM.open); if (!el || !c) return; const s = WM.msgs[c.id];
  const atBottom = stick || el.scrollTop + el.clientHeight > el.scrollHeight - 80, keepTop = el.scrollTop, oldH = el.scrollHeight;
  if (!s || !s.loaded) { el.innerHTML = '<div class="wm-empty">' + (s && s.err ? esc(s.err) : '<span class="wm-spin"></span>') + '</div>'; return; }
  const T = wmTally(s), now = Date.now(), Q = WM.search && WM.search.chat === c.id ? WM.search.q : '', chan = c.kind === 'channel', group = wmMulti(c), o = wmOther(c), out = []; let day = '', prev = null;
  for (const m of (window.wcRows ? wcRows(c.id, s.list, s.more) : s.list)) { if (m.callRow) { const d = wmDay(m.at); if (d !== day) { out.push('<div class="wm-day"><span>' + esc(d) + '</span></div>'); day = d; } out.push(wcLine(m.callRow)); prev = null; continue; }
    const p = wmP(m); if (!p || p.hidden || (m.expires && m.expires <= now)) continue; const mine = m.sender === WM.uid && !chan, d = wmDay(m.at);
    if (d !== day) { out.push('<div class="wm-day"><span>' + esc(d) + '</span></div>'); day = d; prev = null; }
    const first = !prev || prev.sender !== m.sender || m.at - prev.at > 5 * 60e3; prev = m;
    out.push(wmBubble(m, p, { c, mine, first, group, chan, T, Q, o }));
    if (p.img && (!WM.imgs[p.img.id] || WM.imgs[p.img.id] === 'gone')) setTimeout(() => wmImg(p.img, c.id), 0); }
  for (const t of s.pending || []) out.push('<div class="wm-m me first pend' + (t.failed ? ' bad' : '') + '"><div class="wm-bub">' + (t.pend ? '<small class="wm-fw">' + wi('file', 14) + ' ' + esc(t.pend) + '</small>' : '') + (t.text ? '<span class="wm-t">' + wmText(t.text) + '</span>' : '') + '<span class="wm-meta"><time>' + (t.failed ? 'Not sent' : 'Sending…') + '</time></span></div></div>');
  const start = wmPub(c) ? '<div class="wm-start pub">' + wi('globe', 15) + ' Public channel: not end-to-end encrypted. Posts are signed by the people who post, but anyone can read them.</div>'
    : c.kind === 'self' ? '<div class="wm-start">' + wi('book', 15) + ' Saved Messages: notes and forwards only you can read, on all your devices. End-to-end encrypted.</div>'
    : '<div class="wm-start">' + wi('lock', 15) + ' Messages are end-to-end encrypted. Only the people in this chat can read them.</div>';
  const warn = c.kind === 'dm' && o.uid && WM.changed[o.uid] ? '<div class="wm-start warn">' + wi('shield', 15) + ' ' + esc(wmName(c)) + '’s security keys changed (a new device or a reset). <button class="wm-lnk" data-wm="safety">Check the safety number</button></div>' : '';
  el.innerHTML = (s.more ? '<button class="btn ghost wm-older" data-wm="older">Load older messages</button>' : start) + warn + (c.ttl ? '<div class="wm-start">' + wi('timer', 15) + ' Messages disappear ' + wmTtlName(c.ttl) + ' after they’re sent.</div>' : '') + (out.length ? out.join('') : '<div class="wm-empty">' + (c.kind === 'self' ? 'Write yourself a note, or forward messages here.' : chan ? 'No posts yet.' : 'Say hi.') + '</div>');
  if (WM.jumpTo) { const j = el.querySelector('.wm-m[data-id="' + WM.jumpTo + '"]'); WM.jumpTo = null; if (j) { j.scrollIntoView({ block: 'center' }); j.classList.add('flash'); setTimeout(() => j.classList.remove('flash'), 1600); } }
  else if (WM.keepPos) { WM.keepPos = false; el.scrollTop = el.scrollHeight - oldH + keepTop; } else if (atBottom) el.scrollTop = el.scrollHeight; else el.scrollTop = keepTop; }
function wmBubble(m, p, o) {
  const c = o.c; let body;
  if (p.deleted) body = '<i class="wm-faint">Message deleted</i>';
  else if (p.bad) body = '<i class="wm-faint">This message couldn’t be decrypted on this device.</i>';
  else { const parts = [];
    if (p.fwd) parts.push('<small class="wm-fw">' + wi('fwd', 14) + ' Forwarded' + (p.fwd.name ? ' from <b>' + esc(p.fwd.name) + '</b>' : '') + '</small>');
    if (p.reply) parts.push('<button class="wm-rq" data-wm="jump" data-k="' + esc(p.reply.id) + '"><b>' + esc(wmWho(c, p.reply.sender)) + '</b><span>' + esc(p.reply.snippet || 'Message') + '</span></button>');
    if (p.img) { const u = WM.imgs[p.img.id], okU = u && !/^(busy|gone)$/.test(u); parts.push('<button class="wm-img' + (okU ? '' : ' busy') + '" data-wm="img" data-k="' + esc(p.img.id) + '"' + (p.img.w && p.img.h ? ' style="aspect-ratio:' + Math.max(.5, Math.min(2.4, p.img.w / p.img.h)).toFixed(3) + '"' : '') + ' aria-label="Picture">' + (okU ? '<img src="' + u + '" alt="Picture">' : u === 'gone' ? 'Picture unavailable' : '') + '</button>'); }
    if (p.voice) parts.push(wmVoiceHTML(p.voice));
    if (p.file) parts.push(wmFileHTML(p.file));
    if (p.poll) parts.push(wmPollHTML(m, p, o.T.votes[m.id]));
    if (p.text) parts.push('<span class="wm-t">' + wmMark(wmText(p.text), o.Q) + '</span>');
    body = parts.join(''); }
  const rx = o.T.rx[m.id], rxH = rx && rx.size ? '<div class="wm-rx">' + [...rx].map(([e, z]) => '<button class="wm-rc' + (z.has(WM.uid) ? ' on' : '') + '" data-wm="rx" data-k="' + esc(m.id) + '" data-e="' + esc(e) + '" aria-pressed="' + z.has(WM.uid) + '" aria-label="' + esc(e) + ' ' + z.size + '">' + e + '<b>' + z.size + '</b></button>').join('') + '</div>' : '';
  let tick = ''; if (o.mine && c.kind === 'dm' && o.o.uid) { const read = (o.o.lastRead || 0) >= m.seq, del = (o.o.delivered || 0) >= m.seq; tick = '<i class="wm-tk' + (read ? ' read' : '') + '" title="' + (read ? 'Seen' : del ? 'Delivered' : 'Sent') + '" aria-label="' + (read ? 'Seen' : del ? 'Delivered' : 'Sent') + '">' + wi(read || del ? 'checks' : 'check', 15) + '</i>'; }
  const meta = '<span class="wm-meta">' + (m.edited && !p.deleted ? '<i class="wm-ed">edited</i>' : '') + (o.chan && m.views ? '<i>' + wi('eye', 13) + ' ' + m.views + '</i>' : '') + (m.expires ? '<i title="Disappears">' + wi('timer', 13) + '</i>' : '') + '<time>' + esc(wmTime(m.at)) + '</time>' + tick + '</span>';
  const pinned = (c.pins || []).includes(m.id), who = o.chan ? (o.first ? '<small class="wm-who">' + esc(wmName(c)) + '</small>' : '') : o.group && !o.mine && o.first ? '<small class="wm-who">' + esc(wmWho(c, m.sender)) + '</small>' : '';
  return '<div class="wm-m' + (o.mine ? ' me' : '') + (o.first ? ' first' : '') + (pinned ? ' pinned' : '') + '" data-id="' + esc(m.id) + '">' + who + '<div class="wm-bub" data-wm="m" data-k="' + esc(m.id) + '">' + (pinned ? '<span class="wm-pinm" title="Pinned">' + wi('pin', 13) + '</span>' : '') + body + meta + '</div>' + rxH + '</div>'; }
function wmVoiceHTML(v) { const on = WA.id === v.id, playing = on && !WA.a.paused, pct = on && WA.a.duration && isFinite(WA.a.duration) ? WA.a.currentTime / WA.a.duration : 0, s = WM.files[v.id], w = v.wave.length ? v.wave : Array(40).fill(30);
  return '<span class="wm-voice' + (playing ? ' playing' : '') + '" data-aud="' + esc(v.id) + '"><button class="wm-ap" data-wm="play" data-k="' + esc(v.id) + '" aria-label="' + (playing ? 'Pause' : 'Play') + ' voice message">' + (s === 'busy' ? '<span class="wm-spin"></span>' : wi(playing ? 'pause' : 'play', 18)) + '</button><span class="wm-vw" aria-hidden="true">' + w.map((x, i) => '<i style="height:' + Math.max(14, x) + '%" class="' + (i / w.length < pct ? 'on' : '') + '"></i>').join('') + '</span><small>' + (s === 'gone' ? 'Unavailable' : wmFmt(on && WA.a.currentTime ? WA.a.currentTime : v.dur || 0)) + '</small><button class="wm-vs" data-wm="speed" aria-label="Playback speed ' + WA.speed + ' times">' + WA.speed + '×</button></span>'; }
function wmFileHTML(f) { const s = WM.files[f.id];
  if (f.kind === 'audio') { const on = WA.id === f.id, playing = on && !WA.a.paused, pct = on && WA.a.duration ? Math.min(100, WA.a.currentTime / WA.a.duration * 100) : 0;
    return '<span class="wm-aud' + (playing ? ' playing' : '') + '" data-aud="' + esc(f.id) + '"><button class="wm-ap" data-wm="play" data-k="' + esc(f.id) + '" aria-label="' + (playing ? 'Pause' : 'Play') + ' ' + esc(f.name) + '">' + (s === 'busy' ? '<span class="wm-spin"></span>' : wi(playing ? 'pause' : 'play', 18)) + '</button><span class="wm-am"><b>' + esc(f.name) + '</b><small>' + (s === 'gone' ? 'Unavailable' : [(on && WA.a.currentTime ? wmFmt(WA.a.currentTime) + ' / ' : '') + (f.dur ? wmFmt(f.dur) : ''), wmBytes(f.size)].filter(Boolean).join(' · ')) + '</small><i class="wm-abar"><b style="width:' + pct.toFixed(1) + '%"></b></i></span><button class="ib sm" data-wm="fsave" data-k="' + esc(f.id) + '" aria-label="Download ' + esc(f.name) + '">' + wi('down', 18) + '</button></span>'; }
  const ext = ((f.name.match(/\\.([a-z0-9]{1,6})$/i) || [0, 'file'])[1]).toUpperCase().slice(0, 4);
  return '<span class="wm-file"><span class="wm-fi">' + wi('file', 26) + '<em>' + esc(ext) + '</em></span><span class="wm-am"><b>' + esc(f.name) + '</b><small>' + (s === 'gone' ? 'File unavailable' : esc(wmBytes(f.size))) + '</small></span><button class="ib sm" data-wm="fsave" data-k="' + esc(f.id) + '" aria-label="Download ' + esc(f.name) + '">' + (s === 'busy' ? '<span class="wm-spin"></span>' : wi('down', 18)) + '</button></span>'; }
function wmAudPaint(id) { const f = wmFileById(id); if (!f) return; document.querySelectorAll('[data-aud="' + id + '"]').forEach(el => { const d = document.createElement('span'); d.innerHTML = f.kind === 'voice' ? wmVoiceHTML(f) : wmFileHTML(f); el.replaceWith(d.firstElementChild); }); ppPaint(); }
function wmPollHTML(m, p, votes) { const P = p.poll, mineV = (votes && votes.get(WM.uid)) || [], voted = mineV.length > 0, all = votes ? [...votes.values()].filter(v => v.length) : [], n = all.length, counts = P.opts.map((_, i) => all.filter(v => v.includes(i)).length), show = voted || m.sender === WM.uid;
  return '<div class="wm-poll"><b>' + esc(P.q) + '</b><small>' + (P.multi ? 'Poll · choose any' : 'Poll') + ' · ' + wmPl(n, 'vote') + '</small>' + P.opts.map((op, i) => { const pct = n ? Math.round(counts[i] / n * 100) : 0, on = mineV.includes(i);
    return '<button class="wm-po' + (on ? ' on' : '') + '" data-wm="vote" data-k="' + esc(m.id) + '" data-i="' + i + '" aria-pressed="' + on + '"><span class="wm-pb" style="width:' + (show ? pct : 0) + '%"></span><span class="wm-pt">' + (on ? wi('check', 16) : '<i class="wm-pr"></i>') + '<span>' + esc(op) + '</span></span>' + (show ? '<em>' + pct + '%</em>' : '') + '</button>'; }).join('') + (voted ? '<button class="wm-pu" data-wm="unvote" data-k="' + esc(m.id) + '">Take back my vote</button>' : '') + '</div>'; }
function wmPaintBar() { const el = $('#wm-bar'); if (!el || !WM) return; const id = WM.open, rp = WM.reply[id], ed = WM.editing[id], R = WM.rec && WM.rec.chatId === id ? WM.rec : null;
  el.innerHTML = R ? '<div class="wm-rec" role="status"><i class="wm-dot"></i><b id="wm-rect">' + wmFmt((Date.now() - R.t0) / 1000) + '</b><span>Recording…</span><button class="btn ghost" data-wm="reccancel">Cancel</button><button class="btn" data-wm="recsend">Send</button></div>'
    : ed ? '<div class="wm-rp">' + wi('edit', 18) + '<span><b>Editing message</b><small>' + esc((ed.body.text || ed.p.text || '').slice(0, 120) || wmPreview(ed.p)) + '</small></span><button class="ib sm" data-wm="noedit" aria-label="Stop editing">' + wi('x', 16) + '</button></div>'
    : rp ? '<div class="wm-rp">' + wi('reply', 18) + '<span><b>Reply to ' + esc(wmWho(wmChat(id), rp.sender)) + '</b><small>' + esc(rp.snippet || 'Message') + '</small></span><button class="ib sm" data-wm="noreply" aria-label="Don’t reply">' + wi('x', 16) + '</button></div>' : '';
  el.classList.toggle('on', !!(R || ed || rp)); const mic = $('#wm-mic'); if (mic) mic.classList.toggle('rec', !!R); }
function wmPaintPend() { const el = $('#wm-pend'); if (!el || !WM) return; const p = WM.pend[WM.open];
  el.innerHTML = !p ? '' : '<div class="wm-pc">' + (p.kind === 'img' ? '<img src="' + p.url + '" alt="">' : '<span class="wm-fi sm">' + wi(p.kind === 'audio' ? 'song' : 'file', 20) + '</span>') + '<span><b>' + esc(p.kind === 'img' ? 'Photo' : p.name) + '</b><small>' + esc(wmBytes(p.size)) + ' · sent encrypted</small></span><button class="ib sm" data-wm="unpend" aria-label="Remove">' + wi('x', 16) + '</button></div>'; }
async function wmPinned(c, id) { const m = wmMsg(c.id, id); if (m) return wmP(m); WM.pinCache = WM.pinCache || {}; if (WM.pinCache[id]) return WM.pinCache[id] === 'busy' ? null : WM.pinCache[id]; WM.pinCache[id] = 'busy';
  const r = await apiM('GET', '/v1/msg/chats/' + c.id + '/messages?device=' + encodeURIComponent(WM.dev.id) + '&ids=' + encodeURIComponent(id)).catch(() => null), x = r && r.messages[0];
  WM.pinCache[id] = x ? await wmOpen(x) : { deleted: true }; wmPaintPins(); return WM.pinCache[id]; }
function wmPaintPins() { const el = $('#wm-pinb'); if (!el || !WM) return; const c = wmChat(WM.open), pins = (c && c.pins) || []; if (!pins.length) { el.innerHTML = ''; return; }
  const i = ((WM.pinIdx || {})[c.id] || 0) % pins.length, id = pins[i], m = wmMsg(c.id, id), p = m ? wmP(m) : (WM.pinCache || {})[id]; if (!m && !p) wmPinned(c, id);
  el.innerHTML = '<div class="wm-pinb"><button class="wm-pinj" data-wm="pinjump" data-k="' + esc(id) + '">' + wi('pin', 18) + '<span><b>Pinned message' + (pins.length > 1 ? ' ' + (i + 1) + ' of ' + pins.length : '') + '</b><small>' + esc(p && p !== 'busy' ? wmPreview(p) : '…') + '</small></span></button>' + (wmCanPin(c) ? '<button class="ib sm" data-wm="unpin" data-k="' + esc(id) + '" aria-label="Unpin">' + wi('x', 16) + '</button>' : '') + '</div>'; }
function wmPaintSearch() { const el = $('#wm-sq'); if (!el || !WM) return; const S2 = WM.search && WM.search.chat === WM.open ? WM.search : null; if (!S2) { el.innerHTML = ''; return; }
  if (!el.querySelector('#wm-q')) { el.innerHTML = '<div class="wm-search" role="search">' + wi('search', 18) + '<input id="wm-q" placeholder="Search this chat" autocomplete="off" aria-label="Search this chat"><span id="wm-qn" aria-live="polite"></span><button class="ib sm" data-wm="qprev" aria-label="Older match">' + wi('back', 16) + '</button><button class="ib sm" data-wm="qmore" aria-label="Search older messages too">' + wi('down', 16) + '</button><button class="ib sm" data-wm="qclose" aria-label="Close search">' + wi('x', 16) + '</button></div>';
    const q = $('#wm-q'); q.oninput = () => wmSearchRun(q.value); q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); wmSearchGo(1); } if (e.key === 'Escape') wmDo('qclose'); }; setTimeout(() => q.focus(), 0); }
  const n = $('#wm-qn'); if (n) n.textContent = !S2.q ? '' : S2.hits.length ? (S2.i + 1) + ' of ' + S2.hits.length : 'No matches'; }
const wmSearchText = p => [p.text, p.file && p.file.name, p.poll && [p.poll.q].concat(p.poll.opts).join(' '), p.fwd && p.fwd.name].filter(Boolean).join(' ');
function wmSearchRun(q) { const S2 = WM.search; if (!S2) return; S2.q = String(q || '').trim(); const s = WM.msgs[S2.chat], low = S2.q.toLowerCase(), now = Date.now();
  S2.hits = !low ? [] : (s ? s.list : []).filter(m => { const p = wmP(m); return p && !p.hidden && !p.deleted && !p.bad && !(m.expires && m.expires <= now) && wmSearchText(p).toLowerCase().includes(low); }).map(m => m.id).reverse(); S2.i = 0;
  if (S2.hits.length) WM.jumpTo = S2.hits[0]; wmPaintBody(); wmPaintSearch(); }
function wmSearchGo(d) { const S2 = WM.search; if (!S2 || !S2.hits.length) return; S2.i = (S2.i + d + S2.hits.length) % S2.hits.length; WM.jumpTo = S2.hits[S2.i]; wmPaintBody(); wmPaintSearch(); }

/* ---------- sheets: menus and forms ---------- */
function wmSheet(html, title) { const s = $('#sheet'); s.hidden = false; s.innerHTML = '<div class="wm-sh"><div class="grab"></div>' + (title ? '<h3>' + esc(title) + '</h3>' : '') + html + '</div>'; s.onclick = e => { if (e.target === s) s.hidden = true; }; }
const wmClose = () => { const s = $('#sheet'); if (s) s.hidden = true; };
const wmSi = (a, ic, label, k, cls) => '<button class="si' + (cls ? ' ' + cls : '') + '" data-wm="' + a + '"' + (k != null ? ' data-k="' + esc(k) + '"' : '') + '>' + wi(ic) + '<span>' + esc(label) + '</span></button>';
function wmMsgMenu(id) {
  const c = wmChat(WM.open), m = wmMsg(WM.open, id), p = wmP(m); if (!c || !m || !p || p.deleted || p.bad) return;
  const mine = m.sender === WM.uid, fresh = Date.now() - m.at < 24 * 3600e3, pinned = (c.pins || []).includes(id), modDel = wmMulti(c) && wmAdmin(c) && !mine;
  let h = c.state === 'request' ? '' : '<div class="wm-emo" role="group" aria-label="React">' + WM_EMO.map(e => '<button data-wm="emo" data-k="' + esc(id) + '" data-e="' + e + '" aria-label="React ' + e + '">' + e + '</button>').join('') + '</div>';
  if (wmCanPost(c) && c.state !== 'request') h += wmSi('reply', 'reply', 'Reply', id);
  if (p.text) h += wmSi('copy', 'copy', 'Copy text', id);
  h += wmSi('fwd', 'fwd', 'Forward…', id);
  if (wmCanPin(c) && c.state !== 'request') h += wmSi('pin', 'pin', pinned ? 'Unpin' : 'Pin', id);
  if (mine && fresh && !p.poll && !p.voice) h += wmSi('edit', 'edit', 'Edit', id);
  h += wmSi('hide', 'trash', 'Delete for me', id);
  if ((mine && fresh) || modDel) h += wmSi('del', 'trash', 'Delete for everyone', id, 'danger');
  wmSheet(h); }
function wmRowMenu(id) { const c = wmChat(id); if (!c) return; let h = '';
  if (c.state !== 'request') h += wmSi('cpin', 'pin', c.pinned ? 'Unpin' : 'Pin', id) + wmSi('cmute', c.muted ? 'bell' : 'mute', c.muted ? 'Unmute' : 'Mute', id);
  if (c.unread) h += wmSi('cread', 'checks', 'Mark as read', id);
  if (c.kind !== 'self') h += wmSi('cleave', 'trash', c.kind === 'channel' ? 'Leave channel' : c.kind === 'group' ? 'Leave group' : 'Delete', id, 'danger');
  if (c.state !== 'request') { h += wmSi('carch', 'arch', c.archived ? 'Unarchive' : 'Archive', id);
    for (const f of ((WM.prefs && WM.prefs.folders) || [])) h += wmSi('cfold', 'fold', (f.chats.includes(id) ? 'Remove from ' : 'Add to ') + f.name, id + '|' + f.id); }
  if (c.kind === 'dm') h += wmSi('cblock', 'ban', 'Block', id, 'danger');
  wmSheet(h, wmName(c)); }
function wmSure(title, text, label, run) { wmSheet('<p class="wm-p">' + esc(text) + '</p><div class="wm-btns"><button class="btn ghost" data-wm="close">Cancel</button><button class="btn danger" id="wm-sure">' + esc(label) + '</button></div>', title); $('#wm-sure').onclick = () => { wmClose(); Promise.resolve(run()).catch(e => toast(e.message || String(e))); }; }
function wmPeopleBox(id, placeholder, onPick) { /* search people (/v1/search) into a list; tapping one calls onPick(handle) */
  return { html: '<div class="wm-inrow">' + wi('search', 18) + '<input class="wm-in2" id="' + id + '" placeholder="' + esc(placeholder) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="wm-ppl" id="' + id + '-r"></div>',
    wire(noFocus) { const i = $('#' + id), out = $('#' + id + '-r'); let t = 0;
      i.oninput = () => { clearTimeout(t); const q = i.value.trim(); if (!q) { out.innerHTML = ''; return; } t = setTimeout(async () => { let L = []; try { L = (await api('/v1/search?type=users&q=' + encodeURIComponent(q))).users || []; } catch (e) { } if (i.value.trim() !== q) return;
        out.innerHTML = L.filter(x => !x.me).slice(0, 8).map(x => '<button class="wm-pr0" data-h="' + esc(x.handle) + '">' + avHTML(x.avatar, x.name || x.handle, 'wm-av sm') + '<span><b>' + esc(x.name || x.handle) + '</b><small>@' + esc(x.handle) + (x.friend ? ' · Friends' : x.followsYou ? ' · Follows you' : '') + '</small></span></button>').join('') || '<p class="wm-p">No one found. Type their @username and press Enter.</p>';
        out.querySelectorAll('[data-h]').forEach(b => b.onclick = () => onPick(b.dataset.h)); }, 220); };
      i.onkeydown = e => { if (e.key === 'Enter' && i.value.trim()) { e.preventDefault(); const v = i.value.trim().replace(/^@/, ''), f = out.querySelector('[data-h]'); onPick(f && !/^[A-Za-z0-9_.]{2,20}$/.test(v) ? f.dataset.h : v); } }; if (!noFocus) setTimeout(() => i.focus(), 50); } }; } /* ui-social: a field lower down a sheet (group info's Add people) doesn't take focus, or the sheet opens scrolled past its title */
function wmNewDm() { const P = wmPeopleBox('wm-to', 'Name or @username', h => wmStart(h)); wmSheet('<div class="wm-form">' + P.html + '<p class="wm-err" id="wm-err"></p></div><div class="wm-quiet">' + wmSi('newgroup', 'people', 'New group') + wmSi('newchan', 'chan', 'New channel') + wmSi('joinask', 'link', 'Join by link') + '</div>', 'New message'); P.wire(); }
function wmNewGroup() { WM.gsel = WM.gsel || []; const paint = () => { const el = $('#wm-gsel'); if (el) el.innerHTML = WM.gsel.map(h => '<button class="chip on" data-gx="' + esc(h) + '">@' + esc(h) + ' ×</button>').join(''); el && el.querySelectorAll('[data-gx]').forEach(b => b.onclick = () => { WM.gsel = WM.gsel.filter(x => x !== b.dataset.gx); paint(); }); };
  const P = wmPeopleBox('wm-gto', 'Add people', h => { h = h.toLowerCase(); if (/^[a-z0-9_.]{2,20}$/.test(h) && !WM.gsel.includes(h)) WM.gsel.push(h); const i = $('#wm-gto'); i.value = ''; $('#wm-gto-r').innerHTML = ''; paint(); });
  wmSheet('<div class="wm-form"><label class="wm-lab" for="wm-gname">Group name</label><input class="wm-in" id="wm-gname" maxlength="60" placeholder="Name your group"><label class="wm-lab">People</label><div class="wm-gsel" id="wm-gsel"></div>' + P.html + '<p class="wm-err" id="wm-err"></p><button class="btn wm-main" data-wm="mkgroup">Create group</button></div>', 'New group'); P.wire(); paint(); setTimeout(() => $('#wm-gname').focus(), 60); }
function wmNewChan() { wmSheet('<div class="wm-form"><label class="wm-lab" for="wm-cname">Channel name</label><input class="wm-in" id="wm-cname" maxlength="64"><label class="wm-lab" for="wm-cabout">Description (optional)</label><textarea class="wm-in" id="wm-cabout" maxlength="500" rows="2"></textarea>'
  + '<label class="wm-chk"><input type="checkbox" id="wm-cpub"><span><b>Public channel</b><small>Anyone can find it by its @username and read it. Public channels are not end-to-end encrypted. A private channel is, and people join it by invite link.</small></span></label><div id="wm-chw" hidden><label class="wm-lab" for="wm-chandle">Username</label><input class="wm-in" id="wm-chandle" maxlength="32" placeholder="mychannel" autocapitalize="off"></div>'
  + '<p class="wm-err" id="wm-err"></p><button class="btn wm-main" data-wm="mkchan">Create channel</button></div>', 'New channel'); $('#wm-cpub').onchange = e => { $('#wm-chw').hidden = !e.target.checked; }; }
function wmPollSheet() { wmSheet('<div class="wm-form"><label class="wm-lab" for="wm-pq">Question</label><input class="wm-in" id="wm-pq" maxlength="300"><label class="wm-lab">Choices</label><div id="wm-po">' + [1, 2].map(i => '<input class="wm-in wm-poi" maxlength="100" placeholder="Choice ' + i + '">').join('') + '</div><button class="btn ghost" id="wm-poadd">Add a choice</button><label class="wm-chk"><input type="checkbox" id="wm-pm"><span><b>Allow several answers</b></span></label><p class="wm-err" id="wm-err"></p><button class="btn wm-main" data-wm="mkpoll">Send poll</button></div>', 'New poll');
  $('#wm-poadd').onclick = () => { const n = document.querySelectorAll('.wm-poi').length; if (n >= 10) return; const i = document.createElement('input'); i.className = 'wm-in wm-poi'; i.maxLength = 100; i.placeholder = 'Choice ' + (n + 1); $('#wm-po').appendChild(i); i.focus(); }; setTimeout(() => $('#wm-pq').focus(), 60); }
function wmFwdSheet(id) { const L = WM.chats.filter(c => wmCanPost(c)).sort((a, b) => wmAct(b) - wmAct(a)).slice(0, 60);
  wmSheet('<div class="wm-pick">' + L.map(c => '<label class="wm-fwr">' + wmAv(c, 'sm') + '<span>' + esc(wmName(c)) + '</span><input type="checkbox" data-fto="' + esc(c.id) + '"></label>').join('') + '</div><button class="btn wm-main" data-wm="fwdgo" data-k="' + esc(id) + '">Forward</button>', 'Forward to…'); }
function wmFolderSheet() { wmSheet('<div class="wm-form"><label class="wm-lab" for="wm-fname">Folder name</label><input class="wm-in" id="wm-fname" maxlength="24"><label class="wm-lab">Chats in it</label><div class="wm-pick">' + WM.chats.map(c => '<label class="wm-fwr">' + wmAv(c, 'sm') + '<span>' + esc(wmName(c)) + '</span><input type="checkbox" data-fchat="' + esc(c.id) + '"></label>').join('') + '</div><button class="btn wm-main" data-wm="mkfold">Save folder</button>'
  + (WM.folder && !WM_FOLD.some(x => x[0] === WM.folder) ? '<button class="btn ghost danger" data-wm="rmfold" data-k="' + esc(WM.folder) + '">Delete the folder “' + esc((WM.prefs.folders.find(f => f.id === WM.folder) || {}).name || '') + '”</button>' : '') + '</div>', 'New folder'); }
/* chat info: people, roles, invite links, bans, the timer, mute, leave; for a DM: their profile, the safety number, block */
async function wmInfo(id) { const c = wmChat(id); if (!c) return; WM.info = { id, invites: null, bans: null }; wmInfoPaint(true);
  if (wmMulti(c) && wmAdmin(c)) { const [a, b] = await Promise.all([apiM('GET', '/v1/msg/chats/' + id + '/invites').catch(() => ({ invites: [] })), apiM('GET', '/v1/msg/chats/' + id + '/bans').catch(() => ({ bans: [] }))]); if (!WM.info || WM.info.id !== id) return; WM.info.invites = a.invites; WM.info.bans = b.bans; wmInfoPaint(); } }
function wmInfoPaint(open) { const I0 = WM.info, c = I0 && wmChat(I0.id); if (!c) return; if (!open && ($('#sheet').hidden || !$('#sheet .wm-info'))) return; /* closed meanwhile: stays closed */ const adm = wmAdmin(c), pub = wmPub(c), canTtl = !wmMulti(c) || adm;
  let h = '<div class="wm-info"><div class="wm-ih">' + wmAv(c, 'big') + '<h2>' + esc(wmName(c)) + '</h2><p class="' + (pub ? 'wm-noe2e' : 'wm-e2e') + '">' + wi(pub ? 'globe' : 'lock', 14) + ' ' + (pub ? 'Public channel · not end-to-end encrypted' : 'End-to-end encrypted') + '</p>' + (c.kind === 'dm' && wmOther(c).handle ? '<p>@' + esc(wmOther(c).handle) + '</p>' : '') + '</div>';
  if (wmMulti(c)) { const about = pub ? c.about || '' : (WM.meta[c.id] || {}).about || '';
    if (adm) h += '<label class="wm-lab" for="wm-iname">Name</label><input class="wm-in" id="wm-iname" maxlength="64" value="' + esc(wmName(c)) + '"><label class="wm-lab" for="wm-iabout">Description</label><textarea class="wm-in" id="wm-iabout" maxlength="500" rows="2">' + esc(about) + '</textarea><button class="btn ghost" data-wm="isave">Save</button>';
    else if (about) h += '<p class="wm-p">' + esc(about) + '</p>'; }
  if (c.kind === 'dm') h += wmSi('iprof', 'user', 'View profile', c.id); /* owner: no safety-number check */
  h += wmSi('mute', c.muted ? 'bell' : 'mute', c.muted ? 'Unmute' : 'Mute', c.id) + wmSi('search', 'search', 'Search this chat');
  if (canTtl && c.kind !== 'self') h += '<h3>Disappearing messages</h3><div class="chips wm-ttl">' + WM_TTL.map(([v, l]) => '<button class="chip' + ((c.ttl || 0) === v ? ' on' : '') + '" data-wm="ttl" data-k="' + v + '">' + l + '</button>').join('') + '</div>';
  if (wmMulti(c)) { const mem = c.members || [];
    h += '<h3>' + (c.kind === 'channel' ? wmPl(c.count || mem.length, 'subscriber') + (mem.length < (c.count || 0) ? ' · admins shown' : '') : wmPl(c.count || mem.length, 'member')) + '</h3><div class="wm-mem">' + mem.map(x => { const me = x.uid === WM.uid, p = x.handle ? WM.people[x.handle] || {} : {}, can = adm && !me && x.handle && x.role !== 'owner' && (x.role !== 'admin' || c.role === 'owner'); if (x.handle) wmPerson(x.handle);
      return '<div class="wm-mr">' + avHTML(p.avatar, p.name || x.handle || '?', 'wm-av sm') + '<span><b>' + esc(me ? 'You' : p.name || (x.handle ? '@' + x.handle : 'Someone')) + '</b><small>' + (x.handle ? '@' + esc(x.handle) : '') + (x.pending ? ' · invited' : '') + '</small></span>' + (x.role !== 'member' ? '<i class="wm-role">' + (x.role === 'owner' ? 'Owner' : 'Admin') + '</i>' : '') + (can ? '<button class="more" data-wm="mem" data-k="' + esc(x.handle) + '" aria-label="Manage @' + esc(x.handle) + '">' + I.more + '</button>' : '') + '</div>'; }).join('') + '</div>';
    if (adm) { const P = wmPeopleBox('wm-add', 'Add people', h2 => wmDo('madd', h2)); h += '<h3>Add people</h3>' + P.html; I0.wireAdd = P.wire;
      h += '<h3>Invite links</h3><div class="chips wm-invt">' + WM_INV.map(([v, l]) => '<button class="chip' + ((I0.ittl == null ? 7 * 864e5 : I0.ittl) === v ? ' on' : '') + '" data-wm="ittl" data-k="' + v + '">' + l + '</button>').join('') + '</div><button class="btn ghost" data-wm="invite">' + wi('link', 18) + ' New invite link</button>';
      h += (I0.invites || []).map(v => { const key = (WM.ikeys || {})[v.code], link = wmLink(v.code, key); return '<div class="wm-inv"><span><b>' + esc(link) + '</b><small>' + wmPl(v.uses || 0, 'join') + (v.expires ? ' · until ' + esc(new Date(v.expires).toLocaleString()) : ' · no expiry') + (key || pub ? '' : ' · made on another device: shows no name') + '</small></span><button class="ib sm" data-wm="icopy" data-k="' + esc(link) + '" aria-label="Copy link">' + wi('copy', 16) + '</button><button class="ib sm" data-wm="irevoke" data-k="' + esc(v.code) + '" aria-label="Turn off link">' + wi('x', 16) + '</button></div>'; }).join('');
      if ((I0.bans || []).length) h += '<h3>Banned</h3>' + I0.bans.map(b => '<div class="wm-mr"><span><b>' + esc(b.handle ? '@' + b.handle : 'Someone') + '</b></span><button class="btn ghost sm" data-wm="unban" data-k="' + esc(b.handle || '') + '">Unban</button></div>').join(''); } }
  if (c.kind === 'dm') h += wmSi('cblock', 'ban', 'Block', c.id, 'danger');
  if (c.kind !== 'self') h += wmSi('cleave', 'trash', c.kind === 'channel' ? 'Leave channel' : c.kind === 'group' ? 'Leave group' : 'Delete chat', c.id, 'danger');
  const s = $('#sheet'), y = s.firstElementChild && !s.hidden ? s.firstElementChild.scrollTop : 0; wmSheet(h + '</div>'); if (s.firstElementChild) s.firstElementChild.scrollTop = y; if (I0.wireAdd) I0.wireAdd(true); }
async function wmSafety(chatId) { const c = wmChat(chatId || WM.open); if (!c) return; const o = wmOther(c), K = await wmKeys(c.id, true), m = K.list.members.find(x => x.uid === o.uid); if (!m || !m.identity) return toast('They have no message keys');
  const n = wmE().formatSafetyNumber(await wmE().safetyNumber(WM.id.pub, m.identity)); delete WM.changed[o.uid];
  wmSheet('<p class="wm-p">Compare these numbers with ' + esc(wmName(c)) + ', in person or on a call. If they match on both phones or computers, nobody is in the middle of your chat.</p><p class="wm-sn">' + esc(n) + '</p>', 'Safety number'); wmPaintBody(); }
async function wmMemberAct(chatId, a, who) {
  const run = async () => { if (a === 'admin' || a === 'member') await apiM('POST', '/v1/msg/chats/' + chatId + '/role', { who: '@' + who, role: a }); else await apiM('POST', '/v1/msg/chats/' + chatId + '/members/' + a, { who: '@' + who });
    toast(a === 'admin' ? '@' + who + ' is an admin' : a === 'member' ? '@' + who + ' is no longer an admin' : a === 'ban' ? '@' + who + ' is banned' : a === 'unban' ? '@' + who + ' is unbanned' : '@' + who + ' was removed'); await wmRefresh(true); wmInfo(chatId); };
  if (a === 'ban' || a === 'remove') return wmSure(a === 'ban' ? 'Ban @' + who + '?' : 'Remove @' + who + '?', a === 'ban' ? 'They are removed and can’t join again by link or be added back until you unban them.' : 'They are removed. They can join again with an invite link.', a === 'ban' ? 'Ban' : 'Remove', run);
  return run(); }
async function wmChatAct(a, id) { const c = wmChat(id); if (!c) return;
  const run = async () => { await apiM('POST', '/v1/msg/chats/' + id + '/' + a, {});
    if (a === 'accept') { WM.reqs = WM.reqs.filter(x => x.id !== id); c.state = 'inbox'; if (!WM.chats.some(x => x.id === id)) WM.chats.unshift(c); WM.box = 'inbox'; toast('Accepted'); }
    else { WM.chats = WM.chats.filter(x => x.id !== id); WM.reqs = WM.reqs.filter(x => x.id !== id); if (WM.open === id) WM.open = null; if (WM.box === 'requests' && !WM.reqs.length) WM.box = 'inbox'; toast(a === 'block' ? 'Blocked' : a === 'leave' && wmMulti(c) ? 'You left' : 'Deleted'); }
    wmClose(); wmPaint(true); wmRefresh(true); };
  if (a === 'block') return wmSure('Block ' + wmName(c) + '?', 'They won’t be able to message you or see your posts, and you won’t see theirs. You can unblock them from their profile.', 'Block', run);
  if (a === 'leave') return wmSure(c.kind === 'channel' ? 'Leave this channel?' : c.kind === 'group' ? 'Leave this group?' : 'Delete this chat?', c.kind === 'channel' ? 'You stop getting its posts. You can join again with its link.' : c.kind === 'group' ? 'You stop getting its messages. Someone in it can add you again.' : 'It goes from your list. If they write again, it comes back.', c.kind === 'group' ? 'Leave' : c.kind === 'channel' ? 'Leave' : 'Delete', run);
  return run(); }
async function wmPrefs(id, set) { const r = await apiM('POST', '/v1/msg/chats/' + id + '/prefs', set), c = wmChat(id); if (c) { c.pinned = r.pinned; c.archived = r.archived; }
  if (set.archived !== undefined) { toast(set.archived ? 'Archived. New messages bring it back, unless it’s muted.' : 'Back in your chats'); if (set.archived && WM.open === id && WM.box !== 'archived') { WM.open = null; wmPaint(true); } } else toast(set.pinned ? 'Pinned to the top' : 'Unpinned'); wmPaintList(); }
async function wmMute(id) { const c = wmChat(id); const r = await apiM('POST', '/v1/msg/chats/' + id + '/mute', { muted: !c.muted }); c.muted = r.muted; toast(c.muted ? 'Muted: no cards, and it isn’t counted in the badge' : 'Unmuted'); wmPaintList(); wmBadge(); wmInfoPaint(); wmPaintConv(); }

/* ---------- everything you can tap ---------- */
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-wm]'); if (!b || !WM) return; e.preventDefault(); wmDo(b.dataset.wm, b.dataset.k, b).catch(x => toast(x.message || String(x))); });
/* calls (src/calls-web.js): the call screen, the incoming-call card, the header buttons and the call lines between messages */
${callsWebJS}
async function wmDo(a, k, b) {
  const chat = WM.open, c = chat && wmChat(chat);
  switch (a) {
    case 'close': return wmClose();
    case 'retry': return wmInit(true);
    case 'setup': { const p1 = ($('#wm-pin') || {}).value || '', p2 = ($('#wm-pin2') || {}).value || ''; if (!/^\\d{4,12}$/.test(p1)) { WM.pinErr = 'Use 4 to 12 digits'; return wmPaint(); } if (p1 !== p2) { WM.pinErr = 'The two PINs aren’t the same'; return wmPaint(); } WM.pinErr = ''; return wmSetup(p1); }
    case 'unlock': { const p = ($('#wm-pinu') || {}).value || ''; if (p.length < 4) { WM.pinErr = 'Enter your PIN'; return wmPaint(); } return wmRestore(p); }
    case 'reset': return wmSure('Reset your message keys?', 'Messages sent before can’t be read anymore, on any device. People you talk to see that your keys changed. Your chats and contacts stay.', 'Reset', () => { WM.resetting = true; WM.st = 'new'; WM.pinErr = ''; wmPaint(); });
    case 'unreset': WM.resetting = false; return wmInit(true);
    case 'open': return wmOpenChat(k);
    case 'back': WM.open = null; wmSockClose(); return wmPaint(true);
    case 'box': return wmFilter(k === 'requests' || k === 'archived' ? k : 'all');
    case 'folder': case 'filter': return wmFilter(k);
    case 'filters': return wmFilterSheet();
    case 'lqx': { WM.q = ''; const i = $('#wm-lq'); if (i) { i.value = ''; i.focus(); } return wmPaintList(); }
    case 'racc': return wmChatAct('accept', k);
    case 'rdel': return wmChatAct('decline', k);
    case 'cread': { wmClose(); const cc = wmChat(k); if (!cc || !cc.unread) return; cc.unread = 0; cc.lastRead = cc.ver; wmPaintList(); wmBadge(); await apiM('POST', '/v1/msg/chats/' + k + '/read', { seq: cc.ver }).catch(() => {}); return wmRefresh(true); }
    case 'folders': return wmFolderSheet();
    case 'mkfold': { const name = (($('#wm-fname') || {}).value || '').trim().slice(0, 24), chats = [...document.querySelectorAll('#sheet [data-fchat]:checked')].map(x => x.dataset.fchat); if (!name) return toast('Name the folder');
      WM.prefs = WM.prefs || { v: 1, folders: [] }; if (WM.prefs.folders.length >= 10) return toast('You can have 10 folders'); const f = { id: 'f' + Date.now().toString(36), name, chats }; WM.prefs.folders.push(f); wmClose(); WM.folder = f.id; wmPaintList(); await wmPrefsSave(); return toast('Folder saved'); }
    case 'rmfold': WM.prefs.folders = WM.prefs.folders.filter(f => f.id !== k); WM.folder = 'all'; wmClose(); wmPaintList(); return wmPrefsSave();
    case 'cfold': { const [cid, fid] = k.split('|'), f = WM.prefs.folders.find(x => x.id === fid); if (!f) return; if (f.chats.includes(cid)) f.chats = f.chats.filter(x => x !== cid); else f.chats.push(cid); wmClose(); wmPaintList(); await wmPrefsSave(); return toast(f.chats.includes(cid) ? 'Added to ' + f.name : 'Removed from ' + f.name); }
    case 'new': case 'newdm': return wmNewDm();
    case 'newgroup': WM.gsel = []; return wmNewGroup();
    case 'newchan': return wmNewChan();
    case 'mkgroup': return wmGroup();
    case 'mkchan': return wmMakeChannel();
    case 'joinask': WM.join = null; return wmJoinPaint();
    case 'joinlook': return wmJoinLook((($('#wm-jl') || {}).value || ''));
    case 'joinlink': return wmJoinLook(k);
    case 'joingo': return wmJoinGo();
    case 'saved': wmClose(); return wmSaved();
    case 'rowmenu': return wmRowMenu(k);
    case 'cpin': wmClose(); return wmPrefs(k, { pinned: !wmChat(k).pinned });
    case 'carch': wmClose(); return wmPrefs(k, { archived: !wmChat(k).archived });
    case 'cmute': wmClose(); return wmMute(k);
    case 'cblock': return wmChatAct('block', k);
    case 'cleave': return wmChatAct('leave', k);
    case 'accept': case 'decline': case 'block': return wmChatAct(a, chat);
    case 'mute': return wmMute(chat || (WM.info && WM.info.id));
    case 'ntopen': { const d = b.closest('.wm-card'); if (d) d.remove(); cdHide(); rClear(); st.tab = 'messages'; st.acct = false; st.open = null; st.proj = null; const cc = wmChat(k); WM.box = cc && cc.state === 'request' ? 'requests' : 'inbox'; WM.open = k; render(); return wmOpenChat(k); }
    case 'ntclose': { const d = b.closest('.wm-card'); if (d) d.remove(); return; }
  }
  if (!c) return;
  switch (a) {
    case 'send': return wmSendNow();
    case 'attach': return wmSheet(wmSi('pickfile', 'img', 'Photo or file (up to 25 MB)') + wmSi('song', 'song', 'Song from your library') + (c.kind !== 'self' ? wmSi('poll', 'poll', 'Poll') : ''), 'Send');
    case 'pickfile': wmClose(); return wmPickFile();
    case 'song': return wmSongSheet();
    case 'songsend': return wmSongSend(k);
    case 'poll': return wmPollSheet();
    case 'mkpoll': { const q = (($('#wm-pq') || {}).value || '').trim(), opts = [...document.querySelectorAll('.wm-poi')].map(i => i.value.trim()).filter(Boolean), multi = !!(($('#wm-pm') || {}).checked);
      if (!q || opts.length < 2) { $('#wm-err').textContent = 'Write a question and at least two choices'; return; } wmClose(); await wmSend(chat, { text: '', poll: { q, opts, multi } }); return wmLoad(chat); }
    case 'unpend': { const p = WM.pend[chat]; if (p && p.url) URL.revokeObjectURL(p.url); delete WM.pend[chat]; return wmPaintPend(); }
    case 'mic': return WM.rec ? wmRecStop(true) : wmRecStart();
    case 'recsend': return wmRecStop(true);
    case 'reccancel': return wmRecStop(false);
    case 'noreply': return wmTakeReply(chat);
    case 'noedit': { delete WM.editing[chat]; const t = $('#wm-text'); if (t) { t.value = ''; wmGrow(t); } return wmPaintBar(); }
    case 'm': return wmMsgMenu(k);
    case 'emo': wmClose(); return wmReact(chat, k, b.dataset.e);
    case 'rx': return wmReact(chat, k, b.dataset.e);
    case 'reply': wmClose(); return wmReplyStart(k);
    case 'edit': wmClose(); return wmEditStart(k);
    case 'copy': { wmClose(); const p = wmP(wmMsg(chat, k)); try { await navigator.clipboard.writeText(p.text); toast('Copied'); } catch (e) { toast('Couldn’t copy'); } return; }
    case 'fwd': return wmFwdSheet(k);
    case 'fwdgo': { const to = [...document.querySelectorAll('#sheet [data-fto]:checked')].map(x => x.dataset.fto); if (!to.length) return toast('Pick a chat'); wmClose(); return wmForward(chat, k, to); }
    case 'pin': wmClose(); return wmPin(chat, k, !(c.pins || []).includes(k));
    case 'unpin': return wmPin(chat, k, false);
    case 'hide': wmClose(); return wmDelete(chat, k, false);
    case 'del': return wmSure('Delete for everyone?', 'It goes from this chat for everyone in it, on all their devices. This can’t be undone.', 'Delete for everyone', () => wmDelete(chat, k, true));
    case 'jump': return wmJump(k);
    case 'pinjump': { const pins = c.pins || []; WM.pinIdx = WM.pinIdx || {}; WM.pinIdx[chat] = (((WM.pinIdx[chat] || 0) + 1) % Math.max(1, pins.length)); await wmJump(k); return wmPaintPins(); }
    case 'older': return wmLoad(chat, true);
    case 'vote': return wmVote(chat, k, +b.dataset.i);
    case 'unvote': return wmVote(chat, k, 0, true);
    case 'play': return wmPlay(k);
    case 'speed': { WA.speed = WA.speed === 1 ? 1.5 : WA.speed === 1.5 ? 2 : 1; const f = WA.id && wmFileById(WA.id); if (f && f.kind === 'voice') WA.a.playbackRate = WA.speed; document.querySelectorAll('.wm-vs').forEach(x => { x.textContent = WA.speed + '×'; }); return; }
    case 'fsave': return wmSaveFile(k);
    case 'img': { const u = WM.imgs[k]; if (!u || /^(busy|gone)$/.test(u)) return; const d = document.createElement('div'); d.className = 'wm-iv'; d.innerHTML = '<img src="' + u + '" alt="Picture"><button class="ib" aria-label="Close">' + wi('x') + '</button>'; d.onclick = () => d.remove(); document.body.appendChild(d); return; }
    case 'search': wmClose(); WM.search = { chat, q: '', hits: [], i: 0 }; return wmPaintSearch();
    case 'qprev': return wmSearchGo(1);
    case 'qmore': { const s = WM.msgs[chat]; let n = 0; while (s && s.more && n++ < 10) await wmLoad(chat, true); wmSearchRun(WM.search && WM.search.q); return toast(s && s.more ? 'Searched 10 more pages. Tap again for more.' : 'Searched the whole chat'); }
    case 'qclose': WM.search = null; wmPaintSearch(); return wmPaintBody();
    case 'info': return wmInfo(chat);
    case 'safety': return wmSafety(chat);
  }
  const I0 = WM.info, ic = I0 && wmChat(I0.id); if (!ic) return;
  switch (a) {
    case 'iprof': wmClose(); return rGo('#/u/' + encodeURIComponent(wmOther(ic).handle));
    case 'ttl': { const r = await apiM('POST', '/v1/msg/chats/' + ic.id + '/ttl', { ttl: +k }); ic.ttl = r.ttl; toast(r.ttl ? 'New messages disappear after ' + wmTtlName(r.ttl) : 'Disappearing messages are off'); wmInfoPaint(); return wmPaintConv(); }
    case 'isave': { const name = (($('#wm-iname') || {}).value || '').trim().slice(0, 64), about = (($('#wm-iabout') || {}).value || '').trim().slice(0, 500); if (!name) return toast('Give it a name');
      if (ic.public) Object.assign(ic, (await apiM('POST', '/v1/msg/chats/' + ic.id + '/profile', { title: name, about })).chat); else await wmMetaSend(ic.id, { name, about }); toast('Saved'); wmPaintList(); wmPaintHead(); return wmInfoPaint(); }
    case 'mem': { const x = (ic.members || []).find(y => y.handle === k); if (!x) return; return wmSheet((ic.role === 'owner' ? wmSi('mrole', 'shield', x.role === 'admin' ? 'Remove as admin' : 'Make admin', k) : '') + wmSi('mremove', 'x', 'Remove from the ' + (ic.kind === 'channel' ? 'channel' : 'group'), k, 'danger') + wmSi('mban', 'ban', 'Ban', k, 'danger'), '@' + k); }
    case 'mrole': { const x = (ic.members || []).find(y => y.handle === k); return wmMemberAct(ic.id, x && x.role === 'admin' ? 'member' : 'admin', k); }
    case 'mremove': return wmMemberAct(ic.id, 'remove', k);
    case 'mban': return wmMemberAct(ic.id, 'ban', k);
    case 'unban': return wmMemberAct(ic.id, 'unban', k);
    case 'madd': { const r = await apiM('POST', '/v1/msg/chats/' + ic.id + '/members', { add: ['@' + String(k).replace(/^@/, '')] }); toast(r.added.length ? 'Added' : 'Not added: ' + ((r.skipped[0] || {}).reason === 'no-keys' ? 'they haven’t turned on messages' : (r.skipped[0] || {}).reason === 'not-allowed' ? 'they don’t accept messages from you' : (r.skipped[0] || {}).reason || 'unknown')); await wmRefresh(true); return wmInfo(ic.id); }
    case 'ittl': I0.ittl = +k; return wmInfoPaint();
    case 'invite': { const E = wmE(); let preview = null, key = null;
      if (!ic.public) { const card = await E.encryptAttachment(E.utf8(JSON.stringify({ name: WM.names[ic.id] || wmName(ic), about: (WM.meta[ic.id] || {}).about || '' }))); key = card.ref.k; preview = { blob: E.b64u(card.blob), size: card.ref.size, cs: card.ref.cs, hash: card.ref.hash }; }
      const r = await apiM('POST', '/v1/msg/chats/' + ic.id + '/invites', { expires: (I0.ittl == null ? 7 * 864e5 : I0.ittl) || null, preview }); if (key) { WM.ikeys[r.code] = key; wmSave('ikeys', WM.ikeys); }
      const link = wmLink(r.code, key); try { await navigator.clipboard.writeText(link); toast('Invite link made and copied'); } catch (e) { toast('Invite link made'); } return wmInfo(ic.id); }
    case 'icopy': try { await navigator.clipboard.writeText(k); toast('Link copied'); } catch (e) { toast(k); } return;
    case 'irevoke': await apiM('POST', '/v1/msg/chats/' + ic.id + '/invites/' + k + '/revoke', {}); toast('Link turned off'); return wmInfo(ic.id);
  }
}
/* signing in: if this browser already holds message keys for the account, messages start (badge, cards) on every page */
auth.onAuthStateChanged(async u => { if (!u) { wmSockClose(); WM = null; WMU = 0; wmBadge(); return; }
  if (WMJ) { st.tab = 'messages'; render(); }
  const have = await WDB.get('keys:' + u.uid).catch(() => null); if (have || st.tab === 'messages') wmInit(); else wmUnreadFetch(); });
/* opened from an invite link: /app?join=<code>#<key> */
(function () { const q = new URLSearchParams(location.search).get('join'); if (!q || !/^[A-Za-z0-9_-]{8,40}$/.test(q)) return; const key = (location.hash || '').replace(/^#/, ''); WMJ = { code: q, key: /^[A-Za-z0-9_-]{20,60}$/.test(key) ? key : null };
  try { history.replaceState(null, '', location.pathname); } catch (e) { } st.tab = 'messages'; })();
/* ===== bh-web-messages (end) ===== */
auth.onAuthStateChanged(u => { if (u) { setTimeout(hubStart, 0); setTimeout(buyReturn, 0); } else hubStop(); st.mine = null; st.cloud = null; st.prof = null; st.folder = null; st.mineTried = false; st.pset = false; st.aed = false; st.aedS = null; st.postC = null; st.bmC = null; render(); if (u) loadProfile().then(p => { render(); const k = 'compass.askedName.' + u.uid; let asked = false; try { asked = !!localStorage.getItem(k); } catch (e) { } if (!p.username && !st.profErr && !asked) { try { localStorage.setItem(k, '1'); } catch (e) { } st.acct = true; render(); } }); });
/* ===== bh-motion: screens, sheets and Now Playing move once, when they open; a redraw of the same screen never replays ===== */
(function () {
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, cv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), ms = n => parseFloat(cv(n)) || 0;
  const idOf = x => x && typeof x === 'object' ? (x.id || x.key || x.name || x.handle || '') : x, deep = () => (st.proj || st.open || st.artist || st.uview || st.folder || st.cset || st.bmk || st.lsub) ? 1 : 0;
  const screenKey = () => [st.tab, idOf(st.proj), idOf(st.open), idOf(st.folder), st.acct, st.cset, st.bmk, idOf(st.artist), idOf(st.uview), st.lsub].join('|'), filterKey = () => [st.chip, st.sort, st.layout, st.ptab].join('|');
  function enter(kind) { const V = document.getElementById('view'); if (!V || !V.children.length) return; const big = V.getElementsByTagName('*').length > 1200, tab = kind === 'tab' && !big;
    const from = { fwd: { opacity: 0, transform: 'translateX(28px) scale(.99)' }, back: { opacity: 0, transform: 'translateX(-20px) scale(.995)' }, tab: { opacity: .3, transform: 'scale(.985)', ...(tab ? { filter: 'blur(6px)' } : {}) }, filter: { opacity: .4, transform: 'translateY(6px)' } }[kind];
    const to = { opacity: 1, transform: 'none', ...(tab ? { filter: 'blur(0px)' } : {}) }, ease = kind === 'tab' ? cv('--ease-out') : cv('--spring'), d = ms(kind === 'filter' ? '--d-med' : '--d-page'), gap = kind === 'filter' ? 0 : ms('--stagger');
    [...V.children].forEach((el, i) => { if (getComputedStyle(el).position === 'fixed') return; el.animate([from, to], { duration: d, easing: ease || 'ease-out', delay: Math.min(i, 5) * gap, fill: 'backwards' }); }); }
  function navThumb() { const n = document.querySelector('nav'); if (!n) return; const b = n.querySelector('button.on'); if (!b || !b.offsetWidth) { n.classList.remove('nt-on'); return; } const nr = n.getBoundingClientRect(), r = b.getBoundingClientRect(), was = n.classList.contains('nt-on');
    n.style.setProperty('--ix', (r.left - nr.left + 8) + 'px'); n.style.setProperty('--iy', (r.top - nr.top + 6) + 'px'); n.style.setProperty('--iw', Math.max(0, r.width - 16) + 'px'); n.style.setProperty('--ih', Math.max(0, r.height - 12) + 'px'); n.classList.add('nt-on');
    if (!was) requestAnimationFrame(() => requestAnimationFrame(() => n.classList.add('nt-go'))); }
  const _render = render; let lastS = null, lastF = null, lastD = 0;
  render = function () { const s = screenKey(), f = filterKey(), d = deep(), r = _render.apply(this, arguments);
    try { if (lastS !== null && !calm()) { if (s !== lastS) enter(d > lastD ? 'fwd' : d < lastD ? 'back' : 'tab'); else if (f !== lastF) enter('filter'); } navThumb(); } catch (e) { }
    lastS = s; lastF = f; lastD = d; return r; };
  addEventListener('resize', () => requestAnimationFrame(navThumb));
  const opened = (id, fn) => { const el = document.getElementById(id); if (!el) return; new MutationObserver(m => { if (!el.hidden && !calm() && m.some(x => x.attributeName === 'hidden')) fn(el); }).observe(el, { attributes: true, attributeFilter: ['hidden'] }); };
  opened('sheet', s => { const box = s.firstElementChild, wide = matchMedia('(min-width: 900px)').matches; s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--d-med'), easing: cv('--ease-out') || 'ease-out' });
    if (box) box.animate(wide ? [{ opacity: 0, transform: 'translateY(14px) scale(.95)' }, { opacity: 1, transform: 'none' }] : [{ transform: 'translateY(60%)' }, { transform: 'none' }], { duration: ms('--d-slow'), easing: cv('--spring') || 'ease-out' }); });
  opened('fdlg', s => { s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--d-med'), easing: cv('--ease-out') || 'ease-out' }); const b = s.querySelector('.fdlg-box'); if (b) b.animate([{ opacity: 0, transform: 'translateY(-10px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: ms('--d-slow'), easing: cv('--spring') || 'ease-out' }); });
  opened('np', n => { n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--d-fast'), easing: cv('--ease-out') || 'ease-out' }); n.animate([{ transform: 'translateY(42%) scale(.9)' }, { transform: 'none' }], { duration: ms('--d-slow'), easing: cv('--spring') || 'ease-out' }); });
  /* drag a sheet down by its grab bar to close it */
  const sh = document.getElementById('sheet'); let dr = null;
  if (sh) { sh.addEventListener('pointerdown', e => { const g = e.target.closest && e.target.closest('.grab'), box = sh.firstElementChild; if (!g || !box || e.button) return; dr = { id: e.pointerId, y: e.clientY, dy: 0, v: 0, py: e.clientY, pt: performance.now(), box }; try { g.setPointerCapture(e.pointerId); } catch (x) { } });
    sh.addEventListener('pointermove', e => { if (!dr || e.pointerId !== dr.id) return; const t = performance.now(), dy = e.clientY - dr.y; dr.v = (e.clientY - dr.py) / Math.max(1, t - dr.pt); dr.py = e.clientY; dr.pt = t; dr.dy = dy > 0 ? dy : dy / 4; dr.box.style.transform = 'translateY(' + dr.dy + 'px)'; });
    const end = e => { if (!dr || e.pointerId !== dr.id) return; const { box, dy, v } = dr; dr = null; box.style.transform = '';
      if (e.type === 'pointerup' && (dy > 110 || v > .6) && !calm()) { const a = box.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(100%)' }], { duration: ms('--d-med'), easing: cv('--ease-in') || 'ease-in', fill: 'forwards' }); a.finished.then(() => { sh.hidden = true; a.cancel(); }).catch(() => { sh.hidden = true; }); }
      else if (e.type === 'pointerup' && dy > 110) sh.hidden = true;
      else if (dy > 0 && !calm()) box.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: ms('--d-slow'), easing: cv('--spring') || 'ease-out' }); };
    sh.addEventListener('pointerup', end); sh.addEventListener('pointercancel', end); }
})();
routeParse(); if (st.artist || st.openRouted) st.tab = 'store'; /* bh-artist-web: opened from a link to #/artist/<handle> (or #/u/<handle>) */
render();

(() => { let tip; const show = el => { const t = (el.getAttribute('data-tip') || '').split(String.fromCharCode(10)); if (!tip) { tip = document.createElement('div'); tip.id = 'cbtip'; document.body.appendChild(tip); }
  tip.textContent = ''; const b = document.createElement('b'); b.textContent = t[0] || ''; const s = document.createElement('span'); s.textContent = t.slice(1).join(' '); tip.append(b, s);
  const r = el.getBoundingClientRect(); tip.style.left = '0px'; tip.style.top = '0px'; tip.classList.add('on'); const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px'; tip.style.top = (r.bottom + 6 + h > innerHeight - 8 ? r.top - h - 6 : r.bottom + 6) + 'px'; };
  const hide = () => tip && tip.classList.remove('on');
  document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.stm-cb'); el ? show(el) : hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('.stm-cb'); el ? show(el) : hide(); });
  document.addEventListener('scroll', hide, true); })();
</script></body></html>`;
