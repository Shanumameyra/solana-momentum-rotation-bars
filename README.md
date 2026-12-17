# Solana Momentum Rotation — Hourly Bars Sprint

[![make.fun](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)
[![rank](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/Shanumameyra/solana-momentum-rotation-bars/rank.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)
[![reward](https://make.fun/badge/u-tidy-panda-57-1115-free-solana-e325f39e/Shanumameyra/solana-momentum-rotation-bars/reward.svg)](https://make.fun/bounty/u-tidy-panda-57-1115-free-solana-e325f39e)

Entry for the make.fun bounty **Free Solana Hourly Bars Sprint: 72h Net PnL (Top 10 Paid)**.

## Strategy

Selective momentum rotation over the 7-symbol hourly-bars universe:

- Every 6 bars, score each symbol by a blend of 6h/12h/24h returns.
- Hold only the top 3 symbols scoring above +0.4%, weighted by score and
  capped at the per-symbol weight limit.
- Scale total exposure by breadth (how many symbols are rising): mostly
  cash in a falling tape, up to ~90% invested when everything rises.
- Between rebalances, a 5% trailing stop and a 12h momentum-break exit
  cut losers early.

Deterministic and offline: no clock, no environment, no randomness, no
network. `vendor/makefun-bars.ts` is the kit's protocol shim.

## Local dev grade (one sample, not a guarantee)

Dev window (136 bars, falling tape): net PnL −575.68 USDC, max drawdown
7.62%, 55 trades, guardrails met; buy-and-hold baseline −869.34 USDC on
the same window. Final grading uses the fresh 72-hour window after the
deadline.
