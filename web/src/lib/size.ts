// Photo aur video ko kitna chhota karna hai.
export const PHOTO = { normal: { side: 1600, quality: 0.82 }, hd: { side: 3200, quality: 0.9 } } as const;

export interface Shape { w: number; h: number; seconds: number; size: number }
/** same: video pehle hi chhoti hai, sirf naqal hogi. */
export interface Plan { w: number; h: number; bitrate: number; same: boolean }

const SOUND = 128_000;
const LEAST = 350_000; // is se kam par video dekhne layaq nahi rehti
/** Aam: 720p. HD: 1080p. Lambi video server ki hadd mein aane tak aur dabti hai; 'long': phir bhi nahi aati. */
export function planVideo({ w, h, seconds, size }: Shape, hd: boolean, max: number): Plan | 'long' {
  const scale = Math.min(1, (hd ? 1080 : 720) / Math.min(w, h), (hd ? 1920 : 1280) / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2); // encoder taaq size nahi leta
  const [tw, th] = [even(w), even(h)];
  const wanted = Math.max(LEAST, Math.round(((tw * th) / (1280 * 720)) * (hd ? 2_700_000 : 1_800_000)));
  const now = seconds > 0 ? (size * 8) / seconds : Infinity;
  const room = seconds > 0 ? (max * 0.93 * 8) / seconds - SOUND : wanted;
  const same = scale === 1 && now <= (wanted + SOUND) * 1.35 && size <= max;
  if (!same && room < LEAST) return 'long';
  return { w: tw, h: th, bitrate: Math.min(wanted, Math.floor(room)), same };
}
/** Bhejne se pehle dikhane ke liye andaza. */
export function videoSize(shape: Shape, hd: boolean, max: number) {
  const plan = planVideo(shape, hd, max);
  return plan === 'long' ? null : plan.same ? shape.size : Math.min(shape.size, Math.round(((plan.bitrate + SOUND) * shape.seconds) / 8));
}
/** Itni bari video se aage phone ki yaad kam par jati hai. */
export const LARGEST_VIDEO = 1024 * 1024 * 1024;
