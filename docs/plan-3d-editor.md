# Plan: Compass 3D Image Editor

The CD Creator in Compass Music Player now works like Photoshop: a menu bar, modular panels, selections, pixel and adjustment
layers, masks, filters and Free Transform, on the print sheets and on the 3D case. This is the groundwork for
**Compass 3D Image Editor**, a separate app in which any 3D object can be textured with the same layers.
This document describes how the work is built, where the line between the editor core and the CD Creator runs, what
moves to the new app, and how arbitrary objects would be UV-textured.

All of the code is in `index.html`, in the blocks marked `bh-psui` (CSS between `bh-psui:css:start` and `bh-psui:css:end`;
JavaScript between `bh-psui:js:start` and `bh-psui:js:end`). Two one-line hooks sit in the CD Creator itself: `layerH`
gives every non-text layer a box, and `drawLayer` applies a layer's skew.

## 1. Architecture

The editor has four parts. Each sits behind the `CIE` object (Compass Image Editor).

| Part | What it is | Where |
| --- | --- | --- |
| Document and layer model | A document is a set of **sheets**: flat surfaces in millimetres with a bleed, each with a background and a stack of layers. | `CIE.doc`, `CIE.layers` |
| Renderer | Paints one sheet onto any 2D canvas at any scale: on screen, into a texture, or into a 300 dpi print file. | `paintSheet` → `drawLayer` (wrapped by `CIE.render`) |
| Tools | Pointer handlers that receive positions in sheet millimetres. They work unchanged on the flat sheet and on a 3D model. | `CIE.tools` |
| Panels and workspace | The panels, the dock columns, the floating windows (at most 6), the menu bar and the workspace presets. | `CIE.panels`, `CIE.workspace`, `CIE.menus` |

### Layers

A layer is a plain JSON object in its sheet's `layers` array. It is saved, synced, undone and exported as-is.

- **Common fields.** Every layer has `id`, `name`, position `x` and `y`, width `w`, aspect `ar`, rotation `rot`, flips `flipX`
  and `flipY`, skew `skx` and `sky` (in degrees), opacity `op`, blend mode `blend`, `hidden` and `locked`. Optional
  fields add effects (`fx`), group membership (`g` and `gn`), a mask, clipping and a crop.
- **Kinds of layer:**
  - `text` and `shape`: as the CD Creator had them.
  - `img`: a picture, stored under `src`, a key in the picture store (IndexedDB, the `cdimg:` keys).
  - Pixel layers: an `img` with `px: 1`. Painting draws on a canvas copy of the picture, and every finished stroke is
    stored as a new PNG under a new key. Because a step only changes `src`, Undo goes back to the older key.
    Saving, cloud sync, the CD kit and the `.compasscd` file all treat pixel layers as ordinary pictures.
  - `adj`: an adjustment layer, `adj: { k, ...settings }`. The kinds are Brightness/Contrast (`bc`), Levels (`lv`),
    Curves (`cv`), Hue/Saturation (`hs`), Black & White (`bw`), Invert (`inv`) and Color Balance (`cb`).
- **Mask.** `mask: { src, off }` is a picture the size of the layer's box. White shows the layer and black hides it; the
  picture's alpha carries the value. The mask moves and turns with its layer.
- **Clipping.** `clip: true` clips the layer to the nearest unclipped layer below it, its base. The group takes the
  base's opacity and blend mode.
- **Crop.** `crop: [left, top, right, bottom]`, as fractions of the picture. It is not destructive: Crop again can bring
  the edges back.
- **Guides.** A sheet keeps its guides in `sd.guides`.

### Renderer

`paintSheet(ctx, key, sheet, pxPerMm, design, mode)` is the only way a sheet becomes pixels: the editor view, the
Navigator, the 3D textures, the print files and the CD kit all use it. `drawLayer` is wrapped (`CIE.render`):

- An **adjustment layer** reads what is already on the canvas, adjusts a copy, cuts the copy with the mask and lays it
  back at its opacity.
- A **masked layer** is drawn alone on a scratch canvas, cut by its mask, then composited.
- A **clipping group** is the base and its clipped layers, drawn together on a scratch canvas.

