import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Chat } from '../types';
import { jumpTo } from '../state/actions';
import { named, sorted } from '../state/select';
import { get } from '../state/store';
import { loadOlder } from '../state/sync';
import { Icon, IconButton } from '../ui/basics';

const find = (chat: Chat, word: string) => sorted(chat).filter(({ content: c }) =>
  `${named(get(), chat, c?.text ?? '')} ${c?.kind === 'file' ? c.file!.name : ''}`.toLowerCase().includes(word)).map((i) => i.cid);

/** Isi chat mein talash: yahin device par hoti hai, server ko kuch pata nahi chalta. */
export function Seek({ id, onClose }: { id: string; onClose(): void }) {
  const [text, setText] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [hit, setHit] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current!.focus(), []);

  useEffect(() => {
    const word = text.trim().toLowerCase();
    let stopped = false;
    let at: string | null = null;
    const look = () => {
      const chat = get().chats.get(id);
      const found = word && chat ? find(chat, word) : [];
      const next = at && found.includes(at) ? at : found.at(-1) ?? null;
      flushSync(() => { setHits(found); if (next !== at) setHit(next); });
      if (next && next !== at) jumpTo(next);
      at = next;
    };
    const soon = setTimeout(async () => {
      look();
      for (let page = 0; word && page < 30 && get().chats.get(id)?.more; page++) {
        setSearching(true);
        try { await loadOlder(id); } catch { break; }
        if (stopped) return;
        look();
      }
      setSearching(false);
    }, word ? 250 : 0);
    return () => { stopped = true; clearTimeout(soon); setSearching(false); };
  }, [id, text]);

  const at = hit ? hits.indexOf(hit) : -1;
  const step = (by: number) => {
    const next = hits[at + by];
    if (at < 0 || !next) return;
    setHit(next);
    jumpTo(next);
  };
  return (
    <div id="seek" className="bar chat-bar seek" role="search">
      <IconButton id="seek-close" icon="back" label="Close search" onClick={onClose} />
      <input id="seek-text" ref={input} type="search" placeholder="Search in this chat" aria-label="Search in this chat" autoComplete="off" value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') step(e.shiftKey ? 1 : -1); if (e.key === 'Escape') { e.preventDefault(); onClose(); } }} />
      <span id="seek-count" className="seek-count" role="status">
        {at >= 0 ? `${hits.length - at} of ${hits.length}` : searching ? 'Searching…' : text.trim() ? 'No results' : ''}</span>
      <button type="button" id="seek-up" className="icon" aria-label="Previous result" disabled={at <= 0} onClick={() => step(-1)}><Icon name="down" className="up" /></button>
      <IconButton id="seek-down" icon="down" label="Next result" disabled={at < 0 || at === hits.length - 1} onClick={() => step(1)} />
    </div>
  );
}
