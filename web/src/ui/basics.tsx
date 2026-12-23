import type { ComponentProps, ReactNode } from 'react';
import { hue, initials } from '../lib/format';
import { photoUrl } from '../lib/media';
import { directId, type Status } from '../state/select';
import { useApp, useMe } from '../state/store';

export type IconName = 'back' | 'send' | 'down' | 'close' | 'add' | 'group' | 'smile' | 'clip' | 'mic' | 'bin' | 'play' | 'pause' | 'file' | 'mute'
  | 'clock' | 'one' | 'two' | 'search' | 'inbox' | 'eye' | 'reply' | 'forward' | 'copy' | 'save' | 'edit' | 'photo' | 'camera' | 'video'
  | 'bell' | 'block' | 'shield' | 'exit' | 'flag' | 'minus' | 'lock' | 'pin' | 'sun' | 'settings';

export const Icon = ({ name, className }: { name: IconName; className?: string }) => (
  <svg className={className} aria-hidden="true"><use href={`#i-${name}`} /></svg>
);
export const Wordmark = () => <span className="wordmark">Enclave</span>;
export const Logo = ({ className = '' }: { className?: string }) => (
  <svg className={`logo ${className}`} viewBox="0 0 512 512" aria-hidden="true">
    <path className="wall" pathLength="1" d="M256 68L451.9 210.3L377.1 440.7L134.9 440.7L60.1 210.3zM118.9 229.4L171.2 390.7L340.8 390.7L393.1 229.4L256 129.8z" />
    <path className="word" d="M256 166.9L357.9 240.9L319 360.7L193 360.7L154.1 240.9z" />
  </svg>
);

type ButtonProps = ComponentProps<'button'>;
export const Button = (props: ButtonProps) => <button type="button" {...props} />;
export const IconButton = ({ icon, label, className = '', ...rest }: ButtonProps & { icon: IconName; label: string }) => (
  <Button className={`icon ${className}`} aria-label={label} {...rest}><Icon name={icon} /></Button>
);
/** Settings aur info ki aik qataar. */
export const Line = ({ icon, children, note, danger, ...rest }: ButtonProps & { icon: IconName; note?: ReactNode; danger?: boolean }) => (
  <Button className={`line${danger ? ' danger' : ''}`} {...rest}><Icon name={icon} /><span>{children}</span>{note ? <small>{note}</small> : null}</Button>
);

export const STATUS: Record<Status, string> = { clock: 'Sending', one: 'Sent', two: 'Delivered', read: 'Seen' };
export const Tick = ({ status, fresh }: { status: Status; fresh?: boolean }) => (
  <svg className={`${status === 'read' ? 'read' : ''}${fresh ? ' fresh' : ''}`} role="img" aria-label={STATUS[status]}>
    <use href={`#i-${status === 'read' ? 'two' : status}`} />
  </svg>
);

/** Kaam kitna hua: paanch-kone ki deewar batti ki tarah bharti jati hai. part na ho to deewar khaali. */
export const Ring = ({ part = 0, children }: { part?: number; children: ReactNode }) => (
  <span className="ring">
    <svg viewBox="0 0 100 95.100" aria-hidden="true">
      <path d="M50 4.500L95.700 37.700L78.300 91.500H21.700L4.300 37.700z" />
      <path className="done" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - part} d="M50 4.500L95.700 37.700L78.300 91.500H21.700L4.300 37.700z" />
    </svg>
    <span>{children}</span>
  </span>
);

/** Har shakhs aur group imarat ka aik paanch-kona hissa hai. online = batti jali hui. */
export function Avatar({ name, photo, seed, className = '' }: { name: string; photo?: string | null; seed: string; className?: string }) {
  const url = photo ? photoUrl(photo) : undefined;
  return <span className={`avatar k${hue(seed)} ${className}`} aria-hidden="true">{url ? <img src={url} alt="" /> : initials(name)}</span>;
}

/** Contact ya ajnabi ki tasveer; rang woh hi jo us ki chat ka hai. */
export function Face({ username, name, className = 'small' }: { username: string; name: string; className?: string }) {
  const me = useMe();
  const photo = useApp((s) => (username === me.username ? me.photo : s.people.get(username)?.photo));
  return <Avatar name={name} photo={photo} seed={username === me.username ? username : directId(me.username, username)} className={className} />;
}
export const PersonLine = ({ person }: { person: { username: string; name: string } }) => (
  <div className="person">
    <Face username={person.username} name={person.name} />
    <span className="row-main"><strong className="cut" dir="auto">{person.name}</strong><small>@{person.username}</small></span>
  </div>
);
