"use client";

import { useReportWebVitals } from "next/web-vitals";
import { reportVital } from "@/lib/web-vitals";

type Metric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];

// Defined once: a new callback would report every metric again. A metric can arrive after an
// in-app navigation, so use the page it was measured on when the browser provides it.
const report = (metric: Metric & { navigationURL?: string }) => {
  const url = new URL(metric.navigationURL ?? window.location.href, window.location.href);
  reportVital(metric, url.pathname);
};

export function WebVitals() {
  useReportWebVitals(report);
  return null;
}
