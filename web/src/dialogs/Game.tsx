// Nayi game chunna, aur Ludo ki mez.
import { useEffect, useState } from 'react';
import { GAME_NAMES, type GameType } from '../lib/games';
import { startGame } from '../state/games';
import { peer, personName } from '../state/select';
import { set, useApp, useMe } from '../state/store';
import type { Chat } from '../types';
import { Button, Face, Icon, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import { LudoGround, Piece } from '../ui/Game';
import { closeLudo, LudoTable } from '../ui/Ludo';

// ---------- nayi game ----------
const shut = () => set({ gameMaker: null });
export function GameMaker() {
  const chat = useApp((s) => s.chats.get(s.gameMaker ?? ''));
  return <Dialog id="game-maker" className="bottom" labelledby="game-maker-title" open={!!chat} onClose={shut}>{chat && <Maker chat={chat} />}</Dialog>;
}
function Maker({ chat }: { chat: Chat }) {
  const me = useMe();
  const people = useApp((s) => s.people);
  const other = useApp((s) => peer(s, chat)?.username);
  const [type, setType] = useState<GameType>('ttt');
  const [tokens, setTokens] = useState(2);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const group = chat.kind === 'group';
  const most = type === 'ttt' ? 1 : 3;
  const others = group ? chosen.slice(0, most) : other ? [other] : [];
  const choices = group ? [...chat.members.keys()].filter((u) => u !== me.username && people.has(u) && !people.get(u)!.keyChanged) : [];
  const toggle = (u: string) => setChosen(others.includes(u) ? others.filter((x) => x !== u) : [...(others.length < most ? others : others.slice(1)), u]);
  const sample = [me.username, ...(others.length ? others : ['sara'])];
  return (
    <form className="game-maker" noValidate onSubmit={(e) => { e.preventDefault(); if (!others.length) return; startGame(chat.id, type, [...others], tokens); shut(); }}>
      <header className="dialog-head"><h2 id="game-maker-title">Play a game</h2><IconButton icon="close" label="Close" data-close onClick={shut} /></header>
      <div className="game-types" role="group" aria-label="Game">
        <Button data-game="ttt" aria-pressed={type === 'ttt'} onClick={() => setType('ttt')}>
          <span className="ttt-sample" aria-hidden="true">{[0, 1, 0, null, 0, 1, 1, null, null].map((c, i) => <i key={i}>{c !== null && <Piece who={sample[c]!} corner={c ? 3 : 0} />}</i>)}</span><strong>Tic-tac-toe</strong><small>2 players</small></Button>
        <Button data-game="ludo" aria-pressed={type === 'ludo'} onClick={() => setType('ludo')}>
          <span className="ludo-sample" aria-hidden="true"><LudoGround /></span><strong>Ludo</strong><small>2 to 4 players</small></Button>
      </div>
      {group && <fieldset><legend>{type === 'ttt' ? 'Choose who to play with' : `Choose up to three players${others.length ? `, ${others.length} chosen` : ''}`}</legend>
        <div className="people picks">{choices.map((u) => (
          <label key={u} className="pick"><Face username={u} /><span className="cut" dir="auto">{personName({ me, people }, u)}</span>
            <input type="checkbox" name="player" value={u} checked={others.includes(u)} onChange={() => toggle(u)} />{others.includes(u) && <span className="pick-mark" aria-hidden="true"><Icon name="one" /></span>}</label>
        ))}</div></fieldset>}
      {type === 'ludo' && <fieldset className="segments two game-length"><legend>Length</legend>
        {([[2, 'Quick, 2 tokens'], [4, 'Classic, 4 tokens']] as const).map(([n, label]) => <label key={n}><input type="radio" name="tokens" value={n} checked={tokens === n} onChange={() => setTokens(n)} /><span>{label}</span></label>)}
      </fieldset>}
      <button className="primary" disabled={!others.length}>Start {GAME_NAMES[type]}</button>
    </form>
  );
}

// ---------- ludo poori screen par ----------
export function LudoRoom() {
  const item = useApp((s) => (s.game ? s.chats.get(s.game.chat)?.items.get(s.game.cid) : undefined));
  const live = item?.content?.game?.type === 'ludo' ? item : undefined;
  const asked = useApp((s) => !!s.game);
  useEffect(() => { if (asked && !live) closeLudo(); }, [asked, live]); // message mit gaya
  return <Dialog id="ludo" labelledby="ludo-title" open={!!live} outside={false} onClose={closeLudo}>{live && <LudoTable item={live} />}</Dialog>;
}
