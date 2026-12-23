import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download as DownloadIcon, LockKeyhole } from "lucide-react";
import CopyButton from "../components/CopyButton.jsx";
import CountdownTimer, { TimeUp } from "../components/CountdownTimer.jsx";
import FileRow from "../components/FileRow.jsx";
import HomeScreenHint from "../components/HomeScreenHint.jsx";
import KeyTiles from "../components/KeyTiles.jsx";
import Progress from "../components/Progress.jsx";
import { DOWNLOAD, LIMITS, UPLOAD } from "../content.js";
import { fetchItem, lookUp, reasonFor } from "../lib/api.js";
import { buildFragment, formatCode, isValidCode, normalizeCode, parseFragment } from "../lib/e2e.js";
import { extension, formatBytes, plainName } from "../lib/files.js";
import { secretFor } from "../lib/keys.js";
import { saveBlob } from "../lib/saveBlob.js";
import { forget, remember } from "../lib/session.js";
import { noteTransfer } from "../lib/used.js";

const OPENING = { stage: "opening", percent: 0 };
// After these, the same link can still work on a second try.
const PASSING = ["network", "server", "device"];

const cleanCode = (typed) =>
  normalizeCode(typed).replace(/[^0-9A-Z]/g, "").slice(0, LIMITS.keyLength);

// A place in the formatted key, counted in characters: there is a dash after every fourth.
const tileAt = (position) => position - Math.floor(position / 5);

const save = ({ blob, name }) => saveBlob(blob, plainName(name));

const TextView = ({ item }) => {
  const tooBig = item.size > LIMITS.maxTextPreview;
  const [copyFailed, setCopyFailed] = useState(false);
  const boxRef = useRef(null);

  const handleCopyResult = (blocked) => {
    setCopyFailed(blocked);
    if (blocked) window.getSelection().selectAllChildren(boxRef.current);
  };

  return (
    <>
      {tooBig ? (
        <p className="textbox textbox--empty">{DOWNLOAD.textTooBig}</p>
      ) : (
        <pre
          ref={boxRef}
          className="textbox textbox--read"
          role="region"
          aria-label={DOWNLOAD.textLabel}
          tabIndex={0}
          dir="auto"
        >
          {item.text}
        </pre>
      )}
      <div className="actions">
        {!tooBig && (
          <CopyButton value={item.text} label={DOWNLOAD.copyText} onFail={handleCopyResult} />
        )}
        <button
          type="button"
          className={tooBig ? "btn" : "btn btn--soft"}
          onClick={() => save(item)}
        >
          <DownloadIcon size={20} aria-hidden="true" />
          {DOWNLOAD.saveText}
        </button>
      </div>
      <p role="status" className="note" data-tone="error">
        {copyFailed ? DOWNLOAD.copyFailed : ""}
      </p>
    </>
  );
};

const FileView = ({ item, savedBefore }) => {
  const [saved, setSaved] = useState(savedBefore);
  const name = plainName(item.name);

  return (
    <>
      <ul>
        <FileRow
          name={name}
          size={item.size}
          detail={DOWNLOAD.typeOf(extension(name), item.type)}
        />
      </ul>
      <button
        type="button"
        className="btn btn--block"
        onClick={() => {
          save(item);
          setSaved(true);
        }}
      >
        <DownloadIcon size={20} aria-hidden="true" />
        {saved ? DOWNLOAD.saveAgain : DOWNLOAD.save}
      </button>
    </>
  );
};

