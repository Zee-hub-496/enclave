// Login ka manzar: mehrab ke andar jaali, aur us ki lakeeron par chalte messages jo deewar se bahar nahi jate.
const TILE = 72;
const A = 16.2;
const B = 55.8;
const PIECE: [number, number, number, number][] = [
  [22, 22, 50, 22], [50, 22, 50, 50], [50, 50, 22, 50], [22, 50, 22, 22],
  [36, A, B, 36], [B, 36, 36, B], [36, B, A, 36], [A, 36, 36, A],
  [36, 0, 36, A], [36, B, 36, TILE], [0, 36, A, 36], [B, 36, TILE, 36],
  [22, 22, 0, 0], [50, 22, TILE, 0], [22, 50, 0, TILE], [50, 50, TILE, TILE],
];
const COLOURS = ['#ffbf47', '#5fe3da', '#ffffff'];
interface Point { x: number; y: number }
interface Node extends Point { near: Node[] }
interface Line { p: Point; q: Point; within: boolean; wait: number }
interface Message { way: Node[]; marks: number[]; total: number; at: number; colour: string; here?: boolean }
interface Ring extends Point { age: number; colour: string }
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function startHero(canvas: HTMLCanvasElement) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  let w = 0;
  let h = 0;
  let dpr = 1;
  let lines: Line[] = [];
  let graph = new Map<string, Node>();
  let arch = new Path2D();
  let reach = 0;
  let grown = false;
  let messages: Message[] = [];
  let rings: Ring[] = [];
  let frame = 0;
  let began = performance.now();
  let last = began;
  let nextAt = 0;
  const pointer = { x: -999, y: -999, power: 0 };

  function layout() {
    dpr = Math.min(2, devicePixelRatio || 1);
    [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    for (const c of [canvas, base]) { c.width = w * dpr; c.height = h * dpr; }
    // Mehrab logo wali hi shakal hai.
    // Mehrab neeche se kata hua: jaise uske saamne khare hon.
    const phone = h < 420;
    const ah = phone ? h * 1.5 : Math.max(h * 0.96, w * 1.1);
    const aw = phone ? w * 1.2 : ah * 0.8;
    const [cx, bottom] = [w * (phone ? 0.5 : 0.56), h * (phone ? 0.09 : 0.13) + ah];
    const top = bottom - ah;
    arch = new Path2D();
    arch.moveTo(cx - aw / 2, bottom);
    arch.lineTo(cx - aw / 2, top + ah * 0.52);
    arch.bezierCurveTo(cx - aw / 2, top + ah * 0.26, cx - aw * 0.27, top + ah * 0.11, cx, top);
    arch.bezierCurveTo(cx + aw * 0.27, top + ah * 0.11, cx + aw / 2, top + ah * 0.26, cx + aw / 2, top + ah * 0.52);
    arch.lineTo(cx + aw / 2, bottom);
    reach = (ah + aw) * 2;
    const inside = (x: number, y: number) => ctx.isPointInPath(arch, x * dpr, y * dpr);
    lines = [];
    graph = new Map();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const node = (x: number, y: number): Node => {
      const key = `${Math.round(x)},${Math.round(y)}`;
      if (!graph.has(key)) graph.set(key, { x, y, near: [] });
      return graph.get(key)!;
    };
    const ox = cx % TILE - TILE * 1.5;
    const oy = bottom % TILE - TILE;
    for (let ty = oy; ty < h; ty += TILE) {
      for (let tx = ox; tx < w; tx += TILE) {
        for (const [a, b, c, d] of PIECE) {
          let p = { x: tx + a, y: ty + b };
          let q = { x: tx + c, y: ty + d };
          const within = inside(p.x, p.y) && inside(q.x, q.y);
          const far = (o: Point) => Math.hypot(o.x - cx, o.y - bottom);
          if (far(q) < far(p)) [p, q] = [q, p];
          lines.push({ p, q, within, wait: far(p) * 1.15 });
          if (within) {
            const [m, n] = [node(p.x, p.y), node(q.x, q.y)];
            m.near.push(n);
            n.near.push(m);
          }
        }
      }
    }
    messages = [];
    grown = false;
  }

  function drawLines(c: CanvasRenderingContext2D, age: number) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.lineWidth = 1;
    for (const within of [false, true]) {
      c.strokeStyle = within ? 'rgba(173, 196, 255, .34)' : 'rgba(150, 175, 245, .085)';
      c.beginPath();
      for (const l of lines) {
        if (l.within !== within) continue;
        const k = clamp((age - l.wait) / 420);
        if (!k) continue;
        c.moveTo(l.p.x, l.p.y);
        c.lineTo(l.p.x + (l.q.x - l.p.x) * k, l.p.y + (l.q.y - l.p.y) * k);
      }
      c.stroke();
    }
    const k = clamp(age / 1500);
    c.strokeStyle = 'rgba(255, 255, 255, .92)';
    c.lineWidth = 2.5;
    c.setLineDash([reach * (1 - (1 - k) ** 3), reach]);
    c.stroke(arch);
    c.setLineDash([]);
  }

  function send() {
    const all = [...graph.values()].filter((n) => n.near.length > 1);
    if (!all.length) return;
    const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
    const start = pick(all);
    const way = [start];
    const steps = 9 + Math.floor(Math.random() * 8);
    while (way.length < steps) {
      const here = way.at(-1)!;
      const options = here.near.filter((n) => !way.includes(n));
      if (!options.length) break;
      way.push(pick(options));
    }
    if (way.length < 5) return;
    let total = 0;
    const marks = way.map((n, i) => (total += i ? Math.hypot(n.x - way[i - 1]!.x, n.y - way[i - 1]!.y) : 0));
    const colour = pick(COLOURS);
    messages.push({ way, marks, total, at: 0, colour });
    rings.push({ x: start.x, y: start.y, age: 0, colour });
  }
  function place(m: Message, at: number): [number, number] {
    let i = 1;
    while (i < m.marks.length - 1 && m.marks[i]! < at) i++;
    const k = clamp((at - m.marks[i - 1]!) / (m.marks[i]! - m.marks[i - 1]!));
    const [a, b] = [m.way[i - 1]!, m.way[i]!];
    return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  }

  function paint(now: number) {
    frame = 0;
    const step = Math.min(50, now - last);
    last = now;
    const age = still ? 1e6 : now - began;
    if (!w) return;
    if (!grown) {
      grown = age > 2600;
      drawLines(base.getContext('2d')!, age);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    if (still) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Ungli ya mouse ke qareeb jaali roshan hoti hai.
    pointer.power *= 0.985;
    if (pointer.power > 0.03) {
      ctx.save();
      ctx.clip(arch);
      const g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 130);
      g.addColorStop(0, `rgba(95, 227, 218, ${0.85 * pointer.power})`);
      g.addColorStop(1, 'rgba(95, 227, 218, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const l of lines) {
        if (!l.within || Math.hypot(l.p.x - pointer.x, l.p.y - pointer.y) > 150) continue;
        ctx.moveTo(l.p.x, l.p.y);
        ctx.lineTo(l.q.x, l.q.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (age > 1300 && now > nextAt && messages.length < 7) {
      nextAt = now + 380 + Math.random() * 500;
      send();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const m of messages) {
      m.at += step * 0.13;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = m.colour;
      const head = Math.min(m.at, m.total);
      const fade = clamp((m.total + 90 - m.at) / 90);
      for (let i = 0; i < 12; i++) {
        const from = head - (i + 1) * 7;
        if (from < 0) break;
        ctx.globalAlpha = fade * (1 - i / 12) * 0.9;
        ctx.beginPath();
        ctx.moveTo(...place(m, from));
        ctx.lineTo(...place(m, from + 7));
        ctx.stroke();
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = m.colour;
      ctx.beginPath();
      ctx.arc(...place(m, head), 4, 0, 7);
      ctx.fill();
      if (m.at >= m.total && !m.here) { m.here = true; const { x, y } = m.way.at(-1)!; rings.push({ x, y, age: 0, colour: m.colour }); }
    }
    messages = messages.filter((m) => m.at < m.total + 90);
    for (const r of rings) {
      r.age += step / 750;
      ctx.globalAlpha = clamp(1 - r.age) * 0.9;
      ctx.strokeStyle = r.colour;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 4 + 20 * (1 - (1 - clamp(r.age)) ** 2), 0, 7);
      ctx.stroke();
    }
    rings = rings.filter((r) => r.age < 1);
    ctx.globalAlpha = 1;
    go();
  }
  const go = () => { frame ||= requestAnimationFrame(paint); };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    Object.assign(pointer, { x: e.clientX - r.left, y: e.clientY - r.top, power: 1 });
  };
  const watch = new ResizeObserver(() => { layout(); if (!still) began = Math.min(began, performance.now()); go(); });
  watch.observe(canvas);
  addEventListener('pointermove', onMove, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    removeEventListener('pointermove', onMove);
  };
}
