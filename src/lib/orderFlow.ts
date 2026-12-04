import { finite, type MarketQuote } from "./market.ts";

export interface IntradayCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}
export interface IntradaySeries {
  symbol: string;
  candles: IntradayCandle[];
  previousClose: number | null;
  session: string | null;
  fetchedAt: string;
  cached: boolean;
  warning?: string;
}

export function normalizeIntraday(rows: { date: Date; open?: number | null; high?: number | null; low?: number | null; close?: number | null; volume?: number | null }[]) {
  const candles: IntradayCandle[] = [];
  for (const row of rows) {
    const { open, high, low, close, volume } = row;
    if (!finite(row.date.getTime()) || !finite(open) || !finite(high) || !finite(low) || !finite(close)) continue;
    if (Math.min(open, high, low, close) <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || high < low) continue;
    const minutes = row.date.getUTCHours() * 60 + row.date.getUTCMinutes();
    if (minutes < 225 || minutes >= 600) continue; // NSE regular session: 03:45-10:00 UTC.
    candles.push({ time: Math.floor(row.date.getTime() / 1000), open, high, low, close, volume: finite(volume) && volume >= 0 ? volume : null });
  }
  const sorted = [...new Map(candles.map((c) => [c.time, c])).values()].sort((a, b) => a.time - b.time);
  const session = sorted.length ? new Date(sorted[sorted.length - 1].time * 1000).toISOString().slice(0, 10) : null;
  const first = session ? sorted.findIndex((c) => new Date(c.time * 1000).toISOString().slice(0, 10) === session) : -1;
  return { session, previousClose: first > 0 ? sorted[first - 1].close : null, candles: first >= 0 ? sorted.slice(first) : [] };
}

export function filterFlowStocks(stocks: MarketQuote[], search: string, sector: string, direction: string, watchlist?: string[]) {
  const query = search.trim().toLowerCase();
  return stocks.filter((q) =>
    (!query || `${q.symbol} ${q.name}`.toLowerCase().includes(query)) &&
    (!sector || q.sector === sector) &&
    (!watchlist || watchlist.includes(q.symbol)) &&
    (direction === "all" || (finite(q.price) && finite(q.changePercent) &&
      (direction === "up" ? q.changePercent > 0 : direction === "down" ? q.changePercent < 0 : q.changePercent === 0)))
  ).sort((a, b) => {
    const av = finite(a.price) && finite(a.changePercent) ? Math.abs(a.changePercent) : -1;
    const bv = finite(b.price) && finite(b.changePercent) ? Math.abs(b.changePercent) : -1;
    return bv - av || a.symbol.localeCompare(b.symbol);
  });
}

export function intradayReturn(series: IntradaySeries, close: number) {
  return finite(series.previousClose) && series.previousClose > 0 ? (close / series.previousClose - 1) * 100 : null;
}
