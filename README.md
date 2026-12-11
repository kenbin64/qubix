# QUBIX

QUBIX is a human-only 3D territory game inspired by the arcade classic Qix. Draw a live cube through open space, seal it before a roaming Qix reaches the draft, and turn the claimed volume into permanent territory.

Play at [playbutterflyfx.com/qix3d](https://playbutterflyfx.com/qix3d/).

## How it plays

Start from a highlighted corner on the arena boundary or an exposed corner of a completed cube. Hold the left mouse button or touch and drag to size a cube or rectangular box. The draft is a wireframe in your color. Release to claim it and fill the completed cube.

Two Qix move independently through the unclaimed volume. If one touches the live wireframe, it breaks and the active player loses a life. A successful cube becomes permanent safe territory. Qix bounce off completed cubes, cannot reclaim them, and have less open space to cross. New cubes cannot overlap claimed space. If the pointer reaches a blocked area during a draw, the game holds the last valid open shape for you to seal.

Each sealed cube adds one cube point and points for the share of the arena it claims. The scoreboard shows total points and claimed territory. Each player has three lives. Claiming 75% of the arena clears the board.

## Modes

- **Solo:** one human player. Claim 75% of the arena or continue until all three lives are gone.
- **Local multiplayer:** 2–4 humans take turns on the same device. There are no bots and no online matchmaking. Choose 3, 5, or 10 rounds, or play survival. The highest score wins when the match ends.

Each turn lasts 30 seconds. Passing or timing out cancels an unfinished draft without costing a life.

## Controls

- **Draw:** hold the left mouse button or touch a highlighted corner, drag to size the draft, then release to seal it.
- **Orbit:** drag away from a highlighted corner.
- **Zoom:** use the mouse wheel.
- **Cancel:** press `Esc`.
- **Pass:** press `P` or use the Pass turn button.

## Run locally

QUBIX uses browser ES modules, so serve the repository over HTTP instead of opening `index.html` as a file. With Python installed, run this from the repository folder:

```powershell
py -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). The Three.js module files are included in `vendor/`; its MIT license is in `vendor/THREE-LICENSE.md`.

The front-page promo artwork is `qix3d_concept.png`. Its Blender source is `qix3d_concept.blend` with setup script `create_qix_scene.py`.

## Reference

The original Qix game uses a live trail and roaming hazards to capture territory. QUBIX adapts that risk-and-claim loop to 3D by making the live draft a cube or rectangular volume and completed territory a permanent solid barrier. See [Qix](https://en.wikipedia.org/wiki/Qix) and the [Atari arcade manual](https://www.aurcade.com/games/manuals/00000172.pdf#page=7).
