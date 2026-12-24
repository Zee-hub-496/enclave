import { useRef, type ChangeEvent, type RefObject } from 'react';
import { prepareAvatar } from '../lib/media';
import { toast } from '../lib/motion';
import { photoChosen } from '../state/actions';
import { offerFiles } from '../state/outbox';

export interface Picks { media(): void; file(): void }
/** Chhupe hue file inputs. Aik hi jagah, taake menu band hone ke baad bhi zinda rahein. */
export function usePicks(): [Picks, React.ReactElement] {
  const media = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const click = (r: RefObject<HTMLInputElement | null>) => () => r.current?.click();
  const take = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...e.target.files ?? []];
    e.target.value = ''; // wohi file dobara bhi chuni ja sake
    return files;
  };
  const avatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const [f] = take(e);
    if (!f) return;
    try { photoChosen(await prepareAvatar(f)); } catch { toast('This photo could not be opened.'); }
  };
  return [{ media: click(media), file: click(file) }, (
    <>
      <input id="pick-media" ref={media} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => offerFiles(take(e))} />
      <input id="pick-camera" type="file" accept="image/*" capture="environment" hidden onChange={(e) => offerFiles(take(e))} />
      <input id="pick-file" ref={file} type="file" multiple hidden onChange={(e) => offerFiles(take(e))} />
      <input id="pick-avatar" type="file" accept="image/*" hidden onChange={(e) => void avatar(e)} />
      <input id="pick-selfie" type="file" accept="image/*" capture="user" hidden onChange={(e) => void avatar(e)} />
    </>
  )];
}
