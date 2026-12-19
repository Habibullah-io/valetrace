import { openRealtimeSession, type RealtimeHandle } from './realtime';

/* Meet Alex: a live planning room. Replies stream token by token, the brief fills in as you talk,
   voice runs in the browser (Web Speech) with the server voice stacks as a fallback. */

type Brief = { goal: string; users: string; features: string[]; budget: string; timeline: string; questions: string[] };
type RoomState = 'idle' | 'listening' | 'thinking' | 'speaking';
type Mode = 'text' | 'browser' | 'workers' | 'realtime';
const STEPS = ['goal', 'users', 'features', 'budget', 'timeline'] as const;
const FIELDS = ['goal', 'users', 'features', 'budget', 'timeline', 'questions'] as const;
const emptyBrief = (): Brief => ({ goal: '', users: '', features: [], budget: '', timeline: '', questions: [] });
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const CHIPS: Record<string, string[]> = {
  start: ['I have an idea for an app', 'I need an online store', 'I want a website for my business', 'I need a custom tool for my team', 'What does it cost?'],
  users: ['My customers', 'My staff or team', 'Both customers and staff'],
  features: ['Online payments', 'Accounts and sign-in', 'Booking or scheduling', 'An admin dashboard'],
  budget: ['Under $2,000', '$2,000–$10,000', '$10,000–$30,000', 'Not sure yet. What do you suggest?'],
  timeline: ['As soon as possible', 'Within 1–2 months', 'In about 3 months', 'No fixed date'],
  review: ['That covers it. Let’s review the brief', 'I have a question first'],
};
const REVIEW_CHIP = 'That covers it. Let’s review the brief';
const GREETING = "Hi, I'm Alex, Valetrace's AI planning assistant. I'm not a person. I'll ask a few simple questions and write your project brief as we talk, and then our engineers take it from there. What would you like to build?";

const room = byId('mr');
if (room) initRoom(room);

