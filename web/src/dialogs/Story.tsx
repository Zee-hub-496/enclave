// Story dekhna aur lagana.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ageText, isBigEmoji } from '../lib/format';
import { fileBlob, photoUrl } from '../lib/media';
import { burst, move, toast } from '../lib/motion';
import { codeOf, errorText } from '../lib/net';
import { useTransfers } from '../lib/transfers';
import * as crypt from '../lib/crypto';
import { Frame } from '../screens/Stories';
import { answerStory } from '../state/outbox';
import { MAX_STORY } from '../state/read';
import { contacts, directId, personName, tintOf } from '../state/select';
import { get, set, useApp, useMe } from '../state/store';
import { deleteStory, hiddenFrom, hideFrom, markSeen, shareStory, step, STORY_FILES, VIDEO } from '../state/stories';
import type { Story } from '../types';
import { Button, Face, Icon, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';

const QUICK = ['❤️', '😂', '😮', '😢', '👏', '🔥'];
const closeViewer = () => set({ watching: null });
/** Likhai jitni lambi, utna waqt. */
const secondsFor = (s: Story) => (s.kind === 'video' ? s.file?.seconds || 15 : Math.min(14, 5 + s.text.length * 0.045));

export function StoryViewer() {
  const at = useApp((s) => s.watching);
  const name = useApp((s) => (s.watching ? personName(s, s.watching.who) : ''));
  return (
    <Dialog id="story" className="viewer story" label={`Story, ${name}`} outside={false} open={!!at} onClose={closeViewer}>
      {at && <Playing key={at.who} who={at.who} cid={at.cid} />}
    </Dialog>
  );
}

function Playing({ who, cid }: { who: string; cid: string }) {
  const me = useMe().username;
  const mine = who === me;
  const stories = useApp((s) => s.stories);
  const name = useApp((s) => personName(s, who));
  const asked = useApp((s) => !!s.confirm);
  const shut = useApp((s) => !s.watching); // band dialog ka mawad bhi rehta hai: video aur keys us waqt khamosh
  const list = stories.filter((s) => s.from === who);
  const at = list.findIndex((s) => s.cid === cid);
  const story = list[at];
  const [held, setHeld] = useState(false);
  const [away, setAway] = useState(document.hidden);
  const [writing, setWriting] = useState(false);
  const [viewers, setViewers] = useState(false);
  const [ready, setReady] = useState<string | null>(null); // jis story ka mawad samne aa chuka
  const stage = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  const stopped = shut || held || away || writing || viewers || asked;
  const paused = stopped || ready !== cid;

  useEffect(() => { if (!story) step(1); }, [!story]); // dekhte dekhte mit gayi ya muddat poori
  useEffect(() => {
    setHeld(false);
    if (story?.kind === 'text') setReady(cid);
    const next = list[at + 1];
    if (next?.file && !get().lessData) fileBlob(next.file).catch(() => {});
  }, [cid]);
  useEffect(() => { if (story && ready === cid) void markSeen(story); }, [ready, cid]);
  useEffect(() => { move(stage.current, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 260 }); }, []);
  useEffect(() => {
    const hide = () => setAway(document.hidden);
    const keys = (e: KeyboardEvent) => {
      if (!get().watching || get().confirm || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') setHeld((h) => !h);
      else return;
      e.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    addEventListener('keydown', keys);
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('keydown', keys); };
  }, []);
  if (!story) return null;

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { x: e.clientX, y: e.clientY, at: Date.now() };
    (document.activeElement as HTMLElement | null)?.blur(); // keyboard band
    setHeld(true);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const start = from.current;
    from.current = null;
    if (!start) return;
    setHeld(false);
    const [x, y] = [e.clientX - start.x, e.clientY - start.y];
    if (y > 90 && y > Math.abs(x)) return closeViewer();
    if (-y > 90 && -y > Math.abs(x)) { document.getElementById('story-reply')?.focus(); return; } // upar khiskao: jawab likho (apni story par jawab ki jagah nahi)
    if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y)) return step(x < 0 ? 1 : -1, true);
    if (Date.now() - start.at > 300 || Math.hypot(x, y) > 14) return; // roka tha, dabaya nahi
    if (viewers) return setViewers(false);
    const box = e.currentTarget.getBoundingClientRect();
    step(start.x - box.left < box.width / 3 ? -1 : 1);
  };
  return (
    <div className={`telling k${story.kind === 'text' ? story.tint : tintOf(get(), mine ? who : directId(me, who))} ${story.kind}${paused ? ' held' : ''}`}>
      <header className="teller">
        <span className="teller-face"><Face username={who} />
          <Frame parts={list.length} lit={(i) => i < at} now={at} seconds={secondsFor(story)} onFull={() => { if (story.kind !== 'video') step(1); }} /></span>
        <span className="grow"><strong className="cut" dir="auto">{mine ? 'Your story' : name}</strong><small>{ageText(story.ts)}{list.length > 1 && `, ${at + 1} of ${list.length}`}</small></span>
        {mine && <IconButton id="story-delete" icon="bin" label="Delete story" title="Delete" onClick={() => void deleteStory(story)} />}
        <IconButton id="story-close" icon="close" label="Close" onClick={closeViewer} />
      </header>
      <div className="story-stage" ref={stage} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; setHeld(false); }} onContextMenu={(e) => e.preventDefault()}>
        {story.kind === 'text' ? <Spoken key={cid} story={story} /> : <Shown key={cid} story={story} paused={stopped} onReady={() => setReady(cid)} />}
        <IconButton className="turn turn-left" icon="back" label="Previous story" onClick={() => step(-1)} />
        <IconButton className="turn turn-right" icon="back" label="Next story" onClick={() => step(1)} />
      </div>
      {mine ? <SeenBy story={story} open={viewers} onToggle={() => setViewers(!viewers)} /> : <Answer key={who} story={story} name={name} onWriting={setWriting} />}
    </div>
  );
}

