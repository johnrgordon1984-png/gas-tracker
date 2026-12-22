// Pulls weekly fuel prices from the FRED API and writes site/data.json.
// Needs the FRED_API_KEY environment variable. No npm packages required.
import { readFile, writeFile } from "node:fs/promises";

const OUT = new URL("../site/data.json", import.meta.url);
const BASE = process.env.FRED_BASE || "https://api.stlouisfed.org/fred";
const KEY = process.env.FRED_API_KEY;
const IDS = { R: "GASREGGCW", G: "GASREGW", DS: "GASDESGCW", P: "GASPRMGCW", M: "GASMIDGCW" };

if (!KEY) {
  console.error("FRED_API_KEY is not set. Add it as a repository secret.");
  process.exit(1);
}

async function get(path, params) {
  const url = `${BASE}/${path}?${new URLSearchParams({ ...params, api_key: KEY, file_type: "json" })}`;
  let why = "";
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      why = `HTTP ${r.status}`;
    } catch (e) {
      why = e.name; // never log the URL: it contains the key
    }
    if (i < 3) await new Promise((s) => setTimeout(s, i * 3000));
  }
  throw new Error(`FRED ${path} for ${params.series_id} failed: ${why}`);
}

const out = { region: "gulf" };
for (const [k, id] of Object.entries(IDS)) {
  const j = await get("series/observations", { series_id: id });
  const rows = j.observations.filter((o) => Number(o.value) > 0).map((o) => `${o.date},${o.value}`);
  if (rows.length < 100) throw new Error(`${id}: only ${rows.length} rows, refusing to publish`);
  out[k] = rows.join(";");
  console.log(`${id}: ${rows.length} weeks, latest ${rows.at(-1)}`);
}

const lastDate = (s) => s.slice(s.lastIndexOf(";") + 1).split(",")[0];
const old = await readFile(OUT, "utf8").then(JSON.parse).catch(() => null);
if (old?.R && lastDate(out.R) < lastDate(old.R)) throw new Error("FRED data is older than the published data");

const info = await get("series", { series_id: IDS.R });
const [y, m, d] = info.seriess[0].last_updated.slice(0, 10).split("-").map(Number);
out.updated = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
out.fetchedAt = Date.now();
await writeFile(OUT, JSON.stringify(out));
console.log("Wrote site/data.json");
