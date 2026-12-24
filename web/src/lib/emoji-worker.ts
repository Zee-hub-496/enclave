// Alag thread: emoji ko chhoti tasveer banata hai (lib/emoji-pics.ts).
export interface Job { list: string[]; box: number; font: number }
const page = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(pics: Blob[] | null): void };
page.onmessage = async ({ data: { list, box, font } }) => {
  const pics: Blob[] = [];
  try {
    const canvas = new OffscreenCanvas(box, box);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!; // graphics card se tasveer wapas mangwana dheema hai
    ctx.font = `${font}px "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of list) {
      ctx.clearRect(0, 0, box, box);
      ctx.fillText(e, box / 2, box / 2 + font * 0.06);
      pics.push(await canvas.convertToBlob());
    }
  } catch { return page.postMessage(null); }
  page.postMessage(pics);
};
