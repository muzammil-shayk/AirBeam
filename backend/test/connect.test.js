import test from "node:test";
import assert from "node:assert/strict";
import connectWithRetry from "../utils/connect.js";

test("retries the first connect one attempt at a time, with a capped delay, until it succeeds", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const delays = [];
  let attempts = 0;
  let open = 0;

  await connectWithRetry(
    async () => {
      assert.equal(open++, 0, "attempts overlap");
      await new Promise(setImmediate);
      open--;
      if (++attempts < 8) {
        throw Object.assign(new Error("mongodb://user:secret@host"), { name: "MongooseServerSelectionError" });
      }
    },
    async (ms) => delays.push(ms)
  );

  assert.equal(attempts, 8);
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  const output = logged.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
  assert.match(output, /MongooseServerSelectionError/);
  assert.doesNotMatch(output, /secret/);
});
