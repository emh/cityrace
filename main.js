const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const cityLabel = document.getElementById('cityLabel');
const phaseStat = document.getElementById('phaseStat');
const speedStat = document.getElementById('speedStat');
const speedMeter = document.getElementById('speedMeter');
const gearStat = document.getElementById('gearStat');
const distanceStat = document.getElementById('distanceStat');
const timeStat = document.getElementById('timeStat');
const roadStat = document.getElementById('roadStat');
const statusEl = document.getElementById('status');
const compassArrow = document.getElementById('compassArrow');
const compassDistance = document.getElementById('compassDistance');
const toastEl = document.getElementById('toast');
const resetBtn = document.getElementById('resetBtn');
const finishOverlay = document.getElementById('finishOverlay');
const finishTitle = document.getElementById('finishTitle');
const finishTime = document.getElementById('finishTime');
const finishCrashes = document.getElementById('finishCrashes');
const finishDistance = document.getElementById('finishDistance');
const finishNextBtn = document.getElementById('finishNextBtn');
const maxSpeedInput = document.getElementById('maxSpeedInput');
const maxSpeedValue = document.getElementById('maxSpeedValue');
const bufferInput = document.getElementById('bufferInput');
const bufferValue = document.getElementById('bufferValue');
const gasBtn = document.getElementById('gasBtn');
const brakeBtn = document.getElementById('brakeBtn');
const driveBtn = document.getElementById('driveBtn');
const reverseBtn = document.getElementById('reverseBtn');
const leftBtn = document.getElementById('leftBtn');
const rightBtn = document.getElementById('rightBtn');

const MANIFEST_URL = 'cities.json';
const DATA_DIR = 'data';

const CAMERA_OVERVIEW_ZOOM = 0.25;
const CAMERA_PLAY_ZOOM = 5.0;
const INTRO_OVERVIEW_DURATION = 1.2;
const INTRO_ZOOM_DURATION = 1.8;

const ACCELERATION = 42;
const REVERSE_ACCELERATION = 30;
const BRAKE_FORCE = 360;
const IDLE_DRAG = 0.998;
const BRAKE_DRAG = 0.92;
const LOW_SPEED_STEER_ANGLE = 1.02;
const HIGH_SPEED_STEER_ANGLE = 0.5;
const STEER_RESPONSE = 4.8;
const STEER_CENTERING = 7.6;
const PLAYER_WHEELBASE = 16;
const NORMAL_GRIP = 12;
const DRIFT_GRIP = 3;
const DRIFT_DOUBLE_TAP_WINDOW = 0.28;
const DRIFT_MIN_SPEED = 38;
const DRIFT_DURATION = 0.72;
const DRIFT_STEER_BOOST = 1.18;
const DRIFT_YAW_BOOST = 1.2;
const DRIFT_SLIP_ANGLE = 0.42;
const DRIFT_ASSIST_STEER = 0.42;
const CRASH_DURATION = 0.55;
const ROUND_TARGET_DISTANCE = 5000;
const ROUND_TARGET_RADIUS = ROUND_TARGET_DISTANCE * 0.5;
const ROUND_ANGLE_SAMPLES = 32;

const PLAYER_DRAW_SIZE = 15;
const PLAYER_SPRITE_LENGTH = 38;
const PLAYER_SPRITE_FALLBACK_WIDTH = 22;
const PLAYER_SPRITE_ROTATION_OFFSET = Math.PI * 0.5;
const PLAYER_COLLISION_BONUS = 2.5;
const WALL_CRASH_TOLERANCE = 2;
const FINISH_THRESHOLD = 9;
const SEGMENT_GRID_SIZE = 120;

const ROAD_WIDTH_MIN_ZOOM = 0.25;
const ROAD_WIDTH_MAX_ZOOM = 5.0;
const ROAD_SHELL_MIN = 8;
const ROAD_SHELL_MAX = 50;
const ROAD_FILL_MIN = 4;
const ROAD_FILL_MAX = 40;
const CENTERLINE_MIN_ZOOM = 2;
const CENTERLINE_VIEW_PADDING_PX = 48;
const CONFETTI_COLORS = ['#ffd95d', '#ff7b72', '#7bc6ff', '#7af6a1', '#fff2bf'];
const CONFETTI_COUNT = 90;
const CONFETTI_DURATION = 4;
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'z', 'Z', 'x', 'X']);

let W = 0;
let H = 0;
let DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
let toastTimer = 0;
let loadToken = 0;
let lastT = performance.now() / 1000;
let currentCityIndex = -1;

const manifest = {
  defaultRadiusM: 0,
  cities: []
};

const world = {
  city: null,
  nodes: new Map(),
  adj: new Map(),
  orderedRoadPolylines: [],
  roadSegments: [],
  roadGrid: new Map(),
  bbox: null,
  start: null,
  finish: null,
  overview: null,
  ready: false
};

const player = {
  x: 0,
  y: 0,
  angle: 0,
  velocityAngle: 0,
  steerAngle: 0,
  speed: 0,
  driftTimer: 0,
  driftDirection: 0,
  crashed: false,
  visible: false,
  inShoulder: false
};

const cam = {
  x: 0,
  y: 0,
  zoom: CAMERA_OVERVIEW_ZOOM
};

const game = {
  mode: 'loading',
  modeStartedAt: 0,
  startedAt: 0,
  finishedAt: 0,
  elapsed: 0,
  wallCooldown: 0,
  crashTimer: 0,
  crashRespawn: null,
  driveGear: 1,
  maxSpeed: Number(maxSpeedInput.value) || 110,
  wallBufferFactor: Number(bufferInput.value) || 1,
  crashCount: 0,
  distanceTravelled: 0,
  confetti: []
};

const input = {
  left: 0,
  right: 0,
  accel: 0,
  brake: 0,
  leftTapAt: -Infinity,
  rightTapAt: -Infinity
};

const carImage = new Image();
let carImageReady = false;
let carSpriteSource = null;
let carSpriteDrawWidth = PLAYER_SPRITE_FALLBACK_WIDTH;

carImage.decoding = 'async';
carImage.addEventListener('load', () => {
  carSpriteSource = getOpaqueImageBounds(carImage);
  if (carSpriteSource) {
    carSpriteDrawWidth = PLAYER_SPRITE_LENGTH * (carSpriteSource.width / carSpriteSource.height);
  }
  carImageReady = true;
});
carImage.addEventListener('error', () => {
  console.warn('Could not load car sprite at ./car.png');
});
carImage.src = new URL('./car.png', import.meta.url).href;

