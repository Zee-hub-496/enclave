// Photos, voice notes aur files.
import { create } from 'zustand';
import type { FileInfo } from '../types';
import { decryptFile } from './crypto';
import { SPEEDS, voiceSpeed } from './local';
import { codeOf, download, failure } from './net';
import { PHOTO, planVideo } from './size';
import { stopTransfers, track, type Track } from './transfers';

export interface Opened { url: string; blob: Blob }
const urls = new Map<string, Promise<Opened>>(); // file id -> khuli hui file

export function fileBlob(file: FileInfo, once = false): Promise<Opened> {
  const { id, key } = file;
  if (!id || !key) return Promise.reject(failure('no_file'));
  let job = urls.get(id);
  if (!job) {
    const mine = job = fetchFile(id, key, file, once);
    job.catch(() => { if (urls.get(id) === mine) urls.delete(id); });
    urls.set(id, job);
  }
  return job;
}
/** File pehle se utri hui hai (ya utar rahi hai): dikhane mein koi data nahi lagta. */
export const hasFile = (id: string) => urls.has(id);
async function fetchFile(id: string, key: string, file: FileInfo, once: boolean): Promise<Opened> {
  const job = track(id, file.size);
  try {
    const data = await download(id, job, once);
    await job.locking(data.length);
    if (job.signal.aborted) throw failure('stopped');
    const blob = new Blob([decryptFile(data, key) as BufferSource], { type: safeType(file.type) });
    job.end();
    return { blob, url: URL.createObjectURL(blob) };
  } catch (e) {
    const code = codeOf(e);
    job.end(code === 'stopped' ? undefined : code === 'no_file' ? 'gone' : 'failed');
    throw e;
  }
}
export const rememberBlob = (id: string, blob: Blob) => urls.set(id, Promise.resolve({ blob, url: URL.createObjectURL(blob) }));

/** Ek dafa wali photo band hote hi is device ki yaad se bhi nikal jati hai. */
export function forgetFile(id: string) {
  urls.get(id)?.then((f) => URL.revokeObjectURL(f.url), () => {});
  urls.delete(id);
}
export function forgetFiles() {
  stopTransfers();
  for (const job of urls.values()) job.then((f) => URL.revokeObjectURL(f.url), () => {});
  urls.clear();
}

// HTML ya SVG jaisi file browser mein khul kar code na chala sake.
export const safeType = (type: string) => (/^(image\/(jpeg|png|gif|webp|avif)|video\/(mp4|webm|quicktime|3gpp)|audio\/[\w.+-]+(;.*)?|application\/pdf)$/.test(type) ? type : 'application/octet-stream');

const photoUrls = new Map<string, string>(); // chhoti tasveerein (base64) -> blob URL; CSP data: ki ijazat nahi deta
export function photoUrl(b64: string) {
  let url = photoUrls.get(b64);
  if (!url) {
    let bytes;
    try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return undefined; }
    url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
    photoUrls.set(b64, url);
  }
  return url;
}

const canvasBlob = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((ok, no) => {
  canvas.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/jpeg', quality);
});
export function toText(bytes: Uint8Array) {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}
const toBase64 = async (blob: Blob) => toText(new Uint8Array(await blob.arrayBuffer()));
function draw(source: ImageBitmap, w: number, h: number, crop = { x: 0, y: 0, w: source.width, h: source.height }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return canvas;
}

