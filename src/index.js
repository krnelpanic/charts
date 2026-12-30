const WORKER_VER = 9;
const YH_SYM = { "XAU/USD": "GC=F", "XAG/USD": "SI=F" };
const toYahooSym = (s) => YH_SYM[s] || (/^[A-Z0-9]+\/[A-Z0-9]+$/i.test(s) ? s.replace("/", "") + "=X" : s);
const EX_PREF = [["bf","BF:"],["byp","BYBITP:"],["by","BYBIT:"],["okxp","OKXP:"],["okx","OKX:"],["hl","HL:"],["bgp","BITGETP:"],["bg","BITGET:"],["der","DERIBIT:"]];
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept": "application/json" };
const N_ = (v) => v == null || typeof v !== "number" || !Number.isFinite(v);
const dec = (v) => (Math.abs(v) < 1 ? 5 : Math.abs(v) < 10 ? 4 : 2);
const fmtP = (v) => Number(v).toFixed(dec(v));
const lbl = (s) => { const p = parseSymEx(s); return p.ex === "t" ? s : p.coin; };

const mSma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length).fill(null);
  let s = 0, bad = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) bad++; else s += v;
    if (i >= n) { const old = a[i - n]; if (N_(old)) bad--; else s -= old; }
    if (i >= n - 1 && bad === 0) out[i] = s / n;
  }
  return out;
};
const mEma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const k = 2 / (n + 1), out = new Array(a.length);
  let e = null, c = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) { out[i] = null; continue; }
    c++; e = e == null ? v : v * k + e * (1 - k);
    out[i] = c < n ? null : e;
  }
  return out;
};
const mRma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length);
  let e = null, c = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) { out[i] = null; continue; }
    c++; e = e == null ? v : (e * (n - 1) + v) / n;
    out[i] = c < n ? null : e;
  }
  return out;
};
const mStdev = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length).fill(null);
  let s = 0, bad = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) bad++; else s += v;
    if (i >= n) { const old = a[i - n]; if (N_(old)) bad--; else s -= old; }
    if (i >= n - 1 && bad === 0) {
      const m = s / n; let sq = 0;
      for (let j = i - n + 1; j <= i; j++) { const df = a[j] - m; sq += df * df; }
      out[i] = Math.sqrt(sq / n);
    }
  }
  return out;
};
const mXover = (a, b) => {
  const A = Array.isArray(a) ? a : null, B = Array.isArray(b) ? b : null, len = (A || B).length, out = new Array(len);
  for (let i = 0; i < len; i++) {
    if (i === 0) { out[i] = false; continue; }
    const a1 = A ? A[i] : a, b1 = B ? B[i] : b, a0 = A ? A[i - 1] : a, b0 = B ? B[i - 1] : b;
    out[i] = !N_(a1) && !N_(b1) && !N_(a0) && !N_(b0) && a1 > b1 && a0 <= b0;
  }
  return out;
};
const mRsi = (a, n = 14) => {
  const L = a.length, g = new Array(L), ls = new Array(L);
  for (let i = 0; i < L; i++) {
    const v = a[i];
    if (i && !N_(v) && !N_(a[i - 1])) { const d = v - a[i - 1]; g[i] = d > 0 ? d : 0; ls[i] = -d > 0 ? -d : 0; }
    else { g[i] = null; ls[i] = null; }
  }
  const up = mRma(g, n), dn = mRma(ls, n), out = new Array(L);
  for (let i = 0; i < L; i++) {
    const u = up[i], d = dn[i];
    out[i] = N_(u) || N_(d) ? null : d === 0 ? 100 : 100 - 100 / (1 + u / d);
  }
  return out;
};

function parseSymEx(s, srcHint) {
  for (const [id, pr] of EX_PREF) if (s.startsWith(pr)) {
    const pair = s.slice(pr.length);
    return { ex: id, pair, coin: pair.replace(/(USDT|USDC|USD)$/, "") };
  }
  if ((srcHint && srcHint !== "t") || (!srcHint && /USDT$/i.test(s))) return { ex: srcHint || "b", pair: s, coin: s.replace(/USDT$/i, "") };
  return { ex: "t", pair: s, coin: s };
}
const toDashPair = (pair) => pair.endsWith("USDT") ? pair.slice(0, -4) + "-USDT" : (pair.endsWith("USDC") ? pair.slice(0, -4) + "-USDC" : pair);
const okxInst = (pair, perp) => { const p = toDashPair(pair); return perp ? p + "-SWAP" : p; };

async function fetchJsonTry(urls, init) {
  let lastErr = "sin respuesta";
  for (const u of urls) {
    try {
      const r = await fetch(u, init);
      if (!r.ok) { lastErr = `HTTP ${r.status} (${new URL(u).host})`; continue; }
      return await r.json();
    } catch (e) { lastErr = e.message || "error de red"; }
  }
  throw new Error(lastErr);
}

async function sendPush(cfg, title, message) {
  const tgT = (cfg?.tgToken || "").trim(), tgC = (cfg?.tgChat || "").trim();
  if (!tgT || !tgC) throw new Error("Configura Token y Chat ID de Telegram");
  const text = `${title}\n${message}`.slice(0, 4096);
  const r = await fetch(`https://api.telegram.org/bot${tgT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: tgC, text })
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error("Telegram: " + (j.description || ("HTTP " + r.status)));
  }
}

const BN_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1h","4h":"4h","1D":"1d","1sem":"1w","1mes":"1M","3mes":"1M","1año":"1M" };
const BY_IV = { "1m":"1","5m":"5","15m":"15","30m":"30","1h":"60","4h":"240","1D":"D","1sem":"W","1mes":"M","3mes":"M","1año":"M" };
const OKX_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1H","4h":"4H","1D":"1D","1sem":"1W","1mes":"1M","3mes":"1M","1año":"1M" };
const HL_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1h","4h":"4h","1D":"1d","1sem":"1w","1mes":"1M","3mes":"1M","1año":"1M" };
const BG_S_IV = { "1m":"1min","5m":"5min","15m":"15min","30m":"30min","1h":"1h","4h":"4h","1D":"1day","1sem":"1week","1mes":"1M","3mes":"1M","1año":"1M" };
const BG_M_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1H","4h":"4H","1D":"1Dutc","1sem":"1Wutc","1mes":"1Mutc","3mes":"1Mutc","1año":"1Mutc" };
const KC_IV = { "1m":"1min","5m":"5min","15m":"15min","30m":"30min","1h":"1hour","4h":"4hour","1D":"1day","1sem":"1week","1mes":"1month","3mes":"1month","1año":"1month" };
const DER_IV = { "1m":"1","5m":"5","15m":"15","30m":"30","1h":"60","4h":"240","1D":"1D","1sem":"1D","1mes":"1D","3mes":"1D","1año":"1D" };
const TF_LABEL = { "1sem":"1S","1mes":"1M","3mes":"3M","1año":"1A" };
const tfLabel = (t) => !t || t === "Gráfico" ? "" : (TF_LABEL[t] || t);
const TF_SEC = { "1m":60,"5m":300,"15m":900,"30m":1800,"1h":3600,"4h":14400,"1D":86400,"1sem":604800,"1mes":2592000,"3mes":7889400,"1año":31557600 };
function candleCloseSecWorker(openSec, tfKey) {
  const dt = new Date(openSec * 1000);
  if (tfKey === "1mes") return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000;
  if (tfKey === "3mes") return Date.UTC(dt.getUTCFullYear(), Math.floor(dt.getUTCMonth() / 3) * 3 + 3, 1) / 1000;
  if (tfKey === "1año") return Date.UTC(dt.getUTCFullYear() + 1, 0, 1) / 1000;
  return openSec + (TF_SEC[tfKey] || 86400);
}
function pineTfToKey(t) {
  if (t == null) return null;
  const raw = String(t).trim();
  if (!raw || raw === "Gráfico" || /^chart$/i.test(raw)) return null;
  if (TF_SEC[raw]) return raw;
  const u = raw.toUpperCase();
  if (u === "1" || raw === "1m") return "1m";
  if (u === "5" || raw === "5m") return "5m";
  if (u === "15" || raw === "15m") return "15m";
  if (u === "30" || raw === "30m") return "30m";
  if (u === "60" || u === "1H") return "1h";
  if (u === "240" || u === "4H") return "4h";
  if (u === "D" || u === "1D") return "1D";
  if (u === "W" || u === "1W" || raw === "1sem" || raw === "1S") return "1sem";
  if (u === "M" || u === "1M" || raw === "1mes") return "1mes";
  if (u === "3M" || raw === "3mes") return "3mes";
  if (u === "12M" || u === "Y" || u === "1Y" || raw === "1año" || raw === "1A") return "1año";
  return null;
}
function tfToSecWorker(tfStr, defSec = 86400) {
  if (!tfStr) return defSec;
  const k = pineTfToKey(tfStr);
  if (k && TF_SEC[k]) return TF_SEC[k];
  const s = String(tfStr).trim().toUpperCase();
  if (/^\d+$/.test(s)) return (+s) * 60;
  const m = s.match(/^(\d*)([SMHDWY])$/);
  if (!m) return defSec;
  const kv = +(m[1] || 1), u = m[2];
  return u === "S" ? kv : u === "M" ? kv * 2592000 : u === "H" ? kv * 3600 : u === "D" ? kv * 86400 : u === "W" ? kv * 604800 : kv * 31557600;
}
function toHaBarsWorker(bars) {
  if (!bars || !bars.length) return [];
  const out = new Array(bars.length);
  let po = bars[0].open, pc = bars[0].close;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], hc = (b.open + b.high + b.low + b.close) / 4, ho = i === 0 ? (b.open + b.close) / 2 : (po + pc) / 2;
    out[i] = { time: b.time, open: ho, high: Math.max(b.high, ho, hc), low: Math.min(b.low, ho, hc), close: hc, volume: b.volume };
    po = ho; pc = hc;
  }
  return out;
}
function getHtfBarsWorker(d, tfStr, isHa) {
  const step = tfToSecWorker(tfStr, 86400), u = String(tfStr || "").trim().toUpperCase();
  const keyOf = t => {
    const dt = new Date(t * 1000);
    const raw = String(tfStr || "").trim();
    if (raw === "1m") return Math.floor(t / 60);
    if (u === "W" || u === "1W" || u === "1SEM") return Math.floor((t - ((dt.getUTCDay() + 6) % 7) * 86400) / 604800);
    if (u === "M" || u === "1M" || u === "1MES") return dt.getUTCFullYear() * 12 + dt.getUTCMonth();
    if (u === "3M" || u === "3MES") return dt.getUTCFullYear() * 4 + Math.floor(dt.getUTCMonth() / 3);
    if (u === "Y" || u === "12M" || u === "1AÑO") return dt.getUTCFullYear();
    return Math.floor(t / step);
  };
  const out = []; let curKey = null, cur = null;
  for (const x of d) {
    const k = keyOf(x.time);
    if (k !== curKey) { curKey = k; cur = { time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume }; out.push(cur); }
    else { cur.high = Math.max(cur.high, x.high); cur.low = Math.min(cur.low, x.low); cur.close = x.close; cur.volume += x.volume; }
  }
  return isHa ? toHaBarsWorker(out) : out;
}
function mapMtfSeriesWorker(chartArr, mtfArr, mtfVals, chartTf, targetTf) {
  const N = chartArr.length, M = mtfArr ? mtfArr.length : 0, out = new Array(N).fill(null);
  if (!N || !M || !mtfVals || !mtfVals.length) return out;
  const isHtf = tfToSecWorker(targetTf, 86400) >= tfToSecWorker(chartTf, 86400);
  let j = 0;
  if (isHtf) {
    for (let i = 0; i < N; i++) {
      const t = chartArr[i].time;
      while (j + 1 < M && mtfArr[j + 1].time <= t) j++;
      if (mtfArr[j].time <= t) out[i] = mtfVals[j];
    }
  } else {
    for (let i = 0; i < N; i++) {
      const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
      while (j + 1 < M && mtfArr[j + 1].time < t1) j++;
      if (mtfArr[j].time >= t0 && mtfArr[j].time < t1) out[i] = mtfVals[j];
    }
  }
  return out;
}
function mapMtfResWorker(mRes, chartArr, mtfArr, chartTf, targetTf) {
  const N = chartArr.length, M = mtfArr ? mtfArr.length : 0;
  if (!N || !M) return mRes;
  const isHtf = tfToSecWorker(targetTf, 86400) >= tfToSecWorker(chartTf, 86400);
  const idxMap = new Int32Array(N).fill(-1);
  if (isHtf) {
    let j = 0;
    for (let i = 0; i < N; i++) {
      const t = chartArr[i].time;
      while (j + 1 < M && mtfArr[j + 1].time <= t) j++;
      if (mtfArr[j].time <= t) idxMap[i] = j;
    }
  } else {
    let j = 0;
    for (let i = 0; i < N; i++) {
      const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
      while (j + 1 < M && mtfArr[j + 1].time < t1) j++;
      if (mtfArr[j].time >= t0 && mtfArr[j].time < t1) idxMap[i] = j;
    }
  }
  const mapArr = (src, defV = null, off = 0) => {
    if (!src) return src;
    const out = new Array(N).fill(defV);
    for (let i = 0; i < N; i++) {
      const j = idxMap[i]; if (j < 0) continue;
      const sj = j - off;
      if (sj >= 0 && sj < src.length) out[i] = src[sj];
    }
    return out;
  };
  const mapCond = (src, oncePerHtf = false, off = 0) => {
    const out = new Array(N).fill(false);
    if (!src || !src.length) return out;
    if (isHtf) {
      for (let i = 0; i < N; i++) {
        const j = idxMap[i]; if (j < 0) continue;
        if (oncePerHtf && i > 0 && idxMap[i - 1] === j) continue;
        const sj = j - off;
        if (sj >= 0 && sj < src.length && src[sj] === true) out[i] = true;
      }
    } else {
      let j = 0;
      for (let i = 0; i < N; i++) {
        const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
        while (j < M && mtfArr[j].time < t0) j++;
        let k = j;
        while (k < M && mtfArr[k].time < t1) {
          const sk = k - off;
          if (sk >= 0 && sk < src.length && src[sk] === true) { out[i] = true; break; }
          k++;
        }
      }
    }
    return out;
  };
  return {
    ...mRes,
    plots: (mRes.plots || []).map(p => {
      const off = p.offset ? Math.trunc(p.offset) : 0;
      return { ...p, series: mapArr(p.series, null, off), offset: 0 };
    }),
    shapes: (mRes.shapes || []).map(sh => {
      const off = sh.offset ? Math.trunc(sh.offset) : 0;
      return { ...sh, cond: mapCond(sh.cond, true, off), offset: 0 };
    }),
    alertconds: (mRes.alertconds || []).map(ac => ({ ...ac, cond: mapCond(ac.cond, false, 0) }))
  };
}
const YH_TF = {
  "1m":{iv:"1m",range:"5d"},"5m":{iv:"5m",range:"60d"},"15m":{iv:"15m",range:"60d"},"30m":{iv:"30m",range:"60d"},
  "1h":{iv:"1h",range:"180d"},"4h":{iv:"1h",range:"180d",agg:"4h"},"1D":{iv:"1d",range:"2y"},
  "1sem":{iv:"1wk",range:"5y"},"1mes":{iv:"1mo",range:"10y"},"3mes":{iv:"1mo",range:"max",agg:"q"},"1año":{iv:"1mo",range:"max",agg:"y"}
};

function aggBars(d, m) {
  const o = []; let k = null, c;
  for (const x of d) {
    let key;
    if (m === "4h") key = Math.floor(x.time / 14400);
    else if (m === "w") { const dDay = Math.floor(x.time / 86400), day = (new Date(x.time * 1000).getUTCDay() + 6) % 7; key = dDay - day; }
    else { const t = new Date(x.time * 1000); key = m === "y" ? t.getUTCFullYear() : m === "M" ? (t.getUTCFullYear() + "-" + t.getUTCMonth()) : (t.getUTCFullYear() + "-" + Math.floor(t.getUTCMonth() / 3)); }
    if (key !== k) { k = key; c = { ...x }; o.push(c); }
    else { c.high = Math.max(c.high, x.high); c.low = Math.min(c.low, x.low); c.close = x.close; c.volume += x.volume; }
  }
  return o;
}

async function fetchSpotPricesBatch(syms, ltp, diag) {
  const errs = {};
  const addErr = (s, tag, e) => { (errs[s] = errs[s] || []).push(`${tag}:${e?.message || e}`); };
  if (syms.length > 1) {
    const qSym = encodeURIComponent(JSON.stringify(syms.slice(0, 50)));
    try {
      const j = await fetchJsonTry([
        `https://data-api.binance.vision/api/v3/ticker/price?symbols=${qSym}`,
        `https://api.binance.com/api/v3/ticker/price?symbols=${qSym}`
      ], { headers: UA });
      if (Array.isArray(j) && j.length) {
        j.forEach(x => { if (!Number.isNaN(+x.price)) { ltp[x.symbol] = +x.price; diag.prices[x.symbol] = +x.price; } });
        if (syms.every(s => ltp[s] != null)) return;
      }
    } catch {}
  }
  for (const s of syms) {
    if (ltp[s] != null) continue;
    try {
      const qS = encodeURIComponent(s);
      const j = await fetchJsonTry([
        `https://data-api.binance.vision/api/v3/ticker/price?symbol=${qS}`,
        `https://api.binance.com/api/v3/ticker/price?symbol=${qS}`
      ], { headers: UA });
      if (j?.price != null && !Number.isNaN(+j.price)) { ltp[s] = +j.price; diag.prices[s] = +j.price; continue; }
    } catch (e) { addErr(s, "bn", e); }
    try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(s)}`], { headers: UA });
      const lp = j?.result?.list?.[0]?.lastPrice;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "by", e); }
    try {
      const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(toDashPair(s))}`], { headers: UA });
      const lp = j?.data?.[0]?.last;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "okx", e); }
    try {
      const j = await fetchJsonTry([`https://api.bitget.com/api/v2/spot/market/tickers?symbol=${encodeURIComponent(s)}`], { headers: UA });
      const lp = j?.data?.[0]?.lastPr;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "bg", e); }
    try {
      const j = await fetchJsonTry([`https://api.mexc.com/api/v3/ticker/price?symbol=${encodeURIComponent(s)}`], { headers: UA });
      if (j?.price != null && !Number.isNaN(+j.price)) { ltp[s] = +j.price; diag.prices[s] = +j.price; continue; }
    } catch (e) { addErr(s, "mx", e); }
    try {
      const j = await fetchJsonTry([`https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${encodeURIComponent(toDashPair(s))}`], { headers: UA });
      if (j?.data?.price != null && !Number.isNaN(+j.data.price)) { ltp[s] = +j.data.price; diag.prices[s] = +j.data.price; continue; }
    } catch (e) { addErr(s, "kc", e); }
    try {
      const bars = await fetchBarsWorker(s, "1m", 2);
      const last = bars.length ? bars[bars.length - 1].close : null;
      if (last != null && Number.isFinite(last)) { ltp[s] = last; diag.prices[s] = last; continue; }
    } catch (e) { addErr(s, "bars", e); }
    if (errs[s]?.length) diag.errors.push(s + ": " + errs[s].join(", "));
  }
}

async function fetchSinglePrice(s, src) {
  const p = parseSymEx(s, src);
  if (p.ex === "t") {
    const ys = encodeURIComponent(toYahooSym(s));
    const j = await fetchJsonTry([
      `https://query1.finance.yahoo.com/v8/finance/chart/${ys}?interval=1d&range=1d`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${ys}?interval=1d&range=1d`
    ], { headers: UA });
    const px = j?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return px != null ? +px : null;
  }
  if (p.ex === "bf") {
    const qP = encodeURIComponent(p.pair);
    try { const j = await fetchJsonTry([`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${qP}`], { headers: UA }); if (j?.price != null) return +j.price; } catch {}
    try { const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, true))}`], { headers: UA }); if (j?.data?.[0]?.last != null) return +j.data[0].last; } catch {}
    const j = await fetchJsonTry([`https://api.bitget.com/api/v2/mix/market/ticker?symbol=${qP}&productType=USDT-FUTURES`], { headers: UA });
    return j?.data?.[0]?.lastPr != null ? +j.data[0].lastPr : null;
  }
  if (p.ex === "by" || p.ex === "byp") {
    try { const j = await fetchJsonTry([`https://api.bybit.com/v5/market/tickers?category=${p.ex === "byp" ? "linear" : "spot"}&symbol=${encodeURIComponent(p.pair)}`], { headers: UA }); if (j?.result?.list?.[0]?.lastPrice != null) return +j.result.list[0].lastPrice; } catch {}
    const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, p.ex === "byp"))}`], { headers: UA });
    return j?.data?.[0]?.last != null ? +j.data[0].last : null;
  }
  if (p.ex === "okx" || p.ex === "okxp") {
    const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, p.ex === "okxp"))}`], { headers: UA });
    return j?.data?.[0]?.last != null ? +j.data[0].last : null;
  }
  if (p.ex === "bg" || p.ex === "bgp") {
    const qP = encodeURIComponent(p.pair);
    const u = p.ex === "bgp" ? `https://api.bitget.com/api/v2/mix/market/ticker?symbol=${qP}&productType=USDT-FUTURES` : `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${qP}`;
    const j = await fetchJsonTry([u], { headers: UA });
    return j?.data?.[0]?.lastPr != null ? +j.data[0].lastPr : null;
  }
  if (p.ex === "der") {
    const inst = (p.coin === "BTC" || p.coin === "ETH") ? p.coin + "-PERPETUAL" : p.coin + "_USDC-PERPETUAL";
    const j = await fetchJsonTry([`https://www.deribit.com/api/v2/public/ticker?instrument_name=${encodeURIComponent(inst)}`], { headers: UA });
    return j?.result?.last_price != null ? +j.result.last_price : null;
  }
  return null;
}

async function fetchOkxBars(pair, perp, tfKey, lim) {
  const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(okxInst(pair, perp))}&bar=${OKX_IV[tfKey] || "1D"}&limit=${Math.min(300, lim)}`], { headers: UA });
  if (j?.code !== "0" || !Array.isArray(j.data)) throw new Error(j?.msg || "OKX sin velas");
  return j.data.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).sort((a, b) => a.time - b.time);
}
async function fetchBitgetBars(pair, perp, tfKey, lim) {
  const base = perp ? "https://api.bitget.com/api/v2/mix/market" : "https://api.bitget.com/api/v2/spot/market";
  const j = await fetchJsonTry([`${base}/candles?symbol=${encodeURIComponent(pair)}&granularity=${perp ? BG_M_IV[tfKey] : BG_S_IV[tfKey]}${perp ? "&productType=USDT-FUTURES" : ""}&limit=${lim}`], { headers: UA });
  if (j?.code !== "00000" || !Array.isArray(j.data)) throw new Error(j?.msg || "Bitget sin velas");
  return j.data.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).sort((a, b) => a.time - b.time);
}

async function fetchBarsWorker(sym, tfKey, lim = 100) {
  const p = parseSymEx(sym);
  const rawLim = (tfKey === "3mes" || tfKey === "1año") ? Math.min(400, lim * (tfKey === "1año" ? 12 : 3)) : (p.ex === "der" && (tfKey === "1sem" || tfKey === "1mes")) ? Math.min(1000, lim * (tfKey === "1mes" ? 31 : 7)) : lim;
  let arr = [];
  if (p.ex === "t") {
    const base = YH_TF[tfKey] || YH_TF["1D"];
    const wide = lim > 300 && { "1D": "5y", "1sem": "max", "1mes": "max" }[tfKey];
    const yf = wide ? { ...base, range: wide } : base, ys = encodeURIComponent(toYahooSym(sym));
    const j = await fetchJsonTry([
      `https://query1.finance.yahoo.com/v8/finance/chart/${ys}?interval=${yf.iv}&range=${yf.range}&includePrePost=true`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${ys}?interval=${yf.iv}&range=${yf.range}&includePrePost=true`
    ], { headers: UA });
    const res = j?.chart?.result?.[0]; if (!res) return [];
    const ts = res.timestamp || [], q = res.indicators?.quote?.[0] || {}, O = q.open || [], H = q.high || [], L = q.low || [], C = q.close || [], V = q.volume || [];
    for (let i = 0; i < ts.length; i++) if (ts[i] != null && O[i] != null && H[i] != null && L[i] != null && C[i] != null) arr.push({ time: ts[i], open: O[i], high: H[i], low: L[i], close: C[i], volume: +(V[i] || 0) });
    if (yf.agg) arr = aggBars(arr, yf.agg);
    return arr.slice(-lim);
  }
  if (p.ex === "b") {
    const qP = encodeURIComponent(p.pair);
    try {
      const iv = BN_IV[tfKey] || "1d";
      const j = await fetchJsonTry([`https://data-api.binance.vision/api/v3/klines?symbol=${qP}&interval=${iv}&limit=${rawLim}`, `https://api.binance.com/api/v3/klines?symbol=${qP}&interval=${iv}&limit=${rawLim}`], { headers: UA });
      if (Array.isArray(j) && j.length) arr = j.map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/kline?category=spot&symbol=${qP}&interval=${BY_IV[tfKey] || "D"}&limit=${rawLim}`], { headers: UA });
      if (j?.retCode === 0 && Array.isArray(j.result?.list)) arr = j.result.list.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try { arr = await fetchOkxBars(p.pair, false, tfKey, rawLim); } catch {}
    if (!arr.length) try { arr = await fetchBitgetBars(p.pair, false, tfKey, rawLim); } catch {}
    if (!arr.length) {
      const j = await fetchJsonTry([`https://api.kucoin.com/api/v1/market/candles?type=${KC_IV[tfKey] || "1day"}&symbol=${encodeURIComponent(toDashPair(p.pair))}`], { headers: UA });
      if (j?.code === "200000" && Array.isArray(j.data)) arr = j.data.slice(0, rawLim).map(k => ({ time: +k[0], open: +k[1], close: +k[2], high: +k[3], low: +k[4], volume: +k[5] }));
    }
  } else if (p.ex === "bf") {
    try {
      const j = await fetchJsonTry([`https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(p.pair)}&interval=${BN_IV[tfKey] || "1d"}&limit=${rawLim}`], { headers: UA });
      if (Array.isArray(j) && j.length) arr = j.map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try { arr = await fetchOkxBars(p.pair, true, tfKey, rawLim); } catch {}
    if (!arr.length) arr = await fetchBitgetBars(p.pair, true, tfKey, rawLim);
  } else if (p.ex === "by" || p.ex === "byp") {
    try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/kline?category=${p.ex === "byp" ? "linear" : "spot"}&symbol=${encodeURIComponent(p.pair)}&interval=${BY_IV[tfKey] || "D"}&limit=${rawLim}`], { headers: UA });
      if (j?.retCode === 0 && Array.isArray(j.result?.list)) arr = j.result.list.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) arr = await fetchOkxBars(p.pair, p.ex === "byp", tfKey, rawLim);
  } else if (p.ex === "okx" || p.ex === "okxp") {
    arr = await fetchOkxBars(p.pair, p.ex === "okxp", tfKey, rawLim);
  } else if (p.ex === "bg" || p.ex === "bgp") {
    arr = await fetchBitgetBars(p.pair, p.ex === "bgp", tfKey, rawLim);
  } else if (p.ex === "hl") {
    const step = TF_SEC[tfKey] || 86400, end = Date.now(), start = Math.max(0, end - rawLim * step * 1000);
    const j = await fetchJsonTry(["https://api.hyperliquid.xyz/info"], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin: p.coin, interval: HL_IV[tfKey] || "1d", startTime: start, endTime: end } }) });
    if (Array.isArray(j)) arr = j.map(k => ({ time: +k.t / 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }));
  } else if (p.ex === "der") {
    const step = (TF_SEC[tfKey] >= 86400 ? 86400 : (TF_SEC[tfKey] || 86400)) * 1000, end = Date.now(), start = Math.max(0, end - rawLim * step);
    const inst = (p.coin === "BTC" || p.coin === "ETH") ? p.coin + "-PERPETUAL" : p.coin + "_USDC-PERPETUAL";
    const j = await fetchJsonTry([`https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${encodeURIComponent(inst)}&start_timestamp=${start}&end_timestamp=${end}&resolution=${DER_IV[tfKey] || "1D"}`], { headers: UA });
    const r = j?.result;
    if (r?.status === "ok") {
      arr = r.ticks.map((t, i) => ({ time: t / 1000, open: +r.open[i], high: +r.high[i], low: +r.low[i], close: +r.close[i], volume: +(r.volume[i] || 0) }));
      if (tfKey === "1sem") arr = aggBars(arr, "w"); else if (tfKey === "1mes") arr = aggBars(arr, "M");
    }
  }
  if (arr.length > 1) arr.sort((a, b) => a.time - b.time);
  if (tfKey === "3mes") arr = aggBars(arr, "q"); else if (tfKey === "1año") arr = aggBars(arr, "y");
  return arr.length > lim ? arr.slice(-lim) : arr;
}

// ================= Intérprete AST sin eval/new Function (Pine Script + JS) =================
const PINE_SRCS = new Set(["open","high","low","close","volume","hl2","hlc3","ohlc4","hlcc4"]);
const PINE_TYPE_KW = new Set(["var","varip","const","simple","series","int","float","bool","string","color","line","label","box","table","linefill","polyline","array","matrix","map","chart"]);

function isPineCode(code) {
  const clean = code.replace(/\/\/.*$/gm, "").replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
  if (/^\s*\/\/@version/m.test(code)) return true;
  if (/\b(?:study|ta\.|math\.|color\.|request\.|ticker\.|input\.(?:int|float|bool|string|color|source|timeframe|integer|enum)|plot\.style_|shape\.|location\.|hline\.style_|display\.|box\.)/.test(clean) || /:=/.test(clean) || /\[[^\]]+\]\s*=(?!=)/.test(clean) || /^\s*(?:export\s+)?(?:type|enum|method)\s+/m.test(clean)) return true;
  if (/\b(?:let|function)\b/.test(clean) || /\bconst\s+(?!(?:int|float|bool|string|color)\b)/.test(clean) || /=>\s*\{/.test(clean) || /\{[\s\S]*?:[\s\S]*?\}/.test(clean)) return false;
  return true;
}
function topSplit(str, sep) {
  const res = []; let q = null, d = 0, last = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i]; if (q) { if (c === "\\" && i + 1 < str.length) { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; } if (c === "(" || c === "[" || c === "{") d++; else if (c === ")" || c === "]" || c === "}") d--;
    else if (d === 0 && str.startsWith(sep, i)) { res.push(str.slice(last, i)); i += sep.length - 1; last = i + 1; }
  }
  res.push(str.slice(last)); return res;
}
function findTopOp(str, op) {
  let q = null, d = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i]; if (q) { if (c === "\\" && i + 1 < str.length) { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; } if (c === "(" || c === "[") d++; else if (c === ")" || c === "]") d--;
    else if (d === 0 && str.startsWith(op, i)) { if (op === "=" && (str[i-1]===":"||str[i-1]==="!"||str[i-1]==="<"||str[i-1]===">"||str[i-1]==="="||str[i+1]==="="||str[i+1]===">")) continue; return i; }
  }
  return -1;
}
function stripTypes(s) {
  let cur = s.trim();
  for (;;) {
    const m = cur.match(/^([A-Za-z_]\w*(?:\s*<(?:[^<>]|<[^>]*>)+>|\s*\[\])?)\s+(.+)$/); if (!m) break;
    const w = m[1].replace(/\s*<[\s\S]+>|\s*\[\]/g, "");
    if (PINE_TYPE_KW.has(w)) { cur = m[2].trim(); continue; }
    break;
  }
  return cur;
}
function parseFnDef(text) {
  const m = text.match(/^(?:(export|method)\s+)?([A-Za-z_]\w*)\s*\(/); if (!m) return null;
  let i = m[0].length, d = 1, q = null;
  while (i < text.length && d > 0) { const c = text[i++]; if (q) { if (c === "\\" && i < text.length) { i++; continue; } if (c === q) q = null; } else { if (c === '"' || c === "'") q = c; else if (c === "(") d++; else if (c === ")") d--; } }
  if (d !== 0) return null;
  const rest = text.slice(i).trim(); if (!rest.startsWith("=>")) return null;
  return { kind: m[1] === "method" ? "method" : "fn", name: m[2], rawParams: text.slice(m[0].length, i - 1), after: rest.slice(2).trim() };
}
function splitPineLines(code) {
  const raw = code.split(/\r?\n/);
  const stripped = raw.map(line => { let out = "", q = null; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { out += ch; if (ch === "\\" && i + 1 < line.length) { out += line[++i]; continue; } if (ch === q) q = null; } else { if (ch === '"' || ch === "'") { q = ch; out += ch; } else if (ch === "/" && line[i + 1] === "/") break; else out += ch; } } return out; });
  const countD = s => { let q = null, d = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\" && i + 1 < s.length) { i++; continue; } if (c === q) q = null; } else { if (c === '"' || c === "'") q = c; else if (c === "(" || c === "[") d++; else if (c === ")" || c === "]") d--; } } return d; };
  const endsCont = s => /(?:[+\-*/%,?:=]|:=|==|!=|<=|>=|\band|\bor)\s*$/.test(s) && !/=>\s*$/.test(s);
  const startsCont = s => /^(?:[?.:)\]+*/%]|\band\b|\bor\b)/.test(s);
  const lines = []; let depth = 0, cur = null;
  for (const r of stripped) {
    const t = r.trim(); if (!t) continue;
    const indent = r.match(/^\s*/)[0].replace(/\t/g, "    ").length;
    if (cur && (depth > 0 || endsCont(cur.text) || startsCont(t))) { cur.text += " " + t; depth = Math.max(0, depth + countD(t)); }
    else { cur = { indent, text: t }; lines.push(cur); depth = Math.max(0, countD(t)); }
  }
  const out = [];
  for (const l of lines) {
    if (/^(?:if|else|for|while|switch|type|enum|import)\b/.test(l.text) || parseFnDef(l.text) || findTopOp(l.text, "=>") >= 0) out.push(l);
    else { const parts = topSplit(l.text, ",").map(p => p.trim()).filter(Boolean); for (const p of parts) out.push({ indent: l.indent, text: p }); }
  }
  return out;
}
function tokCode(s, isPine = true) {
  const tok = []; let i = 0, nl = false;
  tok.nlAt = new Set();
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { if (c === "\n") nl = true; i++; continue; }
    if (nl && tok.length) tok.nlAt.add(tok.length);
    nl = false;
    if (!isPine && c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (!isPine && c === "/" && s[i + 1] === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i += 2; continue; }
    if (c === '"' || c === "'") {
      const q = c; let val = ""; i++;
      while (i < s.length) { const ch = s[i++]; if (ch === "\\" && i < s.length) { const n = s[i++]; val += n === "n" ? "\n" : n === "t" ? "\t" : n; continue; } if (ch === q) break; val += ch; }
      tok.push({ t: "str", v: val }); continue;
    }
    if (isPine && c === "#" && /[0-9a-fA-F]{3}/.test(s.slice(i + 1, i + 9))) { const m = s.slice(i).match(/^#[0-9a-fA-F]{3,8}/); tok.push({ t: "str", v: m[0] }); i += m[0].length; continue; }
    if (/\d/.test(c) || (c === "." && /\d/.test(s[i + 1] || ""))) { const m = s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/); tok.push({ t: "num", v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if (/[A-Za-z_$]/.test(c)) { const m = s.slice(i).match(/^[A-Za-z_$]\w*/); tok.push({ t: "id", v: m[0] }); i += m[0].length; continue; }
    const tri = s.slice(i, i + 3); if (tri === "===" || tri === "!==") { tok.push({ t: "op", v: tri }); i += 3; continue; }
    const two = s.slice(i, i + 2);
    if ([":=","=>","==","!=","<=",">=","+=","-=","*=","/=","%=","&&","||","++","--"].includes(two)) { tok.push({ t: "op", v: two }); i += 2; continue; }
    tok.push({ t: "op", v: c }); i++;
  }
  return tok;
}
function parseExprToks(toks, isPine = true, fbTitle = null, seq = null) {
  let pos = 0; const peek = () => toks[pos], next = () => toks[pos++];
  const eat = (t, v) => { const k = toks[pos]; if (k && k.t === t && k.v === v) { pos++; return true; } return false; };
  function pTernary() { const c = pOr(); if (eat("op", "?")) { const a = pTernary(); eat("op", ":"); return { t: "tern", c, a, b: pTernary() }; } return c; }
  function pOr() { let l = pAnd(); while (peek() && ((isPine && peek().t === "id" && peek().v === "or") || (peek().t === "op" && peek().v === "||"))) { next(); l = { t: "or", l, r: pAnd() }; } return l; }
  function pAnd() { let l = pEq(); while (peek() && ((isPine && peek().t === "id" && peek().v === "and") || (peek().t === "op" && peek().v === "&&"))) { next(); l = { t: "and", l, r: pEq() }; } return l; }
  function pEq() { let l = pRel(); while (peek() && peek().t === "op" && ["==","!=","===","!=="].includes(peek().v)) { const op = next().v; l = { t: "bin", op: op.slice(0, 2), l, r: pRel() }; } return l; }
  function pRel() { let l = pAdd(); while (peek() && peek().t === "op" && ["<","<=",">",">="].includes(peek().v)) { const op = next().v; l = { t: "bin", op, l, r: pAdd() }; } return l; }
  function pAdd() { let l = pMul(); while (peek() && peek().t === "op" && (peek().v === "+" || peek().v === "-")) { const op = next().v; l = { t: "bin", op, l, r: pMul() }; } return l; }
  function pMul() { let l = pUnary(); while (peek() && peek().t === "op" && ["*","/","%"].includes(peek().v)) { const op = next().v; l = { t: "bin", op, l, r: pUnary() }; } return l; }
  function pUnary() {
    const k = peek();
    if (k && ((isPine && k.t === "id" && k.v === "not") || (k.t === "op" && k.v === "!"))) { next(); return { t: "un", op: "!", x: pUnary() }; }
    if (k && k.t === "op" && k.v === "-") { next(); return { t: "un", op: "-", x: pUnary() }; }
    if (k && k.t === "op" && k.v === "+") { next(); return pUnary(); }
    return pPost();
  }
  let sidSeq = 0; const nextSid = () => seq ? seq.n++ : sidSeq++;
  function pPost() {
    let e = pPrim();
    while (peek()) {
      if (eat("op", ".")) {
        const prop = next()?.v || "";
        if (isPine && e.t === "id" && (e.n === "array" || e.n === "matrix") && prop === "new" && peek()?.t === "op" && peek().v === "<") {
          next(); let d = 1, tn = ""; while (pos < toks.length && d > 0) { const tk = next(); if (tk.t === "op" && tk.v === "<") d++; else if (tk.t === "op" && tk.v === ">") d--; else if (d === 1) tn += tk.v; }
          e = { t: "mem", o: e, p: e.n === "array" ? ("new_" + (tn || "float")) : "new_mat" };
        } else e = { t: "mem", o: e, p: prop };
      } else if (eat("op", "(")) {
        const args = [], kw = [];
        const fnName = e.t === "id" ? e.n : (e.t === "mem" && e.o.t === "id" ? `${e.o.n}.${e.p}` : "");
        const isInp = isPine && (fnName === "input" || fnName.startsWith("input."));
        if (!eat("op", ")")) {
          do {
            if (peek()?.t === "op" && peek().v === ")") break;
            if (isPine && toks[pos]?.t === "id" && toks[pos + 1]?.t === "op" && toks[pos + 1]?.v === "=") {
              const k = next().v; next();
              if (isInp && (k === "defval" || k === "source") && toks[pos]?.t === "id" && PINE_SRCS.has(toks[pos].v) && toks[pos + 1]?.v !== "(" && toks[pos + 1]?.v !== "[") kw.push([k, { t: "lit", v: { __src: next().v } }]);
              else kw.push([k, pTernary()]);
            } else {
              if (isInp && args.length === 0 && toks[pos]?.t === "id" && PINE_SRCS.has(toks[pos].v) && toks[pos + 1]?.v !== "(" && toks[pos + 1]?.v !== "[") args.push({ t: "lit", v: { __src: next().v } });
              else args.push(pTernary());
            }
          } while (eat("op", ","));
          eat("op", ")");
        }
        e = { t: "call", f: e, args, kw, sid: "c" + nextSid(), fb: isInp ? fbTitle : null };
      } else if (eat("op", "[")) {
        const iNode = pTernary(); eat("op", "]");
        e = { t: "idx", o: e, i: iNode, sid: "x" + nextSid() };
      } else break;
    }
    return e;
  }
  function pPrim() {
    const k = next(); if (!k) return { t: "lit", v: null };
    if (k.t === "num" || k.t === "str") return { t: "lit", v: k.v };
    if (k.t === "op" && k.v === "(") {
      if (!isPine && peek()?.t === "op" && peek().v === ")" && toks[pos + 1]?.t === "op" && toks[pos + 1]?.v === "=>") { next(); next(); return { t: "arrow", params: [], body: pTernary() }; }
      if (!isPine && toks[pos]?.t === "id" && (toks[pos + 1]?.v === "," || (toks[pos + 1]?.v === ")" && toks[pos + 2]?.v === "=>"))) {
        let save = pos, ps = [], ok = true;
        while (pos < toks.length) {
          if (toks[pos]?.t === "id") ps.push(toks[pos++].v); else { ok = false; break; }
          if (eat("op", ",")) continue; if (eat("op", ")")) break; ok = false; break;
        }
        if (ok && eat("op", "=>")) return { t: "arrow", params: ps, body: pTernary() };
        pos = save;
      }
      const inner = pTernary(); eat("op", ")"); return inner;
    }
    if (k.t === "op" && k.v === "[") {
      const els = []; if (!eat("op", "]")) { do { if (peek()?.t === "op" && peek().v === "]") break; els.push(pTernary()); } while (eat("op", ",")); eat("op", "]"); }
      return { t: "arr", els };
    }
    if (!isPine && k.t === "op" && k.v === "{") {
      const pairs = [];
      if (!eat("op", "}")) {
        do {
          if (peek()?.t === "op" && peek().v === "}") break;
          const pk = next(), key = pk?.v ?? "";
          if (eat("op", ":")) pairs.push([key, pTernary()]); else pairs.push([key, { t: "id", n: key }]);
        } while (eat("op", ","));
        eat("op", "}");
      }
      return { t: "obj", pairs };
    }
    if (k.t === "id") {
      if (!isPine && eat("op", "=>")) return { t: "arrow", params: [k.v], body: pTernary() };
      if (k.v === "true") return { t: "lit", v: true };
      if (k.v === "false") return { t: "lit", v: false };
      if (k.v === "null" || (isPine && k.v === "na" && peek()?.v !== "(")) return { t: "lit", v: null };
      if (isPine && k.v === "na") return { t: "id", n: "__na" };
      return { t: "id", n: k.v };
    }
    return { t: "lit", v: null };
  }
  return pTernary();
}
function parsePineProg(code) {
  const lines = splitPineLines(code);
  let idx = 0; const fns = new Map(), methods = new Map(), seq = { n: 0 };
  const tx = (s, fb = null) => parseExprToks(tokCode(s, true), true, fb, seq);
  function parseSimple(tRaw) {
    const t = tRaw.replace(/^export\s+/, "");
    const tm = t.match(/^(?:(var|varip)\s+)?\[([^\]]+)\]\s*(:=|=(?!=))(.+)$/);
    if (tm) {
      const vars = tm[2].split(",").map(v => stripTypes(v).split(/\s+/).pop()), rhsRaw = tm[4].trim();
      const rhs = /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw);
      return { t: "tassign", isVar: !!tm[1], vars, rhs };
    }
    const rmp = t.match(/^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+)\s*(:=|\+=|-=|\*=|\/=|%=)\s*(.+)$/);
    if (rmp) { const ps = rmp[1].split("."), prop = ps.pop(); return { t: "passign", obj: tx(ps.join(".")), prop, op: rmp[2], rhs: tx(rmp[3].trim()) }; }
    const rm = t.match(/^([A-Za-z_]\w*)\s*(:=|\+=|-=|\*=|\/=|%=)\s*(.+)$/);
    if (rm) {
      const rhsRaw = rm[3].trim();
      return { t: "assign", name: rm[1], op: rm[2], isVar: false, rhs: /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw, rm[1]) };
    }
    const eq = findTopOp(t, "=");
    if (eq > 0) {
      const lhs = t.slice(0, eq).trim(), rhsRaw = t.slice(eq + 1).trim(), v = stripTypes(lhs).split(/\s+/).pop();
      return { t: "assign", name: v, op: "=", isVar: /^(?:var|varip)\b/.test(lhs), rhs: /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw, v) };
    }
    return { t: "expr", e: tx(t) };
  }
  function parseBlock(minIndent) {
    const body = [];
    while (idx < lines.length && lines[idx].indent >= minIndent) {
      const l = lines[idx], tRaw = l.text, t = tRaw.replace(/^export\s+/, "");
      if (/^else\b/.test(t)) break;
      if (t === "break" || t === "continue") { idx++; body.push({ t }); continue; }
      if (/^(?:import|type|enum)\b/.test(t)) {
        idx++;
        if (/^(?:type|enum)\b/.test(t)) while (idx < lines.length && lines[idx].indent > l.indent) idx++;
        continue;
      }
      const fm = parseFnDef(tRaw);
      if (fm) {
        idx++;
        const params = fm.rawParams.trim() ? topSplit(fm.rawParams, ",").map(p => {
          const eq = findTopOp(p, "="), pn = stripTypes(eq >= 0 ? p.slice(0, eq) : p).split(/\s+/).pop();
          return { name: pn, def: eq >= 0 ? tx(p.slice(eq + 1)) : null };
        }) : [];
        const fnBody = fm.after ? [{ t: "expr", e: tx(fm.after) }] : (idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : []);
        (fm.kind === "method" ? methods : fns).set(fm.name, { params, body: fnBody });
        continue;
      }
      if (/^if\b/.test(t)) { body.push(parseIf(l.indent)); continue; }
      if (/^switch\b/.test(t)) { body.push(parseSwitch(l.indent)); continue; }
      if (/^for\b/.test(t)) {
        idx++;
        const m2 = t.match(/^for\s+\[([^\]]+)\]\s+in\s+(.+)$/), m1 = t.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/), mr = t.match(/^for\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+by\s+(.+))?$/);
        const fBody = idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : [];
        if (m2) body.push({ t: "forin", vars: m2[1].split(",").map(x => x.trim()), iter: tx(m2[2]), body: fBody });
        else if (m1) body.push({ t: "forin", vars: [null, m1[1]], iter: tx(m1[2]), body: fBody });
        else if (mr) body.push({ t: "forr", v: mr[1], from: tx(mr[2]), to: tx(mr[3]), step: mr[4] ? tx(mr[4]) : null, body: fBody });
        continue;
      }
      if (/^while\b/.test(t)) {
        idx++;
        const wBody = idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : [];
        body.push({ t: "while", cond: tx(t.slice(5).trim()), body: wBody });
        continue;
      }
      idx++; body.push(parseSimple(tRaw));
    }
    return body;
  }
  function parseIf(baseInd, inlineHdr = null) {
    const hdr = inlineHdr ?? lines[idx++].text, cond = tx(hdr.slice(2).trim());
    const then = idx < lines.length && lines[idx].indent > baseInd ? parseBlock(lines[idx].indent) : [];
    const branches = [{ cond, body: then }]; let els = [];
    while (idx < lines.length && lines[idx].indent === baseInd && /^else\b/.test(lines[idx].text)) {
      const et = lines[idx++].text, bBody = idx < lines.length && lines[idx].indent > baseInd ? parseBlock(lines[idx].indent) : [];
      if (/^else\s+if\b/.test(et)) branches.push({ cond: tx(et.replace(/^else\s+if\s+/, "")), body: bBody });
      else { els = bBody; break; }
    }
    return { t: "if", branches, els };
  }
  function parseSwitch(baseInd, inlineHdr = null) {
    const hdr = inlineHdr ?? lines[idx++].text, sw = hdr.slice(6).trim();
    const cases = [];
    while (idx < lines.length && lines[idx].indent > baseInd) {
      const arm = lines[idx++], arrow = findTopOp(arm.text, "=>"); if (arrow < 0) continue;
      const left = arm.text.slice(0, arrow).trim(), right = arm.text.slice(arrow + 2).trim();
      const pats = left ? topSplit(left, ",").map(c => tx(c.trim())) : null;
      const cBody = right ? topSplit(right, ",").map(p => parseSimple(p.trim())) : (idx < lines.length && lines[idx].indent > arm.indent ? parseBlock(lines[idx].indent) : []);
      cases.push({ pats, body: cBody });
    }
    return { t: "switch", sw: sw ? tx(sw) : null, cases };
  }
  function parseExprCtrl(baseInd, hdr) { return /^if\b/.test(hdr) ? parseIf(baseInd, hdr) : parseSwitch(baseInd, hdr); }
  return { body: parseBlock(0), fns, methods };
}

function parseJsProg(code) {
  const toks = tokCode(code, false); let pos = 0;
  const peek = (o = 0) => toks[pos + o], next = () => toks[pos++], eat = (t, v) => { if (toks[pos]?.t === t && toks[pos]?.v === v) { pos++; return true; } return false; };
  const readExprUntil = (stopFn) => {
    const sub = []; let d = 0;
    while (pos < toks.length) {
      const k = peek();
      if (d === 0 && stopFn(k)) break;
      // fin de línea sin ";": la expresión termina si la línea de arriba está completa
      if (d === 0 && sub.length && toks.nlAt.has(pos)) {
        const a = sub[sub.length - 1], endOk = a.t !== "op" || [")", "]", "}"].includes(a.v);
        const startOk = k.t !== "op" || k.v === "{";
        if (endOk && startOk && !(k.t === "id" && (k.v === "of" || k.v === "in"))) break;
      }
      if (k.t === "op" && (k.v === "(" || k.v === "[" || k.v === "{")) d++;
      else if (k.t === "op" && (k.v === ")" || k.v === "]" || k.v === "}")) { if (d === 0) break; d--; }
      sub.push(next());
    }
    return parseExprToks(sub, false);
  };
  function pStmt() {
    while (eat("op", ";")) {}
    const k = peek(); if (!k) return null;
    if (eat("op", "{")) { const body = []; while (peek() && !eat("op", "}")) { const s = pStmt(); if (s) body.push(s); } return { t: "block", body }; }
    if (k.t === "id" && (k.v === "const" || k.v === "let" || k.v === "var")) {
      next();
      if (eat("op", "[")) {
        const vars = []; while (peek() && !eat("op", "]")) { if (peek().t === "id") vars.push(next().v); eat("op", ","); }
        eat("op", "="); const rhs = readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";");
        return { t: "tassign", vars, rhs };
      }
      const list = [];
      do {
        const name = next()?.v; let rhs = { t: "lit", v: undefined };
        if (eat("op", "=")) rhs = readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ","));
        list.push({ t: "assign", name, op: "=", rhs, decl: true });
      } while (eat("op", ","));
      eat("op", ";");
      return list.length === 1 ? list[0] : { t: "block", body: list };
    }
    if (k.t === "id" && k.v === "if") {
      next(); eat("op", "("); const cond = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
      const then = [pStmt()]; const els = (peek()?.t === "id" && peek().v === "else") ? (next(), [pStmt()]) : [];
      return { t: "if", branches: [{ cond, body: then }], els };
    }
    if (k.t === "id" && k.v === "for") {
      next(); eat("op", "(");
      const isDecl = peek()?.t === "id" && (peek().v === "let" || peek().v === "const" || peek().v === "var");
      if (isDecl && peek(1)?.t === "id" && peek(2)?.t === "id" && peek(2).v === "of") {
        next(); const vn = next().v; next();
        const iter = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
        return { t: "forin", vars: [null, vn], iter, body: [pStmt()] };
      }
      const init = pStmt();
      const cond = peek()?.v === ";" ? { t: "lit", v: true } : readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";");
      const step = peek()?.v === ")" ? null : pForStep(); eat("op", ")");
      return { t: "forjs", init, cond, step, body: [pStmt()] };
    }
    if (k.t === "id" && k.v === "while") {
      next(); eat("op", "("); const cond = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
      return { t: "while", cond, body: [pStmt()] };
    }
    if (k.t === "id" && (k.v === "break" || k.v === "continue")) { next(); eat("op", ";"); return { t: k.v }; }
    if (k.t === "id" && k.v === "return") { next(); const e = peek()?.v === ";" ? { t: "lit", v: undefined } : readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";"); return { t: "ret", e }; }
    if (k.t === "id" && k.v === "function") {
      next(); const name = next()?.v; eat("op", "(");
      const params = []; while (peek() && !eat("op", ")")) { if (peek().t === "id") params.push({ name: next().v, def: null }); eat("op", ","); }
      const bodySt = pStmt();
      return { t: "fn", name, params, body: bodySt?.body || [bodySt] };
    }
    const step = pForStep(); eat("op", ";"); return step;
  }
  function pForStep() {
    if (peek()?.t === "id" && peek(1)?.t === "op" && (peek(1).v === "++" || peek(1).v === "--")) {
      const n = next().v, op = next().v === "++" ? "+=" : "-=";
      return { t: "assign", name: n, op, rhs: { t: "lit", v: 1 } };
    }
    if (peek()?.t === "id" && peek(1)?.t === "op" && ["=","+=","-=","*=","/=","%="].includes(peek(1).v)) {
      const n = next().v, op = next().v;
      return { t: "assign", name: n, op, rhs: readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ")")) };
    }
    return { t: "expr", e: readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ")")) };
  }
  const body = [];
  while (pos < toks.length) { const s = pStmt(); if (s) body.push(s); }
  return { body };
}

const _astCache = new Map();
function getCachedAst(kind, code) {
  const k = kind + "|" + code;
  let v = _astCache.get(k);
  if (v) return v;
  v = kind === "js" ? parseJsProg(code) : parsePineProg(code);
  if (_astCache.size >= 80) _astCache.clear();
  _astCache.set(k, v);
  return v;
}

function runScriptWorker(code, vals, arr, ctx = {}) {
  const _len = arr.length;
  if (!_len) return { plots: [], shapes: [], alertconds: [] };
  const o = arr.map(b => b.open), h = arr.map(b => b.high), l = arr.map(b => b.low), c = arr.map(b => b.close), vol = arr.map(b => b.volume), tm = arr.map(b => b.time);
  const hl2 = arr.map(b => (b.high + b.low) / 2), hlc3 = arr.map(b => (b.high + b.low + b.close) / 3);
  const ohlc4 = arr.map(b => (b.open + b.high + b.low + b.close) / 4), hlcc4 = arr.map(b => (b.high + b.low + b.close * 2) / 4);
  const tr = arr.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - c[i - 1]), Math.abs(b.low - c[i - 1])) : b.high - b.low);

  if (!isPineCode(code)) {
    const plots = [], shapes = [], alertconds = [], ast = getCachedAst("js", code);
    const sBin = f => (a, b) => { const A = Array.isArray(a) ? a : null, B = Array.isArray(b) ? b : null, L = (A || B).length, out = new Array(L); for (let i = 0; i < L; i++) { const x = A ? A[i] : a, y = B ? B[i] : b; out[i] = N_(x) || N_(y) ? null : f(x, y); } return out; };
    const sMa = (a, n) => mSma(a, n), sEm = (a, n) => mEma(a, n), sRm = (a, n) => mRma(a, n), sSt = (a, n) => mStdev(a, n);
    const sWm = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let s = 0, w = 0; for (let j = 0; j < n; j++) { const v = a[i - n + 1 + j]; if (N_(v)) return null; s += v * (j + 1); w += j + 1; } return s / w; });
    const sHi = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let mx = -Infinity; for (let j = i - n + 1; j <= i; j++) { if (N_(a[j])) return null; mx = Math.max(mx, a[j]); } return mx; });
    const sLo = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let mn = Infinity; for (let j = i - n + 1; j <= i; j++) { if (N_(a[j])) return null; mn = Math.min(mn, a[j]); } return mn; });
    const sCh = (a, n = 1) => a.map((v, i) => i < n || N_(v) || N_(a[i - n]) ? null : v - a[i - n]);
    const scope = {
      open: o, high: h, low: l, close: c, volume: vol, time: tm, hl2, hlc3, ohlc4, tr, Math, Number, Array, String, Boolean,
      sma: sMa, ema: sEm, rma: sRm, wma: sWm, stdev: sSt, highest: sHi, lowest: sLo, change: sCh,
      add: sBin((x, y) => x + y), sub: sBin((x, y) => x - y), mul: sBin((x, y) => x * y), div: sBin((x, y) => y === 0 ? null : x / y), gt: sBin((x, y) => x > y), lt: sBin((x, y) => x < y),
      crossover: mXover, crossunder: (a, b) => mXover(b, a), atr: (n = 14) => sRm(tr, n), rsi: (a, n = 14) => mRsi(a, n),
      indicator: () => {}, input: (label, def) => (vals && label in vals ? vals[label] : def),
      tfLabel,
      mtfMa: (kind, src, len, targetTf, field = "close") => {
        const fn = kind === "ema" ? sEm : (kind === "rma" ? sRm : (kind === "wma" ? sWm : sMa));
        const chartTf = ctx.tf || "1D";
        if (!targetTf || targetTf === "Gráfico" || targetTf === chartTf || !TF_SEC[targetTf]) return fn(src, len);
        const mtfArr = ctx.mtfMap?.[targetTf];
        if (!mtfArr || !mtfArr.length) return new Array(_len).fill(null);
        const mSrc = mtfArr.map(b => field === "open" ? b.open : field === "high" ? b.high : field === "low" ? b.low : field === "hl2" ? (b.high + b.low) / 2 : field === "hlc3" ? (b.high + b.low + b.close) / 3 : field === "ohlc4" ? (b.open + b.high + b.low + b.close) / 4 : field === "volume" ? b.volume : b.close);
        return mapMtfSeriesWorker(arr, mtfArr, fn(mSrc, len), chartTf, targetTf);
      },
      plot: (series, opt = {}) => { plots.push({ series: Array.isArray(series) ? series : [], title: opt.title || "", offset: opt.offset || 0 }); },
      hline: () => {},
      plotshape: (cond, opt = {}) => { shapes.push({ cond: Array.isArray(cond) ? cond : [], title: opt.title || "", text: opt.text || "", offset: opt.offset || 0 }); },
      alertcondition: (cond, title, message) => { alertconds.push({ cond: Array.isArray(cond) ? cond.map(Boolean) : [], title: title || "", message: message || "" }); }
    };
    const evJ = (n, sc) => {
      if (!n) return null;
      switch (n.t) {
        case "lit": return n.v;
        case "id": return n.n in sc ? sc[n.n] : undefined;
        case "arr": return n.els.map(x => evJ(x, sc));
        case "obj": { const res = {}; n.pairs.forEach(([k, v]) => { res[k] = evJ(v, sc); }); return res; }
        case "arrow": return (...a) => { const ns = Object.create(sc); n.params.forEach((p, i) => { ns[p] = a[i]; }); return evJ(n.body, ns); };
        case "mem": { const obj = evJ(n.o, sc); return obj == null ? undefined : obj[n.p]; }
        case "idx": { const obj = evJ(n.o, sc); return obj == null ? undefined : obj[evJ(n.i, sc)]; }
        case "un": { const v = evJ(n.x, sc); return n.op === "!" ? !v : -v; }
        case "or": return evJ(n.l, sc) || evJ(n.r, sc);
        case "and": return evJ(n.l, sc) && evJ(n.r, sc);
        case "tern": return evJ(n.c, sc) ? evJ(n.a, sc) : evJ(n.b, sc);
        case "bin": {
          const a = evJ(n.l, sc), b = evJ(n.r, sc);
          if (n.op === "+") return a + b; if (n.op === "-") return a - b; if (n.op === "*") return a * b;
          if (n.op === "/") return a / b; if (n.op === "%") return a % b; if (n.op === "==") return a == b;
          if (n.op === "!=") return a != b; if (n.op === "<") return a < b; if (n.op === "<=") return a <= b;
          if (n.op === ">") return a > b; return a >= b;
        }
        case "call": {
          const args = n.args.map(a => evJ(a, sc));
          if (n.f.t === "mem") { const obj = evJ(n.f.o, sc); return typeof obj?.[n.f.p] === "function" ? obj[n.f.p](...args) : null; }
          const fn = evJ(n.f, sc); return typeof fn === "function" ? fn(...args) : null;
        }
      }
    };
    const exJ = (st, sc) => {
      if (!st) return null;
      if (st.t === "block") { for (const s of st.body) { const r = exJ(s, sc); if (r) return r; } return null; }
      if (st.t === "expr") { evJ(st.e, sc); return null; }
      if (st.t === "assign") {
        const v = evJ(st.rhs, sc);
        if (!st.decl) { let o = sc; while (o && !Object.prototype.hasOwnProperty.call(o, st.name)) o = Object.getPrototypeOf(o); if (o && o !== Object.prototype) sc = o; }
        if (st.op === "=") sc[st.name] = v; else if (st.op === "+=") sc[st.name] += v; else if (st.op === "-=") sc[st.name] -= v; else if (st.op === "*=") sc[st.name] *= v; else if (st.op === "/=") sc[st.name] /= v; else sc[st.name] %= v;
        return null;
      }
      if (st.t === "tassign") { const arrV = evJ(st.rhs, sc) || []; st.vars.forEach((v, i) => { sc[v] = arrV[i]; }); return null; }
      if (st.t === "if") {
        for (const b of st.branches) if (evJ(b.cond, sc)) { const ns = Object.create(sc); for (const s of b.body) { const r = exJ(s, ns); if (r) return r; } return null; }
        const ns = Object.create(sc); for (const s of st.els) { const r = exJ(s, ns); if (r) return r; } return null;
      }
      if (st.t === "forjs") {
        const ns = Object.create(sc); if (st.init) exJ(st.init, ns);
        let g = 0; while (evJ(st.cond, ns) && g++ < 10000) { for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "brk") return null; if (r?.t === "ret") return r; if (r?.t === "cnt") break; } if (st.step) exJ(st.step, ns); }
        return null;
      }
      if (st.t === "forin") { for (const x of (evJ(st.iter, sc) || [])) { const ns = Object.create(sc); ns[st.vars[1]] = x; for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "brk") return null; if (r?.t === "ret") return r; } } return null; }
      if (st.t === "while") { let g = 0; while (evJ(st.cond, sc) && g++ < 10000) { for (const s of st.body) { const r = exJ(s, sc); if (r?.t === "brk") return null; if (r?.t === "ret") return r; } } return null; }
      if (st.t === "break") return { t: "brk" }; if (st.t === "continue") return { t: "cnt" };
      if (st.t === "ret") return { t: "ret", v: evJ(st.e, sc) };
      if (st.t === "fn") { sc[st.name] = (...a) => { const ns = Object.create(sc); st.params.forEach((p, i) => { ns[p.name] = a[i]; }); for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "ret") return r.v; } }; return null; }
    };
    for (const s of ast.body) exJ(s, scope);
    return { plots, shapes, alertconds };
  }

  // ---- Runtime Pine Script AST ----
  const prog = getCachedAst("pine", code);
  let _i = 0, meta = { name: "Script", overlay: false, timeframe: "", hasTf: false };
  const inputs = [], tfInps = new Set(), inpMap = new Map(), plotsMap = new Map(), shapesMap = new Map(), acMap = new Map(), secCache = new Map();
  const rootCtx = { V: {}, S: new Map(), varInit: {}, key: "0" }, fnCtxs = new Map();
  let curCtx = rootCtx, ctxPath = "0";
  const sym = ctx.sym || "", tf = ctx.tf || "1D", stepSec = TF_SEC[tf] || tfToSecWorker(tf, 86400);
  const __tfP = s => { s = String(s || "1D"); let m; if ((m = s.match(/^(\d+)m$/))) return m[1]; if ((m = s.match(/^(\d+)h$/))) return String(+m[1] * 60); if ((m = s.match(/^(\d*)D$/))) return m[1] && m[1] !== "1" ? m[1] + "D" : "D"; if ((m = s.match(/^(\d*)sem$/))) return m[1] && m[1] !== "1" ? m[1] + "W" : "W"; if ((m = s.match(/^(\d*)mes$/))) return m[1] && m[1] !== "1" ? m[1] + "M" : "M"; if ((m = s.match(/^(\d*)año$/))) return String((+(m[1] || 1)) * 12) + "M"; return s; };
  const tfP = __tfP(tf);
  const getSt = (node, init) => { let v = curCtx.S.get(node); if (!v) { v = init(); curCtx.S.set(node, v); } return v; };
  const __na = v => v == null || (typeof v === "number" && !Number.isFinite(v));
  const __tr = v => v !== false && v != null && v !== 0 && !Number.isNaN(v);
  const __add = (a, b) => typeof a === "string" || typeof b === "string" ? String(a ?? "") + String(b ?? "") : (__na(a) || __na(b) ? null : a + b);
  const __sub = (a, b) => __na(a) || __na(b) ? null : a - b, __mul = (a, b) => __na(a) || __na(b) ? null : a * b, __div = (a, b) => __na(a) || __na(b) || b === 0 ? null : a / b, __mod = (a, b) => __na(a) || __na(b) || b === 0 ? null : a % b;
  const defFn = (fn, params, aliases, wantsNode = false, wantsKw = false) => { fn.__params = params; fn.__aliases = aliases; fn.__node = wantsNode; fn.__kw = wantsKw; return fn; };
  const bufPush = (node, src) => { const st = getSt(node, () => ({ buf: new Array(_len).fill(null) })); st.buf[_i] = __na(src) ? null : src; return st.buf; };
  const smaAt = (b, n, i) => { n = Math.max(1, Math.trunc(n || 1)); if (i < n - 1) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) { if (b[j] == null) return null; s += b[j]; } return s / n; };
  const emaUp = (st, src, len, al) => { const n = Math.max(1, Math.trunc(len || 1)); if (__na(src)) return null; if (st.v == null) { st.sum += src; st.cnt++; if (st.cnt < n) return null; st.v = st.sum / n; return st.v; } st.v = src * al + st.v * (1 - al); return st.v; };

  const ta_sma = defFn((nd, s, n) => smaAt(bufPush(nd, s), n, _i), ["source","length"], { src:"source", len:"length" }, true);
  const ta_ema = defFn((nd, s, n) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), s, n, 2 / (Math.max(1, Math.trunc(n || 1)) + 1)), ["source","length"], { src:"source", len:"length" }, true);
  const ta_rma = defFn((nd, s, n) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), s, n, 1 / Math.max(1, Math.trunc(n || 1))), ["source","length"], { src:"source", len:"length" }, true);
  const ta_wma = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let sum = 0, w = 0; for (let j = 0; j < n; j++) { const v = b[_i - n + 1 + j]; if (v == null) return null; sum += v * (j + 1); w += j + 1; } return sum / w; }, ["source","length"], null, true);
  const ta_vwma = defFn((nd, s, len) => { const st = getSt(nd, () => ({ sv: new Array(_len).fill(null), v: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len || 1)); st.sv[_i] = __na(s) ? null : s * vol[_i]; st.v[_i] = vol[_i]; if (_i < n - 1) return null; let a = 0, b = 0; for (let j = _i - n + 1; j <= _i; j++) { if (st.sv[j] == null) return null; a += st.sv[j]; b += st.v[j]; } return b ? a / b : null; }, ["source","length"], null, true);
  const ta_stdev = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)), m = smaAt(b, n, _i); if (m == null) return null; let sq = 0; for (let j = _i - n + 1; j <= _i; j++) sq += (b[j] - m) ** 2; return Math.sqrt(sq / n); }, ["source","length"], null, true);
  const ta_hi = defFn((nd, s, len) => { if (len === undefined) { len = s; s = h[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mx = -Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (b[j] == null) return null; if (b[j] > mx) mx = b[j]; } return mx; }, ["source","length"], null, true);
  const ta_lo = defFn((nd, s, len) => { if (len === undefined) { len = s; s = l[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mn = Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (b[j] == null) return null; if (b[j] < mn) mn = b[j]; } return mn; }, ["source","length"], null, true);
  const ta_chg = defFn((nd, s, len = 1) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); return _i < n || b[_i] == null || b[_i - n] == null ? null : b[_i] - b[_i - n]; }, ["source","length"], null, true);
  const ta_roc = defFn((nd, s, len = 1) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); return _i < n || b[_i] == null || !b[_i - n] ? null : 100 * (b[_i] - b[_i - n]) / b[_i - n]; }, ["source","length"], null, true);
  const ta_rsi = defFn((nd, s, len = 14) => { const st = getSt(nd, () => ({ prev: null, u: { v: null, sum: 0, cnt: 0 }, d: { v: null, sum: 0, cnt: 0 } })), n = Math.max(1, Math.trunc(len)); if (__na(s)) return null; if (st.prev == null) { st.prev = s; return null; } const u = Math.max(s - st.prev, 0), d = Math.max(st.prev - s, 0); st.prev = s; const ur = emaUp(st.u, u, n, 1 / n), dr = emaUp(st.d, d, n, 1 / n); return ur == null || dr == null ? null : dr === 0 ? 100 : ur === 0 ? 0 : 100 - 100 / (1 + ur / dr); }, ["source","length"], null, true);
  const ta_atr = defFn((nd, len = 14) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), tr[_i], len, 1 / Math.max(1, Math.trunc(len))), ["length"], null, true);
  const ta_macd = defFn((nd, s, f = 12, sl = 26, sg = 9) => { const st = getSt(nd, () => ({ f: { v: null, sum: 0, cnt: 0 }, s: { v: null, sum: 0, cnt: 0 }, g: { v: null, sum: 0, cnt: 0 } })); const ef = emaUp(st.f, s, f, 2 / (f + 1)), es = emaUp(st.s, s, sl, 2 / (sl + 1)); if (ef == null || es == null) return [null, null, null]; const m = ef - es, sig = emaUp(st.g, m, sg, 2 / (sg + 1)); return [m, sig, sig == null ? null : m - sig]; }, ["source","fastlen","slowlen","siglen"], null, true);
  const ta_bb = defFn((nd, s, len = 20, mult = 2) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)), m = smaAt(b, n, _i); if (m == null) return [null, null, null]; let sq = 0; for (let j = _i - n + 1; j <= _i; j++) sq += (b[j] - m) ** 2; const dv = mult * Math.sqrt(sq / n); return [m, m + dv, m - dv]; }, ["series","length","mult"], { source:"series", src:"series" }, true);
  const ta_st = defFn((nd, f = 3, ap = 10) => { const st = getSt(nd, () => ({ atr: { v: null, sum: 0, cnt: 0 }, pu: null, pl: null, pa: null, pst: null })), a = emaUp(st.atr, tr[_i], ap, 1 / Math.max(1, Math.trunc(ap))); if (a == null) return [null, 1]; const s = hl2[_i]; let ub = s + f * a, lb = s - f * a; if (st.pl != null) { lb = (lb > st.pl || c[_i - 1] < st.pl) ? lb : st.pl; ub = (ub < st.pu || c[_i - 1] > st.pu) ? ub : st.pu; } const dir = st.pa == null ? 1 : st.pst === st.pu ? (c[_i] > ub ? -1 : 1) : (c[_i] < lb ? 1 : -1), res = dir === -1 ? lb : ub; st.pu = ub; st.pl = lb; st.pa = a; st.pst = res; return [res, dir]; }, ["factor","atrPeriod"], null, true);
  const ta_dmi = defFn((nd, dl = 14, as = 14) => { const st = getSt(nd, () => ({ tr: { v: null, sum: 0, cnt: 0 }, p: { v: null, sum: 0, cnt: 0 }, m: { v: null, sum: 0, cnt: 0 }, ax: { v: null, sum: 0, cnt: 0 } })); if (_i === 0) return [null, null, null]; const up = h[_i] - h[_i - 1], dn = l[_i - 1] - l[_i], pdm = (up > dn && up > 0) ? up : 0, mdm = (dn > up && dn > 0) ? dn : 0; const trr = emaUp(st.tr, tr[_i], dl, 1 / dl), pr = emaUp(st.p, pdm, dl, 1 / dl), mr = emaUp(st.m, mdm, dl, 1 / dl); if (!trr) return [null, null, null]; const pdi = 100 * pr / trr, mdi = 100 * mr / trr, dx = (pdi + mdi) ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; return [pdi, mdi, emaUp(st.ax, dx, as, 1 / as)]; }, ["diLength","adxSmoothing"], null, true);
  const ta_stoch = defFn((nd, s, hh, ll, len = 14) => { const st = getSt(nd, () => ({ h: new Array(_len).fill(null), l: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len)); st.h[_i] = hh; st.l[_i] = ll; if (_i < n - 1 || __na(s)) return null; let mx = -Infinity, mn = Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (st.h[j] == null || st.l[j] == null) return null; mx = Math.max(mx, st.h[j]); mn = Math.min(mn, st.l[j]); } return mx === mn ? 50 : 100 * (s - mn) / (mx - mn); }, ["source","high","low","length"], null, true);
  const ta_xo = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && a > b && st.pa <= st.pb; st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_xu = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && a < b && st.pa >= st.pb; st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_x = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && ((a > b && st.pa <= st.pb) || (a < b && st.pa >= st.pb)); st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_ris = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); if (_i < n) return false; for (let j = _i - n + 1; j <= _i; j++) if (b[j] == null || b[j - 1] == null || b[j] <= b[j - 1]) return false; return true; }, ["source","length"], null, true);
  const ta_fal = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); if (_i < n) return false; for (let j = _i - n + 1; j <= _i; j++) if (b[j] == null || b[j - 1] == null || b[j] >= b[j - 1]) return false; return true; }, ["source","length"], null, true);
  const ta_vw = defFn((nd, cond, src, occ = 0) => { const st = getSt(nd, () => ({ hits: [] })); if (__tr(cond)) st.hits.unshift(src); const k = Math.trunc(occ); return k >= 0 && k < st.hits.length ? st.hits[k] : null; }, ["condition","source","occurrence"], null, true);
  const ta_bs = defFn((nd, cond) => { const st = getSt(nd, () => ({ c: null })); if (__tr(cond)) st.c = 0; else if (st.c != null) st.c++; return st.c; }, ["condition"], null, true);
  const ta_ph = defFn((nd, s, lf, rt) => { if (rt === undefined) { rt = lf; lf = s; s = h[_i]; } const b = bufPush(nd, s); lf = Math.trunc(lf); rt = Math.trunc(rt); if (_i < lf + rt) return null; const p = _i - rt, v = b[p]; if (v == null) return null; for (let j = p - lf; j < p; j++) if (b[j] == null || b[j] >= v) return null; for (let j = p + 1; j <= p + rt; j++) if (b[j] == null || b[j] > v) return null; return v; }, ["source","leftbars","rightbars"], null, true);
  const ta_pl = defFn((nd, s, lf, rt) => { if (rt === undefined) { rt = lf; lf = s; s = l[_i]; } const b = bufPush(nd, s); lf = Math.trunc(lf); rt = Math.trunc(rt); if (_i < lf + rt) return null; const p = _i - rt, v = b[p]; if (v == null) return null; for (let j = p - lf; j < p; j++) if (b[j] == null || b[j] <= v) return null; for (let j = p + 1; j <= p + rt; j++) if (b[j] == null || b[j] < v) return null; return v; }, ["source","leftbars","rightbars"], null, true);
  const ta_hma = defFn((nd, s, len = 9) => { const st = getSt(nd, () => ({ a: new Array(_len).fill(null), c: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len)), n2 = Math.max(1, Math.floor(n / 2)), ns = Math.max(1, Math.round(Math.sqrt(n))); st.a[_i] = __na(s) ? null : s; const wm = (a, k) => { if (_i < k - 1) return null; let sm = 0, w = 0; for (let j = 0; j < k; j++) { if (a[_i - k + 1 + j] == null) return null; sm += a[_i - k + 1 + j] * (j + 1); w += j + 1; } return sm / w; }; const w1 = wm(st.a, n2), w2 = wm(st.a, n); st.c[_i] = (w1 != null && w2 != null) ? 2 * w1 - w2 : null; return wm(st.c, ns); }, ["source","length"], null, true);
  const ta_cci = defFn((nd, s, len = 20) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)), m = smaAt(b, n, _i); if (m == null) return null; let md = 0; for (let j = _i - n + 1; j <= _i; j++) md += Math.abs(b[j] - m); md /= n; return md === 0 ? 0 : (b[_i] - m) / (0.015 * md); }, ["source","length"], null, true);
  const ta_vwap = defFn((nd, s = hlc3[_i], anc, sm) => { const st = getSt(nd, () => ({ pv: 0, v: 0, p2v: 0, day: null })), rst = anc !== undefined ? __tr(anc) : (Math.floor(tm[_i] / 86400) !== st.day); if (rst) { st.day = Math.floor(tm[_i] / 86400); st.pv = 0; st.v = 0; st.p2v = 0; } const x = __na(s) ? hlc3[_i] : s; st.pv += x * vol[_i]; st.p2v += x * x * vol[_i]; st.v += vol[_i]; const vw = st.v ? st.pv / st.v : null; if (sm !== undefined) { const sd = st.v && vw != null ? Math.sqrt(Math.max(0, st.p2v / st.v - vw * vw)) : 0; return [vw, vw != null ? vw + sm * sd : null, vw != null ? vw - sm * sd : null]; } return vw; }, ["source","anchor","stdev_mult"], null, true);
  const ta_sum = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); if (_i < n - 1) return null; let sm = 0; for (let j = _i - n + 1; j <= _i; j++) { if (b[j] == null) return null; sm += b[j]; } return sm; }, ["source","length"], null, true);
  const ta_dev = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)), m = smaAt(b, n, _i); if (m == null) return null; let sm = 0; for (let j = _i - n + 1; j <= _i; j++) sm += Math.abs(b[j] - m); return sm / n; }, ["source","length"], null, true);
  const ta_bbw = defFn((nd, s, len = 20, mult = 2) => { const [m, u, lw] = ta_bb(nd, s, len, mult); return m ? (u - lw) / m : null; }, ["series","length","mult"], null, true);
  const ta_hb = defFn((nd, s, len) => { if (len === undefined) { len = s; s = h[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mx = -Infinity, bi = 0; for (let j = 0; j < n; j++) { const v = b[_i - j]; if (v == null) return null; if (v > mx) { mx = v; bi = -j; } } return bi; }, ["source","length"], null, true);
  const ta_lb = defFn((nd, s, len) => { if (len === undefined) { len = s; s = l[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mn = Infinity, bi = 0; for (let j = 0; j < n; j++) { const v = b[_i - j]; if (v == null) return null; if (v < mn) { mn = v; bi = -j; } } return bi; }, ["source","length"], null, true);
  const ta = { sma: ta_sma, ema: ta_ema, rma: ta_rma, wma: ta_wma, vwma: ta_vwma, hma: ta_hma, stdev: ta_stdev, variance: defFn((nd, s, l1) => { const v = ta_stdev(nd, s, l1); return v == null ? null : v * v; }, ["source","length"], null, true), dev: ta_dev, highest: ta_hi, lowest: ta_lo, highestbars: ta_hb, lowestbars: ta_lb, change: ta_chg, mom: ta_chg, roc: ta_roc, rsi: ta_rsi, atr: ta_atr, macd: ta_macd, bb: ta_bb, bbw: ta_bbw, supertrend: ta_st, dmi: ta_dmi, stoch: ta_stoch, crossover: ta_xo, crossunder: ta_xu, cross: ta_x, rising: ta_ris, falling: ta_fal, valuewhen: ta_vw, barssince: ta_bs, barsince: ta_bs, pivothigh: ta_ph, pivotlow: ta_pl, cci: ta_cci, vwap: ta_vwap, cum: defFn((nd, s) => { const st = getSt(nd, () => ({ s: 0 })); if (!__na(s)) st.s += s; return st.s; }, ["source"], null, true), max: ta_hi, min: ta_lo };
  Object.defineProperty(ta, "tr", { get: () => tr[_i] });
  const mw = fn => (...a) => a.some(__na) ? null : fn(...a);
  const math = { pi: Math.PI, e: Math.E, abs: mw(Math.abs), acos: mw(Math.acos), asin: mw(Math.asin), atan: mw(Math.atan), ceil: mw(Math.ceil), cos: mw(Math.cos), exp: mw(Math.exp), floor: mw(Math.floor), log: mw(Math.log), log10: mw(Math.log10), pow: mw(Math.pow), sin: mw(Math.sin), tan: mw(Math.tan), sign: mw(Math.sign), sqrt: x => __na(x) ? null : (x < 0 ? null : Math.sqrt(x)), round: (x, p) => __na(x) ? null : (p ? Number(x.toFixed(p)) : Math.round(x)), max: (...a) => { const v = a.filter(x => !__na(x)); return v.length === a.length && v.length ? Math.max(...v) : null; }, min: (...a) => { const v = a.filter(x => !__na(x)); return v.length === a.length && v.length ? Math.min(...v) : null; }, avg: (...a) => a.some(__na) ? null : a.reduce((s, x) => s + x, 0) / a.length, sum: ta_sum };
  const color = { aqua:"#00bcd4",black:"#000000",blue:"#2962ff",fuchsia:"#e040fb",gray:"#787b86",green:"#089981",lime:"#00e676",maroon:"#880e4f",navy:"#311b92",olive:"#808000",orange:"#ff9800",purple:"#9c27b0",red:"#f23645",silver:"#b2b5be",teal:"#00897b",white:"#ffffff",yellow:"#fdd835", new: (col) => col, rgb: () => "#4aa8ff", from_gradient: (v, lo, hi, c1, c2) => v > (lo + hi) / 2 ? c2 : c1 };
  const builtins = { open: o, high: h, low: l, close: c, volume: vol, hl2, hlc3, ohlc4, hlcc4, tr };
  const input = defFn((nd, defval, title, type, _1, _2, _3, _4, _5, kw = {}) => {
    const isSrc = defval && typeof defval === "object" && defval.__src, def = isSrc ? defval.__src : defval;
    let label = inpMap.get(nd);
    if (!label) {
      const base = title || kw.__fb || ("Parámetro " + (inputs.length + 1)); label = base;
      let k = 2; while (inputs.includes(label)) label = `${base} (${k++})`;
      inpMap.set(nd, label); inputs.push(label);
      if (type === "timeframe" || type === "resolution" || (typeof type === "function" && type === input.timeframe)) tfInps.add(label);
    }
    const chosen = vals && label in vals ? vals[label] : def;
    if (isSrc || type === "source") return builtins[chosen] ? builtins[chosen][_i] : c[_i];
    return chosen;
  }, ["defval","title","type","minval","maxval","step","options","tooltip"], null, true, true);
  input.int = defFn((nd, d, t, _1, _2, _3, _4, _5, kw = {}) => input(nd, d, t, "int", 0, 0, 0, null, "", kw), ["defval","title","minval","maxval","step","options","tooltip"], null, true, true);
  input.float = input.int;
  input.bool = defFn((nd, d, t, _1, kw = {}) => input(nd, !!d, t, "bool", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.string = defFn((nd, d, t, _1, _2, kw = {}) => input(nd, d, t, "string", 0, 0, 0, null, "", kw), ["defval","title","options","tooltip"], null, true, true);
  input.color = defFn((nd, d, t, _1, kw = {}) => input(nd, d || "#4aa8ff", t, "color", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.source = defFn((nd, d, t, _1, kw = {}) => input(nd, d || { __src: "close" }, t, "source", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.timeframe = defFn((nd, d, t, _1, _2, kw = {}) => input(nd, d ?? "", t, "timeframe", 0, 0, 0, null, "", kw), ["defval","title","options","tooltip"], null, true, true);
  input.enum = input.string; input.session = input.string; input.symbol = input.string; input.price = input.float; input.time = input.int;
  input.integer = "int"; input.bool_t = "bool"; input.float_t = "float"; input.string_t = "string"; input.source_t = "source"; input.resolution = "timeframe"; input.timeframe_t = "timeframe";

  const plot = defFn((nd, ser, title, _c, _w, _s, _tp, _hb, off, _j, _e, _sl, disp, _fo, kw = {}) => {
    let p = plotsMap.get(nd);
    if (!p) { p = { series: new Array(_len).fill(null), title: title || "", offset: off || 0, display: disp ?? kw.display }; plotsMap.set(nd, p); }
    p.series[_i] = __na(ser) ? null : ser;
  }, ["series","title","color","linewidth","style","trackprice","histbase","offset","join","editable","show_last","display","force_overlay"], null, true, true);
  const plotshape = defFn((nd, cond, title, style, loc, col, off, text, _tc, _e, _sz, _sl, disp, _fo, kw = {}) => {
    if ((disp ?? kw.display) === 0) return;
    let s = shapesMap.get(nd);
    if (!s) { s = { cond: new Array(_len).fill(false), title: title || "", text: text || "", offset: off || 0 }; shapesMap.set(nd, s); }
    s.cond[_i] = col === null ? false : (loc === "absolute" ? !__na(cond) : __tr(cond));
  }, ["series","title","style","location","color","offset","text","textcolor","editable","size","show_last","display","force_overlay"], null, true, true);
  const alertcondition = defFn((nd, cond, title, message) => {
    let ac = acMap.get(nd);
    if (!ac) { ac = { cond: new Array(_len).fill(false), title: title || ("Alerta " + (acMap.size + 1)), message: message || "" }; acMap.set(nd, ac); }
    ac.cond[_i] = __tr(cond);
  }, ["condition","title","message"], null, true);

  const stub = new Proxy(() => stub, { get: (_, p) => p === Symbol.toPrimitive ? () => null : stub, apply: () => stub });
  const indicator = defFn((title, shorttitle, overlay, _f, _p, _s, _m, _ml, _mlb, _epz, _mbc, _cbc, timeframeArg, _tfg, kw = {}) => {
    if (typeof shorttitle === "boolean") overlay = shorttitle;
    const tfa = timeframeArg !== undefined ? timeframeArg : kw.timeframe;
    meta = { name: title || "Script", overlay: !!overlay, timeframe: tfa != null ? String(tfa) : "", hasTf: tfa !== undefined };
  }, ["title","shorttitle","overlay","format","precision","scale","max_bars_back","max_lines_count","max_labels_count","explicit_plot_zorder","max_boxes_count","calc_bars_count","timeframe","timeframe_gaps"], null, false, true);
  const strategy = new Proxy(defFn((title, shorttitle, overlay, _f, _p, _s, _m, _ml, _mlb, _epz, _mbc, _cbc, timeframeArg, _tfg, kw = {}) => {
    if (typeof shorttitle === "boolean") overlay = shorttitle;
    const tfa = timeframeArg !== undefined ? timeframeArg : kw.timeframe;
    meta = { name: title || "Estrategia", overlay: !!overlay, timeframe: tfa != null ? String(tfa) : "", hasTf: tfa !== undefined };
  }, ["title","shorttitle","overlay","format","precision","scale","max_bars_back","max_lines_count","max_labels_count","explicit_plot_zorder","max_boxes_count","calc_bars_count","timeframe","timeframe_gaps"], null, false, true), { get: (t, p) => p in t ? t[p] : stub });
  const ticker = { heikinashi: s => ({ __ha: s || sym, toString: () => s || sym, valueOf: () => s || sym }), renko: s => s || sym, kagi: s => s || sym, linebreak: s => s || sym, pointfigure: s => s || sym, standard: s => s || sym, new: (_p, t) => t || sym, inherit: (_f, t) => t || sym, modify: s => s || sym, toString: () => sym, valueOf: () => sym };
  const timeframeObj = { period: tfP, main_period: tfP, isintraday: /^\d+$/.test(tfP), isdaily: /D$/.test(tfP), isweekly: /W$/.test(tfP), ismonthly: /M$/.test(tfP), isdwm: /[DWM]$/.test(tfP), isminutes: /^\d+$/.test(tfP), multiplier: parseInt(tfP) || 1, in_seconds: t => t ? tfToSecWorker(t, stepSec) : stepSec,
    change: defFn((nd, t) => { const st = getSt(nd, () => ({ p: null })), k = Math.floor(tm[_i] / tfToSecWorker(t, 86400)); const ch = st.p !== null && st.p !== k; st.p = k; return ch; }, ["timeframe"], null, true) };
  const requestObj = {
    security: defFn((nd, s, t, e, _gaps, lookahead) => {
      const myPath = ctxPath + ":" + (nd?.sid || ""), isHa = !!(s && s.__ha);
      if (ctx._inSec) {
        const val = (isHa && e === c[_i]) ? ohlc4[_i] : e;
        if (ctx._secPath === myPath && ctx._cap) ctx._cap[_i] = val;
        return val;
      }
      const sameSym = !s || isHa || s === sym || s === "syminfo.tickerid" || s === "syminfo.ticker";
      const targetTfKey = pineTfToKey(t), wantTf = !!(targetTfKey && targetTfKey !== tf);
      const wantCustomHtf = !targetTfKey && typeof t === "string" && t && t !== tfP && tfToSecWorker(t, stepSec) > stepSec;
      if (wantTf || wantCustomHtf || isHa) {
        const secKey = myPath + "|" + (t || "") + "|" + (isHa ? 1 : 0) + "|" + (lookahead || 0) + "|" + (sameSym ? "" : String(s));
        let ent = secCache.get(secKey);
        if (!ent) {
          try {
            const targetSym = sameSym ? sym : String(s);
            let secBars = null;
            if (wantTf) {
              secBars = sameSym ? ctx.mtfMap?.[targetTfKey] : ctx.mtfMap?.[targetSym + "|" + targetTfKey];
              if (!secBars && ctx._needMtf) ctx._needMtf.add(targetSym === sym ? targetTfKey : (targetSym + "|" + targetTfKey));
              if (!secBars && sameSym && tfToSecWorker(targetTfKey, stepSec) > stepSec) secBars = getHtfBarsWorker(arr, t, false);
              if (secBars && isHa) secBars = toHaBarsWorker(secBars);
            } else if (sameSym && (wantCustomHtf || isHa)) {
              secBars = getHtfBarsWorker(arr, (isHa && (!t || t === tfP || targetTfKey === tf)) ? tf : t, isHa);
            }
            if (secBars && secBars.length) {
              const secOut = new Array(secBars.length).fill(null);
              runScriptWorker(code, vals, secBars, { sym: targetSym, tf: targetTfKey || tf, _inSec: true, _secPath: myPath, _cap: secOut, allowAutoTf: false, _needMtf: ctx._needMtf });
              ent = { mapped: mapMtfSeriesWorker(arr, secBars, secOut, tf, targetTfKey || (t || tf)) };
            } else {
              ent = { mapped: new Array(_len).fill(null) };
            }
            secCache.set(secKey, ent);
          } catch { ent = { mapped: new Array(_len).fill(null) }; secCache.set(secKey, ent); }
        }
        return ent.mapped[_i];
      }
      return (isHa && e === c[_i]) ? ohlc4[_i] : e;
    }, ["symbol","timeframe","expression","gaps","lookahead","ignore_invalid_symbol"], null, true, true),
    security_lower_tf: defFn((_s, _t, e) => [e], ["symbol","timeframe","expression"])
  };
const __ax = (a, k) => k < 0 ? a.length + k : k;
  const __mkArr = a => Object.assign(a, { get: k => a[__ax(a, k)] ?? null, set: (k, v) => { a[__ax(a, k)] = v; }, push: v => Array.prototype.push.call(a, v), pop: () => Array.prototype.pop.call(a), shift: () => Array.prototype.shift.call(a), unshift: v => Array.prototype.unshift.call(a, v), remove: k => a.splice(__ax(a, k), 1)[0] ?? null, insert: (k, v) => a.splice(__ax(a, k), 0, v), size: () => a.length, clear: () => { a.length = 0; }, sum: () => a.reduce((s, x) => s + (__na(x) ? 0 : x), 0), avg: () => a.length ? a.reduce((s, x) => s + (__na(x) ? 0 : x), 0) / a.length : null, min: () => a.length ? Math.min(...a) : null, max: () => a.length ? Math.max(...a) : null, includes: v => Array.prototype.includes.call(a, v), indexof: v => Array.prototype.indexOf.call(a, v), slice: (x, y) => __mkArr(Array.prototype.slice.call(a, x, y)), copy: () => __mkArr(Array.prototype.slice.call(a)), sort: () => Array.prototype.sort.call(a, (x, y) => x - y), reverse: () => Array.prototype.reverse.call(a), first: () => a[0] ?? null, last: () => a[a.length - 1] ?? null });
  const arrayNS = new Proxy({
    new_float: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), new_int: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), new_bool: (n = 0, v = false) => __mkArr(new Array(n).fill(v)), new_string: (n = 0, v = "") => __mkArr(new Array(n).fill(v)), new_color: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), from: (...v) => __mkArr(v),
    get: (a, k) => a ? (a[__ax(a, k)] ?? null) : null, set: (a, k, v) => { if (a) a[__ax(a, k)] = v; }, push: (a, v) => a && a.push(v), pop: a => a && a.pop(), shift: a => a && a.shift(), unshift: (a, v) => a && a.unshift(v),
    remove: (a, k) => a ? (a.splice(__ax(a, k), 1)[0] ?? null) : null, insert: (a, k, v) => a && a.splice(__ax(a, k), 0, v), size: a => a ? a.length : 0, clear: a => { if (a) a.length = 0; },
    sum: a => a ? a.reduce((s, x) => s + (__na(x) ? 0 : x), 0) : 0, avg: a => a && a.length ? arrayNS.sum(a) / a.length : null, min: a => a && a.length ? Math.min(...a) : null, max: a => a && a.length ? Math.max(...a) : null,
    includes: (a, v) => a ? a.includes(v) : false, indexof: (a, v) => a ? a.indexOf(v) : -1, slice: (a, x, y) => a ? __mkArr(a.slice(x, y)) : __mkArr([]), copy: a => a ? __mkArr(a.slice()) : __mkArr([]),
    binary_search_leftmost: (a, v) => { if (!a || !a.length) return 0; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo < a.length && a[lo] === v ? lo : lo - 1; },
    binary_search_rightmost: (a, v) => { if (!a || !a.length) return 0; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m + 1; else hi = m; } return lo > 0 && a[lo - 1] === v ? lo - 1 : lo; },
    sort: (a, o) => { if (a) Array.prototype.sort.call(a, (x, y) => o === "descending" || o === -1 ? y - x : x - y); return null; }, reverse: a => { if (a) Array.prototype.reverse.call(a); return null; }, first: a => a && a.length ? a[0] : null, last: a => a && a.length ? a[a.length - 1] : null
  }, { get: (t, p) => p in t ? t[p] : () => __mkArr([]) });
  const env = {
    get open() { return o[_i]; }, get high() { return h[_i]; }, get low() { return l[_i]; }, get close() { return c[_i]; },
    get volume() { return vol[_i]; }, get time() { return tm[_i] * 1000; }, get hl2() { return hl2[_i]; }, get hlc3() { return hlc3[_i]; }, get ohlc4() { return ohlc4[_i]; }, get hlcc4() { return hlcc4[_i]; }, get tr() { return tr[_i]; },
    get bar_index() { return _i; }, get last_bar_index() { return _len - 1; }, get timenow() { return Date.now(); },
    ta, math, color, input, plot, plotshape, plotchar: plotshape, plotarrow: () => {}, alertcondition, hline: () => {}, fill: () => {}, bgcolor: () => {}, barcolor: () => {}, indicator, study: indicator, strategy, alert: stub,
    shape: { xcross:"xcross",cross:"cross",triangleup:"triangleup",triangledown:"triangledown",flag:"flag",circle:"circle",arrowup:"arrowup",arrowdown:"arrowdown",labelup:"labelup",labeldown:"labeldown",square:"square",diamond:"diamond" },
    location: { abovebar:"abovebar",belowbar:"belowbar",top:"top",bottom:"bottom",absolute:"absolute" }, display: { none:0, all:15 }, size: { auto:"auto",tiny:"tiny",small:"small",normal:"normal",large:"large",huge:"huge" },
    extend: { none:"none",right:"right",left:"left",both:"both" }, xloc: { bar_index:"bar_index",bar_time:"bar_time" }, yloc: { price:"price",abovebar:"abovebar",belowbar:"belowbar" }, position: { top_right:"tr" },
    barstate: { get isfirst() { return _i === 0; }, get islast() { return _i === _len - 1; }, isconfirmed: true, ishistory: true, isrealtime: false },
    syminfo: { ticker: sym, tickerid: sym }, ticker, timeframe: timeframeObj,
    tickerid: sym, heikinashi: ticker.heikinashi, security: requestObj.security,
    period: tfP, interval: timeframeObj.multiplier, isintraday: timeframeObj.isintraday, isdaily: timeframeObj.isdaily, isweekly: timeframeObj.isweekly, ismonthly: timeframeObj.ismonthly, isdwm: timeframeObj.isdwm,
    request: requestObj,
    line: stub, label: stub, box: stub, table: stub, array: arrayNS, str: { tostring: (x) => __na(x) ? "NaN" : String(x), tonumber: Number },
    nz: (x, r = 0) => __na(x) ? r : x, iff: (c0, a, b) => __tr(c0) ? a : b, fixnan: defFn((nd, s) => { const st = getSt(nd, () => ({ v: null })); if (!__na(s)) st.v = s; return st.v; }, ["source"], null, true),
    __na, int: x => __na(x) ? null : Math.trunc(Number(x)), float: x => __na(x) ? null : Number(x), bool: x => __tr(x), string: x => __na(x) ? "" : String(x),
    sma: ta_sma, ema: ta_ema, rma: ta_rma, wma: ta_wma, vwma: ta_vwma, hma: ta_hma, rsi: ta_rsi, macd: ta_macd, bb: ta_bb, atr: ta_atr, stdev: ta_stdev, highest: ta_hi, lowest: ta_lo, change: ta_chg, roc: ta_roc, crossover: ta_xo, crossunder: ta_xu, cross: ta_x, rising: ta_ris, falling: ta_fal, valuewhen: ta_vw, barssince: ta_bs, pivothigh: ta_ph, pivotlow: ta_pl, supertrend: ta_st, dmi: ta_dmi, stoch: ta_stoch, cci: ta_cci, vwap: ta_vwap,
    abs: math.abs, max: math.max, min: math.min, avg: math.avg, sum: ta_sum, pow: math.pow, sqrt: math.sqrt, round: math.round, floor: math.floor, ceil: math.ceil
  };

  const setV = (name, val) => { (curCtx.V[name] || (curCtx.V[name] = new Array(_len).fill(null)))[_i] = val; };
  const getV = (name, off) => { const arr = curCtx.V[name] || rootCtx.V[name]; if (!arr || off == null) return null; const k = _i - Math.trunc(off); return k >= 0 && k < _len ? arr[k] : null; };
  const evP = (n, sc) => {
    if (!n) return null;
    switch (n.t) {
      case "lit": return n.v;
      case "id": return n.n in sc ? sc[n.n] : (n.n in env ? env[n.n] : null);
      case "arr": return n.els.map(x => evP(x, sc));
      case "mem": { const o0 = evP(n.o, sc); return o0 == null ? null : o0[n.p]; }
      case "un": { const v = evP(n.x, sc); return n.op === "!" ? !__tr(v) : (__na(v) ? null : -v); }
      case "or": return __tr(evP(n.l, sc)) || __tr(evP(n.r, sc));
      case "and": return __tr(evP(n.l, sc)) && __tr(evP(n.r, sc));
      case "tern": return __tr(evP(n.c, sc)) ? evP(n.a, sc) : evP(n.b, sc);
      case "bin": {
        const a = evP(n.l, sc), b = evP(n.r, sc);
        if (n.op === "+") return __add(a, b); if (n.op === "-") return __sub(a, b); if (n.op === "*") return __mul(a, b);
        if (n.op === "/") return __div(a, b); if (n.op === "%") return __mod(a, b);
        if (n.op === "==") return !__na(a) && !__na(b) && a === b; if (n.op === "!=") return __na(a) || __na(b) || a !== b;
        return __na(a) || __na(b) ? false : n.op === "<" ? a < b : n.op === "<=" ? a <= b : n.op === ">" ? a > b : a >= b;
      }
      case "idx": {
        const off = evP(n.i, sc);
        if (n.o.t === "id" && n.o.n in sc) return getV(n.o.n, off);
        if (n.o.t === "id" && n.o.n in builtins) { const k = _i - Math.trunc(off); return k >= 0 && k < _len ? builtins[n.o.n][k] : null; }
        if (n.o.t === "id" && n.o.n === "time") { const k = _i - Math.trunc(off); return k >= 0 && k < _len ? tm[k] * 1000 : null; }
        const val = evP(n.o, sc);
        if (Array.isArray(val)) return off >= 0 && off < val.length ? val[Math.trunc(off)] : null;
        const buf = getSt(n, () => new Array(_len).fill(null)); buf[_i] = val;
        if (off == null) return null; const k = _i - Math.trunc(off); return k >= 0 && k < _len ? buf[k] : null;
      }
      case "call": {
        const uf = n.f.t === "id" ? prog.fns.get(n.f.n) : null;
        if (uf) {
          const prevCtx = curCtx, prevPath = ctxPath, nk = ctxPath + ":" + n.sid;
          let nc = fnCtxs.get(nk); if (!nc) { nc = { V: {}, S: new Map(), varInit: {}, key: nk }; fnCtxs.set(nk, nc); }
          curCtx = nc; ctxPath = nk;
          try {
            const ns = Object.create(sc), posA = n.args.map(a => evP(a, sc)), kwM = {}; n.kw.forEach(([k, v]) => { kwM[k] = evP(v, sc); });
            uf.params.forEach((p, k) => { ns[p.name] = p.name in kwM ? kwM[p.name] : (posA[k] !== undefined ? posA[k] : (p.def ? evP(p.def, ns) : undefined)); });
            const r = exBlock(uf.body, ns, true); return r?.v ?? null;
          } finally { curCtx = prevCtx; ctxPath = prevPath; }
        }
        const fn = evP(n.f, sc);
        if (typeof fn !== "function") return null;
        const pos = n.args.map(a => evP(a, sc));
        if (fn.__params) {
          const a = [...pos], kw = {}; n.kw.forEach(([k, v]) => { const kv = evP(v, sc); kw[k] = kv; const ix = fn.__params.indexOf(fn.__aliases?.[k] || k); if (ix >= 0) a[ix] = kv; });
          if (n.fb) kw.__fb = n.fb;
          if (fn.__kw) { while (a.length < fn.__params.length) a.push(undefined); return fn.__node ? fn(n, ...a, kw) : fn(...a, kw); }
          return fn.__node ? fn(n, ...a) : fn(...a);
        }
        return fn(...pos);
      }
    }
  };
  const exBlock = (stmts, sc, wantVal = false) => {
    let lastV = null;
    for (const st of stmts) {
      if (st.t === "break" || st.t === "continue") return { ctrl: st.t };
      if (st.t === "expr") { lastV = evP(st.e, sc); continue; }
      if (st.t === "assign") {
        let v;
        if (st.isVar && curCtx.varInit[st.name]) v = _i > 0 && curCtx.V[st.name] ? curCtx.V[st.name][_i - 1] : null;
        else {
          if (st.isVar) curCtx.varInit[st.name] = true;
          const rv = (st.rhs.t === "if" || st.rhs.t === "switch") ? exBlock([st.rhs], sc, true).v : evP(st.rhs, sc);
          v = st.op === "=" || st.op === ":=" ? rv : st.op === "+=" ? __add(sc[st.name], rv) : st.op === "-=" ? __sub(sc[st.name], rv) : st.op === "*=" ? __mul(sc[st.name], rv) : st.op === "/=" ? __div(sc[st.name], rv) : __mod(sc[st.name], rv);
        }
        sc[st.name] = v; setV(st.name, v); lastV = v; continue;
      }
      if (st.t === "tassign") {
        const key = "__tup_" + st.vars.join("_");
        if (st.isVar && curCtx.varInit[key]) st.vars.forEach(vn => { const v = _i > 0 && curCtx.V[vn] ? curCtx.V[vn][_i - 1] : null; sc[vn] = v; setV(vn, v); });
        else {
          if (st.isVar) curCtx.varInit[key] = true;
          const rv = (st.rhs.t === "if" || st.rhs.t === "switch") ? exBlock([st.rhs], sc, true).v : (evP(st.rhs, sc) || []);
          st.vars.forEach((vn, k) => { sc[vn] = rv[k]; setV(vn, rv[k]); });
        }
        continue;
      }
      if (st.t === "if") {
        let hit = false;
        for (const br of st.branches) if (__tr(evP(br.cond, sc))) { hit = true; const r = exBlock(br.body, sc, wantVal); if (r.ctrl) return r; lastV = r.v; break; }
        if (!hit && st.els.length) { const r = exBlock(st.els, sc, wantVal); if (r.ctrl) return r; lastV = r.v; }
        continue;
      }
      if (st.t === "switch") {
        const swv = st.sw ? evP(st.sw, sc) : null;
        for (const cs of st.cases) {
          const ok = !cs.pats || cs.pats.some(p => { const pv = evP(p, sc); return st.sw ? (!__na(swv) && !__na(pv) && swv === pv) : __tr(pv); });
          if (ok) { const r = exBlock(cs.body, sc, wantVal); if (r.ctrl) return r; lastV = r.v; break; }
        }
        continue;
      }
      if (st.t === "forr") {
        const a = evP(st.from, sc), b = evP(st.to, sc), sp = st.step ? ((a <= b ? 1 : -1) * Math.abs(evP(st.step, sc))) : (a <= b ? 1 : -1);
        for (let x = a; sp >= 0 ? x <= b : x >= b; x += sp) { sc[st.v] = x; const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; }
        continue;
      }
      if (st.t === "forin") {
        for (const [ki, xv] of (evP(st.iter, sc) || []).entries()) { if (st.vars[0]) sc[st.vars[0]] = ki; sc[st.vars[1]] = xv; const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; }
        continue;
      }
      if (st.t === "while") { let g = 0; while (__tr(evP(st.cond, sc)) && g++ < 2000) { const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; } }
    }
    return { v: lastV };
  };
  const rootScope = {};
  for (_i = 0; _i < _len; _i++) {
    exBlock(prog.body, rootScope, false);
    if (_i === 0 && !ctx._inSec && !ctx._inMtf && ctx.allowAutoTf !== false) {
      const hasTfInp = tfInps.size > 0;
      if (!hasTfInp || meta.hasTf) {
        const tfLbl = inputs.includes("Temporalidad") ? (inputs.includes("Temporalidad del indicador") ? null : "Temporalidad del indicador") : "Temporalidad";
        if (tfLbl) {
          inputs.unshift(tfLbl);
          const chosenTf = (vals && tfLbl in vals) ? vals[tfLbl] : (meta.timeframe || "");
          const targetTf = pineTfToKey(chosenTf);
          const customHtf = !targetTf && chosenTf && chosenTf !== "Gráfico" && !/^chart$/i.test(String(chosenTf)) && tfToSecWorker(chosenTf, stepSec) > stepSec;
          if ((targetTf && targetTf !== tf) || customHtf) {
            const mtfArr = targetTf ? ctx.mtfMap?.[targetTf] : getHtfBarsWorker(arr, chosenTf, false);
            if (!mtfArr || !mtfArr.length) {
              if (targetTf && ctx._needMtf) ctx._needMtf.add(targetTf);
              return { plots: [], shapes: [], alertconds: [] };
            }
            const effTf = targetTf || chosenTf;
            const mRes = runScriptWorker(code, vals, mtfArr, { ...ctx, tf: effTf, _inMtf: true });
            return mapMtfResWorker(mRes, arr, mtfArr, tf, effTf);
          }
        }
      }
    }
  }
  return { plots: [...plotsMap.values()], shapes: [...shapesMap.values()], alertconds: [...acMap.values()] };
}

function refVal(ref, runMap, arr, i) {
  if (i < 0 || i >= arr.length) return null;
  if (ref.type === "val") return Number(ref.val);
  if (ref.type === "price") {
    const b = arr[i];
    if (ref.field === "open") return b.open; if (ref.field === "high") return b.high; if (ref.field === "low") return b.low;
    if (ref.field === "hl2") return (b.high + b.low) / 2; if (ref.field === "hlc3") return (b.high + b.low + b.close) / 3;
    if (ref.field === "ohlc4") return (b.open + b.high + b.low + b.close) / 4; if (ref.field === "volume") return b.volume;
    return b.close;
  }
  const r = runMap.get(ref.key); if (!r) return null;
  if (ref.type === "plot") {
    let p = r.plots[ref.plotIdx];
    if ((!p || (ref.plotTitle && p.title && p.title !== ref.plotTitle)) && ref.plotTitle) p = r.plots.find(x => x.title === ref.plotTitle) || p;
    if (!p) return null;
    const si = i - (p.offset ? Math.trunc(p.offset) : 0);
    return si >= 0 && si < p.series.length ? p.series[si] : null;
  }
  if (ref.type === "signal") {
    if (ref.sigKind === "alertcond") {
      let ac = (r.alertconds || [])[ref.sigIdx];
      if ((!ac || (ref.sigTitle && ac.title !== ref.sigTitle)) && ref.sigTitle) ac = (r.alertconds || []).find(x => x.title === ref.sigTitle) || ac;
      return ac ? !!ac.cond[i] : false;
    }
    let sh = (r.shapes || [])[ref.sigIdx];
    if ((!sh || (ref.sigTitle && (sh.text || sh.title) !== ref.sigTitle)) && ref.sigTitle) sh = (r.shapes || []).find(x => (x.text || x.title) === ref.sigTitle) || sh;
    if (!sh) return false;
    const si = i - (sh.offset ? Math.trunc(sh.offset) : 0);
    if (si < 0 || si >= sh.cond.length) return false;
    const sv = sh.cond[si];
    return sv !== false && sv != null && sv !== 0 && !(typeof sv === "number" && Number.isNaN(sv));
  }
  return null;
}
function evalCond(c, runMap, arr, idx) {
  if (c.left.type === "signal" || c.op === "true") return !!refVal(c.left, runMap, arr, idx);
  const a1 = refVal(c.left, runMap, arr, idx), b1 = refVal(c.right, runMap, arr, idx);
  if (N_(a1) || N_(b1)) return false;
  if (c.op === "gt") return a1 > b1; if (c.op === "ge") return a1 >= b1; if (c.op === "lt") return a1 < b1; if (c.op === "le") return a1 <= b1;
  if (idx < 1) return false;
  const a0 = refVal(c.left, runMap, arr, idx - 1), b0 = refVal(c.right, runMap, arr, idx - 1);
  if (N_(a0) || N_(b0)) return false;
  if (c.op === "xup") return a1 > b1 && a0 <= b0; if (c.op === "xdn") return a1 < b1 && a0 >= b0;
  return (a1 > b1 && a0 <= b0) || (a1 < b1 && a0 >= b0);
}
function evalAlertMatchW(a, runMap, arr, idx) {
  const conds = a && Array.isArray(a.conds) ? a.conds : [];
  if (!conds.length) return false;
  const cur = conds.map(c => evalCond(c, runMap, arr, idx));
  if (a.logic === "OR") return cur.some(Boolean);
  const win = Math.max(1, Math.min(30, Math.trunc(+a.withinBars) || 1));
  if (win <= 1 || conds.length < 2) return cur.every(Boolean);
  if (cur.every(Boolean)) return true;
  if (!cur.some(Boolean)) return false;
  const winAt = at => {
    if (at < 0) return false;
    const from = Math.max(0, at - win + 1);
    return conds.every(c => {
      for (let k = at; k >= from; k--) if (evalCond(c, runMap, arr, k)) return true;
      return false;
    });
  };
  if (!winAt(idx)) return false;
  if (idx > 0 && winAt(idx - 1)) return false;
  return true;
}

function runFastSpikeWorker(vals, arr) {
  const L = arr.length, len = Math.max(1, Math.trunc((vals && "Longitud ATR para Spike" in vals ? +vals["Longitud ATR para Spike"] : 14) || 14));
  const mult = vals && "Sensibilidad (Mult. ATR)" in vals ? +vals["Sensibilidad (Mult. ATR)"] : 2.5;
  const bf = vals && "Filtro Cuerpo Mínimo (ATR mult.)" in vals ? +vals["Filtro Cuerpo Mínimo (ATR mult.)"] : 0.3;
  const up = new Array(L).fill(false), dn = new Array(L).fill(false), any = new Array(L).fill(false);
  let rma = null, cnt = 0;
  for (let i = 0; i < L; i++) {
    const b = arr[i], pc = i ? arr[i - 1].close : b.close;
    const tr = i ? Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)) : (b.high - b.low);
    cnt++; rma = rma == null ? tr : (rma * (len - 1) + tr) / len;
    if (cnt >= len) {
      const rng = b.high - b.low, body = Math.abs(b.close - b.open);
      if (rng > rma * mult && body > rma * bf) {
        if (b.close > b.open) { up[i] = true; any[i] = true; }
        else if (b.close < b.open) { dn[i] = true; any[i] = true; }
      }
    }
  }
  return {
    plots: [],
    shapes: [
      { cond: up, title: "Spike ARRIBA", text: "", offset: 0 },
      { cond: dn, title: "Spike ABAJO", text: "", offset: 0 }
    ],
    alertconds: [
      { cond: up, title: "Spike ARRIBA", message: "El precio hizo un spike ARRIBA" },
      { cond: dn, title: "Spike ABAJO", message: "El precio hizo un spike ABAJO" },
      { cond: any, title: "CUALQUIER Spike (Arriba/Abajo)", message: "El precio hizo un spike Arriba o Abajo" }
    ]
  };
}
// Canales de Soporte y Resistencia en JS nativo: mismo cálculo que el indicador de la app (id "sr")
function runSrWorker(vals, arr, SR_RECENT = 60) {
  const num = (k, d) => (vals && k in vals && Number.isFinite(+vals[k]) ? +vals[k] : d);
  const prd = Math.trunc(num("Periodo del Pivote", 10)), chW = num("Ancho máximo del canal %", 5);
  const minStr = num("Fuerza mínima", 1), maxSr = Math.trunc(num("Número máximo de S/R", 6)) - 1, back = Math.trunc(num("Periodo de revisión", 290));
  const hl = !vals || !("Fuente" in vals) || vals["Fuente"] === "Máximo/Mínimo";
  const L = arr.length, hi = arr.map(b => b.high), lo = arr.map(b => b.low), cl = arr.map(b => b.close);
  const s1 = arr.map(b => hl ? b.high : Math.max(b.close, b.open)), s2 = arr.map(b => hl ? b.low : Math.min(b.close, b.open));
  const pivot = (src, i, dir) => {
    const p = i - prd; if (p < prd) return null;
    const v = src[p];
    for (let j = p - prd; j < p; j++) if ((src[j] - v) * dir >= 0) return null;
    for (let j = p + 1; j <= i; j++) if ((src[j] - v) * dir > 0) return null;
    return v;
  };
  let evAt = 0;
  const pv = [], pl = [], sr = new Array(20).fill(0);
  const zona = new Array(L).fill(0), resB = new Array(L).fill(false), supB = new Array(L).fill(false);
  // las alertas solo miran las últimas velas: basta calcular los canales vigentes en ellas
  const from = Math.max(0, L - SR_RECENT);
  let dirty = false;
  for (let i = 0; i < L; i++) {
    const ph = pivot(s1, i, 1), pw = pivot(s2, i, -1);
    if (ph || pw) {
      pv.unshift(ph || pw); pl.unshift(i);
      while (i - pl[pl.length - 1] > back) { pv.pop(); pl.pop(); }
      dirty = true; evAt = i;
    }
    if (i >= from && dirty) {
      dirty = false;
      const i2 = evAt;
      let width = null;
      if (i2 >= 299) {
        let mx = -Infinity, mn = Infinity;
        for (let j = i2 - 299; j <= i2; j++) { if (hi[j] > mx) mx = hi[j]; if (lo[j] < mn) mn = lo[j]; }
        width = (mx - mn) * chW / 100;
      }
      const n = pv.length, sup = pv.map(v => {
        let a = v, b = v, str = 0;
        if (width != null) for (const c of pv) if ((c <= b ? b - c : c - a) <= width) {
          if (c <= b) a = Math.min(a, c); else b = Math.max(b, c);
          str += 20;
        }
        return [str, b, a];
      });
      for (const z of sup) {
        const [, h, l] = z;
        for (let y = Math.max(0, i2 - back); y <= i2; y++) if ((hi[y] <= h && hi[y] >= l) || (lo[y] <= h && lo[y] >= l)) z[0]++;
      }
      sr.fill(0);
      const stren = new Array(10).fill(0);
      let k = 0;
      for (let x = 0; x < n && k < 10; x++) {
        let best = -1, at = -1;
        for (let y = 0; y < n; y++) if (sup[y][0] > best && sup[y][0] >= minStr * 20) { best = sup[y][0]; at = y; }
        if (at < 0) continue;
        const [st, hh, ll] = sup[at];
        sr[k * 2] = hh; sr[k * 2 + 1] = ll; stren[k] = st;
        for (const z of sup) if ((z[1] <= hh && z[1] >= ll) || (z[2] <= hh && z[2] >= ll)) z[0] = -1;
        k++;
      }
      for (let x = 0; x <= 8; x++) for (let y = x + 1; y <= 9; y++) if (stren[y] > stren[x]) {
        stren[y] = stren[x];
        [sr[x * 2], sr[y * 2]] = [sr[y * 2], sr[x * 2]];
        [sr[x * 2 + 1], sr[y * 2 + 1]] = [sr[y * 2 + 1], sr[x * 2 + 1]];
      }
    }
    if (i < from) continue;
    const last = Math.min(9, maxSr), c = cl[i];
    let inside = false;
    for (let x = 0; x <= last; x++) if (c <= sr[x * 2] && c >= sr[x * 2 + 1]) inside = true;
    zona[i] = inside ? 1 : 0;
    if (!inside && i > 0) for (let x = 0; x <= last; x++) {
      if (cl[i - 1] <= sr[x * 2] && c > sr[x * 2]) resB[i] = true;
      if (cl[i - 1] >= sr[x * 2 + 1] && c < sr[x * 2 + 1]) supB[i] = true;
    }
  }
  const none = () => new Array(L).fill(false);
  zona.fill(null, 0, from);
  return {
    plots: [{ series: zona, title: "En Zona Gris", offset: 0 }],
    shapes: [{ cond: none(), title: "", text: "H", offset: -prd }, { cond: none(), title: "", text: "L", offset: -prd }],
    alertconds: [
      { cond: resB, title: "Resistencia rota", message: "Resistencia rota" },
      { cond: supB, title: "Soporte roto", message: "Soporte roto" }
    ]
  };
}
// deja solo las últimas n velas de un resultado calculado con más historial
const tailRes = (r, n) => ({
  plots: r.plots.map(p => ({ ...p, series: p.series.slice(-n) })),
  shapes: r.shapes.map(x => ({ ...x, cond: x.cond.slice(-n) })),
  alertconds: r.alertconds.map(x => ({ ...x, cond: x.cond.slice(-n) }))
});
// 400 velas bastan hasta un "Periodo de revisión" de 290; por encima hacen falta más
const srBars = (vals) => (+vals?.["Periodo de revisión"] > 290 ? 700 : 400);
// velas con resultado: cubre la ventana máxima de una alerta (30) y sobra

// RSI y estocástico sin pasar por el intérprete: mismas fórmulas que BUILTIN_CODES, mucha menos CPU
function runFastOscWorker(sid, vals, arr) {
  const val = (k, d) => (vals && k in vals ? +vals[k] : d);
  const plot = (series, title) => ({ series, title, offset: 0 });
  const close = arr.map(b => b.close);
  if (sid === "rsi") return { plots: [plot(mRsi(close, val("Periodos", 14)), "RSI")], shapes: [], alertconds: [] };
  const n = val("Periodos %K", 14);
  const k = arr.map((b, i) => {
    if (i < n - 1) return null;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { if (arr[j].high > hh) hh = arr[j].high; if (arr[j].low < ll) ll = arr[j].low; }
    return 100 * (b.close - ll) / ((hh - ll) || 1);
  });
  return { plots: [plot(k, "%K"), plot(mSma(k, val("Suavizado %D", 3)), "%D")], shapes: [], alertconds: [] };
}

// Las medias largas (EMA, RMA) necesitan bastante más historial que su periodo para coincidir con la app
const LONG_MAX = 1000;
function barsFor(ref, scripts) {
  if (!ref || ref.sid === "sr" || (ref.type !== "plot" && ref.type !== "signal")) return 300;
  const nums = Object.values(ref.vals || {}).filter(v => typeof v === "number");
  if (!BUILTIN_CODES[ref.sid]) {
    // script propio: los periodos pueden estar escritos en el código
    const code = scripts.get(ref.sid)?.code || "";
    for (const m of code.matchAll(/(?<![#\w.])\d{2,4}(?![\w.])/g)) nums.push(+m[0]);
  }
  const p = Math.max(0, ...nums.filter(n => n <= LONG_MAX));
  return Math.min(LONG_MAX, Math.max(300, p * 6));
}

// EMA y cruce de medias sin intérprete (solo en la temporalidad de la alerta)
function runFastMaWorker(sid, vals, arr) {
  const val = (k, d) => (vals && k in vals ? vals[k] : d);
  const close = arr.map(b => b.close), plot = (series, title) => ({ series, title, offset: 0 });
  if (sid === "ema") { const n = val("Periodos", 50); return { plots: [plot(mEma(close, n), "EMA " + n)], shapes: [], alertconds: [] }; }
  const f = mEma(close, val("Rápida", 9)), s = mEma(close, val("Lenta", 21));
  const shape = (cond, text) => ({ cond, title: "", text, offset: 0 });
  return { plots: [plot(f, "Rápida"), plot(s, "Lenta")], shapes: [shape(mXover(f, s), "Compra"), shape(mXover(s, f), "Venta")], alertconds: [] };
}

// Cada pasada tiene su propio límite de CPU: las combinaciones pesadas (más de 300 velas) van en turnos aparte
const HEAVY_PER_RUN = 2;
const isHeavy = (g, scripts) => g.list.some(a => (a.conds || []).some(c => [c.left, c.right].some(r => r && (r.sid === "sr" || barsFor(r, scripts) > 300))));
function groupsThisRun(groups, scripts, slot) {
  if (slot == null) return groups; // prueba manual: se revisan todas
  const light = [], heavy = [];
  for (const g of groups) (isHeavy(g, scripts) ? heavy : light).push(g);
  const turns = light.length ? [light] : [];
  for (let i = 0; i < heavy.length; i += HEAVY_PER_RUN) turns.push(heavy.slice(i, i + HEAVY_PER_RUN));
  return turns.length ? turns[slot % turns.length] : [];
}
// número de pasada según la hora programada (no necesita guardar nada)
function cronSlot(event) {
  const step = +(String(event?.cron || "").match(/^\*\/(\d+) /)?.[1] || 1);
  return Math.floor((event?.scheduledTime || Date.now()) / 60000 / step);
}

const BUILTIN_CODES = {
  rev3: "//@version=5\nindicator(\"Reversiones v3\", overlay=false, max_bars_back=500)\n\n// INPUTS — ENTRADA\nmodo_cruce_rsi  = input.bool(false,  title=\"★ Modo cruce RSI (recomendado 1H/4H)\", group=\"Entrada\")\nusar_rsi5m      = input.bool(true,   title=\"Afinar entrada con RSI 5m (confirma momentum micro)\", group=\"Entrada\")\nrsi5m_ob        = input.int(60,      title=\"  RSI 5m mínimo para SHORT (>60 confirma OB)\", minval=50, maxval=80, group=\"Entrada\")\nrsi5m_os        = input.int(40,      title=\"  RSI 5m máximo para LONG  (<40 confirma OS)\", minval=20, maxval=50, group=\"Entrada\")\nstoch_ob_input  = input.int(80,      title=\"Umbral Stoch OB\", minval=70, maxval=95,  group=\"Entrada\")\nstoch_os_input  = input.int(20,      title=\"Umbral Stoch OS\", minval=5,  maxval=30,  group=\"Entrada\")\nusar_vol_filter = input.bool(false,  title=\"Filtro volumen (señal solo si vol > media)\", group=\"Entrada\")\nvol_len         = input.int(20,      title=\"Período media volumen\", minval=5, maxval=100, group=\"Entrada\")\n\n// INPUTS — SALIDA\ngrey_memoria        = input.int(15,   title=\"Memoria señal en velas\",                    minval=1,   maxval=50,  group=\"Salida\")\nusar_salida_rsi50   = input.bool(false, title=\"Cerrar si RSI cruza 50 (contra posición)\",             group=\"Salida\")\nusar_trailing       = input.bool(true,  title=\"★ Trailing ATR desde mejor precio (cierre vela)\",      group=\"Salida\")\natr_len             = input.int(14,     title=\"  Período ATR\",                          minval=1,   maxval=50,  group=\"Salida\")\ntrailing_atr_mult   = input.float(1.5,  title=\"  Multiplicador ATR trailing\",             minval=0.5, maxval=5.0, step=0.1, group=\"Salida\")\n\n// INDICADORES BASE\nrsi      = ta.rsi(close, 14)\nrsi_5m   = request.security(syminfo.tickerid, \"5\", ta.rsi(close, 14))\n\nk        = ta.stoch(close, high, low, 14)\nd        = ta.sma(k, 3)\n\natr      = ta.atr(atr_len)\n\n// Volumen relativo\nvol_sma  = ta.sma(volume, vol_len)\nvol_ok   = usar_vol_filter ? (volume > vol_sma) : true\n\n// NIVELES\nrsi_ob = 70\nrsi_os = 30\n\n// SEÑALES DE ENTRADA BASE\nrsi_cruza_ob = rsi[1] < rsi_ob and rsi >= rsi_ob\nrsi_cruza_os = rsi[1] > rsi_os and rsi <= rsi_os\n\n// RSI 5m: confirma que el momentum micro está alineado con la señal principal\n//   SHORT → 5m > 60 = presión vendedora activa\n//   LONG  → 5m < 40 = presión compradora activa\nrsi5m_short_ok = usar_rsi5m ? rsi_5m > rsi5m_ob : true\nrsi5m_long_ok  = usar_rsi5m ? rsi_5m < rsi5m_os : true\n\nsignal_short_base = modo_cruce_rsi\n     ? (rsi_cruza_ob and k > stoch_ob_input and rsi5m_short_ok)\n     : (rsi > rsi_ob and k > stoch_ob_input and rsi5m_short_ok)\n\nsignal_long_base  = modo_cruce_rsi\n     ? (rsi_cruza_os and k < stoch_os_input and rsi5m_long_ok)\n     : (rsi < rsi_os and k < stoch_os_input and rsi5m_long_ok)\n\n// Filtro volumen aplicado\nsignal_short_filt = signal_short_base and vol_ok\nsignal_long_filt  = signal_long_base  and vol_ok\n\n// COOLDOWN ADAPTATIVO\ncooldown_auto =\n     timeframe.period == \"240\" ? 2 :\n     timeframe.period == \"60\"  ? 3 :\n     timeframe.period == \"30\"  ? 4 : 4\n\nvar int cooldown_cnt = 0\n\nsignal_short_ok = signal_short_filt and cooldown_cnt == 0\nsignal_long_ok  = signal_long_filt  and cooldown_cnt == 0\n\nif signal_short_ok or signal_long_ok\n    cooldown_cnt := cooldown_auto\nelse if cooldown_cnt > 0\n    cooldown_cnt := cooldown_cnt - 1\n\n// ESTADO DE POSICIÓN\nvar int   last_sig_dir   = 0\nvar int   bars_since_sig = 999\nvar int   bars_in_trade  = 0\nvar float entry_price_sl = na\nvar float best_price     = na\n\nif signal_short_ok\n    last_sig_dir    := -1\n    bars_since_sig  := 0\n    bars_in_trade   := 0\n    entry_price_sl  := close\n    best_price      := close\n\nelse if signal_long_ok\n    last_sig_dir    := 1\n    bars_since_sig  := 0\n    bars_in_trade   := 0\n    entry_price_sl  := close\n    best_price      := close\n\nelse if last_sig_dir != 0\n    bars_since_sig := bars_since_sig + 1\n    bars_in_trade  := bars_in_trade  + 1\n    if last_sig_dir == -1 and not na(best_price)\n        best_price := math.min(best_price, low)\n    else if last_sig_dir == 1 and not na(best_price)\n        best_price := math.max(best_price, high)\n\nif bars_since_sig > grey_memoria\n    last_sig_dir   := 0\n    bars_in_trade  := 0\n    entry_price_sl := na\n\n// CRUCES PARA SEÑALES DE CIERRE\nrsi_llega_os = rsi[1] >= rsi_os and rsi <  rsi_os\nrsi_llega_ob = rsi[1] <= rsi_ob and rsi >  rsi_ob\n\nk_cruza_a_os = k[1] >= stoch_os_input and k < stoch_os_input\nk_cruza_a_ob = k[1] <= stoch_ob_input and k > stoch_ob_input\n\nrsi_cruza_50_abajo  = rsi[1] >= 50 and rsi < 50\nrsi_cruza_50_arriba = rsi[1] <= 50 and rsi > 50\n\n// TRAILING ATR\ntrail_level_short = not na(best_price) ? best_price + atr * trailing_atr_mult : na\ntrail_level_long  = not na(best_price) ? best_price - atr * trailing_atr_mult : na\n\ntrail_en_beneficio_short = last_sig_dir == -1 and not na(entry_price_sl) and not na(best_price)\n     and best_price < entry_price_sl * 0.995\n\ntrail_en_beneficio_long  = last_sig_dir ==  1 and not na(entry_price_sl) and not na(best_price)\n     and best_price > entry_price_sl * 1.005\n\ntrailing_hit_short = usar_trailing and trail_en_beneficio_short and bars_in_trade > 0\n     and close > trail_level_short\n\ntrailing_hit_long  = usar_trailing and trail_en_beneficio_long  and bars_in_trade > 0\n     and close < trail_level_long\n\n// TRIÁNGULO GRIS — cierre con beneficio\ngrey_close_short = last_sig_dir == -1 and bars_in_trade > 0\n     and (k_cruza_a_os or rsi_llega_os\n          or (usar_salida_rsi50 and rsi_cruza_50_abajo)\n          or trailing_hit_short)\n\ngrey_close_long  = last_sig_dir ==  1 and bars_in_trade > 0\n     and (k_cruza_a_ob or rsi_llega_ob\n          or (usar_salida_rsi50 and rsi_cruza_50_arriba)\n          or trailing_hit_long)\n\n// Reset tras cierre\nif grey_close_short or grey_close_long\n    last_sig_dir   := 0\n    bars_since_sig := 999\n    bars_in_trade  := 0\n    entry_price_sl := na\n    best_price     := na\n\n// ALERTAS (solo LONG y SHORT)\nalertcondition(signal_long_ok,\n     title=\"🟢 LONG — RSI + Stoch sobreventa\",\n     message=\"🟢 SEÑAL LONG\\nRSI en sobreventa | Estocástico en sobreventa\")\n\nalertcondition(signal_short_ok,\n     title=\"🔴 SHORT — RSI + Stoch sobrecompra\",\n     message=\"🔴 SEÑAL SHORT\\nRSI en sobrecompra | Estocástico en sobrecompra\")\n\n// FONDO RSI\nbgcolor(rsi > rsi_ob ? color.new(color.green, 85) : na)\nbgcolor(rsi < rsi_os ? color.new(color.red,   85) : na)\n\n// PLOTS\nplot(rsi,     color=color.white,  linewidth=2, title=\"RSI TF actual\")\nplot(rsi_5m,  color=color.new(color.yellow, 40), linewidth=1, style=plot.style_line, title=\"RSI 5m (afinación entrada)\")\nplot(k,       color=color.blue,   title=\"Stoch K\")\nplot(d,       color=color.purple, title=\"Stoch D\")\n\ntrail_plot_short = (last_sig_dir == -1 and trail_en_beneficio_short) ? trail_level_short / close * 50 : na\ntrail_plot_long  = (last_sig_dir ==  1 and trail_en_beneficio_long)  ? trail_level_long  / close * 50 : na\nplot(trail_plot_short, color=color.new(color.gray, 30), linewidth=1, style=plot.style_stepline, title=\"Trailing SHORT\")\nplot(trail_plot_long,  color=color.new(color.gray, 30), linewidth=1, style=plot.style_stepline, title=\"Trailing LONG\")\n\nhline(50, \"RSI 50\", color=color.gray, linestyle=hline.style_dashed, linewidth=1)\n\n// FLECHAS ENTRADA\nplotshape(signal_short_ok ? 100.0 : na,\n     title=\"Señal SHORT\", style=shape.triangledown,\n     location=location.absolute, color=color.red,   size=size.small)\n\nplotshape(signal_long_ok ? 0.0 : na,\n     title=\"Señal LONG\",  style=shape.triangleup,\n     location=location.absolute, color=color.green, size=size.small)\n\n// TRIÁNGULOS GRISES — cierre con beneficio\nplotshape(grey_close_short ? 100.0 : na,\n     title=\"Cierre SHORT (beneficio)\", style=shape.triangledown,\n     location=location.absolute, color=color.gray, size=size.small)\n\nplotshape(grey_close_long ? 0.0 : na,\n     title=\"Cierre LONG (beneficio)\",  style=shape.triangleup,\n     location=location.absolute, color=color.gray, size=size.small)\n\n// ZONAS VISUALES\nhline(rsi_ob,        \"RSI OB\",   color=color.green)\nhline(rsi_os,        \"RSI OS\",   color=color.red)\nhline(stoch_ob_input,\"Stoch OB\", color=color.green, linestyle=hline.style_dotted)\nhline(stoch_os_input,\"Stoch OS\", color=color.red,   linestyle=hline.style_dotted)\n",
  sma: `const n = input("Periodos", 20), tf = input("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : ""; plot(mtfMa("sma", close, n, tf), {title:"SMA "+n+suf})`,
  ema: `const n = input("Periodos", 50), tf = input("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : ""; plot(mtfMa("ema", close, n, tf), {title:"EMA "+n+suf})`,
  bb: `const n = input("Periodos", 20), k = input("Desviaciones", 2), m = sma(close, n), sd = stdev(close, n); plot(m,{title:"Media"}); plot(add(m,mul(sd,k)),{title:"Superior"}); plot(sub(m,mul(sd,k)),{title:"Inferior"})`,
  vwap: `let pv=0,v=0,day=null;const out=[];for(let i=0;i<close.length;i++){const d=Math.floor(time[i]/86400);if(d!==day){day=d;pv=0;v=0}pv+=hlc3[i]*volume[i];v+=volume[i];out.push(v?pv/v:null)}plot(out,{title:"VWAP"})`,
  cross: `const tf=input("Temporalidad","Gráfico"),suf=tf&&tf!=="Gráfico"?" ("+tfLabel(tf)+")":"",f=mtfMa("ema",close,input("Rápida",9),tf),s=mtfMa("ema",close,input("Lenta",21),tf);plot(f,{title:"Rápida"+suf});plot(s,{title:"Lenta"+suf});plotshape(crossover(f,s),{text:"Compra"});plotshape(crossunder(f,s),{text:"Venta"})`,
  rsi: `plot(rsi(close, input("Periodos", 14)), {title:"RSI"})`,
  macd: `const m=sub(ema(close,input("Rápida",12)),ema(close,input("Lenta",26))),sig=ema(m,input("Señal",9));plot(sub(m,sig),{title:"Histograma"});plot(m,{title:"MACD"});plot(sig,{title:"Señal"})`,
  stoch: `const n=input("Periodos %K",14),s=input("Suavizado %D",3),hh=highest(high,n),ll=lowest(low,n),k=close.map((c,i)=>hh[i]==null?null:100*(c-ll[i])/((hh[i]-ll[i])||1));plot(k,{title:"%K"});plot(sma(k,s),{title:"%D"})`,
  atr: `plot(atr(input("Periodos", 14)), {title:"ATR"})`,
  spike: `const len=input(\"Longitud ATR para Spike\",14),mult=input(\"Sensibilidad (Mult. ATR)\",2.5),bf=input(\"Filtro Cuerpo Mínimo (ATR mult.)\",0.3),a=atr(len),sp=close.map((c,i)=>a[i]!=null&&(high[i]-low[i])>a[i]*mult&&Math.abs(c-open[i])>a[i]*bf),up=close.map((c,i)=>sp[i]&&c>open[i]),dn=close.map((c,i)=>sp[i]&&c<open[i]),any=up.map((u,i)=>u||dn[i]);plotshape(up,{title:\"Spike ARRIBA\"});plotshape(dn,{title:\"Spike ABAJO\"});alertcondition(up,\"Spike ARRIBA\",\"El precio hizo un spike ARRIBA\");alertcondition(dn,\"Spike ABAJO\",\"El precio hizo un spike ABAJO\");alertcondition(any,\"CUALQUIER Spike (Arriba/Abajo)\",\"El precio hizo un spike Arriba o Abajo\")`,
  vol: `const sm=input("Mostrar media móvil",true),ml=input("Periodos media",20),ie=input("Usar EMA (no=SMA)",false);plot(volume,{title:"Volumen"});if(sm)plot(ie?ema(volume,ml):sma(volume,ml),{title:"Media Vol"})`
};

async function hashKey(prefix, s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(prefix + s));
  return prefix + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

const SYNC_INDEX_KEY = "sync_index";
const _knownSyncKeys = new Set();
const _cronBarSeen = new Map();

async function getSyncIndex(env) {
  try {
    const raw = await env.SYNC_KV.get(SYNC_INDEX_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach(k => _knownSyncKeys.add(k));
        return arr;
      }
    }
  } catch {}
  try {
    const names = (await env.SYNC_KV.list({ prefix: "sync:" })).keys.slice(0, 500).map(k => k.name);
    names.forEach(k => _knownSyncKeys.add(k));
    if (names.length) {
      try { await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(names)); } catch {}
    }
    return names;
  } catch {
    return [..._knownSyncKeys];
  }
}

async function ensureSyncIndexed(env, kvKey) {
  if (!kvKey || _knownSyncKeys.has(kvKey)) return;
  let names = [];
  try {
    const raw = await env.SYNC_KV.get(SYNC_INDEX_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) names = arr;
    } else {
      try {
        names = (await env.SYNC_KV.list({ prefix: "sync:" })).keys.slice(0, 500).map(k => k.name);
      } catch {}
    }
  } catch {}
  names.forEach(k => _knownSyncKeys.add(k));
  if (!_knownSyncKeys.has(kvKey)) {
    const next = [kvKey, ...names.filter(k => k !== kvKey)].slice(0, 500);
    _knownSyncKeys.add(kvKey);
    try { await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(next)); } catch {}
  }
}

const DEL_TTL_W = 365 * 86400000;
function pruneDelW(m, now = Date.now()) {
  const o = {}, cut = now - DEL_TTL_W;
  if (m && typeof m === "object") for (const [k, v] of Object.entries(m)) { const ts = +v || 0; if (ts > cut) o[k] = ts; }
  return o;
}
function mergeDelW(a, b, now = Date.now()) {
  const pA = pruneDelW(a, now), pB = pruneDelW(b, now), o = { ...pA };
  for (const [k, v] of Object.entries(pB)) o[k] = Math.max(o[k] || 0, v);
  return o;
}
const SEC_FIELDS_W = { drawings: ["drawings", "fibTpl", "gannTpl"], favs: ["favs"], inds: ["inds", "scripts", "indTpls", "activeIndTpl"], prefs: ["pushCfg", "tz", "candleStyle"] };
function mergeSecW(cur, inc, curAt, incAt) {
  const out = { ...(incAt >= curAt ? inc : cur) }, sec = {};
  const sOf = (d, s, at) => +(d && d.sec && d.sec[s]) || at;
  for (const [s, fields] of Object.entries(SEC_FIELDS_W)) {
    const cs = sOf(cur, s, curAt), is = sOf(inc, s, incAt), pick = is >= cs ? inc : cur;
    for (const f of fields) { if (f in pick) out[f] = pick[f]; else delete out[f]; }
    sec[s] = Math.max(cs, is);
  }
  out.sec = sec;
  return out;
}
function sameJsonW(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; } }
function mergeAlertArrW(baseArr, incArr, delMap, baseFb, incFb) {
  const map = new Map();
  for (const it of (Array.isArray(baseArr) ? baseArr : [])) {
    if (!it || !it.id) continue;
    const ts = +it.updatedAt || +baseFb || 0, d = delMap[it.id] || 0;
    if (d) continue;
    map.set(it.id, { it, ts });
  }
  for (const it of (Array.isArray(incArr) ? incArr : [])) {
    if (!it || !it.id) continue;
    const ts = +it.updatedAt || +incFb || 0, d = delMap[it.id] || 0;
    if (d) continue;
    const prev = map.get(it.id);
    if (!prev) { map.set(it.id, { it, ts }); continue; }
    if (sameJsonW(prev.it, it)) continue;
    const iUp = +it.updatedAt || 0, bUp = +prev.it.updatedAt || 0;
    if (iUp > bUp) {
      if ((prev.it.hits || 0) > (it.hits || 0) && iUp < (+baseFb || 0)) continue;
      map.set(it.id, { it, ts });
    } else if (bUp === iUp && (it.hits || 0) > (prev.it.hits || 0)) {
      map.set(it.id, { it, ts });
    }
  }
  return Array.from(map.values(), x => x.it);
}
function mergeLogW(a, b, clearedAt) {
  const seen = new Map();
  [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach(l => {
    if (!l || !l.t || l.t <= clearedAt) return;
    const k = `${l.t}|${l.s}|${l.kind || "p"}|${l.price ?? ""}|${l.hit ?? ""}`;
    if (!seen.has(k)) seen.set(k, l);
  });
  return Array.from(seen.values()).sort((x, y) => y.t - x.t).slice(0, 50);
}

const CRON_BATCH = 8, PEND_MAX_TRIES = 30;

// Con más de 8 claves se revisan 8 por pasada, sin escribir en KV para llevar el turno
let _cronCursor = null;
async function cronKeys(env) {
  const all = await getSyncIndex(env);
  if (all.length <= CRON_BATCH) return all;
  const start = (_cronCursor ?? Math.floor(Math.random() * all.length)) % all.length;
  _cronCursor = start + CRON_BATCH;
  return Array.from({ length: CRON_BATCH }, (_, i) => all[(start + i) % all.length]);
}

async function savePend(env, name, list) {
  try {
    if (list.length) await env.SYNC_KV.put("pend:" + name, JSON.stringify(list.slice(-20)), { expirationTtl: 86400 });
    else await env.SYNC_KV.delete("pend:" + name);
  } catch {}
}

// Envía los avisos; los que fallan quedan guardados para la siguiente pasada
async function sendNotifs(env, name, cfg, list, diag, sub) {
  const left = [];
  for (const n of list) {
    if (sub >= 48) { left.push(n); continue; }
    let dk = null;
    if (n.dedupId) {
      try {
        dk = await hashKey("al_sent:", n.dedupId);
        if (await env.SYNC_KV.get(dk)) continue;
        await env.SYNC_KV.put(dk, "1", { expirationTtl: 300 });
      } catch {}
    }
    sub++;
    try { await sendPush(cfg, n.title, n.body); }
    catch (e) {
      diag.errors.push("Telegram: " + e.message);
      if (dk) try { await env.SYNC_KV.delete(dk); } catch {}
      const tries = (n.tries || 0) + 1;
      if (tries < PEND_MAX_TRIES) left.push({ ...n, tries });
    }
  }
  await savePend(env, name, left);
}

async function runAlertsCheck(env, onlyKvKey = null, slot = null) {
  const diag = { keys: 0, priceAlerts: 0, indAlerts: 0, prices: {}, triggered: [], errors: [] };
  if (!env.SYNC_KV) { diag.errors.push("Falta SYNC_KV"); return diag; }
  const only = onlyKvKey || (env.SYNC_KEY ? await hashKey("sync:", "pm-sync:" + env.SYNC_KEY.trim()) : null);
  const keyNames = only ? [only] : await cronKeys(env);
  for (const name of keyNames) {
    const raw = await env.SYNC_KV.get(name); if (!raw) continue;
    let data; try { data = JSON.parse(raw); } catch { continue; }
    diag.keys++;
    const cfg = data.pushCfg || {};
    if (!cfg.tgToken || !cfg.tgChat) { diag.errors.push("Sin Telegram configurado en SYNC_KV"); continue; }

    const delNow = (data.deletedAlerts && typeof data.deletedAlerts === "object") ? data.deletedAlerts : {};
    const pAlerts = (Array.isArray(data.alerts) ? data.alerts : []).filter(a => a && !(a.id && delNow[a.id])), iAlerts = (Array.isArray(data.indAlerts) ? data.indAlerts : []).filter(a => a && !(a.id && delNow[a.id]));
    const activeP = pAlerts.filter(a => a && a.on), activeI = iAlerts.filter(a => a && a.on);
    diag.priceAlerts += activeP.length; diag.indAlerts += activeI.length;
    let pend = [];
    try { pend = JSON.parse((await env.SYNC_KV.get("pend:" + name)) || "[]"); } catch {}
    if (!activeP.length && !activeI.length) {
      if (pend.length) await sendNotifs(env, name, cfg, pend, diag, 0);
      continue;
    }

    const log = Array.isArray(data.alertLog) ? data.alertLog : [], ltp = {}, notifs = [], nowTs = Date.now();
    let changed = false, sub = 0;

    const bnSyms = [...new Set(activeP.filter(a => parseSymEx(a.s, a.src).ex === "b").map(a => a.s))];
    if (bnSyms.length && sub < 35) { sub++; await fetchSpotPricesBatch(bnSyms, ltp, diag); }
    const hlAlerts = activeP.filter(a => parseSymEx(a.s, a.src).ex === "hl");
    if (hlAlerts.length && sub < 35) {
      sub++;
      try {
        const mids = await fetchJsonTry(["https://api.hyperliquid.xyz/info"], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "allMids" }) });
        hlAlerts.forEach(a => { const cn = parseSymEx(a.s, a.src).coin; if (mids?.[cn] != null) { ltp[a.s] = +mids[cn]; diag.prices[a.s] = +mids[cn]; } });
      } catch (e) { diag.errors.push("HL: " + e.message); }
    }
    const otherSyms = [...new Map(activeP.filter(a => { const ex = parseSymEx(a.s, a.src).ex; return ex !== "b" && ex !== "hl"; }).map(a => [a.s, a.src])).entries()];
    for (const [s, src] of otherSyms) {
      if (sub >= 35) break;
      sub++;
      try { const px = await fetchSinglePrice(s, src); if (px != null && !Number.isNaN(px)) { ltp[s] = px; diag.prices[s] = px; } }
      catch (e) { diag.errors.push(s + ": " + e.message); }
    }

    for (const a of activeP) {
      const p = ltp[a.s];
      if (p == null || Number.isNaN(p)) { diag.errors.push(a.s + ": sin precio actual"); continue; }
      const hit = a.cond === "ge" ? p >= a.price : p <= a.price;
      if (hit && a.armed) {
        a.armed = false; a.hits = (a.hits || 0) + 1; a.updatedAt = nowTs;
        const cnt = a.maxHits > 0 ? ` (${a.hits}/${a.maxHits})` : "", title = `🔔 ${lbl(a.s)} ${a.cond === "ge" ? "≥" : "≤"} ${fmtP(a.price)}${cnt}`;
        notifs.push({ alertId: a.id || null, title, body: `Precio actual: ${fmtP(p)}${a.note ? " · " + a.note : ""}`, dedupId: a.id ? `${cfg.tgChat}:${a.id}:${a.hits}` : null });
        diag.triggered.push(title);
        log.unshift({ s: a.s, price: a.price, cond: a.cond, hit: p, note: a.note || "", t: nowTs, hits: a.hits, maxHits: a.maxHits > 0 ? a.maxHits : null });
        if (a.maxHits > 0 && a.hits >= a.maxHits) a.on = false; else if (!a.rep) a.dead = true;
        changed = true;
      } else if (!hit && !a.armed && (a.rep || (a.maxHits > 0 && (a.hits || 0) < a.maxHits))) { a.armed = true; a.updatedAt = nowTs; changed = true; }
    }
    const delMap = {};
    if (data.deletedAlerts && typeof data.deletedAlerts === "object") {
      for (const [k, v] of Object.entries(data.deletedAlerts)) if ((+v || 0) > nowTs - 365 * 86400000) delMap[k] = +v;
    }
    for (const a of pAlerts) if (a && a.dead && a.id) delMap[a.id] = nowTs;
    data.deletedAlerts = delMap;
    data.alerts = pAlerts.filter(a => !a.dead);

    const scriptsById = new Map((Array.isArray(data.scripts) ? data.scripts : []).map(s => [s.id, s]));
    const groups = new Map();
    for (const a of activeI) {
      const k = a.sym + "|" + a.tf;
      if (!groups.has(k)) groups.set(k, { sym: a.sym, tf: a.tf, list: [] });
      groups.get(k).list.push(a);
    }
    for (const g of groupsThisRun([...groups.values()], scriptsById, slot)) {
      if (sub >= 40) break;
      sub++;
      let arr = [], longArr = [];
      const needSr = g.list.some(a => (a.conds || []).some(c => [c.left, c.right].some(r => r && r.sid === "sr")));
      const refs = g.list.flatMap(a => (a.conds || []).flatMap(c => [c.left, c.right]));
      const need = Math.max(300, ...refs.map(r => barsFor(r, scriptsById)));
      const srNeed = Math.max(300, ...refs.filter(r => r && r.sid === "sr").map(r => srBars(r.vals)));
      try { longArr = await fetchBarsWorker(g.sym, g.tf, Math.max(need, needSr ? srNeed : 300)); arr = longArr.slice(-300); } catch (e) { diag.errors.push(g.sym + " (" + g.tf + "): " + e.message); }
      if (!arr.length) continue;
      if (need > 300 && longArr.length < need) diag.errors.push(`${g.sym} (${g.tf}): solo hay ${longArr.length} velas de ${need}; la media larga puede no coincidir con la app`);
      diag.prices[g.sym + "@" + g.tf] = arr[arr.length - 1].close;
      const mtfMap = {};
      const loadMtfKey = async (mk) => {
        if (!mk || mk in mtfMap) return;
        const bIdx = mk.indexOf("|");
        const reqSym = bIdx >= 0 ? mk.slice(0, bIdx) : g.sym;
        const reqTf = bIdx >= 0 ? mk.slice(bIdx + 1) : mk;
        if (!TF_SEC[reqTf] || (reqSym === g.sym && reqTf === g.tf)) { mtfMap[mk] = arr; return; }
        if (sub >= 40) { mtfMap[mk] = []; return; }
        sub++;
        try { mtfMap[mk] = await fetchBarsWorker(reqSym, reqTf, need); }
        catch (e) { mtfMap[mk] = []; diag.errors.push(reqSym + " (" + reqTf + "): " + e.message); }
      };
      for (const a of g.list) {
        for (const c of a.conds) for (const r of [c.left, c.right]) {
          if ((r.type !== "plot" && r.type !== "signal") || !r.vals) continue;
          for (const v of Object.values(r.vals)) {
            if (typeof v !== "string") continue;
            const tk = pineTfToKey(v);
            if (tk && tk !== g.tf) await loadMtfKey(tk);
          }
        }
      }
      const runMap = new Map();
      for (const a of g.list) {
        try {
          const idx = a.freq === "on_close" ? arr.length - 2 : arr.length - 1;
          if (idx < 0) continue;
          const bTime = arr[idx].time;
          const seenKey = name + "|" + a.id;
          const seenT = Math.max(a.lastBarTime || 0, _cronBarSeen.get(seenKey) || 0);
          if (a.freq === "on_close") { if (a.lastBarTime === -1) { a.lastBarTime = bTime; a.updatedAt = Math.max(+a.updatedAt || 0, Date.now()); _cronBarSeen.set(seenKey, bTime); changed = true; continue; } if (bTime <= seenT) continue; }
          else if (a.freq === "per_bar") { if (bTime <= (a.lastBarTime || 0)) continue; }

          let err = null;
          for (const c of a.conds) for (const r of [c.left, c.right]) {
            if ((r.type !== "plot" && r.type !== "signal") || runMap.has(r.key)) continue;
            if (r.sid === "sr") {
              try {
                const tk = pineTfToKey(r.vals?.["Temporalidad"]);
                let bars = longArr;
                if (tk && tk !== g.tf) {
                  const mk = "sr|" + tk + "|" + srBars(r.vals);
                  if (!(mk in mtfMap)) { sub++; mtfMap[mk] = await fetchBarsWorker(g.sym, tk, srBars(r.vals)); }
                  bars = mtfMap[mk];
                }
                if (bars.length < 400) { err = "Soporte/Resistencia: solo hay " + bars.length + " velas, hacen falta 400 o más"; continue; }
                const res = runSrWorker(r.vals, bars);
                runMap.set(r.key, bars === longArr ? tailRes(res, arr.length) : mapMtfResWorker(res, arr, bars, g.tf, tk));
              } catch (e) { err = e.message; }
              continue;
            }
            if (r.sid === "rsi" || r.sid === "stoch") {
              try { runMap.set(r.key, runFastOscWorker(r.sid, r.vals, arr)); } catch (e) { err = e.message; }
              continue;
            }
            if ((r.sid === "ema" || r.sid === "cross") && (!r.vals?.["Temporalidad"] || r.vals["Temporalidad"] === "Gráfico")) {
              try {
                const long = barsFor(r, scriptsById) > 300, res = runFastMaWorker(r.sid, r.vals, long ? longArr : arr);
                runMap.set(r.key, long ? tailRes(res, arr.length) : res);
              } catch (e) { err = e.message; }
              continue;
            }
            const scCode = BUILTIN_CODES[r.sid] || scriptsById.get(r.sid)?.code;
            if (!scCode) { err = "Falta script " + r.sid; continue; }
            const allowAutoTf = r.sid !== "vpvr" && r.sid !== "vpfr";
            try {
              if (r.sid === "spike" && (!r.vals || !r.vals["Temporalidad"] || r.vals["Temporalidad"] === "Gráfico")) {
                runMap.set(r.key, runFastSpikeWorker(r.vals, arr));
                continue;
              }
              const needMtf = new Set();
              const bars = barsFor(r, scriptsById) > 300 ? longArr : arr;
              let res = runScriptWorker(scCode, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap, allowAutoTf, _needMtf: needMtf });
              const missing = [...needMtf].filter(mk => !(mk in mtfMap));
              if (missing.length) {
                for (const mk of missing) await loadMtfKey(mk);
                res = runScriptWorker(scCode, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap, allowAutoTf });
              }
              runMap.set(r.key, bars === arr ? res : tailRes(res, arr.length));
            }
            catch (e) { err = e.message; }
          }
          if (err) { diag.errors.push(g.sym + ": " + err); continue; }

          const matched = evalAlertMatchW(a, runMap, arr, idx);
          if (a.freq === "on_close") { if (_cronBarSeen.size > 2000) _cronBarSeen.clear(); _cronBarSeen.set(seenKey, bTime); }
          if (matched) {
            a.lastBarTime = bTime; _cronBarSeen.set(seenKey, bTime); a.hits = (a.hits || 0) + 1; a.updatedAt = Date.now();
            const cnt = a.maxHits > 0 ? ` (${a.hits}/${a.maxHits})` : "";
            const sigMsg = a.conds.map(c => c.left.msg).find(Boolean) || "";
            const sum = a.conds.map(c => c.left.type === "signal" || c.op === "true" ? c.left.label : `${c.left.label} ${c.op} ${c.right.type === "val" ? c.right.val : c.right.label}`).join(a.logic === "OR" ? " O " : " Y ");
            const px = arr[idx].close, pxStr = !N_(px) ? fmtP(px) : "";
            const title = `📊 ${lbl(a.sym)} (${a.tf})${pxStr ? " · " + pxStr : ""}${cnt}`;
            notifs.push({ alertId: a.id || null, title, body: (a.note || sigMsg || sum) + (a.note && sum ? " · " + sum : ""), dedupId: a.id ? `${cfg.tgChat}:${a.id}:${a.hits}` : null });
            diag.triggered.push(title);
            log.unshift({ s: a.sym, tf: a.tf, kind: "ind", summary: sum, hit: arr[idx].close, note: a.note || sigMsg, t: Date.now(), hits: a.hits, maxHits: a.maxHits > 0 ? a.maxHits : null });
            if (a.freq === "once" || (a.maxHits > 0 && a.hits >= a.maxHits)) a.on = false;
            changed = true;
          }
        } catch (e) {
          diag.errors.push(g.sym + ": " + (e.message || String(e)));
        }
      }
    }

    let latestDelCheck = delNow;
    if (changed) {
      // los avisos se guardan antes de marcar las alertas como disparadas
      if (notifs.length) await savePend(env, name, [...pend, ...notifs]);
      const putAt = Date.now();
      let toPut = { ...data, alertLog: log.slice(0, 50), syncAt: putAt };
      try {
        const latestRaw = await env.SYNC_KV.get(name);
        if (!latestRaw) { await savePend(env, name, []); continue; }
        if (latestRaw) {
          const latest = JSON.parse(latestRaw);
          if (latest && typeof latest === "object") {
            const lAt = +latest.syncAt || 0, clearedAt = Math.max(+latest.alertLogClearedAt || 0, +data.alertLogClearedAt || 0);
            const mDel = mergeDelW(latest.deletedAlerts, data.deletedAlerts, putAt);
            latestDelCheck = (latest.deletedAlerts && typeof latest.deletedAlerts === "object") ? latest.deletedAlerts : {};
            const mAlerts = mergeAlertArrW(latest.alerts, data.alerts, mDel, lAt, putAt);
            const mInds = mergeAlertArrW(latest.indAlerts, data.indAlerts, mDel, lAt, putAt);
            const mLog = mergeLogW(latest.alertLog, log, clearedAt);
            toPut = { ...latest, alerts: mAlerts, indAlerts: mInds, alertLog: mLog, deletedAlerts: mDel, alertLogClearedAt: clearedAt, syncAt: Math.max(lAt + 1, +data.syncAt || 0, putAt) };
          }
        }
      } catch {}
      try { await env.SYNC_KV.put(name, JSON.stringify(toPut)); } catch (e) { diag.errors.push("KV put: " + (e?.message || String(e))); }
    }
    const queue = [...pend, ...notifs.filter(n => !(n.alertId && latestDelCheck[n.alertId]))];
    if (queue.length || notifs.length) await sendNotifs(env, name, cfg, queue, diag, sub);
  }
  return diag;
}

// Freno a quien prueba claves (vive en memoria de cada instancia: es una ayuda, no una garantía)
const _misses = new Map();
const MISS_WINDOW = 600000, MISS_MAX = 10;
const missKeys = (ip) => {
  const m = _misses.get(ip);
  if (m && Date.now() - m.t < MISS_WINDOW) return m.keys;
  if (_misses.size > 5000) _misses.clear();
  const n = { t: Date.now(), keys: new Set() };
  _misses.set(ip, n);
  return n.keys;
};

function getSyncSecret(request) {
  const u8 = request.headers.get("X-Sync-Key-U8");
  if (u8) { try { return decodeURIComponent(u8).trim(); } catch {} }
  return (request.headers.get("X-Sync-Key") || "").trim();
}

function safeEq(a, b) {
  const sa = String(a || ""), sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function corsFor(request, env, isSensitive) {
  let allow = "*";
  const extra = {};
  if (isSensitive && env.APP_URL) {
    try {
      const appOrigin = new URL(env.APP_URL.trim()).origin;
      allow = appOrigin;
      extra.Vary = "Origin";
    } catch {}
  }
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Sync-Key, X-Sync-Key-U8",
    "Access-Control-Expose-Headers": "X-Worker-Version",
    "X-Worker-Version": String(WORKER_VER),
    ...extra
  };
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    const isSensitive = u.pathname === "/push-test" || u.pathname === "/cron-test" || u.pathname === "/sync";
    const cors = corsFor(request, env, isSensitive);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    try {
    const kvKeyOf = (sec) => hashKey("sync:", "pm-sync:" + sec);
    if (u.pathname === "/version") return Response.json({ ok: true, version: WORKER_VER }, { headers: { ...cors, "Cache-Control": "no-store" } });

    if (isSensitive) {
      const sec = getSyncSecret(request), ip = request.headers.get("CF-Connecting-IP") || "?";
      const miss = missKeys(ip);
      if (miss.size >= MISS_MAX) return Response.json({ ok: false, error: "Demasiados intentos, espera 10 minutos" }, { status: 429, headers: cors });
      if (sec.length >= 4) {
        if (env.SYNC_KEY) {
          if (!safeEq(sec, env.SYNC_KEY.trim())) { miss.add(sec); return Response.json({ ok: false, error: "Clave de sincronización incorrecta" }, { status: 401, headers: cors }); }
        } else if (env.SYNC_KV && u.pathname === "/sync" && (request.method === "GET" || request.method === "DELETE") && !(await env.SYNC_KV.get(await kvKeyOf(sec)))) miss.add(sec);
      }
    }

    if (u.pathname === "/push-test") {
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Falta clave de sincronización" }, { status: 401, headers: cors });
      let dk = null;
      try {
        const body = await request.json();
        if (env.SYNC_KV && body.alertId) {
          dk = await hashKey("al_sent:", `${(body.tgChat || secret).trim()}:${body.alertId}:${body.hitNum || 1}`);
          if (await env.SYNC_KV.get(dk)) return Response.json({ ok: true, dedup: true }, { headers: cors });
          await env.SYNC_KV.put(dk, "1", { expirationTtl: 300 });
        }
        await sendPush(body, body.title || "Prueba de alertas", body.message || "Tu Worker puede avisarte por Telegram con el navegador cerrado.");
        return Response.json({ ok: true }, { headers: cors });
      } catch (e) {
        if (dk) try { await env.SYNC_KV.delete(dk); } catch {}
        return Response.json({ ok: false, error: e.message }, { status: 400, headers: cors });
      }
    }
    if (u.pathname === "/cron-test") {
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Falta clave de sincronización" }, { status: 401, headers: cors });
      return Response.json({ ok: true, ...(await runAlertsCheck(env, await kvKeyOf(secret))) }, { headers: { ...cors, "Cache-Control": "no-store" } });
    }
    if (u.pathname === "/sync") {
      if (!env.SYNC_KV) return Response.json({ ok: false, error: "Falta vincular SYNC_KV en Bindings del Worker" }, { status: 501, headers: cors });
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Clave demasiado corta (mín. 4 caracteres)" }, { status: 401, headers: cors });
      const kvKey = await kvKeyOf(secret);
      if (request.method === "DELETE") {
        await env.SYNC_KV.delete(kvKey);
        await env.SYNC_KV.delete("pend:" + kvKey);
        let names = [];
        try {
          const parsed = JSON.parse((await env.SYNC_KV.get(SYNC_INDEX_KEY)) || "[]");
          if (Array.isArray(parsed)) names = parsed;
        } catch {}
        if (names.includes(kvKey)) await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(names.filter(k => k !== kvKey)));
        _knownSyncKeys.delete(kvKey);
        return Response.json({ ok: true, deleted: true }, { headers: { ...cors, "Cache-Control": "no-store" } });
      }
      if (request.method === "GET") return new Response((await env.SYNC_KV.get(kvKey)) || JSON.stringify({ empty: true }), { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
      if (request.method === "POST" || request.method === "PUT") {
        const body = await request.text();
        if (body.length > 2 * 1024 * 1024) return Response.json({ ok: false, error: "Datos demasiado grandes" }, { status: 413, headers: cors });
        let inc;
        try { inc = JSON.parse(body); } catch { return Response.json({ ok: false, error: "JSON inválido" }, { status: 400, headers: cors }); }
        let cur = null;
        try { const rawCur = await env.SYNC_KV.get(kvKey); if (rawCur) cur = JSON.parse(rawCur); } catch {}
        const nowTs = Date.now();
        if (!cur && !env.SYNC_KEY && secret.length < 12) return Response.json({ ok: false, error: "Las claves nuevas necesitan 12 caracteres o más (usa «Generar»)" }, { status: 400, headers: cors });
        if (inc.alertsOnly && (!cur || typeof cur !== "object")) {
          return Response.json({ ok: false, needFull: true, error: "Se requiere sincronización completa inicial" }, { status: 409, headers: cors });
        }
        let out;
        if (cur && typeof cur === "object") {
          const curAt = +cur.syncAt || 0, incAt = +inc.syncAt || 0;
          const clearedAt = Math.max(+cur.alertLogClearedAt || 0, +inc.alertLogClearedAt || 0);
          const delMap = mergeDelW(cur.deletedAlerts, inc.deletedAlerts, nowTs);
          const mAlerts = mergeAlertArrW(cur.alerts, inc.alerts, delMap, curAt, incAt);
          const mInds = mergeAlertArrW(cur.indAlerts, inc.indAlerts, delMap, curAt, incAt);
          const mLog = mergeLogW(cur.alertLog, inc.alertLog, clearedAt);
          const baseSec = inc.alertsOnly ? cur : mergeSecW(cur, inc, curAt, incAt);
          out = {
            ...baseSec,
            syncAt: Math.max(incAt, curAt + 1, nowTs),
            alerts: mAlerts,
            indAlerts: mInds,
            alertLog: mLog,
            deletedAlerts: delMap,
            alertLogClearedAt: clearedAt
          };
        } else {
          out = {
            ...inc,
            syncAt: Math.max(+inc.syncAt || 0, nowTs),
            deletedAlerts: pruneDelW(inc.deletedAlerts, nowTs),
            alertLogClearedAt: +inc.alertLogClearedAt || 0
          };
        }
        await env.SYNC_KV.put(kvKey, JSON.stringify(out));
        await ensureSyncIndexed(env, kvKey);
        return Response.json({
          ok: true,
          syncAt: out.syncAt,
          sec: out.sec || {},
          alerts: out.alerts || [],
          indAlerts: out.indAlerts || [],
          alertLog: out.alertLog || [],
          deletedAlerts: ouconst WORKER_VER = 10;
const YH_SYM = { "XAU/USD": "GC=F", "XAG/USD": "SI=F" };
const toYahooSym = (s) => YH_SYM[s] || (/^[A-Z0-9]+\/[A-Z0-9]+$/i.test(s) ? s.replace("/", "") + "=X" : s);
const EX_PREF = [["bf","BF:"],["byp","BYBITP:"],["by","BYBIT:"],["okxp","OKXP:"],["okx","OKX:"],["hl","HL:"],["bgp","BITGETP:"],["bg","BITGET:"],["der","DERIBIT:"]];
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept": "application/json" };
const N_ = (v) => v == null || typeof v !== "number" || !Number.isFinite(v);
const dec = (v) => (Math.abs(v) < 1 ? 5 : Math.abs(v) < 10 ? 4 : 2);
const fmtP = (v) => Number(v).toFixed(dec(v));
const lbl = (s) => { const p = parseSymEx(s); return p.ex === "t" ? s : p.coin; };

const mSma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length).fill(null);
  let s = 0, bad = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) bad++; else s += v;
    if (i >= n) { const old = a[i - n]; if (N_(old)) bad--; else s -= old; }
    if (i >= n - 1 && bad === 0) out[i] = s / n;
  }
  return out;
};
const mEma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const k = 2 / (n + 1), out = new Array(a.length);
  let e = null, c = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) { out[i] = null; continue; }
    c++; e = e == null ? v : v * k + e * (1 - k);
    out[i] = c < n ? null : e;
  }
  return out;
};
const mRma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length);
  let e = null, c = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) { out[i] = null; continue; }
    c++; e = e == null ? v : (e * (n - 1) + v) / n;
    out[i] = c < n ? null : e;
  }
  return out;
};
const mStdev = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const out = new Array(a.length).fill(null);
  let s = 0, bad = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]; if (N_(v)) bad++; else s += v;
    if (i >= n) { const old = a[i - n]; if (N_(old)) bad--; else s -= old; }
    if (i >= n - 1 && bad === 0) {
      const m = s / n; let sq = 0;
      for (let j = i - n + 1; j <= i; j++) { const df = a[j] - m; sq += df * df; }
      out[i] = Math.sqrt(sq / n);
    }
  }
  return out;
};
const mXover = (a, b) => {
  const A = Array.isArray(a) ? a : null, B = Array.isArray(b) ? b : null, len = (A || B).length, out = new Array(len);
  for (let i = 0; i < len; i++) {
    if (i === 0) { out[i] = false; continue; }
    const a1 = A ? A[i] : a, b1 = B ? B[i] : b, a0 = A ? A[i - 1] : a, b0 = B ? B[i - 1] : b;
    out[i] = !N_(a1) && !N_(b1) && !N_(a0) && !N_(b0) && a1 > b1 && a0 <= b0;
  }
  return out;
};
const mRsi = (a, n = 14) => {
  const L = a.length, g = new Array(L), ls = new Array(L);
  for (let i = 0; i < L; i++) {
    const v = a[i];
    if (i && !N_(v) && !N_(a[i - 1])) { const d = v - a[i - 1]; g[i] = d > 0 ? d : 0; ls[i] = -d > 0 ? -d : 0; }
    else { g[i] = null; ls[i] = null; }
  }
  const up = mRma(g, n), dn = mRma(ls, n), out = new Array(L);
  for (let i = 0; i < L; i++) {
    const u = up[i], d = dn[i];
    out[i] = N_(u) || N_(d) ? null : d === 0 ? 100 : 100 - 100 / (1 + u / d);
  }
  return out;
};
// RMA/RSI con semilla SMA (idénticos a ta.rma / ta.atr / ta.rsi de Pine Script)
const mPineRma = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const L = a.length, out = new Array(L), al = 1 / n, ial = 1 - al;
  let v = null, sum = 0, cnt = 0;
  for (let i = 0; i < L; i++) {
    const x = a[i];
    if (N_(x)) { out[i] = null; continue; }
    if (v == null) { sum += x; cnt++; if (cnt < n) { out[i] = null; continue; } v = sum / n; out[i] = v; }
    else { v = x * al + v * ial; out[i] = v; }
  }
  return out;
};
const mPineRsi = (a, n = 14) => {
  n = Math.max(1, Math.trunc(n || 14));
  const L = a.length, out = new Array(L), al = 1 / n, ial = 1 - al;
  let prev = null, uv = null, us = 0, uc = 0, dv = null, ds = 0, dc = 0;
  for (let i = 0; i < L; i++) {
    const x = a[i];
    if (N_(x)) { out[i] = null; continue; }
    if (prev == null) { prev = x; out[i] = null; continue; }
    const u = x > prev ? x - prev : 0, d = prev > x ? prev - x : 0;
    prev = x;
    if (uv == null) { us += u; uc++; if (uc >= n) uv = us / n; } else uv = u * al + uv * ial;
    if (dv == null) { ds += d; dc++; if (dc >= n) dv = ds / n; } else dv = d * al + dv * ial;
    out[i] = (uv == null || dv == null) ? null : dv === 0 ? 100 : uv === 0 ? 0 : 100 - 100 / (1 + uv / dv);
  }
  return out;
};
const mHiFast = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const L = a.length, out = new Array(L), dq = [];
  let head = 0, lastBad = -1;
  for (let i = 0; i < L; i++) {
    const v = a[i];
    if (N_(v)) { lastBad = i; dq.length = head = 0; out[i] = null; continue; }
    while (head < dq.length && a[dq[dq.length - 1]] <= v) dq.pop();
    dq.push(i);
    if (dq[head] <= i - n) head++;
    out[i] = (i < n - 1 || lastBad > i - n) ? null : a[dq[head]];
  }
  return out;
};
const mLoFast = (a, n) => {
  n = Math.max(1, Math.trunc(n || 1));
  const L = a.length, out = new Array(L), dq = [];
  let head = 0, lastBad = -1;
  for (let i = 0; i < L; i++) {
    const v = a[i];
    if (N_(v)) { lastBad = i; dq.length = head = 0; out[i] = null; continue; }
    while (head < dq.length && a[dq[dq.length - 1]] >= v) dq.pop();
    dq.push(i);
    if (dq[head] <= i - n) head++;
    out[i] = (i < n - 1 || lastBad > i - n) ? null : a[dq[head]];
  }
  return out;
};
const mTr = (arr) => {
  const L = arr.length, out = new Array(L);
  for (let i = 0; i < L; i++) {
    const b = arr[i];
    if (i === 0) out[i] = b.high - b.low;
    else { const pc = arr[i - 1].close; out[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)); }
  }
  return out;
};
// Apertura de la última vela cerrada en mercados crypto 24/7 (UTC determinista)
function lastClosedOpenSecCrypto(nowSec, tfKey) {
  const step = TF_SEC[tfKey];
  if (!step) return 0;
  if (tfKey === "1m" || tfKey === "5m" || tfKey === "15m" || tfKey === "30m" || tfKey === "1h" || tfKey === "4h" || tfKey === "1D") {
    return Math.floor(nowSec / step) * step - step;
  }
  if (tfKey === "1sem") {
    return Math.floor((nowSec + 259200) / 604800) * 604800 - 259200 - 604800;
  }
  return 0;
}

function parseSymEx(s, srcHint) {
  for (const [id, pr] of EX_PREF) if (s.startsWith(pr)) {
    const pair = s.slice(pr.length);
    return { ex: id, pair, coin: pair.replace(/(USDT|USDC|USD)$/, "") };
  }
  if ((srcHint && srcHint !== "t") || (!srcHint && /USDT$/i.test(s))) return { ex: srcHint || "b", pair: s, coin: s.replace(/USDT$/i, "") };
  return { ex: "t", pair: s, coin: s };
}
const toDashPair = (pair) => pair.endsWith("USDT") ? pair.slice(0, -4) + "-USDT" : (pair.endsWith("USDC") ? pair.slice(0, -4) + "-USDC" : pair);
const okxInst = (pair, perp) => { const p = toDashPair(pair); return perp ? p + "-SWAP" : p; };

async function fetchJsonTry(urls, init) {
  let lastErr = "sin respuesta";
  for (const u of urls) {
    try {
      const r = await fetch(u, init);
      if (!r.ok) { lastErr = `HTTP ${r.status} (${new URL(u).host})`; continue; }
      return await r.json();
    } catch (e) { lastErr = e.message || "error de red"; }
  }
  throw new Error(lastErr);
}

async function sendPush(cfg, title, message) {
  const tgT = (cfg?.tgToken || "").trim(), tgC = (cfg?.tgChat || "").trim();
  if (!tgT || !tgC) throw new Error("Configura Token y Chat ID de Telegram");
  const text = `${title}\n${message}`.slice(0, 4096);
  const r = await fetch(`https://api.telegram.org/bot${tgT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: tgC, text })
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error("Telegram: " + (j.description || ("HTTP " + r.status)));
  }
}

const BN_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1h","4h":"4h","1D":"1d","1sem":"1w","1mes":"1M","3mes":"1M","1año":"1M" };
const BY_IV = { "1m":"1","5m":"5","15m":"15","30m":"30","1h":"60","4h":"240","1D":"D","1sem":"W","1mes":"M","3mes":"M","1año":"M" };
const OKX_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1H","4h":"4H","1D":"1D","1sem":"1W","1mes":"1M","3mes":"1M","1año":"1M" };
const HL_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1h","4h":"4h","1D":"1d","1sem":"1w","1mes":"1M","3mes":"1M","1año":"1M" };
const BG_S_IV = { "1m":"1min","5m":"5min","15m":"15min","30m":"30min","1h":"1h","4h":"4h","1D":"1day","1sem":"1week","1mes":"1M","3mes":"1M","1año":"1M" };
const BG_M_IV = { "1m":"1m","5m":"5m","15m":"15m","30m":"30m","1h":"1H","4h":"4H","1D":"1Dutc","1sem":"1Wutc","1mes":"1Mutc","3mes":"1Mutc","1año":"1Mutc" };
const KC_IV = { "1m":"1min","5m":"5min","15m":"15min","30m":"30min","1h":"1hour","4h":"4hour","1D":"1day","1sem":"1week","1mes":"1month","3mes":"1month","1año":"1month" };
const DER_IV = { "1m":"1","5m":"5","15m":"15","30m":"30","1h":"60","4h":"240","1D":"1D","1sem":"1D","1mes":"1D","3mes":"1D","1año":"1D" };
const TF_LABEL = { "1sem":"1S","1mes":"1M","3mes":"3M","1año":"1A" };
const tfLabel = (t) => !t || t === "Gráfico" ? "" : (TF_LABEL[t] || t);
const TF_SEC = { "1m":60,"5m":300,"15m":900,"30m":1800,"1h":3600,"4h":14400,"1D":86400,"1sem":604800,"1mes":2592000,"3mes":7889400,"1año":31557600 };
function candleCloseSecWorker(openSec, tfKey) {
  const dt = new Date(openSec * 1000);
  if (tfKey === "1mes") return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 1000;
  if (tfKey === "3mes") return Date.UTC(dt.getUTCFullYear(), Math.floor(dt.getUTCMonth() / 3) * 3 + 3, 1) / 1000;
  if (tfKey === "1año") return Date.UTC(dt.getUTCFullYear() + 1, 0, 1) / 1000;
  return openSec + (TF_SEC[tfKey] || 86400);
}
function pineTfToKey(t) {
  if (t == null) return null;
  const raw = String(t).trim();
  if (!raw || raw === "Gráfico" || /^chart$/i.test(raw)) return null;
  if (TF_SEC[raw]) return raw;
  const u = raw.toUpperCase();
  if (u === "1" || raw === "1m") return "1m";
  if (u === "5" || raw === "5m") return "5m";
  if (u === "15" || raw === "15m") return "15m";
  if (u === "30" || raw === "30m") return "30m";
  if (u === "60" || u === "1H") return "1h";
  if (u === "240" || u === "4H") return "4h";
  if (u === "D" || u === "1D") return "1D";
  if (u === "W" || u === "1W" || raw === "1sem" || raw === "1S") return "1sem";
  if (u === "M" || u === "1M" || raw === "1mes") return "1mes";
  if (u === "3M" || raw === "3mes") return "3mes";
  if (u === "12M" || u === "Y" || u === "1Y" || raw === "1año" || raw === "1A") return "1año";
  return null;
}
function tfToSecWorker(tfStr, defSec = 86400) {
  if (!tfStr) return defSec;
  const k = pineTfToKey(tfStr);
  if (k && TF_SEC[k]) return TF_SEC[k];
  const s = String(tfStr).trim().toUpperCase();
  if (/^\d+$/.test(s)) return (+s) * 60;
  const m = s.match(/^(\d*)([SMHDWY])$/);
  if (!m) return defSec;
  const kv = +(m[1] || 1), u = m[2];
  return u === "S" ? kv : u === "M" ? kv * 2592000 : u === "H" ? kv * 3600 : u === "D" ? kv * 86400 : u === "W" ? kv * 604800 : kv * 31557600;
}
function toHaBarsWorker(bars) {
  if (!bars || !bars.length) return [];
  const out = new Array(bars.length);
  let po = bars[0].open, pc = bars[0].close;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i], hc = (b.open + b.high + b.low + b.close) / 4, ho = i === 0 ? (b.open + b.close) / 2 : (po + pc) / 2;
    out[i] = { time: b.time, open: ho, high: Math.max(b.high, ho, hc), low: Math.min(b.low, ho, hc), close: hc, volume: b.volume };
    po = ho; pc = hc;
  }
  return out;
}
function getHtfBarsWorker(d, tfStr, isHa) {
  const step = tfToSecWorker(tfStr, 86400), u = String(tfStr || "").trim().toUpperCase();
  const keyOf = t => {
    const dt = new Date(t * 1000);
    const raw = String(tfStr || "").trim();
    if (raw === "1m") return Math.floor(t / 60);
    if (u === "W" || u === "1W" || u === "1SEM") return Math.floor((t - ((dt.getUTCDay() + 6) % 7) * 86400) / 604800);
    if (u === "M" || u === "1M" || u === "1MES") return dt.getUTCFullYear() * 12 + dt.getUTCMonth();
    if (u === "3M" || u === "3MES") return dt.getUTCFullYear() * 4 + Math.floor(dt.getUTCMonth() / 3);
    if (u === "Y" || u === "12M" || u === "1AÑO") return dt.getUTCFullYear();
    return Math.floor(t / step);
  };
  const out = []; let curKey = null, cur = null;
  for (const x of d) {
    const k = keyOf(x.time);
    if (k !== curKey) { curKey = k; cur = { time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: x.volume }; out.push(cur); }
    else { cur.high = Math.max(cur.high, x.high); cur.low = Math.min(cur.low, x.low); cur.close = x.close; cur.volume += x.volume; }
  }
  return isHa ? toHaBarsWorker(out) : out;
}
function mapMtfSeriesWorker(chartArr, mtfArr, mtfVals, chartTf, targetTf) {
  const N = chartArr.length, M = mtfArr ? mtfArr.length : 0, out = new Array(N).fill(null);
  if (!N || !M || !mtfVals || !mtfVals.length) return out;
  const isHtf = tfToSecWorker(targetTf, 86400) >= tfToSecWorker(chartTf, 86400);
  let j = 0;
  if (isHtf) {
    for (let i = 0; i < N; i++) {
      const t = chartArr[i].time;
      while (j + 1 < M && mtfArr[j + 1].time <= t) j++;
      if (mtfArr[j].time <= t) out[i] = mtfVals[j];
    }
  } else {
    for (let i = 0; i < N; i++) {
      const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
      while (j + 1 < M && mtfArr[j + 1].time < t1) j++;
      if (mtfArr[j].time >= t0 && mtfArr[j].time < t1) out[i] = mtfVals[j];
    }
  }
  return out;
}
function mapMtfResWorker(mRes, chartArr, mtfArr, chartTf, targetTf) {
  const N = chartArr.length, M = mtfArr ? mtfArr.length : 0;
  if (!N || !M) return mRes;
  const isHtf = tfToSecWorker(targetTf, 86400) >= tfToSecWorker(chartTf, 86400);
  const idxMap = new Int32Array(N).fill(-1);
  if (isHtf) {
    let j = 0;
    for (let i = 0; i < N; i++) {
      const t = chartArr[i].time;
      while (j + 1 < M && mtfArr[j + 1].time <= t) j++;
      if (mtfArr[j].time <= t) idxMap[i] = j;
    }
  } else {
    let j = 0;
    for (let i = 0; i < N; i++) {
      const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
      while (j + 1 < M && mtfArr[j + 1].time < t1) j++;
      if (mtfArr[j].time >= t0 && mtfArr[j].time < t1) idxMap[i] = j;
    }
  }
  const mapArr = (src, defV = null, off = 0) => {
    if (!src) return src;
    const out = new Array(N).fill(defV);
    for (let i = 0; i < N; i++) {
      const j = idxMap[i]; if (j < 0) continue;
      const sj = j - off;
      if (sj >= 0 && sj < src.length) out[i] = src[sj];
    }
    return out;
  };
  const mapCond = (src, oncePerHtf = false, off = 0) => {
    const out = new Array(N).fill(false);
    if (!src || !src.length) return out;
    if (isHtf) {
      for (let i = 0; i < N; i++) {
        const j = idxMap[i]; if (j < 0) continue;
        if (oncePerHtf && i > 0 && idxMap[i - 1] === j) continue;
        const sj = j - off;
        if (sj >= 0 && sj < src.length && src[sj] === true) out[i] = true;
      }
    } else {
      let j = 0;
      for (let i = 0; i < N; i++) {
        const t0 = chartArr[i].time, t1 = i + 1 < N ? chartArr[i + 1].time : candleCloseSecWorker(t0, chartTf);
        while (j < M && mtfArr[j].time < t0) j++;
        let k = j;
        while (k < M && mtfArr[k].time < t1) {
          const sk = k - off;
          if (sk >= 0 && sk < src.length && src[sk] === true) { out[i] = true; break; }
          k++;
        }
      }
    }
    return out;
  };
  return {
    ...mRes,
    plots: (mRes.plots || []).map(p => {
      const off = p.offset ? Math.trunc(p.offset) : 0;
      return { ...p, series: mapArr(p.series, null, off), offset: 0 };
    }),
    shapes: (mRes.shapes || []).map(sh => {
      const off = sh.offset ? Math.trunc(sh.offset) : 0;
      return { ...sh, cond: mapCond(sh.cond, true, off), offset: 0 };
    }),
    alertconds: (mRes.alertconds || []).map(ac => ({ ...ac, cond: mapCond(ac.cond, false, 0) }))
  };
}
const YH_TF = {
  "1m":{iv:"1m",range:"5d"},"5m":{iv:"5m",range:"60d"},"15m":{iv:"15m",range:"60d"},"30m":{iv:"30m",range:"60d"},
  "1h":{iv:"1h",range:"180d"},"4h":{iv:"1h",range:"180d",agg:"4h"},"1D":{iv:"1d",range:"2y"},
  "1sem":{iv:"1wk",range:"5y"},"1mes":{iv:"1mo",range:"10y"},"3mes":{iv:"1mo",range:"max",agg:"q"},"1año":{iv:"1mo",range:"max",agg:"y"}
};

function aggBars(d, m) {
  const o = []; let k = null, c;
  for (const x of d) {
    let key;
    if (m === "4h") key = Math.floor(x.time / 14400);
    else if (m === "w") { const dDay = Math.floor(x.time / 86400), day = (new Date(x.time * 1000).getUTCDay() + 6) % 7; key = dDay - day; }
    else { const t = new Date(x.time * 1000); key = m === "y" ? t.getUTCFullYear() : m === "M" ? (t.getUTCFullYear() + "-" + t.getUTCMonth()) : (t.getUTCFullYear() + "-" + Math.floor(t.getUTCMonth() / 3)); }
    if (key !== k) { k = key; c = { ...x }; o.push(c); }
    else { c.high = Math.max(c.high, x.high); c.low = Math.min(c.low, x.low); c.close = x.close; c.volume += x.volume; }
  }
  return o;
}

async function fetchSpotPricesBatch(syms, ltp, diag) {
  const errs = {};
  const addErr = (s, tag, e) => { (errs[s] = errs[s] || []).push(`${tag}:${e?.message || e}`); };
  if (syms.length > 1) {
    const qSym = encodeURIComponent(JSON.stringify(syms.slice(0, 50)));
    try {
      const j = await fetchJsonTry([
        `https://data-api.binance.vision/api/v3/ticker/price?symbols=${qSym}`,
        `https://api.binance.com/api/v3/ticker/price?symbols=${qSym}`
      ], { headers: UA });
      if (Array.isArray(j) && j.length) {
        j.forEach(x => { if (!Number.isNaN(+x.price)) { ltp[x.symbol] = +x.price; diag.prices[x.symbol] = +x.price; } });
        if (syms.every(s => ltp[s] != null)) return;
      }
    } catch {}
  }
  for (const s of syms) {
    if (ltp[s] != null) continue;
    try {
      const qS = encodeURIComponent(s);
      const j = await fetchJsonTry([
        `https://data-api.binance.vision/api/v3/ticker/price?symbol=${qS}`,
        `https://api.binance.com/api/v3/ticker/price?symbol=${qS}`
      ], { headers: UA });
      if (j?.price != null && !Number.isNaN(+j.price)) { ltp[s] = +j.price; diag.prices[s] = +j.price; continue; }
    } catch (e) { addErr(s, "bn", e); }
    try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${encodeURIComponent(s)}`], { headers: UA });
      const lp = j?.result?.list?.[0]?.lastPrice;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "by", e); }
    try {
      const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(toDashPair(s))}`], { headers: UA });
      const lp = j?.data?.[0]?.last;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "okx", e); }
    try {
      const j = await fetchJsonTry([`https://api.bitget.com/api/v2/spot/market/tickers?symbol=${encodeURIComponent(s)}`], { headers: UA });
      const lp = j?.data?.[0]?.lastPr;
      if (lp != null && !Number.isNaN(+lp)) { ltp[s] = +lp; diag.prices[s] = +lp; continue; }
    } catch (e) { addErr(s, "bg", e); }
    try {
      const j = await fetchJsonTry([`https://api.mexc.com/api/v3/ticker/price?symbol=${encodeURIComponent(s)}`], { headers: UA });
      if (j?.price != null && !Number.isNaN(+j.price)) { ltp[s] = +j.price; diag.prices[s] = +j.price; continue; }
    } catch (e) { addErr(s, "mx", e); }
    try {
      const j = await fetchJsonTry([`https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${encodeURIComponent(toDashPair(s))}`], { headers: UA });
      if (j?.data?.price != null && !Number.isNaN(+j.data.price)) { ltp[s] = +j.data.price; diag.prices[s] = +j.data.price; continue; }
    } catch (e) { addErr(s, "kc", e); }
    try {
      const bars = await fetchBarsWorker(s, "1m", 2);
      const last = bars.length ? bars[bars.length - 1].close : null;
      if (last != null && Number.isFinite(last)) { ltp[s] = last; diag.prices[s] = last; continue; }
    } catch (e) { addErr(s, "bars", e); }
    if (errs[s]?.length) diag.errors.push(s + ": " + errs[s].join(", "));
  }
}

async function fetchSinglePrice(s, src) {
  const p = parseSymEx(s, src);
  if (p.ex === "t") {
    const ys = encodeURIComponent(toYahooSym(s));
    const j = await fetchJsonTry([
      `https://query1.finance.yahoo.com/v8/finance/chart/${ys}?interval=1d&range=1d`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${ys}?interval=1d&range=1d`
    ], { headers: UA });
    const px = j?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return px != null ? +px : null;
  }
  if (p.ex === "bf") {
    const qP = encodeURIComponent(p.pair);
    try { const j = await fetchJsonTry([`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${qP}`], { headers: UA }); if (j?.price != null) return +j.price; } catch {}
    try { const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, true))}`], { headers: UA }); if (j?.data?.[0]?.last != null) return +j.data[0].last; } catch {}
    const j = await fetchJsonTry([`https://api.bitget.com/api/v2/mix/market/ticker?symbol=${qP}&productType=USDT-FUTURES`], { headers: UA });
    return j?.data?.[0]?.lastPr != null ? +j.data[0].lastPr : null;
  }
  if (p.ex === "by" || p.ex === "byp") {
    try { const j = await fetchJsonTry([`https://api.bybit.com/v5/market/tickers?category=${p.ex === "byp" ? "linear" : "spot"}&symbol=${encodeURIComponent(p.pair)}`], { headers: UA }); if (j?.result?.list?.[0]?.lastPrice != null) return +j.result.list[0].lastPrice; } catch {}
    const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, p.ex === "byp"))}`], { headers: UA });
    return j?.data?.[0]?.last != null ? +j.data[0].last : null;
  }
  if (p.ex === "okx" || p.ex === "okxp") {
    const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(okxInst(p.pair, p.ex === "okxp"))}`], { headers: UA });
    return j?.data?.[0]?.last != null ? +j.data[0].last : null;
  }
  if (p.ex === "bg" || p.ex === "bgp") {
    const qP = encodeURIComponent(p.pair);
    const u = p.ex === "bgp" ? `https://api.bitget.com/api/v2/mix/market/ticker?symbol=${qP}&productType=USDT-FUTURES` : `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${qP}`;
    const j = await fetchJsonTry([u], { headers: UA });
    return j?.data?.[0]?.lastPr != null ? +j.data[0].lastPr : null;
  }
  if (p.ex === "der") {
    const inst = (p.coin === "BTC" || p.coin === "ETH") ? p.coin + "-PERPETUAL" : p.coin + "_USDC-PERPETUAL";
    const j = await fetchJsonTry([`https://www.deribit.com/api/v2/public/ticker?instrument_name=${encodeURIComponent(inst)}`], { headers: UA });
    return j?.result?.last_price != null ? +j.result.last_price : null;
  }
  return null;
}

async function fetchOkxBars(pair, perp, tfKey, lim) {
  const j = await fetchJsonTry([`https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(okxInst(pair, perp))}&bar=${OKX_IV[tfKey] || "1D"}&limit=${Math.min(300, lim)}`], { headers: UA });
  if (j?.code !== "0" || !Array.isArray(j.data)) throw new Error(j?.msg || "OKX sin velas");
  return j.data.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).sort((a, b) => a.time - b.time);
}
async function fetchBitgetBars(pair, perp, tfKey, lim) {
  const base = perp ? "https://api.bitget.com/api/v2/mix/market" : "https://api.bitget.com/api/v2/spot/market";
  const j = await fetchJsonTry([`${base}/candles?symbol=${encodeURIComponent(pair)}&granularity=${perp ? BG_M_IV[tfKey] : BG_S_IV[tfKey]}${perp ? "&productType=USDT-FUTURES" : ""}&limit=${lim}`], { headers: UA });
  if (j?.code !== "00000" || !Array.isArray(j.data)) throw new Error(j?.msg || "Bitget sin velas");
  return j.data.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] })).sort((a, b) => a.time - b.time);
}

async function fetchBarsWorker(sym, tfKey, lim = 100) {
  const p = parseSymEx(sym);
  const rawLim = (tfKey === "3mes" || tfKey === "1año") ? Math.min(400, lim * (tfKey === "1año" ? 12 : 3)) : (p.ex === "der" && (tfKey === "1sem" || tfKey === "1mes")) ? Math.min(1000, lim * (tfKey === "1mes" ? 31 : 7)) : lim;
  let arr = [];
  if (p.ex === "t") {
    const base = YH_TF[tfKey] || YH_TF["1D"];
    const wide = lim > 300 && { "1D": "5y", "1sem": "max", "1mes": "max" }[tfKey];
    const yf = wide ? { ...base, range: wide } : base, ys = encodeURIComponent(toYahooSym(sym));
    const j = await fetchJsonTry([
      `https://query1.finance.yahoo.com/v8/finance/chart/${ys}?interval=${yf.iv}&range=${yf.range}&includePrePost=true`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${ys}?interval=${yf.iv}&range=${yf.range}&includePrePost=true`
    ], { headers: UA });
    const res = j?.chart?.result?.[0]; if (!res) return [];
    const ts = res.timestamp || [], q = res.indicators?.quote?.[0] || {}, O = q.open || [], H = q.high || [], L = q.low || [], C = q.close || [], V = q.volume || [];
    for (let i = 0; i < ts.length; i++) if (ts[i] != null && O[i] != null && H[i] != null && L[i] != null && C[i] != null) arr.push({ time: ts[i], open: O[i], high: H[i], low: L[i], close: C[i], volume: +(V[i] || 0) });
    if (yf.agg) arr = aggBars(arr, yf.agg);
    return arr.slice(-lim);
  }
  if (p.ex === "b") {
    const qP = encodeURIComponent(p.pair);
    try {
      const iv = BN_IV[tfKey] || "1d";
      const j = await fetchJsonTry([`https://data-api.binance.vision/api/v3/klines?symbol=${qP}&interval=${iv}&limit=${rawLim}`, `https://api.binance.com/api/v3/klines?symbol=${qP}&interval=${iv}&limit=${rawLim}`], { headers: UA });
      if (Array.isArray(j) && j.length) arr = j.map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/kline?category=spot&symbol=${qP}&interval=${BY_IV[tfKey] || "D"}&limit=${rawLim}`], { headers: UA });
      if (j?.retCode === 0 && Array.isArray(j.result?.list)) arr = j.result.list.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try { arr = await fetchOkxBars(p.pair, false, tfKey, rawLim); } catch {}
    if (!arr.length) try { arr = await fetchBitgetBars(p.pair, false, tfKey, rawLim); } catch {}
    if (!arr.length) {
      const j = await fetchJsonTry([`https://api.kucoin.com/api/v1/market/candles?type=${KC_IV[tfKey] || "1day"}&symbol=${encodeURIComponent(toDashPair(p.pair))}`], { headers: UA });
      if (j?.code === "200000" && Array.isArray(j.data)) arr = j.data.slice(0, rawLim).map(k => ({ time: +k[0], open: +k[1], close: +k[2], high: +k[3], low: +k[4], volume: +k[5] }));
    }
  } else if (p.ex === "bf") {
    try {
      const j = await fetchJsonTry([`https://fapi.binance.com/fapi/v1/klines?symbol=${encodeURIComponent(p.pair)}&interval=${BN_IV[tfKey] || "1d"}&limit=${rawLim}`], { headers: UA });
      if (Array.isArray(j) && j.length) arr = j.map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) try { arr = await fetchOkxBars(p.pair, true, tfKey, rawLim); } catch {}
    if (!arr.length) arr = await fetchBitgetBars(p.pair, true, tfKey, rawLim);
  } else if (p.ex === "by" || p.ex === "byp") {
    try {
      const j = await fetchJsonTry([`https://api.bybit.com/v5/market/kline?category=${p.ex === "byp" ? "linear" : "spot"}&symbol=${encodeURIComponent(p.pair)}&interval=${BY_IV[tfKey] || "D"}&limit=${rawLim}`], { headers: UA });
      if (j?.retCode === 0 && Array.isArray(j.result?.list)) arr = j.result.list.map(k => ({ time: +k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    } catch {}
    if (!arr.length) arr = await fetchOkxBars(p.pair, p.ex === "byp", tfKey, rawLim);
  } else if (p.ex === "okx" || p.ex === "okxp") {
    arr = await fetchOkxBars(p.pair, p.ex === "okxp", tfKey, rawLim);
  } else if (p.ex === "bg" || p.ex === "bgp") {
    arr = await fetchBitgetBars(p.pair, p.ex === "bgp", tfKey, rawLim);
  } else if (p.ex === "hl") {
    const step = TF_SEC[tfKey] || 86400, end = Date.now(), start = Math.max(0, end - rawLim * step * 1000);
    const j = await fetchJsonTry(["https://api.hyperliquid.xyz/info"], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin: p.coin, interval: HL_IV[tfKey] || "1d", startTime: start, endTime: end } }) });
    if (Array.isArray(j)) arr = j.map(k => ({ time: +k.t / 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v }));
  } else if (p.ex === "der") {
    const step = (TF_SEC[tfKey] >= 86400 ? 86400 : (TF_SEC[tfKey] || 86400)) * 1000, end = Date.now(), start = Math.max(0, end - rawLim * step);
    const inst = (p.coin === "BTC" || p.coin === "ETH") ? p.coin + "-PERPETUAL" : p.coin + "_USDC-PERPETUAL";
    const j = await fetchJsonTry([`https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${encodeURIComponent(inst)}&start_timestamp=${start}&end_timestamp=${end}&resolution=${DER_IV[tfKey] || "1D"}`], { headers: UA });
    const r = j?.result;
    if (r?.status === "ok") {
      arr = r.ticks.map((t, i) => ({ time: t / 1000, open: +r.open[i], high: +r.high[i], low: +r.low[i], close: +r.close[i], volume: +(r.volume[i] || 0) }));
      if (tfKey === "1sem") arr = aggBars(arr, "w"); else if (tfKey === "1mes") arr = aggBars(arr, "M");
    }
  }
  if (arr.length > 1) arr.sort((a, b) => a.time - b.time);
  if (tfKey === "3mes") arr = aggBars(arr, "q"); else if (tfKey === "1año") arr = aggBars(arr, "y");
  return arr.length > lim ? arr.slice(-lim) : arr;
}

// ================= Intérprete AST sin eval/new Function (Pine Script + JS) =================
const PINE_SRCS = new Set(["open","high","low","close","volume","hl2","hlc3","ohlc4","hlcc4"]);
const PINE_TYPE_KW = new Set(["var","varip","const","simple","series","int","float","bool","string","color","line","label","box","table","linefill","polyline","array","matrix","map","chart"]);

const _isPineCache = new Map();
function isPineCode(code) {
  const cached = _isPineCache.get(code);
  if (cached !== undefined) return cached;
  let res = true;
  if (/^\s*\/\/@version/m.test(code)) res = true;
  else {
    const clean = code.replace(/\/\/.*$/gm, "").replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
    if (/\b(?:study|ta\.|math\.|color\.|request\.|ticker\.|input\.(?:int|float|bool|string|color|source|timeframe|integer|enum)|plot\.style_|shape\.|location\.|hline\.style_|display\.|box\.)/.test(clean) || /:=/.test(clean) || /\[[^\]]+\]\s*=(?!=)/.test(clean) || /^\s*(?:export\s+)?(?:type|enum|method)\s+/m.test(clean)) res = true;
    else if (/\b(?:let|function)\b/.test(clean) || /\bconst\s+(?!(?:int|float|bool|string|color)\b)/.test(clean) || /=>\s*\{/.test(clean) || /\{[\s\S]*?:[\s\S]*?\}/.test(clean)) res = false;
  }
  if (_isPineCache.size >= 100) _isPineCache.clear();
  _isPineCache.set(code, res);
  return res;
}
function topSplit(str, sep) {
  const res = []; let q = null, d = 0, last = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i]; if (q) { if (c === "\\" && i + 1 < str.length) { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; } if (c === "(" || c === "[" || c === "{") d++; else if (c === ")" || c === "]" || c === "}") d--;
    else if (d === 0 && str.startsWith(sep, i)) { res.push(str.slice(last, i)); i += sep.length - 1; last = i + 1; }
  }
  res.push(str.slice(last)); return res;
}
function findTopOp(str, op) {
  let q = null, d = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i]; if (q) { if (c === "\\" && i + 1 < str.length) { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; } if (c === "(" || c === "[") d++; else if (c === ")" || c === "]") d--;
    else if (d === 0 && str.startsWith(op, i)) { if (op === "=" && (str[i-1]===":"||str[i-1]==="!"||str[i-1]==="<"||str[i-1]===">"||str[i-1]==="="||str[i+1]==="="||str[i+1]===">")) continue; return i; }
  }
  return -1;
}
function stripTypes(s) {
  let cur = s.trim();
  for (;;) {
    const m = cur.match(/^([A-Za-z_]\w*(?:\s*<(?:[^<>]|<[^>]*>)+>|\s*\[\])?)\s+(.+)$/); if (!m) break;
    const w = m[1].replace(/\s*<[\s\S]+>|\s*\[\]/g, "");
    if (PINE_TYPE_KW.has(w)) { cur = m[2].trim(); continue; }
    break;
  }
  return cur;
}
function parseFnDef(text) {
  const m = text.match(/^(?:(export|method)\s+)?([A-Za-z_]\w*)\s*\(/); if (!m) return null;
  let i = m[0].length, d = 1, q = null;
  while (i < text.length && d > 0) { const c = text[i++]; if (q) { if (c === "\\" && i < text.length) { i++; continue; } if (c === q) q = null; } else { if (c === '"' || c === "'") q = c; else if (c === "(") d++; else if (c === ")") d--; } }
  if (d !== 0) return null;
  const rest = text.slice(i).trim(); if (!rest.startsWith("=>")) return null;
  return { kind: m[1] === "method" ? "method" : "fn", name: m[2], rawParams: text.slice(m[0].length, i - 1), after: rest.slice(2).trim() };
}
function splitPineLines(code) {
  const raw = code.split(/\r?\n/);
  const stripped = raw.map(line => { let out = "", q = null; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { out += ch; if (ch === "\\" && i + 1 < line.length) { out += line[++i]; continue; } if (ch === q) q = null; } else { if (ch === '"' || ch === "'") { q = ch; out += ch; } else if (ch === "/" && line[i + 1] === "/") break; else out += ch; } } return out; });
  const countD = s => { let q = null, d = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\" && i + 1 < s.length) { i++; continue; } if (c === q) q = null; } else { if (c === '"' || c === "'") q = c; else if (c === "(" || c === "[") d++; else if (c === ")" || c === "]") d--; } } return d; };
  const endsCont = s => /(?:[+\-*/%,?:=]|:=|==|!=|<=|>=|\band|\bor)\s*$/.test(s) && !/=>\s*$/.test(s);
  const startsCont = s => /^(?:[?.:)\]+*/%]|\band\b|\bor\b)/.test(s);
  const lines = []; let depth = 0, cur = null;
  for (const r of stripped) {
    const t = r.trim(); if (!t) continue;
    const indent = r.match(/^\s*/)[0].replace(/\t/g, "    ").length;
    if (cur && (depth > 0 || endsCont(cur.text) || startsCont(t))) { cur.text += " " + t; depth = Math.max(0, depth + countD(t)); }
    else { cur = { indent, text: t }; lines.push(cur); depth = Math.max(0, countD(t)); }
  }
  const out = [];
  for (const l of lines) {
    if (/^(?:if|else|for|while|switch|type|enum|import)\b/.test(l.text) || parseFnDef(l.text) || findTopOp(l.text, "=>") >= 0) out.push(l);
    else { const parts = topSplit(l.text, ",").map(p => p.trim()).filter(Boolean); for (const p of parts) out.push({ indent: l.indent, text: p }); }
  }
  return out;
}
function tokCode(s, isPine = true) {
  const tok = []; let i = 0, nl = false;
  tok.nlAt = new Set();
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { if (c === "\n") nl = true; i++; continue; }
    if (nl && tok.length) tok.nlAt.add(tok.length);
    nl = false;
    if (!isPine && c === "/" && s[i + 1] === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (!isPine && c === "/" && s[i + 1] === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i += 2; continue; }
    if (c === '"' || c === "'") {
      const q = c; let val = ""; i++;
      while (i < s.length) { const ch = s[i++]; if (ch === "\\" && i < s.length) { const n = s[i++]; val += n === "n" ? "\n" : n === "t" ? "\t" : n; continue; } if (ch === q) break; val += ch; }
      tok.push({ t: "str", v: val }); continue;
    }
    if (isPine && c === "#" && /[0-9a-fA-F]{3}/.test(s.slice(i + 1, i + 9))) { const m = s.slice(i).match(/^#[0-9a-fA-F]{3,8}/); tok.push({ t: "str", v: m[0] }); i += m[0].length; continue; }
    if (/\d/.test(c) || (c === "." && /\d/.test(s[i + 1] || ""))) { const m = s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/); tok.push({ t: "num", v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if (/[A-Za-z_$]/.test(c)) { const m = s.slice(i).match(/^[A-Za-z_$]\w*/); tok.push({ t: "id", v: m[0] }); i += m[0].length; continue; }
    const tri = s.slice(i, i + 3); if (tri === "===" || tri === "!==") { tok.push({ t: "op", v: tri }); i += 3; continue; }
    const two = s.slice(i, i + 2);
    if ([":=","=>","==","!=","<=",">=","+=","-=","*=","/=","%=","&&","||","++","--"].includes(two)) { tok.push({ t: "op", v: two }); i += 2; continue; }
    tok.push({ t: "op", v: c }); i++;
  }
  return tok;
}
function parseExprToks(toks, isPine = true, fbTitle = null, seq = null) {
  let pos = 0; const peek = () => toks[pos], next = () => toks[pos++];
  const eat = (t, v) => { const k = toks[pos]; if (k && k.t === t && k.v === v) { pos++; return true; } return false; };
  function pTernary() { const c = pOr(); if (eat("op", "?")) { const a = pTernary(); eat("op", ":"); return { t: "tern", c, a, b: pTernary() }; } return c; }
  function pOr() { let l = pAnd(); while (peek() && ((isPine && peek().t === "id" && peek().v === "or") || (peek().t === "op" && peek().v === "||"))) { next(); l = { t: "or", l, r: pAnd() }; } return l; }
  function pAnd() { let l = pEq(); while (peek() && ((isPine && peek().t === "id" && peek().v === "and") || (peek().t === "op" && peek().v === "&&"))) { next(); l = { t: "and", l, r: pEq() }; } return l; }
  function pEq() { let l = pRel(); while (peek() && peek().t === "op" && ["==","!=","===","!=="].includes(peek().v)) { const op = next().v; l = { t: "bin", op: op.slice(0, 2), l, r: pRel() }; } return l; }
  function pRel() { let l = pAdd(); while (peek() && peek().t === "op" && ["<","<=",">",">="].includes(peek().v)) { const op = next().v; l = { t: "bin", op, l, r: pAdd() }; } return l; }
  function pAdd() { let l = pMul(); while (peek() && peek().t === "op" && (peek().v === "+" || peek().v === "-")) { const op = next().v; l = { t: "bin", op, l, r: pMul() }; } return l; }
  function pMul() { let l = pUnary(); while (peek() && peek().t === "op" && ["*","/","%"].includes(peek().v)) { const op = next().v; l = { t: "bin", op, l, r: pUnary() }; } return l; }
  function pUnary() {
    const k = peek();
    if (k && ((isPine && k.t === "id" && k.v === "not") || (k.t === "op" && k.v === "!"))) { next(); return { t: "un", op: "!", x: pUnary() }; }
    if (k && k.t === "op" && k.v === "-") { next(); return { t: "un", op: "-", x: pUnary() }; }
    if (k && k.t === "op" && k.v === "+") { next(); return pUnary(); }
    return pPost();
  }
  let sidSeq = 0; const nextSid = () => seq ? seq.n++ : sidSeq++;
  function pPost() {
    let e = pPrim();
    while (peek()) {
      if (eat("op", ".")) {
        const prop = next()?.v || "";
        if (isPine && e.t === "id" && (e.n === "array" || e.n === "matrix") && prop === "new" && peek()?.t === "op" && peek().v === "<") {
          next(); let d = 1, tn = ""; while (pos < toks.length && d > 0) { const tk = next(); if (tk.t === "op" && tk.v === "<") d++; else if (tk.t === "op" && tk.v === ">") d--; else if (d === 1) tn += tk.v; }
          e = { t: "mem", o: e, p: e.n === "array" ? ("new_" + (tn || "float")) : "new_mat" };
        } else e = { t: "mem", o: e, p: prop };
      } else if (eat("op", "(")) {
        const args = [], kw = [];
        const fnName = e.t === "id" ? e.n : (e.t === "mem" && e.o.t === "id" ? `${e.o.n}.${e.p}` : "");
        const isInp = isPine && (fnName === "input" || fnName.startsWith("input."));
        if (!eat("op", ")")) {
          do {
            if (peek()?.t === "op" && peek().v === ")") break;
            if (isPine && toks[pos]?.t === "id" && toks[pos + 1]?.t === "op" && toks[pos + 1]?.v === "=") {
              const k = next().v; next();
              if (isInp && (k === "defval" || k === "source") && toks[pos]?.t === "id" && PINE_SRCS.has(toks[pos].v) && toks[pos + 1]?.v !== "(" && toks[pos + 1]?.v !== "[") kw.push([k, { t: "lit", v: { __src: next().v } }]);
              else kw.push([k, pTernary()]);
            } else {
              if (isInp && args.length === 0 && toks[pos]?.t === "id" && PINE_SRCS.has(toks[pos].v) && toks[pos + 1]?.v !== "(" && toks[pos + 1]?.v !== "[") args.push({ t: "lit", v: { __src: next().v } });
              else args.push(pTernary());
            }
          } while (eat("op", ","));
          eat("op", ")");
        }
        e = { t: "call", f: e, args, kw, sid: "c" + nextSid(), fb: isInp ? fbTitle : null };
      } else if (eat("op", "[")) {
        const iNode = pTernary(); eat("op", "]");
        e = { t: "idx", o: e, i: iNode, sid: "x" + nextSid() };
      } else break;
    }
    return e;
  }
  function pPrim() {
    const k = next(); if (!k) return { t: "lit", v: null };
    if (k.t === "num" || k.t === "str") return { t: "lit", v: k.v };
    if (k.t === "op" && k.v === "(") {
      if (!isPine && peek()?.t === "op" && peek().v === ")" && toks[pos + 1]?.t === "op" && toks[pos + 1]?.v === "=>") { next(); next(); return { t: "arrow", params: [], body: pTernary() }; }
      if (!isPine && toks[pos]?.t === "id" && (toks[pos + 1]?.v === "," || (toks[pos + 1]?.v === ")" && toks[pos + 2]?.v === "=>"))) {
        let save = pos, ps = [], ok = true;
        while (pos < toks.length) {
          if (toks[pos]?.t === "id") ps.push(toks[pos++].v); else { ok = false; break; }
          if (eat("op", ",")) continue; if (eat("op", ")")) break; ok = false; break;
        }
        if (ok && eat("op", "=>")) return { t: "arrow", params: ps, body: pTernary() };
        pos = save;
      }
      const inner = pTernary(); eat("op", ")"); return inner;
    }
    if (k.t === "op" && k.v === "[") {
      const els = []; if (!eat("op", "]")) { do { if (peek()?.t === "op" && peek().v === "]") break; els.push(pTernary()); } while (eat("op", ",")); eat("op", "]"); }
      return { t: "arr", els };
    }
    if (!isPine && k.t === "op" && k.v === "{") {
      const pairs = [];
      if (!eat("op", "}")) {
        do {
          if (peek()?.t === "op" && peek().v === "}") break;
          const pk = next(), key = pk?.v ?? "";
          if (eat("op", ":")) pairs.push([key, pTernary()]); else pairs.push([key, { t: "id", n: key }]);
        } while (eat("op", ","));
        eat("op", "}");
      }
      return { t: "obj", pairs };
    }
    if (k.t === "id") {
      if (!isPine && eat("op", "=>")) return { t: "arrow", params: [k.v], body: pTernary() };
      if (k.v === "true") return { t: "lit", v: true };
      if (k.v === "false") return { t: "lit", v: false };
      if (k.v === "null" || (isPine && k.v === "na" && peek()?.v !== "(")) return { t: "lit", v: null };
      if (isPine && k.v === "na") return { t: "id", n: "__na" };
      return { t: "id", n: k.v };
    }
    return { t: "lit", v: null };
  }
  return pTernary();
}
function parsePineProg(code) {
  const lines = splitPineLines(code);
  let idx = 0; const fns = new Map(), methods = new Map(), seq = { n: 0 };
  const tx = (s, fb = null) => parseExprToks(tokCode(s, true), true, fb, seq);
  function parseSimple(tRaw) {
    const t = tRaw.replace(/^export\s+/, "");
    const tm = t.match(/^(?:(var|varip)\s+)?\[([^\]]+)\]\s*(:=|=(?!=))(.+)$/);
    if (tm) {
      const vars = tm[2].split(",").map(v => stripTypes(v).split(/\s+/).pop()), rhsRaw = tm[4].trim();
      const rhs = /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw);
      return { t: "tassign", isVar: !!tm[1], vars, rhs };
    }
    const rmp = t.match(/^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+)\s*(:=|\+=|-=|\*=|\/=|%=)\s*(.+)$/);
    if (rmp) { const ps = rmp[1].split("."), prop = ps.pop(); return { t: "passign", obj: tx(ps.join(".")), prop, op: rmp[2], rhs: tx(rmp[3].trim()) }; }
    const rm = t.match(/^([A-Za-z_]\w*)\s*(:=|\+=|-=|\*=|\/=|%=)\s*(.+)$/);
    if (rm) {
      const rhsRaw = rm[3].trim();
      return { t: "assign", name: rm[1], op: rm[2], isVar: false, rhs: /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw, rm[1]) };
    }
    const eq = findTopOp(t, "=");
    if (eq > 0) {
      const lhs = t.slice(0, eq).trim(), rhsRaw = t.slice(eq + 1).trim(), v = stripTypes(lhs).split(/\s+/).pop();
      return { t: "assign", name: v, op: "=", isVar: /^(?:var|varip)\b/.test(lhs), rhs: /^(?:if|switch)\b/.test(rhsRaw) ? parseExprCtrl(0, rhsRaw) : tx(rhsRaw, v) };
    }
    return { t: "expr", e: tx(t) };
  }
  function parseBlock(minIndent) {
    const body = [];
    while (idx < lines.length && lines[idx].indent >= minIndent) {
      const l = lines[idx], tRaw = l.text, t = tRaw.replace(/^export\s+/, "");
      if (/^else\b/.test(t)) break;
      if (t === "break" || t === "continue") { idx++; body.push({ t }); continue; }
      if (/^(?:import|type|enum)\b/.test(t)) {
        idx++;
        if (/^(?:type|enum)\b/.test(t)) while (idx < lines.length && lines[idx].indent > l.indent) idx++;
        continue;
      }
      const fm = parseFnDef(tRaw);
      if (fm) {
        idx++;
        const params = fm.rawParams.trim() ? topSplit(fm.rawParams, ",").map(p => {
          const eq = findTopOp(p, "="), pn = stripTypes(eq >= 0 ? p.slice(0, eq) : p).split(/\s+/).pop();
          return { name: pn, def: eq >= 0 ? tx(p.slice(eq + 1)) : null };
        }) : [];
        const fnBody = fm.after ? [{ t: "expr", e: tx(fm.after) }] : (idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : []);
        (fm.kind === "method" ? methods : fns).set(fm.name, { params, body: fnBody });
        continue;
      }
      if (/^if\b/.test(t)) { body.push(parseIf(l.indent)); continue; }
      if (/^switch\b/.test(t)) { body.push(parseSwitch(l.indent)); continue; }
      if (/^for\b/.test(t)) {
        idx++;
        const m2 = t.match(/^for\s+\[([^\]]+)\]\s+in\s+(.+)$/), m1 = t.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/), mr = t.match(/^for\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+by\s+(.+))?$/);
        const fBody = idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : [];
        if (m2) body.push({ t: "forin", vars: m2[1].split(",").map(x => x.trim()), iter: tx(m2[2]), body: fBody });
        else if (m1) body.push({ t: "forin", vars: [null, m1[1]], iter: tx(m1[2]), body: fBody });
        else if (mr) body.push({ t: "forr", v: mr[1], from: tx(mr[2]), to: tx(mr[3]), step: mr[4] ? tx(mr[4]) : null, body: fBody });
        continue;
      }
      if (/^while\b/.test(t)) {
        idx++;
        const wBody = idx < lines.length && lines[idx].indent > l.indent ? parseBlock(lines[idx].indent) : [];
        body.push({ t: "while", cond: tx(t.slice(5).trim()), body: wBody });
        continue;
      }
      idx++; body.push(parseSimple(tRaw));
    }
    return body;
  }
  function parseIf(baseInd, inlineHdr = null) {
    const hdr = inlineHdr ?? lines[idx++].text, cond = tx(hdr.slice(2).trim());
    const then = idx < lines.length && lines[idx].indent > baseInd ? parseBlock(lines[idx].indent) : [];
    const branches = [{ cond, body: then }]; let els = [];
    while (idx < lines.length && lines[idx].indent === baseInd && /^else\b/.test(lines[idx].text)) {
      const et = lines[idx++].text, bBody = idx < lines.length && lines[idx].indent > baseInd ? parseBlock(lines[idx].indent) : [];
      if (/^else\s+if\b/.test(et)) branches.push({ cond: tx(et.replace(/^else\s+if\s+/, "")), body: bBody });
      else { els = bBody; break; }
    }
    return { t: "if", branches, els };
  }
  function parseSwitch(baseInd, inlineHdr = null) {
    const hdr = inlineHdr ?? lines[idx++].text, sw = hdr.slice(6).trim();
    const cases = [];
    while (idx < lines.length && lines[idx].indent > baseInd) {
      const arm = lines[idx++], arrow = findTopOp(arm.text, "=>"); if (arrow < 0) continue;
      const left = arm.text.slice(0, arrow).trim(), right = arm.text.slice(arrow + 2).trim();
      const pats = left ? topSplit(left, ",").map(c => tx(c.trim())) : null;
      const cBody = right ? topSplit(right, ",").map(p => parseSimple(p.trim())) : (idx < lines.length && lines[idx].indent > arm.indent ? parseBlock(lines[idx].indent) : []);
      cases.push({ pats, body: cBody });
    }
    return { t: "switch", sw: sw ? tx(sw) : null, cases };
  }
  function parseExprCtrl(baseInd, hdr) { return /^if\b/.test(hdr) ? parseIf(baseInd, hdr) : parseSwitch(baseInd, hdr); }
  return { body: parseBlock(0), fns, methods };
}

function parseJsProg(code) {
  const toks = tokCode(code, false); let pos = 0;
  const peek = (o = 0) => toks[pos + o], next = () => toks[pos++], eat = (t, v) => { if (toks[pos]?.t === t && toks[pos]?.v === v) { pos++; return true; } return false; };
  const readExprUntil = (stopFn) => {
    const sub = []; let d = 0;
    while (pos < toks.length) {
      const k = peek();
      if (d === 0 && stopFn(k)) break;
      // fin de línea sin ";": la expresión termina si la línea de arriba está completa
      if (d === 0 && sub.length && toks.nlAt.has(pos)) {
        const a = sub[sub.length - 1], endOk = a.t !== "op" || [")", "]", "}"].includes(a.v);
        const startOk = k.t !== "op" || k.v === "{";
        if (endOk && startOk && !(k.t === "id" && (k.v === "of" || k.v === "in"))) break;
      }
      if (k.t === "op" && (k.v === "(" || k.v === "[" || k.v === "{")) d++;
      else if (k.t === "op" && (k.v === ")" || k.v === "]" || k.v === "}")) { if (d === 0) break; d--; }
      sub.push(next());
    }
    return parseExprToks(sub, false);
  };
  function pStmt() {
    while (eat("op", ";")) {}
    const k = peek(); if (!k) return null;
    if (eat("op", "{")) { const body = []; while (peek() && !eat("op", "}")) { const s = pStmt(); if (s) body.push(s); } return { t: "block", body }; }
    if (k.t === "id" && (k.v === "const" || k.v === "let" || k.v === "var")) {
      next();
      if (eat("op", "[")) {
        const vars = []; while (peek() && !eat("op", "]")) { if (peek().t === "id") vars.push(next().v); eat("op", ","); }
        eat("op", "="); const rhs = readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";");
        return { t: "tassign", vars, rhs };
      }
      const list = [];
      do {
        const name = next()?.v; let rhs = { t: "lit", v: undefined };
        if (eat("op", "=")) rhs = readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ","));
        list.push({ t: "assign", name, op: "=", rhs, decl: true });
      } while (eat("op", ","));
      eat("op", ";");
      return list.length === 1 ? list[0] : { t: "block", body: list };
    }
    if (k.t === "id" && k.v === "if") {
      next(); eat("op", "("); const cond = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
      const then = [pStmt()]; const els = (peek()?.t === "id" && peek().v === "else") ? (next(), [pStmt()]) : [];
      return { t: "if", branches: [{ cond, body: then }], els };
    }
    if (k.t === "id" && k.v === "for") {
      next(); eat("op", "(");
      const isDecl = peek()?.t === "id" && (peek().v === "let" || peek().v === "const" || peek().v === "var");
      if (isDecl && peek(1)?.t === "id" && peek(2)?.t === "id" && peek(2).v === "of") {
        next(); const vn = next().v; next();
        const iter = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
        return { t: "forin", vars: [null, vn], iter, body: [pStmt()] };
      }
      const init = pStmt();
      const cond = peek()?.v === ";" ? { t: "lit", v: true } : readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";");
      const step = peek()?.v === ")" ? null : pForStep(); eat("op", ")");
      return { t: "forjs", init, cond, step, body: [pStmt()] };
    }
    if (k.t === "id" && k.v === "while") {
      next(); eat("op", "("); const cond = readExprUntil(t => t.t === "op" && t.v === ")"); eat("op", ")");
      return { t: "while", cond, body: [pStmt()] };
    }
    if (k.t === "id" && (k.v === "break" || k.v === "continue")) { next(); eat("op", ";"); return { t: k.v }; }
    if (k.t === "id" && k.v === "return") { next(); const e = peek()?.v === ";" ? { t: "lit", v: undefined } : readExprUntil(t => t.t === "op" && t.v === ";"); eat("op", ";"); return { t: "ret", e }; }
    if (k.t === "id" && k.v === "function") {
      next(); const name = next()?.v; eat("op", "(");
      const params = []; while (peek() && !eat("op", ")")) { if (peek().t === "id") params.push({ name: next().v, def: null }); eat("op", ","); }
      const bodySt = pStmt();
      return { t: "fn", name, params, body: bodySt?.body || [bodySt] };
    }
    const step = pForStep(); eat("op", ";"); return step;
  }
  function pForStep() {
    if (peek()?.t === "id" && peek(1)?.t === "op" && (peek(1).v === "++" || peek(1).v === "--")) {
      const n = next().v, op = next().v === "++" ? "+=" : "-=";
      return { t: "assign", name: n, op, rhs: { t: "lit", v: 1 } };
    }
    if (peek()?.t === "id" && peek(1)?.t === "op" && ["=","+=","-=","*=","/=","%="].includes(peek(1).v)) {
      const n = next().v, op = next().v;
      return { t: "assign", name: n, op, rhs: readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ")")) };
    }
    return { t: "expr", e: readExprUntil(t => t.t === "op" && (t.v === ";" || t.v === ")")) };
  }
  const body = [];
  while (pos < toks.length) { const s = pStmt(); if (s) body.push(s); }
  return { body };
}

const _astCache = new Map();
function getCachedAst(kind, code) {
  const k = kind + "|" + code;
  let v = _astCache.get(k);
  if (v) return v;
  v = kind === "js" ? parseJsProg(code) : parsePineProg(code);
  if (_astCache.size >= 80) _astCache.clear();
  _astCache.set(k, v);
  return v;
}

function runScriptWorker(code, vals, arr, ctx = {}) {
  const _len = arr.length;
  if (!_len) return { plots: [], shapes: [], alertconds: [] };
  const o = arr.map(b => b.open), h = arr.map(b => b.high), l = arr.map(b => b.low), c = arr.map(b => b.close), vol = arr.map(b => b.volume), tm = arr.map(b => b.time);
  const hl2 = arr.map(b => (b.high + b.low) / 2), hlc3 = arr.map(b => (b.high + b.low + b.close) / 3);
  const ohlc4 = arr.map(b => (b.open + b.high + b.low + b.close) / 4), hlcc4 = arr.map(b => (b.high + b.low + b.close * 2) / 4);
  const tr = arr.map((b, i) => i ? Math.max(b.high - b.low, Math.abs(b.high - c[i - 1]), Math.abs(b.low - c[i - 1])) : b.high - b.low);

  if (!isPineCode(code)) {
    const plots = [], shapes = [], alertconds = [], ast = getCachedAst("js", code);
    const sBin = f => (a, b) => { const A = Array.isArray(a) ? a : null, B = Array.isArray(b) ? b : null, L = (A || B).length, out = new Array(L); for (let i = 0; i < L; i++) { const x = A ? A[i] : a, y = B ? B[i] : b; out[i] = N_(x) || N_(y) ? null : f(x, y); } return out; };
    const sMa = (a, n) => mSma(a, n), sEm = (a, n) => mEma(a, n), sRm = (a, n) => mRma(a, n), sSt = (a, n) => mStdev(a, n);
    const sWm = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let s = 0, w = 0; for (let j = 0; j < n; j++) { const v = a[i - n + 1 + j]; if (N_(v)) return null; s += v * (j + 1); w += j + 1; } return s / w; });
    const sHi = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let mx = -Infinity; for (let j = i - n + 1; j <= i; j++) { if (N_(a[j])) return null; mx = Math.max(mx, a[j]); } return mx; });
    const sLo = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let mn = Infinity; for (let j = i - n + 1; j <= i; j++) { if (N_(a[j])) return null; mn = Math.min(mn, a[j]); } return mn; });
    const sCh = (a, n = 1) => a.map((v, i) => i < n || N_(v) || N_(a[i - n]) ? null : v - a[i - n]);
    const scope = {
      open: o, high: h, low: l, close: c, volume: vol, time: tm, hl2, hlc3, ohlc4, tr, Math, Number, Array, String, Boolean,
      sma: sMa, ema: sEm, rma: sRm, wma: sWm, stdev: sSt, highest: sHi, lowest: sLo, change: sCh,
      add: sBin((x, y) => x + y), sub: sBin((x, y) => x - y), mul: sBin((x, y) => x * y), div: sBin((x, y) => y === 0 ? null : x / y), gt: sBin((x, y) => x > y), lt: sBin((x, y) => x < y),
      crossover: mXover, crossunder: (a, b) => mXover(b, a), atr: (n = 14) => sRm(tr, n), rsi: (a, n = 14) => mRsi(a, n),
      indicator: () => {}, input: (label, def) => (vals && label in vals ? vals[label] : def),
      tfLabel,
      mtfMa: (kind, src, len, targetTf, field = "close") => {
        const fn = kind === "ema" ? sEm : (kind === "rma" ? sRm : (kind === "wma" ? sWm : sMa));
        const chartTf = ctx.tf || "1D";
        if (!targetTf || targetTf === "Gráfico" || targetTf === chartTf || !TF_SEC[targetTf]) return fn(src, len);
        const mtfArr = ctx.mtfMap?.[targetTf];
        if (!mtfArr || !mtfArr.length) return new Array(_len).fill(null);
        const mSrc = mtfArr.map(b => field === "open" ? b.open : field === "high" ? b.high : field === "low" ? b.low : field === "hl2" ? (b.high + b.low) / 2 : field === "hlc3" ? (b.high + b.low + b.close) / 3 : field === "ohlc4" ? (b.open + b.high + b.low + b.close) / 4 : field === "volume" ? b.volume : b.close);
        return mapMtfSeriesWorker(arr, mtfArr, fn(mSrc, len), chartTf, targetTf);
      },
      plot: (series, opt = {}) => { plots.push({ series: Array.isArray(series) ? series : [], title: opt.title || "", offset: opt.offset || 0 }); },
      hline: () => {},
      plotshape: (cond, opt = {}) => { shapes.push({ cond: Array.isArray(cond) ? cond : [], title: opt.title || "", text: opt.text || "", offset: opt.offset || 0 }); },
      alertcondition: (cond, title, message) => { alertconds.push({ cond: Array.isArray(cond) ? cond.map(Boolean) : [], title: title || "", message: message || "" }); }
    };
    const evJ = (n, sc) => {
      if (!n) return null;
      switch (n.t) {
        case "lit": return n.v;
        case "id": return n.n in sc ? sc[n.n] : undefined;
        case "arr": return n.els.map(x => evJ(x, sc));
        case "obj": { const res = {}; n.pairs.forEach(([k, v]) => { res[k] = evJ(v, sc); }); return res; }
        case "arrow": return (...a) => { const ns = Object.create(sc); n.params.forEach((p, i) => { ns[p] = a[i]; }); return evJ(n.body, ns); };
        case "mem": { const obj = evJ(n.o, sc); return obj == null ? undefined : obj[n.p]; }
        case "idx": { const obj = evJ(n.o, sc); return obj == null ? undefined : obj[evJ(n.i, sc)]; }
        case "un": { const v = evJ(n.x, sc); return n.op === "!" ? !v : -v; }
        case "or": return evJ(n.l, sc) || evJ(n.r, sc);
        case "and": return evJ(n.l, sc) && evJ(n.r, sc);
        case "tern": return evJ(n.c, sc) ? evJ(n.a, sc) : evJ(n.b, sc);
        case "bin": {
          const a = evJ(n.l, sc), b = evJ(n.r, sc);
          if (n.op === "+") return a + b; if (n.op === "-") return a - b; if (n.op === "*") return a * b;
          if (n.op === "/") return a / b; if (n.op === "%") return a % b; if (n.op === "==") return a == b;
          if (n.op === "!=") return a != b; if (n.op === "<") return a < b; if (n.op === "<=") return a <= b;
          if (n.op === ">") return a > b; return a >= b;
        }
        case "call": {
          const args = n.args.map(a => evJ(a, sc));
          if (n.f.t === "mem") { const obj = evJ(n.f.o, sc); return typeof obj?.[n.f.p] === "function" ? obj[n.f.p](...args) : null; }
          const fn = evJ(n.f, sc); return typeof fn === "function" ? fn(...args) : null;
        }
      }
    };
    const exJ = (st, sc) => {
      if (!st) return null;
      if (st.t === "block") { for (const s of st.body) { const r = exJ(s, sc); if (r) return r; } return null; }
      if (st.t === "expr") { evJ(st.e, sc); return null; }
      if (st.t === "assign") {
        const v = evJ(st.rhs, sc);
        if (!st.decl) { let o = sc; while (o && !Object.prototype.hasOwnProperty.call(o, st.name)) o = Object.getPrototypeOf(o); if (o && o !== Object.prototype) sc = o; }
        if (st.op === "=") sc[st.name] = v; else if (st.op === "+=") sc[st.name] += v; else if (st.op === "-=") sc[st.name] -= v; else if (st.op === "*=") sc[st.name] *= v; else if (st.op === "/=") sc[st.name] /= v; else sc[st.name] %= v;
        return null;
      }
      if (st.t === "tassign") { const arrV = evJ(st.rhs, sc) || []; st.vars.forEach((v, i) => { sc[v] = arrV[i]; }); return null; }
      if (st.t === "if") {
        for (const b of st.branches) if (evJ(b.cond, sc)) { const ns = Object.create(sc); for (const s of b.body) { const r = exJ(s, ns); if (r) return r; } return null; }
        const ns = Object.create(sc); for (const s of st.els) { const r = exJ(s, ns); if (r) return r; } return null;
      }
      if (st.t === "forjs") {
        const ns = Object.create(sc); if (st.init) exJ(st.init, ns);
        let g = 0; while (evJ(st.cond, ns) && g++ < 10000) { for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "brk") return null; if (r?.t === "ret") return r; if (r?.t === "cnt") break; } if (st.step) exJ(st.step, ns); }
        return null;
      }
      if (st.t === "forin") { for (const x of (evJ(st.iter, sc) || [])) { const ns = Object.create(sc); ns[st.vars[1]] = x; for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "brk") return null; if (r?.t === "ret") return r; } } return null; }
      if (st.t === "while") { let g = 0; while (evJ(st.cond, sc) && g++ < 10000) { for (const s of st.body) { const r = exJ(s, sc); if (r?.t === "brk") return null; if (r?.t === "ret") return r; } } return null; }
      if (st.t === "break") return { t: "brk" }; if (st.t === "continue") return { t: "cnt" };
      if (st.t === "ret") return { t: "ret", v: evJ(st.e, sc) };
      if (st.t === "fn") { sc[st.name] = (...a) => { const ns = Object.create(sc); st.params.forEach((p, i) => { ns[p.name] = a[i]; }); for (const s of st.body) { const r = exJ(s, ns); if (r?.t === "ret") return r.v; } }; return null; }
    };
    for (const s of ast.body) exJ(s, scope);
    return { plots, shapes, alertconds };
  }

  // ---- Runtime Pine Script AST ----
  const prog = getCachedAst("pine", code);
  let _i = 0, meta = { name: "Script", overlay: false, timeframe: "", hasTf: false };
  const inputs = [], tfInps = new Set(), inpMap = new Map(), plotsMap = new Map(), shapesMap = new Map(), acMap = new Map(), secCache = new Map();
  const rootCtx = { V: {}, S: new Map(), varInit: {}, key: "0" }, fnCtxs = new Map();
  let curCtx = rootCtx, ctxPath = "0";
  const sym = ctx.sym || "", tf = ctx.tf || "1D", stepSec = TF_SEC[tf] || tfToSecWorker(tf, 86400);
  const __tfP = s => { s = String(s || "1D"); let m; if ((m = s.match(/^(\d+)m$/))) return m[1]; if ((m = s.match(/^(\d+)h$/))) return String(+m[1] * 60); if ((m = s.match(/^(\d*)D$/))) return m[1] && m[1] !== "1" ? m[1] + "D" : "D"; if ((m = s.match(/^(\d*)sem$/))) return m[1] && m[1] !== "1" ? m[1] + "W" : "W"; if ((m = s.match(/^(\d*)mes$/))) return m[1] && m[1] !== "1" ? m[1] + "M" : "M"; if ((m = s.match(/^(\d*)año$/))) return String((+(m[1] || 1)) * 12) + "M"; return s; };
  const tfP = __tfP(tf);
  const getSt = (node, init) => { let v = curCtx.S.get(node); if (!v) { v = init(); curCtx.S.set(node, v); } return v; };
  const __na = v => v == null || (typeof v === "number" && !Number.isFinite(v));
  const __tr = v => v !== false && v != null && v !== 0 && !Number.isNaN(v);
  const __add = (a, b) => typeof a === "string" || typeof b === "string" ? String(a ?? "") + String(b ?? "") : (__na(a) || __na(b) ? null : a + b);
  const __sub = (a, b) => __na(a) || __na(b) ? null : a - b, __mul = (a, b) => __na(a) || __na(b) ? null : a * b, __div = (a, b) => __na(a) || __na(b) || b === 0 ? null : a / b, __mod = (a, b) => __na(a) || __na(b) || b === 0 ? null : a % b;
  const defFn = (fn, params, aliases, wantsNode = false, wantsKw = false) => { fn.__params = params; fn.__aliases = aliases; fn.__node = wantsNode; fn.__kw = wantsKw; return fn; };
  const bufPush = (node, src) => { const st = getSt(node, () => ({ buf: new Array(_len).fill(null) })); st.buf[_i] = __na(src) ? null : src; return st.buf; };
  const smaAt = (b, n, i) => { n = Math.max(1, Math.trunc(n || 1)); if (i < n - 1) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) { if (b[j] == null) return null; s += b[j]; } return s / n; };
  const emaUp = (st, src, len, al) => { const n = Math.max(1, Math.trunc(len || 1)); if (__na(src)) return null; if (st.v == null) { st.sum += src; st.cnt++; if (st.cnt < n) return null; st.v = st.sum / n; return st.v; } st.v = src * al + st.v * (1 - al); return st.v; };

  const ta_sma = defFn((nd, s, n) => {
    const p = Math.max(1, Math.trunc(n || 1));
    const st = getSt(nd, () => ({ buf: new Array(_len).fill(null), sum: 0, bad: 0, n: p }));
    const v = __na(s) ? null : s;
    st.buf[_i] = v;
    if (st.n !== p) return smaAt(st.buf, p, _i);
    if (v == null) st.bad++; else st.sum += v;
    if (_i >= p) { const old = st.buf[_i - p]; if (old == null) st.bad--; else st.sum -= old; }
    return (_i >= p - 1 && st.bad === 0) ? st.sum / p : null;
  }, ["source","length"], { src:"source", len:"length" }, true);
  const ta_ema = defFn((nd, s, n) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), s, n, 2 / (Math.max(1, Math.trunc(n || 1)) + 1)), ["source","length"], { src:"source", len:"length" }, true);
  const ta_rma = defFn((nd, s, n) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), s, n, 1 / Math.max(1, Math.trunc(n || 1))), ["source","length"], { src:"source", len:"length" }, true);
  const ta_wma = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let sum = 0, w = 0; for (let j = 0; j < n; j++) { const v = b[_i - n + 1 + j]; if (v == null) return null; sum += v * (j + 1); w += j + 1; } return sum / w; }, ["source","length"], null, true);
  const ta_vwma = defFn((nd, s, len) => { const st = getSt(nd, () => ({ sv: new Array(_len).fill(null), v: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len || 1)); st.sv[_i] = __na(s) ? null : s * vol[_i]; st.v[_i] = vol[_i]; if (_i < n - 1) return null; let a = 0, b = 0; for (let j = _i - n + 1; j <= _i; j++) { if (st.sv[j] == null) return null; a += st.sv[j]; b += st.v[j]; } return b ? a / b : null; }, ["source","length"], null, true);
  const ta_stdev = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)), m = smaAt(b, n, _i); if (m == null) return null; let sq = 0; for (let j = _i - n + 1; j <= _i; j++) { const df = b[j] - m; sq += df * df; } return Math.sqrt(sq / n); }, ["source","length"], null, true);
  const ta_hi = defFn((nd, s, len) => { if (len === undefined) { len = s; s = h[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mx = -Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (b[j] == null) return null; if (b[j] > mx) mx = b[j]; } return mx; }, ["source","length"], null, true);
  const ta_lo = defFn((nd, s, len) => { if (len === undefined) { len = s; s = l[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mn = Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (b[j] == null) return null; if (b[j] < mn) mn = b[j]; } return mn; }, ["source","length"], null, true);
  const ta_chg = defFn((nd, s, len = 1) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); return _i < n || b[_i] == null || b[_i - n] == null ? null : b[_i] - b[_i - n]; }, ["source","length"], null, true);
  const ta_roc = defFn((nd, s, len = 1) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); return _i < n || b[_i] == null || !b[_i - n] ? null : 100 * (b[_i] - b[_i - n]) / b[_i - n]; }, ["source","length"], null, true);
  const ta_rsi = defFn((nd, s, len = 14) => { const st = getSt(nd, () => ({ prev: null, u: { v: null, sum: 0, cnt: 0 }, d: { v: null, sum: 0, cnt: 0 } })), n = Math.max(1, Math.trunc(len)); if (__na(s)) return null; if (st.prev == null) { st.prev = s; return null; } const u = Math.max(s - st.prev, 0), d = Math.max(st.prev - s, 0); st.prev = s; const ur = emaUp(st.u, u, n, 1 / n), dr = emaUp(st.d, d, n, 1 / n); return ur == null || dr == null ? null : dr === 0 ? 100 : ur === 0 ? 0 : 100 - 100 / (1 + ur / dr); }, ["source","length"], null, true);
  const ta_atr = defFn((nd, len = 14) => emaUp(getSt(nd, () => ({ v: null, sum: 0, cnt: 0 })), tr[_i], len, 1 / Math.max(1, Math.trunc(len))), ["length"], null, true);
  const ta_macd = defFn((nd, s, f = 12, sl = 26, sg = 9) => { const st = getSt(nd, () => ({ f: { v: null, sum: 0, cnt: 0 }, s: { v: null, sum: 0, cnt: 0 }, g: { v: null, sum: 0, cnt: 0 } })); const ef = emaUp(st.f, s, f, 2 / (f + 1)), es = emaUp(st.s, s, sl, 2 / (sl + 1)); if (ef == null || es == null) return [null, null, null]; const m = ef - es, sig = emaUp(st.g, m, sg, 2 / (sg + 1)); return [m, sig, sig == null ? null : m - sig]; }, ["source","fastlen","slowlen","siglen"], null, true);
  const ta_bb = defFn((nd, s, len = 20, mult = 2) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)), m = smaAt(b, n, _i); if (m == null) return [null, null, null]; let sq = 0; for (let j = _i - n + 1; j <= _i; j++) sq += (b[j] - m) ** 2; const dv = mult * Math.sqrt(sq / n); return [m, m + dv, m - dv]; }, ["series","length","mult"], { source:"series", src:"series" }, true);
  const ta_st = defFn((nd, f = 3, ap = 10) => { const st = getSt(nd, () => ({ atr: { v: null, sum: 0, cnt: 0 }, pu: null, pl: null, pa: null, pst: null })), a = emaUp(st.atr, tr[_i], ap, 1 / Math.max(1, Math.trunc(ap))); if (a == null) return [null, 1]; const s = hl2[_i]; let ub = s + f * a, lb = s - f * a; if (st.pl != null) { lb = (lb > st.pl || c[_i - 1] < st.pl) ? lb : st.pl; ub = (ub < st.pu || c[_i - 1] > st.pu) ? ub : st.pu; } const dir = st.pa == null ? 1 : st.pst === st.pu ? (c[_i] > ub ? -1 : 1) : (c[_i] < lb ? 1 : -1), res = dir === -1 ? lb : ub; st.pu = ub; st.pl = lb; st.pa = a; st.pst = res; return [res, dir]; }, ["factor","atrPeriod"], null, true);
  const ta_dmi = defFn((nd, dl = 14, as = 14) => { const st = getSt(nd, () => ({ tr: { v: null, sum: 0, cnt: 0 }, p: { v: null, sum: 0, cnt: 0 }, m: { v: null, sum: 0, cnt: 0 }, ax: { v: null, sum: 0, cnt: 0 } })); if (_i === 0) return [null, null, null]; const up = h[_i] - h[_i - 1], dn = l[_i - 1] - l[_i], pdm = (up > dn && up > 0) ? up : 0, mdm = (dn > up && dn > 0) ? dn : 0; const trr = emaUp(st.tr, tr[_i], dl, 1 / dl), pr = emaUp(st.p, pdm, dl, 1 / dl), mr = emaUp(st.m, mdm, dl, 1 / dl); if (!trr) return [null, null, null]; const pdi = 100 * pr / trr, mdi = 100 * mr / trr, dx = (pdi + mdi) ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0; return [pdi, mdi, emaUp(st.ax, dx, as, 1 / as)]; }, ["diLength","adxSmoothing"], null, true);
  const ta_stoch = defFn((nd, s, hh, ll, len = 14) => { const st = getSt(nd, () => ({ h: new Array(_len).fill(null), l: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len)); st.h[_i] = hh; st.l[_i] = ll; if (_i < n - 1 || __na(s)) return null; let mx = -Infinity, mn = Infinity; for (let j = _i - n + 1; j <= _i; j++) { if (st.h[j] == null || st.l[j] == null) return null; mx = Math.max(mx, st.h[j]); mn = Math.min(mn, st.l[j]); } return mx === mn ? 50 : 100 * (s - mn) / (mx - mn); }, ["source","high","low","length"], null, true);
  const ta_xo = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && a > b && st.pa <= st.pb; st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_xu = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && a < b && st.pa >= st.pb; st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_x = defFn((nd, a, b) => { const st = getSt(nd, () => ({ pa: null, pb: null })); const ok = !__na(a) && !__na(b) && !__na(st.pa) && !__na(st.pb) && ((a > b && st.pa <= st.pb) || (a < b && st.pa >= st.pb)); st.pa = a; st.pb = b; return ok; }, ["source1","source2"], null, true);
  const ta_ris = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); if (_i < n) return false; for (let j = _i - n + 1; j <= _i; j++) if (b[j] == null || b[j - 1] == null || b[j] <= b[j - 1]) return false; return true; }, ["source","length"], null, true);
  const ta_fal = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)); if (_i < n) return false; for (let j = _i - n + 1; j <= _i; j++) if (b[j] == null || b[j - 1] == null || b[j] >= b[j - 1]) return false; return true; }, ["source","length"], null, true);
  const ta_vw = defFn((nd, cond, src, occ = 0) => { const st = getSt(nd, () => ({ hits: [] })); if (__tr(cond)) st.hits.push(src); const k = Math.trunc(occ), idx = st.hits.length - 1 - k; return k >= 0 && idx >= 0 ? st.hits[idx] : null; }, ["condition","source","occurrence"], null, true);
  const ta_bs = defFn((nd, cond) => { const st = getSt(nd, () => ({ c: null })); if (__tr(cond)) st.c = 0; else if (st.c != null) st.c++; return st.c; }, ["condition"], null, true);
  const ta_ph = defFn((nd, s, lf, rt) => { if (rt === undefined) { rt = lf; lf = s; s = h[_i]; } const b = bufPush(nd, s); lf = Math.trunc(lf); rt = Math.trunc(rt); if (_i < lf + rt) return null; const p = _i - rt, v = b[p]; if (v == null) return null; for (let j = p - lf; j < p; j++) if (b[j] == null || b[j] >= v) return null; for (let j = p + 1; j <= p + rt; j++) if (b[j] == null || b[j] > v) return null; return v; }, ["source","leftbars","rightbars"], null, true);
  const ta_pl = defFn((nd, s, lf, rt) => { if (rt === undefined) { rt = lf; lf = s; s = l[_i]; } const b = bufPush(nd, s); lf = Math.trunc(lf); rt = Math.trunc(rt); if (_i < lf + rt) return null; const p = _i - rt, v = b[p]; if (v == null) return null; for (let j = p - lf; j < p; j++) if (b[j] == null || b[j] <= v) return null; for (let j = p + 1; j <= p + rt; j++) if (b[j] == null || b[j] < v) return null; return v; }, ["source","leftbars","rightbars"], null, true);
  const ta_hma = defFn((nd, s, len = 9) => { const st = getSt(nd, () => ({ a: new Array(_len).fill(null), c: new Array(_len).fill(null) })), n = Math.max(1, Math.trunc(len)), n2 = Math.max(1, Math.floor(n / 2)), ns = Math.max(1, Math.round(Math.sqrt(n))); st.a[_i] = __na(s) ? null : s; const wm = (a, k) => { if (_i < k - 1) return null; let sm = 0, w = 0; for (let j = 0; j < k; j++) { if (a[_i - k + 1 + j] == null) return null; sm += a[_i - k + 1 + j] * (j + 1); w += j + 1; } return sm / w; }; const w1 = wm(st.a, n2), w2 = wm(st.a, n); st.c[_i] = (w1 != null && w2 != null) ? 2 * w1 - w2 : null; return wm(st.c, ns); }, ["source","length"], null, true);
  const ta_cci = defFn((nd, s, len = 20) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len)), m = smaAt(b, n, _i); if (m == null) return null; let md = 0; for (let j = _i - n + 1; j <= _i; j++) md += Math.abs(b[j] - m); md /= n; return md === 0 ? 0 : (b[_i] - m) / (0.015 * md); }, ["source","length"], null, true);
  const ta_vwap = defFn((nd, s = hlc3[_i], anc, sm) => { const st = getSt(nd, () => ({ pv: 0, v: 0, p2v: 0, day: null })), rst = anc !== undefined ? __tr(anc) : (Math.floor(tm[_i] / 86400) !== st.day); if (rst) { st.day = Math.floor(tm[_i] / 86400); st.pv = 0; st.v = 0; st.p2v = 0; } const x = __na(s) ? hlc3[_i] : s; st.pv += x * vol[_i]; st.p2v += x * x * vol[_i]; st.v += vol[_i]; const vw = st.v ? st.pv / st.v : null; if (sm !== undefined) { const sd = st.v && vw != null ? Math.sqrt(Math.max(0, st.p2v / st.v - vw * vw)) : 0; return [vw, vw != null ? vw + sm * sd : null, vw != null ? vw - sm * sd : null]; } return vw; }, ["source","anchor","stdev_mult"], null, true);
  const ta_sum = defFn((nd, s, len) => {
    const p = Math.max(1, Math.trunc(len || 1));
    const st = getSt(nd, () => ({ buf: new Array(_len).fill(null), sum: 0, bad: 0, n: p }));
    const v = __na(s) ? null : s;
    st.buf[_i] = v;
    if (st.n !== p) { if (_i < p - 1) return null; let sm = 0; for (let j = _i - p + 1; j <= _i; j++) { if (st.buf[j] == null) return null; sm += st.buf[j]; } return sm; }
    if (v == null) st.bad++; else st.sum += v;
    if (_i >= p) { const old = st.buf[_i - p]; if (old == null) st.bad--; else st.sum -= old; }
    return (_i >= p - 1 && st.bad === 0) ? st.sum : null;
  }, ["source","length"], null, true);
  const ta_dev = defFn((nd, s, len) => { const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)), m = smaAt(b, n, _i); if (m == null) return null; let sm = 0; for (let j = _i - n + 1; j <= _i; j++) sm += Math.abs(b[j] - m); return sm / n; }, ["source","length"], null, true);
  const ta_bbw = defFn((nd, s, len = 20, mult = 2) => { const [m, u, lw] = ta_bb(nd, s, len, mult); return m ? (u - lw) / m : null; }, ["series","length","mult"], null, true);
  const ta_hb = defFn((nd, s, len) => { if (len === undefined) { len = s; s = h[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mx = -Infinity, bi = 0; for (let j = 0; j < n; j++) { const v = b[_i - j]; if (v == null) return null; if (v > mx) { mx = v; bi = -j; } } return bi; }, ["source","length"], null, true);
  const ta_lb = defFn((nd, s, len) => { if (len === undefined) { len = s; s = l[_i]; } const b = bufPush(nd, s), n = Math.max(1, Math.trunc(len || 1)); if (_i < n - 1) return null; let mn = Infinity, bi = 0; for (let j = 0; j < n; j++) { const v = b[_i - j]; if (v == null) return null; if (v < mn) { mn = v; bi = -j; } } return bi; }, ["source","length"], null, true);
  const ta = { sma: ta_sma, ema: ta_ema, rma: ta_rma, wma: ta_wma, vwma: ta_vwma, hma: ta_hma, stdev: ta_stdev, variance: defFn((nd, s, l1) => { const v = ta_stdev(nd, s, l1); return v == null ? null : v * v; }, ["source","length"], null, true), dev: ta_dev, highest: ta_hi, lowest: ta_lo, highestbars: ta_hb, lowestbars: ta_lb, change: ta_chg, mom: ta_chg, roc: ta_roc, rsi: ta_rsi, atr: ta_atr, macd: ta_macd, bb: ta_bb, bbw: ta_bbw, supertrend: ta_st, dmi: ta_dmi, stoch: ta_stoch, crossover: ta_xo, crossunder: ta_xu, cross: ta_x, rising: ta_ris, falling: ta_fal, valuewhen: ta_vw, barssince: ta_bs, barsince: ta_bs, pivothigh: ta_ph, pivotlow: ta_pl, cci: ta_cci, vwap: ta_vwap, cum: defFn((nd, s) => { const st = getSt(nd, () => ({ s: 0 })); if (!__na(s)) st.s += s; return st.s; }, ["source"], null, true), max: ta_hi, min: ta_lo };
  Object.defineProperty(ta, "tr", { get: () => tr[_i] });
  const mw = fn => (...a) => a.some(__na) ? null : fn(...a);
  const math = { pi: Math.PI, e: Math.E, abs: mw(Math.abs), acos: mw(Math.acos), asin: mw(Math.asin), atan: mw(Math.atan), ceil: mw(Math.ceil), cos: mw(Math.cos), exp: mw(Math.exp), floor: mw(Math.floor), log: mw(Math.log), log10: mw(Math.log10), pow: mw(Math.pow), sin: mw(Math.sin), tan: mw(Math.tan), sign: mw(Math.sign), sqrt: x => __na(x) ? null : (x < 0 ? null : Math.sqrt(x)), round: (x, p) => __na(x) ? null : (p ? Number(x.toFixed(p)) : Math.round(x)), max: (...a) => { const v = a.filter(x => !__na(x)); return v.length === a.length && v.length ? Math.max(...v) : null; }, min: (...a) => { const v = a.filter(x => !__na(x)); return v.length === a.length && v.length ? Math.min(...v) : null; }, avg: (...a) => a.some(__na) ? null : a.reduce((s, x) => s + x, 0) / a.length, sum: ta_sum };
  const color = { aqua:"#00bcd4",black:"#000000",blue:"#2962ff",fuchsia:"#e040fb",gray:"#787b86",green:"#089981",lime:"#00e676",maroon:"#880e4f",navy:"#311b92",olive:"#808000",orange:"#ff9800",purple:"#9c27b0",red:"#f23645",silver:"#b2b5be",teal:"#00897b",white:"#ffffff",yellow:"#fdd835", new: (col) => col, rgb: () => "#4aa8ff", from_gradient: (v, lo, hi, c1, c2) => v > (lo + hi) / 2 ? c2 : c1 };
  const builtins = { open: o, high: h, low: l, close: c, volume: vol, hl2, hlc3, ohlc4, hlcc4, tr };
  const input = defFn((nd, defval, title, type, _1, _2, _3, _4, _5, kw = {}) => {
    const isSrc = defval && typeof defval === "object" && defval.__src, def = isSrc ? defval.__src : defval;
    let label = inpMap.get(nd);
    if (!label) {
      const base = title || kw.__fb || ("Parámetro " + (inputs.length + 1)); label = base;
      let k = 2; while (inputs.includes(label)) label = `${base} (${k++})`;
      inpMap.set(nd, label); inputs.push(label);
      if (type === "timeframe" || type === "resolution" || (typeof type === "function" && type === input.timeframe)) tfInps.add(label);
    }
    const chosen = vals && label in vals ? vals[label] : def;
    if (isSrc || type === "source") return builtins[chosen] ? builtins[chosen][_i] : c[_i];
    return chosen;
  }, ["defval","title","type","minval","maxval","step","options","tooltip"], null, true, true);
  input.int = defFn((nd, d, t, _1, _2, _3, _4, _5, kw = {}) => input(nd, d, t, "int", 0, 0, 0, null, "", kw), ["defval","title","minval","maxval","step","options","tooltip"], null, true, true);
  input.float = input.int;
  input.bool = defFn((nd, d, t, _1, kw = {}) => input(nd, !!d, t, "bool", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.string = defFn((nd, d, t, _1, _2, kw = {}) => input(nd, d, t, "string", 0, 0, 0, null, "", kw), ["defval","title","options","tooltip"], null, true, true);
  input.color = defFn((nd, d, t, _1, kw = {}) => input(nd, d || "#4aa8ff", t, "color", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.source = defFn((nd, d, t, _1, kw = {}) => input(nd, d || { __src: "close" }, t, "source", 0, 0, 0, null, "", kw), ["defval","title","tooltip"], null, true, true);
  input.timeframe = defFn((nd, d, t, _1, _2, kw = {}) => input(nd, d ?? "", t, "timeframe", 0, 0, 0, null, "", kw), ["defval","title","options","tooltip"], null, true, true);
  input.enum = input.string; input.session = input.string; input.symbol = input.string; input.price = input.float; input.time = input.int;
  input.integer = "int"; input.bool_t = "bool"; input.float_t = "float"; input.string_t = "string"; input.source_t = "source"; input.resolution = "timeframe"; input.timeframe_t = "timeframe";

  const plot = defFn((nd, ser, title, _c, _w, _s, _tp, _hb, off, _j, _e, _sl, disp, _fo, kw = {}) => {
    let p = plotsMap.get(nd);
    if (!p) { p = { series: new Array(_len).fill(null), title: title || "", offset: off || 0, display: disp ?? kw.display }; plotsMap.set(nd, p); }
    p.series[_i] = __na(ser) ? null : ser;
  }, ["series","title","color","linewidth","style","trackprice","histbase","offset","join","editable","show_last","display","force_overlay"], null, true, true);
  const plotshape = defFn((nd, cond, title, style, loc, col, off, text, _tc, _e, _sz, _sl, disp, _fo, kw = {}) => {
    if ((disp ?? kw.display) === 0) return;
    let s = shapesMap.get(nd);
    if (!s) { s = { cond: new Array(_len).fill(false), title: title || "", text: text || "", offset: off || 0 }; shapesMap.set(nd, s); }
    s.cond[_i] = col === null ? false : (loc === "absolute" ? !__na(cond) : __tr(cond));
  }, ["series","title","style","location","color","offset","text","textcolor","editable","size","show_last","display","force_overlay"], null, true, true);
  const alertcondition = defFn((nd, cond, title, message) => {
    let ac = acMap.get(nd);
    if (!ac) { ac = { cond: new Array(_len).fill(false), title: title || ("Alerta " + (acMap.size + 1)), message: message || "" }; acMap.set(nd, ac); }
    ac.cond[_i] = __tr(cond);
  }, ["condition","title","message"], null, true);

  const stub = new Proxy(() => stub, { get: (_, p) => p === Symbol.toPrimitive ? () => null : stub, apply: () => stub });
  const indicator = defFn((title, shorttitle, overlay, _f, _p, _s, _m, _ml, _mlb, _epz, _mbc, _cbc, timeframeArg, _tfg, kw = {}) => {
    if (typeof shorttitle === "boolean") overlay = shorttitle;
    const tfa = timeframeArg !== undefined ? timeframeArg : kw.timeframe;
    meta = { name: title || "Script", overlay: !!overlay, timeframe: tfa != null ? String(tfa) : "", hasTf: tfa !== undefined };
  }, ["title","shorttitle","overlay","format","precision","scale","max_bars_back","max_lines_count","max_labels_count","explicit_plot_zorder","max_boxes_count","calc_bars_count","timeframe","timeframe_gaps"], null, false, true);
  const strategy = new Proxy(defFn((title, shorttitle, overlay, _f, _p, _s, _m, _ml, _mlb, _epz, _mbc, _cbc, timeframeArg, _tfg, kw = {}) => {
    if (typeof shorttitle === "boolean") overlay = shorttitle;
    const tfa = timeframeArg !== undefined ? timeframeArg : kw.timeframe;
    meta = { name: title || "Estrategia", overlay: !!overlay, timeframe: tfa != null ? String(tfa) : "", hasTf: tfa !== undefined };
  }, ["title","shorttitle","overlay","format","precision","scale","max_bars_back","max_lines_count","max_labels_count","explicit_plot_zorder","max_boxes_count","calc_bars_count","timeframe","timeframe_gaps"], null, false, true), { get: (t, p) => p in t ? t[p] : stub });
  const ticker = { heikinashi: s => ({ __ha: s || sym, toString: () => s || sym, valueOf: () => s || sym }), renko: s => s || sym, kagi: s => s || sym, linebreak: s => s || sym, pointfigure: s => s || sym, standard: s => s || sym, new: (_p, t) => t || sym, inherit: (_f, t) => t || sym, modify: s => s || sym, toString: () => sym, valueOf: () => sym };
  const timeframeObj = { period: tfP, main_period: tfP, isintraday: /^\d+$/.test(tfP), isdaily: /D$/.test(tfP), isweekly: /W$/.test(tfP), ismonthly: /M$/.test(tfP), isdwm: /[DWM]$/.test(tfP), isminutes: /^\d+$/.test(tfP), multiplier: parseInt(tfP) || 1, in_seconds: t => t ? tfToSecWorker(t, stepSec) : stepSec,
    change: defFn((nd, t) => { const st = getSt(nd, () => ({ p: null })), k = Math.floor(tm[_i] / tfToSecWorker(t, 86400)); const ch = st.p !== null && st.p !== k; st.p = k; return ch; }, ["timeframe"], null, true) };
  const requestObj = {
    security: defFn((nd, s, t, e, _gaps, lookahead) => {
      const myPath = ctxPath + ":" + (nd?.sid || ""), isHa = !!(s && s.__ha);
      if (ctx._inSec) {
        const val = (isHa && e === c[_i]) ? ohlc4[_i] : e;
        if (ctx._secPath === myPath && ctx._cap) ctx._cap[_i] = val;
        return val;
      }
      const sameSym = !s || isHa || s === sym || s === "syminfo.tickerid" || s === "syminfo.ticker";
      const targetTfKey = pineTfToKey(t), wantTf = !!(targetTfKey && targetTfKey !== tf);
      const wantCustomHtf = !targetTfKey && typeof t === "string" && t && t !== tfP && tfToSecWorker(t, stepSec) > stepSec;
      if (wantTf || wantCustomHtf || isHa) {
        const secKey = myPath + "|" + (t || "") + "|" + (isHa ? 1 : 0) + "|" + (lookahead || 0) + "|" + (sameSym ? "" : String(s));
        let ent = secCache.get(secKey);
        if (!ent) {
          try {
            const targetSym = sameSym ? sym : String(s);
            let secBars = null;
            if (wantTf) {
              secBars = sameSym ? ctx.mtfMap?.[targetTfKey] : ctx.mtfMap?.[targetSym + "|" + targetTfKey];
              if (!secBars && ctx._needMtf) ctx._needMtf.add(targetSym === sym ? targetTfKey : (targetSym + "|" + targetTfKey));
              if (!secBars && sameSym && tfToSecWorker(targetTfKey, stepSec) > stepSec) secBars = getHtfBarsWorker(arr, t, false);
              if (secBars && isHa) secBars = toHaBarsWorker(secBars);
            } else if (sameSym && (wantCustomHtf || isHa)) {
              secBars = getHtfBarsWorker(arr, (isHa && (!t || t === tfP || targetTfKey === tf)) ? tf : t, isHa);
            }
            if (secBars && secBars.length) {
              const secOut = new Array(secBars.length).fill(null);
              runScriptWorker(code, vals, secBars, { sym: targetSym, tf: targetTfKey || tf, _inSec: true, _secPath: myPath, _cap: secOut, allowAutoTf: false, _needMtf: ctx._needMtf });
              ent = { mapped: mapMtfSeriesWorker(arr, secBars, secOut, tf, targetTfKey || (t || tf)) };
            } else {
              ent = { mapped: new Array(_len).fill(null) };
            }
            secCache.set(secKey, ent);
          } catch { ent = { mapped: new Array(_len).fill(null) }; secCache.set(secKey, ent); }
        }
        return ent.mapped[_i];
      }
      return (isHa && e === c[_i]) ? ohlc4[_i] : e;
    }, ["symbol","timeframe","expression","gaps","lookahead","ignore_invalid_symbol"], null, true, true),
    security_lower_tf: defFn((_s, _t, e) => [e], ["symbol","timeframe","expression"])
  };
const __ax = (a, k) => k < 0 ? a.length + k : k;
  const __mkArr = a => Object.assign(a, { get: k => a[__ax(a, k)] ?? null, set: (k, v) => { a[__ax(a, k)] = v; }, push: v => Array.prototype.push.call(a, v), pop: () => Array.prototype.pop.call(a), shift: () => Array.prototype.shift.call(a), unshift: v => Array.prototype.unshift.call(a, v), remove: k => a.splice(__ax(a, k), 1)[0] ?? null, insert: (k, v) => a.splice(__ax(a, k), 0, v), size: () => a.length, clear: () => { a.length = 0; }, sum: () => a.reduce((s, x) => s + (__na(x) ? 0 : x), 0), avg: () => a.length ? a.reduce((s, x) => s + (__na(x) ? 0 : x), 0) / a.length : null, min: () => a.length ? Math.min(...a) : null, max: () => a.length ? Math.max(...a) : null, includes: v => Array.prototype.includes.call(a, v), indexof: v => Array.prototype.indexOf.call(a, v), slice: (x, y) => __mkArr(Array.prototype.slice.call(a, x, y)), copy: () => __mkArr(Array.prototype.slice.call(a)), sort: () => Array.prototype.sort.call(a, (x, y) => x - y), reverse: () => Array.prototype.reverse.call(a), first: () => a[0] ?? null, last: () => a[a.length - 1] ?? null });
  const arrayNS = new Proxy({
    new_float: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), new_int: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), new_bool: (n = 0, v = false) => __mkArr(new Array(n).fill(v)), new_string: (n = 0, v = "") => __mkArr(new Array(n).fill(v)), new_color: (n = 0, v = null) => __mkArr(new Array(n).fill(v)), from: (...v) => __mkArr(v),
    get: (a, k) => a ? (a[__ax(a, k)] ?? null) : null, set: (a, k, v) => { if (a) a[__ax(a, k)] = v; }, push: (a, v) => a && a.push(v), pop: a => a && a.pop(), shift: a => a && a.shift(), unshift: (a, v) => a && a.unshift(v),
    remove: (a, k) => a ? (a.splice(__ax(a, k), 1)[0] ?? null) : null, insert: (a, k, v) => a && a.splice(__ax(a, k), 0, v), size: a => a ? a.length : 0, clear: a => { if (a) a.length = 0; },
    sum: a => a ? a.reduce((s, x) => s + (__na(x) ? 0 : x), 0) : 0, avg: a => a && a.length ? arrayNS.sum(a) / a.length : null, min: a => a && a.length ? Math.min(...a) : null, max: a => a && a.length ? Math.max(...a) : null,
    includes: (a, v) => a ? a.includes(v) : false, indexof: (a, v) => a ? a.indexOf(v) : -1, slice: (a, x, y) => a ? __mkArr(a.slice(x, y)) : __mkArr([]), copy: a => a ? __mkArr(a.slice()) : __mkArr([]),
    binary_search_leftmost: (a, v) => { if (!a || !a.length) return 0; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo < a.length && a[lo] === v ? lo : lo - 1; },
    binary_search_rightmost: (a, v) => { if (!a || !a.length) return 0; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m + 1; else hi = m; } return lo > 0 && a[lo - 1] === v ? lo - 1 : lo; },
    sort: (a, o) => { if (a) Array.prototype.sort.call(a, (x, y) => o === "descending" || o === -1 ? y - x : x - y); return null; }, reverse: a => { if (a) Array.prototype.reverse.call(a); return null; }, first: a => a && a.length ? a[0] : null, last: a => a && a.length ? a[a.length - 1] : null
  }, { get: (t, p) => p in t ? t[p] : () => __mkArr([]) });
  const env = {
    get open() { return o[_i]; }, get high() { return h[_i]; }, get low() { return l[_i]; }, get close() { return c[_i]; },
    get volume() { return vol[_i]; }, get time() { return tm[_i] * 1000; }, get hl2() { return hl2[_i]; }, get hlc3() { return hlc3[_i]; }, get ohlc4() { return ohlc4[_i]; }, get hlcc4() { return hlcc4[_i]; }, get tr() { return tr[_i]; },
    get bar_index() { return _i; }, get last_bar_index() { return _len - 1; }, get timenow() { return Date.now(); },
    ta, math, color, input, plot, plotshape, plotchar: plotshape, plotarrow: () => {}, alertcondition, hline: () => {}, fill: () => {}, bgcolor: () => {}, barcolor: () => {}, indicator, study: indicator, strategy, alert: stub,
    shape: { xcross:"xcross",cross:"cross",triangleup:"triangleup",triangledown:"triangledown",flag:"flag",circle:"circle",arrowup:"arrowup",arrowdown:"arrowdown",labelup:"labelup",labeldown:"labeldown",square:"square",diamond:"diamond" },
    location: { abovebar:"abovebar",belowbar:"belowbar",top:"top",bottom:"bottom",absolute:"absolute" }, display: { none:0, all:15 }, size: { auto:"auto",tiny:"tiny",small:"small",normal:"normal",large:"large",huge:"huge" },
    extend: { none:"none",right:"right",left:"left",both:"both" }, xloc: { bar_index:"bar_index",bar_time:"bar_time" }, yloc: { price:"price",abovebar:"abovebar",belowbar:"belowbar" }, position: { top_right:"tr" },
    barstate: { get isfirst() { return _i === 0; }, get islast() { return _i === _len - 1; }, isconfirmed: true, ishistory: true, isrealtime: false },
    syminfo: { ticker: sym, tickerid: sym }, ticker, timeframe: timeframeObj,
    tickerid: sym, heikinashi: ticker.heikinashi, security: requestObj.security,
    period: tfP, interval: timeframeObj.multiplier, isintraday: timeframeObj.isintraday, isdaily: timeframeObj.isdaily, isweekly: timeframeObj.isweekly, ismonthly: timeframeObj.ismonthly, isdwm: timeframeObj.isdwm,
    request: requestObj,
    line: stub, label: stub, box: stub, table: stub, array: arrayNS, str: { tostring: (x) => __na(x) ? "NaN" : String(x), tonumber: Number },
    nz: (x, r = 0) => __na(x) ? r : x, iff: (c0, a, b) => __tr(c0) ? a : b, fixnan: defFn((nd, s) => { const st = getSt(nd, () => ({ v: null })); if (!__na(s)) st.v = s; return st.v; }, ["source"], null, true),
    __na, int: x => __na(x) ? null : Math.trunc(Number(x)), float: x => __na(x) ? null : Number(x), bool: x => __tr(x), string: x => __na(x) ? "" : String(x),
    sma: ta_sma, ema: ta_ema, rma: ta_rma, wma: ta_wma, vwma: ta_vwma, hma: ta_hma, rsi: ta_rsi, macd: ta_macd, bb: ta_bb, atr: ta_atr, stdev: ta_stdev, highest: ta_hi, lowest: ta_lo, change: ta_chg, roc: ta_roc, crossover: ta_xo, crossunder: ta_xu, cross: ta_x, rising: ta_ris, falling: ta_fal, valuewhen: ta_vw, barssince: ta_bs, pivothigh: ta_ph, pivotlow: ta_pl, supertrend: ta_st, dmi: ta_dmi, stoch: ta_stoch, cci: ta_cci, vwap: ta_vwap,
    abs: math.abs, max: math.max, min: math.min, avg: math.avg, sum: ta_sum, pow: math.pow, sqrt: math.sqrt, round: math.round, floor: math.floor, ceil: math.ceil
  };

  const setV = (name, val) => { (curCtx.V[name] || (curCtx.V[name] = new Array(_len).fill(null)))[_i] = val; };
  const getV = (name, off) => { const arr = curCtx.V[name] || rootCtx.V[name]; if (!arr || off == null) return null; const k = _i - Math.trunc(off); return k >= 0 && k < _len ? arr[k] : null; };
  const evP = (n, sc) => {
    if (!n) return null;
    switch (n.t) {
      case "lit": return n.v;
      case "id": return n.n in sc ? sc[n.n] : (n.n in env ? env[n.n] : null);
      case "arr": return n.els.map(x => evP(x, sc));
      case "mem": { const o0 = evP(n.o, sc); return o0 == null ? null : o0[n.p]; }
      case "un": { const v = evP(n.x, sc); return n.op === "!" ? !__tr(v) : (__na(v) ? null : -v); }
      case "or": return __tr(evP(n.l, sc)) || __tr(evP(n.r, sc));
      case "and": return __tr(evP(n.l, sc)) && __tr(evP(n.r, sc));
      case "tern": return __tr(evP(n.c, sc)) ? evP(n.a, sc) : evP(n.b, sc);
      case "bin": {
        const a = evP(n.l, sc), b = evP(n.r, sc);
        if (n.op === "+") return __add(a, b); if (n.op === "-") return __sub(a, b); if (n.op === "*") return __mul(a, b);
        if (n.op === "/") return __div(a, b); if (n.op === "%") return __mod(a, b);
        if (n.op === "==") return !__na(a) && !__na(b) && a === b; if (n.op === "!=") return __na(a) || __na(b) || a !== b;
        return __na(a) || __na(b) ? false : n.op === "<" ? a < b : n.op === "<=" ? a <= b : n.op === ">" ? a > b : a >= b;
      }
      case "idx": {
        const off = evP(n.i, sc);
        if (n.o.t === "id" && n.o.n in sc) return getV(n.o.n, off);
        if (n.o.t === "id" && n.o.n in builtins) { const k = _i - Math.trunc(off); return k >= 0 && k < _len ? builtins[n.o.n][k] : null; }
        if (n.o.t === "id" && n.o.n === "time") { const k = _i - Math.trunc(off); return k >= 0 && k < _len ? tm[k] * 1000 : null; }
        const val = evP(n.o, sc);
        if (Array.isArray(val)) return off >= 0 && off < val.length ? val[Math.trunc(off)] : null;
        const buf = getSt(n, () => new Array(_len).fill(null)); buf[_i] = val;
        if (off == null) return null; const k = _i - Math.trunc(off); return k >= 0 && k < _len ? buf[k] : null;
      }
      case "call": {
        const uf = n.f.t === "id" ? prog.fns.get(n.f.n) : null;
        if (uf) {
          const prevCtx = curCtx, prevPath = ctxPath, nk = ctxPath + ":" + n.sid;
          let nc = fnCtxs.get(nk); if (!nc) { nc = { V: {}, S: new Map(), varInit: {}, key: nk }; fnCtxs.set(nk, nc); }
          curCtx = nc; ctxPath = nk;
          try {
            const ns = Object.create(sc), na = n.args.length, posA = na ? new Array(na) : [];
            for (let k = 0; k < na; k++) posA[k] = evP(n.args[k], sc);
            const kwM = n.kw.length ? {} : null;
            if (kwM) for (let k = 0; k < n.kw.length; k++) kwM[n.kw[k][0]] = evP(n.kw[k][1], sc);
            const ps = uf.params;
            for (let k = 0; k < ps.length; k++) {
              const p = ps[k];
              ns[p.name] = (kwM && p.name in kwM) ? kwM[p.name] : (posA[k] !== undefined ? posA[k] : (p.def ? evP(p.def, ns) : undefined));
            }
            const r = exBlock(uf.body, ns, true); return r?.v ?? null;
          } finally { curCtx = prevCtx; ctxPath = prevPath; }
        }
        const fn = evP(n.f, sc);
        if (typeof fn !== "function") return null;
        const na = n.args.length, pos = na ? new Array(na) : [];
        for (let k = 0; k < na; k++) pos[k] = evP(n.args[k], sc);
        if (fn.__params) {
          if (!n.kw.length && !n.fb && !fn.__kw) {
            return fn.__node ? fn(n, ...pos) : fn(...pos);
          }
          const kw = {};
          if (n.kw.length) {
            for (let k = 0; k < n.kw.length; k++) {
              const pair = n.kw[k], kv = evP(pair[1], sc);
              kw[pair[0]] = kv;
              const ix = fn.__params.indexOf(fn.__aliases?.[pair[0]] || pair[0]);
              if (ix >= 0) pos[ix] = kv;
            }
          }
          if (n.fb) kw.__fb = n.fb;
          if (fn.__kw) { while (pos.length < fn.__params.length) pos.push(undefined); return fn.__node ? fn(n, ...pos, kw) : fn(...pos, kw); }
          return fn.__node ? fn(n, ...pos) : fn(...pos);
        }
        return fn(...pos);
      }
    }
  };
  const exBlock = (stmts, sc, wantVal = false) => {
    let lastV = null;
    for (const st of stmts) {
      if (st.t === "break" || st.t === "continue") return { ctrl: st.t };
      if (st.t === "expr") { lastV = evP(st.e, sc); continue; }
      if (st.t === "assign") {
        let v;
        if (st.isVar && curCtx.varInit[st.name]) v = _i > 0 && curCtx.V[st.name] ? curCtx.V[st.name][_i - 1] : null;
        else {
          if (st.isVar) curCtx.varInit[st.name] = true;
          const rv = (st.rhs.t === "if" || st.rhs.t === "switch") ? exBlock([st.rhs], sc, true).v : evP(st.rhs, sc);
          v = st.op === "=" || st.op === ":=" ? rv : st.op === "+=" ? __add(sc[st.name], rv) : st.op === "-=" ? __sub(sc[st.name], rv) : st.op === "*=" ? __mul(sc[st.name], rv) : st.op === "/=" ? __div(sc[st.name], rv) : __mod(sc[st.name], rv);
        }
        sc[st.name] = v; setV(st.name, v); lastV = v; continue;
      }
      if (st.t === "tassign") {
        const key = "__tup_" + st.vars.join("_");
        if (st.isVar && curCtx.varInit[key]) st.vars.forEach(vn => { const v = _i > 0 && curCtx.V[vn] ? curCtx.V[vn][_i - 1] : null; sc[vn] = v; setV(vn, v); });
        else {
          if (st.isVar) curCtx.varInit[key] = true;
          const rv = (st.rhs.t === "if" || st.rhs.t === "switch") ? exBlock([st.rhs], sc, true).v : (evP(st.rhs, sc) || []);
          st.vars.forEach((vn, k) => { sc[vn] = rv[k]; setV(vn, rv[k]); });
        }
        continue;
      }
      if (st.t === "if") {
        let hit = false;
        for (const br of st.branches) if (__tr(evP(br.cond, sc))) { hit = true; const r = exBlock(br.body, sc, wantVal); if (r.ctrl) return r; lastV = r.v; break; }
        if (!hit && st.els.length) { const r = exBlock(st.els, sc, wantVal); if (r.ctrl) return r; lastV = r.v; }
        continue;
      }
      if (st.t === "switch") {
        const swv = st.sw ? evP(st.sw, sc) : null;
        for (const cs of st.cases) {
          const ok = !cs.pats || cs.pats.some(p => { const pv = evP(p, sc); return st.sw ? (!__na(swv) && !__na(pv) && swv === pv) : __tr(pv); });
          if (ok) { const r = exBlock(cs.body, sc, wantVal); if (r.ctrl) return r; lastV = r.v; break; }
        }
        continue;
      }
      if (st.t === "forr") {
        const a = evP(st.from, sc), b = evP(st.to, sc), sp = st.step ? ((a <= b ? 1 : -1) * Math.abs(evP(st.step, sc))) : (a <= b ? 1 : -1);
        for (let x = a; sp >= 0 ? x <= b : x >= b; x += sp) { sc[st.v] = x; const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; }
        continue;
      }
      if (st.t === "forin") {
        for (const [ki, xv] of (evP(st.iter, sc) || []).entries()) { if (st.vars[0]) sc[st.vars[0]] = ki; sc[st.vars[1]] = xv; const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; }
        continue;
      }
      if (st.t === "while") { let g = 0; while (__tr(evP(st.cond, sc)) && g++ < 2000) { const r = exBlock(st.body, sc, false); if (r.ctrl === "break") break; } }
    }
    return { v: lastV };
  };
  const rootScope = {};
  for (_i = 0; _i < _len; _i++) {
    exBlock(prog.body, rootScope, false);
    if (_i === 0 && !ctx._inSec && !ctx._inMtf && ctx.allowAutoTf !== false) {
      const hasTfInp = tfInps.size > 0;
      if (!hasTfInp || meta.hasTf) {
        const tfLbl = inputs.includes("Temporalidad") ? (inputs.includes("Temporalidad del indicador") ? null : "Temporalidad del indicador") : "Temporalidad";
        if (tfLbl) {
          inputs.unshift(tfLbl);
          const chosenTf = (vals && tfLbl in vals) ? vals[tfLbl] : (meta.timeframe || "");
          const targetTf = pineTfToKey(chosenTf);
          const customHtf = !targetTf && chosenTf && chosenTf !== "Gráfico" && !/^chart$/i.test(String(chosenTf)) && tfToSecWorker(chosenTf, stepSec) > stepSec;
          if ((targetTf && targetTf !== tf) || customHtf) {
            const mtfArr = targetTf ? ctx.mtfMap?.[targetTf] : getHtfBarsWorker(arr, chosenTf, false);
            if (!mtfArr || !mtfArr.length) {
              if (targetTf && ctx._needMtf) ctx._needMtf.add(targetTf);
              return { plots: [], shapes: [], alertconds: [] };
            }
            const effTf = targetTf || chosenTf;
            const mRes = runScriptWorker(code, vals, mtfArr, { ...ctx, tf: effTf, _inMtf: true });
            return mapMtfResWorker(mRes, arr, mtfArr, tf, effTf);
          }
        }
      }
    }
  }
  return { plots: [...plotsMap.values()], shapes: [...shapesMap.values()], alertconds: [...acMap.values()] };
}

function refVal(ref, runMap, arr, i) {
  if (i < 0 || i >= arr.length) return null;
  if (ref.type === "val") return Number(ref.val);
  if (ref.type === "price") {
    const b = arr[i];
    if (ref.field === "open") return b.open; if (ref.field === "high") return b.high; if (ref.field === "low") return b.low;
    if (ref.field === "hl2") return (b.high + b.low) / 2; if (ref.field === "hlc3") return (b.high + b.low + b.close) / 3;
    if (ref.field === "ohlc4") return (b.open + b.high + b.low + b.close) / 4; if (ref.field === "volume") return b.volume;
    return b.close;
  }
  const r = runMap.get(ref.key); if (!r) return null;
  if (ref.type === "plot") {
    let p = r.plots[ref.plotIdx];
    if ((!p || (ref.plotTitle && p.title && p.title !== ref.plotTitle)) && ref.plotTitle) p = r.plots.find(x => x.title === ref.plotTitle) || p;
    if (!p) return null;
    const si = i - (p.offset ? Math.trunc(p.offset) : 0);
    return si >= 0 && si < p.series.length ? p.series[si] : null;
  }
  if (ref.type === "signal") {
    if (ref.sigKind === "alertcond") {
      let ac = (r.alertconds || [])[ref.sigIdx];
      if ((!ac || (ref.sigTitle && ac.title !== ref.sigTitle)) && ref.sigTitle) ac = (r.alertconds || []).find(x => x.title === ref.sigTitle) || ac;
      return ac ? !!ac.cond[i] : false;
    }
    let sh = (r.shapes || [])[ref.sigIdx];
    if ((!sh || (ref.sigTitle && (sh.text || sh.title) !== ref.sigTitle)) && ref.sigTitle) sh = (r.shapes || []).find(x => (x.text || x.title) === ref.sigTitle) || sh;
    if (!sh) return false;
    const si = i - (sh.offset ? Math.trunc(sh.offset) : 0);
    if (si < 0 || si >= sh.cond.length) return false;
    const sv = sh.cond[si];
    return sv !== false && sv != null && sv !== 0 && !(typeof sv === "number" && Number.isNaN(sv));
  }
  return null;
}
function evalCond(c, runMap, arr, idx) {
  if (c.left.type === "signal" || c.op === "true") return !!refVal(c.left, runMap, arr, idx);
  const a1 = refVal(c.left, runMap, arr, idx), b1 = refVal(c.right, runMap, arr, idx);
  if (N_(a1) || N_(b1)) return false;
  if (c.op === "gt") return a1 > b1; if (c.op === "ge") return a1 >= b1; if (c.op === "lt") return a1 < b1; if (c.op === "le") return a1 <= b1;
  if (idx < 1) return false;
  const a0 = refVal(c.left, runMap, arr, idx - 1), b0 = refVal(c.right, runMap, arr, idx - 1);
  if (N_(a0) || N_(b0)) return false;
  if (c.op === "xup") return a1 > b1 && a0 <= b0; if (c.op === "xdn") return a1 < b1 && a0 >= b0;
  return (a1 > b1 && a0 <= b0) || (a1 < b1 && a0 >= b0);
}
function evalAlertMatchW(a, runMap, arr, idx) {
  const conds = a && Array.isArray(a.conds) ? a.conds : [];
  if (!conds.length) return false;
  const cur = conds.map(c => evalCond(c, runMap, arr, idx));
  if (a.logic === "OR") return cur.some(Boolean);
  const win = Math.max(1, Math.min(30, Math.trunc(+a.withinBars) || 1));
  if (win <= 1 || conds.length < 2) return cur.every(Boolean);
  if (cur.every(Boolean)) return true;
  if (!cur.some(Boolean)) return false;
  const winAt = at => {
    if (at < 0) return false;
    const from = Math.max(0, at - win + 1);
    return conds.every(c => {
      for (let k = at; k >= from; k--) if (evalCond(c, runMap, arr, k)) return true;
      return false;
    });
  };
  if (!winAt(idx)) return false;
  if (idx > 0 && winAt(idx - 1)) return false;
  return true;
}

function runFastSpikeWorker(vals, arr) {
  const L = arr.length, len = Math.max(1, Math.trunc((vals && "Longitud ATR para Spike" in vals ? +vals["Longitud ATR para Spike"] : 14) || 14));
  const mult = vals && "Sensibilidad (Mult. ATR)" in vals ? +vals["Sensibilidad (Mult. ATR)"] : 2.5;
  const bf = vals && "Filtro Cuerpo Mínimo (ATR mult.)" in vals ? +vals["Filtro Cuerpo Mínimo (ATR mult.)"] : 0.3;
  const up = new Array(L).fill(false), dn = new Array(L).fill(false), any = new Array(L).fill(false);
  let rma = null, cnt = 0;
  for (let i = 0; i < L; i++) {
    const b = arr[i], pc = i ? arr[i - 1].close : b.close;
    const tr = i ? Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)) : (b.high - b.low);
    cnt++; rma = rma == null ? tr : (rma * (len - 1) + tr) / len;
    if (cnt >= len) {
      const rng = b.high - b.low, body = Math.abs(b.close - b.open);
      if (rng > rma * mult && body > rma * bf) {
        if (b.close > b.open) { up[i] = true; any[i] = true; }
        else if (b.close < b.open) { dn[i] = true; any[i] = true; }
      }
    }
  }
  return {
    plots: [],
    shapes: [
      { cond: up, title: "Spike ARRIBA", text: "", offset: 0 },
      { cond: dn, title: "Spike ABAJO", text: "", offset: 0 }
    ],
    alertconds: [
      { cond: up, title: "Spike ARRIBA", message: "El precio hizo un spike ARRIBA" },
      { cond: dn, title: "Spike ABAJO", message: "El precio hizo un spike ABAJO" },
      { cond: any, title: "CUALQUIER Spike (Arriba/Abajo)", message: "El precio hizo un spike Arriba o Abajo" }
    ]
  };
}
// Canales de Soporte y Resistencia en JS nativo: mismo cálculo que el indicador de la app (id "sr")
function runSrWorker(vals, arr, SR_RECENT = 60) {
  const num = (k, d) => (vals && k in vals && Number.isFinite(+vals[k]) ? +vals[k] : d);
  const prd = Math.trunc(num("Periodo del Pivote", 10)), chW = num("Ancho máximo del canal %", 5);
  const minStr = num("Fuerza mínima", 1), maxSr = Math.trunc(num("Número máximo de S/R", 6)) - 1, back = Math.trunc(num("Periodo de revisión", 290));
  const hl = !vals || !("Fuente" in vals) || vals["Fuente"] === "Máximo/Mínimo";
  const L = arr.length, hi = arr.map(b => b.high), lo = arr.map(b => b.low), cl = arr.map(b => b.close);
  const s1 = arr.map(b => hl ? b.high : Math.max(b.close, b.open)), s2 = arr.map(b => hl ? b.low : Math.min(b.close, b.open));
  const pivot = (src, i, dir) => {
    const p = i - prd; if (p < prd) return null;
    const v = src[p];
    for (let j = p - prd; j < p; j++) if ((src[j] - v) * dir >= 0) return null;
    for (let j = p + 1; j <= i; j++) if ((src[j] - v) * dir > 0) return null;
    return v;
  };
  let evAt = 0;
  const pv = [], pl = [], sr = new Array(20).fill(0);
  const zona = new Array(L).fill(0), resB = new Array(L).fill(false), supB = new Array(L).fill(false);
  // las alertas solo miran las últimas velas: basta calcular los canales vigentes en ellas
  const from = Math.max(0, L - SR_RECENT);
  let dirty = false;
  for (let i = 0; i < L; i++) {
    const ph = pivot(s1, i, 1), pw = pivot(s2, i, -1);
    if (ph || pw) {
      pv.unshift(ph || pw); pl.unshift(i);
      while (i - pl[pl.length - 1] > back) { pv.pop(); pl.pop(); }
      dirty = true; evAt = i;
    }
    if (i >= from && dirty) {
      dirty = false;
      const i2 = evAt;
      let width = null;
      if (i2 >= 299) {
        let mx = -Infinity, mn = Infinity;
        for (let j = i2 - 299; j <= i2; j++) { if (hi[j] > mx) mx = hi[j]; if (lo[j] < mn) mn = lo[j]; }
        width = (mx - mn) * chW / 100;
      }
      const n = pv.length, sup = new Array(n);
      for (let x = 0; x < n; x++) {
        let a = pv[x], b = a, str = 0;
        if (width != null) {
          for (let j = 0; j < n; j++) {
            const c = pv[j];
            if ((c <= b ? b - c : c - a) <= width) {
              if (c <= b) { if (c < a) a = c; } else if (c > b) b = c;
              str += 20;
            }
          }
        }
        sup[x] = [str, b, a];
      }
      const yFrom = Math.max(0, i2 - back);
      for (let x = 0; x < n; x++) {
        const z = sup[x], zh = z[1], zl = z[2];
        let touches = 0;
        for (let y = yFrom; y <= i2; y++) {
          const hy = hi[y], ly = lo[y];
          if ((hy <= zh && hy >= zl) || (ly <= zh && ly >= zl)) touches++;
        }
        z[0] += touches;
      }
      sr.fill(0);
      const stren = new Array(10).fill(0);
      let k = 0;
      for (let x = 0; x < n && k < 10; x++) {
        let best = -1, at = -1;
        for (let y = 0; y < n; y++) if (sup[y][0] > best && sup[y][0] >= minStr * 20) { best = sup[y][0]; at = y; }
        if (at < 0) continue;
        const [st, hh, ll] = sup[at];
        sr[k * 2] = hh; sr[k * 2 + 1] = ll; stren[k] = st;
        for (const z of sup) if ((z[1] <= hh && z[1] >= ll) || (z[2] <= hh && z[2] >= ll)) z[0] = -1;
        k++;
      }
      for (let x = 0; x <= 8; x++) for (let y = x + 1; y <= 9; y++) if (stren[y] > stren[x]) {
        stren[y] = stren[x];
        [sr[x * 2], sr[y * 2]] = [sr[y * 2], sr[x * 2]];
        [sr[x * 2 + 1], sr[y * 2 + 1]] = [sr[y * 2 + 1], sr[x * 2 + 1]];
      }
    }
    if (i < from) continue;
    const last = Math.min(9, maxSr), c = cl[i];
    let inside = false;
    for (let x = 0; x <= last; x++) if (c <= sr[x * 2] && c >= sr[x * 2 + 1]) inside = true;
    zona[i] = inside ? 1 : 0;
    if (!inside && i > 0) for (let x = 0; x <= last; x++) {
      if (cl[i - 1] <= sr[x * 2] && c > sr[x * 2]) resB[i] = true;
      if (cl[i - 1] >= sr[x * 2 + 1] && c < sr[x * 2 + 1]) supB[i] = true;
    }
  }
  const none = () => new Array(L).fill(false);
  zona.fill(null, 0, from);
  return {
    plots: [{ series: zona, title: "En Zona Gris", offset: 0 }],
    shapes: [{ cond: none(), title: "", text: "H", offset: -prd }, { cond: none(), title: "", text: "L", offset: -prd }],
    alertconds: [
      { cond: resB, title: "Resistencia rota", message: "Resistencia rota" },
      { cond: supB, title: "Soporte roto", message: "Soporte roto" }
    ]
  };
}
// deja solo las últimas n velas de un resultado calculado con más historial
const tailRes = (r, n) => ({
  plots: r.plots.map(p => ({ ...p, series: p.series.slice(-n) })),
  shapes: r.shapes.map(x => ({ ...x, cond: x.cond.slice(-n) })),
  alertconds: r.alertconds.map(x => ({ ...x, cond: x.cond.slice(-n) }))
});
// 400 velas bastan hasta un "Periodo de revisión" de 290; por encima hacen falta más
const srBars = (vals) => (+vals?.["Periodo de revisión"] > 290 ? 700 : 400);
// velas con resultado: cubre la ventana máxima de una alerta (30) y sobra

// RSI y estocástico sin pasar por el intérprete: mismas fórmulas que BUILTIN_CODES, mucha menos CPU
function runFastOscWorker(sid, vals, arr) {
  const val = (k, d) => (vals && k in vals ? +vals[k] : d);
  const plot = (series, title) => ({ series, title, offset: 0 });
  const close = arr.map(b => b.close);
  if (sid === "rsi") return { plots: [plot(mRsi(close, val("Periodos", 14)), "RSI")], shapes: [], alertconds: [] };
  const n = Math.max(1, Math.trunc(val("Periodos %K", 14) || 14));
  const L = arr.length, hi = new Array(L), lo = new Array(L);
  for (let i = 0; i < L; i++) { hi[i] = arr[i].high; lo[i] = arr[i].low; }
  const hh = mHiFast(hi, n), ll = mLoFast(lo, n), k = new Array(L);
  for (let i = 0; i < L; i++) k[i] = hh[i] == null ? null : 100 * (close[i] - ll[i]) / ((hh[i] - ll[i]) || 1);
  return { plots: [plot(k, "%K"), plot(mSma(k, val("Suavizado %D", 3)), "%D")], shapes: [], alertconds: [] };
}

// Reversiones v3 nativo en O(N): evita interpretar ~175 líneas de Pine Script dos veces (gráfico + 5m)
function runFastRev3Worker(vals, arr, ctx = {}) {
  const L = arr.length;
  const vOf = (k, d) => (vals && k in vals ? vals[k] : d);
  const modo_cruce_rsi = !!vOf("★ Modo cruce RSI (recomendado 1H/4H)", false);
  const usar_rsi5m = !!vOf("Afinar entrada con RSI 5m (confirma momentum micro)", true);
  const rsi5m_ob = +vOf("  RSI 5m mínimo para SHORT (>60 confirma OB)", 60);
  const rsi5m_os = +vOf("  RSI 5m máximo para LONG  (<40 confirma OS)", 40);
  const stoch_ob_input = +vOf("Umbral Stoch OB", 80);
  const stoch_os_input = +vOf("Umbral Stoch OS", 20);
  const usar_vol_filter = !!vOf("Filtro volumen (señal solo si vol > media)", false);
  const vol_len = Math.max(1, Math.trunc(+vOf("Período media volumen", 20) || 20));
  const grey_memoria = Math.trunc(+vOf("Memoria señal en velas", 15));
  const usar_salida_rsi50 = !!vOf("Cerrar si RSI cruza 50 (contra posición)", false);
  const usar_trailing = !!vOf("★ Trailing ATR desde mejor precio (cierre vela)", true);
  const atr_len = Math.max(1, Math.trunc(+vOf("  Período ATR", 14) || 14));
  const trailing_atr_mult = +vOf("  Multiplicador ATR trailing", 1.5);

  const cl = new Array(L), hi = new Array(L), lo = new Array(L), vol = new Array(L);
  for (let i = 0; i < L; i++) { const b = arr[i]; cl[i] = b.close; hi[i] = b.high; lo[i] = b.low; vol[i] = b.volume; }
  const rsi = mPineRsi(cl, 14);
  const tf = ctx.tf || "1D";
  let rsi5m;
  if (usar_rsi5m) {
    if (tf === "5m") {
      rsi5m = rsi;
    } else {
      const mtfArr = ctx.mtfMap?.["5m"];
      if (mtfArr && mtfArr.length) {
        const mc = new Array(mtfArr.length);
        for (let i = 0; i < mtfArr.length; i++) mc[i] = mtfArr[i].close;
        rsi5m = mapMtfSeriesWorker(arr, mtfArr, mPineRsi(mc, 14), tf, "5m");
      } else {
        if (ctx._needMtf) ctx._needMtf.add("5m");
        rsi5m = new Array(L).fill(null);
      }
    }
  } else {
    rsi5m = new Array(L).fill(null);
  }
  const hh14 = mHiFast(hi, 14), ll14 = mLoFast(lo, 14), kArr = new Array(L);
  for (let i = 0; i < L; i++) {
    const h1 = hh14[i], l1 = ll14[i];
    kArr[i] = (h1 == null || l1 == null || N_(cl[i])) ? null : (h1 === l1 ? 50 : 100 * (cl[i] - l1) / (h1 - l1));
  }
  const dArr = mSma(kArr, 3);
  const atr = mPineRma(mTr(arr), atr_len);
  const volSma = usar_vol_filter ? mSma(vol, vol_len) : null;

  const tfP = tf === "4h" ? "240" : tf === "1h" ? "60" : tf === "30m" ? "30" : tf === "15m" ? "15" : tf === "5m" ? "5" : tf === "1m" ? "1" : tf;
  const cooldown_auto = tfP === "240" ? 2 : tfP === "60" ? 3 : 4;
  let cooldown_cnt = 0, last_sig_dir = 0, bars_since_sig = 999, bars_in_trade = 0;
  let entry_price_sl = null, best_price = null;

  const sigShort = new Array(L).fill(false), sigLong = new Array(L).fill(false);
  const greyShort = new Array(L).fill(false), greyLong = new Array(L).fill(false);
  const trailPlotS = new Array(L).fill(null), trailPlotL = new Array(L).fill(null);
  const rsi_ob = 70, rsi_os = 30;

  for (let i = 0; i < L; i++) {
    const r = rsi[i], rp = i > 0 ? rsi[i - 1] : null;
    const r5 = rsi5m[i], k = kArr[i], kp = i > 0 ? kArr[i - 1] : null;
    const c = cl[i], at = atr[i];
    const volOk = usar_vol_filter ? (!N_(vol[i]) && !N_(volSma[i]) && vol[i] > volSma[i]) : true;

    const rsiCruzaOb = !N_(rp) && !N_(r) && rp < rsi_ob && r >= rsi_ob;
    const rsiCruzaOs = !N_(rp) && !N_(r) && rp > rsi_os && r <= rsi_os;
    const rsi5mShortOk = usar_rsi5m ? (!N_(r5) && r5 > rsi5m_ob) : true;
    const rsi5mLongOk = usar_rsi5m ? (!N_(r5) && r5 < rsi5m_os) : true;
    const kOkS = !N_(k) && k > stoch_ob_input;
    const kOkL = !N_(k) && k < stoch_os_input;

    const sBase = modo_cruce_rsi ? (rsiCruzaOb && kOkS && rsi5mShortOk) : (!N_(r) && r > rsi_ob && kOkS && rsi5mShortOk);
    const lBase = modo_cruce_rsi ? (rsiCruzaOs && kOkL && rsi5mLongOk) : (!N_(r) && r < rsi_os && kOkL && rsi5mLongOk);
    const sOk = sBase && volOk && cooldown_cnt === 0;
    const lOk = lBase && volOk && cooldown_cnt === 0;

    if (sOk || lOk) cooldown_cnt = cooldown_auto;
    else if (cooldown_cnt > 0) cooldown_cnt--;

    if (sOk) {
      last_sig_dir = -1; bars_since_sig = 0; bars_in_trade = 0; entry_price_sl = c; best_price = c;
    } else if (lOk) {
      last_sig_dir = 1; bars_since_sig = 0; bars_in_trade = 0; entry_price_sl = c; best_price = c;
    } else if (last_sig_dir !== 0) {
      bars_since_sig++; bars_in_trade++;
      if (last_sig_dir === -1 && best_price != null) best_price = Math.min(best_price, lo[i]);
      else if (last_sig_dir === 1 && best_price != null) best_price = Math.max(best_price, hi[i]);
    }
    if (bars_since_sig > grey_memoria) {
      last_sig_dir = 0; bars_in_trade = 0; entry_price_sl = null;
    }

    const rsiLlegaOs = !N_(rp) && !N_(r) && rp >= rsi_os && r < rsi_os;
    const rsiLlegaOb = !N_(rp) && !N_(r) && rp <= rsi_ob && r > rsi_ob;
    const kCruzaOs = !N_(kp) && !N_(k) && kp >= stoch_os_input && k < stoch_os_input;
    const kCruzaOb = !N_(kp) && !N_(k) && kp <= stoch_ob_input && k > stoch_ob_input;
    const rsi50Dn = !N_(rp) && !N_(r) && rp >= 50 && r < 50;
    const rsi50Up = !N_(rp) && !N_(r) && rp <= 50 && r > 50;

    const tlS = (best_price != null && !N_(at)) ? best_price + at * trailing_atr_mult : null;
    const tlL = (best_price != null && !N_(at)) ? best_price - at * trailing_atr_mult : null;
    const enBenS = last_sig_dir === -1 && entry_price_sl != null && best_price != null && best_price < entry_price_sl * 0.995;
    const enBenL = last_sig_dir === 1 && entry_price_sl != null && best_price != null && best_price > entry_price_sl * 1.005;
    const trHitS = usar_trailing && enBenS && bars_in_trade > 0 && tlS != null && c > tlS;
    const trHitL = usar_trailing && enBenL && bars_in_trade > 0 && tlL != null && c < tlL;

    const gcS = last_sig_dir === -1 && bars_in_trade > 0 && (kCruzaOs || rsiLlegaOs || (usar_salida_rsi50 && rsi50Dn) || trHitS);
    const gcL = last_sig_dir === 1 && bars_in_trade > 0 && (kCruzaOb || rsiLlegaOb || (usar_salida_rsi50 && rsi50Up) || trHitL);
    if (gcS || gcL) {
      last_sig_dir = 0; bars_since_sig = 999; bars_in_trade = 0; entry_price_sl = null; best_price = null;
    }

    sigShort[i] = sOk;
    sigLong[i] = lOk;
    greyShort[i] = gcS;
    greyLong[i] = gcL;
    trailPlotS[i] = (last_sig_dir === -1 && enBenS && tlS != null && c !== 0) ? tlS / c * 50 : null;
    trailPlotL[i] = (last_sig_dir === 1 && enBenL && tlL != null && c !== 0) ? tlL / c * 50 : null;
  }

  return {
    plots: [
      { series: rsi, title: "RSI TF actual", offset: 0 },
      { series: rsi5m, title: "RSI 5m (afinación entrada)", offset: 0 },
      { series: kArr, title: "Stoch K", offset: 0 },
      { series: dArr, title: "Stoch D", offset: 0 },
      { series: trailPlotS, title: "Trailing SHORT", offset: 0 },
      { series: trailPlotL, title: "Trailing LONG", offset: 0 }
    ],
    shapes: [
      { cond: sigShort, title: "Señal SHORT", text: "", offset: 0 },
      { cond: sigLong, title: "Señal LONG", text: "", offset: 0 },
      { cond: greyShort, title: "Cierre SHORT (beneficio)", text: "", offset: 0 },
      { cond: greyLong, title: "Cierre LONG (beneficio)", text: "", offset: 0 }
    ],
    alertconds: [
      { cond: sigLong, title: "🟢 LONG — RSI + Stoch sobreventa", message: "🟢 SEÑAL LONG\nRSI en sobreventa | Estocástico en sobreventa" },
      { cond: sigShort, title: "🔴 SHORT — RSI + Stoch sobrecompra", message: "🔴 SEÑAL SHORT\nRSI en sobrecompra | Estocástico en sobrecompra" }
    ]
  };
}

// Caché de máximo periodo en scripts propios para evitar matchAll repetido
const _barsForCache = new Map();
// Las medias largas (EMA, RMA) necesitan bastante más historial que su periodo para coincidir con la app
const LONG_MAX = 1000;
function barsFor(ref, scripts) {
  if (!ref || ref.sid === "sr" || (ref.type !== "plot" && ref.type !== "signal")) return 300;
  let maxP = 0;
  if (ref.vals) {
    for (const v of Object.values(ref.vals)) {
      if (typeof v === "number" && v <= LONG_MAX && v > maxP) maxP = v;
    }
  }
  if (!BUILTIN_CODES[ref.sid]) {
    const code = scripts.get(ref.sid)?.code || "";
    if (code) {
      let cp = _barsForCache.get(code);
      if (cp === undefined) {
        cp = 0;
        for (const m of code.matchAll(/(?<![#\w.])\d{2,4}(?![\w.])/g)) {
          const n = +m[0];
          if (n <= LONG_MAX && n > cp) cp = n;
        }
        if (_barsForCache.size >= 100) _barsForCache.clear();
        _barsForCache.set(code, cp);
      }
      if (cp > maxP) maxP = cp;
    }
  }
  return Math.min(LONG_MAX, Math.max(300, maxP * 6));
}

function mtfMaFast(kind, close, len, targetTf, arr, ctx) {
  const fn = kind === "ema" ? mEma : (kind === "rma" ? mRma : mSma);
  const chartTf = ctx.tf || "1D";
  if (!targetTf || targetTf === "Gráfico" || targetTf === chartTf || !TF_SEC[targetTf]) return fn(close, len);
  const mtfArr = ctx.mtfMap?.[targetTf];
  if (!mtfArr || !mtfArr.length) {
    if (ctx._needMtf) ctx._needMtf.add(targetTf);
    return new Array(arr.length).fill(null);
  }
  const mClose = new Array(mtfArr.length);
  for (let i = 0; i < mtfArr.length; i++) mClose[i] = mtfArr[i].close;
  return mapMtfSeriesWorker(arr, mtfArr, fn(mClose, len), chartTf, targetTf);
}

// Todos los indicadores integrados en JS nativo (cero intérprete AST)
function runFastBuiltinWorker(sid, vals, arr, ctx = {}) {
  const val = (k, d) => (vals && k in vals ? vals[k] : d);
  const plot = (series, title) => ({ series, title, offset: 0 });
  const shape = (cond, text, title = "") => ({ cond, title, text, offset: 0 });
  const L = arr.length;
  if (sid === "rev3") return runFastRev3Worker(vals, arr, ctx);
  if (sid === "rsi" || sid === "stoch") return runFastOscWorker(sid, vals, arr);
  if (sid === "spike" && (!vals?.["Temporalidad"] || vals["Temporalidad"] === "Gráfico")) return runFastSpikeWorker(vals, arr);
  const close = new Array(L);
  for (let i = 0; i < L; i++) close[i] = arr[i].close;
  if (sid === "sma") {
    const n = +val("Periodos", 20), tf = val("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : "";
    return { plots: [plot(mtfMaFast("sma", close, n, tf, arr, ctx), "SMA " + n + suf)], shapes: [], alertconds: [] };
  }
  if (sid === "ema") {
    const n = +val("Periodos", 50), tf = val("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : "";
    return { plots: [plot(mtfMaFast("ema", close, n, tf, arr, ctx), "EMA " + n + suf)], shapes: [], alertconds: [] };
  }
  if (sid === "cross") {
    const tf = val("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : "";
    const f = mtfMaFast("ema", close, +val("Rápida", 9), tf, arr, ctx);
    const s = mtfMaFast("ema", close, +val("Lenta", 21), tf, arr, ctx);
    return { plots: [plot(f, "Rápida" + suf), plot(s, "Lenta" + suf)], shapes: [shape(mXover(f, s), "Compra"), shape(mXover(s, f), "Venta")], alertconds: [] };
  }
  if (sid === "bb") {
    const n = +val("Periodos", 20), k = +val("Desviaciones", 2), m = mSma(close, n), sd = mStdev(close, n);
    const up = new Array(L), dn = new Array(L);
    for (let i = 0; i < L; i++) {
      if (N_(m[i]) || N_(sd[i])) { up[i] = null; dn[i] = null; }
      else { const dv = sd[i] * k; up[i] = m[i] + dv; dn[i] = m[i] - dv; }
    }
    return { plots: [plot(m, "Media"), plot(up, "Superior"), plot(dn, "Inferior")], shapes: [], alertconds: [] };
  }
  if (sid === "vwap") {
    let pv = 0, v = 0, day = null;
    const out = new Array(L);
    for (let i = 0; i < L; i++) {
      const b = arr[i], d = Math.floor(b.time / 86400);
      if (d !== day) { day = d; pv = 0; v = 0; }
      pv += ((b.high + b.low + b.close) / 3) * b.volume;
      v += b.volume;
      out[i] = v ? pv / v : null;
    }
    return { plots: [plot(out, "VWAP")], shapes: [], alertconds: [] };
  }
  if (sid === "macd") {
    const ef = mEma(close, +val("Rápida", 12)), es = mEma(close, +val("Lenta", 26)), macd = new Array(L);
    for (let i = 0; i < L; i++) macd[i] = (N_(ef[i]) || N_(es[i])) ? null : ef[i] - es[i];
    const sig = mEma(macd, +val("Señal", 9)), hist = new Array(L);
    for (let i = 0; i < L; i++) hist[i] = (N_(macd[i]) || N_(sig[i])) ? null : macd[i] - sig[i];
    return { plots: [plot(hist, "Histograma"), plot(macd, "MACD"), plot(sig, "Señal")], shapes: [], alertconds: [] };
  }
  if (sid === "atr") {
    return { plots: [plot(mRma(mTr(arr), +val("Periodos", 14)), "ATR")], shapes: [], alertconds: [] };
  }
  if (sid === "vol") {
    const sm = !!val("Mostrar media móvil", true), ml = +val("Periodos media", 20), ie = !!val("Usar EMA (no=SMA)", false);
    const vol = new Array(L);
    for (let i = 0; i < L; i++) vol[i] = arr[i].volume;
    const plots = [plot(vol, "Volumen")];
    if (sm) plots.push(plot(ie ? mEma(vol, ml) : mSma(vol, ml), "Media Vol"));
    return { plots, shapes: [], alertconds: [] };
  }
  return null;
}

// Cada pasada tiene su propio límite de CPU: las combinaciones pesadas (más de 300 velas) van en turnos aparte
const HEAVY_PER_RUN = 2;
const isHeavy = (g, scripts) => g.list.some(a => (a.conds || []).some(c => [c.left, c.right].some(r => r && (r.sid === "sr" || barsFor(r, scripts) > 300))));
function groupsThisRun(groups, scripts, slot) {
  if (slot == null) return groups; // prueba manual: se revisan todas
  const light = [], heavy = [];
  for (const g of groups) (isHeavy(g, scripts) ? heavy : light).push(g);
  const turns = light.length ? [light] : [];
  for (let i = 0; i < heavy.length; i += HEAVY_PER_RUN) turns.push(heavy.slice(i, i + HEAVY_PER_RUN));
  return turns.length ? turns[slot % turns.length] : [];
}
// número de pasada según la hora programada (no necesita guardar nada)
function cronSlot(event) {
  const step = +(String(event?.cron || "").match(/^\*\/(\d+) /)?.[1] || 1);
  return Math.floor((event?.scheduledTime || Date.now()) / 60000 / step);
}

const BUILTIN_CODES = {
  rev3: "//@version=5\nindicator(\"Reversiones v3\", overlay=false, max_bars_back=500)\n\n// INPUTS — ENTRADA\nmodo_cruce_rsi  = input.bool(false,  title=\"★ Modo cruce RSI (recomendado 1H/4H)\", group=\"Entrada\")\nusar_rsi5m      = input.bool(true,   title=\"Afinar entrada con RSI 5m (confirma momentum micro)\", group=\"Entrada\")\nrsi5m_ob        = input.int(60,      title=\"  RSI 5m mínimo para SHORT (>60 confirma OB)\", minval=50, maxval=80, group=\"Entrada\")\nrsi5m_os        = input.int(40,      title=\"  RSI 5m máximo para LONG  (<40 confirma OS)\", minval=20, maxval=50, group=\"Entrada\")\nstoch_ob_input  = input.int(80,      title=\"Umbral Stoch OB\", minval=70, maxval=95,  group=\"Entrada\")\nstoch_os_input  = input.int(20,      title=\"Umbral Stoch OS\", minval=5,  maxval=30,  group=\"Entrada\")\nusar_vol_filter = input.bool(false,  title=\"Filtro volumen (señal solo si vol > media)\", group=\"Entrada\")\nvol_len         = input.int(20,      title=\"Período media volumen\", minval=5, maxval=100, group=\"Entrada\")\n\n// INPUTS — SALIDA\ngrey_memoria        = input.int(15,   title=\"Memoria señal en velas\",                    minval=1,   maxval=50,  group=\"Salida\")\nusar_salida_rsi50   = input.bool(false, title=\"Cerrar si RSI cruza 50 (contra posición)\",             group=\"Salida\")\nusar_trailing       = input.bool(true,  title=\"★ Trailing ATR desde mejor precio (cierre vela)\",      group=\"Salida\")\natr_len             = input.int(14,     title=\"  Período ATR\",                          minval=1,   maxval=50,  group=\"Salida\")\ntrailing_atr_mult   = input.float(1.5,  title=\"  Multiplicador ATR trailing\",             minval=0.5, maxval=5.0, step=0.1, group=\"Salida\")\n\n// INDICADORES BASE\nrsi      = ta.rsi(close, 14)\nrsi_5m   = request.security(syminfo.tickerid, \"5\", ta.rsi(close, 14))\n\nk        = ta.stoch(close, high, low, 14)\nd        = ta.sma(k, 3)\n\natr      = ta.atr(atr_len)\n\n// Volumen relativo\nvol_sma  = ta.sma(volume, vol_len)\nvol_ok   = usar_vol_filter ? (volume > vol_sma) : true\n\n// NIVELES\nrsi_ob = 70\nrsi_os = 30\n\n// SEÑALES DE ENTRADA BASE\nrsi_cruza_ob = rsi[1] < rsi_ob and rsi >= rsi_ob\nrsi_cruza_os = rsi[1] > rsi_os and rsi <= rsi_os\n\n// RSI 5m: confirma que el momentum micro está alineado con la señal principal\n//   SHORT → 5m > 60 = presión vendedora activa\n//   LONG  → 5m < 40 = presión compradora activa\nrsi5m_short_ok = usar_rsi5m ? rsi_5m > rsi5m_ob : true\nrsi5m_long_ok  = usar_rsi5m ? rsi_5m < rsi5m_os : true\n\nsignal_short_base = modo_cruce_rsi\n     ? (rsi_cruza_ob and k > stoch_ob_input and rsi5m_short_ok)\n     : (rsi > rsi_ob and k > stoch_ob_input and rsi5m_short_ok)\n\nsignal_long_base  = modo_cruce_rsi\n     ? (rsi_cruza_os and k < stoch_os_input and rsi5m_long_ok)\n     : (rsi < rsi_os and k < stoch_os_input and rsi5m_long_ok)\n\n// Filtro volumen aplicado\nsignal_short_filt = signal_short_base and vol_ok\nsignal_long_filt  = signal_long_base  and vol_ok\n\n// COOLDOWN ADAPTATIVO\ncooldown_auto =\n     timeframe.period == \"240\" ? 2 :\n     timeframe.period == \"60\"  ? 3 :\n     timeframe.period == \"30\"  ? 4 : 4\n\nvar int cooldown_cnt = 0\n\nsignal_short_ok = signal_short_filt and cooldown_cnt == 0\nsignal_long_ok  = signal_long_filt  and cooldown_cnt == 0\n\nif signal_short_ok or signal_long_ok\n    cooldown_cnt := cooldown_auto\nelse if cooldown_cnt > 0\n    cooldown_cnt := cooldown_cnt - 1\n\n// ESTADO DE POSICIÓN\nvar int   last_sig_dir   = 0\nvar int   bars_since_sig = 999\nvar int   bars_in_trade  = 0\nvar float entry_price_sl = na\nvar float best_price     = na\n\nif signal_short_ok\n    last_sig_dir    := -1\n    bars_since_sig  := 0\n    bars_in_trade   := 0\n    entry_price_sl  := close\n    best_price      := close\n\nelse if signal_long_ok\n    last_sig_dir    := 1\n    bars_since_sig  := 0\n    bars_in_trade   := 0\n    entry_price_sl  := close\n    best_price      := close\n\nelse if last_sig_dir != 0\n    bars_since_sig := bars_since_sig + 1\n    bars_in_trade  := bars_in_trade  + 1\n    if last_sig_dir == -1 and not na(best_price)\n        best_price := math.min(best_price, low)\n    else if last_sig_dir == 1 and not na(best_price)\n        best_price := math.max(best_price, high)\n\nif bars_since_sig > grey_memoria\n    last_sig_dir   := 0\n    bars_in_trade  := 0\n    entry_price_sl := na\n\n// CRUCES PARA SEÑALES DE CIERRE\nrsi_llega_os = rsi[1] >= rsi_os and rsi <  rsi_os\nrsi_llega_ob = rsi[1] <= rsi_ob and rsi >  rsi_ob\n\nk_cruza_a_os = k[1] >= stoch_os_input and k < stoch_os_input\nk_cruza_a_ob = k[1] <= stoch_ob_input and k > stoch_ob_input\n\nrsi_cruza_50_abajo  = rsi[1] >= 50 and rsi < 50\nrsi_cruza_50_arriba = rsi[1] <= 50 and rsi > 50\n\n// TRAILING ATR\ntrail_level_short = not na(best_price) ? best_price + atr * trailing_atr_mult : na\ntrail_level_long  = not na(best_price) ? best_price - atr * trailing_atr_mult : na\n\ntrail_en_beneficio_short = last_sig_dir == -1 and not na(entry_price_sl) and not na(best_price)\n     and best_price < entry_price_sl * 0.995\n\ntrail_en_beneficio_long  = last_sig_dir ==  1 and not na(entry_price_sl) and not na(best_price)\n     and best_price > entry_price_sl * 1.005\n\ntrailing_hit_short = usar_trailing and trail_en_beneficio_short and bars_in_trade > 0\n     and close > trail_level_short\n\ntrailing_hit_long  = usar_trailing and trail_en_beneficio_long  and bars_in_trade > 0\n     and close < trail_level_long\n\n// TRIÁNGULO GRIS — cierre con beneficio\ngrey_close_short = last_sig_dir == -1 and bars_in_trade > 0\n     and (k_cruza_a_os or rsi_llega_os\n          or (usar_salida_rsi50 and rsi_cruza_50_abajo)\n          or trailing_hit_short)\n\ngrey_close_long  = last_sig_dir ==  1 and bars_in_trade > 0\n     and (k_cruza_a_ob or rsi_llega_ob\n          or (usar_salida_rsi50 and rsi_cruza_50_arriba)\n          or trailing_hit_long)\n\n// Reset tras cierre\nif grey_close_short or grey_close_long\n    last_sig_dir   := 0\n    bars_since_sig := 999\n    bars_in_trade  := 0\n    entry_price_sl := na\n    best_price     := na\n\n// ALERTAS (solo LONG y SHORT)\nalertcondition(signal_long_ok,\n     title=\"🟢 LONG — RSI + Stoch sobreventa\",\n     message=\"🟢 SEÑAL LONG\\nRSI en sobreventa | Estocástico en sobreventa\")\n\nalertcondition(signal_short_ok,\n     title=\"🔴 SHORT — RSI + Stoch sobrecompra\",\n     message=\"🔴 SEÑAL SHORT\\nRSI en sobrecompra | Estocástico en sobrecompra\")\n\n// FONDO RSI\nbgcolor(rsi > rsi_ob ? color.new(color.green, 85) : na)\nbgcolor(rsi < rsi_os ? color.new(color.red,   85) : na)\n\n// PLOTS\nplot(rsi,     color=color.white,  linewidth=2, title=\"RSI TF actual\")\nplot(rsi_5m,  color=color.new(color.yellow, 40), linewidth=1, style=plot.style_line, title=\"RSI 5m (afinación entrada)\")\nplot(k,       color=color.blue,   title=\"Stoch K\")\nplot(d,       color=color.purple, title=\"Stoch D\")\n\ntrail_plot_short = (last_sig_dir == -1 and trail_en_beneficio_short) ? trail_level_short / close * 50 : na\ntrail_plot_long  = (last_sig_dir ==  1 and trail_en_beneficio_long)  ? trail_level_long  / close * 50 : na\nplot(trail_plot_short, color=color.new(color.gray, 30), linewidth=1, style=plot.style_stepline, title=\"Trailing SHORT\")\nplot(trail_plot_long,  color=color.new(color.gray, 30), linewidth=1, style=plot.style_stepline, title=\"Trailing LONG\")\n\nhline(50, \"RSI 50\", color=color.gray, linestyle=hline.style_dashed, linewidth=1)\n\n// FLECHAS ENTRADA\nplotshape(signal_short_ok ? 100.0 : na,\n     title=\"Señal SHORT\", style=shape.triangledown,\n     location=location.absolute, color=color.red,   size=size.small)\n\nplotshape(signal_long_ok ? 0.0 : na,\n     title=\"Señal LONG\",  style=shape.triangleup,\n     location=location.absolute, color=color.green, size=size.small)\n\n// TRIÁNGULOS GRISES — cierre con beneficio\nplotshape(grey_close_short ? 100.0 : na,\n     title=\"Cierre SHORT (beneficio)\", style=shape.triangledown,\n     location=location.absolute, color=color.gray, size=size.small)\n\nplotshape(grey_close_long ? 0.0 : na,\n     title=\"Cierre LONG (beneficio)\",  style=shape.triangleup,\n     location=location.absolute, color=color.gray, size=size.small)\n\n// ZONAS VISUALES\nhline(rsi_ob,        \"RSI OB\",   color=color.green)\nhline(rsi_os,        \"RSI OS\",   color=color.red)\nhline(stoch_ob_input,\"Stoch OB\", color=color.green, linestyle=hline.style_dotted)\nhline(stoch_os_input,\"Stoch OS\", color=color.red,   linestyle=hline.style_dotted)\n",
  sma: `const n = input("Periodos", 20), tf = input("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : ""; plot(mtfMa("sma", close, n, tf), {title:"SMA "+n+suf})`,
  ema: `const n = input("Periodos", 50), tf = input("Temporalidad", "Gráfico"), suf = tf && tf !== "Gráfico" ? " (" + tfLabel(tf) + ")" : ""; plot(mtfMa("ema", close, n, tf), {title:"EMA "+n+suf})`,
  bb: `const n = input("Periodos", 20), k = input("Desviaciones", 2), m = sma(close, n), sd = stdev(close, n); plot(m,{title:"Media"}); plot(add(m,mul(sd,k)),{title:"Superior"}); plot(sub(m,mul(sd,k)),{title:"Inferior"})`,
  vwap: `let pv=0,v=0,day=null;const out=[];for(let i=0;i<close.length;i++){const d=Math.floor(time[i]/86400);if(d!==day){day=d;pv=0;v=0}pv+=hlc3[i]*volume[i];v+=volume[i];out.push(v?pv/v:null)}plot(out,{title:"VWAP"})`,
  cross: `const tf=input("Temporalidad","Gráfico"),suf=tf&&tf!=="Gráfico"?" ("+tfLabel(tf)+")":"",f=mtfMa("ema",close,input("Rápida",9),tf),s=mtfMa("ema",close,input("Lenta",21),tf);plot(f,{title:"Rápida"+suf});plot(s,{title:"Lenta"+suf});plotshape(crossover(f,s),{text:"Compra"});plotshape(crossunder(f,s),{text:"Venta"})`,
  rsi: `plot(rsi(close, input("Periodos", 14)), {title:"RSI"})`,
  macd: `const m=sub(ema(close,input("Rápida",12)),ema(close,input("Lenta",26))),sig=ema(m,input("Señal",9));plot(sub(m,sig),{title:"Histograma"});plot(m,{title:"MACD"});plot(sig,{title:"Señal"})`,
  stoch: `const n=input("Periodos %K",14),s=input("Suavizado %D",3),hh=highest(high,n),ll=lowest(low,n),k=close.map((c,i)=>hh[i]==null?null:100*(c-ll[i])/((hh[i]-ll[i])||1));plot(k,{title:"%K"});plot(sma(k,s),{title:"%D"})`,
  atr: `plot(atr(input("Periodos", 14)), {title:"ATR"})`,
  spike: `const len=input(\"Longitud ATR para Spike\",14),mult=input(\"Sensibilidad (Mult. ATR)\",2.5),bf=input(\"Filtro Cuerpo Mínimo (ATR mult.)\",0.3),a=atr(len),sp=close.map((c,i)=>a[i]!=null&&(high[i]-low[i])>a[i]*mult&&Math.abs(c-open[i])>a[i]*bf),up=close.map((c,i)=>sp[i]&&c>open[i]),dn=close.map((c,i)=>sp[i]&&c<open[i]),any=up.map((u,i)=>u||dn[i]);plotshape(up,{title:\"Spike ARRIBA\"});plotshape(dn,{title:\"Spike ABAJO\"});alertcondition(up,\"Spike ARRIBA\",\"El precio hizo un spike ARRIBA\");alertcondition(dn,\"Spike ABAJO\",\"El precio hizo un spike ABAJO\");alertcondition(any,\"CUALQUIER Spike (Arriba/Abajo)\",\"El precio hizo un spike Arriba o Abajo\")`,
  vol: `const sm=input("Mostrar media móvil",true),ml=input("Periodos media",20),ie=input("Usar EMA (no=SMA)",false);plot(volume,{title:"Volumen"});if(sm)plot(ie?ema(volume,ml):sma(volume,ml),{title:"Media Vol"})`
};

async function hashKey(prefix, s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(prefix + s));
  return prefix + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

const SYNC_INDEX_KEY = "sync_index";
const _knownSyncKeys = new Set();
const _cronBarSeen = new Map();

async function getSyncIndex(env) {
  try {
    const raw = await env.SYNC_KV.get(SYNC_INDEX_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        arr.forEach(k => _knownSyncKeys.add(k));
        return arr;
      }
    }
  } catch {}
  try {
    const names = (await env.SYNC_KV.list({ prefix: "sync:" })).keys.slice(0, 500).map(k => k.name);
    names.forEach(k => _knownSyncKeys.add(k));
    if (names.length) {
      try { await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(names)); } catch {}
    }
    return names;
  } catch {
    return [..._knownSyncKeys];
  }
}

async function ensureSyncIndexed(env, kvKey) {
  if (!kvKey || _knownSyncKeys.has(kvKey)) return;
  let names = [];
  try {
    const raw = await env.SYNC_KV.get(SYNC_INDEX_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) names = arr;
    } else {
      try {
        names = (await env.SYNC_KV.list({ prefix: "sync:" })).keys.slice(0, 500).map(k => k.name);
      } catch {}
    }
  } catch {}
  names.forEach(k => _knownSyncKeys.add(k));
  if (!_knownSyncKeys.has(kvKey)) {
    const next = [kvKey, ...names.filter(k => k !== kvKey)].slice(0, 500);
    _knownSyncKeys.add(kvKey);
    try { await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(next)); } catch {}
  }
}

const DEL_TTL_W = 365 * 86400000;
function pruneDelW(m, now = Date.now()) {
  const o = {}, cut = now - DEL_TTL_W;
  if (m && typeof m === "object") for (const [k, v] of Object.entries(m)) { const ts = +v || 0; if (ts > cut) o[k] = ts; }
  return o;
}
function mergeDelW(a, b, now = Date.now()) {
  const pA = pruneDelW(a, now), pB = pruneDelW(b, now), o = { ...pA };
  for (const [k, v] of Object.entries(pB)) o[k] = Math.max(o[k] || 0, v);
  return o;
}
const SEC_FIELDS_W = { drawings: ["drawings", "fibTpl", "gannTpl"], favs: ["favs"], inds: ["inds", "scripts", "indTpls", "activeIndTpl"], prefs: ["pushCfg", "tz", "candleStyle"] };
function mergeSecW(cur, inc, curAt, incAt) {
  const out = { ...(incAt >= curAt ? inc : cur) }, sec = {};
  const sOf = (d, s, at) => +(d && d.sec && d.sec[s]) || at;
  for (const [s, fields] of Object.entries(SEC_FIELDS_W)) {
    const cs = sOf(cur, s, curAt), is = sOf(inc, s, incAt), pick = is >= cs ? inc : cur;
    for (const f of fields) { if (f in pick) out[f] = pick[f]; else delete out[f]; }
    sec[s] = Math.max(cs, is);
  }
  out.sec = sec;
  return out;
}
// Igualdad profunda independiente del orden de claves (evita falsas diferencias y escrituras KV)
function sameJsonW(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  const isArrA = Array.isArray(a);
  if (isArrA !== Array.isArray(b)) return false;
  if (isArrA) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameJsonW(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || !sameJsonW(a[k], b[k])) return false;
  }
  return true;
}
function mergeAlertArrW(baseArr, incArr, delMap, baseFb, incFb) {
  const map = new Map();
  for (const it of (Array.isArray(baseArr) ? baseArr : [])) {
    if (!it || !it.id) continue;
    const ts = +it.updatedAt || +baseFb || 0, d = delMap[it.id] || 0;
    if (d) continue;
    map.set(it.id, { it, ts });
  }
  for (const it of (Array.isArray(incArr) ? incArr : [])) {
    if (!it || !it.id) continue;
    const ts = +it.updatedAt || +incFb || 0, d = delMap[it.id] || 0;
    if (d) continue;
    const prev = map.get(it.id);
    if (!prev) { map.set(it.id, { it, ts }); continue; }
    if (sameJsonW(prev.it, it)) continue;
    const iUp = +it.updatedAt || 0, bUp = +prev.it.updatedAt || 0;
    if (iUp > bUp) {
      if ((prev.it.hits || 0) > (it.hits || 0) && iUp < (+baseFb || 0)) continue;
      map.set(it.id, { it, ts });
    } else if (bUp === iUp && (it.hits || 0) > (prev.it.hits || 0)) {
      map.set(it.id, { it, ts });
    }
  }
  return Array.from(map.values(), x => x.it);
}
function mergeLogW(a, b, clearedAt) {
  const seen = new Map();
  [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach(l => {
    if (!l || !l.t || l.t <= clearedAt) return;
    const k = `${l.t}|${l.s}|${l.kind || "p"}|${l.price ?? ""}|${l.hit ?? ""}`;
    if (!seen.has(k)) seen.set(k, l);
  });
  return Array.from(seen.values()).sort((x, y) => y.t - x.t).slice(0, 50);
}

const CRON_BATCH = 8, PEND_MAX_TRIES = 30;

// Con más de 8 claves se revisan 8 por pasada, sin escribir en KV para llevar el turno
let _cronCursor = null;
async function cronKeys(env) {
  const all = await getSyncIndex(env);
  if (all.length <= CRON_BATCH) return all;
  const start = (_cronCursor ?? Math.floor(Math.random() * all.length)) % all.length;
  _cronCursor = start + CRON_BATCH;
  return Array.from({ length: CRON_BATCH }, (_, i) => all[(start + i) % all.length]);
}

async function savePend(env, name, list, hadPend = true) {
  try {
    if (list.length) await env.SYNC_KV.put("pend:" + name, JSON.stringify(list.slice(-20)), { expirationTtl: 86400 });
    else if (hadPend) await env.SYNC_KV.delete("pend:" + name);
  } catch {}
}

// Envía los avisos; solo escribe pend: en KV si alguno falla (ahorra put+delete por cada alerta normal)
async function sendNotifs(env, name, cfg, list, diag, sub, hadPend = false) {
  const left = [];
  for (const n of list) {
    if (sub >= 48) { left.push(n); continue; }
    let dk = null;
    if (n.dedupId) {
      try {
        dk = await hashKey("al_sent:", n.dedupId);
        if (await env.SYNC_KV.get(dk)) continue;
        await env.SYNC_KV.put(dk, "1", { expirationTtl: 300 });
      } catch {}
    }
    sub++;
    try { await sendPush(cfg, n.title, n.body); }
    catch (e) {
      diag.errors.push("Telegram: " + e.message);
      if (dk) try { await env.SYNC_KV.delete(dk); } catch {}
      const tries = (n.tries || 0) + 1;
      if (tries < PEND_MAX_TRIES) left.push({ ...n, tries });
    }
  }
  if (left.length || hadPend) await savePend(env, name, left, hadPend);
}

async function runAlertsCheck(env, onlyKvKey = null, slot = null) {
  const diag = { keys: 0, priceAlerts: 0, indAlerts: 0, prices: {}, triggered: [], errors: [] };
  if (!env.SYNC_KV) { diag.errors.push("Falta SYNC_KV"); return diag; }
  const only = onlyKvKey || (env.SYNC_KEY ? await hashKey("sync:", "pm-sync:" + env.SYNC_KEY.trim()) : null);
  const keyNames = only ? [only] : await cronKeys(env);
  for (const name of keyNames) {
    const raw = await env.SYNC_KV.get(name); if (!raw) continue;
    let data; try { data = JSON.parse(raw); } catch { continue; }
    diag.keys++;
    const cfg = data.pushCfg || {};
    if (!cfg.tgToken || !cfg.tgChat) { diag.errors.push("Sin Telegram configurado en SYNC_KV"); continue; }

    const delNow = (data.deletedAlerts && typeof data.deletedAlerts === "object") ? data.deletedAlerts : {};
    const pAlerts = (Array.isArray(data.alerts) ? data.alerts : []).filter(a => a && !(a.id && delNow[a.id])), iAlerts = (Array.isArray(data.indAlerts) ? data.indAlerts : []).filter(a => a && !(a.id && delNow[a.id]));
    const activeP = pAlerts.filter(a => a && a.on), activeI = iAlerts.filter(a => a && a.on);
    diag.priceAlerts += activeP.length; diag.indAlerts += activeI.length;
    let pend = [];
    try { pend = JSON.parse((await env.SYNC_KV.get("pend:" + name)) || "[]"); } catch {}
    const hadPend = Array.isArray(pend) && pend.length > 0;
    if (!hadPend) pend = [];
    if (!activeP.length && !activeI.length) {
      if (hadPend) await sendNotifs(env, name, cfg, pend, diag, 0, true);
      continue;
    }

    const log = Array.isArray(data.alertLog) ? data.alertLog : [], ltp = {}, notifs = [], nowTs = Date.now(), nowSec = Math.floor(nowTs / 1000);
    let changed = false, sub = 0;

    const exCache = new Map();
    const getEx = (s, src) => {
      const k = s + "|" + (src || "");
      let v = exCache.get(k);
      if (!v) { v = parseSymEx(s, src); exCache.set(k, v); }
      return v;
    };
    const bnSyms = [...new Set(activeP.filter(a => getEx(a.s, a.src).ex === "b").map(a => a.s))];
    if (bnSyms.length && sub < 35) { sub++; await fetchSpotPricesBatch(bnSyms, ltp, diag); }
    const hlAlerts = activeP.filter(a => getEx(a.s, a.src).ex === "hl");
    if (hlAlerts.length && sub < 35) {
      sub++;
      try {
        const mids = await fetchJsonTry(["https://api.hyperliquid.xyz/info"], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "allMids" }) });
        hlAlerts.forEach(a => { const cn = getEx(a.s, a.src).coin; if (mids?.[cn] != null) { ltp[a.s] = +mids[cn]; diag.prices[a.s] = +mids[cn]; } });
      } catch (e) { diag.errors.push("HL: " + e.message); }
    }
    const otherSyms = [...new Map(activeP.filter(a => { const ex = getEx(a.s, a.src).ex; return ex !== "b" && ex !== "hl"; }).map(a => [a.s, a.src])).entries()];
    for (const [s, src] of otherSyms) {
      if (sub >= 35) break;
      sub++;
      try { const px = await fetchSinglePrice(s, src); if (px != null && !Number.isNaN(px)) { ltp[s] = px; diag.prices[s] = px; } }
      catch (e) { diag.errors.push(s + ": " + e.message); }
    }

    for (const a of activeP) {
      const p = ltp[a.s];
      if (p == null || Number.isNaN(p)) { diag.errors.push(a.s + ": sin precio actual"); continue; }
      const hit = a.cond === "ge" ? p >= a.price : p <= a.price;
      if (hit && a.armed) {
        a.armed = false; a.hits = (a.hits || 0) + 1; a.updatedAt = nowTs;
        const cnt = a.maxHits > 0 ? ` (${a.hits}/${a.maxHits})` : "", title = `🔔 ${lbl(a.s)} ${a.cond === "ge" ? "≥" : "≤"} ${fmtP(a.price)}${cnt}`;
        notifs.push({ alertId: a.id || null, title, body: `Precio actual: ${fmtP(p)}${a.note ? " · " + a.note : ""}`, dedupId: a.id ? `${cfg.tgChat}:${a.id}:${a.hits}` : null });
        diag.triggered.push(title);
        log.unshift({ s: a.s, price: a.price, cond: a.cond, hit: p, note: a.note || "", t: nowTs, hits: a.hits, maxHits: a.maxHits > 0 ? a.maxHits : null });
        if (a.maxHits > 0 && a.hits >= a.maxHits) a.on = false; else if (!a.rep) a.dead = true;
        changed = true;
      } else if (!hit && !a.armed && (a.rep || (a.maxHits > 0 && (a.hits || 0) < a.maxHits))) { a.armed = true; a.updatedAt = nowTs; changed = true; }
    }
    const delMap = {};
    if (data.deletedAlerts && typeof data.deletedAlerts === "object") {
      for (const [k, v] of Object.entries(data.deletedAlerts)) if ((+v || 0) > nowTs - 365 * 86400000) delMap[k] = +v;
    }
    for (const a of pAlerts) if (a && a.dead && a.id) delMap[a.id] = nowTs;
    data.deletedAlerts = delMap;
    data.alerts = pAlerts.filter(a => !a.dead);

    const scriptsById = new Map((Array.isArray(data.scripts) ? data.scripts : []).map(s => [s.id, s]));
    const groups = new Map();
    for (const a of activeI) {
      const k = a.sym + "|" + a.tf;
      if (!groups.has(k)) groups.set(k, { sym: a.sym, tf: a.tf, list: [] });
      groups.get(k).list.push(a);
    }
    for (const g of groupsThisRun([...groups.values()], scriptsById, slot)) {
      if (sub >= 40) break;
      // Para alertas on_close en mercados crypto 24/7, si la última vela cerrada ya fue evaluada no pedimos velas ni gastamos CPU
      if (slot != null && getEx(g.sym, "").ex !== "t") {
        const prevOpen = lastClosedOpenSecCrypto(nowSec - 5, g.tf);
        if (prevOpen > 0 && g.list.every(a => {
          if (a.freq !== "on_close" || a.lastBarTime === -1) return false;
          const seenT = Math.max(a.lastBarTime || 0, _cronBarSeen.get(name + "|" + a.id) || 0);
          return seenT >= prevOpen;
        })) continue;
      }
      sub++;
      let arr = [], longArr = [];
      const needSr = g.list.some(a => (a.conds || []).some(c => [c.left, c.right].some(r => r && r.sid === "sr")));
      const refs = g.list.flatMap(a => (a.conds || []).flatMap(c => [c.left, c.right]));
      const need = Math.max(300, ...refs.map(r => barsFor(r, scriptsById)));
      const srNeed = Math.max(300, ...refs.filter(r => r && r.sid === "sr").map(r => srBars(r.vals)));
      try { longArr = await fetchBarsWorker(g.sym, g.tf, Math.max(need, needSr ? srNeed : 300)); arr = longArr.slice(-300); } catch (e) { diag.errors.push(g.sym + " (" + g.tf + "): " + e.message); }
      if (!arr.length) continue;
      if (need > 300 && longArr.length < need) diag.errors.push(`${g.sym} (${g.tf}): solo hay ${longArr.length} velas de ${need}; la media larga puede no coincidir con la app`);
      diag.prices[g.sym + "@" + g.tf] = arr[arr.length - 1].close;

      // Filtrar primero qué alertas realmente requieren evaluación en esta vela antes de descargar MTF o calcular indicadores
      const toEval = [];
      for (const a of g.list) {
        const idx = a.freq === "on_close" ? arr.length - 2 : arr.length - 1;
        if (idx < 0) continue;
        const bTime = arr[idx].time;
        const seenKey = name + "|" + a.id;
        const seenT = Math.max(a.lastBarTime || 0, _cronBarSeen.get(seenKey) || 0);
        if (a.freq === "on_close") {
          if (a.lastBarTime === -1) { a.lastBarTime = bTime; a.updatedAt = Math.max(+a.updatedAt || 0, Date.now()); _cronBarSeen.set(seenKey, bTime); changed = true; continue; }
          if (bTime <= seenT) continue;
        } else if (a.freq === "per_bar") {
          if (bTime <= (a.lastBarTime || 0)) continue;
        }
        toEval.push({ a, idx, bTime, seenKey });
      }
      if (!toEval.length) continue;

      const maxWinSr = toEval.reduce((m, x) => Math.max(m, x.a.logic === "AND" ? Math.min(30, Math.max(1, Math.trunc(+x.a.withinBars) || 1)) : 1), 1);
      const srRecent = Math.min(60, maxWinSr + 2);
      const mtfMap = {};
      const loadMtfKey = async (mk) => {
        if (!mk || mk in mtfMap) return;
        const bIdx = mk.indexOf("|");
        const reqSym = bIdx >= 0 ? mk.slice(0, bIdx) : g.sym;
        const reqTf = bIdx >= 0 ? mk.slice(bIdx + 1) : mk;
        if (!TF_SEC[reqTf] || (reqSym === g.sym && reqTf === g.tf)) { mtfMap[mk] = arr; return; }
        if (sub >= 40) { mtfMap[mk] = []; return; }
        sub++;
        try { mtfMap[mk] = await fetchBarsWorker(reqSym, reqTf, need); }
        catch (e) { mtfMap[mk] = []; diag.errors.push(reqSym + " (" + reqTf + "): " + e.message); }
      };
      for (const { a } of toEval) {
        for (const c of a.conds) for (const r of [c.left, c.right]) {
          if (r.type !== "plot" && r.type !== "signal") continue;
          if (r.sid === "rev3") {
            const use5m = !(r.vals && "Afinar entrada con RSI 5m (confirma momentum micro)" in r.vals) || !!r.vals["Afinar entrada con RSI 5m (confirma momentum micro)"];
            if (use5m && g.tf !== "5m") await loadMtfKey("5m");
          }
          if (!r.vals) continue;
          for (const v of Object.values(r.vals)) {
            if (typeof v !== "string") continue;
            const tk = pineTfToKey(v);
            if (tk && tk !== g.tf) await loadMtfKey(tk);
          }
        }
      }
      const runMap = new Map();
      for (const { a, idx, bTime, seenKey } of toEval) {
        try {
          let err = null;
          for (const c of a.conds) for (const r of [c.left, c.right]) {
            if ((r.type !== "plot" && r.type !== "signal") || runMap.has(r.key)) continue;
            if (r.sid === "sr") {
              try {
                const tk = pineTfToKey(r.vals?.["Temporalidad"]);
                let bars = longArr;
                if (tk && tk !== g.tf) {
                  const mk = "sr|" + tk + "|" + srBars(r.vals);
                  if (!(mk in mtfMap)) { sub++; mtfMap[mk] = await fetchBarsWorker(g.sym, tk, srBars(r.vals)); }
                  bars = mtfMap[mk];
                }
                if (bars.length < 400) { err = "Soporte/Resistencia: solo hay " + bars.length + " velas, hacen falta 400 o más"; continue; }
                const res = runSrWorker(r.vals, bars, srRecent);
                runMap.set(r.key, bars === longArr ? tailRes(res, arr.length) : mapMtfResWorker(res, arr, bars, g.tf, tk));
              } catch (e) { err = e.message; }
              continue;
            }
            const bars = barsFor(r, scriptsById) > 300 ? longArr : arr;
            if (BUILTIN_CODES[r.sid]) {
              try {
                const needMtf = new Set();
                let res = runFastBuiltinWorker(r.sid, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap, _needMtf: needMtf });
                if (res) {
                  const missing = [...needMtf].filter(mk => !(mk in mtfMap));
                  if (missing.length) {
                    for (const mk of missing) await loadMtfKey(mk);
                    res = runFastBuiltinWorker(r.sid, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap });
                  }
                  runMap.set(r.key, bars === arr ? res : tailRes(res, arr.length));
                  continue;
                }
              } catch (e) { err = e.message; continue; }
            }
            const scCode = BUILTIN_CODES[r.sid] || scriptsById.get(r.sid)?.code;
            if (!scCode) { err = "Falta script " + r.sid; continue; }
            const allowAutoTf = r.sid !== "vpvr" && r.sid !== "vpfr";
            try {
              const needMtf = new Set();
              let res = runScriptWorker(scCode, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap, allowAutoTf, _needMtf: needMtf });
              const missing = [...needMtf].filter(mk => !(mk in mtfMap));
              if (missing.length) {
                for (const mk of missing) await loadMtfKey(mk);
                res = runScriptWorker(scCode, r.vals, bars, { sym: g.sym, tf: g.tf, mtfMap, allowAutoTf });
              }
              runMap.set(r.key, bars === arr ? res : tailRes(res, arr.length));
            }
            catch (e) { err = e.message; }
          }
          if (err) { diag.errors.push(g.sym + ": " + err); continue; }

          const matched = evalAlertMatchW(a, runMap, arr, idx);
          if (a.freq === "on_close") { if (_cronBarSeen.size > 2000) _cronBarSeen.clear(); _cronBarSeen.set(seenKey, bTime); }
          if (matched) {
            a.lastBarTime = bTime; _cronBarSeen.set(seenKey, bTime); a.hits = (a.hits || 0) + 1; a.updatedAt = Date.now();
            const cnt = a.maxHits > 0 ? ` (${a.hits}/${a.maxHits})` : "";
            const sigMsg = a.conds.map(c => c.left.msg).find(Boolean) || "";
            const sum = a.conds.map(c => c.left.type === "signal" || c.op === "true" ? c.left.label : `${c.left.label} ${c.op} ${c.right.type === "val" ? c.right.val : c.right.label}`).join(a.logic === "OR" ? " O " : " Y ");
            const px = arr[idx].close, pxStr = !N_(px) ? fmtP(px) : "";
            const title = `📊 ${lbl(a.sym)} (${a.tf})${pxStr ? " · " + pxStr : ""}${cnt}`;
            notifs.push({ alertId: a.id || null, title, body: (a.note || sigMsg || sum) + (a.note && sum ? " · " + sum : ""), dedupId: a.id ? `${cfg.tgChat}:${a.id}:${a.hits}` : null });
            diag.triggered.push(title);
            log.unshift({ s: a.sym, tf: a.tf, kind: "ind", summary: sum, hit: arr[idx].close, note: a.note || sigMsg, t: Date.now(), hits: a.hits, maxHits: a.maxHits > 0 ? a.maxHits : null });
            if (a.freq === "once" || (a.maxHits > 0 && a.hits >= a.maxHits)) a.on = false;
            changed = true;
          }
        } catch (e) {
          diag.errors.push(g.sym + ": " + (e.message || String(e)));
        }
      }
    }

    let latestDelCheck = delNow;
    if (changed) {
      const putAt = Date.now();
      let toPut = { ...data, alertLog: log.slice(0, 50), syncAt: putAt };
      try {
        const latestRaw = await env.SYNC_KV.get(name);
        if (!latestRaw) { if (hadPend) await savePend(env, name, [], true); continue; }
        const latest = JSON.parse(latestRaw);
        if (latest && typeof latest === "object") {
          const lAt = +latest.syncAt || 0, clearedAt = Math.max(+latest.alertLogClearedAt || 0, +data.alertLogClearedAt || 0);
          const mDel = mergeDelW(latest.deletedAlerts, data.deletedAlerts, putAt);
          latestDelCheck = (latest.deletedAlerts && typeof latest.deletedAlerts === "object") ? latest.deletedAlerts : {};
          const mAlerts = mergeAlertArrW(latest.alerts, data.alerts, mDel, lAt, putAt);
          const mInds = mergeAlertArrW(latest.indAlerts, data.indAlerts, mDel, lAt, putAt);
          const mLog = mergeLogW(latest.alertLog, log, clearedAt);
          toPut = { ...latest, alerts: mAlerts, indAlerts: mInds, alertLog: mLog, deletedAlerts: mDel, alertLogClearedAt: clearedAt, syncAt: Math.max(lAt + 1, +data.syncAt || 0, putAt) };
        }
      } catch {}
      try { await env.SYNC_KV.put(name, JSON.stringify(toPut)); } catch (e) { diag.errors.push("KV put: " + (e?.message || String(e))); }
    }
    const queue = [...pend, ...notifs.filter(n => !(n.alertId && latestDelCheck[n.alertId]))];
    if (queue.length || hadPend) await sendNotifs(env, name, cfg, queue, diag, sub, hadPend);
  }
  return diag;
}

// Freno a quien prueba claves (vive en memoria de cada instancia: es una ayuda, no una garantía)
const _misses = new Map();
const MISS_WINDOW = 600000, MISS_MAX = 10;
const missKeys = (ip) => {
  const m = _misses.get(ip);
  if (m && Date.now() - m.t < MISS_WINDOW) return m.keys;
  if (_misses.size > 5000) _misses.clear();
  const n = { t: Date.now(), keys: new Set() };
  _misses.set(ip, n);
  return n.keys;
};

function getSyncSecret(request) {
  const u8 = request.headers.get("X-Sync-Key-U8");
  if (u8) { try { return decodeURIComponent(u8).trim(); } catch {} }
  return (request.headers.get("X-Sync-Key") || "").trim();
}

function safeEq(a, b) {
  const sa = String(a || ""), sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

function corsFor(request, env, isSensitive) {
  let allow = "*";
  const extra = {};
  if (isSensitive && env.APP_URL) {
    try {
      const appOrigin = new URL(env.APP_URL.trim()).origin;
      allow = appOrigin;
      extra.Vary = "Origin";
    } catch {}
  }
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Sync-Key, X-Sync-Key-U8",
    "Access-Control-Expose-Headers": "X-Worker-Version",
    "X-Worker-Version": String(WORKER_VER),
    ...extra
  };
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    const isSensitive = u.pathname === "/push-test" || u.pathname === "/cron-test" || u.pathname === "/sync";
    const cors = corsFor(request, env, isSensitive);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    try {
    const kvKeyOf = (sec) => hashKey("sync:", "pm-sync:" + sec);
    if (u.pathname === "/version") return Response.json({ ok: true, version: WORKER_VER }, { headers: { ...cors, "Cache-Control": "no-store" } });

    if (isSensitive) {
      const sec = getSyncSecret(request), ip = request.headers.get("CF-Connecting-IP") || "?";
      const miss = missKeys(ip);
      if (miss.size >= MISS_MAX) return Response.json({ ok: false, error: "Demasiados intentos, espera 10 minutos" }, { status: 429, headers: cors });
      if (sec.length >= 4) {
        if (env.SYNC_KEY) {
          if (!safeEq(sec, env.SYNC_KEY.trim())) { miss.add(sec); return Response.json({ ok: false, error: "Clave de sincronización incorrecta" }, { status: 401, headers: cors }); }
        } else if (env.SYNC_KV && u.pathname === "/sync" && (request.method === "GET" || request.method === "DELETE") && !(await env.SYNC_KV.get(await kvKeyOf(sec)))) miss.add(sec);
      }
    }

    if (u.pathname === "/push-test") {
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Falta clave de sincronización" }, { status: 401, headers: cors });
      let dk = null;
      try {
        const body = await request.json();
        if (env.SYNC_KV && body.alertId) {
          dk = await hashKey("al_sent:", `${(body.tgChat || secret).trim()}:${body.alertId}:${body.hitNum || 1}`);
          if (await env.SYNC_KV.get(dk)) return Response.json({ ok: true, dedup: true }, { headers: cors });
          await env.SYNC_KV.put(dk, "1", { expirationTtl: 300 });
        }
        await sendPush(body, body.title || "Prueba de alertas", body.message || "Tu Worker puede avisarte por Telegram con el navegador cerrado.");
        return Response.json({ ok: true }, { headers: cors });
      } catch (e) {
        if (dk) try { await env.SYNC_KV.delete(dk); } catch {}
        return Response.json({ ok: false, error: e.message }, { status: 400, headers: cors });
      }
    }
    if (u.pathname === "/cron-test") {
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Falta clave de sincronización" }, { status: 401, headers: cors });
      return Response.json({ ok: true, ...(await runAlertsCheck(env, await kvKeyOf(secret))) }, { headers: { ...cors, "Cache-Control": "no-store" } });
    }
    if (u.pathname === "/sync") {
      if (!env.SYNC_KV) return Response.json({ ok: false, error: "Falta vincular SYNC_KV en Bindings del Worker" }, { status: 501, headers: cors });
      const secret = getSyncSecret(request);
      if (secret.length < 4) return Response.json({ ok: false, error: "Clave demasiado corta (mín. 4 caracteres)" }, { status: 401, headers: cors });
      const kvKey = await kvKeyOf(secret);
      if (request.method === "DELETE") {
        await env.SYNC_KV.delete(kvKey);
        await env.SYNC_KV.delete("pend:" + kvKey);
        let names = [];
        try {
          const parsed = JSON.parse((await env.SYNC_KV.get(SYNC_INDEX_KEY)) || "[]");
          if (Array.isArray(parsed)) names = parsed;
        } catch {}
        if (names.includes(kvKey)) await env.SYNC_KV.put(SYNC_INDEX_KEY, JSON.stringify(names.filter(k => k !== kvKey)));
        _knownSyncKeys.delete(kvKey);
        return Response.json({ ok: true, deleted: true }, { headers: { ...cors, "Cache-Control": "no-store" } });
      }
      if (request.method === "GET") return new Response((await env.SYNC_KV.get(kvKey)) || JSON.stringify({ empty: true }), { headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
      if (request.method === "POST" || request.method === "PUT") {
        const body = await request.text();
        if (body.length > 2 * 1024 * 1024) return Response.json({ ok: false, error: "Datos demasiado grandes" }, { status: 413, headers: cors });
        let inc;
        try { inc = JSON.parse(body); } catch { return Response.json({ ok: false, error: "JSON inválido" }, { status: 400, headers: cors }); }
        let cur = null;
        try { const rawCur = await env.SYNC_KV.get(kvKey); if (rawCur) cur = JSON.parse(rawCur); } catch {}
        const nowTs = Date.now();
        if (!cur && !env.SYNC_KEY && secret.length < 12) return Response.json({ ok: false, error: "Las claves nuevas necesitan 12 caracteres o más (usa «Generar»)" }, { status: 400, headers: cors });
        if (inc.alertsOnly && (!cur || typeof cur !== "object")) {
          return Response.json({ ok: false, needFull: true, error: "Se requiere sincronización completa inicial" }, { status: 409, headers: cors });
        }
        let out, needPut = true;
        if (cur && typeof cur === "object") {
          const curAt = +cur.syncAt || 0, incAt = +inc.syncAt || 0;
          const clearedAt = Math.max(+cur.alertLogClearedAt || 0, +inc.alertLogClearedAt || 0);
          const delMap = mergeDelW(cur.deletedAlerts, inc.deletedAlerts, nowTs);
          const mAlerts = mergeAlertArrW(cur.alerts, inc.alerts, delMap, curAt, incAt);
          const mInds = mergeAlertArrW(cur.indAlerts, inc.indAlerts, delMap, curAt, incAt);
          const mLog = mergeLogW(cur.alertLog, inc.alertLog, clearedAt);
          const baseSec = inc.alertsOnly ? cur : mergeSecW(cur, inc, curAt, incAt);
          const sameAlerts = sameJsonW(cur.alerts || [], mAlerts)
            && sameJsonW(cur.indAlerts || [], mInds)
            && sameJsonW(cur.alertLog || [], mLog)
            && sameJsonW(cur.deletedAlerts || {}, delMap)
            && (+cur.alertLogClearedAt || 0) === clearedAt;
          let sameSec = inc.alertsOnly;
          if (!sameSec) {
            sameSec = sameJsonW(cur.sec || {}, baseSec.sec || {});
            if (sameSec) {
              for (const fields of Object.values(SEC_FIELDS_W)) {
                for (const f of fields) {
                  if (!sameJsonW(cur[f], baseSec[f])) { sameSec = false; break; }
                }
                if (!sameSec) break;
              }
            }
          }
          if (sameAlerts && sameSec) {
            needPut = false;
            out = cur;
          } else {
            out = {
              ...baseSec,
              syncAt: Math.max(incAt, curAt + 1, nowTs),
              alerts: mAlerts,
              indAlerts: mInds,
              alertLog: mLog,
              deletedAlerts: delMap,
              alertLogClearedAt: clearedAt
            };
          }
        } else {
          out = {
            ...inc,
            syncAt: Math.max(+inc.syncAt || 0, nowTs),
            deletedAlerts: pruneDelW(inc.deletedAlerts, nowTs),
            alertLogClearedAt: +inc.alertLogClearedAt || 0
          };
        }
        if (needPut) {
          await env.SYNC_KV.put(kvKey, JSON.stringify(out));
          await ensureSyncIndexed(env, kvKey);
        }
        return Response.json({
          ok: true,
          ...(needPut ? {} : { unchanged: true }),
          syncAt: out.syncAt,
          sec: out.sec || {},
          alerts: out.alerts || [],
          indAlerts: out.indAlerts || [],
          alertLog: out.alertLog || [],
          deletedAlerts: out.deletedAlerts || {},
          alertLogClearedAt: out.alertLogClearedAt || 0
        }, { headers: { ...cors, "Cache-Control": "no-store" } });
      }
      return new Response("Method not allowed", { status: 405, headers: cors });
    }
    const target = u.searchParams.get("url");
    let _tu = null;
    try { if (target) _tu = new URL(target); } catch {}
    const _okTarget = _tu && _tu.protocol === "https:" && !_tu.username && !_tu.password && (!_tu.port || _tu.port === "443") &&
      (
        /^(query[12]\.finance\.yahoo\.com|api\.bybit\.com|www\.okx\.com|api\.bitget\.com|www\.deribit\.com|fapi\.binance\.com)$/.test(_tu.hostname) ||
        (_tu.hostname === "api.coinmarketcap.com" && _tu.pathname.startsWith("/data-api/v3/") && !_tu.pathname.includes("..") && !target.includes("\\"))
      );
    if (!_okTarget) {
      if (!target && (request.headers.get("Accept") || "").includes("text/html")) {
        const me = u.origin, app = (env.APP_URL || "").trim(), link = app ? app + (app.includes("#") ? "&" : "#") + "cf=" + encodeURIComponent(btoa(JSON.stringify({ p: me }))) : "";
        const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Worker activo</title><body style="font-family:system-ui;background:#10131a;color:#d7dce5;max-width:560px;margin:12vh auto;padding:0 16px;line-height:1.5"><h2>✓ Tu Worker está activo (v${WORKER_VER})</h2><p>Esta es tu URL:</p><p><code style="background:#1a202b;padding:6px 8px;border-radius:6px;word-break:break-all">${esc(me)}</code></p>${link ? `<p><a href="${esc(link)}" style="display:inline-block;background:#2fbf8f;color:#10131a;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Conectar con la app</a></p><p style="font-size:13px;color:#7f8a9e">Este botón solo configura el Worker en este navegador (útil en tu primer dispositivo). Para sincronizar alertas entre PC y móvil con la misma clave, abre <b>Ajustes → 🔗 Enlace para otro dispositivo</b> desde el dispositivo donde ya tengas tus alertas.</p>` : `<p>Pega esa URL en <b>Ajustes → Proxy</b> de la app.</p>`}`, { headers: { "Content-Type": "text/html; charset=utf-8", ...cors } });
      }
      return new Response("Worker activo.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", ...cors } });
    }
    const res = await fetch(target, { headers: UA, cf: { cacheTtl: 8, cacheEverything: true } });
    return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": res.headers.get("Content-Type") || "application/json", "Cache-Control": "public, max-age=8" } });
    } catch (e) {
      return Response.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: cors });
    }
  },
  async scheduled(event, env) { await runAlertsCheck(env, null, cronSlot(event)); }
};
t.deletedAlerts || {},
          alertLogClearedAt: out.alertLogClearedAt || 0
        }, { headers: { ...cors, "Cache-Control": "no-store" } });
      }
      return new Response("Method not allowed", { status: 405, headers: cors });
    }
    const target = u.searchParams.get("url");
    let _tu = null;
    try { if (target) _tu = new URL(target); } catch {}
    const _okTarget = _tu && _tu.protocol === "https:" && !_tu.username && !_tu.password && (!_tu.port || _tu.port === "443") &&
      (
        /^(query[12]\.finance\.yahoo\.com|api\.bybit\.com|www\.okx\.com|api\.bitget\.com|www\.deribit\.com|fapi\.binance\.com)$/.test(_tu.hostname) ||
        (_tu.hostname === "api.coinmarketcap.com" && _tu.pathname.startsWith("/data-api/v3/") && !_tu.pathname.includes("..") && !target.includes("\\"))
      );
    if (!_okTarget) {
      if (!target && (request.headers.get("Accept") || "").includes("text/html")) {
        const me = u.origin, app = (env.APP_URL || "").trim(), link = app ? app + (app.includes("#") ? "&" : "#") + "cf=" + encodeURIComponent(btoa(JSON.stringify({ p: me }))) : "";
        const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
        return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Worker activo</title><body style="font-family:system-ui;background:#10131a;color:#d7dce5;max-width:560px;margin:12vh auto;padding:0 16px;line-height:1.5"><h2>✓ Tu Worker está activo (v${WORKER_VER})</h2><p>Esta es tu URL:</p><p><code style="background:#1a202b;padding:6px 8px;border-radius:6px;word-break:break-all">${esc(me)}</code></p>${link ? `<p><a href="${esc(link)}" style="display:inline-block;background:#2fbf8f;color:#10131a;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Conectar con la app</a></p><p style="font-size:13px;color:#7f8a9e">Este botón solo configura el Worker en este navegador (útil en tu primer dispositivo). Para sincronizar alertas entre PC y móvil con la misma clave, abre <b>Ajustes → 🔗 Enlace para otro dispositivo</b> desde el dispositivo donde ya tengas tus alertas.</p>` : `<p>Pega esa URL en <b>Ajustes → Proxy</b> de la app.</p>`}`, { headers: { "Content-Type": "text/html; charset=utf-8", ...cors } });
      }
      return new Response("Worker activo.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", ...cors } });
    }
    const res = await fetch(target, { headers: UA, cf: { cacheTtl: 8, cacheEverything: true } });
    return new Response(res.body, { status: res.status, headers: { ...cors, "Content-Type": res.headers.get("Content-Type") || "application/json", "Cache-Control": "public, max-age=8" } });
    } catch (e) {
      return Response.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: cors });
    }
  },
  async scheduled(event, env) { await runAlertsCheck(env, null, cronSlot(event)); }
};
