/** The parts of a Web Vitals metric worth keeping. No user, building or record IDs. */
export type Vital = {
  name: string;
  value: number;
  rating: string;
  /** Route shape, e.g. "/requests/[id]", so visits to the same page group together. */
  route: string;
};

type Metric = { name: string; value: number; rating?: string };
type Reporter = (vital: Vital) => void;

const CORE_VITALS = new Set(["LCP", "INP", "CLS"]);
const STATIC_CHILDREN = new Set(["new"]);

/** Everything below the first path segment is a record ID, except known static pages. */
export function routePattern(pathname: string) {
  const [section, ...rest] = pathname.split("/").filter(Boolean);
  if (!section) return "/";
  return `/${[section, ...rest.map((part) => (STATIC_CHILDREN.has(part) ? part : "[id]"))].join("/")}`;
}

/** Sends to NEXT_PUBLIC_VITALS_URL when it's set; a beacon still goes out as the page closes. */
const sendBeacon: Reporter = (vital) => {
  const url = process.env.NEXT_PUBLIC_VITALS_URL;
  if (url) navigator.sendBeacon?.(url, JSON.stringify(vital));
};

let reporter: Reporter = sendBeacon;

export function setVitalsReporter(next: Reporter | null) {
  reporter = next ?? sendBeacon;
}

/** Reports LCP, INP and CLS only; Next also measures its own timings, which we don't track. */
export function reportVital(metric: Metric, pathname: string) {
  if (!CORE_VITALS.has(metric.name)) return;
  reporter({
    name: metric.name,
    // CLS is a small score; the others are milliseconds.
    value: metric.name === "CLS" ? Number(metric.value.toFixed(3)) : Math.round(metric.value),
    rating: metric.rating ?? "unknown",
    route: routePattern(pathname),
  });
}
