/* 낮: 창밖으로 나가 재료를 줍고, 작업실에서 모기향을 만든다. 개구리도 여기서 온다. */
const PACE = 2; // 화면 높이 하나를 넘기면 화면 너비의 몇 배를 달리는지(손가락이 움직인 만큼 길이 지나간다)
// 방 그림에서 유리창이 보이는 모양: 커튼과 이불이 앞을 가린다
const PANE = [[0, 473], [322, 473], [326, 500], [323, 522], [322, 700], [325, 760], [330, 834], [300, 835], [262, 843], [225, 856], [190, 870], [165, 884], [0, 884]];
// 넓은 방에서는 창살 왼쪽 칸에도 바깥이 비친다
const PANE2 = [[-390, 473], [-50, 473], [-36, 884], [-366, 884]];
const ROUTE = [['meadow', 2.42], ['marsh', 3.86], ['beach', 4.52]];
const SEAM = 0.28; // 장소가 바뀌는 경계의 너비
const ITEMS = [ // 조합에는 네 가지까지만 넣을 수 있다. 개구리초는 습지에서만 자란다
  { id: 'blossom', t: 3.2, auto: true, colors: ['#fff4dc', '#f4cf57'] },
  { id: 'bellflower', t: 3.6, colors: ['#a77be6', '#d9c2ff'] },
  { id: 'frogspawn', t: 4.2, colors: ['#6fc46d', '#c8f0a8'] },
  { id: 'shell', t: 5.24, auto: true, colors: ['#43bdb4', '#b88df0'] },
];
const SHOW = [6.7, 6.9]; // 완성한 모기향을 들어 보인다
const POUNDS = [6.3, 6.39, 6.48, 6.56];
const CATCH = [1, 2, 4]; // 개구리가 맡는 모기

