import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { hasMouse, onPhone } from '../lib/motion';
import { block, cancelReminder, clearChat, deleteChat, markUnread, REMIND, remindMe, replyPrivately, toggleHush, copyText, exportChat, leaveGroup, toggleArchive, hideMessages, pinMessage, replyTo, saveFile, startEdit, startPicking, toggleFront, toggleMute, toggleStar } from '../state/actions';
import { react, removeMessage } from '../state/outbox';
import { openChat } from '../state/open';
import { blockedBy, named, peer } from '../state/select';
import { get, set, useApp, useMe, type Spot } from '../state/store';
import { Button, Icon, type IconName } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import type { Picks } from './Picks';

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const close = () => set({ sheet: null });

/** Computer par menu wahin khulta hai jahan click hua; phone par neeche se aata hai. */
export function Menu({ picks }: { picks: Picks }) {
  const sheet = useApp((s) => s.sheet);
  const pop = !!sheet?.at && !onPhone() && hasMouse();
  const hushOn = useApp((s) => !!s.hush[s.current ?? '']);
  const groupOpen = useApp((s) => s.chats.get(s.current ?? '')?.kind === 'group');
  useLayoutEffect(() => {
    if (!sheet) return;
    const el = document.getElementById('sheet')!;
    el.classList.toggle('pop', pop);
    el.style.left = el.style.top = '';
    if (pop && sheet.at) place(el, sheet.at);
  }, [sheet, pop]);
  return (
    <Dialog id="sheet" className="sheet bottom" label={sheet?.menu === 'chat' ? 'Chat options' : 'Message options'} open={!!sheet} onClose={close}>
      {sheet?.menu === 'message' && <MessageMenu chatId={sheet.chat} cid={sheet.cid} />}
      {sheet?.menu === 'chat' && <ChatMenu id={sheet.chat} inside={!!sheet.inside} />}
      {sheet?.menu === 'attach' && (
        <div className="actions">
          <Act icon="photo" onClick={() => picks.media()}>Photo or video</Act>
          {matchMedia('(pointer: coarse)').matches && <Act icon="camera" onClick={() => picks.camera()}>Camera</Act>}
          <Act icon="file" onClick={() => picks.file()}>File</Act>
          <Act icon="mute" onClick={() => { const id = get().current; if (id) toggleHush(id); }}>{hushOn ? 'Send with sound again' : 'Send without sound'}</Act>
          {groupOpen && <Act icon="poll" onClick={() => set({ poll: get().current })}>Poll</Act>}
          <Act icon="clock" onClick={() => set({ schedule: get().current })}>Schedule a message</Act>
        </div>
      )}
      {!pop && <div className="actions"><Act icon="close" onClick={() => {}}>Close</Act></div>}
    </Dialog>
  );
}
function place(el: HTMLElement, at: Spot) {
  const { offsetWidth: w, offsetHeight: h } = el;
  const [right, under] = [at.x + w + 8 > innerWidth, at.y + h + 8 > innerHeight];
  el.style.left = `${Math.max(8, right ? at.x - w : at.x)}px`;
  el.style.top = `${Math.max(8, under ? Math.min(at.y - 8, innerHeight - 8) - h : at.y)}px`;
  el.style.transformOrigin = `${right ? '100%' : '0'} ${under ? '100%' : '0'}`;
}
const Act = ({ icon, danger, onClick, children }: { icon: IconName; danger?: boolean; onClick(): void; children: string }) => (
  <Button className={danger ? 'danger' : ''} onClick={() => {
    flushSync(close); // pehle band, taake focus agle kaam ko mile
    onClick();
  }}><Icon name={icon} />{children}</Button>
);

/** Chat ke kaam. Chat ke andar ⋮ se khule to us chat ke apne kaam bhi (talash, chunna, baad mein bhejna). */
function ChatMenu({ id, inside }: { id: string; inside: boolean }) {
  const me = useMe();
  const chat = useApp((s) => s.chats.get(id));
  const first = useApp((s) => !!s.front[id]);
  const quiet = useApp((s) => !!s.muted[id]);
  const stored = useApp((s) => !!s.archived[id]);
  const markedOn = useApp((s) => !!s.marked[id]);
  const person = useApp((s) => (chat ? peer(s, chat) : undefined));
  const locked = useApp((s) => !chat || !!blockedBy(s, chat));
  if (!chat) return null;
  const info = () => set({ info: { view: 'chat', chat: id } });
  const owner = chat.owner === me.username;
  return (
    <div className="actions">
      {!inside && <Act icon="forward" onClick={() => void openChat(id)}>Open</Act>}
      {inside && <Act icon="eye" onClick={info}>{chat.kind === 'group' ? 'Group info' : 'Contact info'}</Act>}
      {inside && <Act icon="search" onClick={() => document.getElementById('seek-open')?.click()}>Search</Act>}
      {inside && <Act icon="one" onClick={() => set({ picked: { chat: id, cids: new Set() } })}>Select messages</Act>}
      {inside && !locked && <Act icon="clock" onClick={() => set({ schedule: id })}>Schedule a message</Act>}
      {inside && <Act icon="clock" onClick={info}>Disappearing messages</Act>}
      <Act icon="pin" onClick={() => toggleFront(id)}>{first ? 'Remove from front' : 'Keep at the front'}</Act>
      <Act icon="folder" onClick={() => set(Object.keys(get().folders).length ? { filing: id } : { folder: { id: null, chat: id } })}>Add to folder</Act>
      <Act icon="one" onClick={() => markUnread(id)}>{markedOn ? 'Mark as read' : 'Mark as unread'}</Act>
      <Act icon="inbox" onClick={() => toggleArchive(id)}>{stored ? 'Unarchive chat' : 'Archive chat'}</Act>
      <Act icon="mute" onClick={() => toggleMute(id)}>{quiet ? 'Turn notifications on' : 'Mute notifications'}</Act>
      {!inside && <Act icon="eye" onClick={info}>{chat.kind === 'group' ? 'Group info' : 'Contact info'}</Act>}
      <Act icon="save" onClick={() => void exportChat(id)}>Export chat</Act>
      <Act icon="bin" danger onClick={() => void clearChat(id)}>Clear chat</Act>
      {chat.kind === 'direct' && <Act icon="bin" danger onClick={() => void deleteChat(id)}>Delete chat</Act>}
      {chat.kind === 'group' && <Act icon={owner ? 'bin' : 'exit'} danger onClick={() => void leaveGroup(chat, owner)}>{owner ? 'Delete group' : 'Leave group'}</Act>}
      {inside && person && <Act icon="block" danger onClick={() => void block(person)}>Block</Act>}
    </div>
  );
}

