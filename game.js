// ===== Grid Setup =====
const GRID_SIZE = 24;
const CELL_SIZE = 20;
const TICK_RATE = 150;

// ===== Styling =====
const BG_COLOR = "#0d0d1a";
const GRID_LINE_COLOR = "rgba(0, 255, 245, 0.05)";
const FOOD_COLOR = "#ff2079";
const FOOD_GLOW = "#ff2079";
const SNAKE_HEAD = "#00fff5";
const SNAKE_HEAD_GLOW = "#00fff5";
const SNAKE_TAIL_DIM = 0.25;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ===== Audio =====
let audioCtx = null;
let muted = false;
let gameOverSfxPlayed = false;

function ensureAudioContext() {
  if (audioCtx) return;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  audioCtx = new Ctor();
}

function resumeAudioContext() {
  ensureAudioContext();
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function playTone(
  frequency,
  duration,
  type = "sine",
  volume = 0.2,
  startTimeOffset = 0,
) {
  if (muted) return;
  ensureAudioContext();
  if (!audioCtx) return;

  const now = audioCtx.currentTime + startTimeOffset;
  const attack = 0.005;
  const peak = volume;
  const end = now + duration;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start(now);
  osc.stop(end + 0.02);

  setTimeout(
    () => {
      try {
        osc.disconnect();
      } catch (_) {}
      try {
        gain.disconnect();
      } catch (_) {}
    },
    (duration + 0.05) * 1000,
  );
}

function playEatSound(currentScore) {
  const baseFreq = 660;
  const step = 25;
  const maxBoost = 24;
  const boost = Math.min(currentScore, maxBoost) * step;
  playTone(baseFreq + boost, 0.09, "square", 0.18);
  playTone(baseFreq + boost + 240, 0.06, "sine", 0.12, 0.01);
}

function playGameOverSound() {
  if (gameOverSfxPlayed) return;
  gameOverSfxPlayed = true;
  playTone(420, 0.16, "sawtooth", 0.22, 0);
  playTone(300, 0.16, "sawtooth", 0.22, 0.14);
  playTone(180, 0.28, "sawtooth", 0.24, 0.28);
}

document.addEventListener("keydown", resumeAudioContext, { once: false });
document.addEventListener("click", resumeAudioContext, { once: false });
document.addEventListener("touchstart", resumeAudioContext, {
  once: false,
  passive: true,
});

// ===== High Score (localStorage) =====
const HIGH_SCORE_KEY = "snakeHighScore";
let highScore = 0;

function loadHighScore() {
  try {
    const stored = localStorage.getItem(HIGH_SCORE_KEY);
    const parsed = stored ? parseInt(stored, 10) : 0;
    highScore = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch (_) {
    highScore = 0;
  }
}

function saveHighScore(value) {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch (_) {}
}

function updateHighScoreDisplay() {
  const el = document.getElementById("high-score");
  if (el) el.textContent = "BEST: " + highScore;
}

// ===== Difficulty Scaling =====
const INITIAL_TICK_MS = TICK_RATE;
const MIN_TICK_MS = 60;
const DIFFICULTY_STEP_SCORE = 5;
const DIFFICULTY_STEP_MS = 8;

let currentTickInterval = INITIAL_TICK_MS;

function getTickIntervalForScore(newScore) {
  const levels = Math.floor(newScore / DIFFICULTY_STEP_SCORE);
  const next = INITIAL_TICK_MS - levels * DIFFICULTY_STEP_MS;
  return Math.max(MIN_TICK_MS, next);
}

function applyDifficulty(newScore) {
  const target = getTickIntervalForScore(newScore);
  if (target !== currentTickInterval) {
    currentTickInterval = target;
    restartLoop();
  }
}

// ===== Game Loop Management =====
let gameLoopId = null;

function stopLoop() {
  if (gameLoopId !== null) {
    clearInterval(gameLoopId);
    gameLoopId = null;
  }
}

function startLoop() {
  stopLoop();
  gameLoopId = setInterval(tick, currentTickInterval);
}

function restartLoop() {
  if (gameOver) return;
  startLoop();
}

// ===== Game State =====
let snake = [];
let direction = { x: 1, y: 0 };
let nextDirection = { x: 1, y: 0 };
let directionQueued = false;
let food = { x: 0, y: 0 };
let score = 0;
let gameOver = false;

const scoreEl = document.getElementById("score");
const gameOverEl = document.getElementById("game-over");

// ===== Input Handling =====
function setDirection(dirName) {
  if (gameOver) return;
  if (directionQueued) return;

  let newDir = null;
  switch (dirName) {
    case "up":
      if (direction.y !== 1) newDir = { x: 0, y: -1 };
      break;
    case "down":
      if (direction.y !== -1) newDir = { x: 0, y: 1 };
      break;
    case "left":
      if (direction.x !== 1) newDir = { x: -1, y: 0 };
      break;
    case "right":
      if (direction.x !== -1) newDir = { x: 1, y: 0 };
      break;
  }

  if (newDir) {
    nextDirection = newDir;
    directionQueued = true;
    return true;
  }
  return false;
}

document.addEventListener("keydown", (e) => {
  if (e.key === " " || e.key === "Enter") {
    if (gameOver) {
      e.preventDefault();
      restartGame();
      return;
    }
  }

  let dirName = null;
  switch (e.key) {
    case "ArrowUp":
    case "w":
    case "W":
      dirName = "up";
      break;
    case "ArrowDown":
    case "s":
    case "S":
      dirName = "down";
      break;
    case "ArrowLeft":
    case "a":
    case "A":
      dirName = "left";
      break;
    case "ArrowRight":
    case "d":
    case "D":
      dirName = "right";
      break;
  }

  if (dirName) {
    const handled = setDirection(dirName);
    if (handled) e.preventDefault();
  }
});

// ===== Mobile D-pad Controls =====
function setupDpad() {
  const buttons = document.querySelectorAll(".dpad-btn");
  buttons.forEach((btn) => {
    const dir = btn.getAttribute("data-dir");
    if (!dir) return;

    const activate = (e) => {
      e.preventDefault();
      btn.classList.add("is-active");
      setDirection(dir);
      setTimeout(() => btn.classList.remove("is-active"), 120);
    };

    btn.addEventListener("touchstart", activate, { passive: false });
    btn.addEventListener("mousedown", activate);
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      setDirection(dir);
    });
  });
}

