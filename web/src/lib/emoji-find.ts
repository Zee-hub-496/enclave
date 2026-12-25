export interface Emoji { e: string; words: string }
export interface EmojiGroup { title: string; sign: string; list: Emoji[] }

export const parseEmoji = (all: readonly (readonly [string, string, string])[]): EmojiGroup[] => all.map(([title, sign, lines]) => ({
  title, sign, list: lines.split('\n').map((l) => { const at = l.indexOf(' '); return { e: l.slice(0, at), words: l.slice(at + 1) }; }),
}));

/** Picker ki aik qataar: khane ka naam, ya chand emoji. y: upar se kitni door. */
export interface Line { key: string; y: number; title: string; list: Emoji[] }
export const [ROW, HEAD] = [40, 28]; // style.css ke .picker-row aur .picker-lines h3 wale paimane
export function linesOf(groups: readonly EmojiGroup[], columns: number) {
  const lines: Line[] = [];
  let y = 0;
  for (const { title, list } of groups) {
    if (!list.length) continue;
    lines.push({ key: title, y, title, list: [] });
    y += HEAD;
    for (let i = 0; i < list.length; i += columns, y += ROW) lines.push({ key: `${title} ${i}`, y, title: '', list: list.slice(i, i + columns) });
  }
  return { lines, tall: y };
}

// Jo log sach mein bhejte hain: lafz mile to sab se pehle yeh.
const COMMON = '❤️ 😂 👍 😭 🙏 😍 🥰 😊 🎉 🔥 😘 😁 💕 😅 👏 😢 🤔 😎 💔 ✨ 🌹 🎂 👌 😡 😴 🤲 ☕ 🍵 ✅ 👋 💯 😮 🤣 🥳 💪 🎁 ⚽ 🏏 🌙 ⭐'.split(' ');

/** Har likha hua lafz emoji ke kisi lafz ka shuru ho. Jo naam se hi shuru hota hai woh pehle (mashhoor sab se pehle), phir jis mein poora lafz ho. */
export function findEmoji(groups: readonly EmojiGroup[], text: string, limit = 120): Emoji[] {
  const asked = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!asked.length) return [];
  const found: [number, Emoji][] = [];
  for (const g of groups) {
    for (const item of g.list) {
      const words = item.words.split(' ');
      if (!asked.every((a) => words.some((w) => w.startsWith(a)))) continue;
      const first = asked[0]!;
      const whole = words.includes(first);
      found.push([whole && COMMON.includes(item.e) ? COMMON.indexOf(item.e) - COMMON.length : words[0] === first ? 0 : whole ? 1 : words[0]!.startsWith(first) ? 2 : 3, item]);
    }
  }
  return found.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, item]) => item);
}