function initRoom(room: HTMLElement) {
  const headline = byId('meetHeadline')!, sub = byId('meetSub')!, error = byId('meetError')!, state = byId('meetState')!;
  const transcript = byId('meetTranscript')!, transcriptStatus = byId('transcriptStatus')!;
  const start = byId<HTMLButtonElement>('meetStart')!, textJoin = byId<HTMLButtonElement>('meetTextJoin')!;
  const mute = byId<HTMLButtonElement>('meetMute')!, end = byId<HTMLButtonElement>('meetEnd')!;
  const talk = byId<HTMLButtonElement>('mrTalk')!, modeBtn = byId<HTMLButtonElement>('mrMode')!, voiceOut = byId<HTMLButtonElement>('mrVoiceOut')!;
  const stopBtn = byId<HTMLButtonElement>('mrStop')!, captionToggle = byId<HTMLButtonElement>('captionToggle')!;
  const chips = byId('mrChips')!, input = byId<HTMLInputElement>('meetSay')!, audio = byId<HTMLAudioElement>('alexAudio')!;
  const capWho = byId('mrCapWho')!, capText = byId('mrCapText')!, announcer = byId('mrAnnounce')!;
  const consentAi = byId<HTMLInputElement>('consentAi'), consentSave = byId<HTMLInputElement>('consentSave');
  const confirm = byId('meetConfirm')!, confirmTitle = byId('confirmTitle')!, confirmDescription = byId('confirmDescription')!;
  const confirmYes = byId<HTMLButtonElement>('confirmYes')!, confirmNo = byId<HTMLButtonElement>('confirmNo')!;
  const timerEl = byId('mrTimer')!, liveText = byId('mrLiveText')!;
  const meetingToken = new URLSearchParams(location.search).get('token') || '';
  const invite = new URLSearchParams(location.search).get('invite') || '';

  let phase: 'lobby' | 'live' | 'summary' = 'lobby';
  let mode: Mode = 'text';
  let voice: RealtimeHandle | null = null;
  let meetingId = '';
  let meetingSecret = '';
  let brief: Brief = emptyBrief();
  let startedAt = 0;
  let timer = 0;
  let closed = true;
  let lastUser = '';
  let userTurns = 0;
  let turnAbort: AbortController | null = null;
  let alexNow = '';
  let verifyTimer: number | undefined;
  let pending: { callId: string; name: string; args: Record<string, unknown> } | null = null;
  const authHeaders = () => ({ 'content-type': 'application/json', ...(meetingSecret ? { 'x-meeting-secret': meetingSecret } : {}) });

  /* ---------- theme and panels ---------- */
  const html = document.documentElement;
  byId('mrTheme')?.addEventListener('click', () => {
    const next = html.dataset.ptheme === 'light' ? 'dark' : 'light';
    html.dataset.ptheme = next; html.style.background = next === 'light' ? '#f5f2ed' : '#0b0a09'; html.style.colorScheme = next;
    try { localStorage.setItem('vs_ptheme', next); } catch { /* private mode */ }
    orb.refreshColors();
  });
  document.querySelectorAll<HTMLButtonElement>('.mr-tabs [data-tab]').forEach((tab) => tab.addEventListener('click', () => {
    room.dataset.tab = tab.dataset.tab || 'brief';
    document.querySelectorAll<HTMLButtonElement>('.mr-tabs [data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
  }));

  /* ---------- Alex's presence: an orb with orbit nodes and a live waveform ---------- */
  const orb = createOrb(byId<HTMLCanvasElement>('mrOrb')!, room);
  const meterBars = [...document.querySelectorAll<HTMLElement>('.mr-meter i')];
  let micLevel = 0;
  const bump = (value = 0.7) => { micLevel = Math.max(micLevel, value * (0.7 + Math.random() * 0.3)); };
  const meterLoop = () => {
    micLevel *= 0.9; orb.setLevel(micLevel);
    meterBars.forEach((bar, i) => { bar.style.height = Math.max(3, Math.min(14, 3 + micLevel * 14 * (0.5 + Math.abs(Math.sin(Date.now() / 120 + i))))) + 'px'; });
    requestAnimationFrame(meterLoop);
  };
  if (!reduced) requestAnimationFrame(meterLoop);

  const setState = (next: RoomState, label?: string) => {
    room.dataset.state = next;
    orb.setState(next);
    state.textContent = next;
    const ptt = mode === 'browser' && !handsFree;
    headline.textContent = label || (next === 'thinking' ? 'Alex is thinking…'
      : next === 'speaking' ? (mode === 'text' ? 'Alex is replying' : 'Alex is speaking · talk or press Esc to interrupt')
      : next === 'listening' ? (mode === 'text' ? 'Your turn: type or tap a suggestion' : ptt ? 'Hold “Hold to talk” or the Space bar and speak' : micOn ? 'Listening… speak naturally' : 'Your mic is muted')
      : phase === 'live' ? 'Your turn' : 'Ready when you are');
    stopBtn.disabled = !(next === 'thinking' || next === 'speaking');
  };

  /* ---------- captions and transcript ---------- */
  const caption = (who: string, text: string) => { capWho.textContent = who; capText.textContent = text.length > 260 ? '…' + text.slice(-260) : text; };
  const announce = (text: string) => { announcer.textContent = ''; window.setTimeout(() => { announcer.textContent = text; }, 40); };
  const addLine = (who: 'You' | 'Alex', text: string, live = false) => {
    transcript.querySelector('.mr-empty')?.remove();
    const node = document.createElement('p');
    node.className = 'mr-msg ' + (who === 'Alex' ? 'is-alex' : 'is-you');
    const label = document.createElement('b'); label.textContent = who;
    const body = document.createElement('span'); body.textContent = text;
    node.append(label, body);
    if (live) node.setAttribute('aria-hidden', 'true');
    transcript.append(node);
    transcript.scrollTop = transcript.scrollHeight;
    return {
      set(value: string) { body.textContent = value; transcript.scrollTop = transcript.scrollHeight; },
      done() { node.removeAttribute('aria-hidden'); },
      cut() { node.classList.add('is-cut'); node.removeAttribute('aria-hidden'); },
      remove() { node.remove(); },
    };
  };
  captionToggle.addEventListener('click', () => {
    const on = room.dataset.captions === 'off';
    room.dataset.captions = on ? 'on' : 'off';
    captionToggle.setAttribute('aria-pressed', String(on));
  });

  /* ---------- the live brief ---------- */
  const normalize = (raw: any): Brief => {
    const b = emptyBrief();
    if (!raw || typeof raw !== 'object') return b;
    for (const key of FIELDS) {
      const value = raw[key];
      if (key === 'features' || key === 'questions') b[key] = Array.isArray(value) ? value.map(String).filter(Boolean).slice(0, 10) : [];
      else b[key] = typeof value === 'string' ? value : '';
    }
    return b;
  };
  const filled = (b: Brief, key: string) => { const v = (b as any)[key]; return Array.isArray(v) ? v.length > 0 : !!v; };
  const progress = () => {
    const done = STEPS.filter((key) => filled(brief, key));
    const next = STEPS.find((key) => !filled(brief, key)) || 'review';
    return { done, next };
  };
  const renderBrief = (changed: string[] = []) => {
    for (const key of FIELDS) {
      const box = document.querySelector<HTMLElement>('.mr-field[data-field="' + key + '"]');
      const dd = box?.querySelector('dd');
      if (!box || !dd) continue;
      const value = (brief as any)[key];
      if (Array.isArray(value)) {
        dd.textContent = '';
        if (value.length) { const ul = document.createElement('ul'); for (const item of value) { const li = document.createElement('li'); li.textContent = item; ul.append(li); } dd.append(ul); }
      } else dd.textContent = value;
      box.classList.toggle('is-filled', filled(brief, key));
      if (changed.includes(key) && filled(brief, key)) {
        box.classList.remove('is-new'); void box.offsetWidth; box.classList.add('is-new');
        if (!reduced) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    const { done, next } = progress();
    byId('mrProgressText')!.textContent = done.length + ' of 5 captured';
    byId('mrTabCount')!.textContent = done.length + '/5';
    byId('mrProgress')!.style.width = (done.length / 5) * 100 + '%';
    document.querySelectorAll<HTMLElement>('#mrSteps [data-step]').forEach((li) => {
      const key = li.dataset.step || '';
      li.classList.toggle('is-done', key !== 'review' && done.includes(key as any));
      if (key === next && phase !== 'lobby') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    if (changed.length) announce('Brief updated: ' + changed.map((key) => byId('mrFields')?.querySelector('[data-field="' + key + '"] dt')?.textContent || key).join(', '));
  };
  const applyBrief = (raw: any, changed: string[] = []) => {
    brief = normalize(raw);
    renderBrief(changed);
    renderChips();
  };
  const renderChips = () => {
    chips.textContent = '';
    if (phase !== 'live') return;
    const list = userTurns === 0 ? CHIPS.start : CHIPS[progress().next] || [];
    for (const text of list) {
      const chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'mr-chip'; chip.textContent = text;
      chip.addEventListener('click', () => { if (text === REVIEW_CHIP) endMeeting(); else sendTurn(text); });
      chips.append(chip);
    }
  };
  const updateBriefFrom = async (user: string, alex: string) => {
    if (!meetingId || !user) return;
    try {
      const res = await fetch('/api/meet/brief', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, user, alex, brief }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.brief) applyBrief(data.brief, data.changed || []);
    } catch { /* the brief catches up on the next turn */ }
  };

  /* ---------- Alex's voice (speechSynthesis), sentence by sentence while tokens stream ---------- */
  const speaker = createSpeaker(() => { if (!turnAbort) afterAlex(); }, () => { if (room.dataset.state !== 'speaking') setState('speaking'); }, () => orb.pulse());
  voiceOut.addEventListener('click', () => {
    const on = voiceOut.getAttribute('aria-pressed') !== 'true';
    voiceOut.setAttribute('aria-pressed', String(on));
    speaker.setEnabled(on);
  });

  /* ---------- your voice (SpeechRecognition) ---------- */
  const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  let rec: any = null;
  let listening = false;
  let micOn = true;
  let handsFree = true;
  let heardFinal = '';
  let sendTimer = 0;
  let pttPending = false;
  const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  const isEcho = (heard: string) => {
    const said = new Set(words(alexNow));
    const got = words(heard);
    if (!got.length) return true;
    return got.filter((w) => said.has(w)).length / got.length >= 0.6;
  };
  const makeRec = () => {
    const r = new SR();
    r.continuous = true; r.interimResults = true; r.maxAlternatives = 1; r.lang = navigator.language || 'en-US';
    r.onstart = () => { listening = true; room.dataset.mic = 'on'; if (!speaker.busy() && !turnAbort) setState('listening'); };
    r.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) heardFinal += result[0].transcript + ' ';
        else interim += result[0].transcript;
      }
      const heard = (heardFinal + interim).trim();
      if (!heard) return;
      if (handsFree && (speaker.busy() || turnAbort)) {
        if (isEcho(heard)) { heardFinal = ''; return; }
        if (heard.split(/\s+/).length < 2) return;
        interruptAlex(true);
      }
      bump(0.9);
      caption('You', heard);
      if (room.dataset.state !== 'listening') setState('listening');
      window.clearTimeout(sendTimer);
      if (handsFree && heardFinal.trim() && !interim) sendTimer = window.setTimeout(commitSpeech, 750);
    };
    r.onspeechstart = () => bump(0.6);
    r.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        micOn = false; listening = false;
        error.textContent = 'Microphone access is blocked, so this meeting continues in text. You can allow the microphone in your browser settings and rejoin.';
        switchToText();
      } else if (event.error === 'audio-capture') error.textContent = 'No microphone was found. You can keep typing.';
      else if (event.error === 'network') error.textContent = 'Speech recognition lost its connection. Keep typing, or try the mic again.';
    };
    r.onend = () => {
      listening = false; room.dataset.mic = 'off';
      if (pttPending) { pttPending = false; commitSpeech(); return; }
      if (mode === 'browser' && phase === 'live' && micOn && handsFree) window.setTimeout(startRec, 200);
    };
    return r;
  };
  const startRec = () => {
    if (!SR || listening || mode !== 'browser' || phase !== 'live') return;
    rec = rec || makeRec();
    try { rec.start(); } catch { /* already running */ }
  };
  const stopRec = () => { try { rec?.stop(); } catch { /* not running */ } };
  const commitSpeech = () => {
    window.clearTimeout(sendTimer);
    const text = heardFinal.trim();
    heardFinal = '';
    if (text) sendTurn(text);
  };
  const switchToText = () => {
    stopRec(); mode = 'text';
    mute.disabled = true; modeBtn.disabled = true; talk.hidden = true;
    mute.setAttribute('aria-pressed', 'false');
    setState('listening');
  };
  const pttDown = (event?: Event) => {
    event?.preventDefault();
    if (mode !== 'browser' || handsFree || phase !== 'live') return;
    interruptAlex(true);
    heardFinal = ''; talk.classList.add('is-held');
    startRec(); setState('listening', 'Listening… release when you are done');
  };
  const pttUp = () => {
    if (!talk.classList.contains('is-held')) return;
    talk.classList.remove('is-held');
    pttPending = true; stopRec();
    window.setTimeout(() => { if (pttPending && !listening) { pttPending = false; commitSpeech(); } }, 1200);
  };
  talk.addEventListener('pointerdown', pttDown);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => talk.addEventListener(name, pttUp));
  talk.addEventListener('keydown', (event) => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) pttDown(event); });
  talk.addEventListener('keyup', (event) => { if (event.key === ' ' || event.key === 'Enter') pttUp(); });
  modeBtn.addEventListener('click', () => {
    handsFree = !handsFree;
    modeBtn.setAttribute('aria-pressed', String(!handsFree));
    byId('mrModeLabel')!.textContent = handsFree ? 'Hands-free' : 'Push to talk';
    talk.hidden = handsFree;
    if (handsFree) startRec(); else stopRec();
    setState(room.dataset.state as RoomState || 'listening');
  });
  mute.addEventListener('click', () => {
    if (mode === 'browser') {
      micOn = !micOn;
      mute.setAttribute('aria-pressed', String(!micOn));
      byId('mrMuteLabel')!.textContent = micOn ? 'Mic' : 'Muted';
      if (micOn && handsFree) startRec(); else stopRec();
      if (!turnAbort && !speaker.busy()) setState('listening');
      return;
    }
    if (!voice) return;
    const enabled = voice.micEnabled();
    voice.setMicEnabled(!enabled);
    mute.setAttribute('aria-pressed', String(enabled));
    byId('mrMuteLabel')!.textContent = enabled ? 'Muted' : 'Mic';
  });

  /* ---------- turns: streamed replies with barge-in ---------- */
  function interruptAlex(byVoice: boolean) {
    const wasBusy = !!turnAbort || speaker.busy();
    speaker.cancel();
    if (turnAbort) { turnAbort.abort(); turnAbort = null; }
    if (voice && mode === 'realtime') voice.send({ type: 'response.cancel' });
    if (wasBusy) setState('listening', byVoice ? 'Go ahead, Alex is listening' : undefined);
  }
  stopBtn.addEventListener('click', () => interruptAlex(false));
  byId('mrTile')?.addEventListener('click', () => { if (turnAbort || speaker.busy()) interruptAlex(false); });

  function afterAlex() {
    if (phase !== 'live') return;
    setState('listening');
    if (mode === 'browser' && micOn && handsFree) startRec();
  }

  async function readSse(res: Response, onEvent: (event: string, data: any) => void) {
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index); buffer = buffer.slice(index + 2);
        let event = 'message'; let data = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        let parsed: any = {};
        try { parsed = data ? JSON.parse(data) : {}; } catch { parsed = {}; }
        onEvent(event, parsed);
      }
    }
  }

  async function sendTurn(raw: string, isRetry = false) {
    const text = raw.trim();
    if (!text || phase !== 'live') return;
    if (!meetingId) { error.textContent = 'Join the meeting first.'; return; }
    interruptAlex(false);
    error.textContent = '';
    lastUser = text;
    if (!isRetry) {
      userTurns += 1;
      addLine('You', text);
      caption('You', text);
    }
    renderChips();
    if (voice && mode === 'realtime') {
      voice.send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
      voice.send({ type: 'response.create' });
      return;
    }
    const controller = new AbortController();
    turnAbort = controller;
    setState('thinking');
    const line = addLine('Alex', '', true);
    let reply = '';
    alexNow = '';
    let failed = '';
    try {
      const res = await fetch('/api/meet/stream', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, text, brief }), signal: controller.signal });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.includes('event-stream')) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Alex could not reply. Please send your message again.');
      }
      await readSse(res, (event, data) => {
        if (controller.signal.aborted) return;
        if (event === 'token') {
          if (!reply) setState('speaking');
          reply += String(data.t || '');
          alexNow = reply; line.set(reply); caption('Alex', reply); speaker.feed(String(data.t || ''));
        } else if (event === 'replace') {
          reply = String(data.text || ''); alexNow = reply; line.set(reply); caption('Alex', reply); speaker.replace(reply);
        } else if (event === 'reply') {
          reply = String(data.text || reply); line.set(reply); line.done(); announce('Alex: ' + reply); speaker.flush();
        } else if (event === 'brief') applyBrief(data.brief, data.changed || []);
        else if (event === 'error') failed = String(data.error || 'Alex could not reply. Please send your message again.');
      });
      if (failed) throw new Error(failed);
    } catch (cause) {
      if (controller.signal.aborted) { if (reply) line.cut(); else line.remove(); return; }
      if (!reply) line.remove(); else line.done();
      const msg = cause instanceof Error ? cause.message : 'Alex could not reply. Please try again.';
      error.replaceChildren(document.createTextNode(msg + ' '));
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.textContent = 'Retry';
      retryBtn.style.cssText = 'margin-left:6px;padding:3px 10px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer;text-decoration:none';
      retryBtn.addEventListener('click', () => sendTurn(text, true));
      error.appendChild(retryBtn);
    } finally {
      if (turnAbort === controller) turnAbort = null;
      if (!controller.signal.aborted && !speaker.busy()) afterAlex();
    }
  }

  document.getElementById('meetText')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendTurn(text);
  });

  /* ---------- server voice fallback: Workers AI turns, xAI or OpenAI realtime ---------- */
  const SERVER_TOOLS = new Set(['search_kb', 'get_pricing', 'get_project_status', 'add_note', 'demo_step', 'read_screen_result', 'propose_followup', 'end_meeting']);
  const send = (event: Record<string, unknown>) => voice?.send(event);
  const actionDetails = (name: string) => {
    if (name === 'open_project_brief') return { title: 'Open your project brief?', description: 'Alex will carry the summary you discussed into the brief. You can review and edit it before sending.' };
    if (name === 'open_client_portal') return { title: 'Open your client room?', description: 'You will leave this meeting and go to your client room.' };
    if (name === 'open_portal_section') return { title: 'Open this section of your client room?', description: 'You will leave this meeting and open the selected section of your client room.' };
    if (name === 'open_services') return { title: 'Explore our services?', description: 'You will leave this meeting and open the services page.' };
    if (name === 'request_scheduled_meeting' || name === 'show_open_slots') return { title: 'See the open times?', description: 'Nothing is booked until you confirm a time.' };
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
          if (event.name === 'add_note' && data.note?.type === 'question' && data.note.text) applyBrief({ ...brief, questions: [...brief.questions, String(data.note.text)] }, ['questions']);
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
    const summary = String(action.args.summary || '').trim().slice(0, 1500);
    let destination = '';
    if (action.name === 'open_project_brief') { endMeeting(); return; }
    if (action.name === 'open_client_portal') destination = '/portal';
    else if (action.name === 'open_portal_section') {
      const allowed = ['overview', 'build', 'approvals', 'timeline', 'messages', 'files', 'assistant', 'mobile', 'invoices', 'settings'];
      const section = String(action.args.section || 'overview');
      destination = '/portal#/' + (allowed.includes(section) ? section : 'overview');
    } else if (action.name === 'open_services') destination = '/services';
    else if (action.name === 'request_scheduled_meeting' || action.name === 'show_open_slots') destination = '/book' + (summary ? '?d=' + encodeURIComponent(summary) : '');
    else if (action.name === 'open_quote') destination = '/quote' + (summary ? '?d=' + encodeURIComponent(summary) : '');
    send({ type: 'response.create' });
    if (destination) window.setTimeout(() => location.assign(destination), 650);
  };
  confirmYes.addEventListener('click', () => finishTool(true));
  confirmNo.addEventListener('click', () => finishTool(false));

  async function connectServerVoice(started: any) {
    if (started.provider === 'workers' && meetingId) {
      const { connectWorkers } = await import('./voice/workers');
      mode = 'workers';
      voice = await connectWorkers({
        meetingId, secret: meetingSecret, audio,
        disclosure: started.sessionConfig?.disclosure,
        maxMinutes: Number(started.caps?.maxMinutes) || 10,
        onUser: (text) => { lastUser = text; userTurns += 1; addLine('You', text); caption('You', text); },
        onAlex: (text) => { addLine('Alex', text); caption('Alex', text); announce('Alex: ' + text); updateBriefFrom(lastUser, text); },
        onState: (next, message) => {
          if (next === 'listening') setState('listening', message || undefined);
          else if (next === 'hearing') { bump(0.8); setState('listening', 'Alex is listening… pause when you are done'); }
          else if (next === 'thinking') setState('thinking');
          else if (next === 'speaking') setState('speaking');
          else if (next === 'quota' || next === 'ended') { voice?.close(); voice = null; switchToText(); error.textContent = message || 'Voice has ended for now. Keep going in text.'; }
          else if (next === 'error' && message) error.textContent = message;
        },
      });
      return;
    }
    let alexText = '';
    const onEvent = (event: any) => {
      handleTool(event);
      if (event.type === 'session.closed') { voice = null; switchToText(); return; }
      if (event.type === 'input_audio_buffer.speech_started') { bump(0.8); setState('listening'); }
      if (event.type === 'response.created') { alexText = ''; setState('thinking'); }
      if (event.type === 'response.output_audio_transcript.delta' || event.type === 'response.audio_transcript.delta') {
        if (!alexText) setState('speaking');
        alexText += String(event.delta || ''); caption('Alex', alexText); orb.pulse();
      }
      if (event.type === 'conversation.item.input_audio_transcription.completed') {
        const text = String(event.transcript || event.text || '').trim();
        if (text) { lastUser = text; userTurns += 1; addLine('You', text); caption('You', text); persist('user', text); }
      }
      if (event.type === 'response.output_audio_transcript.done' || event.type === 'response.audio_transcript.done') {
        if (alexText.trim()) { addLine('Alex', alexText); announce('Alex: ' + alexText); persist('assistant', alexText); updateBriefFrom(lastUser, alexText); }
        setState('listening');
      }
    };
    const onConnection = (next: string) => {
      if (next === 'connected') { setState('listening', 'Connected. Start speaking'); send({ type: 'response.create' }); }
      else if (next === 'failed' || next === 'disconnected') error.textContent = 'The voice connection dropped. You can keep typing, or end the meeting and rejoin.';
    };
    mode = 'realtime';
    if (started.provider === 'xai' && started.ephemeralToken) {
      const { connectXai } = await import('./voice/xai');
      voice = await connectXai({ token: started.ephemeralToken, model: started.sessionConfig?.model, config: started.sessionConfig, audio, onEvent, onConnection });
    } else {
      voice = await openRealtimeSession({ audio, headers: meetingToken ? { 'x-meeting-token': meetingToken } : {}, onConnection, onEvent });
    }
  }
  const persist = (role: 'user' | 'assistant', text: string) => {
    if (!meetingId || !consentSave?.checked) return;
    fetch('/api/meet/message', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ meetingId, id: role + '-' + Date.now(), role, text, kind: 'speech' }) }).catch(() => {});
  };

  /* ---------- scheduled rooms ---------- */
  async function verifyMeeting() {
    if (!meetingToken || phase !== 'lobby') return;
    start.disabled = true; textJoin.disabled = true;
    headline.textContent = 'Checking your meeting link…';
    try {
      const response = await fetch('/api/meeting/verify?token=' + encodeURIComponent(meetingToken), { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'This meeting link is invalid.');
      if (data.can_join) { start.disabled = false; textJoin.disabled = false; headline.textContent = 'Your private room is ready'; }
      else { headline.textContent = 'Your meeting is scheduled'; sub.textContent = 'The room opens 15 minutes before your slot, at ' + new Date(data.opens_at).toLocaleString() + '.'; }
    } catch (cause) { headline.textContent = 'This meeting link cannot be used'; sub.textContent = cause instanceof Error ? cause.message : 'Please email the team for a new link.'; }
  }
  if (meetingToken) { verifyMeeting(); verifyTimer = window.setInterval(verifyMeeting, 30000); }

  /* ---------- joining ---------- */
  const tick = () => {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    timerEl.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };
  async function greet() {
    const line = addLine('Alex', '', true);
    setState('speaking');
    alexNow = GREETING;
    let shown = '';
    const parts = GREETING.match(/\S+\s*/g) || [];
    for (const part of parts) {
      if (phase !== 'live' || alexNow !== GREETING) break;
      shown += part; line.set(shown); caption('Alex', shown); speaker.feed(part);
      if (!reduced) await new Promise((resolve) => window.setTimeout(resolve, 45));
    }
    line.set(GREETING); line.done(); speaker.flush(); announce('Alex: ' + GREETING);
    if (!speaker.busy()) afterAlex();
  }
  async function begin(textOnly: boolean) {
    if (phase !== 'lobby' || start.disabled && !textOnly) return;
    if (consentAi && !consentAi.checked) { error.textContent = 'Please tick the box to confirm you understand Alex is an AI planning assistant.'; consentAi.focus(); return; }
    start.disabled = true; textJoin.disabled = true; error.textContent = '';
    headline.textContent = 'Connecting to Alex…';
    speaker.unlock();
    try {
      const started = await fetch('/api/meet/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: invite ? 'project' : (meetingToken ? 'scheduled' : 'discovery'), token: meetingToken, invite, consent: { ai: true, transcript: !!consentSave?.checked } }) });
      const body = await started.json().catch(() => ({}));
      if (started.status === 401) { location.assign('/portal?next=' + encodeURIComponent(location.pathname + location.search)); return; }
      if (!started.ok) throw new Error(body.error || 'The meeting could not start. Please try again.');
      meetingId = String(body.meetingId || ''); meetingSecret = String(body.meetingSecret || '');
      if (!meetingId) throw new Error('The meeting could not start. Please try again.');
      phase = 'live'; closed = false;
      room.dataset.phase = 'live';
      liveText.textContent = 'Live';
      transcript.textContent = '';
      transcriptStatus.textContent = consentSave?.checked ? 'Saved for follow-up' : 'Not saved';
      startedAt = Date.now(); tick(); timer = window.setInterval(tick, 1000);
      end.disabled = false;
      (window as any).vsConv?.('meet_joined');
      renderBrief(); renderChips();
      const wantsVoice = !textOnly;
      if (wantsVoice && SR) {
        mode = 'browser';
        mute.disabled = false; modeBtn.disabled = false;
        speaker.setEnabled(true); voiceOut.setAttribute('aria-pressed', 'true');
        greet();
      } else if (wantsVoice && !body.textOnly && ['workers', 'xai', 'openai'].includes(body.provider)) {
        speaker.setEnabled(false); voiceOut.setAttribute('aria-pressed', 'false'); voiceOut.disabled = true;
        try { await connectServerVoice(body); mute.disabled = false; setState('listening'); }
        catch (cause) { error.textContent = (cause instanceof Error ? cause.message : 'Voice could not start.') + ' You can keep typing.'; switchToText(); greet(); }
      } else {
        mode = 'text';
        if (wantsVoice) error.textContent = body.reason || 'Voice is not available in this browser, so this meeting continues in text. Chrome, Edge and Safari support voice.';
        speaker.setEnabled(false); voiceOut.setAttribute('aria-pressed', 'false');
        greet();
        input.focus({ preventScroll: true });
      }
    } catch (cause) {
      error.textContent = cause instanceof Error ? cause.message : 'The meeting could not start. Please try again.';
      start.disabled = false; textJoin.disabled = false; headline.textContent = 'Ready when you are';
    }
  }
  start.addEventListener('click', () => begin(false));
  textJoin.addEventListener('click', () => begin(true));

  /* ---------- ending and the summary ---------- */
  const sendEnd = (beacon: boolean) => {
    if (!meetingId || closed) return;
    closed = true;
    const payload = JSON.stringify({ meetingId, secret: meetingSecret, brief });
    if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/meet/end', new Blob([payload], { type: 'application/json' }));
    else fetch('/api/meet/end', { method: 'POST', headers: authHeaders(), body: payload, keepalive: true }).catch(() => {});
  };
  const summary = byId('mrSummary')!, form = byId<HTMLFormElement>('mrSumForm')!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
  const editedBrief = (): Brief => ({
    goal: field('goal').value.trim(), users: field('users').value.trim(),
    features: field('features').value.split('\n').map((s) => s.trim()).filter(Boolean),
    budget: field('budget').value.trim(), timeline: field('timeline').value.trim(),
    questions: field('questions').value.split('\n').map((s) => s.trim()).filter(Boolean),
  });
  const briefText = (b: Brief) => [
    'Project brief from a planning meeting with Alex',
    'Goal: ' + (b.goal || 'not stated'),
    'Who uses it: ' + (b.users || 'not stated'),
    'Must-have features: ' + (b.features.length ? b.features.join('; ') : 'not stated'),
    'Budget (USD): ' + (b.budget || 'not stated'),
    'Timeline: ' + (b.timeline || 'not stated'),
    'Open questions for the engineering team: ' + (b.questions.length ? b.questions.join('; ') : 'none yet'),
  ].join('\n');
  const syncBook = () => { (byId<HTMLAnchorElement>('mrBook')!).href = '/book?d=' + encodeURIComponent(briefText(editedBrief()).slice(0, 1500)); };
  form.addEventListener('input', syncBook);

  function endMeeting() {
    if (phase !== 'live') return;
    interruptAlex(false);
    stopRec();
    if (voice) { try { voice.requestClose(); } catch { /* closing */ } voice.close(); voice = null; }
    sendEnd(false);
    window.clearInterval(timer);
    phase = 'summary';
    room.dataset.phase = 'summary';
    liveText.textContent = 'Ended';
    setState('idle', 'Meeting ended');
    mute.disabled = true; modeBtn.disabled = true; end.disabled = true; talk.hidden = true;
    chips.textContent = '';
    const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
    byId('mrSumTime')!.textContent = minutes + ' min';
    field('goal').value = brief.goal; field('users').value = brief.users; field('features').value = brief.features.join('\n');
    field('budget').value = brief.budget; field('timeline').value = brief.timeline; field('questions').value = brief.questions.join('\n');
    syncBook();
    summary.hidden = false;
    summary.focus();
    fetch('/api/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((data) => {
      const user = data?.user || {};
      if (user.name && !field('name').value) field('name').value = String(user.name);
      if (user.email && !field('email').value) field('email').value = String(user.email);
    }).catch(() => {});
  }
  end.addEventListener('click', endMeeting);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const sumError = byId('mrSumError')!;
    sumError.textContent = '';
    const edited = editedBrief();
    const name = field('name').value.trim(), email = field('email').value.trim();
    if (!edited.goal && !edited.features.length) { sumError.textContent = 'Add a line about what you want to build, so our engineers know where to start.'; field('goal').focus(); return; }
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) { sumError.textContent = 'Add your name and email so our engineers can reply.'; (name ? field('email') : field('name')).focus(); return; }
    const button = byId<HTMLButtonElement>('mrSendBrief')!;
    button.disabled = true; button.lastChild && (button.lastChild.textContent = ' Sending…');
    try {
      const res = await fetch('/api/brief', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        name, email, message: briefText(edited), goal: edited.goal.slice(0, 200), budget_range: edited.budget.slice(0, 40), timeline: edited.timeline.slice(0, 40),
        build_type: 'Planned with Alex', service: 'Planned with Alex', source: 'meet', idem_key: 'meet-' + (meetingId || Date.now()), _gotcha: field('_gotcha').value,
      }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'The brief could not be sent. Please try again.');
      form.hidden = true;
      byId('mrSent')!.hidden = false;
      (window as any).vsConv?.('meet_brief_sent');
    } catch (cause) {
      sumError.textContent = (cause instanceof Error ? cause.message : 'The brief could not be sent.') + ' You can also use the written brief form at /start.';
      button.disabled = false; button.lastChild && (button.lastChild.textContent = ' Send this brief to our engineers');
    }
  });

  /* ---------- keyboard and lifecycle ---------- */
  addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (event.key === 'Escape') {
      if (!confirm.hidden) { finishTool(false); return; }
      if (turnAbort || speaker.busy()) { interruptAlex(false); return; }
    }
    if (typing || phase !== 'live') return;
    if (event.key === ' ' && mode === 'browser' && !handsFree && !event.repeat && target.tagName !== 'BUTTON') pttDown(event);
    else if (event.key.toLowerCase() === 'm' && !event.metaKey && !event.ctrlKey) mute.click();
    else if (event.key.toLowerCase() === 'c' && !event.metaKey && !event.ctrlKey) captionToggle.click();
  });
  addEventListener('keyup', (event) => { if (event.key === ' ' && talk.classList.contains('is-held')) pttUp(); });
  addEventListener('offline', () => { error.textContent = 'You are offline. Your captions and brief stay on this page. Alex replies when the connection returns.'; });
  addEventListener('online', () => { if (error.textContent?.startsWith('You are offline')) error.textContent = ''; });
  addEventListener('pagehide', () => { if (verifyTimer) window.clearInterval(verifyTimer); if (phase === 'live') { speaker.cancel(); sendEnd(true); } });
  renderBrief();
  setState('idle');
}

