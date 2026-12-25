import { useEffect, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { native } from '../lib/local';
import { useApp } from '../state/store';
import { Button, Icon, Logo } from './basics';

interface InstallEvent extends Event { prompt(): Promise<unknown>; userChoice: Promise<unknown> }
const useInstall = create(() => ({ event: null as InstallEvent | null, installed: false }));
export function watchInstall() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ event: e as InstallEvent }); });
  addEventListener('appinstalled', () => useInstall.setState({ event: null, installed: true }));
}
/** Browser aik event par aik hi dafa poochta hai. Mana karne par woh aam taur par foran naya bhejta hai; na bheje to button hat jata hai, bekar nahi khara rehta. */
async function ask() {
  const { event } = useInstall.getState();
  await event?.prompt().catch(() => {});
  await event?.userChoice;
  setTimeout(() => { if (useInstall.getState().event === event) useInstall.setState({ event: null }); }, 1000);
}

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const inApp = () => !!native || matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone;

export function Install({ className }: { className: string }) {
  const { event, installed } = useInstall();
  if (installed || inApp() || !(isApple() || event)) return null;
  return (
    <div className={className} data-install>
      {isApple()
        ? <p className="hint">To install Enclave and get notifications on iPhone or iPad: open this page in Safari, tap Share, then Add to Home Screen.</p>
        : <Button className="quiet" onClick={() => void ask()}>Install Enclave on this device</Button>}
    </div>
  );
}

/** Login page: Enclave ko device par lane ke raste. Install (web app) bara, APK us ke neeche chota: dono barabar hon to farq samajh nahi aata. */
export function GetApp() {
  const { event, installed } = useInstall();
  const invited = useApp((s) => !!s.inviteCode);
  const [apk, setApk] = useState(false); // server par APK rakha hai ya nahi
  useEffect(() => {
    if (inApp() || !/Android/.test(navigator.userAgent)) return;
    fetch('/enclave.apk', { method: 'HEAD' }).then((res) => setApk(res.ok), () => {});
  }, []);
  if (inApp()) return null;
  const lone = apk && !('onbeforeinstallprompt' in window); // yeh browser khud install nahi karwata (Firefox): APK hi asal rasta hai
  const card = installed ? <div className="get is-done" role="status"><Face name="Enclave is installed" note="Open it from your home screen or apps" /><Icon name="one" /></div>
    : event ? <Button className="get" onClick={() => void ask()}><Face name="Install Enclave" note="Always up to date" /><Icon name="save" /></Button>
    : isApple() ? <div className="get"><Face name="Install Enclave" note={<>In Safari, tap Share, then <b>Add to Home Screen</b></>} /></div>
    : lone ? <a className="get" href="/enclave.apk" download><Face name="Get the Android app" note="Notifications without Google, updated by hand" /><Icon name="save" /></a>
    : null;
  const link = apk && !lone && !installed;
  if (!card && !link) return null;
  return (
    <div id="get-app" className="get-app">
      {card}
      {link && <p className="get-apk"><a href="/enclave.apk" download>Download the Android app (APK)</a><small>Notifications without Google, updated by hand</small></p>}
      {invited && <p className="hint">After installing, paste your invite link there.</p>}
    </div>
  );
}
const Face = ({ name, note }: { name: string; note: ReactNode }) => <><i className="get-face"><Logo /></i><span><strong>{name}</strong><small>{note}</small></span></>;
