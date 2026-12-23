import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {
  confirmMutation,
  guardedMutation,
  guardedSyncSave,
  guardedTokenClear,
  guardedTokenSave,
} from "../sync-gate.js";

const ghSyncSrc = fs.readFileSync(new URL("../dong-ui/gh-sync.js", import.meta.url), "utf8");
const appSrc = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

function makeGhSyncEnv(confirmResponses) {
  const store = { "dong-gh-sync": JSON.stringify({ token: "pat_test", repo: "Dong-Xuyong/progress-sync" }) };
  const calls = [];
  const prompts = [];
  let idx = 0;
  const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
  const fetch = async (url, opts) => {
    const method = (opts && opts.method) || "GET";
    calls.push({ method, url });
    if (method === "GET") {
      return {
        status: 200,
        ok: true,
        json: async () => ({ sha: "sha1", content: b64(JSON.stringify({ app: "finance", version: 1 })) }),
      };
    }
    return { status: 200, ok: true, json: async () => ({ content: { sha: "sha2" } }) };
  };
  const ctx = {
    fetch,
    console,
    setTimeout,
    clearTimeout,
    escape,
    unescape,
    encodeURIComponent,
    decodeURIComponent,
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => (store[k] = v),
      removeItem: (k) => delete store[k],
    },
    confirm: (msg) => {
      prompts.push(msg);
      return !!confirmResponses[idx++];
    },
    prompt: () => null,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(ghSyncSrc, ctx);
  return { GhSync: ctx.GhSync, calls, prompts };
}

test("confirmMutation fails closed when declined or when no prompt is provided", () => {
  assert.equal(confirmMutation({ title: "Write?", confirmFn: () => false }).allowed, false);
  assert.equal(confirmMutation({ title: "", detail: "", confirmFn: () => true }).allowed, false);
  assert.equal(confirmMutation({ title: "Write?", confirmFn: () => true }).allowed, true);
});

test("guardedMutation never executes mutator when user cancels", () => {
  let runs = 0;
  const cancelled = guardedMutation({ title: "Save changes?", confirmFn: () => false }, () => {
    runs += 1;
    return "wrote";
  });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.cancelled, true);
  assert.equal(runs, 0);

  const approved = guardedMutation({ title: "Save changes?", confirmFn: () => true }, () => {
    runs += 1;
    return "wrote";
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.result, "wrote");
  assert.equal(runs, 1);
});

test("guardedTokenSave and guardedTokenClear require explicit confirmation before mutating localStorage", () => {
  let saved = null;
  let cleared = 0;
  const prompts = [];

  // Blank token rejects without prompting
  const blank = guardedTokenSave(
    (v) => {
      saved = v;
    },
    "   ",
    {
      confirmFn: (msg) => {
        prompts.push(msg);
        return true;
      },
    }
  );
  assert.equal(blank.ok, false);
  assert.equal(prompts.length, 0);
  assert.equal(saved, null);

  // Declining save does not write token
  const declinedSave = guardedTokenSave(
    (v) => {
      saved = v;
    },
    "github_pat_123",
    {
      hasExisting: true,
      confirmFn: (msg) => {
        prompts.push(msg);
        return false;
      },
    }
  );
  assert.equal(declinedSave.ok, false);
  assert.equal(declinedSave.cancelled, true);
  assert.equal(saved, null);
  assert.match(prompts[0], /Replace saved GitHub sync token\?/);

  // Approving save writes trimmed token
  const okSave = guardedTokenSave(
    (v) => {
      saved = v;
      return true;
    },
    "  github_pat_123  ",
    { confirmFn: () => true }
  );
  assert.equal(okSave.ok, true);
  assert.equal(saved, "github_pat_123");

  // Declining clear keeps token intact
  const declinedClear = guardedTokenClear(
    () => {
      cleared += 1;
    },
    { confirmFn: () => false }
  );
  assert.equal(declinedClear.ok, false);
  assert.equal(cleared, 0);

  // Approving clear removes token
  const okClear = guardedTokenClear(
    () => {
      cleared += 1;
    },
    { confirmFn: () => true }
  );
  assert.equal(okClear.ok, true);
  assert.equal(cleared, 1);
});

test("GhSync.save enforces double ask-first confirmation and makes zero network requests if cancelled", async () => {
  // Decline first confirm
  const firstNo = makeGhSyncEnv([false, true]);
  await assert.rejects(
    firstNo.GhSync.save("finance", () => ({ app: "finance" }), () => {}),
    /Save cancelled/
  );
  assert.equal(firstNo.calls.length, 0);
  assert.equal(firstNo.prompts.length, 1);

  // Approve first, decline second
  const secondNo = makeGhSyncEnv([true, false]);
  await assert.rejects(
    secondNo.GhSync.save("finance", () => ({ app: "finance" }), () => {}),
    /Save cancelled/
  );
  assert.equal(secondNo.calls.length, 0);
  assert.equal(secondNo.prompts.length, 2);

  // Approve both -> performs GET + PUT
  const bothYes = makeGhSyncEnv([true, true]);
  const res = await bothYes.GhSync.save("finance", () => ({ app: "finance", version: 1 }), () => {});
  assert.equal(res, "Saved to GitHub");
  assert.deepEqual(
    bothYes.calls.map((c) => c.method),
    ["GET", "PUT"]
  );
});

test("guardedSyncSave blocks GhSync.save when gate is declined and delegates without quiet mode when approved", async () => {
  const env = makeGhSyncEnv([true, true]);
  await assert.rejects(
    guardedSyncSave(env.GhSync, "finance", () => ({ app: "finance" }), () => {}, { confirmFn: () => false }),
    /Save cancelled/
  );
  assert.equal(env.calls.length, 0);

  const ok = await guardedSyncSave(env.GhSync, "finance", () => ({ app: "finance", version: 1 }), () => {}, {
    confirmFn: () => true,
  });
  assert.equal(ok, "Saved to GitHub");
  assert.equal(env.calls.filter((c) => c.method === "PUT").length, 1);
});

test("app.js preserves progress-sync contracts, default #advice route, and read-only guarantee", () => {
  assert.match(appSrc, /const TOKEN_KEY = "dong-gh-sync"/);
  assert.match(appSrc, /const HIDE_KEY = "money-hide-amounts"/);
  assert.match(appSrc, /const DATA_PATHS = \["finance", "progress-sync\/finance"\]/);
  assert.match(appSrc, /id:\s*"advice"/);
  // First registered view is advice (default route)
  const firstView = /const VIEWS = \[\s*\{\s*id:\s*"([^"]+)"/.exec(appSrc);
  assert.equal(firstView && firstView[1], "advice");
  // app.js never calls GhSync.save directly (read-only finance view)
  assert.equal(/\.save\s*\(/.test(appSrc), false);
  // Token mutations are guarded
  assert.match(appSrc, /guardedTokenSave\(/);
  assert.match(appSrc, /guardedTokenClear\(/);
});
