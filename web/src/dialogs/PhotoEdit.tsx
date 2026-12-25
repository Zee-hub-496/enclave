// Bhejne se pehle photo badalna: katna, ghumana, us par likhna, emoji lagana aur ungli se banana.
// Sab isi device par hota hai. Nayi photo canvas se banti hai, is liye us mein jagah (GPS) waghera kuch nahi hota.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react';
import { BLANK, changed, dragCorner, editedName, fit, FULL, moveRect, outSize, turn, turnedSize, type Edit, type Label, type Mark, type Point, type Rect, type Turns } from '../lib/edit';
import { toast } from '../lib/motion';
import { Button, Icon, IconButton, type IconName } from '../ui/basics';

const COLOURS = ['#ffffff', '#1e2547', '#e5484d', '#ffc83d', '#30a46c', '#3e63dd'];
const EMOJI = ['😂', '❤️', '😍', '🔥', '👍', '🎉', '😎', '🥳', '😢', '🙏', '⭐', '☕'];
const FONT = (px: number) => `700 ${px}px "Baloo Bhaijaan 2", "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
const PEN = 0.012; // lakeer ki motai, tasveer ki chhoti taraf ka hissa
const TEXT = 0.08;
const FACE = 0.14; // emoji thora bara
type Mode = 'crop' | 'draw' | 'text' | 'emoji' | null;
type Drag =
  | { kind: 'line' }
  | { kind: 'label'; index: number; from: Point; at: Point }
  | { kind: 'corner'; corner: 0 | 1 | 2 | 3; from: Point; crop: Rect }
  | { kind: 'move'; from: Point; crop: Rect };

/** Tasveer ko ghuma kar (turns) us ki ghumai hui jagah mein rakhna. */
function placeImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, turns: Turns, w: number, h: number) {
  if (turns === 1) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
  else if (turns === 2) { ctx.translate(w, h); ctx.rotate(Math.PI); }
  else if (turns === 3) { ctx.translate(0, h); ctx.rotate(-Math.PI / 2); }
  ctx.drawImage(img, 0, 0);
}
/** Likhai ka dabba (0 se 1 ke hisson mein), chhoone aur nishan lagane ke liye. */
function labelBox(ctx: CanvasRenderingContext2D, m: Label, w: number, h: number): Rect {
  const px = m.size * Math.min(w, h);
  ctx.save();
  ctx.font = FONT(px);
  const wide = ctx.measureText(m.text).width;
  ctx.restore();
  const [bw, bh] = [(wide + px * 0.4) / w, (px * 1.3) / h];
  return { x: m.at[0] - bw / 2, y: m.at[1] - bh / 2, w: bw, h: bh };
}
/** Poori tasveer banana: region (0-1) ka hissa, s = ghumai hui tasveer ke ek pixel ke kitne canvas pixel, (ox, oy) kahan se. */
function paint(ctx: CanvasRenderingContext2D, img: HTMLImageElement, e: Edit, region: Rect, s: number, ox: number, oy: number) {
  const { w, h } = turnedSize(img.naturalWidth, img.naturalHeight, e.turns);
  const unit = Math.min(w, h);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  ctx.translate(-region.x * w, -region.y * h);
  ctx.beginPath();
  ctx.rect(region.x * w, region.y * h, region.w * w, region.h * h);
  ctx.clip();
  ctx.save();
  placeImage(ctx, img, e.turns, w, h);
  ctx.restore();
  for (const m of e.marks) {
    if (m.kind === 'line') {
      ctx.strokeStyle = m.colour;
      ctx.lineWidth = m.width * unit;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      const [first, ...rest] = m.points;
      ctx.moveTo(first![0] * w, first![1] * h);
      if (!rest.length) ctx.lineTo(first![0] * w + 0.01, first![1] * h); // sirf ek nuqta: gol daag
      for (const [x, y] of rest) ctx.lineTo(x * w, y * h);
      ctx.stroke();
    } else {
      const px = m.size * unit;
      ctx.font = FONT(px);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = px * 0.14;
      ctx.strokeStyle = m.colour === '#1e2547' ? 'rgb(255 255 255 / .7)' : 'rgb(0 0 0 / .45)'; // har parde par parhne mein aaye
      ctx.strokeText(m.text, m.at[0] * w, m.at[1] * h);
      ctx.fillStyle = m.colour;
      ctx.fillText(m.text, m.at[0] * w, m.at[1] * h);
    }
  }
  ctx.restore();
}

interface Props { file: File; onDone(file: File): void; onCancel(): void }
export function PhotoEdit({ file, onDone, onCancel }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [edit, setEdit] = useState<Edit>(BLANK);
  const [history, setHistory] = useState<Edit[]>([]);
  const [mode, setMode] = useState<Mode>(null);
  const [colour, setColour] = useState(COLOURS[2]!);
  const [picked, setPicked] = useState<number | null>(null); // chuni hui likhai
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const before = useRef<Edit | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.src = url;
    i.decode().then(() => setImg(i), () => { toast('This photo cannot be edited.'); onCancel(); });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useLayoutEffect(() => {
    const el = stage.current!;
    const size = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    size();
    const watch = new ResizeObserver(size);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // Escape sirf editor band kare, poora bhejne wala dabba nahi.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } };
    addEventListener('keydown', keys, true);
    return () => removeEventListener('keydown', keys, true);
  }, []);
  // Canvas par ungli chalana sirf banana hai: neeche wala dabba kheenchna ya list scroll nahi.
  useEffect(() => {
    const el = canvas.current!;
    const stop = (e: TouchEvent) => e.stopPropagation();
    el.addEventListener('touchstart', stop, { passive: true });
    return () => el.removeEventListener('touchstart', stop);
  }, []);

  const region = mode === 'crop' ? FULL : edit.crop;
  const size = img ? turnedSize(img.naturalWidth, img.naturalHeight, edit.turns) : { w: 1, h: 1 };
  const view = fit(region.w * size.w, region.h * size.h, Math.max(1, box.w), Math.max(1, box.h));

  useLayoutEffect(() => {
    const el = canvas.current!;
    const dpr = devicePixelRatio || 1;
    el.width = Math.round(box.w * dpr);
    el.height = Math.round(box.h * dpr);
    const ctx = el.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.w, box.h);
    if (!img || !box.w) return;
    paint(ctx, img, edit, region, view.w / (region.w * size.w), view.x, view.y);
    if (mode === 'crop') {
      const c = { x: view.x + edit.crop.x * view.w, y: view.y + edit.crop.y * view.h, w: edit.crop.w * view.w, h: edit.crop.h * view.h };
      ctx.save();
      ctx.fillStyle = 'rgb(0 0 0 / .55)';
      ctx.beginPath();
      ctx.rect(view.x, view.y, view.w, view.h);
      ctx.rect(c.x, c.y, c.w, c.h);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.fillStyle = '#fff';
      for (const [x, y] of corners(c)) { ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    } else if (picked !== null && edit.marks[picked]?.kind === 'label') {
      const b = labelBox(ctx, edit.marks[picked] as Label, size.w, size.h);
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.strokeRect(view.x + ((b.x - region.x) / region.w) * view.w, view.y + ((b.y - region.y) / region.h) * view.h, (b.w / region.w) * view.w, (b.h / region.h) * view.h);
      ctx.restore();
    }
  }, [img, edit, mode, picked, box]);

  const corners = (c: Rect): Point[] => [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]];
  /** Ungli ki jagah, ghumai hui tasveer ke 0-1 hisson mein. */
  const toImage = (e: ReactPointer): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return [region.x + ((e.clientX - r.left - view.x) / view.w) * region.w, region.y + ((e.clientY - r.top - view.y) / view.h) * region.h];
  };
  const change = (next: Edit) => { setHistory((h) => [...h.slice(-40), edit]); setEdit(next); };
  const setMarks = (marks: Mark[]) => setEdit((e) => ({ ...e, marks }));
  const hitLabel = (p: Point) => {
    const ctx = canvas.current!.getContext('2d')!;
    for (let i = edit.marks.length - 1; i >= 0; i--) {
      const m = edit.marks[i]!;
      if (m.kind !== 'label') continue;
      const b = labelBox(ctx, m, size.w, size.h);
      if (p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h) return i;
    }
    return null;
  };

  const down = (e: ReactPointer<HTMLCanvasElement>) => {
    if (!img || (e.pointerType === 'mouse' && e.button)) return;
    const p = toImage(e);
    before.current = edit;
    if (mode === 'crop') {
      const r = canvas.current!.getBoundingClientRect();
      const c = { x: view.x + edit.crop.x * view.w, y: view.y + edit.crop.y * view.h, w: edit.crop.w * view.w, h: edit.crop.h * view.h };
      const [fx, fy] = [e.clientX - r.left, e.clientY - r.top];
      const corner = corners(c).findIndex(([x, y]) => Math.hypot(fx - x, fy - y) < 28);
      if (corner >= 0) drag.current = { kind: 'corner', corner: corner as 0 | 1 | 2 | 3, from: p, crop: edit.crop };
      else if (fx > c.x && fx < c.x + c.w && fy > c.y && fy < c.y + c.h) drag.current = { kind: 'move', from: p, crop: edit.crop };
      else return;
    } else {
      const hit = hitLabel(p);
      if (hit !== null) {
        setPicked(hit);
        drag.current = { kind: 'label', index: hit, from: p, at: (edit.marks[hit] as Label).at };
      } else if (mode === 'draw') {
        setPicked(null);
        drag.current = { kind: 'line' };
        setMarks([...edit.marks, { kind: 'line', colour, width: PEN, points: [p] }]);
      } else { setPicked(null); return; }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const slide = (e: ReactPointer<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = toImage(e);
    if (d.kind === 'line') {
      setEdit((x) => {
        const last = x.marks.at(-1);
        if (last?.kind !== 'line') return x;
        return { ...x, marks: [...x.marks.slice(0, -1), { ...last, points: [...last.points, p] }] };
      });
    } else if (d.kind === 'label') {
      const at: Point = [Math.min(1, Math.max(0, d.at[0] + p[0] - d.from[0])), Math.min(1, Math.max(0, d.at[1] + p[1] - d.from[1]))];
      setEdit((x) => ({ ...x, marks: x.marks.map((m, i) => (i === d.index && m.kind === 'label' ? { ...m, at } : m)) }));
    } else if (d.kind === 'corner') {
      setEdit((x) => ({ ...x, crop: dragCorner(d.crop, d.corner, p[0] - d.from[0], p[1] - d.from[1]) }));
    } else {
      setEdit((x) => ({ ...x, crop: moveRect(d.crop, p[0] - d.from[0], p[1] - d.from[1]) }));
    }
  };
  const lift = () => {
    if (!drag.current) return;
    drag.current = null;
    const was = before.current;
    before.current = null;
    if (was && was !== edit) setHistory((h) => [...h.slice(-40), was]); // ek kheenchna = ek "undo"
  };

  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    setEdit(last);
    setPicked(null);
  };
  const addLabel = (text: string, big: boolean) => {
    const at: Point = [edit.crop.x + edit.crop.w / 2, edit.crop.y + edit.crop.h / 2];
    change({ ...edit, marks: [...edit.marks, { kind: 'label', text, colour: big ? '#ffffff' : colour, size: big ? FACE : TEXT, at }] });
    setPicked(edit.marks.length);
    setMode(null);
  };
  const pickColour = (c: string) => {
    setColour(c);
    const m = picked !== null ? edit.marks[picked] : undefined;
    if (m?.kind === 'label') change({ ...edit, marks: edit.marks.map((x, i) => (i === picked ? { ...m, colour: c } : x)) });
  };
  const resize = (by: number) => {
    const m = picked !== null ? edit.marks[picked] : undefined;
    if (m?.kind !== 'label') return;
    change({ ...edit, marks: edit.marks.map((x, i) => (i === picked ? { ...m, size: Math.min(0.5, Math.max(0.03, m.size * by)) } : x)) });
  };
  const remove = () => {
    if (picked === null) return;
    change({ ...edit, marks: edit.marks.filter((_, i) => i !== picked) });
    setPicked(null);
  };
  const choose = (m: Mode) => { setMode(mode === m ? null : m); if (m === 'crop') setPicked(null); };

  const done = async () => {
    if (!img || busy) return;
    if (!changed(edit)) return onDone(file);
    setBusy(true);
    try {
      const { w, h } = turnedSize(img.naturalWidth, img.naturalHeight, edit.turns);
      const out = outSize(edit.crop.w * w, edit.crop.h * h);
      const el = document.createElement('canvas');
      [el.width, el.height] = [out.w, out.h];
      const ctx = el.getContext('2d')!;
      const png = file.type === 'image/png';
      if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.w, out.h); } // JPEG mein khali jagah kaali na ho
      paint(ctx, img, edit, edit.crop, out.w / (edit.crop.w * w), 0, 0);
      const type = png ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((r) => el.toBlob(r, type, 0.92));
      if (!blob) throw new Error('canvas');
      onDone(new File([blob], editedName(file.name, png), { type, lastModified: Date.now() }));
    } catch {
      toast('Could not save the edited photo. Try again, or send it without editing.');
      setBusy(false);
    }
  };

  const label = picked !== null && edit.marks[picked]?.kind === 'label';
  const tool = (m: Exclude<Mode, null>, icon: IconName, name: string) => (
    <Button id={`edit-${m}`} aria-pressed={mode === m} onClick={() => choose(m)}><Icon name={icon} /><span>{name}</span></Button>
  );
  return (
    <div id="photo-edit" className="photo-edit">
      <header className="dialog-head">
        <IconButton icon="close" label="Cancel editing" onClick={onCancel} />
        <h2 id="preview-title">Edit photo</h2>
        <Button id="edit-done" className="primary" disabled={!img || busy} onClick={() => void done()}>{busy ? 'Saving…' : 'Done'}</Button>
      </header>
      <div ref={stage} className={`edit-stage${mode === 'draw' ? ' drawing' : ''}`}>
        <canvas ref={canvas} style={{ width: box.w, height: box.h }} aria-label="Photo being edited" role="img"
          onPointerDown={down} onPointerMove={slide} onPointerUp={lift} onPointerCancel={lift} />
      </div>
      <div className="edit-options">
        {(mode === 'draw' || mode === 'text' || label) && (
          <div className="edit-colours" role="group" aria-label="Colour">
            {COLOURS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={colour === c} style={{ background: c }} onClick={() => pickColour(c)} />)}
          </div>
        )}
        {mode === 'text' && (
          <form className="edit-words" onSubmit={(e) => { e.preventDefault(); if (words.trim()) { addLabel(words.trim(), false); setWords(''); } }}>
            <input id="edit-text" value={words} maxLength={80} dir="auto" autoComplete="off" autoFocus placeholder="Type something" aria-label="Text to add" onChange={(e) => setWords(e.target.value)} />
            <button className="primary" disabled={!words.trim()}>Add</button>
          </form>
        )}
        {mode === 'emoji' && (
          <div className="edit-emoji" role="group" aria-label="Add an emoji">
            {EMOJI.map((e) => <Button key={e} aria-label={`Add ${e}`} onClick={() => addLabel(e, true)}>{e}</Button>)}
          </div>
        )}
        {mode === 'crop' && <p className="hint">Drag the corners to crop, or drag inside to move. {edit.crop !== FULL && <Button className="quiet" onClick={() => change({ ...edit, crop: FULL })}>Reset</Button>}</p>}
        {mode === 'draw' && !label && <p className="hint">Draw with your finger.</p>}
        {label && mode !== 'crop' && (
          <div className="edit-picked" role="group" aria-label="Selected text">
            <Button className="quiet" onClick={() => resize(0.8)}>Smaller</Button>
            <Button className="quiet" onClick={() => resize(1.25)}>Bigger</Button>
            <Button className="quiet danger" onClick={remove}><Icon name="bin" />Remove</Button>
          </div>
        )}
      </div>
      <div className="edit-tools" role="toolbar" aria-label="Edit tools">
        {tool('crop', 'crop', 'Crop')}
        <Button id="edit-rotate" onClick={() => { change(turn(edit)); }}><Icon name="rotate" /><span>Rotate</span></Button>
        {tool('draw', 'brush', 'Draw')}
        {tool('text', 'text', 'Text')}
        {tool('emoji', 'smile', 'Emoji')}
        <Button id="edit-undo" disabled={!history.length} onClick={undo}><Icon name="undo" /><span>Undo</span></Button>
      </div>
    </div>
  );
}
