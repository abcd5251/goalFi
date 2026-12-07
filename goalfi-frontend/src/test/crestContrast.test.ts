import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCrestTone } from "@/lib/crestContrast";

/**
 * jsdom loads no images and has no 2D canvas, so both are faked: each `new Image()` is
 * recorded so the test decides when (and whether) it loads, and the canvas hands back
 * whatever pixel buffer the test sets.
 */
class FakeImage {
  static instances: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  crossOrigin = "";
  decoding = "";
  src = "";
  constructor() {
    FakeImage.instances.push(this);
  }
}

let pixels: Uint8ClampedArray = new Uint8ClampedArray();
let contextAvailable = true;
let getImageDataThrows = false;

/** 24×24 = 576 pixels; `parts` fills them in order, any remainder is fully transparent. */
const buffer = (...parts: Array<[count: number, rgba: [number, number, number, number]]>) => {
  const data = new Uint8ClampedArray(24 * 24 * 4);
  let p = 0;
  for (const [count, rgba] of parts) {
    for (let i = 0; i < count; i += 1, p += 1) data.set(rgba, p * 4);
  }
  return data;
};

const BLACK: [number, number, number, number] = [0, 0, 0, 255];
const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const RED: [number, number, number, number] = [220, 0, 0, 255];

let srcSeq = 0;
/** The module caches by URL for the page's lifetime, so each test uses fresh URLs. */
const freshSrc = () => `https://crests.test/${++srcSeq}.png`;

const imageFor = (src: string) => FakeImage.instances.find((img) => img.src === src);

const load = async (src: string) => {
  await act(async () => {
    imageFor(src)?.onload?.();
  });
};

const realCreateElement = document.createElement.bind(document);

beforeEach(() => {
  FakeImage.instances = [];
  contextAvailable = true;
  getImageDataThrows = false;
  pixels = buffer();
  vi.stubGlobal("Image", FakeImage);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string, options?: ElementCreationOptions) => {
    if (tag !== "canvas") return realCreateElement(tag, options);
    return {
      width: 0,
      height: 0,
      getContext: () =>
        contextAvailable
          ? {
              drawImage: () => {},
              getImageData: () => {
                if (getImageDataThrows) throw new DOMException("tainted", "SecurityError");
                return { data: pixels };
              },
            }
          : null,
    } as unknown as HTMLCanvasElement;
  }) as typeof document.createElement);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useCrestTone", () => {
  it("is unknown with no src and never loads an image", () => {
    const { result } = renderHook(() => useCrestTone(null));
    expect(result.current).toBe("unknown");
    renderHook(() => useCrestTone(undefined));
    renderHook(() => useCrestTone(""));
    expect(FakeImage.instances).toHaveLength(0);
  });

  it("is unknown while the crest loads, with CORS requested so pixels can be read", () => {
    const src = freshSrc();
    const { result } = renderHook(() => useCrestTone(src));
    expect(result.current).toBe("unknown");
    expect(imageFor(src)?.crossOrigin).toBe("anonymous");
  });

  it("calls a mostly near-black crest dark", async () => {
    const src = freshSrc();
    pixels = buffer([300, BLACK], [276, WHITE]);
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("dark");
  });

  it("calls a saturated red crest light even though its luminance is low", async () => {
    const src = freshSrc();
    pixels = buffer([576, RED]);
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("light");
  });

  it("puts the threshold at a 35% near-black share of opaque pixels", async () => {
    // 202/576 = 35.07% → dark; 201/576 = 34.9% → light.
    const darkSrc = freshSrc();
    pixels = buffer([202, BLACK], [374, WHITE]);
    const dark = renderHook(() => useCrestTone(darkSrc));
    await load(darkSrc);
    expect(dark.result.current).toBe("dark");

    const lightSrc = freshSrc();
    pixels = buffer([201, BLACK], [375, WHITE]);
    const light = renderHook(() => useCrestTone(lightSrc));
    await load(lightSrc);
    expect(light.result.current).toBe("light");
  });

  it("ignores transparent pixels, so a small dark crest on a clear background is still dark", async () => {
    const src = freshSrc();
    // 40 black + 20 white opaque pixels, the rest fully transparent → 67% of what is visible.
    pixels = buffer([40, BLACK], [20, WHITE]);
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("dark");
  });

  it("weights semi-transparent pixels by their alpha", async () => {
    const src = freshSrc();
    // 300 black pixels at alpha ~0.2 weigh 60, against 276 opaque white: 18% dark → light.
    pixels = buffer([300, [0, 0, 0, 51]], [276, WHITE]);
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("light");
  });

  it("is unknown for a fully transparent image", async () => {
    const src = freshSrc();
    pixels = buffer();
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("unknown");
  });

  it("is unknown when the image fails to load", async () => {
    const src = freshSrc();
    const { result } = renderHook(() => useCrestTone(src));
    await act(async () => {
      imageFor(src)?.onerror?.();
    });
    expect(result.current).toBe("unknown");
  });

  it("is unknown when the host taints the canvas", async () => {
    const src = freshSrc();
    getImageDataThrows = true;
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("unknown");
  });

  it("is unknown without a 2D context", async () => {
    const src = freshSrc();
    contextAvailable = false;
    const { result } = renderHook(() => useCrestTone(src));
    await load(src);
    expect(result.current).toBe("unknown");
  });

  it("measures a crest once: concurrent users share the load and later users read the cache", async () => {
    const src = freshSrc();
    pixels = buffer([576, BLACK]);
    const a = renderHook(() => useCrestTone(src));
    const b = renderHook(() => useCrestTone(src));
    expect(FakeImage.instances.filter((img) => img.src === src)).toHaveLength(1);
    await load(src);
    expect(a.result.current).toBe("dark");
    expect(b.result.current).toBe("dark");

    const c = renderHook(() => useCrestTone(src));
    expect(c.result.current).toBe("dark"); // initial state straight from the cache
    expect(FakeImage.instances.filter((img) => img.src === src)).toHaveLength(1);
  });

  it("follows a src change and ignores the old crest finishing late", async () => {
    const first = freshSrc();
    const second = freshSrc();
    const { result, rerender } = renderHook(({ src }) => useCrestTone(src), { initialProps: { src: first } });
    rerender({ src: second });
    pixels = buffer([576, WHITE]);
    await load(second);
    expect(result.current).toBe("light");

    pixels = buffer([576, BLACK]);
    await load(first);
    expect(result.current).toBe("light");
  });

  it("does not update after unmount", async () => {
    const src = freshSrc();
    pixels = buffer([576, BLACK]);
    const { result, unmount } = renderHook(() => useCrestTone(src));
    unmount();
    await load(src);
    expect(result.current).toBe("unknown");
    // The measurement still completes and is cached for the next card that shows the crest.
    expect(renderHook(() => useCrestTone(src)).result.current).toBe("dark");
  });
});
