import * as THREE from "./vendor/three.module.js";

let GRID = 7;
const MIN_BOX_AXIS = 1;
const TURN_SECONDS = 30;
const QIX_AUDIO_SPECS = [
  { frequency: 64, wave: "sawtooth", filter: 310, pan: -0.82, pulse: 2.1 },
  { frequency: 82, wave: "triangle", filter: 420, pan: -0.49, pulse: 2.7 },
  { frequency: 71, wave: "square", filter: 245, pan: -0.17, pulse: 1.8 },
  { frequency: 96, wave: "sawtooth", filter: 360, pan: 0.17, pulse: 3.1 },
  { frequency: 58, wave: "triangle", filter: 280, pan: 0.49, pulse: 2.4 },
  { frequency: 108, wave: "sawtooth", filter: 480, pan: 0.82, pulse: 3.4 }
];
const PLAYER_COLORS = [
  { name: "Aqua", hex: "#50e3d0", number: 0x50e3d0 },
  { name: "Coral", hex: "#ff6c7d", number: 0xff6c7d },
  { name: "Gold", hex: "#ffc45e", number: 0xffc45e },
  { name: "Violet", hex: "#9e8bff", number: 0x9e8bff }
];

const canvas = document.querySelector("#scene");
const arena = document.querySelector("#arena");
const playerCountSelect = document.querySelector("#player-count");
const arenaSizeLabel = document.querySelector("#arena-size");
const roundCountSelect = document.querySelector("#round-count");
const nameFields = document.querySelector("#name-fields");
const playerCountRow = document.querySelector("#player-count-row");
const roundSetting = document.querySelector("#round-setting");
const rosterLabel = document.querySelector("#roster-label");
const setupRules = document.querySelector("#setup-rules");
const startButton = document.querySelector("#start-button");
const modeButtons = Array.from(document.querySelectorAll("[data-game-mode]"));
const welcomeOverlay = document.querySelector("#welcome");
const resultOverlay = document.querySelector("#result-overlay");
const scoreboard = document.querySelector("#scoreboard");
const roundLabel = document.querySelector("#round-label");
const clockLabel = document.querySelector("#turn-clock");
const gameMessage = document.querySelector("#game-message");
const passButton = document.querySelector("#pass-button");
const resultTitle = document.querySelector("#result-title");
const resultDescription = document.querySelector("#result-description");
const finalScores = document.querySelector("#final-scores");

let renderer;
let scene;
let camera;
let cellMesh;
let captureEdges;
let anchorMarker;
let gridCornerPoints;
let solidVolumeGroup;
let stageGroup;
let gridCornerCoords = [];
let raycaster;
let pointer = new THREE.Vector2();
let cellCoords = [];
let owners = new Int8Array(GRID * GRID * GRID).fill(-1);
let qix = [];
let sparx = [];
let solidVolumes = [];
let players = [];
let currentPlayerIndex = 0;
let playerCount = 1;
let gameMode = "solo";
let roundNumber = 1;
let roundLimit = 5;
let activeQixCount = 0;
let activeSparxCount = 0;
let actedThisRound = new Set();
let boxSize = { x: MIN_BOX_AXIS, y: MIN_BOX_AXIS, z: MIN_BOX_AXIS };
let anchor = { x: 0, y: 0, z: 0 };
let capture = null;
let turnRemaining = TURN_SECONDS;
let gameStarted = false;
let gameFinished = false;
let lastFrame = 0;
let messageTimer;
let cameraRadius = 14.7;
let cameraTheta = Math.PI * 0.25;
let cameraPhi = Math.acos(0.66);
let pointerDown = null;
let pointerMoved = false;
let hoveredCorner = null;
let nextVolumeId = 1;
let audioContext = null;
let lastSoundUpdate = 0;
let matchEndReason = "";

function indexOfCell(x, y, z) {
  return x + GRID * (y + GRID * z);
}

function worldCell(x, y, z) {
  const center = (GRID - 1) / 2;
  return new THREE.Vector3(x - center, y - center, z - center);
}

function worldCorner(corner) {
  return new THREE.Vector3(corner.x - GRID / 2, corner.y - GRID / 2, corner.z - GRID / 2);
}

function currentPlayer() {
  return players[currentPlayerIndex];
}

function showMessage(message, isAlert) {
  gameMessage.textContent = message;
  gameMessage.classList.toggle("alert", Boolean(isAlert));
  clearTimeout(messageTimer);
  if (!isAlert && gameStarted) {
    messageTimer = setTimeout(function () {
      if (gameStarted && !gameFinished && !capture) {
        gameMessage.textContent = "Start at an outer grid corner or an open committed-cube corner.";
      }
    }, 3600);
  }
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  renderer.setSize(arena.clientWidth, arena.clientHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#080d17");
  scene.fog = new THREE.FogExp2("#080d17", 0.019);
  camera = new THREE.PerspectiveCamera(38, arena.clientWidth / arena.clientHeight, 0.1, 80);
  updateCameraPosition();

  scene.add(new THREE.HemisphereLight(0xa8c9ff, 0x192237, 1.15));
  const keyLight = new THREE.DirectionalLight(0xe6f2ff, 2.2);
  keyLight.position.set(-6, 11, 7);
  scene.add(keyLight);
  const aquaLight = new THREE.PointLight(0x45dfd1, 32, 16, 2);
  aquaLight.position.set(-5, 1.4, 4);
  scene.add(aquaLight);
  const warmLight = new THREE.PointLight(0xffa75c, 24, 14, 2);
  warmLight.position.set(5, -1, -4);
  scene.add(warmLight);

  createStage();
  createBoard();
  solidVolumeGroup = new THREE.Group();
  scene.add(solidVolumeGroup);
  createGridCorners();
  createSelection();
  createQix();
  createSparx();
  addStars();
  raycaster = new THREE.Raycaster();
  window.addEventListener("resize", resizeRenderer);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", function (event) { event.preventDefault(); });
  renderer.setAnimationLoop(animate);
}

function createGridCorners() {
  if (gridCornerPoints) {
    scene.remove(gridCornerPoints);
    gridCornerPoints.geometry.dispose();
    gridCornerPoints.material.dispose();
  }
  const positions = [];
  gridCornerCoords = [];
  for (let z = 0; z <= GRID; z += 1) {
    for (let y = 0; y <= GRID; y += 1) {
      for (let x = 0; x <= GRID; x += 1) {
        const corner = { x: x, y: y, z: z };
        const point = worldCorner(corner);
        positions.push(point.x, point.y, point.z);
        gridCornerCoords.push(corner);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xbfe9ff,
    size: 5,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
  gridCornerPoints = new THREE.Points(geometry, material);
  gridCornerPoints.renderOrder = 12;
  gridCornerPoints.visible = false;
  scene.add(gridCornerPoints);
}

function updateCameraPosition() {
  if (!camera) return;
  const sinPhi = Math.sin(cameraPhi);
  camera.position.set(
    cameraRadius * sinPhi * Math.sin(cameraTheta),
    cameraRadius * Math.cos(cameraPhi),
    cameraRadius * sinPhi * Math.cos(cameraTheta)
  );
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  if (anchorMarker) updateSelection();
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  const width = Math.max(1, arena.clientWidth);
  const height = Math.max(1, arena.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function createStage() {
  if (stageGroup) {
    scene.remove(stageGroup);
    stageGroup.traverse(function (object) {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        if (Array.isArray(object.material)) object.material.forEach(function (material) { material.dispose(); });
        else object.material.dispose();
      }
    });
  }
  stageGroup = new THREE.Group();
  scene.add(stageGroup);
  const floorY = -GRID / 2 - 0.55;
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(GRID + 2.2, 0.22, GRID + 2.2),
    new THREE.MeshStandardMaterial({ color: 0x101c2b, roughness: 0.36, metalness: 0.35 })
  );
  floor.position.y = floorY;
  floor.receiveShadow = true;
  stageGroup.add(floor);
  const underside = new THREE.Mesh(
    new THREE.BoxGeometry(GRID + 1.6, 0.12, GRID + 1.6),
    new THREE.MeshStandardMaterial({ color: 0x172b3c, emissive: 0x091b29, roughness: 0.4, metalness: 0.48 })
  );
  underside.position.y = floorY + 0.16;
  stageGroup.add(underside);

  const gridPositions = [];
  for (let i = 0; i <= GRID; i += 1) {
    const p = i - GRID / 2;
    for (let j = 0; j <= GRID; j += 1) {
      const q = j - GRID / 2;
      gridPositions.push(-GRID / 2, p, q, GRID / 2, p, q);
      gridPositions.push(q, -GRID / 2, p, q, GRID / 2, p);
      gridPositions.push(p, q, -GRID / 2, p, q, GRID / 2);
    }
  }
  const latticeGeometry = new THREE.BufferGeometry();
  latticeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPositions, 3));
  const lattice = new THREE.LineSegments(latticeGeometry, new THREE.LineBasicMaterial({ color: 0x7894b5, transparent: true, opacity: 0.17 }));
  stageGroup.add(lattice);

  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(GRID + 0.03, GRID + 0.03, GRID + 0.03)),
    new THREE.LineBasicMaterial({ color: 0xc0d8f5, transparent: true, opacity: 0.48 })
  );
  stageGroup.add(outline);

  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(GRID + 2.36, 0.028, GRID + 2.36),
    new THREE.MeshBasicMaterial({ color: 0x4e9eaa, transparent: true, opacity: 0.55 })
  );
  rim.position.y = floorY + 0.14;
  stageGroup.add(rim);
}

