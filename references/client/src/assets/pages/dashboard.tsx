import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Trophy, BookOpen, Headphones, CheckCircle2, Circle, Lock, Loader2, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/assets/ui/card";
import { me, usePartListByType, useStats } from "@/assets/hooks/use-user";
import PracticeCard from "@/assets/practice/practice-card";
import { PracticeType } from "@/assets/practice/practice-card";
import TestItem from "@/assets/practice/test-item";
import { Skeleton } from "@/assets/ui/skeleton";
import { useLocation } from "wouter";
import { averageScores, calPercentage, cn } from "@/assets/lib/utils";
import { api } from "@/assets/lib/api";
import type { Part } from "@/assets/types/data-type";

interface StatsCalculated {
  averageScore: number;
  percentageReadingProgres: number;
  percentageListeningProgres: number;
};

type StudyStatus = "completed" | "in-progress" | "not-started" | "locked";

type SectionSummary = {
  correctCount: number;
  total: number;
};

type StudySection = Part & {
  skill: "Reading" | "Listening";
};

const statusMeta: Record<
  StudyStatus,
  { label: string; icon: typeof CheckCircle2; className: string; badgeClassName: string }
> = {
  completed: {
    label: "Completed",
    icon: CheckCircle2,
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    badgeClassName: "bg-emerald-600 text-white",
  },
  "in-progress": {
    label: "In Progress",
    icon: Circle,
    className: "border-blue-200 bg-blue-50 text-blue-700",
    badgeClassName: "bg-blue-600 text-white",
  },
  "not-started": {
    label: "Not Started",
    icon: Circle,
    className: "border-slate-200 bg-slate-50 text-slate-500",
    badgeClassName: "bg-slate-500 text-white",
  },
  locked: {
    label: "Locked",
    icon: Lock,
    className: "border-slate-200 bg-slate-100 text-slate-400",
    badgeClassName: "bg-slate-400 text-white",
  },
};

function groupByPartNumber(sections: StudySection[]) {
  return sections.reduce<Record<number, StudySection[]>>((acc, section) => {
    const key = Number(section.part_number) || 0;
    if (!acc[key]) acc[key] = [];
    acc[key].push(section);
    return acc;
  }, {});
}

function getSectionStatus(section: StudySection, summary?: SectionSummary): StudyStatus {
  if (section.locked) return "locked";
  if (!summary || summary.total <= 0) return "not-started";
  if ((summary.correctCount || 0) >= summary.total) return "completed";
  return "in-progress";
}

