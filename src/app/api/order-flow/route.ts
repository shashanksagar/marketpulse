import { INSTRUMENTS, type Instrument } from "@/lib/market";
import { getIntradayData } from "@/lib/marketData/service";
import type { IntradaySeries } from "@/lib/orderFlow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const symbols = [...new Set((new URL(request.url).searchParams.get("symbols") ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length || symbols.length > 12) return Response.json({ error: "Request between 1 and 12 configured symbols." }, { status: 400 });
  const instruments: Instrument[] = [];
  for (const symbol of symbols) {
    const instrument = INSTRUMENTS.find((i) => i.symbol === symbol);
    if (!instrument) return Response.json({ error: `Unsupported NSE symbol: ${symbol}` }, { status: 400 });
    instruments.push(instrument);
  }
  try {
    const series: IntradaySeries[] = [];
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(3, instruments.length) }, async () => {
      while (cursor < instruments.length) {
        series.push(await getIntradayData(instruments[cursor++]));
      }
    }));
    return Response.json({ series }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[order-flow] Intraday request failed", error);
    return Response.json({ error: "Intraday data request failed." }, { status: 503 });
  }
}
