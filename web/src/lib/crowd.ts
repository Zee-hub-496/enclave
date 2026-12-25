// style.css ke .hero ka hisaab: khana, faasla, aur kinare se bahar kitna. Wahan badlo to yahan bhi.
const DESK = { w: 138, h: 131, gapX: 40, gapY: 34, outX: 40, outY: 20 };
const PHONE = { w: 84, h: 80, gapX: 18, gapY: 16, outX: 30, outY: 10 };
/** Screen poori bharne ko kitne kirdaar: aakhri qataar bhi poori. */
export function crowdFor(width: number, height: number, phone: boolean) {
  const c = phone ? PHONE : DESK;
  const across = Math.max(1, Math.floor((width + 2 * c.outX + c.gapX) / (c.w + c.gapX)));
  const down = Math.ceil((height + 2 * c.outY + c.gapY) / (c.h + c.gapY));
  return { across, count: across * Math.min(down, Math.floor(320 / across)) };
}
