// albums.json의 내 감상 → "나의 층" 구조 추출 (Gemini)
// 사용: node scripts/blog/extract.mjs --sample   (20개 샘플 → data/blog/extract-sample.json)
//       node scripts/blog/extract.mjs            (전체 → data/blog/extracted.json, 이미 한 것은 건너뜀)
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_EXTRACT_MODEL ?? "gemini-3.8-flash";
const DIR = path.resolve("data/blog");
const SAMPLE = process.argv.includes("--sample");
const OUT = path.join(DIR, SAMPLE ? "extract-sample.json" : "extracted.json");

// 온톨로지: 측면(aspect)과 비교 관계는 고정된 어휘만 허용
const ASPECTS = [
  "사운드/프로덕션", "보컬", "랩/딜리버리", "멜로디", "리듬/그루브", "가사/메시지",
  "구성/흐름", "장르/스타일", "아티스트/맥락", "분위기/감정", "청취 경험", "전체 평가",
];
const TARGET_TYPES = ["artist", "album", "track", "genre", "scene"];
const RELATIONS = ["similar", "influenced_by", "reminds_of", "contrast", "better_than", "worse_than", "same_artist_other_work"];

const SCHEMA = {
  type: "object",
  properties: {
    descriptors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          phrase: { type: "string", description: "원문에서 글자 그대로 복사한 짧은 묘사 표현(형용사·명사구). 2~15자. 문장이나 서술어 전체는 안 됨." },
          aspect: { type: "string", enum: ASPECTS },
          polarity: { type: "string", enum: ["positive", "negative", "neutral"] },
        },
        required: ["phrase", "aspect", "polarity"],
      },
    },
    evaluations: {
      type: "array",
      description: "글쓴이의 판단·평가 문장 조각 (좋다/아쉽다/최고다 등)",
      items: {
        type: "object",
        properties: {
          excerpt: { type: "string", description: "원문에서 글자 그대로 복사한 평가 구절. 60자 이내." },
          aspect: { type: "string", enum: ASPECTS },
          polarity: { type: "string", enum: ["positive", "negative", "neutral"] },
        },
        required: ["excerpt", "aspect", "polarity"],
      },
    },
    comparisons: {
      type: "array",
      items: {
        type: "object",
        properties: {
          target: { type: "string", description: "원문에 언급된 비교 대상 이름 (원문 표기)" },
          targetType: { type: "string", enum: TARGET_TYPES },
          relation: { type: "string", enum: RELATIONS },
          evidence: { type: "string", description: "근거가 되는 원문 구절" },
        },
        required: ["target", "targetType", "relation", "evidence"],
      },
    },
    emotions: { type: "array", items: { type: "string" }, description: "원문에 감정 표현이 명시된 경우만, 그 표현을 한국어 명사로. 없으면 빈 배열." },
    listeningContext: { type: "string", nullable: true, description: "언제/어디서/왜 들었는지 원문에 있을 때만, 없으면 null" },
    keyClaim: { type: "string", description: "글쓴이의 핵심 평가를 원문 어조를 살려 한 문장으로" },
  },
  required: ["descriptors", "evaluations", "comparisons", "emotions", "listeningContext", "keyClaim"],
};

const PROMPT = (a) => `너는 음악 리뷰 글에서 구조화된 정보를 뽑는 추출기다.
원칙: 사실 우선 → 원문에 있는 것만 → 환각 금지. 원문에 없는 비교 대상, 감정, 맥락을 만들지 마라.
- descriptors: 음악의 성질을 묘사하는 짧은 표현만 (예: "무색무취", "탄산감 있게", "몽환적인 정서", "기교 넘치는 보컬"). 원문 그대로 복사. 판단 문장은 여기 넣지 말고 evaluations로.
- evaluations: 좋다/아쉽다/최고다/추천한다 같은 판단 구절. 원문 그대로 복사.
- aspect: 특정 요소가 아니라 앨범 전체에 대한 칭찬·비판은 "전체 평가". 측면이 애매하면 가장 가까운 것 하나.
- polarity: 평가 없이 성질만 묘사하면 neutral. 긍정/부정은 글쓴이가 분명히 좋거나 아쉽다고 할 때만.
- comparisons: 리뷰 대상 앨범 "${a.artist} - ${a.album}" 자신은 제외. 원문에 실제로 이름이 나온 다른 아티스트·앨범·곡·장르·씬과 견주거나 연결한 경우만. "올해 한국 인디 락 중 최고"처럼 범주 안의 순위나 장르 소속은 비교가 아니다.
- 해당 없는 항목은 빈 배열 또는 null.

[앨범] ${a.artist} - ${a.album}
[장르] ${a.genres.join(", ") || "미상"}
[별점] ${a.rating ?? "없음"}
[감상 원문]
${a.text}${a.tracks.length ? "\n[트랙별 감상]\n" + a.tracks.map((t) => `${t.no}. ${t.title} (${t.rating}): ${t.text}`).join("\n") : ""}`;

