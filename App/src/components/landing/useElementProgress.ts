"use client";

import { useEffect, type RefObject } from "react";
import { useMotionValue, useScroll, type MotionValue } from "motion/react";

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * A scroll-linked value computed from an element's bounding rect, the same
 * way the reference design's measure() does it. `compute` must be stable
 * (define it at module level).
 */
export function useElementProgress(
  ref: RefObject<HTMLElement | null>,
  compute: (rect: DOMRect, viewportHeight: number) => number,
): MotionValue<number> {
  const { scrollY } = useScroll();
  const value = useMotionValue(0);

  useEffect(() => {
    const update = () => {
      const el = ref.current;
      if (!el) return;
      value.set(compute(el.getBoundingClientRect(), window.innerHeight || 800));
    };
    update();
    const unsubscribe = scrollY.on("change", update);
    window.addEventListener("resize", update);
    return () => {
      unsubscribe();
      window.removeEventListener("resize", update);
    };
  }, [ref, compute, scrollY, value]);

  return value;
}
