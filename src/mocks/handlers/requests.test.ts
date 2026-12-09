import { requestDetailSchema, requestListSchema, requestSchema } from "@/features/requests/schema";
import { localDate, zonedTimeToUtc } from "@/features/requests/time";
import { api, type ApiError } from "@/lib/api-client";
import { postRaw, statusOf as status } from "@/test/api";
import { signInAs } from "@/test/session";

const tomorrow = () => {
  const date = new Date(Date.now() + 86_400_000);
  return localDate(date, "America/New_York");
};

const validCreate = () => ({
  category: "electrical",
  urgency: "normal",
  title: "Bathroom exhaust fan rattles",
  description: "The fan makes a loud rattling noise when switched on.",
  location: "bathroom",
  preferredWindows: [{ date: tomorrow(), slot: "morning" }],
  permissionToEnter: true,
});

/** A window tomorrow, 10:00 to 12:00 New York time. */
const visitWindow = () => ({
  start: zonedTimeToUtc(tomorrow(), "10:00", "America/New_York").toISOString(),
  end: zonedTimeToUtc(tomorrow(), "12:00", "America/New_York").toISOString(),
});

const post = (path: string, body?: unknown) => api.post(path, requestDetailSchema, body);

describe("GET /api/requests and /api/requests/:id", () => {
  it("residents see only their own unit", async () => {
    signInAs("resident");
    const requests = await api.get("/requests", requestListSchema);
    expect(requests.length).toBeGreaterThan(0);
    expect(new Set(requests.map((request) => request.unitId))).toEqual(new Set(["unit_hvl_4b"]));
  });

  it("coordinators see only the active building, and may not list another", async () => {
    signInAs("coordinator");
    const requests = await api.get("/requests", requestListSchema, {
      query: { buildingId: "bld_harbor" },
    });
    expect(new Set(requests.map((request) => request.buildingId))).toEqual(new Set(["bld_harbor"]));
    expect(
      await status(api.get("/requests", requestListSchema, { query: { buildingId: "bld_maple" } })),
    ).toBe(404);
  });

  it("sorts newest first (the queue filters and sorts on the client)", async () => {
    signInAs("coordinator");
    const all = await api.get("/requests", requestListSchema);
    expect(all.map((r) => r.createdAt)).toEqual([...all.map((r) => r.createdAt)].sort().reverse());
  });

  it("returns 404 for a request outside scope, not 403", async () => {
    signInAs("usr_res_diego");
    expect(await status(api.get("/requests/req_001", requestSchema))).toBe(404);
    signInAs("usr_coord_theo");
    expect(await status(api.get("/requests/req_001", requestSchema))).toBe(404);
    signInAs("manager");
    expect(await status(api.get("/requests/req_001", requestSchema))).toBe(200);
  });

  it("undoes a start the same coordinator just made, back to scheduled", async () => {
    signInAs("coordinator");
    await post("/requests/req_023/start");
    const undone = await post("/requests/req_023/undo-start");
    expect(undone).toMatchObject({ status: "scheduled", visitWindow: expect.any(Object) });
    expect(undone.timeline.at(-1)).toMatchObject({
      type: "start_undone",
      fromStatus: "in_progress",
      toStatus: "scheduled",
      actorId: "usr_coord_grace",
    });
    expect(await status(post("/requests/req_023/undo-start"))).toBe(409);
  });

  it("undoes a start only within a minute, by the same coordinator, before anything else", async () => {
    signInAs("coordinator");
    // KW-1017 was started days ago.
    const late = await post("/requests/req_017/undo-start").catch((caught: ApiError) => caught);
    expect(late).toMatchObject({ status: 409, problem: { code: "UNDO_WINDOW_CLOSED" } });
    await post("/requests/req_023/start");
    signInAs("resident");
    expect(await status(post("/requests/req_023/undo-start"))).toBe(403);
    signInAs("manager");
    expect(await status(post("/requests/req_023/undo-start"))).toBe(403);
    signInAs("usr_coord_theo");
    expect(await status(post("/requests/req_023/undo-start"))).toBe(404);
  });

  it("requires a session", async () => {
    expect(await status(api.get("/requests", requestListSchema))).toBe(401);
    expect(await status(api.get("/requests/req_001", requestSchema))).toBe(401);
  });
});

