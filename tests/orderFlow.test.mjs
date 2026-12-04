import assert from "node:assert/strict";
import test from "node:test";
import { INSTRUMENTS, normalizeQuote } from "../src/lib/market.ts";
import { filterFlowStocks, intradayReturn, normalizeIntraday } from "../src/lib/orderFlow.ts";

const row = (date, close = 101, volume = 100) => ({ date: new Date(date), open: 100, high: 105, low: 98, close, volume });

test("intraday normalization selects latest regular NSE session and prior session close, never range-start metadata", () => {
  const last = row("2026-12-03T09:55:00Z", 103);
  const first = row("2026-12-04T03:45:00Z", 104);
  const result = normalizeIntraday([
    row("2026-12-04T04:00:00Z", 105), last, first,
    row("2026-12-03T10:00:00Z", 99),
    row("2026-12-04T03:40:00Z", 99), first,
  ]);
  assert.equal(result.session, "2026-12-04");
  assert.equal(result.previousClose, 103);
  assert.deepEqual(result.candles.map((c) => c.close), [104, 105]);
  assert.ok(result.candles[0].time < result.candles[1].time);
  assert.equal(intradayReturn({ ...result }, 103), 0);
});

test("invalid OHLC is excluded and missing volume stays null rather than fabricated zero", () => {
  const result = normalizeIntraday([
    row("invalid"),
    row("2026-12-04T03:45:00Z", Infinity),
    { ...row("2026-12-04T03:50:00Z"), low: 102 },
    row("2026-12-04T03:55:00Z", -1),
    row("2026-12-04T04:00:00Z", 102, null),
    row("2026-12-04T04:05:00Z", 103, 0),
  ]);
  assert.equal(result.candles.length, 2);
  assert.equal(result.candles[0].volume, null);
  assert.equal(result.candles[1].volume, 0);
  assert.equal(result.previousClose, null);
  assert.equal(intradayReturn(result, 102), null);
  assert.deepEqual(normalizeIntraday([]), { session: null, previousClose: null, candles: [] });
});

test("stock map composes search, direction, sector and watchlist while sorting missing observations last", () => {
  const instruments = INSTRUMENTS.filter((i) => i.sector === "Banking").slice(0, 3);
  const make = (i, change) => normalizeQuote(i, { symbol: i.symbol, regularMarketPrice: 100, regularMarketChangePercent: change });
  const stocks = [make(instruments[0], 2), make(instruments[1], -4), normalizeQuote(instruments[2])];
  assert.deepEqual(filterFlowStocks(stocks, "", "", "all").map((q) => q.symbol), [instruments[1].symbol, instruments[0].symbol, instruments[2].symbol]);
  assert.equal(filterFlowStocks(stocks, "", "Banking", "down", [instruments[1].symbol]).length, 1);
  assert.equal(filterFlowStocks(stocks, instruments[0].name, "", "up").length, 1);
  assert.equal(filterFlowStocks(stocks, "", "", "up", []).length, 0);
  assert.equal(filterFlowStocks(stocks, "", "", "flat").length, 0);
});
