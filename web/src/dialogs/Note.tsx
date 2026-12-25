// Deewar ka kaghaz: banana, badalna, aur bara kar ke dekhna.
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { arranged, canOpen, dayOf, dayText, MAX_ITEMS, MAX_LETTER, MAX_NOTE, MAX_SEALED, rankAt, reactionsOf, type Form, type NoteBody, type NoteItem } from '../lib/board';
import * as crypt from '../lib/crypto';
import { clock, dayName, localTime } from '../lib/format';
import { photoName, photoUrl } from '../lib/media';
import { burst } from '../lib/motion';
import { errorText } from '../lib/net';
import { useTransfers } from '../lib/transfers';
import { saveFile } from '../state/actions';
import { mark, placeAt, putPhoto, stick, takeDown } from '../state/board';
import { personName } from '../state/select';
import { ask, get, set, useApp, useMe } from '../state/store';
import { ticked } from '../screens/Board';
import { Button, Face, Icon, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import { Count, Inside, Kinds, longDay, Pin } from '../ui/Paper';
import { Letter } from './Letter';

const TINTS = ['Red', 'Orange', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Sky'];
const NAMES: Record<Exclude<Form, 'note'>, [label: string, hint: string, max: number]> = { list: ['List name', 'Name this list', 60], days: ['What are you counting down to?', 'What is it?', 60], photo: ['Caption', 'Write a caption', 120], letter: ['Words on the envelope', 'Who is it for?', 60] };
const newId = () => crypt.randomId().slice(0, 10);

// ---------- banana ----------
const closeMaker = () => set({ noteMaker: null });
let dirty = false;
/** Likha hua ghalti se na jaye. */
async function leaveMaker() {
  if (dirty && !await ask('Leave without putting this up?', 'Leave')) return;
  dirty = false; // dabba band hone ki khabar yahin dobara aati hai: phir na pooche
  closeMaker();
}
export function NoteMaker() {
  const at = useApp((s) => s.noteMaker);
  return <Dialog id="note-maker" className="bottom" labelledby="note-title" open={!!at} onClose={() => void leaveMaker()}>{at && <Maker />}</Dialog>;
}
function Maker() {
  const [{ chat, note, start }] = useState(() => get().noteMaker!);
  const from = note?.body ?? start;
  const [form, setForm] = useState<Form>(from?.form ?? 'note');
  const [text, setText] = useState(from?.text ?? '');
  const [tint, setTint] = useState(() => from?.tint ?? Math.floor(Math.random() * 8));
  const [day, setDay] = useState(from?.day ?? '');
  const [items, setItems] = useState<NoteItem[]>(() => [...(from?.items ?? []), { id: newId(), text: '' }]);
  const [cid] = useState(() => note?.cid ?? crypt.randomId()); // dobara koshish par do na lagein
  const [letter, setLetter] = useState(note?.letter ?? '');
  const [when, setWhen] = useState(from?.opens ? localTime(from.opens) : '');
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const part = useTransfers((s) => (busy ? s[cid] : undefined));
  const picker = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const touch = <T,>(f: (v: T) => void) => (v: T) => { dirty = true; setError(''); f(v); };
  useState(() => { dirty = false; });
  const old = note?.body.file; // badalte waqt pehle wali photo
  useEffect(() => { if (form === 'photo' && !old && !photo) picker.current?.click(); }, [form]); // eslint-disable-line
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const choose = (file?: File) => { if (file) touch(setPhoto)({ file, url: URL.createObjectURL(file) }); };
  const opens = when ? new Date(when).getTime() : NaN;

  const filled = items.map((i) => ({ ...i, text: i.text.trim() })).filter((i) => i.text);
  const ready = form === 'days' ? !!dayOf(day) : form === 'list' ? filled.length > 0 : form === 'photo' ? !!(photo || old) : form === 'letter' ? !!letter.trim() && opens > 0 : !!text.trim();
  const focus = (n: number) => requestAnimationFrame(() => rows.current?.querySelectorAll('input')[n]?.focus());
  const setItem = (n: number, value: string) => touch(setItems)(items.map((i, j) => (j === n ? { ...i, text: value } : i)));
  const key = (e: React.KeyboardEvent<HTMLInputElement>, n: number) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!items[n]!.text.trim()) return;
      if (items[n + 1] && !items[n + 1]!.text) return focus(n + 1);
      if (items.length < MAX_ITEMS) { setItems([...items.slice(0, n + 1), { id: newId(), text: '' }, ...items.slice(n + 1)]); focus(n + 1); }
    } else if (e.key === 'Backspace' && !items[n]!.text && items.length > 1) {
      e.preventDefault();
      setItems(items.filter((_, j) => j !== n));
      focus(Math.max(0, n - 1));
    }
  };
  const send = async () => {
    if (busy || !ready) return;
    if (form === 'letter' && opens < Date.now() + 30_000) return setError('Choose a time that is still ahead.');
    if (form === 'letter' && opens > Date.now() + MAX_SEALED) return setError('Choose a time within the next 10 years.');
    setBusy(true);
    setError('');
    const body: NoteBody = { form, text: text.trim().slice(0, form === 'note' ? MAX_NOTE : NAMES[form][2]), tint, items: form === 'list' ? filled : [], day: form === 'days' ? day : null };
    try {
      if (form === 'photo') {
        const made = photo ? await putPhoto(chat, cid, photo.file) : { file: old!, preview: note!.body.preview ?? '' };
        Object.assign(body, { file: made.file, preview: made.preview });
      }
      if (form === 'letter') body.opens = opens;
      await stick(chat, cid, body, { edit: !!note, letter: letter.trim() });
      dirty = false;
      closeMaker();
      document.querySelector('.board')?.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const soon = (() => { const now = new Date(); const at = new Date(now); at.setDate(now.getDate() + ((6 - now.getDay() + 7) % 7 || 7)); return [['Saturday', dayText(at)], ['New Year', `${now.getFullYear() + 1}-01-01`]] as const; })();
  return (
    <form className="maker" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <header className="dialog-head"><h2 id="note-title">{note ? 'Change it' : 'Put something up'}</h2><IconButton icon="close" label="Cancel" onClick={() => void leaveMaker()} /></header>
      {!note && <Kinds label="What to put up" on={form} pick={(f) => { if (!busy) { setError(''); setForm(f); } }} />}
      <input ref={picker} id="note-file" type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; choose(f); }} />
      <div className={`paper bd-draft k${tint} ${form}`}>
        <Pin />
        {form === 'photo' && <Button className="bd-shot bd-choose" id="note-photo" disabled={busy} aria-label={photo || old ? 'Choose another photo' : 'Choose a photo'} onClick={() => picker.current!.click()}>
          {photo || old?.id ? <><img alt="" src={photo?.url ?? photoUrl(note!.body.preview ?? '')} onError={() => { if (photo) { setPhoto(null); setError('This photo could not be opened.'); } }} /><b><Icon name="photo" />Change</b></> : <span><Icon name="photo" />Choose a photo</span>}</Button>}
        {form === 'days' && dayOf(day) && <Count day={day} text="" />}
        {form === 'note'
          ? <textarea key="note" name="text" value={text} maxLength={MAX_NOTE} rows={4} dir="auto" autoFocus disabled={busy} aria-label="Note" placeholder="Write something worth keeping" onChange={(e) => touch(setText)(e.target.value)} />
          : <input key={form} name="text" className="bd-name" value={text} maxLength={NAMES[form][2]} dir="auto" autoComplete="off" autoFocus={form !== 'photo'} disabled={busy} aria-label={NAMES[form][0]} placeholder={NAMES[form][1]}
            onKeyDown={(e) => { if (form === 'list' && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); focus(0); } }} onChange={(e) => touch(setText)(e.target.value)} />}
        {form === 'letter' && <textarea name="letter" className="bd-lined" value={letter} maxLength={MAX_LETTER} rows={6} dir="auto" disabled={busy} aria-label="Letter" placeholder="Write the letter. No one can read it until it opens." onChange={(e) => touch(setLetter)(e.target.value)} />}
        {form === 'list' && <ul ref={rows} className="bd-write">{items.map((i, n) => (
          <li key={i.id}><i aria-hidden="true" /><input value={i.text} maxLength={100} dir="auto" autoComplete="off" enterKeyHint="next" disabled={busy} aria-label={`Item ${n + 1}`} placeholder={n ? 'Next item' : 'First item'}
            onChange={(e) => { setItem(n, e.target.value); }} onKeyDown={(e) => key(e, n)} onBlur={() => { if (items.at(-1)!.text && items.length < MAX_ITEMS) setItems([...items, { id: newId(), text: '' }]); }} /></li>))}</ul>}
      </div>
      {form === 'days' && <div className="bd-when"><label className="grow">Date <input name="day" type="date" min={dayText(new Date())} max="2099-12-31" value={day} disabled={busy} onChange={(e) => touch(setDay)(e.target.value)} /></label>
        {soon.map(([label, d]) => <Button key={label} className="quiet" aria-pressed={day === d} onClick={() => touch(setDay)(d)}>{label}</Button>)}</div>}
      {form === 'letter' && <div className="bd-when"><label className="grow">Opens on <input name="opens" type="datetime-local" min={localTime(Date.now() + 60_000)} value={when} disabled={busy} onChange={(e) => touch(setWhen)(e.target.value)} /></label>
        {later().map(([label, at]) => <Button key={label} className="quiet" aria-pressed={when === at} onClick={() => touch(setWhen)(at)}>{label}</Button>)}</div>}
      <div className="tints" role="group" aria-label="Colour">{TINTS.map((name, i) => <Button key={name} className={`k${i}`} aria-label={name} title={name} aria-pressed={i === tint} onClick={() => setTint(i)} />)}</div>
      <p className="error" role="alert">{error}</p>
      <button id="note-stick" className="primary" disabled={busy || !ready}>{busy ? (part?.stage === 'moving' && part.total && part.got < part.total ? `Uploading ${Math.floor((part.got / part.total) * 100)}%` : 'Putting it up…') : note ? 'Save' : form === 'letter' ? 'Seal it' : 'Put it on the wall'}</button>
    </form>
  );
}

