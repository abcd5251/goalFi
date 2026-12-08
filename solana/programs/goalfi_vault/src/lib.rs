//! GoalFi Vault: a house-backed football prediction market on Solana.
//!
//! - LPs deposit USDC into one shared House Pool and receive gUSDC shares (NAV-priced).
//! - The oracle (GoalFi keeper) mirrors the GoalFi pricing engine onto a per-match `Market`
//!   price board: Pinnacle de-vig / re-vig, capped by Betfair lay, quantised x1000.
//! - Every bet is booked into that match's 39-state exposure matrix *inside the same instruction*,
//!   and refused if it would push the worst-case loss past the dynamic red line
//!   `TVL x alpha(TVL) x lambda(t)`. Two-sided flow nets out, so volume can far exceed the limit.
//! - Parlays are risk-sliced across their legs' matrices.
//! - Settlement runs P&L through a three-tier loss waterfall: LP first-loss -> Platform Reserve -> LPs.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

pub mod math;
use math::*;

declare_id!("3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae");

pub const VAULT_SEED: &[u8] = b"vault";
pub const SHARES_SEED: &[u8] = b"shares";
pub const VAULT_USDC_SEED: &[u8] = b"vault_usdc";
pub const FAUCET_SEED: &[u8] = b"faucet";
pub const MARKET_SEED: &[u8] = b"market";
pub const BET_SEED: &[u8] = b"bet";

pub const SLOTS: usize = 18;
pub const MAX_LEGS: usize = 5;
pub const CLOSE_BEFORE_KICKOFF: i64 = 60;
/// Bounds for the admin-set price staleness window (seconds).
pub const MIN_ODDS_AGE: i64 = 60;
pub const MAX_ODDS_AGE: i64 = 3_600;
pub const MIN_STAKE: u64 = 10_000; // 0.01 USDC
pub const MAX_SINGLE_ODDS: u32 = 100_000; // 100x
pub const MAX_PARLAY_ODDS: u64 = 1_000_000; // 1000x
pub const PARLAY_CAP_BPS: u64 = 500; // 5% of TVL
pub const PARLAY_CAP_ABS: u64 = 50_000 * USDC_UNIT;
pub const FAUCET_AMOUNT: u64 = 1_000 * USDC_UNIT;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_SUSPENDED: u8 = 1;
pub const STATUS_SETTLED: u8 = 2;
pub const STATUS_VOIDED: u8 = 3;

pub const BET_OPEN: u8 = 0;
pub const BET_WON: u8 = 1;
pub const BET_LOST: u8 = 2;
pub const BET_REFUNDED: u8 = 3;

#[program]
pub mod goalfi_vault {
    use super::*;

    // ───────────────────────── admin ─────────────────────────

