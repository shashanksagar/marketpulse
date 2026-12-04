"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, ChartNoAxesCombined, Expand, Filter, Search, Star, X } from "lucide-react";
import { STOCK_SECTORS } from "@/data/fnoStocks";
import { decimal, finite, percent, price, ticker, type MarketData, type MarketQuote } from "@/lib/market";
import { filterFlowStocks, intradayReturn, type IntradaySeries } from "@/lib/orderFlow";
import AlgoDialog from "./algo/AlgoDialog";
import OrderFlowChart from "./OrderFlowChart";

const GREEN = "#76ff9c", RED = "#ff476e";
const tone = (q: MarketQuote) => !finite(q.price) || !finite(q.changePercent) || q.changePercent === 0 ? "flat" : q.changePercent > 0 ? "up" : "down";
const color = (q: MarketQuote) => tone(q) === "up" ? GREEN : tone(q) === "down" ? RED : "#84928c";

async function fetchSeries(symbols: string[], signal: AbortSignal) {
  const response = await fetch(`/api/order-flow?symbols=${encodeURIComponent(symbols.join(","))}`, { signal });
  if (!response.ok) throw new Error(`Intraday request failed (${response.status}).`);
  const payload: { series?: IntradaySeries[] } = await response.json();
  const series = payload.series;
  if (!Array.isArray(series) || series.length !== symbols.length || series.some((s) => !symbols.includes(s.symbol) || !Array.isArray(s.candles))) throw new Error("Invalid intraday response.");
  return Object.fromEntries(series.map((s) => [s.symbol, s]));
}

function Sparkline({ series }: { series?: IntradaySeries }) {
  const candles = series?.candles ?? [];
  if (candles.length < 2) return <span className="of-no-history">INTRADAY N/A</span>;
  const low = Math.min(...candles.map((c) => c.close)), high = Math.max(...candles.map((c) => c.close));
  const points = candles.map((c, i) => `${i / (candles.length - 1) * 160},${36 - (high === low ? 0.5 : (c.close - low) / (high - low)) * 30}`).join(" ");
  return <svg viewBox="0 0 160 42" className="of-sparkline" aria-label={`Observed intraday closes for ${series?.session}`}>
    <polyline points={`0,42 ${points} 160,42`} fill="currentColor" opacity=".09" />
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>;
}