function getOpaqueImageBounds(image) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return null;

  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });
  if (!scratchCtx) return null;

  scratchCtx.drawImage(image, 0, 0);
  const { data } = scratchCtx.getImageData(0, 0, width, height);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha < 16) continue;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      x: 0,
      y: 0,
      width,
      height
    };
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1
  };
}

function randInt(n) {
  return Math.floor(Math.random() * n);
}

function choose(arr) {
  return arr[randInt(arr.length)];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function moveToward(value, target, maxDelta) {
  if (Math.abs(target - value) <= maxDelta) {
    return target;
  }
  return value + Math.sign(target - value) * maxDelta;
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function angleDelta(from, to) {
  return normalizeAngle(to - from);
}

function moveAngleToward(value, target, maxDelta) {
  const delta = angleDelta(value, target);
  if (Math.abs(delta) <= maxDelta) {
    return normalizeAngle(target);
  }
  return normalizeAngle(value + Math.sign(delta) * maxDelta);
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function formatTime(seconds) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDistance(meters) {
  if (!isFinite(meters)) return '0m';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)}km`;
  }
  return `${Math.round(meters)}m`;
}

function formatGear() {
  return game.driveGear >= 0 ? 'D' : 'R';
}

function updateControlUi() {
  driveBtn.classList.toggle('is-selected', game.driveGear >= 0);
  reverseBtn.classList.toggle('is-selected', game.driveGear < 0);
  gasBtn.classList.toggle('is-active', Boolean(input.accel));
  brakeBtn.classList.toggle('is-active', Boolean(input.brake));
  leftBtn.classList.toggle('is-active', Boolean(input.left));
  rightBtn.classList.toggle('is-active', Boolean(input.right));
}

function updateSpeedometer(speed) {
  const ratio = clamp(speed / Math.max(game.maxSpeed, 1), 0, 1);
  const angle = lerp(-88, 88, ratio);
  speedMeter.style.setProperty('--needle-rot', `${angle}deg`);
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function setStatus(message, kind = 'muted') {
  statusEl.textContent = message;
  statusEl.style.color = kind === 'bad'
    ? 'var(--bad)'
    : kind === 'good'
      ? 'var(--good)'
      : 'var(--muted)';
}

function hideFinishOverlay() {
  finishOverlay.classList.remove('is-visible');
  finishOverlay.setAttribute('aria-hidden', 'true');
}

function showFinishOverlay() {
  finishTitle.textContent = `${world.city.name} Complete`;
  finishTime.textContent = formatTime(game.elapsed);
  finishCrashes.textContent = String(game.crashCount);
  finishDistance.textContent = formatDistance(game.distanceTravelled);
  finishOverlay.classList.add('is-visible');
  finishOverlay.setAttribute('aria-hidden', 'false');
}

function resetRoundSummary() {
  game.crashCount = 0;
  game.distanceTravelled = 0;
  game.confetti = [];
  hideFinishOverlay();
}

function syncHudControls() {
  maxSpeedInput.value = String(game.maxSpeed);
  maxSpeedValue.textContent = String(Math.round(game.maxSpeed));
  bufferInput.value = String(game.wallBufferFactor);
  bufferValue.textContent = `${game.wallBufferFactor.toFixed(2)}x`;
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastTimer = 2.0;
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  W = Math.max(1, Math.round(rect.width));
  H = Math.max(1, Math.round(rect.height));
  DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function mercatorProject(lat, lon, lat0) {
  const earthRadius = 6378137;
  const x = earthRadius * lon * Math.PI / 180 * Math.cos(lat0 * Math.PI / 180);
  const y = earthRadius * lat * Math.PI / 180;
  return { x, y };
}

function buildBBox(nodes) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes.values()) {
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x > maxX) maxX = node.x;
    if (node.y > maxY) maxY = node.y;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    w: maxX - minX,
    h: maxY - minY
  };
}

function toScreen(wx, wy) {
  return {
    x: W * 0.5 + (wx - cam.x) * cam.zoom,
    y: H * 0.5 + (wy - cam.y) * cam.zoom
  };
}

function getCameraWorldBounds(paddingPx = 0) {
  const paddingWorld = paddingPx / Math.max(cam.zoom, 0.001);
  const halfWidth = W * 0.5 / Math.max(cam.zoom, 0.001);
  const halfHeight = H * 0.5 / Math.max(cam.zoom, 0.001);
  return {
    minX: cam.x - halfWidth - paddingWorld,
    minY: cam.y - halfHeight - paddingWorld,
    maxX: cam.x + halfWidth + paddingWorld,
    maxY: cam.y + halfHeight + paddingWorld
  };
}

function getVisibleRoadSegments(paddingPx = 0) {
  if (!world.roadSegments.length) return [];

  const bounds = getCameraWorldBounds(paddingPx);
  const minGX = Math.floor(bounds.minX / SEGMENT_GRID_SIZE);
  const maxGX = Math.floor(bounds.maxX / SEGMENT_GRID_SIZE);
  const minGY = Math.floor(bounds.minY / SEGMENT_GRID_SIZE);
  const maxGY = Math.floor(bounds.maxY / SEGMENT_GRID_SIZE);
  const seen = new Set();
  const visible = [];

  for (let gx = minGX; gx <= maxGX; gx++) {
    for (let gy = minGY; gy <= maxGY; gy++) {
      const bucket = world.roadGrid.get(cellKey(gx, gy));
      if (!bucket) continue;

      for (const segmentIndex of bucket) {
        if (seen.has(segmentIndex)) continue;
        seen.add(segmentIndex);

        const segment = world.roadSegments[segmentIndex];
        if (
          segment.maxX < bounds.minX ||
          segment.minX > bounds.maxX ||
          segment.maxY < bounds.minY ||
          segment.minY > bounds.maxY
        ) {
          continue;
        }

        visible.push(segment);
      }
    }
  }

  return visible;
}

function linePointDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const denom = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / denom;
  t = clamp(t, 0, 1);
  const x = ax + dx * t;
  const y = ay + dy * t;
  return { d: Math.hypot(px - x, py - y), x, y, t };
}

function normalizeManifestCity(rawCity, defaultRadiusM, index) {
  if (!rawCity || typeof rawCity !== 'object') {
    throw new Error(`cities[${index}] must be an object`);
  }

  const name = String(rawCity.name || '').trim();
  const country = String(rawCity.country || '').trim();
  const lat = Number(rawCity.lat);
  const lon = Number(rawCity.lon);
  const radiusM = rawCity.radiusM == null ? defaultRadiusM : Number(rawCity.radiusM);
  const slug = rawCity.slug ? slugify(rawCity.slug) : slugify(name);

  if (!name) throw new Error(`cities[${index}] is missing name`);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`cities[${index}] (${name}) must include numeric lat and lon`);
  }
  if (!Number.isFinite(radiusM) || radiusM <= 0) {
    throw new Error(`cities[${index}] (${name}) must include a positive radiusM`);
  }
  if (!slug) throw new Error(`cities[${index}] (${name}) produced an empty slug`);

  return { name, country, lat, lon, radiusM, slug };
}

async function loadManifest() {
  const res = await fetch(MANIFEST_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading ${MANIFEST_URL}`);
  }

  const parsed = await res.json();
  const defaultRadiusM = Number(parsed.defaultRadiusM);
  if (!Number.isFinite(defaultRadiusM) || defaultRadiusM <= 0) {
    throw new Error('cities.json is missing a valid defaultRadiusM');
  }

  if (!Array.isArray(parsed.cities) || parsed.cities.length === 0) {
    throw new Error('cities.json does not contain any cities');
  }

  manifest.defaultRadiusM = defaultRadiusM;
  manifest.cities = parsed.cities.map((city, index) => normalizeManifestCity(city, defaultRadiusM, index));
}

