// Alex reply signals. Replies may only repeat facts passed in.

const HARD_SELL = /\b(book a call now|only \d+ (slot|left)|act now|limited time|don'?t miss|last chance|hurry|expires tonight)\b/i;

export function objectionKind(text) {
  const q = String(text || '');
  if (/\b(too expensive|can'?t afford|out of (my )?budget|price concern|costs? too much|cheaper)\b/i.test(q)) return 'price';
  if (/\b(how (long|soon)|timeline|take too long|weeks|when can you (start|finish)|deadline)\b/i.test(q)) return 'timeline';
  if (/\b(trust|testimonial|reviews?|case stud|who have you|portfolio|proof)\b/i.test(q)) return 'trust';
  return null;
}

export function objectionReply(kind, facts = {}) {
  if (kind === 'price') {
    const lines = (facts.packages || []).map((p) => `${p.name}: ${p.range}`).filter(Boolean);
    return [
      'Published package ranges, not a custom price:',
      lines.join('\n') || 'Package ranges are on /pricing.',
      '',
      `Payment split: ${facts.paymentTerms || 'The written proposal states the split.'}`,
      'A proposal is one fixed price. Nothing is billed until you accept it.',
      '[[card:estimate]]',
    ].join('\n');
  }
  if (kind === 'timeline') {
    return [
      `Published timelines start at ${facts.exampleTimeline || 'the ranges on /pricing'}. I will not invent a start date.`,
      `Current capacity: ${facts.capacityText || 'I do not have a live queue count in this reply.'}`,
      '[[card:brief]]',
    ].join('\n');
  }
  if (kind === 'trust') {
    if (facts.testimonials?.length) return `Notes clients approved for publication:\n${facts.testimonials.map((t) => `“${t}”`).join('\n')}\n[[card:brief]]`;
    if (facts.cases?.length) return `Case studies published with client consent:\n${facts.cases.join('\n')}\n[[card:brief]]`;
    return `There are no published client testimonials yet. Concept work on the site is labelled as a concept, not a real client. Guarantee: ${facts.guarantee || 'see /guarantee.'}\n[[card:brief]]`;
  }
  return '';
}

export function readinessSignal({ userTurns = 0, chars = 0, sawPricing = false, askedToBook = false } = {}) {
  if (userTurns <= 1) return 'listen';
  if (askedToBook && userTurns >= 3 && (chars >= 40 || sawPricing)) return 'book';
  if (sawPricing && chars >= 40 && userTurns >= 3) return 'call';
  if (chars >= 40 && userTurns >= 2) return 'estimate';
  if (userTurns >= 2) return 'draft';
  return 'listen';
}

export function nextStepMarker(signal) {
  if (signal === 'draft') return '[[card:brief]]';
  if (signal === 'estimate') return '[[card:estimate]]';
  if (signal === 'call' || signal === 'book') return '[[card:meeting]]';
  return '';
}

export function isHardSell(text) {
  return HARD_SELL.test(String(text || ''));
}

export function wantsSlots(text) {
  return /\b(available|availability|open slots|what times|book a|meeting time)\b/i.test(String(text || ''));
}

export function guardAlexReply(text, signal, userText = '') {
  let out = String(text || '').replace(HARD_SELL, '').trim();
  if (signal === 'listen' || signal === 'draft') out = out.replace(/\[\[\s*card\s*:\s*meeting\s*\]\]/gi, '').trim();
  const marker = nextStepMarker(signal);
  if (marker && !out.includes(marker)) out = `${out}\n${marker}`.trim();
  if (wantsSlots(userText) && !out.includes('[[card:slots]]')) out = `${out}\n[[card:slots]]`.trim();
  return out;
}

export function scoreLead({ userTurns = 0, specific = false, sawPricing = false, gaveEmail = false, askedToBook = false } = {}) {
  if (gaveEmail && (askedToBook || (specific && sawPricing && userTurns >= 2))) return 'hot';
  if (userTurns >= 3 || specific || sawPricing) return 'warm';
  return 'cold';
}

export function carryContext(messages = []) {
  const user = messages.filter((m) => m && m.role === 'user').map((m) => String(m.content || '').trim()).filter(Boolean);
  const blob = user.join('\n');
  const budget = (blob.match(/under \$500|\$500[–-]1,500|\$1,500[–-]3,000|\$3,000[–-]5,000|\$5,000\+|not sure yet|budget[^\n.]{0,48}/i) || [])[0] || '';
  const timeline = (blob.match(/\b(\d+\s*(day|days|week|weeks|month|months)|asap|no rush|this quarter)\b/i) || [])[0] || '';
  const industry = (blob.match(/\b(clinic|healthcare|saas|shop|store|ecommerce|finance|education|real estate|restaurant|logistics)\b/i) || [])[0] || '';
  const projectType = (blob.match(/\b(website|web app|mvp|mobile app|shop|store|ai|automation|dashboard)\b/i) || [])[0] || '';
  return { summary: blob.slice(0, 1500), budget, timeline, industry, projectType };
}

export function followupEmail({ topic, resumeUrl, unsubscribeUrl }) {
  const subject = 'Following up on what you asked';
  const text = [
    `You asked about ${topic || 'a project'} on Valetrace.`,
    'There is no deadline on this note. If it is still useful, your draft is here:',
    resumeUrl || '/start',
    '',
    'You can ignore this email. We will not send another one about this conversation.',
    unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : 'Reply with "unsubscribe" and we will stop.',
  ].join('\n');
  return { subject, text };
}

export function followupAllowed(text) {
  return !isHardSell(text) && !/\b(only \d+|slots? left|limited time)\b/i.test(text || '') && /unsubscribe/i.test(text || '');
}
