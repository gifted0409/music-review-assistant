// posts.json → 앨범 단위 리뷰(albums.json)로 분해
// 사용: node scripts/blog/parse.mjs
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve("data/blog");
const posts = JSON.parse(fs.readFileSync(path.join(DIR, "posts.json"), "utf8"));

// "★★★☆" → 3.5
const STAR_RE = /[★☆]+/;
function toRating(s) {
  const m = s?.match(STAR_RE);
  if (!m) return null;
  return [...m[0]].reduce((a, c) => a + (c === "★" ? 1 : 0.5), 0);
}

// 앨범 헤더: "[60. ]아티스트 - 앨범[ (★★★)]"
const HEADER_RE = /^(?:(\d{1,3})(?:\s*&\s*(\d{1,3}))?\.\s*)?(.+?)\s+[-–]\s+(.+?)(?:\s*\(([★☆]+)\))?$/;
function parseHeader(line) {
  if (line.length > 90) return null;
  // 한국어 문장 끝은 헤더가 아님. 단 "최엘비 - her." 처럼 앨범명이 마침표로 끝날 수 있어서 [.!?]는 긴 줄에만 적용
  if (/(다|요|죠|네|까)[.!?~]*$/.test(line)) return null;
  if (/[.!?]$/.test(line) && line.length > 45 && !/^\d{1,3}\./.test(line)) return null;
  const m = line.match(HEADER_RE);
  if (!m) return null;
  const [, rank, rank2, artist, album, stars] = m;
  if (artist.length > 40 || album.length > 70) return null;
  return { rank: rank ? Number(rank) : null, rank2: rank2 ? Number(rank2) : null, artist: artist.trim(), album: album.trim(), rating: toRating(stars) };
}

function postKind(p) {
  if (/우당탕탕/.test(p.title)) return "monthly";
  if (/AOTY|albums of|최고의 앨범/i.test(p.title)) return "best";
  if (/결산을 이렇게/.test(p.title)) return "essay";
  return "single";
}

// 컴포넌트 → 줄 목록 (줄마다 출처 타입 보존, 인용구 중복 줄 제거)
function toLines(components) {
  const lines = [];
  for (const c of components) {
    const seen = new Set();
    for (const raw of c.text.split("\n")) {
      const t = raw.trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      lines.push({ type: c.type, text: t });
    }
  }
  return lines;
}

const isCriticQuote = (l, kind) =>
  l.type === "quotation" && (kind === "best" || /-(Pitchfork|RollingStone|NME|[A-Za-z ]+)-/.test(l.text));

function newEntry(post, kind, h, order) {
  return {
    postLogNo: post.logNo,
    postTitle: post.title,
    postDate: post.date,
    postUrl: post.url,
    kind,
    order,
    rank: kind === "best" ? h.rank : null,
    artist: h.artist,
    album: h.album,
    rating: h.rating,
    releaseDate: null,
    genres: [],
    descriptors: [],
    favoriteTracks: [],
    text: [],
    criticQuotes: [],
    tracks: [],
  };
}

// 헤더 뒤 메타 줄 처리. 처리했으면 true
function absorbMeta(e, line) {
  let m;
  if ((m = line.match(/^발매일\s*:\s*(.+)$/))) return (e.releaseDate = m[1]), true;
  if ((m = line.match(/^Genres?\s*:\s*(.+)$/i))) return (e.genres = m[1].split(/\s*,\s*/)), true;
  if (/^[★☆]+$/.test(line)) return (e.rating = toRating(line)), true;
  if (/^favorite track\s*:?$/i.test(line)) return (e._favNext = true), true;
  if (e._favNext) {
    e.favoriteTracks = line.split(/\s*,\s*/);
    e._favNext = false;
    return true;
  }
  // 형식 D: "Electronic, 2024.06.07 발매, 15곡, 41분 30초"
  if ((m = line.match(/^(.+?),\s*(\d{4}\.\d{2}\.\d{2}) 발매/))) {
    e.genres = m[1].split(/\s*,\s*/);
    e.releaseDate = m[2];
    return true;
  }
  // 형식 E: 헤더 직후 두 줄 = 장르 / 묘사어 (쉼표 목록, 문장 아님)
  if (e.text.length === 0 && /^[A-Za-z][A-Za-z&\-' ]*(,\s*[A-Za-z][A-Za-z&\-' ]*)*$/.test(line)) {
    if (!e.genres.length) e.genres = line.split(/\s*,\s*/);
    else if (!e.descriptors.length) e.descriptors = line.split(/\s*,\s*/);
    else return false;
    return true;
  }
  return false;
}

