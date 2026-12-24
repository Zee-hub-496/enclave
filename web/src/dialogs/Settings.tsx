import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as crypt from '../lib/crypto';
import { appLock, lessData } from '../lib/local';
import { toast } from '../lib/motion';
import { api, codeOf, errorText, failure } from '../lib/net';
import type { Theme } from '../types';
import { checkPin, choosePhoto, removePin, setCompact, setPin } from '../state/actions';
import { health } from '../state/notify';
import { unsent } from '../state/outbox';
import { ask, get, set, useApp, useMe } from '../state/store';
import { resync, saveProfile, signOut } from '../state/sync';
import { setTheme } from '../state/theme';
import { Avatar, Button, Icon, Line } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import { useForm } from '../ui/form';
import { Install } from '../ui/Install';
import { needsHelp } from './Notifications';

const close = () => set({ settings: false });

export function Settings() {
  const open = useApp((s) => s.settings);
  return (
    <Dialog id="settings" className="page left" labelledby="settings-title" open={open} onClose={close}>
      {open && <>
        <header className="page-head"><Button className="icon" aria-label="Close" data-close onClick={close}><Icon name="back" /></Button><h2 id="settings-title">Settings</h2></header>
        <Profile />
        <Appearance />
        <DataUse />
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
  const compact = useApp((s) => s.compact);
  return (
    <div className="lines">
      <fieldset id="appearance" className="segments"><legend>Appearance</legend>
        {THEMES.map(([value, label]) => (
          <label key={value}><input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} /><span>{label}</span></label>
        ))}
      </fieldset>
      <fieldset id="list-size" className="segments two"><legend>Chat list</legend>
        {([[false, 'Large'], [true, 'Compact']] as const).map(([value, label]) => (
          <label key={label}><input type="radio" name="list-size" value={label} checked={compact === value} onChange={() => setCompact(value)} /><span>{label}</span></label>
        ))}
      </fieldset>
    </div>
  );
}

/** Dheeme ya mehnge internet ke liye. Sirf is device par. */
function DataUse() {
  const on = useApp((s) => s.lessData);
  return (
    <div id="data-use" className="lines">
      <Button id="less-data" className="line" role="switch" aria-checked={on} onClick={() => { lessData.set(!on); set({ lessData: !on }); }}>
        <Icon name="save" /><span>Use less data</span><i className="switch" /></Button>
      <p className="hint privacy-note">Photos in chats load only when you tap them, and chats are not loaded ahead of time. For this device only.</p>
    </div>
  );
}

/** Dono taraf barabar: jo chhupata hai woh doosron ka bhi nahi dekhta. */
function Privacy() {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const save = async (change: { hidePresence?: boolean; noReceipts?: boolean; hideTyping?: boolean }) => {
    setBusy(true);
    try {
      await api('privacy', { hidePresence: me.hidePresence, noReceipts: me.noReceipts, hideTyping: me.hideTyping, ...change });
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
      <Button id="hide-typing" className="line" role="switch" aria-checked={me.hideTyping} disabled={busy} onClick={() => void save({ hideTyping: !me.hideTyping })}>
        <Icon name="edit" /><span>Hide "typing…"</span><i className="switch" /></Button>
      <p className="hint privacy-note">If you hide online and last seen or read receipts, you cannot see them for other people either.</p>
    </div>
  );
}

function Rest() {
  const me = useMe();
  const [locking] = useState(() => appLock.get() !== null);
  const server = useApp((s) => s.server);
  const starred = useApp((s) => Object.keys(s.stars).length);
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
        <Line id="notify-open" icon="bell" note={needsHelp(health()) ? 'Needs attention' : health().allowed ? 'On' : 'Off'} onClick={() => set({ settings: false, info: { view: 'notifications' } })}>Notifications</Line>
        <Line id="starred" icon="star" note={starred || ''} onClick={() => set({ settings: false, info: { view: 'starred' } })}>Starred messages</Line>
        {server.blocked.length > 0 && <Line id="blocked" icon="block" note={server.blocked.length} onClick={() => set({ settings: false, info: { view: 'blocked' } })}>Blocked people</Line>}
        {me.isAdmin && <Line id="admin" icon="shield" note={server.reports ? `${server.reports} new ${server.reports === 1 ? 'report' : 'reports'}` : ''}
          onClick={() => set({ settings: false, info: { view: 'admin' } })}>Admin</Line>}
        <p className="line"><Icon name="clock" /><span id="ttl">{server.ttlDays ? `Messages are deleted automatically after ${server.ttlDays} days.` : 'Messages are kept until you delete them.'}</span></p>
        <Install className="line-install" />
      </div>
      <div className="lines">
        <Line id="password-open" icon="lock" onClick={() => set({ settings: false, password: true })}>Change password</Line>
        <Line id="pin-open" icon="shield" note={locking ? 'On' : 'Off'} onClick={() => set({ settings: false, pin: true })}>App lock</Line>
        <Line id="logout" icon="exit" danger onClick={() => void logout()}>Log out</Line>
        {!me.isAdmin && <Line id="delete-open" icon="bin" danger onClick={() => set({ settings: false, deleting: true })}>Delete my account</Line>}
      </div>
    </>
  );
}

export function ChangePassword() {
  const open = useApp((s) => s.password);
  return (
    <Dialog id="password-dialog" className="bottom" labelledby="password-title" open={open} onClose={() => set({ password: false })}>{open && <PasswordForm />}</Dialog>
  );
}
function PasswordForm() {
  const { busy, error, onSubmit } = useForm(async ({ current = '', next = '', again = '' }) => {
    if (next.length < 10) throw failure('local', 'Use a new password of at least 10 characters.');
    if (next !== again) throw failure('local', 'The new passwords do not match.');
    if (next === current) throw failure('local', 'Choose a password different from the current one.');
    const me = get().me!;
    const { salt } = await api<{ salt: string }>('salt', { username: me.username });
    const fresh = crypt.rewrap(next, me.secretKey);
    try {
      const { loggedOut } = await api<{ loggedOut: number }>('password', { authKey: crypt.loginKeys(current, salt).authKey, salt: fresh.salt, newAuthKey: fresh.authKey, wrappedKey: fresh.wrappedKey });
      set({ password: false });
      toast(loggedOut ? `Password changed. ${loggedOut === 1 ? 'Your other device was' : `${loggedOut} other devices were`} logged out.` : 'Password changed.');
    } catch (e) {
      if (codeOf(e) === 'bad_password') throw failure('local', 'The current password is not correct.');
      throw e;
    }
  });
  return (
    <form id="password-form" noValidate onSubmit={onSubmit}>
      <h2 id="password-title">Change password</h2>
      <p className="hint">Your messages stay readable. Other devices are logged out and need the new password.</p>
      <label>Current password <input name="current" type="password" autoComplete="current-password" /></label>
      <label>New password <input name="next" type="password" autoComplete="new-password" /></label>
      <label>New password again <input name="again" type="password" autoComplete="new-password" /></label>
      {error}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button><Button className="quiet" data-close onClick={() => set({ password: false })}>Cancel</Button></div>
    </form>
  );
}

/** App lock: PIN lagana ya hatana. */
export function PinDialog() {
  const open = useApp((s) => s.pin);
  return <Dialog id="pin-dialog" className="bottom" labelledby="pin-title" open={open} onClose={() => set({ pin: false })}>{open && <PinForm />}</Dialog>;
}
function PinForm() {
  const has = appLock.get() !== null;
  const { busy, error, onSubmit } = useForm(async ({ current = '', pin = '', again = '' }) => {
    if (has) {
      if (!checkPin(current)) throw failure('local', 'That PIN is not correct.');
      removePin();
      return set({ pin: false });
    }
    if (!/^\d{4,8}$/.test(pin)) throw failure('local', 'Use 4 to 8 digits.');
    if (pin !== again) throw failure('local', 'The PINs do not match.');
    setPin(pin);
    set({ pin: false });
  });
  return (
    <form id="pin-form" noValidate onSubmit={onSubmit}>
      <h2 id="pin-title">App lock</h2>
      {has ? <>
        <p className="hint">Enter your PIN to turn app lock off.</p>
        <label>PIN <input name="current" type="password" inputMode="numeric" autoComplete="off" maxLength={8} /></label>
      </> : <>
        <p className="hint">Enclave asks for this PIN when it opens, and after one minute in the background. It is kept on this device only. If you forget it, log out and log in again.</p>
        <label>New PIN (4 to 8 digits) <input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} /></label>
        <label>PIN again <input name="again" type="password" inputMode="numeric" autoComplete="off" maxLength={8} /></label>
      </>}
      {error}
      <div className="row"><button className="primary" disabled={busy}>{has ? 'Turn off' : 'Turn on'}</button><Button className="quiet" data-close onClick={() => set({ pin: false })}>Cancel</Button></div>
    </form>
  );
}

