// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { landed, stamp, visit } from "./pages.js";

// A browser history: back() answers only when popped() is called.
const browser = (page) => {
  const entries = [null];
  let at = 0;
  let pending = 0;
  const history = {
    get state() {
      return entries[at];
    },
    pushState: (state) => entries.splice(++at, Infinity, state),
    replaceState: (state) => (entries[at] = state),
    back: () => pending++,
  };
  stamp(history, page);
  return {
    history,
    popped: () => {
      at -= pending;
      pending = 0;
      return landed(history);
    },
    pages: () => entries.map((entry) => entry.page),
  };
};

test("Receive lies on Send; the Send tab goes back instead of adding an entry", () => {
  const { history, popped, pages } = browser("upload");
  assert.equal(visit(history, "upload"), false);
  assert.equal(visit(history, "download"), true);
  assert.equal(visit(history, "download"), false);
  assert.deepEqual(pages(), ["upload", "download"]);
  assert.equal(visit(history, "upload"), false);
  assert.equal(visit(history, "upload"), false); // a second tap before the browser answered
  assert.equal(popped(), "upload");
});

test("opened on Receive, the Send tab replaces it, so Back leaves the site", () => {
  const { history, pages } = browser("download");
  assert.equal(visit(history, "upload"), true);
  assert.deepEqual(pages(), ["upload"]);
});
