import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import CopyButton from "./CopyButton.jsx";
import CountdownTimer from "./CountdownTimer.jsx";
import KeyTiles from "./KeyTiles.jsx";
import { KEY } from "../content.js";
import { formatCode } from "../lib/e2e.js";
import { origins } from "../lib/origins.js";

const QR_URL = `${origins(import.meta.env).qr}/embed`;

// AirQR draws the code inside its own frame. The frame is loaded empty while the sender is still
// choosing, so that after the upload it only has to draw. The link travels after the "#", which browsers
// never send to a server, and goes in with location.replace: no reload and no history step.
// Empty, the frame reads "No QR data.", so it stays unseen until it has had REDRAW_MS to draw.
// A frame does not report a failure, so the note lies underneath: the drawn code covers it.
const REDRAW_MS = 150;

const QrCode = ({ link }) => {
  const frame = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [shown, setShown] = useState(false);
  const [late, setLate] = useState(false);

  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(() => setLate(true), 8000);
    return () => clearTimeout(timer);
  }, [link]);

  // Before the frame has loaded, replace() would start its download again.
  useEffect(() => {
    if (!link || !loaded) return;
    frame.current.contentWindow.location.replace(
      `${QR_URL}#data=${encodeURIComponent(link)}&color=%23264653&margin=2`,
    );
    const timer = setTimeout(() => setShown(true), REDRAW_MS);
    return () => clearTimeout(timer);
  }, [link, loaded]);

  return (
    <div className="qr">
      <p className="qr__note" aria-hidden="true">
        {late ? KEY.qrFailed : KEY.qrDrawing}
      </p>
      <iframe
        ref={frame}
        src={QR_URL}
        onLoad={() => setLoaded(true)}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        title={KEY.qrTitle}
        data-empty={shown ? undefined : ""}
        aria-hidden={!shown}
        tabIndex={shown ? undefined : -1}
      />
    </div>
  );
};

// sent: { code, fragment, createdAt, kind }, or null while the frame is only warming up.
// The outer <div> and the frame in it stay the same nodes from then on: a moved frame reloads.
const KeyCard = ({ sent, onExpire, onAgain }) => {
  const [copyFailed, setCopyFailed] = useState(false);
  const { code, fragment, createdAt, kind } = sent ?? {};
  const link = sent && `${window.location.origin}/${fragment}`;

  return (
    <div className={sent ? "card card--key" : "warm"} inert={!sent}>
      <QrCode link={link} />
      {sent && (
        <div className="stack">
          <p className="sent">
            <Check size={20} aria-hidden="true" />
            {KEY.sent[kind]}
          </p>
          <KeyTiles value={code} label={KEY.keyLabel} />
          <CountdownTimer key={createdAt} createdAt={createdAt} onExpire={onExpire} />
          <div className="actions">
            <CopyButton value={formatCode(code)} label={KEY.copy} onFail={setCopyFailed} />
            <CopyButton value={link} label={KEY.copyLink} onFail={setCopyFailed} soft />
          </div>
          <button type="button" className="btn btn--plain" onClick={onAgain}>
            {KEY.again}
          </button>
          <p role="status" className="note" data-tone="error">
            {copyFailed ? KEY.copyFailed : ""}
          </p>
        </div>
      )}
    </div>
  );
};

export default KeyCard;
