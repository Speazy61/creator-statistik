// Holt die aktuellen Zahlen von YouTube (Data API) und itch.io (API) und schreibt sie nach data/.
// Läuft stündlich über GitHub Actions. Schlüssel kommen nur aus Umgebungsvariablen (GitHub Secrets).
import { readJson, writeJsonIfChanged, num, sum, slug, appendSnapshot, compact, mergeItems, uniqueKeys, replaceComments } from "./lib.mjs";

const config = await readJson("config.json");
const snapFile = await readJson("data/snapshots.json", { snapshots: [] });
const itemFile = await readJson("data/items.json", { items: [] });
const commentFile = await readJson("data/comments.json", { comments: [] });
const nowIso = new Date().toISOString();

function matchBuild(title) {
  const t = String(title || "").toLowerCase();
  return (config.builds || []).find((b) => b.match.some((m) => t.includes(m))) || null;
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
    throw new Error(`HTTP ${res.status}: ${body}`);
  }
  return res.json();
}

async function fetchYoutube(p) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return { skipped: "Secret YOUTUBE_API_KEY fehlt" };
  const base = "https://www.googleapis.com/youtube/v3/";
  const k = "&key=" + encodeURIComponent(key);
  const ch = await getJson(`${base}channels?part=statistics,contentDetails&id=${encodeURIComponent(p.channelId)}${k}`);
  const channel = ch.items && ch.items[0];
  if (!channel) throw new Error("Kanal nicht gefunden: " + p.channelId);
  const uploads = channel.contentDetails.relatedPlaylists.uploads;
  const ids = [];
  let pageToken = "";
  do {
    const pl = await getJson(`${base}playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${pageToken ? "&pageToken=" + pageToken : ""}${k}`);
    ids.push(...(pl.items || []).map((i) => i.contentDetails.videoId));
    pageToken = pl.nextPageToken || "";
  } while (pageToken && ids.length < 500);
  const items = [];
  for (let i = 0; i < ids.length; i += 50) {
    const v = await getJson(`${base}videos?part=snippet,statistics&id=${ids.slice(i, i + 50).join(",")}${k}`);
    for (const x of v.items || []) {
      const b = matchBuild(x.snippet.title);
      items.push({
        platform: p.id,
        key: b ? b.key : slug(x.snippet.title),
        label: b ? b.label : x.snippet.title.replace(/#\w+/g, "").trim(),
        title: x.snippet.title,
        status: "online",
        published: x.snippet.publishedAt,
        views: num(x.statistics.viewCount),
        likes: num(x.statistics.likeCount),
        comments: num(x.statistics.commentCount),
        downloads: null,
        blocks: b ? b.blocks : null,
        url: "https://www.youtube.com/shorts/" + x.id,
        videoId: x.id
      });
    }
  }
  uniqueKeys(items);
  // Kommentare: pro Video bis zu 100 Threads mit Antworten (1 Kontingent-Einheit pro Abruf)
  const comments = [];
  for (const it of items) {
    if (!it.comments) continue;
    try {
      const ct = await getJson(`${base}commentThreads?part=snippet,replies&maxResults=100&order=time&textFormat=plainText&videoId=${it.videoId}${k}`);
      for (const th of ct.items || []) {
        const top = th.snippet.topLevelComment;
        comments.push(commentFrom(p.id, it, top, null));
        for (const r of (th.replies && th.replies.comments) || []) comments.push(commentFrom(p.id, it, r, top.id));
      }
    } catch (e) {
      console.error(`${p.name}: Kommentare zu „${it.label}“ nicht abrufbar – ${e.message.slice(0, 120)}`);
    }
  }
  const s = channel.statistics;
  return {
    comments,
    items,
    snapshot: {
      views: sum(items, "views"),
      followers: s.hiddenSubscriberCount ? null : num(s.subscriberCount),
      likes: sum(items, "likes"),
      comments: sum(items, "comments")
    }
  };
}

function commentFrom(platform, item, c, parentId) {
  const sn = c.snippet;
  return {
    platform,
    key: item.key,
    label: item.label,
    id: c.id,
    parentId,
    author: sn.authorDisplayName || "",
    text: sn.textOriginal || sn.textDisplay || "",
    likes: num(sn.likeCount),
    published: sn.publishedAt
  };
}

async function fetchItch(p) {
  const key = process.env.ITCH_API_KEY;
  if (!key) return { skipped: "Secret ITCH_API_KEY fehlt (itch.io noch nicht eingerichtet)" };
  const d = await getJson("https://itch.io/api/1/key/my-games", { Authorization: "Bearer " + key });
  if (d.errors) throw new Error("itch.io: " + JSON.stringify(d.errors).slice(0, 200));
  const items = (d.games || []).map((g) => ({
    platform: p.id,
    key: slug(g.title),
    label: g.title,
    title: g.title,
    status: g.published ? "online" : "privat",
    published: g.published_at ? new Date(String(g.published_at).replace(" ", "T") + "Z").toISOString() : null,
    views: num(g.views_count),
    likes: null,
    comments: null,
    downloads: num(g.downloads_count),
    blocks: null,
    url: typeof g.url === "string" && g.url.startsWith("https://") ? g.url : null
  }));
  return { items: uniqueKeys(items), snapshot: { views: sum(items, "views"), downloads: sum(items, "downloads") } };
}

const fetchers = { youtube: fetchYoutube, itch: fetchItch };
let snapshots = snapFile.snapshots || [];
let items = itemFile.items || [];
let comments = commentFile.comments || [];
let fetched = 0;
let failed = 0;

for (const p of config.platforms) {
  const fn = fetchers[p.type];
  if (!fn) continue; // manuelle Plattformen (TikTok) kommen über add-manual.mjs
  try {
    const r = await fn(p);
    if (r.skipped) { console.log(`${p.name}: übersprungen (${r.skipped})`); continue; }
    items = mergeItems(items, p.id, r.items, nowIso);
    if (Array.isArray(r.comments)) comments = replaceComments(comments, p.id, r.comments);
    const added = appendSnapshot(snapshots, p.id, nowIso, r.snapshot);
    fetched++;
    console.log(`${p.name}: ${r.items.length} Einträge, Aufrufe ${r.snapshot.views ?? "–"}${added ? " (neuer Messpunkt)" : " (unverändert)"}`);
  } catch (e) {
    failed++;
    console.error(`${p.name}: Fehler – ${e.message}`);
  }
}

snapshots = compact(snapshots, nowIso);
const a = await writeJsonIfChanged("data/snapshots.json", { snapshots });
const b = await writeJsonIfChanged("data/items.json", { items });
const c = await writeJsonIfChanged("data/comments.json", { comments });
console.log(`Kommentare gesamt: ${comments.length}`);
console.log(a || b || c ? "Daten geändert." : "Keine Änderung.");
if (failed && !fetched) process.exitCode = 1;
