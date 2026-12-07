//! Pure risk / pricing math for the GoalFi vault.
//!
//! Everything here is a port of the off-chain GoalFi risk engine (`risk-engine/src/betting/risk-matrix`,
//! `src/lp/crisis-rescue`, `src/platform/params`) into integer-only Rust so it can run inside a
//! Solana instruction. On EVM these checks lived off-chain behind an EIP-712 signer plus a
//! hold / compare-and-swap / reconciliation lifecycle; on Solana the matrix update and the red-line
//! check happen atomically in `place_bet`, so none of that lifecycle is needed.
//!
//! Units: USDC amounts are 6-decimal base units, odds are decimal odds x1000 (2.78 -> 2780),
//! lines are goals x1000 (-1.5 -> -1500), rates are basis points.

pub const ODDS_SCALE: u64 = 1_000;
pub const BPS: u64 = 10_000;
pub const USDC_UNIT: u64 = 1_000_000;

/// 36 exact scores 0:0..5:5 plus three tail buckets.
pub const STATES: usize = 39;
pub const STATE_AOH: usize = 36; // any other home win (a goal count > 5)
pub const STATE_AOA: usize = 37; // any other away win
pub const STATE_AOD: usize = 38; // any other draw
/// Tail buckets are resolved by enumerating every score up to this many goals per side.
pub const TAIL_ENUM_MAX: u32 = 24;
/// Lines beyond this are refused: the tail enumeration could not price them (fail closed).
pub const MAX_ABS_LINE: i32 = 20_500;

pub const MARKET_1X2: u8 = 0;
pub const MARKET_OVER_UNDER: u8 = 1;
pub const MARKET_HANDICAP: u8 = 2;

/// The 39-state index of a final score.
pub fn state_index(home: u32, away: u32) -> usize {
    if home <= 5 && away <= 5 {
        (home * 6 + away) as usize
    } else if home > away {
        STATE_AOH
    } else if away > home {
        STATE_AOA
    } else {
        STATE_AOD
    }
}

/// Whether a selection wins at a final (regular-time) score.
///
/// Encoding matches the frontend / EVM vault:
/// - 1X2: 0 home, 1 draw, 2 away
/// - Over/Under: 0 over, 1 under, `line` is the total
/// - Handicap: 0 home, 1 away; `line` is quoted from the side picked (an away pick carries the
///   negated home line), so home covers when `home + homeLine > away`.
///
/// Only half-point lines are offered, so there is never a push.
pub fn bet_wins(market_type: u8, selection: u8, line: i32, home: u32, away: u32) -> bool {
    let h = home as i64 * 1_000;
    let a = away as i64 * 1_000;
    match market_type {
        MARKET_1X2 => match selection {
            0 => home > away,
            1 => home == away,
            _ => away > home,
        },
        MARKET_OVER_UNDER => {
            let total = h + a;
            if selection == 0 {
                total > line as i64
            } else {
                total < line as i64
            }
        }
        MARKET_HANDICAP => {
            let home_line = if selection == 0 { line as i64 } else { -(line as i64) };
            let home_covers = h + home_line > a;
            if selection == 0 {
                home_covers
            } else {
                !home_covers
            }
        }
        _ => false,
    }
}

/// A line is valid when it is a half-point line inside the enumerable range.
pub fn is_valid_line(market_type: u8, line: i32) -> bool {
    match market_type {
        MARKET_1X2 => line == 0,
        MARKET_OVER_UNDER => line > 0 && line <= MAX_ABS_LINE && line % 1_000 == 500,
        MARKET_HANDICAP => line.abs() <= MAX_ABS_LINE && line.rem_euclid(1_000) == 500,
        _ => false,
    }
}

/// 39-bit mask of the states in which a selection wins.
///
/// Exact scores are evaluated directly. A tail bucket is marked as a win if the selection wins at
/// ANY score in that bucket (house-worst rounding, identical to the risk engine's `buildWinMask`),
/// so the matrix can over-state but never under-state the house's loss.
pub fn win_mask(market_type: u8, selection: u8, line: i32) -> u64 {
    let mut mask: u64 = 0;
    for s in 0..36u32 {
        if bet_wins(market_type, selection, line, s / 6, s % 6) {
            mask |= 1 << s;
        }
    }
    for h in 0..=TAIL_ENUM_MAX {
        for a in 0..=TAIL_ENUM_MAX {
            if h <= 5 && a <= 5 {
                continue;
            }
            let s = state_index(h, a);
            if mask & (1 << s) == 0 && bet_wins(market_type, selection, line, h, a) {
                mask |= 1 << s;
            }
        }
    }
    mask
}

