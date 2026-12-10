import { http, HttpResponse } from "msw";
import * as csv from "@/lib/csv";
import { server } from "@/mocks/node";
import { renderInWorkspace, screen, within } from "@/test/render";
import { Dashboard } from "./Dashboard";

const panel = (name: string) => screen.getByRole("region", { name });
const bars = (name: string) =>
  within(panel(name))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("Dashboard", () => {
  it("shows a skeleton, then the seeded portfolio numbers", async () => {
    renderInWorkspace(<Dashboard />, { as: "manager" });
    expect(await screen.findByRole("status", { name: "Loading dashboard" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await screen.findByText("Open requests");

    expect(screen.getByText("Open requests").nextSibling).toHaveTextContent("20");
    expect(screen.getByText("Overdue").nextSibling).toHaveTextContent("4");
    expect(bars("Open by building")).toEqual(["Harbor View Lofts7", "Maple Court7", "The Linden6"]);
    expect(bars("Overdue by urgency")).toEqual(["Emergency0", "High2", "Normal1", "Low1"]);
    expect(bars("Coordinator workload")).toEqual(["Grace Adeyemi14", "Theo Marchetti6"]);
    expect(
      within(panel("Overdue by urgency")).getByText(/High 2, Normal 1, Low 1/),
    ).toBeInTheDocument();
  });

  it("shows week-on-week trends, on-time performance, buildings and vendors", async () => {
    renderInWorkspace(<Dashboard />, { as: "manager" });
    await screen.findByText("Open requests");

    expect(screen.getByText("On-time rate").nextSibling).toHaveTextContent(/^\d+%$/);
    expect(screen.getByText("Resolved this week").nextSibling).toHaveTextContent(/^\d+$/);
    expect(within(panel("On-time performance")).getByText("Breached")).toBeInTheDocument();
    expect(within(panel("Request volume, last 7 days")).getByText("Opened")).toBeInTheDocument();
    expect(within(panel("Buildings")).getAllByRole("listitem")).toHaveLength(3);
    expect(within(panel("Vendor status")).getAllByText("On site").length).toBeGreaterThan(0);
  });

  it("shows the 7-day volume as a table", async () => {
    const { user } = renderInWorkspace(<Dashboard />, { as: "manager" });
    await screen.findByText("Open requests");
    const volume = panel("Request volume, last 7 days");
    await user.click(within(volume).getByRole("button", { name: "Show table" }));
    const table = within(volume).getByRole("table", { name: "Request volume, last 7 days" });
    expect(within(table).getAllByRole("row")).toHaveLength(8);
  });

  it("shows a 30-day range with dates and a matching table", async () => {
    const { user } = renderInWorkspace(<Dashboard days={30} />, { as: "manager" });
    await screen.findByText("Open requests");
    expect(screen.getByText("Resolved, last 30 days").nextSibling).toHaveTextContent(/^\d+$/);
    const volume = panel("Request volume, last 30 days");
    await user.click(within(volume).getByRole("button", { name: "Show table" }));
    const table = within(volume).getByRole("table", { name: "Request volume, last 30 days" });
    expect(within(table).getAllByRole("row")).toHaveLength(31);
    expect(within(table).getByRole("columnheader", { name: "Date" })).toBeInTheDocument();
  });

  it("switches a chart to an accessible table and back", async () => {
    const { user } = renderInWorkspace(<Dashboard />, { as: "manager" });
    await screen.findByText("Open requests");
    const workload = panel("Coordinator workload");
    const toggle = within(workload).getByRole("button", { name: "Show table" });
    await user.click(toggle);

    const table = within(workload).getByRole("table", { name: "Coordinator workload" });
    const grace = within(table).getByRole("rowheader", { name: "Grace Adeyemi" }).closest("tr")!;
    expect(within(grace).getAllByRole("cell").at(-1)).toHaveTextContent("14");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Coordinator", "New", "Triaged", "Scheduled", "In progress", "Total"]);

    await user.click(within(workload).getByRole("button", { name: "Show chart" }));
    expect(within(workload).queryByRole("table")).not.toBeInTheDocument();
  });

  it("downloads the seeded workload and the selected range as csv", async () => {
    const download = vi.spyOn(csv, "downloadCsv").mockImplementation(() => {});
    const { user } = renderInWorkspace(<Dashboard days={30} />, { as: "manager" });
    await screen.findByText("Open requests");

    await user.click(screen.getByRole("button", { name: "Download Coordinator workload as CSV" }));
    const [workloadFile, workloadCsv] = download.mock.calls[0]!;
    expect(workloadFile).toBe("keyway-coordinator-workload.csv");
    const [header, grace] = workloadCsv.split("\r\n");
    expect(header).toBe("Coordinator,New,Triaged,Scheduled,In progress,Total");
    expect(grace).toMatch(/^Grace Adeyemi,(\d+,){4}14$/);

    await user.click(
      screen.getByRole("button", { name: "Download Request volume, last 30 days as CSV" }),
    );
    const [volumeFile, volumeCsv] = download.mock.calls[1]!;
    expect(volumeFile).toBe("keyway-request-volume-last-30-days.csv");
    expect(volumeCsv.trimEnd().split("\r\n")).toHaveLength(31);
  });

  it("shows an empty state when there is no data", async () => {
    server.use(
      http.get("*/api/dashboard", () =>
        HttpResponse.json({
          totals: { open: 0, overdue: 0, resolved30d: 0, avgResolveHours30d: null },
          openByBuilding: [],
          resolveTimeByBuilding: [],
          overdueByUrgency: [],
          workload: [],
          period: { days: 7, opened: 0, openedPrev: 0, resolved: 0, resolvedPrev: 0 },
          daily: [],
          onTime: { met: 0, atRisk: 0, breached: 0 },
          buildingHealth: [],
          vendors: [],
        }),
      ),
    );
    renderInWorkspace(<Dashboard />, { as: "manager" });
    expect(await screen.findByRole("heading", { name: "No requests yet" })).toBeInTheDocument();
  });

  it("shows an error with a working retry", async () => {
    server.use(
      http.get(
        "*/api/dashboard",
        () => HttpResponse.json({ title: "Boom", status: 500 }, { status: 500 }),
        {
          once: true,
        },
      ),
    );
    const { user } = renderInWorkspace(<Dashboard />, { as: "manager" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the dashboard");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Open requests")).toBeInTheDocument();
  });
});
