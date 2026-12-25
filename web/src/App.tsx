import { useLayoutEffect, useRef } from 'react';
import { Camera } from './dialogs/Camera';
import { CharacterMaker } from './dialogs/Character';
import { Confirm } from './dialogs/Confirm';
import { FolderEditor, FolderPicker } from './dialogs/Folders';
import { GameMaker, LudoRoom } from './dialogs/Game';
import { Go } from './dialogs/Go';
import { Info } from './dialogs/Info';
import { OnceViewer, Preview } from './dialogs/Media';
import { Viewer } from './dialogs/Viewer';
import { Menu } from './dialogs/Menu';
import { AddContact, GroupEditor } from './dialogs/People';
import { usePicks } from './dialogs/Picks';
import { PollMaker } from './dialogs/Poll';
import { ScheduleMaker } from './dialogs/Schedule';
import { StoryMaker, StoryViewer } from './dialogs/Story';
import { ChangePassword, DeleteAccount, LockScreen, PinDialog, Settings } from './dialogs/Settings';
import { shift, useWide } from './lib/motion';
import { Auth } from './screens/Auth';
import { ChatView } from './screens/ChatView';
import { Sidebar } from './screens/Sidebar';
import { useApp } from './state/store';

export function App() {
  const phase = useApp((s) => s.phase);
  useLayoutEffect(() => {
    document.getElementById('boot')!.hidden = phase !== 'boot';
    if (phase === 'boot') return;
    document.documentElement.dataset.ready = ''; // theme.js ko: app chal pari
    sessionStorage.removeItem('baithak.boot');
  }, [phase]);
  return <>{phase === 'auth' && <Auth />}{phase === 'app' && <Main />}<Confirm /></>;
}

function Main() {
  const chat = useApp((s) => s.chats.get(s.current ?? s.next ?? ''));
  const shown = useApp((s) => !!s.current);
  const current = useApp((s) => s.current);
  const wide = useWide();
  const beside = useApp((s) => !!s.current && s.info?.view === 'chat' && s.info.chat === s.current) && wide;
  const app = useRef<HTMLDivElement>(null);
  const was = useRef({ beside, current });
  useLayoutEffect(() => {
    if (was.current.beside !== beside && was.current.current === current) shift(app.current!, 'beside');
    was.current = { beside, current };
  }, [beside, current]);
  const [picks, inputs] = usePicks();
  return (
    <>
      <div id="app" ref={app} className={`app${chat && shown ? ' in-chat' : ''}${beside ? ' beside' : ''}`}>
        <Sidebar />
        {chat && <section className={`chat${shown ? '' : ' waiting'}`}><ChatView key={chat.id} chat={chat} /></section>}
      </div>
      {/* Tarteeb ahem hai: baad wala upar hota hai, aur phone ka back button aakhri ko pehle band karta hai. */}
      <Go />
      <Menu picks={picks} />
      <Info />
      <Viewer />
      <OnceViewer />
      <Preview />
      <Camera />
      <GroupEditor />
      <PollMaker />
      <GameMaker />
      <LudoRoom />
      <FolderPicker />
      <FolderEditor />
      <ScheduleMaker />
      <StoryViewer />
      <StoryMaker />
      <Settings />
      <CharacterMaker />
      <AddContact />
      <DeleteAccount />
      <ChangePassword />
      <PinDialog />
      <LockScreen />
      {inputs}
    </>
  );
}
