import { useRef, useState } from "react";

export function useLandingTabs(count) {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabs = useRef([]);

  function handleKeyDown(event, index) {
    const next = {
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (next === undefined) return;

    event.preventDefault();
    setActiveIndex(next);
    tabs.current[next]?.focus();
  }

  function tabProps(index) {
    return {
      type: "button",
      role: "tab",
      ref: (element) => { tabs.current[index] = element; },
      "aria-selected": activeIndex === index,
      tabIndex: activeIndex === index ? 0 : -1,
      onClick: () => setActiveIndex(index),
      onKeyDown: (event) => handleKeyDown(event, index),
    };
  }

  return { activeIndex, tabProps };
}
