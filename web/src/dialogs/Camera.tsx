// Computer ka camera: tasveer yahin banti hai, bhejne se pehle dekhi jati hai. Phone par phone ki apni camera app khulti hai.
import { useEffect, useRef, useState } from 'react';
import { prepareAvatar } from '../lib/media';
import { move, toast } from '../lib/motion';
import { photoChosen } from '../state/actions';
import { offerFiles } from '../state/outbox';
import { get, set, useApp } from '../state/store';
import { Button, Icon, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';

export function Camera() {
  const open = useApp((s) => s.camera);
  return (
    <Dialog id="camera" className="viewer" label="Camera" outside={false} open={!!open} onClose={() => set({ camera: null })}>{open && <Lens />}</Dialog>
  );
}
const WHY: Record<string, string> = {
  NotAllowedError: 'Enclave is not allowed to use the camera. Allow it in your browser settings, then try again.',
  NotFoundError: 'No camera was found on this device.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};
function Lens() {
  const film = useRef<HTMLVideoElement>(null);
  const on = useApp((s) => !!s.camera); // band hoti khirki lamha bhar screen par rehti hai: camera usi waqt ruk jaye
  const [side, setSide] = useState<'user' | 'environment'>('user');
  const [more, setMore] = useState(false); // ek se zyada camere
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    setReady(false);
    setError('');
    void (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: side, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (gone) return stop(); // itni der mein band kar diya: camere ki batti jalti na rahe
        film.current!.srcObject = stream;
        await film.current!.play();
        const all = await navigator.mediaDevices.enumerateDevices();
        if (!gone) { setMore(all.filter((d) => d.kind === 'videoinput').length > 1); setReady(true); }
      } catch (e) {
        stop();
        if (!gone) setError(WHY[(e as Error).name] ?? 'The camera could not be opened.');
      }
    })();
    return () => { gone = true; stop(); };
  }, [side, tries, on]);

  const shoot = async () => {
    const el = film.current!;
    const canvas = Object.assign(document.createElement('canvas'), { width: el.videoWidth, height: el.videoHeight });
    canvas.getContext('2d')!.drawImage(el, 0, 0);
    move(el, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 });
    const blob = await new Promise<Blob | null>((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.95); });
    const target = get().camera;
    if (!target) return;
    set({ camera: null });
    if (!blob) return toast('The photo could not be taken. Try again.');
    if (target === 'chat') return offerFiles([new File([blob], 'photo.jpg', { type: 'image/jpeg' })]);
    photoChosen(await prepareAvatar(blob));
  };
  return (
    <>
      <div className="bar"><IconButton icon="close" label="Close camera" onClick={() => set({ camera: null })} /><span className="grow">Take a photo</span></div>
      <div className="stage lens">
        {error ? <div className="lens-error" role="alert"><Icon name="camera" /><p>{error}</p><Button className="quiet" onClick={() => setTries(tries + 1)}>Try again</Button></div>
          : <video ref={film} className={side === 'user' ? 'mirror' : ''} muted playsInline aria-label="Camera view" />}
      </div>
      <footer className="lens-foot">
        <Button id="shutter" aria-label="Take photo" title="Take photo" autoFocus disabled={!ready || !!error} onClick={() => void shoot()}><Icon name="camera" /></Button>
        {more && <Button id="camera-turn" className="quiet" disabled={!ready} onClick={() => setSide(side === 'user' ? 'environment' : 'user')}>Switch camera</Button>}
      </footer>
    </>
  );
}
