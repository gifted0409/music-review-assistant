import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import gemini from "@/lib/gemini";
import { buildDiagnosisPrompt } from "@/lib/prompt";
import { buildAnalysisSummary } from "@/lib/analysis";
import type { ApiResponse, DiagnosisResult } from "@/types";

const CRITERION_NAMES: Record<string, string> = {
  specificityScore: "감상의 구체성",
  musicalElementScore: "음악적 요소 언급",
  clicheScore: "상투어 사용",
  structureScore: "글의 구조/흐름",
  personalStoryScore: "개인 스토리",
};

function findWeakestArea(feedback: {
  specificityScore: number;
  musicalElementScore: number;
  clicheScore: number;
  structureScore: number;
  personalStoryScore: number;
}): string {
  const scores = {
    specificityScore: feedback.specificityScore,
    musicalElementScore: feedback.musicalElementScore,
    clicheScore: feedback.clicheScore,
    structureScore: feedback.structureScore,
    personalStoryScore: feedback.personalStoryScore,
  };
  const entries = Object.entries(scores);
  const weakest = entries.reduce((min, cur) => (cur[1] < min[1] ? cur : min));
  return CRITERION_NAMES[weakest[0]] ?? weakest[0];
}

export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<DiagnosisResult>>> {
  try {
    const body = await request.json();
    const validPeriods = ["all", "month", "quarter"];
    const period = validPeriods.includes(body.period) ? body.period : "all";

    // 기간 필터 계산
    let dateFilter: Date | undefined;
    const now = new Date();
    if (period === "month") {
      dateFilter = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    } else if (period === "quarter") {
      dateFilter = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
    }

    const where = dateFilter
      ? { review: { createdAt: { gte: dateFilter } } }
      : {};

    const reviewWhere = dateFilter
      ? { createdAt: { gte: dateFilter } }
      : {};

    // 피드백 + 리뷰 조회
    const feedbacksWithReview = await prisma.feedback.findMany({
      where,
      include: { review: { select: { createdAt: true } } },
      orderBy: { createdAt: "asc" },
    });

    const totalReviews = await prisma.review.count({ where: reviewWhere });

    // 최소 리뷰 수 검증
    if (feedbacksWithReview.length < 3) {
      return NextResponse.json(
        { success: false, error: "AI 진단을 받으려면 최소 3개 이상의 리뷰가 필요합니다." },
        { status: 400 }
      );
    }

    // 통계 생성
    const summary = buildAnalysisSummary(
      feedbacksWithReview,
      feedbacksWithReview,
      totalReviews
    );

    // 최근 5개 리뷰 원문 조회
    const recentReviewsWithFeedback = await prisma.review.findMany({
      where: {
        ...reviewWhere,
        feedback: { isNot: null },
      },
      include: { feedback: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    const recentReviews = recentReviewsWithFeedback
      .filter((r) => r.feedback)
      .map((r) => ({
        content: r.content.length > 300 ? r.content.slice(0, 300) + "..." : r.content,
        artistName: r.artistName,
        albumName: r.albumName,
        overallScore: r.feedback!.overallScore,
        weakestArea: findWeakestArea(r.feedback!),
      }));

    // 프롬프트 생성 + Gemini 호출
    const prompt = buildDiagnosisPrompt({ summary, recentReviews });

    const model = gemini.getGenerativeModel({
      model: "gemini-3.8-flash",
      systemInstruction: prompt,
      generationConfig: { temperature: 0.3 },
    });

    const result = await model.generateContent(
      "위 통계와 리뷰 원문을 바탕으로 종합 진단을 JSON으로 제공해주세요."
    );

    const responseText = result.response.text();

    // JSON 파싱 (3단계: 코드블록 → 순수 JSON → brace 추출)
    let diagnosisResult: DiagnosisResult;
    try {
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)```/);
      let jsonStr: string;
      if (jsonMatch) {
        jsonStr = jsonMatch[1];
      } else {
        const braceMatch = responseText.match(/\{[\s\S]*\}/);
        jsonStr = braceMatch ? braceMatch[0] : responseText;
      }
      diagnosisResult = JSON.parse(jsonStr.trim());
    } catch {
      return NextResponse.json(
        { success: false, error: "AI 응답을 파싱하지 못했습니다. 다시 시도해주세요." },
        { status: 500 }
      );
    }

    // 기본 검증
    if (
      !diagnosisResult.overallDiagnosis ||
      !diagnosisResult.improvementPlan ||
      diagnosisResult.improvementPlan.length === 0
    ) {
      return NextResponse.json(
        { success: false, error: "AI 응답이 올바르지 않습니다. 다시 시도해주세요." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data: diagnosisResult });
  } catch (error) {
    console.error("Diagnosis error:", error);
    return NextResponse.json(
      { success: false, error: "AI 진단 생성 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