/// Book a position into a match's exposure matrix (house P&L per state).
/// The house gains `stake_in` where the position loses and pays `liability` where it wins.
pub fn apply_to_matrix(matrix: &mut [i64; STATES], mask: u64, stake_in: u64, liability: u64) {
    for (s, cell) in matrix.iter_mut().enumerate() {
        if mask & (1 << s) != 0 {
            *cell -= liability as i64;
        } else {
            *cell += stake_in as i64;
        }
    }
}

/// Worst-case house loss across all 39 states: `max(0, -min(matrix))`.
pub fn max_loss(matrix: &[i64; STATES]) -> u64 {
    let worst = matrix.iter().copied().min().unwrap_or(0);
    if worst < 0 {
        worst.unsigned_abs()
    } else {
        0
    }
}

/// alpha(TVL): share of active TVL one match may put at risk.
/// 20% below 2M USDC, linear decay to 10% at 10M, 5% above 10M.
pub fn alpha_bps(tvl: u64) -> u64 {
    let two_m = 2_000_000 * USDC_UNIT;
    let ten_m = 10_000_000 * USDC_UNIT;
    if tvl < two_m {
        2_000
    } else if tvl <= ten_m {
        2_000 - (1_000 * (tvl - two_m) as u128 / (ten_m - two_m) as u128) as u64
    } else {
        500
    }
}

/// lambda(t): the red line tightens towards kickoff (anchors in seconds before kickoff -> bps).
const LAMBDA_ANCHORS: [(i64, u64); 7] = [
    (86_400, 10_000),
    (43_200, 9_500),
    (14_400, 9_000),
    (7_200, 8_500),
    (3_600, 7_500),
    (1_800, 7_200),
    (0, 7_000),
];

pub fn lambda_bps(secs_to_kickoff: i64) -> u64 {
    if secs_to_kickoff >= LAMBDA_ANCHORS[0].0 {
        return LAMBDA_ANCHORS[0].1;
    }
    if secs_to_kickoff <= 0 {
        return LAMBDA_ANCHORS[LAMBDA_ANCHORS.len() - 1].1;
    }
    for w in LAMBDA_ANCHORS.windows(2) {
        let (t_hi, v_hi) = w[0];
        let (t_lo, v_lo) = w[1];
        if secs_to_kickoff <= t_hi && secs_to_kickoff >= t_lo {
            // linear interpolation between the two anchors
            let span = (t_hi - t_lo) as u128;
            let pos = (secs_to_kickoff - t_lo) as u128;
            return v_lo + ((v_hi - v_lo) as u128 * pos / span) as u64;
        }
    }
    LAMBDA_ANCHORS[LAMBDA_ANCHORS.len() - 1].1
}

/// Max_Limit = TVL x alpha(TVL) x lambda(t)
pub fn red_line(tvl: u64, secs_to_kickoff: i64) -> u64 {
    (tvl as u128 * alpha_bps(tvl) as u128 * lambda_bps(secs_to_kickoff) as u128 / (BPS as u128 * BPS as u128)) as u64
}

/// Instant-exit fee on LP withdrawals, driven by utilisation (locked / equity):
/// 1% at 0%, linear to 4% at 50%, linear to 15% at 100%.
pub fn exit_fee_bps(locked: u64, equity: u64) -> u64 {
    if equity == 0 {
        return 1_500;
    }
    let util = ((locked as u128 * BPS as u128) / equity as u128).min(BPS as u128) as u64;
    if util <= 5_000 {
        100 + 300 * util / 5_000
    } else {
        400 + 1_100 * (util - 5_000) / 5_000
    }
}

/// Reserve "water level" -> share of TVL the reserve may spend covering one loss.
/// Healthier reserves buy stronger protection: >20% -> 3%, 10-20% -> 1.5%, 5-10% -> 0.5%, <5% -> 0.
pub fn reserve_cap_bps(reserve: u64, tvl: u64) -> u64 {
    if tvl == 0 {
        return 0;
    }
    let health = reserve as u128 * BPS as u128 / tvl as u128;
    if health > 2_000 {
        300
    } else if health >= 1_000 {
        150
    } else if health >= 500 {
        50
    } else {
        0
    }
}

pub const LP_FIRST_LOSS_BPS: u64 = 300;

pub struct Waterfall {
    pub lp_first: u64,
    pub reserve_cover: u64,
    pub shortfall: u64,
}

/// Three-tier loss waterfall (risk-engine `computeLossWaterfall`):
/// LPs absorb the first 3% of their equity, the reserve covers the next slice up to its tier cap,
/// anything left falls back on LPs.
pub fn loss_waterfall(loss: u64, lp_equity: u64, reserve: u64, tvl: u64) -> Waterfall {
    let lp_first = loss.min(lp_equity * LP_FIRST_LOSS_BPS / BPS);
    let rest = loss - lp_first;
    let cap = (tvl as u128 * reserve_cap_bps(reserve, tvl) as u128 / BPS as u128) as u64;
    let reserve_cover = rest.min(cap).min(reserve);
    Waterfall { lp_first, reserve_cover, shortfall: rest - reserve_cover }
}