/** Likhi hui story: bolne wala khud neeche se jhaank kar kehta hai. */
function Spoken({ story }: { story: Story }) {
  const words = story.text.trim();
  return (
    <div className="spoken">
      <p dir="auto" className={isBigEmoji(words) ? 'say-huge' : words.length > 140 ? 'say-small' : words.length > 50 ? 'say-medium' : ''}>{words}</p>
      <Face username={story.from} className="speaker" />
    </div>
  );
}

function Shown({ story, paused, onReady }: { story: Story; paused: boolean; onReady(): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [turn, setTurn] = useState(0);
  const [muted, setMuted] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let here = true;
    setError('');
    fileBlob(story.file!).then((f) => { if (here) setUrl(f.url); }, (e: unknown) => { if (here) setError(codeOf(e) === 'no_file' ? 'This story is no longer available.' : errorText(e)); });
    return () => { here = false; };
  }, [turn]);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (paused) return el.pause();
    el.play().catch((e: unknown) => { // browser awaz ke sath khud chalne nahi deta: khamosh chalao
      if ((e as Error).name !== 'NotAllowedError' || el.muted) return;
      el.muted = true;
      setMuted(true);
      el.play().catch(() => {});
    });
  }, [paused, url]);
  const thumb = story.preview ? photoUrl(story.preview) : undefined;
  const broken = () => setError(`This ${story.kind === 'video' ? 'video' : 'photo'} cannot be played here.`);
  return (
    <div className="shown">
      {thumb && <img className="haze" src={thumb} alt="" />}
      {url && !error && (story.kind === 'video'
        ? <video ref={video} src={url} playsInline onPlaying={onReady} onError={broken} onEnded={() => step(1)} />
        : <img className="full" src={url} alt={story.text || 'Photo'} draggable={false} onLoad={onReady} onError={broken} />)}
      {error && <div className="story-error" role="alert"><p>{error}</p>{!url && <Button className="quiet" onClick={() => setTurn(turn + 1)}>Try again</Button>}</div>}
      {muted && <Button className="quiet unmute" onClick={() => { video.current!.muted = false; setMuted(false); }}>Turn sound on</Button>}
      {story.text.trim() && <p className="story-caption" dir="auto">{story.text}</p>}
    </div>
  );
}

