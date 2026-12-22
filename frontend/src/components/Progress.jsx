import React, { useEffect, useState } from "react";

// Fills the button it sits in. progress: { stage, percent }; stages: label per stage.
// A label changes only once its stage has lasted a moment, so quick stages never flash by.
// Only the label waits, not the work.
const Progress = ({ progress: { stage, percent }, stages }) => {
  const [shown, setShown] = useState(stage);

  useEffect(() => {
    const timer = setTimeout(() => setShown(stage), 300);
    return () => clearTimeout(timer);
  }, [stage]);

  return (
    <>
      <span className="btn__fill" style={{ transform: `scaleX(${percent / 100})` }} />
      <span className="num">{stages[shown](percent)}</span>
    </>
  );
};

export default Progress;
