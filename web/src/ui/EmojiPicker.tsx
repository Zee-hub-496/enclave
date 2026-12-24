import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { recentEmoji } from '../lib/local';
import { drawAll, freshPics, PIC, picOf, usePics } from '../lib/emoji-pics';
import { hasMouse } from '../lib/motion';
import { findEmoji, linesOf, parseEmoji, ROW, type EmojiGroup, type Line } from '../lib/emoji-find';
import { Button, Icon } from './basics';

let all: EmojiGroup[] | null = null; // ek dafa utri to agli dafa foran
let coming: Promise<EmojiGroup[]> | null = null;
/** Ungli ya mouse button par aate hi utarna shuru, taake khulne tak tayar ho. */
export const warmEmoji = () => coming ??= import('../lib/emoji').then(({ EMOJI }) => (all = parseEmoji(EMOJI)), (e) => { coming = null; throw e; });

const CELL = 40;
const AHEAD = 10; // itni qataarein nazar se bahar bhi tayar rehti hain
/** Tamam emoji, talash ke sath. Likhne ke khane aur reactions, dono mein yehi. Sirf nazar aane wali qataarein banti hain: 1800 button aik sath banana phone ko rok deta tha. */
export function EmojiPicker({ onPick }: { onPick(e: string): void }) {
  useState(freshPics);
  const [groups, setGroups] = useState(all);
  const [failed, setFailed] = useState(false);
  const [word, setWord] = useState('');
  const [recent] = useState(recentEmoji.get); // khula ho to jagah na badle
  const box = useRef<HTMLDivElement>(null);
  const load = () => {
    setFailed(false);
    warmEmoji().then(setGroups, () => setFailed(true));
  };
  useEffect(() => { if (!all) load(); }, []);
  useEffect(() => groups ? drawAll(groups.flatMap((g) => g.list.map(({ e }) => e))) : undefined, [groups]);
  const late = useDeferredValue(word.trim());
  const found = useMemo(() => (late && groups ? findEmoji(groups, late) : null), [late, groups]);
  const shown = useMemo<EmojiGroup[]>(() => (found ? [{ title: 'Results', sign: '', list: found }]
    : [...(recent.length ? [{ title: 'Recent', sign: '🕘', list: recent.map((e) => ({ e, words: '' })) }] : []), ...(groups ?? [])]), [found, recent, groups]);

  const [size, setSize] = useState({ columns: 8, height: 240 });
  useLayoutEffect(() => {
    const b = box.current!;
    const measure = () => {
      const next = { columns: Math.max(1, Math.floor(b.clientWidth / CELL)), height: b.clientHeight };
      setSize((was) => (was.columns === next.columns && was.height === next.height ? was : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(b);
    return () => watch.disconnect();
  }, []);
  const { lines, tall } = useMemo(() => linesOf(shown, size.columns), [shown, size.columns]);
  const [top, setTop] = useState(0); // poori qataaron mein: har pixel par dobara nahi banta
  // Nazar aane wali qataarein fauran; aage peeche ki har frame mein aik, taake scroll se pehle tayar hon aur koi frame bhaari na ho.
  const [ahead, setAhead] = useState(1);
  useEffect(() => {
    if (ahead >= AHEAD || !lines.length) return;
    const next = requestAnimationFrame(() => setAhead(ahead + 1));
    return () => cancelAnimationFrame(next);
  }, [ahead, lines]);
  const scrolled = () => setTop(Math.floor(box.current!.scrollTop / ROW) * ROW);
  useLayoutEffect(() => { box.current!.scrollTop = 0; setTop(0); setAhead(1); }, [late]);
  const signs = useMemo(() => shown.map((g) => g.sign).filter(Boolean), [shown]);
  const signed = usePics(signs);
  const heads = lines.filter((l) => l.title);
  const here = heads.findLast((l) => l.y <= top + ROW)?.title;

  const pick = (e: string) => { recentEmoji.add(e); onPick(e); };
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
      {!found && <div className="picker-jump" role="group" aria-label="Emoji groups">{shown.map((g, i) => (
        <Button key={g.title} title={g.title} aria-label={g.title} aria-current={g.title === here || undefined} onClick={() => { setAhead(1); box.current!.scrollTop = heads[i]!.y; scrolled(); }}><Emoji e={g.sign} as={signed} /></Button>))}</div>}
      <div ref={box} className="picker-all" onScroll={scrolled} onClick={(e) => { const e2 = (e.target as Element).closest<HTMLElement>('[data-e]')?.dataset.e; if (e2) pick(e2); }}>
        <div className="picker-lines" style={{ height: tall }}>
          {lines.filter((l) => l.y > top - ROW * (ahead + 1) && l.y < top + size.height + ROW * (ahead + 1)).map((l) => <Row key={l.key} line={l} columns={size.columns} />)}
        </div>
        {failed && <p className="hint">Emoji could not be loaded. <Button className="link" onClick={load}>Try again</Button></p>}
        {found && !found.length && <p className="hint" role="status">No emoji found. Try another word, for example "happy".</p>}
      </div>
    </div>
  );
}
const Emoji = ({ e, as }: { e: string; as: ReturnType<typeof usePics> }) => (as === 'pic' ? <img src={picOf(e)} width={PIC} height={PIC} alt="" draggable={false} /> : as === 'text' ? e : <i />);
const Row = memo(({ line, columns }: { line: Line; columns: number }) => (line.title ? <h3 style={{ top: line.y }}>{line.title}</h3> : <Cells line={line} columns={columns} />));
function Cells({ line: { list, y }, columns }: { line: Line; columns: number }) {
  const names = useMemo(() => list.map(({ e }) => e), [list]);
  const as = usePics(names);
  return (
    <div className="picker-row" style={{ top: y, gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {list.map(({ e, words }) => <button key={e} type="button" data-e={e} aria-label={e} title={words || undefined}><Emoji e={e} as={as} /></button>)}
    </div>
  );
}