function Answer({ story, name, onWriting }: { story: Story; name: string; onWriting(on: boolean): void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLElement>(null);
  const send = (words: string) => {
    if (!answerStory(story, words)) return toast('You cannot send messages to this contact right now.');
    if (words === text) { setText(''); (document.activeElement as HTMLElement | null)?.blur(); toast('Reply sent'); }
    else { burst(box.current!, words); toast('Reaction sent'); }
  };
  return (
    <footer className="answer" ref={box}>
      <div className="answer-quick">{QUICK.map((e) => <Button key={e} aria-label={`React with ${e}`} onClick={() => send(e)}>{e}</Button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text); }}>
        <input id="story-reply" value={text} maxLength={2000} dir="auto" autoComplete="off" placeholder={`Reply to ${name}`} aria-label={`Reply to ${name}`}
          onChange={(e) => setText(e.target.value)} onFocus={() => onWriting(true)} onBlur={() => onWriting(false)} />
        <button className="send" aria-label="Send reply" disabled={!text.trim()}><Icon name="send" /></button>
      </form>
    </footer>
  );
}

function SeenBy({ story, open, onToggle }: { story: Story; open: boolean; onToggle(): void }) {
  const { views } = story;
  return (
    <footer className="answer">
      {open && <ul className="viewers">{views.map((v) => <Viewer key={v.username} cid={story.cid} {...v} />)}</ul>}
      <Button id="story-viewers" className="viewers-open" aria-expanded={open} disabled={!views.length} onClick={onToggle}>
        <span className="poll-faces">{views.slice(0, 4).map((v) => <Face key={v.username} username={v.username} className="mini" />)}</span>
        {views.length ? `Seen by ${views.length}` : 'Not seen yet'}
      </Button>
    </footer>
  );
}
/** Emoji chat mein jawab ban kar aata hai: yahan bhi us ke naam ke sath dikhe. */
function Viewer({ cid, username, ts }: { cid: string; username: string; ts: number }) {
  const name = useApp((s) => personName(s, username));
  const emoji = useApp((s) => {
    let last = '';
    for (const i of s.chats.get(directId(s.me?.username ?? '', username))?.items.values() ?? []) if (i.from === username && i.content?.reply?.cid === cid && isBigEmoji(i.content.text)) last = i.content.text;
    return last;
  });
  return <li><Face username={username} /><strong className="grow cut" dir="auto">{name}</strong>{emoji && <span className="who-emoji">{emoji}</span>}<small>{ageText(ts)}</small></li>;
}

