import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Headphones,
  Loader2,
  Lock,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/assets/ui/card";
import { Skeleton } from "@/assets/ui/skeleton";
import { usePartListByType } from "@/assets/hooks/use-user";
import { cn } from "@/assets/lib/utils";
import { api } from "@/assets/lib/api";
import { navigate } from "wouter/use-browser-location";
import type { Part } from "@/assets/types/data-type";
import "../css/ProgressPage.css";

type StudySection = Part & {
  skill: "Reading" | "Listening";
};

type SectionSummary = Record<number, boolean>;

type SectionStatus = "completed" | "in-progress" | "not-started" | "locked";

function groupByPartNumber(sections: StudySection[]) {
  return sections.reduce<Record<number, StudySection[]>>((acc, section) => {
    const key = Number(section.part_number) || 0;
    if (!acc[key]) acc[key] = [];
    acc[key].push(section);
    return acc;
  }, {});
}

function getSectionStatus(section: StudySection, hasAttempt?: boolean) {
  if (section.locked) return "locked" as const;
  return hasAttempt ? "completed" as const : "not-started" as const;
}

function LoadingCard() {
  return (
    <Card className="progress-panel overflow-hidden shadow-sm">
      <CardHeader className="progress-panel-head border-b">
        <div className="flex items-center gap-3">
          <div className="progress-chip flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm">
            <Loader2 className="progress-secondary-text h-5 w-5 animate-spin" />
          </div>
          <div className="space-y-2">
            <div className="h-5 w-40 rounded bg-muted" />
            <div className="h-4 w-56 max-w-full rounded bg-muted" />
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

function compactTitleFromSource(title: string) {
  return title.split(":")[0]?.trim() || title.trim();
}

function getLessonCode(partNumber: number, index: number) {
  return `P${partNumber}-${String(index + 1).padStart(2, "0")}`;
}

const lessonTitleCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function compareLessonTitles(a: StudySection, b: StudySection) {
  return (
    lessonTitleCollator.compare(compactTitleFromSource(a.title), compactTitleFromSource(b.title)) ||
    a.id - b.id
  );
}

export default function ProgressPage() {
  const { data: readingPartList, isLoading: readingLoading } = usePartListByType("Reading");
  const { data: listeningPartList, isLoading: listeningLoading } = usePartListByType("Listening");

  const [readingSummaryMap, setReadingSummaryMap] = useState<SectionSummary>({});
  const [listeningSummaryMap, setListeningSummaryMap] = useState<SectionSummary>({});
  const [readingSummaryLoading, setReadingSummaryLoading] = useState(false);
  const [listeningSummaryLoading, setListeningSummaryLoading] = useState(false);

  const readingSections = useMemo<StudySection[]>(
    () => (Array.isArray(readingPartList?.sections) ? readingPartList.sections : []).map((section) => ({
      ...section,
      skill: "Reading" as const,
    })),
    [readingPartList?.sections]
  );
  const listeningSections = useMemo<StudySection[]>(
    () => (Array.isArray(listeningPartList?.sections) ? listeningPartList.sections : []).map((section) => ({
      ...section,
      skill: "Listening" as const,
    })),
    [listeningPartList?.sections]
  );

  const allSections = useMemo(() => [...readingSections, ...listeningSections], [readingSections, listeningSections]);
  const readingSectionIds = useMemo(() => readingSections.map((section) => section.id), [readingSections]);
  const listeningSectionIds = useMemo(() => listeningSections.map((section) => section.id), [listeningSections]);

  useEffect(() => {
    let cancelled = false;

    if (readingSectionIds.length === 0) {
      setReadingSummaryMap({});
      setReadingSummaryLoading(false);
      return;
    }

    setReadingSummaryLoading(true);
    api.getSectionResultsSummary(readingSectionIds)
      .then((response) => {
        if (cancelled) return;

        const items = Array.isArray(response?.sections) ? response.sections : [];
        const nextSummary: SectionSummary = {};
        for (const item of items) {
          const sectionId = Number((item as any)?.section_id);
          if (!Number.isFinite(sectionId) || sectionId <= 0) continue;
          nextSummary[sectionId] = true;
        }
        setReadingSummaryMap(nextSummary);
      })
      .catch(() => {
        if (cancelled) return;
        setReadingSummaryMap({});
      })
      .finally(() => {
        if (cancelled) return;
        setReadingSummaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [readingSectionIds]);

  useEffect(() => {
    let cancelled = false;

    if (listeningSectionIds.length === 0) {
      setListeningSummaryMap({});
      setListeningSummaryLoading(false);
      return;
    }

    setListeningSummaryLoading(true);
    api.getSectionResultsSummary(listeningSectionIds)
      .then((response) => {
        if (cancelled) return;

        const items = Array.isArray(response?.sections) ? response.sections : [];
        const nextSummary: SectionSummary = {};
        for (const item of items) {
          const sectionId = Number((item as any)?.section_id);
          if (!Number.isFinite(sectionId) || sectionId <= 0) continue;
          nextSummary[sectionId] = true;
        }
        setListeningSummaryMap(nextSummary);
      })
      .catch(() => {
        if (cancelled) return;
        setListeningSummaryMap({});
      })
      .finally(() => {
        if (cancelled) return;
        setListeningSummaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [listeningSectionIds]);

  const readingGroups = useMemo(() => {
    const grouped = groupByPartNumber(readingSections);
    return Object.entries(grouped)
        .map(([partNumber, sections]) => ({
        partNumber: Number(partNumber),
        sections: sections.slice().sort(compareLessonTitles),
      }))
      .sort((a, b) => a.partNumber - b.partNumber);
  }, [readingSections]);

  const listeningGroups = useMemo(() => {
    const grouped = groupByPartNumber(listeningSections);
    return Object.entries(grouped)
        .map(([partNumber, sections]) => ({
        partNumber: Number(partNumber),
        sections: sections.slice().sort(compareLessonTitles),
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
      const summary = section.skill === "Reading" ? readingSummaryMap : listeningSummaryMap;
      const status = getSectionStatus(section, summary[section.id]);

      if (status === "completed") stats.completed += 1;
      if (status === "in-progress") stats.inProgress += 1;
      if (status === "not-started") stats.notStarted += 1;
      if (status === "locked") stats.locked += 1;
    });

    return stats;
  }, [allSections, readingSummaryMap, listeningSummaryMap]);

  const isLoading =
    readingLoading ||
    listeningLoading ||
    readingSummaryLoading ||
    listeningSummaryLoading;

  const overallPercent = Math.min(
    100,
    Math.round(allSections.length > 0 ? (totals.completed / allSections.length) * 100 : 0)
  );

  const legendItems = [
    {
      label: "Completed",
      className: "progress-legend-done",
      iconClassName: "bg-emerald-500 text-white",
      icon: CheckCircle2,
    },
  
    {
      label: "Not Started",
      className: "progress-legend-todo",
      iconClassName: "bg-slate-300 text-white",
      icon: Circle,
    },
    
  ] as const;

  if (isLoading) {
    return (
      <div className="progress-page min-h-screen p-4 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-[1400px]">
          <LoadingCard />
        </div>
      </div>
    );
  }

  const renderSkillSection = (
    skill: "Reading" | "Listening",
    groups: Array<{ partNumber: number; sections: StudySection[] }>,
    accent: "emerald" | "blue"
  ) => {
    const icon = skill === "Reading" ? <BookOpen className="h-7 w-7" /> : <Headphones className="h-7 w-7" />;
    const skillTotal = groups.reduce((sum, group) => sum + group.sections.length, 0);
    const completed = groups.reduce((sum, group) => {
      return (
        sum +
        group.sections.filter((section) => {
          const summary = skill === "Reading" ? readingSummaryMap : listeningSummaryMap;
          return getSectionStatus(section, summary[section.id]) === "completed";
        }).length
      );
    }, 0);

    return (
      <section className="progress-skill-card overflow-hidden">
        <div className={cn("progress-skill-header border-b px-4 py-4 md:px-6", accent === "emerald" ? "progress-skill-header--reading" : "progress-skill-header--listening")}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <div className="progress-skill-icon flex shrink-0 items-center justify-center rounded-full text-white">
                {icon}
              </div>
              <div className="min-w-0">
                <h3 className="progress-skill-title font-black leading-none">{skill}</h3>
                <p className="progress-secondary-text mt-2 text-sm">
                  Test by part, track done and not done
                </p>
              </div>
            </div>

            <div className="progress-parts-badge hidden shrink-0 rounded-2xl border px-4 py-3 text-right sm:block">
              <div className="text-sm font-semibold">{groups.length} Parts</div>
            </div>
          </div>
        </div>

        <div className="progress-skill-body p-4 md:p-6">
          <div className="space-y-4">
          {groups.map((group) => {
            const doneCount = group.sections.filter((section) => {
              const summary = skill === "Reading" ? readingSummaryMap : listeningSummaryMap;
              return getSectionStatus(section, summary[section.id]) === "completed";
            }).length;

            return (
              <div
                key={`${skill}-${group.partNumber}`}
                className="progress-part-group flex flex-col border-b-2 pb-4 last:border-b-0 last:pb-0"
              >
                <div className="progress-part-body">
                  <div className="progress-part-label">
                    <h3 className="progress-part-title font-semibold uppercase">
                      Part {group.partNumber}
                    </h3>
                  </div>

                  <div className="min-w-0">
                    <div className="progress-lesson-grid">
                      {group.sections.map((section, index) => {
                        const summary = skill === "Reading" ? readingSummaryMap : listeningSummaryMap;
                        const status = getSectionStatus(section, summary[section.id]);
                        const compactTitle = compactTitleFromSource(section.title);
                        const lessonCode = compactTitle !== section.title ? compactTitle : getLessonCode(group.partNumber, index);
                        return (
                          <button
                            key={section.id}
                            type="button"
                            onClick={() => navigate(`/practice/${skill.toLowerCase()}?part=${section.part_number}&focusTest=${section.id}`)}
                            onDoubleClick={() => navigate(`/practice/${skill.toLowerCase()}?part=${section.part_number}&focusTest=${section.id}`)}
                            title={section.title}
                            aria-label={`${section.title} - ${status}`}
                            className={"progress-lesson progress-lesson--" + status + " lesson group"}
                          >
                            <div className="progress-lesson-code">
                              {lessonCode}
                            </div>
                            <div className="progress-lesson-icon">
                              {status === "completed" ? (
                                <CheckCircle2 className="h-full w-full text-current" />
                              ) : status === "in-progress" ? (
                                <Circle className="h-full w-full text-current" />
                              ) : status === "locked" ? (
                                <Lock className="h-full w-full text-current" />
                              ) : (
                                <Circle className="h-full w-full text-current" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="progress-secondary-text mt-auto pt-3 text-right text-xs">
                  {doneCount}/{group.sections.length} done
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="progress-page min-h-screen p-4 sm:p-6 lg:p-8">
      <div className="mx-auto w-full max-w-[1400px] space-y-5 sm:space-y-6 lg:space-y-8">
        <div className="progress-overview border p-5 sm:p-6 md:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <p className="progress-eyebrow text-sm font-semibold uppercase tracking-[0.24em]">
                Study Overview
              </p>
              <h1 className="progress-title mt-2 font-black tracking-tight">
                <span className="progress-title-accent">IELTS</span> Progress
              </h1>
              <p className="progress-lead mt-3">
                Track your learning journey across Reading and Listening.
              </p>
            </div>

            <div className="progress-summary-card w-full border p-4 sm:p-5 lg:max-w-[560px]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="progress-card-title text-sm font-semibold">Overall Progress</p>
                  <p className="progress-card-sub text-xs">All sections combined</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center">
                <div className="relative mx-auto flex h-[120px] w-[120px] items-center justify-center">
                  <div
                    className="progress-ring absolute inset-0 rounded-full"
                    style={{
                      background: `conic-gradient(var(--pg-ring) ${overallPercent}%, var(--pg-ring-track) 0)`,
                    }}
                  />
                  <div className="progress-ring-center absolute inset-[12px] rounded-full shadow-inner" />
                  <div className="relative z-10 text-center">
                    <div className="progress-ring-value text-[30px] font-black leading-none">
                      {overallPercent}%
                    </div>
                    <div className="progress-card-sub mt-1 text-[11px] font-semibold uppercase tracking-[0.18em]">
                      Done
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <div className="progress-stat progress-stat--total rounded-2xl px-2 py-3 text-center sm:px-3 sm:py-4">
                    <b className="block text-xl font-black sm:text-2xl">{allSections.length}</b>
                    <span className="text-xs font-medium">Total</span>
                  </div>
                  <div className="progress-stat progress-stat--completed rounded-2xl px-2 py-3 text-center sm:px-3 sm:py-4">
                    <b className="block text-xl font-black sm:text-2xl">{totals.completed}</b>
                    <span className="text-xs font-medium">Completed</span>
                  </div>
                  <div className="progress-stat progress-stat--not-started rounded-2xl px-2 py-3 text-center sm:px-3 sm:py-4">
                    <b className="block text-xl font-black sm:text-2xl">{totals.notStarted + totals.locked}</b>
                    <span className="text-xs font-medium">Not Started</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="progress-legend border px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-2">
            {legendItems.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-center gap-3 px-2 py-1">
                  <span className={cn("flex h-6 w-6 items-center justify-center rounded-md text-[12px]", item.iconClassName)}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className={cn("text-sm font-medium", item.className)}>
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-2 xl:items-start">
          {renderSkillSection("Reading", readingGroups, "emerald")}
          {renderSkillSection("Listening", listeningGroups, "blue")}
        </div>
      </div>
    </div>
  );
}