function createBoard() {
  if (cellMesh) {
    scene.remove(cellMesh);
    cellMesh.geometry.dispose();
    cellMesh.material.dispose();
  }
  const geometry = new THREE.BoxGeometry(0.91, 0.91, 0.91);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.2,
    emissive: 0x07111c,
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: 0.76,
    depthWrite: false
  });
  cellMesh = new THREE.InstancedMesh(geometry, material, GRID * GRID * GRID);
  cellMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  cellMesh.castShadow = true;
  cellMesh.receiveShadow = true;
  cellMesh.renderOrder = 1;
  cellCoords = [];
  const matrix = new THREE.Matrix4();
  let instance = 0;
  for (let z = 0; z < GRID; z += 1) {
    for (let y = 0; y < GRID; y += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const position = worldCell(x, y, z);
        matrix.makeTranslation(position.x, position.y, position.z);
        cellMesh.setMatrixAt(instance, matrix);
        cellCoords.push({ x: x, y: y, z: z });
        instance += 1;
      }
    }
  }
  scene.add(cellMesh);
  refreshCellColors();
}

function configureArenaForPlayers(count) {
  const nextGrid = 6 + count;
  arenaSizeLabel.textContent = "Arena: " + nextGrid + "×" + nextGrid + "×" + nextGrid;
  if (nextGrid === GRID) return;
  GRID = nextGrid;
  owners = new Int8Array(GRID * GRID * GRID).fill(-1);
  cameraRadius = GRID * 2.1;
  createStage();
  createBoard();
  createGridCorners();
  createSparx();
  updateCameraPosition();
  updateSelection();
}

function refreshCellColors() {
  if (!cellMesh) return;
  for (let i = 0; i < owners.length; i += 1) {
    const ownerIndex = owners[i];
    const color = ownerIndex >= 0 ? PLAYER_COLORS[ownerIndex].number : 0x24374b;
    cellMesh.setColorAt(i, new THREE.Color(color));
  }
  if (cellMesh.instanceColor) cellMesh.instanceColor.needsUpdate = true;
}

function createSelection() {
  captureEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthTest: false })
  );
  anchorMarker = new THREE.Group();
  const anchorCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd36f, toneMapped: false, depthTest: false })
  );
  const anchorRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.105, 0.016, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xffd36f, toneMapped: false, depthTest: false })
  );
  anchorRing.rotation.set(Math.PI / 4, Math.PI / 4, 0);
  anchorMarker.add(anchorCore, anchorRing);
  anchorMarker.renderOrder = 12;
  captureEdges.renderOrder = 8;
  anchorMarker.visible = false;
  captureEdges.visible = false;
  scene.add(anchorMarker, captureEdges);
  updateSelection();
}

function selectedWorldCenter() {
  return new THREE.Vector3(
    anchor.x + boxSize.x / 2 - GRID / 2,
    anchor.y + boxSize.y / 2 - GRID / 2,
    anchor.z + boxSize.z / 2 - GRID / 2
  );
}

function updateSelection() {
  if (!anchorMarker) return;
  const markerCorner = pointerDown && pointerDown.mode === "draw" ? pointerDown.startCorner : hoveredCorner;
  anchorMarker.visible = gameStarted && !gameFinished && Boolean(markerCorner);
  gridCornerPoints.visible = gameStarted && !gameFinished;
  if (markerCorner) anchorMarker.position.copy(worldCorner(markerCorner));
  if (capture) {
    const color = PLAYER_COLORS[currentPlayerIndex].number;
    captureEdges.material.color.setHex(color);
    syncCaptureGeometry();
  }
}

function startQixAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    if (!audioContext) audioContext = new AudioContextClass();
  } catch (error) {
    audioContext = null;
    return;
  }
  qix.forEach(function (hazard) {
    if (hazard.sound) return;
    const spec = hazard.audioSpec;
    const oscillator = audioContext.createOscillator();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    oscillator.type = spec.wave;
    oscillator.frequency.value = spec.frequency;
    filter.type = "lowpass";
    filter.frequency.value = spec.filter;
    gain.gain.value = 0;
    oscillator.connect(filter);
    filter.connect(gain);
    if (audioContext.createStereoPanner) {
      const panner = audioContext.createStereoPanner();
      panner.pan.value = spec.pan;
      gain.connect(panner);
      panner.connect(audioContext.destination);
    } else {
      gain.connect(audioContext.destination);
    }
    oscillator.start();
    hazard.sound = { oscillator: oscillator, filter: filter, gain: gain };
  });
  if (audioContext.state === "suspended") audioContext.resume().catch(function () {});
}

function updateQixAudio(time) {
  if (!audioContext || time - lastSoundUpdate < 0.08) return;
  lastSoundUpdate = time;
  const now = audioContext.currentTime;
  const audible = gameStarted && !gameFinished;
  qix.forEach(function (hazard) {
    if (!hazard.sound) return;
    if (!hazard.active) {
      hazard.sound.gain.gain.setTargetAtTime(0, now, 0.09);
      return;
    }
    const spec = hazard.audioSpec;
    const pulseRate = spec.pulse + hazard.tension * 2.5;
    const pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(time * pulseRate + hazard.phase));
    const level = audible ? (0.0018 + hazard.tension * 0.012) * pulse : 0;
    hazard.sound.gain.gain.setTargetAtTime(level, now, 0.09);
    hazard.sound.oscillator.frequency.setTargetAtTime(spec.frequency * (1 + hazard.tension * 0.55), now, 0.09);
    hazard.sound.filter.frequency.setTargetAtTime(spec.filter * (1 + hazard.tension * 0.8), now, 0.09);
  });
}

function updateHazardTension(hazard, delta) {
  let target = 0;
  if (capture) {
    const nearest = closestPointOnBounds(hazard.core.position, capture.bounds);
    const distance = hazard.core.position.distanceTo(nearest);
    target = 1 - THREE.MathUtils.clamp(distance / 4.5, 0, 1);
  }
  hazard.tension += (target - hazard.tension) * (1 - Math.exp(-delta * 3.2));
}