// Photo ko dobara banane se us mein chhupi location (GPS) bhi nikal jati hai.
const photosReady = new WeakMap<Blob, Partial<Record<'normal' | 'hd', ReturnType<typeof makePhoto>>>>(); // dekhte waqt bani hui, bhejte waqt dobara nahi banti
export function preparePhoto(blob: Blob, hd = false) {
  const kind = hd ? 'hd' : 'normal';
  let made = photosReady.get(blob);
  if (!made) photosReady.set(blob, made = {});
  return made[kind] ??= makePhoto(blob, PHOTO[kind]);
}
async function makePhoto(blob: Blob, { side, quality }: (typeof PHOTO)[keyof typeof PHOTO]) {
  const img = await createImageBitmap(blob);
  const scale = Math.min(1, side / Math.max(img.width, img.height));
  const [w, h] = [Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale))];
  const out = blob.type === 'image/gif' ? blob : await canvasBlob(draw(img, w, h), quality);
  const t = 32 / Math.max(w, h);
  const thumb = await toBase64(await canvasBlob(draw(img, Math.max(1, Math.round(w * t)), Math.max(1, Math.round(h * t))), 0.5));
  return { blob: out, w, h, thumb };
}

/** Story ki khirki mein dikhne wali chhoti tasveer. Yeh lock shuda dabbe ke andar jati hai, is liye file utaare baghair nazar aati hai. */
async function storyPreview(img: ImageBitmap) {
  const t = Math.min(1, 280 / Math.max(img.width, img.height));
  return toBase64(await canvasBlob(draw(img, Math.max(1, Math.round(img.width * t)), Math.max(1, Math.round(img.height * t))), 0.7));
}
/** Video ka aik frame, us ka size aur lambai. Browser video na khol sake to ghalti. */
async function videoStill(f: Blob, patience = 10_000) {
  const el = document.createElement('video');
  const url = URL.createObjectURL(f);
  const when = (event: string) => new Promise<void>((ok, no) => {
    const timer = setTimeout(() => no(new Error('video')), patience);
    el.addEventListener(event, () => { clearTimeout(timer); ok(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(timer); no(new Error('video')); }, { once: true });
  });
  try {
    const loaded = when('loadeddata');
    Object.assign(el, { muted: true, playsInline: true, preload: 'auto', src: url });
    await loaded;
    if (el.duration === Infinity) { // browser mein record hui video apni lambai nahi likhti: aakhir tak ja kar maloom hoti hai
      const end = when('seeked');
      el.currentTime = 1e7;
      await end;
    }
    const there = when('seeked');
    el.currentTime = Number.isFinite(el.duration) ? Math.min(0.2, el.duration / 2) : 0.05; // pehla frame aksar kaala hota hai
    await there;
    return { w: el.videoWidth, h: el.videoHeight, seconds: Number.isFinite(el.duration) ? el.duration : 0, preview: await storyPreview(await createImageBitmap(el)) };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}
export async function prepareStory(f: Blob) {
  if (!f.type.startsWith('image/')) return { blob: f, ...await videoStill(f) };
  const { blob, w, h } = await preparePhoto(f);
  return { blob, w, h, seconds: 0, preview: await storyPreview(await createImageBitmap(blob)) };
}
/** Chat ki video: tasveer lock shuda message ke andar jati hai, taake file utaare baghair nazar aaye. */
export async function prepareVideo(f: File) {
  const { preview, ...shape } = await videoStill(f, 5000);
  if (!shape.w || preview.length > 48_000) throw new Error('video'); // message ka dabba 90 KB tak ka hai
  return { ...shape, thumb: preview };
}

/** Chhoti ki hui video. null: yeh browser is video ko dobara nahi bana sakta, asal bhejo. */
export async function shrinkVideo(source: Blob, hd: boolean, max: number, job: Track) {
  job.squeezing(0);
  const { squeezeVideo } = await import('./squeeze').catch(() => { throw failure('offline'); });
  const made = await squeezeVideo(source, (shape) => planVideo(shape, hd, max), job.signal, job.squeezing).catch(() => null);
  if (made === 'long') throw failure('local', 'This video is too long to send. Cut it shorter and try again.');
  if (job.signal.aborted) throw failure('stopped');
  if (!made && source.size > max) throw failure('local', `This device could not make the video smaller. Videos can be up to ${Math.floor(max / 1048576)} MB here.`);
  return made && made.blob.size <= max ? made : null;
}

export async function prepareAvatar(blob: Blob) {
  const img = await createImageBitmap(blob);
  const side = Math.min(img.width, img.height);
  return toBase64(await canvasBlob(draw(img, 192, 192,
    { x: (img.width - side) / 2, y: (img.height - side) / 2, w: side, h: side }), 0.75));
}

// ---------- voice note ----------
export async function startRecording(onTick: (seconds: number, level: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);

  const audio = new AudioContext();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 512;
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const levels: number[] = [];
  // Ruki hui awaz ka waqt nahi ginte: sirf jitna bola gaya.
  let spent = 0;
  let since = Date.now();
  let paused = false;
  const elapsed = () => (spent + (paused ? 0 : Date.now() - since)) / 1000;
  const timer = setInterval(() => {
    if (paused) return;
    analyser.getByteTimeDomainData(samples);
    const level = Math.max(...samples.map((v) => Math.abs(v - 128))) / 128;
    levels.push(level);
    onTick(elapsed(), level);
  }, 100);
  recorder.start();

  const stop = () => new Promise<void>((resolve) => {
    clearInterval(timer);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      void audio.close();
      resolve();
    };
    recorder.stop();
  });
  return {
    cancel: stop,
    pause() {
      if (paused || recorder.state !== 'recording') return;
      recorder.pause();
      spent += Date.now() - since;
      paused = true;
    },
    resume() {
      if (!paused || recorder.state !== 'paused') return;
      recorder.resume();
      since = Date.now();
      paused = false;
    },
    /** Ab tak ki awaz, bhejne se pehle sunne ke liye. Recording chalti rehti hai. */
    peek: () => new Promise<Blob>((resolve) => {
      recorder.addEventListener('dataavailable', () => resolve(new Blob(chunks, { type })), { once: true });
      recorder.requestData();
    }),
    async finish() {
      const seconds = elapsed();
      await stop();
      return { blob: new Blob(chunks, { type }), seconds, peaks: squeeze(levels, 36) };
    },
  };
}
export type Recorder = Awaited<ReturnType<typeof startRecording>>;

export function squeeze(levels: number[], count: number) {
  const top = Math.max(0.05, ...levels);
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * levels.length) / count);
    const part = levels.slice(from, Math.max(Math.floor(((i + 1) * levels.length) / count), from + 1));
    return Math.round((Math.max(0, ...part) / top) * 100) / 100;
  });
}

