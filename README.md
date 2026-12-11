# QUBIX

**A human-only 3D territory strategy game. Draw and seal cubes, survive roaming Qubix hazards, and compete for space in solo runs or 2–4 player hot-seat matches.**

Play it on [playbutterflyfx.com/qix3d](https://playbutterflyfx.com/qix3d/).

QUBIX turns a three-dimensional grid into a territory challenge. Start from a glowing open corner, drag out a box, and release to claim the space as a translucent cube. Each successful claim adds points and territory. The arena grows with the player count, and roaming Qubix hazards can break a draft or pop an owned cube, costing its player a life.

## Play modes

- **Solo:** one human player, survival rules, and a score run that ends after three lost lives.
- **Local multiplayer:** 2–4 human players take turns on the same device. Pass the device to the next player between turns. There are no bots and no online matchmaking.
- Multiplayer matches can run for 3, 5, or 10 rounds, or use survival mode. The highest score wins.

Every player starts with three lives. A turn lasts up to 30 seconds. A cube needs at least one grid cell on each side; claimed cubes may touch face to face but cannot overlap. A Qubix cannot pass through an intact cube. If a hazard hits a live draft, the attempt fails and the active player loses a life. If it hits an owned cube, that owner loses a life and the cube pops away.

## Controls

- **Draw:** hold the left mouse button or touch a glowing corner, drag to size the box, then release to claim it.
- **Orbit:** drag away from a valid corner.
- **Zoom:** use the mouse wheel.
- **Cancel:** press `Esc`.
- **Pass:** press `P` or use the Pass turn button. Passing or reaching the turn clock ends an unfinished attempt without costing a life.

## Run locally

QUBIX uses browser ES modules, so serve the repository over HTTP instead of opening `index.html` as a file. With Python installed, run this from the repository folder:

```powershell
py -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module files are included in `vendor/`; the full MIT license is in `vendor/THREE-LICENSE.md`.

The QUBIX promo scene is included as `qix3d_concept.blend` with its Blender setup script, `create_qix_scene.py`. The rendered front-page artwork is `qix3d_concept.png`.
