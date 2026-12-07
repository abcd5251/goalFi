import { useCallback, useEffect, useRef } from "react";
import { toBlob } from "html-to-image";
import { QRCodeSVG } from "qrcode.react";
import { useAppStore } from "@/store/useAppStore";
import ticketStubSingle from "@/assets/share-ticket/ticket-stub-single.svg";
import ticketStubParlay from "@/assets/share-ticket/ticket-stub-parlay.svg";
import goalfiLogo from "@/assets/share-ticket/goalfi-logo.svg";
import gfWatermarkSingle from "@/assets/share-ticket/gf-watermark-single.svg";
import gfWatermarkParlay from "@/assets/share-ticket/gf-watermark-parlay.svg";
import nftCube from "@/assets/share-ticket/nft-cube.svg";
import crownIcon from "@/assets/share-ticket/crown-icon.svg";
import crownSingle from "@/assets/share-ticket/crown-single.svg";
import crownParlay from "@/assets/share-ticket/crown-parlay.svg";
import legCheck from "@/assets/share-ticket/leg-check.svg";
import { formatBaseUnitsTruncated, formatScaledOdds, type ScaledOdds } from "@/lib/odds";

// Pixel-perfect share tickets from Figma:
//  - Single pending: node 1028:1848 "Single · State A (Order Placement)" — 1920×1080 landscape
//  - Single won:     node 1042:1980 "Single · State B (Win Card)"
//  - Parlay pending: node 1028:1846 "Parlay · State A (Order Placement)" — 1080×1920 portrait
//  - Parlay won:     node 1052:2169 "Parlay · State B (Win Card)"
// Both are rendered at full design resolution and scaled down for preview;
// export captures the unscaled node so the shared PNG matches the Figma frame 1:1.

