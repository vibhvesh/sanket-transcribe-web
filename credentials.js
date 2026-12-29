const KEY = 'sanket-transcribe-auth';

let current = { username: '', password: '' };

try {
  const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  if (saved && typeof saved.username === 'string' && typeof saved.password === 'string') {
    current = { username: saved.username, password: saved.password };
  }
} catch {
  // Storage may be disabled; keep credentials in memory only.
}

export function getCredentials() {
  return { ...current };
}

export function setCredentials(username, password) {
  current = { username, password };
  try {
    if (username || password) sessionStorage.setItem(KEY, JSON.stringify(current));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage may be disabled; keep credentials in memory only.
  }
}
