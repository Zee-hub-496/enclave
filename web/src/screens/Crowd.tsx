// Login ke darwaze ke gird rehne wale, aur darwaze par khara chowkidar.
import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { crowdFor } from '../lib/crowd';
import { laugh } from '../lib/life';
import { born, type Look } from '../lib/look';
import { calm, move, onPhone } from '../lib/motion';
import { isWinter } from '../lib/snow';
import { Avatar } from '../ui/basics';

/** Form ka haal: kaam chal raha hai, ya kuch ghalat likha gaya. */
export type Feel = 'busy' | 'wrong' | null;

const MOST = 320; // 4K screen bhi bhar jaye
const HATS = [1, 3, 5, 7, 8, 9]; // Look ki topiyan
const seedOf = (i: number) => `saathi ${i * 5}`;
/** Kisi kisi ke sar par topi, bikhri hui, qataar mein nahi; sardiyon mein oon ki topi, aur zyada logon ke paas. */
const LOOKS: (Look | undefined)[] = Array.from({ length: MOST }, (_, i) => {
  const winter = isWinter(Date.now());
  return (i * 37 + (i >> 3) * 11) % 53 < (winter ? 11 : 6) ? { ...born(seedOf(i)), hat: winter ? 2 : HATS[(i >> 2) % HATS.length]! } : undefined;
});
const Resident = memo(function Resident({ i, asleep, wait }: { i: number; asleep: boolean; wait: number }) {
  return <i data-i={i} style={{ '--wait': `${wait}ms` } as CSSProperties}><Avatar seed={seedOf(i)} look={LOOKS[i]} asleep={asleep} /></i>;
});
const measure = () => crowdFor(innerWidth, innerHeight, onPhone());
const hop = (el: Element | null | undefined, high: number, delay = 0) => move(el?.querySelector<HTMLElement>('.avatar'), [{ transform: 'none' }, { transform: `translateY(-${high}%) rotate(${high / 4}deg)`, offset: 0.35 }, { transform: 'scale(1.06, .92)', offset: 0.75 }, { transform: 'none' }], { duration: 480, delay, easing: 'ease-out' });

export const Crowd = memo(function Crowd({ feel }: { feel: Feel }) {
  const [{ count, across }, setSize] = useState(measure);
  const [asleep, setAsleep] = useState<ReadonlySet<number>>(() => new Set(Array.from({ length: MOST }, (_, i) => i).filter((i) => (i * 7 + (i >> 2)) % 6 === 0)));
  const last = useRef(-1);
  useEffect(() => {
    const onSize = () => setSize((was) => { const now = measure(); return now.count === was.count && now.across === was.across ? was : now; });
    addEventListener('resize', onSize);
    return () => removeEventListener('resize', onSize);
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      if (calm()) return;
      setAsleep((was) => {
        const now = new Set(was);
        const n = Math.floor(Math.random() * count);
        if (!now.delete(n) && [...now].filter((i) => i < count).length < count / 4) now.add(n);
        return now;
      });
    }, 1600);
    return () => clearInterval(t);
  }, [count]);

  const wake = (i: number) => setAsleep((was) => { if (!was.has(i)) return was; const now = new Set(was); now.delete(i); return now; });
  const who = (e: PointerEvent) => (e.target as Element).closest<HTMLElement>('[data-i]');
  /** Mouse guzre to uchhalta hai, soya ho to jaag jata hai. */
  const over = (e: PointerEvent) => {
    const el = who(e);
    const i = el ? Number(el.dataset.i) : -1;
    if (i === last.current) return;
    last.current = i;
    if (!el || e.pointerType !== 'mouse') return;
    wake(i);
    hop(el, 14);
  };
  /** Dabao to woh hansta hai, aur aas paas walon mein lehar daur jati hai. */
  const poke = (e: PointerEvent<HTMLElement>) => {
    const el = who(e);
    if (!el) return;
    const i = Number(el.dataset.i);
    wake(i);
    laugh(seedOf(i));
    const mid = (x: Element) => { const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as const; };
    const [x, y] = mid(el);
    const near = [...e.currentTarget.children].map((c) => { const [cx, cy] = mid(c); return [c, Math.hypot(cx - x, cy - y)] as const; }); // pehle naapo, phir hilao
    for (const [c, far] of near) if (c !== el && far < 460) hop(c, 22 - far / 30, far * 0.7);
  };
  return (
    <div id="hero" className={`hero${feel ? ` ${feel}` : ''}`} aria-hidden="true" onPointerOver={over} onPointerDown={poke} onMouseDown={(e) => e.preventDefault() /* likhne ka khana na chhoote */}>
      {Array.from({ length: count }, (_, i) => {
        const [col, row] = [i % across, Math.floor(i / across)];
        return <Resident key={i} i={i} asleep={asleep.has(i)} wait={Math.round(Math.hypot(col - (across - 1) / 2, row - (count / across - 1) / 2) * 55)} />;
      })}
    </div>
  );
});

/** Username likhte jao, chowkidar wohi kirdaar banta jata hai. Password par aankhein band, ghalti par udaas. */
export function Keeper({ username, feel }: { username: string; feel: Feel }) {
  return <div id="keeper" className={`keeper${feel ? ` ${feel}` : ''}`} aria-hidden="true"><Avatar seed={username || 'enclave'} sad={feel === 'wrong'} /></div>;
}
