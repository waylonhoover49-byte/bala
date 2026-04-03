# Dough3D

Dough3D is a browser-based 3D modeling and animation workspace built with Three.js.

## Features

- Primitive modeling (box, sphere, cylinder, torus, plane)
- Transform gizmos with optional snapping
- PBR/Toon/Normal shading switch
- Selection inspector for material + naming
- Keyframe timeline with interpolation for position/rotation/scale
- Scene save/load via JSON
- Keyboard-first workflow for common transform/animation actions

## Run locally

Because this uses ES modules from CDN, serve the folder using a static server:

```bash
python3 -m http.server 4173
```

Then open: `http://localhost:4173`

## Controls

- `W`, `E`, `R` → Move, Rotate, Scale
- `F` → Focus selected object
- `Delete` → Delete selected object
- `K` → Add keyframe on current frame
- `Space` → Toggle play/pause
