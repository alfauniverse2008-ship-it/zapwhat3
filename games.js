// Três joguinhos bobos. Cada start(root, onOver) devolve uma função stop().
const rand = (n) => Math.floor(Math.random() * n);

export const GAMES = [
  { id: "cobra", name: "Cobrinha", icon: "🐍", desc: "Coma as maçãs sem bater", unit: "maçãs", start: snake },
  { id: "toupeira", name: "Caça-Toupeira", icon: "🐹", desc: "Acerte as toupeiras em 20 segundos", unit: "acertos", start: mole },
  { id: "passaro", name: "Voa Passarinho", icon: "🐦", desc: "Toque para voar entre os canos", unit: "canos", start: flappy },
];

/* ---------- Cobrinha ---------- */
function snake(root, onOver) {
  root.innerHTML = `<div class="gscore">🍎 <b id="gs">0</b></div>
    <canvas class="gcanvas" width="300" height="300"></canvas>
    <div class="dpad"><button data-d="up">▲</button><button data-d="left">◀</button><button data-d="down">▼</button><button data-d="right">▶</button></div>`;
  const cv = root.querySelector("canvas"), ctx = cv.getContext("2d");
  const N = 15, C = 20;
  let body = [{ x: 7, y: 7 }, { x: 6, y: 7 }, { x: 5, y: 7 }];
  let dir = { x: 1, y: 0 }, want = dir, apple, score = 0, stopped = false, timer;
  const place = () => { do { apple = { x: rand(N), y: rand(N) }; } while (body.some((s) => s.x === apple.x && s.y === apple.y)); };
  const turn = (x, y) => { if (x === -dir.x && y === -dir.y) return; want = { x, y }; };
  const draw = () => {
    ctx.fillStyle = "#16202a"; ctx.fillRect(0, 0, 300, 300);
    ctx.font = "17px serif"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    ctx.fillText("🍎", apple.x * C + C / 2, apple.y * C + C / 2 + 1);
    body.forEach((s, i) => { ctx.fillStyle = i === 0 ? "#7be07b" : "#3fae5a"; ctx.fillRect(s.x * C + 1, s.y * C + 1, C - 2, C - 2); });
  };
  const end = () => { stopped = true; clearTimeout(timer); onOver(score); };
  const step = () => {
    if (stopped) return;
    dir = want;
    const h = { x: body[0].x + dir.x, y: body[0].y + dir.y };
    if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || body.some((s) => s.x === h.x && s.y === h.y)) return end();
    body.unshift(h);
    if (h.x === apple.x && h.y === apple.y) { score++; root.querySelector("#gs").textContent = score; place(); } else body.pop();
    draw();
    timer = setTimeout(step, Math.max(60, 130 - score * 3));
  };
  const keys = (e) => {
    const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (m) { e.preventDefault(); turn(...m); }
  };
  window.addEventListener("keydown", keys);
  root.querySelector(".dpad").addEventListener("pointerdown", (e) => {
    const d = e.target.dataset.d;
    if (d) turn(...{ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d]);
  });
  let t0;
  cv.addEventListener("touchstart", (e) => { t0 = e.touches[0]; }, { passive: true });
  cv.addEventListener("touchend", (e) => {
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.clientX, dy = e.changedTouches[0].clientY - t0.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0); else turn(0, dy > 0 ? 1 : -1);
  }, { passive: true });
  place(); draw();
  timer = setTimeout(step, 600);
  return () => { stopped = true; clearTimeout(timer); window.removeEventListener("keydown", keys); };
}

