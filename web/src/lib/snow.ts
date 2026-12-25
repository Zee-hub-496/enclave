// Home par sardiyon ki barf. Aik canvas, har flake ki tasveer pehle se bani hui: har frame mein sirf un ko nayi jagah rakhna hota hai.
const { PI, random, sin, cos, min, max, hypot, sqrt } = Math;

/** December se February. */
export const isWinter = (ts: number) => [11, 0, 1].includes(new Date(ts).getMonth());
/** Bari screen par bhi itni hi ke pass wali cheezein parhi jayein. */
export const flakesFor = (width: number, height: number) => Math.round(min(70, max(26, (width * height) / 24_000)));

/** Canvas ke har CSS pixel par kitne asli pixel. Barf naram hai, is liye bari ya tez screen par poori bareeki sirf bojh hai. */
export const denseFor = (width: number, height: number, ratio: number) => min(ratio, 1.5, sqrt(MOST / max(1, width * height)));
const MOST = 2_200_000;

export interface Spot { x: number; y: number }
/** Phenka hua gola: t 0 se 1 tak, upar se goal rasta. */
export const flight = (from: Spot, to: Spot, t: number): Spot => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - liftOf(from, to) * 4 * t * (1 - t) });
const liftOf = (from: Spot, to: Spot) => min(150, 40 + hypot(to.x - from.x, to.y - from.y) * 0.16);

interface Flake extends Spot { r: number; fall: number; sway: number; phase: number; turn: number; star: boolean; alpha: number; px: number; py: number }
interface Puff extends Spot { vx: number; vy: number; r: number; left: number }
interface Ball { from: Spot; to: Spot; t: number; time: number }
interface Splat extends Spot { left: number; bits: [number, number, number][] }
export interface Snow { gust(way: number): void; puff(x: number, y: number): void; hurl(from: Spot, to: Spot): void; flow(on: boolean): void; stop(): void }

const SIZE = 32; // tasveer ka adha rukh, chhoti kar ke lagti hai
/** soft: naram kinare wali barf. disc: saaf gol, gole aur us ke tukron ke liye. */
function picture(colour: string, kind: 'soft' | 'disc' | 'star') {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE * 2;
  const g = c.getContext('2d')!;
  g.translate(SIZE, SIZE);
  g.fillStyle = g.strokeStyle = colour;
  if (kind !== 'star') {
    g.beginPath();
    g.arc(0, 0, SIZE - 1, 0, 2 * PI);
    g.fill();
    if (kind === 'disc') return c;
    // Rang wahi rehta hai, sirf kinare ghulte hain. Rang se 'transparent' tak gradient kinare ko maila karta.
    const fade = g.createRadialGradient(0, 0, 0, 0, 0, SIZE - 1);
    fade.addColorStop(0.3, '#000');
    fade.addColorStop(1, '#0000');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(-SIZE, -SIZE, SIZE * 2, SIZE * 2);
    return c;
  }
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(0, -27); g.moveTo(-8, -23); g.lineTo(0, -15); g.lineTo(8, -23);
    g.stroke();
    g.rotate(PI / 3);
  }
  return c;
}