export function createDay(k, P) {
  const { Back, lay, ACT, BURN, view, story, shake, sound, buzzPhone, Clip, through, lamp, warm, hot, TAU, clamp, mix, seg, smooth, rnd, ease, crossed } = k;
  const { art, W, H } = k;
  const $ = (id) => document.getElementById(id);
  const dist = (t) => (t - ROUTE[0][1]) * PACE;
  const items = ITEMS.map((it) => ({ ...it, d: dist(it.t), got: null, age: 9, x: 0, y: 0 }));
  const byId = Object.fromEntries(items.map((it) => [it.id, it]));
  const shell = byId.shell;
  const bag = []; // 주운 순서
  const one = (file) => new Clip({ files: [file], fps: 1, rect: [0, 0, 1, 1] });
  const sprite = (name) => art.sprites[name];

  /* ---------- 길 ---------- */
  const far = (def) => def.speed < 0.35;
  const places = [];
  ROUTE.forEach(([name, t], n) => {
    const place = { d: dist(t), layers: [] };
    for (const def of art.trip.places[name]) {
      const same = places.flatMap((p) => p.layers).find((l) => l.def.file === def.file && l.to === n - 1); // 같은 그림을 이어 쓰면 한 장으로 계속 간다
      if (same) same.to = n; else place.layers.push(new Layer(def, n));
    }
    places.push(place);
  });
  function Layer(def, n) {
    // 화면이 넓으면 반복이 눈에 띄므로 두 배로 긴 그림을 쓴다
    const long = art.wide?.trip?.[def.file], slim = [def, one(def.file)], broad = long && [long, one(long.file)];
    const cutHead = () => { if (head) head.width = head.height = 0; head = null; };
    let head = null, clip = slim[1];
    return {
      def, n, to: n,
      get clip() { return clip; },
      get list() { return (view.wide && broad || slim)[1].list; },
      hold(scale) {
        const [use, next] = view.wide && broad || slim;
        next.hold(scale);
        if (next === clip || !next.ready) return;
        clip.drop(); cutHead();
        clip = next; def = this.def = use;
      },
      drop() { slim[1].drop(); broad?.[1].drop(); cutHead(); },
      /** 장소가 시작하는 왼쪽 끝. 덤불처럼 들쭉날쭉하게 녹여 앞 장소와 잇는다. */
      edge() {
        if (head) return head;
        const im = clip.images[0], unit = im.width / def.w, w = Math.round(SEAM * unit);
        head = document.createElement('canvas');
        head.width = w; head.height = im.height;
        const g = head.getContext('2d'), fade = g.createLinearGradient(0, 0, unit * 0.09, 0);
        g.drawImage(im, 0, 0);
        fade.addColorStop(0, '#0000'); fade.addColorStop(1, '#000');
        g.globalCompositeOperation = 'destination-in';
        const mask = document.createElement('canvas'), m = mask.getContext('2d');
        mask.width = w; mask.height = im.height;
        m.fillStyle = fade;
        for (let y = 0; y < im.height; y += 3) {
          const q = y / unit, x = SEAM * 0.36 * (1 + 0.5 * Math.sin(q * 31 + n) + 0.3 * Math.sin(q * 67 + n * 2) + 0.2 * Math.sin(q * 149)) * unit;
          m.setTransform(1, 0, 0, 1, x, 0);
          m.fillRect(0, y, w * 2, 3);
        }
        g.drawImage(mask, 0, 0);
        mask.width = mask.height = 0;
        return head;
      },
      draw(left, right) {
        const ctx = k.ctx, sp = def.speed, y = def.y * H, h = def.h * H, w = def.w * W, from = places[n].d, slow = far(def); // 먼 배경은 경계가 오래 보이므로 통째로 번갈아 비춘다
        const next = places[this.to + 1];
        if (!clip.ready && sp !== 1) return;
        if (slow) {
          const a = n ? seg(run.d, from - 0.55, from + 0.35) : 1, out = next ? seg(run.d, next.d - 0.55, next.d + 0.35) : 0;
          if (a <= 0 || out >= 1) return;
          ctx.globalAlpha = smooth(a) * (sp > 0 ? 1 - smooth(out) : 1); // 하늘은 다음 하늘이 다 덮을 때까지 남는다
        }
        const edge = slow ? -1e9 : rider.x + (from - run.d) * sp * W;
        const end = slow || !next ? 1e9 : rider.x + (next.d - run.d) * sp * W + SEAM * W;
        const base = slow ? rider.x - run.d * sp * W : edge;
        if (!clip.ready) { // 순식간에 넘겨 아직 안 풀렸으면 땅 색만 먼저 깐다
          const a = n ? Math.max(left, edge + SEAM * W / 2) : left, b = Math.min(right, end);
          ctx.fillStyle = n === 2 ? '#f1d06b' : '#bebc52';
          if (b > a) ctx.fillRect(a, y + h * 0.05, b - a, h);
          return;
        }
        let i = Math.floor((left - base) / w);
        if (n && !slow) i = Math.max(i, 0);
        for (let x = base + i * w; x < Math.min(right, end); x += w, i++) {
          if (n && !slow && i === 0) {
            const e = this.edge(), im = clip.images[0], ew = e.width / im.width * w;
            ctx.drawImage(e, x, y, ew, h);
            ctx.drawImage(im, e.width, 0, im.width - e.width, im.height, x + ew, y, w - ew + 1.2, h);
          }
          else clip.draw(0, x, y, w + 1.2, h);
        }
        ctx.globalAlpha = 1;
      },
    };
  }
  // 먼 층부터, 같은 층이면 나중 장소가 위에 오게 그린다
  const order = places.flatMap((p) => p.layers).sort((a, b) => a.def.speed - b.def.speed || a.n - b.n);
  const run = { d: NaN, v: 0, phase: 0 };
  const rider = { x: W / 2, hop: 0, vy: 0, lean: 0, squash: 0 };
  const grit = []; // 흙먼지
  const frame = (r) => [r[0] * W, r[1] * H, r[2] * W, r[3] * H];
  const swapAt = places[2].d - 0.05;
  const vehicle = () => sprite(run.d < swapAt ? 'rider-bike' : 'rider-car');

  function roll(dt, t) {
    const want = (clamp(t, ACT.portal[0], ACT.shop[1]) - ACT.portal[0]) * PACE;
    if (Number.isNaN(run.d) || Math.abs(want - run.d) > 4) run.d = want - Math.sign(want - (run.d || want)) * 0.8;
    const before = run.d;
    run.d += (want - run.d) * ease(dt, 3.4); // 손을 멈춰도 조금 더 굴러가다 선다
    const step = run.d - before;
    if (dt > 0) run.v += (step / dt - run.v) * ease(dt, 10);
    const ride = vehicle(), on = t > ACT.portal[0] && t < ACT.shop[1];
    run.phase += clamp(step / (ride.stride || 0.4), -0.45, 0.45);
    rider.x = (ride.rect[0] + ride.rect[2] / 2) * W;
    // 탈것이 바뀌는 곳에서 한 번 뛰어오른다
    if (on && crossed(swapAt, Math.min(before, run.d), Math.max(before, run.d))) { rider.hop = Math.max(rider.hop, 1); rider.vy = 900; puff(rider.x, 14, 320); }
    rider.vy -= 3600 * dt;
    rider.hop = Math.max(0, rider.hop + rider.vy * dt);
    if (!rider.hop && rider.vy < -300) { rider.squash = 1; puff(rider.x, 5, 160); }
    if (!rider.hop) rider.vy = 0;
    rider.squash *= 1 - ease(dt, 9);
    rider.lean += (clamp(run.v / 9, -1, 1) - rider.lean) * ease(dt, 6);
    const fast = Math.abs(run.v);
    if (on && !rider.hop && fast > 1.1 && Math.random() < dt * Math.min(fast, 7) * 7) puff(rider.x - Math.sign(run.v) * ride.rect[2] * W * 0.34, 1, 90);
    for (let i = grit.length; i--;) {
      const p = grit[i];
      p.t += dt; p.x += p.vx * dt - step * W; p.y += p.vy * dt; p.vy += 60 * dt;
      if (p.t > p.life) grit.splice(i, 1);
    }
  }
  function puff(x, n, v) {
    const y = (art.trip.wheelY || 0.78) * H;
    for (let i = 0; i < n && grit.length < 60; i++) grit.push({ x: x + rnd(-60, 60), y: y - rnd(0, 20), vx: rnd(-v, v), vy: -rnd(20, v * 0.6), t: 0, life: rnd(0.35, 0.8), r: rnd(14, 34) });
  }

  /* ---------- 재료 ---------- */
  const cut = { open: 0, age: 0, want: false };
  function collect(it, by) {
    if (it.got) return;
    it.got = by; it.age = 0; it.sx = it.x; it.sy = it.y;
    if (!bag.includes(it)) bag.push(it);
    sound.play('pick', by === 'hand' ? 1 : 0.7);
    if (by === 'hand') buzzPhone(12);
    if (it !== shell && by === 'hand') { rider.vy = Math.max(rider.vy, 520); rider.hop = Math.max(rider.hop, 1); }
  }
  function lose(it) { it.got = null; const i = bag.indexOf(it); if (i >= 0) bag.splice(i, 1); }
  function gather(dt, t) {
    for (const it of items) {
      it.age += dt;
      if (it === shell || !it.auto) continue;
      if (!it.got && (run.d > it.d + 0.1 || t > ACT.shop[0])) collect(it, 'auto');
      else if (it.got === 'auto' && run.d < it.d - 0.6) lose(it);
    }
    if (!shell.got && t >= ACT.cut[1]) collect(shell, 'auto');
    else if (shell.got && t < ACT.cut[0] - 0.12) lose(shell);
    const was = cut.want;
    cut.want = t >= ACT.cut[0] && t < ACT.shop[0] && (!shell.got || shell.age < 0.55);
    if (cut.want && !was) { cut.age = 0; if (cut.open < 0.1) sound.play('cutin'); }
    cut.age += dt;
    cut.open += ((cut.want ? 1 : 0) - cut.open) * ease(dt, cut.want ? 15 : 11);
    if (cut.open < 0.004) cut.open = 0;
  }
  /** 위쪽 시계와 소리 단추 사이에 주운 순서로 쌓인다(화면 px). */
  const row = { x: 112, y: 34, k: 1 };
  const slot = (i) => [row.x + i * 46 * row.k, row.y];

  /* ---------- 작업실 ---------- */
  const ws = art.workshop, wsPlate = new Back(ws.plate, art.wide?.plates.workshop, art.wide?.workshopRect || art.wide?.rect, '#3b6a52'), wsClips = {};
  for (const name in ws.clips) wsClips[name] = new Clip({ ...ws.clips[name], edge: [26, 22] });
  const bits = [], shop = { pound: -1, hit: false, show: 0, ring: 1, idle: 0, x: 0, y: 0, s: 1 };
  const mortar = [ws.mortar[0] * W, ws.mortar[1] * H], float = [ws.coil[0] * W, ws.coil[1] * H];
  const inside = (t) => bag.filter((it, i) => t >= dropAt(i) + 0.14);
  const dropAt = (i) => ACT.drop + i * 0.085;
  function strike() {
    if (shop.pound >= 0 && shop.pound < ws.hit + 1) return;
    shop.pound = ws.hit - 1.8; shop.hit = false;
  }
  function work(dt, t, from) {
    const on = t > ACT.shop[0] && t < ACT.night[1];
    if (on && t < ACT.gather[0] + 0.02) for (const at of POUNDS) if (crossed(at, from, t)) strike();
    for (let i = 0; i < bag.length; i++) if (on && crossed(dropAt(i) + 0.14, from, t)) splash(bag[i], 5, 380);
    shop.idle += dt;
    shop.show = t > SHOW[0] ? shop.show + dt : 0;
    shop.ring = Math.min(1, shop.ring + dt / 0.3);
    if (shop.pound >= 0) {
      const c = wsClips.pound;
      shop.pound += dt * 11;
      if (!shop.hit && shop.pound >= ws.hit) {
        shop.hit = true; shop.ring = 0;
        shake.trauma = Math.max(shake.trauma, 0.42);
        sound.play('pound'); buzzPhone(16);
        for (const it of inside(t)) splash(it, 5, 620, true);
      }
      if (shop.pound >= c.count) shop.pound = -1;
    }
    if (on && crossed(ACT.gather[1], from, t)) { sound.play('made'); splash(shell, 10, 520); }
    for (let i = bits.length; i--;) {
      const b = bits[i];
      b.t += dt; b.vy += 2300 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      if (b.t > 0.12 && b.y > mortar[1] + 14 && b.vy > 0) bits.splice(i, 1); // 절구로 도로 떨어진다
    }
  }
  function splash(it, n, v, whole) {
    for (let i = 0; i < n; i++) bits.push({ x: mortar[0] + rnd(-50, 50), y: mortar[1], vx: rnd(-0.3, 0.3) * v, vy: -rnd(0.7, 1.25) * v, a: rnd(0, TAU), va: rnd(-9, 9), r: rnd(6, 13), t: 0, color: it.colors[i % 2], it: whole && !i ? it : null });
  }

  /* ---------- 그리기 ---------- */
  const put = (x, y, s) => k.ctx.setTransform(s * view.dpr, 0, 0, s * view.dpr, x * view.dpr, y * view.dpr);
  const screen = () => put(0, 0, 1);
  const pane = () => {
    const g = k.ctx;
    put(view.x, view.y, view.s);
    g.beginPath();
    for (const shape of view.wide ? [PANE, PANE2] : [PANE]) { shape.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
    g.clip();
  };
  /** 비스듬한 띠(화면 px). 컷인이 이 모양으로 열리고, 작업실도 같은 모양으로 열린다. */
  const tilt = () => Math.min(0.1405 * view.w / 2, view.h * 0.13); // 가로로 긴 화면에서는 덜 기운다
  const band = (half, mid = view.h / 2) => {
    const ctx = k.ctx, w = view.w, slope = tilt();
    ctx.beginPath(); ctx.moveTo(-4, mid + slope - half); ctx.lineTo(w + 4, mid - slope - half); ctx.lineTo(w + 4, mid - slope + half); ctx.lineTo(-4, mid + slope + half); ctx.closePath();
  };
  const jolt = () => { const q = shake.trauma * shake.trauma; return [Math.sin(shake.t * 1.7) * 9 * q, Math.sin(shake.t * 2.3) * 8 * q]; };
  const cam = { x: 0, y: 0, s: 1 };
  // 길은 넓은 화면에서 땅 쪽으로 조금 다가가 빈 하늘을 줄인다. 배율과, 다 들어갔을 때의 왼쪽과 위쪽 자리
  const zoomed = () => view.s0 * mix(1, 1.22, view.p);
  const roadX = () => mix(0.5, 0.57, view.p) * view.w - mix(W / 2, 415, view.p) * zoomed();
  const roadY = () => mix(view.oy, view.h * 0.79 - 0.78 * H * zoomed(), view.p);

  function drawTrip(now, t, clip) {
    const ctx = k.ctx, [x0, y0, x1, y1] = clip;
    // 창 크기에 맞춰 작게 보이던 바깥이 그대로 커져 화면을 채운다
    const z = Math.min(1, Math.max((x1 - x0) / view.w, (y1 - y0) / view.h)), cx = (x0 + x1) / 2, cy = mix((y0 + y1) / 2, view.h / 2, z);
    const [jx, jy] = jolt();
    cam.s = zoomed() * z;
    cam.x = cx + (roadX() - view.w / 2) * z + jx;
    cam.y = cy + (roadY() - view.h * mix(0.64, 0.5, z)) * z + jy;
    put(cam.x, cam.y, cam.s);
    const left = (x0 - cam.x) / cam.s, right = (x1 - cam.x) / cam.s;
    const here = places.findLastIndex((p) => p.d <= run.d), from = Math.max(here, 0);
    // 지금 장소의 그림과, 화면에 들어온 다음 장소의 길이 다 풀려야 그린다
    const ready = vehicle().ready && order.every((l) => l.clip.ready || !(l.n <= from && from <= l.to || l.def.speed === 1 && l.n === from + 1 && rider.x + (places[l.n].d - run.d) * W < right));
    if (!ready) { k.rough('trip', 1, from); put(cam.x, cam.y, cam.s); }
    else for (const front of [false, true]) {
      for (const l of order) if (!!l.def.front === front) l.draw(left, right);
      if (!front) { drawRider(now, t); drawGrit(); }
    }
    drawItems(now, left, right); // 앞 풀숲에 가리지 않게 맨 위에
    if (Math.abs(run.v) > 3.4) streaks(now, left, right);
  }
  function drawRider(now, t) {
    const c = vehicle(), ctx = k.ctx;
    if (!c.ready) return;
    const [x, y, w, h] = frame(c.rect), q = rider.squash, road = Math.sin(run.d * 21) * Math.min(Math.abs(run.v), 4) * 1.1;
    const idle = Math.sin(now / 1000 * 2.2) * 0.006;
    ctx.save();
    const come = 1 - smooth(seg(t, ACT.portal[0] + 0.12, ACT.portal[1] - 0.1)); // 창 왼쪽에서 달려 들어온다
    ctx.translate(x + w / 2 + rider.lean * 26 - come * W, y + h - rider.hop + road);
    ctx.rotate(rider.lean * -0.035 + (rider.hop ? clamp(rider.vy / 9000, -0.08, 0.08) * -1 : 0));
    ctx.scale(1 + q * 0.07, 1 - q * 0.09 + idle);
    const i = ((run.phase % 1) + 1) % 1 * c.count;
    c.draw(i, -w / 2, -h, w, h);
    ctx.restore();
  }
  const trunk = () => {
    const c = vehicle(), [x, y, w, h] = frame(c.rect), at = c.trunk || [0.25, 0.5];
    return [cam.x + (x + at[0] * w) * cam.s, cam.y + (y + at[1] * h - rider.hop) * cam.s];
  };
  function drawGrit() {
    const ctx = k.ctx;
    ctx.fillStyle = run.d < swapAt ? '#cfae7c' : '#f0dcab';
    for (const p of grit) { const q = p.t / p.life; ctx.globalAlpha = 0.5 * (1 - q); ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + q), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function streaks(now, left, right) {
    const ctx = k.ctx, a = clamp((Math.abs(run.v) - 3.4) / 5) * 0.5, span = right - left + 400;
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineWidth = 5;
    for (let i = 0; i < 9; i++) {
      const x = left - 200 + ((i * 377 - run.d * W * (1.5 + i % 3 * 0.3)) % span + span) % span, y = H * (0.3 + (i * 0.618 % 1) * 0.5);
      ctx.globalAlpha = a * (0.5 + i % 2 * 0.5);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 90 + Math.abs(run.v) * 12, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const itemY = () => mix(0.845, 0.822, view.p) * H, itemK = () => clamp(0.36 / zoomed(), 1, 1.5); // 작은 가로 화면에서는 재료를 조금 키운다
  function drawItem(it, x, y, s, turn = 0) {
    const c = sprite('item-' + it.id), ctx = k.ctx;
    if (!c?.ready) return;
    const w = s * Math.min(1, c.w / c.h), h = s * Math.min(1, c.h / c.w);
    ctx.save(); ctx.translate(x, y); ctx.rotate(turn); c.draw(0, -w / 2, -h / 2, w, h); ctx.restore();
  }
  function twinkle(x, y, r, a) {
    const ctx = k.ctx;
    ctx.globalAlpha = a; ctx.fillStyle = '#fffbe0';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4, d = i % 2 ? r * 0.2 : r; ctx.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d); }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawItems(now, left, right) {
    const ctx = k.ctx, s = now / 1000;
    for (const it of items) {
      const x = rider.x + (it.d - run.d) * W, bob = Math.sin(s * 3 + it.t * 9) * 9, ground = itemY(), big = itemK(), y = ground + bob - 20;
      it.x = cam.x + x * cam.s; it.y = cam.y + y * cam.s;
      if (it.got || (it === shell && cut.open > 0.3) || x < left - 120 || x > right + 120) continue;
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#22301c';
      ctx.beginPath(); ctx.ellipse(x, ground + 66, 62 - bob, 13, 0, 0, TAU); ctx.fill();
      const r = 175 + Math.sin(s * 4) * 16;
      ctx.globalAlpha = 0.85; ctx.drawImage(hot, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; // 밝은 풀밭에서도 보이게 덮어 칠한다
      drawItem(it, x, y, 148 * big, Math.sin(s * 2 + it.t) * 0.08);
      for (let i = 0; i < 4; i++) { const q = (s * 0.9 + i * 0.25) % 1, a = i * 2.4 + Math.floor(s * 0.9 + i * 0.25) * 1.7; twinkle(x + Math.cos(a) * 82, y + Math.sin(a) * 74, 26 * Math.sin(q * Math.PI), Math.sin(q * Math.PI)); }
    }
  }
  function drawCut(now) {
    if (!cut.open || !cutin.face.ready) return;
    const ctx = k.ctx, w = view.w, h = view.h, mid = h * cutin.middle, half = h * cutin.height / 2 * cut.open, slope = tilt(), s = now / 1000;
    screen();
    ctx.save();
    band(half + 5, mid); ctx.fillStyle = '#fff6d8'; ctx.fill();
    band(half, mid); ctx.clip();
    const rays = cutin.rays, face = cutin.face;
    ctx.fillStyle = '#f2b33c'; ctx.fillRect(0, 0, w, h);
    if (rays.ready) { const im = rays.now, rw = Math.max(w * mix(1.25, 1.04, view.p), (h * mix(0.48, 0.42, view.p) + 2 * slope * view.p) * im.w / im.h), rh = rw * im.h / im.w; im.draw(0, w / 2 - rw / 2 + Math.sin(s * 9) * 5, mid - rh / 2, rw, rh); }
    if (face.ready) {
      // 몸 아래 잘린 선은 띠의 아래 변 밖에 둔다
      const fw = Math.min(w * cutin.width, h * mix(0.62, 0.68, view.p)), fh = fw * face.h / face.w, slide = (1 - Math.min(1, cut.age / 0.26)) ** 3 * -w * 0.6;
      face.draw(Math.min(cut.age * face.fps, face.count - 1), w * mix(0.36, 0.5, view.p) - fw / 2 + slide, mid + h * cutin.height / 2 + slope * mix(0.9, 0.5, view.p) - fh, fw, fh);
    }
    ctx.restore();
    if (shell.got) return;
    const pop = clamp((cut.age - 0.25) / 0.2), x = w * mix(0.77, 0.74, view.p), y = mid - slope * 0.5, big = Math.min(w * 0.36, mix(150, Math.max(90, h * 0.26), view.p)) * (pop + Math.sin(pop * Math.PI) * 0.3) * (1 + Math.sin(s * 5) * 0.03);
    shell.x = x; shell.y = y;
    lamp(hot, x, y, big * 0.95, 0.9 * pop);
    drawItem(shell, x, y, big, Math.sin(s * 2.6) * 0.1);
    for (let i = 0; i < 5; i++) { const q = (s * 1.2 + i * 0.2) % 1; twinkle(x + Math.cos(i * 2.2) * big * 0.55, y + Math.sin(i * 2.2) * big * 0.5, 15 * Math.sin(q * Math.PI), pop * Math.sin(q * Math.PI)); }
  }
  function drawBag(now, t) {
    const show = seg(t, ACT.portal[0] + 0.1, ACT.portal[1] - 0.2);
    if (!show || t > ACT.gather[0]) return;
    screen();
    const ctx = k.ctx, end = [shop.x + mortar[0] * shop.s, shop.y + mortar[1] * shop.s];
    bag.forEach((it, i) => {
      const [x, y] = slot(i), a = it.age, fall = seg(t, dropAt(i), dropAt(i) + 0.14);
      if (fall >= 1) return;
      if (fall > 0) { // 줄에서 절구로 떨어진다
        const side = mix(Math.max(x, view.w * 0.88), end[0], view.p), u = 1 - fall; // 글을 피해 오른쪽으로 돌아 떨어진다
        drawItem(it, u * u * u * x + 3 * u * fall * side + fall ** 3 * end[0], mix(y, end[1], fall ** 1.8), mix(42 * row.k, 74, Math.sin(fall * Math.PI)), fall * 5);
        return;
      }
      if (a < 0.46) { // 튀어 올라 짐칸으로
        const q = a / 0.46, [bx, by] = trunk(), lift = Math.min(150, view.h * 0.18);
        drawItem(it, mix(it.sx, bx, q), mix(it.sy, by, q * q) - Math.sin(q * Math.PI) * lift, mix(78, 40, q), q * 6);
      } else if (a < 0.86) {
        const q = smooth((a - 0.46) / 0.4), [bx, by] = trunk();
        drawItem(it, mix(bx, x, q), mix(by, y, q), mix(34, 42 * row.k, q), 0);
      } else {
        const q = clamp((a - 0.86) / 0.22), pop = 1 + Math.sin(q * Math.PI) * 0.35;
        ctx.globalAlpha = show;
        drawItem(it, x, y, 42 * row.k * pop, 0);
        ctx.globalAlpha = 1;
      }
    });
  }

  function drawShop(now, t) {
    const ctx = k.ctx, z = mix(1.1, 1.03, smooth(seg(t, ACT.shop[0], ACT.gather[0]))), [jx, jy] = jolt();
    shop.s = view.s0 * z;
    shop.x = view.w / 2 + (lay(480, 0.63) - view.w / 2) * z + jx;
    shop.y = view.h * 0.6 + (view.oy - view.h * 0.6) * z + jy;
    put(shop.x, shop.y, shop.s);
    view.span[0] = -shop.x / shop.s - 8; view.span[1] = (view.w - shop.x) / shop.s + 8;
    const idle = wsClips.craft_idle, show = wsClips.present;
    if (!wsPlate.ready || !(idle.ready || wsClips.pound.ready || show.ready)) { k.rough('shop'); put(shop.x, shop.y, shop.s); }
    else {
      wsPlate.draw();
      if (t > SHOW[0] && show.ready) show.drawRect(Math.min((show.count - 1) * Math.max(shop.show / 1.1, seg(t, ...SHOW)), show.count - 1));
      else if (shop.pound >= 0 && wsClips.pound.ready) wsClips.pound.drawRect(shop.pound);
      else if (idle.ready) idle.drawRect(shop.idle * 5 % idle.count);
    }
    if (shop.ring < 1) {
      ctx.globalAlpha = (1 - shop.ring) * 0.8; ctx.strokeStyle = '#ffe7a8'; ctx.lineWidth = 9 * (1 - shop.ring) + 1;
      ctx.beginPath(); ctx.ellipse(mortar[0], mortar[1], 90 + shop.ring * 190, 26 + shop.ring * 60, 0, 0, TAU); ctx.stroke();
    }
    for (const b of bits) {
      ctx.globalAlpha = Math.min(1, b.t * 20);
      if (b.it) drawItem(b.it, b.x, b.y, 74, b.a);
      else { ctx.fillStyle = b.color; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.beginPath(); ctx.ellipse(0, 0, b.r, b.r * 0.55, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    }
    ctx.globalAlpha = 1;
    // 빛이 절구에서 올라와 한곳으로 감긴다
    const g = seg(t, ACT.gather[0], ACT.gather[1]);
    if (g > 0) {
      const a = Math.min(1, g * 4) * (1 - seg(t, ACT.night[0], ACT.night[1]));
      lamp(warm, mix(mortar[0], float[0], g), mix(mortar[1], float[1], g), 260 + g * 60, 0.75 * a * (1 - 0.6 * seg(t, ...SHOW)));
      for (let i = 0; i < 26; i++) {
        const q = clamp(g * 1.5 - i * 0.018), r = (1 - q) * 210 * Math.sin(Math.min(1, q * 1.6) * Math.PI / 2) + 26 * (1 - q), an = i * 2.4 + q * 7 + now * 0.001;
        if (q <= 0 || g >= 1) continue;
        lamp(i % 3 ? hot : warm, mix(mortar[0], float[0], q) + Math.cos(an) * r, mix(mortar[1], float[1], q) + Math.sin(an) * r * 0.5, 22 + i % 5 * 7, 0.9);
      }
    }
  }
  /** 완성된 모기향은 배경이 바뀌는 동안 그대로 떠서 접시 위까지 간다. */
  function drawCoil(now, t) {
    const c = art.sprites.coil, born = seg(t, ACT.night[0], ACT.night[0] + 0.05);
    if (!c.ready || born <= 0 || story.coilOn) return;
    const go = smooth(seg(t, ACT.night[0] + 0.07, ACT.night[1] + 0.02)), r = c.rect;
    const w0 = 0.21 * W * shop.s, w1 = r[2] * W * view.s, x0 = shop.x + float[0] * shop.s, y0 = shop.y + float[1] * shop.s;
    const x1 = view.x + (r[0] + r[2] / 2) * W * view.s, y1 = view.y + (r[1] - 0.5 + r[3] / 2) * H * view.s;
    const x = mix(x0, x1, go), y = mix(y0, y1, go) - Math.sin(go * Math.PI) * 30, w = mix(w0, w1, go), h = w * mix(1, (r[3] * H) / (r[2] * W), go); // 손에 든 둥근 모양이 눕는다
    screen();
    lamp(warm, x, y, w * 1.1, 0.75 * (1 - go * 0.8));
    k.ctx.globalAlpha = born;
    c.draw(0, x - w / 2, y - h / 2, w, h);
    k.ctx.globalAlpha = 1;
  }

  /* ---------- 개구리 ---------- */
  const spot = sprite('frog-idle')?.rect, LEAP = 0.62, POSES = ['frog-idle', 'frog-hop', 'frog-tongue', 'frog-swallow'];
  const frogger = {
    state: 'off', t: 0, queue: [], shot: null, gulp: 9, sat: 9, weight: 0,
    on() { return !!byId.frogspawn.got && !!spot; },
    wants(m) { return this.on() && CATCH.includes(m.i); },
    /** 취한 모기를 혀로 잡을 차례에 넣는다. 아직 오지 않았거나 맡지 않은 모기면 false. */
    take(m) {
      if (!this.wants(m) || (this.state !== 'sit' && this.state !== 'in')) return false;
      if (this.shot?.m !== m && !this.queue.includes(m)) this.queue.push(m);
      return true;
    },
    mouth() { const at = sprite('frog-tongue').mouth, [x, y, w, h] = frame(spot); return [x + at[0] * w, y + at[1] * h - story.rise]; },
    /** 자는 그림에서 이불이 올라온 높이. 그림 12장마다 잰 값 사이를 잇는다. */
    ride(at) { const r = sprite('frog-idle').ride.sleep, i = at % r.length | 0; return -mix(r[i], r[(i + 1) % r.length], at % 1); },
    /** 부리를 가로지르지 않고 혀가 닿는 자리인지. */
    clear(m) { const [mx, my] = this.mouth(); return m.x < 430 || m.y < my - (m.x - mx) * 0.65; },
    step(dt, t) {
      const here = this.on() && story.lit && t > BURN[0] + 0.03 && POSES.every((n) => sprite(n).ready); // 그림이 늦으면 나타나지 않는다
      this.t += dt; this.gulp += dt; this.sat += dt;
      this.weight += ((this.state === 'sit' ? 1 : 0) - this.weight) * ease(dt, 5);
      if (here && this.state === 'off') { this.state = t > BURN[1] - 0.3 ? 'sit' : 'in'; this.t = 0; }
      else if (this.state === 'in' && this.t > LEAP) { this.state = 'sit'; this.t = this.sat = 0; sound.play('perch'); }
      else if (!here && (this.state === 'sit' || this.state === 'in')) { this.state = 'out'; this.t = 0; this.release(); }
      else if (this.state === 'out' && this.t > 0.4) this.state = 'off';
      if (this.state !== 'sit') return;
      const shot = this.shot;
      if (!shot) {
        const i = this.queue.findIndex((m) => m.up && this.clear(m) && Math.abs(view.x + m.x * view.s - view.w / 2) < view.w / 2 - 24 && view.y + m.y * view.s > 24); // 화면 안에 들어왔을 때만 잡는다
        if (i >= 0 && this.gulp > 0.22) { this.shot = { m: this.queue.splice(i, 1)[0], t: 0, x: 0, y: 0 }; }
        return;
      }
      shot.t += dt;
      const [mx, my] = this.mouth(), m = shot.m;
      if (shot.t < 0.14) { const q = 1 - (1 - shot.t / 0.14) ** 2; shot.x = mix(mx, m.x, q); shot.y = mix(my, m.y, q); return; }
      if (!shot.hit) { shot.hit = true; shot.bx = m.x; shot.by = m.y; m.state = 'caught'; sound.play('lash'); shake.trauma = Math.max(shake.trauma, 0.22); }
      const q = clamp((shot.t - 0.2) / 0.17) ** 2;
      shot.x = m.x = mix(shot.bx, mx, q); shot.y = m.y = mix(shot.by, my, q);
      if (q >= 1) { m.state = 'eaten'; this.shot = null; this.gulp = 0; sound.play('gulp'); }
    },
    release() {
      if (this.shot?.m.state === 'caught') this.shot.m.state = 'fly';
      this.shot = null; this.queue.length = 0;
    },
    draw() {
      if (this.state === 'off' || !spot) return;
      const ctx = k.ctx, [x, y, w, h] = frame(spot), feet = sprite('frog-idle').feet * h;
      let dx = 0, dy = 0, c = sprite('frog-idle'), i = this.t * c.fps % c.count, alpha = 1;
      // 내려앉으면 이불이 꺼졌다 올라오고, 몸도 눌렸다 펴진다
      const dip = this.dip();
      if (this.state === 'in' || this.state === 'out') { // 창문 쪽에서 한 번에 뛰어든다
        const q = this.state === 'in' ? Math.min(1, this.t / LEAP) : 1 - Math.min(1, this.t / 0.4);
        dx = (q - 1) * 430; dy = (1 - q) * 90 - Math.sin(q * Math.PI) * 190; alpha = seg(q, 0, 0.15);
        c = sprite('frog-hop'); i = q * c.count;
      } else if (this.shot) { c = sprite('frog-tongue'); i = Math.min(1.5 + this.shot.t * c.fps, c.count - 1); }
      else if (this.gulp < sprite('frog-swallow').count / sprite('frog-swallow').fps) { c = sprite('frog-swallow'); i = this.gulp * c.fps; }
      dy += dip * 9 - story.rise;
      ctx.save();
      ctx.translate(x + w / 2 + dx, y + feet + dy);
      ctx.scale(1 + dip * 0.1, 1 - dip * 0.16);
      const pose = (clip, a) => { if (clip?.ready && a > 0.01) { ctx.globalAlpha = a * alpha; clip.draw(i, -w / 2, -feet, w, h); } };
      const dark = c.looks.night?.ready && story.light < 0.99; // 불이 붙거나 꺼지는 잠깐
      if (dark) pose(c.looks.night, 1);
      pose(c, dark ? story.light : 1);
      pose(c.looks.dawn, story.hue);
      ctx.restore();
      ctx.globalAlpha = 1;
    },
    dip() { return this.state === 'sit' && this.sat < 0.5 ? Math.sin(this.sat / 0.5 * Math.PI) * (1 - this.sat) : 0; },
    /** 이불이 눌린 자국. 이불 밖으로 나가지 않으며, 내려앉을 때 짙어진다. */
    drawShade() {
      if (this.weight < 0.02) return;
      const ctx = k.ctx, [x, y, , h] = frame(spot), dip = this.dip(), y0 = y + sprite('frog-idle').feet * h - story.rise + dip * 9;
      ctx.save();
      k.onQuilt();
      for (const [dx, dy, rx, ry, a] of [[165, -12, 150, 20, 0.34], [112, -4, 44, 8, 0.42], [184, -5, 44, 8, 0.42], [244, -40, 40, 8, 0.36]]) { // 몸통, 뒷발, 앞발 둘
        ctx.save();
        ctx.translate(x + dx, y0 + dy); ctx.scale(rx, ry * (1 + dip * 0.5));
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, '#4a1c10'); g.addColorStop(0.4, '#4a1c10a0'); g.addColorStop(1, '#4a1c1000');
        ctx.globalAlpha = a * this.weight; ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
      ctx.restore();
    },
    drawTongue() {
      if (!this.shot) return;
      const ctx = k.ctx, [mx, my] = this.mouth(), { x, y } = this.shot, bend = 26 * Math.sin(this.shot.t * 30);
      ctx.lineCap = 'round';
      for (const [color, wide] of [['#7c2436', 20], ['#f0788c', 13]]) {
        ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = wide;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo((mx + x) / 2 + bend, (my + y) / 2 - 18, x, y); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, wide * 0.95, 0, TAU); ctx.fill();
      }
    },
  };

  /* ---------- 바깥과 만나는 곳 ---------- */
  const cutin = { middle: art.cutin.middle, height: art.cutin.height, width: art.cutin.face.width, rays: new Back(art.cutin.rays, art.wide?.plates.rays), face: new Clip(typeof art.cutin.face === 'string' ? { files: [art.cutin.face], fps: 1 } : { fps: art.cutin.fps || 12, ...art.cutin.face }) };
  let last = NaN;
  const inCut = (y) => Math.abs(y - view.h * cutin.middle) < view.h * 0.24;
  const inMortar = (x, y) => Math.hypot(x - shop.x - mortar[0] * shop.s, y - shop.y - mortar[1] * shop.s) < Math.min(view.w * 0.42, 340 * shop.s + 30);
  const near = (x, y) => {
    const it = items.filter((i) => !i.got).map((i) => [Math.hypot(i.x - x, i.y - y), i]).sort((a, b) => a[0] - b[0])[0];
    return it && it[0] < Math.max(74 * (1 - view.p * 0.3), 105 * zoomed()) ? it[1] : null;
  };
  const live = () => last > ACT.portal[1] - 0.15 && last < ACT.shop[0];
  const api = {
    frogger,
    get frog() { return !!byId.frogspawn.got; },
    stock() {
      // 땅부터 먼저 푼다
      const on = (what, scale, ...spans) => ({ what, scale, spans }), LEAVE = [4.25, 4.95, 5.95], all = (n, a) => [...places[n].layers].sort((p, q) => Math.abs(p.def.speed - 1) - Math.abs(q.def.speed - 1)).map((l) => ({ what: l, get scale() { return view.wide ? 1.3 : 1; }, get spans() { // 옆으로 더 보이는 만큼 일찍 풀고 늦게 치운다
        const more = (px) => far(l.def) ? 0 : Math.max(0, px / zoomed() - 485) / (W * l.def.speed * PACE), at = roadX() + rider.x * zoomed();
        return [[n ? a - more(view.w - at) : a, LEAVE[l.to] + more(at)]];
      } }));
      return [
        on(sprite('rider-bike'), 0.94, [2, 4.75]), on(sprite('rider-car'), 0.94, [3.9, 5.9]),
        ...all(0, 1.85), ...all(1, 2.95), ...all(2, 3.55),
        ...items.map((it) => on(sprite('item-' + it.id), 1, [2, 7.11])), on(cutin.rays, 0.8, [4.3, 5.7]), on(cutin.face, 1, [4.3, 5.7]),
        on(wsPlate, view.wide ? 0.9 : 0.6, [5.1, 7.11]), on(wsClips.craft_idle, 0.8, [5.1, 6.76]), on(wsClips.pound, 0.8, [5.4, 6.76]), on(wsClips.present, 0.8, [5.95, 7.11]),
        // 개구리는 부르는 재료를 주웠을 때만 푼다
        ...POSES.flatMap((n) => { const c = sprite(n); return [[c, 99], [c.looks.night, BURN[0] + 0.5], [c.looks.dawn, 99]]; })
          .filter(([c]) => c).map(([what, end]) => ({ what, scale: 0.9, get spans() { return frogger.on() ? [[8.05, end]] : []; } })),
      ];
    },
    /** 압축본을 미리 받아 둔다. 푸는 일은 그 시간이 다가올 때 한다. */
    async load(shelf) {
      const files = new Set(shelf.flatMap(({ what }) => what.list || what.clip?.list || [])), queue = [...files];
      const next = async () => { while (queue.length) await k.ask(queue.shift(), 0); };
      await Promise.all([next(), next()]);
    },
    step(dt, t) {
      const from = Number.isNaN(last) ? t : last;
      last = t;
      roll(dt, t); gather(dt, t); work(dt, t, from); frogger.step(dt, t);
    },
    draw(now, t) {
      const ctx = k.ctx;
      if (t > ACT.portal[0] && t < ACT.shop[1]) {
        const x0 = Math.max(0, view.x - (view.wide ? 390 * view.s : 0)), y0 = Math.max(0, view.y + 473 * view.s);
        const x1 = Math.min(view.w, view.x + 330 * view.s), y1 = Math.min(view.h, view.y + 884 * view.s);
        const inPane = t < ACT.portal[1], clip = inPane ? [x0, y0, x1, y1] : [0, 0, view.w, view.h];
        const shown = seg(t, ACT.portal[0], ACT.portal[0] + 0.1);
        const scene = () => {
          const g = k.ctx;
          g.save();
          if (inPane) pane();
          drawTrip(now, t, clip);
          g.restore();
        };
        if (shown >= 1) scene();
        else { ctx.save(); pane(); through(shown, scene); ctx.restore(); }
        drawCut(now);
      }
      if (t > ACT.shop[0] && t < ACT.night[1]) {
        const open = smooth(seg(t, ...ACT.shop)), shut = smooth(seg(t, ...ACT.night));
        if (open < 1) {
          const half = open * (view.h * 0.5 + tilt() + 8);
          screen(); band(half + 5); ctx.fillStyle = '#fff6d8'; ctx.fill();
          ctx.save(); band(half); ctx.clip(); drawShop(now, t); ctx.restore();
        } else if (shut > 0) { // 모기향만 남기고 같은 띠로 닫힌다
          const mid = shop.y + float[1] * shop.s, half = (1 - shut) * (Math.max(mid, view.h - mid) + tilt() + 8);
          screen(); band(half + 5, mid); ctx.fillStyle = '#fff6d8'; ctx.fill();
          ctx.save(); band(half, mid); ctx.clip(); drawShop(now, t); ctx.restore();
        } else drawShop(now, t);
      }
      drawBag(now, t);
      drawCoil(now, t);
      k.world();
    },
    /** 창으로 다 들어갔을 때 오른쪽 위 유리가 화면을 가득 채우는 카메라: [x, y, 배율]. */
    portal([wx, wy]) {
      if (!view.wide) return [wx, wy + 0.018, 6.8];
      const s = view.s0, z = Math.max(view.w / (296 * s), view.h / (330 * s)), aim = (o, c, half) => (o + c * s * z - half) / (s * (z - 1));
      return [aim(view.ox, 162, view.w / 2) / W, aim(view.oy, 652, view.h / 2) / H, z];
    },
    resize: () => place(),
    /** 커서 밑에 누를 수 있는 것이 있는지. 화면 px 좌표. */
    over(x, y) {
      if (cut.open > 0.35 && !shell.got) return inCut(y);
      if (live()) return !!near(x, y);
      return last > ACT.shop[0] && last < ACT.gather[0] && inMortar(x, y);
    },
    tap(x, y) {
      if (cut.open > 0.35 && !shell.got && inCut(y)) return collect(shell, 'hand');
      if (live()) {
        const it = near(x, y);
        if (it) return collect(it, 'hand');
        const [rx, ry, rw, rh] = frame(vehicle().rect), lx = (x - cam.x) / cam.s, ly = (y - cam.y) / cam.s;
        if (lx > rx && lx < rx + rw && ly > ry && ly < ry + rh && !rider.hop) { rider.hop = 1; rider.vy = 760; }
      } else if (last > ACT.shop[0] && last < ACT.gather[0] && inMortar(x, y)) strike();
    },
    write(t, show) {
      show('sparkle', t >= 3.04 && t < 3.86 && !bag.some((it) => it.got === 'hand'));
      show('shell', cut.open > 0.5);
      $('pick').classList.toggle('near', live());
      $('pound').classList.toggle('near', t > ACT.shop[1] && t < ACT.gather[0]);
    },
    reset() { for (const it of [...bag]) lose(it); },
  };

  /* ---------- 키보드 ---------- */
  const next = () => items.find((it) => !it.got && it.d > run.d - 0.35);
  $('pick').addEventListener('click', () => {
    const it = next();
    if (!it) return;
    if (live() && Math.abs(it.d - run.d) < 0.55) { collect(it, 'hand'); const after = next(); if (after) k.go(after.t - 0.02); } else k.go(it.t - 0.02);
  });
  $('pick').addEventListener('focus', (e) => { if (e.currentTarget.matches(':focus-visible') && !live()) k.go(3.18); });
  $('pound').addEventListener('click', () => { if (last > ACT.shop[1] && last < ACT.gather[0]) strike(); });
  const place = () => { const c = $('clock'); row.k = c.offsetHeight / 24; row.y = c.offsetTop + c.offsetHeight / 2; row.x = c.offsetLeft + c.offsetWidth + 34 * row.k; };
  place();
  return api;
}
