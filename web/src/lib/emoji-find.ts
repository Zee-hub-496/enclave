export interface Emoji { e: string; words: string }
export interface EmojiGroup { title: string; sign: string; list: Emoji[] }

export const parseEmoji = (all: readonly (readonly [string, string, string])[]): EmojiGroup[] => all.map(([title, sign, lines]) => ({
  title, sign, list: lines.split('\n').map((l) => { const at = l.indexOf(' '); return { e: l.slice(0, at), words: l.slice(at + 1) }; }),
}));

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
