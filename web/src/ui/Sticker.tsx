import { memo, type ReactNode } from 'react';
import { STICKERS, type StickerId } from '../lib/stickers';
import { BODY } from './shape';

// Enclave ke kirdaar, har ek apne mood mein. Sab yahin bante hain: na koi file utarti hai, na server ko pata chalta hai kaunsa bheja.
const INK = '#1e2547';
const pen = { fill: 'none', stroke: INK, strokeWidth: 6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const HEART = 'M0 9C-4-3-20-2-17 11C-15 20-5 25 0 31C5 25 15 20 17 11C20-2 4-3 0 9z';

const eyes = (r = 11) => <>{[66, 124].map((x) => <g key={x}><circle cx={x} cy="88" r={r} /><circle cx={x + 3.5} cy="84.5" r="3.4" fill="#fff" /></g>)}</>;
const wide = <>{[66, 124].map((x) => <g key={x}><circle cx={x} cy="86" r="19" fill="#fff" /><circle cx={x} cy="86" r="8" /></g>)}</>;
const shut = <path {...pen} d="M54 86q12 11 24 0M112 86q12 11 24 0" />;
const glad = <path {...pen} d="M54 92q12-15 24 0M112 92q12-15 24 0" />;
const smile = <path {...pen} d="M77 117q18 19 36 0" />;
const laugh = <><path d="M72 111h46q-2 31-23 31t-23-31z" /><path fill="#ff8f8a" d="M82 134q13-12 26 0q-5 8-13 8t-13-8z" /></>;
const frown = <path {...pen} d="M79 128q16-15 32 0" />;
const blush = <path fill="#fff" fillOpacity=".5" d="M42 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0M126 112a11 8 0 1 0 22 0a11 8 0 1 0-22 0" />;
const heart = (x: number, y: number, by: number, fill = '#e5405e') => <path fill={fill} transform={`translate(${x} ${y}) scale(${by})`} d={HEART} />;
const hand = (x: number, y: number, turn: number) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}><path fill="#ffc83d" stroke={INK} strokeWidth="5" strokeLinejoin="round" d="M-15 18V-2q0-5 5-5t5 5v-15q0-5 5-5t5 5v13q0-5 5-5t5 5v16q0 15-15 15t-15-9z" /></g>
);
/** Khula hua haath: ungliyan pehle siyahi se moti, phir peele rang se patli. */
const FINGERS = 'M-11 2L-15-15M-3 0L-5-21M5 0L6-20M12 4L16-12M-12 14L-23 5';
const palm = (
  <g transform="translate(168 72) rotate(14)" strokeLinecap="round">
    <path d={FINGERS} stroke={INK} strokeWidth="14" /><circle cy="11" r="19" fill={INK} />
    <path d={FINGERS} stroke="#ffc83d" strokeWidth="7" /><circle cy="11" r="15" fill="#ffc83d" />
  </g>
);

