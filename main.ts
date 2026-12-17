// Selective momentum rotation for the Solana hourly-bars replay.
//
// The final window is only 72 hourly bars, so the bot must be in the market
// when the tape rises and mostly in cash when it falls. Every few bars it
// scores each symbol by a blend of 6h/12h/24h returns, holds only the
// positive scorers (best first, weight capped per symbol), and scales total
// exposure by breadth -- how many symbols are rising at all. Between
// rebalances a trailing stop and a momentum-break exit cut losers early.
// Deterministic: no clock, no environment, no randomness.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const REBALANCE_EVERY = 6; // bars between portfolio rebalances
const MAX_HOLDINGS = 3; // top positive scorers held at once
const TRAIL_STOP = 0.05; // exit after a 5% fall from the peak close held
const BREAK_RET = -0.025; // exit when the 12h return breaks below -2.5%
const SLIPPAGE_BPS = 150;
const MIN_TRADE_FRAC = 0.02; // ignore rebalances smaller than 2% of equity
const SCORE_MIN = 0.004; // only hold symbols scoring above +0.4%

const history = new Map<string, number[]>(); // symbol -> closes
const peak = new Map<string, number>(); // symbol -> highest close while held

function ret(closes: number[], bars: number): number | null {
  if (closes.length <= bars || closes[closes.length - 1 - bars] === 0) return null;
  return closes[closes.length - 1] / closes[closes.length - 1 - bars] - 1;
}

function score(closes: number[]): number | null {
  let num = 0;
  let den = 0;
  for (const [bars, weight] of [[6, 0.5], [12, 0.3], [24, 0.2]] as const) {
    const r = ret(closes, bars);
    if (r !== null) {
      num += r * weight;
      den += weight;
    }
  }
  return den === 0 ? null : num / den;
}

await runBars({
  onBatch(state) {
    const symbols = state.hello.symbols.map((s) => s.symbol);
    for (const sym of symbols) {
      const c = state.close(sym);
      if (c !== null) {
        const closes = history.get(sym) ?? [];
        closes.push(Number(c));
        history.set(sym, closes);
        if (state.positions.has(sym)) {
          peak.set(sym, Math.max(peak.get(sym) ?? Number(c), Number(c)));
        }
      }
    }
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];
    const { caps, fees } = state.hello;
    const minNotional = BigInt(fees.min_notional_quote_units);
    const equity = state.equity;
    if (equity <= 0n) return [];

    // Exits first: trailing stop and momentum break, checked every bar.
    const exiting = new Set<string>();
    for (const [sym, holding] of state.positions) {
      const closes = history.get(sym) ?? [];
      if (closes.length === 0) continue;
      const last = closes[closes.length - 1];
      const r12 = ret(closes, 12);
      const pk = peak.get(sym) ?? last;
      if ((pk > 0 && last < pk * (1 - TRAIL_STOP)) || (r12 !== null && r12 < BREAK_RET)) {
        orders.push({ side: 'sell', symbol: sym, qty: holding.qty, max_slippage_bps: SLIPPAGE_BPS });
        exiting.add(sym);
        peak.delete(sym);
      }
    }

    // Rebalance on cadence (and whenever flat, to get invested).
    if (state.seq % REBALANCE_EVERY !== 0 && state.positions.size > 0) return orders;
    const scored: Array<[number, string]> = [];
    for (const sym of symbols) {
      const closes = history.get(sym) ?? [];
      const s = score(closes);
      if (s !== null && closes.length > 0) scored.push([s, sym]);
    }
    if (scored.length === 0) return orders;
    scored.sort((a, b) => b[0] - a[0]);
    const positive = scored.filter(([s]) => s > SCORE_MIN).slice(0, MAX_HOLDINGS);
    const breadth = scored.filter(([s]) => s > SCORE_MIN).length / scored.length;
    const exposure = positive.length > 0 ? 0.3 + 0.6 * breadth : 0;
    const maxWeight = caps.max_weight_bps / 10000;

    const target = new Map<string, number>();
    if (positive.length > 0) {
      const totalScore = positive.reduce((acc, [s]) => acc + s, 0);
      for (const [s, sym] of positive) {
        const w = totalScore > 0 ? exposure * (s / totalScore) : exposure / positive.length;
        target.set(sym, Math.min(w, maxWeight));
      }
    }

    for (const [sym, holding] of state.positions) {
      if (!target.has(sym) && !exiting.has(sym)) {
        orders.push({ side: 'sell', symbol: sym, qty: holding.qty, max_slippage_bps: SLIPPAGE_BPS });
        exiting.add(sym);
        peak.delete(sym);
      }
    }

    let cash = state.cash;
    const fracTrade = BigInt(Math.floor(Number(equity) * MIN_TRADE_FRAC));
    const minTrade = fracTrade > minNotional ? fracTrade : minNotional;
    for (const [sym, w] of target) {
      const want = BigInt(Math.floor(Number(equity) * w));
      let have = 0n;
      const held = state.positions.get(sym);
      if (held && !exiting.has(sym)) have = state.value(sym, held.qty);
      const delta = want - have;
      if (delta < minTrade) continue;
      const room = state.weightRoom(sym);
      let spend = delta < cash ? delta : cash;
      if (spend > room) spend = room;
      if (spend < minNotional) continue;
      orders.push({ side: 'buy', symbol: sym, notional_quote_units: spend, max_slippage_bps: SLIPPAGE_BPS });
      cash -= spend;
      const closes = history.get(sym) ?? [];
      if (closes.length > 0) {
        peak.set(sym, Math.max(peak.get(sym) ?? closes[closes.length - 1], closes[closes.length - 1]));
      }
    }

    return orders.slice(0, caps.max_orders_per_bar);
  },
});
