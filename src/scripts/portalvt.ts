type Esc = (s: string) => string;

export function buildLogView(p: { id: number }, vt: any, esc: Esc, ago: (t: string) => string) {
  const rows = (vt?.buildLog?.[p.id] || []) as any[];
  const invited = !!vt?.github?.[p.id]?.invited;
  const chips = [['all', 'All'], ['pass', 'Passing'], ['fail', 'Needs attention']];
  const feed = rows.length
    ? rows.map((row) => {
      const ci = ['pass', 'fail', 'pending'].includes(row.ci_status) ? row.ci_status : 'pending';
      const link = invited && row.url ? `<a class="underline text-[13px]" href="${esc(row.url)}" target="_blank" rel="noopener">View commit</a>` : '';
      const reviewed = row.human_reviewed ? '<span class="vt-badge">Human-reviewed</span>' : '';
      return `<article class="vt-feed-row" data-ci="${ci}" data-id="${row.id}"><i class="vt-ci" data-ci="${ci}" aria-hidden="true"></i><div><p>${esc(row.summary || '')}</p><p class="mut text-[12.5px] mt-1 flex flex-wrap gap-2 items-center"><span>${esc(ago(row.created_at || ''))}</span><span class="vt-badge">${esc(ci)}</span>${reviewed}${link}</p></div></article>`;
    }).join('')
    : '<div class="empty15"><b>Your first update appears here as soon as we push code.</b></div>';
  return `<div class="vt-filters" role="group" aria-label="Filter the build log">${chips.map(([id, label], i) => `<button type="button" class="btn btn-ghost btn-sm" data-blf="${id}" aria-pressed="${i ? 'false' : 'true'}">${label}</button>`).join('')}</div><div class="vt-feed">${feed}</div>`;
}