Scratch canvases come from a small pool, so nothing is allocated per frame.

### Tools

A tool is `{ d2, d3, want?, down(e, at), move(e, at), up(e, at) }`. The `at` argument is `{ sheet, x, y }` in millimetres.

- On the print sheet, `at` comes from the canvas position.
- On the 3D case, `at` comes from `pick(e)`, a ray cast into the model whose UV hit is turned back into sheet
  millimetres. This is why the Brush and the Eraser paint on the 3D case with no 3D-specific code.
- The tools are Move, the Marquees, Lasso, Magic Wand, Crop, Eyedropper, Brush, Eraser, Gradient, Paint Bucket, Type,
  the Shapes, Hand and Zoom. Free Transform and Crop are *modes* with their own options bar and pointer handling.

### Panels and workspace

- **Panels.** A panel is `{ t, ic, key?, build(body), render(body) }`. Hosted panels wrap DOM that existing code already
  paints: Properties, Layers, and the bh-drawer Content Drawer.
- **Workspace.** The layout is saved in `S.cd.ws` as plain JSON:
  - `L` and `R`: the left and right columns, each `{ w, ic, g: [groups] }`.
  - `F`: the floating windows (at most 6).
  - `last`: where each closed panel was.
  - A group is `{ id, tabs, on, h, min }`; a floating window is a group with `x`, `y`, `w` and `h`.
- **Presets.** Essentials, Painting, Typography and 3D are functions that return a fresh layout.

## 2. The API boundary

Everything the new app needs is reachable through `CIE`:

```
CIE.doc        keys(), size(key), sheet(key), design(), flat(key, pxPerMm, onlyLayer), rgb(key, x, y, n)
CIE.layers     newPixel, rasterize, mask, clip, mergeDown, matrix(L, w, h, box), frame(L), commit(id, mask, label)
CIE.px         live canvases of pixel layers (getImg reads them first); busy (the commit queue)
CIE.sel        get, apply(shape, mode), set, has(key, x, y), forLayer(matrix, w, h)
CIE.render     base drawLayer, the scratch-canvas pool, the layer → stack map
CIE.adjust     kinds, order, run(imageData, settings), addLayer(k), onPixels(k)
CIE.filters    kinds, run(k, settings)
CIE.tools      list, pointer, options, rail, keys, add(id, def, pointer, options)
CIE.panels     list, add, open, close, shown, render
CIE.workspace  get, presets, use, layout, maxFloating
CIE.menus      add(name, () => items), acts
CIE.color      get, set('fg' | 'bg', hex)
CIE.history    undo, redo, state()
CIE.overlay    painters, paint()        (marching ants, guides, crop box, brush outline)
CIE.dialog(o)  the small dialog used by filters and pixel adjustments
```

**The CD-specific side is the adapter.** It covers:

- `SHEETS`, `design(c)` and the sheet keys (CD100 or vinyl);
- `paintSheet`'s CD details: the disc circle, the spine strips of the tray card, CD100 bleed and guides;
- the jewel case and LP models (`buildCase`, `buildVinyl`), their textures (`texPaint`, `cdPaintTex`) and the UV
  helpers (`pick`, `x3Frame`, `x3UV`);
- the print exports (`printSheetCanvas`, `cdKitExport`, `cdEditableBlob` and `cdEditableImport`).

The core never names a sheet. It works with whatever key `CIE.doc.keys()` returns and the size `CIE.doc.size(key)` reports.

## 3. What moves to the new app

| Moves as it is | Stays with the CD Creator | Rewritten for the new app |
| --- | --- | --- |
| The bh-psui block: workspace, panels, menus, tools, selections, painting, adjustments, masks, clipping, filters, transform, crop, rulers and guides. Also `drawLayer`, `layerBody` and the text, font and effect code, the smart guides and snapping (`snapLines`, `xfMove`, `xfApply`), and the picture store (`DB`, `srcs`, `getImg`) | Sheets and templates, the case and LP models, the CD Player, the viewer, the Content Drawer's project folders, the print and kit exports, the tracklist | `CIE.doc` (objects and their surfaces instead of sheets), `pick` (any mesh), the 3D view's camera and lighting (taken from `init3D` without the studio specifics), file open and save (a `.compass3d` package, a zip like `.compasscd`) |

