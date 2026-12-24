// Stickers ke naam. Message mein sirf naam jata hai; tasveer har device par pehle se hai (ui/Sticker.tsx).
export const STICKERS = {
  hello: 'Hello', love: 'Love', laugh: 'Laughing', cry: 'Crying', angry: 'Angry', shock: 'Shocked', cool: 'Cool', sleep: 'Sleepy',
  party: 'Party', thumbs: 'Thumbs up', chai: 'Chai', think: 'Thinking', yes: 'Yes', no: 'No', heart: 'Heart', sorry: 'Sorry',
} as const;
export type StickerId = keyof typeof STICKERS;
export const isSticker = (v: unknown): v is StickerId => typeof v === 'string' && Object.hasOwn(STICKERS, v);
