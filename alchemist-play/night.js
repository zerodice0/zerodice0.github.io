import { createDay } from './day.js';

(() => {

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
// 네 언어의 페이지가 이 폴더의 그림과 소리를 함께 쓰므로 주소는 이 파일을 기준으로 잡는다
const BASE = new URL('./', import.meta.url).href;
/** 움직임을 줄였거나, 검색 수집기처럼 세로로 아주 긴 화면이면 모든 글이 펼쳐진 정지판을 쓴다. */
const plain = matchMedia('(prefers-reduced-motion: reduce), (max-aspect-ratio: 1/3)');
if (plain.matches || !window.createImageBitmap || !window.ResizeObserver) { root.classList.remove('live'); return; }

const night = $('night'), stage = $('stage'), canvas = $('room');
let ctx = canvas.getContext('2d', { alpha: false });
if (!ctx) { root.classList.remove('live'); return; }
root.classList.add('live');

/* ---------- 수학 ---------- */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, k) => a + (b - a) * k;
const seg = (v, a, b) => clamp((v - a) / (b - a));
const smooth = (k) => k * k * (3 - 2 * k);
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
/** 열쇠 값 [[시간, 값…]…] 사이를 잇는다. 결과는 out에 쓴다. */
function track(keys, t, out, curve) {
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const a = keys[i - 1], b = keys[i];
  const k = curve(seg(t, a[0], b[0]));
  for (let n = 1; n < a.length; n++) out[n - 1] = mix(a[n], b[n], k);
  return out;
}

/* ---------- 대본: 시간 단위는 화면 높이 하나 ---------- */
const DAY = 4; // 낮과 작업실이 차지하는 길이. 그 뒤의 밤은 모두 이만큼 밀린다
const END = 7 + DAY;
const MATCH_IN = DAY + 3.56, FLY = DAY + 4.02, FIRE = DAY + 4.3;
const BURN = [DAY + 4.35, DAY + 6.2];
const BITES = [0.64, 0.98, 1.2, 1.52, 1.7, 1.86];
const TOSSES = [1.08, 1.6];
const ARRIVE = [-1, 0.8, 1.34, 1.42, 1.5];
const RETURN = [3.22, 3.27, 3.32, 3.37, 3.43].map((t) => t + DAY);
const LEAVE = 2.02;
const FALL = [0.12, 0.26, 0.36, 0.46, 0.6].map((b) => mix(BURN[0], BURN[1], b));
const COIL = DAY + 3.12;
// 창으로 들어가기, 컷인, 작업실로, 재료 떨어뜨리기, 빛 모으기, 다시 밤으로
const ACT = { portal: [2.42, 2.98], cut: [5.1, 5.46], shop: [5.6, 5.86], drop: 5.94, gather: [6.6, 6.84], night: [6.92, 7.1] };
const CLOCK = [[0, 1400], [0.5, 1403], [1.95, 1790], [2.42, 1795], [2.98, 1980], [5.6, 2450], [6.92, 2755], [DAY + 3.05, 2760], [BURN[0], 2760], [BURN[1], 3240], [END, 3240]];
const LINES = {
  bar: [-1, 0.06], title: [-1, 0.5], two: [0.86, 1.3], five: [1.5, 1.92], dawn: [2.06, 2.5], go: [2.56, 3.02], craft: [5.84, 6.66],
  made: [DAY + 3.1, DAY + 3.5], day1: [DAY + 6.12, DAY + 6.58], nights: [DAY + 6.58, 99], moons: [DAY + 6.12, 99], end: [DAY + 6.4, 99],
};

/* ---------- 그림 ---------- */
let art = null, W = 900, H = 1800;

/** 통신이 잠깐 끊긴 것은 기다렸다가 다시 받는다. */
async function grab(url) {
  for (let left = 3; ; ) {
    try {
      const res = await fetch(new URL(url, BASE));
      if (!res.ok) throw new Error(url + ' ' + res.status);
      return await res.blob();
    } catch (err) {
      if (!--left) throw err;
      await new Promise((go) => setTimeout(go, 1200));
    }
  }
}
async function bitmap(file) {
  const im = await createImageBitmap(await grab('art/' + file)), c = document.createElement('canvas'); // 비트맵은 한동안 안 쓰면 그래픽 메모리에서 밀려나 다시 올리느라 멈칫한다
  c.width = im.width; c.height = im.height;
  c.getContext('2d').drawImage(im, 0, 0);
  im.close();
  return c;
}

/* 큰 그림을 한 번에 풀어 GPU로 올리면 그 화면이 멈칫한다. 일꾼이 띠로 잘라 주면 한 화면에 조금씩 올린다. */
const worker = new Worker(new URL('decode.js', BASE));
const asked = new Map(), uploads = [], urgent = []; // urgent: 지금 화면에 이어질 타는 그림은 배경판보다 먼저 올린다
let asks = 0;
worker.onmessage = ({ data }) => {
  const job = asked.get(data.id);
  asked.delete(data.id);
  if (data.error) job.fail(new Error(data.error));
  else if (data.size !== undefined) job.done(); // 받아만 두었다
  else if (!data.cut) job.fail(new Error('조각이 오지 않았다'));
  else {
    if (job.idle?.()) { for (const im of data.cut) im.close(); job.done(null); return; } // 그 장면을 이미 지나갔다
    const to = job.to || document.createElement('canvas');
    if (to.width !== data.width || to.height !== data.height) { to.width = data.width; to.height = data.height; }
    const g = to.getContext('2d'), last = data.cut.length - 1;
    g.globalCompositeOperation = 'copy';
    data.cut.forEach((im, i) => (job.first ? urgent : uploads).push({ g, im, idle: job.idle, y: i * data.step, done: i === last ? () => job.done(to) : null }));
  }
};
const waiting = []; // 풀기를 기다리는 그림. 한꺼번에 풀면 올리기 전 그림이 메모리에 쌓이므로 몇 장씩만 맡긴다
let working = 0;
const ask = (file, strips, { to, scale, idle, first } = {}) => new Promise((done, fail) => {
  const post = () => {
    asked.set(++asks, { done, fail, to, idle, first });
    worker.postMessage({ id: asks, file: new URL('art/' + file, BASE).href, strips, scale });
  };
  if (!strips || first) return post();
  const leave = (then) => (value) => { working--; then(value); hire(); };
  [done, fail] = [leave(done), leave(fail)];
  waiting.push({ post, done, idle });
  hire();
});
function hire() {
  while (working < (view.wide ? 10 : 5) && waiting.length) {
    const { post, done, idle } = waiting.shift();
    working++;
    if (idle?.()) return done(null);
    post();
  }
}
const dab = document.createElement('canvas').getContext('2d');
const PER_FRAME = 280000; // 한 화면에 올리는 픽셀 수(약 1.1MB)
function pump() {
  for (let i = uploads.length; i--;) if (uploads[i].idle?.()) { // 이미 지나간 장면의 것은 기다리지 않고 버린다
    const [{ im, done }] = uploads.splice(i, 1);
    im.close(); done?.();
  }
  const most = view.wide ? PER_FRAME * 2 : PER_FRAME; // 넓은 판은 크지만 그런 화면의 기기는 여유가 있다
  for (let sum = 0, line; (line = urgent.length ? urgent : uploads).length && (!sum || sum + line[0].im.width * line[0].im.height <= most);) {
    const { g, im, y, done, idle } = line.shift();
    if (idle?.()) { im.close(); done?.(); continue; }
    sum += im.width * im.height;
    g.save();
    g.beginPath(); g.rect(0, y, im.width, im.height); g.clip();
    g.drawImage(im, 0, y);
    g.restore();
    im.close();
    dab.drawImage(g.canvas, 0, y, 1, 1, 0, 0, 1, 1); // 미뤄 두지 않고 지금 올리게 한다. 안 그러면 처음 보이는 순간에 몰린다
    done?.();
  }
}

/** 넓은 배경에 얹을 그림의 왼쪽과 오른쪽 끝을 녹인다. edge는 그림 좌표로 잰 [왼쪽, 오른쪽] 폭. */
function melt(c, cols, [left, right], width) {
  const g = c.getContext('2d'), cell = c.width / cols, k = cell / width;
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < cols; i++) for (const [x0, x1] of [[i * cell, i * cell + left * k], [(i + 1) * cell, (i + 1) * cell - right * k]]) {
    const f = g.createLinearGradient(x0, 0, x1, 0);
    f.addColorStop(0, '#000'); f.addColorStop(0.15, '#000d'); f.addColorStop(0.5, '#0008'); f.addColorStop(0.85, '#0002'); f.addColorStop(1, '#0000');
    g.fillStyle = f;
    g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), c.height);
  }
  g.globalCompositeOperation = 'copy';
}

/** 아래로 이어 붙일 그림의 위쪽 끝을 녹여 이음매를 숨긴다. */
function dissolve(c, part) {
  const g = c.getContext('2d'), h = c.height * part, f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, '#000'); f.addColorStop(1, '#0000');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = f;
  g.fillRect(0, 0, c.width, h);
  g.globalCompositeOperation = 'copy';
}

