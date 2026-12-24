// Photo ko do ungliyon se bara karna. Jagah screen ke beech se napi jati hai.
export interface View { s: number; x: number; y: number }
export interface Point { x: number; y: number }
export interface Size { w: number; h: number }
export const REST: View = { s: 1, x: 0, y: 0 };
export const MOST = 5;
const clamp = (n: number, by: number) => Math.max(-by, Math.min(by, n)) || 0;

/** p ke neeche jo cheez hai woh wahin rahe, baqi us ke gird bari ho. */
export const zoomAt = (v: View, p: Point, s: number): View => ({ s, x: p.x - (p.x - v.x) * (s / v.s), y: p.y - (p.y - v.y) * (s / v.s) });
/** Photo ka kinara screen ke andar na aaye: khaali jagah nazar nahi aati. */
export function within(v: View, box: Size, natural: Size): View {
  if (v.s <= 1.04) return REST;
  const fit = Math.min(box.w / natural.w, box.h / natural.h);
  return { s: v.s, x: clamp(v.x, Math.max(0, (natural.w * fit * v.s - box.w) / 2)), y: clamp(v.y, Math.max(0, (natural.h * fit * v.s - box.h) / 2)) };
}