function parseOverpass(city, data) {
  const rawNodes = new Map();
  const ways = [];

  for (const element of data.elements || []) {
    if (element.type === 'node') {
      const projected = mercatorProject(element.lat, element.lon, city.lat);
      rawNodes.set(element.id, {
        id: element.id,
        lat: element.lat,
        lon: element.lon,
        x: projected.x,
        y: -projected.y
      });
    } else if (element.type === 'way' && Array.isArray(element.nodes) && element.nodes.length >= 2) {
      ways.push({ id: element.id, nodes: element.nodes });
    }
  }

  const nodes = new Map();
  const adj = new Map();
  const orderedRoadPolylines = [];

  function addEdge(a, b, len) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ to: b, len });
    adj.get(b).push({ to: a, len });
  }

  for (const way of ways) {
    const polyline = [];

    for (let i = 0; i < way.nodes.length; i++) {
      const nodeId = way.nodes[i];
      const node = rawNodes.get(nodeId);
      if (!node) continue;
      nodes.set(nodeId, node);
      polyline.push(node);

      if (i > 0) {
        const previous = rawNodes.get(way.nodes[i - 1]);
        if (!previous) continue;
        const len = dist(previous, node);
        if (len > 2) addEdge(previous.id, node.id, len);
      }
    }

    if (polyline.length >= 2) {
      orderedRoadPolylines.push(polyline);
    }
  }

  return { nodes, adj, orderedRoadPolylines };
}

function largestConnectedComponent(nodes, adj) {
  const seen = new Set();
  let best = [];

  for (const id of nodes.keys()) {
    if (seen.has(id) || !adj.has(id) || adj.get(id).length === 0) continue;

    const component = [];
    const queue = [id];
    seen.add(id);

    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      component.push(current);

      for (const edge of adj.get(current) || []) {
        if (!seen.has(edge.to)) {
          seen.add(edge.to);
          queue.push(edge.to);
        }
      }
    }

    if (component.length > best.length) {
      best = component;
    }
  }

  return new Set(best);
}

function filterToComponent(parsed, component) {
  const nodes = new Map();
  const adj = new Map();
  const orderedRoadPolylines = [];

  for (const id of component) {
    nodes.set(id, parsed.nodes.get(id));
  }

  for (const id of component) {
    const edges = (parsed.adj.get(id) || []).filter((edge) => component.has(edge.to));
    if (edges.length) {
      adj.set(id, edges);
    }
  }

  for (const polyline of parsed.orderedRoadPolylines) {
    const filtered = polyline.filter((node) => component.has(node.id));
    if (filtered.length >= 2) {
      orderedRoadPolylines.push(filtered);
    }
  }

  return { nodes, adj, orderedRoadPolylines };
}

function cellKey(gx, gy) {
  return `${gx},${gy}`;
}

