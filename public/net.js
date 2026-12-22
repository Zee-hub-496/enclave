// Server se baat cheet.
const ERRORS = {
  bad_invite: 'This invite is not valid or has expired.',
  bad_username: 'Usernames are 3 to 20 characters: a-z, 0-9 and _',
  bad_name: 'Enter a name.',
  username_taken: 'That username is already taken.',
  bad_login: 'Incorrect username or password.',
  too_many: 'Too many attempts. Please try again in a few minutes.',
  too_big: 'This file is too large.',
  storage_full: 'The server is out of storage. Please tell the admin.',
  offline: 'Cannot reach the server. Check your internet connection.',
};
export const errorText = (e) => (e.code === 'local' ? e.message : ERRORS[e.code] ?? 'Something went wrong. Please try again.');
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
