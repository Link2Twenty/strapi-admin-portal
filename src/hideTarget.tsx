import { useLayoutEffect } from "react";

// Types
import type { ReactNode } from "react";

type HideTargetProps = { target: HTMLElement; children: ReactNode };

/** The hidden elements, with their original style and how many injections are replacing them */
const hidden = new WeakMap<
  HTMLElement,
  { count: number; value: string; priority: string }
>();

const hide = (target: HTMLElement) => {
  const { style } = target;
  const entry = hidden.get(target) ?? {
    count: 0,
    value: style.getPropertyValue("display"),
    priority: style.getPropertyPriority("display")
  };
  entry.count++;
  hidden.set(target, entry);
  style.setProperty("display", "none", "important");

  return () => {
    if (--entry.count > 0) return;
    hidden.delete(target);
    style.setProperty("display", entry.value, entry.priority);
  };
};

/**
 * Hides an element for as long as the children are on the page, so that it comes back when they
 * crash or suspend. The element can't be removed, as React expects the ones it manages to be there.
 */
const HideTarget = ({ target, children }: HideTargetProps) => {
  useLayoutEffect(() => hide(target), [target]);

  return <>{children}</>;
};

export default HideTarget;
