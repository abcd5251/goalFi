// GoalFiVault V6.3 deployment (Base Sepolia)
export const VAULT_ADDRESS = "0x638cD4968CF8C97Af542b04cF56245b296B35F20" as `0x${string}`;
export const USDC_ADDRESS = "0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C" as `0x${string}`;
export const PARLAY_NFT_ADDRESS = "0x4535f62478C0298cF92ff059c844210c1c5DDE5e" as `0x${string}`;

// Token / staking / rewards contracts (Base Sepolia)
export const GOAL_ADDRESS = "0xd95a0C2F9220C5422632161dB814f8D2cD292a47" as `0x${string}`;
// Redeployed 2026-11-18 (goalfi-contracts #56): top-ups are prorated by time left, setVault is
// one-time. Locks made on the old contract (0x4Bdd97dd…2974) stay there and no longer show here.
export const VEGOAL_ADDRESS = "0x50AfD65073242956DFc05a7E0787c10a436D02cc" as `0x${string}`;
export const ESGOAL_ADDRESS = "0xBa905baC7EB7671d9B86b36bd857D72F15FdD735" as `0x${string}`;
export const ESGOAL_VESTER_ADDRESS = "0x1D85028b843B189F2BF98689290025853926c9fe" as `0x${string}`;
export const SUBLEDGER_A_ADDRESS = "0x2f82873F7C10d9b089A21eD52C84020f5e546fA2" as `0x${string}`;

/**
 * Router that swaps USDC ↔ $GOAL, backing the token card's Buy / Sell buttons.
 *
 * Base Sepolia SwapRouter02 used by the deployed GOAL/USDC pool.
 * §5.2 lists "initial DEX liquidity" as the distribution path and §5.10 funds buybacks
 * from settlement fees, so acquiring $GOAL means trading it on a DEX, and that needs a
 * router address the protocol does not own. Until one is configured the Buy / Sell
 * buttons render in the design's disabled treatment rather than pointing at nothing.
 *
 * Wiring it up: set `VITE_GOAL_ROUTER_ADDRESS` and add the router ABI under
 * `src/data/abis/`. `useGoalMarket` is the single consumer.
 */
export const GOAL_ROUTER_ADDRESS = (import.meta.env.VITE_GOAL_ROUTER_ADDRESS || "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4") as
  | `0x${string}`
  | "";

/** Live Base Sepolia $GOAL/USDC pool fee tier. */
export const GOAL_POOL_FEE = 3000;

/** Whether a $GOAL router is configured, i.e. whether Buy / Sell can do anything. */
export const isGoalMarketEnabled = (): boolean => /^0x[0-9a-fA-F]{40}$/.test(GOAL_ROUTER_ADDRESS);

export const USDC_DECIMALS = 6;
/** $GOAL and esGOAL are both 18-decimal (verified on-chain against Base Sepolia). */
export const GOAL_DECIMALS = 18;

/**
 * Uniswap V3 QuoterV2 on Base Sepolia — the same deployment as the SwapRouter02 the risk
 * engine returns in `/vault/goal-swap-tx`. Used to show price impact before a trade, never
 * to build one.
 */
export const UNISWAP_QUOTER_V2_ADDRESS = "0xC5290058841028F1614F3A6F0F5816cAd0df5E27" as `0x${string}`;
export const VAULT_CHAIN_ID = 84532;

/**
 * `isRealApy` is gone with the "EST. APY" tile it gated. APR spec §1 retires that single
 * generic figure in favour of Platform APR (`/vault/platform-apr`) and Your APR
 * (`/vault/your-apr`), and each of those states its own basis and its own unavailable reason —
 * so there is no longer one number whose truthiness has to be guessed from `> 0`.
 */

/** Backend base URL. Defaults to the same-origin proxy used by Vercel and EC2. */
export const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || "/matches";
