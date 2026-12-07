import { z } from "zod";

const numberLike = z.union([z.string(), z.number()]).refine(
  (value) => String(value).trim() !== "" && Number.isFinite(Number(value)),
  "Expected a finite number or numeric string",
);

const betStatus = z.enum(["pending", "active", "settling", "won", "lost", "refunded"]);

const profileBet = z.object({
  ticketId: z.union([z.string(), z.number()]),
  match: z.string(),
  odds: z.number().finite(),
  stake: z.number().finite(),
  potentialPayout: z.number().finite(),
  status: betStatus,
});

const profileSingleBet = profileBet.extend({ selection: z.string() });
const profileParlayBet = profileBet.extend({
  legs: z.number().int().nonnegative(),
  legsWon: z.number().int().nonnegative().optional(),
  matchIds: z.array(z.union([z.string(), z.number()])),
});

const rawRiskBet = z.object({
  ticketId: z.union([z.string(), z.number(), z.bigint()]).optional(),
  id: z.union([z.string(), z.number(), z.bigint()]).optional(),
  matchIds: z.array(z.union([z.string(), z.number(), z.bigint()])).optional(),
  amount: z.union([z.string(), z.number(), z.bigint()]).optional(),
  stake: z.union([z.string(), z.number(), z.bigint()]).optional(),
  odds: z.union([z.string(), z.number(), z.bigint()]).optional(),
  decimalOdds: z.union([z.string(), z.number(), z.bigint()]).optional(),
  potentialPayout: z.union([z.string(), z.number(), z.bigint()]).optional(),
  status: z.string().optional(),
  isParlay: z.boolean().optional(),
  legs: z.union([z.number(), z.array(z.unknown())]).optional(),
  legsWon: z.number().int().nonnegative().optional(),
  match: z.string().optional(),
  selection: z.string().optional(),
}).passthrough().superRefine((bet, context) => {
  if (bet.ticketId == null && bet.id == null) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Expected ticketId or id", path: ["ticketId"] });
  }
  if (bet.stake == null && bet.amount == null) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Expected stake or amount", path: ["stake"] });
  }
  if (bet.odds == null && bet.decimalOdds == null) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Expected odds or decimalOdds", path: ["odds"] });
  }
});