// ===== Restart Button =====
function createRestartButton() {
  const btn = document.createElement("button");
  btn.className = "restart-btn";
  btn.type = "button";
  btn.textContent = "Play Again";
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    restartGame();
  });
  return btn;
}

// ===== Food Logic =====
function spawnFood() {
  while (true) {
    const fx = Math.floor(Math.random() * GRID_SIZE);
    const fy = Math.floor(Math.random() * GRID_SIZE);
    const onSnake = snake.some((seg) => seg.x === fx && seg.y === fy);
    if (!onSnake) {
      food = { x: fx, y: fy };
      return;
    }
  }
}

// ===== Collision Detection =====
function checkWallCollision(head) {
  return head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE;
}

function checkSelfCollision(head, eating) {
  const checkUpTo = eating ? snake.length : snake.length - 1;
  for (let i = 0; i < checkUpTo; i++) {
    if (snake[i].x === head.x && snake[i].y === head.y) {
      return true;
    }
  }
  return false;
}

// ===== Score Update =====
function updateScore() {
  scoreEl.textContent = "SCORE: " + score;
  if (score > highScore) {
    highScore = score;
    saveHighScore(highScore);
    updateHighScoreDisplay();
  }
}

// ===== Initialization =====
function init() {
  const mid = Math.floor(GRID_SIZE / 2);
  snake = [
    { x: mid, y: mid },
    { x: mid - 1, y: mid },
    { x: mid - 2, y: mid },
  ];
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  directionQueued = false;
  score = 0;
  gameOver = false;
  gameOverSfxPlayed = false;
  gameOverEl.textContent = "";
  currentTickInterval = INITIAL_TICK_MS;
  updateScore();
  updateHighScoreDisplay();
  spawnFood();
  draw();
}

