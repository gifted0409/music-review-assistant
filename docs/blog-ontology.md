# 블로그 리뷰 온톨로지 프로젝트 (인수인계 문서)

> 2026-12-18 ~ 12-26 진행. 이 문서 하나만 읽으면 다른 컴퓨터·다른 계정에서 이어갈 수 있도록 정리했다.
> Claude Code로 이어간다면 "docs/blog-ontology.md 읽고 '다음 할 일'부터 이어가줘"라고 하면 된다.

## 1. 왜 하는가

- **온톨로지를 실습으로 익히기.** 온톨로지는 LLM 시대에 다시 주목받는 개념이다 (Palantir Ontology, GraphRAG, 에이전트용 시맨틱 레이어). 시간이 없으니 긴 공부 대신 직접 만들어 보며 익힌다.
- **소재는 내 네이버 블로그 앨범 리뷰** (blog.naver.com/gifted__). 2024년부터 쓴 리뷰가 앨범 800개 이상 쌓여 있다.
- **목표: 내 글을 디벨롭하는 데 쓰기.** 글이 수백 편이 되면 내가 무엇을 어떻게 써 왔는지 나도 기억하지 못한다. 그 기억을 구조(그래프)로 만들어서 다음을 보는 것이 목표다.
  - **나만의 클리셰**: "나는 슈게이징 리뷰마다 '몽환적'을 쓴다" (지금 앱의 Cliche 테이블은 범용 상투어 목록일 뿐이다)
  - **사각지대**: "힙합 리뷰에서 가사 얘기를 거의 안 한다"
  - **과거의 나 소환**: 새 리뷰를 쓸 때 "3년 전 비슷한 앨범에 이렇게 썼다"를 보여주기 (블로그 내부 링크로도 활용)
  - **안 해 본 연결**: 테마·계보를 공유하는데 한 번도 같이 언급하지 않은 앨범 쌍 찾기
  - 그 밖에: 취향 변천사, 나만의 캐논 지도, 다음에 들을 앨범 추천, 블로그 태그·관련 글 자동화

## 2. 설계: 두 층 그래프

| 층 | 담는 것 | 출처 |
|---|---|---|
| 세계 층 | 아티스트, 앨범, 장르, 발매일, 별점·순위 | 블로그 글의 정형 부분 + MusicBrainz |
| 나의 층 | 내가 쓴 묘사어, 평가, 다룬 측면, 비교한 대상 | 감상 문장 → LLM 추출 |

두 층이 연결될 때 가치가 생긴다 ("나는 이런 앨범을 만나면 이렇게 쓰는 사람이다").

### 측면(aspect) 어휘: 온톨로지의 핵심, 아직 확정 전

`사운드/프로덕션 · 보컬 · 랩/딜리버리 · 멜로디 · 리듬/그루브 · 가사/메시지 · 구성/흐름 · 장르/스타일 · 아티스트/맥락 · 분위기/감정 · 청취 경험 · 전체 평가`

사각지대 분석의 기준이 되므로, 평소 내가 음악을 듣는 구분과 맞는지 확인한 뒤 확정한다. 바꾸려면 `scripts/blog/extract.mjs`의 `ASPECTS`를 수정한다.

### Neo4j 스키마 초안

```
(:Artist {name, mbid})-[:RELEASED]->(:Album {title, mbid, releaseDate})
(:Album)-[:IN_GENRE]->(:Genre {name})
(:Post {logNo, title, date, url})-[:CONTAINS]->(:Review {id, rating, rank, kind, text})
(:Review)-[:ABOUT]->(:Album)
(:Review)-[:USES {aspect, polarity}]->(:Descriptor {phrase})
(:Review)-[:DISCUSSES {polarity, excerpt}]->(:Aspect {name})
(:Review)-[:COMPARES_TO {relation, evidence}]->(:Artist | :Album | :Track | :Genre | :Scene)
```

## 3. 데이터 파이프라인과 실행법

```bash
node scripts/blog/crawl.mjs           # ① 수집: 블로그 → data/blog/posts.json (원본 HTML은 data/blog/raw/에 캐시, git 제외)
node scripts/blog/parse.mjs           # ② 분해: posts.json → data/blog/albums.json (규칙 기반, LLM 없음)
node scripts/blog/extract.mjs --sample  # ③ 추출 샘플 20개 → data/blog/extract-sample.json
node scripts/blog/extract.mjs         # ③ 추출 전체 → data/blog/extracted.json (중간 저장, 이어서 실행 가능)
```

- ③에는 `.env.local`의 `GEMINI_API_KEY`가 필요하다 (레포에는 없다. Google AI Studio에서 새로 발급).
- 모델 기본값은 `gemini-3.8-flash`. `GEMINI_EXTRACT_MODEL` 환경 변수로 바꿀 수 있다.
- 크롤러는 새 글만 받는다 (캐시가 없는 새 환경에서는 전체를 다시 받는다, 1초 간격으로 약 3분).