// ---------- player: ek waqt mein ek hi awaz ----------
export const usePlayer = create(() => ({ cid: null as string | null, playing: false, at: 0, speed: voiceSpeed.get() }));
let audio: HTMLAudioElement | null = null;
function speaker() {
  if (audio) return audio;
  const a = audio = new Audio();
  const sync = () => usePlayer.setState({ playing: !a.paused, at: a.currentTime });
  for (const e of ['play', 'pause', 'timeupdate']) a.addEventListener(e, sync);
  a.addEventListener('ended', () => { a.currentTime = 0; sync(); });
  return a;
}

export async function togglePlay(cid: string, file: FileInfo) {
  const a = speaker();
  if (usePlayer.getState().cid === cid) return a.paused ? a.play() : a.pause();
  const { url } = await fileBlob(file);
  a.src = url;
  a.playbackRate = usePlayer.getState().speed;
  usePlayer.setState({ cid, at: 0 });
  await a.play();
}
export function seekVoice(cid: string, seconds: number) {
  if (usePlayer.getState().cid === cid) speaker().currentTime = seconds;
}
export function nextSpeed() {
  const speed = SPEEDS[SPEEDS.indexOf(usePlayer.getState().speed) + 1] ?? 1;
  speaker().playbackRate = speed;
  voiceSpeed.set(speed); // agle voice notes bhi isi raftar se
  usePlayer.setState({ speed });
}
export function stopPlayer() {
  audio?.pause();
  audio?.removeAttribute('src');
  usePlayer.setState({ cid: null, playing: false, at: 0 });
}