    pub fn initialize(ctx: Context<Initialize>, params: InitParams) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        v.authority = ctx.accounts.authority.key();
        v.oracle = params.oracle;
        v.usdc_mint = ctx.accounts.usdc_mint.key();
        v.share_mint = ctx.accounts.share_mint.key();
        v.vault_token = ctx.accounts.vault_token.key();
        v.bump = ctx.bumps.vault;
        v.reserve_share_bps = params.reserve_share_bps;
        require!(params.reserve_share_bps <= 10_000, GoalFiError::InvalidParam);
        require!((MIN_ODDS_AGE..=MAX_ODDS_AGE).contains(&params.max_odds_age), GoalFiError::InvalidParam);
        v.max_odds_age = params.max_odds_age;
        v.faucet_enabled = params.faucet_enabled;
        v.paused = false;
        Ok(())
    }

    pub fn update_config(ctx: Context<AdminOnly>, params: ConfigParams) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        if let Some(o) = params.oracle {
            v.oracle = o;
        }
        if let Some(p) = params.paused {
            v.paused = p;
        }
        if let Some(a) = params.max_odds_age {
            require!((MIN_ODDS_AGE..=MAX_ODDS_AGE).contains(&a), GoalFiError::InvalidParam);
            v.max_odds_age = a;
        }
        if let Some(b) = params.reserve_share_bps {
            require!(b <= 10_000, GoalFiError::InvalidParam);
            v.reserve_share_bps = b;
        }
        Ok(())
    }

    /// Devnet only: mint test USDC (the mock mint's authority is the faucet PDA).
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        require!(ctx.accounts.vault.faucet_enabled, GoalFiError::FaucetDisabled);
        let seeds: &[&[u8]] = &[FAUCET_SEED, &[ctx.bumps.faucet_authority]];
        token::mint_to(
            CpiContext::new_with_signer(
                Token::id(),
                MintTo {
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.user_usdc.to_account_info(),
                    authority: ctx.accounts.faucet_authority.to_account_info(),
                },
                &[seeds],
            ),
            FAUCET_AMOUNT,
        )
    }

    // ───────────────────────── LP ─────────────────────────

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        let vault = &ctx.accounts.vault;
        require!(!vault.paused, GoalFiError::Paused);
        require!(amount >= USDC_UNIT, GoalFiError::AmountTooSmall);
        let equity = vault.lp_equity(ctx.accounts.vault_token.amount);
        let supply = ctx.accounts.share_mint.supply;
        require!(supply == 0 || equity > 0, GoalFiError::PoolInsolvent);
        let shares = shares_for_deposit(amount, supply, equity);
        require!(shares > 0, GoalFiError::AmountTooSmall);

        token::transfer(
            CpiContext::new(
                Token::id(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault_token.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        let bump = vault.bump;
        let seeds: &[&[u8]] = &[VAULT_SEED, &[bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                Token::id(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_shares.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            shares,
        )?;
        emit!(LpDeposited { user: ctx.accounts.user.key(), assets: amount, shares });
        Ok(())
    }

    /// Instant exit at NAV, minus a utilisation-driven fee that stays in the pool for remaining LPs.
    /// Only free (unlocked) capital can leave.
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        let vault = &ctx.accounts.vault;
        require!(!vault.paused, GoalFiError::Paused);
        require!(shares > 0, GoalFiError::AmountTooSmall);
        let balance = ctx.accounts.vault_token.amount;
        let equity = vault.lp_equity(balance);
        let supply = ctx.accounts.share_mint.supply;
        require!(supply > 0, GoalFiError::AmountTooSmall);
        require!(shares <= supply, GoalFiError::AmountTooSmall);
        // Anti inflation attack: never leave a dust share supply that a donation could weaponise.
        require!(withdraw_leaves_valid_supply(supply, shares), GoalFiError::AmountTooSmall);
        let assets = mul_div(shares, equity, supply);
        let tvl = equity + vault.reserve;
        let free = tvl.saturating_sub(vault.locked);
        require!(assets <= free && assets <= equity, GoalFiError::InsufficientFreeLiquidity);
        let fee_bps = exit_fee_bps(vault.locked, tvl);
        let fee = mul_div(assets, fee_bps, BPS);
        let net = assets - fee;

        token::burn(
            CpiContext::new(
                Token::id(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.user_shares.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares,
        )?;
        let bump = vault.bump;
        let seeds: &[&[u8]] = &[VAULT_SEED, &[bump]];
        token::transfer(
            CpiContext::new_with_signer(
                Token::id(),
                Transfer {
                    from: ctx.accounts.vault_token.to_account_info(),
                    to: ctx.accounts.user_usdc.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            net,
        )?;
        let v = &mut ctx.accounts.vault;
        v.exit_fees += fee;
        emit!(LpWithdrawn { user: ctx.accounts.user.key(), shares, assets: net, fee, fee_bps: fee_bps as u16 });
        Ok(())
    }

    // ───────────────────────── oracle ─────────────────────────

    pub fn create_market(ctx: Context<CreateMarket>, match_id: u64, kickoff: i64) -> Result<()> {
        let m = &mut ctx.accounts.market;
        m.match_id = match_id;
        m.kickoff = kickoff;
        m.status = STATUS_SUSPENDED; // opens on the first price push
        m.bump = ctx.bumps.market;
        Ok(())
    }

    /// Mirror the GoalFi pricing engine onto the on-chain price board.
    /// Slots that already carry stake are never reassigned, so settlement stays exact.
    pub fn update_odds(ctx: Context<OracleMarket>, prices: Vec<PriceInput>, status: u8, kickoff: i64) -> Result<()> {
        let m = &mut ctx.accounts.market;
        require!(m.status == STATUS_OPEN || m.status == STATUS_SUSPENDED, GoalFiError::MarketFinal);
        require!(status == STATUS_OPEN || status == STATUS_SUSPENDED, GoalFiError::InvalidParam);
        for s in m.slots.iter_mut() {
            s.odds = 0;
        }
        for p in prices.iter() {
            require!(is_valid_line(p.market_type, p.line), GoalFiError::InvalidLine);
            require!(p.odds == 0 || (p.odds >= 1_010 && p.odds <= MAX_SINGLE_ODDS), GoalFiError::InvalidOdds);
            let idx = match m.find_slot(p.market_type, p.selection, p.line) {
                Some(i) => Some(i),
                None => m.slots.iter().position(|s| s.active == 0 || (s.stake == 0 && s.odds == 0)),
            };
            if let Some(i) = idx {
                let s = &mut m.slots[i];
                if s.active == 0 || (s.market_type, s.selection, s.line) != (p.market_type, p.selection, p.line) {
                    *s = Slot { market_type: p.market_type, selection: p.selection, active: 1, _pad: 0, line: p.line, odds: 0, stake: 0, payout: 0 };
                }
                s.odds = p.odds;
            }
        }
        m.status = status;
        m.kickoff = kickoff;
        m.odds_updated_at = Clock::get()?.unix_timestamp;
        Ok(())
    }

    /// Settle on the regular-time (90' + stoppage) result, as GoalFi's result snapshot defines it.
    pub fn settle_market(ctx: Context<SettleMarket>, home: u8, away: u8) -> Result<()> {
        let m = &mut ctx.accounts.market;
        require!(m.status == STATUS_OPEN || m.status == STATUS_SUSPENDED, GoalFiError::MarketFinal);
        // results only exist once the match has started (void stays available at any time)
        require!(Clock::get()?.unix_timestamp >= m.kickoff, GoalFiError::MarketNotStarted);
        let mut owed: u64 = 0;
        for s in m.slots.iter() {
            if s.active == 1 && s.stake > 0 && bet_wins(s.market_type, s.selection, s.line, home as u32, away as u32) {
                owed += s.payout;
            }
        }
        m.status = STATUS_SETTLED;
        m.home_score = home;
        m.away_score = away;
        let pnl = m.total_stake as i64 - owed as i64;
        m.house_pnl = pnl;
        let released = m.max_loss;
        m.max_loss = 0;
        let total_stake = m.total_stake;
        let match_id = m.match_id;
        let cover = ctx.accounts.vault.book_settlement(ctx.accounts.vault_token.amount, total_stake, owed, released, pnl);
        emit!(MarketSettled { match_id, home, away, house_pnl: pnl, reserve_cover: cover, voided: false });
        Ok(())
    }

    /// Cancelled / abandoned / postponed fixtures: every single stake is refunded at zero fee.
    pub fn void_market(ctx: Context<SettleMarket>) -> Result<()> {
        let m = &mut ctx.accounts.market;
        require!(m.status == STATUS_OPEN || m.status == STATUS_SUSPENDED, GoalFiError::MarketFinal);
        m.status = STATUS_VOIDED;
        m.house_pnl = 0;
        let released = m.max_loss;
        m.max_loss = 0;
        let total_stake = m.total_stake;
        let match_id = m.match_id;
        ctx.accounts.vault.book_settlement(ctx.accounts.vault_token.amount, total_stake, total_stake, released, 0);
        emit!(MarketSettled { match_id, home: 0, away: 0, house_pnl: 0, reserve_cover: 0, voided: true });
        Ok(())
    }

    // ───────────────────────── betting ─────────────────────────

    pub fn place_bet(
        ctx: Context<PlaceBet>,
        nonce: u64,
        market_type: u8,
        selection: u8,
        line: i32,
        stake: u64,
        min_odds: u32,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let vault = &ctx.accounts.vault;
        require!(!vault.paused, GoalFiError::Paused);
        require!(stake >= MIN_STAKE, GoalFiError::AmountTooSmall);
        let balance = ctx.accounts.vault_token.amount;
        let equity = vault.lp_equity(balance);
        let tvl = equity + vault.reserve;
        let max_odds_age = vault.max_odds_age;

        let m = &mut ctx.accounts.market;
        m.assert_open(now, max_odds_age)?;
        let slot_idx = m.find_slot(market_type, selection, line).ok_or(GoalFiError::SelectionNotOffered)?;
        let odds = m.slots[slot_idx].odds;
        require!(odds > 0, GoalFiError::SelectionNotOffered);
        require!(odds >= min_odds, GoalFiError::OddsMoved);
        let base_payout = payout_for(stake, odds as u64);

        // 39-state matrix: book at the quoted payout, then price the netting rebate (risk-reducing
        // bets only, capped so the worst case never rises), then check the dynamic red line.
        let mask = win_mask(market_type, selection, line);
        let limit = red_line(tvl, m.kickoff - now);
        let (old_loss, new_loss, rebate_bps, rebate) = book_single(&mut m.matrix, mask, stake, base_payout, limit);
        let payout = base_payout + rebate;
        check_risk(old_loss, new_loss, limit, vault.locked, tvl)?;

        m.max_loss = new_loss;
        m.total_stake += stake;
        m.bet_count += 1;
        let s = &mut m.slots[slot_idx];
        s.stake += stake;
        s.payout += payout;
        let match_id = m.match_id;
        let market_key = m.key();

        token::transfer(
            CpiContext::new(
                Token::id(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault_token.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            stake,
        )?;

        let v = &mut ctx.accounts.vault;
        v.locked = v.locked.saturating_sub(old_loss) + new_loss;
        v.open_stakes += stake;
        v.total_volume += stake;
        v.total_bets += 1;

        let b = &mut ctx.accounts.bet;
        b.owner = ctx.accounts.user.key();
        b.nonce = nonce;
        b.placed_at = now;
        b.kind = 0;
        b.status = BET_OPEN;
        b.stake = stake;
        b.odds = odds as u64;
        b.payout = payout;
        b.leg_count = 1;
        b.legs[0] = Leg { market: market_key, match_id, market_type, selection, line, odds };
        b.bump = ctx.bumps.bet;

        emit!(BetPlaced {
            user: b.owner,
            bet: b.key(),
            match_id,
            market_type,
            selection,
            line,
            stake,
            odds: odds as u64,
            max_loss_before: old_loss,
            max_loss_after: new_loss,
            red_line: limit,
            rebate_bps: rebate_bps as u16,
            payout,
        });
        Ok(())
    }

    /// Parlay: 2-5 legs on different matches; `remaining_accounts` = the legs' markets (writable).
    pub fn place_parlay<'info>(
        ctx: Context<'info, PlaceParlay<'info>>,
        nonce: u64,
        legs: Vec<LegInput>,
        stake: u64,
        min_combined_odds: u64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let n = legs.len();
        require!(n >= 2 && n <= MAX_LEGS, GoalFiError::InvalidLegCount);
        require!(ctx.remaining_accounts.len() == n, GoalFiError::InvalidLegCount);
        let vault = &ctx.accounts.vault;
        require!(!vault.paused, GoalFiError::Paused);
        require!(stake >= MIN_STAKE, GoalFiError::AmountTooSmall);
        let balance = ctx.accounts.vault_token.amount;
        let equity = vault.lp_equity(balance);
        let tvl = equity + vault.reserve;
        let max_odds_age = vault.max_odds_age;

        let mut markets: Vec<Account<'info, Market>> = Vec::with_capacity(n);
        let mut odds_list = [0u64; MAX_LEGS];
        for (i, info) in ctx.remaining_accounts.iter().enumerate() {
            require!(info.is_writable, GoalFiError::InvalidMarketAccount);
            let m: Account<'info, Market> = Account::try_from(info)?;
            for prev in markets.iter() {
                require!(prev.key() != m.key(), GoalFiError::SameMatch);
            }
            m.assert_open(now, max_odds_age)?;
            let l = &legs[i];
            let idx = m.find_slot(l.market_type, l.selection, l.line).ok_or(GoalFiError::SelectionNotOffered)?;
            let o = m.slots[idx].odds;
            require!(o > 0, GoalFiError::SelectionNotOffered);
            require!(o >= l.min_odds, GoalFiError::OddsMoved);
            odds_list[i] = o as u64;
            markets.push(m);
        }
        let combined = combined_odds(&odds_list[..n]);
        require!(combined <= MAX_PARLAY_ODDS, GoalFiError::InvalidOdds);
        require!(combined >= min_combined_odds, GoalFiError::OddsMoved);
        let cap = mul_div(tvl, PARLAY_CAP_BPS, BPS).min(PARLAY_CAP_ABS);
        // Like the original risk engine (parlay-quote.ts): a payout over the cap is truncated to the
        // cap (the ticket's effective odds become cap / stake); only a stake at or above the cap is refused.
        let payout = payout_for(stake, combined).min(cap);
        require!(payout > stake, GoalFiError::PayoutCapped);

        // Slice the ticket's liability and principal across its legs and book each slice.
        let mut slices = [(0u64, 0u64); MAX_LEGS];
        parlay_slices(stake, payout, &odds_list[..n], &mut slices[..n]);
        let mut locked = vault.locked;
        let (mut loss_before, mut loss_after, mut min_limit) = (0u64, 0u64, u64::MAX);
        let mut leg_out = [Leg::default(); MAX_LEGS];
        for i in 0..n {
            let m = &mut markets[i];
            let l = &legs[i];
            let mask = win_mask(l.market_type, l.selection, l.line);
            let old_loss = m.max_loss;
            apply_to_matrix(&mut m.matrix, mask, slices[i].0, slices[i].1);
            let new_loss = max_loss(&m.matrix);
            let limit = red_line(tvl, m.kickoff - now);
            check_risk(old_loss, new_loss, limit, locked, tvl)?;
            loss_before += old_loss;
            loss_after += new_loss;
            min_limit = min_limit.min(limit);
            locked = locked.saturating_sub(old_loss) + new_loss;
            m.max_loss = new_loss;
            m.parlay_stake += stake;
            m.bet_count += 1;
            leg_out[i] = Leg {
                market: m.key(),
                match_id: m.match_id,
                market_type: l.market_type,
                selection: l.selection,
                line: l.line,
                odds: odds_list[i] as u32,
            };
            m.exit(&crate::ID)?;
        }

        token::transfer(
            CpiContext::new(
                Token::id(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault_token.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            stake,
        )?;

        let v = &mut ctx.accounts.vault;
        v.locked = locked;
        v.open_stakes += stake;
        v.total_volume += stake;
        v.total_bets += 1;

        let b = &mut ctx.accounts.bet;
        b.owner = ctx.accounts.user.key();
        b.nonce = nonce;
        b.placed_at = now;
        b.kind = 1;
        b.status = BET_OPEN;
        b.stake = stake;
        b.odds = combined;
        b.payout = payout;
        b.leg_count = n as u8;
        b.legs = leg_out;
        b.bump = ctx.bumps.bet;
        emit!(ParlayPlaced { user: b.owner, bet: b.key(), legs: n as u8, stake, combined_odds: combined, payout, max_loss_before: loss_before, max_loss_after: loss_after, red_line: min_limit });
        Ok(())
    }

    /// Pay out a settled single. Permissionless crank: funds only ever go to the bet owner.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let m = &ctx.accounts.market;
        let b = &ctx.accounts.bet;
        require!(b.status == BET_OPEN && b.kind == 0, GoalFiError::AlreadyClaimed);
        let (amount, status) = match m.status {
            STATUS_VOIDED => (b.stake, BET_REFUNDED),
            STATUS_SETTLED => {
                let l = &b.legs[0];
                if bet_wins(l.market_type, l.selection, l.line, m.home_score as u32, m.away_score as u32) {
                    (b.payout, BET_WON)
                } else {
                    (0, BET_LOST)
                }
            }
            _ => return err!(GoalFiError::MarketNotFinal),
        };
        if amount > 0 {
            let bump = ctx.accounts.vault.bump;
            let seeds: &[&[u8]] = &[VAULT_SEED, &[bump]];
            token::transfer(
                CpiContext::new_with_signer(
                    Token::id(),
                    Transfer {
                        from: ctx.accounts.vault_token.to_account_info(),
                        to: ctx.accounts.owner_usdc.to_account_info(),
                        authority: ctx.accounts.vault.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }
        let v = &mut ctx.accounts.vault;
        v.unclaimed = v.unclaimed.saturating_sub(amount);
        let b = &mut ctx.accounts.bet;
        b.status = status;
        b.paid = amount;
        emit!(BetClaimed { bet: b.key(), owner: b.owner, amount, status });
        Ok(())
    }

    /// Resolve and pay a parlay once every leg's market is final. Voided legs reprice at 1.00.
    pub fn settle_parlay<'info>(ctx: Context<'info, SettleParlay<'info>>) -> Result<()> {
        let b = &ctx.accounts.bet;
        require!(b.status == BET_OPEN && b.kind == 1, GoalFiError::AlreadyClaimed);
        let n = b.leg_count as usize;
        require!(ctx.remaining_accounts.len() == n, GoalFiError::InvalidLegCount);
        let mut lost = false;
        let mut live_odds = [0u64; MAX_LEGS];
        let mut live = 0usize;
        for (i, info) in ctx.remaining_accounts.iter().enumerate() {
            let leg = &b.legs[i];
            require_keys_eq!(info.key(), leg.market, GoalFiError::InvalidMarketAccount);
            let m: Account<'info, Market> = Account::try_from(info)?;
            match m.status {
                STATUS_VOIDED => {}
                STATUS_SETTLED => {
                    if bet_wins(leg.market_type, leg.selection, leg.line, m.home_score as u32, m.away_score as u32) {
                        live_odds[live] = leg.odds as u64;
                        live += 1;
                    } else {
                        lost = true;
                    }
                }
                _ => return err!(GoalFiError::MarketNotFinal),
            }
        }
        let (amount, status) = if lost {
            (0, BET_LOST)
        } else if live == 0 {
            (b.stake, BET_REFUNDED)
        } else {
            (payout_for(b.stake, combined_odds(&live_odds[..live])).min(b.payout), BET_WON)
        };
        if amount > 0 {
            let bump = ctx.accounts.vault.bump;
            let seeds: &[&[u8]] = &[VAULT_SEED, &[bump]];
            token::transfer(
                CpiContext::new_with_signer(
                    Token::id(),
                    Transfer {
                        from: ctx.accounts.vault_token.to_account_info(),
                        to: ctx.accounts.owner_usdc.to_account_info(),
                        authority: ctx.accounts.vault.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }
        let stake = b.stake;
        let balance_before = ctx.accounts.vault_token.amount;
        let pnl = stake as i64 - amount as i64;
        // The payout already left the vault token account; book against the pre-transfer balance.
        ctx.accounts.vault.book_settlement(balance_before, stake, amount, 0, pnl);
        let v = &mut ctx.accounts.vault;
        v.unclaimed = v.unclaimed.saturating_sub(amount);
        let b = &mut ctx.accounts.bet;
        b.status = status;
        b.paid = amount;
        emit!(BetClaimed { bet: b.key(), owner: b.owner, amount, status });
        Ok(())
    }
}

/// Risk-reducing bets are always accepted (they hedge the book); risk-increasing bets must keep the
/// match under the red line and the whole book inside TVL.
fn check_risk(old_loss: u64, new_loss: u64, limit: u64, locked: u64, tvl: u64) -> Result<()> {
    if new_loss > old_loss {
        require!(new_loss <= limit, GoalFiError::RedLineExceeded);
        let locked_after = locked.saturating_sub(old_loss) + new_loss;
        require!(locked_after <= tvl, GoalFiError::InsufficientFreeLiquidity);
    }
    Ok(())
}

// ───────────────────────── state ─────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub authority: Pubkey,
    pub oracle: Pubkey,
    pub usdc_mint: Pubkey,
    pub share_mint: Pubkey,
    pub vault_token: Pubkey,
    pub bump: u8,
    pub paused: bool,
    pub faucet_enabled: bool,
    /// Share of house profit retained in the Platform Reserve (bps; 4000 = 40%).
    pub reserve_share_bps: u16,
    pub max_odds_age: i64,
    /// Stakes of bets whose markets have not settled (belong to bettors until then).
    pub open_stakes: u64,
    /// Settled winnings / refunds not yet paid out.
    pub unclaimed: u64,
    /// Sum of every open market's worst-case loss.
    pub locked: u64,
    /// Platform Reserve ledger (lives in the same token account).
    pub reserve: u64,
    pub total_volume: u64,
    pub total_bets: u64,
    pub settled_markets: u32,
    pub realized_pnl: i64,
    pub reserve_covered: u64,
    pub exit_fees: u64,
}

impl Vault {
    /// LP equity = vault USDC - open stakes - unpaid winnings - reserve.
    pub fn lp_equity(&self, balance: u64) -> u64 {
        balance.saturating_sub(self.open_stakes + self.unclaimed + self.reserve)
    }

    /// Book a settled position: release its stake/locked capital, record what is owed, and run the
    /// house P&L through the reserve split (profit) or the loss waterfall (loss). Returns reserve cover.
    pub fn book_settlement(&mut self, balance: u64, stake: u64, owed: u64, released: u64, pnl: i64) -> u64 {
        let equity_before = self.lp_equity(balance);
        let tvl_before = equity_before + self.reserve;
        self.open_stakes = self.open_stakes.saturating_sub(stake);
        self.unclaimed += owed;
        self.locked = self.locked.saturating_sub(released);
        self.realized_pnl += pnl;
        self.settled_markets += 1;
        let mut cover = 0;
        if pnl > 0 {
            self.reserve += pnl as u64 * self.reserve_share_bps as u64 / BPS;
        } else if pnl < 0 {
            let w = loss_waterfall(pnl.unsigned_abs(), equity_before, self.reserve, tvl_before);
            cover = w.reserve_cover;
            self.reserve -= cover;
            self.reserve_covered += cover;
        }
        cover
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Slot {
    pub market_type: u8,
    pub selection: u8,
    pub active: u8,
    pub _pad: u8,
    pub line: i32,
    /// Current offered odds x1000; 0 = not offered right now.
    pub odds: u32,
    /// Aggregate single-bet stake and payout on this selection (exact settlement without iterating bets).
    pub stake: u64,
    pub payout: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub match_id: u64,
    pub kickoff: i64,
    pub status: u8,
    pub home_score: u8,
    pub away_score: u8,
    pub bump: u8,
    pub bet_count: u32,
    pub odds_updated_at: i64,
    pub total_stake: u64,
    pub parlay_stake: u64,
    pub max_loss: u64,
    pub house_pnl: i64,
    pub matrix: [i64; 39],
    pub slots: [Slot; 18],
}

impl Market {
    pub fn find_slot(&self, market_type: u8, selection: u8, line: i32) -> Option<usize> {
        self.slots
            .iter()
            .position(|s| s.active == 1 && s.market_type == market_type && s.selection == selection && s.line == line)
    }

    pub fn assert_open(&self, now: i64, max_odds_age: i64) -> Result<()> {
        require!(self.status == STATUS_OPEN, GoalFiError::MarketClosed);
        require!(now < self.kickoff - CLOSE_BEFORE_KICKOFF, GoalFiError::MarketClosed);
        require!(now - self.odds_updated_at <= max_odds_age, GoalFiError::OddsStale);
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Leg {
    pub market: Pubkey,
    pub match_id: u64,
    pub market_type: u8,
    pub selection: u8,
    pub line: i32,
    pub odds: u32,
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub owner: Pubkey,
    pub nonce: u64,
    pub placed_at: i64,
    /// 0 single, 1 parlay
    pub kind: u8,
    pub status: u8,
    pub leg_count: u8,
    pub bump: u8,
    pub stake: u64,
    pub odds: u64,
    pub payout: u64,
    pub paid: u64,
    pub legs: [Leg; 5],
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitParams {
    pub oracle: Pubkey,
    pub reserve_share_bps: u16,
    pub max_odds_age: i64,
    pub faucet_enabled: bool,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ConfigParams {
    pub oracle: Option<Pubkey>,
    pub paused: Option<bool>,
    pub max_odds_age: Option<i64>,
    pub reserve_share_bps: Option<u16>,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct PriceInput {
    pub market_type: u8,
    pub selection: u8,
    pub line: i32,
    pub odds: u32,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct LegInput {
    pub market_type: u8,
    pub selection: u8,
    pub line: i32,
    pub min_odds: u32,
}

// ───────────────────────── accounts ─────────────────────────

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + Vault::INIT_SPACE, seeds = [VAULT_SEED], bump)]
    pub vault: Box<Account<'info, Vault>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = authority, seeds = [SHARES_SEED], bump, mint::decimals = 6, mint::authority = vault)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = authority, seeds = [VAULT_USDC_SEED], bump, token::mint = usdc_mint, token::authority = vault)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = authority)]
    pub vault: Box<Account<'info, Vault>>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    pub user: Signer<'info>,
    #[account(seeds = [VAULT_SEED], bump = vault.bump, has_one = usdc_mint)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub usdc_mint: Box<Account<'info, Mint>>,
    /// CHECK: PDA that is the mock USDC mint authority.
    #[account(seeds = [FAUCET_SEED], bump)]
    pub faucet_authority: UncheckedAccount<'info>,
    #[account(mut, token::mint = usdc_mint)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub user: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = share_mint, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_shares: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub user: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = share_mint, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub share_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = share_mint, token::authority = user)]
    pub user_shares: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(match_id: u64)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub oracle: Signer<'info>,
    #[account(seeds = [VAULT_SEED], bump = vault.bump, has_one = oracle)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(init, payer = oracle, space = 8 + Market::INIT_SPACE, seeds = [MARKET_SEED, &match_id.to_le_bytes()], bump)]
    pub market: Box<Account<'info, Market>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct OracleMarket<'info> {
    pub oracle: Signer<'info>,
    #[account(seeds = [VAULT_SEED], bump = vault.bump, has_one = oracle)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, seeds = [MARKET_SEED, &market.match_id.to_le_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
pub struct SettleMarket<'info> {
    pub oracle: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = oracle, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [MARKET_SEED, &market.match_id.to_le_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [MARKET_SEED, &market.match_id.to_le_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(init, payer = user, space = 8 + Bet::INIT_SPACE, seeds = [BET_SEED, user.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub bet: Box<Account<'info, Bet>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct PlaceParlay<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = user, space = 8 + Bet::INIT_SPACE, seeds = [BET_SEED, user.key().as_ref(), &nonce.to_le_bytes()], bump)]
    pub bet: Box<Account<'info, Bet>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = user)]
    pub user_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(address = bet.legs[0].market)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, seeds = [BET_SEED, bet.owner.as_ref(), &bet.nonce.to_le_bytes()], bump = bet.bump)]
    pub bet: Box<Account<'info, Bet>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = bet.owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleParlay<'info> {
    #[account(mut, seeds = [VAULT_SEED], bump = vault.bump, has_one = vault_token)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut)]
    pub vault_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [BET_SEED, bet.owner.as_ref(), &bet.nonce.to_le_bytes()], bump = bet.bump)]
    pub bet: Box<Account<'info, Bet>>,
    #[account(mut, token::mint = vault.usdc_mint, token::authority = bet.owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

// ───────────────────────── events / errors ─────────────────────────

#[event]
pub struct LpDeposited {
    pub user: Pubkey,
    pub assets: u64,
    pub shares: u64,
}

#[event]
pub struct LpWithdrawn {
    pub user: Pubkey,
    pub shares: u64,
    pub assets: u64,
    pub fee: u64,
    pub fee_bps: u16,
}

#[event]
pub struct BetPlaced {
    pub user: Pubkey,
    pub bet: Pubkey,
    pub match_id: u64,
    pub market_type: u8,
    pub selection: u8,
    pub line: i32,
    pub stake: u64,
    pub odds: u64,
    /// Match worst-case loss before / after this bet, and the red line at that moment.
    pub max_loss_before: u64,
    pub max_loss_after: u64,
    pub red_line: u64,
    /// Netting rebate granted on the profit part (bps) and the final booked payout.
    pub rebate_bps: u16,
    pub payout: u64,
}

#[event]
pub struct ParlayPlaced {
    pub user: Pubkey,
    pub bet: Pubkey,
    pub legs: u8,
    pub stake: u64,
    pub combined_odds: u64,
    pub payout: u64,
    /// Sum over legs of each match's worst-case loss before / after, and the tightest leg's red line.
    pub max_loss_before: u64,
    pub max_loss_after: u64,
    pub red_line: u64,
}

#[event]
pub struct MarketSettled {
    pub match_id: u64,
    pub home: u8,
    pub away: u8,
    pub house_pnl: i64,
    pub reserve_cover: u64,
    pub voided: bool,
}

#[event]
pub struct BetClaimed {
    pub bet: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub status: u8,
}

#[error_code]
pub enum GoalFiError {
    #[msg("Vault is paused")]
    Paused,
    #[msg("Amount too small")]
    AmountTooSmall,
    #[msg("Pool has no LP equity")]
    PoolInsolvent,
    #[msg("Not enough free (unlocked) liquidity")]
    InsufficientFreeLiquidity,
    #[msg("Invalid parameter")]
    InvalidParam,
    #[msg("Faucet disabled")]
    FaucetDisabled,
    #[msg("Market is settled or voided")]
    MarketFinal,
    #[msg("Market is not settled yet")]
    MarketNotFinal,
    #[msg("Betting is closed for this match")]
    MarketClosed,
    #[msg("Odds are stale; waiting for the next price update")]
    OddsStale,
    #[msg("Selection is not offered")]
    SelectionNotOffered,
    #[msg("Odds moved below your minimum")]
    OddsMoved,
    #[msg("Invalid line: only half-point lines are offered")]
    InvalidLine,
    #[msg("Invalid odds")]
    InvalidOdds,
    #[msg("This bet would push the match past its risk red line")]
    RedLineExceeded,
    #[msg("Parlay needs 2-5 legs with one market account each")]
    InvalidLegCount,
    #[msg("Parlay legs must be on different matches")]
    SameMatch,
    #[msg("Invalid market account")]
    InvalidMarketAccount,
    #[msg("Payout exceeds the parlay cap")]
    PayoutCapped,
    #[msg("Bet already settled")]
    AlreadyClaimed,
    #[msg("The match has not started yet, so it cannot be settled (void is still allowed)")]
    MarketNotStarted,
}
