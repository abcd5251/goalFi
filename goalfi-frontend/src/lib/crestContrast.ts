import { useEffect, useState } from "react";

/**
 * Whether a transparent crest needs a light plate behind it to be seen on a dark card.
 *
 * The plate used to sit behind every "from" crest. The designer's note (Frame 14) is that it
 * was only ever meant for crests that vanish on the card — Tottenham's navy cockerel is the
 * example — and on a colourful crest like Atlético's it is just a grey disc. So the crest's
 * own pixels decide, sampled on a small canvas: a crest is "dark" when a large share of its
 * opaque pixels are near-black, i.e. would disappear into the card.
 *
 * Average luminance was tried first and is the wrong measure: saturated red has low luminance
 * (Liverpool averages 0.17) yet reads perfectly on navy. Calibrated against the live feed —
 * Tottenham 53% near-black, Boreham Wood 41%, Feyenoord 27%, Roma 14%, Liverpool 0%.
 *
 * `"unknown"` covers a crest that hasn't loaded yet or whose host forbids reading its pixels
 * (a tainted canvas throws). The card renders a faint plate in that case rather than none,
 * because a dark crest with no plate at all is the failure the plate exists to prevent.
 */
export type CrestTone = "dark" | "light" | "unknown";

/** Relative luminance below which a pixel vanishes into the card (#0B2330-ish, ~0.015). */
const INVISIBLE_LUMINANCE = 0.04;
/** Share of the crest that must vanish before it gets a plate. */
const DARK_SHARE = 0.35;
const SAMPLE_SIZE = 24;

const cache = new Map<string, CrestTone>();
const pending = new Map<string, Promise<CrestTone>>();

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

function measure(src: string): Promise<CrestTone> {
  const existing = pending.get(src);
  if (existing) return existing;
  const promise = new Promise<CrestTone>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SAMPLE_SIZE;
        canvas.height = SAMPLE_SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve("unknown");
        ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        let invisible = 0;
        let weight = 0;
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3] / 255;
          if (alpha < 0.1) continue;
          const lum =
            0.2126 * channel(data[i]) + 0.7152 * channel(data[i + 1]) + 0.0722 * channel(data[i + 2]);
          if (lum < INVISIBLE_LUMINANCE) invisible += alpha;
          weight += alpha;
        }
        if (weight === 0) return resolve("unknown");
        resolve(invisible / weight >= DARK_SHARE ? "dark" : "light");
      } catch {
        resolve("unknown");
      }
    };
    img.onerror = () => resolve("unknown");
    img.src = src;
  }).then((tone) => {
    cache.set(src, tone);
    pending.delete(src);
    return tone;
  });
  pending.set(src, promise);
  return promise;
}

export function useCrestTone(src?: string | null): CrestTone {
  const [tone, setTone] = useState<CrestTone>(() => (src ? cache.get(src) ?? "unknown" : "unknown"));
  useEffect(() => {
    if (!src) return;
    const cached = cache.get(src);
    if (cached) {
      setTone(cached);
      return;
    }
    let live = true;
    void measure(src).then((next) => {
      if (live) setTone(next);
    });
    return () => {
      live = false;
    };
  }, [src]);
  return tone;
}
