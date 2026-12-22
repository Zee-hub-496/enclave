// Bhejne se pehle dekhna, aur aayi hui photo bari kar ke dekhna.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sizeText } from '../lib/format';
import { zoom } from '../lib/motion';
import { whenText } from '../screens/Message';
import { saveFile } from '../state/actions';
import { sendFile } from '../state/outbox';
import { personName, titleOf } from '../state/select';
import { get, set, useApp, type Ui } from '../state/store';
import { Button, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';

export function Preview() {
  const files = useApp((s) => s.preview);
  return (
    <Dialog id="preview" className="bottom" labelledby="preview-title" open={!!files} onClose={() => set({ preview: null })}>
      {files && <Chosen files={files} />}
    </Dialog>
  );
}
function Chosen({ files }: { files: File[] }) {
  const [caption, setCaption] = useState('');
  const [chat] = useState(() => { const s = get(); return s.chats.get(s.current!)!; });
  const title = useApp((s) => titleOf(s, chat));
  const first = files[0]!;
  const kind = first.type.split('/')[0];
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(first);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [first]);
  const send = async () => {
    set({ preview: null });
    for (const [n, f] of files.entries()) await sendFile(chat.id, f, n ? '' : caption.trim());
  };
  return (
    <>
      <h2 id="preview-title">{files.length > 1 ? `Send ${files.length} files` : `Send to ${title}`}</h2>
      <div id="preview-body" className="preview-body">
        {kind === 'image' ? <img src={url} alt="" /> : kind === 'video' ? <video src={url} controls /> : <p>{first.name} ({sizeText(first.size)})</p>}
      </div>
      <input id="caption" maxLength={2000} dir="auto" placeholder="Add a caption" aria-label="Caption" value={caption} onChange={(e) => setCaption(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send(); }} />
      <div className="row"><Button id="preview-send" className="primary" onClick={() => void send()}>Send</Button><Button className="quiet" data-close onClick={() => set({ preview: null })}>Cancel</Button></div>
    </>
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
/** Photo apni jagah se bari ho kar khulti hai, aur wahin wapas jati hai. */
function Photo({ item, url, from }: NonNullable<Ui['viewer']>) {
  const img = useRef<HTMLImageElement>(null);
  const name = useApp((s) => personName(s, item.from));
  const place = () => (from?.isConnected ? from.getBoundingClientRect() : null);
  useLayoutEffect(() => {
    const el = img.current!;
    // Dialog is effect ke baad khulta hai: agle lamhe photo ki asli jagah maloom hoti hai.
    void el.decode().catch(() => {}).then(() => zoom(el, place()));
  }, []);
  const { file, text } = item.content!;
  const save = () => void saveFile({ ...file!, name: file!.name.replace(/\.\w+$/, '') + (file!.type === 'image/gif' ? '.gif' : '.jpg') });
  return (
    <>
      <div className="bar">
        <IconButton icon="close" label="Close" onClick={() => void zoom(img.current!, place(), true).then(() => set({ viewer: null }))} />
        <span className="grow">{name}, {whenText(item.ts)}</span>
        <Button className="quiet" onClick={save}>Save</Button>
      </div>
      <img ref={img} src={url} alt="Photo" />
      {text && <p dir="auto">{text}</p>}
    </>
  );
}
