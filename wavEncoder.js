import { CONFIG } from './config.js';

export function encodeWav(samples, sampleRate = CONFIG.sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeText = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);          // PCM format chunk size
  view.setUint16(20, 1, true);           // linear PCM
  view.setUint16(22, 1, true);           // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);           // bytes per frame
  view.setUint16(34, 16, true);          // bits per sample
  writeText(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function toWav(blob) {
  if (!blob || !blob.size) throw new Error('The recording is empty. Try recording again.');
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineContext) throw new Error('This browser cannot convert recordings. Try uploading an audio file instead.');

  let decoded;
  try {
    const data = await blob.arrayBuffer();
    const decoder = new OfflineContext(1, 1, CONFIG.sampleRate);
    decoded = await new Promise((resolve, reject) => {
      const promise = decoder.decodeAudioData(data, resolve, reject);
      if (promise && typeof promise.catch === 'function') promise.catch(reject);
    });
  } catch {
    throw new Error('Could not decode the recording. Try recording again or upload an audio file.');
  }

  const sampleRate = CONFIG.sampleRate;
  const length = Math.max(1, Math.ceil(decoded.duration * sampleRate));
  if (44 + length * 2 > CONFIG.maxBytes) {
    throw new Error('The recording is too long (limit 25 MB). Record a shorter clip.');
  }

  const context = new OfflineContext(1, length, sampleRate);
  const source = context.createBufferSource();
  source.buffer = decoded;
  source.connect(context.destination);
  source.start(0);
  const rendered = await new Promise((resolve, reject) => {
    context.oncomplete = (event) => resolve(event.renderedBuffer);
    try {
      const promise = context.startRendering();
      if (promise && typeof promise.then === 'function') promise.then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
  return encodeWav(rendered.getChannelData(0), sampleRate);
}
