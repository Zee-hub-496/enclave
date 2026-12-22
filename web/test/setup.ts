import sodium from 'libsodium-wrappers-sumo';

// Browser mein yeh /vendor/ se aati hai.
await sodium.ready;
Object.assign(globalThis, { sodium });
