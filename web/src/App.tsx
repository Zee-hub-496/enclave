import { useLayoutEffect } from 'react';
import { Confirm } from './dialogs/Confirm';
import { Info } from './dialogs/Info';
import { Preview, Viewer } from './dialogs/Media';
import { Menu } from './dialogs/Menu';
import { AddContact, GroupEditor } from './dialogs/People';
import { usePicks } from './dialogs/Picks';
import { DeleteAccount, Settings } from './dialogs/Settings';
import { Auth } from './screens/Auth';
import { ChatView } from './screens/ChatView';
import { Sidebar } from './screens/Sidebar';
import { useApp } from './state/store';

export function App() {
  const phase = useApp((s) => s.phase);
  useLayoutEffect(() => { document.getElementById('boot')!.hidden = phase !== 'boot'; }, [phase]);
  return <>{phase === 'auth' && <Auth />}{phase === 'app' && <Main />}<Confirm /></>;
}

function Main() {
  const chat = useApp((s) => (s.current ? s.chats.get(s.current) : undefined));
  const [picks, inputs] = usePicks();
  return (
    <>
      <div id="app" className={`app${chat ? ' in-chat' : ''}`}>
        <Sidebar />
        {chat && <section className="chat"><ChatView key={chat.id} chat={chat} /></section>}
      </div>
      {/* Tarteeb ahem hai: baad wala upar hota hai, aur phone ka back button aakhri ko pehle band karta hai. */}
      <Menu picks={picks} />
      <Info />
      <Viewer />
      <Preview />
      <GroupEditor />
      <Settings />
      <AddContact />
      <DeleteAccount />
      {inputs}
    </>
  );
}
