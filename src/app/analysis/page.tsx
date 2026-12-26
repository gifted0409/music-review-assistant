"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { AnalysisSummary, DiagnosisResult } from "@/types";

export default function AnalysisPage() {
  const [analysis, setAnalysis] = useState<AnalysisSummary | null>(null);
  const [period, setPeriod] = useState("all");
  const [loading, setLoading] = useState(true);
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [diagnosisLoading, setDiagnosisLoading] = useState(false);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);
  const diagnosisLoadingRef = useRef(false);

  const fetchAnalysis = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analysis?period=${period}`);
      const data = await res.json();
      if (data.success) {
        setAnalysis(data.data);
      }
    } catch {
      // 에러 처리
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchAnalysis();
    setDiagnosis(null);
    setDiagnosisError(null);
  }, [fetchAnalysis]);

  const fetchDiagnosis = async () => {
    if (diagnosisLoadingRef.current) return;
    diagnosisLoadingRef.current = true;
    setDiagnosisLoading(true);
    setDiagnosisError(null);
    try {
      const res = await fetch("/api/diagnosis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period }),
      });
      const data = await res.json();
      if (data.success) {
        setDiagnosis(data.data);
      } else {
        setDiagnosisError(data.error ?? "진단 생성에 실패했습니다.");
      }
    } catch {
      setDiagnosisError("진단 요청 중 오류가 발생했습니다.");
    } finally {
      setDiagnosisLoading(false);
      diagnosisLoadingRef.current = false;
    }
  };

  if (loading) {
    return (
      <div className="text-center py-12 text-gray-500">불러오는 중...</div>
    );
  }

  if (!analysis || analysis.totalReviews === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          패턴 분석
        </h1>
        <div className="text-center py-12 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
          <p className="text-gray-500 dark:text-gray-400">
            분석할 리뷰가 아직 없습니다. 리뷰를 작성해주세요.
          </p>
        </div>
      </div>
    );
  }

  const scoreLabels: Record<string, string> = {
    specificity: "감상 구체성",
    musicalElement: "음악적 요소",
    cliche: "상투어",
    structure: "글 구조",
    personalStory: "개인 스토리",
    overall: "종합",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          패턴 분석
        </h1>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:ring-2 focus:ring-violet-500 outline-none"
        >
          <option value="all">전체</option>
          <option value="month">최근 1개월</option>
          <option value="quarter">최근 3개월</option>
        </select>
      </div>

      {/* 요약 카드 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <SummaryCard
          label="총 리뷰 수"
          value={analysis.totalReviews.toString()}
        />
        <SummaryCard
          label="종합 평균"
          value={`${analysis.averageScores.overall}/5`}
        />
        <SummaryCard label="가장 강한 항목" value={analysis.strongestCriterion} />
        <SummaryCard label="가장 약한 항목" value={analysis.weakestCriterion} />
      </div>

      {/* 기준별 평균 점수 */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          기준별 평균 점수
        </h2>
        <div className="space-y-3">
          {Object.entries(analysis.averageScores).map(([key, value]) => (
            <div key={key} className="flex items-center gap-4">
              <span className="text-sm text-gray-700 dark:text-gray-300 w-28 shrink-0">
                {scoreLabels[key] ?? key}
              </span>
              <div className="flex-1 bg-gray-200 dark:bg-gray-600 rounded-full h-4">
                <div
                  className="bg-violet-500 h-4 rounded-full transition-all duration-500"
                  style={{ width: `${(value / 5) * 100}%` }}
                />
              </div>
              <span className="text-sm font-medium text-gray-900 dark:text-white w-12 text-right">
                {value}/5
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 성장 지표 */}
      {analysis.recentImprovement !== null && (
        <section className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">
            성장 지표
          </h2>
          <div className="flex items-center gap-3">
            <span
              className={`text-3xl font-bold ${
                analysis.recentImprovement > 0
                  ? "text-green-500"
                  : analysis.recentImprovement < 0
                    ? "text-red-500"
                    : "text-gray-500"
              }`}
            >
              {analysis.recentImprovement > 0 ? "+" : ""}
              {analysis.recentImprovement}
            </span>
            <span className="text-sm text-gray-500 dark:text-gray-400">
              최근 절반 vs 이전 절반 종합점수 변화
            </span>
          </div>
        </section>
      )}

      {/* 상투어 TOP 5 */}
      <section className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          자주 감지된 상투어 TOP 5
        </h2>
        {analysis.topCliches.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            아직 감지된 상투어가 없습니다.
          </p>
        ) : (
          <div className="space-y-2">
            {analysis.topCliches.map((c, i) => (
              <div
                key={i}
                className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-violet-600 dark:text-violet-400">
                    #{i + 1}
                  </span>
                  <span className="text-sm text-gray-900 dark:text-white">
                    &quot;{c.expression}&quot;
                  </span>
                </div>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {c.count}회
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 점수 추이 */}
      {analysis.scoreTrends.length > 1 && (
        <section className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            점수 추이
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-600">
                  <th className="pb-2 pr-4">날짜</th>
                  <th className="pb-2 pr-4">구체성</th>
                  <th className="pb-2 pr-4">음악요소</th>
                  <th className="pb-2 pr-4">상투어</th>
                  <th className="pb-2 pr-4">구조</th>
                  <th className="pb-2 pr-4">스토리</th>
                  <th className="pb-2">종합</th>
                </tr>
              </thead>
              <tbody>
                {analysis.scoreTrends.map((t, i) => (
                  <tr
                    key={i}
                    className="border-b border-gray-100 dark:border-gray-700"
                  >
                    <td className="py-2 pr-4 text-gray-700 dark:text-gray-300">
                      {t.date}
                    </td>
                    <td className="py-2 pr-4">{t.specificityScore}</td>
                    <td className="py-2 pr-4">{t.musicalElementScore}</td>
                    <td className="py-2 pr-4">{t.clicheScore}</td>
                    <td className="py-2 pr-4">{t.structureScore}</td>
                    <td className="py-2 pr-4">{t.personalStoryScore}</td>
                    <td className="py-2 font-medium text-violet-600 dark:text-violet-400">
                      {t.overallScore.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* AI 종합 진단 */}
      {analysis.totalReviews >= 3 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              AI 종합 진단
            </h2>
            {!diagnosis && (
              <button
                onClick={fetchDiagnosis}
                disabled={diagnosisLoading}
                className="px-4 py-2 bg-violet-600 text-white rounded-lg text-sm font-medium hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {diagnosisLoading ? (
                  <span className="flex items-center gap-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    분석 중...
                  </span>
                ) : (
                  "AI 진단 받기"
                )}
              </button>
            )}
          </div>

          {diagnosisError && (
            <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
              <p className="text-sm text-red-600 dark:text-red-400">{diagnosisError}</p>
            </div>
          )}

          {diagnosis && (
            <div className="space-y-4">
              {/* 종합 진단 */}
              <div className="p-6 bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 rounded-lg">
                <h3 className="text-sm font-semibold text-violet-700 dark:text-violet-300 mb-2">
                  종합 진단
                </h3>
                <p className="text-sm text-violet-900 dark:text-violet-100 leading-relaxed whitespace-pre-line">
                  {diagnosis.overallDiagnosis}
                </p>
              </div>

              {/* 강점/약점/상투어/성장 2x2 그리드 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DiagnosisCard
                  title="강점 분석"
                  content={diagnosis.strengthAnalysis}
                  variant="green"
                />
                <DiagnosisCard
                  title="약점 분석"
                  content={diagnosis.weaknessAnalysis}
                  variant="amber"
                />
                <DiagnosisCard
                  title="상투어 패턴"
                  content={diagnosis.clichePatternAnalysis}
                  variant="blue"
                />
                <DiagnosisCard
                  title="성장 추이"
                  content={diagnosis.growthAnalysis}
                  variant="purple"
                />
              </div>

              {/* 단계별 개선 계획 */}
              {diagnosis.improvementPlan && diagnosis.improvementPlan.length > 0 && (
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">
                    단계별 개선 계획
                  </h3>
                  <div className="space-y-4">
                    {diagnosis.improvementPlan.map((item, i) => (
                      <ImprovementCard key={i} item={item} />
                    ))}
                  </div>
                </div>
              )}

              {/* 리라이팅 예시 */}
              {diagnosis.rewriteExamples && diagnosis.rewriteExamples.length > 0 && (
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">
                    리라이팅 예시
                  </h3>
                  <div className="space-y-4">
                    {diagnosis.rewriteExamples.map((example, i) => (
                      <RewriteCard key={i} example={example} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-4 text-center">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{label}</p>
      <p className="text-lg font-bold text-gray-900 dark:text-white">{value}</p>
    </div>
  );
}

const variantStyles = {
  green: {
    bg: "bg-green-50 dark:bg-green-900/20",
    border: "border-green-200 dark:border-green-800",
    title: "text-green-700 dark:text-green-300",
    text: "text-green-900 dark:text-green-100",
  },
  amber: {
    bg: "bg-amber-50 dark:bg-amber-900/20",
    border: "border-amber-200 dark:border-amber-800",
    title: "text-amber-700 dark:text-amber-300",
    text: "text-amber-900 dark:text-amber-100",
  },
  blue: {
    bg: "bg-blue-50 dark:bg-blue-900/20",
    border: "border-blue-200 dark:border-blue-800",
    title: "text-blue-700 dark:text-blue-300",
    text: "text-blue-900 dark:text-blue-100",
  },
  purple: {
    bg: "bg-purple-50 dark:bg-purple-900/20",
    border: "border-purple-200 dark:border-purple-800",
    title: "text-purple-700 dark:text-purple-300",
    text: "text-purple-900 dark:text-purple-100",
  },
};

function DiagnosisCard({
  title,
  content,
  variant,
}: {
  title: string;
  content: string;
  variant: keyof typeof variantStyles;
}) {
  const styles = variantStyles[variant];
  return (
    <div className={`p-5 ${styles.bg} border ${styles.border} rounded-lg`}>
      <h4 className={`text-sm font-semibold ${styles.title} mb-2`}>{title}</h4>
      <p className={`text-sm ${styles.text} leading-relaxed whitespace-pre-line`}>
        {content}
      </p>
    </div>
  );
}

function ImprovementCard({
  item,
}: {
  item: { priority: number; area: string; currentState: string; targetState: string; actionSteps: string[] };
}) {
  return (
    <div className="border border-gray-200 dark:border-gray-600 rounded-lg p-4">
      <div className="flex items-start gap-3">
        <span className="shrink-0 w-7 h-7 flex items-center justify-center bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 rounded-full text-sm font-bold">
          {item.priority}
        </span>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">
            {item.area}
          </h4>
          <div className="flex items-center gap-2 mb-2 text-xs">
            <span className="px-2 py-1 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded">
              {item.currentState}
            </span>
            <span className="text-gray-400">&rarr;</span>
            <span className="px-2 py-1 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 rounded">
              {item.targetState}
            </span>
          </div>
          <ul className="space-y-1">
            {item.actionSteps.map((step, i) => (
              <li key={i} className="text-xs text-gray-600 dark:text-gray-400 flex items-start gap-1.5">
                <span className="text-violet-500 mt-0.5 shrink-0">&bull;</span>
                {step}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function RewriteCard({
  example,
}: {
  example: { original: string; improved: string; explanation: string };
}) {
  return (
    <div className="border border-gray-200 dark:border-gray-600 rounded-lg p-4 space-y-3">
      <div>
        <span className="text-xs font-medium text-red-500 dark:text-red-400">Before</span>
        <p className="text-sm text-gray-500 dark:text-gray-400 line-through mt-1">
          {example.original}
        </p>
      </div>
      <div>
        <span className="text-xs font-medium text-green-600 dark:text-green-400">After</span>
        <p className="text-sm text-gray-900 dark:text-white font-medium mt-1">
          {example.improved}
        </p>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400 border-t border-gray-100 dark:border-gray-700 pt-2">
        {example.explanation}
      </p>
    </div>
  );
}