function createQix() {
  const definitions = [
    { color: 0x75e7ff, position: new THREE.Vector3(-2.65, 1.25, -2.35), velocity: new THREE.Vector3(0.74, -0.48, 0.56) },
    { color: 0xff9e72, position: new THREE.Vector3(2.7, -1.8, 2.45), velocity: new THREE.Vector3(-0.68, 0.58, -0.71) },
    { color: 0xffd35d, position: new THREE.Vector3(-1.85, -2.15, 2.2), velocity: new THREE.Vector3(0.62, 0.78, -0.54) },
    { color: 0xb595ff, position: new THREE.Vector3(2.25, 2.1, -1.9), velocity: new THREE.Vector3(-0.71, -0.62, 0.66) },
    { color: 0xff739e, position: new THREE.Vector3(-2.15, 2.2, 1.8), velocity: new THREE.Vector3(0.77, -0.58, -0.64) },
    { color: 0x94f58a, position: new THREE.Vector3(1.95, -2.2, -2.1), velocity: new THREE.Vector3(-0.59, 0.71, 0.75) }
  ];
  const spawnScale = GRID / 7 * 0.58;
  definitions.forEach(function (definition) { definition.position.multiplyScalar(spawnScale); });
  qix = definitions.map(function (definition, i) {
    const core = new THREE.Group();
    core.position.copy(definition.position);
    core.visible = false;
    const baseVertices = [
      [-0.78, -0.19, 0.08], [0.73, 0.35, -0.1],
      [-0.66, 0.46, -0.12], [0.71, -0.42, 0.16],
      [-0.34, -0.66, -0.04], [0.42, 0.61, 0.07],
      [-0.82, 0.12, -0.19], [0.84, -0.08, 0.2],
      [-0.22, 0.31, -0.5], [0.3, -0.26, 0.48],
      [-0.48, -0.28, 0.38], [0.52, 0.24, -0.42]
    ].map(function (point) { return new THREE.Vector3(point[0], point[1], point[2]); });
    const formGeometry = new THREE.BufferGeometry();
    formGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(baseVertices.length * 3), 3));
    const glow = new THREE.LineSegments(
      formGeometry,
      new THREE.LineBasicMaterial({
        color: definition.color,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false
      })
    );
    const form = new THREE.LineSegments(
      formGeometry,
      new THREE.LineBasicMaterial({
        color: 0xe9fbff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false
      })
    );
    glow.scale.setScalar(1.06);
    glow.renderOrder = 9;
    form.renderOrder = 10;
    form.frustumCulled = false;
    glow.frustumCulled = false;
    core.add(glow, form);
    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshBasicMaterial({ color: definition.color, toneMapped: false })
    );
    core.add(spark);
    core.add(new THREE.PointLight(definition.color, 2.8, 3.8, 2));
    scene.add(core);
    const trailMaterial = new THREE.LineBasicMaterial({ color: definition.color, toneMapped: false, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    const trail = new THREE.Line(new THREE.BufferGeometry(), trailMaterial);
    trail.renderOrder = 8;
    trail.visible = false;
    scene.add(trail);
    const speed = 1.15 + i * 0.18;
    const initialDirection = definition.velocity.clone().normalize();
    return {
      core: core,
      active: false,
      spawnPosition: definition.position.clone(),
      baseDirection: initialDirection.clone(),
      baseSpeed: speed,
      form: form,
      formGeometry: formGeometry,
      baseVertices: baseVertices,
      formPoints: Array.from({ length: baseVertices.length }, function () { return new THREE.Vector3(); }),
      formSegments: [],
      trail: trail,
      trailPoints: [definition.position.clone()],
      lastTrailAt: 0,
      velocity: initialDirection.clone().multiplyScalar(speed),
      wanderDirection: initialDirection,
      nextWanderAt: Math.random() * 1.4,
      speed: speed,
      turnRate: 0.82,
      color: definition.color,
      audioSpec: QIX_AUDIO_SPECS[i],
      tension: 0,
      collisionRadius: 0.12,
      solidRadius: 0.9,
      fieldRadius: 0.9,
      spark: spark,
      phase: i * 1.13
    };
  });
}

function createSparx() {
  sparx.forEach(function (enemy) {
    scene.remove(enemy.mesh);
    enemy.mesh.traverse(function (object) {
      if (object.geometry) object.geometry.dispose();
      if (object.material) object.material.dispose();
    });
  });
  const half = GRID / 2;
  const routes = [
    [new THREE.Vector3(-half, -half, -half), new THREE.Vector3(half, -half, -half), new THREE.Vector3(half, half, -half), new THREE.Vector3(-half, half, -half)],
    [new THREE.Vector3(-half, -half, half), new THREE.Vector3(half, -half, half), new THREE.Vector3(half, half, half), new THREE.Vector3(-half, half, half)],
    [new THREE.Vector3(-half, -half, -half), new THREE.Vector3(-half, half, -half), new THREE.Vector3(-half, half, half), new THREE.Vector3(-half, -half, half)],
    [new THREE.Vector3(half, -half, -half), new THREE.Vector3(half, half, -half), new THREE.Vector3(half, half, half), new THREE.Vector3(half, -half, half)],
    [new THREE.Vector3(-half, -half, -half), new THREE.Vector3(half, -half, -half), new THREE.Vector3(half, -half, half), new THREE.Vector3(-half, -half, half)],
    [new THREE.Vector3(-half, half, -half), new THREE.Vector3(half, half, -half), new THREE.Vector3(half, half, half), new THREE.Vector3(-half, half, half)]
  ];
  const colors = [0xffa24b, 0xff5a65, 0xffd35d, 0xff7b4b, 0xf3a843, 0xff647b];
  sparx = routes.map(function (route, index) {
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.105, 1),
      new THREE.MeshBasicMaterial({ color: colors[index], toneMapped: false })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 7, 18),
      new THREE.MeshBasicMaterial({ color: 0xffd68b, toneMapped: false, transparent: true, opacity: 0.8 })
    );
    mesh.add(core, ring);
    mesh.userData.ring = ring;
    mesh.renderOrder = 12;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh: mesh, route: route, phase: index * GRID * 0.7, baseSpeed: 1.25 + index * 0.1 };
  });
}

function roundSpeedMultiplier() {
  return 1 + Math.max(0, roundNumber - 1) * 0.06;
}

function roundPointMultiplier() {
  return 1 + Math.max(0, roundNumber - 1) * 0.25;
}

function applyRoundDifficulty() {
  activeQixCount = Math.min(qix.length, Math.max(1, roundNumber));
  activeSparxCount = Math.min(sparx.length, 2 + Math.floor(Math.max(0, roundNumber - 1) / 2));
  const speedMultiplier = roundSpeedMultiplier();

  qix.forEach(function (hazard, index) {
    hazard.active = index < activeQixCount;
    hazard.core.visible = hazard.active;
    hazard.trail.visible = hazard.active;
    const size = roundNumber === 1 && index === 0 ? 1.35 : 1;
    hazard.core.scale.setScalar(size);
    hazard.speed = hazard.baseSpeed * speedMultiplier;
    const direction = hazard.velocity.lengthSq() > 0.000001 ? hazard.velocity.clone().normalize() : hazard.baseDirection;
    hazard.velocity.copy(direction).multiplyScalar(hazard.speed);
    hazard.collisionRadius = 0.12 * size;
    hazard.solidRadius = 0.9 * size;
    hazard.fieldRadius = 0.9 * size;
  });

  sparx.forEach(function (enemy, index) {
    enemy.mesh.visible = gameStarted && !gameFinished && index < activeSparxCount;
  });
}

function roundHazardSummary() {
  return activeQixCount + " Qix and " + activeSparxCount + " Sparx are active";
}

function resetQixForNewRun() {
  const time = performance.now() / 1000;
  qix.forEach(function (hazard) {
    hazard.core.position.copy(hazard.spawnPosition);
    hazard.core.rotation.set(0, 0, 0);
    hazard.velocity.copy(hazard.baseDirection).multiplyScalar(hazard.baseSpeed);
    hazard.wanderDirection.copy(hazard.baseDirection);
    hazard.nextWanderAt = 0;
    hazard.tension = 0;
    hazard.lastTrailAt = time;
    hazard.trailPoints = [hazard.spawnPosition.clone()];
    hazard.trail.geometry.dispose();
    hazard.trail.geometry = new THREE.BufferGeometry().setFromPoints(hazard.trailPoints);
    updateQixForm(hazard, time);
  });
}

function updateQixForm(hazard, time) {
  hazard.core.rotation.x = Math.sin(time * 0.7 + hazard.phase) * 0.38;
  hazard.core.rotation.y = time * 0.45 + hazard.phase;
  hazard.core.rotation.z = Math.cos(time * 0.52 + hazard.phase) * 0.3;
  hazard.core.updateMatrixWorld(true);
  const positionAttribute = hazard.formGeometry.attributes.position;
  const positions = positionAttribute.array;
  hazard.formPoints.forEach(function (worldPoint, index) {
    const base = hazard.baseVertices[index];
    const phase = time * (2.5 + index * 0.07) + hazard.phase + index * 1.31;
    const local = new THREE.Vector3(
      base.x + Math.sin(phase) * 0.11,
      base.y + Math.cos(phase * 0.87) * 0.1,
      base.z + Math.sin(phase * 1.12) * 0.08
    );
    positions[index * 3] = local.x;
    positions[index * 3 + 1] = local.y;
    positions[index * 3 + 2] = local.z;
    worldPoint.copy(hazard.core.localToWorld(local));
  });
  positionAttribute.needsUpdate = true;
  hazard.formSegments = [];
  for (let index = 0; index < hazard.formPoints.length; index += 2) {
    hazard.formSegments.push({ start: hazard.formPoints[index], end: hazard.formPoints[index + 1] });
  }
  hazard.spark.scale.setScalar(1 + Math.sin(time * 6 + hazard.phase) * 0.2);
}

function addStars() {
  const positions = [];
  for (let i = 0; i < 230; i += 1) {
    const radius = 12 + Math.random() * 19;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 22;
    positions.push(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  scene.add(new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0x9db6d6, size: 0.035, transparent: true, opacity: 0.42 })));
}

