import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { minutes } from '../lib/format';
import { recentEmoji } from '../lib/local';
import { centre, hasMouse, move } from '../lib/motion';
import type { Chat } from '../types';
import { editLast, sendTyping, SLOW, stoppedTyping, toggleHush } from '../state/actions';
import { STICKERS, type StickerId } from '../lib/stickers';
import { Sticker } from '../ui/Sticker';
import { canWrite, offerFiles, sendSticker, sendText } from '../state/outbox';
import { finishRecording, LIMIT, pauseRecording, record, resumeRecording, togglePreview, useMeter } from '../state/recorder';
import { membersOf, personName, previewIn, titleOf } from '../state/select';
import { emptyDraft, get, patchDraft, set, useApp } from '../state/store';
import { halfWritten } from '../lib/mention';
import { Button, Icon, IconButton } from '../ui/basics';
import { Callers, choicesFor, written, type Choice } from './Mention';

const EMOJI: Record<string, string> = {
  Smileys: '😀😁😂🤣😊😇🙂😉😍🥰😘😋😜🤪😎🤓🥳🤗🤔🤨😐😏🙄😬😴🤤😷🤒😮😳🥺😢😭😤😡🤯😱😰😈💀🤡👻',
  People: '👍👎👌🤞🤟🤘🤙👋👏🙌🙏💪🤝👊🤛🤜👉👈👆👇🤷🤦🙋🏃💃🕺👶👦👧👨👩👴👵',
  Symbols: '💛💚💙💜🖤🤍💔💕💖💯🔥✨💥💫⭐✅❌❓❗💤🎵🔔🔒🔑',
  'Food and nature': '🍵🍛🍕🍔🍟🍗🍖🍎🥭🍉🍇🍓🍰🎂🍩🍪🍫🥤🌹🌸🌻🌳🌙🌞🌈🌊🐱🐶🐄🐐🐓🦁',
  Things: '🎉🎁🎈🏏⚽🏀🎮🎬📷📱💻📚📝📞💰💳🚗🏠🚀🛫🕌🏥🏫⏰📅📍🛒👕👟💍',
};

