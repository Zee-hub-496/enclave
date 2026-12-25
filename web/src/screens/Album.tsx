// Ek sath bheji hui photos aur videos, ek grid mein. Har ek apna alag message hai: jawab, reaction aur delete us akele par lagte hain.
import { memo, useLayoutEffect, useRef } from 'react';
import { clock } from '../lib/format';
import { messageIn, onLongPress, onSwipe } from '../lib/motion';
import type { Item } from '../types';
import { goToQuoted, openMenu, openViewer, replyTo, togglePick } from '../state/actions';
import { resend } from '../state/outbox';
import { blockedBy, directId, personName, type Status } from '../state/select';
import { get, myself, useApp, useMe } from '../state/store';
import { fresh, rows } from '../state/sync';
import { Avatar, Button, Icon, Tick } from '../ui/basics';
import { Linked, Picture, Reactions, spot, swipeSign, useTint, Video } from './Message';

const SHOWN = 4;
interface Props { items: Item[]; first: boolean; last: boolean; status: Status | null; group: boolean }
export const AlbumRow = memo(function AlbumRow({ items, first, last, status, group }: Props) {
  const me = useMe();
  const li = useRef<HTMLLIElement>(null);
  const lead = items[0]!;
  const tint = useTint(lead.from);
  const mine = lead.from === me.username;
  const named = group && !mine && first;
  const sender = useApp((s) => (named ? personName(s, lead.from) : ''));
  const photo = useApp((s) => (named ? s.people.get(lead.from)?.photo : null));
  const picking = useApp((s) => s.picked?.chat === lead.chat);
  const reply = items.find((i) => i.content?.reply)?.content?.reply;
  const quoteTint = useTint(reply?.from);
  const quoted = useApp((s) => (reply ? personName(s, reply.from) : ''));
  const texts = items.filter((i) => i.content?.text);
  const failed = items.filter((i) => i.failed);
  // Chunte waqt sab dikhte hain, taake har photo par nishan lag sake.
  const shown = picking || items.length <= SHOWN ? items : items.slice(0, SHOWN);
  const more = items.length - shown.length;
  const latest = useRef(items);
  latest.current = items;

  useLayoutEffect(() => {
    const el = li.current!;
    const off = new AbortController();
    let under = lead.cid; // ungli ya mouse kis photo par hai
    const note = (e: Event) => { under = (e.target as Element).closest<HTMLElement>('[data-tile]')?.dataset.tile ?? latest.current[0]!.cid; };
    for (const e of ['touchstart', 'contextmenu']) el.addEventListener(e, note, { capture: true, passive: true, signal: off.signal });
    const now = () => latest.current.find((i) => i.cid === under);
    const choosing = () => get().picked?.chat === lead.chat;
    onLongPress(el, (e) => { const i = now(); if (i && !choosing()) openMenu(i, e ? spot(e, el) : null); }, off.signal);
    onSwipe(el, swipeSign, () => {
      const i = now();
      const chat = get().chats.get(lead.chat);
      if (!choosing() && i?.id && chat && !blockedBy(get(), chat)) replyTo(i);
    }, off.signal);
    return () => off.abort();
  }, []);
  // Chhupi hui photos tak "us message par jao" bhi pohanche.
  useLayoutEffect(() => {
    const el = li.current!;
    el.dataset.shared = '';
    const hidden = items.slice(shown.length);
    for (const i of hidden) rows.set(i.cid, el);
    let isNew = false;
    for (const i of items) isNew = fresh.delete(i.cid) || isNew;
    if (isNew && items.length === 1) messageIn(el, lead.from === myself().username); // baqi khane khud aate hain
    return () => { for (const i of hidden) if (rows.get(i.cid) === el) rows.delete(i.cid); };
  }, [items, shown.length]);

  return (
    <li ref={li} className={`message album-row ${mine ? 'mine' : 'theirs'}${first ? ' first' : ''}${last ? ' last' : ''}${group && !mine ? ' grouped' : ''}${tint}${picking ? ' picking' : ''}`}>
      {named && <Avatar photo={photo} seed={directId(me.username, lead.from)} face={lead.from} className="face" />}
      <div className="bubble">
        {named && <div className="sender">{sender}</div>}
        {reply && <Button className={`quote${quoteTint}`} onClick={() => goToQuoted(lead.chat, reply.cid)}><strong>{quoted}</strong><span dir="auto">{reply.text}</span></Button>}
        <div className={`album n${Math.min(shown.length, 5)}`} role="group" aria-label={`${items.length} photos and videos`}>
          {shown.map((item, i) => <Tile key={item.cid} item={item} status={status} alone={items.length === 1} more={i === shown.length - 1 ? more : 0} picking={picking} />)}
        </div>
        {texts.map((i) => <span key={i.cid} className="body" dir="auto"><Linked text={i.content!.text} group={group} /></span>)}
        <span className="meta">{clock(items.at(-1)!.ts)}{status && !failed.length && <Tick status={status} />}</span>
      </div>
      {items.slice(shown.length).map((i) => i.reactions.length > 0 && <Reactions key={i.cid} item={i} />)}
      {failed.length > 0 && <Button className="retry" onClick={() => failed.forEach(resend)}>{failed.length === 1 ? '1 was not sent.' : `${failed.length} were not sent.`} Try again</Button>}
      <span className="tools">
        {lead.id && <Button aria-label="Reply" title="Reply" onClick={() => { const chat = get().chats.get(lead.chat); if (chat && !blockedBy(get(), chat)) replyTo(lead); }}><Icon name="reply" /></Button>}
        <Button className="more" aria-label="Message options" title="More" onClick={(e) => openMenu(lead, spot(e, e.currentTarget))}><Icon name="down" /></Button>
      </span>
    </li>
  );
}, (a, b) => a.first === b.first && a.last === b.last && a.status === b.status && a.group === b.group && a.items.length === b.items.length && a.items.every((x, i) => x === b.items[i]));

function Tile({ item, status, alone, more, picking }: { item: Item; status: Status | null; alone: boolean; more: number; picking: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const picked = useApp((s) => !!s.picked?.cids.has(item.cid));
  const starred = useApp((s) => !!s.stars[item.cid]);
  useLayoutEffect(() => {
    const mine = el.current!;
    rows.set(item.cid, mine);
    return () => { if (rows.get(item.cid) === mine) rows.delete(item.cid); };
  }, [item.cid]);
  const file = item.content!.file!;
  const Kind = item.content!.kind === 'video' ? Video : Picture;
  return (
    <div ref={el} className={`tile${picked ? ' picked' : ''}`} data-tile={item.cid} aria-selected={picking ? picked : undefined}
      onClickCapture={picking ? (e) => { e.preventDefault(); e.stopPropagation(); if (item.id) togglePick(item.cid); } : undefined}>
      <Kind item={item} file={file} status={status} fill={!alone} />
      {starred && <span className="tile-star"><Icon name="star" /></span>}
      {item.reactions.length > 0 && <Reactions item={item} />}
      {picked && <span className="tile-mark"><Icon name="one" /></span>}
      {more > 0 && <Button className="tile-more" aria-label={`${more} more, open`} onClick={(e) => void openViewer(item, e.currentTarget)}>+{more}</Button>}
    </div>
  );
}
