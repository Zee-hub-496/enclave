// Settings > About: yahan kaunsa version chal raha hai, GitHub par naya kaunsa hai, aur us mein kya hai.
import { useEffect, useState } from 'react';
import { shortVersion } from '../lib/format';
import { api, codeOf, errorText } from '../lib/net';
import { useMe } from '../state/store';
import type { About } from '../types';
import { Button, Icon, Logo, Wordmark, type IconName } from '../ui/basics';

const dateText = (ts: number) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const Out = ({ href, icon, children }: { href: string; icon: IconName; children: string }) => (
  <a className="line" href={href} target="_blank" rel="noopener noreferrer"><Icon name={icon} /><span>{children}</span><Icon name="back" className="out" /></a>
);

export function AboutPage() {
  const [about, setAbout] = useState<About | null>(null);
  const [error, setError] = useState('');
  const load = () => {
    setError('');
    api<About>('about').then(setAbout, (e: unknown) => setError(codeOf(e) === 'not_found' ? 'This server does not show its version yet.' : errorText(e)));
  };
  useEffect(load, []);
  return (
    <>
      <div className="about-head">
        <Logo /><Wordmark />
        <p id="about-version">{about ? `Version ${shortVersion(about.version)}` : error ? '' : 'Checking the version…'}</p>
      </div>
      {error && <div className="about-state" role="status"><p>{error}</p><Button className="quiet" onClick={load}>Try again</Button></div>}
      {about && <State about={about} />}
      {about && about.releases.length > 0 && (
        <section id="releases" className="lines">
          <h3>What's new</h3>
          {about.releases.map((r, i) => (
            <details key={r.version} className="release" open={!i}>
              <summary className="line"><span>Version {shortVersion(r.version)}</span><small>{dateText(r.date)}</small><Icon name="down" /></summary>
              {r.notes.map((n, k) => <div key={k}>{n.title && <h4 dir="auto">{n.title}</h4>}<ul>{n.lines.map((l, j) => <li key={j} dir="auto">{l}</li>)}</ul></div>)}
              {!r.notes.length && <p className="hint">No notes were written for this version.</p>}
            </details>
          ))}
        </section>
      )}
      {about && (
        <div className="lines">
          <Out href={about.repo} icon="book">Source code on GitHub</Out>
          <Out href={`${about.repo}/releases`} icon="list">All versions</Out>
          <Out href={`${about.repo}/issues`} icon="flag">Report a problem</Out>
        </div>
      )}
    </>
  );
}

function State({ about }: { about: About }) {
  const { isAdmin } = useMe();
  const newest = about.releases[0];
  if (about.update && newest) return (
    <div className="about-state new" role="status">
      <strong>Version {shortVersion(newest.version)} is available</strong>
      <p>{isAdmin ? 'To install it, run "sudo bash update.sh" on the server with the new files. With automatic updates on, it installs by itself.' : 'The person who runs this server can install it.'}</p>
    </div>
  );
  if (about.update === false) return <div className="about-state good" role="status"><strong><Icon name="one" />You have the latest version</strong></div>;
  return <div className="about-state" role="status"><p>{about.checking ? 'GitHub did not answer, so it is not known whether a newer version exists. Try again later.' : 'Checking for new versions is turned off on this server.'}</p></div>;
}
