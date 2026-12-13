'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - azul pálido
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const skinSelect = document.getElementById('skin-select');
const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level-select');

const MAX_START_LEVEL = 10;
const START_LEVEL_KEY = 'tetris-start-level';
const startBtn = document.getElementById('start-btn');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('player-name');
const recordsPanel = document.getElementById('records');
const recordsBody = document.getElementById('records-body');
const recordsBest = document.getElementById('records-best');
const resetRecordsBtn = document.getElementById('reset-records-btn');

const RECORDS_KEY = 'tetris.records';
const STATS_KEY = 'tetris.stats';
const NAME_KEY = 'tetris.lastName';
const MAX_RECORDS = 5;

let gridColor = '#22222e';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
// startLevel: elegido en el menú (se aplica en la próxima partida); gameStartLevel: el de la partida en curso
let startLevel = loadStartLevel();
let gameStartLevel = startLevel;
// started: false hasta pulsar Jugar en la pantalla de inicio; combo = bloqueos seguidos que limpian líneas
let started = false, combo = 0, maxCombo = 0;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.max(gameStartLevel, Math.floor(lines / 10) + 1);
    dropInterval = speedForLevel(level);
    updateHUD();
  }
  return cleared;
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  if (clearLines()) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
  } else {
    combo = 0;
  }
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

// ---- Skins visuales ----
// Cada skin define su paleta (índices 1–7 = tipo de pieza), un fondo de
// tablero opcional, un color de rejilla opcional y su propia función de dibujo.
function drawRetroBlock(context, x, y, color, size) {
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
}

function drawNeonBlock(context, x, y, color, size) {
  const px = x * size + 3, py = y * size + 3, s = size - 6;
  context.shadowColor = color;
  context.shadowBlur = 12;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px, py, s, s);
  context.shadowBlur = 0;
  context.fillStyle = color;
  context.globalAlpha *= 0.25;
  context.fillRect(px + 2, py + 2, s - 4, s - 4);
}

function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function drawPastelBlock(context, x, y, color, size) {
  const px = x * size + 1.5, py = y * size + 1.5, s = size - 3;
  const r = Math.max(2, size * 0.22);
  roundedRectPath(context, px, py, s, s, r);
  context.fillStyle = color;
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = 'rgba(255,255,255,0.55)';
  context.stroke();
  // brillo suave
  roundedRectPath(context, px + 4, py + 3, s * 0.45, s * 0.22, r * 0.5);
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.fill();
}

function drawPixelBlock(context, x, y, color, size) {
  const px = x * size, py = y * size;
  const p = Math.max(2, Math.floor(size / 10)); // tamaño de "pixel"
  context.fillStyle = color;
  context.fillRect(px, py, size, size);
  // bisel: claro arriba/izquierda, oscuro abajo/derecha
  context.fillStyle = 'rgba(255,255,255,0.45)';
  context.fillRect(px, py, size, p);
  context.fillRect(px, py, p, size);
  context.fillStyle = 'rgba(0,0,0,0.4)';
  context.fillRect(px, py + size - p, size, p);
  context.fillRect(px + size - p, py, p, size);
  // textura de tramado (dither) en el interior
  context.fillStyle = 'rgba(0,0,0,0.18)';
  for (let yy = p * 2; yy < size - p * 2; yy += p * 2)
    for (let xx = p * 2 + ((yy / (p * 2)) % 2) * p; xx < size - p * 2; xx += p * 2)
      context.fillRect(px + xx, py + yy, p, p);
  // contorno
  context.strokeStyle = 'rgba(0,0,0,0.6)';
  context.lineWidth = 1;
  context.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
}

const SKINS = {
  retro: {
    label: 'Retro',
    colors: COLORS,
    drawBlock: drawRetroBlock,
  },
  neon: {
    label: 'Neón',
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff0055', '#3d7bff', '#ff8c00'],
    boardBg: '#000000',
    gridColor: '#0d0d16',
    drawBlock: drawNeonBlock,
  },
  pastel: {
    label: 'Pastel',
    colors: [null, '#a8e6f0', '#fff1a8', '#d9c2f0', '#b8e6c1', '#f7b7c3', '#b5cdf5', '#ffd3a8'],
    drawBlock: drawPastelBlock,
  },
  pixel: {
    label: 'Pixel art',
    colors: [null, '#29adff', '#ffec27', '#a259d9', '#00e436', '#ff004d', '#5f7fff', '#ffa300'],
    drawBlock: drawPixelBlock,
  },
};

