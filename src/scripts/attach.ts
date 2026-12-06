// Drag-and-drop attachment picker: uploads each file to /api/attach and keeps the returned tokens.
export type Att = { el: HTMLElement; tokens: () => string[]; reset: () => void };
const MAX = 1.5 * 1024 * 1024, ACC = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.key,.zip,.fig,.sketch,.psd,.ai,.json,.mp4,.mov';
const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
export function mountAttach(host: HTMLElement, opts: { max?: number; compact?: boolean } = {}): Att {
  const max = opts.max || 5, items: { token?: string; name: string }[] = [];
  host.classList.add('att8'); if (opts.compact) host.classList.add('att8-c');
  host.innerHTML = `<label class="att8-drop" tabindex="0"><input type="file" multiple accept="${ACC}" hidden aria-label="Attach files" />
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>
    <span><b>Attach files</b> <span class="mut">— drag & drop or browse · briefs, designs, docs · up to ${max} files, 1.5 MB each</span></span></label><ul class="att8-list" aria-live="polite"></ul>`;
  const inp = host.querySelector('input')!, list = host.querySelector('ul')!, drop = host.querySelector('.att8-drop') as HTMLElement;
  const add = async (f: File) => {
    if (items.length >= max) return;
    const li = document.createElement('li'), it: { token?: string; name: string } = { name: f.name }; items.push(it);
    li.innerHTML = `<span class="att8-n">${f.name.replace(/</g, '&lt;')}</span><span class="mut">${kb(f.size)}</span><i class="att8-bar"><b></b></i><button type="button" aria-label="Remove ${f.name.replace(/"/g, '')}">×</button>`;
    list.append(li); li.querySelector('button')!.onclick = () => { items.splice(items.indexOf(it), 1); li.remove(); };
    if (f.size > MAX) { li.classList.add('err'); li.querySelector('.mut')!.textContent = 'Too large (max 1.5 MB) — share a link instead'; items.splice(items.indexOf(it), 1); return; }
    const fd = new FormData(); fd.append('file', f);
    await new Promise<void>((res) => {
      const x = new XMLHttpRequest(); x.open('POST', '/api/attach');
      x.upload.onprogress = (e) => { (li.querySelector('.att8-bar b') as HTMLElement).style.width = (e.loaded / e.total) * 100 + '%'; };
      x.onload = () => { let j: any = {}; try { j = JSON.parse(x.responseText); } catch {}
        if (x.status === 200 && j.token) { it.token = j.token; li.classList.add('ok'); } else { li.classList.add('err'); li.querySelector('.mut')!.textContent = j.error || 'Upload failed'; items.splice(items.indexOf(it), 1); } res(); };
      x.onerror = () => { li.classList.add('err'); items.splice(items.indexOf(it), 1); res(); }; x.send(fd);
    });
  };
  inp.onchange = () => { [...(inp.files || [])].forEach(add); inp.value = ''; };
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => [...((e as DragEvent).dataTransfer?.files || [])].forEach(add));
  return { el: host, tokens: () => items.filter((i) => i.token).map((i) => i.token!), reset: () => { items.length = 0; list.innerHTML = ''; } };
}