### 수집 대상

- MUSIC 카테고리의 **ALBUM REVIEW**(categoryNo 8, 123편)와 **GREAT ALBUMS**(22, 7편)
- 네이버 모바일 API 사용: `m.blog.naver.com/api/blogs/gifted__/category-list`, `.../post-list?categoryNo=&page=`, 본문은 `m.blog.naver.com/PostView.naver?blogId=&logNo=`

## 4. 현재 상태 (2026-12-26)

| 단계 | 상태 |
|---|---|
| ① 수집 | 완료: 130편 |
| ② 분해 | 완료: 앨범 리뷰 **817개** (129편, 결산 방식 에세이 1편 제외), 고유 앨범 약 737개 |
| ③ 추출 | **샘플 20개 v2까지 검증 완료, 전체 실행 전** |
| ④ 정규화 (MusicBrainz) | 예정 |
| ⑤ Neo4j 적재·질문 | 예정. AuraDB 인스턴스는 만들어 둠 (아래 7절 참고) |

### ② 데이터 개요

- 별점 718개, 평균 3.44 (3.5점이 232개로 최다). 결산 글은 별점 대신 순위.
- 감상 텍스트 약 15만 5천 자, 앨범당 중앙값 166자
- 장르 Top: Indie Rock 87, Contemporary R&B 36, Pop Rap 35, Alternative R&B 32, Art Pop 31
- 여러 번 쓴 앨범: 이내꿈 - Organic Tender, Panda Bear - Sinister Grift, Oklou - choke enough, JENNIE - Ruby, The Weeknd - Hurry Up Tomorrow (각 3회). 시점별 평가 비교 재료.

### albums.json 필드

`postLogNo, postTitle, postDate, postUrl, kind(monthly|best|single), order, rank, artist, album, rating, releaseDate, genres[], descriptors[](albums of 2026 글의 묘사어), favoriteTracks[], text(내 감상), criticQuotes[](평론가 인용, 내 글 아님), tracks[](단일 앨범 글의 트랙별 감상)`

## 5. 결정 사항과 발견

- **글 형식이 시기별로 6가지**라서 parse.mjs가 모두 처리한다.
  - A. 우당탕탕 (2025.9~): 인용구 `아티스트 - 앨범 / 발매일` + `★★★ / Genres :` + 감상
  - B. 우당탕탕 (2025 초): `아티스트 - 앨범 (★★★)` 한 줄 + 감상, 한 블록에 여러 앨범
  - C. AOTY 2025 (Part 1~3): `60. 아티스트 - 앨범 / Genres` + 감상 + 평론 인용
  - D. 2024 TOP10류: `1. 아티스트 - 앨범 / 장르, 발매일` + 감상 + 평론 인용
  - E. albums of 2026: `1. 아티스트 - 앨범 / 장르 / 묘사어 / favorite track` + 감상
  - F. 단일 앨범 글 (원테이크 감상, Flower Boy, 콜드 등): 트랙별 별점 + 총평
- **평론가 인용문은 `criticQuotes`로 분리했다.** 내 글과 섞이면 글버릇 분석이 오염된다.
- **별 7개**(250 - 뽕, Daft Punk - Random Access Memories)는 일부러 매긴 "만점 초과" 표시다. 오류가 아니므로 값을 그대로 둔다.
- **공동 순위** `33 & 32. 백현진 - 서울식 낮사이드, 서울식 밤사이드`는 두 항목으로 나눈다.
- **같은 앨범의 다른 표기**(`서울식: 낮 사이드` vs `서울식 낮사이드`, `My Beautiful and Dark Fantasy` 오기 등) → ④에서 MusicBrainz ID로 통일한다 (엔티티 해소).
- **③에서 LLM을 쓰는 이유**: ①②는 형식이 정해진 부분이라 규칙으로 충분했지만, "이 문장은 보컬 칭찬이다", "여기서 Blueprint와 대비한다"는 의미를 이해해야 알 수 있다. Gemini를 고른 건 앱에 이미 연동돼 있어서다 (Claude API나 수작업 추출도 가능하다).
- **환각 방지**: 묘사어·평가 구절은 원문에 글자 그대로 있어야 하고, 없으면 스크립트가 버린다. 측면·관계·극성은 고정 어휘만 허용한다.

### ③ 샘플 검증 결과 (v1 → v2)

| 항목 | v1 | v2 (현재) |
|---|---|---|
| 묘사어 평균 길이 | 14.0자 (문장 조각이 섞임) | 9.3자 ("무색무취", "기교 넘치는 보컬") |
| 판단 문장 | 묘사어와 섞임 | `evaluations`로 분리 |
| 앨범 전체 총평 | 엉뚱한 측면에 들어감 | "전체 평가" 측면 추가 |
| "올해 한국 인디 락 중 최고" | 비교로 오인 | 비교에서 제외 |
| 감정 | 20개 중 17개에 "아쉬움/만족" (구분력 없음) | 원문에 명시된 4개만 |
| 원문에 없어 버린 표현 | 1개 | 0개 |