export const profileSchemas = {
  overview: z.object({
    profile: z.object({
      displayName: z.string(),
      walletAddress: z.string(),
      badge: z.string().nullable().transform((v) => v ?? ""),
      rankLabel: z.string().nullable().transform((v) => v ?? ""),
      progressToNextTierPct: z.number().finite().nullable().transform((v) => v ?? 0),
    }),
    wallet: z.object({ usdcAvailable: z.number().finite(), roiPct: z.number().finite().nullable().transform((v) => v ?? 0) }),
    social: z.object({ followers: z.number().finite(), following: z.number().finite() }),
  }),
  quests: z.object({
    quests: z.array(z.object({
      id: z.string(),
      title: z.string(),
      progress: z.string(),
      fill: z.string(),
      xp: z.string().optional(),
    })),
  }),
  buzzTopics: z.object({
    topics: z.array(z.object({
      id: z.string(),
      kolName: z.string(),
      kolAvatar: z.string(),
      kolRole: z.string().optional(),
      volLabel: z.string().optional(),
      question: z.string(),
      yesPrice: z.number().finite(),
      noPrice: z.number().finite(),
      comments: z.array(z.object({ user: z.string(), text: z.string() })),
      commentCount: z.number().finite(),
      participants: z.number().finite(),
      endsIn: z.string(),
      pool: z.number().finite(),
    })),
  }),
  bets: z.object({
    active: z.object({ singles: z.array(profileSingleBet), parlays: z.array(profileParlayBet) }),
    finished: z.object({ singles: z.array(profileSingleBet), parlays: z.array(profileParlayBet) }),
  }),
  follows: z.object({
    teams: z.array(z.string()).default([]),
    kols: z.array(z.string()),
    topics: z.array(z.string()).default([]),
  }),
  favorites: z.object({
    walletAddress: z.string(),
    leagues: z.array(z.object({ id: z.number(), name: z.string() })),
    teams: z.array(z.object({ id: z.number(), name: z.string() })),
    matches: z.array(z.object({ id: z.number(), name: z.string() })),
    updatedAt: z.string(),
  }),
  riskWallet: z.object({
    success: z.boolean().optional(),
    wallet: z.string(),
    availableCash: numberLike.transform(String).default("0"),
    availableBalance: numberLike.transform(String).default("0"),
    frozenTotal: numberLike.transform(String).default("0"),
    withdrawals: z.array(z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      amount: numberLike.transform(String),
      releaseAt: z.string(),
      secondsRemaining: z.number().nonnegative().default(0),
      status: z.enum(["PENDING", "RELEASING"]).default("PENDING"),
      cancellable: z.boolean().default(false),
    })).default([]),
    recentWithdrawals: z.array(z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      amount: numberLike.transform(String),
      status: z.enum(["COMPLETED", "FAILED", "CANCELLED"]),
      completedAt: z.string().nullable().default(null),
      txHash: z.string().nullable().default(null),
    })).default([]),
    withdrawal: z.object({
      status: z.enum(["NONE", "LOCKED", "CLAIMABLE"]),
      amount: numberLike.transform(String),
      releaseAt: z.string().nullable(),
      secondsRemaining: z.number().nonnegative().default(0),
      claimable: z.boolean().default(false),
      queueId: z.string().nullable().default(null),
      pendingCount: z.number().int().nonnegative().default(0),
    }).default({ status: "NONE", amount: "0.00", releaseAt: null, secondsRemaining: 0, claimable: false, queueId: null, pendingCount: 0 }),
    portfolio: z.object({
      totalValue: numberLike.transform(String),
      totalWon: numberLike.transform(String),
      pnl: numberLike.transform(String),
    }),
    /**
     * B6's additive Total Assets block. Optional, and every field inside it is passed through
     * as an unvalidated record rather than typed here: the values are signed decimal strings
     * ("-0.00" included) and `change24h` is nullable, with `percentage` independently nullable.
     * `src/lib/totalAssetsChange.ts` owns that parsing, so the schema's only job is to stop zod
     * stripping the block — which it would, since unknown keys are dropped.
     */
    totalAssets: z.record(z.unknown()).optional(),
    activeBets: z.object({ totalValue: numberLike.transform(String), count: z.number().int().nonnegative() }),
    vault: z.object({
      currentValue: numberLike.transform(String),
      totalShares: numberLike.transform(String),
      // `estApy`, `estApyBoosted` and `rewardApr` are GONE, not optional: APR spec §1 retired
      // the generic figure, and the engine removed all three from this payload (api-issues #2)
      // because it reported "0.00" while `/vault/platform-apr` reported 2.5589 for the same
      // window. Nothing read them, and leaving `estApy` required would have failed the WHOLE
      // profile payload — every tile on the page — the moment the field stopped arriving.
      // Unknown keys are stripped, so an older engine that still sends them still parses.
      sharePrice: numberLike.transform(String),
      unpaidDividends: numberLike.transform(String).optional(),
      totalDividendsPaid: numberLike.transform(String).optional(),
    }),
    vaultHealth: z.object({
      globalTvl: numberLike.transform(String),
      safetyMeter: z.union([numberLike, z.string().regex(/^\s*-?\d+(?:\.\d+)?%\s*$/)]).transform(String),
      activeNav: numberLike.transform(String),
      // Yield Buffer removed: the engine stops sending this, and a required field would fail
      // the whole profile payload the moment it does. Optional, unread, kept for old backends.
      smoothingBuffer: numberLike.transform(String).optional(),
      // Added in risk-engine V6.3. Optional so a backend that predates the
      // upgrade still parses instead of failing the whole profile payload.
      protectionLevel: z.string().optional(),
      reserveRatioBps: z.number().optional(),
      tValueBps: z.number().optional(),
    }),
  }),
  transactions: z.object({
    success: z.boolean().default(true),
    wallet: z.string(),
    items: z.array(z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      // Kept as plain strings rather than z.enum: a new row type shipped by the
      // backend must not fail the whole timeline — the UI falls back to a generic row.
      type: z.string(),
      group: z.string(),
      direction: z.enum(["credit", "debit"]),
      amount: numberLike.transform(String),
      currency: z.string().default("USDC"),
      status: z.string(),
      timestamp: z.string(),
      txHash: z.string().nullable().default(null),
      meta: z.record(z.unknown()).optional(),
    })).default([]),
    nextCursor: z.string().nullable().default(null),
  }),
  riskBets: z.object({
    active: z.object({ singles: z.array(rawRiskBet), parlays: z.array(rawRiskBet) }),
    finished: z.object({ singles: z.array(rawRiskBet), parlays: z.array(rawRiskBet) }),
  }),
};

export class ApiContractError extends Error {
  readonly endpoint: string;
  readonly issues: string[];

  constructor(endpoint: string, issues: string[]) {
    const summary = issues.slice(0, 5).join("; ");
    const remaining = issues.length > 5 ? `; +${issues.length - 5} more issue(s)` : "";
    super(`Invalid response from ${endpoint}: ${summary}${remaining}`);
    this.name = "ApiContractError";
    this.endpoint = endpoint;
    this.issues = issues;
  }
}

export function parseProfileResponse<T>(schema: z.ZodType<T>, value: unknown, endpoint: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  throw new ApiContractError(
    endpoint,
    result.error.issues.map((issue) => `${issue.path.join(".") || "response"}: ${issue.message}`),
  );
}