/// Floor `a * b / c` in u128 (rounds towards the vault wherever it is used for payouts to users).
pub fn mul_div(a: u64, b: u64, c: u64) -> u64 {
    (a as u128 * b as u128 / c as u128) as u64
}

/// gUSDC shares minted for a deposit (NAV priced, rounded down = in the vault's favour).
/// The first deposit mints 1:1.
pub fn shares_for_deposit(amount: u64, supply: u64, equity: u64) -> u64 {
    if supply == 0 {
        amount
    } else {
        mul_div(amount, supply, equity)
    }
}

/// Smallest non-zero share supply that may remain after a withdrawal (1 share = 1 USDC).
/// Without it, the first LP could burn down to 1 base unit of supply, donate USDC to the vault
/// and make the next depositor's shares round to almost nothing (classic ERC-4626 inflation attack).
pub const MIN_SHARE_SUPPLY: u64 = USDC_UNIT;

pub fn withdraw_leaves_valid_supply(supply: u64, burn: u64) -> bool {
    let left = supply.saturating_sub(burn);
    left == 0 || left >= MIN_SHARE_SUPPLY
}

/// Parlay combined odds: floor(prod(odds_i) / 1000^(n-1)), all x1000.
pub fn combined_odds(odds: &[u64]) -> u64 {
    let mut acc: u128 = ODDS_SCALE as u128;
    for &o in odds {
        acc = acc * o as u128 / ODDS_SCALE as u128;
    }
    acc as u64
}

pub fn payout_for(stake: u64, odds: u64) -> u64 {
    (stake as u128 * odds as u128 / ODDS_SCALE as u128) as u64
}

/// Parlay risk slicing (risk-engine `parlay-slicing.ts`): the ticket's liability L = W - stake is
/// spread across legs by `w_i = (o_i - 1) / sum(o_j - 1)`, its principal by
/// `v_i = (1 - 1/o_i) / sum(1 - 1/o_j)`. Each slice is booked into its own match's matrix.
/// Returns (stake_slice, liability_slice) per leg, in the same order as `odds`.
pub fn parlay_slices(stake: u64, payout: u64, odds: &[u64], out: &mut [(u64, u64)]) {
    let liability = payout.saturating_sub(stake) as u128;
    let w_sum: u128 = odds.iter().map(|&o| (o - ODDS_SCALE) as u128).sum();
    // (1 - 1/o) scaled by 1e9 to stay in integers
    let v: [u128; 8] = {
        let mut v = [0u128; 8];
        for (i, &o) in odds.iter().enumerate() {
            v[i] = 1_000_000_000u128 - 1_000_000_000u128 * ODDS_SCALE as u128 / o as u128;
        }
        v
    };
    let v_sum: u128 = v.iter().take(odds.len()).sum();
    for (i, &o) in odds.iter().enumerate() {
        let w = if w_sum == 0 { 0 } else { liability * (o - ODDS_SCALE) as u128 / w_sum };
        let p = if v_sum == 0 { 0 } else { stake as u128 * v[i] / v_sum };
        out[i] = (p as u64, w as u64);
    }
}

/// Total liability a parlay books across its legs: the sum of `parlay_slices` liability parts,
/// with the same flooring. This is exactly what settlement carries and later releases.
pub fn parlay_liability_total(stake: u64, payout: u64, odds: &[u64]) -> u64 {
    let mut out = [(0u64, 0u64); 8];
    parlay_slices(stake, payout, odds, &mut out[..odds.len()]);
    out[..odds.len()].iter().map(|s| s.1).sum()
}

/// Betting closes this many seconds before kickoff.
pub const CLOSE_BEFORE_KICKOFF: i64 = 60;

/// `update_odds` kickoff rule: before betting closes the oracle may reschedule freely; after that
/// kickoff can only move earlier (never reopening a closed market).
pub fn kickoff_change_allowed(now: i64, current: i64, new_kickoff: i64) -> bool {
    now < current - CLOSE_BEFORE_KICKOFF || new_kickoff <= current
}

// ───────────── netting rebate: risk-aware pricing ─────────────

/// Largest rebate on the profit part of a payout: +1.50%.
pub const MAX_REBATE_BPS: u64 = 150;
/// Rebate slope: bps of rebate per 1.0x of the red line freed. 300 means a bet that frees half of
/// the red line already earns the full MAX_REBATE_BPS; freeing 10% of it earns 30 bps (+0.30%).
pub const REBATE_SLOPE_BPS: u64 = 300;

