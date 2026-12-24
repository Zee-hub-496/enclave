// QR code: link ko phone ka camera seedha khol leta hai. Tasveer yahin banti hai, kahin bheji nahi jati.
import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

export function QR({ text, label = 'QR code for the link' }: { text: string; label?: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M'); // 0: jitna chhota ho sake
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { size: n + 8, path: d }; // chaaron taraf 4 khane khali: scanner ke liye zaroori
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
