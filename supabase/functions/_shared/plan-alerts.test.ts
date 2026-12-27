import { planAlerts, planPayload } from "./plan-alerts.ts";

Deno.test("plan notifications require an explicit choice and use private destinations", () => {
  if (planAlerts(undefined).length || planAlerts(["bogus", "constructor"]).length) throw Error("Invalid opt-in");
  for (const kind of ["plan_invite","plan_reflection","plan_reply","plan_prayer","plan_answer","plan_encouragement"]) {
    const prefs = planAlerts([kind,kind,"bad"]);
    if (prefs.length !== 1 || prefs[0] !== kind) throw Error("Preference mismatch");
    const payload = planPayload(prefs[0], "group-id");
    const { searchParams } = new URL(payload.url);
    const wall = ["plan_prayer","plan_answer","plan_encouragement"].includes(kind);
    if (searchParams.get("mode") !== "plans" || searchParams.get("section") !== (wall ? "prayer" : "together")
      || searchParams.get("group") !== (kind === "plan_invite" ? null : "group-id")
      || payload.body.includes("group-id") || payload.title.includes("group-id")) throw Error("Unexpected message");
  }
});
