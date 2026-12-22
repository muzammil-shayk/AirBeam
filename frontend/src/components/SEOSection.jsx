import React from "react";
import KeyTiles from "./KeyTiles.jsx";
import { FolderArt } from "./Art.jsx";
import { FEATURES, HOW } from "../content.js";

// Each step is drawn with the real parts of the tool: the folder, the key tiles, the time bar.
const DRAWINGS = [
  <FolderArt key="put" />,
  <KeyTiles key="key" value={HOW.sampleKey} />,
  <div key="time" className="time">
    <span className="time__fill" style={{ transform: "scaleX(0.38)" }} />
    <span className="time__digits">1:54</span>
  </div>,
];

const SEOSection = () => (
  <div className="about">
    <section aria-labelledby="how-title" className="sheet">
      <h2 id="how-title" className="about__title">
        {HOW.title}
      </h2>
      <ol className="steps">
        {HOW.steps.map((step, i) => (
          <li key={step.title}>
            <div className="steps__art" aria-hidden="true">
              {DRAWINGS[i]}
            </div>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
    </section>

    <section aria-labelledby="facts-title" className="facts">
      <h2 id="facts-title" className="about__title">
        {FEATURES.title}
      </h2>
      <dl className="facts__list">
        {FEATURES.items.map(({ title, description }) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
    </section>
  </div>
);

export default SEOSection;