/** 낱장이나 시트를 같은 방식으로 꺼내 그린다. */
class Clip {
  constructor(def) {
    Object.assign(this, def);
    this.count = def.count || def.files.length;
    this.list = this.sheet ? [this.sheet] : this.files;
    this.images = [];
    this.ready = false;
    this.wait = 0; // 받지 못했으면 이때까지 쉬었다가 다시 받는다
    if (def.side) this.side = new Clip(def.side);
    if (def.looks) for (const k in this.looks = { ...def.looks }) this.looks[k] = new Clip({ ...def, looks: null, sheet: def.looks[k] }); // 빛만 다른 같은 그림
    if (def.blink) this.blink = new Clip({ fps: 1, ...def.blink });
  }
  use(images) {
    const im = images[0];
    this.images = images;
    this.w = this.sheet ? im.width / this.grid[0] : im.width;
    this.h = this.sheet ? im.height / this.grid[1] : im.height;
    this.ready = true;
  }
  /** 작은 그림: 바로 받는다. */
  async load() { this.use(await Promise.all(this.list.map(bitmap))); }
  /** 큰 그림: 띠로 나눠 올리고, 쓸 일이 없는 시간대에는 치운다. 더 크게 필요해지면 새로 푼 뒤에 바꿔 끼운다. */
  async hold(scale = 1, soft = false) {
    if (this.job || performance.now() < this.wait || (this.ready && soft === this.soft && scale <= this.got * 1.15)) return;
    const job = this.job = {}, images = []; // 그사이 치웠다가 다시 부르면 새 일로 친다
    if (soft) this.side?.hold(scale);
    try {
      if (this.blink && !this.blink.ready) await this.blink.load();
      await Promise.all(this.list.map(async (f, i) => { images[i] = await ask(f, 4, { scale, idle: () => this.job !== job }); }));
    } catch (err) {
      if (this.job === job) { this.job = null; this.wait = performance.now() + 3000; }
      for (const c of images) if (c) c.width = c.height = 0;
      console.warn(err);
      return;
    }
    if (this.job !== job || images.includes(null)) { for (const c of images) if (c) c.width = c.height = 0; return; }
    if (soft && this.edge) for (const c of images) melt(c, this.grid?.[0] || 1, this.edge, this.rect[2] * W);
    if (this.fade) for (const c of images) dissolve(c, this.fade);
    this.job = null;
    const old = this.images;
    this.got = scale; this.soft = soft;
    this.use(images);
    for (const c of old) c.width = c.height = 0;
  }
  drop() {
    this.job = null;
    this.side?.drop();
    if (!this.ready) return;
    this.ready = false;
    for (const c of this.images) c.width = c.height = 0;
    this.images = [];
  }
  draw(i, x, y, w, h) {
    i = clamp(i | 0, 0, this.count - 1);
    if (this.sheet) {
      ctx.drawImage(this.images[0], i % this.grid[0] * this.w + 0.75, (i / this.grid[0] | 0) * this.h + 0.75, this.w - 1.5, this.h - 1.5, x, y, w, h); // 이웃 칸이 번지지 않게 조금 안쪽을 쓴다
    } else ctx.drawImage(this.images[i], x, y, w, h);
  }
  drawRect(i) {
    const r = this.rect;
    if (this.side?.ready && view.wide) this.side.drawRect(i); // 좁은 화면에서는 잘려 나가던 이불 끝
    this.draw(i, r[0] * W, r[1] * H, r[2] * W, r[3] * H);
  }
  /** 반복은 이웃한 두 장을 섞어 숨결을 잇는다. 눈을 감을 때는 같은 장의 눈 조각을 덮는다. */
  loopAt(sec, shut, over = 1) {
    if (!this.ready) return;
    const at = sec * this.fps % this.count, i = at | 0, n = (i + 1) % this.count;
    for (const c of shut && this.blink?.ready ? [this, this.blink] : [this]) {
      ctx.globalAlpha = over; c.drawRect(i);
      ctx.globalAlpha = over * (at - i); c.drawRect(n);
    }
    ctx.globalAlpha = 1;
  }
}
/** 시간대마다 쓸 그림만 풀어 둔다: 이름, [언제부터, 언제까지]…, 크기 배율. 나머지는 압축본만 들고 있다. */
const CAST = [
  ['awake', 0.8, [-1, 1.5], [6.2, DAY + 4.6]], ['bite', 0.67, [-1, 1.94], [6.8, DAY + 4.35]], ['toss', 0.62, [0.7, 1.7], [7.3, DAY + 4.35]],
  ['tired', 0.78, [1.2, 2.25]], ['dawn', 0.78, [1.6, 2.95]], ['sleep', 0.86, [DAY + 5.3, 99]],
];
const shelf = [];
function stock() {
  for (const [name, scale, ...spans] of CAST) if (art.clips[name]) shelf.push({ what: art.clips[name], scale, spans });
  shelf.push({ what: backs.night, scale: 1, spans: [[-1, 3], [5.95, DAY + 5]] }, { what: backs.dawn, scale: 1, spans: [[1.3, 3]], wide: [[1.3, 3], [DAY + 4.6, 99]] }, { what: backs.lit, scale: 1, spans: [], wide: [[DAY + 3.5, DAY + 6.2]] }, { what: backs.early, scale: 1.7, spans: [], wide: [[DAY + 5, DAY + 6.5]] }, { what: backs.late, scale: 1.7, spans: [], wide: [[DAY + 5, DAY + 6.5]] }, { what: reel, scale: 1, spans: [[DAY + 3.5, 99]] });
  for (const k in floors) shelf.unshift({ what: floors[k], scale: 1, get spans() { return low ? [[DAY + 3.5, 99]] : []; } });
  shelf.push(...day.stock());
}
function cast(t) {
  const sharp = view.s0 * view.dpr * 1.05;
  for (const { what, scale, spans, wide } of shelf) {
    if ((view.wide && wide || spans).some(([a, b]) => t >= a && t < b)) what.hold(Math.min(1, sharp * scale), view.wide);
    else what.drop();
  }
}

/** 가운데 그림만 있을 때 양옆을 벽 색으로 부드럽게 메운다. */
function blank(color, l, r) {
  for (const [out, edge, inner] of [[l, 0, 170], [r, W, W - 170]]) {
    const g = ctx.createLinearGradient(edge, 0, inner, 0);
    g.addColorStop(0, color); g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(out, inner), 0, Math.abs(inner - out), H);
  }
}

/** 배경판. 좁은 화면용 한 장과, 화면이 넓을 때만 받는 옆으로 넓은 한 장. 바뀌는 동안에는 가진 것을 쓴다. */
class Back {
  constructor(file, wide, rect, wall = '#14304a') {
    this.wall = wall;
    this.slim = file && new Clip({ files: [file], rect: [0, 0, 1, 1] });
    this.broad = wide && new Clip({ files: [wide], rect: [0, 0, 1, 1] });
    this.rect = rect;
  }
  get list() { return view.wide && this.broad ? this.broad.list : this.slim ? this.slim.list : []; }
  get ready() { return !!(this.slim?.ready || this.broad?.ready); }
  /** 지금 그릴 그림. */
  get now() { return this.broad?.ready ? this.broad : this.slim; }
  hold(scale) {
    const [use, other] = view.wide && this.broad ? [this.broad, this.slim] : [this.slim, this.broad];
    use?.hold(scale);
    if (use?.ready) other?.drop();
  }
  drop() { this.slim?.drop(); this.broad?.drop(); }
  draw(alpha = 1) {
    if (!this.ready) return false;
    ctx.globalAlpha = alpha;
    if (this.broad?.ready) this.broad.draw(0, ...this.rect);
    else {
      const im = this.slim.images[0], [l, r] = view.span;
      ctx.drawImage(im, 0, 0, W, H);
      if (r - l > W + 20) blank(this.wall, l, r); // 넓은 판을 받는 잠깐은 벽 색으로 둔다
    }
    ctx.globalAlpha = 1;
    return true;
  }
}
const backs = {};
/** 침대 앞 방바닥. 방 그림 아래에 이어 붙이며, 카메라가 내려가는 동안에만 보인다. */
const floors = {};
class Floor {
  constructor(name) {
    const of = (def) => new Clip({ files: [def.plates[name]], rect: def.rect, fade: 55 / def.rect[3] }); // 위 55px이 방 그림과 겹친다
    this.slim = of(art.below); this.broad = of(art.wide.below);
  }
  get now() { return view.wide ? this.broad : this.slim; }
  get list() { return this.now.list; }
  get ready() { return this.now.ready; }
  hold(scale) { this.now.hold(scale); (view.wide ? this.slim : this.broad).drop(); }
  drop() { this.slim.drop(); this.broad.drop(); }
  draw(alpha) { ctx.globalAlpha = alpha; this.now.draw(0, ...this.now.rect); ctx.globalAlpha = 1; }
}

/** 아직 받지 못한 장면의 밑그림. 아주 작은 그림을 화면 가득 늘려 흐릿하게 보여 준다. 바탕이 비면 앞 화면이 그대로 남아 번진다. */
const ROUGH = { night: 0, dawn: 1, trip: 2, shop: 5, light: 6, morning: 7 }, roughs = {}; // trip은 길의 세 장소가 이어진다
function rough(name, alpha = 1, step = 0) {
  const im = view.w < view.h ? roughs.tall : roughs.wide, { width: w, height: h } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  if (im) {
    if (name === 'dawn') ctx.setTransform(...closer());
    const cell = im.width / 8, k = Math.max(w / cell, h / im.height), cw = w / k, ch = h / k;
    ctx.drawImage(im, (ROUGH[name] + step) * cell + (cell - cw) / 2, (im.height - ch) / 2, cw, ch, 0, 0, w, h);
  } else { ctx.fillStyle = '#14304a'; ctx.fillRect(0, 0, w, h); }
  ctx.globalAlpha = 1;
  world();
}

