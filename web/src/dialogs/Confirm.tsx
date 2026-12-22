import { answered, useApp } from '../state/store';
import { Dialog } from '../ui/Dialog';

export function Confirm() {
  const q = useApp((s) => s.confirm);
  return (
    <Dialog id="confirm" className="confirm" labelledby="confirm-text" open={!!q} onClose={(value) => answered(value === 'yes')}>
      {q && (
        <form method="dialog">
          <p id="confirm-text">{q.text}</p>
          <div className="row"><button className="quiet" value="no">Cancel</button><button id="confirm-yes" className={`primary${q.danger ? ' stop' : ''}`} value="yes">{q.yes}</button></div>
        </form>
      )}
    </Dialog>
  );
}
