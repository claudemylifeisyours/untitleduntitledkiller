// The CD Creator's design model and painting, copied out of the desktop app (index.html) at build time, so a design drawn on the
// phone looks exactly like it does on the computer: the sheet sizes, fonts, layers (text, pictures, shapes, effects, blend modes,
// adjustment layers, masks, crops), the case's spines, and the Simple Creator's starter designs and layouts.
// Each piece is taken by its name; the build stops if one is missing, so a rename on the desktop can't slip through.
// Globals the desktop code expects (S, UI, srcs, cdDirty, the library helpers) are stood in for by web/creator/shim.js.
import fs from 'node:fs';

// top-level declarations, by name, in the order they're needed
const NAMES = [
  // sizes
  'BLEED', 'SHEETS', 'VIN', '@Object.assign(SHEETS, {', 'VIN_KEYS', 'VIN_FACES', 'ART', '@SHEETS.art = ', 'ART_KEYS', 'ART_LAYOUTS', 'T100', 'CD_KEYS',
  // fonts
  'FONT_LIB', 'WEIGHT_NAMES', 'LEGACY_FONTS', 'fontEntry', 'fontWeights', 'fontStack', 'fontQuery', 'fontLinks', 'linkFont', 'fontSpec', 'ensureFont', 'fixText', 'waitFonts',
  // model helpers
  'stripEdge', 'trayToStrip', 'stripXform', 'toHex', 'shade', 'isCD100', 'isVinD', 'isArtD', 'cdInsFix', 'layerH', 'hitLayer',
  'gray', 'andList', 'feats', 'featPlace', 'creditLine', 'hasDiscs', 'discOf', 'discGroups', 'discLabel', 'colTracks', 'projArtists', 'projArtist', 'fmt',
  'tracklistText', 'autoDesign', 'autoVinyl', 'autoArt',
  // painting
  'imgCache', 'getImg', 'BLENDS', 'hexA', 'layerFancy', 'drawLayer', 'layerBody', 'paintBg', 'insOn', 'sheetOff', 'sheetNone', 'trayBg', 'stripFill', 'paintBlank',
  'paintSheet', 'paintGuides100', 'paintGuidesVin', 'paintGuidesArt', 'paintGuides', 'sheetGuides', 'printSheetCanvas',
  // adjustment layers and masks (bh-psui)
  'psuLM', 'psuCanvas', 'PSU_ADJ', 'psuAdjRun', 'psuOff', 'psuFree', 'psuMaskApply', 'psuMaskOn', 'psuAdjDraw', 'psuMaskedDraw',
  // Simple Creator layouts
  'sxLum', 'sxInk', 'sxPal', 'sxAdjLayer', 'SX_LAYOUTS', 'SX_LSTYLE', 'sxLayoutBuild',
];

function grab(lines, i) {
  const out = [lines[i]];
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j];
    if (l === '' || /^[\s}\])]/.test(l)) { out.push(l); continue; }
    break;
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out.join('\n');
}

export function extractCore(indexHtml) {
  const lines = indexHtml.split('\n'), parts = [], seen = new Set();
  for (const n of NAMES) {
    let i;
    if (n[0] === '@') i = lines.findIndex(l => l.startsWith(n.slice(1)));
    else { const re = new RegExp('^(?:const|let|function|async function) ' + n.replace(/\$/g, '\\$') + '\\b'); i = lines.findIndex(l => re.test(l)); }
    if (i < 0) throw new Error('extract-core: "' + n + '" is not in index.html any more (the desktop CD Creator changed: update ios-app/scripts/extract-core.mjs)');
    if (seen.has(i)) continue; seen.add(i);
    parts.push(grab(lines, i));
  }
  // the colour helpers the adjustment layers call (psu*), followed until none is missing
  for (let more = true; more;) { more = false; const have = parts.join('\n');
    for (const n of new Set(have.match(/\bpsu[A-Z]\w*/g) || [])) { if (new RegExp('^(?:const|let|function) ' + n + '\\b', 'm').test(have)) continue;
      const i = lines.findIndex(l => new RegExp('^(?:const|let|function) ' + n + '\\b').test(l)); if (i < 0 || seen.has(i)) continue; seen.add(i); parts.push(grab(lines, i)); more = true; } }
  return parts.join('\n');
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const src = fs.readFileSync(process.argv[2], 'utf8');
  process.stdout.write(extractCore(src));
}
