import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clock, dayName, isBigEmoji, minutes, previewOf, sizeText, splitLinks, styled, type Piece, type Style } from '../lib/format';
import { fileBlob, nextSpeed, photoUrl, seekVoice, togglePlay, usePlayer } from '../lib/media';
import { burst, centre, messageIn, move, onLongPress, onSwipe, toast } from '../lib/motion';
import { errorText } from '../lib/net';
import type { FileInfo, Item, Reaction } from '../types';
import { jumpTo, openMenu, openViewer, replyTo, saveFile } from '../state/actions';
import { react, resend, useUploads } from '../state/outbox';
import { blockedBy, directId, personName, type Status } from '../state/select';
import { get, myself, useApp, useMe } from '../state/store';
import { fresh, rows } from '../state/sync';
import { Avatar, Button, Icon, Tick } from '../ui/basics';

function usePrevious<T>(value: T) {
  const ref = useRef<T>(undefined);
  useEffect(() => { ref.current = value; });
  return ref.current;
}

/** Computer par menu wahin khulta hai jahan click hua. Keyboard se khule to click ki jagah nahi hoti. */
const spot = (e: { clientX: number; clientY: number }, el: Element) => (e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : centre(el));
const swipeSign = () => {
  const el = Object.assign(document.createElement('span'), { className: 'swipe' });
  el.append(document.querySelector('#seek-open svg')!.cloneNode(true));
  el.querySelector('use')!.setAttribute('href', '#i-reply');
  return el;
};

