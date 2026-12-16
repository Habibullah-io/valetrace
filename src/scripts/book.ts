export {};

const form = document.getElementById('bookingForm') as HTMLFormElement | null;
const select = document.getElementById('slot') as HTMLSelectElement | null;
const help = document.getElementById('slotHelp');
const status = document.getElementById('bookStatus');
const submit = document.getElementById('bookSubmit') as HTMLButtonElement | null;
const confirmed = document.getElementById('bookConfirmed');
const confirmedText = document.getElementById('bookConfirmedText');
const join = document.getElementById('bookJoin') as HTMLAnchorElement | null;
const durationLabel = document.getElementById('bookDuration');
if (form && select && help && status && submit && confirmed && confirmedText && join) {
  const pre = new URLSearchParams(location.search);
  const carried = pre.get('d') || sessionStorage.getItem('vs_alex_ctx') || '';
  const notes = document.getElementById('notes') as HTMLTextAreaElement | null;
  const topic = document.getElementById('topic') as HTMLInputElement | null;
  if (notes && carried && !notes.value) notes.value = carried.slice(0, 1500);
  if (topic && pre.get('topic') && !topic.value) topic.value = pre.get('topic')!.slice(0, 60);
  const wanted = pre.get('slot');
  if (wanted) select.dataset.prefer = wanted;
  const format = (slot: string, tz: string) => new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(slot));
  async function loadSlots() {
    select.innerHTML = '<option value="">Loading available times…</option>';
    try {
      const response = await fetch('/api/slots', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'We could not load the available times. Please refresh the page or email the team.');
      select.innerHTML = '<option value="">Choose a time</option>';
      submit.disabled = !data.voice_ready; select.disabled = !data.voice_ready;
      for (const slot of data.slots as string[]) {
        const option = document.createElement('option'); option.value = slot; option.textContent = format(slot, data.tz); select.append(option);
      }
      if (select.dataset.prefer && [...select.options].some((o) => o.value === select.dataset.prefer)) select.value = select.dataset.prefer;
      if (durationLabel) durationLabel.textContent = `${data.duration || 30} minutes`;
      help.textContent = `Times shown in ${data.tz}. Slots update from the studio's availability settings.`;
      if (!data.voice_ready) status.textContent = 'Booking voice meetings is not available yet. Please email the team and we will arrange a time.';
      else if (!data.slots.length) { select.innerHTML = '<option value="">No times currently available</option>'; submit.disabled = true; status.textContent = 'No times are open right now. Please email the team to arrange one.'; }
    } catch (error) {
      submit.disabled = true; select.disabled = true;
      select.innerHTML = '<option value="">Availability unavailable</option>';
      status.textContent = error instanceof Error ? error.message : 'We could not load the available times. Please refresh the page or email the team.';
    }
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); if (!form.reportValidity() || !select.value) return;
    submit.disabled = true; submit.setAttribute('aria-busy', 'true'); status.textContent = 'Confirming your slot…';
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch('/api/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'We could not book this time. Please choose another time or try again.');
      const booked = format(data.slot, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      confirmedText.textContent = `Confirmed for ${booked}. A unique private room link has been created.`;
      join.href = data.join_url; confirmed.hidden = false; form.hidden = true; status.textContent = '';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'We could not confirm your meeting. Please try again, or email the team.'; await loadSlots();
    } finally { submit.disabled = false; submit.removeAttribute('aria-busy'); }
  });
  loadSlots();
}
