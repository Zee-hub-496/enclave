import { memo, startTransition, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { recentEmoji } from '../lib/local';
import { hasMouse } from '../lib/motion';
import { findEmoji, parseEmoji, type EmojiGroup } from '../lib/emoji-find';
import { Button, Icon } from './basics';

let all: EmojiGroup[] | null = null; // ek dafa utri to agli dafa foran

/** Tamam emoji, talash ke sath. Likhne ke khane aur reactions, dono mein yehi. */
export function EmojiPicker({ onPick }: { onPick(e: string): void }) {
  const [groups, setGroups] = useState(all);
  const [failed, setFailed] = useState(false);
  const [word, setWord] = useState('');
  const [recent] = useState(recentEmoji.get); // khula ho to jagah na badle
  const box = useRef<HTMLDivElement>(null);
  const load = () => {
    setFailed(false);
    import('../lib/emoji').then(({ EMOJI }) => {
      all = parseEmoji(EMOJI);
      startTransition(() => setGroups(all));
    }, () => setFailed(true));
  };
  useEffect(() => { if (!all) load(); }, []);
  const late = useDeferredValue(word.trim());
  const found = useMemo(() => (late && groups ? findEmoji(groups, late) : null), [late, groups]);
  useEffect(() => { box.current!.scrollTop = 0; }, [late]);
  // Jo khane nazar nahi aate woh bante nahi, magar un ki oonchai pakki maloom honi chahiye: warna khane par jump ghalat jagah rukta hai.
  const [columns, setColumns] = useState(8);
  useLayoutEffect(() => {
    const b = box.current!;
    const count = () => setColumns(Math.max(1, Math.floor(b.clientWidth / CELL)));
    count();
    const watch = new ResizeObserver(count);
    watch.observe(b);
    return () => watch.disconnect();
  }, []);
  const pick = (e: string) => { recentEmoji.add(e); onPick(e); };
  const shown: EmojiGroup[] = found ? [{ title: 'Results', sign: '', list: found }]
    : [...(recent.length ? [{ title: 'Recent', sign: '🕘', list: recent.map((e) => ({ e, words: '' })) }] : []), ...(groups ?? [])];
  const go = (i: number) => {
    const b = box.current!;
    b.scrollTop += b.children[i]!.getBoundingClientRect().top - b.getBoundingClientRect().top;
  };
  return (
    <div className="picker">
      <div className="picker-find"><Icon name="search" />
        <input type="search" className="picker-word" placeholder="Search emoji" aria-label="Search emoji" autoComplete="off" autoFocus={hasMouse()} value={word} onChange={(e) => setWord(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const first = word.trim() && groups && findEmoji(groups, word)[0];
            if (first) pick(first.e);
          }} /></div>
      {!found && <div className="picker-jump" role="group" aria-label="Emoji groups">{shown.map((g, i) => <Button key={g.title} title={g.title} aria-label={g.title} onClick={() => go(i)}>{g.sign}</Button>)}</div>}
      <div ref={box} className="picker-all" onClick={(e) => { const e2 = (e.target as Element).closest<HTMLElement>('[data-e]')?.dataset.e; if (e2) pick(e2); }}>
        {shown.map((g) => <Group key={g.title} group={g} columns={columns} />)}
        {failed && <p className="hint">Emoji could not be loaded. <Button className="link" onClick={load}>Try again</Button></p>}
        {found && !found.length && <p className="hint" role="status">No emoji found. Try another word, for example "happy".</p>}
      </div>
    </div>
  );
}
const [CELL, ROW, HEAD] = [44, 46, 34]; // style.css ke .picker-group wale paimane
const Group = memo(({ group: { title, list }, columns }: { group: EmojiGroup; columns: number }) => (
  <section className="picker-group" aria-label={title} style={{ containIntrinsicHeight: HEAD + Math.ceil(list.length / columns) * ROW }}>
    <h3>{title}</h3>
    <div style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>{list.map(({ e, words }) => <button key={e} type="button" data-e={e} title={words || undefined}>{e}</button>)}</div>
  </section>
), (a, b) => a.group.list === b.group.list && a.columns === b.columns);
