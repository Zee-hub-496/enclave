import { memo } from 'react';
import { born, trio, type Look } from '../lib/look';
import { BODY } from './shape';

// Har shakhs aur har group ka apna kirdaar: khud chuna hua, warna username se bana hua.
// Jaaga = online, soya = offline. Khuli aur band dono aankhein hamesha maujood hain: palak jhapakna sirf CSS ka kaam hai.
const both = (draw: (x: number, side: number) => React.ReactNode, gap: number) => <>{draw(95 - gap, -1)}{draw(95 + gap, 1)}</>;
const star = (x: number) => `M${x} 70l5.300 11.800 12.900 1.300-9.700 8.600 2.800 12.700-11.300-6.500-11.300 6.500 2.800-12.700-9.700-8.600 12.900-1.300z`;

function Eyes({ kind }: { kind: number }) {
  const gap = [29, 31, 27, 32, 30, 29, 31, 31][kind]!;
  const round = kind === 1 || kind === 3;
  return (
    <>
      <g className="open-eyes">
        {round && both((x) => <circle key={x} className="white" cx={x} cy="88" r={kind === 1 ? 19 : 17} />, gap)}
        {kind < 4 && <g className="look">
          {both((x) => (kind === 2 ? <ellipse key={x} cx={x} cy="88" rx="8.5" ry="13" /> : <circle key={x} cx={x} cy="88" r={kind === 0 ? 11 : 10} />), gap)}
          {both((x) => <circle key={x} className="white" cx={x + 3.5} cy={kind === 2 ? 82 : 84.5} r="3.4" />, gap)}
        </g>}
        {kind === 3 && <path className="pen" d={`M${95 - gap - 19} 88a19 19 0 1 0 38 0a19 19 0 1 0-38 0M${95 + gap - 19} 88a19 19 0 1 0 38 0a19 19 0 1 0-38 0M${95 - gap + 19} 87h${2 * gap - 38}`} />}
        {kind === 4 && both((x) => <path key={x} className="pen" d={`M${x - 13} 94q13-20 26 0`} />, gap)}
        {kind === 5 && <><g className="look"><circle cx={95 - gap} cy="88" r="11" /><circle className="white" cx={98.5 - gap} cy="84.5" r="3.4" /></g><path className="pen" d={`M${95 + gap - 13} 91q13-13 26 0`} /></>}
        {kind === 6 && both((x) => <path key={x} d={star(x)} />, gap)}
        {kind === 7 && <><path d="M40 74h110v5l-5 3q-2 23-21 23h-8q-15 0-18-20h-6q-3 20-18 20h-8q-19 0-21-23l-5-3z" /><path className="glint" d="M54 94l10-13M116 94l10-13" /></>}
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
  if (kind === 5) return <><path className="tongue" d="M92 121h19v10a9.500 9.500 0 0 1-19 0z" /><path className="pen" d="M73 115q22 13 44 0" /></>;
  if (kind === 6) return <path className="pen" d="M73 116q11 14 22 0q11 14 22 0" />;
  if (kind === 7) return <><path d="M95 114q-9-9-21-3q-8 4-15-1q3 17 20 16q11-1 16-8q5 7 16 8q17 1 20-16q-7 5-15 1q-12-6-21 3z" /><path className="pen" d="M85 135q10 6 20 0" /></>;
  return <path className="pen" d="M80 122q16 9 32-7" />;
}
const MARKS = [
  null,
  <path key="e" className="pen" d="M54 62q12-9 24-3M112 59q12-6 24 3" />,
  <path key="e" className="blush" d="M44 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0M124 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0" />,
  <path key="e" className="blush jewels" d="M82 34l13-10 13 10-13 10zM70 45l9-7 9 7-9 7zM102 45l9-7 9 7-9 7z" />,
  <path key="e" className="freckles" d="M46 112h0M57 117h0M66 110h0M124 110h0M133 117h0M144 112h0" />,
];

const flower = (x: number, y: number, fill: string, heart: string) => (
  <g key={x}>{[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={x + 9 * Math.sin(i * 1.2566)} cy={y - 9 * Math.cos(i * 1.2566)} r="7.500" fill={fill} />)}<circle cx={x} cy={y} r="6" fill={heart} /></g>
);
const HATS = [
  null,
  <><path d="M40 43C40 3 64-16 95-16s55 19 55 59z" fill="#3056d3" /><path d="M95-16q-15 24-15 57h30q0-33-15-57z" fill="#4a70ec" /><circle cx="95" cy="-16" r="5.500" fill="#ffc83d" /><path d="M36 41q58-15 116-1 32 4 40 18-76-13-156-3-8-9 0-14z" fill="#223f9f" /></>,
  <><circle cx="95" cy="-18" r="14" fill="#fff" /><path d="M32 42C32-2 58-16 95-16s63 14 63 58z" fill="#dd4457" /><path d="M66-9l-9 42M95-14v46M124-9l9 42" fill="none" stroke="#b92f42" strokeWidth="6" strokeLinecap="round" /><rect x="22" y="29" width="146" height="24" rx="12" fill="#fff" /></>,
  <g transform="rotate(-7 95 30)"><path d="M46 28C38-10 66-22 98-21s54 14 46 49z" fill="#c19a6b" /><path d="M64-3q30-12 62 1" fill="none" stroke="#a98254" strokeWidth="5" strokeLinecap="round" /><path d="M40 22q55-15 110 0c17 5 17 27 0 26q-55-11-110 0c-17 1-17-21 0-26z" fill="#8f6a43" /><path d="M42 33q53-13 106 0" fill="none" stroke="#b08a5e" strokeWidth="5" strokeLinecap="round" /></g>,
  <><path fillRule="evenodd" d={`${BODY}M27 100a68 55 0 1 0 136 0a68 55 0 1 0-136 0z`} fill="#c9447a" stroke="#c9447a" strokeWidth="9" strokeLinejoin="round" /><path d="M34 148q42 30 92 16M60 20q36-16 72 4" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="5" strokeLinecap="round" /></>,
  <><path d="M42 48L32-2l31 19L95-18l32 35 31-19-10 50q-53-11-106 0z" fill="#ffc83d" /><circle cx="95" cy="25" r="8" fill="#dd4457" /><circle cx="65" cy="31" r="5.500" fill="#3056d3" /><circle cx="125" cy="31" r="5.500" fill="#3056d3" /></>,
  <><path d="M95-32L138 41q-43 13-86 0z" fill="#7b52d6" /><path d="M78-2l33 0 11 20H67z" fill="#ffc83d" /><circle cx="95" cy="-26" r="10" fill="#ff8f8a" /><path d="M78 32h0M95 30h0M112 32h0" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" /></>,
  <><path d="M22 47Q95-22 168 47" fill="none" stroke="#2f8f5b" strokeWidth="9" strokeLinecap="round" />{flower(30, 41, '#ff8f8a', '#ffc83d')}{flower(60, 20, '#fff', '#ffc83d')}{flower(95, 11, '#dd4457', '#ffe29a')}{flower(130, 20, '#fff', '#ffc83d')}{flower(160, 41, '#ff8f8a', '#ffc83d')}</>,
  <><path d="M14 84C2-34 188-34 176 84" fill="none" stroke="#46528a" strokeWidth="13" strokeLinecap="round" /><rect x="-5" y="66" width="30" height="52" rx="14" fill="#46528a" /><rect x="165" y="66" width="30" height="52" rx="14" fill="#46528a" /><path d="M6 82v20M184 82v20" fill="none" stroke="#ffc83d" strokeWidth="6" strokeLinecap="round" /></>,
  <><path d="M50 12v32q45 16 90 0V12z" fill="#33407a" /><path d="M95-26L176 5 95 35 14 5z" fill="#4d5a98" /><path d="M95 5L156 15v26" fill="none" stroke="#ffc83d" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="156" cy="45" r="7" fill="#ffc83d" /></>,
];

const One = ({ look, className = '' }: { look: Look; className?: string }) => (
  <g className={`${className}${look.hat ? ' hatted' : ''}`}>
    <path className="body" d={BODY} />
    {MARKS[look.mark]}
    <Eyes kind={look.eyes} />
    <g className="mouth"><Mouth kind={look.mouth} /></g>
    <path className="nap-mouth pen" d="M88 120h14" />
    {HATS[look.hat]}
  </g>
);
/** group: teen saathi aik sath. */
export const Character = memo(function Character({ seed, group, look }: { seed: string; group?: boolean; look?: Look | null }) {
  const [left, right, lead] = trio(seed);
  return (
    <svg viewBox="0 0 190.2 180.9" aria-hidden="true">
      {group ? <><One look={left} className="pal left" /><One look={right} className="pal right" /><One look={lead} className="lead" /></> : <One look={look ?? born(seed)} />}
      <path className="zzz" d="M136 30h15l-15 17h15M161 6h12l-12 13h12" />
    </svg>
  );
});
