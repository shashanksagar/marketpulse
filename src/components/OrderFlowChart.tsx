"use client";

import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, HistogramSeries, createChart, type UTCTimestamp } from "lightweight-charts";
import { price } from "@/lib/market";
import type { IntradaySeries } from "@/lib/orderFlow";

export default function OrderFlowChart({ series, error }: { series?: IntradaySeries; error?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || !series?.candles.length) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#080d10" }, textColor: "#82958e", fontSize: 10, attributionLogo: false },
      grid: { vertLines: { color: "#15211d" }, horzLines: { color: "#15211d" } },
      rightPriceScale: { borderColor: "#293d34", scaleMargins: { top: 0.1, bottom: 0.25 } },
      timeScale: {
        timeVisible: true, secondsVisible: false, borderColor: "#293d34",
        tickMarkFormatter: (time: number | string | { year: number; month: number; day: number }) => typeof time === "number"
          ? new Date(time * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }) : String(time),
      },
      localization: {
        priceFormatter: price,
        timeFormatter: (time: number | string | { year: number; month: number; day: number }) => typeof time === "number"
          ? new Date(time * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }) : String(time),
      },
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: "#70ff99", downColor: "#ff476e", wickUpColor: "#70ff99", wickDownColor: "#ff476e", borderVisible: false });
    candles.setData(series.candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "", lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
    volume.setData(series.candles.flatMap((c) => c.volume === null ? [] : [{ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "#70ff9940" : "#ff476e40" }]));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [series]);
  return <div className="of-detail-chart">
    <div ref={ref} className="h-full w-full" data-testid="intraday-chart" />
    {!series?.candles.length && <p role="status" className="of-chart-empty">{error ?? (series ? "N/A - intraday history unavailable" : "Loading observed 5-minute candles...")}</p>}
  </div>;
}
