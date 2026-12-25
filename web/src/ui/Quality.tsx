import { QUALITIES, type Quality } from '../lib/local';

export const QUALITY_NAMES: Record<Quality, string> = { saver: 'Data saver', standard: 'Standard', high: 'High', original: 'Original' };
const ABOUT: Record<Quality, string> = {
  saver: 'Smallest size, good for slow internet. Videos in 720p.',
  standard: 'Clear on phones and small in size. Videos in 720p.',
  high: 'More detail for zooming in, and videos in 1080p. Takes more space.',
  original: 'The full photo, not compressed, and videos in 1080p. Takes the most space and data, for you and for everyone who opens it.',
};
export const QualityPicker = ({ value, onPick }: { value: Quality; onPick(q: Quality): void }) => (
  <>
    <fieldset className="segments quality"><legend>Photo and video quality</legend>
      {QUALITIES.map((q) => <label key={q}><input type="radio" name="quality" value={q} checked={value === q} onChange={() => onPick(q)} /><span>{QUALITY_NAMES[q]}</span></label>)}
    </fieldset>
    <p className="hint privacy-note">{ABOUT[value]} The location saved inside a photo is removed.</p>
  </>
);
