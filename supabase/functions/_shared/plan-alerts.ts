// These messages may appear on a lock screen. Never interpolate a name,
// group title, prayer, journal entry or reflection into the preview.
const messages = {
  plan_invite: "Someone invited you to read a Bible plan together.",
  plan_reflection: "A new reflection is waiting in your reading group.",
  plan_reply: "Someone replied to your reflection.",
  plan_prayer: "Someone added a new request to the prayer wall.",
  plan_answer: "A prayer request was marked answered.",
  plan_encouragement: "Someone left encouragement on your prayer request.",
};

export type PlanAlert = keyof typeof messages;

export function isPlanAlert(kind: string): kind is PlanAlert {
  return Object.hasOwn(messages, kind);
}

export function planAlerts(input: unknown): PlanAlert[] {
  if (!Array.isArray(input)) return [];
  return (Object.keys(messages) as PlanAlert[]).filter(key => input.includes(key));
}

export function planPayload(kind: PlanAlert, group: string) {
  const prayer = ["plan_prayer", "plan_answer", "plan_encouragement"].includes(kind);
  const params = new URLSearchParams({ mode: "plans", section: prayer ? "prayer" : "together" });
  if (kind !== "plan_invite") params.set("group", group);
  return {
    kind,
    title: "Read Together",
    body: messages[kind],
    url: "https://bigscreenbible.com/?" + params,
    tag: `bsb-${kind}-${group}`,
  };
}
