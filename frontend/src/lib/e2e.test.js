// Run: node --test src/lib/
import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import nodeCrypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import * as e2e from "./e2e.js";

const CODE = "ABCD-EFGH-JK23";
const SALT = "airbeam/v1/typed-code";

test("a new code is 12 characters with no look-alikes, every character equally likely", () => {
  const seen = new Map();
  for (let i = 0; i < 4000; i++) {
    const code = e2e.generateCode();
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{12}$/);
    for (const c of code) seen.set(c, (seen.get(c) ?? 0) + 1);
  }
  assert.equal(seen.size, 32);
  // 48000 draws, 1500 expected each, sigma about 38: 7 sigma either side.
  for (const [c, n] of seen) assert.ok(n > 1230 && n < 1770, `${c}: ${n}`);
});

test("typed codes: case, spaces, any dash and look-alikes are forgiven", () => {
  for (const typed of ["ABCD-EFGH-JK01", "abcdefghjk01", " abcd efgh\tjkoi ", "ABCD–EFGH—JKOl"]) {
    assert.equal(e2e.normalizeCode(typed), "ABCDEFGHJK01", typed);
    assert.equal(e2e.isValidCode(typed), true, typed);
  }
  for (const bad of ["", "ABCDEFGHJK0", "ABCDEFGHJK012", "ABCDEFGHJK0U", "ABCDEFGHJK0!", "ABCDEFGHJKé1"]) {
    assert.equal(e2e.isValidCode(bad), false, bad);
  }
});

test("codes are shown in groups of four, also while being typed", () => {
  assert.equal(e2e.formatCode("abcdefghjk01"), "ABCD-EFGH-JK01");
  assert.equal(e2e.formatCode("abcde"), "ABCD-E");
  assert.equal(e2e.formatCode("abcd"), "ABCD");
  assert.equal(e2e.formatCode(""), "");
});

test("the secret is PBKDF2-SHA-256, 600000 rounds, over the normalised code", async () => {
  const want = nodeCrypto.pbkdf2Sync("ABCDEFGHJK23", SALT, 600_000, 32, "sha256");
  assert.deepEqual(Buffer.from(await e2e.deriveSecret(CODE)), want);
  assert.deepEqual(Buffer.from(await e2e.deriveSecret(" abcd efgh jk23")), want);
  await assert.rejects(e2e.deriveSecret("ABCD-EFGH"), RangeError);
});

test("the lookup ID comes from the secret, so testing a guess costs the full derivation", async () => {
  const secret = nodeCrypto.pbkdf2Sync("ABCDEFGHJK23", SALT, 600_000, 32, "sha256");
  const want = Buffer.from(
    nodeCrypto.hkdfSync("sha256", secret, "", "airbeam/v1/lookup-id", 16),
  ).toString("hex");
  assert.equal(await e2e.lookupIdFor(new Uint8Array(secret)), want);
  assert.match(want, /^[0-9a-f]{32}$/);
  await assert.rejects(e2e.lookupIdFor(new Uint8Array(31)), RangeError);
});

test("the link fragment carries the secret, and only a well-formed one is read", () => {
  const secret = Uint8Array.from({ length: 32 }, (_, i) => 255 - i * 3);
  const want = `#${Buffer.from(secret).toString("base64url")}`;
  assert.equal(e2e.buildFragment(secret), want);
  assert.deepEqual(e2e.parseFragment(want), secret);
  assert.deepEqual(e2e.parseFragment(want.slice(1)), secret);
  for (const bad of ["", "#", want.slice(0, -1), `${want}A`, want.replace(/.$/, "="), `#${"!".repeat(43)}`,
    `#${"A".repeat(42)}B`]) { // last one: the same 32 bytes spelled another way
    assert.equal(e2e.parseFragment(bad), null, bad);
  }
});

// ---- Container. Layout written out by hand here, not imported:
// "ABM" 0x01 | 16-byte salt | manifest 4096 + 16 tag | 1 MiB chunks, each + 16 tag
const MIB = 1048576;
const HEADER = 20;
const MANIFEST_END = 20 + 4096 + 16;
const SEALED_CHUNK = MIB + 16;
const secret = new Uint8Array(nodeCrypto.createHash("sha256").update("test secret").digest());

const fileItem = (bytes, extra) => ({
  kind: "file", name: "a.bin", type: "application/x-test", blob: new Blob([bytes]), ...extra,
});
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const damaged = (e) => e instanceof e2e.E2EError && e.code === "damaged";