function updateQix(delta, time) {
  qix.forEach(function (hazard) {
    if (!hazard.active) return;
    const position = hazard.core.position;
    const movementSpeed = hazard.speed;
    if (time >= hazard.nextWanderAt) {
      const randomDirection = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize();
      hazard.wanderDirection.lerp(randomDirection, 0.68).normalize();
      hazard.nextWanderAt = time + 0.65 + Math.random() * 1.3;
    }
    const direction = hazard.wanderDirection.clone().multiplyScalar(movementSpeed);
    hazard.velocity.lerp(direction, Math.min(1, delta * hazard.turnRate));
    if (hazard.velocity.lengthSq() < 0.0001) hazard.velocity.copy(hazard.wanderDirection);
    hazard.velocity.normalize().multiplyScalar(movementSpeed);
    position.addScaledVector(hazard.velocity, delta);
    ["x", "y", "z"].forEach(function (axis) {
      const limit = GRID / 2 - hazard.fieldRadius - 0.02;
      if (position[axis] > limit) {
        position[axis] = limit;
        hazard.velocity[axis] = -Math.abs(hazard.velocity[axis]);
      } else if (position[axis] < -limit) {
        position[axis] = -limit;
        hazard.velocity[axis] = Math.abs(hazard.velocity[axis]);
      }
    });
    bounceOffSolidVolumes(hazard);
    updateHazardTension(hazard, delta);
    updateQixForm(hazard, time);
    if (time - hazard.lastTrailAt > 0.07) {
      hazard.trailPoints.push(position.clone());
      if (hazard.trailPoints.length > 17) hazard.trailPoints.shift();
      hazard.lastTrailAt = time;
      hazard.trail.geometry.dispose();
      hazard.trail.geometry = new THREE.BufferGeometry().setFromPoints(hazard.trailPoints);
    }
  });
  updateQixAudio(time);
}

function updateSparx(time) {
  const speedMultiplier = roundSpeedMultiplier();
  sparx.forEach(function (enemy, index) {
    const active = gameStarted && !gameFinished && index < activeSparxCount;
    enemy.mesh.visible = active;
    if (!active) return;

    const route = enemy.route;
    const loopLength = GRID * route.length;
    const travel = ((time * enemy.baseSpeed * speedMultiplier + enemy.phase) % loopLength + loopLength) % loopLength;
    const segment = Math.floor(travel / GRID);
    const progress = (travel - segment * GRID) / GRID;
    enemy.mesh.position.copy(route[segment]).lerp(route[(segment + 1) % route.length], progress);
    enemy.mesh.rotation.z = time * 2.4;
    enemy.mesh.userData.ring.rotation.x = Math.sin(time * 3 + enemy.phase) * 0.48;
    enemy.mesh.userData.ring.rotation.y = time * 1.8;

    const markerCorner = capture ? capture.startCorner : pointerDown && pointerDown.mode === "draw" ? pointerDown.startCorner : null;
    if (markerCorner && pointerDown && pointerDown.mode === "draw" && !pointerDown.failed) {
      const marker = worldCorner(markerCorner);
      if (enemy.mesh.position.distanceTo(marker) <= 0.34) takeQixHit("sparx");
    }
  });
}

function bounceOffSolidVolumes(hazard) {
  const point = hazard.core.position;
  const radius = hazard.solidRadius;
  for (let pass = 0; pass < 2; pass += 1) {
    solidVolumes.forEach(function (volume) {
      if (!sphereTouchesBounds(point, radius, volume)) return;
      const closest = new THREE.Vector3(
        THREE.MathUtils.clamp(point.x, volume.minX, volume.maxX),
        THREE.MathUtils.clamp(point.y, volume.minY, volume.maxY),
        THREE.MathUtils.clamp(point.z, volume.minZ, volume.maxZ)
      );
      const normal = point.clone().sub(closest);
      const distanceSquared = normal.lengthSq();
      if (distanceSquared > radius * radius) return;
      if (distanceSquared < 0.000001) {
        const faces = [
          { axis: "x", distance: Math.abs(point.x - volume.minX), wall: volume.minX, direction: -1 },
          { axis: "x", distance: Math.abs(volume.maxX - point.x), wall: volume.maxX, direction: 1 },
          { axis: "y", distance: Math.abs(point.y - volume.minY), wall: volume.minY, direction: -1 },
          { axis: "y", distance: Math.abs(volume.maxY - point.y), wall: volume.maxY, direction: 1 },
          { axis: "z", distance: Math.abs(point.z - volume.minZ), wall: volume.minZ, direction: -1 },
          { axis: "z", distance: Math.abs(volume.maxZ - point.z), wall: volume.maxZ, direction: 1 }
        ];
        faces.sort(function (a, b) { return a.distance - b.distance; });
        const face = faces[0];
        normal.set(0, 0, 0);
        normal[face.axis] = face.direction;
        point[face.axis] = face.wall + face.direction * (radius + 0.008);
      } else {
        normal.normalize();
        point.copy(closest).addScaledVector(normal, radius + 0.008);
      }
      const intoWall = hazard.velocity.dot(normal);
      if (intoWall < 0) hazard.velocity.addScaledVector(normal, -2 * intoWall);
    });
  }
}

function boxBounds(boxAnchor, dimensions) {
  return {
    minX: boxAnchor.x - GRID / 2,
    minY: boxAnchor.y - GRID / 2,
    minZ: boxAnchor.z - GRID / 2,
    maxX: boxAnchor.x + dimensions.x - GRID / 2,
    maxY: boxAnchor.y + dimensions.y - GRID / 2,
    maxZ: boxAnchor.z + dimensions.z - GRID / 2
  };
}

function sphereTouchesBounds(point, radius, bounds) {
  const dx = Math.max(bounds.minX - point.x, 0, point.x - bounds.maxX);
  const dy = Math.max(bounds.minY - point.y, 0, point.y - bounds.maxY);
  const dz = Math.max(bounds.minZ - point.z, 0, point.z - bounds.maxZ);
  return dx * dx + dy * dy + dz * dz <= radius * radius;
}

function closestPointOnBounds(point, bounds) {
  const closest = new THREE.Vector3(
    THREE.MathUtils.clamp(point.x, bounds.minX, bounds.maxX),
    THREE.MathUtils.clamp(point.y, bounds.minY, bounds.maxY),
    THREE.MathUtils.clamp(point.z, bounds.minZ, bounds.maxZ)
  );
  if (closest.distanceToSquared(point) > 0.000001) return closest;
  const faces = [
    { axis: "x", wall: bounds.minX, distance: Math.abs(point.x - bounds.minX) },
    { axis: "x", wall: bounds.maxX, distance: Math.abs(bounds.maxX - point.x) },
    { axis: "y", wall: bounds.minY, distance: Math.abs(point.y - bounds.minY) },
    { axis: "y", wall: bounds.maxY, distance: Math.abs(bounds.maxY - point.y) },
    { axis: "z", wall: bounds.minZ, distance: Math.abs(point.z - bounds.minZ) },
    { axis: "z", wall: bounds.maxZ, distance: Math.abs(bounds.maxZ - point.z) }
  ];
  faces.sort(function (a, b) { return a.distance - b.distance; });
  closest[faces[0].axis] = faces[0].wall;
  return closest;
}

function segmentDistanceSquared(startA, endA, startB, endB) {
  const directionA = endA.clone().sub(startA);
  const directionB = endB.clone().sub(startB);
  const offset = startA.clone().sub(startB);
  const lengthA = directionA.lengthSq();
  const lengthB = directionB.lengthSq();
  const epsilon = 0.000001;
  let amountA = 0;
  let amountB = 0;

  if (lengthA <= epsilon && lengthB <= epsilon) return startA.distanceToSquared(startB);
  if (lengthA <= epsilon) {
    amountB = THREE.MathUtils.clamp(directionB.dot(offset) / lengthB, 0, 1);
  } else {
    const projectionA = directionA.dot(offset);
    if (lengthB <= epsilon) {
      amountA = THREE.MathUtils.clamp(-projectionA / lengthA, 0, 1);
    } else {
      const cross = directionA.dot(directionB);
      const projectionB = directionB.dot(offset);
      const denominator = lengthA * lengthB - cross * cross;
      if (denominator > epsilon) amountA = THREE.MathUtils.clamp((cross * projectionB - projectionA * lengthB) / denominator, 0, 1);
      amountB = (cross * amountA + projectionB) / lengthB;
      if (amountB < 0) {
        amountB = 0;
        amountA = THREE.MathUtils.clamp(-projectionA / lengthA, 0, 1);
      } else if (amountB > 1) {
        amountB = 1;
        amountA = THREE.MathUtils.clamp((cross - projectionA) / lengthA, 0, 1);
      }
    }
  }

  const closestA = startA.clone().addScaledVector(directionA, amountA);
  const closestB = startB.clone().addScaledVector(directionB, amountB);
  return closestA.distanceToSquared(closestB);
}