// ---------- lagana ----------
const TINTS = ['Red', 'Orange', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Sky'];
const closeMaker = () => set({ storyMaker: false });

export function StoryMaker() {
  const open = useApp((s) => !!s.storyMaker);
  return <Dialog id="story-maker" className="bottom" labelledby="story-title" open={open} onClose={closeMaker}>{open && <Maker />}</Dialog>;
}

function Maker() {
  const me = useMe().username;
  const people = useApp((s) => s.people);
  const friends = contacts({ people, me: null }).sort((a, b) => a.name.localeCompare(b.name));
  const [start] = useState(() => get().storyMaker || {});
  const [text, setText] = useState('');
  const [tint, setTint] = useState(() => tintOf(get(), me));
  const [photo, setPhoto] = useState<File | null>(start.photo ?? null);
  const [url, setUrl] = useState<string | null>(null);
  const [hidden, setHidden] = useState(hiddenFrom);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cid, setCid] = useState(crypt.randomId); // wohi story dobara jaye to server par double na ho; badle to nayi
  const moving = useTransfers((s) => s[cid]);
  const picker = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!photo) return setUrl(null);
    const made = URL.createObjectURL(photo);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photo]);
  useEffect(() => { setCid(crypt.randomId()); setError(''); }, [text, tint, photo, hidden]);
  const here = () => alive.current && get().storyMaker; // dabba ab bhi khula hai
  const readers = friends.filter((p) => !hidden.includes(p.username)).length;
  const toggle = (u: string) => {
    hideFrom(u, !hidden.includes(u));
    setHidden(hiddenFrom());
  };
  const share = async () => {
    if (busy || (!photo && !text.trim())) return;
    setBusy(true);
    setError('');
    try {
      await shareStory({ cid, text, tint, photo, hidden });
      toast('Story shared');
      if (here()) closeMaker();
    } catch (e) {
      if (here()) setError(errorText(e)); else toast(errorText(e)); // dabba band kar diya tha
    } finally { if (alive.current) setBusy(false); }
  };
  const words = <textarea id="story-text" value={text} maxLength={MAX_STORY} dir="auto" rows={photo ? 1 : 3} autoFocus disabled={busy} aria-label={photo ? 'Caption' : 'Story text'}
    placeholder={photo ? 'Add a caption' : start.ask ?? 'What is happening?'} onChange={(e) => setText(e.target.value)} />;
  return (
    <div className="maker">
      <header className="dialog-head"><h2 id="story-title">New story</h2><IconButton icon="close" label="Cancel" onClick={closeMaker} /></header>
      <div className={`canvas k${tint}${photo ? ' filled' : ''}`}>
        {photo ? url && <>{VIDEO.test(photo.type) ? <video src={url} controls playsInline /> : <img src={url} alt="" />}
          <IconButton className="canvas-out" icon="close" label="Remove photo or video" disabled={busy} onClick={() => setPhoto(null)} /></>
          : <>{words}<Face username={me} className="speaker" /></>}
      </div>
      {photo ? words : <div className="tints" role="group" aria-label="Colour">{TINTS.map((name, i) => <Button key={name} className={`k${i}`} aria-label={name} title={name} aria-pressed={i === tint} onClick={() => setTint(i)} />)}</div>}
      <input ref={picker} id="story-file" type="file" accept={STORY_FILES} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPhoto(f); }} />
      <Button className="line" disabled={busy} onClick={() => picker.current!.click()}><Icon name="photo" /><span>{photo ? 'Choose another photo or video' : 'Use a photo or video'}</span></Button>
      <Button id="story-audience" className="line" aria-expanded={choosing} disabled={busy || !friends.length} onClick={() => setChoosing(!choosing)}><Icon name="eye" /><span>Who can see it</span>
        <small>{readers === friends.length ? 'All contacts' : `${readers} of ${friends.length} contacts`}</small></Button>
      {choosing && (
        <fieldset className="folder-chats"><legend>Contacts who will see your stories</legend>
          {friends.map((p) => <label key={p.username} className="person"><Face username={p.username} /><strong className="row-main cut" dir="auto">{p.name}</strong>
            <input type="checkbox" checked={!hidden.includes(p.username)} disabled={busy} onChange={() => toggle(p.username)} /></label>)}
        </fieldset>
      )}
      <p className="error" role="alert">{error}</p>
      <Button id="story-share" className="primary" disabled={busy || (!photo && !text.trim())} onClick={() => void share()}>
        {!busy ? 'Share' : moving?.stage === 'squeezing' ? `Making it smaller, ${Math.round(moving.got * 100)}%` : moving?.stage === 'moving' && moving.got ? `Sharing, ${Math.round((moving.got / moving.total) * 100)}%` : 'Sharing…'}</Button>
    </div>
  );
}
