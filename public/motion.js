// Saari harkat (animations) yahan. Jis ne phone mein "reduce motion" chalaya ho us ke liye sab band.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => quiet.matches || document.hidden;
export const SPRING = 'cubic-bezier(.3, 1.45, .5, 1)';
export const GLIDE = 'cubic-bezier(.22, .9, .3, 1)';

export function move(el, frames, options) {
  if (calm() || !el?.animate) return null;
  return el.animate(frames, { duration: 300, easing: GLIDE, ...options });
}
const settled = (animation) => animation?.finished?.catch(() => {});

// Poori screen badalna: phone par chat andar/bahar khisakti hai, theme aur login daire mein khulte hain.
let turn = 0;
export function transition(kind, update, at) {
  let done = false;
  const run = () => { if (!done) { done = true; update(); } };
  if (!kind || calm() || !document.startViewTransition) { run(); return Promise.resolve(); }
  const root = document.documentElement;
  const mine = ++turn;
  root.dataset.turn = kind;
  if (at) {
    root.style.setProperty('--x', `${at.x}px`);
    root.style.setProperty('--y', `${at.y}px`);
  }
  const t = document.startViewTransition(run);
  setTimeout(run, 500); // screen ruki hui ho to bhi app na ruke
  t.ready.catch(() => {});
  t.finished.catch(() => {}).then(() => { if (turn === mine) delete root.dataset.turn; });
  return t.updateCallbackDone.catch(() => {});
}
export const centre = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

// List ki tarteeb badle to rows apni nayi jagah tak khisakti hain.
export function flip(parent, change) {
  if (calm()) return change();
  const before = new Map([...parent.children].map((el) => [el, el.getBoundingClientRect().top]));
  change();
  let n = 0;
  for (const el of parent.children) {
    const was = before.get(el);
    if (was === undefined) {
      if (n < 14) move(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: n * 32, fill: 'backwards' });
      n++;
      continue;
    }
    const by = was - el.getBoundingClientRect().top;
    if (by) move(el, [{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 380 });
  }
}

export function messageIn(el, mine) {
  move(el, [
    { opacity: 0, transform: mine ? 'translate(18px, 26px) scale(.72)' : 'translate(-14px, 18px) scale(.8)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 420, easing: SPRING });
}
export const messageOut = async (el) => settled(el?.isConnected && move(el, [
  { height: `${el.offsetHeight}px`, opacity: 1, transform: 'none' },
  { height: `${el.offsetHeight}px`, opacity: 0, transform: 'scale(.86)', offset: 0.5 },
  { height: 0, marginTop: 0, opacity: 0, transform: 'scale(.86)' },
], { duration: 300, fill: 'forwards' }));

// Sirf emoji wala message: woh emoji ur kar bikharte hain.
export function burst(el, emoji) {
  if (calm()) return;
  const layer = document.createElement('span');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  el.append(layer);
  const parts = [...emoji.matchAll(/\p{Extended_Pictographic}\uFE0F?/gu)].map((m) => m[0]);
  for (let i = 0; i < 10; i++) {
    const s = document.createElement('i');
    s.textContent = parts[i % parts.length];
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
export function zoom(img, from, back = false) {
  const to = img.getBoundingClientRect();
  if (!from?.width || !to.width || !img.naturalWidth) return Promise.resolve();
  const fit = Math.min(to.width / img.naturalWidth, to.height / img.naturalHeight);
  const [w, h] = [img.naturalWidth * fit, img.naturalHeight * fit];
  const scale = Math.max(from.width / w, from.height / h);
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  const small = { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.4 };
  const full = { transform: 'none', opacity: 1 };
  return Promise.resolve(settled(move(img, back ? [full, small] : [small, full], { duration: back ? 220 : 340 })));
}

// Message ko daayein khiskana = jawab dena.
export function onSwipe(el, sign, action) {
  let start = null;
  let by = 0;
  let icon = null;
  el.addEventListener('touchstart', (e) => {
    start = e.touches.length === 1 && !e.target.closest('.wave, video') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    by = 0;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x;
    if (!by && Math.abs(e.touches[0].clientY - start.y) > 10) { start = null; return; }
    if (dx < 12 && !by) return;
    if (!icon) { icon = sign(); el.append(icon); }
    const was = by;
    by = Math.max(0.1, Math.min(76, (dx - 12) * 0.62));
    el.style.transform = `translateX(${by}px)`;
    icon.style.opacity = Math.min(1, by / 48);
    icon.classList.toggle('ready', by > 48);
    if (by > 48 && was <= 48) navigator.vibrate?.(12);
  }, { passive: true });
  const end = (e) => {
    if (!start || !by) { start = null; return; }
    const go = e.type === 'touchend' && by > 48;
    move(el, [{ transform: `translateX(${by}px)` }, { transform: 'none' }], { duration: 320, easing: SPRING });
    el.style.transform = '';
    icon?.remove();
    icon = start = null;
    by = 0;
    if (go) action();
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

// ---------- chhoti ittila aur sawal: browser ke purane dabbon ki jagah ----------
const front = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  el.setAttribute('role', 'alert');
  front().append(el);
  const leave = () => Promise.resolve(settled(move(el, [{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, 16px) scale(.96)' }], { duration: 180 }))).then(() => el.remove());
  el.addEventListener('click', leave);
  setTimeout(leave, Math.max(3500, text.length * 75));
}
export function ask(text, yes, danger = true) {
  const box = document.getElementById('confirm');
  document.getElementById('confirm-text').textContent = text;
  const button = document.getElementById('confirm-yes');
  button.textContent = yes;
  button.classList.toggle('stop', danger);
  box.returnValue = '';
  box.showModal();
  return new Promise((resolve) => box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
}
