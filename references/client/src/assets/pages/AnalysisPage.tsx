import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { LineChart as LineChartIcon, TrendingUp, Award, Calendar, RefreshCw } from "lucide-react";

import { api } from "@/assets/lib/api";
import type { Part } from "@/assets/types/data-type";
import { usePartListByType } from "@/assets/hooks/use-user";

import { Card, CardContent, CardHeader, CardTitle } from "@/assets/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/assets/ui/select";
import { Skeleton } from "@/assets/ui/skeleton";
import { Badge } from "@/assets/ui/badge";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/assets/ui/chart";

type SkillType = "Reading" | "Listening" | "Writing" | "Speaking";
type ChartType = "bar" | "line" | "step";

type ResultAttempt = {
  id: number;
  correctCount: number;
  total: number;
  createdAt?: string | null;
};

type AttemptPoint = {
  date: string;
  score: number;
  detail: string;
  sectionTitle: string;
  correct: number;
  total: number;
};

function safeDateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return format(date, "MM/dd");
}

function safeTooltipLabel(value: unknown) {
  if (typeof value !== "string") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return format(date, "PP p");
}

// Loading skeleton for filters section
function FiltersSkeleton() {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-6 w-16" />
      </div>
    </div>
  );
}

// Loading skeleton for chart section
function ChartSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <Skeleton className="h-4 w-16 mb-2" />
              <Skeleton className="h-8 w-20 mb-1" />
              <Skeleton className="h-3 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Skeleton className="h-[360px] w-full" />
    </div>
  );
}

// Empty state component
function EmptyState({ message, icon: Icon }: { message: string; icon?: any }) {
  const EmptyIcon = Icon || TrendingUp;
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4">
        <EmptyIcon className="w-8 h-8 text-muted-foreground" />
      </div>
      <p className="text-muted-foreground">{message}</p>
    </div>
  );
}

// Processing state component
function ProcessingState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="relative">
        <RefreshCw className="w-12 h-12 text-primary animate-spin" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 bg-background rounded-full" />
        </div>
      </div>
      <p className="text-muted-foreground mt-4">Analyzing your data...</p>
      <p className="text-sm text-muted-foreground mt-1">Please wait while we process your results</p>
    </div>
  );
}

