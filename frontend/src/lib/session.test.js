// Run: npm test
import test, { beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { LIMITS } from "../content.js";

const store = new Map();
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (name) => store.get(name) ?? null,
    setItem: (name, value) => store.set(name, value),
    removeItem: (name) => store.delete(name),
  },
});

// A refresh: the storage stays, the timers and everything the module knew are gone.
let loads = 0;
const loadPage = () => {
  const now = Date.now();
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now });
  return import(`./session.js?load=${++loads}`);
};
const entry = () => ({ code: "K7RMQ2XA9B3C", fragment: "#secret", createdAt: new Date().toISOString() });

beforeEach(() => store.clear());

test("what was sent or received leaves the storage at expiry", async () => {
  const { remember } = await loadPage();
  for (const name of ["sent", "received"]) remember(name, entry());
  mock.timers.tick(LIMITS.lifetimeMs - 1);
  assert.deepEqual([...store.keys()], ["sent", "received"]);
  mock.timers.tick(1001);
  assert.equal(store.size, 0);
});

test("after a refresh it still leaves the storage at expiry, even if the page never asks for it", async () => {
  const { remember } = await loadPage();
  for (const name of ["sent", "received"]) remember(name, entry());
  mock.timers.tick(60_000);
  const { recall } = await loadPage();
  assert.equal(recall("sent").code, "K7RMQ2XA9B3C");
  mock.timers.tick(LIMITS.lifetimeMs - 60_000 - 1);
  assert.deepEqual([...store.keys()], ["sent", "received"]);
  mock.timers.tick(1001);
  assert.equal(store.size, 0);
});

test("the timer of an older entry leaves a newer one alone", async () => {
  const { remember } = await loadPage();
  remember("sent", entry());
  mock.timers.tick(60_000);
  remember("sent", entry());
  mock.timers.tick(LIMITS.lifetimeMs - 1000);
  assert.equal(store.size, 1);
  mock.timers.tick(2000);
  assert.equal(store.size, 0);
});
