import { create } from 'zustand';
import { native } from '../lib/local';
import { Button } from './basics';

interface InstallEvent extends Event { prompt(): void }
const useInstall = create(() => ({ event: null as InstallEvent | null, installed: false }));
export function watchInstall() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ event: e as InstallEvent }); });
  addEventListener('appinstalled', () => useInstall.setState({ event: null, installed: true }));
}

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export function Install({ className }: { className: string }) {
  const { event, installed } = useInstall();
  const already = installed || native || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  if (already || !(isApple() || event)) return null;
  return (
    <div className={className} data-install>
      {isApple()
        ? <p className="hint">To install Enclave and get notifications on iPhone or iPad: open this page in Safari, tap Share, then Add to Home Screen.</p>
        : <Button className="quiet" onClick={() => event?.prompt()}>Install Enclave on this device</Button>}
    </div>
  );
}
