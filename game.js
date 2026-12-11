import * as THREE from "./vendor/three.module.js";

let GRID = 7;
const TURN_SECONDS = 30;
const QIX_TENTACLE_COUNT = 7;
const QIX_TENTACLE_SEGMENTS = 6;
const QIX_TENTACLE_GEOMETRY = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true);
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
let captureSheet;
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
let shockwaves = [];
let players = [];
let currentPlayerIndex = 0;
let playerCount = 1;
let gameMode = "solo";
let roundNumber = 1;
let roundLimit = 5;
let actedThisRound = new Set();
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
        gameMessage.textContent = "Start at a highlighted boundary corner and draw a Stix sheet across the open 3D field.";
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
  captureSheet = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    })
  );
  captureSheet.renderOrder = 7;
  captureSheet.visible = false;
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
  scene.add(anchorMarker, captureSheet, captureEdges);
  updateSelection();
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
    captureSheet.material.color.setHex(color);
    syncCaptureGeometry();
  }
}

function createNebulaTexture() {
  const size = 160;
  const source = document.createElement("canvas");
  source.width = size;
  source.height = size;
  const context = source.getContext("2d");
  context.clearRect(0, 0, size, size);
  context.globalCompositeOperation = "lighter";
  for (let i = 0; i < 13; i += 1) {
    const x = size * (0.25 + Math.random() * 0.5);
    const y = size * (0.25 + Math.random() * 0.5);
    const radius = 19 + Math.random() * 46;
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, "rgba(255,255,255,0.5)");
    gradient.addColorStop(0.38, "rgba(255,255,255,0.2)");
    gradient.addColorStop(0.76, "rgba(255,255,255,0.045)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addNebulaParticles(parent, color, count, radius, pointSize, opacity) {
  const positions = [];
  for (let i = 0; i < count; i += 1) {
    const vertical = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    const ring = Math.sqrt(1 - vertical * vertical);
    const distance = radius * (0.18 + Math.pow(Math.random(), 0.68) * 0.82);
    positions.push(
      Math.cos(angle) * ring * distance,
      vertical * distance * (0.68 + Math.random() * 0.5),
      Math.sin(angle) * ring * distance
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: color,
    toneMapped: false,
    size: pointSize,
    sizeAttenuation: true,
    transparent: true,
    opacity: opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false
  });
  const particles = new THREE.Points(geometry, material);
  particles.renderOrder = 10;
  parent.add(particles);
  return particles;
}

function createTentacles(parent, color, seed) {
  const material = new THREE.MeshStandardMaterial({
    color: color,
    emissive: color,
    emissiveIntensity: 0.38,
    roughness: 0.32,
    metalness: 0.08,
    transparent: true,
    opacity: 0.86,
    depthWrite: false
  });
  const tipGeometry = new THREE.SphereGeometry(0.04, 8, 6);
  const tentacles = [];
  for (let index = 0; index < QIX_TENTACLE_COUNT; index += 1) {
    const azimuth = index / QIX_TENTACLE_COUNT * Math.PI * 2 + seed * 0.41;
    const elevation = Math.sin(index * 2.17 + seed) * 0.68;
    const direction = new THREE.Vector3(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation)
    ).normalize();
    const reference = Math.abs(direction.y) < 0.82
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
    const side = new THREE.Vector3().crossVectors(direction, reference).normalize();
    const curl = new THREE.Vector3().crossVectors(direction, side).normalize();
    const segments = [];
    for (let part = 0; part < QIX_TENTACLE_SEGMENTS; part += 1) {
      const segment = new THREE.Mesh(QIX_TENTACLE_GEOMETRY, material);
      segment.renderOrder = 8;
      parent.add(segment);
      segments.push(segment);
    }
    const tip = new THREE.Mesh(tipGeometry, material);
    tip.renderOrder = 9;
    parent.add(tip);
    tentacles.push({
      direction: direction,
      side: side,
      curl: curl,
      length: 0.78 + (index % 4) * 0.11,
      phase: seed * 1.7 + index * 1.83,
      segments: segments,
      tip: tip,
      points: Array.from({ length: QIX_TENTACLE_SEGMENTS + 1 }, function () { return new THREE.Vector3(); })
    });
  }
  return tentacles;
}

function updateTentacles(hazard, time) {
  const core = hazard.core;
  core.updateMatrixWorld(true);
  hazard.tentacles.forEach(function (tentacle) {
    const pulse = 0.9 + Math.sin(time * hazard.swimRate + tentacle.phase) * 0.1;
    const length = tentacle.length * pulse;
    const localPointAt = function (progress) {
      const wave = Math.sin(time * hazard.swimRate * 1.25 + tentacle.phase + progress * 5.2);
      const crossWave = Math.cos(time * hazard.swimRate * 0.82 + tentacle.phase * 1.3 + progress * 4.1);
      return tentacle.direction.clone().multiplyScalar(0.22 + length * progress)
        .addScaledVector(tentacle.side, wave * 0.22 * progress)
        .addScaledVector(tentacle.curl, crossWave * 0.14 * progress);
    };
    for (let pointIndex = 0; pointIndex <= QIX_TENTACLE_SEGMENTS; pointIndex += 1) {
      const progress = pointIndex / QIX_TENTACLE_SEGMENTS;
      tentacle.points[pointIndex].copy(core.localToWorld(localPointAt(progress)));
      if (pointIndex === QIX_TENTACLE_SEGMENTS) continue;
      const start = localPointAt(progress);
      const end = localPointAt((pointIndex + 1) / QIX_TENTACLE_SEGMENTS);
      const segmentDirection = end.clone().sub(start);
      const segmentLength = segmentDirection.length();
      const radius = 0.075 * (1 - progress) + 0.018;
      const segment = tentacle.segments[pointIndex];
      segment.position.copy(start).add(end).multiplyScalar(0.5);
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), segmentDirection.normalize());
      segment.scale.set(radius, segmentLength, radius);
    }
    const tipLocal = localPointAt(1);
    tentacle.tip.position.copy(tipLocal);
    tentacle.tip.scale.setScalar(0.78 + 0.24 * (0.5 + 0.5 * Math.sin(time * 3.4 + tentacle.phase)));
  });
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
    const spec = hazard.audioSpec;
    const pulseRate = spec.pulse + hazard.tension * 2.5;
    const pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(time * pulseRate + hazard.phase));
    const level = audible ? (0.0018 + hazard.tension * 0.012) * pulse : 0;
    hazard.sound.gain.gain.setTargetAtTime(level, now, 0.09);
    hazard.sound.oscillator.frequency.setTargetAtTime(spec.frequency * (1 + hazard.tension * 0.55), now, 0.09);
    hazard.sound.filter.frequency.setTargetAtTime(spec.filter * (1 + hazard.tension * 0.8), now, 0.09);
  });
}