function buildRoadIndex(polylines) {
  const roadSegments = [];
  const roadGrid = new Map();

  for (const polyline of polylines) {
    for (let i = 1; i < polyline.length; i++) {
      const a = polyline[i - 1];
      const b = polyline[i];
      const len = dist(a, b);
      if (len <= 2) continue;

      const segment = {
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        minX: Math.min(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxX: Math.max(a.x, b.x),
        maxY: Math.max(a.y, b.y)
      };

      const index = roadSegments.push(segment) - 1;
      const minGX = Math.floor(segment.minX / SEGMENT_GRID_SIZE);
      const maxGX = Math.floor(segment.maxX / SEGMENT_GRID_SIZE);
      const minGY = Math.floor(segment.minY / SEGMENT_GRID_SIZE);
      const maxGY = Math.floor(segment.maxY / SEGMENT_GRID_SIZE);

      for (let gx = minGX; gx <= maxGX; gx++) {
        for (let gy = minGY; gy <= maxGY; gy++) {
          const key = cellKey(gx, gy);
          if (!roadGrid.has(key)) roadGrid.set(key, []);
          roadGrid.get(key).push(index);
        }
      }
    }
  }

  return { roadSegments, roadGrid };
}

function nearestRoadPoint(px, py) {
  if (!world.roadSegments.length) {
    return { d: Infinity, x: px, y: py };
  }

  const gx = Math.floor(px / SEGMENT_GRID_SIZE);
  const gy = Math.floor(py / SEGMENT_GRID_SIZE);
  const visited = new Set();
  let best = { d: Infinity, x: px, y: py };

  for (let ring = 0; ring <= 5; ring++) {
    for (let ix = gx - ring; ix <= gx + ring; ix++) {
      for (let iy = gy - ring; iy <= gy + ring; iy++) {
        if (ring > 0 && ix !== gx - ring && ix !== gx + ring && iy !== gy - ring && iy !== gy + ring) {
          continue;
        }

        const bucket = world.roadGrid.get(cellKey(ix, iy));
        if (!bucket) continue;

        for (const segmentIndex of bucket) {
          if (visited.has(segmentIndex)) continue;
          visited.add(segmentIndex);
          const segment = world.roadSegments[segmentIndex];
          const point = linePointDistance(px, py, segment.ax, segment.ay, segment.bx, segment.by);
          if (point.d < best.d) {
            best = point;
          }
        }
      }
    }

    const searchRadius = (ring + 1) * SEGMENT_GRID_SIZE;
    if (best.d <= searchRadius * 0.5) {
      return best;
    }
  }

  if (best.d < Infinity) {
    return best;
  }

  for (const segment of world.roadSegments) {
    const point = linePointDistance(px, py, segment.ax, segment.ay, segment.bx, segment.by);
    if (point.d < best.d) {
      best = point;
    }
  }

  return best;
}

function sampleRoadWidthsAtZoom(zoom) {
  const t = clamp((zoom - ROAD_WIDTH_MIN_ZOOM) / (ROAD_WIDTH_MAX_ZOOM - ROAD_WIDTH_MIN_ZOOM), 0, 1);
  return {
    shell: lerp(ROAD_SHELL_MIN, ROAD_SHELL_MAX, t),
    fill: lerp(ROAD_FILL_MIN, ROAD_FILL_MAX, t)
  };
}

function getRenderRoadWidths() {
  return sampleRoadWidthsAtZoom(cam.zoom);
}

function getCollisionHalfWidth() {
  const widths = sampleRoadWidthsAtZoom(CAMERA_PLAY_ZOOM);
  return widths.fill * 0.5 / CAMERA_PLAY_ZOOM + PLAYER_COLLISION_BONUS;
}

function getBufferWidth() {
  const widths = sampleRoadWidthsAtZoom(CAMERA_PLAY_ZOOM);
  return (widths.fill / CAMERA_PLAY_ZOOM) * game.wallBufferFactor;
}

function getMaxReverseSpeed() {
  return Math.max(30, game.maxSpeed * 0.55);
}

function getRoundCenter() {
  if (world.city && Number.isFinite(world.city.lat) && Number.isFinite(world.city.lon)) {
    const projected = mercatorProject(world.city.lat, world.city.lon, world.city.lat);
    return {
      x: projected.x,
      y: -projected.y
    };
  }

  return {
    x: world.bbox ? world.bbox.minX + world.bbox.w * 0.5 : 0,
    y: world.bbox ? world.bbox.minY + world.bbox.h * 0.5 : 0
  };
}

function nearestNodeToPoint(pool, tx, ty, excludeId = null) {
  let best = null;
  let bestDistance = Infinity;

  for (const node of pool) {
    if (excludeId != null && node.id === excludeId) continue;
    const d = Math.hypot(node.x - tx, node.y - ty);
    if (d < bestDistance) {
      bestDistance = d;
      best = node;
    }
  }

  return best;
}

function chooseRoundAnchors() {
  const allNodes = Array.from(world.nodes.values());
  const candidates = allNodes.filter((node) => (world.adj.get(node.id) || []).length >= 2);
  const pool = candidates.length >= 2 ? candidates : allNodes;

  if (pool.length < 2) {
    throw new Error('Not enough candidate nodes to place start and finish');
  }

  const center = getRoundCenter();
  let bestStart = null;
  let bestFinish = null;
  let bestScore = Infinity;

  for (let i = 0; i < ROUND_ANGLE_SAMPLES; i++) {
    const angle = (i / ROUND_ANGLE_SAMPLES) * Math.PI * 2;
    const forwardTargetX = center.x + Math.cos(angle) * ROUND_TARGET_RADIUS;
    const forwardTargetY = center.y + Math.sin(angle) * ROUND_TARGET_RADIUS;
    const reverseTargetX = center.x - Math.cos(angle) * ROUND_TARGET_RADIUS;
    const reverseTargetY = center.y - Math.sin(angle) * ROUND_TARGET_RADIUS;

    const start = nearestNodeToPoint(pool, forwardTargetX, forwardTargetY);
    const finish = nearestNodeToPoint(pool, reverseTargetX, reverseTargetY, start?.id);
    if (!start || !finish) continue;

    const midpointX = (start.x + finish.x) * 0.5;
    const midpointY = (start.y + finish.y) * 0.5;
    const pairDistance = dist(start, finish);
    const startRadius = Math.hypot(start.x - center.x, start.y - center.y);
    const finishRadius = Math.hypot(finish.x - center.x, finish.y - center.y);
    const midpointOffset = Math.hypot(midpointX - center.x, midpointY - center.y);
    const radiusError = Math.abs(startRadius - ROUND_TARGET_RADIUS) + Math.abs(finishRadius - ROUND_TARGET_RADIUS);
    const distanceError = Math.abs(pairDistance - ROUND_TARGET_DISTANCE);
    const score = midpointOffset * 2 + radiusError * 0.7 + distanceError;

    if (score < bestScore) {
      bestScore = score;
      bestStart = start;
      bestFinish = finish;
    }
  }

  if (!bestStart || !bestFinish) {
    bestStart = nearestNodeToPoint(pool, center.x + ROUND_TARGET_RADIUS, center.y);
    bestFinish = nearestNodeToPoint(pool, center.x - ROUND_TARGET_RADIUS, center.y, bestStart?.id);
  }

  if (!bestStart || !bestFinish) {
    throw new Error('Could not place start and finish near the map center');
  }

  if (Math.random() < 0.5) {
    [bestStart, bestFinish] = [bestFinish, bestStart];
  }

  world.start = bestStart;
  world.finish = bestFinish;
  world.overview = {
    x: center.x,
    y: center.y
  };
}

function headingFromStart() {
  const edges = world.adj.get(world.start.id) || [];
  const finishAngle = Math.atan2(world.finish.y - world.start.y, world.finish.x - world.start.x);

  if (!edges.length) {
    return finishAngle;
  }

  let bestHeading = finishAngle;
  let bestScore = -Infinity;

  for (const edge of edges) {
    const target = world.nodes.get(edge.to);
    if (!target) continue;

    const heading = Math.atan2(target.y - world.start.y, target.x - world.start.x);
    const alignment = Math.cos(angleDelta(finishAngle, heading));
    const score = alignment + edge.len * 0.0001;

    if (score > bestScore) {
      bestScore = score;
      bestHeading = heading;
    }
  }

  return bestHeading;
}

function placePlayerAtStart() {
  player.x = world.start.x;
  player.y = world.start.y;
  player.angle = headingFromStart();
  player.velocityAngle = player.angle;
  player.steerAngle = 0;
  player.speed = 0;
  player.driftTimer = 0;
  player.driftDirection = 0;
  player.crashed = false;
  player.inShoulder = false;
  game.crashTimer = 0;
  game.crashRespawn = null;
  game.driveGear = 1;
}

function tryStartDrift(direction) {
  if (game.mode !== 'playing' || !player.visible) return;
  if (player.crashed) return;
  if (player.speed < DRIFT_MIN_SPEED) return;

  player.driftTimer = DRIFT_DURATION;
  player.driftDirection = direction;
  player.velocityAngle = normalizeAngle(player.angle - direction * DRIFT_SLIP_ANGLE * 0.35);
}

function startIntroSequence() {
  placePlayerAtStart();
  player.visible = false;
  game.mode = 'overview';
  game.modeStartedAt = performance.now() / 1000;
  game.startedAt = 0;
  game.finishedAt = 0;
  game.elapsed = 0;
  game.wallCooldown = 0;
  resetRoundSummary();
  cam.x = world.overview.x;
  cam.y = world.overview.y;
  cam.zoom = CAMERA_OVERVIEW_ZOOM;
  setStatus('Memorize the map, then follow the compass to the finish.');
}

function restartCurrentRound() {
  if (!world.ready || !world.start || !world.finish) return;
  placePlayerAtStart();
  player.visible = true;
  game.mode = 'playing';
  game.modeStartedAt = performance.now() / 1000;
  game.startedAt = game.modeStartedAt;
  game.finishedAt = 0;
  game.elapsed = 0;
  game.wallCooldown = 0;
  resetRoundSummary();
  cam.x = player.x;
  cam.y = player.y;
  cam.zoom = CAMERA_PLAY_ZOOM;
  setStatus('Race restarted. Use the compass and stay on the road.');
  showToast('Restarted');
}

function buildRandomCityOrder() {
  const indices = manifest.cities.map((_, index) => index);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  if (currentCityIndex >= 0 && indices.length > 1) {
    const currentPos = indices.indexOf(currentCityIndex);
    if (currentPos >= 0) {
      indices.splice(currentPos, 1);
      indices.push(currentCityIndex);
    }
  }

  return indices;
}

async function hydrateWorldFromAsset(city, data) {
  const sourceCity = data.cityrace ? {
    name: data.cityrace.name || city.name,
    country: data.cityrace.country || city.country,
    lat: Number(data.cityrace.lat),
    lon: Number(data.cityrace.lon),
    radiusM: Number(data.cityrace.radiusM)
  } : city;

  const parsed = parseOverpass(sourceCity, data);
  const component = largestConnectedComponent(parsed.nodes, parsed.adj);
  if (component.size < 20) {
    throw new Error('Street network too small');
  }

  const filtered = filterToComponent(parsed, component);
  const roadIndex = buildRoadIndex(filtered.orderedRoadPolylines);

  world.city = {
    ...city,
    ...sourceCity,
    radiusM: Number.isFinite(sourceCity.radiusM) ? sourceCity.radiusM : city.radiusM
  };
  world.nodes = filtered.nodes;
  world.adj = filtered.adj;
  world.orderedRoadPolylines = filtered.orderedRoadPolylines;
  world.roadSegments = roadIndex.roadSegments;
  world.roadGrid = roadIndex.roadGrid;
  world.bbox = buildBBox(filtered.nodes);
  world.ready = true;

  chooseRoundAnchors();
  placePlayerAtStart();
  roadStat.textContent = String(world.orderedRoadPolylines.length);
  cityLabel.textContent = `${world.city.name}, ${world.city.country}`;
  startIntroSequence();
}

async function tryLoadCity(index, token) {
  const city = manifest.cities[index];
  if (!city) {
    throw new Error(`Unknown city index ${index}`);
  }

  cityLabel.textContent = `${city.name}, ${city.country}`;
  phaseStat.textContent = 'Loading';
  roadStat.textContent = '0';
  setStatus(`Loading downloaded data for ${city.name}…`);

  const res = await fetch(`${DATA_DIR}/${city.slug}.overpass.json`, { cache: 'no-store' });
  if (token !== loadToken) return false;
  if (!res.ok) {
    throw new Error(`Missing ${DATA_DIR}/${city.slug}.overpass.json`);
  }

  const data = await res.json();
  if (token !== loadToken) return false;

  await hydrateWorldFromAsset(city, data);
  currentCityIndex = index;
  return true;
}

async function loadRandomCity() {
  const token = ++loadToken;
  world.ready = false;
  player.visible = false;
  game.mode = 'loading';
  resetRoundSummary();
  setStatus('Looking for a downloaded city file…');

  const order = buildRandomCityOrder();
  let lastError = null;

  for (const index of order) {
    try {
      const loaded = await tryLoadCity(index, token);
      if (!loaded) return;
      return;
    } catch (error) {
      lastError = error;
      console.error(error);
    }
  }

  if (token !== loadToken) return;

  const fileHint = location.protocol === 'file:' ? ' Serve the folder over HTTP instead of file://.' : '';
  setStatus(`Could not load any downloaded city data.${fileHint}`, 'bad');
  cityLabel.textContent = 'No city data';
  phaseStat.textContent = 'Error';
  throw lastError || new Error('No downloaded city data available');
}

function updateCompass() {
  const origin = world.start
    ? ((player.visible || player.crashed) ? player : world.start)
    : null;

  if (!origin || !world.finish) {
    compassArrow.style.transform = 'translate(-50%, -50%) rotate(0rad)';
    compassDistance.textContent = '0m';
    return;
  }

  const angle = Math.atan2(world.finish.y - origin.y, world.finish.x - origin.x) + Math.PI * 0.5;
  compassArrow.style.transform = `translate(-50%, -50%) rotate(${angle}rad)`;
  compassDistance.textContent = formatDistance(dist(origin, world.finish));
}

function updateHud(now) {
  if (!world.ready) {
    speedStat.textContent = '0';
    gearStat.textContent = formatGear();
    distanceStat.textContent = '0m';
    timeStat.textContent = formatTime(0);
    updateSpeedometer(0);
    updateControlUi();
    updateCompass();
    return;
  }

  const finishDistance = dist((player.visible || player.crashed) ? player : world.start, world.finish);
  const speed = Math.round(Math.abs(player.speed));
  speedStat.textContent = String(speed);
  gearStat.textContent = formatGear();
  distanceStat.textContent = formatDistance(finishDistance);
  timeStat.textContent = formatTime(game.elapsed);
  updateSpeedometer(speed);
  updateControlUi();

  if (game.mode === 'overview') phaseStat.textContent = 'Survey';
  else if (game.mode === 'zooming') phaseStat.textContent = 'Drop In';
  else if (game.mode === 'playing') phaseStat.textContent = 'Driving';
  else if (game.mode === 'finished') phaseStat.textContent = 'Finished';
  else phaseStat.textContent = 'Loading';

  updateCompass();
}

function finishRace(now) {
  if (game.mode !== 'playing') return;
  game.mode = 'finished';
  game.finishedAt = now;
  game.elapsed = now - game.startedAt;
  player.speed *= 0.35;
  clearTransientInputs();
  spawnConfetti();
  showFinishOverlay();
  setStatus(`Finished ${world.city.name} in ${formatTime(game.elapsed)}.`, 'good');
  showToast(`Finished in ${formatTime(game.elapsed)}`);
}

function updatePlayer(dt, now) {
  if (player.crashed) return;

  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const roadHalfWidth = getCollisionHalfWidth();
  const shoulderWidth = getBufferWidth();
  const wallDistance = roadHalfWidth + shoulderWidth;
  const crashDistance = wallDistance + WALL_CRASH_TOLERANCE;
  const shoulderMaxSpeed = game.maxSpeed * 0.5;
  const shoulderMaxReverseSpeed = getMaxReverseSpeed() * 0.5;
  const canDrift = player.speed > DRIFT_MIN_SPEED * 0.65;

  if (player.driftTimer > 0) {
    player.driftTimer = Math.max(0, player.driftTimer - dt);
    if (!canDrift) {
      player.driftTimer = 0;
    }
  }

  if (player.driftTimer <= 0) {
    player.driftDirection = 0;
  }

  const drifting = player.driftTimer > 0 && player.driftDirection !== 0 && player.speed > 0;
  const speedRatio = clamp(Math.abs(player.speed) / Math.max(game.maxSpeed, 1), 0, 1);
  const baseSteerLimit = lerp(LOW_SPEED_STEER_ANGLE, HIGH_SPEED_STEER_ANGLE, Math.pow(speedRatio, 1.35));
  const steerLimit = baseSteerLimit * (drifting ? DRIFT_STEER_BOOST : 1);
  const driftAssist = drifting && !steerInput ? player.driftDirection * DRIFT_ASSIST_STEER : 0;
  const effectiveSteerInput = clamp(steerInput + driftAssist, -1, 1);
  const targetSteerAngle = effectiveSteerInput * steerLimit;
  const steerRate = effectiveSteerInput ? STEER_RESPONSE : STEER_CENTERING;

  player.steerAngle = moveToward(player.steerAngle, targetSteerAngle, steerRate * dt);

  if (input.accel) {
    const driveAcceleration = game.driveGear >= 0 ? ACCELERATION : REVERSE_ACCELERATION;
    player.speed += driveAcceleration * game.driveGear * dt;
  }

  if (input.brake) {
    if (player.speed > 0) {
      player.speed -= BRAKE_FORCE * dt;
    } else if (player.speed < 0) {
      player.speed += BRAKE_FORCE * dt * 0.85;
    }
  }

  if (!input.accel) {
    const drag = input.brake ? BRAKE_DRAG : IDLE_DRAG;
    player.speed *= Math.pow(drag, dt * 60);
  }

  if (Math.abs(player.speed) < 0.5) {
    player.speed = 0;
  }

  player.speed = clamp(
    player.speed,
    -(player.inShoulder ? shoulderMaxReverseSpeed : getMaxReverseSpeed()),
    player.inShoulder ? shoulderMaxSpeed : game.maxSpeed
  );

  const yawRate = Math.abs(player.speed) > 0
    ? (player.speed / PLAYER_WHEELBASE) * Math.tan(player.steerAngle) * (drifting ? DRIFT_YAW_BOOST : 1)
    : 0;
  const nextAngle = normalizeAngle(player.angle + yawRate * dt);
  const slipMagnitude = drifting
    ? DRIFT_SLIP_ANGLE * clamp(Math.abs(player.speed) / Math.max(game.maxSpeed, 1), 0.45, 1)
    : 0;
  const targetVelocityAngle = drifting
    ? normalizeAngle(nextAngle - player.driftDirection * slipMagnitude)
    : nextAngle;
  const nextVelocityAngle = moveAngleToward(
    player.velocityAngle,
    targetVelocityAngle,
    (drifting ? DRIFT_GRIP : NORMAL_GRIP) * dt
  );

  const nextX = player.x + Math.cos(nextVelocityAngle) * player.speed * dt;
  const nextY = player.y + Math.sin(nextVelocityAngle) * player.speed * dt;
  const travelledStep = Math.hypot(nextX - player.x, nextY - player.y);

  const roadPoint = nearestRoadPoint(nextX, nextY);
  const nextInShoulder = roadPoint.d > roadHalfWidth && roadPoint.d <= crashDistance;

  if (roadPoint.d <= crashDistance) {
    if (nextInShoulder && !player.inShoulder) {
      player.speed *= 0.5;
      player.speed = clamp(player.speed, -shoulderMaxReverseSpeed, shoulderMaxSpeed);
    }
    player.inShoulder = nextInShoulder;
    player.x = nextX;
    player.y = nextY;
    player.angle = nextAngle;
    player.velocityAngle = nextVelocityAngle;
    game.distanceTravelled += travelledStep;
  } else {
    const respawnPoint = roadPoint;
    player.inShoulder = false;
    player.speed = 0;
    player.steerAngle = 0;
    player.driftTimer = 0;
    player.driftDirection = 0;
    player.crashed = true;
    game.crashCount += 1;
    player.visible = false;
    player.x = nextX;
    player.y = nextY;
    player.angle = nextAngle;
    player.velocityAngle = nextVelocityAngle;
    game.crashTimer = CRASH_DURATION;
    game.crashRespawn = {
      x: respawnPoint.x,
      y: respawnPoint.y,
      angle: nextAngle
    };
    if (game.wallCooldown <= 0) {
      showToast('Boom');
      game.wallCooldown = CRASH_DURATION;
    }
  }

  if (dist(player, world.finish) <= roadHalfWidth + FINISH_THRESHOLD) {
    finishRace(now);
  }
}

function updateCamera(dt) {
  if (!world.ready) return;

  const now = performance.now() / 1000;

  if (game.mode === 'overview') {
    cam.x = lerp(cam.x, world.overview.x, 1 - Math.pow(0.0005, dt));
    cam.y = lerp(cam.y, world.overview.y, 1 - Math.pow(0.0005, dt));
    cam.zoom = lerp(cam.zoom, CAMERA_OVERVIEW_ZOOM, 1 - Math.pow(0.0005, dt));

    if (now - game.modeStartedAt >= INTRO_OVERVIEW_DURATION) {
      game.mode = 'zooming';
      game.modeStartedAt = now;
    }
    return;
  }

  if (game.mode === 'zooming') {
    const t = clamp((now - game.modeStartedAt) / INTRO_ZOOM_DURATION, 0, 1);
    const eased = smoothstep(t);
    cam.x = lerp(world.overview.x, world.start.x, eased);
    cam.y = lerp(world.overview.y, world.start.y, eased);
    cam.zoom = lerp(CAMERA_OVERVIEW_ZOOM, CAMERA_PLAY_ZOOM, eased);

    if (t >= 1) {
      player.visible = true;
      game.mode = 'playing';
      game.modeStartedAt = now;
      game.startedAt = now;
      game.elapsed = 0;
      setStatus('Drive to the finish. The compass is your guide.');
      showToast('Go');
    }
    return;
  }

  cam.x = lerp(cam.x, player.x, 1 - Math.pow(0.0008, dt));
  cam.y = lerp(cam.y, player.y, 1 - Math.pow(0.0008, dt));
  cam.zoom = lerp(cam.zoom, CAMERA_PLAY_ZOOM, 1 - Math.pow(0.003, dt));
}

function spawnConfetti() {
  game.confetti = [];
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    game.confetti.push({
      x: W * (0.15 + Math.random() * 0.7),
      y: -20 - Math.random() * H * 0.2,
      vx: (Math.random() - 0.5) * 180,
      vy: 90 + Math.random() * 170,
      size: 6 + Math.random() * 8,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 8,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      life: CONFETTI_DURATION * (0.7 + Math.random() * 0.45)
    });
  }
}

