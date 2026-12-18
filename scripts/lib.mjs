// Gemeinsame Helfer für update.mjs und add-manual.mjs
import { readFile, writeFile, mkdir } from "node:fs/promises";

export const root = new URL("../", import.meta.url);
export const METRICS = ["views", "followers", "likes", "comments", "downloads"];

export async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(new URL(path, root), "utf8"));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw e;
  }
}

// Schreibt nur, wenn sich der Inhalt geändert hat. Gibt true zurück, wenn geschrieben wurde.
export async function writeJsonIfChanged(path, data) {
  const text = JSON.stringify(data, null, 1) + "\n";
  let old = null;
  try { old = await readFile(new URL(path, root), "utf8"); } catch {}
  if (old === text) return false;
  await mkdir(new URL(".", new URL(path, root)), { recursive: true });
  await writeFile(new URL(path, root), text);
  return true;
}

export const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function sum(items, key) {
  let total = null;
  for (const it of items) if (num(it[key]) !== null) total = (total ?? 0) + num(it[key]);
  return total;
}

// Sucht das Bauwerk aus config.builds, dessen Suchwort im Titel vorkommt (erster Treffer gewinnt).
export function matchBuild(config, text) {
  const t = String(text || "").toLowerCase();
  return (config.builds || []).find((b) => (b.match || []).some((m) => t.includes(String(m).toLowerCase()))) || null;
}

export function slug(text) {
  return String(text || "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/#\w+/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "eintrag";
}

const berlinDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayOf = (iso) => berlinDay.format(new Date(iso));

// Hängt einen Messpunkt an, wenn sich eine Zahl geändert hat oder heute noch keiner existiert.
export function appendSnapshot(snapshots, platform, t, values, force = false) {
  const own = snapshots.filter((s) => s.platform === platform).sort((a, b) => a.t.localeCompare(b.t));
  const last = own[own.length - 1];
  const entry = { platform, t };
  for (const m of METRICS) entry[m] = num(values[m]);
  const changed = !last || METRICS.some((m) => num(last[m]) !== entry[m]) || dayOf(last.t) !== dayOf(t);
  if (changed || force) snapshots.push(entry);
  return changed || force;
}

// Messpunkte älter als 14 Tage: nur den letzten pro Plattform und Tag behalten.
export function compact(snapshots, nowIso) {
  const cutoff = new Date(new Date(nowIso).getTime() - 14 * 864e5).toISOString();
  const keepOld = new Map();
  const recent = [];
  for (const s of snapshots) {
    if (s.t >= cutoff) { recent.push(s); continue; }
    const k = s.platform + "|" + dayOf(s.t);
    const prev = keepOld.get(k);
    if (!prev || s.t > prev.t) keepOld.set(k, s);
  }
  return [...keepOld.values(), ...recent].sort((a, b) => a.t.localeCompare(b.t) || a.platform.localeCompare(b.platform));
}

// Ersetzt die Einträge einer Plattform. Geplante Einträge, die die Quelle noch nicht kennt, bleiben bis zu ihrem Termin.
export function mergeItems(oldItems, platform, newItems, nowIso) {
  const keys = new Set(newItems.map((i) => i.key));
  const keptPlanned = oldItems.filter((i) => i.platform === platform && i.status === "geplant" && !keys.has(i.key) && (i.published || "") > nowIso);
  const others = oldItems.filter((i) => i.platform !== platform);
  return [...others, ...newItems, ...keptPlanned].sort((a, b) =>
    (b.published || "").localeCompare(a.published || "") || a.platform.localeCompare(b.platform));
}

// Ersetzt die Kommentare einer Plattform (gelöschte verschwinden so auch hier), neueste zuerst.
export function replaceComments(oldComments, platform, newComments) {
  return [...oldComments.filter((c) => c.platform !== platform), ...newComments]
    .sort((a, b) => (b.published || "").localeCompare(a.published || "") || String(a.id).localeCompare(String(b.id)));
}

export function uniqueKeys(items) {
  const seen = new Map();
  for (const it of items) {
    const n = seen.get(it.key) || 0;
    seen.set(it.key, n + 1);
    if (n) it.key = it.key + "-" + (n + 1);
  }
  return items;
}
