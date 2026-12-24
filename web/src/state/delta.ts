// Server se aayi "sirf badli hui" list ko device wali poori list ke sath milana.
import type { FreshList, MeResponse, RawChat } from '../types';

export interface Merged {
  data: MeResponse;
  /** Jin chats ke messages device par purane ho sakte hain: badli hui, nayi, aur jo ab list mein nahi. */
  changed: Set<string>;
}

/** null: hamari list us nishan ki nahi, ya koi cheez hamare paas hai hi nahi. Tab poori list mangwani hai. */
export function merge(list: MeResponse | null, fresh: FreshList): Merged | null {
  const all = () => new Set([...(list?.chats ?? []), ...fresh.chats].map((c) => c.id));
  if (!fresh.base) return { data: fresh as MeResponse, changed: all() };
  if (!list || list.token !== fresh.base) return null;
  const { base: _base, ...rest } = fresh;
  const people = new Map(list.members.map((m) => [m.username, m]));
  const chats = new Map(list.chats.map((c) => [c.id, c]));
  const members: MeResponse['members'] = [];
  for (const { same, ...m } of fresh.members) {
    const was = people.get(m.username);
    if (same && !was) return null;
    members.push(same ? { ...m, profile: was!.profile } : m);
  }
  const now: RawChat[] = [];
  const changed = new Set<string>(chats.keys());
  for (const c of fresh.chats) {
    if (!('same' in c)) { now.push(c); changed.add(c.id); continue; }
    const was = chats.get(c.id);
    if (!was) return null;
    now.push({ ...was, unread: c.unread });
    changed.delete(c.id);
  }
  const { same, ...me } = fresh.me;
  // Kisi ki key badli, ya koi aaya gaya: us ke purane messages ab khul sakte hain (ya nahi), is liye sab dobara parhte hain.
  const keys = (of: MeResponse['members']) => of.map((m) => `${m.username} ${m.publicKey}`).sort().join();
  return {
    data: { ...rest, me: same ? { ...me, profile: list.me.profile } : me, members, chats: now },
    changed: keys(members) === keys(list.members) ? changed : all(),
  };
}
