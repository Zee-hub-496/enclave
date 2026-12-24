import { QUALITIES, type Quality } from '../lib/local';

export const QUALITY_NAMES: Record<Quality, string> = { saver: 'Data saver', standard: 'Standard', high: 'High', original: 'Original' };
const ABOUT: Record<Quality, string> = {
  saver: 'Smallest size. Good for slow internet.',
  standard: 'Clear on phones and small in size.',
  high: 'More detail for zooming in. Takes more space.',
  original: 'The full photo, not compressed. Takes the most space and data, for you and for everyone who opens it.',
};
export const QualityPicker = ({ value, onPick }: { value: Quality; onPick(q: Quality): void }) => (
  <>
    <fieldset className="segments quality"><legend>Photo quality</legend>
      {QUALITIES.map((q) => <label key={q}><input type="radio" name="quality" value={q} checked={value === q} onChange={() => onPick(q)} /><span>{QUALITY_NAMES[q]}</span></label>)}
    </fieldset>
    <p className="hint privacy-note">{ABOUT[value]} The location saved inside a photo is removed.</p>
  </>
);
