import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TransferMarketCard } from "@/components/feed/TransferMarketCard";
import type { FeedItem } from "@/types/domain";

const confirmed = (over: Partial<FeedItem> = {}): FeedItem => ({
  id: "c_abc123",
  type: "transfer",
  status: "confirmed",
  playerName: "Cristian Romero",
  playerPhoto: "https://media.api-sports.io/football/players/12345.png",
  fromClub: "Tottenham",
  fromClubLogo: "https://media.api-sports.io/football/teams/47.png",
  toClub: "Atlético Madrid",
  toClubLogo: "https://media.api-sports.io/football/teams/530.png",
  fee: "€30M",
  dealType: "permanent",
  timestamp: "2026-08-28T00:00:00.000Z",
  ...over,
});

const rumor = (over: Partial<FeedItem> = {}): FeedItem => ({
  id: "r_def456",
  type: "transfer",
  status: "rumor",
  playerName: "Manu Koné",
  playerPhoto: null,
  fromClub: "Roma",
  fromClubLogo: "https://media.api-sports.io/football/teams/497.png",
  toClub: "Chelsea",
  toClubLogo: "https://media.api-sports.io/football/teams/49.png",
  fee: "£30M",
  dealType: "permanent",
  stage: "talks",
  quote: "Chelsea have opened talks over a move for Manu Koné.",
  thumbnail: "https://example.com/article.jpg",
  sourceName: "The Guardian",
  sourceUrl: "https://example.com/story",
  sourceCount: 3,
  timestamp: "2026-09-02T11:20:00.000Z",
  ...over,
});