interface Props { item: Item; first: boolean; last: boolean; now: boolean; status: Status | null; group: boolean }
export const MessageRow = memo(function MessageRow({ item, first, last, now, status, group }: Props) {
  const me = useMe();
  const li = useRef<HTMLLIElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const mine = item.from === me.username;
  const named = group && !mine && first;
  const sender = useApp((s) => (named ? personName(s, item.from) : ''));
  const photo = useApp((s) => (named ? s.people.get(item.from)?.photo : null));
  const quoted = useApp((s) => (item.content?.reply ? personName(s, item.content.reply.from) : ''));
  const was = usePrevious(status);
  const reactionsWere = usePrevious(item.reactions);
  const c = item.content;
  const big = !!c && isBigEmoji(c.text);
  const length = c?.text.length ?? 0;
  const loud = now && !big && length > 0 && length <= 220 ? (length <= 70 ? ' loud' : ' clear') : '';
  const wasLoud = usePrevious(loud);

  useLayoutEffect(() => {
    const el = li.current!;
    const { cid } = item;
    const off = new AbortController();
    const now = () => get().chats.get(item.chat)?.items.get(cid);
    rows.set(cid, el);
    onLongPress(el, (e) => { const i = now(); if (i) openMenu(i, e ? spot(e, el) : null); }, off.signal);
    onSwipe(el, swipeSign, () => {
      const i = now();
      const chat = get().chats.get(item.chat);
      if (i?.id && i.content && chat && !blockedBy(get(), chat)) replyTo(i);
    }, off.signal);
    if (fresh.delete(cid)) {
      messageIn(el, item.from === myself().username);
      if (big) burst(bubble.current!, c!.text);
    }
    return () => { off.abort(); if (rows.get(cid) === el) rows.delete(cid); };
  }, []);

  // Naya jawab aate hi pichhli baat apni jagah chhoti ho jati hai.
  useLayoutEffect(() => {
    if (wasLoud && !loud) move(bubble.current, [{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 340 });
  }, [loud]);

  return (
    <li ref={li} className={`message ${mine ? 'mine' : 'theirs'}${first ? ' first' : ''}${last ? ' last' : ''}${loud}${group && !mine ? ' grouped' : ''}`}>
      {named && <Avatar name={sender} photo={photo} seed={directId(me.username, item.from)} className="face" />}
      <div className="bubble" ref={bubble}>
        {named && <div className="sender">{sender}</div>}
        {c?.forwarded && <div className="tag">Forwarded</div>}
        {c?.reply && <Button className="quote" onClick={() => jumpTo(c.reply!.cid)}><strong>{quoted}</strong><span dir="auto">{c.reply.text}</span></Button>}
        {c?.file && <Attachment item={item} file={c.file} />}
        {!c ? <span className="body broken">{previewOf(null)}</span>
          : c.text ? <span className={`body${big ? ' big' : ''}`} dir="auto"><Linked text={c.text} /></span> : null}
        <span className={`meta${last || item.edited || status === 'clock' ? '' : ' aside'}`}>{item.edited && 'edited'}{clock(item.ts)}
          {status && !item.failed && <Tick status={status} fresh={!!was && was !== status} />}</span>
      </div>
      {item.reactions.length > 0 && <Reactions item={item} before={reactionsWere} />}
      {item.failed && <Button className="retry" onClick={() => resend(item)}>{item.failed} Try again</Button>}
      <span className="tools">
        {c && item.id && <Button aria-label="Reply" title="Reply" onClick={() => { const chat = get().chats.get(item.chat); if (chat && !blockedBy(get(), chat)) replyTo(item); }}><Icon name="reply" /></Button>}
        <Button className="more" aria-label="Message options" title="More" onClick={(e) => openMenu(item, spot(e, e.currentTarget))}><Icon name="down" /></Button>
      </span>
    </li>
  );
});

const Linked = ({ text }: { text: string }) => splitLinks(text).map((part, i) => (i % 2
  ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : <Fragment key={i}>{styled(part).map(show)}</Fragment>));
const TAG = { '*': 'strong', _: 'em', '~': 's', '`': 'code' } as const satisfies Record<Style, string>;
function show(p: Piece, i: number) {
  if (typeof p === 'string') return p;
  const Tag = TAG[p.style];
  return <Tag key={i}>{p.inside.map(show)}</Tag>;
}

function Reactions({ item, before }: { item: Item; before?: Reaction[] }) {
  const me = useMe();
  const people = useApp((s) => s.people);
  const counts = new Map<string, string[]>();
  for (const r of item.reactions) counts.set(r.emoji, [...(counts.get(r.emoji) ?? []), r.from]);
  return (
    <div className="reactions">
      {[...counts].map(([emoji, who]) => {
        const names = who.map((u) => personName({ me, people }, u)).join(', ');
        const more = !!before && before.filter((r) => r.emoji === emoji).length < who.length;
        return (
          <Button key={emoji} className={`${who.includes(me.username) ? 'own' : ''}${more ? ' fresh' : ''}`} title={names} aria-label={`${emoji} ${names}`} onClick={() => void react(item, emoji)}>
            {who.length > 1 ? `${emoji} ${who.length}` : emoji}</Button>
        );
      })}
    </div>
  );
}

// ---------- photo, video, awaz, file ----------
interface FileProps { item: Item; file: FileInfo }
function Attachment(p: FileProps) {
  switch (p.item.content!.kind) {
    case 'image': return <Picture {...p} />;
    case 'video': return <Video {...p} />;
    case 'voice': return <Voice {...p} />;
    default: return <Download {...p} />;
  }
}
const isSending = (item: Item) => !!item.blob && !item.id;
function Percent({ item }: { item: Item }) {
  const part = useUploads((s) => s[item.cid] ?? 0);
  return <span className="round">{Math.round(part * 100)}%</span>;
}

function Picture({ item, file }: FileProps) {
  const [url, setUrl] = useState<string>();
  const [broken, setBroken] = useState(false);
  const { blob } = item;
  useEffect(() => {
    let gone = false;
    if (blob && !file.id) {
      const local = URL.createObjectURL(blob);
      setUrl(local);
      return () => URL.revokeObjectURL(local);
    }
    fileBlob(file).then((f) => { if (!gone) setUrl(f.url); }, () => { if (!gone) setBroken(true); });
    return () => { gone = true; };
  }, [file.id]);
  const limit = (n?: number) => Math.min(Math.max(n || 300, 90), 10000);
  const [w, h] = [limit(file.w), limit(file.h)];
  return (
    <Button className="picture" aria-label="Open photo" onClick={(e) => void openViewer(item, e.currentTarget)}
      style={{ width: Math.max(120, Math.min(380, w, (420 * w) / h)), maxWidth: '100%', aspectRatio: `${Math.max(w, h / 2)} / ${h}` }}>
      <img alt={broken ? 'Photo could not be opened' : 'Photo'} className={url ? '' : 'blur'} src={url ?? (file.thumb ? photoUrl(file.thumb) : undefined)} />
      {isSending(item) && !item.failed && <span className="cover"><Percent item={item} /></span>}
    </Button>
  );
}

function Video({ item, file }: FileProps) {
  const [url, setUrl] = useState<string>();
  if (url) return <div className="picture" style={{ width: 380, maxWidth: '100%' }}><video src={url} controls autoPlay playsInline /></div>;
  const sending = isSending(item);
  const play = async () => {
    if (sending) return;
    try { setUrl((await fileBlob(file)).url); } catch (e) { toast(errorText(e)); }
  };
  return (
    <Button className="file" aria-label={`Play video, ${sizeText(file.size)}`} onClick={() => void play()}>
      {sending && !item.failed ? <Percent item={item} /> : <span className="round"><Icon name="play" /></span>}
      <span className="row-main"><span>Video</span><small>{sizeText(file.size)}</small></span>
    </Button>
  );
}

const STILL = { cid: null, playing: false, at: 0, speed: 1 };
function Voice({ item, file }: FileProps) {
  const player = usePlayer((p) => (p.cid === item.cid ? p : STILL)); // sirf bajne wala note dobara banta hai
  const active = player.cid === item.cid;
  const seconds = file.seconds || 0;
  const at = active ? Math.min(1, player.at / (seconds || 1)) : 0;
  const peaks = file.peaks ?? [];
  return (
    <div className="voice">
      <Button className="icon" disabled={isSending(item)} aria-label={player.playing ? 'Pause' : 'Play voice note'}
        onClick={() => { togglePlay(item.cid, file)?.catch((e: unknown) => toast(errorText(e))); }}><Icon name={player.playing ? 'pause' : 'play'} /></Button>
      <span className="wave" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seekVoice(item.cid, ((e.clientX - r.left) / r.width) * seconds); }}>
        {peaks.map((p, i) => <i key={i} className={i / peaks.length < at ? 'on' : ''} style={{ height: `${Math.max(10, p * 100)}%` }} />)}
      </span>
      {active && <Button className="speed" aria-label="Change speed" onClick={nextSpeed}>{player.speed}x</Button>}
      <span className="voice-time">{minutes(active && player.at ? player.at : seconds)}</span>
    </div>
  );
}

const Download = ({ item, file }: FileProps) => (
  <Button className="file" disabled={isSending(item)} onClick={() => void saveFile(file)}>
    {isSending(item) && !item.failed ? <Percent item={item} /> : <Icon name="file" />}
    <span className="row-main"><span className="cut">{file.name}</span><small>{sizeText(file.size)} · Download</small></span>
  </Button>
);
export const whenText = (ts: number) => `${dayName(ts)} ${clock(ts)}`;
