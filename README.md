# QUBIX

QUBIX is a human-only 3D territory game inspired by the arcade classic Qix. Draw a live trail through open space, seal a cut before the hazards reach it, and claim the regions the Qix leave behind.

Play at [playbutterflyfx.com/qix3d](https://playbutterflyfx.com/qix3d/).

## The idea

Qix asks you to draw from a safe boundary through open territory and reconnect before a roaming Qix touches the unfinished Stix trail. A completed trail divides the field. The side without a Qix fills in as claimed territory. QUBIX keeps that loop and maps it into a 3D voxel arena.

In QUBIX, a drawn Stix trail grows into a thin sheet that crosses the full depth of the arena. The sheet divides the open volume into connected 3D regions. Regions containing a Qix stay open; empty regions fill in the active player's color. Two Qix roam inside the unclaimed volume while two Sparx patrol the front and back perimeter.

## Rules

- Start from a highlighted corner on the perimeter of the front or back face.
- Hold the left mouse button or touch and drag a straight line across the face to the opposite edge. The live Stix sheet grows through the 3D volume as you draw.
- Seal the sheet by reaching the opposite edge. A Qix touching the live sheet costs a life. Releasing before the cut reaches safe ground triggers the fuse and costs a life.
- Sparx travel around the safe perimeter. If one catches your marker during a draw, you lose a life.
- When a sheet seals, QUBIX flood-fills the remaining open voxels. Every connected region without a Qix is claimed. Regions that contain a Qix remain open.
- Claiming territory adds its percentage of the arena to your score. Each sealed sheet adds one bonus point.
- Each player has three lives. A player who claims 75% clears the arena.

## Modes

- **Solo:** one human player. Clear 75% of the arena or continue until all three lives are gone.
- **Local multiplayer:** 2–4 humans take turns on the same device. There are no bots and no online matchmaking. Choose 3, 5, or 10 rounds, or play survival. The highest score wins when the match ends.

The turn clock is 30 seconds. Passing or timing out cancels an unfinished attempt without costing a life.

## Controls

- **Draw:** hold the left mouse button or touch a highlighted perimeter corner, drag across the open face, then release at the far edge to seal the sheet.
- **Orbit:** drag away from a highlighted corner.
- **Zoom:** use the mouse wheel.
- **Cancel:** press `Esc`.
- **Pass:** press `P` or use the Pass turn button.

## Run locally

QUBIX uses browser ES modules, so serve the repository over HTTP instead of opening `index.html` as a file. With Python installed, run this from the repository folder:

```powershell
py -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module files are included in `vendor/`; the full MIT license is in `vendor/THREE-LICENSE.md`.

The promo scene is included as `qix3d_concept.blend` with its Blender setup script, `create_qix_scene.py`. The rendered front-page artwork is `qix3d_concept.png`.

## Reference

The classic trail, hazard, fuse, and territory-capture loop is described in [Qix](https://en.wikipedia.org/wiki/Qix) and the [Atari arcade manual](https://www.aurcade.com/games/manuals/00000172.pdf#page=7). QUBIX adapts that loop to a 3D grid by turning the Stix line into a full-depth sheet and resolving the resulting 3D regions with flood fill.