/// Extra liability a winning-state cell can absorb before the match's worst case would rise above
/// `old_loss`. `matrix` must already contain the bet at its base (quoted) payout. The rebate is
/// capped by this headroom, which is what makes it provably non-increasing for max_loss: losing
/// cells never change, and every winning cell stays >= -old_loss.
pub fn rebate_headroom(matrix: &[i64; STATES], mask: u64, old_loss: u64) -> u64 {
    let mut room = i64::MAX;
    for (s, cell) in matrix.iter().enumerate() {
        if mask & (1 << s) != 0 {
            room = room.min(cell.saturating_add(old_loss.min(i64::MAX as u64) as i64));
        }
    }
    room.max(0) as u64
}

/// The rebate (effective bps, extra payout in base units) for a bet whose base-payout booking moved
/// the match's worst case from `old_loss` to `new_loss`. Zero unless the bet strictly reduces it.
/// bps = min(MAX_REBATE_BPS, reduction x SLOPE / red_line); extra = floor(profit x bps / 10000)
/// (rounds towards the vault), then clamped to `headroom`; the returned bps is the effective rate.
pub fn netting_rebate(profit: u64, old_loss: u64, new_loss: u64, limit: u64, headroom: u64) -> (u64, u64) {
    if new_loss >= old_loss || limit == 0 || profit == 0 {
        return (0, 0);
    }
    let reduction = (old_loss - new_loss) as u128;
    let nominal = (reduction * REBATE_SLOPE_BPS as u128 / limit as u128).min(MAX_REBATE_BPS as u128) as u64;
    let extra = mul_div(profit, nominal, BPS).min(headroom);
    let effective = mul_div(extra, BPS, profit);
    (effective, extra)
}

/// Book a single bet with the netting rebate. Mutates `matrix`; returns
/// (old_loss, new_loss, rebate_bps, extra). The final matrix carries payout + extra.
pub fn book_single(matrix: &mut [i64; STATES], mask: u64, stake: u64, base_payout: u64, limit: u64) -> (u64, u64, u64, u64) {
    let old_loss = max_loss(matrix);
    let profit = base_payout - stake;
    apply_to_matrix(matrix, mask, stake, profit);
    let base_loss = max_loss(matrix);
    let headroom = rebate_headroom(matrix, mask, old_loss);
    let (bps, extra) = netting_rebate(profit, old_loss, base_loss, limit, headroom);
    if extra > 0 {
        for (s, cell) in matrix.iter_mut().enumerate() {
            if mask & (1 << s) != 0 {
                *cell -= extra as i64;
            }
        }
    }
    (old_loss, max_loss(matrix), bps, extra)
}

#[cfg(test)]
mod tests {
    use super::*;
    const MAX_TEST_LEGS: usize = 8;

    #[test]
    fn state_space() {
        assert_eq!(state_index(0, 0), 0);
        assert_eq!(state_index(5, 5), 35);
        assert_eq!(state_index(2, 1), 13);
        assert_eq!(state_index(7, 1), STATE_AOH);
        assert_eq!(state_index(1, 6), STATE_AOA);
        assert_eq!(state_index(6, 6), STATE_AOD);
    }

    #[test]
    fn resolver() {
        assert!(bet_wins(MARKET_1X2, 0, 0, 2, 1));
        assert!(bet_wins(MARKET_1X2, 1, 0, 1, 1));
        assert!(bet_wins(MARKET_1X2, 2, 0, 0, 3));
        assert!(bet_wins(MARKET_OVER_UNDER, 0, 2_500, 2, 1));
        assert!(!bet_wins(MARKET_OVER_UNDER, 0, 2_500, 1, 1));
        assert!(bet_wins(MARKET_OVER_UNDER, 1, 2_500, 1, 1));
        // home -1.5 covers at 3-1, not at 2-1
        assert!(bet_wins(MARKET_HANDICAP, 0, -1_500, 3, 1));
        assert!(!bet_wins(MARKET_HANDICAP, 0, -1_500, 2, 1));
        // away +1.5 (home line -1.5) wins at 2-1
        assert!(bet_wins(MARKET_HANDICAP, 1, 1_500, 2, 1));
        assert!(!bet_wins(MARKET_HANDICAP, 1, 1_500, 3, 1));
    }

