// Bhejne se pehle dekhna, aur aayi hui photo bari kar ke dekhna.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { hue, sizeText } from '../lib/format';
import { fileBlob, photoUrl } from '../lib/media';
import { move, zoom } from '../lib/motion';
import { whenText } from '../screens/Message';
import { closeOnce, openViewer, saveFile } from '../state/actions';
import { sendFile } from '../state/outbox';
import { personName, photosOf, titleOf } from '../state/select';
import { get, set, useApp, type Ui } from '../state/store';
import { rows } from '../state/sync';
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
  const url = urls.get(shown);
  const send = async () => {
    set({ preview: null });
    for (const [n, f] of files.entries()) await sendFile(chat.id, f, n ? '' : caption.trim(), once && photos);
  };
  const drop = (f: File) => {
    if (files.length === 1) return set({ preview: null });
    setFiles(files.filter((x) => x !== f));
    if (files.indexOf(f) < at) setAt(at - 1);
  };
  return (
    <div className={`chosen k${hue(chat.id)}`}>
      <header className="dialog-head"><h2 id="preview-title">{files.length > 1 ? `Send ${files.length} files to ${title}` : `Send to ${title}`}</h2><IconButton icon="close" label="Cancel" data-close onClick={() => set({ preview: null })} /></header>
      <div id="preview-body" className="preview-body">
        {url && shown.type.startsWith('image/') ? <img key={url} src={url} alt="" /> : url ? <video key={url} src={url} controls />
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
      <div className="chosen-foot">
        <input id="caption" maxLength={2000} dir="auto" placeholder="Add a caption" aria-label="Caption" autoComplete="off" autoFocus value={caption} onChange={(e) => setCaption(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send(); }} />
        {photos && <Button id="preview-once" className="once-switch" aria-pressed={once} title="Each person can open it one time" onClick={() => setOnce(!once)}><Icon name="once" />View once</Button>}
        <Button id="preview-send" className="primary send" aria-label="Send" onClick={() => void send()}><Icon name="send" /></Button>
      </div>
    </div>
  );
}

export function Viewer() {
  const shown = useApp((s) => s.viewer);
  return (
    <Dialog id="viewer" className="viewer" label="Photo" outside={false} open={!!shown} onClose={() => set({ viewer: null })}>
      {shown && <Photo {...shown} />}
    </Dialog>
  );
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
/** Photo apni jagah se bari ho kar khulti hai, aur wahin wapas jati hai. Teer se usi chat ki agli aur pichhli. */
function Photo({ item, url, from }: NonNullable<Ui['viewer']>) {
  const img = useRef<HTMLImageElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const name = useApp((s) => personName(s, item.from));
  const chat = useApp((s) => s.chats.get(item.chat));
  const all = useMemo(() => (chat ? photosOf(chat) : []), [chat?.items]);
  const at = all.findIndex((i) => i.cid === item.cid);
  const [near, setNear] = useState(false); // qareeb se dekhna
  const place = () => (from?.isConnected ? from.getBoundingClientRect() : null);
  const was = useRef(at);
  useLayoutEffect(() => {
    const el = img.current!;
    const by = Math.sign(at - was.current);
    was.current = at;
    setNear(false);
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    // Dialog is effect ke baad khulta hai: agle lamhe photo ki asli jagah maloom hoti hai.
    if (!by) void el.decode().catch(() => {}).then(() => zoom(el, place()));
    else move(el, [{ opacity: 0, transform: `translateX(${by * 60}px)` }, { opacity: 1, transform: 'none' }], { duration: 260 });
    if (!get().lessData) for (const next of [all[at + 1], all[at - 1]]) if (next) fileBlob(next.content!.file!).catch(() => {});
  }, [item.cid]);
  const go = (i: number) => {
    const next = all[i];
    if (!next || i === at) return;
    const row = rows.get(next.cid);
    row?.scrollIntoView({ block: 'center' }); // band karne par photo apni jagah wapas jaye
    void openViewer(next, row?.querySelector('.picture') ?? null);
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(at - 1); else if (e.key === 'ArrowRight') go(at + 1); else return; e.preventDefault(); };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });
  const aim = (e: PointerEvent | MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    img.current!.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  };
  const { file, text } = item.content!;
  const save = () => void saveFile({ ...file!, name: file!.name.replace(/\.\w+$/, '') + (file!.type === 'image/gif' ? '.gif' : '.jpg') });
  return (
    <>
      <div className="bar">
        <IconButton icon="close" label="Close" onClick={() => { setNear(false); void zoom(img.current!, place(), true).then(() => set({ viewer: null })); }} />
        <span className="grow cut">{name}, {whenText(item.ts)}</span>
        {all.length > 1 && <span id="photo-count" className="photo-count" role="status">{at + 1} of {all.length}</span>}
        <Button className="quiet" onClick={save}>Save</Button>
      </div>
      <div className={`stage${near ? ' near' : ''}`} onClick={(e) => { if (!near) aim(e); setNear(!near); }} onPointerMove={(e) => { if (near) aim(e); }}>
        <img ref={img} src={url} alt="Photo" />
        {at > 0 && <IconButton icon="back" className="turn-left" label="Previous photo" onClick={(e) => { e.stopPropagation(); go(at - 1); }} />}
        {at >= 0 && at < all.length - 1 && <IconButton icon="back" className="turn-right" label="Next photo" onClick={(e) => { e.stopPropagation(); go(at + 1); }} />}
      </div>
      <footer>
        {text && <p dir="auto">{text}</p>}
        {all.length > 1 && (
          <ul ref={strip} className="strip">
            {all.map((i, n) => <li key={i.cid}><Button aria-label={`Photo ${n + 1}`} aria-current={n === at || undefined} onClick={() => go(n)}>{i.content!.file!.thumb && <img src={photoUrl(i.content!.file!.thumb)} alt="" />}</Button></li>)}
          </ul>
        )}
      </footer>
    </>
  );
}