function playShockwaveSound() {
  if (!audioContext || audioContext.state !== "running") return;
  const now = audioContext.currentTime;
  const thump = audioContext.createOscillator();
  const thumpGain = audioContext.createGain();
  thump.type = "sine";
  thump.frequency.setValueAtTime(104, now);
  thump.frequency.exponentialRampToValueAtTime(38, now + 0.38);
  thumpGain.gain.setValueAtTime(0.14, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
  thump.connect(thumpGain);
  thumpGain.connect(audioContext.destination);
  thump.start(now);
  thump.stop(now + 0.43);

  const crack = audioContext.createOscillator();
  const crackGain = audioContext.createGain();
  crack.type = "triangle";
  crack.frequency.setValueAtTime(520, now);
  crack.frequency.exponentialRampToValueAtTime(92, now + 0.16);
  crackGain.gain.setValueAtTime(0.055, now);
  crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  crack.connect(crackGain);
  crackGain.connect(audioContext.destination);
  crack.start(now);
  crack.stop(now + 0.19);
}

function updateHazardTension(hazard, delta) {
  let target = 0;
  if (capture) {
    const nearest = closestPointOnBounds(hazard.core.position, capture.bounds);
    const distance = hazard.core.position.distanceTo(nearest);
    target = 1 - THREE.MathUtils.clamp(distance / 4.5, 0, 1);
    if (hazard.behavior !== "attacker") target *= 0.55;
  }
  hazard.tension += (target - hazard.tension) * (1 - Math.exp(-delta * 3.2));
}

function createQix() {
  const definitions = [
    { color: 0x58aaff, behavior: "attacker", position: new THREE.Vector3(-2.65, 1.25, -2.35), velocity: new THREE.Vector3(0.66, -0.45, 0.52) },
    { color: 0x36decf, behavior: "roamer", position: new THREE.Vector3(2.7, -1.8, 2.45), velocity: new THREE.Vector3(-0.58, 0.52, -0.62) },
    { color: 0xff7180, behavior: "attacker", position: new THREE.Vector3(-2.45, -2.3, 1.95), velocity: new THREE.Vector3(0.52, 0.62, -0.48) },
    { color: 0xa5ed65, behavior: "roamer", position: new THREE.Vector3(2.3, 2.15, -2.6), velocity: new THREE.Vector3(-0.5, -0.58, 0.62) },
    { color: 0xff9b48, behavior: "attacker", position: new THREE.Vector3(0.15, 2.9, 0.1), velocity: new THREE.Vector3(0.35, -0.78, 0.31) },
    { color: 0x55d2fa, behavior: "roamer", position: new THREE.Vector3(-0.35, -2.85, -0.2), velocity: new THREE.Vector3(-0.32, 0.82, -0.34) }
  ].slice(0, 2);
  const spawnScale = GRID / 7 * 0.58;
  definitions.forEach(function (definition) { definition.position.multiplyScalar(spawnScale); });
  const nebulaTexture = createNebulaTexture();
  qix = definitions.map(function (definition, i) {
    const core = new THREE.Group();
    core.position.copy(definition.position);
    const spriteLayers = [];
    const layerSpecs = [
      { offset: [-0.14, 0.04, 0.02], scale: 2.25, opacity: 0.34 },
      { offset: [0.17, -0.09, 0.08], scale: 1.72, opacity: 0.31 },
      { offset: [0.03, 0.18, -0.14], scale: 1.48, opacity: 0.27 },
      { offset: [-0.04, -0.17, -0.18], scale: 1.95, opacity: 0.2 }
    ];
    layerSpecs.forEach(function (spec, layerIndex) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: nebulaTexture,
        color: definition.color,
        toneMapped: false,
        transparent: true,
        opacity: spec.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false
      }));
      sprite.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
      sprite.scale.set(spec.scale, spec.scale, 1);
      sprite.material.rotation = (i * 0.73 + layerIndex * 1.41) % (Math.PI * 2);
      sprite.renderOrder = 9;
      sprite.userData.baseScale = spec.scale;
      sprite.userData.phase = i * 0.8 + layerIndex * 1.7;
      spriteLayers.push(sprite);
      core.add(sprite);
    });
    const fineParticles = addNebulaParticles(core, definition.color, 95, 0.74, 0.11, 0.56);
    const hazeParticles = addNebulaParticles(core, definition.color, 42, 0.48, 0.22, 0.2);
    const tentacles = createTentacles(core, definition.color, i);
    const spark = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.075, 1),
      new THREE.MeshBasicMaterial({ color: definition.color, toneMapped: false, depthTest: false })
    );
    spark.renderOrder = 11;
    core.add(spark);
    core.add(new THREE.PointLight(definition.color, 2.8, 3.8, 2));
    scene.add(core);
    const trailMaterial = new THREE.LineBasicMaterial({ color: definition.color, toneMapped: false, transparent: true, opacity: 0.34, depthWrite: false, depthTest: false });
    const trail = new THREE.Line(new THREE.BufferGeometry(), trailMaterial);
    trail.renderOrder = 8;
    scene.add(trail);
    const speed = 0.78 + i * 0.045;
    const initialDirection = definition.velocity.clone().normalize();
    return {
      core: core,
      trail: trail,
      trailPoints: [definition.position.clone()],
      lastTrailAt: 0,
      velocity: initialDirection.clone().multiplyScalar(speed),
      wanderDirection: initialDirection,
      nextWanderAt: Math.random() * 1.4,
      behavior: definition.behavior,
      speed: speed,
      turnRate: definition.behavior === "attacker" ? 1.8 : 0.68,
      swimRate: 1.6 + i * 0.11,
      color: definition.color,
      audioSpec: QIX_AUDIO_SPECS[i],
      tension: 0,
      collisionRadius: 0.28,
      barrierRadius: 1.2,
      tentacles: tentacles,
      touchingVolumeIds: new Set(),
      spriteLayers: spriteLayers,
      fineParticles: fineParticles,
      hazeParticles: hazeParticles,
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
  sparx = [0, GRID].map(function (face, index) {
    const color = index === 0 ? 0xffa24b : 0xff5a65;
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.105, 1),
      new THREE.MeshBasicMaterial({ color: color, toneMapped: false })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 7, 18),
      new THREE.MeshBasicMaterial({ color: 0xffd68b, toneMapped: false, transparent: true, opacity: 0.8 })
    );
    mesh.add(core, ring);
    mesh.userData.ring = ring;
    mesh.renderOrder = 12;
    scene.add(mesh);
    const z = face - half;
    const route = [
      new THREE.Vector3(-half, -half, z),
      new THREE.Vector3(half, -half, z),
      new THREE.Vector3(half, half, z),
      new THREE.Vector3(-half, half, z)
    ];
    return { mesh: mesh, route: route, phase: index * half * 1.6, speed: 1.35 + index * 0.12 };
  });
}