function boxWireframeEdges(bounds) {
  const corners = [
    new THREE.Vector3(bounds.minX, bounds.minY, bounds.minZ),
    new THREE.Vector3(bounds.maxX, bounds.minY, bounds.minZ),
    new THREE.Vector3(bounds.minX, bounds.maxY, bounds.minZ),
    new THREE.Vector3(bounds.maxX, bounds.maxY, bounds.minZ),
    new THREE.Vector3(bounds.minX, bounds.minY, bounds.maxZ),
    new THREE.Vector3(bounds.maxX, bounds.minY, bounds.maxZ),
    new THREE.Vector3(bounds.minX, bounds.maxY, bounds.maxZ),
    new THREE.Vector3(bounds.maxX, bounds.maxY, bounds.maxZ)
  ];
  return [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
    .map(function (pair) { return { start: corners[pair[0]], end: corners[pair[1]] }; });
}

function hazardTouchesDraft(hazard, bounds) {
  const edges = boxWireframeEdges(bounds);
  const bodyRadiusSquared = hazard.collisionRadius * hazard.collisionRadius;
  if (edges.some(function (edge) {
    return segmentDistanceSquared(hazard.core.position, hazard.core.position, edge.start, edge.end) <= bodyRadiusSquared;
  })) return true;
  const lineRadiusSquared = 0.07 * 0.07;
  return hazard.formSegments.some(function (segment) {
    return edges.some(function (edge) {
      return segmentDistanceSquared(segment.start, segment.end, edge.start, edge.end) <= lineRadiusSquared;
    });
  });
}

function qixTouchesDraft(bounds) {
  return qix.some(function (hazard) { return hazard.active && hazardTouchesDraft(hazard, bounds); });
}

function countUnclaimedCells(boxAnchor, dimensions) {
  let count = 0;
  for (let z = boxAnchor.z; z < boxAnchor.z + dimensions.z; z += 1) {
    for (let y = boxAnchor.y; y < boxAnchor.y + dimensions.y; y += 1) {
      for (let x = boxAnchor.x; x < boxAnchor.x + dimensions.x; x += 1) {
        if (owners[indexOfCell(x, y, z)] === -1) count += 1;
      }
    }
  }
  return count;
}

function boxIsUnclaimed(boxAnchor, dimensions) {
  const volume = dimensions.x * dimensions.y * dimensions.z;
  return countUnclaimedCells(boxAnchor, dimensions) === volume;
}

function getRegionIndices(boxAnchor, dimensions) {
  const indices = [];
  for (let z = boxAnchor.z; z < boxAnchor.z + dimensions.z; z += 1) {
    for (let y = boxAnchor.y; y < boxAnchor.y + dimensions.y; y += 1) {
      for (let x = boxAnchor.x; x < boxAnchor.x + dimensions.x; x += 1) {
        indices.push(indexOfCell(x, y, z));
      }
    }
  }
  return indices;
}

function syncCaptureGeometry() {
  if (!capture) return;
  capture.anchor = { x: anchor.x, y: anchor.y, z: anchor.z };
  capture.dimensions = { x: boxSize.x, y: boxSize.y, z: boxSize.z };
  capture.indices = getRegionIndices(anchor, boxSize);
  capture.bounds = boxBounds(anchor, boxSize);
  capture.center = selectedWorldCenter();
  captureEdges.scale.set(boxSize.x * 1.035, boxSize.y * 1.035, boxSize.z * 1.035);
  captureEdges.position.copy(capture.center);
}

function beginCapture() {
  if (!gameStarted || gameFinished || capture) return false;
  if (!boxIsUnclaimed(anchor, boxSize)) {
    showMessage("Boxes cannot overlap. Drag into open territory.", true);
    return false;
  }
  capture = {
    anchor: { x: anchor.x, y: anchor.y, z: anchor.z },
    dimensions: { x: boxSize.x, y: boxSize.y, z: boxSize.z },
    indices: getRegionIndices(anchor, boxSize),
    bounds: boxBounds(anchor, boxSize),
    center: selectedWorldCenter(),
    startCorner: pointerDown && pointerDown.mode === "draw" ? { ...pointerDown.startCorner } : null
  };
  captureEdges.material.color.setHex(PLAYER_COLORS[currentPlayerIndex].number);
  captureEdges.visible = true;
  syncCaptureGeometry();
  if (qixTouchesDraft(capture.bounds)) {
    takeQixHit();
    return false;
  }
  showMessage("Keep holding and drag the box outward. Release the left mouse button to claim it.", false);
  return true;
}

function cancelCapture() {
  capture = null;
  if (captureEdges) captureEdges.visible = false;
  updateSelection();
}

function addCompletedVolume(completed, color, ownerIndex) {
  const dimensions = completed.dimensions;
  const center = completed.center;
  const fill = new THREE.Mesh(
    new THREE.BoxGeometry(dimensions.x, dimensions.y, dimensions.z),
    new THREE.MeshStandardMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: 0.1,
      roughness: 0.34,
      metalness: 0.08,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  fill.position.copy(center);
  fill.renderOrder = 2;

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(dimensions.x + 0.025, dimensions.y + 0.025, dimensions.z + 0.025)),
    new THREE.LineBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      depthTest: false,
      toneMapped: false
    })
  );
  edges.position.copy(center);
  edges.renderOrder = 5;
  solidVolumeGroup.add(fill, edges);
  return {
    ...completed.bounds,
    id: nextVolumeId++,
    ownerIndex: ownerIndex,
    indices: completed.indices.slice(),
    fill: fill,
    edges: edges,
    baseColor: color
  };
}

function clearCompletedVolumes() {
  if (!solidVolumeGroup) return;
  while (solidVolumeGroup.children.length) {
    const object = solidVolumeGroup.children[0];
    solidVolumeGroup.remove(object);
    if (object.geometry) object.geometry.dispose();
    if (Array.isArray(object.material)) object.material.forEach(function (material) { material.dispose(); });
    else if (object.material) object.material.dispose();
  }
}

function finishCapture() {
  if (!capture || gameFinished) return;
  if (qixTouchesDraft(capture.bounds)) {
    takeQixHit();
    return;
  }
  const completed = capture;
  const player = currentPlayer();
  const newlyClaimed = completed.indices.filter(function (index) { return owners[index] === -1; }).length;
  if (newlyClaimed !== completed.indices.length) {
    cancelCapture();
    showMessage("A completed cube blocks that space. Draw through open territory.", true);
    return;
  }
  completed.indices.forEach(function (index) { owners[index] = currentPlayerIndex; });
  solidVolumes.push(addCompletedVolume(completed, PLAYER_COLORS[currentPlayerIndex].number, currentPlayerIndex));
  qix.forEach(function (hazard) {
    hazard.trailPoints = [hazard.core.position.clone()];
    hazard.trail.geometry.dispose();
    hazard.trail.geometry = new THREE.BufferGeometry().setFromPoints(hazard.trailPoints);
  });
  player.claimedCells += newlyClaimed;
  player.boxes += 1;
  const territoryPoints = newlyClaimed / owners.length * 100;
  const roundMultiplier = roundPointMultiplier();
  const earnedPoints = (territoryPoints + 1) * roundMultiplier;
  const earnedPointTenths = Math.round(earnedPoints * 10);
  player.pointsTenths += earnedPointTenths;
  refreshCellColors();
  cancelCapture();
  updateScoreboard();
  showMessage(
    player.name + " sealed a permanent cube and claimed " + (newlyClaimed / completed.indices.length * 100).toFixed(0) + "% of it. +" +
    (earnedPointTenths / 10).toFixed(1) + " points at ×" + roundMultiplier.toFixed(2) + " round bonus.",
    false
  );
  if (player.claimedCells / owners.length >= 0.75) {
    endMatch(player.name + " claimed 75% of the arena and cleared the board.");
    return;
  }
  if (playerCount > 1) {
    endTurn("capture");
  } else {
    roundNumber += 1;
    applyRoundDifficulty();
    resetTurnClock();
    updateRoundLabel();
    showMessage("Round " + roundNumber + ": " + roundHazardSummary() + ". Hazards are faster and territory pays more.", false);
  }
}