/* ---------- Caça-Toupeira ---------- */
function mole(root, onOver) {
  root.innerHTML = `<div class="gscore">⏱ <b id="gt">20</b>s &nbsp;·&nbsp; 🔨 <b id="gs">0</b></div>
    <div class="holes">${Array.from({ length: 9 }, (_, i) => `<button class="hole" data-i="${i}"><span>🐹</span></button>`).join("")}</div>`;
  const holes = [...root.querySelectorAll(".hole")];
  let score = 0, time = 20, active = -1, stopped = false, popT, hideT, clock;
  const hide = () => { holes.forEach((h) => h.classList.remove("up")); active = -1; };
  const pop = () => {
    if (stopped) return;
    hide();
    let i; do { i = rand(9); } while (i === active);
    active = i; holes[i].classList.add("up");
    clearTimeout(hideT);
    hideT = setTimeout(hide, Math.max(420, 850 - score * 12));
    popT = setTimeout(pop, Math.max(520, 950 - score * 12));
  };
  root.querySelector(".holes").addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".hole");
    if (!h || stopped || +h.dataset.i !== active) return;
    score++; root.querySelector("#gs").textContent = score;
    hide();
  });
  const stop = () => { stopped = true; clearTimeout(popT); clearTimeout(hideT); clearInterval(clock); };
  clock = setInterval(() => {
    time--; root.querySelector("#gt").textContent = time;
    if (time <= 0) { stop(); hide(); onOver(score); }
  }, 1000);
  popT = setTimeout(pop, 500);
  return stop;
}

/* ---------- Voa Passarinho ---------- */
function flappy(root, onOver) {
  root.innerHTML = `<div class="gscore">🏁 <b id="gs">0</b></div><canvas class="gcanvas tall" width="300" height="400"></canvas>`;
  const cv = root.querySelector("canvas"), ctx = cv.getContext("2d");
  const W = 300, H = 400, BX = 70, R = 12, GAP = 120, PW = 46;
  let y = 190, vy = 0, pipes = [], frame = 0, score = 0, started = false, stopped = false, raf;
  const flap = () => { if (stopped) return; started = true; vy = -6; };
  const draw = () => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#5ec3f0"); g.addColorStop(1, "#bfe8ff");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#3aa04a";
    pipes.forEach((p) => { ctx.fillRect(p.x, 0, PW, p.top); ctx.fillRect(p.x, p.top + GAP, PW, H - p.top - GAP); });
    ctx.fillStyle = "#f6d43c"; ctx.beginPath(); ctx.arc(BX, y, R, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(BX + 5, y - 3, 4, 0, 7); ctx.fill();
    ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(BX + 6, y - 3, 1.8, 0, 7); ctx.fill();
    ctx.fillStyle = "#f08a2b"; ctx.fillRect(BX + R - 2, y, 8, 4);
    if (!started) { ctx.fillStyle = "#0008"; ctx.font = "bold 18px sans-serif"; ctx.textAlign = "center"; ctx.fillText("Toque para voar", W / 2, 120); }
  };
  const end = () => { stopped = true; cancelAnimationFrame(raf); onOver(score); };
  const loop = () => {
    if (stopped) return;
    if (started) {
      frame++;
      vy += 0.38; y += vy;
      if (frame % 85 === 1) pipes.push({ x: W, top: 50 + rand(H - GAP - 100), done: false });
      pipes.forEach((p) => { p.x -= 2.2; });
      pipes = pipes.filter((p) => p.x > -PW);
      for (const p of pipes) {
        if (!p.done && p.x + PW < BX - R) { p.done = true; score++; root.querySelector("#gs").textContent = score; }
        if (BX + R > p.x && BX - R < p.x + PW && (y - R < p.top || y + R > p.top + GAP)) return (draw(), end());
      }
      if (y < R || y > H - R) return (draw(), end());
    }
    draw();
    raf = requestAnimationFrame(loop);
  };
  const keys = (e) => { if (e.code === "Space") { e.preventDefault(); flap(); } };
  window.addEventListener("keydown", keys);
  cv.addEventListener("pointerdown", flap);
  loop();
  return () => { stopped = true; cancelAnimationFrame(raf); window.removeEventListener("keydown", keys); };
}
