{
const $ = id => document.getElementById(id);
const GREEN = '#78ff00', START = 40, LIMIT = 100, CAUGHT = 8, ESCAPED = 8;
const stage = $('stage'), brand = $('brand'), canvas = $('game'), ctx = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const decal = document.createElement('canvas'), dc = decal.getContext('2d');
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const brain = {
  past: '', table: {}, trust: [1, 1, 1, 1, 1, 1],
  odds(k) {
    const key = k + this.past.slice(this.past.length - k);
    const c = this.table[key] || (k === 1 ? (this.past.endsWith('L') ? [.5, 1] : [1, .5]) : [0, 0]);
    return (c[1] + .4) / (c[0] + c[1] + .8);
  },
  guess() {
    if (!this.past) return 'R';
    let p = 0, sum = 0;
    this.trust.forEach((t, k) => { if (k <= this.past.length) { p += t * this.odds(k); sum += t; } });
    p /= sum;
    return p === .5 ? pick('LR') : p > .5 ? 'R' : 'L';
  },
  learn(m) {
    const i = m === 'R' ? 1 : 0;
    let sum = 0;
    this.trust = this.trust.map((t, k) => {
      if (k > this.past.length) return t;
      const p = this.odds(k), key = k + this.past.slice(this.past.length - k);
      const c = this.table[key] ||= [0, 0];
      c[0] *= .92; c[1] *= .92; c[i]++;
      return t * (i ? p : 1 - p);
    });
    sum = this.trust.reduce((a, b) => a + b);
    this.trust = this.trust.map(t => t / sum * .94 + .01);
    this.past = (this.past + m).slice(-12);
  }
};

let W = 0, H = 0, D = 1, S = 100, midY = 0, small = 1, lane = 0, laneSize = 40, upper = 0, lower = 0;
let mode = 'idle', bugs = [], rebel = { x: 0, y: 0, f: 0 };
let level = START, moves = 0, caught = 0, streak = 0;
let phase = 'wait', clock = 0, turn = null, queued = null, next = 'R';
let lastMove = 0, tauntOff = 0, shake = 0, intro = 0, ended = 0;
const hero = { x: 0, y: 0, s: 1, face: 0, size: 1 };

function brush(x1, y1, x2, y2, w) {
  const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(3, len / 7 | 0), pts = [];
  const at = (t, o) => pts.push([x1 + Math.cos(a) * t - Math.sin(a) * o, y1 + Math.sin(a) * t + Math.cos(a) * o]);
  for (let i = 0; i <= n; i++) at(len * i / n, -w / 2 + rnd(1.6, -1.6));
  at(len + rnd(5), -w / 4); at(len - 2, 0); at(len + rnd(5), w / 4);
  for (let i = n; i >= 0; i--) at(len * i / n, w / 2 + rnd(1.6, -1.6));
  at(-rnd(5), w / 4); at(2, 0); at(-rnd(5), -w / 4);
  return pts;
}

function sprite(color, step) {
  const c = document.createElement('canvas');
  c.width = c.height = 180;
  const g = c.getContext('2d'), parts = [];
  g.translate(90, 92);
  [-1, 1].forEach(side => {
    [-26, 4, 32].forEach((y, i) => {
      const sway = (i % 2 ? 1 : -1) * side * step * 9, reach = [-24, 2, 26][i];
      const kx = side * 46, ky = y + reach * .45 + sway;
      parts.push(brush(side * 10, y, kx, ky, 10), brush(kx, ky, side * 66, ky + reach + sway * .5, 8));
    });
    parts.push(brush(side * 5, -52, side * 22, -80 + step * 3, 6));
  });
  const body = [[0, -46], [15, -22], [30, 8], [16, 40], [0, 66], [-16, 40], [-30, 8], [-15, -22]].map(p => [p[0] + rnd(2, -2), p[1] + rnd(2, -2)]);
  const head = [[0, -68], [17, -40], [-17, -40]].map(p => [p[0] + rnd(2, -2), p[1] + rnd(2, -2)]);
  parts.push(body, head);
  const trace = p => { g.beginPath(); p.forEach(q => g.lineTo(q[0], q[1])); g.closePath(); };
  g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#000';
  parts.forEach(p => { trace(p); g.stroke(); });
  g.fillStyle = color;
  parts.forEach(p => { trace(p); g.fill(); });
  g.fillStyle = '#000';
  g.beginPath(); g.ellipse(rnd(1, -1), 14, 8, 11, 0, 0, 7); g.fill();
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(-15, -30); g.lineTo(15, -31); g.stroke();
  return c;
}
const steps = [-1, 0, 1, 0];
const white = [0, 1].map(() => steps.map(s => sprite('#fff', s)));
const odd = steps.map(s => sprite(GREEN, s));

function layout() {
  const before = W || 1;
  W = stage.clientWidth; H = stage.clientHeight; D = Math.min(devicePixelRatio || 1, 2);
  for (const c of [canvas, decal]) { c.width = W * D; c.height = H * D; }
  dc.setTransform(D, 0, 0, D, 0, 0);
  S = Math.sqrt(W * H / 62);
  midY = brand.offsetTop;
  small = Math.min(1, W * .43 / brand.offsetWidth);
  upper = midY + brand.offsetHeight / 2;
  lower = $('line').offsetTop;
  laneSize = clamp((lower - upper) * .5, 22, clamp(W * .05, 40, 84));
  lane = (upper + lower) / 2;
  if (mode === 'idle') parade();
  else if (mode === 'lost') ranks();
  else bugs.forEach(b => { b.x *= W / before; home(b); });
}

function makeBug(x, y) {
  return { x, y, a: 0, hx: x, hy: y, tx: x, ty: y, k: rnd(1.25, .75), art: pick(white), f: rnd(4), size: rnd(1.15, .85), seed: rnd(100) };
}
function home(b) {
  const clear = Math.min(brand.offsetWidth * small * .75, W * .4);
  for (let i = 0; i < 12; i++) {
    b.hx = rnd(W); b.hy = rnd(H);
    if (Math.hypot(b.hx - W / 2, b.hy - midY) > clear) break;
  }
}
function parade() {
  const gap = laneSize * 1.35, n = Math.ceil(W / gap) + 2;
  bugs = Array.from({ length: Math.min(n, START) }, (_, i) => {
    const b = makeBug(i * gap - gap, lane);
    b.a = Math.PI / 2; b.size = 1; b.off = rnd(4, -4);
    return b;
  });
  rebel = { x: W * .72, y: lane, f: 0 };
}

function ranks() {
  lower = $('line').offsetTop;
  const room = lower - upper - 16;
  laneSize = clamp(Math.sqrt(W * room / 175), 12, 90);
  const gap = laneSize * 1.35, per = Math.ceil(W / gap) + 2, rows = Math.max(1, Math.round(room / (laneSize * 1.25)));
  while (bugs.length < per * rows) bugs.push(makeBug(rnd(W), rnd(H)));
  bugs.length = per * rows;
  bugs.forEach((b, i) => {
    b.col = i % per; b.row = i / per | 0; b.per = per;
    b.size = 1;
    b.hy = upper + 12 + (b.row + .5) * room / rows;
  });
}

function line(a, b, counting) {
  $('big').textContent = a;
  $('big').className = counting ? 'count' : '';
  $('small').textContent = ' ' + b;
}
function setLevel(v) {
  level = clamp(Math.round(v), 0, LIMIT);
  line(level, level === 1 ? 'bug to fix' : 'bugs to fix', true);
}

function say(text, good, time = 1100) {
  const t = $('taunt');
  t.textContent = text;
  t.className = '';
  void t.offsetWidth;
  t.className = 'on' + (good ? ' good' : '');
  tauntOff = clock + time;
}

const yes = ['Knew it.', 'Of course.', 'Called it.', 'How original.', 'Like everyone.', 'Yawn.', 'Again?', 'Textbook.', 'Mum does that too.', 'Focus group says hi.'];
const no = ['Wait, what?', 'Rude.', 'Not in the data.', 'Excuse me?', 'How.', 'That’s illegal.', 'Ouch.', 'Who does that?', 'Ask first!', 'Splat.'];
let lastLine = '';
function comment(hit) {
  const p = brain.past;
  let line;
  if (hit && /(LLLL|RRRR)$/.test(p)) line = p.endsWith('L') ? 'Left again. Bold.' : 'Right again. Bold.';
  else if (hit && /(LRLRL|RLRLR)$/.test(p)) line = 'Nice metronome.';
  else if (!hit && streak >= 4) line = streak + ' in a row. Freak.';
  else do line = pick(hit ? yes : no); while (line === lastLine);
  lastLine = line;
  say(line, !hit);
}

function splat(x, y, r) {
  dc.fillStyle = GREEN;
  const n = 18, turnBy = rnd(6);
  dc.beginPath();
  for (let i = 0; i < n; i++) {
    const a = turnBy + i / n * Math.PI * 2, l = r * (i % 2 ? rnd(.6, .4) : rnd(1.25, .7));
    dc.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  dc.fill();
  for (let i = 0; i < 7; i++) {
    const a = rnd(7), l = r * rnd(2.4, 1.2), q = r * rnd(.16, .04);
    dc.beginPath(); dc.ellipse(x + Math.cos(a) * l, y + Math.sin(a) * l, q * 2, q, a, 0, 7); dc.fill();
  }
}

const sideX = d => W * (d === 'L' ? .23 : .77);

function begin(dir) {
  mode = 'play';
  moves = caught = streak = 0;
  phase = 'wait'; turn = null; shake = 0;
  dc.clearRect(0, 0, W, H);
  setLevel(START);
  bugs.length = Math.min(bugs.length, START);
  bugs.forEach(b => { b.size = rnd(1.15, .85); home(b); });
  while (bugs.length < START) {
    const b = makeBug(pick([-S, W + S]), rnd(H));
    home(b); bugs.push(b);
  }
  intro = .8;
  queued = dir;
  next = brain.guess();
  say('Go where they don’t.', true, 1000);
}

function press(dir) {
  if (mode === 'idle') return begin(dir);
  if (mode !== 'play') { if (clock - ended > 1100) begin(dir); return; }
  if (intro > 0 || phase !== 'wait') { queued = dir; return; }
  phase = 'rush';
  turn = { t: 0, dir, guess: next, done: false };
  lastMove = clock;
  bugs.forEach(b => {
    const a = rnd(7), r = Math.min(W * .24, H * .36) * Math.sqrt(rnd());
    b.tx = sideX(turn.guess) + Math.cos(a) * r;
    b.ty = midY + Math.sin(a) * r;
  });
}

function impact() {
  const hit = turn.dir === turn.guess;
  turn.done = true;
  moves++;
  brain.learn(turn.dir);
  next = brain.guess();
  if (hit) {
    caught++; streak = 0;
    setLevel(level + CAUGHT);
    while (bugs.length < level) {
      const b = makeBug(sideX(turn.dir) + rnd(40, -40), midY + rnd(40, -40));
      home(b); b.tx = b.x + rnd(90, -90); b.ty = b.y + rnd(90, -90);
      bugs.push(b);
    }
  } else {
    streak++;
    setLevel(level - ESCAPED - (streak >= 3 ? 2 : 0));
    while (bugs.length > level) {
      const b = bugs.splice(Math.random() * bugs.length | 0, 1)[0];
      splat(b.x, b.y, S * rnd(.5, .28));
    }
  }
  if (!calm.matches) shake = 1;
  comment(hit);
  if (level >= LIMIT) finish('lost');
  else if (level <= 0) finish('won');
}

function finish(kind) {
  mode = kind;
  ended = clock;
  phase = 'wait'; turn = queued = null;
  line(moves ? `They saw ${caught} of your ${moves} moves coming.` : 'You did nothing. So does everyone.', 'Left or right to go again.');
  say(kind === 'lost' ? 'You’re mainstream.' : 'Bug fixed.', kind === 'won', Infinity);
  if (kind === 'lost') ranks();
  else { rebel.x = W + laneSize * 2; }
}

function pose(dt) {
  const goal = mode === 'play' ? small : 1, m = calm.matches ? 1 : 1 - Math.exp(-dt * 9);
  hero.size += (goal - hero.size) * m;
  if (phase !== 'rush') { hero.x -= hero.x * m; hero.y -= hero.y * m; hero.face -= hero.face * m; hero.s += (1 - hero.s) * m; }
  brand.style.transform = `translate(-50%,-50%) translate(${hero.x.toFixed(2)}px,${hero.y.toFixed(2)}px) rotate(${hero.face.toFixed(4)}rad) scale(${(hero.s * hero.size).toFixed(4)})`;
  brand.classList.toggle('under', phase === 'rush' && turn.done && turn.dir === turn.guess);
}

function stroll(dt) {
  rebel.x -= laneSize * 1.2 * dt; rebel.f += dt * 11;
  if (rebel.x < -laneSize * 2) rebel.x = W + laneSize * 2;
  rebel.y = lane;
}

function update(dt) {
  if (mode === 'idle') {
    if (calm.matches) return;
    const gap = laneSize * 1.35, span = bugs.length * gap, v = laneSize * .9;
    stroll(dt);
    bugs.forEach((b, i) => {
      b.x += v * dt; b.f += dt * 8;
      if (b.x > span - gap) b.x -= span;
      const near = Math.max(0, 1 - Math.abs(b.x - rebel.x) / (laneSize * 1.7));
      const goal = lane + b.off + (i % 2 ? 1 : -1) * near * laneSize * .75;
      b.y += (goal - b.y) * Math.min(1, dt * 9);
    });
    return;
  }
  if (mode === 'won') { if (!calm.matches) stroll(dt); return; }
  if (mode === 'lost') {
    const gap = laneSize * 1.35, shift = calm.matches ? 0 : clock / 1000 * laneSize * .8;
    bugs.forEach(b => {
      const span = b.per * gap, x = (b.col * gap + shift + (b.row % 2) * gap / 2) % span - gap;
      const m = 1 - Math.exp(-dt * 7);
      b.x = Math.abs(x - b.x) > W * .8 ? x : b.x + (x - b.x) * m;
      b.y += (b.hy - b.y) * m;
      b.a += (Math.PI / 2 - Math.atan2(Math.sin(b.a), Math.cos(b.a))) * m;
      b.a = Math.atan2(Math.sin(b.a), Math.cos(b.a));
      b.f += dt * 8;
    });
    return;
  }
  if (intro > 0) {
    intro -= dt;
    lastMove = clock;
  } else if (phase === 'rush') {
    turn.t += dt;
    const x = sideX(turn.dir) - W / 2, out = clamp(turn.t / .13, 0, 1), back = clamp((turn.t - .34) / .12, 0, 1);
    const go = (1 - (1 - out) ** 3) * (1 - back * back);
    hero.x = x * go;
    hero.y = -Math.sin(out * Math.PI) * H * .05;
    hero.s = 1 + Math.sin(out * Math.PI) * .12;
    hero.face = (turn.dir === 'L' ? -1 : 1) * .14 * go;
    if (!turn.done && turn.t > .17) impact();
    if (turn && turn.t > .47) phase = 'wait';
  } else {
    if (queued) { const q = queued; queued = null; press(q); }
    else if (clock - lastMove > 5000) {
      lastMove = clock - 3600;
      setLevel(level + 2);
      while (bugs.length < level) { const b = makeBug(pick([-S, W + S]), rnd(H)); home(b); bugs.push(b); }
      say('Waiting. Like everyone.', false);
      if (level >= LIMIT) return finish('lost');
    }
  }
  bugs.forEach(b => {
    const rush = phase === 'rush', k = (rush ? 13 : 5) * b.k;
    const s = clock / 1000 + b.seed;
    const tx = rush ? b.tx : b.hx + Math.sin(s * .9) * S * .5, ty = rush ? b.ty : b.hy + Math.cos(s * .7) * S * .5;
    const m = 1 - Math.exp(-k * dt), dx = (tx - b.x) * m, dy = (ty - b.y) * m, sp = Math.hypot(dx, dy);
    b.x += dx; b.y += dy;
    b.f += Math.min(sp * .25, .6) + dt * 3;
    if (sp > .15) {
      let d = Math.atan2(dy, dx) + Math.PI / 2 - b.a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      b.a += d * Math.min(1, dt * (rush ? 22 : 7));
    }
  });
  shake *= Math.exp(-dt * 11);
}

function put(img, x, y, a, size) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function draw() {
  ctx.setTransform(D, 0, 0, D, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (mode === 'play') ctx.translate(rnd(16, -16) * shake, rnd(16, -16) * shake);
  if (mode === 'play' || mode === 'won') ctx.drawImage(decal, 0, 0, W, H);
  if (mode !== 'won') {
    const size = mode === 'play' ? S * (.72 + .75 * level / LIMIT) : laneSize * 1.45;
    bugs.forEach(b => put(b.art[(b.f | 0) % 4], b.x, b.y, b.a, size * b.size));
  }
  if (mode === 'idle' || mode === 'won') put(odd[(rebel.f | 0) % 4], rebel.x, rebel.y, -Math.PI / 2, laneSize * 1.7);
}

let last = 0;
function frame(t) {
  const dt = Math.min(.04, (t - last) / 1000 || 0);
  last = t;
  clock += dt * 1000;
  if (clock > tauntOff) $('taunt').className = '';
  update(dt); pose(dt); draw();
  requestAnimationFrame(frame);
}

stage.addEventListener('pointerdown', e => {
  if (e.button) return;
  press(e.clientX < W / 2 ? 'L' : 'R');
});
[['left', 'L'], ['right', 'R']].forEach(([id, d]) => $(id).addEventListener('click', e => { if (!e.detail) press(d); }));
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const d = k === 'arrowleft' || k === 'a' ? 'L' : k === 'arrowright' || k === 'd' ? 'R' : null;
  if (d) { e.preventDefault(); press(d); }
});
document.addEventListener('visibilitychange', () => { last = performance.now(); });

line('Left or right?', 'The bugs bet they already know.');
new ResizeObserver(layout).observe(stage);
layout();
document.fonts?.ready.then(() => { if (mode === 'idle') layout(); });
requestAnimationFrame(frame);
}
