import { useEffect, useRef } from 'react';
import { splitMentions, EVERYONE, handleOf, fits, type Named } from '../lib/mention';
import type { Chat } from '../types';
import { jumpTo } from '../state/actions';
import { openChat } from '../state/open';
import { directId } from '../state/select';
import { patchChat, set, useApp, useMe } from '../state/store';
import { rows } from '../state/sync';
import { hue } from '../lib/format';
import { Avatar, Button } from '../ui/basics';

/** Message ke andar @naam: us shakhs ke rang mein, aur mera ho to dhoop ke rang mein. */
function Called({ user }: { user: string }) {
  const me = useMe();
  const who = useApp((s) => s.people.get(user));
  if (user === EVERYONE || user === me.username) return <strong className="mention me">@{user === EVERYONE ? 'everyone' : me.name}</strong>;
  if (!who) return `@${user}`;
  const id = directId(me.username, user);
  return (
    <Button className={`mention k${who.look?.colour ?? hue(id)}`} onClick={() => { if (who.friend) void openChat(id); else set({ info: { view: 'person', person: who } }); }}>@{who.name}</Button>
  );
}
export const withMentions = (text: string) => splitMentions(text).map((part, i) => (i % 2 ? <Called key={i} user={part} /> : part));

export interface Choice extends Named { all?: boolean }
/** @ ke baad kis kis ko bulaya ja sakta hai. */
export function choicesFor(members: readonly Named[], me: string, word: string): Choice[] {
  const others: Choice[] = members.filter((m) => m.username !== me).sort((a, b) => a.name.localeCompare(b.name));
  if (others.length > 1) others.push({ username: EVERYONE, name: 'Everyone', all: true });
  return others.filter((c) => fits(c, word));
}
export const written = (c: Choice, members: readonly Named[]) => `@${c.all ? EVERYONE : handleOf(c, members)} `;

/** Group ke saathi likhne ke khane ke upar qataar mein aa khare hote hain. */
export function Callers({ chat, list, at, onPick, onAim }: { chat: Chat; list: Choice[]; at: number; onPick(c: Choice): void; onAim(i: number): void }) {
  const me = useMe();
  const people = useApp((s) => s.people);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [row, el] = [box.current!, box.current!.children[at] as HTMLElement | undefined];
    if (!el) return;
    if (el.offsetLeft < row.scrollLeft) row.scrollLeft = el.offsetLeft - 10;
    else if (el.offsetLeft + el.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = el.offsetLeft + el.offsetWidth + 10 - row.clientWidth;
  }, [at]);
  return (
    <div className="callers">
      <div id="mention-list" ref={box} className="callers-row" role="listbox" aria-label="Mention someone" onPointerDown={(e) => e.preventDefault() /* keyboard khula rahe */}>
        {list.map((c, i) => (
          <Button key={c.username} id={`mention-${i}`} role="option" tabIndex={-1} aria-selected={i === at} onPointerMove={(e) => { if (e.pointerType === 'mouse') onAim(i); }} onClick={() => onPick(c)}>
            {c.all ? <Avatar photo={null} seed={chat.id} group />
              : <Avatar photo={people.get(c.username)?.photo} seed={directId(me.username, c.username)} face={c.username} asleep={!people.get(c.username)?.online} />}
            <span className="cut" dir="auto">{c.name}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Upar kahin aap ka naam aaya hai: wahan le jane wala button. Message nazar aate hi ghaib. */
export function CalledYou({ chat }: { chat: Chat }) {
  const [next] = chat.called;
  const shown = useApp((s) => s.current === chat.id);
  const loaded = chat.loaded;
  useEffect(() => {
    const seen = chat.called.flatMap((cid) => (shown && loaded && rows.get(cid)) || []);
    if (!seen.length) return;
    const watch = new IntersectionObserver((all) => {
      const now = new Set(all.filter((e) => e.isIntersecting).map((e) => e.target));
      if (now.size) patchChat(chat.id, (c) => ({ called: c.called.filter((cid) => !now.has(rows.get(cid)!)) }));
    }, { root: document.getElementById('scroll'), threshold: 0.6 });
    const soon = setTimeout(() => { for (const row of seen) watch.observe(row); }, 350); // khulte waqt chat neeche tak ja rahi hoti hai
    return () => { clearTimeout(soon); watch.disconnect(); };
  }, [chat.called, shown, loaded, chat.id]);
  return next && shown && loaded && rows.has(next)
    ? <Button id="to-mention" className="to-end to-mention" aria-label="Go to the message that mentions you" title="You were mentioned" onClick={() => jumpTo(next)}>@</Button> : null;
}
