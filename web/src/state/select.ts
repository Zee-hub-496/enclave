// Haalat se nikalne wali cheezein. Yahan kuch badalta nahi.
import { lastSeen } from '../lib/format';
import type { Chat, Item, Me, Person, Relation } from '../types';
import type { State } from './store';

export type Known = Pick<State, 'people'> & { me: Me | null };

export const directId = (a: string, b: string) => [a, b].sort().join(':');
export const peerOf = (s: Known, chat: Chat) => chat.id.split(':').find((u) => u !== s.me!.username)!;
export const personName = (s: Known, username: string) => (username === s.me?.username ? 'You' : s.people.get(username)?.name ?? username);
export const peer = (s: Known, chat: Chat): Person | undefined => (chat.kind === 'direct' ? s.people.get(peerOf(s, chat)) : undefined);
export const titleOf = (s: Known, chat: Chat) => (chat.kind === 'group' ? chat.title : personName(s, peerOf(s, chat)));
export const photoOf = (s: Known, chat: Chat) => (chat.kind === 'group' ? chat.photo : peer(s, chat)?.photo ?? null);
export const contacts = (s: Known) => [...s.people.values()].filter((p) => p.friend);
// Jis dost ki key badal jaye us se baat tab tak band jab tak user tasdeeq na kare.
export const blockedBy = (s: Known, chat: Chat) => (peer(s, chat)?.keyChanged ? peer(s, chat)! : null);

export const sorted = (chat: Chat): Item[] => [...chat.items.values()].sort((a, b) => (a.id ?? Infinity) - (b.id ?? Infinity) || a.ts - b.ts);
export const photosOf = (chat: Chat) => sorted(chat).filter((i) => i.id && i.content?.kind === 'image' && i.content.file?.id);
export const firstSaved = (chat: Chat) => sorted(chat).find((i) => i.id);

export type Status = 'clock' | 'one' | 'two' | 'read';
export function statusOf(me: string, chat: Chat, item: Item): Status {
  const { id } = item;
  if (!id) return 'clock';
  const others = [...chat.members.values()].filter((m) => m.username !== me);
  if (others.length && others.every((m) => m.read >= id)) return 'read';
  return others.length && others.every((m) => m.delivered >= id) ? 'two' : 'one';
}

export function typingText(s: Known, chat: Chat) {
  const [first] = chat.typing;
  if (!first) return null;
  const what = first[1].kind === 'voice' ? 'recording…' : 'typing…';
  return chat.kind === 'group' ? `${personName(s, first[0])}: ${what}` : what;
}
/** Kamre mein batti: dost online ho, ya group ka koi aur. */
export const isLit = (s: Known, chat: Chat) => (chat.kind === 'direct' ? !!peer(s, chat)?.online
  : [...chat.members.keys()].some((u) => u !== s.me?.username && s.people.get(u)?.online));
export function stateText(s: Known, chat: Chat) {
  if (chat.kind === 'group') return [...chat.members.keys()].filter((u) => u !== s.me!.username).map((u) => personName(s, u)).concat('You').join(', ');
  const p = peer(s, chat);
  if (!p) return '';
  return p.online ? 'Online' : p.lastSeen ? lastSeen(p.lastSeen) : `@${p.username}`;
}

export function relationOf(s: Pick<State, 'people' | 'server'>, username: string): Relation {
  const has = (list: { username: string }[]) => list.some((x) => x.username === username);
  if (s.people.get(username)?.friend) return 'friends';
  return has(s.server.blocked) ? 'blocked' : has(s.server.requests) ? 'received' : has(s.server.sent) ? 'sent' : 'none';
}

export type Filter = 'all' | 'unread' | 'groups';
export function chatList(s: Pick<State, 'me' | 'people' | 'chats' | 'current' | 'front'>, filter: Filter, search: string) {
  const word = search.trim().toLowerCase();
  return [...s.chats.values()]
    .filter((c) => filter === 'all' || (filter === 'groups' ? c.kind === 'group' : c.unread > 0 || c.id === s.current))
    .filter((c) => !word || titleOf(s, c).toLowerCase().includes(word) || (c.kind === 'direct' && peerOf(s, c).includes(word)))
    .sort((a, b) => Number(!!s.front[b.id]) - Number(!!s.front[a.id]) || (b.last?.ts ?? 0) - (a.last?.ts ?? 0) || titleOf(s, a).localeCompare(titleOf(s, b)));
}
