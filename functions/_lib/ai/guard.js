const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, fifty: 50 };
const MONEY = /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\b\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:USD|usd|dollars?)\b|\$\s?\d+(?:\.\d+)?\s*k\b|\b\d+(?:\.\d+)?\s*k(?:\s*USD)?\b|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty)(?:\s*(?:to|or|-|–)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty))?\s+thousand(?:\s+dollars)?\b/gi;
const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?\b|\bnext\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bin\s+\d+\s+weeks?\b|\bby\s+end\s+of\s+month\b/gi;

export function moneyValue(raw) {
  const text = String(raw).toLowerCase();
  const word = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty)\s+thousand\b/);
  if (word) return WORD_NUM[word[1]] * 1000;
  const numThousand = text.match(/\b(\d+(?:\.\d+)?)\s+thousand\b/);
  if (numThousand) return Number(numThousand[1]) * 1000;
  const k = text.match(/(\d+(?:\.\d+)?)\s*k\b/);
  if (k) return Number(k[1]) * 1000;
  return Number(String(raw).replace(/[^\d.]/g, ''));
}

/** Extract all numeric dollar amounts mentioned in a string (including "2 or 3 thousand" -> [2000, 3000]). */
export function moneyValues(raw) {
  const text = String(raw || '').toLowerCase();
  const out = [];
  const rangeThousand = text.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty)\s*(?:to|or|-|–)\s*(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|fifty)\s+thousand\b/);
  if (rangeThousand) {
    for (const part of [rangeThousand[1], rangeThousand[2]]) {
      const n = WORD_NUM[part] ?? Number(part);
      if (Number.isFinite(n) && n > 0) out.push(n * 1000);
    }
    return out;
  }
  const v = moneyValue(raw);
  if (Number.isFinite(v) && v > 0) out.push(v);
  return out;
}

export function allowedAmounts(packages = [], extras = []) {
  const set = new Set(extras.map(Number).filter((n) => Number.isFinite(n) && n > 0));
  for (const item of packages) {
    if (item && item.min != null) set.add(Number(item.min));
    if (item && item.max != null) set.add(Number(item.max));
  }
  return set;
}

export function ungroundedClaims(text, { amounts = new Set(), dates = [] } = {}) {
  const money = [];
  for (const match of String(text || '').matchAll(MONEY)) {
    const vals = moneyValues(match[0]);
    if (!vals.length) continue;
    const ok = vals.every((n) => amounts.has(n) || amounts.has(Math.round(n)));
    if (!ok) money.push(match[0]);
  }
  const allowedDates = new Set(dates.map((d) => String(d).toLowerCase()));
  const foundDates = [];
  for (const match of String(text || '').matchAll(DATE)) {
    if (!allowedDates.has(match[0].toLowerCase())) foundDates.push(match[0]);
  }
  return { money, dates: foundDates, flagged: money.length > 0 || foundDates.length > 0 };
}