function playerPointTotal(player) {
  return player.pointsTenths / 10;
}

function takeQixHit(collisionType) {
  if (!capture || gameFinished) return;
  const player = currentPlayer();
  if (pointerDown && pointerDown.mode === "draw") pointerDown.failed = true;
  cancelCapture();
  player.lives = Math.max(0, player.lives - 1);
  if (player.lives === 0) player.alive = false;
  refreshCellColors();
  updateScoreboard();
  const collision = collisionType === "sparx"
    ? "A Sparx caught the active corner"
    : "A Qix touched the live cube draft";
  showMessage(collision + ". Draft lost, no points. Life lost: " + player.lives + " left.", true);
  if (playerCount === 1) {
    if (player.lives === 0) endMatch("All three lives are gone. Your run is over.");
    else resetTurnClock();
    return;
  }
  endTurn("hit");
}

function resetTurnClock() {
  turnRemaining = TURN_SECONDS;
  updateClockLabel();
  updateSelection();
}

function endTurn(reason) {
  if (playerCount === 1) {
    resetTurnClock();
    return;
  }
  actedThisRound.add(currentPlayerIndex);
  const survivors = players.filter(function (player) { return player.alive; });
  if (survivors.length <= 1) {
    endMatch(survivors.length === 1 ? survivors[0].name + " is the last player standing." : "All players have been eliminated.");
    return;
  }
  const allSurvivorsActed = survivors.every(function (player) { return actedThisRound.has(player.id); });
  if (allSurvivorsActed) {
    if (roundLimit > 0 && roundNumber >= roundLimit) {
      endMatch("All " + roundLimit + " rounds are complete.");
      return;
    }
    actedThisRound.clear();
    roundNumber += 1;
    applyRoundDifficulty();
  }
  let next = currentPlayerIndex;
  for (let step = 0; step < players.length; step += 1) {
    next = (next + 1) % players.length;
    if (players[next].alive && !actedThisRound.has(players[next].id)) break;
  }
  currentPlayerIndex = next;
  resetTurnClock();
  updateScoreboard();
  updateRoundLabel();
  updateSelection();
  let turnMessage = "Turn passed.";
  if (reason === "hit") turnMessage = "A hazard hit ended the turn.";
  if (reason === "capture") turnMessage = "Box sealed.";
  if (reason === "timeout") turnMessage = "Time expired.";
  showMessage(turnMessage + " " + currentPlayer().name + " is up for round " + roundNumber + ". " + roundHazardSummary() + ".", false);
}

function passTurn(fromTimer) {
  if (!gameStarted || gameFinished) return;
  const cancelled = Boolean(capture);
  if (cancelled) {
    cancelCapture();
    if (pointerDown && pointerDown.mode === "draw") pointerDown.failed = true;
  }
  if (playerCount === 1) {
    resetTurnClock();
    showMessage(fromTimer ? "Time. Your next solo attempt is ready." : "Attempt passed. Your next solo attempt is ready.", false);
    return;
  }
  if (cancelled) showMessage("Unfinished box canceled. No life lost.", false);
  endTurn(fromTimer ? "timeout" : "pass");
}

function renderMatchResults() {
  const reason = matchEndReason;
  const highest = Math.max.apply(null, players.map(playerPointTotal));
  const winners = players.filter(function (player) { return playerPointTotal(player) === highest; });
  const winnerNames = winners.map(function (player) { return player.name; });
  resultTitle.textContent = winnerNames.length === 1 ? winnerNames[0] + " wins!" : "It's a tie!";
  resultDescription.textContent = reason + " Points include claimed territory and cube seals, multiplied by the round bonus. The bonus grows each round. The highest score wins, even if that player was eliminated earlier.";
  document.querySelector("#result-eyebrow").textContent = playerCount === 1 ? "RUN COMPLETE" : "MATCH COMPLETE · ROUND " + roundNumber;
  finalScores.replaceChildren();
  players.slice().sort(function (a, b) { return playerPointTotal(b) - playerPointTotal(a); }).forEach(function (player) {
    const row = document.createElement("div");
    row.className = "final-score-row" + (playerPointTotal(player) === highest ? " winner" : "");
    row.style.setProperty("--player-color", PLAYER_COLORS[player.id].hex);
    const label = document.createElement("span");
    label.textContent = player.name + (player.alive ? " · still in" : " · eliminated");
    const score = document.createElement("strong");
    const territoryPercent = player.claimedCells / owners.length * 100;
    score.textContent = playerPointTotal(player).toFixed(1) + " points · " + territoryPercent.toFixed(1) + "% · " + player.boxes + " boxes";
    row.append(label, score);
    finalScores.append(row);
  });
  if (playerCount === 1) {
    try {
      const previousBest = Number(localStorage.getItem("qubix-solo-best") || 0);
      if (highest > previousBest) localStorage.setItem("qubix-solo-best", String(highest));
      const best = Math.max(previousBest, highest);
      resultDescription.textContent += " Personal best: " + best.toFixed(1) + " points.";
    } catch (error) {
      resultDescription.textContent += " Run score: " + highest.toFixed(1) + " points.";
    }
  }
  resultOverlay.hidden = false;
}

function endMatch(reason) {
  if (gameFinished) return;
  gameFinished = true;
  gameStarted = false;
  matchEndReason = reason;
  cancelCapture();
  renderMatchResults();
}

function updateScoreboard() {
  scoreboard.replaceChildren();
  players.forEach(function (player, index) {
    const card = document.createElement("div");
    card.className = "player-card" + (index === currentPlayerIndex && gameStarted ? " active" : "") + (!player.alive ? " eliminated" : "");
    card.style.setProperty("--player-color", PLAYER_COLORS[index].hex);
    const avatar = document.createElement("span");
    avatar.className = "player-avatar";
    avatar.textContent = player.name.slice(0, 1).toUpperCase();
    const name = document.createElement("span");
    name.className = "player-name";
    name.textContent = player.name;
    const score = document.createElement("span");
    score.className = "player-score";
    score.textContent = playerPointTotal(player).toFixed(1) + " points · " + player.boxes + " boxes";
    const territory = document.createElement("span");
    territory.className = "player-territory";
    territory.textContent = (player.claimedCells / owners.length * 100).toFixed(1) + "% territory";
    const lives = document.createElement("span");
    lives.className = "player-lives";
    lives.textContent = player.alive ? player.lives + " LIVES" : "OUT";
    card.append(avatar, name, score, territory, lives);
    scoreboard.append(card);
  });
}

function updateClockLabel() {
  const seconds = Math.max(0, Math.ceil(turnRemaining));
  const text = "00:" + String(seconds).padStart(2, "0");
  clockLabel.textContent = text;
  clockLabel.classList.toggle("warning", seconds <= 7);
}

function updateRoundLabel() {
  if (playerCount === 1) {
    roundLabel.textContent = "ROUND " + roundNumber + " · SOLO";
  } else if (roundLimit === 0) {
    roundLabel.textContent = "ROUND " + roundNumber + " · SURVIVAL";
  } else {
    roundLabel.textContent = "ROUND " + roundNumber + " / " + roundLimit;
  }
}

function findGridCornerAt(clientX, clientY, maxDistance, validStartsOnly) {
  const rect = canvas.getBoundingClientRect();
  let nearest = null;
  let nearestDistance = Infinity;
  let nearestDepth = Infinity;
  const depthTieTolerance = 100;
  gridCornerCoords.forEach(function (corner) {
    if (validStartsOnly && !isValidStartCorner(corner)) return;
    const projected = worldCorner(corner).project(camera);
    if (projected.z < -1 || projected.z > 1) return;
    const x = rect.left + (projected.x + 1) * rect.width / 2;
    const y = rect.top + (1 - projected.y) * rect.height / 2;
    const dx = x - clientX;
    const dy = y - clientY;
    const distance = dx * dx + dy * dy;
    if (distance + depthTieTolerance < nearestDistance ||
        (Math.abs(distance - nearestDistance) <= depthTieTolerance && projected.z < nearestDepth)) {
      nearestDistance = distance;
      nearestDepth = projected.z;
      nearest = corner;
    }
  });
  return nearest && nearestDistance <= maxDistance * maxDistance
    ? { x: nearest.x, y: nearest.y, z: nearest.z }
    : null;
}