describe("TransferMarketCard — the confidence bar is gone", () => {
  /**
   * `credibility` was hardcoded to 100 upstream, so the bar was always full and measured
   * nothing. It is not merely unpopulated — it must not exist on either status.
   */
  it("renders no credibility bar or percentage on a confirmed card", () => {
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.queryByText(/source credibility/i)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("renders no confidence bar on a rumor card either", () => {
    render(<TransferMarketCard item={rumor()} />);
    expect(screen.queryByText(/credibility|confidence/i)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});

describe("TransferMarketCard — fee row", () => {
  it("labels a confirmed fee 'Transfer Fee'", () => {
    render(<TransferMarketCard item={confirmed({ fee: "€30M" })} />);
    expect(screen.getByText("Transfer Fee:")).toBeTruthy();
    expect(screen.getByText("€30M")).toBeTruthy();
  });

  it("labels a rumored fee 'Reported Fee'", () => {
    render(<TransferMarketCard item={rumor({ fee: "£51.4M" })} />);
    expect(screen.getByText("Reported Fee:")).toBeTruthy();
    expect(screen.getByText("£51.4M")).toBeTruthy();
  });

  /**
   * The common state: only ~25% of confirmed cards carry a money amount. The whole row
   * goes, label included — never a dash, never an empty value.
   */
  it("hides the entire row when fee is null", () => {
    render(<TransferMarketCard item={confirmed({ fee: null })} />);
    expect(screen.queryByText(/fee/i)).toBeNull();
    expect(screen.queryByText("—")).toBeNull();
  });

  it("renders a non-money fee verbatim", () => {
    render(<TransferMarketCard item={confirmed({ fee: "Loan return" })} />);
    expect(screen.getByText("Loan return")).toBeTruthy();
  });

  /** Currencies are never converted — a rumor quoting £ stays in £ beside a € card. */
  it("does not convert currency", () => {
    render(<TransferMarketCard item={rumor({ fee: "£30M" })} />);
    expect(screen.getByText("£30M")).toBeTruthy();
    expect(screen.queryByText(/€/)).toBeNull();
  });
});

describe("TransferMarketCard — status chrome", () => {
  it("marks a confirmed card CONFIRMED", () => {
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.getByText("CONFIRMED")).toBeTruthy();
  });

  it("marks a rumor card RUMOR", () => {
    render(<TransferMarketCard item={rumor()} />);
    expect(screen.getByText("RUMOR")).toBeTruthy();
    expect(screen.queryByText("CONFIRMED")).toBeNull();
  });

  /**
   * `interest` carries no chip of its own: its label would be RUMOUR, which the status
   * chip beside it already says.
   */
  it("adds no second chip for the interest stage", () => {
    render(<TransferMarketCard item={rumor({ stage: "interest" })} />);
    expect(screen.getByText("RUMOR")).toBeTruthy();
    expect(screen.queryByText("RUMOUR")).toBeNull();
  });

  it.each([
    ["talks", "IN TALKS"],
    ["advanced", "CLOSING IN"],
    ["agreed", "AGREED"],
    ["medical", "MEDICAL"],
    ["completed", "DONE DEAL"],
  ] as const)("labels the %s stage %s", (stage, label) => {
    render(<TransferMarketCard item={rumor({ stage })} />);
    expect(screen.getByText(label)).toBeTruthy();
  });

  /** A rumor with no stage still renders; it just says nothing more than RUMOR. */
  it("omits the stage chip when stage is null", () => {
    render(<TransferMarketCard item={rumor({ stage: null })} />);
    expect(screen.getByText("RUMOR")).toBeTruthy();
    expect(screen.queryByText(/IN TALKS|DONE DEAL|AGREED/)).toBeNull();
  });

  it("never shows a stage chip on a confirmed card", () => {
    render(<TransferMarketCard item={confirmed({ stage: "completed" })} />);
    expect(screen.queryByText("DONE DEAL")).toBeNull();
  });
});

describe("TransferMarketCard — clubs and crests", () => {
  it("names the destination club", () => {
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.getByText("To:")).toBeTruthy();
    expect(screen.getByText("Atlético Madrid")).toBeTruthy();
  });

  /** ~1% of confirmed rows, and more rumors while the club cache warms up. */
  it("falls back to initials when a crest is null", () => {
    render(<TransferMarketCard item={confirmed({ fromClubLogo: null })} />);
    expect(screen.getByLabelText("Tottenham")).toBeTruthy();
    expect(screen.getByText("TOT")).toBeTruthy();
  });

  /**
   * Crests are not square (Spurs is 82x150) — a fixed square box with `contain` is the
   * only rendering that neither crops nor stretches them.
   */
  it("contains rather than crops a crest", () => {
    render(<TransferMarketCard item={confirmed()} />);
    const crest = screen.getByAltText("Tottenham");
    expect(crest.className).toContain("object-contain");
    expect(crest.className).not.toContain("object-cover");
  });

  /** ~35% of rumors name no origin club, and the card reads one-sided. */
  it("renders one-sided when fromClub is null", () => {
    render(<TransferMarketCard item={rumor({ fromClub: null, fromClubLogo: null })} />);
    expect(screen.getByText("Chelsea")).toBeTruthy();
    expect(screen.queryByText(/undefined|null/)).toBeNull();
    expect(screen.queryByLabelText("Roma")).toBeNull();
  });
});

describe("TransferMarketCard — no player image", () => {
  /**
   * The design dropped the headshot slot. `playerPhoto` is null whenever upstream omitted
   * the player id and always null on rumors, and for obscure players the CDN answers 200
   * with a generic silhouette that cannot be detected server-side — so the card shows no
   * player image at all, even when a URL is served.
   */
  it("renders no headshot on a confirmed card that has one", () => {
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.queryByAltText("Cristian Romero")).toBeNull();
    expect(
      document.querySelector('img[src*="players/12345"]'),
    ).toBeNull();
  });

  it("renders no initials avatar when the headshot is missing", () => {
    render(<TransferMarketCard item={confirmed({ playerPhoto: null })} />);
    expect(screen.getByText("Cristian Romero")).toBeTruthy();
    expect(screen.queryByText("CR")).toBeNull();
  });

  /** The article image is not promoted into the card either. */
  it("does not render the rumor thumbnail", () => {
    const { container } = render(<TransferMarketCard item={rumor()} />);
    expect(container.querySelector('img[src="https://example.com/article.jpg"]')).toBeNull();
  });

  /** Only the crests and the icons remain — five images at most, none of them a person. */
  it("renders only crests and icons", () => {
    const { container } = render(<TransferMarketCard item={confirmed()} />);
    const srcs = [...container.querySelectorAll("img")].map((i) => i.getAttribute("src") ?? "");
    expect(srcs.some((s) => s.includes("players/"))).toBe(false);
    expect(srcs.filter((s) => s.includes("teams/"))).toHaveLength(2);
  });
});

describe("TransferMarketCard — quote and sources", () => {
  it("quotes the article verbatim, as a quotation", () => {
    render(<TransferMarketCard item={rumor()} />);
    expect(
      screen.getByText(/“Chelsea have opened talks over a move for Manu Koné.”/),
    ).toBeTruthy();
  });

  it("omits the quote block when there is no quote", () => {
    render(<TransferMarketCard item={rumor({ quote: null })} />);
    expect(screen.queryByText(/“/)).toBeNull();
  });

  it("attributes a single source", () => {
    render(<TransferMarketCard item={rumor({ sourceCount: 1 })} />);
    expect(screen.getByText("The Guardian")).toBeTruthy();
    expect(screen.queryByText(/\+\d/)).toBeNull();
  });

  it("counts the other outlets when several report the same deal", () => {
    render(<TransferMarketCard item={rumor({ sourceCount: 3 })} />);
    expect(screen.getByText("The Guardian")).toBeTruthy();
    expect(screen.getByText("+2 more")).toBeTruthy();
  });

  /** Confirmed cards have no source attribution — the fields are always null. */
  it("shows no attribution on a confirmed card", () => {
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.queryByText(/more$/)).toBeNull();
  });
});

describe("TransferMarketCard — timestamp", () => {
  it("shows a deal date on a confirmed card", () => {
    vi.setSystemTime(Date.parse("2026-09-02T12:00:00.000Z"));
    render(<TransferMarketCard item={confirmed()} />);
    expect(screen.getByText("Aug 28")).toBeTruthy();
    vi.useRealTimers();
  });

  it("shows relative age on a fresh rumor", () => {
    vi.setSystemTime(Date.parse("2026-09-02T12:00:00.000Z"));
    render(<TransferMarketCard item={rumor()} />);
    expect(screen.getByText("40m ago")).toBeTruthy();
    vi.useRealTimers();
  });
});

describe("TransferMarketCard — detail affordance", () => {
  it("opens the detail sheet with the card id", () => {
    const onOpenDetail = vi.fn();
    render(<TransferMarketCard item={rumor()} onOpenDetail={onOpenDetail} />);
    fireEvent.click(screen.getByRole("button", { name: /details/i }));
    expect(onOpenDetail).toHaveBeenCalledWith("r_def456");
  });

  /** The id is opaque — the card must pass it through untouched, prefix and all. */
  it("passes a confirmed id through unchanged", () => {
    const onOpenDetail = vi.fn();
    render(<TransferMarketCard item={confirmed()} onOpenDetail={onOpenDetail} />);
    fireEvent.click(screen.getByRole("button", { name: /details/i }));
    expect(onOpenDetail).toHaveBeenCalledWith("c_abc123");
  });
});

/**
 * Every rumor-only element absent at once is a normal, non-error state during the first
 * days after launch — the card still has to read as finished.
 */
describe("TransferMarketCard — fully degraded rumor", () => {
  const bare = rumor({
    fromClub: null,
    fromClubLogo: null,
    toClubLogo: null,
    fee: null,
    quote: null,
    thumbnail: null,
    stage: null,
    sourceCount: 1,
  });

  it("still renders the player, the destination and the source", () => {
    render(<TransferMarketCard item={bare} />);
    expect(screen.getByText("Manu Koné")).toBeTruthy();
    expect(screen.getByText("Chelsea")).toBeTruthy();
    expect(screen.getByText("The Guardian")).toBeTruthy();
  });

  it("shows no error text, placeholder or empty label", () => {
    render(<TransferMarketCard item={bare} />);
    expect(screen.queryByText(/undefined|null|N\/A|—/)).toBeNull();
    expect(screen.queryByText(/fee/i)).toBeNull();
  });
});
