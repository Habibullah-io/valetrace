import type { RealtimeHandle } from '../realtime';

/**
 * Alex voice on Workers AI, turn by turn. The browser does voice activity
 * detection, sends each finished utterance as a small 16 kHz WAV, shows the
 * transcript, and plays Alex's reply sentence by sentence. Speaking over Alex
 * stops playback at once (barge-in). The opening disclosure is not interruptible.
 */
type State = 'listening' | 'hearing' | 'thinking' | 'speaking' | 'quota' | 'ended' | 'error';
type Opts = {
  meetingId: string;
  secret: string;
  audio: HTMLAudioElement;
  disclosure?: string;
  maxMinutes?: number;
  onUser: (text: string) => void;
  onAlex: (text: string) => void;
  onState: (state: State, message?: string) => void;
};

export type WorkersHandle = RealtimeHandle & { kind: 'workers' };

const TARGET_RATE = 16000;
const SILENCE_MS = 700;
const MIN_SPEECH_MS = 250;
const MAX_UTTERANCE_MS = 15000;
const PREROLL_MS = 300;

function encodeWav(chunks: Float32Array[], inputRate: number): Blob {
  const length = chunks.reduce((n, c) => n + c.length, 0);
  const merged = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
  const ratio = inputRate / TARGET_RATE;
  const outLength = Math.floor(merged.length / ratio);
  const pcm = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += merged[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_RATE, true); view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function connectWorkers(options: Opts): Promise<WorkersHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support live voice. Try a recent version of Chrome, Edge or Safari, or join with text.');
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const ctx = new AudioContext();
  await ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(mic);
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  const sink = ctx.createGain(); sink.gain.value = 0;
  source.connect(processor); processor.connect(sink); sink.connect(ctx.destination);

  const headers = { 'x-meeting-id': options.meetingId, 'x-meeting-secret': options.secret };
  const blockMs = (2048 / ctx.sampleRate) * 1000;
  let micOn = true;
  let closed = false;
  let lockedPlayback = false; // the disclosure cannot be interrupted
  let playing = false;
  let playToken = 0;
  let playAbort: AbortController | null = null;
  let floor = 0.006;
  let speaking = false;
  let loudMs = 0;
  let quietMs = 0;
  let speechMs = 0;
  let chunks: Float32Array[] = [];
  const preroll: Float32Array[] = [];
  let queue: Promise<void> = Promise.resolve();
  let urls: string[] = [];
  const endsAt = Date.now() + Math.max(1, options.maxMinutes || 10) * 60000;
  let warned = false;
  let timeUp = false;

  const stopPlayback = () => {
    playToken++;
    playAbort?.abort(); playAbort = null;
    options.audio.pause();
    options.audio.removeAttribute('src');
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
    playing = false;
  };

  const fetchAudio = async (payload: Record<string, unknown>, signal: AbortSignal) => {
    const res = await fetch('/api/meet/voice/speak', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ meetingId: options.meetingId, ...payload }), signal });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.quota) options.onState('quota', data.error);
      return null;
    }
    return res.blob();
  };

  const playBlob = (blob: Blob, token: number) => new Promise<void>((resolve) => {
    if (token !== playToken || closed) return resolve();
    const url = URL.createObjectURL(blob); urls.push(url);
    options.audio.src = url;
    const done = () => { options.audio.removeEventListener('ended', done); options.audio.removeEventListener('error', done); options.audio.removeEventListener('pause', done); resolve(); };
    options.audio.addEventListener('ended', done); options.audio.addEventListener('error', done); options.audio.addEventListener('pause', done);
    options.audio.play().catch(done);
  });

  /** Fetch every part up front (in order) and play as each arrives. */
  const speak = async (payloads: Record<string, unknown>[], locked = false) => {
    stopPlayback();
    const token = playToken;
    playAbort = new AbortController();
    const signal = playAbort.signal;
    playing = true; lockedPlayback = locked;
    options.onState('speaking');
    const pending = payloads.map((p) => fetchAudio(p, signal).catch(() => null));
    for (const next of pending) {
      const blob = await next;
      if (token !== playToken || closed) break;
      if (blob) await playBlob(blob, token);
    }
    if (token === playToken) { playing = false; lockedPlayback = false; if (!closed) options.onState('listening'); }
  };

  const sendTurn = async (wav: Blob) => {
    options.onState('thinking');
    let res: Response;
    try { res = await fetch('/api/meet/voice/turn', { method: 'POST', headers: { ...headers, 'content-type': 'audio/wav' }, body: wav }); }
    catch { options.onState('error', 'The connection dropped. Say that again, or keep typing.'); return; }
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && data.quota) { options.onState('quota', data.error); return; }
    if (res.status === 410 || data.ended) { options.onState('ended', data.error); return; }
    if (!res.ok) { options.onState('error', data.error || 'Alex could not hear that. Please try again.'); return; }
    if (!data.heard) { if (!playing) options.onState('listening'); return; }
    options.onUser(String(data.heard));
    if (data.reply) options.onAlex(String(data.reply));
    const parts = Array.from({ length: Number(data.parts) || 0 }, (_, part) => ({ sayId: data.sayId, part }));
    if (parts.length) await speak(parts);
    else options.onState('listening');
  };

  const finishUtterance = () => {
    speaking = false;
    const captured = chunks; chunks = [];
    const ms = speechMs; speechMs = 0;
    if (ms < MIN_SPEECH_MS) return;
    const wav = encodeWav(captured, ctx.sampleRate);
    queue = queue.then(() => (closed ? undefined : sendTurn(wav)));
  };

  processor.onaudioprocess = (event) => {
    if (closed) return;
    const input = new Float32Array(event.inputBuffer.getChannelData(0));
    if (!warned && Date.now() > endsAt - 60000) { warned = true; options.onState('listening', 'One minute left in this voice meeting.'); }
    if (Date.now() > endsAt) { if (!timeUp) { timeUp = true; options.onState('ended'); } return; }
    if (!micOn) { if (speaking) finishUtterance(); return; }
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    // Echo cancellation is not perfect, so ask for a louder voice while Alex talks.
    const threshold = playing ? Math.max(0.035, floor * 5) : Math.max(0.012, floor * 3);
    if (!speaking) {
      floor = rms < floor * 4 ? floor * 0.95 + rms * 0.05 : floor;
      preroll.push(input);
      while (preroll.length * blockMs > PREROLL_MS) preroll.shift();
      loudMs = rms > threshold ? loudMs + blockMs : 0;
      if (loudMs >= 120 && !(playing && lockedPlayback)) {
        if (playing) stopPlayback(); // barge-in
        speaking = true; quietMs = 0; speechMs = loudMs;
        chunks = preroll.splice(0);
        options.onState('hearing');
      }
      return;
    }
    chunks.push(input);
    speechMs += blockMs;
    quietMs = rms < threshold * 0.7 ? quietMs + blockMs : 0;
    if (quietMs >= SILENCE_MS || speechMs >= MAX_UTTERANCE_MS) finishUtterance();
  };

  const close = () => {
    if (closed) return;
    closed = true;
    stopPlayback();
    processor.disconnect(); source.disconnect();
    mic.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  };

  if (options.disclosure) options.onAlex(options.disclosure);
  options.onState('speaking');
  speak([{ disclosure: true }], true).catch(() => options.onState('listening'));

  return {
    kind: 'workers',
    send: () => {},
    micEnabled: () => micOn,
    setMicEnabled: (enabled) => { micOn = enabled; mic.getAudioTracks().forEach((t) => { t.enabled = enabled; }); },
    close,
    requestClose: () => { close(); },
  };
}
