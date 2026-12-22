import { create } from 'zustand';
import { startRecording, stopPlayer, type Recorder } from '../lib/media';
import { toast } from '../lib/motion';
import { canWrite, sendVoice } from './outbox';
import { sendTyping } from './actions';
import { get, set } from './store';

export const useMeter = create(() => ({ seconds: 0, levels: [] as { n: number; level: number }[] }));
let recorder: Recorder | null = null;
let starting = false;

export async function record() {
  const chat = canWrite();
  if (recorder || starting || !chat) return;
  starting = true;
  useMeter.setState({ seconds: 0, levels: [] });
  let n = 0;
  try {
    stopPlayer();
    recorder = await startRecording((seconds, level) => {
      useMeter.setState((m) => ({ seconds, levels: [...m.levels.slice(-89), { n: n++, level }] }));
      sendTyping('voice');
      if (seconds > 900) void finishRecording(true);
    });
    if (get().current === chat.id) set({ recording: chat.id, emoji: false }); else dropRecording();
  } catch {
    dropRecording();
    toast('Microphone access is blocked. Allow it in your phone or browser settings.');
  } finally {
    starting = false;
  }
}
export function dropRecording() {
  void recorder?.cancel();
  recorder = null;
  if (get().recording) set({ recording: null });
}
export async function finishRecording(send: boolean) {
  const [r, chat] = [recorder, get().recording];
  if (!r || !chat) return;
  if (!send) return dropRecording();
  recorder = null;
  set({ recording: null });
  const { blob, seconds, peaks } = await r.finish();
  if (seconds >= 0.7 && get().chats.has(chat)) sendVoice(chat, blob, seconds, peaks);
}
