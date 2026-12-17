import { openRealtimeSession, type RealtimeHandle } from './realtime';

const shell = document.querySelector<HTMLElement>('.meet-shell');
const start = document.getElementById('meetStart') as HTMLButtonElement | null;
const mute = document.getElementById('meetMute') as HTMLButtonElement | null;
const end = document.getElementById('meetEnd') as HTMLButtonElement | null;
const state = document.getElementById('meetState') as HTMLElement | null;
const headline = document.getElementById('meetHeadline') as HTMLElement | null;
const sub = document.getElementById('meetSub') as HTMLElement | null;
const error = document.getElementById('meetError') as HTMLElement | null;
const audio = document.getElementById('alexAudio') as HTMLAudioElement | null;
const transcript = document.getElementById('meetTranscript') as HTMLElement | null;
const transcriptStatus = document.getElementById('transcriptStatus') as HTMLElement | null;
const confirm = document.getElementById('meetConfirm') as HTMLElement | null;
const confirmTitle = document.getElementById('confirmTitle') as HTMLElement | null;
const confirmDescription = document.getElementById('confirmDescription') as HTMLElement | null;
const confirmYes = document.getElementById('confirmYes') as HTMLButtonElement | null;
const confirmNo = document.getElementById('confirmNo') as HTMLButtonElement | null;
if (shell && start && mute && end && state && headline && sub && error && audio && transcript && transcriptStatus && confirm && confirmTitle && confirmDescription && confirmYes && confirmNo) {
  let voice: RealtimeHandle | null = null;
  // 'realtime' = xAI/OpenAI (the browser saves captions), 'workers' and 'text' = the server saves them.
  let voiceMode: 'realtime' | 'workers' | 'text' = 'text';
  let pending: { callId: string; name: string; args: Record<string, unknown> } | null = null;
  let closed = false;
  let meetingId = '';
  let meetingSecret = '';
  const authHeaders = () => ({ 'content-type': 'application/json', ...(meetingSecret ? { 'x-meeting-secret': meetingSecret } : {}) });
  const consentAi = document.getElementById('consentAi') as HTMLInputElement | null;
  const consentSave = document.getElementById('consentSave') as HTMLInputElement | null;
  const noteList = document.getElementById('noteList');
  const SERVER_TOOLS = new Set(['search_kb', 'get_pricing', 'get_project_status', 'add_note', 'demo_step', 'read_screen_result', 'propose_followup', 'end_meeting']);
  const meetingToken = new URLSearchParams(location.search).get('token') || '';
  let verifyTimer: number | undefined;
  let closeTimer: number | undefined;
  const status = (value: string, title: string, description: string, data = '') => {
    state.textContent = value;
    state.dataset.state = data;
    headline.textContent = title;
    sub.textContent = description;
    shell.dataset.state = data;
  };
  const transcriptLines = new Map<string, { node: HTMLParagraphElement; body: Text }>();
  const addTranscript = (speaker: string, text: string, append = false, persist = voiceMode === 'realtime') => {
    if (!text.trim()) return;
    let line = transcriptLines.get(speaker);
    if (!line || !append) {
      const node = document.createElement('p'); const label = document.createElement('b'); label.textContent = `${speaker}: `; const body = document.createTextNode(text); node.append(label, body); transcript.append(node); line = { node, body }; transcriptLines.set(speaker, line);
    } else line.body.appendData(text);
    transcript.scrollTop = transcript.scrollHeight;
    if (persist && meetingId && consentSave?.checked && !append) {
      fetch('/api/meet/message', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, id: `${speaker}-${text.slice(0, 40)}`, role: speaker === 'Alex' ? 'assistant' : 'user', text: line?.body.textContent || text, kind: 'speech' }) }).catch(() => {});
    }
  };
  const send = (event: Record<string, unknown>) => voice?.send(event);
  const cleanup = () => {
    closed = true;
    if (closeTimer) window.clearTimeout(closeTimer); closeTimer = undefined;
    confirm.hidden = true;
    voice?.close(); voice = null; voiceMode = 'text';
    start.disabled = false; mute.disabled = true; end.disabled = true; mute.textContent = 'Mute';
    status('Ready when you are', 'Start a conversation', 'Allow microphone access when your browser asks. You can interrupt Alex naturally.');
    if (transcriptStatus) transcriptStatus.textContent = 'Not recording';
  };
  const actionDetails = (name: string) => {
    if (name === 'open_project_brief') return { title: 'Open your project brief?', description: 'Alex will carry the summary you discussed into the brief. You can review and edit it before sending.' };
    if (name === 'open_client_portal') return { title: 'Open your client room?', description: 'You will leave this meeting and go to the sign-in page.' };
    if (name === 'open_portal_section') return { title: 'Open this section of your client room?', description: 'You will leave this meeting and open the selected section of your client room. You need to be signed in.' };
    if (name === 'open_services') return { title: 'Explore our services?', description: 'You will leave this meeting and open the services page.' };
    if (name === 'request_scheduled_meeting') return { title: 'Book a meeting?', description: 'This shows the available times. When you confirm a time, you get a private link to the meeting room.' };
    if (name === 'show_open_slots') return { title: 'Show the open times?', description: 'These are the open times in our team’s calendar. Nothing is booked until you confirm a time.' };
    if (name === 'open_quote') return { title: 'Open the quote form?', description: 'Alex will carry your summary into the form. You can edit it before sending.' };
    return { title: 'Continue with this action?', description: 'Alex wants to open a page for you.' };
  };
  const handleTool = (event: any) => {
    if (event.type !== 'response.function_call_arguments.done') return;
    let args: Record<string, unknown> = {};
    try { args = JSON.parse(event.arguments || '{}'); } catch { return; }
    if (SERVER_TOOLS.has(event.name)) {
      fetch('/api/meet/tool', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, name: event.name, args }) })
        .then((r) => r.json())
        .then((data) => {
          if (event.name === 'add_note' && noteList && data.note) {
            const li = document.createElement('li');
            li.textContent = `${data.note.type}: ${data.note.text}`;
            noteList.append(li);
          }
          send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: event.call_id, output: JSON.stringify(data) } });
          send({ type: 'response.create' });
        })
        .catch(() => send({ type: 'response.create' }));
      return;
    }
    pending = { callId: event.call_id, name: event.name, args };
    const detail = actionDetails(event.name);
    confirmTitle.textContent = detail.title; confirmDescription.textContent = detail.description;
    confirm.hidden = false; confirmYes.focus();
  };
  const finishTool = (approved: boolean) => {
    if (!pending) return;
    const action = pending; pending = null; confirm.hidden = true;
    send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: action.callId, output: JSON.stringify({ approved }) } });
    if (!approved) { send({ type: 'response.create' }); return; }
    let destination = '';
    if (action.name === 'open_project_brief') {
      const summary = String(action.args.summary || '').trim().slice(0, 1800);
      destination = '/start' + (summary ? `?d=${encodeURIComponent(summary)}` : '');
    } else if (action.name === 'open_client_portal') destination = '/portal';
    else if (action.name === 'open_portal_section') {
      const allowed = ['overview', 'build', 'approvals', 'timeline', 'messages', 'files', 'assistant', 'mobile', 'invoices', 'referrals', 'settings'];
      const section = String(action.args.section || 'overview');
      destination = `/portal#/${allowed.includes(section) ? section : 'overview'}`;
    }
    else if (action.name === 'open_services') destination = '/services';
    else if (action.name === 'request_scheduled_meeting') destination = '/book';
    else if (action.name === 'show_open_slots' || action.name === 'open_quote') {
      const summary = String(action.args.summary || '').trim().slice(0, 1500);
      const path = action.name === 'open_quote' ? '/quote' : '/book';
      destination = path + (summary ? `?d=${encodeURIComponent(summary)}` : '');
    }
    if (destination) {
      send({ type: 'response.create' });
      status('Opening page', 'Taking you to the next step', 'Nothing from this meeting has been sent yet. Check where this link goes before you continue.');
      window.setTimeout(() => location.assign(destination), 650);
    } else send({ type: 'response.create' });
  };
  confirmYes.addEventListener('click', () => finishTool(true));
  confirmNo.addEventListener('click', () => finishTool(false));
  async function verifyMeeting() {
    if (!meetingToken) return;
    start.disabled = true;
    status('Checking private room', 'Checking your meeting link…', 'Verifying that this scheduled room is active.');
    try {
      const response = await fetch(`/api/meeting/verify?token=${encodeURIComponent(meetingToken)}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'This meeting link is invalid.');
      if (data.can_join) { start.disabled = false; status('Room available', 'Your private room is ready', 'Choose voice or text to join when you are ready. The room is private to your booking.'); }
      else { start.disabled = true; const opens = new Date(data.opens_at).toLocaleString(); status('Not open yet', 'Your meeting is scheduled', `The room opens 15 minutes before your slot. It will become available at ${opens}.`); }
    } catch (cause) { start.disabled = true; status('Room unavailable', 'This meeting link cannot be used', cause instanceof Error ? cause.message : 'Please email the team to get a new link.'); }
  }
  if (meetingToken) { verifyMeeting(); verifyTimer = window.setInterval(verifyMeeting, 30000); }
  const finishMeeting = () => {
    if (meetingId) {
      const payload = JSON.stringify({ meetingId, secret: meetingSecret });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/meet/end', new Blob([payload], { type: 'application/json' }));
      else fetch('/api/meet/end', { method: 'POST', headers: authHeaders(), body: payload, keepalive: true }).catch(() => {});
    }
    cleanup();
  };
  start.addEventListener('click', () => begin(false));
  document.getElementById('meetTextJoin')?.addEventListener('click', () => begin(true));
  async function begin(textOnly: boolean) {
    if (voice || (meetingToken && start.disabled)) return;
    if (consentAi && !consentAi.checked) { error.textContent = 'Confirm that you understand Alex is a virtual guide for planning.'; return; }
    start.disabled = true; error.textContent = '';
    status('Connecting', 'Connecting to Alex…', navigator.onLine ? 'Your browser may ask to use your microphone. Connecting the voice call now.' : 'You appear to be offline. You can still type, and voice will wait for a connection.');
    try {
      const invite = new URLSearchParams(location.search).get('invite') || '';
      const started = await fetch('/api/meet/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: invite ? 'project' : (meetingToken ? 'scheduled' : 'discovery'), token: meetingToken, invite, consent: { ai: true, transcript: !!consentSave?.checked } }) });
      const startedBody = await started.json().catch(() => ({}));
      if (started.ok) { meetingId = String(startedBody.meetingId || ''); meetingSecret = String(startedBody.meetingSecret || ''); }
      else if (started.status !== 503) throw new Error(startedBody.error || 'The meeting could not start.');
      if (startedBody.textOnly) error.textContent = startedBody.reason || 'Voice is unavailable, so this meeting continues in text.';
      transcriptLines.clear(); transcript.innerHTML = '';
      closed = false;
      const onEvent = (event: any) => {
        handleTool(event);
        if (event.type === 'session.closed') { cleanup(); return; }
        if (event.type === 'input_audio_buffer.speech_started') status('Listening', 'Alex is listening', 'Speak naturally. You can pause or interrupt.', 'connected');
        if (event.type === 'response.created') status('Alex is responding', 'Alex is speaking', 'You can interrupt at any time.', 'speaking');
        if (event.type === 'response.output_audio_transcript.delta' || event.type === 'response.audio_transcript.delta') addTranscript('Alex', String(event.delta || ''), true);
        if (event.type === 'conversation.item.input_audio_transcription.completed' || event.type === 'conversation.item.input_audio_transcription.updated') addTranscript('You', String(event.transcript || event.text || ''));
        if (event.type === 'response.output_audio_transcript.done' || event.type === 'response.audio_transcript.done') status('Connected', 'Your conversation is live', 'Speak naturally. Alex can be interrupted at any time.', 'connected');
      };
      const onConnection = (next: string) => {
        if (next === 'connected') {
          status('Connected', 'You are connected to Alex', 'Start speaking. Alex can be interrupted at any time.', 'connected');
          transcriptStatus.textContent = consentSave?.checked ? 'Live · saved for follow-up' : 'Live · not saved';
          send({ type: 'response.create' });
        } else if (next === 'playback') sub.textContent = 'Connection ready. If you cannot hear Alex, use your browser audio controls.';
        else if (next === 'failed' || next === 'disconnected') error.textContent = 'The voice connection was interrupted. You can keep typing, or end the session and try again.';
      };
      if (textOnly || startedBody.textOnly || startedBody.provider === 'text' || startedBody.provider === 'mock') {
        status('Text meeting', 'Alex is here in text', startedBody.reason || 'Voice is not available, so this meeting continues in text.', 'connected');
        end.disabled = false;
        return;
      }
      if (startedBody.provider === 'workers' && meetingId) {
        const { connectWorkers } = await import('./voice/workers');
        voiceMode = 'workers';
        const toText = (message: string) => {
          voice?.close(); voice = null; voiceMode = 'text';
          mute.disabled = true; end.disabled = false;
          status('Text meeting', 'Alex is here in text', message, 'connected');
          error.textContent = message;
        };
        voice = await connectWorkers({
          meetingId, secret: meetingSecret, audio,
          disclosure: startedBody.sessionConfig?.disclosure,
          maxMinutes: Number(startedBody.caps?.maxMinutes) || 10,
          onUser: (text) => addTranscript('You', text, false, false),
          onAlex: (text) => addTranscript('Alex', text, false, false),
          onState: (next, message) => {
            if (next === 'listening') status('Listening', 'Your turn', message || 'Speak naturally. Talk over Alex any time to interrupt.', 'connected');
            else if (next === 'hearing') status('Listening', 'Alex is listening', 'Pause when you are done.', 'listening');
            else if (next === 'thinking') status('Thinking', 'Alex is thinking', 'One moment.', 'thinking');
            else if (next === 'speaking') status('Speaking', 'Alex is speaking', 'Start talking to interrupt.', 'speaking');
            else if (next === 'quota') toText(message || 'The free voice allowance for today is used up. Keep going in text.');
            else if (next === 'ended') toText(message || 'This voice meeting reached its time limit. You can keep typing, or end the meeting.');
            else if (next === 'error' && message) error.textContent = message;
          },
        });
        transcriptStatus.textContent = consentSave?.checked ? 'Live · saved for follow-up' : 'Live · not saved';
      } else if (startedBody.provider === 'xai' && startedBody.ephemeralToken) {
        voiceMode = 'realtime';
        const { connectXai } = await import('./voice/xai');
        voice = await connectXai({ token: startedBody.ephemeralToken, model: startedBody.sessionConfig?.model, config: startedBody.sessionConfig, audio, onEvent, onConnection });
      } else {
        voiceMode = 'realtime';
        voice = await openRealtimeSession({
          audio,
          headers: meetingToken ? { 'x-meeting-token': meetingToken } : {},
          onConnection,
          onEvent,
        });
      }
      mute.disabled = false; end.disabled = false;
      mute.textContent = 'Mute';
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'The voice call could not start. You can continue in text.';
      cleanup();
    }
  }
  mute.addEventListener('click', () => {
    if (!voice) return;
    const enabled = voice.micEnabled();
    voice.setMicEnabled(!enabled);
    mute.textContent = enabled ? 'Unmute' : 'Mute';
    mute.setAttribute('aria-pressed', String(enabled));
  });
  end.addEventListener('click', () => {
    end.disabled = true; status('Ending', 'Closing your meeting…', 'Saving the notes for the engineering team.');
    if (voice) voice.requestClose();
    finishMeeting();
  });
  window.addEventListener('pagehide', () => { if (verifyTimer) window.clearInterval(verifyTimer); if (!closed) finishMeeting(); });
  document.getElementById('meetText')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('meetSay') as HTMLInputElement | null;
    const text = input?.value.trim() || '';
    if (!text) return;
    if (input) input.value = '';
    addTranscript('You', text);
    if (voice && voiceMode === 'realtime') {
      voice.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
      voice.send({ type: 'response.create' });
      return;
    }
    if (!meetingId) { error.textContent = 'Join the meeting first.'; return; }
    const typedInVoice = voiceMode === 'workers';
    if (!typedInVoice) status('Alex is responding', 'Alex is writing', 'The reply stays in this room.', 'speaking');
    try {
      const response = await fetch('/api/meet/reply', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, text }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Alex could not reply. Please send your message again.');
      addTranscript('Alex', String(data.text || ''));
      if (!typedInVoice) status('Text meeting', 'Alex is here in text', 'Keep going. Notes go to the engineering team.', 'connected');
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'Alex could not reply. Please send your message again.';
    }
  });
  document.getElementById('captionToggle')?.addEventListener('click', (event) => {
    transcript.hidden = !transcript.hidden;
    (event.currentTarget as HTMLButtonElement).textContent = transcript.hidden ? 'Show captions' : 'Hide captions';
  });
  addEventListener('offline', () => { error.textContent = 'You are offline. Captions stay on this page. Voice resumes when the connection returns.'; });
  addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (event.key === 'Escape') { confirm.hidden = true; pending = null; }
    if (event.key.toLowerCase() === 'm') mute.click();
    if (event.key.toLowerCase() === 'c') document.getElementById('captionToggle')?.dispatchEvent(new Event('click'));
  });
}
