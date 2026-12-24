// Computer par keyboard ke raaste.
import { emptyDraft, get, patchDraft, set } from './store';
import { goBack, openChat } from './open';
import { chatList } from './select';
import { focusText } from './actions';

const writing = (el: Element | null) => !!el?.matches('input, textarea, [contenteditable=true]');

/** Khirkiyon ke darmiyan teer ke button: usi simt mein sab se qareeb wali. */
function walk(from: HTMLElement, key: string) {
  const mid = (el: Element) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as const; };
  const [x, y] = mid(from);
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const el of document.querySelectorAll<HTMLElement>('#chats .row-chat')) {
    const [a, b] = mid(el);
    const [dx, dy] = [a - x, b - y];
    const [ahead, aside] = key === 'ArrowLeft' ? [-dx, dy] : key === 'ArrowRight' ? [dx, dy] : key === 'ArrowUp' ? [-dy, dx] : [dy, dx];
    const far = ahead + Math.abs(aside) * 2.5;
    if (ahead > 8 && far < least) [best, least] = [el, far];
  }
  best?.focus();
}

/** Escape hamesha aik hi qadam peeche. false: karne ko kuch nahi tha. */
function stepBack() {
  const s = get();
  if (s.recording) return false; // awaz ghalti se zaya na ho
  const draft = s.current ? s.drafts.get(s.current) ?? emptyDraft : emptyDraft;
  if (s.emoji) set({ emoji: false });
  else if (s.picked) set({ picked: null });
  else if (s.current && (draft.reply || draft.edit)) patchDraft(s.current, { reply: null, edit: null, ...(draft.edit ? { text: '' } : {}) });
  else if (s.current && s.info) set({ info: null });
  else if (s.current) goBack();
  else return false;
  return true;
}

export function watchKeys() {
  addEventListener('keydown', (e) => {
    const s = get();
    if (!s.me || s.phase !== 'app' || e.isComposing || e.defaultPrevented) return;
    const at = document.activeElement as HTMLElement | null;
    const busy = document.querySelector('dialog:modal');
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
      e.preventDefault(); // browser ki apni talash na khule
      if (s.go || !busy) set({ go: !s.go });
      return;
    }
    if (busy) return;
    if (e.key === 'Escape') {
      if (stepBack()) e.preventDefault();
    } else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const list = chatList({ ...s, current: null }, 'all', '');
      const next = list[list.findIndex((c) => c.id === s.current) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) void openChat(next.id);
    } else if (e.key.startsWith('Arrow') && at?.matches('.row-chat')) {
      e.preventDefault();
      walk(at, e.key);
    } else if (e.key === 'ArrowDown' && !s.current && (!writing(at) || at?.id === 'search')) {
      e.preventDefault();
      document.querySelector<HTMLElement>('#chats .row-chat')?.focus();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && s.current && !writing(at) && at?.tagName !== 'BUTTON') {
      focusText(); // likhna shuru karo, khana khud mil jata hai
    }
  });
}
