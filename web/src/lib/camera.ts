// App ke andar ka camera. Tasveer isi device par banti hai; bhejne tak kahin nahi jati.
import { native } from './local';

export type Trouble = 'blocked' | 'missing' | 'busy';
export interface Want { facing: 'user' | 'environment'; device?: string }
export interface Live { stream: MediaStream; mirror: boolean; torch: boolean }

/** http par, ya Android app ke andar, browser camera nahi deta: wahan phone ka apna camera khulta hai. */
export const hasLive = () => !native && typeof navigator.mediaDevices?.getUserMedia === 'function';

/** small: kuch webcam bara size mangne par chalu hote hi ruk jate hain. */
export async function startCamera({ facing, device }: Want, small: boolean): Promise<Live> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // "ideal": jo camera itna na de sake woh apna behtareen de, mana na kare. 2560 sab se bari photo hai jo "High" bhejta hai.
    video: { width: { ideal: small ? 1280 : 2560 }, height: { ideal: small ? 720 : 1440 }, frameRate: { ideal: 30 }, ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: facing } }) },
  });
  const track = stream.getVideoTracks()[0]!;
  const faces = track.getSettings().facingMode;
  const can = track.getCapabilities?.() as { torch?: boolean } | undefined;
  return { stream, mirror: faces !== 'environment', torch: !!can?.torch };
}
export const stopCamera = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());
export const setTorch = (stream: MediaStream, on: boolean) =>
  stream.getVideoTracks()[0]!.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });

export function troubleOf(e: unknown): Trouble {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'busy';
}
/** Kayi webcam hon to agla. Aik hi ho to wohi. */
export const nextOf = (all: readonly string[], now: string | undefined) => all[(all.indexOf(now ?? '') + 1) % all.length];

export const MOST_ZOOM = 4;
export const zoomIn = (z: number) => Math.min(MOST_ZOOM, Math.max(1, z));
/** Zoom par beech ka hissa: jo screen par hai bilkul wohi. */
export function cropOf(w: number, h: number, zoom: number) {
  const [cw, ch] = [Math.round(w / zoom), Math.round(h / zoom)];
  return { x: Math.round((w - cw) / 2), y: Math.round((h - ch) / 2), w: cw, h: ch };
}
export function shotName(at: Date) {
  const two = (n: number) => String(n).padStart(2, '0');
  return `photo-${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`;
}
/** Frame usi lamhe uthta hai jab button dabta hai; JPEG us ke baad banti hai. Seedhi photo, sheeshe jaisi ulti nahi: likhai parhi jaye. */
export async function snap(video: HTMLVideoElement, zoom: number) {
  const c = cropOf(video.videoWidth, video.videoHeight, zoom);
  const canvas = Object.assign(document.createElement('canvas'), { width: c.w, height: c.h });
  canvas.getContext('2d')!.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
  try {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.93));
    if (!blob) throw new Error('canvas');
    return new File([blob], shotName(new Date()), { type: 'image/jpeg' });
  } finally { canvas.width = canvas.height = 0; } // iPhone canvas ki yaad dair se chhorta hai
}