// link: { secret, code, createdAt } from a link or from before a refresh, { problem } for a link that cannot work, or null.
const Download = ({ active, link }) => {
  const [code, setCode] = useState("");
  // The tiles the input's selection runs from and to; the same twice for a bare caret.
  const [[from, to], setPicked] = useState([0, 0]);
  // { secret, code, file, item, ... }. file is what the server knows, item what this browser unlocked.
  const [transfer, setTransfer] = useState(null);
  const [progress, setProgress] = useState(link?.secret ? OPENING : null);
  const [expired, setExpired] = useState(false);
  const [problem, setProblem] = useState(link?.problem ?? null); // about a link: in the heading
  const [error, setError] = useState(""); // about what was just done: under the control
  const headRef = useRef(null);
  const inputRef = useRef(null);
  const job = useRef(null);

  const item = transfer?.item;
  const size = transfer?.file?.size;
  // A big one waits for a tap. A small one is here at once, so it goes straight to the result.
  const asks = size > LIMITS.autoDownload;
  const busy = progress !== null;

  const begin = () => {
    job.current?.abort();
    job.current = new AbortController();
    return job.current.signal;
  };

  const reset = (next = {}) => {
    setTransfer(next.transfer ?? null);
    setProgress(next.progress ?? null);
    setProblem(next.problem ?? null);
    setExpired(false);
    setError("");
  };

  const load = async (found, signal) => {
    const report = (next) => !signal.aborted && setProgress(next);
    const loaded = await fetchItem(found.secret, found.file, report, signal);
    if (signal.aborted) return;
    noteTransfer();
    const saved = found.file.size > LIMITS.autoDownload && loaded.kind !== "text";
    if (saved) save(loaded); // the tap on Download asked for it
    const late = Date.now() >= new Date(found.file.createdAt).getTime() + LIMITS.lifetimeMs;
    setTransfer({ ...found, item: loaded, saved, late });
    setProgress(null);
    headRef.current?.focus();
  };

  const failed = (err) => {
    const reason = reasonFor(err);
    console.error("Receiving failed:", reason);
    if (!PASSING.includes(reason)) forget("received");
    setProgress(null);
    return reason;
  };

  // secret, or a typed code to make it from. createdAt: from before a refresh, so that a refresh
  // while the server is away does not give the kept secret another five minutes.
  const open = async ({ secret: known, code: from, typed = false, createdAt: since }) => {
    const signal = begin();
    reset({ progress: OPENING, transfer: { secret: known, code: from, typed, createdAt: since } });
    try {
      const secret = known ?? (await secretFor(from));
      const keep = (createdAt) =>
        remember("received", { fragment: buildFragment(secret), code: from, createdAt });
      if (signal.aborted) return;
      keep(since ?? Date.now());
      const file = await lookUp(secret, signal);
      if (signal.aborted) return;
      keep(file.createdAt);
      const found = { secret, code: from, typed, file };
      setTransfer(found);
      if (file.size <= LIMITS.autoDownload) return await load(found, signal);
      setProgress(null);
      headRef.current?.focus();
    } catch (err) {
      if (signal.aborted) return;
      const reason = failed(err);
      if (typed) {
        setTransfer(null);
        setError(DOWNLOAD.problems[reason].join(" "));
        return;
      }
      setProblem(reason);
      setTransfer(PASSING.includes(reason) ? { secret: known, code: from, createdAt: since } : null);
      headRef.current?.focus();
    }
  };

  const handleDownload = async () => {
    if (busy) return;
    const signal = begin();
    setError("");
    setProgress({ stage: "downloading", percent: 0 });
    try {
      await load(transfer, signal);
    } catch (err) {
      if (!signal.aborted) setError(DOWNLOAD.problems[failed(err)].join(" "));
    }
  };

  const handleCancel = () => {
    job.current.abort();
    setProgress(null);
  };

  useEffect(() => {
    if (link?.secret) open(link);
    else if (link) {
      job.current?.abort();
      reset({ problem: link.problem });
    }
    return () => job.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link]);

  const handleExpire = useCallback(() => {
    forget("received");
    setExpired(true);
  }, []);

  // What was received leaves the page's memory with the key. A download that is still running
  // goes on, but the server's cleanup can cut it off.
  useEffect(() => {
    if (expired && !busy) setTransfer((now) => (now?.late ? now : null));
  }, [expired, busy]);

  // Not onSelect: React reports nothing while a mouse drag is still selecting.
  useEffect(() => {
    const follow = () => {
      const input = inputRef.current;
      if (!input || document.activeElement !== input) return;
      setPicked([tileAt(input.selectionStart), tileAt(input.selectionEnd)]);
    };
    document.addEventListener("selectionchange", follow);
    return () => document.removeEventListener("selectionchange", follow);
  }, []);

  const handleKeyInput = (e) => {
    const { value, selectionStart } = e.target;
    // A whole link pasted here works too.
    const secret = parseFragment(value.match(/#[\w-]+/)?.[0] ?? "");
    if (secret) {
      setCode("");
      setPicked([0, 0]);
      open({ secret });
      return;
    }
    const next = cleanCode(value);
    const caret = formatCode(cleanCode(value.slice(0, selectionStart))).length;
    setCode(next);
    setError("");
    if (isValidCode(next)) secretFor(next).catch(() => {});
    // Cleaning rewrites the value, which would throw the caret to the end while fixing a typo.
    // The tile is marked here too: React reports no selection change for this move.
    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(caret, caret);
      setPicked([tileAt(caret), tileAt(caret)]);
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    if (isValidCode(code)) {
      open({ code, typed: true });
      return;
    }
    setError(code.length < LIMITS.keyLength ? DOWNLOAD.short : DOWNLOAD.badLetter);
    inputRef.current?.focus();
  };

  const handleAgain = () => {
    job.current?.abort();
    forget("received");
    setCode("");
    setPicked([0, 0]);
    reset();
    headRef.current?.focus();
  };

  const card = item || asks;
  const opening = busy && !card && !transfer?.typed;
  const [title, sub] = card
    ? item
      ? [
          DOWNLOAD.titles[item.kind],
          transfer.code ? DOWNLOAD.subKey(formatCode(transfer.code)) : DOWNLOAD.subLink,
        ]
      : [DOWNLOAD.titleAsk, DOWNLOAD.subAsk]
    : expired
      ? [DOWNLOAD.titleExpired, DOWNLOAD.subExpired]
      : problem
        ? DOWNLOAD.problems[problem]
        : opening
          ? [DOWNLOAD.titleOpening, DOWNLOAD.subOpening]
          : [DOWNLOAD.titleIdle, DOWNLOAD.subIdle];

  return (
    <section className="pane" inert={!active}>
      <div className="head head--room">
        <div>
          <h1 ref={headRef} tabIndex={-1}>
            {title}
          </h1>
          <p>{sub}</p>
        </div>
        {/* Keeps the room Send's heading takes, so both pages start at the same height. */}
        <div className="head__room" aria-hidden="true">
          <div className="h1">{UPLOAD.title}</div>
          <p>{UPLOAD.sub}</p>
        </div>
      </div>

      {card ? (
        <div className="card card--room">
          {expired ? (
            <TimeUp />
          ) : (
            <CountdownTimer
              key={transfer.file.createdAt}
              createdAt={transfer.file.createdAt}
              onExpire={handleExpire}
            />
          )}
          {!item ? (
            <>
              <div className="row">
                <span className="badge" aria-hidden="true">
                  <LockKeyhole size={22} />
                </span>
                <span className="row__text">
                  <span className="row__name">{DOWNLOAD.lockedName}</span>
                  <span className="row__meta">{DOWNLOAD.lockedMeta(formatBytes(size))}</span>
                </span>
              </div>
              <button
                type="button"
                className="btn btn--block"
                onClick={handleDownload}
                aria-disabled={busy}
                aria-busy={busy}
              >
                {busy ? (
                  <Progress progress={progress} stages={DOWNLOAD.stages} />
                ) : (
                  <>
                    <DownloadIcon size={20} aria-hidden="true" />
                    {DOWNLOAD.download}
                  </>
                )}
              </button>
              <p role="status" className="note" data-tone="error">
                {error}
              </p>
            </>
          ) : item.kind === "text" ? (
            <TextView item={item} />
          ) : (
            <FileView item={item} savedBefore={transfer.saved} />
          )}
          <button
            type="button"
            className="btn btn--plain"
            onClick={busy ? handleCancel : handleAgain}
          >
            {busy ? DOWNLOAD.cancel : DOWNLOAD.again}
          </button>
        </div>
      ) : expired ? (
        <div className="card card--room justify-center">
          <TimeUp />
          <button type="button" className="btn btn--block" onClick={handleAgain}>
            {DOWNLOAD.again}
          </button>
        </div>
      ) : opening || PASSING.includes(problem) ? (
        // A link is being opened, or could not be reached.
        <div className="card card--room justify-center">
          <button
            type="button"
            className="btn btn--block"
            onClick={() => !busy && open(transfer)}
            aria-disabled={busy}
            aria-busy={busy}
          >
            {busy ? <Progress progress={progress} stages={DOWNLOAD.stages} /> : DOWNLOAD.retry}
          </button>
          <button type="button" className="btn btn--plain" onClick={handleAgain}>
            {DOWNLOAD.again}
          </button>
        </div>
      ) : (
        <form className="card card--room" noValidate onSubmit={handleSubmit}>
          <div className="entry">
            <label htmlFor="downloadKey" className="label">
              {DOWNLOAD.inputLabel}
            </label>
            <div
              className="keyfield"
              style={{ "--cells": formatCode("0".repeat(LIMITS.keyLength)).length }}
              data-error={error ? "" : undefined}
            >
              <KeyTiles filled={code.length} caret={from} picked={[from, to]} />
              <input
                ref={inputRef}
                id="downloadKey"
                name="key"
                type="text"
                value={formatCode(code)}
                onChange={handleKeyInput}
                readOnly={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby="keyHint keyError"
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
              />
            </div>
            <div className="says">
              <p id="keyHint" className="hintline">
                {DOWNLOAD.inputHint}
              </p>
              <p id="keyError" role="status" className="note" data-tone="error">
                {error}
              </p>
            </div>
          </div>
          <button
            type="submit"
            className="btn btn--block"
            aria-disabled={busy || !code}
            aria-busy={busy}
          >
            {busy ? <Progress progress={progress} stages={DOWNLOAD.stages} /> : DOWNLOAD.open}
          </button>
        </form>
      )}

      <HomeScreenHint done={Boolean(item)} />
    </section>
  );
};

export default Download;