    #[test]
    fn mask_and_tail() {
        let home = win_mask(MARKET_1X2, 0, 0);
        assert!(home & (1 << STATE_AOH) != 0);
        assert!(home & (1 << STATE_AOA) == 0);
        assert!(home & (1 << STATE_AOD) == 0);
        // over 10.5 only wins in tail buckets
        let over = win_mask(MARKET_OVER_UNDER, 0, 10_500);
        assert_eq!(over & ((1 << 36) - 1), 0);
        assert_eq!(over >> 36, 0b111);
        // the three 1X2 masks partition the space
        let d = win_mask(MARKET_1X2, 1, 0);
        let a = win_mask(MARKET_1X2, 2, 0);
        assert_eq!(home | d | a, (1u64 << STATES) - 1);
        assert_eq!(home & d, 0);
    }

    #[test]
    fn two_sided_flow_nets_out() {
        let mut m = [0i64; STATES];
        let u = USDC_UNIT;
        // 100 on home @2.0, then 100 on away @2.0 (+ draw stays a house win)
        apply_to_matrix(&mut m, win_mask(MARKET_1X2, 0, 0), 100 * u, 100 * u);
        assert_eq!(max_loss(&m), 100 * u);
        apply_to_matrix(&mut m, win_mask(MARKET_1X2, 2, 0), 100 * u, 100 * u);
        assert_eq!(max_loss(&m), 0);
    }

    #[test]
    fn red_line_curves() {
        assert_eq!(alpha_bps(1_000 * USDC_UNIT), 2_000);
        assert_eq!(alpha_bps(6_000_000 * USDC_UNIT), 1_500);
        assert_eq!(alpha_bps(20_000_000 * USDC_UNIT), 500);
        assert_eq!(lambda_bps(100_000), 10_000);
        assert_eq!(lambda_bps(3_600), 7_500);
        assert_eq!(lambda_bps(0), 7_000);
        assert_eq!(lambda_bps(5_400), 8_000);
        // 10k TVL, 2 days out: 20% -> 2,000 USDC
        assert_eq!(red_line(10_000 * USDC_UNIT, 200_000), 2_000 * USDC_UNIT);
    }

    #[test]
    fn exit_fee_curve() {
        assert_eq!(exit_fee_bps(0, 100), 100);
        assert_eq!(exit_fee_bps(50, 100), 400);
        assert_eq!(exit_fee_bps(100, 100), 1_500);
        assert_eq!(exit_fee_bps(25, 100), 250);
    }

    #[test]
    fn waterfall() {
        let u = USDC_UNIT;
        // equity 10k, reserve 2.5k (health 25% of 10k tvl -> 3% cap = 300), loss 1k
        let w = loss_waterfall(1_000 * u, 10_000 * u, 2_500 * u, 10_000 * u);
        assert_eq!(w.lp_first, 300 * u);
        assert_eq!(w.reserve_cover, 300 * u);
        assert_eq!(w.shortfall, 400 * u);
    }

    #[test]
    fn parlay() {
        assert_eq!(combined_odds(&[2_000, 1_500, 3_000]), 9_000);
        let mut out = [(0u64, 0u64); 3];
        parlay_slices(10 * USDC_UNIT, 90 * USDC_UNIT, &[2_000, 1_500, 3_000], &mut out);
        let ls: u64 = out.iter().map(|x| x.1).sum();
        let ps: u64 = out.iter().map(|x| x.0).sum();
        assert!(80 * USDC_UNIT - ls < 10);
        assert!(10 * USDC_UNIT - ps < 10);
    }

