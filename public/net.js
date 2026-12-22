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
  quota_full: 'You have used all of your file storage. Delete some files you sent and try again.',
  server_full: 'This server is not accepting new accounts right now.',
  no_user: 'No one was found with that username.',
  no_chat: 'You can only message people who are your contacts.',
  not_contact: 'You can only add your own contacts to a group.',
  too_many_contacts: 'The limit of 500 contacts has been reached.',
  bad_password: 'Incorrect password.',
  admin_stays: 'The admin account cannot be deleted.',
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
