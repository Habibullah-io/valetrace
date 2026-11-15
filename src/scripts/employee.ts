type MeetingSession = { id: string; token: string };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let session: MeetingSession | null = null;
let recognition: any = null;
let speakReplies = false;
let busy = false;
let sentMessages = 0;
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
function addMessage(role: 'user' | 'alex', text: string) {
  const row = document.createElement('div'); row.className = `meet-msg ${role === 'user' ? 'user' : 'alex'}`;
  row.innerHTML = `<span class="meet-msg-name">${role === 'user' ? 'YOU' : 'ALEX · VALETRACE'}</span><p>${escapeHtml(text)}</p>`;
  $('meet-messages').append(row); $('meet-messages').scrollTop = $('meet-messages').scrollHeight;
}
async function start(e: SubmitEvent) {
  e.preventDefault(); const form = e.currentTarget as HTMLFormElement; const data = new FormData(form);
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!; button.disabled = true; button.textContent = 'Starting…'; $('meet-start-error').textContent = '';
  try {
    const r = await fetch('/api/meet/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: data.get('name'), email: data.get('email'), company: data.get('company'), consent: data.get('consent') === 'on' }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not start session.');
    session = { id: j.id, token: j.token }; $('meet-consent').hidden = true; $('meet-chat').hidden = false;
  } catch (err) { $('meet-start-error').textContent = (err as Error).message; button.disabled = false; button.innerHTML = 'Start conversation <span>→</span>'; }
}
async function send(text: string) {
  if (!session || busy || !text.trim()) return; busy = true; $('meet-chat-error').textContent = ''; addMessage('user', text.trim());
  const submit = $('meet-send').querySelector<HTMLButtonElement>('button[type=submit]')!; submit.disabled = true;
  const waiting = document.createElement('div'); waiting.className = 'meet-msg alex'; waiting.innerHTML = '<span class="meet-msg-name">ALEX · VALETRACE</span><p>Thinking…</p>'; $('meet-messages').append(waiting); $('meet-messages').scrollTop = $('meet-messages').scrollHeight;
  try {
    const r = await fetch('/api/meet/message', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...session, message: text }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not send message.');
    waiting.remove(); sentMessages++; addMessage('alex', j.text); if (speakReplies && 'speechSynthesis' in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(j.text)); }
  } catch (err) { waiting.remove(); $('meet-chat-error').textContent = (err as Error).message; }
  finally { busy = false; submit.disabled = false; }
}
async function finish() {
  if (!session) return; const button = $('meet-finish') as HTMLButtonElement; button.disabled = true; button.textContent = 'Saving…';
  try { const r = await fetch('/api/meet/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(session) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Could not save conversation.'); session = null; $('meet-chat').hidden = true; $('meet-done').hidden = false; if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  catch (err) { $('meet-chat-error').textContent = (err as Error).message; button.disabled = false; button.textContent = 'Finish & send summary →'; }
}
function setupVoice() {
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const button = $('meet-voice') as HTMLButtonElement;
  if (!SpeechRecognition) { button.disabled = true; $('meet-voice-status').textContent = 'Voice input is not supported in this browser'; return; }
  recognition = new SpeechRecognition(); recognition.lang = navigator.language || 'en-US'; recognition.interimResults = false; recognition.maxAlternatives = 1;
  recognition.onresult = (event: any) => { const text = event.results?.[0]?.[0]?.transcript || ''; const area = $('meet-send').querySelector<HTMLTextAreaElement>('textarea')!; area.value = [area.value, text].filter(Boolean).join(' ').slice(0, 2400); area.focus(); };
  recognition.onerror = () => { button.setAttribute('aria-pressed', 'false'); $('meet-voice-status').textContent = 'Voice input unavailable · use text'; };
  recognition.onend = () => { button.setAttribute('aria-pressed', 'false'); $('meet-voice-status').textContent = 'Text is always available'; };
  button.addEventListener('click', () => { if (button.getAttribute('aria-pressed') === 'true') recognition.stop(); else { button.setAttribute('aria-pressed', 'true'); $('meet-voice-status').textContent = 'Listening… speak now'; recognition.start(); } });
}
$('meet-start').addEventListener('submit', start);
$('meet-send').addEventListener('submit', e => { e.preventDefault(); const area = $('meet-send').querySelector<HTMLTextAreaElement>('textarea')!; const value = area.value.trim(); if (!value) return; area.value = ''; void send(value); });
$('meet-finish').addEventListener('click', finish);
$('meet-speak').addEventListener('click', () => { speakReplies = !speakReplies; $('meet-speak').setAttribute('aria-pressed', String(speakReplies)); $('meet-speak').querySelector('span')!.textContent = speakReplies ? 'Read replies on' : 'Read replies'; if (!speakReplies && 'speechSynthesis' in window) speechSynthesis.cancel(); });
setupVoice();
// Save the conversation if the visitor leaves without pressing Finish.
addEventListener('pagehide', () => {
  if (!session || !sentMessages || !('sendBeacon' in navigator)) return;
  navigator.sendBeacon('/api/meet/finish', new Blob([JSON.stringify(session)], { type: 'application/json' }));
});
