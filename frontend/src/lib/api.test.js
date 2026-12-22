// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import axios, { AxiosError } from "axios";
import { fetchItem, lookUp, reasonFor, send } from "./api.js";
import { deriveSecret, parseFragment } from "./e2e.js";
import { prepareKey } from "./keys.js";

// Stands in for the network. answers: one status per upload, the last one repeats.
const serve = (...answers) => {
  const posts = [];
  axios.defaults.adapter = async (config) => {
    const reply = (status, data) => {
      const response = { status, data, headers: {}, config };
      if (status >= 400) throw new AxiosError("refused", "ERR", config, {}, response);
      return response;
    };
    if (config.method === "post") {
      posts.push({ id: config.data.get("lookupId"), blob: config.data.get("blob") });
      config.onUploadProgress({ loaded: 1, total: 1 });
      return reply(answers.length > 1 ? answers.shift() : answers[0], { file: { createdAt: "now" } });
    }
    const last = posts.at(-1);
    if (config.url.includes("/info/")) {
      if (!config.url.endsWith(`/info/${last.id}`)) return reply(404, {});
      return reply(200, { files: [{ gridFsId: "g1", size: last.blob.size }] });
    }
    return reply(200, last.blob);
  };
  return posts;
};
const ignore = () => {};

test("a text travels by key and by link, and only a lookup ID and ciphertext are posted", async () => {
  const posts = serve(200);
  prepareKey();
  const stages = [];
  const sent = await send({ text: "  hello\n" }, (p) => stages.push(p));
  assert.equal(sent.kind, "text");
  assert.deepEqual(stages.at(-1), { stage: "finishing", percent: 100 });
  assert.ok(stages.every((s, i) => i === 0 || s.percent >= stages[i - 1].percent), "the bar never goes back");
  assert.match(posts[0].id, /^[0-9a-f]{32}$/);
  assert.ok(!(await posts[0].blob.text()).includes("hello"));

  for (const secret of [await deriveSecret(sent.code), parseFragment(sent.fragment)]) {
    const item = await fetchItem(secret, await lookUp(secret), ignore);
    assert.equal(item.text, "  hello\n");
  }
});

test("a key that is taken is replaced, three times at most", async () => {
  let posts = serve(409, 409, 200);
  await send({ text: "x" }, ignore);
  assert.equal(new Set(posts.map((p) => p.id)).size, 3);

  posts = serve(409);
  await assert.rejects(send({ text: "x" }, ignore), (err) => reasonFor(err) === "server");
  assert.equal(posts.length, 3);
});

test("a failed send is not repeated by itself, and the next one uses a new key", async () => {
  const posts = serve(500, 200);
  await assert.rejects(send({ text: "x" }, ignore), (err) => reasonFor(err) === "server");
  assert.equal(posts.length, 1);
  await send({ text: "x" }, ignore);
  assert.notEqual(posts[0].id, posts[1].id);
});

test("every failure has its own reason", async () => {
  serve(200);
  const { fragment } = await send({ text: "x" }, ignore);
  const secret = parseFragment(fragment);
  const other = secret.map((b) => b ^ 1);
  const reason = (promise) => promise.then(() => "none", reasonFor);
  const file = await lookUp(secret);
  assert.equal(await reason(lookUp(other)), "notFound");
  assert.equal(await reason(fetchItem(other, file, ignore)), "damaged");
  axios.defaults.adapter = async () => ({ data: new Blob(["<html>"]) });
  assert.equal(await reason(fetchItem(secret, file, ignore)), "unsupported");
  axios.defaults.adapter = async () => { throw new AxiosError("Network Error"); };
  assert.equal(await reason(lookUp(secret)), "network");
  assert.equal(reasonFor(new DOMException("gone", "NotReadableError")), "device");
});
