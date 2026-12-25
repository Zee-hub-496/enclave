// Settings > Storage: kaun si cheezein chat mein khud utarni hain.
import { AUTO_KINDS, type AutoKind } from '../lib/auto';
import { setAuto } from '../state/auto';
import { useApp } from '../state/store';
import { Button, Icon, type IconName } from '../ui/basics';

const KINDS: Record<AutoKind, [IconName, string]> = {
  photos: ['photo', 'Photos'],
  videos: ['video', 'Videos'],
  voice: ['mic', 'Voice notes'],
  files: ['file', 'Documents and other files'],
};

export function AutoDownload() {
  const auto = useApp((s) => s.auto);
  const less = useApp((s) => s.lessData);
  return (
    <div id="auto-download" className="lines">
      <h3>Download automatically</h3>
      {AUTO_KINDS.map((kind) => (
        <Button key={kind} id={`auto-${kind}`} className="line" role="switch" aria-checked={auto[kind]} disabled={less} onClick={() => setAuto(kind, !auto[kind])}>
          <Icon name={KINDS[kind][0]} /><span>{KINDS[kind][1]}</span><i className="switch" /></Button>
      ))}
      <p className="hint privacy-note">{less
        ? 'Paused, because "Use less data" is on. Turn it off to choose.'
        : 'What is switched off loads only when you tap it. This applies to the chats you open, and to this device only. View-once photos never load by themselves.'}</p>
    </div>
  );
}
