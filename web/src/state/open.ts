// Chat kholna aur band karna. Phone ka back button bhi isi se chalta hai, is liye history sath rakhte hain.
import { transition } from '../lib/motion';

const door = (id: string | null) => () => document.querySelector(`.row-chat[data-chat="${CSS.escape(id ?? '')}"] .avatar`);
import { finishRecording } from './recorder';
import { fresh, holdingEvents, loadChat, markRead, signedOut } from './sync';
import { sorted } from './select';
import { get, patchChat, set } from './store';

let going: string | null = null; // jis chat ki taraf ja rahe hain; screen badalne mein lamha lagta hai
export async function openChat(id: string) {
  const chat = get().chats.get(id);
  if (going === id || !chat || get().recording) return;
  going = id;
  const state = { chat: id };
  if ((history.state as { chat?: string } | null)?.chat) history.replaceState(state, '');
  else history.pushState(state, '');
  const { unread } = chat;
  fresh.clear();
  await transition('into', () => {
    if (going !== id) return;
    patchChat(id, () => ({ firstUnread: null }));
    set((s) => ({ current: id, emoji: false, toEnd: s.toEnd + 1 }));
  }, null, door(id));
  if (get().current !== id) return;
  try {
    if (!get().chats.get(id)?.loaded) await holdingEvents(() => loadChat(id));
  } catch (e) {
    if (signedOut(e)) return;
  }
  const { current, me } = get();
  if (current !== id || !me) return;
  if (unread) patchChat(id, (c) => ({ firstUnread: sorted(c).filter((i) => i.id && i.from !== me.username).slice(-unread)[0]?.id }));
  markRead();
  set((s) => ({ toEnd: s.toEnd + 1 }));
}

export function closeChat() {
  if (get().recording) void finishRecording(false);
  going = null;
  if (!get().current) return;
  void transition('back', () => { if (!going) set({ current: null, emoji: false }); }, null, door(get().current));
}
export const goBack = () => ((history.state as { chat?: string } | null)?.chat ? history.back() : closeChat());
export const forgetPlace = () => { going = null; };