/** 타 들어가는 연속 그림. 압축본은 모두 들고, 풀어 둔 그림은 지금 둘레와 몇 장만 남긴다. */
const EDGE = [50, 26]; // 방 조각을 넓은 배경에 녹이는 폭
class Reel {
  constructor(def) {
    this.def = def;
    this.n = def.files.length;
    this.have = new Set();
    this.open = new Map();
    this.busy = new Set();
    this.spare = [];
    this.on = false;
  }
  async load() {
    const order = [0, this.n - 1];
    for (const step of [12, 6, 3, 1]) for (let i = 0; i < this.n; i += step) if (!order.includes(i)) order.push(i);
    const next = async () => { while (order.length) { const i = order.shift(); await ask(this.def.files[i], 0); this.have.add(i); } };
    await Promise.all([next(), next(), next()]);
  }
  hold(scale, soft) {
    this.soft = soft; // 가장자리를 녹일지가 바뀌면 하나씩 새로 풀어 바꾼다
    this.on = true;
  }
  drop() {
    if (!this.on) return;
    this.on = false;
    for (const im of [...this.open.values(), ...this.spare]) im.width = im.height = 0;
    this.open.clear();
    this.spare = [];
  }
  /** 방 전체를 빈틈없이 덮는지. */
  get solid() { return this.open.size > 0 && (view.wide || ![...this.open.values()].some((im) => im.soft)); }
  keep(i) { return i === 0 || i === this.n - 1 || i % 12 === 0; }
  async decode(i) {
    if (!this.have.has(i) || this.open.get(i)?.soft === this.soft || this.busy.has(i)) return;
    this.busy.add(i);
    const soft = this.soft;
    let im;
    try { im = await ask(this.def.files[i], 6, { to: this.spare.pop(), idle: () => !this.on, first: true }); }
    catch (err) { console.warn(err); setTimeout(() => this.busy.delete(i), 3000); return; }
    this.busy.delete(i);
    if (!im) return;
    if (!this.on || soft !== this.soft) { im.width = im.height = 0; return; }
    if (soft) melt(im, 1, EDGE, W);
    im.soft = soft;
    const old = this.open.get(i);
    this.open.set(i, im);
    if (old) old.width = old.height = 0;
  }
  around(pos) {
    if (!this.on) return;
    const c = Math.round(pos), keep = (i) => pos > 0.5 && this.keep(i); // 띄엄띄엄 들고 있을 장은 타기 시작한 뒤에 푼다
    for (const [i, im] of this.open) if (Math.abs(i - c) > 4 && !keep(i)) { this.open.delete(i); if (this.spare.length < 2) this.spare.push(im); else im.width = im.height = 0; }
    for (let d = 0; d <= 3; d++) for (const i of [c + d, c - d]) if (i >= 0 && i < this.n && this.busy.size < 2) this.decode(i);
    for (let i = 0; i < this.n && this.busy.size < 2; i++) if (keep(i)) this.decode(i);
  }
  /** 준비된 앞뒤 두 장을 섞는다. 빨리 넘겨 사이가 비어도 끊기지 않는다. */
  draw(pos, alpha, breath) {
    let a = -1, b = this.n;
    for (const i of this.open.keys()) { if (i <= pos && i > a) a = i; if (i > pos && i < b) b = i; }
    if (a < 0 && b === this.n) return false;
    if (a < 0) a = b;
    ctx.globalAlpha = alpha;
    swell(this.open.get(a), breath);
    const k = (pos - a) / (b - a);
    if (b < this.n && b !== a && k > 0.01) { ctx.globalAlpha = alpha * k; swell(this.open.get(b), breath); }
    ctx.globalAlpha = 1;
    return true;
  }
}
/** 스크롤을 멈춰도 숨을 쉬게, 몸이 있는 높이만 가로 띠로 나눠 조금 부풀린다. */
const CHEST = [0.49, 0.725], RIBS = 18;
// 개구리가 앉는 이불의 윤곽. 창문 앞으로 솟은 윗부분이라 가로 띠로는 부풀릴 수 없어 따로 들어 올린다
const QUILT = [[0, 1150], [6, 1125], [12, 1090], [25, 1045], [39, 1000], [65, 975], [95, 971], [114, 950], [134, 915], [155, 886], [185, 865], [220, 847], [260, 835], [300, 825], [330, 822], [370, 826], [400, 835], [408, 826], [425, 825], [447, 842], [457, 860], [456, 885], [440, 930], [417, 1000], [407, 1060], [406, 1100], [411, 1150]];
const CREST = 822, HEM = 1150;
const lift = (y, up) => y - story.rise * Math.cos((y - CREST) / (HEM - CREST) * Math.PI / 2) ** 2 - up * Math.sin(clamp((y / H - CHEST[0]) / (CHEST[1] - CHEST[0])) * Math.PI) ** 2;
/** 이불 안쪽에만 그리게 한다. */
function onQuilt(up = 0) {
  ctx.beginPath();
  for (const [x, y] of QUILT) ctx.lineTo(x, lift(y, up));
  ctx.clip();
}
function drape(im, up) {
  const top = CREST, end = HEM, n = 24, at = (y) => lift(y, up);
  ctx.save();
  onQuilt(up);
  const k = im.height / H, w = 460 * im.width / W;
  for (let i = 0; i < n; i++) {
    const a = mix(top - 4, end, i / n), b = mix(top - 4, end, (i + 1) / n);
    ctx.drawImage(im, 0, a * k, w, (b - a) * k, 0, at(a), 460, at(b) - at(a) + 0.6);
  }
  ctx.restore();
}
function swell(im, up) {
  lungs(im, up);
  if (story.rise > 0.2) drape(im, up);
}
function lungs(im, up) {
  if (Math.abs(up) < 0.2) { ctx.drawImage(im, 0, 0, W, H); return; }
  const part = (from, to, y0, y1) => ctx.drawImage(im, 0, from * im.height, im.width, (to - from) * im.height, 0, y0, W, y1 - y0 + 0.6);
  const lift = (i) => { const k = i / RIBS; return (CHEST[0] + (CHEST[1] - CHEST[0]) * k) * H - up * Math.sin(k * Math.PI) ** 2; };
  const src = (i) => CHEST[0] + (CHEST[1] - CHEST[0]) * i / RIBS;
  part(0, CHEST[0], 0, CHEST[0] * H);
  for (let i = 0; i < RIBS; i++) part(src(i), src(i + 1), lift(i), lift(i + 1));
  part(CHEST[1], 1, CHEST[1] * H, H);
}

