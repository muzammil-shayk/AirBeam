import React, { useEffect, useState } from "react";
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
  page: link ? "download" : (recall("page")?.page ?? "upload"),
};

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

  const show = (next) => {
    measure();
    // At once, and focus in the same tap: iOS opens the keyboard only then, and the pane is inert until React commits.
    flushSync(() => setPage(next));
    if (next === "download") document.getElementById("downloadKey")?.focus({ preventScroll: true });
  };

  useEffect(() => remember("page", { page, createdAt: Date.now() }), [page]);

  // A link pasted into this tab does not reload the page.
  useEffect(() => {
    const onHashChange = () => {
      const pasted = takeLink();
      if (!pasted) return;
      setOpened(pasted);
      measure();
      setPage("download");
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <a className="skip" href="#main">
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