export function Composer({ chat, blocked }: { chat: Chat; blocked: boolean }) {
  const { text, reply, edit } = useApp((s) => s.drafts.get(chat.id) ?? emptyDraft);
  const about = useApp((s) => (reply ? personName(s, reply.from) : ''));
  const recording = useApp((s) => !!s.recording);
  const title = useApp((s) => titleOf(s, chat));
  const emoji = useApp((s) => s.emoji);
  const hushed = useApp((s) => !!s.hush[chat.id]);
  const me = useApp((s) => s.me?.username);
  const slowed = chat.kind === 'group' && chat.slow > 0 && chat.owner !== me && !chat.admins.includes(me ?? '');
  const box = useRef<HTMLTextAreaElement>(null);
  const group = chat.kind === 'group';
  // @ ke baad jo likha ja raha hai; null = koi naam nahi likha ja raha
  const [word, setWord] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const members = useApp((s) => s.me && group && word !== null ? s.people : null) && membersOf(get(), chat);
  const choices = members && word !== null && !blocked ? choicesFor(members, get().me!.username, word) : [];
  const listen = () => {
    const t = box.current!;
    const next = group && t.selectionStart === t.selectionEnd ? halfWritten(t.value.slice(0, t.selectionStart)) : null;
    if (next !== word) { setWord(next); setAt(0); }
  };
  const call = (c: Choice) => {
    const t = box.current!;
    const name = written(c, members || []);
    const end = t.selectionStart;
    t.setRangeText(name, end - (word?.length ?? 0) - 1, t.value[end] === ' ' ? end + 1 : end, 'end');
    patchDraft(chat.id, { text: t.value });
    setWord(null);
    t.focus();
  };
  const startCall = () => {
    const t = box.current!;
    t.focus();
    if (word !== null) return setWord(null);
    const before = t.value.slice(0, t.selectionStart);
    t.setRangeText(before && !/[\s(]$/.test(before) ? ' @' : '@', t.selectionStart, t.selectionEnd, 'end');
    patchDraft(chat.id, { text: t.value });
    listen();
  };

  // Likha hua browser khud sambhalta hai (Urdu keyboard aur autocorrect na tootein); hum sirf bahar se aayi tabdeeli lagate hain.
  useLayoutEffect(() => {
    const t = box.current!;
    if (t.value !== text) t.value = text;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 132)}px`;
  }, [text, recording]);
  const shown = useApp((s) => s.current === chat.id);
  useLayoutEffect(() => { if (shown && hasMouse()) box.current!.focus(); }, [shown]);

  const submit = () => {
    const t = box.current!;
    const written = t.value.trim();
    if (!written || blocked || canWrite()?.id !== chat.id) return; // chat abhi khul rahi ho to likha hua zaya na ho
    t.value = '';
    setWord(null);
    stoppedTyping();
    void sendText(written);
    if (hasMouse()) t.focus(); // button ghaib ho jata hai, focus us ke sath na jaye
  };
  const insert = (e: string) => {
    const t = box.current!;
    t.setRangeText(e, t.selectionStart, t.selectionEnd, 'end');
    patchDraft(chat.id, { text: t.value });
    recentEmoji.add(e);
  };
  /** Ctrl B, Ctrl I: chune hue lafzon ke gird nishan. Dobara dabane par hat jata hai. */
  const wrap = (sign: '*' | '_') => {
    const t = box.current!;
    const { selectionStart: from, selectionEnd: to, value } = t;
    const on = value[from - 1] === sign && value[to] === sign;
    if (on) t.setRangeText(value.slice(from, to), from - 1, to + 1, 'select');
    else {
      t.setRangeText(sign + value.slice(from, to) + sign, from, to);
      t.setSelectionRange(from + 1, to + 1);
    }
    patchDraft(chat.id, { text: t.value });
  };
  const hasText = !!text.trim();
  const about2 = edit ?? reply;
  return (
    <>
      <div id="context" className="context" hidden={!about2}>
        <div><strong id="context-title">{edit ? 'Editing message' : about}</strong><span id="context-text" dir="auto">{about2 && previewIn(get(), chat, about2.content)}</span></div>
        <IconButton id="context-close" icon="close" label="Cancel" onClick={() => patchDraft(chat.id, { reply: null, edit: null, ...(edit ? { text: '' } : {}) })} />
      </div>
      {(hushed || slowed) && (
        <div id="send-notes" className="send-notes">
          {hushed && <span className="chip">🔕 Sending without sound<IconButton icon="close" label="Turn off silent sending" onClick={() => toggleHush(chat.id)} /></span>}
          {slowed && <span className="chip">⏱ Slow mode: one message every {SLOW.find(([s]) => s === chat.slow)?.[1] ?? `${chat.slow} s`}</span>}
        </div>
      )}
      {emoji && <Tray onPick={insert} onSticker={(id) => { set({ emoji: false }); if (!blocked) sendSticker(chat.id, id); }} />}
      {choices.length > 0 && !recording && <Callers chat={chat} list={choices} at={Math.min(at, choices.length - 1)} onPick={call} onAim={setAt} />}
      <form id="composer" className={`composer${group ? ' many' : ''}`} hidden={recording} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="box">
          <IconButton id="emoji-open" icon="smile" label="Emoji and stickers" title="Emoji and stickers" aria-expanded={emoji} onClick={() => set({ emoji: !get().emoji })} />
          <textarea id="text" ref={box} rows={1} maxLength={8000} dir="auto" placeholder={`Write to ${title}`} aria-label="Message" disabled={blocked}
            aria-autocomplete={group ? 'list' : undefined} aria-controls={choices.length ? 'mention-list' : undefined} aria-activedescendant={choices.length ? `mention-${Math.min(at, choices.length - 1)}` : undefined}
            onSelect={listen} onBlur={() => setWord(null)}
            onInput={(e) => {
              const { value } = e.currentTarget;
              patchDraft(chat.id, { text: value });
              if (value.trim()) sendTyping('text');
              listen();
            }}
            onKeyDown={(e) => {
              if (choices.length && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const now = Math.min(at, choices.length - 1);
                const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
                if (by) { e.preventDefault(); return setAt((now + by + choices.length) % choices.length); }
                if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); return call(choices[now]!); }
                if (e.key === 'Escape') { e.preventDefault(); return setWord(null); }
              }
              // Computer par Enter bhejta hai; phone par Enter nayi line banata hai.
              if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyB' || e.code === 'KeyI')) { e.preventDefault(); return wrap(e.code === 'KeyB' ? '*' : '_'); }
              if (e.key === 'ArrowUp' && !e.currentTarget.value && !e.altKey && !edit && !blocked && editLast(chat)) return e.preventDefault();
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && hasMouse()) { e.preventDefault(); submit(); }
            }}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); offerFiles(e.clipboardData.files); } }} />
          <IconButton id="attach" icon="clip" label="Attach a photo or file"
            onClick={(e) => set({ sheet: { menu: 'attach', at: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : centre(e.currentTarget) } })} />
          {group && <IconButton id="mention" icon="at" label="Mention someone" title="Mention someone" disabled={blocked} aria-expanded={choices.length > 0} onPointerDown={(e) => e.preventDefault()} onClick={startCall} />}
        </div>
        <button id="send" className="primary send" aria-label="Send" hidden={!hasText && !edit}><Icon name="send" /></button>
        <Button id="mic" className="primary send" aria-label="Record a voice note" hidden={hasText || !!edit} onClick={() => void record()}><Icon name="mic" /></Button>
      </form>
      {recording && <Recording />}
    </>
  );
}

/** Likhne ke khane ke upar: emoji likhai mein jata hai, sticker seedha chala jata hai. */
let tab: 'emoji' | 'stickers' = 'emoji'; // agli dafa wohi khule
function Tray({ onPick, onSticker }: { onPick(e: string): void; onSticker(id: StickerId): void }) {
  const [now, setNow] = useState(tab);
  const go = (to: typeof tab) => { tab = to; setNow(to); };
  // Bahar kahin bhi click par band. pointerdown nahi: tab panel hatne se cheezein khisak jatin aur click ghalat jagah lagta.
  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (e.target instanceof Element && !e.target.closest('#emoji, #emoji-open, #text, #send')) set({ emoji: false });
    };
    document.addEventListener('click', outside, true);
    return () => document.removeEventListener('click', outside, true);
  }, []);
  return (
    <div id="emoji" className="tray">
      <div className="filters" role="group" aria-label="Emoji or stickers">
        <Button aria-pressed={now === 'emoji'} onClick={() => go('emoji')}>Emoji</Button>
        <Button id="stickers-open" aria-pressed={now === 'stickers'} onClick={() => go('stickers')}>Stickers</Button>
      </div>
      {now === 'emoji' ? <div className="emoji"><Emoji onPick={onPick} /></div>
        : <div className="emoji stickers">{(Object.keys(STICKERS) as StickerId[]).map((id) => <Button key={id} title={STICKERS[id]} onClick={() => onSticker(id)}><Sticker id={id} /></Button>)}</div>}
    </div>
  );
}

function Emoji({ onPick }: { onPick(e: string): void }) {
  const [recent] = useState(recentEmoji.get); // khula ho to jagah na badle
  const parts: [string, string[]][] = [['Recent', recent], ...Object.entries(EMOJI).map(([k, v]): [string, string[]] => [k, [...v]])];
  return parts.filter(([, list]) => list.length).map(([title, list]) => [
    <h3 key={title}>{title}</h3>, ...list.map((e) => <Button key={title + e} onClick={() => onPick(e)}>{e}</Button>),
  ]);
}

function Recording() {
  const { seconds, levels, paused, hearing } = useMeter();
  return (
    <div id="recording" className={`composer recording${paused ? ' paused' : ''}`}>
      <div className="box">
        <IconButton id="rec-cancel" className="danger" icon="bin" label="Discard recording" onClick={() => void finishRecording(false)} />
        <span className="rec-dot" aria-hidden="true" />
        <span id="rec-time" className={`rec-time${seconds > LIMIT - 60 ? ' late' : ''}`} role="timer">{minutes(seconds)}</span>
        {paused && <IconButton id="rec-listen" icon={hearing ? 'pause' : 'play'} label={hearing ? 'Stop listening' : 'Listen to the recording'} title={hearing ? 'Stop' : 'Listen'} onClick={() => void togglePreview()} />}
        <span id="rec-wave" className="rec-wave" aria-hidden="true">{levels.map((l) => <Bar key={l.n} level={l.level} />)}</span>
        {paused
          ? <IconButton id="rec-resume" className="rec-toggle" icon="mic" label="Continue recording" title="Continue recording" onClick={resumeRecording} />
          : <IconButton id="rec-pause" className="rec-toggle" icon="pause" label="Pause recording" title="Pause" onClick={pauseRecording} />}
      </div>
      <Button id="rec-send" className="primary send" aria-label="Send voice note" onClick={() => void finishRecording(true)}><Icon name="send" /></Button>
    </div>
  );
}
function Bar({ level }: { level: number }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => { move(ref.current, [{ transform: 'scaleY(.1)' }, { transform: 'none' }], { duration: 180 }); }, []);
  return <i ref={ref} style={{ height: Math.round(Math.min(1, level * 2.2) * 30) }} />;
}
