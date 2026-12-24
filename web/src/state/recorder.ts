import { create } from 'zustand';
import { startRecording, stopPlayer, type Recorder } from '../lib/media';
import { toast } from '../lib/motion';
import { canWrite, sendVoice } from './outbox';
import { sendTyping } from './actions';
import { get, set } from './store';

export const useMeter = create(() => ({ seconds: 0, levels: [] as { n: number; level: number }[], paused: false, hearing: false }));
export const LIMIT = 900; // 15 minute
let recorder: Recorder | null = null;
let starting = false;

export async function record() {
  const chat = canWrite();
  if (recorder || starting || !chat) return;
  starting = true;
  useMeter.setState({ seconds: 0, levels: [], paused: false, hearing: false });
  let n = 0;
  try {
    stopPlayer();
    let warned = false;
    recorder = await startRecording((seconds, level) => {
      useMeter.setState((m) => ({ seconds, levels: [...m.levels.slice(-89), { n: n++, level }] }));
      sendTyping('voice');
      if (seconds > LIMIT - 60 && !warned) { warned = true; toast('1 minute left. The voice note is sent automatically at 15 minutes.'); }
      if (seconds > LIMIT) void finishRecording(true);
    });
    if (get().current === chat.id) set({ recording: chat.id, emoji: false }); else dropRecording();
  } catch {
    dropRecording();
    toast('Microphone access is blocked. Allow it in your phone or browser settings.');
  } finally {
    starting = false;
  }
}
// ---------- rukna, sunna, phir bolna ----------
let preview: { audio: HTMLAudioElement; url: string } | null = null;
function stopPreview() {
  if (!preview) return;
  preview.audio.pause();
  URL.revokeObjectURL(preview.url);
  preview = null;
  useMeter.setState({ hearing: false });
}
export function pauseRecording() {
  if (!recorder) return;
  recorder.pause();
  useMeter.setState({ paused: true });
}
export function resumeRecording() {
  if (!recorder) return;
  stopPreview();
  stopPlayer();
  recorder.resume();
  useMeter.setState({ paused: false });
}
/** Ruki hui recording sunna. Dobara bolne tak wohi nakal chalti hai. */
export async function togglePreview() {
  const r = recorder;
  if (!r || !useMeter.getState().paused) return;
  if (preview) {
    if (preview.audio.paused) await preview.audio.play(); else preview.audio.pause();
    return;
  }
  stopPlayer();
  try {
    const url = URL.createObjectURL(await r.peek());
    if (recorder !== r) return URL.revokeObjectURL(url);
    const audio = new Audio(url);
    preview = { audio, url };
    const sync = () => useMeter.setState({ hearing: !audio.paused });
    for (const e of ['play', 'pause', 'ended']) audio.addEventListener(e, sync);
    await audio.play();
  } catch {
    stopPreview();
    toast('This browser cannot play the recording before it is sent.');
  }
}

export function dropRecording() {
  stopPreview();
  void recorder?.cancel();
  recorder = null;
  if (get().recording) set({ recording: null });
}
export async function finishRecording(send: boolean) {
  const [r, chat] = [recorder, get().recording];
  if (!r || !chat) return;
  if (!send) return dropRecording();
  stopPreview();
  recorder = null;
  set({ recording: null });
  const { blob, seconds, peaks } = await r.finish();
  if (seconds >= 0.7 && get().chats.has(chat)) sendVoice(chat, blob, seconds, peaks);
}
