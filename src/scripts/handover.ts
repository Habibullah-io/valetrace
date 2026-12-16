import { actionLogEntry, gateWalkthroughAction } from '../../functions/_lib/handover.js';
import { openRealtimeSession, type RealtimeHandle } from './realtime';

const root = document.getElementById('handoverApp');
const boot = document.getElementById('handoverBoot');
const gate = document.getElementById('handoverGate');
const room = document.getElementById('handoverRoom');
const frame = document.getElementById('previewFrame') as HTMLIFrameElement | null;
const fallback = document.getElementById('previewFallback');
const openTab = document.getElementById('openPreview') as HTMLButtonElement | null;
const bridgeNote = document.getElementById('bridgeNote');
const start = document.getElementById('hoStart') as HTMLButtonElement | null;
const mute = document.getElementById('hoMute') as HTMLButtonElement | null;
const end = document.getElementById('hoEnd') as HTMLButtonElement | null;
const state = document.getElementById('hoState');
const headline = document.getElementById('hoHeadline');
const sub = document.getElementById('hoSub');
const error = document.getElementById('hoError');
const audio = document.getElementById('alexAudio') as HTMLAudioElement | null;
const transcript = document.getElementById('hoTranscript');
const transcriptStatus = document.getElementById('hoTranscriptStatus');
const log = document.getElementById('hoLog');
const buildPanel = document.getElementById('hoBuild');
const confirmBox = document.getElementById('hoConfirm');
const confirmTitle = document.getElementById('confirmTitle');
const confirmDescription = document.getElementById('confirmDescription');
const confirmYes = document.getElementById('confirmYes') as HTMLButtonElement | null;
const confirmNo = document.getElementById('confirmNo') as HTMLButtonElement | null;
const questionForm = document.getElementById('hoQuestion') as HTMLFormElement | null;
const recap = document.getElementById('hoRecap');
const history = document.getElementById('hoHistory');
const schedule = document.getElementById('hoSchedule') as HTMLAnchorElement | null;
const shell = document.querySelector<HTMLElement>('.ho-shell');

const esc = (value: string) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
const projectId = (location.pathname.match(/\/portal\/(\d+)\/handover\/?$/) || [])[1] || new URLSearchParams(location.search).get('project') || String(root?.dataset.project || '');

