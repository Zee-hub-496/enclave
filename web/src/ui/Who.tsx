// Reactions: emoji aur ginti. Kis ne diya, yeh dabane par khulne wali list batati hai. Chat, album aur Wall, teeno mein yehi.
import type { Reaction } from '../types';

/** Emoji ke hisaab se: [emoji, dene wale]. */
export function grouped(list: readonly Reaction[]): [emoji: string, who: string[]][] {
  const all = new Map<string, string[]>();
  for (const r of list) all.set(r.emoji, [...(all.get(r.emoji) ?? []), r.from]);
  return [...all];
}
export const Given = ({ emoji, count }: { emoji: string; count: number }) => <><span className="given">{emoji}</span>{count > 1 && <small>{count}</small>}</>;
