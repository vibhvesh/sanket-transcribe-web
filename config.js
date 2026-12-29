export const CONFIG = {
  baseUrl: 'https://stlu-001.sanketptt.com',
  maxBytes: 25 * 1024 * 1024,
  defaultLanguage: 'auto',
  sampleRate: 16000,
  healthTimeoutMs: 10000,
  transcribeTimeoutMs: 180000,
  // 16-bit mono at 16 kHz is 32,000 bytes per second. Stop before reaching 25 MB.
  maxRecordingSeconds: 780,
};
