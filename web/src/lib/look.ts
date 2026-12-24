// Apna character. Har hissa bas aik number hai, tasveer Character.tsx banata hai. Profile ke andar, usi taale mein jata hai:
// server ko pata nahi chalta. Na chuna ho to username se banta hai, is liye sab ke phone par wohi chehra.
export interface Look { eyes: number; mouth: number; mark: number; hat: number; colour: number | null } // colour null: har chat ka apna rang

export const PARTS = {
  eyes: ['Dots', 'Wide', 'Tall', 'Glasses', 'Happy', 'Wink', 'Stars', 'Shades'],
  mouth: ['Smile', 'Laugh', 'Surprised', 'Tooth', 'Smirk', 'Tongue out', 'Cat', 'Moustache'],
  mark: ['None', 'Eyebrows', 'Rosy cheeks', 'Jewels', 'Freckles'],
  hat: ['None', 'Cap', 'Woolly hat', 'Pakol', 'Headscarf', 'Crown', 'Party hat', 'Flowers', 'Headphones', 'Graduation cap'],
} as const;
export const COLOURS = ['Coral', 'Orange', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Sky'] as const;
export type Part = keyof typeof PARTS;

const mix = (text: string) => { // hue() se alag hisaab, warna aik rang walon ka chehra bhi aik hota
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0)!, 16777619);
  return (n ^ (n >>> 13)) >>> 0;
};
const from = (n: number): Look => ({ eyes: [0, 0, 1, 1, 1, 2, 2, 3][n % 8]!, mouth: (n >>> 4) % 5, mark: (n >>> 9) % 4, hat: 0, colour: null });
/** Paidaishi chehra. */
export const born = (seed: string) => from(mix(seed));
/** Group ke teen saathi. */
export const trio = (seed: string) => { const n = mix(seed); return [from(n >>> 3), from(n >>> 7), from(n)] as const; };

const inside = (v: unknown, count: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < count;
/** Doosre ke bheje hue par bharosa nahi: anjaan hissa (jaise naye version ki topi) apni pehli shakal ban jata hai. */
export function readLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const got = v as Record<string, unknown>;
  const part = (p: Part) => (inside(got[p], PARTS[p].length) ? got[p] as number : 0);
  return { eyes: part('eyes'), mouth: part('mouth'), mark: part('mark'), hat: part('hat'), colour: inside(got.colour, COLOURS.length) ? got.colour : null };
}
const any = (count: number) => Math.floor(Math.random() * count);
export const surprise = (): Look => ({ eyes: any(PARTS.eyes.length), mouth: any(PARTS.mouth.length), mark: any(PARTS.mark.length), hat: any(PARTS.hat.length), colour: any(COLOURS.length) });
