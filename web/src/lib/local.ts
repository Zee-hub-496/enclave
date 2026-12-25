// Is device par mehfooz cheezein. Naam "baithak" hi hain, taake purane users ka login aur data na tootay.
export const native = typeof window === 'undefined' ? undefined : window.BaithakAndroid;

const read = <T,>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

export interface Session { username: string; secretKey: string }
const KEY = 'baithak.session';
export const session = {
  get: () => read<Session | null>(KEY, null),
  set: (s: Session) => write(KEY, s),
  clear: () => localStorage.removeItem(KEY),
};

function perUser<T>(name: string) {
  const key = (user: string) => `baithak.${name}.${user}`;
  return {
    all: (user: string) => read<Record<string, T>>(key(user), {}),
    set(user: string, id: string, value: T | undefined) {
      const all = this.all(user);
      if (value === undefined) delete all[id]; else all[id] = value;
      write(key(user), all);
      return all;
    },
  };
}
export interface GroupInfo { owner: string; version: number; name: string; photo: string | null; members: string[]; admins?: string[]; about?: string }
export const pins = perUser<string>('pins');        // har dost ki pehli dafa dekhi hui key
export const groups = perUser<GroupInfo>('groups'); // group ki aakhri sahi maloomat, taake server purani wapas na de sake
export const muted = perUser<boolean>('muted');
export const front = perUser<number>('front');      // list ke shuru mein lagayi hui chats, aur kab lagayin
export const saved = perUser<number>('saved');      // jo files is device par utaar li hain, aur kab
/** Sitara lage message ki apni nakal, sirf meri key se lock. Server ko pata nahi chalta, aur message mit jaye tab bhi yahan rehta hai. */
export interface Star { chat: string; id: number; from: string; ts: number; at: number; box: string; key: string }
export const stars = perUser<Star>('stars');
export const archived = perUser<number>('archived'); // list se hati hui chats, aur kab
export const removed = perUser<number>('removed');   // mitayi hui chats: us waqt ka aakhri message id. Naya aaye to wapas
export const marked = perUser<number>('marked');     // "na parha" ka nishan, aur kab
export const verified = perUser<string>('verified'); // jis dost ka security number maine milaya: us waqt ki uski key
export const nicknames = perUser<string>('nicknames'); // apne rakhe hue naam, sirf mujhe dikhte hain
export const wallpapers = perUser<string>('wallpapers'); // har chat ka parda
export const wallSeen = perUser<number>('wallSeen');   // har deewar par aakhri dekha hua note
export const storyHidden = perUser<true>('storyHidden'); // jin contacts ko meri stories nahi jatin
/** Kisi message ki yaad dihani. Sirf is device par, aur app khuli ho tab. */
export interface Reminder { chat: string; at: number; text: string }
export const reminders = perUser<Reminder>('reminders'); // cid ke hisaab se

/** App ka taala: PIN ka hash, is device par. Yeh parda hai, encryption nahi. */
export interface Lock { salt: string; hash: string }
const LOCK = 'baithak.lock';
export const appLock = {
  get: () => (typeof window === 'undefined' ? null : read<Lock | null>(LOCK, null)),
  set: (l: Lock) => write(LOCK, l),
  clear: () => localStorage.removeItem(LOCK),
};

/** List ke upar apne khane: Family, Uni, Work. */
export interface Folder { name: string; at: number; chats: string[] }
export const folders = perUser<Folder>('folders');

const SPEED = 'baithak.speed';
export const SPEEDS = [1, 1.5, 2];
export const voiceSpeed = {
  get: () => (typeof window === 'undefined' ? 1 : SPEEDS.find((s) => s === read<number>(SPEED, 1)) ?? 1),
  set: (speed: number) => write(SPEED, speed),
};

const LESS = 'baithak.lessData';
/** Kam data: photos dabane par hi aati hain. Khud na chuna ho to browser ki apni "save data" setting. */
export const lessData = {
  get: () => typeof window !== 'undefined' && read<boolean>(LESS, !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData),
  set: (on: boolean) => write(LESS, on),
};

const QUALITY = 'baithak.quality';
/** Photo kitni bari jaye. original: jaisi hai waisi, sirf chhupi baatein (jagah waghera) nikal kar. */
export const QUALITIES = ['saver', 'standard', 'high', 'original'] as const;
export type Quality = (typeof QUALITIES)[number];
/** Video bhi isi chunao par chalti hai: yeh do 1080p, baqi 720p. */
export const sharp = (q: Quality) => q === 'high' || q === 'original';
export const photoQuality = {
  get: (): Quality => (typeof window === 'undefined' ? 'standard' : QUALITIES.find((q) => q === read<string>(QUALITY, 'standard')) ?? 'standard'),
  set: (q: Quality) => write(QUALITY, q),
};

const COMPACT = 'baithak.compact';
/** Chhoti qataaron wali chat list, bare chehron ki jagah. */
export const compactList = {
  get: () => typeof window !== 'undefined' && read<boolean>(COMPACT, false),
  set: (on: boolean) => write(COMPACT, on),
};

const SNOW = 'baithak.snow';
/** Sardiyon mein home par barf. */
export const snowfall = {
  get: () => typeof window === 'undefined' || read<boolean>(SNOW, true),
  set: (on: boolean) => write(SNOW, on),
};

const STARS = 'baithak.stars';
/** Dark mode mein home par tare. */
export const starry = {
  get: () => typeof window === 'undefined' || read<boolean>(STARS, true),
  set: (on: boolean) => write(STARS, on),
};

export const recentEmoji = {
  get: () => read<string[]>('baithak.emoji', []),
  add: (e: string) => write('baithak.emoji', [e, ...recentEmoji.get().filter((x) => x !== e)].slice(0, 16)),
};
