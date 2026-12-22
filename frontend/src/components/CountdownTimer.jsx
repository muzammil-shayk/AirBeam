import React, { useEffect, useState } from "react";
import { COMMON, LIMITS } from "../content.js";

const LIFETIME = LIMITS.lifetimeMs / 1000;

const secondsLeft = (createdAt) => {
  const end = new Date(createdAt).getTime() + LIMITS.lifetimeMs;
  return Math.min(LIFETIME, Math.max(0, Math.ceil((end - Date.now()) / 1000)));
};

// The bar empties as the key's five minutes run out. Give it key={createdAt} when the transfer changes,
// and a stable onExpire.
const CountdownTimer = ({ createdAt, onExpire }) => {
  const [left, setLeft] = useState(() => secondsLeft(createdAt));
  const urgent = left <= 60;

  useEffect(() => {
    const tick = () => {
      const now = secondsLeft(createdAt);
      setLeft(now);
      if (now === 0) {
        clearInterval(timer);
        onExpire();
      }
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [createdAt, onExpire]);

  return (
    <div className="time" data-urgent={urgent ? "" : undefined}>
      <span
        className="time__fill"
        style={{ transform: `scaleX(${left / LIFETIME})` }}
      />
      <span className="time__label">{COMMON.expiresIn}</span>
      <span className="time__digits" role="timer">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>
      <span role="status" className="sr-only">
        {urgent && left > 0 ? COMMON.lastMinute : ""}
      </span>
    </div>
  );
};

// The same bar, run out.
export const TimeUp = () => (
  <div className="time">
    <span className="time__label">{COMMON.expired}</span>
    <span className="time__digits">0:00</span>
  </div>
);

export default CountdownTimer;