function parseMulti(post, kind, lines) {
  const out = [];
  const intro = [];
  let cur = null;
  for (const l of lines) {
    const h = l.type !== "quotation" || kind === "monthly" ? parseHeader(l.text) : null;
    if (h) {
      cur = newEntry(post, kind, h, out.length + 1);
      if (h.rank2) cur._rank2 = h.rank2;
      out.push(cur);
      continue;
    }
    if (!cur) {
      intro.push(l.text);
      continue;
    }
    if (isCriticQuote(l, kind)) cur.criticQuotes.push(l.text);
    else if (!absorbMeta(cur, l.text)) {
      // "★★★☆ 본문..." 처럼 별점이 문장 앞에 붙은 경우
      const m = l.text.match(/^([★☆]+)\s*(.*)$/);
      if (m) {
        cur.rating ??= toRating(m[1]);
        if (m[2]) cur.text.push(m[2]);
      } else cur.text.push(l.text);
    }
  }
  // 공동 순위 "33 & 32. 아티스트 - 앨범A, 앨범B" → 두 항목으로 (감상은 공유)
  for (const e of [...out]) {
    if (!e._rank2) continue;
    const [a, b] = e.album.split(/\s*,\s*/);
    if (b) {
      e.album = a;
      out.splice(out.indexOf(e) + 1, 0, { ...e, rank: e._rank2, album: b });
    }
  }
  return { entries: out, intro };
}

// 단일 앨범 글: 제목에서 아티스트/앨범, 본문은 트랙 리뷰 + 총평
function parseSingle(post, lines) {
  const t = post.title.replace(/\s*원테이크 음악 감상\s*$/, "");
  let m = t.match(/^(.+?)\s*[-–]?\s*<(.+)>$/) || t.match(/^(.+?)\s+[-–]\s+(.+)$/);
  const artist = (m?.[1] ?? t).replace(/\s*[-–]\s*$/, "").trim();
  const album = (m?.[2] ?? "").replace(/^"|"$/g, "").trim();
  const e = newEntry(post, "single", { rank: null, artist, album, rating: null }, 1);
  let track = null;
  let inSummary = false;
  for (const l of lines) {
    const tm = l.text.match(/^(\d{1,2})\.\s*(.+?)\s*\(([★☆]+)\)$/);
    if (tm) {
      track = { no: Number(tm[1]), title: tm[2], rating: toRating(tm[3]), text: [] };
      e.tracks.push(track);
      continue;
    }
    if (/^총평$/.test(l.text) || l.type === "sectionTitle") {
      inSummary = true;
      track = null;
      continue;
    }
    if (/^(Written|Composed|Arranged|Lyrics) by/i.test(l.text) || /^<트랙 소개>$/.test(l.text)) continue;
    let mm;
    if ((mm = l.text.match(/^(?:발매일|Release Date)\s*:\s*(.+)$/i))) { e.releaseDate = mm[1]; continue; }
    if ((mm = l.text.match(/^(?:장르|Genres?)\s*:\s*(.+)$/i))) { e.genres = mm[1].split(/\s*,\s*/); continue; }
    if (/^러닝타임/.test(l.text)) continue;
    const sm = l.text.match(/^([★☆]+)\s*(.*)$/);
    if (sm && (inSummary || e.rating == null)) {
      e.rating = toRating(sm[1]);
      if (sm[2]) e.text.push(sm[2]);
      continue;
    }
    if (track && !inSummary) track.text.push(l.text);
    else e.text.push(l.text);
  }
  return e;
}

const albums = [];
const report = [];
for (const post of posts) {
  const kind = postKind(post);
  if (kind === "essay") continue;
  const lines = toLines(post.components);
  let entries;
  if (kind === "single") entries = [parseSingle(post, lines)];
  else entries = parseMulti(post, kind, lines).entries;
  for (const e of entries) {
    delete e._favNext;
    delete e._rank2;
    e.text = e.text.join("\n");
    for (const t of e.tracks) t.text = t.text.join("\n");
  }
  albums.push(...entries);
  report.push({ title: post.title, n: entries.length, noRating: entries.filter((e) => e.rating == null).length, empty: entries.filter((e) => !e.text).length });
}

fs.writeFileSync(path.join(DIR, "albums.json"), JSON.stringify(albums, null, 2));
for (const r of report) if (r.n === 0 || r.noRating || r.empty) console.log("확인 필요:", r);
console.log(`앨범 리뷰 ${albums.length}개 (글 ${report.length}편), 저장: data/blog/albums.json`);