const LOOK: Record<StickerId, [body: string, face: ReactNode]> = {
  hello: ['#8fc7ff', <>{eyes()}{smile}{blush}{palm}<path {...pen} strokeWidth="5" d="M186 30q9 7 11 18M141 34q4-9 12-14" /></>],
  love: ['#ffb3c1', <>{heart(66, 72, 1)}{heart(124, 72, 1)}{laugh}{heart(166, 22, 0.7)}{heart(22, 40, 0.5)}</>],
  laugh: ['#ffd66b', <>{glad}{laugh}<path fill="#5db7f5" d="M40 96q-15 14-9 24t18 1q4-9-9-25zM150 96q15 14 9 24t-18 1q-4-9 9-25z" /></>],
  cry: ['#a9c4ff', <>{shut}{frown}<path fill="#5db7f5" d="M58 97h15v40q-7 9-15 0zM117 97h15v40q-8 9-15 0z" /></>],
  angry: ['#ff9b85', <>{eyes(10)}<path {...pen} strokeWidth="8" d="M48 66l28 12M142 66l-28 12" />{frown}<path {...pen} stroke="#c43645" d="M146 22v13h13M168 22v13h-13M146 57V44h13M168 57V44h-13" /></>],
  shock: ['#c8b6ff', <>{wide}<path {...pen} d="M50 55q14-10 28-4M112 51q14-6 28 4" /><ellipse cx="95" cy="128" rx="13" ry="17" /></>],
  cool: ['#7fdcc6', <><path d="M38 74h114l-4 20q-3 15-19 15t-20-15l-2-9H83l-2 9q-4 15-20 15T42 94z" /><path {...pen} stroke="#fff" strokeWidth="5" d="M55 82l-5 12M120 82l-5 12" /><path {...pen} d="M80 126q18 11 34-6" /></>],
  sleep: ['#b9c6e8', <>{shut}<ellipse cx="95" cy="122" rx="9" ry="7" /><path {...pen} stroke="#3056d3" d="M134 34h18l-18 20h18M164 4h14l-14 16h14" /></>],
  party: ['#ffc2e2', <>{glad}{laugh}<path fill="#3056d3" stroke={INK} strokeWidth="5" strokeLinejoin="round" d="M95-14L122 40Q95 50 68 40z" /><path {...pen} stroke="#ffc83d" d="M82 14l24 8M76 29l38 8" /><circle cx="95" cy="-14" r="8" fill="#ffc83d" /><path fill="#e5405e" d="M20 24l12 4-8 9zM168 60l12-3-4 12z" /><path fill="#0f9d83" d="M158 18l11 7-11 6zM10 66l10-5 1 11z" /></>],
  thumbs: ['#9be3a5', <>{eyes()}{smile}<path fill="#ffc83d" stroke={INK} strokeWidth="5" strokeLinejoin="round" d="M142 124h12l9-27q11 0 10 12l-2 11h16q8 0 7 8l-4 26q-1 8-9 8h-39z" /></>],
  chai: ['#ffcf9f', <>{glad}{smile}{blush}<path fill="#fff" stroke={INK} strokeWidth="5" strokeLinejoin="round" d="M128 122h46l-5 40q-1 7-8 7h-20q-7 0-8-7z" /><path fill="#b5703c" d="M132.500 130h37l-1.500 11h-34z" /><path {...pen} strokeWidth="5" d="M173 130q18-2 16 11t-19 12" /><path {...pen} stroke="#8a93b5" strokeWidth="4.500" d="M142 111q-6-8 0-15t0-14M158 111q-6-8 0-15t0-14" /></>],
  think: ['#ffe08a', <>{eyes(10)}<path {...pen} d="M52 64q14-8 26 0M112 58q14-10 28 0" /><path {...pen} d="M82 124q14-6 28 2" /><circle cx="150" cy="32" r="6" fill="#8a93b5" /><circle cx="166" cy="14" r="9" fill="#8a93b5" />{hand(70, 152, 24)}</>],
  yes: ['#a8e6b0', <>{glad}{smile}<circle cx="154" cy="140" r="28" fill="#0b8f5a" stroke="#fff" strokeWidth="5" /><path {...pen} stroke="#fff" strokeWidth="8" d="M141 141l9 10 18-21" /></>],
  no: ['#ffaea8', <>{shut}{frown}<circle cx="154" cy="140" r="28" fill="#c43645" stroke="#fff" strokeWidth="5" /><path {...pen} stroke="#fff" strokeWidth="8" d="M144 130l20 20M164 130l-20 20" /></>],
  heart: ['#ffd0da', <>{glad}{smile}{blush}<g stroke={INK} strokeWidth="2.200" strokeLinejoin="round">{heart(95, 118, 2)}</g></>],
  sorry: ['#c9d3ee', <><circle cx="66" cy="90" r="16" /><circle cx="124" cy="90" r="16" /><circle cx="71" cy="84" r="6" fill="#fff" /><circle cx="129" cy="84" r="6" fill="#fff" /><circle cx="61" cy="96" r="3" fill="#fff" /><circle cx="119" cy="96" r="3" fill="#fff" /><path {...pen} d="M50 64l22-7M140 64l-22-7M86 124q9-8 18 0" />{blush}</>],
};

export const Sticker = memo(function Sticker({ id }: { id: StickerId }) {
  const [body, face] = LOOK[id];
  return <svg className="sticker" viewBox="-6 -24 210 212" role="img" aria-label={`${STICKERS[id]} sticker`}><path d={BODY} fill={body} />{face}</svg>;
});
