import { CONFIG } from './config.js';
import { checkHealth, transcribeAudio, validateAudio } from './stluClient.js';
import { createRecorder } from './audioRecorder.js';
import { getCredentials, setCredentials } from './credentials.js';

const $ = (id) => document.getElementById(id);
const el = {
  health: $('health'),
  retryHealth: $('retryHealth'),
  status: $('status'),
  language: $('language'),
  translate: $('translate'),
  record: $('recordBtn'),
  timer: $('timer'),
  file: $('fileInput'),
  upload: $('uploadBtn'),
  fileLabel: $('fileLabel'),
  output: $('output'),
  detected: $('detected'),
  copy: $('copyBtn'),
  clear: $('clearBtn'),
  username: $('username'),
  password: $('password'),
  clearAuth: $('clearAuth'),
};

let state = 'idle'; // idle | starting | recording | busy
let timerInterval = null;
let startedAt = 0;
let selectedFile = null;
let healthChecking = false;

const recorder = createRecorder({
  onLimit: () => finishRecording(),
  onError: (err) => {
    if (state !== 'recording') return;
    stopTimer();
    recorder.stop().catch(() => {}).finally(() => {
      setState('idle');
      setStatus(err.message, true);
    });
  },
});

function setStatus(message, isError = false) {
  el.status.textContent = message;
  el.status.classList.toggle('error', isError);
}

function setState(next) {
  state = next;
  const idle = next === 'idle';
  el.record.disabled = !(idle || next === 'recording');
  el.record.textContent =
    next === 'recording' ? 'Stop & transcribe' :
    next === 'starting' ? 'Opening microphone…' : 'Start recording';
  el.record.classList.toggle('recording', next === 'recording');
  el.record.setAttribute('aria-pressed', String(next === 'recording'));
  el.file.disabled = !idle;
  el.upload.disabled = !(idle && selectedFile);
  for (const control of [el.language, el.translate, el.username, el.password, el.clearAuth]) {
    control.disabled = !idle;
  }
}

async function refreshHealth() {
  if (healthChecking) return;
  healthChecking = true;
  el.retryHealth.disabled = true;
  el.health.className = 'health';
  el.health.textContent = 'Checking server…';
  try {
    await checkHealth();
    el.health.className = 'health online';
    el.health.textContent = 'Transcription server online';
  } catch {
    el.health.className = 'health offline';
    el.health.textContent = 'Transcription server unreachable from this page';
  } finally {
    healthChecking = false;
    el.retryHealth.disabled = false;
  }
}

function showResult(result) {
  const text = result?.text?.trim() || '';
  el.output.textContent = result ? (text || '(No speech detected)') : 'Your transcript will appear here.';
  el.output.classList.toggle('placeholder', !text);
  el.detected.textContent = result?.language
    ? `Detected language: ${languageName(result.language)}`
    : '';
  el.copy.disabled = !text;
  el.clear.disabled = !result;
}

function languageName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}

function snapshotOptions() {
  const auth = getCredentials();
  if (Boolean(auth.username) !== Boolean(auth.password)) {
    throw new Error('Enter both a username and a password, or leave both empty.');
  }
  return { language: el.language.value, translate: el.translate.checked, auth };
}

let recordingOptions = null;

async function submit(blob, options) {
  setStatus('Transcribing…');
  const result = await transcribeAudio(blob, options);
  showResult(result);
  setStatus(result.text.trim() ? 'Transcription complete.' : 'No speech was detected in this audio.');
}

function updateTimer() {
  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  el.timer.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

async function beginRecording() {
  try {
    recordingOptions = snapshotOptions();
  } catch (err) {
    setStatus(err.message, true);
    return;
  }
  setState('starting');
  setStatus('Waiting for microphone access…');
  try {
    await recorder.start();
    setState('recording');
    startedAt = Date.now();
    updateTimer();
    timerInterval = setInterval(updateTimer, 500);
    setStatus('Recording… Tap Stop when you are finished.');
  } catch (err) {
    setState('idle');
    setStatus(err.message || 'Could not start recording.', true);
  }
}

async function finishRecording() {
  if (state !== 'recording') return;
  stopTimer();
  setState('busy');
  setStatus('Preparing recording…');
  try {
    const wav = await recorder.stop();
    await submit(wav, recordingOptions);
  } catch (err) {
    setStatus(err.message || 'Could not transcribe the recording.', true);
  } finally {
    recordingOptions = null;
    setState('idle');
  }
}

el.record.addEventListener('click', () => {
  if (state === 'idle') beginRecording();
  else if (state === 'recording') finishRecording();
});

el.file.addEventListener('change', () => {
  const file = el.file.files?.[0] || null;
  selectedFile = null;
  el.fileLabel.textContent = 'No file selected';
  if (file) {
    try {
      validateAudio(file);
      selectedFile = file;
      el.fileLabel.textContent = `${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
      setStatus('File ready. Tap Transcribe file to send it.');
    } catch (err) {
      el.file.value = '';
      setStatus(err.message, true);
    }
  }
  setState(state);
});

el.upload.addEventListener('click', async () => {
  if (state !== 'idle' || !selectedFile) return;
  let options;
  try {
    options = snapshotOptions();
  } catch (err) {
    setStatus(err.message, true);
    return;
  }
  const file = selectedFile;
  setState('busy');
  try {
    await submit(file, options);
  } catch (err) {
    setStatus(err.message || 'Could not transcribe the file.', true);
  } finally {
    setState('idle');
  }
});

el.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.output.textContent);
    setStatus('Transcript copied.');
  } catch {
    setStatus('Could not copy automatically. Select the transcript and copy it manually.', true);
  }
});

el.clear.addEventListener('click', () => {
  if (state !== 'idle') return;
  showResult(null);
  setStatus('Ready.');
});

function saveAuth() {
  setCredentials(el.username.value, el.password.value);
}

const saved = getCredentials();
el.username.value = saved.username;
el.password.value = saved.password;
el.username.addEventListener('input', saveAuth);
el.password.addEventListener('input', saveAuth);
el.clearAuth.addEventListener('click', () => {
  el.username.value = '';
  el.password.value = '';
  saveAuth();
  setStatus('Sign-in details cleared.');
});

el.retryHealth.addEventListener('click', refreshHealth);
el.language.value = CONFIG.defaultLanguage;
setState('idle');
showResult(null);
setStatus('Ready.');
refreshHealth();
