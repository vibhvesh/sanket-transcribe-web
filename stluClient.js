import { CONFIG } from './config.js';

const EXTENSION_TYPES = {
  wav: 'audio/wav',
  wave: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

export function validateAudio(blob) {
  if (!blob || !blob.size) throw new Error('The audio is empty. Record or choose another clip.');
  if (blob.size > CONFIG.maxBytes) {
    throw new Error('Audio exceeds the 25 MB limit. Use a shorter recording or a smaller file.');
  }
}

function contentTypeFor(blob) {
  if (blob.type) return blob.type;
  const ext = (blob.name || '').split('.').pop().toLowerCase();
  return EXTENSION_TYPES[ext] || 'application/octet-stream';
}

function basicAuth(auth) {
  if (!auth || (!auth.username && !auth.password)) return null;
  if (!auth.username || !auth.password) {
    throw new Error('Enter both a username and a password, or leave both empty.');
  }
  if (auth.username.includes(':')) {
    throw new Error('The username cannot contain a colon.');
  }
  const bytes = new TextEncoder().encode(`${auth.username}:${auth.password}`);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

async function errorDetail(res) {
  const body = await res.text().catch(() => '');
  if (!body) return '';
  try {
    const data = JSON.parse(body);
    const detail = data.detail ?? data.error ?? data.message;
    if (typeof detail === 'string') return detail;
    if (detail !== undefined) return JSON.stringify(detail);
  } catch {
    // Not JSON; use the raw body below.
  }
  return body.slice(0, 300);
}

async function request(path, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res;
    try {
      res = await fetch(`${CONFIG.baseUrl}${path}`, {
        ...options,
        mode: 'cors',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted) throw err;
      throw new Error(
        'Could not reach the transcription server. Check your connection, or the server may be offline. ' +
        'The server may also be blocking browser requests from this website (CORS).'
      );
    }

    if (!res.ok) {
      const detail = await errorDetail(res);
      const prefixes = {
        401: 'Authentication failed. Check the username and password.',
        403: 'The server refused access.',
        413: 'Audio exceeds the server size limit.',
        429: 'Too many requests. Wait a moment and try again.',
      };
      const prefix = prefixes[res.status] || `Request failed (HTTP ${res.status}).`;
      throw new Error(detail ? `${prefix} ${detail}` : prefix);
    }

    try {
      return await res.json();
    } catch (err) {
      if (controller.signal.aborted) throw err;
      throw new Error('The server returned an unreadable response.');
    }
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('The transcription server took too long to respond. Try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth() {
  return request('/health', { method: 'GET' }, CONFIG.healthTimeoutMs);
}

export async function transcribeAudio(blob, { language = CONFIG.defaultLanguage, translate = false, auth } = {}) {
  validateAudio(blob);
  const headers = { 'Content-Type': contentTypeFor(blob) };
  if (language && language !== 'auto') headers['X-Sanket-Language'] = language;
  if (translate) headers['X-Sanket-Translate'] = '1';
  const authorization = basicAuth(auth);
  if (authorization) headers.Authorization = authorization;

  // The server reads language/task from the query string; headers are kept for compatibility.
  const params = new URLSearchParams();
  if (language && language !== 'auto') params.set('language', language);
  if (translate) params.set('task', 'translate');
  const query = params.toString();

  const result = await request(
    `/api/transcribe${query ? `?${query}` : ''}`,
    { method: 'POST', headers, body: blob },
    CONFIG.transcribeTimeoutMs,
  );
  if (!result || typeof result.text !== 'string') {
    throw new Error('The server response did not contain a transcript.');
  }
  return result;
}
