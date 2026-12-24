// Bhejne se pehle dekhna, aur ek dafa wali photo.
import { useEffect, useState } from 'react';
import { sizeText } from '../lib/format';
import { preparePhoto } from '../lib/media';
import { videoSize, type Shape as VideoShape } from '../lib/size';
import { whenText } from '../screens/Message';
import { closeOnce } from '../state/actions';
import { sendFiles } from '../state/outbox';
import { personName, tintOf, titleOf } from '../state/select';
import { get, set, useApp } from '../state/store';
import { Button, Icon, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';

export function Preview() {
  const files = useApp((s) => s.preview);
  return (
    <Dialog id="preview" className="bottom packing" labelledby="preview-title" open={!!files} onClose={() => set({ preview: null })}>
      {files && <Chosen files={files} />}
    </Dialog>
  );
}
/** Jo bhejna hai woh usi kamre mein rakha jata hai jahan jana hai. */
function Chosen({ files: given }: { files: File[] }) {
  const [caption, setCaption] = useState('');
  const [files, setFiles] = useState(given);
  const [at, setAt] = useState(0);
  const [once, setOnce] = useState(false);
  const [hd, setHd] = useState(false);
  const photos = files.every((f) => f.type.startsWith('image/')); // ek dafa sirf photos ke liye
  const [chat] = useState(() => { const s = get(); return s.chats.get(s.current!)!; });
  const title = useApp((s) => titleOf(s, chat));
  const [urls, setUrls] = useState<ReadonlyMap<File, string>>(new Map());
  useEffect(() => {
    const made = new Map(given.filter((f) => /^(image|video)\//.test(f.type)).map((f) => [f, URL.createObjectURL(f)]));
    setUrls(made);
    return () => { for (const u of made.values()) URL.revokeObjectURL(u); };
  }, [given]);
  const shown = files[Math.min(at, files.length - 1)]!;
  const [shape, setShape] = useState<Shape | null>(null); // jo video samne chal rahi hai
  const size = useSize(shown, shape, hd);
  const smaller = files.some((f) => /^(image|video)\//.test(f.type) && f.type !== 'image/gif');
  const url = urls.get(shown);
  const send = async () => {
    set({ preview: null });
    await sendFiles(chat.id, files, caption.trim(), once && photos, hd);
  };
  const drop = (f: File) => {
    if (files.length === 1) return set({ preview: null });
    setFiles(files.filter((x) => x !== f));
    if (files.indexOf(f) < at) setAt(at - 1);
  };
  return (
    <div className={`chosen k${tintOf(get(), chat.id)}`}>
      <header className="dialog-head"><h2 id="preview-title">{files.length > 1 ? `Send ${files.length} files to ${title}` : `Send to ${title}`}</h2><IconButton icon="close" label="Cancel" data-close onClick={() => set({ preview: null })} /></header>
      <div id="preview-body" className="preview-body">
        {url && shown.type.startsWith('image/') ? <img key={url} src={url} alt="" /> : url ? <video key={url} src={url} controls onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth && Number.isFinite(v.duration)) setShape({ file: shown, w: v.videoWidth, h: v.videoHeight, seconds: v.duration, size: shown.size }); }} />
          : <p><Icon name="file" /><strong>{shown.name}</strong>{sizeText(shown.size)}</p>}
      </div>
      {files.length > 1 && (
        <ul className="strip">
          {files.map((f, i) => (
            <li key={i + f.name}>
              <Button aria-label={f.name} aria-current={f === shown || undefined} onClick={() => setAt(i)}>
                {f.type.startsWith('image/') && urls.has(f) ? <img src={urls.get(f)} alt="" /> : <Icon name={f.type.startsWith('video/') ? 'video' : 'file'} />}</Button>
              <Button className="strip-out" aria-label={`Do not send ${f.name}`} onClick={() => drop(f)}><Icon name="close" /></Button>
            </li>
          ))}
        </ul>
      )}
      {smaller && (
        <div className="chosen-size">
          <span id="preview-size" className={size?.bad ? 'bad' : ''} role="status">{size?.text}</span>
          <Button id="preview-hd" className="once-switch" aria-pressed={hd} title="Clearer, but larger and slower to send" onClick={() => setHd(!hd)}>HD</Button>
        </div>
      )}
      <div className="chosen-foot">
        <input id="caption" maxLength={2000} dir="auto" placeholder="Add a caption" aria-label="Caption" autoComplete="off" autoFocus value={caption} onChange={(e) => setCaption(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send(); }} />
        {photos && <Button id="preview-once" className="once-switch" aria-pressed={once} title="Each person can open it one time" onClick={() => setOnce(!once)}><Icon name="once" />View once</Button>}
        <Button id="preview-send" className="primary send" aria-label="Send" onClick={() => void send()}><Icon name="send" /></Button>
      </div>
    </div>
  );
}

interface Shape extends VideoShape { file: File }
/** Asal size, aur jitna bhej kar rahega. Photo sach mein bana kar naapi jati hai (wohi phir bheji jati hai), video ka andaza hai. */
function useSize(file: File, shape: Shape | null, hd: boolean): { text: string; bad?: boolean } | null {
  const max = useApp((s) => s.server.maxFile);
  const [photo, setPhoto] = useState<{ file: File; hd: boolean; size: number } | null>(null);
  const image = file.type.startsWith('image/');
  useEffect(() => {
    if (!image) return;
    let gone = false;
    preparePhoto(file, hd).then(({ blob }) => { if (!gone) setPhoto({ file, hd, size: blob.size }); }, () => {});
    return () => { gone = true; };
  }, [file, hd, image]);
  const from = sizeText(file.size);
  if (image) return photo?.file === file && photo.hd === hd ? { text: photo.size < file.size ? `${from} → ${sizeText(photo.size)}` : sizeText(photo.size) } : { text: from };
  if (!file.type.startsWith('video/')) return null;
  if (shape?.file !== file) return { text: from };
  const to = videoSize(shape, hd, max);
  return to === null ? { text: 'This video is too long to send', bad: true } : { text: to < file.size * 0.95 ? `${from} → about ${sizeText(to)}` : from };
}

/** Ek dafa wali photo: na save, na agli pichhli. App peeche jate hi band. */
export function OnceViewer() {
  const shown = useApp((s) => s.once);
  const name = useApp((s) => (s.once ? personName(s, s.once.item.from) : ''));
  useEffect(() => {
    if (!shown) return;
    const hide = () => { if (document.hidden) closeOnce(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [shown]);
  return (
    <Dialog id="once-viewer" className="viewer" label="View-once photo" outside={false} open={!!shown} onClose={closeOnce}>
      {shown && (
        <>
          <div className="bar"><IconButton icon="close" label="Close" onClick={closeOnce} /><span className="grow cut">{name}, {whenText(shown.item.ts)}</span></div>
          <div className="stage once"><img src={shown.url} alt="Photo" draggable={false} onContextMenu={(e) => e.preventDefault()} /></div>
          <footer>{shown.item.content?.text && <p dir="auto">{shown.item.content.text}</p>}<p className="once-note">You can only see this photo now. After you close it, it cannot be opened again.</p></footer>
        </>
      )}
    </Dialog>
  );
}
