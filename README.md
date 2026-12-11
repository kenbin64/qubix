# QUBIX

QUBIX is a human-only 3D territory game inspired by the arcade classic Qix. Draw a live cube through open space, seal it before a roaming Qix reaches the draft, and turn the claimed volume into permanent territory.

Play at [playbutterflyfx.com/qix3d](https://playbutterflyfx.com/qix3d/).

## How it plays

Start from a highlighted corner on the arena boundary or an exposed corner of a completed cube. Hold the left mouse button or touch and drag to size a cube or rectangular box. The draft is a wireframe in your color. Release to claim it and fill the completed cube.

Round 1 begins with one oversized Qix and two Sparx. Round 2 adds a second Qix. Each later round adds one Qix up to six and one Sparx every two rounds up to six. Both hazards move 6% faster each round. Sparx patrol the arena perimeter and can catch the active corner during a draw. A Qix touching the live wireframe breaks the draft and costs a life. Use permanent cubes to split the Qix or trap them in smaller open pockets while claiming as much territory as possible. New cubes cannot overlap claimed space. If a draw reaches a blocked area, the game holds the last valid open shape for you to seal.

Each sealed cube scores one cube point plus points for its share of the arena, multiplied by the current round bonus. The bonus rises by 25% each round. Qix and Sparx grow faster, and additional hazards join in later rounds. The scoreboard shows points and claimed territory. Each player has three lives. Claiming 75% clears the board.

## Modes

- **Solo:** one human player. Each successful cube advances the round. Claim 75% of the arena or continue until all three lives are gone.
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