function updateSparx(time) {
  sparx.forEach(function (enemy) {
    const route = enemy.route;
    const loopLength = GRID * route.length;
    const travel = ((time * enemy.speed + enemy.phase) % loopLength + loopLength) % loopLength;
    const segment = Math.floor(travel / GRID);
    const progress = (travel - segment * GRID) / GRID;
    enemy.mesh.position.copy(route[segment]).lerp(route[(segment + 1) % route.length], progress);
    enemy.mesh.rotation.z = time * 2.4;
    enemy.mesh.userData.ring.rotation.x = Math.sin(time * 3 + enemy.phase) * 0.48;
    enemy.mesh.userData.ring.rotation.y = time * 1.8;
    const markerCorner = capture ? capture.startCorner : pointerDown && pointerDown.mode === "draw" ? pointerDown.startCorner : null;
    if (gameStarted && markerCorner && pointerDown && pointerDown.mode === "draw" && !pointerDown.failed) {
      const marker = worldCorner(markerCorner);
      if (enemy.mesh.position.distanceTo(marker) <= 0.34) takeQixHit("sparx");
    }
  });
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
  const speedBoost = playerCount > 1 ? Math.min(0.4, (roundNumber - 1) * 0.045) : 0;
  qix.forEach(function (hazard) {
    const position = hazard.core.position;
    const movementSpeed = hazard.speed * (1 + speedBoost);
    if (capture && hazard.behavior === "attacker") {
      const bounds = capture.bounds;
      const target = new THREE.Vector3(
        THREE.MathUtils.clamp(position.x, bounds.minX, bounds.maxX),
        THREE.MathUtils.clamp(position.y, bounds.minY, bounds.maxY),
        THREE.MathUtils.clamp(position.z, bounds.minZ, bounds.maxZ)
      );
      let direction = target.sub(position);
      if (direction.lengthSq() < 0.0001) direction = capture.center.clone().sub(position);
      if (direction.lengthSq() > 0.0001) {
        direction.normalize().multiplyScalar(movementSpeed);
        hazard.velocity.lerp(direction, Math.min(1, delta * hazard.turnRate));
      }
    } else {
      if (time >= hazard.nextWanderAt) {
        const randomDirection = new THREE.Vector3(
          Math.random() * 2 - 1,
          Math.random() * 2 - 1,
          Math.random() * 2 - 1
        ).normalize();
        hazard.wanderDirection.lerp(randomDirection, 0.78).normalize();
        hazard.nextWanderAt = time + 0.75 + Math.random() * 1.7;
      }
      const direction = hazard.wanderDirection.clone().multiplyScalar(movementSpeed);
      hazard.velocity.lerp(direction, Math.min(1, delta * hazard.turnRate));
    }
    if (hazard.velocity.lengthSq() < 0.0001) hazard.velocity.copy(hazard.wanderDirection);
    hazard.velocity.normalize().multiplyScalar(movementSpeed);
    const previousPosition = position.clone();
    position.addScaledVector(hazard.velocity, delta);
    reflectFromClaimedCells(previousPosition, hazard);
    ["x", "y", "z"].forEach(function (axis) {
      const limit = GRID / 2 - 0.08;
      if (position[axis] > limit) {
        position[axis] = limit;
        hazard.velocity[axis] = -Math.abs(hazard.velocity[axis]);
      } else if (position[axis] < -limit) {
        position[axis] = -limit;
        hazard.velocity[axis] = Math.abs(hazard.velocity[axis]);
      }
    });
    hazard.core.rotation.x += delta * 1.4;
    hazard.core.rotation.y += delta * 2.1;
    updateHazardTension(hazard, delta);
    hazard.fineParticles.rotation.z += delta * 0.21;
    hazard.hazeParticles.rotation.x -= delta * 0.17;
    hazard.spriteLayers.forEach(function (sprite) {
      const pulse = 1 + Math.sin(time * 1.75 + sprite.userData.phase + hazard.phase) * 0.075;
      const side = sprite.userData.baseScale * pulse;
      sprite.scale.set(side, side, 1);
    });
    const sparkPulse = 1 + Math.sin(time * 4.2 + hazard.phase) * 0.24;
    hazard.spark.scale.setScalar(sparkPulse);
    updateTentacles(hazard, time);
    const touchingVolumeIds = new Set();
    if (gameStarted && !gameFinished) {
      solidVolumes.forEach(function (volume) {
        if (!hazardTouchesBounds(hazard, volume)) return;
        touchingVolumeIds.add(volume.id);
        if (!hazard.touchingVolumeIds.has(volume.id)) takeCommittedHit(volume, hazard, time);
      });
    }
    hazard.touchingVolumeIds = touchingVolumeIds;
    bounceOffSolidVolumes(hazard);
    updateTentacles(hazard, time);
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

function bounceOffSolidVolumes(hazard) {
  const point = hazard.core.position;
  const radius = hazard.collisionRadius;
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

function bounceHazardFromVolume(hazard, volume) {
  const point = hazard.core.position;
  const inside = point.x >= volume.minX && point.x <= volume.maxX &&
    point.y >= volume.minY && point.y <= volume.maxY &&
    point.z >= volume.minZ && point.z <= volume.maxZ;
  const closest = new THREE.Vector3(
    THREE.MathUtils.clamp(point.x, volume.minX, volume.maxX),
    THREE.MathUtils.clamp(point.y, volume.minY, volume.maxY),
    THREE.MathUtils.clamp(point.z, volume.minZ, volume.maxZ)
  );
  let normal = point.clone().sub(closest);
  if (inside || normal.lengthSq() < 0.000001) {
    const faces = [
      { axis: "x", distance: Math.abs(point.x - volume.minX), direction: -1 },
      { axis: "x", distance: Math.abs(volume.maxX - point.x), direction: 1 },
      { axis: "y", distance: Math.abs(point.y - volume.minY), direction: -1 },
      { axis: "y", distance: Math.abs(volume.maxY - point.y), direction: 1 },
      { axis: "z", distance: Math.abs(point.z - volume.minZ), direction: -1 },
      { axis: "z", distance: Math.abs(volume.maxZ - point.z), direction: 1 }
    ];
    faces.sort(function (a, b) { return a.distance - b.distance; });
    normal.set(0, 0, 0);
    normal[faces[0].axis] = faces[0].direction;
  }
  normal.normalize();
  const intoWall = hazard.velocity.dot(normal);
  if (intoWall < 0) hazard.velocity.addScaledVector(normal, -2 * intoWall);
  point.addScaledVector(normal, 0.08);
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

function segmentTouchesBounds(start, end, radius, bounds) {
  const min = { x: bounds.minX - radius, y: bounds.minY - radius, z: bounds.minZ - radius };
  const max = { x: bounds.maxX + radius, y: bounds.maxY + radius, z: bounds.maxZ + radius };
  const direction = end.clone().sub(start);
  let entry = 0;
  let exit = 1;
  for (const axis of ["x", "y", "z"]) {
    if (Math.abs(direction[axis]) < 0.000001) {
      if (start[axis] < min[axis] || start[axis] > max[axis]) return false;
      continue;
    }
    let near = (min[axis] - start[axis]) / direction[axis];
    let far = (max[axis] - start[axis]) / direction[axis];
    if (near > far) [near, far] = [far, near];
    entry = Math.max(entry, near);
    exit = Math.min(exit, far);
    if (entry > exit) return false;
  }
  return true;
}

function hazardTouchesBounds(hazard, bounds) {
  if (!sphereTouchesBounds(hazard.core.position, hazard.barrierRadius, bounds)) return false;
  if (sphereTouchesBounds(hazard.core.position, hazard.collisionRadius, bounds)) return true;
  return hazard.tentacles.some(function (tentacle) {
    for (let index = 0; index < tentacle.points.length - 1; index += 1) {
      const radius = 0.075 * (1 - index / QIX_TENTACLE_SEGMENTS) + 0.018;
      if (segmentTouchesBounds(tentacle.points[index], tentacle.points[index + 1], radius, bounds)) return true;
    }
    return false;
  });
}

function qixInside(bounds) {
  return qix.some(function (hazard) { return hazardTouchesBounds(hazard, bounds); });
}

function cutFromCorners(startCorner, endCorner) {
  const axes = ["x", "y", "z"];
  const runAxes = axes.filter(function (axis) { return startCorner[axis] !== endCorner[axis]; });
  if (runAxes.length !== 1) return null;
  const runAxis = runAxes[0];
  if (![0, GRID].includes(startCorner[runAxis]) ||
      endCorner[runAxis] < 0 || endCorner[runAxis] > GRID) return null;
  const runMin = Math.min(startCorner[runAxis], endCorner[runAxis]);
  const runMax = Math.max(startCorner[runAxis], endCorner[runAxis]);
  if (runMax - runMin < 1) return null;

  const fixedAxes = axes.filter(function (axis) { return axis !== runAxis; });
  if (fixedAxes.some(function (axis) { return startCorner[axis] !== endCorner[axis]; })) return null;
  const boundaryAxis = fixedAxes.find(function (axis) { return startCorner[axis] === 0 || startCorner[axis] === GRID; });
  const sliceAxis = fixedAxes.find(function (axis) { return axis !== boundaryAxis; });
  if (boundaryAxis !== "z" || !sliceAxis || startCorner[sliceAxis] < 1 || startCorner[sliceAxis] >= GRID) return null;

  const slice = startCorner[sliceAxis];
  const indices = [];
  for (let z = 0; z < GRID; z += 1) {
    for (let y = 0; y < GRID; y += 1) {
      for (let x = 0; x < GRID; x += 1) {
        const cell = { x: x, y: y, z: z };
        if (cell[sliceAxis] === slice && cell[runAxis] >= runMin && cell[runAxis] < runMax) {
          indices.push(indexOfCell(x, y, z));
        }
      }
    }
  }

  const bounds = {
    minX: -GRID / 2,
    minY: -GRID / 2,
    minZ: -GRID / 2,
    maxX: GRID / 2,
    maxY: GRID / 2,
    maxZ: GRID / 2
  };
  bounds["min" + runAxis.toUpperCase()] = runMin - GRID / 2;
  bounds["max" + runAxis.toUpperCase()] = runMax - GRID / 2;
  bounds["min" + sliceAxis.toUpperCase()] = slice - GRID / 2;
  bounds["max" + sliceAxis.toUpperCase()] = slice + 1 - GRID / 2;
  return {
    runAxis: runAxis,
    sliceAxis: sliceAxis,
    boundaryAxis: boundaryAxis,
    indices: indices,
    bounds: bounds,
    center: new THREE.Vector3(
      (bounds.minX + bounds.maxX) / 2,
      (bounds.minY + bounds.maxY) / 2,
      (bounds.minZ + bounds.maxZ) / 2
    ),
    complete: endCorner[runAxis] === GRID - startCorner[runAxis],
    startCorner: { ...startCorner },
    endCorner: { ...endCorner }
  };
}

function syncCaptureGeometry() {
  if (!capture) return;
  capture.center.set(
    (capture.bounds.minX + capture.bounds.maxX) / 2,
    (capture.bounds.minY + capture.bounds.maxY) / 2,
    (capture.bounds.minZ + capture.bounds.maxZ) / 2
  );
  const size = new THREE.Vector3(
    capture.bounds.maxX - capture.bounds.minX,
    capture.bounds.maxY - capture.bounds.minY,
    capture.bounds.maxZ - capture.bounds.minZ
  );
  captureSheet.scale.copy(size);
  captureSheet.position.copy(capture.center);
  captureEdges.scale.copy(size.clone().multiplyScalar(1.025));
  captureEdges.position.copy(capture.center);
}

function beginCapture(cut) {
  if (!gameStarted || gameFinished || capture || !cut) return false;
  if (!cut.indices.some(function (index) { return owners[index] === -1; })) {
    showMessage("That sheet is already sealed. Choose another open cross-section.", true);
    return false;
  }
  capture = { ...cut, lastMovedAt: performance.now() / 1000 };
  const color = PLAYER_COLORS[currentPlayerIndex].number;
  captureEdges.material.color.setHex(color);
  captureSheet.material.color.setHex(color);
  captureEdges.visible = true;
  captureSheet.visible = true;
  syncCaptureGeometry();
  if (qixInside(capture.bounds)) {
    takeQixHit();
    return false;
  }
  showMessage("Live Stix sheet. Keep moving across the face, then release at the opposite boundary to seal it.", false);
  return true;
}

function cancelCapture() {
  capture = null;
  if (captureEdges) captureEdges.visible = false;
  if (captureSheet) captureSheet.visible = false;
  updateSelection();
}

function cellIndexAtWorld(position) {
  const x = Math.floor(position.x + GRID / 2);
  const y = Math.floor(position.y + GRID / 2);
  const z = Math.floor(position.z + GRID / 2);
  if (x < 0 || y < 0 || z < 0 || x >= GRID || y >= GRID || z >= GRID) return -1;
  return indexOfCell(x, y, z);
}

function isClaimedAtWorld(position) {
  const index = cellIndexAtWorld(position);
  return index >= 0 && owners[index] !== -1;
}

function openTerritoryComponents() {
  const visited = new Uint8Array(owners.length);
  const components = [];
  const qixCells = new Set(qix.map(function (hazard) { return cellIndexAtWorld(hazard.core.position); }).filter(function (index) { return index >= 0; }));
  for (let seed = 0; seed < owners.length; seed += 1) {
    if (owners[seed] !== -1 || visited[seed]) continue;
    const queue = [seed];
    const cells = [];
    let containsQix = false;
    visited[seed] = 1;
    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head];
      cells.push(index);
      if (qixCells.has(index)) containsQix = true;
      const z = Math.floor(index / (GRID * GRID));
      const remainder = index - z * GRID * GRID;
      const y = Math.floor(remainder / GRID);
      const x = remainder % GRID;
      const neighbors = [];
      if (x > 0) neighbors.push(index - 1);
      if (x + 1 < GRID) neighbors.push(index + 1);
      if (y > 0) neighbors.push(index - GRID);
      if (y + 1 < GRID) neighbors.push(index + GRID);
      if (z > 0) neighbors.push(index - GRID * GRID);
      if (z + 1 < GRID) neighbors.push(index + GRID * GRID);
      neighbors.forEach(function (neighbor) {
        if (owners[neighbor] !== -1 || visited[neighbor]) return;
        visited[neighbor] = 1;
        queue.push(neighbor);
      });
    }
    components.push({ cells: cells, containsQix: containsQix });
  }
  return components;
}

function reflectFromClaimedCells(previousPosition, hazard) {
  if (!isClaimedAtWorld(hazard.core.position)) return;
  const current = hazard.core.position.clone();
  const axes = ["x", "y", "z"].sort(function (a, b) {
    return Math.abs(hazard.velocity[b]) - Math.abs(hazard.velocity[a]);
  });
  for (const axis of axes) {
    const candidate = current.clone();
    candidate[axis] = previousPosition[axis];
    if (isClaimedAtWorld(candidate)) continue;
    hazard.core.position.copy(candidate);
    hazard.velocity[axis] *= -1;
    return;
  }
  hazard.core.position.copy(previousPosition);
  hazard.velocity.negate();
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
      opacity: 0.28,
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
      opacity: 0.84,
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
    baseColor: color,
    zapColor: color,
    zapStarted: false,
    popAt: 0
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
  shockwaves.forEach(function (effect) {
    scene.remove(effect.mesh);
    effect.mesh.geometry.dispose();
    effect.mesh.material.dispose();
  });
  shockwaves = [];
}

function createCubeShockwave(volume, hazard, time) {
  const candidates = [hazard.core.position.clone()];
  hazard.tentacles.forEach(function (tentacle) {
    tentacle.points.forEach(function (point) { candidates.push(point.clone()); });
  });
  let origin = candidates[0];
  let surface = closestPointOnBounds(origin, volume);
  let nearestDistance = origin.distanceToSquared(surface);
  candidates.slice(1).forEach(function (candidate) {
    const candidateSurface = closestPointOnBounds(candidate, volume);
    const distance = candidate.distanceToSquared(candidateSurface);
    if (distance < nearestDistance) {
      origin = candidate;
      surface = candidateSurface;
      nearestDistance = distance;
    }
  });

  const corners = [];
  [volume.minX, volume.maxX].forEach(function (x) {
    [volume.minY, volume.maxY].forEach(function (y) {
      [volume.minZ, volume.maxZ].forEach(function (z) { corners.push(new THREE.Vector3(x, y, z)); });
    });
  });
  const maxRadius = Math.max.apply(null, corners.map(function (corner) { return corner.distanceTo(surface); })) + 0.16;
  const duration = Math.max(0.28, maxRadius / 12);
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({
      color: hazard.color,
      wireframe: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending
    })
  );
  mesh.position.copy(surface);
  mesh.scale.setScalar(0.08);
  mesh.renderOrder = 10;
  scene.add(mesh);
  shockwaves.push({ mesh: mesh, volume: volume, startedAt: time, duration: duration, maxRadius: maxRadius });
  volume.zapStarted = true;
  volume.zapStartedAt = time;
  volume.zapColor = hazard.color;
  volume.popAt = time + duration;
  playShockwaveSound();
}

function disposeShockwave(effect) {
  scene.remove(effect.mesh);
  effect.mesh.geometry.dispose();
  effect.mesh.material.dispose();
}

function popCompletedCube(volume) {
  const volumeIndex = solidVolumes.indexOf(volume);
  if (volumeIndex < 0) return;
  solidVolumes.splice(volumeIndex, 1);
  const player = players[volume.ownerIndex];
  let releasedCells = 0;
  volume.indices.forEach(function (index) {
    if (owners[index] === volume.ownerIndex) {
      owners[index] = -1;
      releasedCells += 1;
    }
  });
  if (player) {
    player.claimedCells = Math.max(0, player.claimedCells - releasedCells);
    player.boxes = Math.max(0, player.boxes - 1);
  }
  solidVolumeGroup.remove(volume.fill, volume.edges);
  [volume.fill, volume.edges].forEach(function (object) {
    object.geometry.dispose();
    object.material.dispose();
  });
  shockwaves = shockwaves.filter(function (effect) {
    if (effect.volume !== volume) return true;
    disposeShockwave(effect);
    return false;
  });
  refreshCellColors();
  updateScoreboard();
  updateSelection();
  if (gameFinished) {
    if (!solidVolumes.some(function (entry) { return entry.zapStarted; })) renderMatchResults();
    return;
  }
  if (gameStarted && !gameFinished && player) {
    showMessage(player.name + "'s glass cube popped. Its territory is open again.", true);
    if (playerCount === 1 && !player.alive) {
      endMatch("The Qubix popped your cube. All three lives are gone.");
    } else if (playerCount > 1) {
      const survivors = players.filter(function (entry) { return entry.alive; });
      if (survivors.length <= 1) {
        endMatch(survivors.length === 1 ? survivors[0].name + " is the last player standing." : "All players have been eliminated.");
      } else if (!player.alive && currentPlayerIndex === player.id) {
        endTurn("hit");
      }
    }
  }
}

function updateCubeEffects(time) {
  const finished = [];
  solidVolumes.forEach(function (volume) {
    if (!volume.zapStarted) return;
    const remaining = Math.max(0, volume.popAt - time);
    const progress = THREE.MathUtils.clamp((time - volume.zapStartedAt) / Math.max(0.001, volume.popAt - volume.zapStartedAt), 0, 1);
    const pulse = 0.58 + Math.sin(time * (18 + progress * 72)) * 0.22;
    volume.fill.material.emissive.setHex(volume.zapColor);
    volume.fill.material.emissiveIntensity = 0.35 + progress * 1.7 + pulse * 0.7;
    volume.fill.material.opacity = 0.28 + pulse * 0.16;
    volume.edges.material.color.setHex(volume.zapColor).lerp(new THREE.Color(0xffffff), pulse * 0.72);
    volume.edges.material.opacity = 0.84 + pulse * 0.16;
    const effect = shockwaves.find(function (entry) { return entry.volume === volume; });
    if (effect) {
      const progress = THREE.MathUtils.clamp((time - effect.startedAt) / effect.duration, 0, 1);
      effect.mesh.scale.setScalar(0.08 + effect.maxRadius * progress);
      effect.mesh.material.opacity = 0.92 * (1 - progress * 0.72);
    }
    if (remaining <= 0) finished.push(volume);
  });
  finished.forEach(popCompletedCube);
  shockwaves = shockwaves.filter(function (effect) {
    if (time < effect.startedAt + effect.duration) return true;
    disposeShockwave(effect);
    return false;
  });
}

function finishCapture() {
  if (!capture || gameFinished) return;
  if (qixInside(capture.bounds)) {
    takeQixHit();
    return;
  }
  const completed = capture;
  const player = currentPlayer();
  const newSheetCells = completed.indices.filter(function (index) { return owners[index] === -1; });
  if (!newSheetCells.length) {
    cancelCapture();
    showMessage("That sheet is already claimed. Choose another open cross-section.", true);
    return;
  }
  newSheetCells.forEach(function (index) { owners[index] = currentPlayerIndex; });
  let enclosedCells = 0;
  openTerritoryComponents().forEach(function (component) {
    if (component.containsQix) return;
    component.cells.forEach(function (index) { owners[index] = currentPlayerIndex; });
    enclosedCells += component.cells.length;
  });
  qix.forEach(function (hazard) {
    hazard.trailPoints = [hazard.core.position.clone()];
    hazard.trail.geometry.dispose();
    hazard.trail.geometry = new THREE.BufferGeometry().setFromPoints(hazard.trailPoints);
  });
  const newlyClaimed = newSheetCells.length + enclosedCells;
  player.claimedCells += newlyClaimed;
  player.cuts += 1;
  const territoryPoints = newlyClaimed / owners.length * 100;
  refreshCellColors();
  cancelCapture();
  updateScoreboard();
  showMessage(player.name + " sealed a Stix sheet and claimed " + territoryPoints.toFixed(1) + "% of the arena.", false);
  if (player.claimedCells / owners.length >= 0.75) {
    endMatch(player.name + " claimed 75% of the arena and cleared the board.");
    return;
  }
  if (playerCount > 1) {
    endTurn("capture");
  } else {
    resetTurnClock();
  }
}

function playerPointTotal(player) {
  return player.cuts + player.claimedCells / owners.length * 100;
}

function takeCommittedHit(volume, hazard, time) {
  if (volume.zapStarted || !gameStarted || gameFinished) return;
  const player = players[volume.ownerIndex];
  if (!player) return;
  const wasAlive = player.alive;
  if (wasAlive) player.lives = Math.max(0, player.lives - 1);
  if (player.lives === 0 && player.alive) {
    player.alive = false;
    if (currentPlayerIndex === player.id && capture) {
      if (pointerDown && pointerDown.mode === "draw") pointerDown.failed = true;
      cancelCapture();
    }
  }
  updateScoreboard();
  const lifeMessage = !wasAlive
    ? player.name + " is already out."
    : player.alive ? "Life lost: " + player.lives + " left." : "Last life lost. " + player.name + " is out.";
  showMessage("A Qix hazard reached " + player.name + "'s claimed territory. " + lifeMessage, true);
  createCubeShockwave(volume, hazard, time);
  bounceHazardFromVolume(hazard, volume);
}

function takeQixHit(collisionType) {
  if ((!capture && collisionType !== "sparx") || gameFinished) return;
  const player = currentPlayer();
  if (pointerDown && pointerDown.mode === "draw") pointerDown.failed = true;
  cancelCapture();
  player.lives = Math.max(0, player.lives - 1);
  if (player.lives === 0) player.alive = false;
  refreshCellColors();
  updateScoreboard();
  const collision = collisionType === "fuse"
    ? "The fuse caught the unfinished Stix sheet"
    : collisionType === "sparx"
      ? "A Sparx caught the perimeter marker"
      : "A Qix touched the live Stix sheet";
  showMessage(collision + ". Draft lost, no territory. Life lost: " + player.lives + " left.", true);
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
  if (reason === "hit") turnMessage = "A hazard ended the turn.";
  if (reason === "capture") turnMessage = "Box sealed.";
  if (reason === "timeout") turnMessage = "Time expired.";
  showMessage(turnMessage + " " + currentPlayer().name + " is up for round " + roundNumber + ".", false);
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
  if (cancelled) showMessage("Unfinished Stix sheet canceled. No life lost.", false);
  endTurn(fromTimer ? "timeout" : "pass");
}

function renderMatchResults() {
  const reason = matchEndReason;
  const highest = Math.max.apply(null, players.map(playerPointTotal));
  const winners = players.filter(function (player) { return playerPointTotal(player) === highest; });
  const winnerNames = winners.map(function (player) { return player.name; });
  resultTitle.textContent = winnerNames.length === 1 ? winnerNames[0] + " wins!" : "It's a tie!";
  resultDescription.textContent = reason + " Score combines claimed territory with one point per sealed Stix sheet. The highest score wins, even if that player was eliminated earlier.";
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
    score.textContent = playerPointTotal(player).toFixed(1) + " points · " + territoryPercent.toFixed(1) + "% · " + player.cuts + " sheets";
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
  if (!solidVolumes.some(function (volume) { return volume.zapStarted; })) renderMatchResults();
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
    score.textContent = playerPointTotal(player).toFixed(1) + " points · " + player.cuts + " sheets";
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
    roundLabel.textContent = "SOLO RUN";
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
  gridCornerCoords.forEach(function (corner) {
    if (validStartsOnly && !isValidStartCorner(corner)) return;
    const projected = worldCorner(corner).project(camera);
    if (projected.z < -1 || projected.z > 1) return;
    const x = rect.left + (projected.x + 1) * rect.width / 2;
    const y = rect.top + (1 - projected.y) * rect.height / 2;
    const dx = x - clientX;
    const dy = y - clientY;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = corner;
    }
  });
  return nearest && nearestDistance <= maxDistance * maxDistance
    ? { x: nearest.x, y: nearest.y, z: nearest.z }
    : null;
}

function isArenaBoundaryCorner(corner) {
  return corner.x === 0 || corner.x === GRID ||
    corner.y === 0 || corner.y === GRID ||
    corner.z === 0 || corner.z === GRID;
}

function isValidStartCorner(corner) {
  if (!isArenaBoundaryCorner(corner)) return false;
  for (const axis of ["x", "y", "z"]) {
    if (corner[axis] !== 0 && corner[axis] !== GRID) continue;
    const endpoint = { ...corner, [axis]: GRID - corner[axis] };
    const cut = cutFromCorners(corner, endpoint);
    if (cut && cut.indices.some(function (index) { return owners[index] === -1; })) return true;
  }
  return false;
}

function updateDrawPreview(endCorner) {
  const cut = cutFromCorners(pointerDown.startCorner, endCorner);
  if (!cut) {
    pointerDown.invalidEnd = true;
    if (capture) showMessage("Drag a straight sheet from one arena edge all the way to its opposite edge.", true);
    return false;
  }
  pointerDown.invalidEnd = false;
  if (!capture) return beginCapture(cut);
  Object.assign(capture, cut, { lastMovedAt: performance.now() / 1000 });
  captureEdges.material.color.setHex(PLAYER_COLORS[currentPlayerIndex].number);
  captureSheet.material.color.setHex(PLAYER_COLORS[currentPlayerIndex].number);
  syncCaptureGeometry();
  if (qixInside(capture.bounds)) {
    takeQixHit();
    return false;
  }
  showMessage(capture.complete
    ? "The Stix sheet reached safe ground. Release to seal it."
    : "The Stix sheet is growing through the open volume. Keep drawing to the far edge.", false);
  return true;
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  if (!gameStarted || gameFinished || capture) return;
  pointerMoved = false;
  const nearbyGridCorner = findGridCornerAt(event.clientX, event.clientY, 25, false);
  const startCorner = findGridCornerAt(event.clientX, event.clientY, 25, true);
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
    showMessage("Hold and drag from an open edge to its opposite edge to draw a Stix sheet.", false);
    return;
  }
  if (nearbyGridCorner) {
    showMessage("Start at a highlighted arena edge corner, then draw straight across to the opposite edge.", true);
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
  if (Math.abs(dx) + Math.abs(dy) > 4) pointerMoved = true;
  if (pointerDown.mode === "draw") {
    if (!pointerMoved || pointerDown.failed) return;
    const endCorner = findGridCornerAt(event.clientX, event.clientY, 64);
    if (!endCorner) return;
    updateDrawPreview(endCorner);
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
    if (capture && !drawState.failed && !drawState.invalidEnd && capture.complete) finishCapture();
    else if (capture && !drawState.failed) {
      takeQixHit("fuse");
    } else if (!drawState.failed && !capture) {
      showMessage("Choose a highlighted starting corner, then draw a full straight cut across the arena.", true);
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
    showMessage("Stix sheet canceled. No territory or life lost.", false);
  }
}

function renderNameInputs() {
  const count = gameMode === "solo" ? 1 : Number(playerCountSelect.value);
  playerCountRow.hidden = gameMode !== "multiplayer";
  roundSetting.hidden = gameMode !== "multiplayer";
  rosterLabel.textContent = gameMode === "solo" ? "Your callsign" : count + " human players · choose names";
  setupRules.textContent = gameMode === "solo"
    ? "Solo Qix run · 3 lives · seal Stix sheets · claim 75% to clear the arena"
    : "Local hot-seat · no bots · 3 lives each · 30 seconds per turn · highest territory score wins";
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
  pointerDown = null;
  hoveredCorner = null;
  owners = new Int8Array(GRID * GRID * GRID).fill(-1);
  clearCompletedVolumes();
  solidVolumes = [];
  nextVolumeId = 1;
  qix.forEach(function (hazard) { hazard.touchingVolumeIds.clear(); });
  const inputs = Array.from(nameFields.querySelectorAll("input"));
  players = inputs.map(function (input, index) {
    return {
      id: index,
      name: input.value.trim() || "Player " + (index + 1),
      claimedCells: 0,
      cuts: 0,
      lives: 3,
      alive: true
    };
  });
  capture = null;
  gameFinished = false;
  matchEndReason = "";
  gameStarted = true;
  startQixAudio();
  turnRemaining = TURN_SECONDS;
  welcomeOverlay.hidden = true;
  resultOverlay.hidden = true;
  refreshCellColors();
  updateSelection();
  updateScoreboard();
  updateRoundLabel();
  updateClockLabel();
  showMessage("Start at a highlighted boundary corner, draw a live sheet across the open 3D field, and seal it at the far edge.", false);
}

function animate(timestamp) {
  const time = timestamp / 1000;
  const delta = lastFrame ? Math.min(0.05, (timestamp - lastFrame) / 1000) : 0;
  lastFrame = timestamp;
  updateQix(delta, time);
  updateSparx(time);
  updateCubeEffects(time);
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
      if (pointerDown && pointerDown.mode === "draw" && time - capture.lastMovedAt >= 2.5) {
        takeQixHit("fuse");
      } else if (qixInside(capture.bounds)) {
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