function restartGame() {
  resumeAudioContext();
  stopLoop();
  init();
  startLoop();
}

// ===== Game Loop =====
function tick() {
  if (gameOver) return;

  direction = nextDirection;
  directionQueued = false;

  const head = { x: snake[0].x + direction.x, y: snake[0].y + direction.y };
  const eating = head.x === food.x && head.y === food.y;

  if (checkWallCollision(head) || checkSelfCollision(head, eating)) {
    endGame();
    return;
  }

  snake.unshift(head);

  if (eating) {
    score++;
    updateScore();
    applyDifficulty(score);
    playEatSound(score);
    spawnFood();
  } else {
    snake.pop();
  }

  draw();
}

function endGame() {
  if (gameOver) return;
  gameOver = true;
  stopLoop();

  const isNewHigh = score > 0 && score >= highScore;
  if (isNewHigh) {
    highScore = score;
    saveHighScore(highScore);
    updateHighScoreDisplay();
  }

  gameOverEl.textContent = "";

  const scoreLine = document.createElement("span");
  scoreLine.className = "final-score-line";
  scoreLine.textContent = "FINAL SCORE: " + score;
  gameOverEl.appendChild(scoreLine);

  const bestLine = document.createElement("span");
  bestLine.className = "final-score-line";
  bestLine.textContent = "BEST: " + highScore;
  gameOverEl.appendChild(bestLine);

  if (isNewHigh) {
    const newHi = document.createElement("span");
    newHi.className = "new-high-score";
    newHi.textContent = "NEW HIGH SCORE!";
    gameOverEl.appendChild(newHi);
  }

  gameOverEl.appendChild(createRestartButton());

  playGameOverSound();
}

// ===== Rendering =====
function draw() {
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";

  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = GRID_LINE_COLOR;
  ctx.lineWidth = 1;
  for (let i = 1; i < GRID_SIZE; i++) {
    ctx.beginPath();
    ctx.moveTo(i * CELL_SIZE + 0.5, 0);
    ctx.lineTo(i * CELL_SIZE + 0.5, canvas.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * CELL_SIZE + 0.5);
    ctx.lineTo(canvas.width, i * CELL_SIZE + 0.5);
    ctx.stroke();
  }

  ctx.save();
  ctx.fillStyle = FOOD_COLOR;
  ctx.shadowColor = FOOD_GLOW;
  ctx.shadowBlur = 18;
  ctx.fillRect(
    food.x * CELL_SIZE + 2,
    food.y * CELL_SIZE + 2,
    CELL_SIZE - 4,
    CELL_SIZE - 4,
  );
  ctx.restore();

  const n = snake.length;
  for (let i = 0; i < n; i++) {
    const seg = snake[i];
    const t = n > 1 ? i / (n - 1) : 0;
    const brightness = 1 - t * (1 - SNAKE_TAIL_DIM);
    const r = Math.round(parseInt(SNAKE_HEAD.slice(1, 3), 16) * brightness);
    const g = Math.round(parseInt(SNAKE_HEAD.slice(3, 5), 16) * brightness);
    const b = Math.round(parseInt(SNAKE_HEAD.slice(5, 7), 16) * brightness);
    const segColor = `rgb(${r}, ${g}, ${b})`;

    ctx.save();
    ctx.fillStyle = segColor;
    if (i === 0) {
      ctx.shadowColor = SNAKE_HEAD_GLOW;
      ctx.shadowBlur = 22;
    } else {
      ctx.shadowColor = SNAKE_HEAD_GLOW;
      ctx.shadowBlur = Math.round(14 * brightness);
    }
    const inset = i === 0 ? 1 : 2;
    ctx.fillRect(
      seg.x * CELL_SIZE + inset,
      seg.y * CELL_SIZE + inset,
      CELL_SIZE - inset * 2,
      CELL_SIZE - inset * 2,
    );
    ctx.restore();
  }

  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";
}

// ===== Start Game =====
loadHighScore();
updateHighScoreDisplay();
init();
setupDpad();
startLoop();