// The same format from Node's own crypto, to check and to forge containers.
const contentKey = (salt) => Buffer.from(nodeCrypto.hkdfSync("sha256", secret, salt, "airbeam/v1/content", 32));
const nonce = (counter, final) => {
  const iv = Buffer.alloc(12);
  iv.writeUInt32BE(counter, 7);
  iv[11] = final ? 1 : 0;
  return iv;
};
const openPart = (key, header, iv, sealed) => {
  const d = nodeCrypto.createDecipheriv("aes-256-gcm", key, iv).setAAD(header);
  d.setAuthTag(sealed.subarray(-16));
  return Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
};
const forge = (manifest, body) => {
  const header = Buffer.concat([Buffer.from("ABM\x01", "latin1"), nodeCrypto.randomBytes(16)]);
  const seal = (iv, plain) => {
    const c = nodeCrypto.createCipheriv("aes-256-gcm", contentKey(header.subarray(4)), iv).setAAD(header);
    return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  };
  return Buffer.concat([header, seal(nonce(0, false), Buffer.from(manifest.padEnd(4096))), seal(nonce(1, true), body)]);
};

test("text comes back exactly: emoji, Urdu, CRLF, leading BOM", async () => {
  const text = "\ufeffHello 👋🏽\r\nسلام دنیا\n\ttab, trailing newline\n";
  const sealed = await e2e.encrypt(secret, { kind: "text", name: "t.txt", type: "text/plain", blob: new Blob([text]) });
  const got = await e2e.decrypt(secret, sealed);
  assert.equal(got.text, text);
  assert.deepEqual([got.kind, got.name, got.type, got.size], ["text", "t.txt", "text/plain", Buffer.byteLength(text)]);
  assert.deepEqual(Buffer.from(await got.blob.arrayBuffer()), Buffer.from(text));
});

test("files of every awkward size come back exactly", async () => {
  const sizes = [0, 1, 4095, 4096, 4097, 65535, 65536, 65537, 262143, 262144, 262145,
    MIB - 1, MIB, MIB + 1, 2 * MIB - 1, 2 * MIB, 2 * MIB + 1, 3 * MIB + 5];
  for (const size of sizes) {
    const bytes = nodeCrypto.randomBytes(size);
    const sealed = await e2e.encrypt(secret, fileItem(bytes, { name: "résumé ✓.pdf" }));
    for (const data of [sealed, await sealed.arrayBuffer()]) {
      const got = await e2e.decrypt(secret, data);
      assert.deepEqual([got.kind, got.name, got.type, got.size], ["file", "résumé ✓.pdf", "application/x-test", size]);
      assert.ok(bytes.equals(await bytesOf(got.blob)), `size ${size}`);
      assert.equal("text" in got, false);
    }
  }
});

test("under 1 MiB the length shows only the step, whatever the size, name, type or kind", async () => {
  const steps = [[0, 1, 4096, 8244], [4097, 30000, 65536, 69684], [65537, 200000, 262144, 266292],
    [262145, 900000, MIB, 1052724]];
  for (const [low, mid, high, length] of steps) {
    const items = [
      fileItem(new Uint8Array(low)),
      fileItem(new Uint8Array(mid), { name: "n".repeat(250), type: "" }),
      { kind: "text", name: "", type: "text/plain", blob: new Blob(["x".repeat(high)]) },
    ];
    for (const item of items) assert.equal((await e2e.encrypt(secret, item)).size, length);
  }
});

test("from 1 MiB up nothing is padded", async () => {
  assert.equal((await e2e.encrypt(secret, fileItem(new Uint8Array(MIB + 1)))).size, 1052741);
  assert.equal((await e2e.encrypt(secret, fileItem(new Uint8Array(3 * MIB)))).size, 3 * MIB + 4180);
});

test("another AES-GCM implementation opens it by the documented layout", async () => {
  const bytes = nodeCrypto.randomBytes(MIB + 100);
  const sealed = Buffer.from(await (await e2e.encrypt(secret, fileItem(bytes))).arrayBuffer());
  const header = sealed.subarray(0, HEADER);
  assert.equal(header.subarray(0, 4).toString("latin1"), "ABM\x01");
  const key = contentKey(header.subarray(4));
  const manifest = JSON.parse(openPart(key, header, nonce(0, false), sealed.subarray(HEADER, MANIFEST_END)));
  assert.deepEqual(manifest, { kind: "file", name: "a.bin", type: "application/x-test", size: MIB + 100 });
  const first = openPart(key, header, nonce(1, false), sealed.subarray(MANIFEST_END, MANIFEST_END + SEALED_CHUNK));
  const last = openPart(key, header, nonce(2, true), sealed.subarray(MANIFEST_END + SEALED_CHUNK));
  assert.ok(Buffer.concat([first, last]).equals(bytes));
});

test("name, type and content are nowhere in the container", async () => {
  const item = { kind: "text", name: "FINDME-NAME", type: "x/FINDME-TYPE", blob: new Blob(["FINDME-BODY"]) };
  const sealed = Buffer.from(await (await e2e.encrypt(secret, item)).arrayBuffer());
  assert.equal(sealed.includes("FINDME"), false);
  assert.equal(sealed.includes(Buffer.from(secret)), false);
});

