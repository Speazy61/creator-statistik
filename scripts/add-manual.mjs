// Trägt Zahlen einer Plattform ohne API ein (z. B. TikTok).
// Aufruf: node scripts/add-manual.mjs eingabe.json
// eingabe.json: { "platform": "tiktok", "t": "2026-12-14T19:47:00+01:00" (optional),
//                 "snapshot": { "views": 157, "followers": 0, "likes": 6, "comments": 0 },
//                 "items": [ { "key": "castle", "label": "Castle", "title": "...", "status": "online|geplant|privat",
//                              "published": "2026-12-13T14:16:00+01:00", "views": 157, "likes": 6, "comments": 0, "blocks": 5350 } ],
//                 "comments": [ { "key": "castle", "author": "@name", "text": "...", "likes": 0,
//                                 "published": "2026-12-14T20:00:00+01:00", "id": "optional", "parentId": "optional" } ] }
// Werden "comments" mitgegeben, ersetzen sie alle bisherigen Kommentare dieser Plattform.
import { readFile } from "node:fs/promises";
import { readJson, writeJsonIfChanged, num, matchBuild, appendSnapshot, compact, mergeItems, uniqueKeys, replaceComments } from "./lib.mjs";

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
  const known = new Map((config.builds || []).map((b) => [b.key, b]));
  const clean = uniqueKeys(input.items.map((i) => {
    // Unbekannter key: über den Titel einem Bauwerk aus config.json zuordnen
    const b = known.get(String(i.key || "").trim()) || matchBuild(config, i.title || i.label);
    if (b && !known.has(String(i.key || "").trim()) && !/-alt$/.test(String(i.key || ""))) { i.key = b.key; i.label = b.label; if (i.blocks == null) i.blocks = b.blocks; }
    return i;
  }).map((i) => ({
    platform: platform.id,
    key: String(i.key || "").trim() || "eintrag",
    label: String(i.label || i.title || i.key || ""),
    title: String(i.title || i.label || ""),
    status: ["online", "geplant", "privat"].includes(i.status) ? i.status : "online",
    published: i.published ? new Date(i.published).toISOString() : null,
    views: num(i.views), likes: num(i.likes), comments: num(i.comments), downloads: num(i.downloads),
    blocks: num(i.blocks),
    url: typeof i.url === "string" && i.url.startsWith("https://") ? i.url : null,
    ...(typeof i.method === "string" && i.method ? { method: i.method } : {})
  })));
  items = mergeItems(items, platform.id, clean, t);
}
if (Array.isArray(input.comments)) {
  const commentFile = await readJson("data/comments.json", { comments: [] });
  const labels = new Map(items.filter((i) => i.platform === platform.id).map((i) => [i.key, i.label]));
  const clean = input.comments.map((c, n) => ({
    platform: platform.id,
    key: String(c.key || ""),
    label: String(c.label || labels.get(String(c.key || "")) || c.key || ""),
    id: String(c.id || platform.id + "-" + n + "-" + String(c.author || "").slice(0, 20) + "-" + String(c.published || "")),
    parentId: c.parentId ? String(c.parentId) : null,
    author: String(c.author || ""),
    text: String(c.text || ""),
    likes: num(c.likes),
    published: c.published ? new Date(c.published).toISOString() : null
  })).filter((c) => c.text);
  await writeJsonIfChanged("data/comments.json", { comments: replaceComments(commentFile.comments || [], platform.id, clean) });
}
snapshots = compact(snapshots, t);
await writeJsonIfChanged("data/snapshots.json", { snapshots });
await writeJsonIfChanged("data/items.json", { items });
console.log(`${platform.name}: eingetragen (${t}).`);
