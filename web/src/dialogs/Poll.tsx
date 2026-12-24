// Naya poll: sawal, do se das tak jawab, kitne chune ja sakte hain, aur kab band ho.
import { useState } from 'react';
import { localTime } from '../lib/format';
import { failure } from '../lib/net';
import { sendPoll } from '../state/outbox';
import { MAX_OPTIONS } from '../state/read';
import { set, useApp } from '../state/store';
import { Button, IconButton } from '../ui/basics';
import { Dialog } from '../ui/Dialog';
import { useForm } from '../ui/form';

const close = () => set({ poll: null });

export function PollMaker() {
  const chat = useApp((s) => s.poll);
  return (
    <Dialog id="poll-dialog" className="bottom" labelledby="poll-title" open={!!chat} onClose={close}>
      {chat && <PollForm chat={chat} />}
    </Dialog>
  );
}

function PollForm({ chat }: { chat: string }) {
  const [options, setOptions] = useState(['', '']);
  const { busy, error, onSubmit } = useForm(async ({ question = '', multi, closes = '' }) => {
    const ask = question.trim();
    const list = options.map((o) => o.trim()).filter(Boolean);
    if (!ask) throw failure('local', 'Write a question.');
    if (list.length < 2) throw failure('local', 'Add at least two answers.');
    if (new Set(list).size !== list.length) throw failure('local', 'Each answer must be different.');
    const end = closes ? new Date(closes).getTime() : undefined;
    if (end !== undefined && !(end >= Date.now() + 60_000 && end <= Date.now() + 30 * 86_400_000)) throw failure('bad_time');
    sendPoll(chat, ask, list, !!multi, end);
    close();
  });
  const change = (i: number, value: string) => setOptions((list) => list.map((o, j) => (j === i ? value : o)));
  return (
    <form id="poll-form" className="poll-form" noValidate onSubmit={onSubmit}>
      <h2 id="poll-title">New poll</h2>
      <label>Question <input name="question" maxLength={300} dir="auto" autoComplete="off" placeholder="For example: Where should we meet?" /></label>
      {options.map((o, i) => (
        <div key={i} className="poll-answer">
          <label>Answer {i + 1} <input value={o} maxLength={100} dir="auto" autoComplete="off" onChange={(e) => change(i, e.target.value)} /></label>
          {options.length > 2 && <IconButton icon="close" label={`Remove answer ${i + 1}`} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))} />}
        </div>
      ))}
      {options.length < MAX_OPTIONS && <Button className="quiet" onClick={() => setOptions((list) => [...list, ''])}>Add answer</Button>}
      <label className="check"><input type="checkbox" name="multi" />Allow more than one answer</label>
      <label>Closing time (optional) <input name="closes" type="datetime-local" min={localTime(Date.now())} /></label>
      {error}
      <div className="row"><button className="primary" disabled={busy}>Send poll</button><Button className="quiet" onClick={close}>Cancel</Button></div>
    </form>
  );
}
