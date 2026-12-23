import { flushSync } from 'react-dom';

// Saari harkat (animations) yahan. Jis ne phone mein "reduce motion" chalaya ho us ke liye sab band.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => quiet.matches || document.hidden;
export const SPRING = 'cubic-bezier(.25, 1.18, .4, 1)';
export const GLIDE = 'cubic-bezier(.22, .9, .3, 1)';

export function move(el: HTMLElement | null | undefined, frames: Keyframe[], options?: KeyframeAnimationOptions) {
  if (!el || calm()) return null;
  return el.animate(frames, { duration: 300, easing: GLIDE, ...options });
}
const settled = (animation: Animation | null) => animation?.finished?.catch(() => {});

// Poori screen badalna: phone par chat andar/bahar khisakti hai, theme aur login daire mein khulte hain.
let turn = 0;
export type Turn = 'into' | 'back' | 'open' | 'fade';
export interface Spot { x: number; y: number }
/** Mehrab ka khaka, logo wala hi. */
const arch = (x: number, y: number, w: number, h: number) => {
  const p = (u: number, v: number) => `${(x + u * w).toFixed(1)} ${(y + v * h).toFixed(1)}`;
  return `path("M${p(0, 1)}L${p(0, 0.5375)}C${p(0, 0.281)} ${p(0.229, 0.1125)} ${p(0.5, 0)}C${p(0.771, 0.1125)} ${p(1, 0.281)} ${p(1, 0.5375)}L${p(1, 1)}Z")`;
};
/** door: jis khirki se andar jana ya bahar aana hai. Bahar aate waqt woh screen badalne ke baad hi milti hai. */
export function transition(kind: Turn | null, update: () => void, at?: Spot | null, door?: () => Element | null): Promise<unknown> {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    flushSync(update); // naya screen isi waqt banna chahiye, browser us ki tasveer leta hai
  };
  if (!kind || calm() || !document.startViewTransition) { run(); return Promise.resolve(); }
  const root = document.documentElement;
  const mine = ++turn;
  root.dataset.turn = kind;
  if (at) {
    root.style.setProperty('--x', `${at.x}px`);
    root.style.setProperty('--y', `${at.y}px`);
  }
  const from = kind === 'into' ? door?.() : null;
  let hole = from?.getBoundingClientRect();
  // Computer par khirkiyan sath hi rehti hain: wahan khirki aur kamra aik hi cheez hain jo jagah badalti hai (style.css mein "room").
  const beside = !onPhone() && (kind === 'back' || !!from?.matches('.avatar'));
  const room = (el?: Element | null) => {
    for (const old of document.querySelectorAll<HTMLElement>('.chat, .avatar')) if (old.style.viewTransitionName) old.style.viewTransitionName = '';
    if (el) (el as HTMLElement).style.viewTransitionName = 'room';
  };
  if (beside) room(kind === 'into' ? from : document.querySelector('.chat'));
  const t = document.startViewTransition(() => {
    run();
    if (beside) room(kind === 'into' ? document.querySelector('.chat') : door?.());
  });
  root.toggleAttribute('data-beside', beside);
  if (!beside && (kind === 'into' || kind === 'back')) void t.ready.then(() => {
    if (kind === 'back') hole = door?.()?.getBoundingClientRect();
    const [w, h] = [innerWidth, innerHeight];
    if (!hole?.width || hole.bottom < 0 || hole.top > h) hole = new DOMRect(w * 0.3, h * 0.35, w * 0.4, h * 0.3);
    const [small, full] = [arch(hole.x, hole.y, hole.width, hole.height), arch(-w, -2 * h, 3 * w, 4 * h)];
    root.animate({ clipPath: kind === 'into' ? [small, full] : [full, small] }, {
      duration: kind === 'into' ? 520 : 420, easing: kind === 'into' ? 'cubic-bezier(.6, 0, .15, 1)' : 'cubic-bezier(.5, 0, .1, 1)', fill: 'both',
      pseudoElement: `::view-transition-${kind === 'into' ? 'new' : 'old'}(root)`,
    });
  }, () => {});
  setTimeout(run, 500); // screen ruki hui ho to bhi app na ruke
  t.ready.catch(() => {});
  t.finished.catch(() => {}).then(() => { if (turn !== mine) return; delete root.dataset.turn; room(); });
  return t.updateCallbackDone.catch(() => {});
}
export const centre = (el: Element): Spot => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