function updateConfetti(dt) {
  if (!game.confetti.length) return;

  game.confetti = game.confetti.filter((piece) => {
    piece.life -= dt;
    if (piece.life <= 0) return false;
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.vy += 240 * dt;
    piece.rot += piece.vr * dt;
    return piece.y < H + 40;
  });
}

function update(dt) {
  const now = performance.now() / 1000;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) {
      toastEl.classList.remove('show');
    }
  }

  if (game.wallCooldown > 0) {
    game.wallCooldown -= dt;
  }

  updateConfetti(dt);

  if (game.crashTimer > 0) {
    game.crashTimer = Math.max(0, game.crashTimer - dt);
    if (game.crashTimer === 0 && game.crashRespawn) {
      player.x = game.crashRespawn.x;
      player.y = game.crashRespawn.y;
      player.angle = game.crashRespawn.angle;
      player.velocityAngle = player.angle;
      player.speed = 0;
      player.steerAngle = 0;
      player.driftTimer = 0;
      player.driftDirection = 0;
      player.crashed = false;
      player.visible = true;
      player.inShoulder = false;
      game.crashRespawn = null;
      setStatus('Crashed. Back on the centerline.');
    }
  }

  if (world.ready) {
    if (game.mode === 'playing') {
      updatePlayer(dt, now);
      game.elapsed = now - game.startedAt;
    } else if (game.mode === 'finished') {
      player.speed *= Math.pow(0.94, dt * 60);
      game.elapsed = game.finishedAt - game.startedAt;
    }

    updateCamera(dt);
  }

  updateHud(now);
}

