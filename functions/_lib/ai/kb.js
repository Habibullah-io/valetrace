export const STUDIO_KB = [
  { slug: 'studio-services', type: 'feature', title: 'What Valetrace builds', body: 'Valetrace designs and builds websites, web apps, mobile apps, stores and AI products at a fixed price. Hosting stays on the client account: Vercel, Netlify, AWS, Cloudflare, a VPS, or the app stores.', source: 'site.ts' },
  { slug: 'studio-process', type: 'faq', title: 'How a project runs', body: 'A project moves from a written brief to a written proposal, an approved design, a build with a staging link, a verification checklist, then launch and handover.', source: 'site.ts' },
  { slug: 'studio-prices', type: 'faq', title: 'Where prices come from', body: 'Alex may quote only the published package ranges returned by get_pricing. The final number is a written proposal. Alex does not offer a discount or a deadline.', source: 'site.ts' },
  { slug: 'studio-ai', type: 'limitation', title: 'Alex is a virtual guide for planning', body: 'Alex is Valetrace\'s virtual employee for planning meetings, not a person. Meetings are transcribed when the visitor consents. Audio is not stored. Alex cannot accept a deal or change scope.', source: 'policy' },
];

export function rankEntries(entries, query, limit = 5) {
  const terms = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 2);
  if (!terms.length) return [];
  return (entries || []).map((entry) => {
    const title = String(entry.title || '').toLowerCase();
    const body = String(entry.body || '').toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (title.includes(term)) score += 3;
      if (body.includes(term)) score += 1;
    }
    return { ...entry, score };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score || String(a.slug).localeCompare(String(b.slug))).slice(0, limit);
}