function StudyStatusPill({ status }: { status: StudyStatus }) {
  const meta = statusMeta[status];
  const Icon = meta.icon;

  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", meta.className)}>
      <Icon className="h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}

function StudyTrackCard() {
  const [, setLocation] = useLocation();
  const { data: readingPartList } = usePartListByType("Reading");
  const { data: listeningPartList } = usePartListByType("Listening");

  const readingSections = (readingPartList?.sections ?? []).map((section) => ({
    ...section,
    skill: "Reading" as const,
  }));
  const listeningSections = (listeningPartList?.sections ?? []).map((section) => ({
    ...section,
    skill: "Listening" as const,
  }));

  const allSections = useMemo(
    () => [...readingSections, ...listeningSections].filter((section) => section.id > 0),
    [readingPartList?.sections, listeningPartList?.sections]
  );

  const sectionIds = useMemo(
    () => allSections.map((section) => section.id),
    [allSections]
  );

  const { data: summaryResponse, isLoading: summaryLoading } = useQuery({
    queryKey: ["study-track-summary", sectionIds],
    queryFn: async () => {
      if (sectionIds.length === 0) return { sections: [] as Array<{ section_id: number; correctCount: number; total: number }> };
      return api.getSectionResultsSummary(sectionIds);
    },
    enabled: sectionIds.length > 0,
    staleTime: 60 * 1000,
  });

  const summaryMap = useMemo(() => {
    const sections = Array.isArray(summaryResponse?.sections) ? summaryResponse.sections : [];
    return sections.reduce<Record<number, SectionSummary>>((acc, item) => {
      const sectionId = Number((item as any)?.section_id);
      if (!Number.isFinite(sectionId) || sectionId <= 0) return acc;

      acc[sectionId] = {
        correctCount: Number((item as any)?.correctCount) || 0,
        total: Number((item as any)?.total) || 0,
      };
      return acc;
    }, {});
  }, [summaryResponse]);

  const readingGroups = useMemo(() => {
    const grouped = groupByPartNumber(readingSections);
    return Object.entries(grouped)
      .map(([partNumber, sections]) => ({
        partNumber: Number(partNumber),
        sections: sections.sort((a, b) => a.id - b.id),
      }))
      .sort((a, b) => a.partNumber - b.partNumber);
  }, [readingSections]);

  const listeningGroups = useMemo(() => {
    const grouped = groupByPartNumber(listeningSections);
    return Object.entries(grouped)
      .map(([partNumber, sections]) => ({
        partNumber: Number(partNumber),
        sections: sections.sort((a, b) => a.id - b.id),
      }))
      .sort((a, b) => a.partNumber - b.partNumber);
  }, [listeningSections]);

  const totals = useMemo(() => {
    const stats = {
      completed: 0,
      inProgress: 0,
      notStarted: 0,
      locked: 0,
    };

    allSections.forEach((section) => {
      const status = getSectionStatus(section, summaryMap[section.id]);
      if (status === "completed") stats.completed += 1;
      if (status === "in-progress") stats.inProgress += 1;
      if (status === "not-started") stats.notStarted += 1;
      if (status === "locked") stats.locked += 1;
    });

    return stats;
  }, [allSections, summaryMap]);

  const renderSkillCard = (
    skill: "Reading" | "Listening",
    icon: ReactNode,
    accent: string,
    groups: Array<{ partNumber: number; sections: StudySection[] }>
  ) => {
    const partsCount = groups.length;
    const skillTotal = groups.reduce((sum, group) => sum + group.sections.length, 0);

    return (
      <section className={cn("rounded-[28px] border p-5 md:p-6", accent)}>
        <div className="mb-5 flex flex-col gap-4 border-b border-white/70 pb-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/90 shadow-sm", skill === "Reading" ? "text-emerald-600" : "text-blue-600")}>
              {icon}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">{skill} Study Track</p>
              <h3 className="mt-1 text-2xl font-bold text-slate-900">{skill}</h3>
              <p className="mt-1 text-sm text-slate-600">
                {partsCount} parts, {skillTotal} tests tracked
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["completed", "in-progress", "not-started", "locked"] as StudyStatus[]).map((status) => (
              <StudyStatusPill key={status} status={status} />
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {groups.map((group) => (
            <div key={`${skill}-${group.partNumber}`} className="rounded-3xl border border-white/80 bg-white/80 p-4 shadow-[0_10px_30px_rgba(15,23,42,0.05)]">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-base font-bold text-slate-900">Part {group.partNumber}</p>
                  <p className="text-sm text-slate-500">{group.sections.length} section{group.sections.length > 1 ? "s" : ""}</p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {group.sections.map((section) => {
                  const status = getSectionStatus(section, summaryMap[section.id]);
                  const meta = statusMeta[status];
                  const score = summaryMap[section.id];
                  const percentage = score && score.total > 0 ? Math.round((score.correctCount / score.total) * 100) : 0;

                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setLocation(`/practice/${skill.toLowerCase()}/${section.part_number}/${section.id}`)}
                      className={cn(
                        "group flex min-h-[104px] flex-col justify-between rounded-[22px] border p-4 text-left transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg",
                        "focus:outline-none focus:ring-2 focus:ring-offset-2",
                        meta.className
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">{skill}</p>
                          <h4 className="mt-1 text-lg font-bold leading-tight">{section.title}</h4>
                        </div>
                        <div className={cn("rounded-2xl px-2.5 py-1 text-[11px] font-semibold", meta.badgeClassName)}>
                          {meta.label}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {status === "completed" ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          ) : status === "in-progress" ? (
                            <Circle className="h-5 w-5 text-blue-600" />
                          ) : status === "locked" ? (
                            <Lock className="h-5 w-5 text-slate-400" />
                          ) : (
                            <Circle className="h-5 w-5 text-slate-400" />
                          )}
                          <span className="text-sm font-medium text-slate-700">
                            {status === "completed" ? `${percentage}% done` : status === "in-progress" ? "Working on it" : status === "locked" ? "Locked" : "Ready to start"}
                          </span>
                        </div>

                        <ArrowRight className="h-4 w-4 opacity-40 transition-transform duration-300 group-hover:translate-x-1 group-hover:opacity-100" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };

  if (summaryLoading || !readingPartList || !listeningPartList) {
    return (
      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm">
              <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
            </div>
            <div>
              <div className="h-5 w-40 rounded bg-slate-200" />
              <div className="mt-2 h-4 w-56 rounded bg-slate-200" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-6">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-56 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden border-slate-200 bg-white shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
      <CardHeader className="border-b border-slate-100 bg-[linear-gradient(180deg,rgba(248,250,252,0.95),rgba(255,255,255,0.98))]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
              Study Track
            </div>
            <div>
              <h2 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">
                IELTS Study Track
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
                Follow your Reading and Listening progress by part, and jump back into any test section with one click.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Completed", value: totals.completed, className: "bg-emerald-50 text-emerald-700" },
              { label: "In Progress", value: totals.inProgress, className: "bg-blue-50 text-blue-700" },
              { label: "Not Started", value: totals.notStarted, className: "bg-slate-50 text-slate-600" },
              { label: "Locked", value: totals.locked, className: "bg-slate-100 text-slate-500" },
            ].map((item) => (
              <div key={item.label} className={cn("rounded-2xl border px-4 py-3 text-center shadow-sm", item.className)}>
                <div className="text-2xl font-black">{item.value}</div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em]">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 p-5 sm:p-6">
        <div className="rounded-[28px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-semibold text-slate-800">Legend:</span>
            {(["completed", "in-progress", "not-started", "locked"] as StudyStatus[]).map((status) => (
              <StudyStatusPill key={`legend-${status}`} status={status} />
            ))}
          </div>

          <div className="space-y-5">
            {renderSkillCard(
              "Reading",
              <BookOpen className="h-7 w-7" />,
              "bg-gradient-to-br from-emerald-50 to-emerald-100",
              readingGroups
            )}

            {renderSkillCard(
              "Listening",
              <Headphones className="h-7 w-7" />,
              "bg-gradient-to-br from-blue-50 to-sky-100",
              listeningGroups
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { data: user, isLoading: userLoading} = me();
  const [, setLocation] = useLocation();
  const { data: stats, isLoading: statsLoading } = useStats();

  const handleViewAll = (practiceType: PracticeType) => {
    if (practiceType === PracticeType.READING) {
      setLocation('/reading');
    } else if (practiceType === PracticeType.LISTENING) {
      setLocation('/listening');
    }
  };

  if (userLoading || statsLoading) {
    return (
      <div className="p-8">
        <div className="space-y-6">
          <Skeleton className="h-20 w-full" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const statsCalculated: StatsCalculated  = {
    averageScore: stats? averageScores(stats.latest_listening_score, stats.latest_reading_score) : 0,
    percentageReadingProgres: stats? calPercentage(stats.total_reading_completed, 1000) : 0,
    percentageListeningProgres: stats? calPercentage(stats.total_listening_completed, 1000) : 0,
  };

  return (
    <div className="p-8">
      {/* Welcome Section */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-primary mb-2">
          Welcome back, {user?.firstName}! 👋
        </h1>
        <p className="text-secondary">
          Ready to continue your IELTS preparation? Let's keep building your skills.
        </p>
      </div>

      {/* Progress Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-green-light rounded-lg flex items-center justify-center">
                <Trophy className="text-primary-green" size={20} />
              </div>
              <span className="text-2xl font-bold text-primary">
                {statsCalculated.averageScore}
              </span>
            </div>
            <h3 className="font-medium text-primary text-left">Overall Score</h3>
            <p className="text-sm text-secondary">Average across all skills</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-blue-50 rounded-lg flex items-center justify-center">
                <BookOpen className="text-blue-500" size={20} />
              </div>
              <span className="text-2xl font-bold text-primary">
                {stats?.latest_reading_score || 0}
              </span>
            </div>
            <h3 className="font-medium text-primary text-left">Reading Score</h3>
            <p className="text-sm text-secondary">Latest assessment</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="w-12 h-12 bg-purple-50 rounded-lg flex items-center justify-center">
                <Headphones className="text-purple-500" size={20} />
              </div>
              <span className="text-2xl font-bold text-primary">
                {stats?.latest_listening_score || 0}
              </span>
            </div>
            <h3 className="font-medium text-primary text-left">Listening Score</h3>
            <p className="text-sm text-secondary">Latest assessment</p>
          </CardContent>
        </Card>
      </div>

      {/* Practice Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        {/* Reading Practice */}
        <PracticeCard
          title="Reading Practice"
          description="Improve your comprehension skills"
          practiceType={PracticeType.READING}
          icon={<BookOpen className="text-blue-500" size={20} />}
          progress={statsCalculated.percentageReadingProgres}
          progressLabel={`${statsCalculated.percentageReadingProgres}%`}
          bgColor="bg-blue-50"
          textColor="text-blue-500"
          onViewAll={() => handleViewAll(PracticeType.READING)}
          viewAllText="View All Reading Tests" children={undefined}        >
          {/* {readingTests?.slice(0, 3).map((test: any) => (
            <TestItem
              key={test.id}
              title={test.title}
              duration={test.duration}
              question={test.question}
              lastScore={test.lastScore}
              onStart={() => console.log(`Start test ${test.id}`)}
            />
          ))} */}
        </PracticeCard>

        {/* Listening Practice */}
        <PracticeCard
          title="Listening Practice"
          description="Enhance your listening comprehension"
          practiceType={PracticeType.LISTENING}
          icon={<Headphones className="text-purple-500" size={20} />}
          progress={statsCalculated.percentageListeningProgres}
          progressLabel={`${statsCalculated.percentageListeningProgres}%`}
          bgColor="bg-purple-50"
          textColor="text-purple-500"
          onViewAll={() => handleViewAll(PracticeType.LISTENING)}
          viewAllText="View All Listening Tests" children={undefined}        >
          {/* {listeningTests?.slice(0, 3).map((test: any) => (
            <TestItem
              key={test.id}
              title={test.title}
              duration={test.duration}
              question={test.question}
              lastScore={test.lastScore}
              onStart={() => console.log(`Start test ${test.id}`)}
            />
          ))} */}
        </PracticeCard>
      </div>

      <div className="mb-8">
        <StudyTrackCard />
      </div>
    </div>
  );
}
