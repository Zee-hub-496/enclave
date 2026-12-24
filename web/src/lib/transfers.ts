// Files ka aana aur jana: kitna hua, kitna waqt baqi, aur ruka to kyun.
import { create } from 'zustand';

/** squeezing: video chhoti ho rahi hai. locking: file is device par lock ya unlock ho rahi hai. gone: server par file ab nahi. */
export interface Transfer { stage: 'squeezing' | 'moving' | 'locking' | 'failed' | 'gone'; got: number; total: number; left: number | null }
export const useTransfers = create<Record<string, Transfer>>()(() => ({})); // bhejte waqt message ka cid, mangwate waqt file ki id
const stops = new Map<string, AbortController>();

const forget = (id: string) => useTransfers.setState(({ [id]: _, ...rest }) => rest, true);
export function track(id: string, total: number) {
  const stop = new AbortController();
  stops.set(id, stop);
  let start: { at: number; got: number } | undefined; // pehla tukra; raftaar yahan se naapi jati hai
  let shown = 0;
  let now: Transfer = { stage: 'moving', got: 0, total, left: null };
  const current = () => stops.get(id) === stop;
  const show = (change: Partial<Transfer>) => { if (current()) useTransfers.setState({ [id]: now = { ...now, ...change } }); };
  show({});
  return {
    signal: stop.signal,
    moved(got: number, all: number) {
      const at = performance.now();
      start ??= { at, got };
      if (got < all && at - shown < 90) return; // har tukre par nahi, nazar ke liye itna kaafi hai
      shown = at;
      const spent = (at - start.at) / 1000;
      const since = got - start.got;
      show({ stage: 'moving', got, total: all, left: spent > 0.8 && since ? (spent / since) * (all - got) : null });
    },
    /** 0 se 1 tak. */
    squeezing(part: number) {
      const at = performance.now();
      if (part && at - shown < 200) return;
      shown = at;
      show({ stage: 'squeezing', got: Math.min(part, 1), total: 1, left: null });
    },
    /** Bari file ko lock karne mein browser lamha bhar rukta hai: us se pehle screen par likha aa jaye. */
    async locking(size: number) {
      if (size < 2_000_000) return;
      show({ stage: 'locking' });
      await new Promise((ok) => { setTimeout(ok, 40); });
    },
    end(stage?: 'failed' | 'gone') {
      if (!current()) return;
      if (stage) show({ stage }); else forget(id);
      stops.delete(id);
    },
  };
}
/** Koi file abhi aa ya ja rahi hai? */
export const movingFiles = () => stops.size > 0;
export type Track = ReturnType<typeof track>;

export function stopTransfer(id: string) {
  stops.get(id)?.abort();
  stops.delete(id);
  forget(id);
}
export function stopTransfers() {
  for (const stop of stops.values()) stop.abort();
  stops.clear();
  useTransfers.setState({}, true);
}