function boxOptionsFromStartCorner(corner) {
  const options = [];
  [-1, 1].forEach(function (xDirection) {
    [-1, 1].forEach(function (yDirection) {
      [-1, 1].forEach(function (zDirection) {
        const boxAnchor = {
          x: corner.x + (xDirection < 0 ? -MIN_BOX_AXIS : 0),
          y: corner.y + (yDirection < 0 ? -MIN_BOX_AXIS : 0),
          z: corner.z + (zDirection < 0 ? -MIN_BOX_AXIS : 0)
        };
        const dimensions = { x: MIN_BOX_AXIS, y: MIN_BOX_AXIS, z: MIN_BOX_AXIS };
        const inArena = ["x", "y", "z"].every(function (axis) {
          return boxAnchor[axis] >= 0 && boxAnchor[axis] + dimensions[axis] <= GRID;
        });
        if (inArena && boxIsUnclaimed(boxAnchor, dimensions)) {
          options.push({ anchor: boxAnchor, dimensions: dimensions });
        }
      });
    });
  });
  return options;
}

function isArenaBoundaryCorner(corner) {
  return corner.x === 0 || corner.x === GRID ||
    corner.y === 0 || corner.y === GRID ||
    corner.z === 0 || corner.z === GRID;
}

function isCompletedBoxCorner(corner) {
  return solidVolumes.some(function (volume) {
    const min = {
      x: volume.minX + GRID / 2,
      y: volume.minY + GRID / 2,
      z: volume.minZ + GRID / 2
    };
    const max = {
      x: volume.maxX + GRID / 2,
      y: volume.maxY + GRID / 2,
      z: volume.maxZ + GRID / 2
    };
    return ["x", "y", "z"].every(function (axis) {
      return corner[axis] === min[axis] || corner[axis] === max[axis];
    });
  });
}

function isValidStartCorner(corner) {
  const allowedOrigin = isArenaBoundaryCorner(corner) || isCompletedBoxCorner(corner);
  return allowedOrigin && boxOptionsFromStartCorner(corner).length > 0;
}

function boxOptionsFromCorners(startCorner, endCorner) {
  if (["x", "y", "z"].every(function (axis) { return startCorner[axis] === endCorner[axis]; })) {
    return { options: [], candidates: [] };
  }
  const axisOptions = ["x", "y", "z"].map(function (axis) {
    const delta = endCorner[axis] - startCorner[axis];
    const size = Math.max(MIN_BOX_AXIS, Math.abs(delta));
    let directions;
    if (delta > 0) directions = [1];
    else if (delta < 0) directions = [-1];
    else directions = startCorner[axis] <= GRID - MIN_BOX_AXIS ? [1, -1] : [-1, 1];
    return directions.map(function (direction) {
      return {
        anchor: direction > 0 ? startCorner[axis] : startCorner[axis] - size,
        size: size
      };
    }).filter(function (option) {
      return option.anchor >= 0 && option.anchor + option.size <= GRID;
    });
  });

  const options = [];
  const candidates = [];
  axisOptions[0].forEach(function (x) {
    axisOptions[1].forEach(function (y) {
      axisOptions[2].forEach(function (z) {
        const boxAnchor = { x: x.anchor, y: y.anchor, z: z.anchor };
        const dimensions = { x: x.size, y: y.size, z: z.size };
        const candidate = { anchor: boxAnchor, dimensions: dimensions };
        candidates.push(candidate);
        if (boxIsUnclaimed(boxAnchor, dimensions)) options.push(candidate);
      });
    });
  });
  return { options: options, candidates: candidates };
}

function buildClaimedPrefix() {
  const size = GRID + 1;
  const prefix = new Int32Array(size * size * size);
  const prefixIndex = function (x, y, z) { return x + size * (y + size * z); };
  for (let z = 1; z <= GRID; z += 1) {
    for (let y = 1; y <= GRID; y += 1) {
      for (let x = 1; x <= GRID; x += 1) {
        const occupied = owners[indexOfCell(x - 1, y - 1, z - 1)] >= 0 ? 1 : 0;
        prefix[prefixIndex(x, y, z)] = occupied +
          prefix[prefixIndex(x - 1, y, z)] + prefix[prefixIndex(x, y - 1, z)] + prefix[prefixIndex(x, y, z - 1)] -
          prefix[prefixIndex(x - 1, y - 1, z)] - prefix[prefixIndex(x - 1, y, z - 1)] - prefix[prefixIndex(x, y - 1, z - 1)] +
          prefix[prefixIndex(x - 1, y - 1, z - 1)];
      }
    }
  }
  return { prefix: prefix, size: size, indexOf: prefixIndex };
}

function claimedCellsInBox(candidate, integral) {
  const x0 = candidate.anchor.x;
  const y0 = candidate.anchor.y;
  const z0 = candidate.anchor.z;
  const x1 = x0 + candidate.dimensions.x;
  const y1 = y0 + candidate.dimensions.y;
  const z1 = z0 + candidate.dimensions.z;
  const p = integral.prefix;
  const at = integral.indexOf;
  return p[at(x1, y1, z1)] - p[at(x0, y1, z1)] - p[at(x1, y0, z1)] - p[at(x1, y1, z0)] +
    p[at(x0, y0, z1)] + p[at(x0, y1, z0)] + p[at(x1, y0, z0)] - p[at(x0, y0, z0)];
}

function openSubBoxesFromStart(startCorner, candidates) {
  const integral = buildClaimedPrefix();
  const openBoxes = [];
  candidates.forEach(function (candidate) {
    const direction = {
      x: candidate.anchor.x < startCorner.x ? -1 : 1,
      y: candidate.anchor.y < startCorner.y ? -1 : 1,
      z: candidate.anchor.z < startCorner.z ? -1 : 1
    };
    for (let z = candidate.dimensions.z; z >= MIN_BOX_AXIS; z -= 1) {
      for (let y = candidate.dimensions.y; y >= MIN_BOX_AXIS; y -= 1) {
        for (let x = candidate.dimensions.x; x >= MIN_BOX_AXIS; x -= 1) {
          const dimensions = { x: x, y: y, z: z };
          const anchor = {
            x: direction.x < 0 ? startCorner.x - x : startCorner.x,
            y: direction.y < 0 ? startCorner.y - y : startCorner.y,
            z: direction.z < 0 ? startCorner.z - z : startCorner.z
          };
          if (["x", "y", "z"].some(function (axis) { return anchor[axis] < 0 || anchor[axis] + dimensions[axis] > GRID; })) continue;
          const box = { anchor: anchor, dimensions: dimensions };
          if (claimedCellsInBox(box, integral) === 0) openBoxes.push(box);
        }
      }
    }
  });
  return openBoxes;
}

function chooseBoxOption(options, startCorner, endCorner, event) {
  if (!event || !options.length) return options[0] || null;
  const rect = canvas.getBoundingClientRect();
  const start = worldCorner(startCorner).project(camera);
  const end = worldCorner(endCorner).project(camera);
  const targetX = rect.left + ((start.x + end.x) / 2 + 1) * rect.width / 2;
  const targetY = rect.top + (1 - (start.y + end.y) / 2) * rect.height / 2;
  return options.slice().sort(function (a, b) {
    const centerFor = function (box) {
      return new THREE.Vector3(
        box.anchor.x + box.dimensions.x / 2 - GRID / 2,
        box.anchor.y + box.dimensions.y / 2 - GRID / 2,
        box.anchor.z + box.dimensions.z / 2 - GRID / 2
      ).project(camera);
    };
    const aCenter = centerFor(a);
    const bCenter = centerFor(b);
    const aX = rect.left + (aCenter.x + 1) * rect.width / 2;
    const aY = rect.top + (1 - aCenter.y) * rect.height / 2;
    const bX = rect.left + (bCenter.x + 1) * rect.width / 2;
    const bY = rect.top + (1 - bCenter.y) * rect.height / 2;
    return (aX - targetX) ** 2 + (aY - targetY) ** 2 - ((bX - targetX) ** 2 + (bY - targetY) ** 2);
  })[0];
}

