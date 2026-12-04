export type RealtimeHandle = {
  send: (event: Record<string, unknown>) => void;
  micEnabled: () => boolean;
  setMicEnabled: (enabled: boolean) => void;
  close: () => void;
  requestClose: () => void;
};

export async function openRealtimeSession(options: {
  endpoint?: string;
  headers?: Record<string, string>;
  audio: HTMLAudioElement;
  onEvent: (event: any) => void;
  onConnection?: (state: string) => void;
}): Promise<RealtimeHandle> {
  const { endpoint = '/api/realtime/session', headers = {}, audio, onEvent, onConnection } = options;
  if (!navigator.mediaDevices?.getUserMedia || !('RTCPeerConnection' in window)) {
    throw new Error('This browser does not support live voice. Try a recent version of Chrome, Edge or Safari.');
  }
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const pc = new RTCPeerConnection();
  let channel: RTCDataChannel | null = null;
  let closed = false;
  const send = (event: Record<string, unknown>) => { if (channel?.readyState === 'open') channel.send(JSON.stringify(event)); };
  const close = () => {
    if (closed) return;
    closed = true;
    try { channel?.close(); } catch { /* already closing */ }
    channel = null;
    try { pc.close(); } catch { /* already closing */ }
    mic.getTracks().forEach((track) => track.stop());
    if (audio.srcObject instanceof MediaStream) audio.srcObject = null;
  };
  try {
    pc.ontrack = (event) => {
      audio.srcObject = event.streams[0];
      audio.play().catch(() => onConnection?.('playback'));
    };
    mic.getTracks().forEach((track) => pc.addTrack(track, mic));
    channel = pc.createDataChannel('oai-events');
    channel.addEventListener('open', () => onConnection?.('connected'));
    channel.addEventListener('message', (message) => {
      let event: any;
      try { event = JSON.parse(message.data); } catch { return; }
      onEvent(event);
    });
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') onConnection?.(pc.connectionState);
    });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (pc.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          pc.removeEventListener('icegatheringstatechange', onIce);
          reject(new Error('Timed out while preparing the voice connection. Try again.'));
        }, 10000);
        const onIce = () => {
          if (pc.iceGatheringState !== 'complete') return;
          window.clearTimeout(timeout);
          pc.removeEventListener('icegatheringstatechange', onIce);
          resolve();
        };
        pc.addEventListener('icegatheringstatechange', onIce);
        onIce();
      });
    }
    const localSdp = pc.localDescription?.sdp;
    if (!localSdp) throw new Error('Could not prepare the voice connection.');
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/sdp', ...headers }, body: localSdp });
    const answer = await response.text();
    if (!response.ok) throw new Error(answer || 'Could not start the voice session.');
    await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    return {
      send,
      micEnabled: () => mic.getAudioTracks().some((track) => track.enabled),
      setMicEnabled: (enabled) => { mic.getAudioTracks().forEach((track) => { track.enabled = enabled; }); },
      close,
      requestClose: () => { if (channel?.readyState === 'open') send({ type: 'session.close' }); else close(); },
    };
  } catch (error) {
    close();
    throw error;
  }
}
