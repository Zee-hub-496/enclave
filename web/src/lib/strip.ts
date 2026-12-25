// Asli photo bhejte waqt us mein chhupi baatein nikalna: jagah (GPS), phone ka naam, waqt, photo ke peeche lagi video. Tasveer ka aik nuqta bhi nahi badalta.
// null: yeh shakal hum nahi pehchante, ya file adhoori hai. Tab bhejne wala use dobara bana kar bhejta hai.
const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Exif mein se sirf yeh ke photo kis rukh hai (1-8). */
function turned(b: Uint8Array) {
  if (text(b, 0, 4) !== 'Exif' || b.length < 14) return 1;
  const v = new DataView(b.buffer, b.byteOffset + 6, b.length - 6);
  const little = v.getUint16(0) === 0x4949;
  const dir = v.getUint32(4, little);
  if (dir + 2 > v.byteLength) return 1;
  for (let i = 0, n = v.getUint16(dir, little); i < n; i++) {
    const at = dir + 2 + i * 12;
    if (at + 12 > v.byteLength) break;
    if (v.getUint16(at, little) === 0x112) { const way = v.getUint16(at + 8, little); return way >= 1 && way <= 8 ? way : 1; }
  }
  return 1;
}
const turnedMark = (way: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0, 0, 0, 0, 0]);

function jpeg(b: Uint8Array) {
  const keep: Uint8Array[] = [];
  let way = 1;
  let at = 2;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return null;
    const kind = b[at + 1]!;
    if (kind === 0xff) { at++; continue; } // bharti ka byte
    if (kind === 0xd9) { // tasveer khatam: is ke baad jo ho (motion photo ki video) woh nahi jata
      return join([b.subarray(0, 2), ...(way > 1 ? [turnedMark(way)] : []), ...keep, b.subarray(at, at + 2)]);
    }
    if (at + 4 > b.length) return null;
    const size = b[at + 2]! * 256 + b[at + 3]!;
    let end = at + 2 + size;
    if (size < 2 || end > b.length) return null;
    const inside = b.subarray(at + 4, end);
    if (kind === 0xda) while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1]! >= 0xd0 && b[end + 1]! <= 0xd7))) end++;
    if (kind === 0xe1 && text(inside, 0, 4) === 'Exif') way = turned(inside);
    const app = kind >= 0xe0 && kind <= 0xef;
    // Rakhte hain: JFIF, rang ki pehchan (ICC), Adobe. Baqi sab nishan aur likhai nahi.
    const needed = kind === 0xe0 || kind === 0xee || (kind === 0xe2 && text(inside, 0, 11) === 'ICC_PROFILE');
    if (kind !== 0xfe && (!app || needed)) keep.push(b.subarray(at, end));
    at = end;
  }
  return null;
}
function png(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  const keep = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + v.getUint32(at);
    const kind = text(b, at + 4, 4);
    if (end > b.length) return null;
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(kind)) keep.push(b.subarray(at, end));
    if (kind === 'IEND') return join(keep);
    at = end;
  }
  return null;
}
function webp(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  const keep = [b.slice(0, 12)];
  const last = Math.min(b.length, 8 + v.getUint32(4, true));
  for (let at = 12; at + 8 <= last;) {
    const size = v.getUint32(at + 4, true);
    const kind = text(b, at, 4);
    if (at + 8 + size > last) return null;
    const end = Math.min(last, at + 8 + size + (size % 2));
    const part = b.slice(at, end);
    if (kind === 'VP8X') part[8]! &= ~0b1100; // "Exif aur XMP hain" wale nishan
    if (kind !== 'EXIF' && kind !== 'XMP ') keep.push(part);
    at = end;
  }
  const out = join(keep);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return keep.length > 1 ? out : null;
}
export function strip(b: Uint8Array): { bytes: Uint8Array; type: string } | null {
  const [bytes, type] = b[0] === 0xff && b[1] === 0xd8 ? [jpeg(b), 'image/jpeg']
    : text(b, 0, 8) === '\x89PNG\r\n\x1a\n' ? [png(b), 'image/png']
      : text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP' ? [webp(b), 'image/webp'] : [null, ''];
  return bytes && { bytes, type };
}
