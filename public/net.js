// Server se baat cheet.
const ERRORS = {
  bad_invite: 'Yeh invite code ghalat hai ya khatam ho chuka hai.',
  bad_username: 'Username 3 se 20 characters ka ho: a-z, 0-9 aur _',
  bad_name: 'Naam likhein.',
  username_taken: 'Yeh username kisi aur ne le liya hai.',
  bad_login: 'Username ya password ghalat hai.',
  too_many: 'Bohat zyada koshishein ho gayin. Thori dair baad dobara try karein.',
  too_big: 'Yeh file bohat bari hai.',
  storage_full: 'Server par jagah khatam ho gayi hai. Admin ko batayein.',
  offline: 'Server se rabta nahi ho raha. Internet check karein.',
};
export const errorText = (e) => (e.code === 'local' ? e.message : ERRORS[e.code] ?? 'Kuch ghalat ho gaya. Dobara try karein.');
export const failure = (code, message = code) => Object.assign(new Error(message), { code });

export async function api(path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, body && {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw failure('offline');
  }
  const data = await res.json().catch(() => ({ error: 'server' }));
  if (!res.ok) throw failure(data.error);
  return data;
}

// fetch upload ki progress nahi batata, is liye XHR.
export function upload(chat, bytes, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/file?chat=${encodeURIComponent(chat)}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => onProgress(e.loaded / e.total);
    xhr.onerror = () => reject(failure('offline'));
    xhr.onload = () => (xhr.status === 200 ? resolve(xhr.response.id) : reject(failure(xhr.response?.error ?? 'server')));
    xhr.send(bytes);
  });
}

export async function download(id) {
  let res;
  try { res = await fetch(`/api/file?id=${id}`); } catch { throw failure('offline'); }
  if (!res.ok) throw failure('no_file');
  return new Uint8Array(await res.arrayBuffer());
}
