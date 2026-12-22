// Photos, voice notes aur files.
import { decryptFile } from './crypto.js';
import { download } from './net.js';

const urls = new Map(); // file id -> Promise<{ url, blob }>

export function fileBlob(file) {
  if (!urls.has(file.id)) {
    const job = download(file.id).then((data) => {
      const blob = new Blob([decryptFile(data, file.key)], { type: safeType(file.type) });
      return { blob, url: URL.createObjectURL(blob) };
    });
    job.catch(() => urls.delete(file.id));
    urls.set(file.id, job);
  }
  return urls.get(file.id);
}
export const rememberBlob = (id, blob) => urls.set(id, Promise.resolve({ blob, url: URL.createObjectURL(blob) }));

export function forgetFiles() {
  for (const job of urls.values()) job.then((f) => URL.revokeObjectURL(f.url), () => {});
  urls.clear();
}

// HTML ya SVG jaisi file browser mein khul kar code na chala sake.
const safeType = (type) => (/^(image\/(jpeg|png|gif|webp|avif)|video\/(mp4|webm|quicktime|3gpp)|audio\/[\w.+-]+(;.*)?|application\/pdf)$/.test(type) ? type : 'application/octet-stream');

const photoUrls = new Map(); // chhoti tasveerein (base64) -> blob URL; CSP data: ki ijazat nahi deta
export function photoUrl(b64) {
  if (!photoUrls.has(b64)) {
    let bytes;
    try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return null; }
    photoUrls.set(b64, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })));
  }
  return photoUrls.get(b64);
}

const canvasBlob = (canvas, quality) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}
function draw(source, w, h, crop = { x: 0, y: 0, w: source.width, h: source.height }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return canvas;
}

// Photo ko dobara banane se us mein chhupi location (GPS) bhi nikal jati hai.
export async function preparePhoto(blob) {
  const img = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const [w, h] = [Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale))];
  const out = blob.type === 'image/gif' ? blob : await canvasBlob(draw(img, w, h), 0.82);
  const t = 32 / Math.max(w, h);
  const thumb = await toBase64(await canvasBlob(draw(img, Math.max(1, Math.round(w * t)), Math.max(1, Math.round(h * t))), 0.5));
  return { blob: out, w, h, thumb };
}

export async function prepareAvatar(blob) {
  const img = await createImageBitmap(blob);
  const side = Math.min(img.width, img.height);
  return toBase64(await canvasBlob(draw(img, 192, 192,
    { x: (img.width - side) / 2, y: (img.height - side) / 2, w: side, h: side }), 0.75));
}

// ---------- voice note ----------
export async function startRecording(onTick) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);

  const audio = new AudioContext();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 512;
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const levels = [];
  const began = Date.now();
  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(samples);
    levels.push(Math.max(...samples.map((v) => Math.abs(v - 128))) / 128);
    onTick((Date.now() - began) / 1000, levels.at(-1));
  }, 100);
  recorder.start();

  const stop = () => new Promise((resolve) => {
    clearInterval(timer);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      audio.close();
      resolve();
    };
    recorder.stop();
  });
  return {
    cancel: stop,
    async finish() {
      const seconds = (Date.now() - began) / 1000;
      await stop();
      return { blob: new Blob(chunks, { type }), seconds, peaks: squeeze(levels, 36) };
    },
  };
}

function squeeze(levels, count) {
  const top = Math.max(0.05, ...levels);
  return Array.from({ length: count }, (_, i) => {
    const part = levels.slice(Math.floor((i * levels.length) / count), Math.max(Math.floor(((i + 1) * levels.length) / count), Math.floor((i * levels.length) / count) + 1));
    return Math.round((Math.max(0, ...part) / top) * 100) / 100;
  });
}

// ---------- player: ek waqt mein ek hi awaz ----------
const audio = new Audio();
export const player = { cid: null, playing: false, at: 0, speed: 1, onChange() {} };
const sync = () => {
  player.playing = !audio.paused;
  player.at = audio.currentTime;
  player.onChange(player.cid);
};
for (const e of ['play', 'pause', 'timeupdate']) audio.addEventListener(e, sync);
audio.addEventListener('ended', () => { audio.currentTime = 0; sync(); });

export async function togglePlay(cid, file) {
  if (player.cid === cid) return audio.paused ? audio.play() : audio.pause();
  const { url } = await fileBlob(file);
  const old = player.cid;
  player.cid = cid;
  audio.src = url;
  audio.playbackRate = player.speed;
  player.onChange(old);
  await audio.play();
}
export function seek(cid, seconds) {
  if (player.cid === cid) audio.currentTime = seconds;
}
export function nextSpeed() {
  player.speed = { 1: 1.5, 1.5: 2, 2: 1 }[player.speed];
  audio.playbackRate = player.speed;
  sync();
}
export function stopPlayer() {
  audio.pause();
  audio.removeAttribute('src');
  player.cid = null;
}
