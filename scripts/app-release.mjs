// Keep just the latest release of each announcement kind. A later patch
// changes the install target without losing an outstanding announcement.
export function appRelease(previous, version, priority = "routine") {
  if (!["routine", "feature", "critical"].includes(priority)) {
    throw new Error("Update priority must be routine, feature or critical.");
  }
  const announcements = { ...previous.announcements };
  if (priority !== "routine") announcements[priority] = version;
  return { version, priority, announcements };
}
