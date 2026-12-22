// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { buildFragment } from "./e2e.js";
import { takeLink } from "./link.js";

const open = (search, hash) => {
  const cleaned = [];
  const history = { replaceState: (state, title, url) => cleaned.push(url) };
  return [takeLink({ location: { pathname: "/", search, hash }, history }), cleaned];
};
const secret = Uint8Array.from({ length: 32 }, (_, i) => i * 7);

test("a link is read once and leaves the address at once", () => {
  assert.deepEqual(open("", buildFragment(secret)), [{ secret }, ["/"]]);
  assert.deepEqual(open("?utm=x", buildFragment(secret)), [{ secret }, ["/"]]);
});

test("links that cannot work are named, and leave the address too", () => {
  assert.deepEqual(open("?key=K7RMQ2XA", ""), [{ problem: "oldLink" }, ["/"]]);
  assert.deepEqual(open("", buildFragment(secret).slice(0, 30)), [{ problem: "brokenLink" }, ["/"]]);
});

test("an ordinary address is left alone, the skip link too", () => {
  for (const hash of ["", "#", "#main"]) assert.deepEqual(open("?ref=x", hash), [null, []]);
});

test("an address that starts with two slashes still loses its secret", () => {
  // Like a browser: another origin is refused, and "//x" means the host x.
  let address = "https://airbeam.example//x";
  const history = {
    replaceState: (state, title, url) => {
      const next = new URL(url, address);
      if (next.origin !== "https://airbeam.example") throw new Error("SecurityError");
      address = next.href;
    },
  };
  const location = { pathname: "//x", search: "", hash: buildFragment(secret) };
  assert.deepEqual(takeLink({ location, history }), { secret });
  assert.equal(address, "https://airbeam.example/x");
});