const SKIN_STORAGE_KEY = 'tetris-skin';
let skin = SKINS.retro;

// Despacha al dibujo de la skin activa; restaura el estado del contexto
// (alpha y glow) para no afectar a la rejilla ni a otros dibujos.
function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = skin.colors[colorIndex];
  context.globalAlpha = alpha ?? 1;
  skin.drawBlock(context, x, y, color, size);
  context.globalAlpha = 1;
  context.shadowBlur = 0;
  context.shadowColor = 'transparent';
}

// Fondo del canvas: la skin puede imponer uno; si no, se ve el --board-bg del tema (CSS)
function clearCanvas(context, c) {
  context.clearRect(0, 0, c.width, c.height);
  if (skin.boardBg) {
    context.fillStyle = skin.boardBg;
    context.fillRect(0, 0, c.width, c.height);
  }
}

function drawGrid() {
  ctx.strokeStyle = skin.gridColor || gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  clearCanvas(ctx, canvas);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  clearCanvas(nextCtx, nextCanvas);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  showPauseMenu(false);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  updateStats();
  startBtn.classList.add('hidden');
  restartBtn.classList.remove('hidden');
  renderRecords(-1);
  recordsPanel.classList.remove('hidden');
  if (qualifies(score)) {
    nameInput.value = localStorage.getItem(NAME_KEY) || '';
    nameForm.classList.remove('hidden');
    overlay.classList.remove('hidden');
    nameInput.focus();
    nameInput.select();
  } else {
    nameForm.classList.add('hidden');
    overlay.classList.remove('hidden');
  }
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    showPauseMenu(false);
    blurFocused();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    showPauseMenu(true);
    startBtn.classList.add('hidden');
    nameForm.classList.add('hidden');
    recordsPanel.classList.add('hidden');
    overlay.classList.remove('hidden');
    resumeBtn.focus();
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  gameStartLevel = startLevel;
  level = gameStartLevel;
  paused = false;
  gameOver = false;
  started = true;
  combo = 0;
  maxCombo = 0;
  dropInterval = speedForLevel(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  showPauseMenu(false);
  blurFocused();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target === skinSelect) return; // el selector de skin gestiona sus propias teclas
  // escribiendo el nombre del record: el juego no reacciona
  if (e.target instanceof HTMLInputElement) return;
  if (!started) {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); init(); }
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    e.preventDefault();
    togglePause();
    return;
  }
  // con el menú de pausa abierto o en game over no se procesa ningún input del juego
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', () => { restartBtn.blur(); init(); });

// ---- Records locales (localStorage) ----
function readJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* almacenamiento no disponible */ }
}

function loadRecords() {
  const list = readJSON(RECORDS_KEY, []);
  return Array.isArray(list)
    ? list.filter(r => r && typeof r.score === 'number').slice(0, MAX_RECORDS)
    : [];
}

function loadStats() {
  const s = readJSON(STATS_KEY, {});
  return { bestCombo: Number(s.bestCombo) || 0, maxLines: Number(s.maxLines) || 0 };
}

function qualifies(value) {
  const list = loadRecords();
  return value > 0 && (list.length < MAX_RECORDS || value > list[list.length - 1].score);
}

// mejor combo y líneas máximas se guardan siempre al terminar, entre o no en el top
function updateStats() {
  const s = loadStats();
  writeJSON(STATS_KEY, {
    bestCombo: Math.max(s.bestCombo, maxCombo),
    maxLines: Math.max(s.maxLines, lines),
  });
}

function saveRecord() {
  const name = nameInput.value.trim().slice(0, 12) || 'Jugador';
  try { localStorage.setItem(NAME_KEY, name); } catch { /* ignorar */ }
  const entry = { name, score, lines, combo: maxCombo, date: new Date().toISOString() };
  const list = loadRecords();
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const top = list.slice(0, MAX_RECORDS);
  writeJSON(RECORDS_KEY, top);
  nameForm.classList.add('hidden');
  renderRecords(top.indexOf(entry));
}

