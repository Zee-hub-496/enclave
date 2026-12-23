// @mention. Message mein hamesha @username jata hai (naam badal sakta hai, username nahi); screen par aur likhte waqt poora naam dikhta hai.
import { splitLinks } from './format';

export const EVERYONE = 'everyone';
export interface Named { username: string; name: string }
const TOKEN = /(?<![\p{L}\p{N}_@])@([a-z0-9_]{3,20})(?![\p{L}\p{N}_])/gu;
const inText = (text: string, change: (part: string) => string) => splitLinks(text).map((part, i) => (i % 2 ? part : change(part))).join('');

/** Taaq (odd) jagah wale tukre usernames hain. */
export const splitMentions = (text: string) => text.split(TOKEN);
export const calls = (text: string, me: string) => splitLinks(text).some((part, i) => !(i % 2) && [...part.matchAll(TOKEN)].some((m) => m[1] === me || m[1] === EVERYONE));
export const toNames = (text: string, nameOf: (username: string) => string | undefined) =>
  inText(text, (part) => part.replace(TOKEN, (all, u: string) => { const name = nameOf(u); return name ? `@${name}` : all; }));

/** Aik hi naam ke do log hon to naam se pata nahi chalta kaun: tab username. */
export function handleOf(who: Named, members: readonly Named[]) {
  const same = (name: string) => name.trim().toLowerCase() === who.name.trim().toLowerCase();
  return same(EVERYONE) || members.some((m) => m.username !== who.username && same(m.name)) ? who.username : who.name.trim();
}
/** Likha hua @Sara Khan bhejne se pehle @sara ban jata hai. Lamba naam pehle, taake "Ali" "Ali Raza" ko na kaate. */
export function toUsernames(text: string, members: readonly Named[]) {
  if (!members.length || !text.includes('@')) return text;
  const known = members.map((m) => [handleOf(m, members).toLowerCase(), m.username] as const)
    .concat(members.map((m) => [m.username, m.username] as const), [[EVERYONE, EVERYONE]])
    .sort((a, b) => b[0].length - a[0].length);
  return inText(text, (part) => {
    let out = '';
    for (let i = 0; i < part.length;) {
      const hit = part[i] === '@' && !/[\p{L}\p{N}_@]/u.test(part[i - 1] ?? '')
        ? known.find(([k]) => part.slice(i + 1, i + 1 + k.length).toLowerCase() === k && !/^[\p{L}\p{N}_]/u.test(part.slice(i + 1 + k.length))) : undefined;
      out += hit ? `@${hit[1]}` : part[i];
      i += hit ? hit[0].length + 1 : 1;
    }
    return out;
  });
}
/** Cursor se pehle adhoora @naam. Khatam ho chuka naam (aakhir mein khali jagah) nahi. */
export function halfWritten(before: string) {
  const m = /(?:^|[^\p{L}\p{N}_@])@([^\s@]{0,20}(?: [^\s@]{1,20}){0,2})$/u.exec(before);
  return m ? m[1]! : null;
}
export const fits = ({ username, name }: Named, word: string) => {
  const w = word.toLowerCase();
  const n = name.toLowerCase();
  return username.startsWith(w) || n.startsWith(w) || n.split(/\s+/).some((part) => part.startsWith(w));
};
