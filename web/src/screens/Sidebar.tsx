import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clock, dayName, previewOf } from '../lib/format';
import { calm, move, toast } from '../lib/motion';
import type { Chat, Kind } from '../types';
import { openChat } from '../state/open';
import { chatList, contacts, peer, personName, photoOf, statusOf, titleOf, typingText, type Filter } from '../state/select';
import { get, set, useApp, useMe } from '../state/store';
import { Avatar, Button, Icon, Tick, Wordmark, type IconName } from '../ui/basics';

const SIGN: Partial<Record<Kind, IconName>> = { image: 'photo', video: 'video', voice: 'mic', file: 'file' };
const FILTERS: [Filter, string][] = [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups']];

export function Sidebar() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const offline = useApp((s) => s.offline);
  const many = useApp((s) => s.chats.size >= 4);
  return (
    <aside className="side">
      <Head />
      <p id="offline" className="offline" role="status" hidden={!offline}><i />Connection lost. Reconnecting…</p>
      <div className="search"><Icon name="search" />
        <input id="search" type="search" placeholder="Search" aria-label="Search chats" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      <div id="filters" className="filters" role="group" aria-label="Filter chats" hidden={!many && filter === 'all'}>
        {FILTERS.map(([id, label]) => <Button key={id} data-filter={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</Button>)}
      </div>
      <ChatList search={search} filter={filter} />
    </aside>
  );
}

function Head() {
  const me = useMe();
  const waiting = useApp((s) => s.server.requests.length);
  const newGroup = () => {
    if (contacts(get()).length) return set({ group: { chat: null } });
    set({ add: true });
    setTimeout(() => toast('Add a contact first, then you can start a group.')); // dialog khulne ke baad, us ke upar
  };
  return (
    <header className="side-head">
      <h1 className="brand"><Wordmark /></h1>
      <Button id="requests" className="icon" title="Contact requests" aria-label="Contact requests" onClick={() => set({ info: { view: 'requests' } })}>
        <Icon name="inbox" /><b id="requests-count" className="badge" hidden={!waiting}>{waiting}</b></Button>
      <Button id="new-group" className="icon" title="New group" aria-label="New group" onClick={newGroup}><Icon name="group" /></Button>
      <Button id="add" className="icon add" title="Add contact" aria-label="Add contact" onClick={() => set({ add: true })}><Icon name="add" /></Button>
      <Button id="me" className="icon" title="Settings" aria-label="Settings" onClick={() => set({ settings: true })}>
        <Avatar name={me.name} photo={me.photo} seed={me.username} className="tiny" /></Button>
    </header>
  );
}

function ChatList({ search, filter }: { search: string; filter: Filter }) {
  const { me, people, chats, current } = useApp();
  const list = useMemo(() => chatList({ me, people, chats, current }, filter, search), [me, people, chats, current, filter, search]);
  const nav = useRef<HTMLElement>(null);
  useFlip(nav, list.map((c) => c.id).join(' '), !search && list.length <= 200);
  return (
    <nav id="chats" ref={nav} className="chats" aria-label="Chats">
      {list.map((c) => <ChatRow key={c.id} chat={c} open={c.id === current} />)}
      {!list.length && <Empty text={search.trim() ? 'No chats found.' : { all: '', unread: 'You have read everything.', groups: 'No groups yet.' }[filter]} />}
    </nav>
  );
}
const Empty = ({ text }: { text: string }) => (text ? <p className="empty">{text}</p> : (
  <div className="empty">
    <p>No contacts yet. Add someone by username, or send them an invite link.</p>
    <Button className="primary" onClick={() => set({ add: true })}>Add your first contact</Button>
  </div>
));

/** List ki tarteeb badle to rows apni nayi jagah tak khisakti hain. */
function useFlip(parent: React.RefObject<HTMLElement | null>, order: string, on: boolean) {
  const places = useRef(new Map<Element, number>());
  useLayoutEffect(() => {
    const was = places.current;
    const now = new Map<Element, number>();
    let n = 0;
    for (const el of parent.current!.children as HTMLCollectionOf<HTMLElement>) {
      const top = el.offsetTop;
      now.set(el, top);
      if (!on || calm()) continue;
      const before = was.get(el);
      if (before === undefined) {
        if (n < 14) move(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: n * 18, fill: 'backwards' });
        n++;
      } else if (before !== top) {
        move(el, [{ transform: `translateY(${before - top}px)` }, { transform: 'none' }], { duration: 380 });
      }
    }
    places.current = now;
  }, [order]);
}

const ChatRow = memo(function ChatRow({ chat, open }: { chat: Chat; open: boolean }) {
  const me = useMe();
  useApp((s) => s.today); // aadhi raat ko waqt "Yesterday" ban jaye
  const title = useApp((s) => titleOf(s, chat));
  const photo = useApp((s) => photoOf(s, chat));
  const online = useApp((s) => !!peer(s, chat)?.online);
  const typing = useApp((s) => typingText(s, chat));
  const muted = useApp((s) => !!s.muted[chat.id]);
  const draft = useApp((s) => (open ? '' : s.drafts.get(chat.id)?.text.trim()));
  const { last } = chat;
  const mine = last?.from === me.username;
  const sender = useApp((s) => (last && !mine && chat.kind === 'group' ? `${personName(s, last.from)}: ` : ''));
  const kind = last?.content?.kind;
  const day = last && dayName(last.ts);
  return (
    <button type="button" className={`row-chat${chat.unread ? ' new' : ''}`} data-chat={chat.id} aria-current={open || undefined} onClick={() => void openChat(chat.id)}>
      <Avatar name={title} photo={photo} seed={chat.id} className={online ? 'online' : ''} />
      <span className="row-main">
        <span className="row-line"><span className="row-name cut">{title}</span>{last && <time>{day === 'Today' ? clock(last.ts) : day}</time>}</span>
        <span className="row-line">
          {!typing && !draft && mine && <Tick status={statusOf(me.username, chat, last)} />}
          {!typing && draft && <span className="unsent">Draft:</span>}
          {!typing && !draft && kind && SIGN[kind] && <Icon name={SIGN[kind]} className="sign" />}
          <span className={`row-last cut${typing ? ' live' : ''}`} dir="auto">
            {typing ?? (draft || (last ? sender + previewOf(last.content) : 'No messages yet'))}</span>
          {muted && <Icon name="mute" />}
          {chat.unread > 0 && <span key={chat.unread} className="badge bump" aria-label={`${chat.unread} new messages`}>{chat.unread}</span>}
        </span>
      </span>
    </button>
  );
});
