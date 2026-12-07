# Profile Goal Token Design QA

final result: passed

## Comparison target

- Source visual truth: Figma file `W3kRnfmpT6HyOJckHlOpFt`, nodes `2892:5718`, `2892:5760`, `2892:5790`, `2371:10082`, and `2925:6077` (Figma MCP inline captures; the connector did not emit filesystem paths).
- Implementation screenshot: BrowserOS inline captures from page 200 at `http://127.0.0.1:4174/playground` (the browser connector did not emit a filesystem path).
- Viewport: 390 × 844 CSS px, device scale factor 1.
- Source pixels: card states 359 × 246 or their Figma component bounds; claim sheets 390 × 477 and 390 × 370.
- Implementation pixels: focused card 358 × 236; claim sheets 390 × 477 and 390 × 370. No density normalization was needed.
- States: unpublished/empty, actively vesting, fully vested, early-claim confirmation, and fully-vested confirmation.

## Full-view comparison evidence

- The rendered Profile-sized preview used the production `RewardsCard`, `ClaimEsGoalSheet`, shared Goal tokens, and live click handlers at the same mobile width as the Figma frames.
- The Profile route itself was also opened in BrowserOS. It correctly enforced the existing signed-out auth gate, so the state preview route was used to exercise wallet-dependent states without bypassing production authentication.
- No horizontal overflow was present at 390px. Both sheets measured exactly the Figma frame heights after the final pass.

## Focused region comparison evidence

- Typography: Oxanium family, 12px uppercase heading, 28px token value, 14px metadata, 20px bold claim values, and 16px bold actions match the specified Figma styles.
- Spacing and layout: 12px card padding, 10px radius, 10px progress track, 12px action gap, 54px sheet actions, and state-specific 477px/370px sheets were verified from rendered geometry.
- Colors and tokens: primary `#F1F9FF`, secondary `#9FBAD4`, green `#00E676`, lime `#D4FF00`, warning `#FF9500`, red `#EA1955`, disabled `#4F545F`, and base `#071019` match the source.
- Image/icon fidelity: existing Phosphor info/warning glyphs match the design-system icon family; no placeholder imagery or hand-authored SVG was introduced.
- Copy/content: labels, day counters, progress copy, burn warning, and claim actions match the supplied states. `$Goal` is retained as the receive unit because the contract transfers GOAL, even though the Figma sample says `esGoal`.

## Comparison history

1. First browser pass found two P2 issues: active vesting incorrectly retained the progress caption, and the nested Rewards layout added 12px of horizontal inset. The caption was made state-specific and the token card was expanded to the full 358px production width. Post-fix browser geometry: 358px card width with 12px internal padding.
2. Second browser pass found two P2 sheet issues: claim values used compact 14px typography and the state sheets did not preserve the Figma heights. A claim-only 20px bold summary treatment and state-specific minimum heights were added. Post-fix browser geometry: early claim 390 × 477; fully vested claim 390 × 370.
3. Final pass found no actionable P0/P1/P2 differences.

## Interaction and accessibility checks

- Empty claim is disabled; Continue vesting remains available.
- Active Claim now opens the burn-warning sheet with receive/burn quotes.
- Fully vested Claim Now opens the no-burn sheet.
- Confirm uses `cashOutInstant` only before maturity and `claimPosition(id)` at 100% vesting.
- Close, Cancel, and backdrop dismissal remain wired through the shared dialog.
- Buttons remain semantic and keyboard reachable, the sheet exposes `role="dialog"` and `aria-modal="true"`, and visible focus behavior remains inherited from the shared controls.
- Browser runtime errors checked after all interactions: none.

## Findings

- P0: none.
- P1: none.
- P2: none.
- P3: the production token tab remains wallet-gated by design; representative deterministic values are available on the existing Playground route for visual regression checks.
