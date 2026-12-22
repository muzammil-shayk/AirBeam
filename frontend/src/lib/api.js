import axios from "axios";
import { buildFragment, decrypt, E2EError, encrypt, lookupIdFor } from "./e2e.js";
import { takeKey } from "./keys.js";
import { origins } from "./origins.js";
import { packEntries, packText } from "./pack.js";

const API_URL = origins(import.meta.env).api;
const MAX_TRIES = 3;

// Sends { text } or { entries }. onProgress gets { stage, percent }: percent covers the whole send,
// the labels are UPLOAD.stages in content.js.
export const send = async ({ text, entries }, onProgress) => {
  const report = (stage, from, to) => (fraction) =>
    onProgress({ stage, percent: Math.round(from + (to - from) * fraction) });

  const item = entries
    ? await packEntries(entries, report("packing", 0, 10))
    : packText(text);
  const packed = item.kind === "zip" ? 10 : 0;

  for (let tries = 1; ; tries++) {
    // Never the same key twice: a lost answer can mean that the first upload did arrive.
    const { code, secret, lookupId } = await takeKey();
    const form = new FormData();
    form.append("lookupId", lookupId);
    form.append("blob", await encrypt(secret, item, report("locking", packed, packed + 10)));
    const sending = report("sending", packed + 10, 100);
    try {
      const { data } = await axios.post(`${API_URL}/api/upload`, form, {
        onUploadProgress: ({ loaded, total }) => {
          if (!total) return;
          if (loaded < total) sending(loaded / total);
          else onProgress({ stage: "finishing", percent: 100 });
        },
      });
      return { code, fragment: buildFragment(secret), createdAt: data.file.createdAt, kind: item.kind };
    } catch (err) {
      if (err.response?.status !== 409 || tries === MAX_TRIES) throw err;
    }
  }
};

// What the server knows about a transfer: { gridFsId, size, createdAt }. The name and type are locked.
export const lookUp = async (secret, signal) => {
  const { data } = await axios.get(
    `${API_URL}/api/download/info/${await lookupIdFor(secret)}`,
    { signal },
  );
  return data.files[0];
};

// Downloads and unlocks it: { kind, name, type, size, blob, text }.
export const fetchItem = async (secret, file, onProgress, signal) => {
  const { data } = await axios.get(`${API_URL}/api/download/file/${file.gridFsId}`, {
    responseType: "blob",
    signal,
    onDownloadProgress: ({ loaded }) =>
      onProgress({
        stage: "downloading",
        percent: Math.min(90, Math.round((loaded / file.size) * 90)),
      }),
  });
  return decrypt(secret, data, (fraction) =>
    onProgress({ stage: "unlocking", percent: Math.round(90 + 10 * fraction) }),
  );
};

// Why it failed, as a key into the messages in content.js. Show and log this, never the error
// itself: that can hold the lookup ID or a file name.
export const reasonFor = (err) => {
  if (err instanceof E2EError) return err.code;
  if (err.response) return err.response.status === 404 ? "notFound" : "server";
  return axios.isAxiosError(err) ? "network" : "device";
};
