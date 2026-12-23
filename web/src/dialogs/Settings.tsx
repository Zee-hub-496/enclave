import { useState } from 'react';
import * as crypt from '../lib/crypto';
import { native } from '../lib/local';
import { toast } from '../lib/motion';
import { api, codeOf, errorText, failure } from '../lib/net';
import type { Theme } from '../types';
import { choosePhoto } from '../state/actions';
import { keepPush } from '../state/notify';
import { unsent } from '../state/outbox';
import { ask, get, set, useApp, useMe } from '../state/store';
import { resync, saveProfile, signOut } from '../state/sync';
import { setTheme } from '../state/theme';
import { Avatar, Button, Icon, Line } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import { useForm } from '../ui/form';
import { Install } from '../ui/Install';

const close = () => set({ settings: false });

export function Settings() {
  const open = useApp((s) => s.settings);
  return (
    <Dialog id="settings" className="page left" labelledby="settings-title" open={open} onClose={close}>
      {open && <>
        <header className="page-head"><Button className="icon" aria-label="Close" data-close onClick={close}><Icon name="back" /></Button><h2 id="settings-title">Settings</h2></header>
        <Profile />
        <Appearance />
        <Privacy />
        <Rest />
      </>}
    </Dialog>
  );
}

function Profile() {
  const me = useMe();
  const [photo, setPhoto] = useState(me.photo);
  const [changed, setChanged] = useState(false);
  const { busy, error, onSubmit } = useForm(async ({ name = '', about = '' }) => {
    if (!name.trim()) throw failure('bad_name');
    await saveProfile(name.trim(), photo, about.trim());
    close();
    await resync();
  });
  return (
    <form id="profile-form" className={`profile${changed ? ' changed' : ''}`} noValidate onSubmit={onSubmit} onInput={() => setChanged(true)}>
      <Button id="my-photo" className="photo-pick" aria-label="Change your photo" onClick={() => choosePhoto((p) => { setPhoto(p); setChanged(true); })}>
        <Avatar photo={photo} seed={me.username} className="big" /><span className="pen"><Icon name="camera" /></span></Button>
      <p id="my-username" className="hint">@{me.username}</p>
      <label>Name <input name="name" maxLength={40} autoComplete="off" defaultValue={me.name} /></label>
      <label>Status <input name="about" maxLength={120} dir="auto" placeholder="For example: At work" autoComplete="off" defaultValue={me.about} /></label>
      {error}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

const THEMES: [Theme, string][] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
function Appearance() {
  const theme = useApp((s) => s.theme);
  return (
    <div className="lines">
      <fieldset id="appearance" className="segments"><legend>Appearance</legend>
        {THEMES.map(([value, label]) => (
          <label key={value}><input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} /><span>{label}</span></label>
        ))}
      </fieldset>
    </div>
  );
}

/** Dono taraf barabar: jo chhupata hai woh doosron ka bhi nahi dekhta. */
function Privacy() {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const save = async (change: { hidePresence?: boolean; noReceipts?: boolean }) => {
    setBusy(true);
    try {
      await api('privacy', { hidePresence: me.hidePresence, noReceipts: me.noReceipts, ...change });
      await resync();
    } catch (e) { toast(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div id="privacy" className="lines">
      <h3>Privacy</h3>
      <Button id="hide-presence" className="line" role="switch" aria-checked={me.hidePresence} disabled={busy} onClick={() => void save({ hidePresence: !me.hidePresence })}>
        <Icon name="eye" /><span>Hide online and last seen</span><i className="switch" /></Button>
      <Button id="no-receipts" className="line" role="switch" aria-checked={me.noReceipts} disabled={busy} onClick={() => void save({ noReceipts: !me.noReceipts })}>
        <Icon name="two" /><span>Turn off read receipts</span><i className="switch" /></Button>
      <p className="hint privacy-note">If you hide these, you cannot see them for other people either.</p>
    </div>
  );
}

function Rest() {
  const me = useMe();
  const server = useApp((s) => s.server);
  const starred = useApp((s) => Object.keys(s.stars).length);
  const [canAsk, setCanAsk] = useState(!native && !!window.Notification && Notification.permission === 'default');
  const notify = async () => {
    await Notification.requestPermission();
    setCanAsk(false);
    void keepPush();
  };
  const logout = async () => {
    if (unsent() && !await ask('Some messages have not been sent yet. Log out anyway?', 'Log out')) return;
    try {
      await api('logout', {});
    } catch (e) {
      if (codeOf(e) === 'offline') return toast(errorText(e));
    }
    signOut();
  };
  return (
    <>
      <div className="lines">
        {canAsk && <Line id="web-notify" icon="bell" onClick={() => void notify()}>Turn on notifications</Line>}
        <Line id="starred" icon="star" note={starred || ''} onClick={() => set({ settings: false, info: { view: 'starred' } })}>Starred messages</Line>
        {server.blocked.length > 0 && <Line id="blocked" icon="block" note={server.blocked.length} onClick={() => set({ settings: false, info: { view: 'blocked' } })}>Blocked people</Line>}
        {me.isAdmin && <Line id="admin" icon="shield" note={server.reports ? `${server.reports} new ${server.reports === 1 ? 'report' : 'reports'}` : ''}
          onClick={() => set({ settings: false, info: { view: 'admin' } })}>Admin</Line>}
        <p className="line"><Icon name="clock" /><span id="ttl">{server.ttlDays ? `Messages are deleted automatically after ${server.ttlDays} days.` : 'Messages are kept until you delete them.'}</span></p>
        <Install className="line-install" />
      </div>
      <div className="lines">
        <Line id="logout" icon="exit" danger onClick={() => void logout()}>Log out</Line>
        {!me.isAdmin && <Line id="delete-open" icon="bin" danger onClick={() => set({ settings: false, deleting: true })}>Delete my account</Line>}
      </div>
    </>
  );
}

export function DeleteAccount() {
  const open = useApp((s) => s.deleting);
  return (
    <Dialog id="delete-dialog" className="bottom" labelledby="delete-title" open={open} onClose={() => set({ deleting: false })}>{open && <DeleteForm />}</Dialog>
  );
}
function DeleteForm() {
  const { busy, error, onSubmit } = useForm(async ({ password = '' }) => {
    const { salt } = await api<{ salt: string }>('salt', { username: get().me!.username });
    await api('delete-account', { authKey: crypt.loginKeys(password, salt).authKey });
    signOut();
  });
  return (
    <form id="delete-form" noValidate onSubmit={onSubmit}>
      <h2 id="delete-title">Delete my account</h2>
      <p className="hint">Your account, your messages and your files are removed from the server for good. This cannot be undone.</p>
      <label>Password <input name="password" type="password" autoComplete="current-password" /></label>
      {error}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Deleting…' : 'Delete account'}</button><Button className="quiet" data-close onClick={() => set({ deleting: false })}>Cancel</Button></div>
    </form>
  );
}