/* ---------- speechSynthesis queue: speaks whole sentences as they arrive ---------- */
function createSpeaker(onIdle: () => void, onStart: () => void, onWord: () => void) {
  const synth: SpeechSynthesis | null = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let enabled = false;
  let buffer = '';
  let queued = 0;
  let generation = 0;
  let chosen: SpeechSynthesisVoice | null = null;
  const pick = () => {
    if (!synth) return;
    const voices = synth.getVoices();
    const lang = (navigator.language || 'en').slice(0, 2);
    const preferred = [/natural/i, /google us english/i, /samantha/i, /aria/i, /jenny/i, /daniel/i, /google uk english/i];
    const local = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
    const pool = local.length ? local : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    chosen = preferred.map((re) => pool.find((v) => re.test(v.name))).find(Boolean) || pool[0] || null;
  };
  if (synth) { pick(); synth.addEventListener?.('voiceschanged', pick); }
  const speak = (text: string) => {
    const clean = text.replace(/[*_#`]/g, '').trim();
    if (!synth || !enabled || !clean) return;
    const mine = generation;
    const utterance = new SpeechSynthesisUtterance(clean);
    if (chosen) utterance.voice = chosen;
    utterance.rate = 1.04; utterance.pitch = 1;
    utterance.onstart = () => { if (mine === generation) onStart(); };
    utterance.onboundary = () => { if (mine === generation) onWord(); };
    const finish = () => { if (mine !== generation) return; queued = Math.max(0, queued - 1); if (!queued) onIdle(); };
    utterance.onend = finish; utterance.onerror = finish;
    queued += 1;
    synth.speak(utterance);
  };
  return {
    unlock() { if (synth) { try { synth.cancel(); synth.resume(); } catch { /* ignore */ } } },
    setEnabled(on: boolean) { enabled = on && !!synth; if (!enabled) this.cancel(); },
    feed(token: string) {
      if (!enabled) return;
      buffer += token;
      let match: RegExpMatchArray | null;
      while ((match = buffer.match(/^([\s\S]*?[.!?…]["')\]]?)\s+/))) { speak(match[1]); buffer = buffer.slice(match[0].length); }
    },
    flush() { if (enabled && buffer.trim()) speak(buffer); buffer = ''; },
    replace(text: string) { this.cancel(); if (enabled) speak(text); },
    cancel() { generation += 1; buffer = ''; queued = 0; try { synth?.cancel(); } catch { /* ignore */ } },
    busy() { return queued > 0; },
  };
}

/* ---------- the orb: faceted V in orbit, neural nodes, and a waveform ring (canvas) ---------- */
function createOrb(canvas: HTMLCanvasElement, host: HTMLElement) {
  const ctx = canvas.getContext('2d');
  let state: RoomState = 'idle';
  let level = 0;
  let pulse = 0;
  let energy = 0.15;
  let acc = '#ff5a1f', acc2 = '#ff8a4c', ink = '#f2ede4';
  let running = false;
  let visible = true;
  let raf = 0;
  const refreshColors = () => {
    const css = getComputedStyle(host);
    acc = css.getPropertyValue('--ps-acc').trim() || acc;
    acc2 = css.getPropertyValue('--ps-acc2').trim() || acc2;
    ink = css.getPropertyValue('--ps-text').trim() || ink;
    if (!running) draw(performance.now());
  };
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!running) draw(performance.now());
  };
  const alpha = (hex: string, a: number) => {
    const m = hex.replace('#', '');
    if (m.length !== 6) return 'rgba(255,90,31,' + a + ')';
    return 'rgba(' + parseInt(m.slice(0, 2), 16) + ',' + parseInt(m.slice(2, 4), 16) + ',' + parseInt(m.slice(4, 6), 16) + ',' + a + ')';
  };
  function draw(now: number) {
    if (!ctx) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const t = now / 1000;
    const target = state === 'speaking' ? 0.55 + pulse * 0.45 : state === 'listening' ? 0.28 + level * 0.6 : state === 'thinking' ? 0.4 : 0.15;
    energy += (target - energy) * 0.08;
    pulse *= 0.92;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.46;
    const R = Math.min(w, h) * 0.16 * (1 + Math.sin(t * (state === 'speaking' ? 7 : 1.6)) * 0.02 * (1 + energy * 3));
    const glow = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, R * 3.2);
    glow.addColorStop(0, alpha(acc, 0.32 + energy * 0.25)); glow.addColorStop(1, alpha(acc, 0));
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 3.2, 0, Math.PI * 2); ctx.fill();
    for (let ring = 0; ring < 2; ring++) {
      ctx.beginPath();
      const base = R * (1.38 + ring * 0.22);
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const wave = Math.sin(a * (5 + ring * 3) + t * (2.4 + ring) * (state === 'thinking' ? 2 : 1)) * Math.sin(a * 2 - t * 1.3);
        const r = base + wave * R * 0.22 * energy;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = alpha(ring ? acc2 : acc, 0.55 - ring * 0.25);
      ctx.lineWidth = ring ? 1 : 1.6; ctx.stroke();
    }
    const speed = state === 'thinking' ? 1.6 : 0.45;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.35);
    ctx.strokeStyle = alpha(ink, 0.14); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, R * 2.15, R * 0.78, 0, 0, Math.PI * 2); ctx.stroke();
    const nodes: [number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const a = t * speed + (i * Math.PI) / 2;
      nodes.push([Math.cos(a) * R * 2.15, Math.sin(a) * R * 0.78]);
    }
    ctx.strokeStyle = alpha(acc2, 0.25 + energy * 0.3);
    for (const [x, y] of nodes) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x, y); ctx.stroke(); }
    for (const [x, y] of nodes) { ctx.fillStyle = alpha(acc2, 0.9); ctx.beginPath(); ctx.arc(x, y, 3 + energy * 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    const core = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
    core.addColorStop(0, '#ffd2b3'); core.addColorStop(0.45, acc); core.addColorStop(1, '#a83300');
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.moveTo(cx - R * 0.5, cy - R * 0.34); ctx.lineTo(cx, cy + R * 0.5); ctx.lineTo(cx - R * 0.08, cy - R * 0.02); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.beginPath(); ctx.moveTo(cx + R * 0.5, cy - R * 0.34); ctx.lineTo(cx, cy + R * 0.5); ctx.lineTo(cx + R * 0.08, cy - R * 0.02); ctx.closePath(); ctx.fill();
  }
  const loop = (now: number) => {
    if (!running) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  };
  const play = () => {
    if (reduced || running || !visible || document.hidden) return;
    running = true; raf = requestAnimationFrame(loop);
  };
  const pause = () => { running = false; cancelAnimationFrame(raf); };
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((entries) => { visible = entries[0]?.isIntersecting ?? true; if (visible) play(); else pause(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else play(); });
  refreshColors(); resize(); play();
  return {
    setState(next: RoomState) { state = next; if (reduced) { energy = next === 'speaking' ? 0.6 : next === 'idle' ? 0.15 : 0.35; draw(performance.now()); } },
    setLevel(value: number) { level = value; },
    pulse() { pulse = Math.min(1, pulse + 0.5); },
    refreshColors,
  };
}
