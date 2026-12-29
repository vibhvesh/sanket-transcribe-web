import { CONFIG } from './config.js';
import { toWav } from './wavEncoder.js';

function microphoneError(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new Error('Microphone access was denied. Allow microphone access in your browser settings, or upload a file.');
    case 'NotFoundError':
      return new Error('No microphone was found. Connect a microphone or upload a file.');
    case 'NotReadableError':
      return new Error('The microphone is unavailable or in use by another app.');
    default:
      return err instanceof Error ? err : new Error('Could not start recording.');
  }
}

export function createRecorder({ onLimit, onError } = {}) {
  let recorder = null;
  let stream = null;
  let limitTimer = null;
  let finished = null;

  function release() {
    clearTimeout(limitTimer);
    limitTimer = null;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  async function start() {
    if (recorder) throw new Error('A recording is already in progress.');
    if (!window.isSecureContext) {
      throw new Error('Microphone recording requires HTTPS. Open the secure site or upload a file.');
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      throw new Error('This browser does not support microphone recording. Upload an audio file instead.');
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const mimeType = types.find((type) => window.MediaRecorder.isTypeSupported?.(type));
      const current = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      const chunks = [];

      finished = new Promise((resolve, reject) => {
        current.ondataavailable = (event) => {
          if (event.data && event.data.size) chunks.push(event.data);
        };
        current.onerror = () => {
          release();
          const error = new Error('Recording failed. Try again or upload an audio file.');
          reject(error);
          if (onError) onError(error);
        };
        current.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: current.mimeType || chunks[0]?.type || 'audio/webm' }));
        };
      });
      // Avoid an unhandled rejection if an error occurs before stop() is called.
      finished.catch(() => {});
      recorder = current;
      current.start(1000);
      limitTimer = setTimeout(() => {
        if (onLimit) onLimit();
      }, CONFIG.maxRecordingSeconds * 1000);
    } catch (err) {
      release();
      recorder = null;
      finished = null;
      throw microphoneError(err);
    }
  }

  async function stop() {
    if (!recorder) throw new Error('No recording is in progress.');
    const current = recorder;
    const done = finished;
    try {
      if (current.state !== 'inactive') current.stop();
      const recorded = await done;
      return await toWav(recorded);
    } finally {
      release();
      recorder = null;
      finished = null;
    }
  }

  return { start, stop };
}
