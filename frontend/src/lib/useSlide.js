import { useLayoutEffect, useRef } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

// Slides the big folder from one page to the other. The sideways travel is a CSS transition on
// both pages (.pane in index.css), so a quick second switch turns round where they are. This adds
// what CSS cannot know: when to clip at the folder's edge, and how far the folder's own bottom has
// to move. The new height is laid out at once and only transforms run after that.
// Returns the ref for .stage, and a function to call right before the page changes.
export const useSlide = (page) => {
  const stage = useRef(null);
  const height = useRef(null); // as seen on screen, even halfway through a slide
  const moves = useRef([]);

  const measure = () => {
    const box = stage.current;
    height.current =
      box.firstElementChild.getBoundingClientRect().bottom - box.getBoundingClientRect().top;
  };

  useLayoutEffect(() => {
    if (height.current === null) return; // the first page does not slide in
    const box = stage.current;
    const body = box.firstElementChild;
    const panes = [...body.children];
    const open = panes.find((pane) => !pane.inert);
    const extra = height.current - box.getBoundingClientRect().height;
    height.current = null;
    moves.current.forEach((move) => move.cancel());
    moves.current = [];

    if (window.matchMedia(REDUCED).matches) {
      open.animate({ opacity: [0, 1] }, 150);
      return;
    }

    const rest = () => {
      delete box.dataset.sliding;
      body.style.removeProperty("--reach");
    };
    const slide = open.getAnimations().find((a) => a.transitionProperty === "transform");
    if (!slide) return rest();

    box.dataset.sliding = "";
    body.style.setProperty("--reach", `${Math.abs(extra)}px`);
    if (extra) {
      const { duration, easing } = slide.effect.getTiming();
      const move = (y) => (el) =>
        el.animate({ translate: [`0 ${y}px`, "0 0"] }, { duration, easing });
      moves.current = [
        ...[body, ...document.querySelectorAll(".about, .footer")].map(move(extra)),
        ...panes.map(move(-extra)), // what is in the folder keeps its place
      ];
    }
    // Rejected when a next slide takes over, and that one tidies up.
    Promise.all([slide, ...moves.current].map((a) => a.finished)).then(rest, () => {});
  }, [page]);

  return [stage, measure];
};
