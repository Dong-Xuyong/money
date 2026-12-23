// Ask-first confirmation gate (Dong's Dec 17 rule for Money).
// Every write, sync, or shared-token mutation must be explicitly confirmed before executing.

function defaultConfirm() {
  if (typeof globalThis !== "undefined" && typeof globalThis.confirm === "function") {
    return (msg) => globalThis.confirm(msg);
  }
  return () => false;
}

/**
 * Prompt the user before performing a write/sync/save mutation.
 * Fails closed (returns false) if no confirm function is available or user cancels.
 */
export function confirmMutation({ title, detail, confirmFn } = {}) {
  const ask = typeof confirmFn === "function" ? confirmFn : defaultConfirm();
  const promptText = [title, detail].filter((part) => typeof part === "string" && part.trim() !== "").join("\n\n");
  if (!promptText) return { allowed: false, reason: "Missing confirmation prompt" };
  const ok = !!ask(promptText);
  return ok ? { allowed: true } : { allowed: false, reason: "Action cancelled by user" };
}

/**
 * Run `mutateFn` only after explicit confirmation. Never calls `mutateFn` if declined.
 */
export function guardedMutation(options, mutateFn) {
  const decision = confirmMutation(options);
  if (!decision.allowed) {
    return { ok: false, cancelled: true, reason: decision.reason };
  }
  const result = mutateFn();
  return { ok: true, cancelled: false, result };
}

/** Ask-first gate before saving or replacing the shared GitHub sync token in localStorage. */
export function guardedTokenSave(saveFn, token, { hasExisting = false, repo = "Dong-Xuyong/progress-sync", confirmFn } = {}) {
  const trimmed = String(token || "").trim();
  if (!trimmed) return { ok: false, cancelled: false, reason: "Empty token" };
  const title = hasExisting ? "Replace saved GitHub sync token?" : "Save GitHub sync token in this browser?";
  const detail =
    `This stores the token in localStorage ("dong-gh-sync") for ${repo}, shared with Dong's other apps on this origin.`;
  return guardedMutation({ title, detail, confirmFn }, () => saveFn(trimmed));
}

/** Ask-first gate before removing the shared GitHub sync token from localStorage. */
export function guardedTokenClear(clearFn, { confirmFn } = {}) {
  return guardedMutation(
    {
      title: "Clear saved GitHub sync token?",
      detail: 'This removes "dong-gh-sync" from this browser and disconnects Dong\'s other synced apps on this origin.',
      confirmFn,
    },
    () => clearFn()
  );
}

/**
 * Ask-first gate around GhSync.save. Even if callers pass a custom confirmFn,
 * refuses to write unless explicitly confirmed and never forces quiet mode.
 */
export async function guardedSyncSave(ghSync, appId, getPayload, applyPayload, { confirmFn, detail } = {}) {
  const decision = confirmMutation({
    title: `Save ${appId} data to GitHub?`,
    detail: detail || "This writes to your shared progress-sync repository and updates other devices.",
    confirmFn,
  });
  if (!decision.allowed) {
    throw new Error("Save cancelled");
  }
  if (!ghSync || typeof ghSync.save !== "function") {
    throw new Error("GitHub sync script unavailable");
  }
  return ghSync.save(appId, getPayload, applyPayload);
}