/** Taale ka parda. Modal dialog, taake khule hue dabbon ke bhi upar aaye aur peeche keyboard se bhi kuch na chale. */
export function LockScreen() {
  const locked = useApp((s) => s.locked && s.phase === 'app');
  const [error, setError] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let away = 0;
    const watch = () => {
      if (document.hidden) away = Date.now();
      else if (away && Date.now() - away > 60_000 && appLock.get()) set({ locked: true });
    };
    document.addEventListener('visibilitychange', watch);
    return () => document.removeEventListener('visibilitychange', watch);
  }, []);
  useLayoutEffect(() => {
    if (locked) ref.current!.showModal(); else ref.current!.close();
  }, [locked]);
  const unlock = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const box = e.currentTarget.elements.namedItem('pin') as HTMLInputElement;
    if (checkPin(box.value)) { setError(''); set({ locked: false }); } else { setError('That PIN is not correct.'); box.value = ''; }
  };
  return ( // do dafa Escape par browser poochhe baghair band kar deta hai: foran wapas
    <dialog id="lock" ref={ref} className="lock" aria-labelledby="lock-title" onCancel={(e) => e.preventDefault()} onClose={() => { if (get().locked && !ref.current?.open) ref.current?.showModal(); }}>
      {locked && (
        <form className="lock-box" onSubmit={unlock}>
          <h2 id="lock-title">Enclave is locked</h2>
          <label>PIN <input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={8} autoFocus /></label>
          <p className="error" role="alert">{error}</p>
          <button className="primary">Unlock</button>
          <Button className="quiet" onClick={() => signOut()}>Forgot PIN? Log out</Button>
        </form>
      )}
    </dialog>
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
