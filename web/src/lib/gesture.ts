// Ungli ke ishare ka hisaab: kis taraf, kitna, aur kab kaam ho. DOM ke baghair, taake test ho sake.
export const EDGE = 32;  // screen ke baayein kinare se itne px ke andar shuru ho to "wapas" ka ishara
export const PULL = 64;  // list ko itna (kheench kar) neeche lane par taaza
export const SLIDE = 56; // qatar ko itna daayein ya baayein khiskane par uska kaam
export const FLING = 70; // khali jagah par itna daayein ya baayein: doosra tab
export type Way = 'down' | 'left' | 'right';

/** Pehle 10 px ke baad faisla. Zyada seedha jidhar gaya, wohi. Tircha ya upar: null (scroll hone do). */
export function wayOf(dx: number, dy: number): Way | null | undefined {
  if (Math.hypot(dx, dy) < 10) return undefined; // abhi faisla nahi
  if (Math.abs(dx) > Math.abs(dy) * 1.5) return dx > 0 ? 'right' : 'left';
  if (dy > Math.abs(dx) * 1.5) return 'down';
  return null;
}

/** Kheenchne par cheez ungli se thora peeche chalti hai, aur hadd se aage nahi jati. */
export const drag = (d: number, max: number) => Math.min(max, Math.max(0, d) * 0.55);

const TABS = ['chats', 'stories', 'wall'] as const;
type Tab = (typeof TABS)[number];
/** Baayein (left) khiskao to agla tab, daayein (right) to pichla: Chats, Stories, Wall. Kinaron ke aage kuch nahi. */
export const nextTab = (tab: Tab, way: 'left' | 'right'): Tab | null => TABS[TABS.indexOf(tab) + (way === 'left' ? 1 : -1)] ?? null;

/** Qatar ka kaam: daayein = parha/na parha, baayein = archive. */
export const rowAction = (way: 'left' | 'right') => (way === 'right' ? 'unread' : 'archive');

/** Wapas jane ka ishara sirf kinare se, aur itna khiskane par: screen ka teesra hissa, zyada se zyada 120 px. */
export const backAt = (width: number) => Math.min(120, width * 0.3);

/** Ek dabana: jaldi utha (250 ms se kam) aur ungli tiki rahi (12 px se kam hili). */
export const isTap = (ms: number, moved: number) => ms < 250 && moved < 12;
/** Do dabane ek ishara: 320 ms ke andar aur takreeban usi jagah (30 px). */
export const isDoubleTap = (gap: number, apart: number) => gap < 320 && apart < 30;

/** Neeche wala dabba itna neeche kheenchne par band: us ki unchai ka 30%, zyada se zyada 140 px. */
export const closesAt = (height: number) => Math.min(140, height * 0.3);