test("two uploads with one code never share a keystream, nor do two chunks", async () => {
  // Zeros encrypt to the keystream itself: any repeated key and nonce pair shows as a repeated block.
  const zeros = fileItem(new Uint8Array(3 * MIB));
  const blocks = [];
  for (let upload = 0; upload < 2; upload++) {
    const sealed = Buffer.from(await (await e2e.encrypt(secret, zeros)).arrayBuffer());
    for (let i = 0; i < 3; i++) {
      const at = MANIFEST_END + i * SEALED_CHUNK;
      blocks.push(sealed.subarray(at, at + 16).toString("hex"));
    }
  }
  assert.equal(new Set(blocks).size, 6);
});

test("wrong key, changed, cut, moved, repeated or added data is refused", async () => {
  const sealed = Buffer.from(await (await e2e.encrypt(secret, fileItem(nodeCrypto.randomBytes(3 * MIB)))).arrayBuffer());
  const chunk = (i) => sealed.subarray(MANIFEST_END + i * SEALED_CHUNK, MANIFEST_END + (i + 1) * SEALED_CHUNK);
  const head = sealed.subarray(0, MANIFEST_END);
  const flip = (at) => {
    const copy = Buffer.from(sealed);
    copy[at] ^= 1;
    return copy;
  };
  const cases = {
    "salt changed": flip(4),
    "manifest changed": flip(HEADER),
    "manifest tag changed": flip(MANIFEST_END - 1),
    "first chunk changed": flip(MANIFEST_END),
    "last byte changed": flip(sealed.length - 1),
    "last byte cut": sealed.subarray(0, -1),
    "last chunk cut": Buffer.concat([head, chunk(0), chunk(1)]),
    "all chunks cut": head,
    "cut inside the manifest": sealed.subarray(0, 100),
    "cut inside the header": sealed.subarray(0, 10),
    "empty": Buffer.alloc(0),
    "chunks swapped": Buffer.concat([head, chunk(1), chunk(0), chunk(2)]),
    "middle chunk dropped": Buffer.concat([head, chunk(0), chunk(2)]),
    "last chunk repeated": Buffer.concat([sealed, chunk(2)]),
    "one byte added": Buffer.concat([sealed, Buffer.alloc(1)]),
    "a chunk added": Buffer.concat([sealed, Buffer.alloc(SEALED_CHUNK)]),
  };
  for (const [name, data] of Object.entries(cases)) await assert.rejects(e2e.decrypt(secret, new Blob([data])), damaged, name);
  const other = new Uint8Array(secret);
  other[31] ^= 1;
  await assert.rejects(e2e.decrypt(other, new Blob([sealed])), damaged, "wrong key");
});

test("a newer version or something else entirely says so", async () => {
  const sealed = Buffer.from(await (await e2e.encrypt(secret, fileItem(new Uint8Array(1)))).arrayBuffer());
  sealed[3] = 2;
  for (const data of [sealed, Buffer.from("just an ordinary file, not one of ours")]) {
    await assert.rejects(e2e.decrypt(secret, data), (e) => e instanceof e2e.E2EError && e.code === "unsupported");
  }
});

test("a sender holding the key cannot slip in a manifest that lies", async () => {
  const good = { kind: "file", name: "a", type: "", size: 3 };
  const body = Buffer.concat([Buffer.from("abc"), Buffer.alloc(4093)]);
  assert.equal((await e2e.decrypt(secret, forge(JSON.stringify(good), body))).size, 3);
  for (const bad of ["not json", "null", "[]", ...[{ kind: "exe" }, { name: 1 }, { type: null }, { size: -1 }, { size: 1.5 },
    { size: "3" }, { size: 4097 }].map((change) => JSON.stringify({ ...good, ...change }))]) {
    await assert.rejects(e2e.decrypt(secret, forge(bad, body)), damaged, bad);
  }
});

test("a decrypted blob never carries the sender's type, so it cannot run as a page", async () => {
  const item = fileItem("<script>1</script>", { type: "text/html" });
  const got = await e2e.decrypt(secret, await e2e.encrypt(secret, item));
  assert.equal(got.type, "text/html");
  assert.equal(got.blob.type, "application/octet-stream");
});

test("progress climbs to exactly 1 both ways", async () => {
  const seen = { up: [], down: [] };
  const sealed = await e2e.encrypt(secret, fileItem(new Uint8Array(2 * MIB)), (p) => seen.up.push(p));
  await e2e.decrypt(secret, sealed, (p) => seen.down.push(p));
  assert.deepEqual(seen, { up: [0.5, 1], down: [0.5, 1] });
});

test("a file that changed on disk fails as a read error, not as damaged data", async () => {
  const path = `${fs.mkdtempSync(`${os.tmpdir()}/e2e-`)}/f`;
  fs.writeFileSync(path, "before");
  const blob = await fs.openAsBlob(path);
  fs.writeFileSync(path, "after, longer");
  await assert.rejects(e2e.encrypt(secret, fileItem("", { blob })), { name: "NotReadableError" });
  fs.rmSync(path.slice(0, -2), { recursive: true });
});
