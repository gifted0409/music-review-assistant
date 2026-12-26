// 네이버 블로그 리뷰 글 수집기
// 사용: node scripts/blog/crawl.mjs
// 결과: data/blog/raw/<logNo>.html (캐시), data/blog/posts.json (글별 컴포넌트 목록)
import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";

const BLOG_ID = "gifted__";
const CATEGORIES = { 8: "ALBUM REVIEW", 22: "GREAT ALBUMS" };
const OUT_DIR = path.resolve("data/blog");
const RAW_DIR = path.join(OUT_DIR, "raw");
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 13) Mobile",
  Referer: `https://m.blog.naver.com/${BLOG_ID}`,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listPosts(categoryNo) {
  const posts = [];
  for (let page = 1; page < 50; page++) {
    const url = `https://m.blog.naver.com/api/blogs/${BLOG_ID}/post-list?categoryNo=${categoryNo}&itemCount=30&page=${page}`;
    const json = await (await fetch(url, { headers: HEADERS })).json();
    const items = json.result?.items ?? [];
    if (!items.length) break;
    for (const it of items) {
      posts.push({
        logNo: String(it.logNo),
        title: it.titleWithInspectMessage ?? it.title,
        date: new Date(it.addDate).toISOString(),
        category: CATEGORIES[categoryNo],
        url: `https://blog.naver.com/${BLOG_ID}/${it.logNo}`,
      });
    }
    await sleep(500);
  }
  return posts;
}

async function fetchHtml(logNo) {
  const file = path.join(RAW_DIR, `${logNo}.html`);
  if (fs.existsSync(file)) return { html: fs.readFileSync(file, "utf8"), cached: true };
  const url = `https://m.blog.naver.com/PostView.naver?blogId=${BLOG_ID}&logNo=${logNo}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${logNo}`);
  const html = await res.text();
  fs.writeFileSync(file, html);
  return { html, cached: false };
}

// 스마트에디터 ONE 본문을 순서대로 [{type, text}] 로 변환
function extractComponents(html) {
  const $ = cheerio.load(html);
  const container = $(".se-main-container");
  if (!container.length) {
    // 구버전 에디터 대비: 본문 전체를 텍스트 하나로
    const text = $("#postViewArea, .post_ct").text().trim();
    return text ? [{ type: "legacy", text }] : [];
  }
  const comps = [];
  container.find(".se-component").each((_, el) => {
    const cls = $(el).attr("class") ?? "";
    const type = (cls.match(/se-component se-(\w+)/) ?? [])[1] ?? "unknown";
    if (type === "image" || type === "video" || type === "oglink") return;
    const lines = [];
    $(el)
      .find(".se-text-paragraph, .se-quote, .se-cite")
      .each((_, p) => {
        const t = $(p).text().replace(/\u200b/g, "").replace(/\s+/g, " ").trim();
        if (t) lines.push(t);
      });
    if (lines.length) comps.push({ type, text: lines.join("\n") });
  });
  return comps;
}

fs.mkdirSync(RAW_DIR, { recursive: true });
const posts = [];
for (const c of Object.keys(CATEGORIES)) posts.push(...(await listPosts(c)));
console.log(`글 ${posts.length}편 발견`);

let fetched = 0;
for (const post of posts) {
  const { html, cached } = await fetchHtml(post.logNo);
  post.components = extractComponents(html);
  if (!cached) {
    fetched++;
    await sleep(1000); // 네이버에 부담 주지 않도록 1초 간격
  }
  if (!post.components.length) console.warn(`본문 없음: ${post.logNo} ${post.title}`);
}
fs.writeFileSync(path.join(OUT_DIR, "posts.json"), JSON.stringify(posts, null, 2));
console.log(`새로 받은 글 ${fetched}편, 저장: data/blog/posts.json`);
