import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Navbar from "./components/NavBar.jsx";
import Footer from "./components/Footer.jsx";
import SEOSection from "./components/SEOSection.jsx";
import Upload from "./pages/Upload.jsx";
import Download from "./pages/Download.jsx";
import { BLOCKED, COMMON } from "./content.js";
import { parseFragment } from "./lib/e2e.js";
import { canEncrypt } from "./lib/keys.js";
import { takeLink } from "./lib/link.js";
import { landed, stamp, visit } from "./lib/pages.js";
import { recall, remember } from "./lib/session.js";
import { useSlide } from "./lib/useSlide.js";

// What this tab had open before a refresh.
const received = () => {
  const kept = recall("received");
  const secret = parseFragment(kept?.fragment ?? "");
  return secret && { secret, code: kept.code, createdAt: kept.createdAt };
};

// Read once, before anything renders: the link must leave the address at once.
const link = takeLink();
const start = {
  link: link ?? received(),
  page: link ? "download" : (window.history.state?.page ?? recall("page")?.page ?? "upload"),
};
stamp(window.history, start.page, window.history.state?.over);
// Back and Forward only swap the two pages, so the scroll stays where it is, as with a tap.
window.history.scrollRestoration = "manual";

const Blocked = () => {
  const { title, text } = window.isSecureContext ? BLOCKED.browser : BLOCKED.address;
  return (
    <section className="pane">
      <div className="head">
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </section>
  );
};

const App = () => {
  const [page, setPage] = useState(start.page);
  const [opened, setOpened] = useState(start.link);
  const [stageRef, measure] = useSlide(page);
  const onUpload = page === "upload";

  // What is on screen, for the listeners below. Changed only here.
  const shown = useRef(start.page);
  const turn = (next) => {
    if (next === shown.current) return;
    shown.current = next;
    measure();
    setPage(next);
  };

  // A tap on a tab.
  const show = (next) => {
    // At once, and focus in the same tap: iOS opens the keyboard only then, and the pane is inert until React commits.
    if (visit(window.history, next)) flushSync(() => turn(next));
    if (next === "download") document.getElementById("downloadKey")?.focus({ preventScroll: true });
  };

  useEffect(() => remember("page", { page, createdAt: Date.now() }), [page]);

  useEffect(() => {
    // Back and Forward. No focus here: it would open the keyboard.
    const onPopState = () => {
      const next = landed(window.history);
      if (next) turn(next);
    };
    // A link pasted into this tab does not reload the page.
    const onHashChange = () => {
      const pasted = takeLink();
      if (!pasted) return;
      setOpened(pasted);
      // The paste made a history entry of its own. Over Send it becomes Receive's; over Receive it goes.
      if (shown.current === "upload") {
        stamp(window.history, "download", true);
        turn("download");
      } else window.history.back();
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {/* No "#main" in the address: it would be one more step for Back. */}
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main").focus();
        }}
      >
        {COMMON.skip}
      </a>
      <Navbar currentPage={page} onPageChange={canEncrypt ? show : null} />
      <main id="main" tabIndex={-1}>
        <div className="stage" ref={stageRef}>
          <div className="stage__body">
            {canEncrypt ? (
              <>
                {/* Both pages stay mounted: a look at the other one never loses a file, a text or a running upload. */}
                <Upload active={onUpload} />
                <Download active={!onUpload} link={opened} />
              </>
            ) : (
              <Blocked />
            )}
          </div>
        </div>
        <SEOSection />
      </main>
      <Footer />
    </>
  );
};

export default App;