    // ───────────── property-style tests (deterministic xorshift PRNG, no deps) ─────────────

    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        fn range(&mut self, lo: u64, hi: u64) -> u64 {
            lo + self.next() % (hi - lo + 1)
        }
    }

    /// A random offered selection: (market_type, selection, line).
    fn rand_sel(r: &mut Rng) -> (u8, u8, i32) {
        match r.range(0, 2) {
            0 => (MARKET_1X2, r.range(0, 2) as u8, 0),
            1 => (MARKET_OVER_UNDER, r.range(0, 1) as u8, (r.range(0, 7) * 1_000 + 500) as i32),
            _ => (MARKET_HANDICAP, r.range(0, 1) as u8, (r.range(0, 6) as i32 - 3) * 1_000 + 500),
        }
    }

    #[test]
    fn prop_netting_never_exceeds_sum_of_liabilities() {
        let mut r = Rng(0x9E3779B97F4A7C15);
        for _ in 0..300 {
            let mut m = [0i64; STATES];
            let mut sum_liab = 0u64;
            for _ in 0..r.range(1, 25) {
                let (t, s, l) = rand_sel(&mut r);
                let stake = r.range(10_000, 5_000 * USDC_UNIT);
                let odds = r.range(1_010, 100_000);
                let liab = payout_for(stake, odds) - stake;
                apply_to_matrix(&mut m, win_mask(t, s, l), stake, liab);
                sum_liab += liab;
                assert!(max_loss(&m) <= sum_liab);
            }
        }
    }

    #[test]
    fn prop_opposite_bets_net() {
        let mut r = Rng(42);
        for _ in 0..200 {
            let stake = r.range(10_000, 1_000 * USDC_UNIT);
            let mut m = [0i64; STATES];
            // same stake & liability on a selection and on its complement (over/under, same line).
            // Lines <= 5.5 only: for higher lines the house-worst tail rounding marks BOTH sides as
            // winning in a tail bucket (conservative over-statement, never under-statement).
            let line = (r.range(0, 5) * 1_000 + 500) as i32;
            let liab = payout_for(stake, 2_000) - stake;
            apply_to_matrix(&mut m, win_mask(MARKET_OVER_UNDER, 0, line), stake, liab);
            let single = max_loss(&m);
            apply_to_matrix(&mut m, win_mask(MARKET_OVER_UNDER, 1, line), stake, liab);
            assert_eq!(single, liab);
            assert_eq!(max_loss(&m), 0, "over+under at 2.0 with equal stakes must fully hedge");
            // every cell is a pure house gain = stake - liab + ... (>= 0)
            assert!(m.iter().all(|&c| c >= 0));
        }
    }

    #[test]
    fn prop_red_line_monotone() {
        let mut r = Rng(7);
        // monotone in time to kickoff: more time -> never a smaller limit
        for _ in 0..300 {
            let tvl = r.range(1, 1_900_000) * USDC_UNIT;
            let (a, b) = (r.range(0, 200_000) as i64, r.range(0, 200_000) as i64);
            let (lo, hi) = (a.min(b), a.max(b));
            assert!(red_line(tvl, lo) <= red_line(tvl, hi));
        }
        // monotone in TVL on the 20% flat band and up to the alpha curve's peak (~9M USDC)
        for _ in 0..300 {
            let (a, b) = (r.range(0, 9_000_000), r.range(0, 9_000_000));
            let (lo, hi) = (a.min(b) * USDC_UNIT, a.max(b) * USDC_UNIT);
            let t = r.range(0, 200_000) as i64;
            assert!(red_line(lo, t) <= red_line(hi, t));
        }
        // lambda itself is monotone over the whole range
        let mut prev = 0;
        for t in 0..90_000i64 {
            let l = lambda_bps(t);
            assert!(l >= prev);
            prev = l;
        }
        // alpha never increases
        let mut p = u64::MAX;
        for k in 0..=120u64 {
            let a = alpha_bps(k * 100_000 * USDC_UNIT);
            assert!(a <= p);
            p = a;
        }
    }

    /// Documents a known property: above ~9M TVL the red line is NOT monotone in TVL
    /// (alpha steps 10% -> 5% right after 10M). Irrelevant at hackathon scale; see TEST_REPORT.
    #[test]
    fn red_line_cliff_above_10m_is_documented() {
        let at = red_line(10_000_000 * USDC_UNIT, 200_000);
        let above = red_line(10_000_001 * USDC_UNIT, 200_000);
        assert!(above < at);
    }

    #[test]
    fn prop_waterfall_conserves_loss() {
        let mut r = Rng(1234);
        for _ in 0..2_000 {
            let equity = r.range(0, 5_000_000) * USDC_UNIT / 7;
            let reserve = r.range(0, 1_000_000) * USDC_UNIT / 3;
            let tvl = equity + reserve;
            let loss = r.range(0, 2_000_000) * USDC_UNIT / 11;
            let w = loss_waterfall(loss, equity, reserve, tvl);
            assert_eq!(w.lp_first + w.reserve_cover + w.shortfall, loss);
            assert!(w.reserve_cover <= reserve);
            assert!(w.lp_first <= equity * LP_FIRST_LOSS_BPS / BPS);
            assert!(w.reserve_cover as u128 <= tvl as u128 * 300 / BPS as u128);
        }
    }

    #[test]
    fn prop_exit_fee_bounds_and_monotone() {
        let mut r = Rng(99);
        for _ in 0..2_000 {
            let eq = r.range(0, 1_000_000_000_000);
            let locked = r.range(0, 2_000_000_000_000);
            let f = exit_fee_bps(locked, eq);
            assert!((100..=1_500).contains(&f));
        }
        let mut prev = 0;
        for u in 0..=120u64 {
            let f = exit_fee_bps(u, 100);
            assert!(f >= prev);
            prev = f;
        }
        assert_eq!(exit_fee_bps(0, 100), 100);
        assert_eq!(exit_fee_bps(1_000, 100), 1_500);
    }

    #[test]
    fn prop_parlay_slices_do_not_leak() {
        let mut r = Rng(2025);
        for _ in 0..1_000 {
            let n = r.range(2, 5) as usize;
            let odds: Vec<u64> = (0..n).map(|_| r.range(1_010, 20_000)).collect();
            let stake = r.range(10_000, 500 * USDC_UNIT);
            let comb = combined_odds(&odds);
            if comb > 1_000_000 {
                continue;
            }
            let payout = payout_for(stake, comb);
            let mut out = vec![(0u64, 0u64); n];
            parlay_slices(stake, payout, &odds, &mut out);
            let ps: u64 = out.iter().map(|x| x.0).sum();
            let ls: u64 = out.iter().map(|x| x.1).sum();
            let liab = payout - stake;
            // floors only ever lose value, and by fewer than n base units per sum
            assert!(ps <= stake && stake - ps <= n as u64);
            assert!(ls <= liab && liab - ls <= n as u64);
        }
    }

    // ───────────── LP share accounting ─────────────

    #[test]
    fn deposit_rounds_in_favour_of_vault() {
        let mut r = Rng(5);
        for _ in 0..1_000 {
            let supply = r.range(1, 1_000_000 * USDC_UNIT);
            let equity = r.range(1, 2_000_000 * USDC_UNIT);
            let amount = r.range(USDC_UNIT, 100_000 * USDC_UNIT);
            let shares = shares_for_deposit(amount, supply, equity);
            // redeemable value of the minted shares never exceeds what was paid in
            assert!(mul_div(shares, equity + amount, supply + shares) <= amount);
        }
    }

    #[test]
    fn inflation_attack_is_blocked_by_dust_guard() {
        // attacker is the only LP with 1 USDC of shares and tries to burn all but 1 base unit
        let supply = USDC_UNIT;
        assert!(!withdraw_leaves_valid_supply(supply, supply - 1));
        assert!(!withdraw_leaves_valid_supply(supply + 500_000, supply));
        // full exit and normal partial exits stay allowed
        assert!(withdraw_leaves_valid_supply(supply, supply));
        assert!(withdraw_leaves_valid_supply(10 * supply, 4 * supply));
        // without the guard the attack would have worked (documented proof):
        let (mut sup, mut eq) = (1u64, 1u64); // attacker left 1 unit
        eq += 1_000 * USDC_UNIT; // donation
        let victim = 1_999 * USDC_UNIT;
        let s = shares_for_deposit(victim, sup, eq);
        sup += s;
        eq += victim;
        let victim_value = mul_div(s, eq, sup);
        assert!(victim_value < victim * 80 / 100, "victim lost over 20%: {victim_value}");
        // with the guard the attacker must keep >= 1 share (1e6 units), so rounding loss <= price/unit
        let (sup2, eq2) = (MIN_SHARE_SUPPLY, MIN_SHARE_SUPPLY + 1_000 * USDC_UNIT);
        let s2 = shares_for_deposit(victim, sup2, eq2);
        let value2 = mul_div(s2, eq2 + victim, sup2 + s2);
        assert!(victim - value2 <= eq2 / sup2 + 1);
    }

    // ───────────── netting rebate tests (vectors mirrored in risk.test.ts) ─────────────

    #[test]
    fn rebate_vectors() {
        let u = USDC_UNIT;
        // no reduction -> 0
        assert_eq!(netting_rebate(100 * u, 50 * u, 50 * u, 1_000 * u, u64::MAX), (0, 0));
        assert_eq!(netting_rebate(100 * u, 50 * u, 60 * u, 1_000 * u, u64::MAX), (0, 0));
        // zero red line / zero profit -> 0
        assert_eq!(netting_rebate(100 * u, 50 * u, 10 * u, 0, u64::MAX), (0, 0));
        assert_eq!(netting_rebate(0, 50 * u, 10 * u, 1_000 * u, u64::MAX), (0, 0));
        // frees 10% of the red line -> 30 bps of 100 USDC profit = 0.30
        assert_eq!(netting_rebate(100 * u, 100 * u, 0, 1_000 * u, u64::MAX), (30, 300_000));
        // frees 50%+ -> capped at 150 bps
        assert_eq!(netting_rebate(100 * u, 600 * u, 0, 1_000 * u, u64::MAX), (150, 1_500_000));
        assert_eq!(netting_rebate(100 * u, 5_000 * u, 0, 1_000 * u, u64::MAX), (150, 1_500_000));
        // rounding floors towards the vault: profit 33 units x 150 bps = 0.495 -> 0
        assert_eq!(netting_rebate(33, 600 * u, 0, 1_000 * u, u64::MAX), (0, 0));
        // profit 1_000_001 x 150 / 10000 = 15000.015 -> 15000
        assert_eq!(netting_rebate(1_000_001, 600 * u, 0, 1_000 * u, u64::MAX), (149, 15_000));
        // headroom clamps
        assert_eq!(netting_rebate(100 * u, 600 * u, 0, 1_000 * u, 1_000_000), (100, 1_000_000));
    }

    #[test]
    fn rebate_zero_when_risk_added() {
        let mut m = [0i64; STATES];
        let u = USDC_UNIT;
        let mask = win_mask(MARKET_1X2, 0, 0);
        let (old, new, bps, extra) = book_single(&mut m, mask, 100 * u, 200 * u, 1_000 * u);
        assert_eq!((old, new, bps, extra), (0, 100 * u, 0, 0));
        // same side again adds risk -> still no rebate
        let (_, _, bps, extra) = book_single(&mut m, mask, 100 * u, 200 * u, 1_000 * u);
        assert_eq!((bps, extra), (0, 0));
    }

    #[test]
    fn rebate_hedge_gets_improved_payout() {
        let u = USDC_UNIT;
        let mut m = [0i64; STATES];
        let limit = 1_000 * u;
        book_single(&mut m, win_mask(MARKET_1X2, 0, 0), 100 * u, 200 * u, limit); // loss 100
        let before = max_loss(&m);
        let (old, new, bps, extra) = book_single(&mut m, win_mask(MARKET_1X2, 2, 0), 100 * u, 200 * u, limit);
        assert_eq!(old, before);
        assert!(bps > 0 && extra > 0, "hedge earns a rebate");
        assert!(bps <= MAX_REBATE_BPS);
        assert!(new <= old);
        assert_eq!(max_loss(&m), new);
    }

    #[test]
    fn prop_rebate_never_increases_max_loss() {
        let mut r = Rng(0xC0FFEE);
        let mut rebated = 0;
        for _ in 0..1_500 {
            let mut m = [0i64; STATES];
            let limit = r.range(10, 5_000) * USDC_UNIT;
            for _ in 0..r.range(1, 20) {
                let (t, s, l) = rand_sel(&mut r);
                let stake = r.range(10_000, 500 * USDC_UNIT);
                let odds = r.range(1_010, 30_000);
                let base = payout_for(stake, odds);
                let mask = win_mask(t, s, l);
                let mut base_m = m;
                apply_to_matrix(&mut base_m, mask, stake, base - stake);
                let base_loss = max_loss(&base_m);
                let (old, new, bps, extra) = book_single(&mut m, mask, stake, base, limit);
                assert!(bps <= MAX_REBATE_BPS);
                if base_loss >= old {
                    // risk added or neutral: priced as before
                    assert_eq!((bps, extra), (0, 0));
                    assert_eq!(new, base_loss);
                } else {
                    // reducing: rebate never lifts the worst case above its old level
                    assert!(new <= old, "rebate raised max_loss {old} -> {new}");
                    assert!(new >= base_loss);
                    if extra > 0 {
                        rebated += 1;
                    }
                }
                // rounding: extra never exceeds the nominal cap of the profit
                assert!(extra as u128 * BPS as u128 <= (base - stake) as u128 * MAX_REBATE_BPS as u128);
            }
        }
        assert!(rebated > 50, "test exercised the rebate path ({rebated})");
    }

    #[test]
    fn parlay_liability_total_matches_slices() {
        let mut r = Rng(0xBEEF);
        for _ in 0..2_000 {
            let n = r.range(2, 6) as usize;
            let odds: Vec<u64> = (0..n).map(|_| r.range(1_010, 8_000)).collect();
            let stake = r.range(10_000, 200 * USDC_UNIT);
            let payout = payout_for(stake, combined_odds(&odds));
            let mut sl = [(0u64, 0u64); MAX_TEST_LEGS];
            parlay_slices(stake, payout, &odds, &mut sl[..n]);
            let total = parlay_liability_total(stake, payout, &odds);
            assert_eq!(total, sl[..n].iter().map(|x| x.1).sum::<u64>());
            // flooring: never more than the ticket's true liability, at most n-1 units short
            assert!(total <= payout - stake && payout - stake - total < n as u64);
        }
    }

    #[test]
    fn kickoff_is_frozen_once_betting_closes() {
        let k = 1_000_000;
        // before close: free to reschedule either way
        assert!(kickoff_change_allowed(k - 3_600, k, k + 86_400));
        assert!(kickoff_change_allowed(k - 3_600, k, k - 600));
        // at / after close: only earlier (or unchanged), never later (which would reopen betting)
        assert!(!kickoff_change_allowed(k - CLOSE_BEFORE_KICKOFF, k, k + 1));
        assert!(!kickoff_change_allowed(k + 5_400, k, k + 7_200));
        assert!(kickoff_change_allowed(k + 5_400, k, k));
        assert!(kickoff_change_allowed(k - 30, k, k - 3_600));
    }
}
