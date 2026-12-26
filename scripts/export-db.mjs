// dev.db(git 제외 대상)의 앱 데이터를 JSON으로 내보내기 / 되살리기
// 내보내기: node scripts/export-db.mjs          → data/app-db-export.json
// 되살리기: node scripts/export-db.mjs --import  (새 환경에서 npx prisma migrate dev 후 실행)
import fs from "node:fs";
import Database from "better-sqlite3";

const FILE = "data/app-db-export.json";
const TABLES = ["Review", "Feedback", "Research", "Cliche"]; // FK 순서

const db = new Database("dev.db");
if (process.argv.includes("--import")) {
  const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const tx = db.transaction(() => {
    for (const t of TABLES) {
      for (const row of data[t] ?? []) {
        const cols = Object.keys(row);
        db.prepare(`INSERT OR REPLACE INTO "${t}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
          .run(...cols.map((c) => row[c]));
      }
    }
  });
  tx();
  console.log("가져오기 완료:", TABLES.map((t) => `${t} ${data[t]?.length ?? 0}`).join(", "));
} else {
  const out = Object.fromEntries(TABLES.map((t) => [t, db.prepare(`SELECT * FROM "${t}"`).all()]));
  fs.writeFileSync(FILE, JSON.stringify(out, null, 2));
  console.log("내보내기 완료:", TABLES.map((t) => `${t} ${out[t].length}`).join(", "), "→", FILE);
}
