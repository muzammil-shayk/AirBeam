// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { canPickFolders, formatBytes, plainName, toRows } from "./files.js";

const ua = (userAgent, maxTouchPoints = 5) =>
  canPickFolders({ userAgent, maxTouchPoints }, true);

test("folder choice only where the browser really opens a folder picker", () => {
  const android = (v) => ua(`Mozilla/5.0 (Linux; Android 10; K) Chrome/${v}.0.0.0 Mobile Safari/537.36`);
  assert.equal(android(130), false);
  assert.equal(android(132), true);
  assert.equal(ua("Mozilla/5.0 (Android 14; Mobile; rv:141.0) Gecko/141.0 Firefox/141.0"), false);
  assert.equal(ua("Mozilla/5.0 (Android 14; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0"), true);
  const ios = (os, v) => ua(`Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) Version/${v} Mobile Safari/604.1`);
  assert.equal(ios("18_3_2", "18.3"), false);
  assert.equal(ios("18_4", "18.4"), true);
  assert.equal(ios("18_6", "26.0"), true);
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.6 Safari/605.1.15";
  assert.equal(ua(mac), false); // iPad asking for desktop sites
  assert.equal(ua(mac, 0), true); // a real Mac
  assert.equal(canPickFolders({ userAgent: "x", maxTouchPoints: 0 }, false), false);
});

test("sizes read in the right unit", () => {
  assert.equal(formatBytes(312), "312\u00a0B");
  assert.equal(formatBytes(1536), "1.5\u00a0KB");
  assert.equal(formatBytes(200 * 1024 * 1024), "200\u00a0MB");
});

test("a received name cannot hide its real ending", () => {
  assert.equal(plainName("photo\u202egpj.exe"), "photogpj.exe");
  assert.equal(plainName("گزارش (2).pdf"), "گزارش (2).pdf");
});

test("a folder is one row, whatever its depth", () => {
  const entry = (path) => ({ path, file: { size: 10, lastModified: 1 } });
  const rows = toRows([entry("a/b/c.txt"), entry("x.txt"), entry("a/d.txt")]);
  assert.deepEqual(rows.map((r) => [r.kind, r.count, r.size]), [
    ["folder", 2, 20],
    ["file", undefined, undefined],
  ]);
});