// highlight: índice de la fila recién guardada (-1 = ninguna). Nombres vía textContent.
function renderRecords(highlight) {
  const list = loadRecords();
  recordsBody.replaceChildren();
  if (!list.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'records-empty';
    td.textContent = 'Sin records todavía';
    tr.appendChild(td);
    recordsBody.appendChild(tr);
  }
  list.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (i === highlight) tr.className = 'records-new';
    const d = new Date(r.date);
    const date = isNaN(d) ? '-' : d.toLocaleDateString('es', { day: '2-digit', month: '2-digit' });
    for (const text of [i + 1, r.name, r.score.toLocaleString(), r.lines ?? 0, r.combo ?? 0, date]) {
      const td = document.createElement('td');
      td.textContent = String(text);
      tr.appendChild(td);
    }
    recordsBody.appendChild(tr);
  });
  const s = loadStats();
  recordsBest.textContent = `Mejor combo: ${s.bestCombo} · Líneas máx.: ${s.maxLines}`;
}

function showStartScreen() {
  overlayTitle.textContent = 'TETRIS';
  overlayScore.textContent = '';
  restartBtn.classList.add('hidden');
  nameForm.classList.add('hidden');
  startBtn.classList.remove('hidden');
  recordsPanel.classList.remove('hidden');
  renderRecords(-1);
  overlay.classList.remove('hidden');
}

startBtn.addEventListener('click', () => { startBtn.blur(); init(); });

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  saveRecord();
});

resetRecordsBtn.addEventListener('click', () => {
  resetRecordsBtn.blur();
  if (!confirm('¿Borrar todos los records?')) return;
  try {
    localStorage.removeItem(RECORDS_KEY);
    localStorage.removeItem(STATS_KEY);
  } catch { /* ignorar */ }
  renderRecords(-1);
});

// ---- Menú de pausa ----
function speedForLevel(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

function loadStartLevel() {
  let saved = NaN;
  try { saved = parseInt(localStorage.getItem(START_LEVEL_KEY), 10); } catch (_) { /* localStorage no disponible */ }
  return saved >= 1 && saved <= MAX_START_LEVEL ? saved : 1;
}

function showPauseMenu(show) {
  pauseMenu.hidden = !show;
  restartBtn.hidden = show; // en pausa el menú tiene su propio botón Reiniciar
  if (!show) setControlsVisible(false);
}

function setControlsVisible(show) {
  pauseControls.hidden = !show;
  controlsBtn.setAttribute('aria-expanded', String(show));
  controlsBtn.textContent = show ? 'Ocultar controles' : 'Ver controles';
}

// evita que Space/flechas activen un botón o el selector al volver al juego
function blurFocused() {
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
}

for (let i = 1; i <= MAX_START_LEVEL; i++) {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = String(i);
  startLevelSelect.appendChild(opt);
}
startLevelSelect.value = String(startLevel);

startLevelSelect.addEventListener('change', () => {
  startLevel = parseInt(startLevelSelect.value, 10) || 1;
  try { localStorage.setItem(START_LEVEL_KEY, String(startLevel)); } catch (_) { /* sin persistencia */ }
});

resumeBtn.addEventListener('click', () => { if (paused) togglePause(); });
pauseRestartBtn.addEventListener('click', init);
controlsBtn.addEventListener('click', () => setControlsVisible(pauseControls.hidden));

// Tema: oscuro por defecto; el color de la rejilla se cachea al cambiar de tema
function applyTheme(theme) {
  const isLight = theme === 'light';
  document.documentElement.dataset.theme = theme;
  gridColor = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || gridColor;
  themeToggle.textContent = isLight ? 'Modo oscuro' : 'Modo claro';
  themeToggle.setAttribute('aria-pressed', String(isLight));
  // el loop está detenido en pausa/game over: redibujar explícitamente
  if (current && next) { draw(); drawNext(); }
}

themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  themeToggle.blur(); // evita que Space active el botón
});

applyTheme('dark');

// Skin: se guarda en localStorage y se aplica sin recargar
function applySkin(name) {
  if (!SKINS[name]) name = 'retro';
  skin = SKINS[name];
  skinSelect.value = name;
  try { localStorage.setItem(SKIN_STORAGE_KEY, name); } catch (_) { /* almacenamiento no disponible */ }
  if (current && next) { draw(); drawNext(); }
}

for (const [key, s] of Object.entries(SKINS)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = s.label;
  skinSelect.appendChild(opt);
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  skinSelect.blur(); // devuelve el teclado al juego
});

let savedSkin = null;
try { savedSkin = localStorage.getItem(SKIN_STORAGE_KEY); } catch (_) { /* almacenamiento no disponible */ }
applySkin(savedSkin || 'retro');

showStartScreen();
