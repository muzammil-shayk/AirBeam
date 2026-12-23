import React, { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { FilesArt, FolderArt } from "../components/Art.jsx";
import { TimeUp } from "../components/CountdownTimer.jsx";
import FileRow from "../components/FileRow.jsx";
import HomeScreenHint from "../components/HomeScreenHint.jsx";
import KeyCard from "../components/KeyCard.jsx";
import ModeTabs from "../components/ModeTabs.jsx";
import Progress from "../components/Progress.jsx";
import { KEY, LIMITS, UPLOAD } from "../content.js";
import { reasonFor, send } from "../lib/api.js";
import { touchOnly } from "../lib/device.js";
import {
  canPickFolders,
  entryKey,
  formatBytes,
  isJunk,
  textTooBig,
  toEntry,
  toRows,
  totalBytes,
  walk,
} from "../lib/files.js";
import { prepareKey } from "../lib/keys.js";
import { forget, recall, remember } from "../lib/session.js";
import { noteTransfer } from "../lib/used.js";

const MODES = canPickFolders(
  navigator,
  "webkitdirectory" in document.createElement("input"),
)
  ? ["files", "folder", "text"]
  : ["files", "text"];

// On Android, "*/*" makes Chrome open a chooser with Camera/Camcorder/Recorder first.
// "application/octet-stream" skips those and goes straight to the file apps (Samsung My Files, Files)
// while still allowing every file type. Other platforms would filter by it, so Android only.
const FILE_ACCEPT = /android/i.test(navigator.userAgent)
  ? "application/octet-stream"
  : "*/*";

const START = { stage: "sending", percent: 0 };

const hasFiles = (e) => e.dataTransfer?.types.includes("Files");

const Upload = ({ active }) => {
  const [mode, setMode] = useState("files");
  // Each staged item is { file, path }; path is the relative path ("photos/a.jpg") or the plain name.
  const [files, setFiles] = useState([]);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(() => recall("sent"));
  const [expired, setExpired] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(START);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  // Once something is chosen or typed, the QR frame starts loading. A new round is a new, empty frame.
  const [warm, setWarm] = useState(false);
  const [round, setRound] = useState(0);
  const [touch] = useState(touchOnly);
  const headRef = useRef(null);
  const folioRef = useRef(null);
  const inputRefs = { files: useRef(null), folder: useRef(null) };
  const pickRef = useRef(null);
  const sendRef = useRef(null);
  const filesRef = useRef(files);
  const wasSent = useRef(sent);
  const hadFiles = useRef(false);

  const isText = mode === "text";
  const busy = uploading || scanning;
  const picker = mode === "folder" ? "folder" : "files";
  const rows = toRows(files);
  if (!warm && (files.length > 0 || text)) setWarm(true);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    if (active && !sent && !uploading) prepareKey();
  }, [active, sent, uploading]);

  const changeMode = (next) => {
    setMode(next);
    setError("");
  };

  // Add picked or dropped items, enforcing the 1000-file and 200MB limits.
  const addEntries = (incoming) => {
    const current = filesRef.current;
    const usable = incoming.filter((e) => !isJunk(e));
    const seen = new Set(current.map(entryKey));
    const fresh = usable.filter((e) => {
      const k = entryKey(e);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const all = [...current, ...fresh];

    if (usable.length === 0) setError(UPLOAD.errors.emptyFolder);
    else if (fresh.length === 0) setError(UPLOAD.errors.duplicate);
    else if (all.length > LIMITS.maxFiles) setError(UPLOAD.errors.tooManyFiles);
    else if (totalBytes(all) > LIMITS.maxBytes) setError(UPLOAD.errors.tooBig);
    else {
      setFiles(all);
      setError("");
    }
  };

  // Used by both pickers; folder picks carry webkitRelativePath.
  const handlePicked = (e) => {
    const picked = Array.from(e.target.files).map(toEntry);
    e.target.value = "";
    addEntries(picked);
  };

  // The browser reports an empty folder exactly like a closed window, so say what may have happened.
  useEffect(() => {
    const input = inputRefs.folder.current;
    const onCancel = () => setError(UPLOAD.errors.noFolder);
    input?.addEventListener("cancel", onCancel);
    return () => input?.removeEventListener("cancel", onCancel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sent]);

  const handleDrop = async (e) => {
    // Both reads must happen before the first await: the drag data is cleared afterwards.
    const dropped = Array.from(e.dataTransfer.files);
    const entries = Array.from(e.dataTransfer.items || [])
      .filter((item) => item.kind === "file")
      .map((item) => item.webkitGetAsEntry?.())
      .filter(Boolean);

    // The typed text stays; the files get their own list.
    if (isText) setMode("files");

    if (!entries.some((entry) => entry.isDirectory)) {
      addEntries(dropped.map(toEntry));
      return;
    }

    setScanning(true);
    try {
      const found = [];
      for (const entry of entries) await walk(entry, found);
      addEntries(found);
    } catch (err) {
      console.error("Reading dropped folder failed:", err);
      setError(UPLOAD.errors.unreadable);
    } finally {
      setScanning(false);
    }
  };

  const handleRemove = (row, e) => {
    // Keep the keyboard in the list: go to the neighbour before this row disappears.
    const item = e.currentTarget.closest("li");
    (item.nextElementSibling ?? item.previousElementSibling)
      ?.querySelector("button")
      ?.focus();
    setFiles((prev) =>
      prev.filter((entry) =>
        row.kind === "folder"
          ? !entry.path.startsWith(row.key)
          : entry !== row.entry,
      ),
    );
    setError("");
  };

  const handleSend = async () => {
    if (busy || sent) return;
    if (isText && !text.trim()) {
      setError(UPLOAD.errors.textEmpty);
      return;
    }
    if (isText && textTooBig(text)) {
      setError(UPLOAD.errors.textTooBig);
      return;
    }
    if (!isText && files.length === 0) return;

    setUploading(true);
    setProgress(START);
    setError("");
    try {
      const session = await send(isText ? { text } : { entries: files }, setProgress);
      remember("sent", session);
      noteTransfer();
      setSent(session);
      setExpired(false);
      if (isText) setText("");
      else setFiles([]);
    } catch (err) {
      const reason = reasonFor(err);
      console.error("Upload failed:", reason);
      setError(UPLOAD.errors[reason] ?? UPLOAD.errors.server);
    } finally {
      setUploading(false);
    }
  };

  const handleAgain = () => {
    forget("sent");
    setSent(null);
    setExpired(false);
    setError("");
    setWarm(false);
    setRound((n) => n + 1);
  };

  const handleExpire = useCallback(() => setExpired(true), []);

  // Page-wide listeners, re-bound every render so they always see current state.
  // They stay on while Receive is open: a file dropped there must not open in the browser.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!active || e.key !== "Enter" || e.repeat || e.isComposing || isText) return;
      // Enter on a control belongs to that control.
      if (e.target.closest?.("a, button, input, textarea, select, [role=tab]")) return;
      handleSend();
    };
    const onDragOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // without this, a drop outside the card would open the file
      setDragging(active && !sent && !busy);
    };
    const onDragLeave = (e) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      if (active && !sent && !busy) handleDrop(e);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  });

  // Receive's card takes this one's height, also where large text makes it taller.
  useEffect(() => {
    if (sent) return;
    const stage = folioRef.current.closest(".stage");
    const watch = new ResizeObserver(([{ target }]) =>
      stage.style.setProperty("--folio", `${target.offsetHeight}px`),
    );
    watch.observe(folioRef.current);
    return () => {
      watch.disconnect();
      stage.style.removeProperty("--folio");
    };
  }, [sent]);

  // The controls that had focus are gone after a send or a restart: move on to the new heading.
  useEffect(() => {
    if (wasSent.current === sent) return;
    wasSent.current = sent;
    if (active) headRef.current?.focus();
  }, [sent, active]);

  // First file in: Enter should send. Last file out: back to the pick button.
  // Also when a drop closed the text panel under the cursor.
  useEffect(() => {
    const has = files.length > 0;
    const lost = document.activeElement?.closest("[inert]");
    if (has === hadFiles.current && !lost) return;
    hadFiles.current = has;
    if (!sent && active) (has ? sendRef : pickRef).current?.focus({ preventScroll: true });
  }, [files, sent, active]);

  const handleTextKey = (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
    // keyCode 229: Safari ends the composition before its Enter keydown arrives.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // On-screen keyboards have no Shift+Enter, so there Enter is the new line.
    if (touch && !e.metaKey && !e.ctrlKey) return;
    e.preventDefault();
    if (!e.repeat) handleSend();
  };

  const sendButton = (forText) => (
    <button
      ref={forText ? undefined : sendRef}
      type="button"
      className="btn btn--block"
      onClick={handleSend}
      aria-disabled={busy || (forText && !text.trim())}
      aria-busy={uploading && forText === isText}
    >
      {uploading && forText === isText ? (
        <Progress progress={progress} stages={UPLOAD.stages} />
      ) : forText ? (
        UPLOAD.sendText
      ) : (
        UPLOAD.sendFiles(files.length)
      )}
    </button>
  );

  return (
    <section className="pane" inert={!active}>
      <div className="head">
        <h1 ref={headRef} tabIndex={-1}>
          {!sent ? UPLOAD.title : expired ? KEY.titleExpired : KEY.title}
        </h1>
        <p>
          {!sent
            ? UPLOAD.sub
            : expired
              ? KEY.subExpired
              : KEY.sub(window.location.host)}
        </p>
      </div>

      {(sent ? !expired : warm) && (
        <KeyCard key={round} sent={sent} onExpire={handleExpire} onAgain={handleAgain} />
      )}
      {sent && expired && (
        <div className="card">
          <TimeUp />
          <button type="button" className="btn btn--block" onClick={handleAgain}>
            {KEY.again}
          </button>
        </div>
      )}

      {!sent && (
        <div
          ref={folioRef}
          className="folio"
          style={{ "--n": MODES.length, "--i": MODES.indexOf(mode) }}
        >
          <ModeTabs modes={MODES} mode={mode} onChange={changeMode} disabled={uploading} />
          <div
            id="send-panel"
            role="tabpanel"
            aria-labelledby={`tab-${mode}`}
            className="card card--send"
          >
            {/* Both inputs stay in the page, so a pick can never reach the wrong one. */}
            <input
              ref={inputRefs.files}
              type="file"
              id="fileUpload"
              multiple
              accept={FILE_ACCEPT}
              onChange={handlePicked}
              hidden
            />
            {MODES.includes("folder") && (
              <input
                ref={inputRefs.folder}
                type="file"
                id="folderUpload"
                multiple
                webkitdirectory=""
                onChange={handlePicked}
                hidden
              />
            )}

            {/* All panels stay mounted and share one height; only the open one can be reached. */}
            <div className="panels">
              {files.length === 0 ? (
                MODES.filter((name) => name !== "text").map((name) => (
                  <div key={name} className="panel" inert={mode !== name}>
                    {/* The whole zone is a bigger target for the button inside it, and does the same thing. */}
                    <div
                      className="zone"
                      data-drag={dragging && mode === name ? "" : undefined}
                      onClick={() => !busy && inputRefs[name].current.click()}
                    >
                      {name === "folder" ? <FolderArt /> : <FilesArt />}
                      <p className="zone__title">
                        {scanning
                          ? UPLOAD.reading
                          : touch
                            ? UPLOAD.pick[name].titleTouch
                            : UPLOAD.pick[name].title}
                      </p>
                      <button
                        ref={mode === name ? pickRef : undefined}
                        type="button"
                        className="btn"
                        aria-describedby={`pickHint-${name}`}
                        disabled={busy}
                      >
                        {UPLOAD.pick[name].button}
                      </button>
                      <p id={`pickHint-${name}`} className="zone__hint">
                        {touch ? UPLOAD.pick[name].hintTouch : UPLOAD.pick[name].hint}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                // One list for Files and Folder: what stays the same stays where it is.
                <div key="staged" className="panel" inert={isText}>
                  <div className="staged">
                    <h2 className="label">{UPLOAD.stagedLabel}</h2>
                    <button
                      type="button"
                      className="btn btn--soft btn--sm"
                      disabled={busy}
                      aria-describedby={mode === "folder" ? "pickHint" : undefined}
                      onClick={() => inputRefs[picker].current.click()}
                    >
                      {UPLOAD.pick[picker].more}
                    </button>
                  </div>
                  <div className="fold" data-open={mode === "folder" ? "" : undefined}>
                    <p id="pickHint" className="hintline">
                      {touch ? UPLOAD.pick.folder.hintTouch : UPLOAD.pick.folder.hint}
                    </p>
                  </div>
                  <ul className="rows">
                    {rows.map((row) => {
                      const folder = row.kind === "folder";
                      const name = folder ? row.name : row.entry.file.name;
                      return (
                        <FileRow
                          key={row.key}
                          name={name}
                          folder={folder}
                          file={row.entry?.file}
                          size={folder ? row.size : row.entry.file.size}
                          detail={folder && UPLOAD.fileCount(row.count)}
                        >
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={uploading}
                            onClick={(e) => handleRemove(row, e)}
                            aria-label={(folder ? UPLOAD.removeFolder : UPLOAD.removeFile)(name)}
                          >
                            <X size={20} aria-hidden="true" />
                          </button>
                        </FileRow>
                      );
                    })}
                  </ul>
                  <p className="split num">
                    <span>{UPLOAD.fileCount(files.length)}</span>
                    <span>
                      {UPLOAD.sizeOf(
                        formatBytes(totalBytes(files)),
                        formatBytes(LIMITS.maxBytes),
                      )}
                    </span>
                  </p>
                  {sendButton(false)}
                </div>
              )}

              <div key="text" className="panel" inert={!isText}>
                <label htmlFor="sendText" className="label">
                  {UPLOAD.textLabel}
                </label>
                <textarea
                  id="sendText"
                  name="text"
                  className="textbox"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setError("");
                  }}
                  onKeyDown={handleTextKey}
                  readOnly={uploading}
                  placeholder={UPLOAD.textPlaceholder}
                  aria-describedby={touch ? undefined : "textKeys"}
                  enterKeyHint={touch ? "enter" : "send"}
                  autoComplete="off"
                  dir="auto"
                />
                <p className="split">
                  <span className="num">{UPLOAD.textCount(text.length)}</span>
                  {!touch && <span id="textKeys">{UPLOAD.textKeys}</span>}
                </p>
                {sendButton(true)}
              </div>
            </div>

            <p role="status" className="note" data-tone="error">
              {error}
            </p>

            {dragging && (isText || files.length > 0) && (
              <div className="veil">
                <FilesArt />
                {UPLOAD.dropVeil}
              </div>
            )}
          </div>
        </div>
      )}

      <HomeScreenHint done={Boolean(sent)} />
    </section>
  );
};

export default Upload;