function FlowGraph({ stocks, histories, highlighted, onHighlight, onSelect }: {
  stocks: MarketQuote[]; histories: Record<string, IntradaySeries>; highlighted: string | null;
  onHighlight: (symbol: string | null) => void; onSelect: (symbol: string) => void;
}) {
  const session = Object.values(histories).map((s) => s.session).filter((s): s is string => s !== null).sort().at(-1);
  const lines = stocks.flatMap((q) => {
    const s = histories[q.symbol];
    if (!s || s.session !== session || s.candles.length < 2 || !finite(s.previousClose) || s.previousClose <= 0) return [];
    return [{ q, s, values: s.candles.map((c) => ({ time: c.time, value: intradayReturn(s, c.close)! })) }];
  });
  const extent = Math.max(2, ...lines.flatMap((l) => l.values.map((p) => Math.abs(p.value)))) * 1.12;
  const y = (value: number) => 305 - value / extent * 265;
  const start = session ? Date.parse(`${session}T03:45:00Z`) / 1000 : 0;
  const x = (time: number) => 55 + (time - start) / (375 * 60) * 390;
  return <div className="of-flow-canvas">
    <svg viewBox="0 0 660 630" role="group" aria-label={`Observed five-minute returns from previous close. ${lines.length} stocks for ${session ?? "no available session"}.`}>
      <defs>
        <linearGradient id="of-positive" x1="0" y1="0" x2="0" y2="1"><stop stopColor={GREEN} stopOpacity=".09" /><stop offset="1" stopColor={GREEN} stopOpacity="0" /></linearGradient>
        <linearGradient id="of-negative" x1="0" y1="0" x2="0" y2="1"><stop stopColor={RED} stopOpacity="0" /><stop offset="1" stopColor={RED} stopOpacity=".09" /></linearGradient>
      </defs>
      <rect x="55" y="35" width="510" height="270" fill="url(#of-positive)" />
      <rect x="55" y="305" width="510" height="270" fill="url(#of-negative)" />
      {[-1, -.5, 0, .5, 1].map((n) => <g key={n}>
        <line x1="55" x2="565" y1={y(n * extent)} y2={y(n * extent)} stroke={n === 0 ? "#577165" : "#1c2a26"} strokeDasharray={n === 0 ? undefined : "2 6"} />
        <text x="45" y={y(n * extent) + 4} textAnchor="end" fill="#768c80" fontSize="10">{(n * extent).toFixed(1)}%</text>
      </g>)}
      {[0, 75, 150, 225, 300, 375].map((m) => <g key={m}>
        <line x1={55 + m / 375 * 390} x2={55 + m / 375 * 390} y1="35" y2="575" stroke="#17231f" />
        <text x={55 + m / 375 * 390} y="603" textAnchor="middle" fill="#768c80" fontSize="10">{`${Math.floor((555 + m) / 60)}`.padStart(2, "0")}:{`${(555 + m) % 60}`.padStart(2, "0")}</text>
      </g>)}
      <text x="500" y="20" textAnchor="middle" fill="#8da398" fontSize="9">RETURN</text>
      <text x="500" y="32" textAnchor="middle" fill="#8da398" fontSize="9">DISTRIBUTION</text>
      <line x1="465" x2="465" y1="38" y2="575" stroke="#638c72" />
      {lines.map(({ q, values }) => {
        const last = values[values.length - 1], selected = highlighted === q.symbol;
        const path = values.map((p, i) => `${i ? "L" : "M"}${x(p.time).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
        const opacity = highlighted ? selected ? 1 : .12 : .5;
        return <g key={q.symbol} style={{ color: color(q) }} opacity={opacity}>
          <path d={path} fill="none" stroke="currentColor" strokeWidth={selected ? 2.7 : 1} />
          <path d={`M${x(last.time)},${y(last.value)} L465,${y(last.value)}`} fill="none" stroke="currentColor" strokeDasharray="2 4" opacity=".5" />
          <rect x="466" y={y(last.value) - 1.5} width={Math.max(3, Math.abs(last.value) / extent * 90)} height="3" fill="currentColor" />
          <path d={`M565,${y(last.value)} C595,${y(last.value)} 610,${y(last.value) * .8 + 60} 645,${y(last.value) * .8 + 60}`} fill="none" stroke="currentColor" opacity=".55" />
          <circle cx={x(last.time)} cy={y(last.value)} r={selected ? 4 : 2} fill="currentColor" />
          {selected && <text x="62" y="21" fill="currentColor" fontSize="12">{ticker(q.symbol)} {percent(last.value)}</text>}
          <path d={path} fill="none" stroke="transparent" strokeWidth="12" pointerEvents="stroke" role="button" tabIndex={0} aria-label={`Open ${ticker(q.symbol)} intraday details`}
            onMouseEnter={() => onHighlight(q.symbol)} onMouseLeave={() => onHighlight(null)} onFocus={() => onHighlight(q.symbol)} onBlur={() => onHighlight(null)}
            onClick={() => onSelect(q.symbol)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(q.symbol); } }} />
        </g>;
      })}
    </svg>
    {!lines.length && <div className="of-flow-empty"><ChartNoAxesCombined size={28} /><strong>Waiting for observed intraday data</strong><span>Flow lines need 5-minute candles and a previous close.<br />No synthetic paths are drawn.</span></div>}
    <div className="of-flow-caption"><span>{lines.length} / {stocks.length} plotted · {session ?? "Session N/A"}</span><span>09:15-15:30 IST · 5m</span></div>
  </div>;
}

export default function OrderFlow({ data, watchlist, onToggleWatch, onPaperTrade }: {
  data: MarketData; watchlist: string[]; onToggleWatch: (symbol: string) => void; onPaperTrade: (symbol: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [sector, setSector] = useState("");
  const [direction, setDirection] = useState("all");
  const [watchOnly, setWatchOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [mobileView, setMobileView] = useState("tiles");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [histories, setHistories] = useState<Record<string, IntradaySeries>>({});
  const [loadingSymbols, setLoadingSymbols] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState<{ symbol: string; message: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const [fullscreenError, setFullscreenError] = useState("");
  const filtered = useMemo(() => filterFlowStocks(data.stocks, search, sector, direction, watchOnly ? watchlist : undefined), [data.stocks, search, sector, direction, watchOnly, watchlist]);
  const pages = Math.max(1, Math.ceil(filtered.length / 24));
  const currentPage = Math.min(page, pages - 1);
  const visible = filtered.slice(currentPage * 24, (currentPage + 1) * 24);
  const grouped = ["up", "down", "flat"].flatMap((direction) => visible.filter((q) => tone(q) === direction));
  const symbols = visible.map((q) => q.symbol).sort().join(",");
  const loading = Boolean(symbols && loadingSymbols === symbols);
  const detail = data.stocks.find((q) => q.symbol === selected);
  const known = filtered.filter((q) => finite(q.price) && finite(q.changePercent));
  const up = known.filter((q) => q.changePercent! > 0), down = known.filter((q) => q.changePercent! < 0);
  const leaders = [...up.slice(0, 3), ...down.slice(0, 3)];
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (!symbols) return;
      setLoadingSymbols(symbols);
      setError("");
      const list = symbols.split(",");
      try {
        for (let i = 0; i < list.length; i += 12) {
          const result = await fetchSeries(list.slice(i, i + 12), controller.signal);
          if (!controller.signal.aborted) setHistories((previous) => ({ ...previous, ...result }));
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          console.error("[order-flow] Could not load flow histories", e);
          setError("Intraday request failed. Last observed charts retained; retry to reconnect.");
        }
      } finally { if (!controller.signal.aborted) setLoadingSymbols(null); }
    }
    void load();
    const timer = setInterval(() => { void load(); }, 5 * 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [symbols, refresh]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const symbol = selected;
    async function loadDetail() {
      try {
        const result = await fetchSeries([symbol], controller.signal);
        if (!controller.signal.aborted) {
          setHistories((previous) => ({ ...previous, ...result }));
          setDetailError(null);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          console.error("[order-flow] Detail history request failed", e);
          setDetailError({ symbol, message: "Selected stock intraday request failed. Close this dialog and retry intraday to reconnect." });
        }
      }
    }
    void loadDetail();
    return () => controller.abort();
  }, [selected, refresh]);

  function reset() { setSearch(""); setSector(""); setDirection("all"); setWatchOnly(false); setPage(0); }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (panel.current?.requestFullscreen) await panel.current.requestFullscreen();
      else throw new Error("Fullscreen is not supported");
      setFullscreenError("");
    } catch (e) {
      console.warn("[order-flow] Fullscreen unavailable", e);
      setFullscreenError("Fullscreen is unavailable in this browser; the responsive terminal remains usable.");
    }
  }
  const unavailable = visible.filter((q) => histories[q.symbol]?.warning).length;
  return <section ref={panel} className="of-terminal" aria-label="Order Flow terminal" id="order-flow">
    <header className="of-header">
      <div className="of-title"><span className="of-brand-icon"><Activity size={19} /></span><div><h2>ORDER FLOW <span>TERMINAL</span></h2><p>NSE EQUITIES / OBSERVED MARKET MAP</p></div></div>
      <div className="of-header-actions"><span className="of-delayed"><i /> DELAYED / LAST SESSION</span><button onClick={() => setRefresh((n) => n + 1)} disabled={loading}>{loading ? "Loading..." : "Retry intraday"}</button><button onClick={toggleFullscreen} aria-label="Toggle terminal fullscreen"><Expand size={15} /></button></div>
    </header>
    <div className="of-toolbar">
      <label className="of-search"><Search size={14} /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder={`Search ${data.stocks.length} stocks`} aria-label="Search Order Flow stocks" /><kbd>/ NSE</kbd></label>
      <label className="of-select"><Filter size={12} /><select aria-label="Order Flow sector" value={sector} onChange={(e) => { setSector(e.target.value); setPage(0); }}><option value="">All sectors</option>{STOCK_SECTORS.map((s) => <option key={s}>{s}</option>)}</select></label>
      <select aria-label="Order Flow direction" value={direction} onChange={(e) => { setDirection(e.target.value); setPage(0); }}><option value="all">All directions</option><option value="up">Advancing</option><option value="down">Declining</option><option value="flat">Unchanged</option></select>
      <button className={watchOnly ? "of-active" : ""} aria-pressed={watchOnly} onClick={() => { setWatchOnly(!watchOnly); setPage(0); }}><Star size={13} /> Watchlist</button>
      <button onClick={reset}>Reset</button>
      <span className="of-universe">{filtered.length} STOCKS</span>
    </div>
    <div className="of-notice">PRICE-FLOW VISUALIZATION, NOT EXCHANGE ORDER FLOW · 5-minute public candles where available. OI, order book and volume-at-price: N/A. Signals are price/volume proxies, not actual derivatives buildup.</div>
    {(error || fullscreenError || unavailable > 0) && <div role="status" className="of-warning">{error || fullscreenError || `${unavailable} of ${visible.length} visible stocks have unavailable or retained intraday data. Open a stock for status.`}</div>}
    <div className="of-breadth">
      <div><span className="of-live-dot" /> MARKET BREADTH <small>FILTERED UNIVERSE</small></div>
      <span className="of-up"><ArrowUpRight size={14} /> ADVANCING <strong>{up.length}</strong></span>
      <span className="of-down"><ArrowDownRight size={14} /> DECLINING <strong>{down.length}</strong></span>
      <span>FLAT <strong>{known.length - up.length - down.length}</strong> / N/A <strong>{filtered.length - known.length}</strong></span>
      <div className="of-breadth-track"><i style={{ width: `${known.length ? up.length / known.length * 100 : 0}%` }} /><b style={{ width: `${known.length ? down.length / known.length * 100 : 0}%` }} /></div>
    </div>
    <nav className="of-mobile-tabs" aria-label="Terminal panels">{[["tiles", "Stock map"], ["flow", "Flow chart"], ["leaders", "Top movers"]].map(([value, label]) => <button key={value} aria-pressed={mobileView === value} onClick={() => setMobileView(value)}>{label}</button>)}</nav>
    <div className="of-workspace" data-mobile-view={mobileView}>
      <section className="of-flow-panel"><div className="of-panel-heading"><h3>INTRADAY FLOW</h3><span>{loading ? "FETCHING OBSERVATIONS" : "RETURN VS PREVIOUS CLOSE"}</span></div><FlowGraph stocks={visible} histories={histories} highlighted={highlighted} onHighlight={setHighlighted} onSelect={setSelected} /><p className="of-panel-note">Hover a line or tile to isolate a stock. Click to inspect. Distribution bars encode returns, not traded volume. Only the latest available session is plotted.</p></section>
      <section className="of-map-panel" aria-label="Stock map">
        <div className="of-panel-heading"><h3>STOCK MAP</h3><span>RANKED BY ABS. % MOVE</span></div>
        {!visible.length && <div className="of-empty"><Search size={24} /><strong>No matching stocks</strong><button onClick={reset}>Clear filters</button></div>}
        <div className="of-stock-grid">{grouped.map((q) => <div key={q.symbol} className={`of-stock of-${tone(q)} ${highlighted === q.symbol ? "of-highlighted" : ""}`} onMouseEnter={() => setHighlighted(q.symbol)} onMouseLeave={() => setHighlighted(null)}>
          <button className="of-stock-main" onClick={() => setSelected(q.symbol)} onFocus={() => setHighlighted(q.symbol)} onBlur={() => setHighlighted(null)} aria-label={`Open ${ticker(q.symbol)} details`}>
            <div className="of-stock-top"><strong>{ticker(q.symbol)}</strong><span>{String(currentPage * 24 + visible.indexOf(q) + 1).padStart(2, "0")}</span></div>
            <b className="of-stock-change">{percent(q.changePercent)}</b><span className="of-signal">{q.signal ?? "SIGNAL N/A"}{q.signal && " *"}</span>
            <Sparkline series={histories[q.symbol]} />
            <div className="of-stock-bottom"><span>{price(q.price)}</span><span>{q.cached ? "CACHED" : q.asOf ?? "N/A"}</span></div>
          </button>
          <button className="of-star" aria-label={`${watchlist.includes(q.symbol) ? "Remove" : "Add"} ${ticker(q.symbol)} ${watchlist.includes(q.symbol) ? "from" : "to"} watchlist`} aria-pressed={watchlist.includes(q.symbol)} onClick={() => onToggleWatch(q.symbol)}><Star size={11} fill={watchlist.includes(q.symbol) ? "currentColor" : "none"} /></button>
        </div>)}</div>
        <div className="of-pagination"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><span>{currentPage + 1} / {pages}</span><button disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></div>
      </section>
      <aside className="of-leaders-panel"><div className="of-panel-heading"><h3>TOP MOVERS</h3><span>PRICE CHANGE</span></div>{!leaders.length && <p className="of-panel-note">N/A - no advancing or declining observations match your filters.</p>}
        {leaders.map((q) => <button key={q.symbol} className={`of-leader of-${tone(q)}`} onClick={() => setSelected(q.symbol)} onMouseEnter={() => setHighlighted(q.symbol)} onMouseLeave={() => setHighlighted(null)}>
          <div className="of-leader-name"><span>{ticker(q.symbol).slice(0, 2)}</span><div><strong>{ticker(q.symbol)}</strong><small>{q.sector}</small></div></div>
          <span className="of-direction">{tone(q) === "up" ? "ADVANCING" : "DECLINING"}<span>#{(tone(q) === "up" ? up : down).findIndex((s) => s.symbol === q.symbol) + 1}</span></span>
          <b className="of-leader-change">{percent(q.changePercent)}</b><span className="of-leader-price">{price(q.price)} <small>{q.cached ? "CACHED" : q.asOf ?? "N/A"}</small></span>
          <div className="of-leader-range"><span>DAY LOW <b>{price(q.dayLow)}</b></span><span>DAY HIGH <b>{price(q.dayHigh)}</b></span></div>
          <div className="of-range"><i style={{ left: `${(q.rangePosition ?? .5) * 100}%`, visibility: q.rangePosition === null ? "hidden" : "visible" }} /></div>
        </button>)}
      </aside>
    </div>
    <footer className="of-footer"><span><i /> PUBLIC YAHOO FINANCE · 5M INTRADAY / DELAYED QUOTES</span><span>* MODELED SIGNALS · NOT INVESTMENT ADVICE</span></footer>
    {detail && <AlgoDialog title={`${ticker(detail.symbol)} / Stock detail`} onClose={() => setSelected(null)}>
      <div className={`of-detail of-${tone(detail)}`}>
        <div className="of-detail-heading"><div><h3>{detail.name}</h3><p>NSE / {detail.sector} / {detail.asOf ?? "Session N/A"}</p></div><span>{percent(detail.changePercent)}</span></div>
        <strong className="of-detail-price">{price(detail.price)}</strong>
        <div className="of-detail-stats">{[["OPEN", price(detail.open)], ["DAY HIGH", price(detail.dayHigh)], ["DAY LOW", price(detail.dayLow)], ["VOLUME", decimal(detail.volume, 0)], ["REL. VOLUME", decimal(detail.volumeRatio, 2, "x")], ["SIGNAL (PROXY)", detail.signal ?? "N/A"], ["OPEN INTEREST", "N/A"], ["VOLUME AT PRICE", "N/A"]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        <p className="of-detail-status" role="status">{detailError?.symbol === detail.symbol ? detailError.message : histories[detail.symbol]?.warning ?? (histories[detail.symbol] ? `Observed 5m session: ${histories[detail.symbol].session}. ${histories[detail.symbol].cached ? "Cached observations." : "Public delayed data."}` : "Requesting public intraday observations...")} Quote and intraday session dates may differ.</p>
        <OrderFlowChart series={histories[detail.symbol]} error={detailError?.symbol === detail.symbol ? detailError.message : undefined} />
        <p className="of-panel-note">5-minute candles + bar volume. Pan / zoom / crosshair. Times in IST. No inferred OI, support zones, or volume profiles.</p>
        <div className="of-detail-actions"><button onClick={() => onToggleWatch(detail.symbol)}><Star size={14} />{watchlist.includes(detail.symbol) ? "Unwatch" : "Watch stock"}</button><button onClick={() => { onPaperTrade(detail.symbol); setSelected(null); }}>Paper trade / Backtest</button><button onClick={() => setSelected(null)} aria-label="Close stock detail"><X size={14} /> Close</button></div>
      </div>
    </AlgoDialog>}
  </section>;
}