export function messageIn(el: HTMLElement, mine: boolean) {
  move(el, [
    { opacity: 0, transform: mine ? 'translateY(56px)' : 'translateX(-28px)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 380 });
}
export const messageOut = async (el?: HTMLElement | null) => settled(!el?.isConnected ? null : move(el, [
  { height: `${el.offsetHeight}px`, opacity: 1, transform: 'none' },
  { height: `${el.offsetHeight}px`, opacity: 0, transform: 'scale(.86)', offset: 0.5 },
  { height: '0', marginTop: '0', opacity: 0, transform: 'scale(.86)' },
], { duration: 300, fill: 'forwards' }));

// Sirf emoji wala message: woh emoji ur kar bikharte hain.
export function burst(el: HTMLElement, emoji: string) {
  if (calm()) return;
  const layer = document.createElement('span');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  el.append(layer);
  const parts = [...emoji.matchAll(/\p{Extended_Pictographic}\uFE0F?/gu)].map((m) => m[0]);
  for (let i = 0; i < 10; i++) {
    const s = document.createElement('i');
    s.textContent = parts[i % parts.length] ?? '';
    layer.append(s);
    const angle = -Math.PI / 2 + (i - 4.5) * 0.27;
    const far = 90 + Math.random() * 90;
    const [x, y] = [Math.cos(angle) * far, Math.sin(angle) * far];
    s.animate([
      { opacity: 0, transform: 'scale(.3)' },
      { opacity: 1, transform: `translate(${x * 0.75}px, ${y}px) scale(1) rotate(${x / 3}deg)`, offset: 0.45 },
      { opacity: 0, transform: `translate(${x}px, ${y * 0.4 + 40}px) scale(.7) rotate(${x}deg)` },
    ], { duration: 1100 + Math.random() * 400, delay: 120, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'both' });
  }
  setTimeout(() => layer.remove(), 1800);
}

// Photo apni jagah se bari ho kar khulti hai, aur wahin wapas jati hai.
export function zoom(img: HTMLImageElement, from?: DOMRect | null, back = false): Promise<unknown> {
  const to = img.getBoundingClientRect();
  if (!from?.width || !to.width || !img.naturalWidth) return Promise.resolve();
  const fit = Math.min(to.width / img.naturalWidth, to.height / img.naturalHeight);
  const [w, h] = [img.naturalWidth * fit, img.naturalHeight * fit];
  const scale = Math.max(from.width / w, from.height / h);
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  const small: Keyframe = { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.4 };
  const full: Keyframe = { transform: 'none', opacity: 1 };
  return Promise.resolve(settled(move(img, back ? [full, small] : [small, full], { duration: back ? 220 : 340 })));
}

// Message ko daayein khiskana = jawab dena.
export function onSwipe(el: HTMLElement, sign: () => HTMLElement, action: () => void, signal: AbortSignal) {
  let start: Spot | null = null;
  let by = 0;
  let icon: HTMLElement | null = null;
  el.addEventListener('touchstart', (e) => {
    const t = e.touches[0]!;
    start = e.touches.length === 1 && !(e.target as Element).closest('.wave, video') ? { x: t.clientX, y: t.clientY } : null;
    by = 0;
  }, { passive: true, signal });
  el.addEventListener('touchmove', (e) => {
    if (!start) return;
    const t = e.touches[0]!;
    const dx = t.clientX - start.x;
    if (!by && Math.abs(t.clientY - start.y) > 10) { start = null; return; }
    if (dx < 12 && !by) return;
    if (!icon) { icon = sign(); el.append(icon); }
    const was = by;
    by = Math.max(0.1, Math.min(76, (dx - 12) * 0.62));
    el.style.transform = `translateX(${by}px)`;
    icon.style.opacity = String(Math.min(1, by / 48));
    icon.classList.toggle('ready', by > 48);
    if (by > 48 && was <= 48) navigator.vibrate?.(12);
  }, { passive: true, signal });
  const end = (e: TouchEvent) => {
    if (!start || !by) { start = null; return; }
    const go = e.type === 'touchend' && by > 48;
    move(el, [{ transform: `translateX(${by}px)` }, { transform: 'none' }], { duration: 320, easing: SPRING });
    el.style.transform = '';
    icon?.remove();
    icon = start = null;
    by = 0;
    if (go) action();
  };
  el.addEventListener('touchend', end, { signal });
  el.addEventListener('touchcancel', end, { signal });
}

// Chhoti ittila. Khule dialog ke andar lagti hai, warna us ke peeche chhup jati.
const front = () => [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1) ?? document.body;
export function toast(text: string) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  el.setAttribute('role', 'alert');
  front().append(el);
  const leave = () => Promise.resolve(settled(move(el, [{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, 16px) scale(.96)' }], { duration: 180 }))).then(() => el.remove());
  el.addEventListener('click', leave);
  setTimeout(leave, Math.max(3500, text.length * 75));
}

/** Dair tak dabana ya right-click. e sirf right-click par hota hai. */
export function onLongPress(el: HTMLElement, action: (e?: MouseEvent) => void, signal: AbortSignal) {
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  el.addEventListener('touchstart', () => { timer = window.setTimeout(() => { navigator.vibrate?.(15); action(); }, 450); }, { passive: true, signal });
  for (const e of ['touchend', 'touchmove', 'touchcancel']) el.addEventListener(e, cancel, { passive: true, signal });
  el.addEventListener('contextmenu', (e) => {
    if ((e.target as Element).closest('a')) return;
    e.preventDefault();
    cancel();
    if (!document.querySelector('dialog[open]')) action(e);
  }, { signal });
}

export const onPhone = () => matchMedia('(max-width: 760px)').matches;
export const hasMouse = () => matchMedia('(pointer: fine)').matches;