async function callGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: SCHEMA },
      }),
    });
    if (res.ok) {
      const j = await res.json();
      return j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    }
    const body = await res.text();
    if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} ${body.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  throw new Error("재시도 초과");
}

// 3단계 JSON 파싱 (순수 JSON → 코드블록 → 중괄호 구간)
function parseJson(s) {
  const tries = [s, s.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)];
  for (const t of tries) {
    try { if (t) return JSON.parse(t); } catch {}
  }
  return null;
}

const norm = (s) => s.replace(/\s+/g, " ").trim();

// 검증: 어휘 밖 값 제거, 원문에 없는 phrase 제거
function validate(r, a) {
  if (!r || typeof r !== "object") return null;
  const src = norm(a.text + " " + a.tracks.map((t) => t.text).join(" "));
  const dropped = [];
  const descriptors = (Array.isArray(r.descriptors) ? r.descriptors : []).filter((d) => {
    const ok = typeof d?.phrase === "string" && ASPECTS.includes(d.aspect) &&
      ["positive", "negative", "neutral"].includes(d.polarity) && src.includes(norm(d.phrase));
    if (!ok) dropped.push(d?.phrase);
    return ok;
  });
  const evaluations = (Array.isArray(r.evaluations) ? r.evaluations : []).filter((d) => {
    const ok = typeof d?.excerpt === "string" && ASPECTS.includes(d.aspect) &&
      ["positive", "negative", "neutral"].includes(d.polarity) && src.includes(norm(d.excerpt));
    if (!ok) dropped.push(d?.excerpt);
    return ok;
  });
  const comparisons = (Array.isArray(r.comparisons) ? r.comparisons : []).filter(
    (c) => typeof c?.target === "string" && TARGET_TYPES.includes(c.targetType) && RELATIONS.includes(c.relation),
  );
  return {
    descriptors,
    evaluations,
    comparisons,
    emotions: (Array.isArray(r.emotions) ? r.emotions : []).filter((e) => typeof e === "string").slice(0, 5),
    listeningContext: typeof r.listeningContext === "string" ? r.listeningContext : null,
    keyClaim: typeof r.keyClaim === "string" ? r.keyClaim : null,
    _droppedPhrases: dropped,
  };
}

// 샘플: 형식·길이·시기가 고르게 섞이도록 고정된 방식으로 20개
function pickSample(albums) {
  const withText = albums.filter((a) => a.text && a.text.length > 40);
  const groups = { monthly: [], best: [], single: [] };
  for (const a of withText) groups[a.kind].push(a);
  const spread = (arr, n) => Array.from({ length: n }, (_, i) => arr[Math.floor((i * arr.length) / n)]);
  return [...spread(groups.monthly, 14), ...spread(groups.best, 4), ...spread(groups.single, 2)];
}

const albums = JSON.parse(fs.readFileSync(path.join(DIR, "albums.json"), "utf8"));
const id = (a) => `${a.postLogNo}#${a.order}`;
const targets = SAMPLE ? pickSample(albums) : albums.filter((a) => a.text);
const done = fs.existsSync(OUT) && !SAMPLE ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};

let n = 0, fail = 0;
for (const a of targets) {
  if (done[id(a)]) continue;
  try {
    const result = validate(parseJson(await callGemini(PROMPT(a))), a);
    if (!result) throw new Error("파싱 실패");
    done[id(a)] = { artist: a.artist, album: a.album, ...result };
  } catch (e) {
    fail++;
    console.warn(`실패 ${id(a)} ${a.artist} - ${a.album}: ${e.message}`);
  }
  if (++n % 20 === 0) {
    fs.writeFileSync(OUT, JSON.stringify(done, null, 2));
    console.log(`${n}/${targets.length}`);
  }
}
fs.writeFileSync(OUT, JSON.stringify(done, null, 2));
console.log(`완료 ${n - fail}개, 실패 ${fail}개 → ${path.relative(process.cwd(), OUT)} (모델 ${MODEL})`);
