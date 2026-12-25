// Photo bhejne se pehle badalna: ghumana, katna, likhna aur lakeerein. Sirf hisaab, DOM ke baghair, taake test ho sake.
// Har jagah 0 se 1 tak ke hisse: ghumai hui poori tasveer ki chaurai aur unchai ke mutabiq.
export interface Rect { x: number; y: number; w: number; h: number }
export type Point = [x: number, y: number];
export type Turns = 0 | 1 | 2 | 3; // kitni dafa 90° seedhi taraf
export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const MIN_CROP = 0.05; // is se chhota katna nahi

/** Lakeer: rang, motai (tasveer ki chhoti taraf ka hissa) aur nuqte. */
export interface Line { kind: 'line'; colour: string; width: number; points: Point[] }
/** Likhai ya emoji: beech ka nuqta, size (tasveer ki chhoti taraf ka hissa). */
export interface Label { kind: 'label'; text: string; colour: string; size: number; at: Point }
export type Mark = Line | Label;
export interface Edit { turns: Turns; crop: Rect; marks: Mark[] }
export const BLANK: Edit = { turns: 0, crop: FULL, marks: [] };

/** Ghumane ke baad tasveer ki chaurai aur unchai. */
export const turnedSize = (w: number, h: number, turns: Turns) => (turns % 2 ? { w: h, h: w } : { w, h });
/** Ek dafa seedhi taraf ghumao: nuqta wahin jata hai jahan tasveer ka woh hissa gaya. */
export const turnPoint = ([x, y]: Point): Point => [1 - y, x];
export const turnRect = (r: Rect): Rect => ({ x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w });
/** Poori tabdeeli 90° seedhi taraf: katna aur sab nishan sath ghoomte hain. Likhai seedhi rehti hai. */
export function turn(e: Edit): Edit {
  return {
    turns: ((e.turns + 1) % 4) as Turns,
    crop: turnRect(e.crop),
    marks: e.marks.map((m) => (m.kind === 'line' ? { ...m, points: m.points.map(turnPoint) } : { ...m, at: turnPoint(m.at) })),
  };
}

/** Dabbe mein poora aaye: kitna bara (s) aur kahan. */
export function fit(w: number, h: number, boxW: number, boxH: number) {
  const s = Math.min(boxW / w, boxH / h);
  return { s, x: (boxW - w * s) / 2, y: (boxH - h * s) / 2, w: w * s, h: h * s };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Katne ka dabba tasveer ke andar, kam se kam MIN_CROP. */
export function clampRect(r: Rect): Rect {
  const w = clamp(r.w, MIN_CROP, 1);
  const h = clamp(r.h, MIN_CROP, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}
/** Poora dabba khiskana: size wohi, kinare se bahar nahi. */
export const moveRect = (r: Rect, dx: number, dy: number): Rect => ({ ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) });
/** Kona kheenchna. 0 upar-baayein, 1 upar-daayein, 2 neeche-daayein, 3 neeche-baayein. Doosra kona apni jagah. */
export function dragCorner(r: Rect, corner: 0 | 1 | 2 | 3, dx: number, dy: number): Rect {
  let [left, top, right, bottom] = [r.x, r.y, r.x + r.w, r.y + r.h];
  if (corner === 0 || corner === 3) left = clamp(left + dx, 0, right - MIN_CROP); else right = clamp(right + dx, left + MIN_CROP, 1);
  if (corner === 0 || corner === 1) top = clamp(top + dy, 0, bottom - MIN_CROP); else bottom = clamp(bottom + dy, top + MIN_CROP, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Bani hui photo ka size: kati hui jagah, lekin lambi taraf max se zyada nahi (bhejne se pehle phir chhoti hoti hai). */
export function outSize(w: number, h: number, max = 4096) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** Kuch badla bhi? Na badla ho to asal file hi jati hai. */
export const changed = (e: Edit) => e.turns !== 0 || e.marks.length > 0 || e.crop.x !== 0 || e.crop.y !== 0 || e.crop.w !== 1 || e.crop.h !== 1;

/** Nayi file ka naam: wohi naam, .jpg ya .png ke sath. */
export const editedName = (name: string, png: boolean) => `${name.replace(/\.[^.]*$/, '') || 'photo'}${png ? '.png' : '.jpg'}`;
