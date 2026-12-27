import { reportVital, routePattern, setVitalsReporter } from "./web-vitals";

describe("routePattern", () => {
  it.each([
    ["/", "/"],
    ["/dashboard", "/dashboard"],
    ["/requests/new", "/requests/new"],
    ["/requests/req_1017", "/requests/[id]"],
    ["/messages/thr_amara/", "/messages/[id]"],
  ])("turns %s into %s", (path, pattern) => expect(routePattern(path)).toBe(pattern));
});

describe("reportVital", () => {
  afterEach(() => {
    setVitalsReporter(null);
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, "sendBeacon");
  });

  it("rounds values and hides record IDs", () => {
    const reporter = vi.fn();
    setVitalsReporter(reporter);
    reportVital({ name: "LCP", value: 1234.56, rating: "good" }, "/requests/req_1017");
    reportVital({ name: "CLS", value: 0.12345, rating: "needs-improvement" }, "/dashboard");
    expect(reporter.mock.calls).toEqual([
      [{ name: "LCP", value: 1235, rating: "good", route: "/requests/[id]" }],
      [{ name: "CLS", value: 0.123, rating: "needs-improvement", route: "/dashboard" }],
    ]);
  });

  it("skips metrics that aren't Core Web Vitals", () => {
    const reporter = vi.fn();
    setVitalsReporter(reporter);
    reportVital({ name: "Next.js-hydration", value: 80 }, "/dashboard");
    reportVital({ name: "TTFB", value: 80 }, "/dashboard");
    expect(reporter).not.toHaveBeenCalled();
  });

  it("sends a beacon only when a URL is configured", () => {
    const beacon = vi.fn();
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    reportVital({ name: "INP", value: 90, rating: "good" }, "/requests");
    expect(beacon).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_PUBLIC_VITALS_URL", "https://vitals.example/collect");
    reportVital({ name: "INP", value: 90, rating: "good" }, "/requests");
    expect(beacon).toHaveBeenCalledExactlyOnceWith(
      "https://vitals.example/collect",
      JSON.stringify({ name: "INP", value: 90, rating: "good", route: "/requests" }),
    );
  });
});
