import type { RealtimeHandle } from '../realtime';

type Opts = {
  token: string;
  model?: string;
  config?: { instructions?: string; tools?: unknown; voice?: string; disclosure?: string };
  audio: HTMLAudioElement;
  onEvent: (event: any) => void;
  onConnection?: (state: string) => void;
};

export async function connectXai(options: Opts): Promise<RealtimeHandle> {
  const model = options.model || 'grok-voice-latest';
  const ws = new WebSocket(`wss://api.x.ai/v1/realtime?model=${encodeURIComponent(model)}`, [`xai-client-secret.${options.token}`]);
  const audioCtx = new AudioContext({ sampleRate: 24000 });
  let micOn = true;
  let closed = false;
  let nextAt = 0;
  const send = (event: Record<string, unknown>) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event)); };
  const flush = () => { nextAt = audioCtx.currentTime; };
  const close = () => {
    if (closed) return;
    closed = true;
    try { ws.close(); } catch { /* already closed */ }
    audioCtx.close().catch(() => {});
  };
  ws.addEventListener('open', () => {
    send({ type: 'session.update', session: { voice: options.config?.voice || 'eve', instructions: options.config?.instructions || '', tools: (options.config?.tools || []).filter((tool: any) => tool.type === 'function'), turn_detection: { type: 'server_vad', idle_timeout_ms: 8000 }, audio: { input: { format: { type: 'audio/pcm', rate: 24000 }, transcription: { model: 'grok-transcribe' } }, output: { format: { type: 'audio/pcm', rate: 24000 } } } } });
    if (options.config?.disclosure) send({ type: 'conversation.item.create', item: { type: 'force_message', role: 'assistant', interruptible: false, content: [{ type: 'output_text', text: options.config.disclosure }] } });
    options.onConnection?.('connected');
  });
  ws.addEventListener('message', async (event) => {
    const data = JSON.parse(String(event.data));
    if (data.type === 'input_audio_buffer.speech_started') { flush(); send({ type: 'response.cancel' }); }
    if (data.type === 'response.output_audio.delta' && data.delta) {
      const binary = Uint8Array.from(atob(data.delta), (c) => c.charCodeAt(0));
      const pcm = new Int16Array(binary.buffer);
      const buffer = audioCtx.createBuffer(1, pcm.length, 24000);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
      const node = audioCtx.createBufferSource();
      node.buffer = buffer;
      node.connect(audioCtx.destination);
      const start = Math.max(audioCtx.currentTime, nextAt);
      node.start(start);
      nextAt = start + buffer.duration;
    }
    options.onEvent(data);
  });
  ws.addEventListener('close', () => options.onConnection?.('disconnected'));
  ws.addEventListener('error', () => options.onConnection?.('failed'));
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const source = audioCtx.createMediaStreamSource(mic);
    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (event) => {
      if (!micOn || ws.readyState !== WebSocket.OPEN) return;
      const input = event.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) pcm[i] = Math.max(-1, Math.min(1, input[i])) * 0x7fff;
      let binary = '';
      const bytes = new Uint8Array(pcm.buffer);
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      send({ type: 'input_audio_buffer.append', audio: btoa(binary) });
    };
    source.connect(processor);
    processor.connect(audioCtx.destination);
    const stopMic = close;
    return {
      send,
      micEnabled: () => micOn,
      setMicEnabled: (enabled) => { micOn = enabled; mic.getAudioTracks().forEach((track) => { track.enabled = enabled; }); },
      close: () => { mic.getTracks().forEach((track) => track.stop()); stopMic(); },
      requestClose: () => { send({ type: 'response.cancel' }); close(); options.onEvent({ type: 'session.closed' }); },
    };
  } catch {
    return {
      send,
      micEnabled: () => false,
      setMicEnabled: () => {},
      close,
      requestClose: () => { close(); options.onEvent({ type: 'session.closed' }); },
    };
  }
}
