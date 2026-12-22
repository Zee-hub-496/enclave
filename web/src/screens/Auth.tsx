import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as crypt from '../lib/crypto';
import { codeFrom, isUsername } from '../lib/format';
import { native, session } from '../lib/local';
import { toast } from '../lib/motion';
import { api, failure } from '../lib/net';
import { contacts } from '../state/select';
import { get, set, useApp } from '../state/store';
import { start } from '../state/sync';
import { Button, Icon, Logo, Wordmark } from '../ui/basics';
import { useForm } from '../ui/form';
import { Install } from '../ui/Install';

function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    import('../lib/hero').then((m) => { if (!gone && canvas.current) stop = m.startHero(canvas.current); }, () => {});
    return () => { gone = true; stop?.(); };
  }, []);
  return (
    <div className="hero">
      <canvas id="hero" ref={canvas} aria-hidden="true" />
      <h1 className="hero-name"><Logo /><Wordmark /></h1>
      <p className="hero-text">Messages are locked on your device before they are sent. The server only passes them on, it cannot open them.</p>
    </div>
  );
}

function Password({ current }: { current: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <label>Password <span className="secret">
      <input name="password" type={shown ? 'text' : 'password'} autoComplete={current ? 'current-password' : 'new-password'} aria-describedby={current ? undefined : 'phint'} required />
      <Button className="icon peek" aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown(!shown)}><Icon name="eye" /></Button>
    </span></label>
  );
}
const Username = (props: { 'aria-describedby'?: string }) => (
  <label>Username <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} required {...props} /></label>
);

/** Dono forms saath rehte hain taake ek se doosre par jane se likha hua na mite. */
function AuthForm({ id, title, action, label, busyLabel, children, other }: {
  id: 'login' | 'signup'; title: string; label: string; busyLabel: string; children: ReactNode; other: string;
  action(values: Record<string, string>): Promise<void>;
}) {
  const shown = useApp((s) => s.auth === id);
  const next = id === 'login' ? 'signup' : 'login';
  const form = useRef<HTMLFormElement>(null);
  const { busy, error, onSubmit } = useForm(action);
  useEffect(() => {
    if (shown) [...form.current!.querySelectorAll('input')].find((i) => !i.value)?.focus();
  }, [shown]);
  return (
    <form id={id} ref={form} noValidate hidden={!shown} onSubmit={onSubmit}>
      <h2>{title}</h2>
      {children}
      {error}
      <button className="primary" disabled={busy}>{busy ? busyLabel : label}</button>
      <Button className="link" data-show={next} onClick={() => set({ auth: next })}>{other}</Button>
    </form>
  );
}

async function login({ username = '', password = '' }) {
  username = username.trim().toLowerCase();
  if (!username || !password) throw failure('local', 'Enter your username and password.');
  const { salt } = await api<{ salt: string }>('salt', { username });
  const { authKey, wrapKey } = crypt.loginKeys(password, salt);
  const { publicKey, wrappedKey } = await api<{ publicKey: string; wrappedKey: string }>('login', { username, authKey });
  const secretKey = crypt.unwrapSecretKey(wrappedKey, wrapKey);
  if (crypt.publicKeyOf(secretKey) !== publicKey) throw failure('local', 'This account’s key is not valid. Contact the admin.');
  session.set({ username, secretKey });
  await start();
}
async function signup({ invite = '', name = '', username = '', password = '' }) {
  username = username.trim().toLowerCase();
  if (!isUsername(username)) throw failure('bad_username');
  if (password.length < 10) throw failure('local', 'Use a password of at least 10 characters.');
  const { secretKey, upload: keys } = crypt.createAccount(password);
  const code = codeFrom(invite);
  await api('signup', { invite: code, name, username, ...keys });
  session.set({ username, secretKey });
  history.replaceState(null, '', '/');
  set({ inviteCode: '' });
  await start();
  const s = get();
  if (code && s.me && !contacts(s).length && !s.me.isAdmin) toast('Your account is ready, but this invite link is no longer valid. Add your contact by username instead.');
}

function AndroidApp() {
  const [there, setThere] = useState(false);
  useEffect(() => {
    if (native || !/Android/.test(navigator.userAgent)) return;
    fetch('/enclave.apk', { method: 'HEAD' }).then((res) => setThere(res.ok), () => {});
  }, []);
  return there && (
    <div id="apk" className="apk">
      <a href="/enclave.apk" download>Download the Android app</a>
      <p className="hint">Includes notifications. If you were sent an invite link, paste it into the app after installing.</p>
    </div>
  );
}

export function Auth() {
  const { auth, waiting, inviteCode, joinOpen } = useApp();
  return (
    <main id="auth" className="auth">
      <Hero />
      <div className="auth-side"><div className="auth-card">
        {auth === 'wait' && <p id="wait" className="hint" role="status">{waiting}</p>}
        <AuthForm id="login" title="Log in" label="Log in" busyLabel="Logging in…" other="New here? Create an account" action={login}>
          <Username />
          <Password current />
        </AuthForm>
        <AuthForm id="signup" title="Create your account" label="Create account" busyLabel="Creating account…" other="Already have an account? Log in" action={signup}>
          <label>Your name <input name="name" autoComplete="name" maxLength={40} required /></label>
          <Username aria-describedby="uhint" />
          <p className="hint" id="uhint">3 to 20 characters: a-z, 0-9 and _</p>
          <Password current={false} />
          <p className="hint" id="phint">At least 10 characters. Keep it safe: if you forget it, your messages cannot be recovered.</p>
          <label><span id="invite-label">{joinOpen ? 'Invite link (optional)' : 'Invite link or code'}</span>{' '}
            <input key={inviteCode} name="invite" defaultValue={inviteCode} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
        </AuthForm>
        <AndroidApp />
        <Install className="apk" />
      </div></div>
    </main>
  );
}
