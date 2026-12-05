const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export type TimeWindow = { from: number; to: number; label: string };

function pad(n: number) {
  return String(n).padStart(2, '0');
}

export function formatStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function atLocal(y: number, month: number, day: number, h = 0, m = 0): Date {
  return new Date(y, month, day, h, m, 0, 0);
}

function parseClock(q: string): { h: number; m: number } | null {
  const hm = q.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/i);
  if (hm) {
    let h = Number(hm[1]);
    const min = Number(hm[2]);
    const ap = hm[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return { h, m: min };
  }
  const apOnly = q.match(/\b(\d{1,2})\s*(am|pm)\b/i);
  if (apOnly) {
    let h = Number(apOnly[1]);
    const ap = apOnly[2].toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return { h, m: 0 };
  }
  return null;
}

/** Turn phrases like "22nd at 2:16pm" or "yesterday" into a local time window. */
export function parseTimeWindow(query: string, now = Date.now()): TimeWindow | null {
  const q = query.toLowerCase();
  const today = new Date(now);
  const clock = parseClock(q);
  let y = today.getFullYear();
  let month = today.getMonth();
  let day: number | null = null;
  let namedDay = false;

  if (/\byesterday\b/.test(q)) {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    y = d.getFullYear();
    month = d.getMonth();
    day = d.getDate();
    namedDay = true;
  } else if (/\btoday\b/.test(q) || /\blast night\b/.test(q)) {
    day = today.getDate();
    namedDay = true;
  }

  const named = q.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b/,
  );
  if (named) {
    month = MONTHS[named[1]];
    day = Number(named[2]);
    namedDay = true;
  } else {
    const ordinal = q.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
    if (ordinal) {
      day = Number(ordinal[1]);
      namedDay = true;
      if (day > today.getDate() && !named) {
        month = today.getMonth() === 0 ? 11 : today.getMonth() - 1;
        if (today.getMonth() === 0) y -= 1;
      }
    }
  }

  const iso = q.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    y = Number(iso[1]);
    month = Number(iso[2]) - 1;
    day = Number(iso[3]);
    namedDay = true;
  }

  if (day == null && !clock) return null;

  if (day == null) day = today.getDate();

  if (clock) {
    const start = atLocal(y, month, day, clock.h, clock.m).getTime();
    return { from: start - 15 * 60 * 1000, to: start + 15 * 60 * 1000, label: formatStamp(start) };
  }

  if (!namedDay) return null;
  const from = atLocal(y, month, day, 0, 0).getTime();
  const to = atLocal(y, month, day, 23, 59).getTime() + 59_000;
  return { from, to, label: formatStamp(from).slice(0, 10) };
}
