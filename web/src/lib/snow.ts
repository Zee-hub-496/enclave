// Home par sardiyon ki barf. Aik canvas, har flake ki tasveer pehle se bani hui: har frame mein sirf un ko nayi jagah rakhna hota hai.
const { PI, random, sin, min, max } = Math;

/** December se February. */
export const isWinter = (ts: number) => [11, 0, 1].includes(new Date(ts).getMonth());
/** Bari screen par bhi itni hi ke pass wali cheezein parhi jayein. */
export const flakesFor = (width: number, height: number) => Math.round(min(70, max(26, (width * height) / 24_000)));

interface Flake { x: number; y: number; r: number; fall: number; sway: number; phase: number; turn: number; star: boolean; alpha: number; push: number }
interface Puff { x: number; y: number; vx: number; vy: number; r: number; left: number }
export interface Snow { gust(way: number): void; puff(x: number, y: number): void; flow(on: boolean): void; stop(): void }

const SIZE = 32; // tasveer ka adha rukh, chhoti kar ke lagti hai
/** Halki deewar par safed goli nazar nahi aati, is liye us ke gird halka rang. */
function picture(colour: string, star: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE * 2;
  const g = c.getContext('2d')!;
  g.translate(SIZE, SIZE);
  g.fillStyle = g.strokeStyle = colour;
  if (!star) {
    const round = (r: number) => { g.beginPath(); g.arc(0, 0, r, 0, 2 * PI); g.fill(); };
    round(SIZE - 1);
    g.fillStyle = '#fff';
    round(SIZE - 9);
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
  let dot = picture('#fff', false);
  let star = picture('#fff', true);
  let open = true; // band ho rahi ho to naye flake nahi aate, baqi jaldi gir jate hain
  let rush = 1;
  let share = 1; // kamzor device par kam

  const make = (y = -12): Flake => {
    const near = random(); // qareeb wali bari aur tez
    const crystal = random() < 0.16;
    return { x: random() * w, y, r: crystal ? 5.5 + near * 4 : 1.7 + near * 2.9, fall: 17 + near * 27, sway: 5 + random() * 11, phase: random() * 7, turn: (random() - 0.5) * 0.9, star: crystal, alpha: 0.45 + near * 0.5, push: 0 };
  };
  const fill = () => {
    if (!open) return;
    const many = Math.round(flakesFor(w, h) * share);
    while (flakes.length < many) flakes.push(make(random() * h));
    flakes.length = many;
  };
  const paint = () => {
    const { color } = getComputedStyle(canvas);
    dot = picture(color, false);
    star = picture(color, true);
  };
  const fit = () => {
    const wide = canvas.clientWidth;
    const high = canvas.clientHeight;
    if (!wide || !high) return;
    if (w) for (const f of flakes) { f.x *= wide / w; f.y *= high / h; }
    [w, h] = [wide, high];
    const dense = min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dense);
    canvas.height = Math.round(h * dense);
    g.setTransform(dense, 0, 0, dense, 0, 0);
    fill();
  };

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const gap = now - before;
    before = now;
    // Koi dabba upar khula ho to barf thehri rehti hai: poori taqat us ke liye.
    if (!w || gap <= 0 || document.querySelector('dialog[open]')) { seen = slow = 0; return; }
    if (gap < 200) {
      if (gap > 24) slow++;
      if (++seen === 90) {
        if (slow > 45 && share > 0.3) { share /= 2; fill(); }
        seen = slow = 0;
      }
    }
    const dt = min(gap, 50) / 1000;
    rush += ((open ? 1 : 9) - rush) * min(1, dt * 3);
    extra *= 0.985 ** (dt * 60);
    wind = sin(now / 9000) * 7 + extra;
    g.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.phase += dt;
      f.push *= 0.95 ** (dt * 60);
      f.y += f.fall * rush * dt;
      f.x += (sin(f.phase) * f.sway + wind * (0.5 + f.alpha) + f.push) * dt;
      if (f.y > h + 12) { if (!open) continue; Object.assign(f, make()); }
      if (f.x > w + 12) f.x = -12; else if (f.x < -12) f.x = w + 12;
      g.globalAlpha = f.alpha;
      if (f.star) {
        g.save();
        g.translate(f.x, f.y);
        g.rotate(f.phase * f.turn);
        g.drawImage(star, -f.r, -f.r, f.r * 2, f.r * 2);
        g.restore();
      } else g.drawImage(dot, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    if (puffs.length) {
      for (const p of puffs) {
        p.left -= dt;
        p.vy += 420 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        g.globalAlpha = max(0, min(1, p.left * 2.2));
        g.drawImage(dot, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      puffs = puffs.filter((p) => p.left > 0);
    }
  };

  // Mouse guzre to paas ki barf us taraf halki si hat jati hai.
  const brush = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !e.movementX) return;
    const box = canvas.getBoundingClientRect();
    const [x, y, force] = [e.clientX - box.x, e.clientY - box.y, max(-26, min(26, e.movementX))];
    for (const f of flakes) {
      const far = Math.hypot(f.x - x, f.y - y);
      if (far < 110) f.push = max(-120, min(120, f.push + force * (1 - far / 110) * 1.6));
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
    gust: (way) => { extra = max(-150, min(150, extra + way * 95)); },
    puff: (x, y) => { for (let i = 0; i < 16; i++) puffs.push({ x, y, vx: (random() - 0.5) * 230, vy: -90 - random() * 190, r: 1.8 + random() * 3, left: 0.5 + random() * 0.5 }); },
    flow: (on) => { if (on === open) return; open = on; if (on) { rush = 1; flakes = flakes.filter((f) => f.y < h); fill(); } },
    stop: () => { cancelAnimationFrame(frame); off.abort(); size.disconnect(); theme.disconnect(); },
  };
}