function drawBackgroundGrid() {
  const step = 120;
  const widthWorld = W / Math.max(cam.zoom, 0.001);
  const heightWorld = H / Math.max(cam.zoom, 0.001);
  const minX = cam.x - widthWorld * 0.5;
  const maxX = cam.x + widthWorld * 0.5;
  const minY = cam.y - heightWorld * 0.5;
  const maxY = cam.y + heightWorld * 0.5;
  const startX = Math.floor(minX / step) * step;
  const endX = Math.ceil(maxX / step) * step;
  const startY = Math.floor(minY / step) * step;
  const endY = Math.ceil(maxY / step) * step;

  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  for (let x = startX; x <= endX; x += step) {
    const a = toScreen(x, startY);
    const b = toScreen(x, endY);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }

  for (let y = startY; y <= endY; y += step) {
    const a = toScreen(startX, y);
    const b = toScreen(endX, y);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }

  ctx.stroke();
}

function drawRoads() {
  const widths = getRenderRoadWidths();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(78, 98, 124, 0.58)';
  ctx.lineWidth = widths.shell;
  ctx.beginPath();
  for (const polyline of world.orderedRoadPolylines) {
    for (let i = 0; i < polyline.length; i++) {
      const screen = toScreen(polyline[i].x, polyline[i].y);
      if (i === 0) ctx.moveTo(screen.x, screen.y);
      else ctx.lineTo(screen.x, screen.y);
    }
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(42, 53, 68, 0.96)';
  ctx.lineWidth = widths.fill;
  ctx.beginPath();
  for (const polyline of world.orderedRoadPolylines) {
    for (let i = 0; i < polyline.length; i++) {
      const screen = toScreen(polyline[i].x, polyline[i].y);
      if (i === 0) ctx.moveTo(screen.x, screen.y);
      else ctx.lineTo(screen.x, screen.y);
    }
  }
  ctx.stroke();

  if (cam.zoom >= CENTERLINE_MIN_ZOOM && widths.fill >= 14) {
    const visibleSegments = getVisibleRoadSegments(CENTERLINE_VIEW_PADDING_PX);
    if (!visibleSegments.length) return;

    ctx.strokeStyle = 'rgba(255, 219, 120, 0.42)';
    ctx.lineWidth = clamp(widths.fill * 0.08, 1.25, 3.25);
    ctx.setLineDash([
      clamp(widths.fill * 0.6, 10, 20),
      clamp(widths.fill * 0.46, 8, 16)
    ]);
    ctx.beginPath();
    for (const segment of visibleSegments) {
      const a = toScreen(segment.ax, segment.ay);
      const b = toScreen(segment.bx, segment.by);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawGoalMarker(point, fill, label, radius) {
  const screen = toScreen(point.x, point.y);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(9, 13, 18, 0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(9, 13, 18, 0.95)';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, screen.x, screen.y + 0.5);
}

function drawStartFinish() {
  if (!world.start || !world.finish) return;

  drawGoalMarker(world.start, 'rgba(122, 246, 161, 0.95)', 'S', 10);

  const pulse = 1 + 0.12 * Math.sin(performance.now() / 280);
  drawGoalMarker(world.finish, 'rgba(255, 210, 74, 0.98)', 'F', 12 * pulse);
}

function drawPlayer() {
  if (!player.visible) return;

  const screen = toScreen(player.x, player.y);
  ctx.save();
  ctx.translate(screen.x, screen.y);
  ctx.rotate(player.angle + PLAYER_SPRITE_ROTATION_OFFSET);

  if (carImageReady) {
    const source = carSpriteSource || {
      x: 0,
      y: 0,
      width: carImage.naturalWidth || carImage.width,
      height: carImage.naturalHeight || carImage.height
    };

    ctx.drawImage(
      carImage,
      source.x,
      source.y,
      source.width,
      source.height,
      -carSpriteDrawWidth * 0.5,
      -PLAYER_SPRITE_LENGTH * 0.5,
      carSpriteDrawWidth,
      PLAYER_SPRITE_LENGTH
    );
  } else {
    ctx.fillStyle = 'rgba(255, 92, 124, 0.98)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PLAYER_DRAW_SIZE, 0);
    ctx.lineTo(-PLAYER_DRAW_SIZE * 0.72, PLAYER_DRAW_SIZE * 0.62);
    ctx.lineTo(-PLAYER_DRAW_SIZE * 0.48, 0);
    ctx.lineTo(-PLAYER_DRAW_SIZE * 0.72, -PLAYER_DRAW_SIZE * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawExplosion() {
  if (!player.crashed || game.crashTimer <= 0) return;

  const t = 1 - clamp(game.crashTimer / CRASH_DURATION, 0, 1);
  const radius = lerp(10, 40, t);
  const screen = toScreen(player.x, player.y);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const glow = ctx.createRadialGradient(screen.x, screen.y, 0, screen.x, screen.y, radius * 1.3);
  glow.addColorStop(0, `rgba(255, 239, 170, ${0.95 - t * 0.4})`);
  glow.addColorStop(0.35, `rgba(255, 154, 72, ${0.82 - t * 0.35})`);
  glow.addColorStop(0.72, `rgba(255, 82, 32, ${0.42 - t * 0.28})`);
  glow.addColorStop(1, 'rgba(255, 82, 32, 0)');

  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, radius * 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(255, 216, 112, ${0.9 - t * 0.6})`;
  ctx.lineWidth = lerp(6, 1.5, t);
  ctx.beginPath();
  ctx.arc(screen.x, screen.y, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawConfetti() {
  if (!game.confetti.length) return;

  for (const piece of game.confetti) {
    ctx.save();
    ctx.translate(piece.x, piece.y);
    ctx.rotate(piece.rot);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-piece.size * 0.5, -piece.size * 0.28, piece.size, piece.size * 0.56);
    ctx.restore();
  }
}

function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#111820';
  ctx.fillRect(0, 0, W, H);

  if (!world.ready) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Loading city data…', W / 2, H / 2);
    return;
  }

  drawBackgroundGrid();
  drawRoads();
  drawStartFinish();
  drawExplosion();
  drawPlayer();
  drawConfetti();
}

function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.033, now - lastT);
  lastT = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

function setControlFlag(event, value) {
  if (event.key === 'ArrowLeft') input.left = value;
  else if (event.key === 'ArrowRight') input.right = value;
  else if (event.key === 'z' || event.key === 'Z') input.accel = value;
  else if (event.key === 'x' || event.key === 'X') input.brake = value;
}

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input:not([type="hidden"]), textarea, select, [contenteditable="true"]'));
}

function registerSteerTap(direction) {
  const now = performance.now() / 1000;

  if (direction < 0) {
    if (now - input.leftTapAt <= DRIFT_DOUBLE_TAP_WINDOW) {
      tryStartDrift(-1);
    }
    input.leftTapAt = now;
  } else if (direction > 0) {
    if (now - input.rightTapAt <= DRIFT_DOUBLE_TAP_WINDOW) {
      tryStartDrift(1);
    }
    input.rightTapAt = now;
  }
}

function handleSteerTap(event) {
  if (event.key === 'ArrowLeft') {
    registerSteerTap(-1);
  } else if (event.key === 'ArrowRight') {
    registerSteerTap(1);
  }
}

function handleGearShift(event) {
  if (event.key === 'ArrowUp') {
    game.driveGear = 1;
  } else if (event.key === 'ArrowDown') {
    game.driveGear = -1;
  }
}

function bindHoldButton(element, onPress, onRelease) {
  let pressed = false;
  let activePointerId = null;

  const press = (event) => {
    if (event) event.preventDefault();
    if (pressed) return;
    pressed = true;
    onPress();
    updateControlUi();
  };

  const release = (event) => {
    if (!pressed) return;
    pressed = false;
    activePointerId = null;
    onRelease();
    updateControlUi();
  };

  element.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button !== 0) return;
    activePointerId = event.pointerId ?? null;
    press(event);
  });

  addEventListener('pointerup', (event) => {
    if (activePointerId == null) return;
    if (event.pointerId != null && event.pointerId !== activePointerId) return;
    release(event);
  });

  addEventListener('pointercancel', (event) => {
    if (activePointerId == null) return;
    if (event.pointerId != null && event.pointerId !== activePointerId) return;
    release(event);
  });

  element.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
}

function clearTransientInputs() {
  input.left = 0;
  input.right = 0;
  input.accel = 0;
  input.brake = 0;
  updateControlUi();
}

function bindEvents() {
  addEventListener('keydown', (event) => {
    if (!GAME_KEYS.has(event.key)) return;
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
    if (event.repeat) return;
    handleSteerTap(event);
    handleGearShift(event);
    setControlFlag(event, 1);
  });

  addEventListener('keyup', (event) => {
    if (!GAME_KEYS.has(event.key)) return;
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
    setControlFlag(event, 0);
  });

  addEventListener('resize', resize);
  addEventListener('blur', clearTransientInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTransientInputs();
    }
  });

  maxSpeedInput.addEventListener('input', () => {
    game.maxSpeed = Number(maxSpeedInput.value) || 110;
    syncHudControls();
  });

  bufferInput.addEventListener('input', () => {
    game.wallBufferFactor = Number(bufferInput.value) || 1;
    syncHudControls();
  });

  resetBtn.addEventListener('click', () => {
    loadRandomCity().catch((error) => {
      console.error(error);
    });
  });

  finishNextBtn.addEventListener('click', () => {
    loadRandomCity().catch((error) => {
      console.error(error);
    });
  });

  bindHoldButton(gasBtn, () => {
    input.accel = 1;
  }, () => {
    input.accel = 0;
  });

  bindHoldButton(brakeBtn, () => {
    input.brake = 1;
  }, () => {
    input.brake = 0;
  });

  bindHoldButton(leftBtn, () => {
    registerSteerTap(-1);
    input.left = 1;
  }, () => {
    input.left = 0;
  });

  bindHoldButton(rightBtn, () => {
    registerSteerTap(1);
    input.right = 1;
  }, () => {
    input.right = 0;
  });

  driveBtn.addEventListener('click', () => {
    game.driveGear = 1;
    updateControlUi();
  });

  reverseBtn.addEventListener('click', () => {
    game.driveGear = -1;
    updateControlUi();
  });
}

async function init() {
  resize();
  bindEvents();
  syncHudControls();
  frame();

  setStatus('Loading city manifest…');
  await loadManifest();
  await loadRandomCity();
}

init().catch((error) => {
  console.error(error);
  const fileHint = location.protocol === 'file:' ? ' Serve the folder over HTTP instead of file://.' : '';
  setStatus(`Could not initialize the game.${fileHint}`, 'bad');
  cityLabel.textContent = 'Initialization failed';
  phaseStat.textContent = 'Error';
});