export function snow(canvas: HTMLCanvasElement): Snow {
  const g = canvas.getContext('2d')!;
  let [w, h, wind, extra, frame, before, slow, seen] = [0, 0, 0, 0, 0, 0, 0, 0];
  let flakes: Flake[] = [];
  let puffs: Puff[] = [];
  let balls: Ball[] = [];
  let splats: Splat[] = [];
  const white = picture('#fff', 'disc');
  let [dot, rim, star] = [white, white, white]; // rang paint() deta hai
  let dense = 1;
  let thin = 1; // kamzor device par pehle bareeki kam, phir flake kam
  let aim = 0; // hawa jahan tak jani hai: jhonka aahista uthta aur aahista baithta hai
  let calmFor = 9; // agle khud ke jhonke tak seconds
  let open = true; // band ho rahi ho to naye flake nahi aate, baqi jaldi gir jate hain
  let rush = 1;
  let share = 1; // kamzor device par kam

  const make = (y = -12): Flake => {
    // Gehrai: zyada tar door ki chhoti aur dheemi, thori si bilkul paas ki bari, dhundli aur tez.
    const near = random();
    const crystal = random() < 0.18;
    const close = !crystal && random() < 0.1;
    const r = crystal ? 5.5 + near * 4.5 : close ? 9 + near * 6 : 2 + near * near * 4.2;
    return { x: random() * w, y: y < 0 ? -r - 4 : y, r, fall: close ? 52 + near * 20 : 15 + near * 30, sway: 6 + random() * 13, phase: random() * 7, turn: (random() - 0.5) * 0.9, star: crystal, alpha: close ? 0.3 : 0.5 + near * 0.45, px: 0, py: 0 };
  };
  const fill = () => {
    if (!open) return;
    const many = Math.round(flakesFor(w, h) * share);
    while (flakes.length < many) flakes.push(make(random() * h));
    flakes.length = many;
  };
  const paint = () => {
    const { color } = getComputedStyle(canvas);
    [dot, rim, star] = [picture(color, 'soft'), picture(color, 'disc'), picture(color, 'star')];
  };
  const fit = () => {
    const wide = canvas.clientWidth;
    const high = canvas.clientHeight;
    if (!wide || !high) return;
    if (w) for (const f of flakes) { f.x *= wide / w; f.y *= high / h; }
    [w, h] = [wide, high];
    dense = denseFor(w, h, devicePixelRatio || 1) * thin;
    canvas.width = Math.round(w * dense);
    canvas.height = Math.round(h * dense);
    fill();
  };
  /** Sab taraf dhakka: gola lagne ki jagah ke paas ki barf bikharti hai. */
  const shove = (x: number, y: number, reach: number, force: number) => {
    for (const f of flakes) {
      const far = hypot(f.x - x, f.y - y);
      if (far >= reach || far < 1) continue;
      const much = (force * (1 - far / reach)) / far;
      f.px += (f.x - x) * much;
      f.py += (f.y - y) * much;
    }
  };
  const burst = (x: number, y: number, many: number, wide: number, up: number) => {
    for (let i = 0; i < many && puffs.length < 90; i++) puffs.push({ x, y, vx: (random() - 0.5) * wide, vy: -up * 0.4 - random() * up, r: 1.8 + random() * 3.2, left: 0.5 + random() * 0.5 });
  };
  const hit = ({ x, y }: Spot) => {
    splats.push({ x, y, left: 1.5, bits: [[0, 0, 15], ...Array.from({ length: 7 }, (_, i): [number, number, number] => { const [turn, far] = [(i / 7) * 2 * PI + random() * 0.5, 11 + random() * 8]; return [cos(turn) * far, sin(turn) * far, 4 + random() * 5]; })] });
    burst(x, y, 14, 300, 170);
    shove(x, y, 170, 190);
  };
  const lay = (pic: HTMLCanvasElement, x: number, y: number, r: number) => g.drawImage(pic, x - r, y - r, r * 2, r * 2);

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const gap = now - before;
    before = now;
    // Koi dabba upar khula ho to barf thehri rehti hai: poori taqat us ke liye.
    if (!w || gap <= 0 || document.querySelector('dialog[open]')) { seen = slow = 0; return; }
    if (gap < 200) {
      if (gap > 24) slow++;
      if (++seen === 90) {
        if (slow > 45) { if (thin === 1) { thin = 0.6; fit(); } else if (share > 0.3) { share /= 2; fill(); } }
        seen = slow = 0;
      }
    }
    const dt = min(gap, 50) / 1000;
    rush += ((open ? 1 : 9) - rush) * min(1, dt * 3);
    calmFor -= dt;
    if (calmFor < 0) { calmFor = 13 + random() * 14; aim += (random() < 0.5 ? -1 : 1) * (45 + random() * 45); }
    aim *= 0.982 ** (dt * 60);
    extra += (aim - extra) * min(1, dt * 4);
    wind = sin(now / 9000) * 9 + extra;
    const ease = 0.95 ** (dt * 60);
    g.setTransform(dense, 0, 0, dense, 0, 0);
    g.imageSmoothingQuality = 'medium'; // chhoti hoti tasveer ke kinare toot'te nahi
    g.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.phase += dt;
      f.px *= ease;
      f.py *= ease;
      f.y += (f.fall * rush + f.py) * dt;
      f.x += (sin(f.phase) * f.sway + wind * (0.35 + f.fall / 45) + f.px) * dt;
      if (f.y > h + f.r + 4) { if (!open) continue; Object.assign(f, make()); }
      if (f.x > w + 16) f.x = -16; else if (f.x < -16) f.x = w + 16;
      g.globalAlpha = f.alpha;
      if (!f.star) { lay(dot, f.x, f.y, f.r); continue; }
      // Phool girte hue patte ki tarah ghoomta aur palat'ta hai.
      const [turn, tilt] = [f.phase * f.turn, dense * (0.8 + 0.2 * cos(f.phase * 1.3))];
      g.setTransform(cos(turn) * tilt, sin(turn) * tilt, -sin(turn) * dense, cos(turn) * dense, f.x * dense, f.y * dense);
      lay(star, 0, 0, f.r);
      g.setTransform(dense, 0, 0, dense, 0, 0);
    }
    for (const p of puffs) {
      p.left -= dt;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.globalAlpha = max(0, min(1, p.left * 2.2));
      lay(dot, p.x, p.y, p.r * 1.25);
    }
    for (const s of splats) {
      s.left -= dt;
      s.y += (1.5 - s.left) * 14 * dt; // sheeshe par phisalta hua
      const grown = min(1, (1.5 - s.left) * 9);
      g.globalAlpha = max(0, min(1, s.left * 1.6));
      // Pehle sab ke rang wale gol, phir sab ke safed: kinara poore dhabbe ke gird banta hai, har tukre ke gird nahi.
      for (const [pic, more] of [[rim, 1.6], [white, 0]] as const) for (const [x, y, r] of s.bits) lay(pic, s.x + x * grown, s.y + y * grown, r * (0.5 + grown / 2) + more);
    }
    g.globalAlpha = 1;
    for (const b of balls) {
      b.t = min(1, b.t + dt / b.time);
      const { x, y } = flight(b.from, b.to, b.t);
      lay(rim, x, y, 11.5);
      lay(white, x, y, 10);
      if (b.t === 1) hit(b.to); else if (random() < dt * 34) burst(x, y, 1, 50, 14);
    }
    if (splats.length) splats = splats.filter((s) => s.left > 0);
    if (puffs.length) puffs = puffs.filter((p) => p.left > 0);
    if (balls.length) balls = balls.filter((b) => b.t < 1);
  };

  // Mouse guzre to paas ki barf us ke saath behti hai, jaise haath ki hawa se.
  const brush = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
    const box = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - box.x, e.clientY - box.y];
    const [dx, dy] = [e.movementX, e.movementY].map((v) => max(-26, min(26, v))) as [number, number];
    for (const f of flakes) {
      const far = hypot(f.x - x, f.y - y);
      if (far >= 130) continue;
      const much = (1 - far / 130) * 1.7;
      f.px = max(-150, min(150, f.px + dx * much));
      f.py = max(-150, min(150, f.py + dy * much));
    }
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    before = performance.now();
    seen = slow = 0;
    frame = requestAnimationFrame(draw);
  };
  const off = new AbortController();
  const { signal } = off;
  const size = new ResizeObserver(fit);
  size.observe(canvas);
  const theme = new MutationObserver(paint);
  theme.observe(document.documentElement, { attributes: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint, { signal });
  document.addEventListener('visibilitychange', run, { signal });
  addEventListener('pointermove', brush, { signal, passive: true });
  paint();
  fit();
  run();
  return {
    gust: (way) => { aim = max(-190, min(190, aim + way * 130)); },
    puff: (x, y) => burst(x, y, 16, 230, 190),
    hurl: (from, to) => { if (balls.length < 6) balls.push({ from, to, t: 0, time: 0.42 + min(0.4, hypot(to.x - from.x, to.y - from.y) / 2600) }); },
    flow: (on) => { if (on === open) return; open = on; if (on) { rush = 1; flakes = flakes.filter((f) => f.y < h); fill(); } },
    stop: () => { cancelAnimationFrame(frame); off.abort(); size.disconnect(); theme.disconnect(); },
  };
}