비교 추출은 처음부터 좋았다. 예: Omega Sapien → <뽕> (worse_than), Watch The Throne → Blueprint (contrast), Prince - Parade → Tron: Legacy (similar). 파일: `data/blog/extract-sample.json` (v2), `extract-sample-v1.json` (비교용).

## 6. 다음 할 일

1. **측면 12가지 확정** (2절). 그대로 가도 되고, 나중에 바꿔도 다시 돌리면 된다.
2. **③ 전체 추출**: `node scripts/blog/extract.mjs` (약 800회 호출, 15~20분, 비용은 거의 없음). 끝나면 실패 건과 무작위 몇 개를 원문과 대조한다.
3. **④ MusicBrainz 정규화**: (아티스트, 앨범)마다 release-group을 검색해 mbid를 붙인다. `src/lib/musicbrainz.ts`의 한국어 alias 검색을 재사용하고, 1.1초 간격을 지킨다 (737개 → 약 15분). 매칭이 안 되거나 애매한 건 따로 목록으로 뺀다.
4. **⑤ Neo4j 적재**: `npm i neo4j-driver` 후 `scripts/blog/load-neo4j.mjs`를 만든다 (2절 스키마, MERGE로 다시 실행해도 중복이 생기지 않게).
5. **첫 질문들** (Cypher 예시):

```cypher
// 장르별로 내가 반복하는 묘사어
MATCH (r:Review)-[:ABOUT]->(:Album)-[:IN_GENRE]->(g:Genre), (r)-[:USES]->(d:Descriptor)
RETURN g.name, d.phrase, count(*) AS n ORDER BY n DESC LIMIT 30;

// 장르별 사각지대: 측면별 언급 비율
MATCH (r:Review)-[:ABOUT]->(:Album)-[:IN_GENRE]->(g:Genre)
OPTIONAL MATCH (r)-[:DISCUSSES]->(a:Aspect)
RETURN g.name, a.name, count(DISTINCT r) AS reviews ORDER BY g.name;

// 같은 앨범을 여러 번 쓴 경우 시점별 평가
MATCH (p:Post)-[:CONTAINS]->(r:Review)-[:ABOUT]->(al:Album)
WITH al, collect({date: p.date, rating: r.rating}) AS hist WHERE size(hist) > 1
RETURN al.title, hist;
```

6. **앱에 연결** (최종 목표): 피드백 API(`/api/feedback`)에서 새 리뷰를 평가할 때
   - 범용 클리셰 대신 **나의 반복 묘사어**를 짚어 주고
   - 같은 장르에서 내가 자주 빼먹는 **측면**을 제안하고
   - 테마·비교 관계로 연결된 **내 과거 리뷰**를 맥락으로 보여준다.

## 7. 환경 설정 메모

- **Gemini**: `.env.local`에 `GEMINI_API_KEY=` (레포에 없음, 새로 발급). `gemini-2.0-flash`는 2026년에 종료돼서 앱의 세 API 라우트(feedback, research, diagnosis)를 `gemini-3.8-flash`로 교체했다.
- **Neo4j AuraDB**: console.neo4j.io에 가입하고 인스턴스를 만든다. 만들 때 비밀번호가 한 번만 표시되니 credentials 파일을 받아 둔다. `.env`에 아래처럼 넣는다.
  ```
  NEO4J_URI=neo4j+s://xxxxxxxx.databases.neo4j.io
  NEO4J_USERNAME=neo4j
  NEO4J_PASSWORD=...
  ```
  콘솔에 "trial"로 표시되면 유료 플랜 체험판이라 만료된다. 계속 쓰려면 **AuraDB Free**로 만든다. Free는 며칠 쓰지 않으면 일시정지되니 Resume을 누르면 된다. 원본은 JSON에 있으니 언제든 다시 적재할 수 있다.
- **앱 DB**: `dev.db`는 git 제외 대상이다. 내용(리뷰 13, 피드백 13, 리서치 11, 클리셰 20)은 `data/app-db-export.json`에 있다. 새 환경에서는 `npx prisma migrate dev` → `npx prisma generate` → `node scripts/export-db.mjs --import` 순서로 되살린다.

## 8. 온톨로지 참고 자료 (빠른 실습 위주)

- Stanford "Ontology Development 101" (Noy & McGuinness): 짧은 고전 입문서
- Neo4j AuraDB Free + Cypher: 직접 그래프를 만들고 조회해 보기
- Neo4j LLM Graph Builder (llm-graph-builder.neo4jlabs.com): 문서에서 그래프를 자동 추출해 보면, 스키마(온톨로지)를 미리 정하는 게 왜 필요한지 체감할 수 있다
- Microsoft GraphRAG: 그래프 기반 RAG