if (root && boot && gate && room && frame && fallback && openTab && bridgeNote && start && mute && end && state && headline && sub && error && audio && transcript && transcriptStatus && log && buildPanel && confirmBox && confirmTitle && confirmDescription && confirmYes && confirmNo && questionForm && recap && history && schedule && shell) {
  let csrf = '';
  let payload: any = null;
  let sessionId = 0;
  let voice: RealtimeHandle | null = null;
  let previewWindow: Window | null = null;
  let pending: { callId: string; action: Record<string, unknown>; decision: any } | null = null;
  const noted: { body: string; drafted: boolean }[] = [];
  const transcriptLines = new Map<string, { node: HTMLParagraphElement; body: Text }>();
  let closeTimer: number | undefined;

  const say = (title: string, description: string, label = '', data = '') => {
    state.textContent = label || title;
    state.dataset.state = data;
    headline.textContent = title;
    sub.textContent = description;
    shell.dataset.state = data;
  };
  const showGate = (html: string) => { boot.hidden = true; room.hidden = true; gate.hidden = false; gate.innerHTML = html; };
  const send = (event: Record<string, unknown>) => voice?.send(event);
  const gateContext = () => ({ feature_map: payload?.context?.feature_map, build_log: payload?.context?.build_log });
  const previewOrigin = () => { try { return new URL(payload?.preview_url || '').origin; } catch { return ''; } };

  const addTranscript = (speaker: string, text: string, append = false) => {
    if (!text.trim()) return;
    let line = transcriptLines.get(speaker);
    if (!line || !append) {
      const node = document.createElement('p');
      const label = document.createElement('b');
      label.textContent = `${speaker}: `;
      const body = document.createTextNode(text);
      node.append(label, body);
      transcript.append(node);
      line = { node, body };
      transcriptLines.set(speaker, line);
    } else line.body.appendData(text);
    transcript.scrollTop = transcript.scrollHeight;
  };
  const transcriptPayload = () => [...transcript.querySelectorAll('p')].slice(-40).map((node) => {
    const text = node.textContent || '';
    const split = text.indexOf(': ');
    return { speaker: split > 0 ? text.slice(0, split) : 'Alex', text: (split > 0 ? text.slice(split + 2) : text).slice(0, 300) };
  });
  const paintLog = (entries: any[]) => {
    log.innerHTML = '';
    for (const entry of entries || []) appendLog(entry, false);
    if (!log.childElementCount) log.innerHTML = '<li class="mut">Actions Alex takes show up here, with the time.</li>';
  };
  const appendLog = (entry: { at?: string; line?: string; failed?: boolean }, scroll = true) => {
    if (log.querySelector('.mut')) log.innerHTML = '';
    const item = document.createElement('li');
    if (entry.failed) item.dataset.failed = '1';
    const when = document.createElement('time');
    const at = entry.at ? new Date(entry.at) : new Date();
    when.dateTime = at.toISOString();
    when.textContent = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    item.append(when, document.createTextNode(entry.failed ? ` ${entry.line} (not saved)` : ` ${entry.line || ''}`));
    log.append(item);
    if (scroll) log.scrollTop = log.scrollHeight;
    return item;
  };
  const post = async (path: string, body: Record<string, unknown>) => {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf': csrf }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'That did not work. Please try again.');
    return data;
  };
  const deliver = (decision: any) => {
    const effect = decision.effect || {};
    const origin = previewOrigin();
    const message = { source: 'valetrace-handover', type: effect.type, path: effect.path || '', selector: effect.selector || '', label: effect.label || '', id: effect.id || '' };
    if (effect.type === 'navigate' && origin) {
      const next = new URL(effect.path || '/', payload.preview_url);
      if (next.origin === origin && payload.transport?.mode === 'iframe') frame.src = next.href;
      else if (previewWindow && !previewWindow.closed) previewWindow.postMessage(message, origin);
    } else if ((effect.type === 'scroll' || effect.type === 'demo') && origin) {
      if (payload.transport?.mode === 'iframe') {
        try { frame.contentWindow?.postMessage(message, origin); } catch { /* the action log still records the step */ }
        try {
          const el = effect.selector ? frame.contentDocument?.querySelector(effect.selector) : null;
          el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch { /* cross-origin preview */ }
      } else if (previewWindow && !previewWindow.closed) previewWindow.postMessage(message, origin);
    } else if (effect.type === 'build_log') {
      buildPanel.hidden = false;
      buildPanel.innerHTML = `<b>Build update</b><p>${esc(effect.summary || '')}</p><p class="mut">${esc(String(effect.at || '').slice(0, 16))}</p>`;
    }
  };
  const persist = async (action: Record<string, unknown>, item: HTMLLIElement) => {
    try {
      await post(`/api/projects/${projectId}/handover/action`, { session_id: sessionId, name: action.name, path: action.path || '', selector_or_label: action.selector_or_label || '', id: action.id || '' });
    } catch { item.dataset.failed = '1'; item.append(document.createTextNode(' (not saved)')); }
  };
  const finishTool = (approved: boolean) => {
    if (!pending) return;
    const current = pending;
    pending = null;
    confirmBox.hidden = true;
    if (!approved || !current.decision?.ok) {
      send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: current.callId, output: JSON.stringify({ approved: false, error: current.decision?.error || 'The client declined.' }) } });
      send({ type: 'response.create' });
      return;
    }
    deliver(current.decision);
    const entry = actionLogEntry(current.decision);
    const item = appendLog(entry);
    send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: current.callId, output: JSON.stringify({ approved: true, applied: true, line: current.decision.line }) } });
    send({ type: 'response.create' });
    if (sessionId) persist(current.action, item);
  };
  const onVoiceEvent = (event: any) => {
    if (event.type === 'response.function_call_arguments.done') {
      let args: Record<string, unknown> = {};
      try { args = JSON.parse(event.arguments || '{}'); } catch { return; }
      const action = { name: event.name, path: args.path, selector_or_label: args.selector_or_label, id: args.id };
      const decision = gateWalkthroughAction(action, gateContext());
      pending = { callId: event.call_id, action, decision };
      if (!decision.ok || !decision.confirm) { finishTool(decision.ok); return; }
      confirmTitle.textContent = 'Run this demo?';
      confirmDescription.textContent = decision.line || 'Alex wants to trigger a pre-approved demo.';
      confirmBox.hidden = false;
      confirmYes.focus();
      return;
    }
    if (event.type === 'session.closed') { cleanupVoice(); return; }
    if (event.type === 'input_audio_buffer.speech_started') say('Alex is listening', 'Speak naturally. You can interrupt.', 'Listening', 'connected');
    if (event.type === 'response.created') say('Alex is speaking', 'The preview moves as Alex describes it.', 'Speaking', 'speaking');
    if (event.type === 'response.output_audio_transcript.delta' || event.type === 'response.audio_transcript.delta') addTranscript('Alex', String(event.delta || ''), true);
    if (event.type === 'conversation.item.input_audio_transcription.completed') addTranscript('You', String(event.transcript || ''));
    if (event.type === 'response.output_audio_transcript.done' || event.type === 'response.audio_transcript.done') say('Live with Alex', 'Alex is walking you through your Blueprint. Interrupt any time.', 'Connected', 'connected');
  };
  const cleanupVoice = () => {
    if (closeTimer) window.clearTimeout(closeTimer);
    closeTimer = undefined;
    confirmBox.hidden = true;
    voice?.close();
    voice = null;
    start.disabled = false;
    mute.disabled = true;
    end.disabled = !sessionId;
    mute.textContent = 'Mute';
    if (recap.hidden) say('Walkthrough paused', 'Start again to keep going, or end the session to post the recap.', 'Ready');
    transcriptStatus.textContent = transcript.childElementCount ? 'Kept on this project' : 'Not recording';
  };
  const renderHistory = (sessions: any[]) => {
    const past = (sessions || []).filter((item) => item.ended_at || (item.action_log || []).length || item.recap_text);
    history.innerHTML = past.length ? past.map((item) => `<article><b>${esc(String(item.started_at || '').slice(0, 16))}${item.ended_at ? '' : ' · open'}</b><ol>${(item.action_log || []).map((entry: any) => `<li><time>${esc(String(entry.at || '').slice(11, 19))}</time> ${esc(entry.line || '')}</li>`).join('') || '<li class="mut">No actions recorded.</li>'}</ol>${(item.transcript || []).map((line: any) => `<p><b>${esc(line.speaker || '')}:</b> ${esc(line.text || '')}</p>`).join('')}${item.recap_text ? `<p>${esc(item.recap_text)}</p>` : ''}</article>`).join('') : '<p class="mut">Nothing saved yet. A finished walkthrough stays on this project.</p>';
  };
  const showRoom = () => {
    const project = payload.context?.project || {};
    schedule.href = `/book?topic=${encodeURIComponent(`Handover: ${String(project.name || 'project').slice(0, 48)}`.slice(0, 60))}`;
    const embed = payload.transport?.mode === 'iframe' && payload.preview_url;
    frame.hidden = !embed;
    fallback.hidden = !!embed;
    if (embed) frame.src = payload.preview_url;
    const origin = location.origin;
    bridgeNote.textContent = `<script src="${origin}/handover-bridge.js" data-origin="${origin}"></script>`;
    const open = (payload.sessions || []).find((item: any) => !item.ended_at);
    if (open) { sessionId = open.id; paintLog(open.action_log || []); start.textContent = 'Resume voice'; }
    renderHistory(payload.sessions || []);
    boot.hidden = true;
    gate.hidden = true;
    room.hidden = false;
    say(project.name || 'Handover', 'Alex already has your Blueprint and the build log. Start when you are ready. No booking is needed.', 'Ready');
  };

  confirmYes.addEventListener('click', () => finishTool(true));
  confirmNo.addEventListener('click', () => finishTool(false));
  openTab.addEventListener('click', () => {
    if (!payload?.preview_url) return;
    previewWindow = window.open(payload.preview_url, 'valetrace-handover-preview');
  });
  window.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.source === 'valetrace-handover' && data.type === 'ready') previewWindow = event.source as Window;
  });
  questionForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = questionForm.querySelector('input') as HTMLInputElement;
    const body = input.value.trim();
    if (!body) return;
    error.textContent = '';
    try {
      await post(`/api/projects/${projectId}/handover/question`, { question: body });
      noted.push({ body, drafted: true });
      input.value = '';
      sub.textContent = 'Saved as a draft for our team. It is not sent until you confirm it in the project messages.';
    } catch (cause) {
      noted.push({ body, drafted: false });
      error.textContent = cause instanceof Error ? cause.message : 'We could not save that question. Please try again.';
    }
  });
  start.addEventListener('click', async () => {
    if (voice) return;
    start.disabled = true;
    error.textContent = '';
    say('Connecting', 'Opening the voice session with your project already loaded.', 'Connecting');
    try {
      const started = await post(`/api/projects/${projectId}/handover`, {});
      sessionId = started.id;
      if (started.action_log) paintLog(started.action_log);
      transcriptLines.clear();
      voice = await openRealtimeSession({
        audio,
        headers: { 'x-handover-project': projectId },
        onConnection: (next) => {
          if (next === 'connected') {
            say('Live with Alex', 'Alex will walk you through your Blueprint, feature by feature.', 'Connected', 'connected');
            transcriptStatus.textContent = 'Live · saved with this project';
            send({ type: 'response.create' });
          } else if (next === 'playback') sub.textContent = 'If you cannot hear Alex, use your browser audio controls.';
          else if (next === 'failed' || next === 'disconnected') error.textContent = 'The voice connection was interrupted. End the session and try again.';
        },
        onEvent: onVoiceEvent,
      });
      mute.disabled = false;
      end.disabled = false;
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'The walkthrough could not start. Please try again.';
      cleanupVoice();
    }
  });
  mute.addEventListener('click', () => {
    if (!voice) return;
    const enabled = voice.micEnabled();
    voice.setMicEnabled(!enabled);
    mute.textContent = enabled ? 'Unmute' : 'Mute';
    mute.setAttribute('aria-pressed', String(enabled));
  });
  end.addEventListener('click', async () => {
    end.disabled = true;
    error.textContent = '';
    if (voice) {
      say('Ending', 'Saving the recap to your project messages.', 'Ending');
      voice.requestClose();
      closeTimer = window.setTimeout(() => voice?.close(), 4000);
    }
    try {
      if (!sessionId) {
        const started = await post(`/api/projects/${projectId}/handover`, {});
        sessionId = started.id;
      }
      const done = await post(`/api/projects/${projectId}/handover/end`, { session_id: sessionId, questions: noted, transcript: transcriptPayload() });
      recap.hidden = false;
      recap.innerHTML = `<b>Recap saved to your project messages</b><p>${esc(done.recap_text || '')}</p><a href="/portal#/messages/${projectId}">Open messages</a>`;
      sessionId = 0;
      say('Walkthrough saved', 'The recap is in your messages. Draft questions stay drafts until you confirm them.', 'Ready');
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'We could not save the recap. Please try again.';
    }
    cleanupVoice();
    try {
      const fresh = await fetch(`/api/projects/${projectId}/handover`, { cache: 'no-store' });
      if (fresh.ok) { payload = await fresh.json(); csrf = payload.csrf || csrf; renderHistory(payload.sessions || []); }
    } catch { /* the recap on screen is enough */ }
  });

  const back = document.getElementById('hoBack');
  if (back && /^\d+$/.test(projectId)) back.setAttribute('href', `/portal#/overview/${projectId}`);
  (async () => {
    if (!/^\d+$/.test(projectId)) { showGate('<b>We could not find this project.</b><p><a href="/portal">Back to your client room</a></p>'); return; }
    try {
      const response = await fetch(`/api/projects/${projectId}/handover`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) { showGate('<b>Sign in to walk through this project.</b><p><a class="btn btn-sig btn-sm" href="/portal">Go to sign-in</a></p>'); return; }
      if (!response.ok) { showGate(`<b>${esc(data.error || 'We could not open the walkthrough. Please try again.')}</b><p><a href="/portal">Back to your client room</a></p>`); return; }
      payload = data;
      csrf = data.csrf || '';
      if (!data.ready) { showGate(`<b>This project is not ready for handover yet.</b><p class="mut">The walkthrough opens when launch is finished.</p><p><a href="/portal#/overview/${projectId}">Back to the project</a></p>`); return; }
      showRoom();
    } catch {
      showGate('<b>We could not load the walkthrough.</b><p><button class="btn btn-sm" type="button" onclick="location.reload()">Try again</button></p>');
    }
  })();
}
