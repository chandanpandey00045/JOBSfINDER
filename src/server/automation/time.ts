/** Timezone arithmetic using the platform's own zone data. */

export function isValidTimezone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function zonedParts(date: Date, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return { year: +parts.year, month: +parts.month, day: +parts.day, hour: +parts.hour, minute: +parts.minute, second: +parts.second };
}

/** The instant at which the zone's wall clock reads the given time. */
export function zonedToUtc(year: number, month: number, day: number, hour: number, zone: string) {
  const target = Date.UTC(year, month - 1, day, hour);
  let guess = target;
  // Two passes settle daylight-saving changes.
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), zone);
    guess += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return new Date(guess);
}

export function startOfDay(zone: string, now = new Date()) {
  const p = zonedParts(now, zone);
  return zonedToUtc(p.year, p.month, p.day, 0, zone);
}

export const localDate = (zone: string, now = new Date()) => {
  const p = zonedParts(now, zone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
};

export function nextRunAt(hour: number, zone: string, from = new Date()) {
  const p = zonedParts(from, zone);
  for (let offset = 0; offset < 3; offset++) {
    const candidate = zonedToUtc(p.year, p.month, p.day + offset, hour, zone);
    if (candidate > from) return candidate;
  }
  return new Date(from.getTime() + 86_400_000);
}