/** Lifafe ke aam waqt: kal subah, aglay hafte, naya saal. */
const later = () => {
  const [now, day] = [new Date(), new Date()];
  const on = (d: number, h: number, m = 0) => localTime(new Date(day.getFullYear(), day.getMonth(), day.getDate() + d, h, m).getTime());
  return [['Tomorrow', on(1, 9)], ['In a week', on(7, now.getHours(), now.getMinutes())], ['New Year', localTime(new Date(day.getFullYear() + 1, 0, 1).getTime())]] as const;
};

// ---------- dekhna ----------
const QUICK = ['❤️', '👍', '😂', '😮', '🙏', '🔥'];
const closeView = () => set({ noteOpen: null });
const Name = ({ username }: { username: string }) => <strong className="cut" dir="auto">{useApp((s) => (username === s.me?.username ? 'You' : personName(s, username)))}</strong>;
export function NoteView() {
  const at = useApp((s) => s.noteOpen);
  const there = useApp((s) => !!s.noteOpen && !!s.notes.get(s.noteOpen.chat)?.some((n) => n.id === s.noteOpen!.id));
  return <Dialog id="note-view" className="bottom" label="On the wall" open={!!at && there} onClose={closeView}>{at && there && <View {...at} />}</Dialog>;
}
function View({ chat, id }: { chat: string; id: number }) {
  const me = useMe().username;
  const note = useApp((s) => s.notes.get(chat)?.find((n) => n.id === id));
  const [name, runs] = useApp(useShallow((s) => { const c = s.chats.get(chat); return [note ? personName(s, note.from) : '', c?.kind === 'group' && (c.owner === me || c.admins.includes(me))] as const; }));
  const paper = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState('');
  if (!note) return null;
  const { form, day, tint, file } = note.body;
  const mine = note.marks[me];
  const emoji = reactionsOf(note);
  const react = (e: string) => {
    const on = mine?.emoji !== e;
    mark(note, (m) => ({ ...m, emoji: on ? e : '' }));
    if (on) burst(paper.current!, e);
  };
  const addItem = () => {
    const text = more.trim();
    if (!text) return;
    mark(note, (m) => ({ ...m, more: [...m.more, { id: newId(), text, ts: Date.now() }].slice(0, MAX_ITEMS) }));
    setMore('');
  };
  const first = arranged(get().notes.get(chat) ?? [])[0]?.id === id;
  return (
    <div className="bd-view">
      <header className="dialog-head"><div className="person"><Face username={note.from} /><span className="row-main"><strong className="cut" dir="auto">{name}</strong><small>{dayName(note.ts)}, {clock(note.ts)}{note.edited ? ', edited' : ''}</small></span></div>
        <IconButton icon="close" label="Close" onClick={closeView} /></header>
      {form === 'letter' ? <div ref={paper} className={`bd-holds k${tint}`}><Letter note={note} /></div> : <div ref={paper} className={`paper k${tint} ${form}`}>
        <Pin />
        <Inside note={note} all onTick={(l) => ticked(note, l, paper.current)} />
        {form === 'days' && <p className="bd-long">{longDay(day!)}</p>}
        {form === 'list' && (mine?.more.length ?? 0) < MAX_ITEMS && <form className="bd-more" onSubmit={(e) => { e.preventDefault(); addItem(); }}>
          <input id="note-more" value={more} maxLength={100} dir="auto" autoComplete="off" enterKeyHint="done" aria-label="Add an item" placeholder="Add an item" onChange={(e) => setMore(e.target.value)} />
          <button className="icon" aria-label="Add" disabled={!more.trim()}><Icon name="add" /></button></form>}
      </div>}
      {emoji.length > 0 && <ul className="bd-who" aria-label="Reactions">{emoji.map((r) => <li key={r.from}><Face username={r.from} className="mini" /><Name username={r.from} /><span>{r.emoji}</span></li>)}</ul>}
      <div className="bd-quick" role="group" aria-label="React">{QUICK.map((e) => <Button key={e} aria-label={`React with ${e}`} aria-pressed={mine?.emoji === e} onClick={() => react(e)}>{e}</Button>)}</div>
      <div className="bd-do">
        {file && <Button id="note-save" className="quiet" onClick={() => void saveFile({ ...file, name: photoName('photo', file.type) })}><Icon name="save" />Save</Button>}
        {note.from === me && !(form === 'letter' && canOpen(note, me, Date.now())) && <Button id="note-edit" className="quiet" onClick={() => set({ noteOpen: null, noteMaker: { chat, note } })}><Icon name="edit" />Change</Button>}
        {!first && <Button id="note-top" className="quiet" onClick={() => { placeAt(note, rankAt(arranged(get().notes.get(chat)!).filter((n) => n.id !== id), 0)); closeView(); }}><Icon name="pin" />Move to top</Button>}
        {(note.from === me || runs) && <Button id="note-down" className="quiet danger" onClick={() => void takeDown(note)}><Icon name="bin" />Take down</Button>}
      </div>
    </div>
  );
}
