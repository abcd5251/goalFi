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

#[cfg(test)]
mod tests {
    use super::*;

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
}