The port itself takes three steps:

1. Copy the bh-psui block and the layer renderer into the new app.
2. Write the new `CIE.doc` adapter.
3. Replace the CD Creator's DOM hooks (`#cdpanel`, `#pslayers`, `#psdrawerp`) with the new app's own Properties and
   Layers panels. They are plain panels in `PSU_P`.

## 4. Texturing arbitrary 3D objects with these layers

The jewel case is the working precedent. Each printed panel is a canvas (`C3.tex[sheet]`) that `paintSheet` fills.
Each mesh that shows a panel has UVs that map into that sheet (`uvRemap`), so painting the sheet repaints the model.
`pick(e)` does the reverse: it turns a screen point into a sheet and millimetres. The new app generalises this:

1. **An object's surfaces become sheets.** On import (glTF or OBJ), each material slot that has UVs becomes a
   texture sheet, for example `chair/seat:baseColor`. Its size is the texture's size, `w × h`, in a chosen unit
   (millimetres for print-like objects, texels otherwise). Its layers are the same JSON as above. `CIE.doc.keys()`
   lists these sheets, and `size(key)` gives their size, with a bleed of 2 to 8 texels to hide UV seams.
2. **Painting a sheet is texturing.** As in `texPaint`, the renderer paints each sheet into a canvas that is a
   `THREE.CanvasTexture` on that material. It repaints only the sheet that changed (`C3.drag.keys` already does this
   for the case) and only on change, never per frame.
3. **The pointer goes through UV.** The CD's `pick` becomes a generic version: ray-cast the object, take `hit.uv` and
   the hit mesh's sheet, and return `{ sheet, x: u * W, y: (1 - v) * H }`. Every tool then works on the model unchanged.
   That includes Brush, Eraser, Bucket, Gradient, the Marquees and the Wand (they need a "selection on the surface"
   view) and Move. Transform handles over the model use `x3Frame`, which already works out a sheet's local frame on
   any triangle.
4. **Seams and islands.**
   - A stroke that crosses a UV seam lands on two islands at once. Each move is mapped through `pick` separately, as on
     the spines and the tray card, so a dab that falls off the island is simply not drawn there. A later step can
     stamp dabs in 3D (sphere around the hit point, projected per triangle) for seamless painting.
   - The bleed band around each island is filled by dilation when the texture is painted. This is the same idea as
     the print bleed.
5. **Several maps per material.** A material can have one sheet per channel: base colour, roughness, metalness,
   normal and emissive. They share UVs and can share a layer stack with per-channel overrides. Adjustment layers apply
   per channel. Masks can be shared, so one mask can "paint rust" into colour and roughness together.
6. **Projection layers (later).** A layer type `proj` holds a picture and a camera (position, direction and field of
   view). When painted, each texel is coloured from the picture where the camera sees it. This stamps a decal across
   seams. It needs a small WebGL pass: render the UV layout with the projection, then read the result back into the
   sheet's canvas.
7. **Performance.**
   - Sheets are painted at the texture's size, not the screen's.
   - The 3D view keeps the case's rules: no rendering while idle, a background build, and a step down in quality on
     slow machines.
   - Pixel layers stay canvases while you edit and become pictures when a stroke ends.

## 5. Next steps

1. Give `pick` and `x3Frame` a mesh-agnostic form (a list of meshes, each tagged with its sheet).
2. Make `CIE.doc` a plain object that a document builds, rather than reading the CD Creator's globals.
3. Add a `.compass3d` package: a glTF, the layer JSON and the pictures, built like `cdEditableBlob`.
4. Add channel sheets (roughness, metalness, normal) and per-channel previews in the Layers panel.
5. Add seamless 3D brush stamping, then projection layers.
6. Clean up pictures: strokes leave older `cdimg:` versions in the picture store so Undo works. Pictures that no design
   or open history refers to can be removed at start-up.
