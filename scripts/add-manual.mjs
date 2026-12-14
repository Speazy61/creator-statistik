// Trägt Zahlen einer Plattform ohne API ein (z. B. TikTok).
// Aufruf: node scripts/add-manual.mjs eingabe.json
// eingabe.json: { "platform": "tiktok", "t": "2026-12-14T19:47:00+01:00" (optional),
//                 "snapshot": { "views": 157, "followers": 0, "likes": 6, "comments": 0 },
//                 "items": [ { "key": "castle", "label": "Castle", "title": "...", "status": "online|geplant|privat",
//                              "published": "2026-12-13T14:16:00+01:00", "views": 157, "likes": 6, "comments": 0, "blocks": 5350 } ] }
import { readFile } from "node:fs/promises";
import { readJson, writeJsonIfChanged, num, appendSnapshot, compact, mergeItems, uniqueKeys } from "./lib.mjs";

const file = process.argv[2];
if (!file) { console.error("Bitte die Eingabedatei angeben: node scripts/add-manual.mjs eingabe.json"); process.exit(1); }
const input = JSON.parse(await readFile(file, "utf8"));
const config = await readJson("config.json");
const platform = config.platforms.find((p) => p.id === input.platform);
if (!platform) { console.error("Unbekannte Plattform: " + input.platform); process.exit(1); }

const t = new Date(input.t || Date.now()).toISOString();
const snapFile = await readJson("data/snapshots.json", { snapshots: [] });
const itemFile = await readJson("data/items.json", { items: [] });
let snapshots = snapFile.snapshots || [];
let items = itemFile.items || [];

if (input.snapshot) appendSnapshot(snapshots, platform.id, t, input.snapshot, true);
if (Array.isArray(input.items)) {
  const clean = uniqueKeys(input.items.map((i) => ({
    platform: platform.id,
    key: String(i.key || "").trim() || "eintrag",
    label: String(i.label || i.title || i.key || ""),
    title: String(i.title || i.label || ""),
    status: ["online", "geplant", "privat"].includes(i.status) ? i.status : "online",
    published: i.published ? new Date(i.published).toISOString() : null,
    views: num(i.views), likes: num(i.likes), comments: num(i.comments), downloads: num(i.downloads),
    blocks: num(i.blocks),
    url: typeof i.url === "string" && i.url.startsWith("https://") ? i.url : null
  })));
  items = mergeItems(items, platform.id, clean, t);
}
snapshots = compact(snapshots, t);
await writeJsonIfChanged("data/snapshots.json", { snapshots });
await writeJsonIfChanged("data/items.json", { items });
console.log(`${platform.name}: eingetragen (${t}).`);