// The link on the ticket (QR, caption, share text) points at wherever the app is served.
const GOALFI_URL = window.location.origin;
const GOALFI_HOST = GOALFI_URL.replace(/^https?:\/\//, "");

// Design tokens (Figma variables)
const GREEN = "#00E676"; // brand/green
const LIME = "#D4FF00"; // brand/lime (winner accents)
const SURFACE = "#0B151F"; // background/surface
const BASE = "#071019"; // background/base
const TEXT_PRIMARY = "#F1F9FF"; // text/primary

const isRemoteAsset = (asset?: string | null) =>
  !!asset && /^(https?:)?\/\//.test(asset);

// Perforation dashes between ticket sections (pattern extracted from the
// Figma stub SVG: 29.2px dash / 19.47px gap, 3px thick, starting half-dash).
const TEAR_DASH = "29.2 19.47";
const TEAR_DASH_OFFSET = -14.6;

const TearLine = ({
  left,
  top,
  length,
  vertical,
}: {
  left: number;
  top: number;
  length: number;
  vertical?: boolean;
}) => (
  <svg
    style={{ position: "absolute", left, top }}
    width={vertical ? 3 : length}
    height={vertical ? length : 3}
    aria-hidden
  >
    <line
      x1="1.5"
      y1="1.5"
      x2={vertical ? 1.5 : length - 1.5}
      y2={vertical ? length - 1.5 : 1.5}
      stroke={BASE}
      strokeWidth="3"
      strokeDasharray={TEAR_DASH}
      strokeDashoffset={TEAR_DASH_OFFSET}
    />
  </svg>
);

// Solid 3px separator line with round caps (Figma "Line 3", #0B151F @ 20%)
const SeparatorLine = ({
  left,
  top,
  width,
}: {
  left: number;
  top: number;
  width: number;
}) => (
  <svg
    style={{ position: "absolute", left, top, overflow: "visible" }}
    width={width}
    height="3"
    aria-hidden
  >
    <line
      x1="1.5"
      y1="1.5"
      x2={width - 1.5}
      y2="1.5"
      stroke={SURFACE}
      strokeOpacity="0.2"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </svg>
);

// ── Data types ───────────────────────────────────────────────
export interface SingleShareData {
  type: "single";
  homeTeam: string;
  awayTeam: string;
  selection: string;
  marketLabel?: string;
  /** Quoted price, scaled x1000 (2780 = 2.78). */
  odds: ScaledOdds;
  /** Stake and payout in USDC base units — the ticket is a receipt, so it truncates. */
  stake: bigint;
  payout: bigint;
  leagueName?: string;
  leagueCountry?: string;
  leagueBadge?: string;
  /** "won" renders the Win Card variant; defaults to the pending ticket. */
  status?: "pending" | "won";
  /** e.g. "2 · 1" — shown on the Win Card when provided. */
  finalScore?: string;
}

export interface ParlayShareData {
  type: "parlay";
  legs: Array<{ matchLabel: string; selection: string; odds: ScaledOdds }>;
  combinedOdds: ScaledOdds;
  stake: bigint;
  payout: bigint;
  /** "won" renders the Win Card variant; defaults to the pending ticket. */
  status?: "pending" | "won";
}

export type ShareBetData = SingleShareData | ParlayShareData;

// ── Single bet ticket (1920×1080, Figma node 1028:1848) ─────
const SINGLE_W = 1920;
const SINGLE_H = 1080;

// Shrink long team names so they stay inside the 514px-wide teams block.
const teamFontSize = (name: string) =>
  name.length <= 16 ? 64 : name.length <= 21 ? 50 : 40;

export const SingleBetShareTicket = ({ data }: { data: SingleShareData }) => {
  const won = data.status === "won";
  const netProfit = data.payout - data.stake;
  // The Win Card pulls league/teams up to make room for the Final Score bar.
  const leagueTop = won ? 341 : 397;
  const teamsTop = won ? 531 : 632;

  return (
  <div
    style={{
      position: "relative",
      width: SINGLE_W,
      height: SINGLE_H,
      overflow: "hidden",
      fontFamily: "'Oxanium', sans-serif",
      background:
        "linear-gradient(96.94deg, #13283F 9.82%, #070F18 91.82%)",
    }}
  >
    {/* Ticket body (Rectangle 7) */}
    <div
      style={{
        position: "absolute",
        left: 344,
        top: 156,
        width: 915,
        height: 768,
        borderRadius: 60,
        background: GREEN,
      }}
    />
    {/* Right panel (Rectangle 8) with dashed tear line on its left edge */}
    <div
      style={{
        position: "absolute",
        left: 1259,
        top: 156,
        width: 582,
        height: 768,
        borderRadius: 60,
        background: GREEN,
      }}
    />
    <TearLine left={1259} top={216} length={648} vertical />
    {/* Left stub (Subtract) — exported landscape, rotated +90° into place */}
    <div
      style={{
        position: "absolute",
        left: 75,
        top: 153,
        width: 272,
        height: 774,
      }}
    >
      <img
        src={ticketStubSingle}
        alt=""
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 774,
          height: 272,
          maxWidth: "none",
          transform: "translate(-50%, -50%) rotate(90deg)",
        }}
      />
    </div>

    {/* GF watermark (luminosity on the pending ticket, overlay on the win card) */}
    <img
      src={gfWatermarkSingle}
      alt=""
      style={{
        position: "absolute",
        left: 411,
        top: 228,
        width: 800,
        height: 630,
        maxWidth: "none",
        mixBlendMode: won ? "overlay" : "luminosity",
      }}
    />
    {/* Crown watermark on the right panel (win card only) */}
    {won && (
      <img
        src={crownSingle}
        alt=""
        style={{
          position: "absolute",
          left: 1320,
          top: 301,
          width: 460,
          height: 460,
          maxWidth: "none",
          mixBlendMode: "overlay",
        }}
      />
    )}

    {/* ── Stub content ── */}
    <img
      src={goalfiLogo}
      alt="GoalFi"
      style={{ position: "absolute", left: 132, top: 215, width: 148.94, height: 146.11 }}
    />
    <p
      style={{
        position: "absolute",
        left: 128,
        top: 583,
        width: 166,
        fontSize: 46.476,
        fontWeight: 600,
        lineHeight: "52px",
        textAlign: "center",
        color: SURFACE,
        margin: 0,
      }}
    >
      Join !
    </p>
    {/* QR card */}
    <div
      style={{
        position: "absolute",
        left: 125,
        top: 652,
        width: 172,
        height: 172,
        borderRadius: 16,
        background: TEXT_PRIMARY,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <QRCodeSVG value={GOALFI_URL} size={133} bgColor="transparent" fgColor={SURFACE} />
    </div>
    <p
      style={{
        position: "absolute",
        left: 126,
        top: 835,
        width: 170,
        fontSize: 34.857,
        fontWeight: 400,
        lineHeight: "78.882px",
        textAlign: "center",
        color: SURFACE,
        margin: 0,
      }}
    >
      {GOALFI_HOST}
    </p>

    {/* ── Body content ── */}
    {/* "Single Bet" pill (Rectangle 10) */}
    <div
      style={{
        position: "absolute",
        left: won ? 376 : 394,
        top: 197,
        width: won ? 851 : 832,
        height: won ? 100 : 104,
        borderRadius: won ? 35 : 30,
        background: "rgba(7,16,25,0.4)",
        display: "flex",
        alignItems: "center",
      }}
    >
      <p
        style={{
          fontSize: 48,
          fontWeight: 500,
          lineHeight: "36px",
          color: TEXT_PRIMARY,
          margin: won ? "0 0 0 52px" : "0 0 0 38px",
        }}
      >
        Single Bet
      </p>
    </div>
    {won && (
      <>
        <p
          style={{
            position: "absolute",
            left: 986.5,
            top: 233,
            transform: "translateX(-50%)",
            fontSize: 48,
            fontWeight: 700,
            lineHeight: "36px",
            color: LIME,
            textAlign: "center",
            margin: 0,
            whiteSpace: "nowrap",
          }}
        >
          WINNER!
        </p>
        <img
          src={crownIcon}
          alt=""
          style={{ position: "absolute", left: 1120, top: 210, width: 78, height: 78 }}
        />
      </>
    )}

    {/* League logo circle */}
    <div
      style={{
        position: "absolute",
        left: 428,
        top: leagueTop,
        width: 158,
        height: 158,
        borderRadius: "50%",
        background: TEXT_PRIMARY,
        filter: "drop-shadow(0px 4px 2px rgba(0,0,0,0.25))",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {isRemoteAsset(data.leagueBadge) ? (
        <img
          src={data.leagueBadge}
          alt=""
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
          style={{ width: 112, height: 119, objectFit: "contain" }}
        />
      ) : (
        <span style={{ fontSize: 80, lineHeight: 1 }}>{data.leagueBadge || "⚽"}</span>
      )}
    </div>
    {/* League name + country */}
    <div
      style={{
        position: "absolute",
        left: 625,
        top: leagueTop,
        width: 560,
        height: 158,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        justifyContent: data.leagueCountry ? "flex-start" : "center",
      }}
    >
      <p
        style={{
          fontSize: 48,
          fontWeight: 600,
          lineHeight: data.leagueCountry ? "79px" : "56px",
          color: SURFACE,
          margin: 0,
          whiteSpace: "nowrap",
        }}
      >
        {data.leagueName ?? ""}
      </p>
      {data.leagueCountry && (
        <p
          style={{
            fontSize: 36,
            fontWeight: 400,
            lineHeight: "36px",
            letterSpacing: 0.72,
            color: BASE,
            margin: 0,
            whiteSpace: "nowrap",
          }}
        >
          {data.leagueCountry}
        </p>
      )}
    </div>

    {/* Teams */}
    <div style={{ position: "absolute", left: 428, top: teamsTop, width: 640 }}>
      <p
        style={{
          fontSize: teamFontSize(data.homeTeam),
          fontWeight: 700,
          lineHeight: "72px",
          color: SURFACE,
          margin: 0,
          whiteSpace: "nowrap",
        }}
      >
        {data.homeTeam}
      </p>
      <p
        style={{
          fontSize: 64,
          fontWeight: 400,
          lineHeight: "72px",
          color: SURFACE,
          margin: 0,
        }}
      >
        vs.
      </p>
      <p
        style={{
          fontSize: teamFontSize(data.awayTeam),
          fontWeight: 700,
          lineHeight: "72px",
          color: SURFACE,
          margin: 0,
          whiteSpace: "nowrap",
        }}
      >
        {data.awayTeam}
      </p>
    </div>

    {/* Final Score bar (win card only) */}
    {won && data.finalScore && (
      <div
        style={{
          position: "absolute",
          left: 376,
          top: 769,
          width: 851,
          height: 123,
          borderRadius: 35,
          background: "rgba(7,16,25,0.6)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 67px 0 52px",
          color: TEXT_PRIMARY,
        }}
      >
        <span style={{ fontSize: 36, fontWeight: 500, lineHeight: "50px" }}>
          Final Score
        </span>
        <span style={{ fontSize: 78, fontWeight: 700, lineHeight: "50px" }}>
          {data.finalScore}
        </span>
      </div>
    )}

    {/* ── Right panel content ── */}
    {/* Market / selection */}
    <div style={{ position: "absolute", left: 1312, top: 193, width: 470 }}>
      {data.marketLabel && (
        <p
          style={{
            fontSize: 64,
            fontWeight: 700,
            lineHeight: "74px",
            color: SURFACE,
            margin: 0,
            whiteSpace: "nowrap",
          }}
        >
          {data.marketLabel}
        </p>
      )}
      <p
        style={{
          fontSize: data.selection.length > 14 ? 48 : 64,
          fontWeight: 700,
          lineHeight: "74px",
          color: SURFACE,
          margin: 0,
        }}
      >
        {data.selection}
      </p>
    </div>

    {/* Odds / Stake rows */}
    <SeparatorLine left={1294} top={385.5} width={512} />
    <div
      style={{
        position: "absolute",
        left: 1294,
        top: 387,
        width: 512,
        height: 96,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 21px 0 16px",
      }}
    >
      <span style={{ fontSize: 36, fontWeight: 500, lineHeight: "50px", color: SURFACE }}>
        Odds
      </span>
      <span style={{ fontSize: 36, fontWeight: 700, lineHeight: "50px", color: SURFACE }}>
        {formatScaledOdds(data.odds)}
      </span>
    </div>
    <SeparatorLine left={1294} top={481.5} width={512} />
    <div
      style={{
        position: "absolute",
        left: 1294,
        top: 483,
        width: 512,
        height: 96,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 21px 0 16px",
      }}
    >
      <span style={{ fontSize: 36, fontWeight: 500, lineHeight: "50px", color: SURFACE }}>
        {won ? "Net Profit" : "Stake"}
      </span>
      <span style={{ fontSize: 36, fontWeight: 700, lineHeight: "50px", color: SURFACE }}>
        ${formatBaseUnitsTruncated(won ? netProfit : data.stake)} USDC
      </span>
    </div>
    <SeparatorLine left={1294} top={577.5} width={512} />

    {/* Payout */}
    <p
      style={{
        position: "absolute",
        left: 1325,
        top: 711,
        fontSize: 36,
        fontWeight: 500,
        lineHeight: "50px",
        color: SURFACE,
        margin: 0,
      }}
    >
      {won ? "Total Payout" : "Potential Payout"}
    </p>
    <div
      style={{
        position: "absolute",
        left: 1291,
        top: 769,
        width: 518,
        height: 123,
        borderRadius: 35,
        background: won ? LIME : "rgba(241,249,255,0.8)",
        display: "flex",
        alignItems: "center",
      }}
    >
      <p
        style={{
          fontSize: 78,
          fontWeight: 700,
          color: SURFACE,
          margin: "0 0 0 34px",
        }}
      >
        ${formatBaseUnitsTruncated(data.payout)}
      </p>
    </div>
  </div>
  );
};

// ── Parlay ticket (1080×1920, Figma node 1028:1846) ─────────
const PARLAY_W = 1080;
const PARLAY_H = 1920;

// Rows sit on a 98px pitch from Figma "Group 48"; 5 rows fit the body.
const MAX_VISIBLE_LEGS = 5;
const LEG_PITCH = 98;
const LEGS_TOP = 695;

export const ParlayShareTicket = ({ data }: { data: ParlayShareData }) => {
  const won = data.status === "won";
  const netProfit = data.payout - data.stake;
  // Win Card legs gain a 54px check icon, shifting rows left (Figma 1052:2197).
  const legsLeft = won ? 197 : 214;
  const overflow = data.legs.length > MAX_VISIBLE_LEGS;
  const visibleLegs = overflow
    ? data.legs.slice(0, MAX_VISIBLE_LEGS - 1)
    : data.legs;
  const rowCount = overflow ? MAX_VISIBLE_LEGS : visibleLegs.length;

  return (
    <div
      style={{
        position: "relative",
        width: PARLAY_W,
        height: PARLAY_H,
        overflow: "hidden",
        fontFamily: "'Oxanium', sans-serif",
        background: "linear-gradient(161.35deg, #13283F 0%, #070F18 54.71%)",
      }}
    >
      {/* Ticket body */}
      <div
        style={{
          position: "absolute",
          left: 156,
          top: 343,
          width: 768,
          height: 915,
          borderRadius: 60,
          background: GREEN,
        }}
      />
      {/* Bottom section with dashed tear line on its top edge */}
      <div
        style={{
          position: "absolute",
          left: 156,
          top: 1259,
          width: 768,
          height: 582,
          borderRadius: 60,
          background: GREEN,
        }}
      />
      <TearLine left={216} top={1259} length={648} />
      {/* Top stub (Subtract, rotated 180°) */}
      <img
        src={ticketStubParlay}
        alt=""
        style={{
          position: "absolute",
          left: 153,
          top: 75,
          width: 774,
          height: 272,
          maxWidth: "none",
          transform: "rotate(180deg)",
        }}
      />

      {/* GF watermark (mix-blend overlay) */}
      <img
        src={gfWatermarkParlay}
        alt=""
        style={{
          position: "absolute",
          left: 181,
          top: 652,
          width: 726,
          height: 572,
          maxWidth: "none",
          mixBlendMode: "overlay",
        }}
      />
      {/* Crown watermark on the bottom section (win card only) */}
      {won && (
        <img
          src={crownParlay}
          alt=""
          style={{
            position: "absolute",
            left: 301,
            top: 1250,
            width: 503,
            height: 503,
            maxWidth: "none",
            mixBlendMode: "overlay",
          }}
        />
      )}

      {/* ── Stub content ── */}
      <img
        src={goalfiLogo}
        alt="GoalFi"
        style={{ position: "absolute", left: 214, top: 138, width: 148.94, height: 146.11 }}
      />
      <p
        style={{
          position: "absolute",
          left: 457,
          top: 171,
          width: 166,
          fontSize: 46.476,
          fontWeight: 600,
          lineHeight: "52px",
          textAlign: "center",
          color: SURFACE,
          margin: 0,
        }}
      >
        Join !
      </p>
      <p
        style={{
          position: "absolute",
          left: 457,
          top: 213,
          width: 166,
          fontSize: 34.857,
          fontWeight: 400,
          lineHeight: "78.882px",
          textAlign: "center",
          color: SURFACE,
          margin: 0,
        }}
      >
        {GOALFI_HOST}
      </p>
      <div
        style={{
          position: "absolute",
          left: 700,
          top: 125,
          width: 172,
          height: 172,
          borderRadius: 16,
          background: TEXT_PRIMARY,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <QRCodeSVG value={GOALFI_URL} size={133} bgColor="transparent" fgColor={SURFACE} />
      </div>

      {/* ── Body content ── */}
      {/* "Parlay Bet" pill */}
      <div
        style={{
          position: "absolute",
          left: 188,
          top: 375,
          width: 704,
          height: 100,
          borderRadius: 35,
          background: "rgba(7,16,25,0.4)",
          display: "flex",
          alignItems: "center",
        }}
      >
        <p
          style={{
            fontSize: 48,
            fontWeight: 500,
            lineHeight: "36px",
            color: TEXT_PRIMARY,
            margin: "0 0 0 42px",
          }}
        >
          Parlay Bet
        </p>
      </div>
      {won && (
        <>
          <p
            style={{
              position: "absolute",
              left: 646.5,
              top: 412,
              transform: "translateX(-50%)",
              fontSize: 48,
              fontWeight: 700,
              lineHeight: "36px",
              color: LIME,
              textAlign: "center",
              margin: 0,
              whiteSpace: "nowrap",
            }}
          >
            WINNER!
          </p>
          <img
            src={crownIcon}
            alt=""
            style={{ position: "absolute", left: 780, top: 389, width: 78, height: 78 }}
          />
        </>
      )}

      {/* Leg count */}
      <p
        style={{
          position: "absolute",
          left: 214,
          top: 543,
          fontSize: 64,
          fontWeight: 700,
          lineHeight: "74px",
          color: SURFACE,
          margin: 0,
          whiteSpace: "nowrap",
        }}
      >
        {data.legs.length} leg parlay
      </p>

      {/* NFT · Tradeable badge */}
      <div
        style={{
          position: "absolute",
          left: 722,
          top: 553,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 4.385,
          padding: "6.577px 17.538px",
          borderRadius: 17.538,
          background: "rgba(11,21,31,0.7)",
        }}
      >
        <img src={nftCube} alt="" style={{ width: 35.077, height: 35.077 }} />
        <span
          style={{
            fontSize: 30.692,
            fontWeight: 600,
            lineHeight: "43.846px",
            color: "#FFFFFF",
            textAlign: "center",
            width: 67.962,
          }}
        >
          NFT
        </span>
      </div>
      <p
        style={{
          position: "absolute",
          left: 737,
          top: 615,
          width: 110,
          fontSize: 24,
          fontWeight: 400,
          lineHeight: "30px",
          color: SURFACE,
          margin: 0,
        }}
      >
        Tradeable
      </p>

      {/* Legs */}
      {Array.from({ length: rowCount + 1 }, (_, i) => (
        <SeparatorLine
          key={`line-${i}`}
          left={197}
          top={LEGS_TOP + 1 + i * LEG_PITCH}
          width={686}
        />
      ))}
      {visibleLegs.map((leg, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: legsLeft,
            top: LEGS_TOP + i * LEG_PITCH,
            width: 869 - legsLeft,
            height: LEG_PITCH,
            display: "flex",
            alignItems: "center",
            gap: 33,
            color: SURFACE,
          }}
        >
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 32,
              fontWeight: won ? 700 : 400,
              lineHeight: "37.2px",
              whiteSpace: "nowrap",
            }}
          >
            {won && (
              <img src={legCheck} alt="" style={{ width: 54, height: 54 }} />
            )}
            LEG {i + 1}
          </span>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              flex: 1,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 24,
                fontWeight: 400,
                lineHeight: "24.8px",
                letterSpacing: 0.48,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {leg.matchLabel}
            </span>
            <span
              style={{
                fontSize: 32,
                fontWeight: 600,
                lineHeight: "33.1px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {leg.selection}
            </span>
          </div>
          <span
            style={{
              fontSize: 36,
              fontWeight: 600,
              lineHeight: "45.5px",
              textAlign: "right",
            }}
          >
            {formatScaledOdds(leg.odds)}
          </span>
        </div>
      ))}
      {overflow && (
        <div
          style={{
            position: "absolute",
            left: legsLeft,
            top: LEGS_TOP + (MAX_VISIBLE_LEGS - 1) * LEG_PITCH,
            width: 869 - legsLeft,
            height: LEG_PITCH,
            display: "flex",
            alignItems: "center",
            color: SURFACE,
          }}
        >
          <span style={{ fontSize: 32, fontWeight: 600 }}>
            +{data.legs.length - (MAX_VISIBLE_LEGS - 1)} more legs
          </span>
        </div>
      )}

      {/* ── Bottom section ── */}
      <div style={{ position: "absolute", left: 222, top: 1311, color: SURFACE }}>
        <p style={{ fontSize: 48, fontWeight: 400, lineHeight: "74px", margin: 0 }}>
          Combined odds
        </p>
        <p style={{ fontSize: 64, fontWeight: 700, lineHeight: "74px", margin: 0 }}>
          {formatScaledOdds(data.combinedOdds)}x
        </p>
      </div>

      <SeparatorLine left={201} top={1485.5} width={682} />
      <div
        style={{
          position: "absolute",
          left: 201,
          top: 1487,
          width: 682,
          height: 96,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 28px 0 21px",
          color: SURFACE,
        }}
      >
        <span style={{ fontSize: 36, fontWeight: 500, lineHeight: "50px" }}>
          {won ? "Net profit" : "Stake"}
        </span>
        <span style={{ fontSize: 36, fontWeight: 700, lineHeight: "50px" }}>
          ${formatBaseUnitsTruncated(won ? netProfit : data.stake)} USDC
        </span>
      </div>
      <SeparatorLine left={201} top={1581.5} width={682} />

      <p
        style={{
          position: "absolute",
          left: won ? 246 : 222,
          top: 1618,
          fontSize: 36,
          fontWeight: 500,
          lineHeight: "50px",
          color: SURFACE,
          margin: 0,
        }}
      >
        {won ? "Total Payout" : "Potential Payout"}
      </p>
      <div
        style={{
          position: "absolute",
          left: 188,
          top: 1686,
          width: 704,
          height: 123,
          borderRadius: 35,
          background: won ? LIME : "rgba(241,249,255,0.8)",
          display: "flex",
          alignItems: "center",
        }}
      >
        <p
          style={{
            fontSize: 78,
            fontWeight: 700,
            color: SURFACE,
            margin: "0 0 0 52px",
          }}
        >
          ${formatBaseUnitsTruncated(data.payout)}
        </p>
      </div>
    </div>
  );
};

// ── Share trigger ─────────────────────────────────────────────
// Renders the ticket off-screen just long enough to rasterize it, then
// hands the image straight to the native share sheet — no preview UI.
const ShareBetTrigger = ({
  data,
  onDone,
}: {
  data: ShareBetData;
  onDone: () => void;
}) => {
  const { showToast } = useAppStore();
  const ticketRef = useRef<HTMLDivElement>(null);

  const designW = data.type === "single" ? SINGLE_W : PARLAY_W;
  const designH = data.type === "single" ? SINGLE_H : PARLAY_H;

  const startedRef = useRef(false);

  const handleShare = useCallback(async () => {
    const node = ticketRef.current;
    if (!node) return;
    try {
      const blob = await toBlob(node, {
        width: designW,
        height: designH,
        pixelRatio: 1,
        style: { transform: "none" },
        // Keep export resilient if a remote league badge blocks CORS.
        imagePlaceholder:
          "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      });
      if (blob && typeof navigator !== "undefined" && navigator.canShare) {
        const file = new File([blob], "goalfi-bet.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "My GoalFi Bet",
            text: `Check out my bet on GoalFi — ${GOALFI_URL}`,
          });
          return;
        }
      }
      // Fallback: copy the app link
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(GOALFI_URL);
        showToast("Share link copied to clipboard", { variant: "info" });
      }
    } catch (err) {
      if ((err as DOMException)?.name !== "AbortError") {
        showToast("Could not share the ticket", { variant: "warning" });
      }
    } finally {
      onDone();
    }
  }, [designW, designH, showToast, onDone]);

  // The native share sheet must open exactly once per mount. `handleShare` closes
  // over `onDone`/`showToast`, whose identities may change, so the latch — not a
  // trimmed dependency list — is what guarantees a single invocation.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void handleShare();
  }, [handleShare]);

  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        top: 0,
        left: "-99999px",
        width: designW,
        height: designH,
        pointerEvents: "none",
      }}
    >
      <div ref={ticketRef} style={{ width: designW, height: designH }}>
        {data.type === "single" ? (
          <SingleBetShareTicket data={data} />
        ) : (
          <ParlayShareTicket data={data} />
        )}
      </div>
    </div>
  );
};

export default ShareBetTrigger;