// Summary card component
function SummaryCard({ title, value, subtitle, trend }: { 
  title: string; 
  value: string | number; 
  subtitle?: string; 
  trend?: "up" | "down" | "neutral";
}) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground mb-1">{title}</p>
            <p className="text-2xl font-bold text-primary">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
          </div>
          {trend && (
            <Badge variant={trend === "up" ? "default" : trend === "down" ? "destructive" : "secondary"}>
              {trend === "up" ? "↑" : trend === "down" ? "↓" : "→"}
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function AnalysisPage() {
  const [skill, setSkill] = useState<SkillType>("Reading");
  const [selectedPartNumber, setSelectedPartNumber] = useState<number | null>(null);
  const [chartType, setChartType] = useState<ChartType>("bar");

  const { data: partList, isLoading: partsLoading } = usePartListByType(skill);
  const sections = partList?.sections ?? [];

  useEffect(() => {
    setSelectedPartNumber(null);
  }, [skill]);

  useEffect(() => {
    if (partsLoading) return;
    if (!sections.length) return;
    if (selectedPartNumber !== null) return;
    const firstPart = [...new Set(sections.map((s) => s.part_number))].sort((a, b) => a - b)[0];
    if (typeof firstPart === "number") setSelectedPartNumber(firstPart);
  }, [partsLoading, sections, selectedPartNumber]);

  const partNumbers = useMemo(() => {
    return [...new Set(sections.map((s) => s.part_number))].sort((a, b) => a - b);
  }, [sections]);

  const selectedSections = useMemo(() => {
    if (selectedPartNumber === null) return [];
    return sections.filter((s) => s.part_number === selectedPartNumber);
  }, [sections, selectedPartNumber]);

  const selectedSectionIds = useMemo(() => selectedSections.map((s) => s.id), [selectedSections]);

  const resultQueries = useQueries({
    queries: selectedSectionIds.map((sectionId) => ({
      queryKey: ["resultHistory", sectionId],
      queryFn: async () => {
        const data = await api.getResultHistory(sectionId);
        return Array.isArray(data) ? (data as ResultAttempt[]) : [];
      },
      enabled: !!sectionId,
    })),
  });

  const isResultsLoading = resultQueries.some((q) => q.isLoading);
  const isProcessing = isResultsLoading && selectedSectionIds.length > 0;
  const hasAnyError = resultQueries.some((q) => q.isError);

  const chartConfig: ChartConfig = useMemo(() => {
    return {
      score: {
        label: selectedPartNumber === null ? "Score" : `Part ${selectedPartNumber}`,
        color: "#2563eb",
      },
    };
  }, [selectedPartNumber]);

  const chartData = useMemo(() => {
    const points: AttemptPoint[] = [];

    selectedSections.forEach((section, idx) => {
      const attempts = (resultQueries[idx]?.data ?? []) as ResultAttempt[];
      for (const a of attempts) {
        if (!a.createdAt) continue;
        const total = Number(a.total) || 0;
        const correct = Number(a.correctCount) || 0;
        const score = total > 0 ? Math.round((correct / total) * 100) : 0;
        points.push({
          date: a.createdAt,
          score,
          detail: `${correct}/${total}`,
          sectionTitle: section.title ?? `Section #${section.id}`,
          correct,
          total,
        });
      }
    });

    return points.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [resultQueries, selectedSections]);

  const totalAttempts = chartData.length;
  const yDomain = [0, 100] as const;
  const yLabel = "Correct / Total (%)";

  const summary = useMemo(() => {
    if (!chartData.length) {
      return {
        attempts: 0,
        overallCorrect: 0,
        overallTotal: 0,
        avgPercent: 0,
        bestPercent: 0,
        bestDetail: "0/0",
        lastPercent: 0,
        lastDetail: "0/0",
      };
    }

    const overallCorrect = chartData.reduce((acc, p) => acc + (Number(p.correct) || 0), 0);
    const overallTotal = chartData.reduce((acc, p) => acc + (Number(p.total) || 0), 0);
    const avgPercent =
      overallTotal > 0 ? Math.round((overallCorrect / overallTotal) * 100) : 0;

    const bestPoint = chartData.reduce((best, p) => (p.score > best.score ? p : best), chartData[0]!);
    const lastPoint = chartData[chartData.length - 1]!;

    // Calculate trend
    const previousPoint = chartData.length > 1 ? chartData[chartData.length - 2] : null;
    let trend: "up" | "down" | "neutral" = "neutral";
    if (previousPoint && lastPoint.score !== previousPoint.score) {
      trend = lastPoint.score > previousPoint.score ? "up" : "down";
    }

    return {
      attempts: chartData.length,
      overallCorrect,
      overallTotal,
      avgPercent,
      bestPercent: bestPoint.score,
      bestDetail: bestPoint.detail,
      lastPercent: lastPoint.score,
      lastDetail: lastPoint.detail,
      trend,
    };
  }, [chartData]);

  const renderChart = () => {
    if (hasAnyError) {
      return (
        <EmptyState 
          message="Failed to load results. Please try again." 
          icon={RefreshCw}
        />
      );
    }

    if (partsLoading) {
      return <ChartSkeleton />;
    }

    if (selectedPartNumber === null) {
      return (
        <EmptyState 
          message="Select a part to see the chart." 
          icon={TrendingUp}
        />
      );
    }

    if (isProcessing) {
      return <ProcessingState />;
    }

    if (chartData.length === 0) {
      return (
        <EmptyState 
          message="No attempts yet for the selected parts." 
          icon={Calendar}
        />
      );
    }

    return (
      <div className="space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SummaryCard
            title="Total Attempts"
            value={summary.attempts}
            subtitle={`${selectedSections.length} section${selectedSections.length !== 1 ? 's' : ''}`}
          />
          <SummaryCard
            title="Average Score"
            value={`${summary.avgPercent}%`}
            subtitle={`${summary.overallCorrect}/${summary.overallTotal} correct`}
            trend={summary.trend}
          />
          <SummaryCard
            title="Best Score"
            value={`${summary.bestPercent}%`}
            subtitle={summary.bestDetail}
          />
          <SummaryCard
            title="Latest Score"
            value={`${summary.lastPercent}%`}
            subtitle={summary.lastDetail}
          />
        </div>

        {/* Chart */}
        <div className="bg-muted/5 rounded-lg p-4">
          <ChartContainer className="h-[360px] w-full" config={chartConfig}>
            {chartType === "bar" ? (
              <BarChart data={chartData} margin={{ left: 8, right: 8, top: 10, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={20}
                  tickFormatter={(v) => (typeof v === "string" ? safeDateLabel(v) : "")}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  domain={yDomain as unknown as [number, number]}
                  tickFormatter={(value) => `${value}%`}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(label) => safeTooltipLabel(label)}
                      formatter={(value, name, item) => {
                        const detail =
                          item?.payload && typeof item.payload.detail === "string"
                            ? String(item.payload.detail)
                            : undefined;
                        const sectionTitle =
                          item?.payload && typeof item.payload.sectionTitle === "string"
                            ? String(item.payload.sectionTitle)
                            : undefined;
                        return (
                          <div className="flex flex-1 justify-between leading-none">
                            <div className="grid gap-1">
                              <span className="text-muted-foreground">{name}</span>
                              {sectionTitle ? (
                                <span className="text-xs text-muted-foreground truncate max-w-[220px]">
                                  {sectionTitle}
                                </span>
                              ) : null}
                              {detail ? (
                                <span className="text-xs text-muted-foreground">{detail}</span>
                              ) : null}
                            </div>
                            <span className="font-mono font-medium tabular-nums text-foreground">
                              {value}%
                            </span>
                          </div>
                        );
                      }}
                    />
                  }
                />
                <Bar dataKey="score" fill="var(--color-score)" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : (
              <LineChart data={chartData} margin={{ left: 8, right: 8, top: 10, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={20}
                  tickFormatter={(v) => (typeof v === "string" ? safeDateLabel(v) : "")}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  domain={yDomain as unknown as [number, number]}
                  tickFormatter={(value) => `${value}%`}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(label) => safeTooltipLabel(label)}
                      formatter={(value, name, item) => {
                        const detail =
                          item?.payload && typeof item.payload.detail === "string"
                            ? String(item.payload.detail)
                            : undefined;
                        const sectionTitle =
                          item?.payload && typeof item.payload.sectionTitle === "string"
                            ? String(item.payload.sectionTitle)
                            : undefined;
                        return (
                          <div className="flex flex-1 justify-between leading-none">
                            <div className="grid gap-1">
                              <span className="text-muted-foreground">{name}</span>
                              {sectionTitle ? (
                                <span className="text-xs text-muted-foreground truncate max-w-[220px]">
                                  {sectionTitle}
                                </span>
                              ) : null}
                              {detail ? (
                                <span className="text-xs text-muted-foreground">{detail}</span>
                              ) : null}
                            </div>
                            <span className="font-mono font-medium tabular-nums text-foreground">
                              {value}%
                            </span>
                          </div>
                        );
                      }}
                    />
                  }
                />
                <Line
                  dataKey="score"
                  type={chartType === "step" ? "stepAfter" : "monotone"}
                  stroke="var(--color-score)"
                  strokeWidth={2}
                  dot={{ r: 4, fill: "var(--color-score)" }}
                  activeDot={{ r: 6, strokeWidth: 2 }}
                />
              </LineChart>
            )}
          </ChartContainer>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/20">
      <div className="container mx-auto px-4 py-6 md:py-8 lg:py-12">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center space-y-3 sm:space-y-0 sm:space-x-4 mb-4">
            <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center shadow-sm">
              <LineChartIcon className="text-primary" size={24} />
            </div>
            <div>
              <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                Analysis
              </h1>
              <p className="text-muted-foreground mt-1">Track your scores over time by part</p>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          {/* Filters Section */}
          <div className="lg:col-span-3">
            <Card className="sticky top-6">
              <CardHeader>
              <CardTitle className="text-lg font-semibold text-slate-700">Filters</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {partsLoading ? (
                  <FiltersSkeleton />
                ) : (
                  <>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-muted-foreground">Skill</label>
                      <Select value={skill} onValueChange={(v) => setSkill(v as SkillType)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select skill" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Reading">Reading</SelectItem>
                          <SelectItem value="Listening">Listening</SelectItem>
                          <SelectItem value="Writing">Writing</SelectItem>
                          <SelectItem value="Speaking">Speaking</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-muted-foreground">Part</label>
                      <Select
                        value={selectedPartNumber === null ? "" : String(selectedPartNumber)}
                        onValueChange={(v) => setSelectedPartNumber(v ? Number(v) : null)}
                        disabled={partNumbers.length === 0}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select part" />
                        </SelectTrigger>
                        <SelectContent>
                          {partNumbers.map((n) => (
                            <SelectItem key={n} value={String(n)}>
                              Part {n}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-medium text-muted-foreground">Chart Type</label>
                      <Select value={chartType} onValueChange={(v) => setChartType(v as ChartType)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select chart type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="line">Line Chart</SelectItem>
                          <SelectItem value="bar">Bar Chart</SelectItem>
                          <SelectItem value="step">Step Chart</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="pt-4 border-t">
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Included Tests:</span>
                          <span className="font-medium text-primary">{selectedSections.length}</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Total Attempts:</span>
                          <span className="font-medium text-primary">{totalAttempts}</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Chart Section */}
          <div className="lg:col-span-9">
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <CardTitle className="text-lg font-semibold text-slate-700">Score Trend Analysis</CardTitle>
                  <Badge variant="outline" className="text-xs">
                    {yLabel}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {renderChart()}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
