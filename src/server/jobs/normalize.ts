import { sha256 } from "../crypto";

export type WorkModeValue = "REMOTE" | "HYBRID" | "ONSITE" | "UNKNOWN";
export type EmploymentValue = "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERNSHIP" | "TEMPORARY" | "UNKNOWN";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", bull: "•", hellip: "…" };

export function decodeEntities(value: string) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

/** Converts HTML (or entity-encoded HTML) into plain text. Nothing renders job HTML. */
export function htmlToText(input: string) {
  let text = /&lt;\/?[a-z]/i.test(input) ? decodeEntities(input) : input;
  text = text
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr)>|<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z!][^>]*>/gi, "");
  return decodeEntities(text).replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const clean = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function normalizeCompany(company: string) {
  return clean(company)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(private|pvt|limited|ltd|inc|incorporated|llc|llp|plc|corp|corporation|gmbh)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTitle(title: string) {
  return clean(title)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\bsr\b\.?/g, "senior")
    .replace(/\bjr\b\.?/g, "junior")
    .replace(/[^a-z0-9+#. ]/g, " ")
    .replace(/\.(?!\w)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CITY_ALIASES: [RegExp, string][] = [
  [/\bbangalore\b/g, "bengaluru"], [/\bgurgaon\b/g, "gurugram"], [/\bbombay\b/g, "mumbai"],
  [/\bmadras\b/g, "chennai"], [/\bcalcutta\b/g, "kolkata"], [/\bpoona\b/g, "pune"], [/\bnew delhi\b/g, "delhi"],
];

export function canonicalPlace(value: string) {
  return CITY_ALIASES.reduce((text, [from, to]) => text.replace(from, to), clean(value));
}

export function normalizeLocation(location: string | null | undefined) {
  const first = canonicalPlace(location ?? "").split(/[,;|/(]| - /)[0];
  return first.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function fingerprint(job: { company: string; title: string; location?: string | null }) {
  return sha256([normalizeCompany(job.company), normalizeTitle(job.title), normalizeLocation(job.location)].join("|"));
}

const TRACKING = /^(utm_.+|ref|refid|referrer|trk|trackingid|tracking|src|source|gh_src|lever-source.*|lever-origin|fbclid|gclid|mc_cid|mc_eid|position|pagenum|sid|se|v)$/i;

export function canonicalUrl(raw: string) {
  try {
    const url = new URL(raw.trim());
    url.hash = "";
    url.protocol = "https:";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    const params = [...url.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    url.search = new URLSearchParams(params).toString();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return raw.trim();
  }
}

function shingles(text: string) {
  const words = clean(text).match(/[a-z0-9]+/g) ?? [];
  const set = new Set<string>();
  for (let i = 0; i + 3 <= words.length; i++) set.add(words.slice(i, i + 3).join(" "));
  return set;
}

/** Jaccard similarity of three-word shingles, from 0 to 1. */
export function textSimilarity(a: string, b: string) {
  const x = shingles(a);
  const y = shingles(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const s of x) if (y.has(s)) shared++;
  return shared / (x.size + y.size - shared);
}

/** Decides whether a posting with a matching fingerprint is the same opening. */
export function isSameOpening(
  incoming: { platform: string; description: string },
  existing: { platforms: string[]; description: string },
) {
  if (!existing.platforms.includes(incoming.platform)) return true;
  return textSimilarity(incoming.description, existing.description) >= 0.9;
}

export function detectWorkMode(title: string, location: string, description = ""): WorkModeValue {
  const head = `${title} ${location}`;
  if (/\bhybrid\b/i.test(head)) return "HYBRID";
  if (/\bremote\b|work from home|\bwfh\b/i.test(head)) return "REMOTE";
  if (/\bon[- ]?site\b|\bin[- ]office\b/i.test(head)) return "ONSITE";
  if (/\b(hybrid (work|role|model|position)|work mode\s*:\s*hybrid)\b/i.test(description)) return "HYBRID";
  if (/\b(fully remote|100% remote|remote[- ]first|work mode\s*:\s*remote)\b/i.test(description)) return "REMOTE";
  if (/\b(work from office|work mode\s*:\s*on[- ]?site)\b/i.test(description)) return "ONSITE";
  return "UNKNOWN";
}

export function detectEmploymentType(value: string): EmploymentValue {
  if (/intern(ship)?\b/i.test(value)) return "INTERNSHIP";
  if (/part[ _-]?time/i.test(value)) return "PART_TIME";
  if (/contract|freelance/i.test(value)) return "CONTRACT";
  if (/temporary|\btemp\b/i.test(value)) return "TEMPORARY";
  if (/full[ _-]?time|permanent|\bregular\b/i.test(value)) return "FULL_TIME";
  return "UNKNOWN";
}

export function parseExperience(text: string): { min: number | null; max: number | null } {
  const range = text.match(/\b(\d{1,2})\s*(?:\+)?\s*(?:-|–|—|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/i);
  if (range && +range[1] <= +range[2] && +range[2] <= 40) return { min: +range[1], max: +range[2] };
  const single =
    text.match(/\b(\d{1,2})\s*\+\s*(?:years?|yrs?)\b/i) ??
    text.match(/\b(?:minimum|at least|min\.?)\s*(?:of\s*)?(\d{1,2})\s*(?:years?|yrs?)\b/i) ??
    text.match(/\b(\d{1,2})\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[\w/-]+){0,3}?\s+experience\b/i);
  if (single && +single[1] <= 30) return { min: +single[1], max: null };
  return { min: null, max: null };
}

export function parseSalary(text: string): { min: number | null; max: number | null; currency: string | null } {
  const lakh = text.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?)\b/i);
  if (lakh) return { min: Math.round(+lakh[1] * 100000), max: Math.round(+lakh[2] * 100000), currency: "INR" };
  const money = text.match(/(₹|\$|£|€|\b(?:INR|USD|GBP|EUR))\s?(\d{1,3}(?:,\d{2,3})+|\d{2,3}[kK])\s*(?:-|–|to)\s*(?:₹|\$|£|€|INR|USD|GBP|EUR)?\s?(\d{1,3}(?:,\d{2,3})+|\d{2,3}[kK])/);
  if (money) {
    const amount = (v: string) => (/k$/i.test(v) ? parseInt(v, 10) * 1000 : Number(v.replace(/,/g, "")));
    const currency = ({ "₹": "INR", $: "USD", "£": "GBP", "€": "EUR" } as Record<string, string>)[money[1]] ?? money[1].toUpperCase();
    const min = amount(money[2]);
    const max = amount(money[3]);
    // Small figures are hourly or monthly rates, which are not comparable to annual pay.
    if (min >= 10000 && max >= min && max <= 1_000_000_000) return { min, max, currency };
  }
  return { min: null, max: null, currency: null };
}

export function extractQualifications(description: string) {
  const degree = /\b(bachelor|master|ph\.?d|degree|b\.?\s?tech|m\.?\s?tech|b\.e\.|bca|mca|b\.?sc|m\.?sc|diploma|certification|certified|graduate)\b/i;
  const lines = description.split(/\n|(?<=\.)\s+/).map((l) => l.trim()).filter((l) => degree.test(l) && l.length < 400);
  return lines.slice(0, 5).join("\n") || null;
}

/** Only returns an address the posting explicitly asks applications to be sent to. */
export function extractApplyEmail(description: string) {
  const match = description.match(
    /\b(?:send|e-?mail|share|mail|forward|submit|apply)\b[^\n]{0,100}?\b(?:resume|cv|application|apply)?\b[^\n]{0,80}?\b(?:to|at)\b[:\s]*([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i,
  );
  return match?.[1].toLowerCase() ?? null;
}
