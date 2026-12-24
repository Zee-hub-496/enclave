// Stories ki dewar. Har shakhs ki apni khirki: chaukhat ke utne tukre jitni stories, aur jo abhi na dekhi ho uska tukra batti ki tarah jala hua.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ageText, isBigEmoji } from '../lib/format';
import { photoUrl } from '../lib/media';
import { personName, tellers } from '../state/select';
import { set, useApp, useMe } from '../state/store';
import { watch } from '../state/stories';
import type { Story } from '../types';
import { Button, Face, Icon } from '../ui/basics';
import { BODY } from '../ui/shape';

/** Paanch-koni chaukhat, tukron mein. now: jo tukra abhi bhar raha hai, seconds mein. */
export function Frame({ parts, lit, now, seconds = 0, onFull }: { parts: number; lit(i: number): boolean; now?: number; seconds?: number; onFull?(): void }) {
  const each = 100 / parts;
  const gap = parts > 1 ? Math.min(2.4, each * 0.3) : 0;
  const piece = (i: number) => ({ strokeDasharray: `${each - gap} 100`, strokeDashoffset: -(i * each + gap / 2) });
  return (
    <svg className="frame" viewBox="-6 -6 202.200 192.900" aria-hidden="true">
      {Array.from({ length: parts }, (_, i) => <path key={i} d={BODY} pathLength="100" className={lit(i) ? 'lit' : undefined} {...piece(i)} />)}
      {now !== undefined && seconds > 0 && <path key={`now${now}`} d={BODY} pathLength="100" className="lit now" {...piece(now)}
        style={{ '--full': `${each - gap} 100`, animationDuration: `${seconds}s` } as CSSProperties} onAnimationEnd={onFull} />}
    </svg>
  );
}

/** Khirki ke andar ka manzar: tasveer, ya rang par likhai. */
function Scene({ story }: { story: Story }) {
  const url = story.preview ? photoUrl(story.preview) : undefined;
  return (
    <span className={`scene k${story.tint}`}>
      {url ? <img src={url} alt="" /> : <span dir="auto" className={isBigEmoji(story.text.trim()) ? 'big' : undefined}>{story.text}</span>}
      {story.kind === 'video' && <Icon name="play" />}
    </span>
  );
}

function Window({ list, name, note, face, onClick }: { list: Story[]; name: string; note: ReactNode; face: string; onClick(): void }) {
  const fresh = list.filter((s) => !s.seen).length;
  const show = list.find((s) => !s.seen) ?? list.at(-1)!;
  return (
    <Button className={`window${fresh ? ' fresh' : ''}`} data-story={face} onClick={onClick}>
      <span className="pane"><Scene story={show} /><Frame parts={list.length} lit={(i) => !list[i]!.seen} /><Face username={face} className="tiny" /></span>
      <strong className="cut" dir="auto">{name}</strong>
      <small className="cut">{note}</small>
    </Button>
  );
}

export function Stories() {
  const me = useMe().username;
  const { stories, people, offline } = useApp(useShallow((s) => ({ stories: s.stories, people: s.people, offline: s.offline })));
  const [now, setNow] = useState(Date.now);
  useEffect(() => { // "5 min ago" ruka na rahe
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => setNow(Date.now()), [stories]);
  const mine = useMemo(() => stories.filter((s) => s.from === me && s.expires > now), [stories, me, now]);
  const others = useMemo(() => tellers(stories, me, now), [stories, me, now]);
  const seenBy = new Set(mine.flatMap((s) => s.views.map((v) => v.username))).size;
  return (
    <section id="stories" className="stories" aria-label="Stories">
      <Button id="story-new" className="window add-story" onClick={() => set({ storyMaker: true })}>
        <span className="pane"><span className="scene"><Icon name="close" /></span></span>
        <strong className="cut">Add a story</strong><small className="cut">Stays for 24 hours</small>
      </Button>
      {mine.length > 0 && <Window list={mine} face={me} name="Your story" note={seenBy ? `Seen by ${seenBy}` : 'Not seen yet'} onClick={() => watch(me)} />}
      {others.map((t) => <Window key={t.who} list={t.list} face={t.who} name={personName({ people, me: null }, t.who)} onClick={() => watch(t.who)}
        note={t.fresh ? `${t.fresh} new, ${ageText(t.list.at(-1)!.ts, now).toLowerCase()}` : ageText(t.list.at(-1)!.ts, now)} />)}
      {!others.length && <p className="empty">{offline ? 'Stories will show up here when you are back online.' : 'No stories from your contacts right now. New ones will light up here.'}</p>}
    </section>
  );
}