function updateDrawPreview(endCorner, event) {
  const result = boxOptionsFromCorners(pointerDown.startCorner, endCorner);
  const options = result.options.length ? result.options : openSubBoxesFromStart(pointerDown.startCorner, result.candidates);
  if (!options.length) {
    pointerDown.invalidEnd = !capture;
    if (capture) showMessage("A completed cube blocks further growth. Release to seal the open part of the draft.", true);
    return false;
  }

  pointerDown.invalidEnd = false;
  const selected = chooseBoxOption(options, pointerDown.startCorner, endCorner, event);
  anchor = selected.anchor;
  boxSize = selected.dimensions;
  updateSelection();
  if (!capture) return beginCapture();

  syncCaptureGeometry();
  if (qixTouchesDraft(capture.bounds)) {
    takeQixHit();
    return false;
  }
  showMessage("Live cube " + boxSize.x + "×" + boxSize.y + "×" + boxSize.z + " · release to seal the draft.", false);
  return true;
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  if (!gameStarted || gameFinished || capture) return;
  pointerMoved = false;
  const nearbyGridCorner = findGridCornerAt(event.clientX, event.clientY, 38, false);
  const startCorner = findGridCornerAt(event.clientX, event.clientY, 38, true);
  if (startCorner) {
    canvas.setPointerCapture(event.pointerId);
    pointerDown = {
      x: event.clientX,
      y: event.clientY,
      mode: "draw",
      startCorner: startCorner,
      invalidEnd: false,
      failed: false
    };
    hoveredCorner = null;
    updateSelection();
    canvas.style.cursor = "grabbing";
    showMessage("Hold left click and drag outward from the grid corner. Release to claim the box.", false);
    return;
  }
  if (nearbyGridCorner) {
    showMessage("Start from an arena boundary or an open corner of a completed box.", true);
    return;
  }
  canvas.setPointerCapture(event.pointerId);
  pointerDown = { x: event.clientX, y: event.clientY, theta: cameraTheta, phi: cameraPhi, mode: "orbit" };
}

function onPointerMove(event) {
  if (!pointerDown) {
    hoveredCorner = gameStarted && !gameFinished
      ? findGridCornerAt(event.clientX, event.clientY, 25, true)
      : null;
    if (hoveredCorner) anchorMarker.position.copy(worldCorner(hoveredCorner));
    anchorMarker.visible = Boolean(hoveredCorner);
    canvas.style.cursor = hoveredCorner ? "pointer" : "grab";
    return;
  }

  const dx = event.clientX - pointerDown.x;
  const dy = event.clientY - pointerDown.y;
  if (Math.abs(dx) + Math.abs(dy) > 2) pointerMoved = true;
  if (pointerDown.mode === "draw") {
    if (!pointerMoved || pointerDown.failed) return;
    const endCorner = findGridCornerAt(event.clientX, event.clientY, 100);
    if (!endCorner) return;
    updateDrawPreview(endCorner, event);
    return;
  }
  if (pointerMoved) {
    cameraTheta = pointerDown.theta - dx * 0.006;
    cameraPhi = THREE.MathUtils.clamp(pointerDown.phi + dy * 0.0055, 0.18, 1.48);
    updateCameraPosition();
  }
}

function onPointerUp() {
  if (!pointerDown) return;
  const drawState = pointerDown;
  if (drawState.mode === "draw") {
    if (capture && !drawState.failed && !drawState.invalidEnd) finishCapture();
    else if (capture && drawState.invalidEnd) {
      cancelCapture();
      showMessage("Box canceled because it covered no unclaimed territory. No points or life lost.", true);
    } else if (!drawState.failed && !capture) {
      showMessage("Drag from a valid corner. Each side must span at least one grid cell.", true);
    }
  }
  pointerDown = null;
  hoveredCorner = null;
  canvas.style.cursor = "grab";
  updateSelection();
}

function onPointerCancel() {
  if (capture) cancelCapture();
  pointerDown = null;
  hoveredCorner = null;
  canvas.style.cursor = "grab";
  updateSelection();
}

function onWheel(event) {
  event.preventDefault();
  cameraRadius = THREE.MathUtils.clamp(cameraRadius + event.deltaY * 0.009, 10.5, 23);
  updateCameraPosition();
}

function handleKeydown(event) {
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.isContentEditable)) return;
  const key = event.key.toLowerCase();
  if (key === "p" && gameStarted) passTurn(false);
  else if (key === "escape" && capture) {
    cancelCapture();
    if (pointerDown && pointerDown.mode === "draw") pointerDown.failed = true;
    showMessage("Box canceled. No points or life lost.", false);
  }
}

function renderNameInputs() {
  const count = gameMode === "solo" ? 1 : Number(playerCountSelect.value);
  playerCountRow.hidden = gameMode !== "multiplayer";
  roundSetting.hidden = gameMode !== "multiplayer";
  rosterLabel.textContent = gameMode === "solo" ? "Your callsign" : count + " human players · choose names";
  setupRules.textContent = gameMode === "solo"
    ? "Solo run · 3 lives · survive harder rounds for bigger bonuses"
    : "Local hot-seat · no bots · rising hazards and score bonuses each round";
  startButton.textContent = gameMode === "solo" ? "Start solo run" : "Start " + count + "-player match";
  nameFields.classList.toggle("solo-roster", gameMode === "solo");
  nameFields.replaceChildren();
  for (let i = 0; i < count; i += 1) {
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 18;
    input.value = i === 0 ? "Player 1" : "Player " + (i + 1);
    input.setAttribute("aria-label", "Player " + (i + 1) + " name");
    input.dataset.playerIndex = String(i);
    input.style.setProperty("--player-color", PLAYER_COLORS[i].hex);
    nameFields.append(input);
  }
}

function setGameMode(mode) {
  gameMode = mode === "multiplayer" ? "multiplayer" : "solo";
  modeButtons.forEach(function (button) {
    const selected = button.dataset.gameMode === gameMode;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  renderNameInputs();
  configureArenaForPlayers(gameMode === "solo" ? 1 : Number(playerCountSelect.value));
}

function startGame() {
  playerCount = gameMode === "solo" ? 1 : Number(playerCountSelect.value);
  configureArenaForPlayers(playerCount);
  roundLimit = gameMode === "solo" ? 0 : Number(roundCountSelect.value);
  roundNumber = 1;
  currentPlayerIndex = 0;
  actedThisRound = new Set();
  boxSize = { x: MIN_BOX_AXIS, y: MIN_BOX_AXIS, z: MIN_BOX_AXIS };
  anchor = { x: 0, y: 0, z: 0 };
  pointerDown = null;
  hoveredCorner = null;
  owners = new Int8Array(GRID * GRID * GRID).fill(-1);
  clearCompletedVolumes();
  solidVolumes = [];
  nextVolumeId = 1;
  const inputs = Array.from(nameFields.querySelectorAll("input"));
  players = inputs.map(function (input, index) {
    return {
      id: index,
      name: input.value.trim() || "Player " + (index + 1),
      pointsTenths: 0,
      claimedCells: 0,
      boxes: 0,
      lives: 3,
      alive: true
    };
  });
  capture = null;
  gameFinished = false;
  matchEndReason = "";
  gameStarted = true;
  resetQixForNewRun();
  applyRoundDifficulty();
  startQixAudio();
  turnRemaining = TURN_SECONDS;
  welcomeOverlay.hidden = true;
  resultOverlay.hidden = true;
  refreshCellColors();
  updateSelection();
  updateScoreboard();
  updateRoundLabel();
  updateClockLabel();
  showMessage("Round 1: one large Qix and two Sparx. Separate or trap the Qix with permanent cubes and claim territory.", false);
}

function animate(timestamp) {
  const time = timestamp / 1000;
  const delta = lastFrame ? Math.min(0.05, (timestamp - lastFrame) / 1000) : 0;
  lastFrame = timestamp;
  updateQix(delta, time);
  updateSparx(time);
  if (gameStarted && !gameFinished) {
    turnRemaining -= delta;
    if (turnRemaining <= 0) {
      turnRemaining = 0;
      updateClockLabel();
      passTurn(true);
    } else {
      updateClockLabel();
    }
    if (capture) {
      capture.bounds = boxBounds(anchor, boxSize);
      if (qixTouchesDraft(capture.bounds)) {
        takeQixHit();
      }
    }
  }
  if (renderer && scene && camera) renderer.render(scene, camera);
}

function attachControls() {
  playerCountSelect.addEventListener("change", function () {
    renderNameInputs();
    configureArenaForPlayers(gameMode === "solo" ? 1 : Number(playerCountSelect.value));
  });
  modeButtons.forEach(function (button) {
    button.addEventListener("click", function () { setGameMode(button.dataset.gameMode); });
  });
  startButton.addEventListener("click", startGame);
  document.querySelector("#again-button").addEventListener("click", function () {
    resultOverlay.hidden = true;
    welcomeOverlay.hidden = false;
    setGameMode(gameMode);
  });
  passButton.addEventListener("click", function () { passTurn(false); });
  document.querySelector("#help-button").addEventListener("click", function () {
    document.querySelector("#help-panel").hidden = false;
  });
  document.querySelector("#close-help").addEventListener("click", function () {
    document.querySelector("#help-panel").hidden = true;
  });
  document.addEventListener("keydown", handleKeydown);
  renderNameInputs();
  configureArenaForPlayers(1);
}

setupRenderer();
attachControls();