function paint(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  fn(c.getContext('2d'), size);
  return c;
}
const glow = (stops) => paint(256, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [at, color] of stops) r.addColorStop(at, color);
  g.fillStyle = r;
  g.fillRect(0, 0, s, s);
});
const warm = glow([[0, 'rgba(255,214,140,1)'], [0.18, 'rgba(255,160,70,.6)'], [0.5, 'rgba(240,110,40,.18)'], [1, 'rgba(220,80,20,0)']]);
const hot = glow([[0, 'rgba(255,255,235,1)'], [0.25, 'rgba(255,225,150,.75)'], [1, 'rgba(255,170,60,0)']]);
/** 연기 한 덩어리: 작은 원을 여러 번 겹쳐 가장자리를 흩뜨린다. */
const smokeTex = [0, 1, 2].map(() => paint(160, (g, s) => {
  for (let i = 0; i < 46; i++) {
    const a = rnd(0, TAU), d = Math.pow(Math.random(), 0.7) * s * 0.27, r = rnd(s * 0.08, s * 0.2);
    const x = s / 2 + Math.cos(a) * d, y = s / 2 + Math.sin(a) * d * 0.8;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(232,237,244,.18)');
    f.addColorStop(1, 'rgba(226,232,240,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}));

/* ---------- 소리 ---------- */
const HITS = ['bite', 'pound', 'pick', 'cutin', 'made', 'place', 'strike', 'ignite', 'tap', 'perch', 'lash', 'gulp', 'chime'];
const TUNE = [0.4, 26]; // 곡의 처음과 끝. 파일 앞뒤에 이어지는 구간이 더 붙어 있어 압축할 때 생긴 빈틈이 들리지 않는다
const sound = {
  on: false, ac: null, buf: {}, at: {}, recent: [], calm: 0,
  async toggle() {
    this.on = !this.on;
    $('sound').setAttribute('aria-pressed', this.on);
    $('sound').setAttribute('aria-label', $('sound').dataset[this.on ? 'off' : 'on']);
    if (!this.ac) this.open();
    const g = this.out.gain, now = this.ac.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(this.on ? 0 : g.value, now);
    g.linearRampToValueAtTime(this.on ? 1 : 0, now + (this.on ? 0.6 : 0.15));
    if (this.on) this.ac.resume();
    else setTimeout(() => { if (!this.on) this.ac.suspend(); }, 180);
  },
  open() {
    this.ac = new AudioContext();
    this.out = this.ac.createGain();
    const cap = this.ac.createDynamicsCompressor(); // 한꺼번에 울려도 찢어지지 않게
    cap.threshold.value = -6; cap.knee.value = 4; cap.ratio.value = 14; cap.attack.value = 0.002; cap.release.value = 0.12;
    const trim = this.ac.createGain(); // 압축기가 스스로 키운 만큼 되돌린다
    trim.gain.value = 0.73;
    this.out.connect(cap).connect(trim).connect(this.ac.destination);
    const load = async (name) => { this.buf[name] = await this.ac.decodeAudioData(await (await grab(`sound/${name}.m4a`)).arrayBuffer()); };
    load('music').then(() => {
      const src = this.ac.createBufferSource(), g = this.ac.createGain(), now = this.ac.currentTime;
      src.buffer = this.buf.music;
      src.loop = true;
      [src.loopStart, src.loopEnd] = TUNE;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(1, now + 0.6);
      src.connect(g).connect(this.out);
      src.start(now, TUNE[0]);
    }).catch(console.warn);
    for (const name of HITS) load(name).catch(console.warn);
  },
  /** 빠르게 넘기는 동안과 그 직후에는 타격음을 내지 않는다. */
  hush() { if (this.ac) this.calm = this.ac.currentTime + 0.4; },
  play(name, gain = 1) {
    if (!this.on || !this.buf[name] || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;
    this.recent = this.recent.filter((at) => now - at < 0.6);
    if (now < this.calm || now - this.at[name] < 0.06 || this.recent.length > 3) return;
    this.at[name] = now;
    this.recent.push(now);
    const src = this.ac.createBufferSource(), g = this.ac.createGain();
    src.buffer = this.buf[name];
    src.playbackRate.value = rnd(0.94, 1.06);
    g.gain.value = gain;
    src.connect(g).connect(this.out);
    src.start();
  },
};
const buzzPhone = (pattern) => { if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern); };

/* ---------- 화면과 카메라 ---------- */
const view = { w: 0, h: 0, safeH: 0, dpr: 1, s0: 1, ox: 0, oy: 0, s: 1, x: 0, y: 0, p: 0, wide: false, span: [0, 900] };
const PIXELS = 5.2e6; // 캔버스 픽셀 수의 상한(1440×900 2배 화면)
let unit = 844; // 시간 1에 해당하는 스크롤 거리
/** 그림의 가로 자리 at(0~900)을 화면 폭의 place에 놓을 때의 왼쪽 끝. 좁은 화면에서는 가운데 그대로다. */
const lay = (at, place) => mix(0.5, place, view.p) * view.w - mix(W / 2, at, view.p) * view.s0;
/** 세로는 거의 그대로 두고 옆으로 더 보여 준다. 기기를 나누지 않고 화면 비율 하나로 정한다. */
function measure() {
  view.w = stage.clientWidth;
  view.h = stage.clientHeight;
  view.safeH = stage.querySelector('.ui').clientHeight;
  view.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXELS / (view.w * view.h)));
  unit = (night.offsetHeight - view.h) / END;
  const w = Math.round(view.w * view.dpr), h = Math.round(view.h * view.dpr), aspect = view.w / view.h;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  view.p = clamp((aspect - 0.5625) / 0.6875);
  // 세로로 보이는 그림 높이. 16:9보다 훨씬 더 넓으면 옆 그림이 모자라지 않게 가까이 다가간다
  const tall = aspect < 0.5625 ? Math.min(H, W / aspect) : Math.min(mix(1600, H, view.p), 3750 / aspect);
  view.s0 = view.h / tall;
  view.wide = view.w / view.s0 > W + 4;
  view.ox = Math.min(lay(600, 0.72), 1980 * view.s0); // 왼쪽 빈 벽이 글 자리다
  view.oy = (view.h - H * view.s0) / 2;
  MOS.size = mix(Math.min(view.w * 0.235, 104), clamp(205 * view.s0, 62, 190), view.p) / view.s0;
  if (P) direct();
}
let camera = null; // 그림 좌표를 받은 뒤 정한다
const cam = [0, 0.5, 0.5];
const shake = { trauma: 0, t: 0 };
function aim(t, dt) {
  track(camera, t, cam, smooth);
  const z = Math.exp(cam[0]), fx = cam[1] * W, fy = cam[2] * H, s = view.s0;
  shake.trauma = Math.max(0, shake.trauma - dt * 1.3);
  shake.t += dt * 30;
  const k = shake.trauma * shake.trauma;
  view.s = s * z;
  view.x = view.ox + s * (fx - fx * z) + Math.sin(shake.t * 1.7) * 9 * k;
  view.y = view.oy + s * (fy - fy * z) + Math.sin(shake.t * 2.3) * 7 * k;
  if (low) { // 모기향이 타기 시작하면 바닥이 보이게 내려간다
    const q = smooth(seg(t, BURN[0] - 0.05, BURN[0] + 0.3));
    view.s = mix(view.s, low.s, q); view.x = mix(view.x, low.x, q); view.y = mix(view.y, low.y, q);
  }
  view.span[0] = -view.x / view.s - 8; view.span[1] = (view.w - view.x) / view.s + 8; // 지금 보이는 그림의 왼쪽과 오른쪽 끝
}
/** 장면마다 카메라가 보는 곳. 화면 비율이 바뀌면 다시 정한다. */
function direct() {
  const a = art.points, [fx, fy] = [P.face[0] / W, P.face[1] / H], [dx, dy] = a.dish;
  const [px, py, pz] = day.portal(a.window), end = mix(1.1, 1.05, view.p), ey = mix(1, 0.6, view.p);
  camera = [[0, 1.05, 0.5, 0.55], [0.7, 1.05, fx, fy], [1.85, mix(1.2, 1.1, view.p), fx, fy], [2.3, 1.05, fx, fy], [ACT.portal[0], 1.05, px, py], [ACT.portal[1], pz, px, py],
    [6.6, 1.05, dx, dy], [DAY + 3.05, 1.05, dx, dy], [DAY + 3.4, 1.12, dx, dy], [BURN[0], 1.12, dx, dy], [DAY + 5, 1.06, dx, dy], [DAY + 6.1, 1.05, 0.5, 0.6], [END - 0.5, end, 0.5, ey], [END, end, 0.5, ey]]
    .map(([t, z, x, y]) => [t, Math.log(z), x, y]);
  descend();
}
/** 쓰러진 모기가 누운 바닥이 들어오는 카메라. 부리가 글에 닿을 만큼 내려가야 하면 null이고, 모기는 화면 아래로 떨어져 사라진다. */
let low = null;
const BEAK = 655, REST = [1842, 1996]; // 부리 끝과, 누운 모기의 위아래 끝(그림 좌표)
function descend() {
  const tall = view.w < view.h, text = shown.day1[0], end = tall ? view.h - 6 : view.safeH - 8;
  const top = tall ? text.offsetTop + text.offsetHeight + 8 : 12;
  low = null;
  for (let z = 1; z >= (view.wide ? 0.8 : 1) && !low; z -= 0.02) {
    const s = view.s0 * z, y = Math.min(view.oy, end - REST[1] * s);
    if (BEAK * s + y >= top) low = { s, y, x: view.ox + view.s0 * P.face[0] * (1 - z) };
  }
  // 세로 화면의 끝 단추는 접시와 모기 사이에 둔다
  stage.style.setProperty('--lift', (low && tall ? Math.max(0, view.safeH - 4 - (REST[0] * low.s + low.y)) : 0) + 'px');
}
const toX = (px) => (px - view.x) / view.s, toY = (py) => (py - view.y) / view.s;

/* ---------- 손가락과 커서 ---------- */
const lure = { x: 0, y: 0, until: 0, done: false };
const hand = { x: 0, y: 0, vx: 0, vy: 0, at: 0, downAt: 0, downX: 0, downY: 0, down: false, pushed: false };
function wave(x, y, now) {
  const gap = Math.max(now - hand.at, 8) / 1000;
  if (now - hand.at < 120) {
    hand.vx = mix(hand.vx, (x - hand.x) / gap, 0.5);
    hand.vy = mix(hand.vy, (y - hand.y) / gap, 0.5);
  } else hand.vx = hand.vy = 0;
  hand.x = x;
  hand.y = y;
  hand.at = now;
}
function follow(e, now, hold) {
  const box = stage.getBoundingClientRect();
  wave(e.clientX - box.left, e.clientY - box.top, now);
  lure.x = hand.x;
  lure.y = hand.y;
  lure.until = now + hold;
}
const onControl = (e) => e.target.closest('a,button,summary,ul');
stage.addEventListener('pointerdown', (e) => {
  if (onControl(e)) return;
  const now = performance.now();
  hand.at = 0;
  follow(e, now, 1800);
  hand.down = true;
  hand.downAt = now; hand.downX = hand.x; hand.downY = hand.y;
});
stage.addEventListener('pointermove', (e) => {
  if (match.held || (e.pointerType !== 'mouse' && !hand.down) || onControl(e)) return;
  // 커서가 가만히 있어도 배치가 바뀌면 브라우저가 이동 신호를 보낸다
  if (e.pointerType === 'mouse' && !e.movementX && !e.movementY) return;
  follow(e, performance.now(), 2600);
  hand.mouse = e.pointerType === 'mouse';
});
stage.addEventListener('pointerup', (e) => {
  if (!hand.down) return;
  hand.down = false;
  if (performance.now() - hand.downAt < 400 && Math.hypot(hand.x - hand.downX, hand.y - hand.downY) < 10) tap(toX(hand.x), toY(hand.y));
});
stage.addEventListener('pointercancel', () => { hand.down = false; lure.until = 0; }); // 세로로 넘기는 중
// 화면을 넘기는 손가락도 연기는 민다
stage.addEventListener('touchmove', (e) => {
  if (match.held || hand.down || !story.lit) return;
  const box = stage.getBoundingClientRect();
  wave(e.touches[0].clientX - box.left, e.touches[0].clientY - box.top, performance.now());
}, { passive: true });
stage.addEventListener('pointerleave', () => { hand.mouse = false; if (!hand.down) lure.until = Math.min(lure.until, performance.now() + 300); });

/** 누를 수 있는 것 위에서는 커서가 바뀐다. 화면이 흘러 물건이 커서 밑으로 와도 바뀐다. */
let cursor = '';
function point(t) {
  let c = '';
  if (hand.mouse) {
    if (!room.on) c = day.over(hand.x, hand.y) ? 'pointer' : '';
    else if (!story.lit && t < 2 && Math.hypot(toX(hand.x) - P.face[0], toY(hand.y) - P.face[1]) < FACE) c = 'pointer';
  }
  if (c !== cursor) stage.style.cursor = cursor = c;
}
function tap(x, y) {
  if (!room.on) return day.tap(hand.x, hand.y);
  puffAway(x, y);
  const r = art.clips.awake.rect, nx = x / W, ny = y / H;
  const onBody = nx > r[0] && nx < r[0] + r[2] && ny > r[1] && ny < r[1] + r[3];
  if (onBody && Math.hypot(x - P.face[0], y - P.face[1]) > FACE) kidori.play('toss');
}

/* ---------- 키돌이 ---------- */
let P = null; // 기준점(그림 픽셀)
const FACE = 200;
const kidori = {
  act: null, t: 0, tired: false, loop: 0, wink: 2, shut: false,
  play(name) {
    const clip = art.clips[name];
    if (!clip?.ready || story.lit || story.dawn > 0.6) return;
    if (this.act && (this.act === clip ? this.t < 0.35 : name === 'toss')) return;
    this.act = clip;
    this.t = 0;
  },
  step(dt, t) {
    this.wink -= dt;
    if (this.wink < 0) { this.shut = !this.shut; this.wink = this.shut ? (t > 1.3 && t < 4 ? 0.38 : 0.15) : rnd(1.8, 4.2); }
    if (this.act) {
      if (!this.act.ready) { this.act = null; return; }
      this.t += dt;
      if (this.t * this.act.fps >= this.act.count) { this.act = null; this.loop = 0; }
      return;
    }
    const idle = this.idle();
    const before = Math.floor(this.loop / (idle.count / idle.fps));
    this.loop += dt;
    // 눈이 바뀌는 순간은 반복의 첫 장에서만
    if (Math.floor(this.loop / (idle.count / idle.fps)) !== before || this.loop === dt) this.tired = t > 1.38 && t < 4;
  },
  get ready() { return this.act?.ready || this.idle().ready; },
  idle() { return this.tired && art.clips.tired?.ready ? art.clips.tired : art.clips.awake; },
  draw() {
    if (this.act?.ready) this.act.drawRect(this.t * this.act.fps);
    else this.idle().loopAt(this.loop, this.shut);
  },
};

/* ---------- 모기 ---------- */
// 떨어진 모기가 눕는 침대 앞 마루(그림 좌표). 협탁 오른쪽의 빈 자리다
const FLOOR = [[480, 1890], [815, 1884], [650, 1896], [562, 1956], [736, 1962]];
const MOS = { fly: null, bite: null, fall: null, size: 130, facing: 1 }; // size: 칸 크기(그림 좌표). 몸은 그 65%다
class Mosquito {
  constructor(i) {
    this.i = i;
    this.seed = i * 17.3 + 1;
    this.depth = [1, 0.84, 1.06, 0.78, 0.92][i];
    this.state = 'gone';
    this.x = this.y = this.vx = this.vy = 0;
    this.face = 1; this.rot = 0; this.t = 0; this.turn = 0;
    this.gx = this.gy = 0; this.rest = 0; this.dose = 0; this.dizzy = 0; this.fellAt = 99;
  }
  enter(x, y) {
    this.x = x; this.y = y;
    this.vx = rnd(-200, 200); this.vy = rnd(-200, 100);
    this.state = 'fly'; this.turn = 0; this.rest = 1.1; this.dose = this.dizzy = 0; this.fellAt = 99;
  }
  get up() { return !['gone', 'fall', 'down', 'eaten'].includes(this.state); }
  present(t) { return (t >= ARRIVE[this.i] && t < LEAVE + this.i * 0.05) || t >= RETURN[this.i]; }

  step(dt, t, now) {
    this.t += dt;
    this.rest -= dt;
    const here = this.present(t);
    if (this.state === 'gone') {
      if (here && !(story.lit && t >= FALL[this.i])) this.enter(this.i % 2 ? Math.max(W, view.span[1]) + 72 : Math.min(0, view.span[0]) - 72, H * rnd(0.3, 0.42));
      else if (here) { this.fellAt = FALL[this.i]; if (day.frogger.wants(this)) this.state = 'eaten'; else this.land(); }
      return;
    }
    if (this.state === 'caught') return; // 혀끝에 붙어 있다
    if (this.state === 'eaten') { if (!story.lit || t < this.fellAt - 0.04 || !here) { this.state = 'gone'; this.dose = 0; this.fellAt = 99; } return; }
    if (this.state === 'fall' || this.state === 'down') {
      if (!story.lit || t < this.fellAt - 0.04) { // 되감기: 다시 날아오른다
        this.state = 'fly'; this.vy = -700; this.vx = rnd(-150, 150); this.dose = 0; this.fellAt = 99; this.rest = 1; this.turn = 0;
      } else if (!here) this.state = 'gone';
      else if (this.state === 'fall') this.drop(dt);
      else this.y = this.floor(); // 창 크기가 바뀌면 자리도 바뀐다
      return;
    }
    if (story.lit) {
      if (t >= FALL[this.i]) { this.fellAt = FALL[this.i]; this.dose = 1; }
      this.dizzy = Math.max(this.dose, 0.9 * seg(t, FALL[this.i] - 0.5, FALL[this.i]));
      if (this.dose >= 1) {
        if (this.fellAt === 99) this.fellAt = t;
        if (day.frogger.take(this)) return this.fly(dt, t, now, here);
        this.state = 'fall'; this.t = 0; this.vy = -160; this.face = 1; this.bounced = false;
        return;
      }
    } else this.dizzy = this.dose = 0;

    if (this.state === 'land' || this.state === 'bite') return this.feed(dt, t, now);
    this.fly(dt, t, now, here);
  }

  fly(dt, t, now, here) {
    const luring = now < lure.until && here && this.rest < 0.6 && this.dose < 1;
    this.turn -= dt;
    if (this.turn <= 0) { // 급선회: 짧은 간격으로 목표를 틀고 확 꺾는다
      const r = luring ? 42 + this.i * 20 : 105;
      const a = rnd(0, TAU);
      this.gx = Math.cos(a) * r; this.gy = Math.sin(a) * r * 0.75;
      this.turn = luring ? rnd(0.12, 0.34) : rnd(0.22, 0.75);
      const kick = (luring ? 190 : 130) * (1 - this.dizzy * 0.7);
      this.vx += Math.cos(a) * kick; this.vy += Math.sin(a) * kick;
    }
    let ax, ay;
    if (!here) { const l = Math.min(0, view.span[0]), r = Math.max(W, view.span[1]); ax = this.i % 2 ? r + 225 : l - 225; ay = H * 0.22; if (this.x < l - 108 || this.x > r + 108) { this.state = 'gone'; return; } }
    else if (this.dose >= 1) { ax = 330 + this.i * 14; ay = 560; } // 개구리 앞 창가로 밀려간다
    else if (luring) { ax = toX(lure.x); ay = toY(lure.y); }
    else {
      const k = now / 1000 * 0.42 + this.seed;
      ax = P.face[0] + Math.sin(k * 1.3) * W * (0.2 + this.i * 0.03);
      ay = P.face[1] - 270 - (this.i % 3) * 62 + Math.sin(k * 2.1) * 95;
    }
    const s = now / 1000;
    const dx = ax + this.gx - this.x, dy = ay + this.gy - this.y, d = Math.hypot(dx, dy) || 1;
    const top = (here ? luring ? mix(860, 1700, view.p) : 860 : 1500) * (1 - this.dizzy * 0.62), want = Math.min(top, d * 4.2);
    const grip = ease(dt, (luring ? 7 : 4.5) * (1 - this.dizzy * 0.5));
    this.vx += (dx / d * want - this.vx) * grip + Math.sin(s * 31 + this.seed) * 620 * dt;
    this.vy += (dy / d * want - this.vy) * grip + Math.cos(s * 27 + this.seed * 2) * 620 * dt - story.wind * 2.2 * dt;
    if (this.dizzy > 0) {
      this.vx += Math.sin(s * 5.2 + this.seed) * 2100 * this.dizzy * dt;
      this.vy += (Math.cos(s * 3.7 + this.seed) * 1500 + 260) * this.dizzy * dt;
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (Math.abs(this.vx) > 60) this.face = mix(this.face, Math.sign(this.vx), ease(dt, 16));
    this.rot = mix(this.rot, clamp(this.vy / 1400, -0.5, 0.5) * Math.sign(this.face) + Math.sin(s * 6 + this.seed) * 0.8 * this.dizzy, ease(dt, 10));

    if (luring && !lure.done && Math.hypot(ax - this.x, ay - this.y) < 130) lure.done = true;
    if (luring && !story.lit && this.rest <= 0 && story.dawn < 0.3 && Math.hypot(ax - P.face[0], ay - P.face[1]) < FACE
      && Math.hypot(this.x - P.face[0], this.y - P.face[1]) < FACE * 1.5 && !swarm.some((m) => m.state === 'land')) this.approach(true);
  }

  approach(yours) {
    this.state = 'land'; this.t = 0; this.yours = yours;
    if (yours) lure.done = true;
    const spot = SPOTS[swarm.filter((m) => m !== this && m.state === 'bite').length % SPOTS.length];
    this.lx = spot[0]; this.ly = spot[1];
  }
  feed(dt, t, now) {
    // 침 끝이 볼에 닿는 자리로 몸을 옮긴다
    const size = MOS.size * this.depth, dir = 1; // 이불 쪽에서 물어야 눈을 가리지 않는다
    const tip = MOS.bite.tip || [0.5 + 0.35 * MOS.facing, 0.8];
    const ax = this.lx - (tip[0] - 0.5) * size * dir * MOS.facing, ay = this.ly - (tip[1] - 0.5) * size * MOS.ratio;
    const k = ease(dt, this.state === 'land' ? 13 : 26);
    this.x += (ax - this.x) * k; this.y += (ay - this.y) * k;
    this.rot *= 1 - k;
    this.face = mix(this.face, dir, k);
    if (this.state === 'land' && (this.t > 0.42 || Math.hypot(ax - this.x, ay - this.y) < 9)) { this.state = 'bite'; this.t = 0; this.stung = false; }
    else if (this.state === 'bite') {
      if (!this.stung && this.t > 0.26) { this.stung = true; sting(this, t); }
      if (this.t > 0.95) { // 배를 채우고 튀어 오른다
        this.state = 'fly'; this.rest = 1.3; this.turn = 0.3;
        this.vx = -dir * rnd(300, 620); this.vy = rnd(-900, -600);
        this.gx = -dir * 160; this.gy = -160;
      }
    }
  }
  drop(dt) {
    this.vy += 1700 * dt;
    this.vx += ((FLOOR[this.i][0] - this.x) * 3.2 - this.vx) * ease(dt, 5);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rot *= 1 - ease(dt, 8);
    const floor = this.floor();
    if (this.y >= floor && this.vy > 0) {
      if (low && !this.bounced) { this.bounced = true; this.y = floor; this.vy *= -0.2; dust(this.x, floor + 24); sound.play('tap', rnd(0.85, 1)); }
      else this.land();
    }
  }
  /** 바닥을 보여 줄 수 없는 화면에서는 화면 아래까지 떨어진다. */
  floor() { return low ? FLOOR[this.i][1] : toY(view.h) + MOS.size; }
  land() { this.state = 'down'; this.t = 0; this.x = FLOOR[this.i][0]; this.y = this.floor(); this.rot = 0; this.vx = this.vy = 0; }

  draw(now) {
    if (this.state === 'gone' || this.state === 'eaten') return;
    const falling = this.state === 'fall' || this.state === 'down';
    const clip = falling ? MOS.fall : this.state === 'bite' ? MOS.bite : MOS.fly;
    if (!clip?.ready) return;
    const w = MOS.size * this.depth * (this.state === 'down' ? 0.86 : 1), h = w * MOS.ratio;
    let i;
    if (falling) i = this.state === 'down' ? clip.count - 1 : Math.min(this.t * clip.fps, clip.count - 1);
    else if (this.state === 'bite') i = Math.min(this.t / 0.95 * clip.count, clip.count - 1);
    else i = (now / 1000 * clip.fps + this.i * 3) % clip.count;
    const flip = (Math.abs(this.face) < 0.25 ? 0.25 * Math.sign(this.face || 1) : this.face) * MOS.facing;
    if (this.state === 'down') {
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#1a0d08';
      ctx.beginPath(); ctx.ellipse(this.x, this.y + h * 0.13, w * 0.3, h * 0.055, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(this.x, this.y + (falling ? 0 : Math.sin(now * 0.09 + this.seed) * 2.5));
    ctx.rotate(this.rot);
    ctx.scale(flip, 1);
    clip.draw(i, -w / 2, -h / 2, w, h);
    ctx.restore();
    if (falling && this.t < 2.6) stars(this.x, this.y - h * 0.26, now, seg(2.6 - this.t, 0, 0.5));
  }
}
let swarm = [], SPOTS = [];

function sting(m, t) {
  kidori.play('bite');
  sound.play('bite');
  if (m.yours) {
    buzzPhone(18);
    shake.trauma = Math.max(shake.trauma, 0.28);
  }
}

/* ---------- 작은 효과 ---------- */
const sparks = [], specks = [];
function dust(x, y) { for (let i = 0; i < 5; i++) specks.push({ x, y, vx: rnd(-120, 120), vy: rnd(-90, -20), t: 0, life: rnd(0.3, 0.55), r: rnd(5, 11) }); }
function burst(x, y, n, power) {
  for (let i = 0; i < n; i++) {
    const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), v = rnd(0.25, 1) * power;
    sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: rnd(0.35, 0.95), w: rnd(2.5, 6) });
  }
}
function star(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}
function stars(x, y, now, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#5b3410'; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const a = now * 0.005 + i * TAU / 3;
    star(x + Math.cos(a) * 42, y + Math.sin(a) * 13, 12 + Math.sin(a) * 3);
    ctx.stroke(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function stepEffects(dt) {
  for (let i = sparks.length; i--;) {
    const p = sparks[i];
    p.t += dt;
    if (p.t > p.life) { sparks.splice(i, 1); continue; }
    p.px = p.x; p.py = p.y;
    p.vy += 1500 * dt; p.vx *= 1 - ease(dt, 1.6);
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  for (let i = specks.length; i--;) { const p = specks[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.t > p.life) specks.splice(i, 1); }
}
function drawEffects() {
  ctx.lineCap = 'round';
  for (const p of specks) { ctx.globalAlpha = 0.4 * (1 - p.t / p.life); ctx.fillStyle = '#cdbfae'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + p.t * 2), 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (!sparks.length) return;
  ctx.globalCompositeOperation = 'lighter';
  for (const p of sparks) {
    const k = 1 - p.t / p.life;
    ctx.strokeStyle = k > 0.55 ? '#fff0b8' : k > 0.25 ? '#ffb24a' : '#e8602c';
    ctx.globalAlpha = Math.min(1, k * 1.8); ctx.lineWidth = p.w * k + 1;
    ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022); ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- 연기 ---------- */
const PUFFS = 88;
const puffs = Array.from({ length: PUFFS }, () => ({ on: false }));
let nextPuff = 0, emit = 0;
function smoke(x, y, vx, vy, size) {
  const p = puffs[nextPuff];
  nextPuff = (nextPuff + 1) % PUFFS;
  p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.t = 0; p.life = rnd(5.2, 7.4);
  p.size = size; p.rot = rnd(0, TAU); p.vr = rnd(-0.35, 0.35); p.tex = smokeTex[nextPuff % 3]; p.seed = rnd(0, 50); p.push = 0;
}
/** 누른 자리에서 바람이 한 번 분다. */
function puffAway(x, y) {
  for (const p of puffs) {
    if (!p.on) continue;
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
    if (d < 240) { const k = (1 - d / 240) * 620; p.vx += dx / d * k; p.vy += dy / d * k; p.push = 1; }
  }
}
function stepSmoke(dt, now) {
  const s = now / 1000, fresh = now - hand.at < 90 && !match.held;
  const hx = toX(hand.x), hy = toY(hand.y), hvx = hand.vx / view.s, hvy = hand.vy / view.s;
  const moving = fresh && Math.hypot(hvx, hvy) > 120;
  const R = 200;
  let touched = false;
  for (const p of puffs) {
    if (!p.on) continue;
    p.t += dt;
    if (p.t > p.life) { p.on = false; continue; }
    const k = p.t / p.life;
    const wantX = Math.sin(p.y * 0.0085 + s * 0.8 + p.seed * 0.06) * (16 + 62 * k) + 30 * k + (p.y < H * 0.3 ? (p.x < W / 2 ? -30 : 30) : 0);
    const wantY = -mix(178, 62, Math.min(1, k * 1.7)) * (p.y < H * 0.22 ? 0.25 : 1);
    p.vx += (wantX - p.vx) * ease(dt, 1.5);
    p.vy += (wantY - p.vy) * ease(dt, 1.5) - story.wind * 0.9 * dt;
    if (moving) {
      const dx = p.x - hx, dy = p.y - hy, d2 = dx * dx + dy * dy;
      if (d2 < R * R) {
        const f = (1 - d2 / (R * R)) * ease(dt, 11);
        p.vx += (clamp(hvx, -1500, 1500) * 0.85 - p.vx) * f; p.vy += (clamp(hvy, -1500, 1500) * 0.85 - p.vy) * f;
        p.push = 1; touched = true;
      }
    }
    p.push = Math.max(0, p.push - dt * 0.45);
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
  }
  if (touched) hand.pushed = true;
  // 손으로 민 연기가 닿은 모기는 더 빨리 취한다
  for (const m of swarm) {
    if (!story.lit || !m.up) continue;
    let hit = 0;
    for (const p of puffs) {
      if (!p.on || p.push <= 0) continue;
      const r = radius(p) * 0.42 + 26, dx = p.x - m.x, dy = p.y - m.y;
      if (dx * dx + dy * dy < r * r) hit += p.push;
    }
    m.dose = clamp(m.dose + Math.min(hit, 3) * 0.55 * dt - (hit ? 0 : 0.06 * dt));
  }
}
const radius = (p) => p.size + 330 * Math.pow(p.t / p.life, 0.72);
function drawSmoke(haze, now) {
  if (haze > 0.01) {
    if (view.p) { // 넓은 방에서는 덩어리가 드문드문 보이지 않게 옅은 안개를 고르게 깐다
      ctx.globalAlpha = haze * 0.12 * view.p; ctx.fillStyle = '#b4c0c6';
      ctx.fillRect(view.span[0], -view.y / view.s - 8, view.span[1] - view.span[0], view.h / view.s + 16);
    }
    const n = view.wide ? 8 : 5, mid = (view.span[0] + view.span[1]) / 2, reach = view.wide ? (view.span[1] - view.span[0]) * 0.46 : W * 0.42;
    for (let i = 0; i < n; i++) {
      const s = now / 1000 * 0.05 + i * 1.9, r = (620 + i % 5 * 60) * mix(1, 1.7, view.p);
      ctx.globalAlpha = haze * mix(0.34, 0.15, view.p);
      ctx.drawImage(smokeTex[i % 3], (view.wide ? mid : W / 2) + Math.sin(s * 1.7) * reach - r, H * (0.2 + i % 5 * 0.1 + Math.cos(s * 2.3) * 0.03) - r * 0.6, r * 2, r * 1.2);
    }
  }
  for (const p of puffs) {
    if (!p.on) continue;
    const k = p.t / p.life, r = radius(p) / 2;
    ctx.globalAlpha = Math.min(1, p.t * 5) * Math.pow(1 - k, 1.25) * mix(0.95, 0.5, k);
    const c = Math.cos(p.rot) * view.s * view.dpr, n = Math.sin(p.rot) * view.s * view.dpr;
    ctx.setTransform(c, n, -n, c, (p.x * view.s + view.x) * view.dpr, (p.y * view.s + view.y) * view.dpr);
    ctx.drawImage(p.tex, -r, -r, r * 2, r * 2);
  }
  world();
  ctx.globalAlpha = 1;
}
const world = () => ctx.setTransform(view.s * view.dpr, 0, 0, view.s * view.dpr, view.x * view.dpr, view.y * view.dpr);

/* ---------- 성냥 ---------- */
const match = {
  el: $('match'), label: $('match').getAttribute('aria-label'), x: 0, y: 0, show: 0, held: false, fire: 0, fly: -1, gone: 0, ox: 0, oy: 0, px: 0, py: 0, grabbed: 0,
  /** 머리 끝이 놓일 자리(화면 px). 엄지가 닿는 오른쪽 아래. */
  home() {
    const m = art.points.match || [0.74, 0.84];
    return [clamp(m[0] * W * view.s + view.x, view.w * 0.5, view.w - 110), Math.min(m[1] * H * view.s + view.y, view.safeH - 122)];
  },
  strike(x, y) {
    if (this.fire) return;
    this.fire = 0.01;
    burst(toX(x), toY(y), 9, 420);
    sound.play('strike');
  },
  step(dt, t, now) {
    const ready = t > MATCH_IN && !story.lit;
    this.show += ((ready ? 1 : 0) - this.show) * ease(dt, ready ? 9 : 14);
    if (!ready && this.held) this.release();
    const [hx, hy] = this.home();
    const [tx, ty] = [P.coilTip[0] * view.s + view.x, P.coilTip[1] * view.s + view.y];
    if (ready) {
      const auto = smooth(seg(t, FLY, FIRE));
      if (this.held) {
        const k = ease(dt, 14);
        if (!this.mouse) { this.ox += (-44 - this.ox) * k; this.oy += (-66 - this.oy) * k; } // 머리를 손가락 위로 올려 보이게
        this.x = this.px + this.ox; this.y = this.py + this.oy;
        if (Math.hypot(this.x - tx, this.y - ty) < Math.max(30, 64 * view.s)) { this.x = tx; this.y = ty; ignite('hand', t, now); }
      } else if (this.fly >= 0) { // 키보드나 한 번 누르기
        this.fly = Math.min(1, this.fly + dt / 0.5);
        const k = smooth(this.fly);
        this.x = mix(this.sx, tx, k); this.y = mix(this.sy, ty, k) - Math.sin(k * Math.PI) * 46;
        if (this.fly >= 1) ignite('hand', t, now);
      } else if (auto > 0) { // 지나치면 스크롤을 따라 스스로 날아간다
        this.strike(this.x, this.y);
        this.x = mix(hx, tx, auto); this.y = mix(hy, ty, auto) - Math.sin(auto * Math.PI) * 46;
      } else {
        const beat = now / 1000 % 2.4; // 가끔 접시 쪽으로 까딱인다
        const nod = beat < 0.5 ? Math.sin(beat / 0.5 * Math.PI) : 0;
        const k = ease(dt, 11);
        this.x += (mix(hx, tx, nod * 0.1) - this.x) * k; this.y += (mix(hy, ty, nod * 0.1) + (1 - this.show) * 90 - this.y) * k;
        if (this.fire && Math.hypot(this.x - hx, this.y - hy) < 14 && now - this.grabbed > 500) this.fire = 0;
      }
      if (this.fire) this.fire = Math.min(1, this.fire + dt * 7);
      this.gone = 0;
    } else if (story.lit) this.gone = Math.min(1, this.gone + dt / 0.45);
    else { this.x = hx; this.y = hy + 90; this.fire = 0; this.fly = -1; }
    this.el.classList.toggle('ready', ready && !this.held || this.held);
    if (ready) this.el.style.transform = `translate(${this.x + 42}px,${this.y + 50}px)`;
  },
  release() { this.held = false; this.grabbed = performance.now(); },
  draw(now) {
    const a = story.lit ? (this.gone < 1 ? 1 - this.gone : 0) : Math.min(1, this.show * 1.4);
    if (a <= 0.01 || (!story.lit && this.show < 0.02)) return;
    const lit = this.fire > 0 && !story.lit;
    const clip = [lit && art.sprites['match-lit'], art.sprites['match-off']].find((c) => c?.ready);
    if (!clip) return; // 배경보다 나중에 받는다
    const x = toX(this.x), y = toY(this.y) + this.gone * 120, h = Math.min(262, view.h * 0.42) / view.s, w = h * (clip.w / clip.h);
    const head = clip.head || [0.5, 0.05];
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.rotate(this.gone * 0.7 + Math.sin(now * 0.004) * 0.03);
    clip.draw(now / 1000 * clip.fps % clip.count, -head[0] * w, -head[1] * h, w, h);
    ctx.restore();
    ctx.globalAlpha = 1;
  },
  light(now) {
    if (!this.fire || story.lit) return;
    const f = this.fire * (0.9 + Math.sin(now * 0.021) * 0.05 + Math.sin(now * 0.047) * 0.05);
    lamp(warm, toX(this.x), toY(this.y) - 14, 760 * f, 0.5 * this.fire);
  },
};
match.el.addEventListener('pointerdown', (e) => {
  if (story.lit || match.fly >= 0) return;
  const box = stage.getBoundingClientRect();
  match.el.setPointerCapture(e.pointerId);
  match.held = true; match.mouse = e.pointerType === 'mouse'; match.moved = 0; match.grabbed = performance.now();
  match.px = e.clientX - box.left; match.py = e.clientY - box.top;
  match.ox = match.x - match.px; match.oy = match.y - match.py;
  match.strike(match.x, match.y);
});
match.el.addEventListener('pointermove', (e) => {
  if (!match.held) return;
  const box = stage.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
  match.moved += Math.hypot(x - match.px, y - match.py);
  match.px = x; match.py = y;
});
for (const type of ['pointerup', 'pointercancel']) match.el.addEventListener(type, () => { if (match.held) match.release(); });
match.el.addEventListener('click', (e) => {
  if (e.detail) match.el.blur(); // 눌러서 쓴 뒤에는 Space가 다시 화면을 넘기게 한다
  // 끌다가 놓은 것은 누르기로 치지 않는다
  if (story.lit || match.fly >= 0 || (e.detail > 0 && match.moved > 12)) return;
  match.strike(match.x, match.y);
  match.sx = match.x; match.sy = match.y; match.fly = 0;
});

function lamp(tex, x, y, r, alpha) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(tex, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- 이야기 ---------- */
const story = { rise: 0, hue: 0, sun: 0, t: 0, lit: false, by: '', light: 0, flash: 0, dawn: 0, wind: 0, coil: 0, coilOn: false, stop: 0, b: 0 };

function ignite(by, t, now) {
  if (story.lit) return;
  story.lit = true; story.by = by; story.flash = 1;
  story.stop = now + 70;
  shake.trauma = 0.62;
  match.held = false; match.fly = -1; match.gone = 0;
  match.el.setAttribute('aria-label', match.el.dataset.done);
  burst(P.coilTip[0], P.coilTip[1], 34, 1050);
  for (let i = 0; i < 9; i++) smoke(P.coilTip[0] + rnd(-12, 12), P.coilTip[1] - 8, rnd(-130, 130), rnd(-330, -150), rnd(24, 46));
  for (const m of swarm) if (m.up) { // 놀라 흩어진다
    const dx = m.x - P.coilTip[0], dy = m.y - P.coilTip[1], d = Math.hypot(dx, dy) || 1;
    m.state = 'fly'; m.vx += dx / d * 900; m.vy += dy / d * 700 - 200; m.turn = 0.35; m.gx = dx / d * 180; m.gy = dy / d * 180;
  }
  buzzPhone([14, 24, 46]);
  sound.play('ignite');
}
function douse() {
  story.lit = false; story.by = '';
  match.fire = 0; match.fly = -1; match.gone = 0; match.show = 0;
  match.el.setAttribute('aria-label', match.label);
}

const crossed = (at, from, to) => from < at && to >= at;
function tell(from, t, now) {
  // 불: 지나치면 저절로 붙고, 충분히 되감으면 꺼진다
  if (!story.lit && t >= FIRE) ignite('auto', t, now);
  else if (story.lit && t < (story.by === 'hand' ? MATCH_IN - 0.1 : FIRE - 0.06)) douse();

  if (!story.lit && t < 2 && t - from < 0.3) {
    for (const at of BITES) if (crossed(at, from, t)) {
      const m = swarm.filter((m) => m.state === 'fly' && m.rest < 1.2).sort((a, b) => dist(a) - dist(b))[0];
      if (m) m.approach(false);
    }
    for (const at of TOSSES) if (crossed(at, from, t)) kidori.play('toss');
  }
  const coil = t >= COIL;
  if (coil !== story.coilOn) { story.coilOn = coil; if (coil) story.coil = 0; }
}
const dist = (m) => Math.hypot(m.x - P.face[0], m.y - P.face[1]);

/* ---------- 글 ---------- */
const shown = {};
for (const el of document.querySelectorAll('[data-show]')) (shown[el.dataset.show] ||= []).push(el);
const state = {};
function show(name, on) {
  if (state[name] === on) return;
  state[name] = on;
  for (const el of shown[name]) el.classList.toggle('on', on);
}
// 제목과 받기 단추는 그림을 기다리지 않는다
show('title', scrollY < innerHeight * 0.5);
show('bar', scrollY < 8);
const digits = $('clock').querySelectorAll('b');
let minute = -1;
const clock = [0];
function write(t) {
  const m = Math.floor(track(CLOCK, t, clock, (k) => k)[0]) % 1440;
  if (m !== minute) {
    minute = m;
    const text = String(m / 60 | 0).padStart(2, '0') + String(m % 60).padStart(2, '0');
    for (let i = 0; i < 4; i++) if (digits[i].textContent !== text[i]) digits[i].textContent = text[i];
  }
  show('clock', t >= 0.5);
  for (const name in LINES) show(name, t >= LINES[name][0] && t < LINES[name][1]);
  show('lure', t < 0.35 && !lure.done);
  show('scroll', t < 0.3 && lure.done);
  show('light', t >= MATCH_IN && !story.lit);
  day.write(t, show);
  show('missed', t >= LINES.end[0] && !day.frog);
  show('more', story.lit && story.by === 'hand' && t < BURN[0] && story.light > 0.95);
  const up = swarm.reduce((n, m) => n + m.up, 0), counting = story.lit && t < DAY + 6.04;
  for (let n = 0; n < 5; n++) show('left' + n, counting && up === n);
  const filled = t >= DAY + 6.5;
  if (filled !== state.filled) { state.filled = filled; shown.moons[0].classList.toggle('filled', state.filled); if (state.filled) sound.play('chime', 0.8); }
}

/* ---------- 그리기 ---------- */
const tipAt = [0, 0];
function tip(pos) {
  const tips = art.burn.tips, i = clamp(Math.floor(pos), 0, tips.length - 1), n = Math.min(i + 1, tips.length - 1), k = pos - Math.floor(pos);
  tipAt[0] = mix(tips[i][0], tips[n][0], k) * W; tipAt[1] = mix(tips[i][1], tips[n][1], k) * H;
  return tipAt;
}
const room = { on: true }; // 방이 보이는 시간인지
const mixer = document.createElement('canvas'); // 겹쳐 보일 장면을 한 장으로 먼저 합친다
const roomCtx = ctx, BREATH = 9;
/** 밑그림은 얼굴을 1.05배로 본 화면이다. 창으로 다가가는 동안 창밖 풍경과 어긋나지 않게 카메라만큼 키운다. */
function closer() {
  const s = view.s0 * 1.05, q = Math.max(1, view.s / s), at = (now, o, p, size) => clamp(now - (o - view.s0 * 0.05 * p) * q, size * (1 - q), 0) * view.dpr;
  return [q, 0, 0, q, at(view.x, view.ox, P.face[0], view.w), at(view.y, view.oy, P.face[1], view.h)];
}
function dawnRoom(now) {
  if (!backs.dawn.draw()) { rough('dawn'); return; }
  art.clips.dawn?.loopAt(now / 1000, kidori.shut);
  hands();
}
/** 장면 하나를 따로 그린 뒤 투명도를 줘서 겹친다. 조각 테두리가 비치지 않는다. */
function through(alpha, draw) {
  const g = mixer.getContext('2d', { alpha: false }), m = ctx.getTransform();
  if (mixer.width !== canvas.width || mixer.height !== canvas.height) { mixer.width = canvas.width; mixer.height = canvas.height; }
  g.setTransform(m);
  ctx = g;
  try { draw(); } finally { ctx = roomCtx; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.drawImage(mixer, 0, 0);
  ctx.globalAlpha = 1;
  ctx.setTransform(m);
}
/** 타는 동안의 바닥. 바깥과 같은 빛으로 넘어간다. */
function ground(pos) {
  const { plates } = art.wide.burn, at = hue(pos), a = at | 0;
  floors[plates[a]].draw(story.light);
  if (at > a) floors[plates[a + 1]].draw(story.light * (at - a));
}
function hue(pos) {
  const m = art.wide.burn.mix, i = Math.min(pos | 0, m.length - 1);
  return mix(m[i], m[Math.min(i + 1, m.length - 1)], pos - i);
}
/** 타는 동안의 바깥. 불 켜진 밤에서 분홍 새벽을 거쳐 아침까지, 타는 그림과 같은 빛으로 넘어간다. */
function around(pos) {
  const { plates } = art.wide.burn, at = hue(pos), a = at | 0;
  // 순식간에 건너뛰어 아직 안 풀렸으면 풀려 있는 판으로 메운다
  if (![plates[a], 'dawn', 'late', 'early', 'lit', 'night'].some((k) => backs[k].draw(story.light))) return false;
  if (at > a) backs[plates[a + 1]].draw(story.light * (at - a));
  return true;
}
function drawRoom(now, pos) {
  const full = story.light > 0.995 && reel.solid;
  if (!full) {
    if (story.dawn < 1) {
      const ready = backs.night.ready && kidori.ready;
      if (ready) { backs.night.draw(); kidori.draw(); } else rough(story.t > 1.94 && story.t < 5 ? 'dawn' : 'night');
      if (story.coilOn) dropCoil();
      if (ready) hands(); // 밑그림과는 자리가 조금 어긋난다
    }
    if (story.dawn >= 1) dawnRoom(now);
    else if (story.dawn > 0) through(story.dawn, () => dawnRoom(now));
  }
  if (story.light > 0.005) {
    // 가운데는 타는 그림이, 바깥은 넓은 판이 맡는다. 한쪽이라도 없으면 자리가 어긋나므로 밑그림만 둔다
    const under = low && story.t > BURN[0] - 0.05;
    if (!reel.open.size || under && Object.values(floors).some((f) => !f.ready) || view.wide && !around(pos)) { rough(pos < reel.n * 0.6 ? 'light' : 'morning', story.light); return; }
    const air = Math.sin(now / 1000 * TAU / 3.6), calm = 1 - seg(pos, reel.n - 3, reel.n - 1);
    story.rise = (0.5 + 0.5 * air) * BREATH * calm * day.frogger.weight;
    story.hue = hue(pos) / 3;
    reel.draw(pos, story.light, BREATH * air * calm);
    if (pos >= reel.n - 1) art.clips.sleep?.loopAt(now / 1000, false, story.light);
    if (pos >= reel.n - 1 && art.clips.sleep?.ready) story.rise = day.frogger.ride(now / 1000 * art.clips.sleep.fps);
    if (under) ground(pos);
    hands();
  }
}
/** 벽시계 바늘. 스크롤한 만큼 돈다. */
function hands() {
  const c = art.clock;
  if (!c) return;
  const x = c.center[0] * W, y = c.center[1] * H, ux = c.unitX * W, uy = c.unitY * H, min = clock[0];
  ctx.strokeStyle = c.color; ctx.fillStyle = c.color; ctx.lineCap = 'round';
  for (const [hand, a] of [[c.hour, min / 720 * TAU], [c.minute, min / 60 * TAU]]) {
    ctx.lineWidth = hand.width * ux;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * hand.len * ux, y - Math.cos(a) * hand.len * uy); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(x, y, 0.045 * ux, 0, TAU); ctx.fill();
}
/** 모기향이 접시로 떨어져 한 번 튄다. */
function dropCoil() {
  const k = story.coil, c = art.sprites.coil;
  if (!c?.ready) return;
  const fall = k < 0.55 ? 1 - Math.pow(k / 0.55, 2) : 0;
  const hop = k >= 0.55 ? Math.sin((k - 0.55) / 0.45 * Math.PI) * 0.018 : 0;
  const r = c.rect, sq = k >= 0.55 && k < 1 ? 1 - 0.3 * Math.exp(-(k - 0.55) * 12) : 1;
  c.draw(0, r[0] * W, (r[1] - fall * 0.5 - hop + r[3] * (1 - sq)) * H, r[2] * W, r[3] * H * sq);
  ctx.globalAlpha = 1;
}

let raf = 0, last = 0, lastScroll = 0, visible = true;
let scrolled = scrollY; // 화면마다 scrollY를 읽으면 배치를 다시 계산한다
addEventListener('scroll', () => { scrolled = scrollY; }, { passive: true });
let wheel = false; // 휠은 한 칸씩 끊겨 오므로 더 부드럽게 따라간다
addEventListener('wheel', () => { wheel = true; }, { passive: true });
addEventListener('touchstart', () => { wheel = false; }, { passive: true });
const size = { w: innerWidth, h: innerHeight };
/** 창 크기가 바뀌거나 화면을 돌려도 이야기의 같은 순간에 머문다. */
function settle() {
  const at = lastScroll / unit, was = [view.w, view.h, unit];
  size.w = innerWidth; size.h = innerHeight;
  measure();
  if (was[0] === view.w && was[1] === view.h && was[2] === unit) return; // 주소창이 접혔을 뿐이다
  scrollTo({ top: at * unit, behavior: 'instant' });
  scrolled = lastScroll = scrollY;
  story.t = clamp(at, 0, END);
  day?.resize();
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(now - last, 50) / 1000;
  last = now;
  pump();
  if (innerWidth !== size.w || innerHeight !== size.h) settle();
  const goal = clamp(scrolled / unit, 0, END), from = story.t;
  let t = from + (goal - from) * ease(dt, wheel ? 8 : 15);
  if (Math.abs(goal - t) < 0.0006) t = goal;
  story.t = t;
  // 스크롤하면 방 안의 공기도 함께 쓸린다
  story.wind += (clamp((scrolled - lastScroll) / Math.max(dt, 0.008), -2600, 2600) - story.wind) * ease(dt, 9);
  lastScroll = scrolled;
  if (Math.abs(t - from) > 4 * dt) sound.hush();

  tell(from, t, now);
  const live = now < story.stop ? 0 : dt; // 점화 순간 0.07초 멈춤
  story.sun = clamp(story.sun + (backs.dawn.ready && art.clips.dawn.ready ? dt : -dt) * 3); // 새벽 그림이 풀리는 대로 밝아진다
  story.dawn = smooth(seg(t, 1.94, 2.22)) * story.sun * (t < 5 ? 1 : 0);
  story.b = seg(t, BURN[0], BURN[1]);
  story.light += ((story.lit ? 1 : 0) - story.light) * ease(live, story.lit ? 8 : 12);
  if (Math.abs((story.lit ? 1 : 0) - story.light) < 0.004) story.light = story.lit ? 1 : 0;
  story.flash = Math.max(0, story.flash - live / 0.42);
  if (story.coilOn && story.coil < 1) {
    const before = story.coil;
    story.coil = Math.min(1, before + dt / 0.5);
    if (crossed(0.55, before, story.coil)) { dust(P.dish[0], P.dish[1] + 20); sound.play('place'); }
  }

  cast(t);
  aim(t, dt);
  const pos = story.b * (reel.n - 1);
  if (t > DAY + 3.5) reel.around(pos);
  const at = story.lit ? tip(pos) : P.coilTip;
  const burning = story.lit ? 1 - smooth(seg(story.b, 0.86, 0.98)) : 0;

  room.on = t < ACT.portal[1] || t > ACT.night[0];
  day.step(dt, t, now);
  kidori.step(live, t);
  match.step(live, t, now);
  for (const m of swarm) m.step(live, t, now);
  if (burning > 0 && live) {
    emit += live * 12.5 * burning;
    while (emit > 1) { emit--; smoke(at[0] + rnd(-4, 4), at[1] - 6, rnd(-12, 12), rnd(-190, -150), rnd(14, 24)); }
    if (Math.random() < live * 0.9) burst(at[0], at[1], 2, 260);
  }
  stepSmoke(live, now);
  stepEffects(live);

  world();
  try {
    if (room.on) drawNight(now, pos, at, burning);
    day.draw(now, t);
  } catch (err) { // 그리다 만 상태가 다음 화면까지 남지 않게 되돌린다
    for (let i = 0; i < 12; i++) ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    setTimeout(() => { throw err; });
  }
  write(t);
  point(t);
}
function drawNight(now, pos, at, burning) {
  drawRoom(now, pos);
  match.light(now);
  if (burning > 0) {
    const f = 0.92 + Math.sin(now * 0.011) * 0.04 + Math.sin(now * 0.027) * 0.04;
    lamp(warm, at[0], at[1], 330 * f, 0.55 * story.light * burning);
    lamp(hot, at[0], at[1], 34 * f, 0.9 * story.light * burning);
  }
  day.frogger.drawShade();
  for (const m of swarm) if (!m.up && m.state !== 'caught') m.draw(now);
  drawSmoke(story.lit ? seg(story.b, 0.06, 0.5) * (1 - smooth(seg(story.b, 0.78, 0.96))) : 0, now);
  day.frogger.draw(now); // 연기에 얼굴이 가리지 않게 앞에 둔다
  for (const m of swarm) if (m.up || m.state === 'caught') m.draw(now);
  day.frogger.drawTongue();
  match.draw(now);
  drawEffects();
  if (story.flash > 0) {
    const k = story.flash * story.flash;
    lamp(warm, P.coilTip[0], P.coilTip[1], 1500, 0.95 * k);
    lamp(hot, P.coilTip[0], P.coilTip[1], 420, k);
  }
}
function run() {
  const go = visible && !document.hidden && P && root.classList.contains('live');
  if (go && !raf) { last = performance.now(); lastScroll = scrolled = scrollY; raf = requestAnimationFrame(frame); }
  else if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  if (sound.on && sound.ac) document.hidden || !visible ? sound.ac.suspend() : sound.ac.resume(); // 아래 글을 읽는 동안에도 멈춘다
}

/* ---------- 단추 ---------- */
$('sound').addEventListener('click', (e) => { if (e.detail) e.currentTarget.blur(); sound.toggle(); });
$('again').addEventListener('click', (e) => { e.currentTarget.blur(); lure.done = false; day.reset(); scrollTo({ top: 0, behavior: 'smooth' }); });
// 키보드로 옮겨 가면 그 단추가 있는 시간으로 간다
let keyed = false;
addEventListener('keydown', () => { keyed = true; }, true);
addEventListener('pointerdown', () => { keyed = false; }, true);
stage.addEventListener('focusin', (e) => {
  const at = e.target.dataset.at;
  if (!keyed || at === undefined || (e.target === match.el && story.t > MATCH_IN && story.t < FLY)) return;
  scrollTo({ top: at * unit, behavior: 'instant' });
});

/* ---------- 시작 ---------- */
let reel = null, day = null;
const kit = { onQuilt, // 낮 장면이 함께 쓰는 연장
  get ctx() { return ctx; }, get art() { return art; }, get W() { return W; }, get H() { return H; }, get swarm() { return swarm; },
  ACT, BURN, FALL, view, story, shake, sound, buzzPhone, Clip, ask, through, rough, world, lamp, warm, hot, burst,
  go: (t) => scrollTo({ top: t * unit, behavior: 'instant' }),
  Back, lay,
  TAU, clamp, mix, seg, smooth, rnd, ease, crossed,
};
/** 첫 그림은 화면을 돌리기 전이라 직접 올린다. */
async function firstPump(clip) { while (!clip.ready) { if (clip.wait) throw new Error('첫 그림을 받지 못했다'); pump(); await new Promise(requestAnimationFrame); } }
async function start() {
  measure();
  for (const k of ['tall', 'wide']) bitmap(`../still/rough-${k}.webp`).then((im) => { roughs[k] = im; }, console.warn);
  art = JSON.parse(await (await grab('art/manifest.json')).text());
  [W, H] = art.size;
  const px = (p) => [p[0] * W, p[1] * H];
  const pts = {};
  for (const k in art.points) pts[k] = px(art.points[k]);
  pts.face ||= [(pts.cheek[0] + pts.eye[0]) / 2, (pts.cheek[1] + pts.eye[1]) / 2];
  SPOTS = [pts.cheek, [pts.cheek[0] + 46, pts.cheek[1] - 40], [pts.cheek[0] - 40, pts.cheek[1] - 54]];
  for (const k in art.clips) art.clips[k] = new Clip({ ...art.clips[k], edge: EDGE, side: art.wide?.side?.[k] });
  for (const k in art.sprites) art.sprites[k] = new Clip(art.sprites[k]);
  reel = new Reel(art.burn);
  const broad = art.wide?.plates || {}, wrect = art.wide?.rect;
  for (const k of ['night', 'lit', 'early', 'late', 'dawn']) backs[k] = new Back(art.plates[k], broad[k], wrect, k === 'dawn' ? '#2b665c' : undefined);
  for (const k of art.wide.burn.plates) floors[k] = new Floor(k);
  day = createDay(kit, pts);
  stock();
  MOS.fly = art.sprites['mosquito-fly']; MOS.bite = art.sprites['mosquito-bite']; MOS.fall = art.sprites['mosquito-fall'];
  MOS.facing = MOS.fly.facing === 'left' ? -1 : 1;

  const first = view.wide && backs.night.broad || backs.night.slim;
  await Promise.all([first.hold(Math.min(1, view.s0 * view.dpr * 1.05)), firstPump(first), MOS.fly.load()]);
  MOS.ratio = MOS.fly.h / MOS.fly.w;
  measure();
  swarm = [0, 1, 2, 3, 4].map((i) => new Mosquito(i));
  story.t = clamp(scrollY / unit, 0, END);
  if (story.t >= FIRE) { story.lit = true; story.by = 'auto'; story.light = 1; match.gone = 1; }
  if (story.t >= COIL) { story.coilOn = true; story.coil = 1; }
  P = pts;
  direct();
  aim(story.t, 0);
  canvas.classList.add('on'); // 그 전에는 무대 배경의 그림이 보인다
  if (story.t < 0.3) swarm[0].enter(P.face[0] + 250, P.face[1] - 330);
  document.fonts.ready.then(direct); // 글꼴이 오면 글 높이가 달라진다
  new ResizeObserver(() => { if (stage.clientWidth !== view.w || stage.clientHeight !== view.h) settle(); }).observe(stage);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; run(); }).observe(stage);
  document.addEventListener('visibilitychange', run);
  run();

  cast(story.t);
  const small = ['match-off', 'match-lit', 'coil'].map((k) => art.sprites[k].load());
  await Promise.all([...small, MOS.bite.hold(), MOS.fall.hold()]);
  through(0, () => {}); // 겹쳐 그리는 판을 미리 만들어 둔다
  await reel.load();
  await day.load(shelf);
}
/** 정지판으로 바꾼다. */
function halt() {
  root.classList.remove('live');
  sound.ac?.suspend();
  sound.on = false;
  run();
}
plain.addEventListener('change', () => { if (plain.matches) halt(); else location.reload(); });
start().catch((err) => { // 그림을 못 받으면 정지판으로 돌아간다
  halt();
  console.error(err);
});
})();