function MessageMenu({ chatId, cid }: { chatId: string; cid: string }) {
  const me = useMe();
  const item = useApp((s) => s.chats.get(chatId)?.items.get(cid));
  const starred = useApp((s) => !!s.stars[cid]);
  const reminded = useApp((s) => !!s.reminders[cid]);
  const [later, setLater] = useState(false);
  const inGroup = useApp((s) => s.chats.get(chatId)?.kind === 'group');
  const friend = useApp((s) => !!item && !!s.people.get(item.from)?.friend);
  const isPinned = useApp((s) => !!item?.id && !!s.chats.get(chatId)?.pinned.some((p) => p.id === item.id));
  const locked = useApp((s) => { const c = s.chats.get(chatId); return !c || !!blockedBy(s, c); });
  if (!item) return null;
  const c = item.content;
  const mine = item.from === me.username;
  const gone = !!c?.deleted;
  const usable = c && !gone && item.id && !locked;
  const own = item.reactions.find((r) => r.from === me.username)?.emoji;
  return (
    <>
      {usable && <div className="quick">{QUICK.map((e) => <Button key={e} className={own === e ? 'own' : ''} onClick={() => { close(); void react(item, e); }}>{e}</Button>)}</div>}
      <div className="actions">
        {usable && <Act icon="reply" onClick={() => replyTo(item)}>Reply</Act>}
        {usable && inGroup && !mine && friend && <Act icon="reply" onClick={() => void replyPrivately(item)}>Reply privately</Act>}
        {c?.text && <Act icon="copy" onClick={() => void copyText(named(get(), get().chats.get(chatId), c.text))}>Copy text</Act>}
        {c?.file?.id && !c.once && <Act icon="save" onClick={() => void saveFile(c.file!)}>Save</Act>}
        {(starred || (c && !gone && item.id && !c.once)) && <Act icon="star" onClick={() => toggleStar(item)}>{starred ? 'Unstar message' : 'Star message'}</Act>}
        {usable && <Act icon="pin" onClick={() => void pinMessage(item, !isPinned)}>{isPinned ? 'Unpin message' : 'Pin message'}</Act>}
        {mine && !gone && item.id && <Act icon="eye" onClick={() => set({ info: { view: 'message', chat: chatId, cid } })}>Message info</Act>}
        {item.edited && item.id && <Act icon="edit" onClick={() => set({ info: { view: 'edits', chat: chatId, cid } })}>Edit history</Act>}
        {item.id && !gone && (reminded ? <Act icon="bell" onClick={() => cancelReminder(cid)}>Cancel reminder</Act>
          : <Button className="" onClick={() => setLater(!later)} aria-expanded={later}><Icon name="bell" />Remind me</Button>)}
        {later && !reminded && (
          <div className="remind-choices">
            {REMIND.map(([ms, label]) => <Act key={ms} icon="clock" onClick={() => remindMe(item, ms)}>{label}</Act>)}
            <Act icon="clock" onClick={() => remindMe(item, 'tomorrow')}>Tomorrow at 9:00</Act>
          </div>
        )}
        {usable && !c.once && <Act icon="forward" onClick={() => set({ info: { view: 'forward', item } })}>Forward</Act>}
        {usable && mine && c.kind === 'text' && <Act icon="edit" onClick={() => startEdit(item)}>Edit</Act>}
        {item.id && <Act icon="one" onClick={() => startPicking(item)}>Select</Act>}
        {item.id && <Act icon="bin" danger onClick={() => void hideMessages(chatId, [item])}>Delete for me</Act>}
        {mine && !gone && (item.id || item.failed) && <Act icon="bin" danger onClick={() => void removeMessage(item)}>Delete for everyone</Act>}
      </div>
    </>
  );
}
