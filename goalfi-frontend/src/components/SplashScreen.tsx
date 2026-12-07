import { useEffect, useState, type CSSProperties } from "react";
import gfMark from "@/assets/splash/gf-mark.png";
import wordmark from "@/assets/splash/goalfi-wordmark.svg";
import glowCyan from "@/assets/splash/glow-cyan.svg";
import glowBottom from "@/assets/splash/glow-bottom.svg";
import glowLime from "@/assets/splash/glow-lime.svg";
import rule from "@/assets/splash/rule.svg";

/*
 * The Figma frame is 1320 px wide; every measurement below is a design pixel
 * converted to `cqw` against the splash container, so the artwork scales with
 * the shell (max 430 px) instead of being pinned to one device width.
 */
const FRAME_W = 1320;
const u = (n: number) => `${(n * 100) / FRAME_W}cqw`;
const box = (left: number, top: number, w: number, h: number): CSSProperties => ({
  position: "absolute",
  left: u(left),
  top: u(top),
  width: u(w),
  height: u(h),
});

/* Frame height; the logo is centred on it and the tagline band hangs off its bottom edge. */
const FRAME_H = 2868;

const HOLD_MS = 1600;
const FADE_MS = 350;

/** Glow ellipses are exported unrotated; Figma rotated them 90° inside the box. */
function RotatedGlow({ src, left, top, w, h }: { src: string; left: number; top: number; w: number; h: number }) {
  return (
    <div style={box(left, top, w, h)} aria-hidden>
      <img
        alt=""
        src={src}
        className="absolute max-w-none"
        style={{
          width: u(h),
          height: u(w),
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%) rotate(90deg)",
        }}
      />
    </div>
  );
}

const SplashScreen = () => {
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  useEffect(() => {
    const fade = window.setTimeout(() => setPhase("fade"), HOLD_MS);
    const gone = window.setTimeout(() => setPhase("gone"), HOLD_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(gone);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      role="status"
      aria-label="GoalFi"
      className="fixed inset-0 z-[1000] overflow-hidden"
      style={{
        containerType: "size",
        background: "linear-gradient(157.59deg, #13283f 0%, #070f18 54.7%)",
        opacity: phase === "fade" ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease-out`,
      }}
    >
      <div className="relative mx-auto h-full max-w-[430px]" style={{ containerType: "size" }}>
        <RotatedGlow src={glowCyan} left={-2042} top={-2130} w={4053} h={4130} />
        <RotatedGlow src={glowBottom} left={-748} top={783} w={4049} h={4126} />

        <div style={{ ...box(471.2, 0, 388.853, 381.465), top: `calc(50% + ${u(1196.23 - FRAME_H / 2)})` }}>
          <img
            alt=""
            src={gfMark}
            className="absolute block max-w-none"
            style={{ left: "0.05%", top: "-0.11%", width: "99.9%", height: "72.49%" }}
          />
          <img
            alt="GoalFi"
            src={wordmark}
            className="absolute block max-w-none"
            style={box(11.1, 285.8, 337.879, 95.665)}
          />
        </div>

        <div className="absolute inset-x-0" style={{ bottom: u(FRAME_H - 2727), height: u(182) }}>
          <div
            className="absolute"
            style={{ ...box(-103, 2561 - 2545, 1526, 146), borderRadius: u(14), background: "var(--overlay-cyan-10, rgba(0,207,255,0.1))" }}
          />
          <img alt="" src={rule} className="absolute max-w-none" style={box(340, -3, 646, 3)} />
          <img alt="" src={rule} className="absolute max-w-none" style={box(340, 173, 646, 3)} />
          <p
            className="absolute text-center font-oxanium font-semibold uppercase"
            style={{
              left: 0,
              width: "100%",
              top: u(2597 - 2545),
              fontSize: u(52),
              lineHeight: u(78),
              color: "var(--brand-lime, #d4ff00)",
            }}
          >
            Predict for Glory, Invest for Profit.
          </p>
        </div>

        <div style={box(-175, 514, 1668, 1746)} aria-hidden>
          <img alt="" src={glowLime} className="absolute inset-0 block size-full max-w-none" />
        </div>
      </div>
    </div>
  );
};

export default SplashScreen;