describe("POST /api/requests", () => {
  it("creates a request owned by the signed-in resident", async () => {
    signInAs("resident");
    const created = await post("/requests", {
      ...validCreate(),
      unitId: "unit_hvl_7a",
      residentId: "usr_res_diego",
    });
    expect(created).toMatchObject({
      number: "KW-1031",
      status: "new",
      unitId: "unit_hvl_4b",
      residentId: "usr_res_amara",
      buildingId: "bld_harbor",
      coordinatorId: "usr_coord_grace",
      unitLabel: "4B",
    });
    expect(created.timeline.map((event) => event.type)).toEqual(["created"]);
  });

  it("rejects invalid input with field errors, and other roles with 403", async () => {
    signInAs("resident");
    const error = await post("/requests", { ...validCreate(), title: "x" }).catch(
      (caught: ApiError) => caught,
    );
    expect(error).toMatchObject({ status: 422 });
    expect((error as ApiError).problem.errors).toHaveProperty("title");

    signInAs("coordinator");
    expect(await status(post("/requests", validCreate()))).toBe(403);
  });
});

describe("workflow actions", () => {
  it("moves KW-1030 from new to resolved with a timeline event per step", async () => {
    signInAs("coordinator");
    await post("/requests/req_030/triage", { urgency: "emergency" });
    await post("/requests/req_030/assign", { vendorId: "ven_tidewater" });
    const scheduled = await post("/requests/req_030/schedule", visitWindow());
    expect(scheduled).toMatchObject({ status: "scheduled", vendorName: "Tidewater Plumbing Co." });
    await post("/requests/req_030/start");
    const resolved = await post("/requests/req_030/resolve", { resolutionNote: "Replaced valve." });
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolvedAt).not.toBeNull();
    expect(resolved.timeline.slice(1).map((event) => [event.fromStatus, event.toStatus])).toEqual([
      ["new", "triaged"],
      ["triaged", "triaged"],
      ["triaged", "scheduled"],
      ["scheduled", "in_progress"],
      ["in_progress", "resolved"],
    ]);
    expect(resolved.timeline.map((event) => event.type)).toEqual([
      "created",
      "triaged",
      "vendor_assigned",
      "scheduled",
      "started",
      "resolved",
    ]);
  });

  it("returns 409 for a transition the status machine doesn't allow", async () => {
    signInAs("coordinator");
    expect(await status(post("/requests/req_030/start"))).toBe(409);
    expect(await status(post("/requests/req_030/assign", { vendorId: "ven_tidewater" }))).toBe(409);
    expect(await status(post("/requests/req_001/resolve", { resolutionNote: "Again" }))).toBe(409);
    // KW-1012 is triaged without a vendor.
    expect(await status(post("/requests/req_012/schedule", visitWindow()))).toBe(409);
  });

  it("validates bodies with 422", async () => {
    signInAs("coordinator");
    expect(await status(post("/requests/req_030/triage", { urgency: "soon" }))).toBe(422);
    // KW-1014 is triaged with a vendor; a window in the past is rejected.
    const past = { start: "2020-01-01T15:00:00Z", end: "2020-01-01T16:00:00Z" };
    expect(await status(post("/requests/req_014/schedule", past))).toBe(422);
    expect(await status(post("/requests/req_014/assign", { vendorId: "ven_nobody" }))).toBe(422);
    expect(await status(post("/requests/req_017/resolve", { resolutionNote: "" }))).toBe(422);
  });

  it("rejects a vendor who doesn't serve the request's building with 422", async () => {
    signInAs("usr_coord_theo");
    // Plumb & Level serves Harbor and Maple, not The Linden (KW-1019).
    const error = await post("/requests/req_019/assign", { vendorId: "ven_plumblevel" }).catch(
      (caught: ApiError) => caught,
    );
    expect(error).toMatchObject({ status: 422 });
    expect((error as ApiError).problem.errors).toHaveProperty("vendorId");
  });

  it("changes an assigned vendor with a reason, keeping status and visit window (2.9)", async () => {
    signInAs("manager");
    // KW-1023 is scheduled with Corner Appliance Repair.
    const before = await api.get("/requests/req_023", requestDetailSchema);
    const changed = await post("/requests/req_023/assign", {
      vendorId: "ven_plumblevel",
      reason: "Corner can't make the window.",
    });
    expect(changed).toMatchObject({
      status: "scheduled",
      vendorName: "Plumb & Level Handyman",
      visitWindow: before.visitWindow,
    });
    expect(changed.timeline.at(-1)).toMatchObject({
      type: "vendor_reassigned",
      note: "Corner can't make the window.",
      meta: { vendorId: "ven_plumblevel", fromVendorId: "ven_corner" },
    });
  });

  it("allows a vendor change while work is in progress", async () => {
    signInAs("coordinator");
    // KW-1017 is in progress with Tidewater.
    const changed = await post("/requests/req_017/assign", {
      vendorId: "ven_plumblevel",
      reason: "Tidewater didn't show up.",
    });
    expect(changed).toMatchObject({ status: "in_progress", vendorName: "Plumb & Level Handyman" });
  });

  it("rejects the same vendor or a missing reason when changing vendor", async () => {
    signInAs("coordinator");
    const errorsFor = (body: object) =>
      post("/requests/req_014/assign", body).catch((caught: ApiError) => caught.problem.errors);
    // KW-1014 already has Ironbark.
    expect(await errorsFor({ vendorId: "ven_ironbark", reason: "Same again" })).toHaveProperty(
      "vendorId",
    );
    expect(await errorsFor({ vendorId: "ven_tidewater" })).toHaveProperty("reason");
    expect(await errorsFor({ vendorId: "ven_tidewater", reason: "no" })).toHaveProperty("reason");
  });

  it("answers a malformed JSON body with 422", async () => {
    signInAs("resident");
    expect((await postRaw("/requests", "{not json")).status).toBe(422);
  });

  it("is 403 for the wrong role and 404 out of scope", async () => {
    signInAs("resident");
    expect(await status(post("/requests/req_030/triage", {}))).toBe(403);
    signInAs("usr_res_diego");
    expect(await status(post("/requests/req_030/triage", {}))).toBe(404);
    signInAs("usr_coord_theo");
    expect(await status(post("/requests/req_030/triage", {}))).toBe(404);
    signInAs("manager");
    expect(await status(post("/requests/req_030/triage", {}))).toBe(403);
    expect(await status(post("/requests/req_030/archive", {}))).toBe(404);
  });

  it("lets a resident cancel their own new request, with an optional reason", async () => {
    signInAs("resident");
    const cancelled = await post("/requests/req_030/cancel", { reason: "Fixed it myself." });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.timeline.at(-1)).toMatchObject({
      type: "cancelled",
      fromStatus: "new",
      toStatus: "cancelled",
      note: "Fixed it myself.",
    });
    expect(await status(post("/requests/req_030/cancel", {}))).toBe(409);
    expect(await status(post("/requests/req_001/cancel", {}))).toBe(409);
  });

  it("lets only the resident who reported it cancel a request", async () => {
    signInAs("coordinator");
    expect(await status(post("/requests/req_030/cancel", {}))).toBe(403);
    signInAs("usr_res_diego");
    expect(await status(post("/requests/req_030/cancel", {}))).toBe(404);
    signInAs("resident");
    expect(await status(post("/requests/req_030/cancel", { reason: "x".repeat(501) }))).toBe(422);
  });

  it("reopens a request resolved in the last 7 days, with the reason on the timeline", async () => {
    signInAs("usr_res_meilin");
    const reopened = await post("/requests/req_016/reopen", { reason: "It flickers again." });
    expect(reopened).toMatchObject({ status: "in_progress", resolvedAt: null });
    expect(reopened.timeline.at(-1)).toMatchObject({
      type: "reopened",
      fromStatus: "resolved",
      toStatus: "in_progress",
      note: "It flickers again.",
    });
    expect(await status(post("/requests/req_016/reopen", { reason: "Once more" }))).toBe(409);
  });

  it("reopens only within 7 days, with a reason, for the resident or a coordinator", async () => {
    signInAs("resident");
    const late = await post("/requests/req_001/reopen", { reason: "Slow again." }).catch(
      (caught: ApiError) => caught,
    );
    expect(late).toMatchObject({ status: 409, problem: { code: "REOPEN_WINDOW_CLOSED" } });
    expect(await status(post("/requests/req_016/reopen", { reason: "Still broken" }))).toBe(404);
    signInAs("usr_res_meilin");
    expect(await status(post("/requests/req_016/reopen", { reason: "no" }))).toBe(422);
    signInAs("manager");
    expect(await status(post("/requests/req_016/reopen", { reason: "Still broken" }))).toBe(403);
    signInAs("coordinator");
    await expect(
      post("/requests/req_016/reopen", { reason: "Vendor is coming back." }),
    ).resolves.toMatchObject({ status: "in_progress" });
  });

  it("requires a session", async () => {
    expect(await status(post("/requests/req_030/triage", {}))).toBe(401);
    expect(await status(post("/requests", validCreate()))).toBe(401);
  });
});
