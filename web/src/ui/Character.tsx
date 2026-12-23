import { memo } from 'react';
import { BODY } from './shape';

// Har shakhs aur har group ka apna kirdaar. Username se banta hai, is liye sab ke phone par woh hi chehra dikhta hai.
// Jaaga = online, soya = offline. Khuli aur band dono aankhein hamesha maujood hain: palak jhapakna sirf CSS ka kaam hai.
const mix = (text: string) => { // hue() se alag hisaab, warna aik rang walon ka chehra bhi aik hota
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0)!, 16777619);
  return (n ^ (n >>> 13)) >>> 0;
};
const both = (draw: (x: number, side: number) => React.ReactNode, gap: number) => <>{draw(95 - gap, -1)}{draw(95 + gap, 1)}</>;

function Eyes({ kind }: { kind: number }) {
  const gap = [29, 31, 27, 32][kind]!;
  return (
    <>
      <g className="open-eyes">
        {(kind === 1 || kind === 3) && both((x) => <circle key={x} className="white" cx={x} cy="88" r={kind === 1 ? 19 : 17} />, gap)}
        <g className="look">
          {both((x) => (kind === 2 ? <ellipse key={x} cx={x} cy="88" rx="8.5" ry="13" /> : <circle key={x} cx={x} cy="88" r={kind === 0 ? 11 : 10} />), gap)}
          {both((x) => <circle key={x} className="white" cx={x + 3.5} cy={kind === 2 ? 82 : 84.5} r="3.4" />, gap)}
        </g>
        {kind === 3 && <path className="pen" d={`M${95 - gap - 19} 88a19 19 0 1 0 38 0a19 19 0 1 0-38 0M${95 + gap - 19} 88a19 19 0 1 0 38 0a19 19 0 1 0-38 0M${95 - gap + 19} 87h${2 * gap - 38}`} />}
      </g>
      <path className="shut-eyes pen" d={`M${95 - gap - 12} 88q12 11 24 0M${95 + gap - 12} 88q12 11 24 0`} />
    </>
  );
}
function Mouth({ kind }: { kind: number }) {
  if (kind === 0) return <path className="pen" d="M77 117q18 19 36 0" />;
  if (kind === 1) return <><path d="M74 114h42q-2 27-21 27t-21-27z" /><path className="tongue" d="M83 134q12-11 24 0q-5 7-12 7t-12-7z" /></>;
  if (kind === 2) return <ellipse cx="95" cy="124" rx="9" ry="10" />;
  if (kind === 3) return <><path className="white" d="M88 121h13v9q-6.500 4-13 0z" /><path className="pen" d="M75 116q20 11 40 0" /></>;
  return <path className="pen" d="M80 122q16 9 32-7" />;
}
const EXTRA = [
  null,
  <path key="e" className="pen" d="M54 62q12-9 24-3M112 59q12-6 24 3" />,
  <path key="e" className="blush" d="M44 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0M124 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0" />,
  <path key="e" className="blush" d="M82 34l13-10 13 10-13 10zM70 45l9-7 9 7-9 7zM102 45l9-7 9 7-9 7z" />,
];

const One = ({ n, className = '' }: { n: number; className?: string }) => (
  <g className={className}>
    <path className="body" d={BODY} />
    {EXTRA[(n >>> 9) % 4]}
    <Eyes kind={[0, 0, 1, 1, 1, 2, 2, 3][n % 8]!} />
    <g className="mouth"><Mouth kind={(n >>> 4) % 5} /></g>
    <path className="nap-mouth pen" d="M88 120h14" />
  </g>
);
/** group: teen saathi aik sath. */
export const Character = memo(function Character({ seed, group }: { seed: string; group?: boolean }) {
  const n = mix(seed);
  return (
    <svg viewBox="0 0 190.2 180.9" aria-hidden="true">
      {group ? <><One n={n >>> 3} className="pal left" /><One n={n >>> 7} className="pal right" /><One n={n} className="lead" /></> : <One n={n} />}
      <path className="zzz" d="M136 30h15l-15 17h15M161 6h12l-12 13h12" />
    </svg>
  );
});
