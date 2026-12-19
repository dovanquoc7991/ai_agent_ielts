import React, { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/assets/ui/card";
import { Button } from "@/assets/ui/button";
import { Skeleton } from "@/assets/ui/skeleton";
import { useAuth } from "@/assets/hooks/use-auth";
import { me } from "@/assets/hooks/use-user";
import { api } from "@/assets/lib/api";
import { apiRequest } from "@/assets/lib/queryClient";
import { navigate } from "wouter/use-browser-location";
import "../css/Home.css";
import { Check, ImagePlus, Loader2, Pencil, RotateCcw } from "lucide-react";
import {
  FaArrowRight,
  FaBook,
  FaCalendarAlt,
  FaFileAlt,
  FaHeadphones,
  FaMicrophone,
  FaPen,
} from "react-icons/fa";

const HOME_SHORTCUTS = [
  { label: "Listening", path: "/practice/listening", icon: FaHeadphones, accent: "text-emerald-500", bar: "bg-emerald-300" },
  { label: "Reading", path: "/practice/reading", icon: FaBook, accent: "text-blue-500", bar: "bg-blue-300" },
  { label: "Writing", path: "/practice/writing", icon: FaPen, accent: "text-violet-500", bar: "bg-violet-300" },
  { label: "Speaking", path: "/practice/speaking", icon: FaMicrophone, accent: "text-emerald-500", bar: "bg-emerald-300" },
  { label: "Full Tests", path: "/practice/full-test", icon: FaFileAlt, accent: "text-blue-500", bar: "bg-blue-300" },
  { label: "Flashcards", path: "/flashcards", icon: FaBook, accent: "text-emerald-500", bar: "bg-emerald-300" },
] as const;

type SectionItem = {
  id: number;
  title: string;
  part_number: number;
  created_at: string;
};

type FullTestItem = {
  id: number;
  title: string;
  created_at: string;
  parts_count: number;
  type: "Reading" | "Listening";
};

type PostItem = {
  id: number;
  title: string;
  description: string;
  type: "rl" | "ws" | "reading" | "listening" | "writing" | "speaking";
  created_at: string;
};

type Skill = "Reading" | "Listening" | "Writing" | "Speaking";

type SinglePartCardItem = {
  id: string;
  skill: Skill;
  title: string;
  partNumber: number;
  createdAt: string;
};

type FullTestCardItem = {
  id: string;
  type: "Reading" | "Listening";
  title: string;
  partsCount: number;
  createdAt: string;
};

type VisitPoint = {
  date: string;
  count: number;
};

type HomeVisitsResponse = {
  series: VisitPoint[];
  total_visits: number;
  today_visits: number;
};

type HomeSettings = {
  backgroundImageUrl: string;
  sidebarLabels: string[];
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));

const formatShortDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));

const getMaxVisitCount = (series: VisitPoint[]) => Math.max(...series.map((point) => point.count), 1);

const getSkillMeta = (skill: Skill) => {
  switch (skill) {
    case "Reading":
      return { label: "Reading", bg: "bg-blue-100", fg: "text-blue-800", icon: FaBook };
    case "Listening":
      return { label: "Listening", bg: "bg-emerald-100", fg: "text-emerald-800", icon: FaHeadphones };
    case "Writing":
      return { label: "Writing", bg: "bg-amber-100", fg: "text-amber-800", icon: FaFileAlt };
    case "Speaking":
      return { label: "Speaking", bg: "bg-fuchsia-100", fg: "text-fuchsia-800", icon: FaMicrophone };
    default:
      return { label: skill, bg: "bg-slate-100", fg: "text-slate-800", icon: FaFileAlt };
  }
};

const getFullTestMeta = (type: "Reading" | "Listening") => {
  if (type === "Reading") {
    return { label: "Full Reading", bg: "bg-blue-100", fg: "text-blue-800", icon: FaBook };
  }
  return { label: "Full Listening", bg: "bg-emerald-100", fg: "text-emerald-800", icon: FaHeadphones };
};

const getOverviewTheme = (type: PostItem["type"]) => {
  const lower = type.toLowerCase();

  if (lower === "listening") return "sky";
  if (lower === "writing" || lower === "ws") return "emerald";
  if (lower === "speaking") return "slate";
  return "sky";
};

function SectionShell({
  eyebrow,
  title,
  description,
  children,
  className = "",
  tone = "white",
}: {
  eyebrow: string;
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  tone?: "white" | "sky" | "mint" | "cream" | "lavender";
}) {
  const toneClasses = {
    white: "bg-white",
    sky: "bg-gradient-to-br from-sky-50/70 via-white to-sky-100/50",
    mint: "bg-gradient-to-br from-emerald-50/70 via-white to-emerald-100/50",
    cream: "bg-gradient-to-br from-amber-50/70 via-white to-orange-100/50",
    lavender: "bg-gradient-to-br from-fuchsia-50/70 via-white to-purple-100/50",
  }[tone];

  return (
    <Card className={`overflow-hidden rounded-[30px] border border-slate-200/80 shadow-[0_14px_40px_rgba(15,23,42,0.06)] ${toneClasses} ${className}`}>
      <div className="border-b border-slate-100/90 px-6 py-6 md:px-7">
        <div className="grid grid-cols-[auto,1fr] items-start gap-3 md:gap-4">
          <div className="h-10 w-1.5 rounded-full bg-gradient-to-b from-indigo-500 to-sky-300" />
          <div className="min-w-0">
            <div className="flex flex-col gap-2">
              <div className="inline-flex w-fit self-start rounded-full border border-sky-100 bg-sky-50/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-sky-700 shadow-sm">
                {eyebrow}
              </div>
              {title && (
                <h2 className="max-w-2xl text-[1.45rem] font-medium leading-tight tracking-tight text-slate-800 md:text-[1.8rem]">
                  {title}
                </h2>
              )}
            </div>
            {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 md:text-[15px]">{description}</p>}
          </div>
        </div>
      </div>
      <div className="px-6 py-6 md:px-7">{children}</div>
    </Card>
  );
}

function VisitChartSkeleton() {
  return (
    <div className="overflow-x-auto">
      <div className="relative mx-auto w-full max-w-[570px] overflow-hidden rounded-[28px] border border-slate-200 bg-white px-4 py-3 shadow-[0_12px_40px_rgba(15,23,42,0.05)]">
        <div className="mb-2 flex items-center justify-between px-2">
          <div className="space-y-2">
            <Skeleton className="h-2.5 w-28 rounded-full" />
            <Skeleton className="h-2 w-20 rounded-full" />
          </div>
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>

        <div className="grid gap-3 md:grid-cols-[170px_minmax(0,1fr)] md:items-stretch">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-1 xl:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]"
              >
                <Skeleton className="h-4 w-12 rounded-full" />
                <Skeleton className="mt-3 h-7 w-10 rounded-full" />
              </div>
            ))}
          </div>

          <div className="rounded-[24px] border border-slate-100 bg-gradient-to-b from-slate-50 to-white p-3">
            <div className="mb-3 flex items-center justify-between gap-3 px-1">
              <Skeleton className="h-3 w-32 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="relative h-[180px] overflow-hidden rounded-2xl border border-slate-100 bg-[linear-gradient(180deg,rgba(248,250,252,0.95),rgba(255,255,255,0.98))]">
              <div className="absolute inset-0 animate-pulse bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.55)_50%,transparent_100%)]" />
              <div className="absolute inset-0 px-3 py-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="absolute left-3 right-3 h-px border-t border-dashed border-slate-200/90"
                    style={{ top: `${20 + index * 26}%` }}
                  />
                ))}

                <div className="absolute inset-x-5 bottom-5 flex items-end gap-3">
                  {Array.from({ length: 10 }).map((_, index) => (
                    <div key={index} className="flex flex-1 items-end justify-center">
                      <div
                        className="w-2 rounded-full bg-gradient-to-t from-lime-300 via-lime-400 to-emerald-400 opacity-75"
                        style={{ height: `${12 + (index % 4) * 10}px` }}
                      />
                    </div>
                  ))}
                </div>

                <div className="absolute left-5 right-5 top-[52%] flex items-center justify-between opacity-70">
                  <Skeleton className="h-2 w-2 rounded-full" />
                  <Skeleton className="h-2 w-2 rounded-full" />
                  <Skeleton className="h-2 w-2 rounded-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const Home: React.FC<{ isAdminEditMode?: boolean }> = ({ isAdminEditMode = false }) => {
  const { isAuthenticated } = useAuth();
  const { data: user } = me();
  const queryClient = useQueryClient();
  const [hoveredVisitIndex, setHoveredVisitIndex] = useState<number | null>(null);
  const [isHomeEditing, setIsHomeEditing] = useState(false);
  const [isHomeUploading, setIsHomeUploading] = useState(false);
  const [homeUploadError, setHomeUploadError] = useState("");
  const homeImageInputRef = useRef<HTMLInputElement>(null);
  const [homeSettings, setHomeSettings] = useState<HomeSettings>({
    backgroundImageUrl: "",
    sidebarLabels: [],
  });
  const [homeDraftSettings, setHomeDraftSettings] = useState<HomeSettings>({
    backgroundImageUrl: "",
    sidebarLabels: [],
  });

  const { data: savedHomeSettings } = useQuery<HomeSettings>({
    queryKey: [api.getHomeSettings()],
    queryFn: () => apiRequest("GET", api.getHomeSettings()),
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!savedHomeSettings) return;
    setHomeSettings((current) => ({
      backgroundImageUrl: savedHomeSettings.backgroundImageUrl || current.backgroundImageUrl,
      sidebarLabels: savedHomeSettings.sidebarLabels || current.sidebarLabels,
    }));
    setHomeDraftSettings({
      backgroundImageUrl: savedHomeSettings.backgroundImageUrl || "",
      sidebarLabels: savedHomeSettings.sidebarLabels || [],
    });
  }, [savedHomeSettings]);

  const saveHomeSettings = useMutation({
    mutationFn: (payload: HomeSettings) => api.updateHomeSettings(payload),
    onSuccess: (data: HomeSettings) => {
      setHomeSettings(data);
      setHomeDraftSettings(data);
      queryClient.setQueryData([api.getHomeSettings()], data);
      setIsHomeEditing(false);
    },
  });

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!isAdminEditMode) {
      setIsHomeEditing(false);
      setHomeDraftSettings(homeSettings);
      setHomeUploadError("");
    }
  }, [isAdminEditMode]);

  const handleHomeImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setHomeUploadError("Please choose an image up to 5MB.");
      return;
    }

    setHomeUploadError("");
    setIsHomeUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const data = await api.uploadImage(formData);
      setHomeDraftSettings((current) => ({ ...current, backgroundImageUrl: data.url }));
    } catch {
      setHomeUploadError("Could not upload the image. Please try again.");
    } finally {
      setIsHomeUploading(false);
    }
  };

  const { data: readingParts, isLoading: isReadingLoading } = useQuery<{ sections: SectionItem[] }>({
    queryKey: [api.getReadingPartListByType()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: listeningParts, isLoading: isListeningLoading } = useQuery<{ sections: SectionItem[] }>({
    queryKey: [api.getListeningPartListByType()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: writingParts, isLoading: isWritingLoading } = useQuery<{ sections: SectionItem[] }>({
    queryKey: [api.getWritingPartListByType()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: speakingParts, isLoading: isSpeakingLoading } = useQuery<{ sections: SectionItem[] }>({
    queryKey: [api.getSpeakingPartListByType()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: fullReadingTests, isLoading: isFullReadingLoading } = useQuery<{ full_tests: FullTestItem[] }>({
    queryKey: [api.getFullReadingTests()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: fullListeningTests, isLoading: isFullListeningLoading } = useQuery<{ full_tests: FullTestItem[] }>({
    queryKey: [api.getFullListeningTests()],
    enabled: false,
    refetchOnMount: "always",
  });

  const { data: posts, isLoading: isPostsLoading } = useQuery<PostItem[]>({
    // Keep the same query key as PostListPage/CreatePostPage so mutations
    // invalidate and refresh this cached post list as well.
    queryKey: ["posts"],
    queryFn: () => {
      const token = sessionStorage.getItem("auth_token") || localStorage.getItem("auth_token");
      return apiRequest("GET", api.getPosts(), undefined, token);
    },
    enabled: isAuthenticated,
    refetchOnMount: "always",
  });

  const { data: visitData, isLoading: isVisitLoading } = useQuery<HomeVisitsResponse>({
    queryKey: [api.getHomeVisits()],
    enabled: isAuthenticated,
    refetchOnMount: "always",
  });


  const singlePartCards = useMemo<Record<Skill, SinglePartCardItem[]>>(() => {
    const mapSections = (sections: SectionItem[] | undefined, skill: Skill) =>
      (sections || []).map((section) => ({
        id: `${skill.toLowerCase()}-${section.id}`,
        skill,
        title: section.title?.trim() || `${skill} Part ${section.part_number}`,
        partNumber: section.part_number || 1,
        createdAt: section.created_at,
      }));

    const grouped = {
      Reading: mapSections(readingParts?.sections, "Reading"),
      Listening: mapSections(listeningParts?.sections, "Listening"),
      Writing: mapSections(writingParts?.sections, "Writing"),
      Speaking: mapSections(speakingParts?.sections, "Speaking"),
    } satisfies Record<Skill, SinglePartCardItem[]>;

    (Object.keys(grouped) as Skill[]).forEach((skill) => {
      grouped[skill] = grouped[skill]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 2);
    });

    return grouped;
  }, [listeningParts?.sections, readingParts?.sections, speakingParts?.sections, writingParts?.sections]);

  const fullTestCards = useMemo<Record<"Reading" | "Listening", FullTestCardItem[]>>(() => {
    const mapTests = (tests: FullTestItem[] | undefined, type: "Reading" | "Listening") =>
      (tests || []).map((test) => ({
        id: `full-${type.toLowerCase()}-${test.id}`,
        type,
        title: test.title?.trim() || `Full ${type} Test`,
        partsCount: test.parts_count || 0,
        createdAt: test.created_at,
      }));

    const grouped = {
      Reading: mapTests(fullReadingTests?.full_tests, "Reading"),
      Listening: mapTests(fullListeningTests?.full_tests, "Listening"),
    } satisfies Record<"Reading" | "Listening", FullTestCardItem[]>;

    grouped.Reading = grouped.Reading
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 2);
    grouped.Listening = grouped.Listening
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 2);

    return grouped;
  }, [fullListeningTests?.full_tests, fullReadingTests?.full_tests]);

  const recentPosts = useMemo(() => (posts || []).slice(0, 2), [posts]);

  const visitSeries = useMemo<VisitPoint[]>(() => visitData?.series ?? [], [visitData?.series]);

  const totalVisits = visitData?.total_visits ?? visitSeries.reduce((sum, point) => sum + point.count, 0);
  const todayVisits = visitData?.today_visits ?? visitSeries[visitSeries.length - 1]?.count ?? 0;
  const monthVisits = visitSeries.reduce((sum, point) => sum + point.count, 0);
  const maxVisits = getMaxVisitCount(visitSeries);
  const visitYAxisTicks = useMemo(() => {
    if (maxVisits <= 10) {
      return Array.from({ length: maxVisits + 1 }, (_, index) => maxVisits - index);
    }

    const step = maxVisits <= 50 ? 5 : 10;
    const top = Math.ceil(maxVisits / step) * step;
    const ticks: number[] = [];

    for (let value = top; value >= 0; value -= step) {
      ticks.push(value);
    }

    return ticks;
  }, [maxVisits]);
  const visitAxisMax = visitYAxisTicks[0] ?? maxVisits;
  const graphWidth = 570;
  const graphHeight = 180;
  const paddingX = 52;
  const paddingY = 16;
  const chartPoints = visitSeries.length > 1
    ? visitSeries.map((point, index) => {
      const x = paddingX + (index * (graphWidth - paddingX * 2)) / (visitSeries.length - 1);
      const y = graphHeight - paddingY - ((point.count / visitAxisMax) * (graphHeight - paddingY * 2));
      return { x, y };
    })
    : [];
  const polylinePoints = chartPoints.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPath = chartPoints.length
    ? `${chartPoints.map((p) => `${p.x},${p.y}`).join(" ")} ${graphWidth - paddingX},${graphHeight - paddingY} ${paddingX},${graphHeight - paddingY}`
    : "";
  const defaultHighlightIndex = visitSeries.length ? Math.floor(visitSeries.length / 2) : 0;
  const highlightedIndex = hoveredVisitIndex ?? defaultHighlightIndex;
  const highlightedPoint = chartPoints[highlightedIndex] || chartPoints[chartPoints.length - 1];
  const highlightedVisit = visitSeries[highlightedIndex] || visitSeries[visitSeries.length - 1];
  const handleVisitChartMove = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!chartPoints.length) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const relativeX = ((event.clientX - rect.left) / rect.width) * graphWidth;
    const nearestIndex = Math.round(
      ((Math.max(paddingX, Math.min(relativeX, graphWidth - paddingX)) - paddingX) /
        Math.max(graphWidth - paddingX * 2, 1)) *
        Math.max(chartPoints.length - 1, 1)
    );

    setHoveredVisitIndex(Math.max(0, Math.min(nearestIndex, chartPoints.length - 1)));
  };

  const isLoading =
    isAuthenticated &&
    (
      isReadingLoading ||
      isListeningLoading ||
      isWritingLoading ||
      isSpeakingLoading ||
      isFullReadingLoading ||
      isFullListeningLoading ||
      isPostsLoading ||
      isVisitLoading
    );

  const renderSingleCard = (skill: Skill) => {
    const meta = getSkillMeta(skill);
    const Icon = meta.icon;
    const items = singlePartCards[skill];
    const headerClasses = {
      Reading: {
        title: "text-sky-800",
        meta: "text-sky-600",
        badge: "border-sky-100 bg-sky-50 text-sky-700",
      },
      Listening: {
        title: "text-emerald-800",
        meta: "text-emerald-600",
        badge: "border-emerald-100 bg-emerald-50 text-emerald-700",
      },
      Writing: {
        title: "text-amber-800",
        meta: "text-amber-600",
        badge: "border-amber-100 bg-amber-50 text-amber-700",
      },
      Speaking: {
        title: "text-fuchsia-800",
        meta: "text-fuchsia-600",
        badge: "border-fuchsia-100 bg-fuchsia-50 text-fuchsia-700",
      },
    }[skill];
    const itemToneClasses = [
      "border-emerald-100 bg-gradient-to-r from-emerald-50/80 via-white to-emerald-100/55 hover:border-emerald-200",
      "border-sky-100 bg-gradient-to-r from-sky-50/80 via-white to-cyan-100/55 hover:border-sky-200",
      "border-amber-100 bg-gradient-to-r from-amber-50/80 via-white to-yellow-100/55 hover:border-amber-200",
      "border-rose-100 bg-gradient-to-r from-rose-50/80 via-white to-pink-100/55 hover:border-rose-200",
      "border-violet-100 bg-gradient-to-r from-violet-50/80 via-white to-fuchsia-100/55 hover:border-violet-200",
      "border-lime-100 bg-gradient-to-r from-lime-50/80 via-white to-emerald-100/55 hover:border-lime-200",
    ];
    const buttonToneClasses = [
      "bg-emerald-100 text-emerald-900 border-emerald-200 hover:bg-emerald-200",
      "bg-sky-100 text-sky-900 border-sky-200 hover:bg-sky-200",
      "bg-amber-100 text-amber-900 border-amber-200 hover:bg-amber-200",
      "bg-rose-100 text-rose-900 border-rose-200 hover:bg-rose-200",
      "bg-violet-100 text-violet-900 border-violet-200 hover:bg-violet-200",
      "bg-lime-100 text-lime-900 border-lime-200 hover:bg-lime-200",
    ];
    const accentClasses = [
      "bg-emerald-300",
      "bg-sky-300",
      "bg-amber-300",
      "bg-rose-300",
      "bg-violet-300",
      "bg-lime-300",
    ];

    return (
      <Card key={skill} className="overflow-hidden border border-slate-200/80 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition-shadow hover:shadow-[0_16px_34px_rgba(15,23,42,0.08)]">
        <div className="border-b border-slate-100 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.bg} shadow-sm`}>
                <Icon className={`${meta.fg} text-[0.95rem]`} />
              </div>
              <div className="min-w-0">
                <h3 className={`text-[1.02rem] font-medium tracking-tight ${headerClasses.title}`}>
                  Latest {skill} tests
                </h3>
              </div>
            </div>
            <div className={`rounded-full px-3 py-1 text-xs font-medium ${headerClasses.badge}`}>
              {items.length} items
            </div>
          </div>
        </div>

        <div className="space-y-3 px-6 py-5">
          {items.length ? (
            items.map((item, index) => (
              <div
                key={item.id}
                className={`group overflow-hidden rounded-3xl border transition-all duration-200 ${itemToneClasses[index % itemToneClasses.length]} hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]`}
              >
                <div className={`h-1.5 ${accentClasses[index % accentClasses.length]}`} />
                <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:gap-6 md:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="truncate text-[15px] font-medium tracking-tight text-slate-800">
                        {item.title}
                      </h4>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Part {item.partNumber}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                      <FaCalendarAlt />
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(item.skill.toLowerCase() === "reading"
                      ? "/practice/reading"
                      : item.skill.toLowerCase() === "listening"
                        ? "/practice/listening"
                        : item.skill.toLowerCase() === "writing"
                          ? "/practice/writing"
                          : "/practice/speaking")}
                    className={`inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-medium shadow-sm transition-colors md:w-auto ${buttonToneClasses[index % buttonToneClasses.length]}`}
                  >
                    Open practice
                    <FaArrowRight className="text-xs" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
              <FaFileAlt className="text-4xl text-slate-300" />
              <p className="mt-4 text-sm font-medium text-slate-400">No recent {skill.toLowerCase()} tests yet</p>
            </div>
          )}
        </div>
      </Card>
    );
  };

  const renderFullCard = (type: "Reading" | "Listening") => {
    const meta = getFullTestMeta(type);
    const Icon = meta.icon;
    const items = fullTestCards[type];
    const headerClasses = {
      Reading: {
        title: "text-sky-800",
        meta: "text-sky-600",
        badge: "border-sky-100 bg-sky-50 text-sky-700",
      },
      Listening: {
        title: "text-emerald-800",
        meta: "text-emerald-600",
        badge: "border-emerald-100 bg-emerald-50 text-emerald-700",
      },
    }[type];
    const itemToneClasses = [
      "border-sky-100 bg-gradient-to-r from-sky-50/80 via-white to-cyan-100/55 hover:border-sky-200",
      "border-emerald-100 bg-gradient-to-r from-emerald-50/80 via-white to-lime-100/55 hover:border-emerald-200",
      "border-amber-100 bg-gradient-to-r from-amber-50/80 via-white to-orange-100/55 hover:border-amber-200",
      "border-violet-100 bg-gradient-to-r from-violet-50/80 via-white to-fuchsia-100/55 hover:border-violet-200",
    ];
    const buttonToneClasses = [
      "bg-sky-100 text-sky-900 border-sky-200 hover:bg-sky-200",
      "bg-emerald-100 text-emerald-900 border-emerald-200 hover:bg-emerald-200",
      "bg-amber-100 text-amber-900 border-amber-200 hover:bg-amber-200",
      "bg-violet-100 text-violet-900 border-violet-200 hover:bg-violet-200",
    ];
    const accentClasses = [
      "bg-sky-300",
      "bg-emerald-300",
      "bg-amber-300",
      "bg-violet-300",
    ];

    return (
      <Card key={type} className="overflow-hidden border border-slate-200/80 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition-shadow hover:shadow-[0_16px_34px_rgba(15,23,42,0.08)]">
        <div className="border-b border-slate-100 px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.bg} shadow-sm`}>
                <Icon className={`${meta.fg} text-[0.95rem]`} />
              </div>
              <div className="min-w-0">
                <h3 className={`text-[1.02rem] font-medium tracking-tight ${headerClasses.title}`}>
                  Latest full {type} tests
                </h3>
              </div>
            </div>
            <div className={`rounded-full px-3 py-1 text-xs font-medium ${headerClasses.badge}`}>
              {items.length} items
            </div>
          </div>
        </div>

        <div className="space-y-3 px-6 py-5">
          {items.length ? (
            items.map((item, index) => (
              <div
                key={item.id}
                className={`group overflow-hidden rounded-3xl border transition-all duration-200 ${itemToneClasses[index % itemToneClasses.length]} hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)]`}
              >
                <div className={`h-1.5 ${accentClasses[index % accentClasses.length]}`} />
                <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:gap-6 md:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="truncate text-[15px] font-medium tracking-tight text-slate-800">
                        {item.title}
                      </h4>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        {item.partsCount} parts
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                      <FaCalendarAlt />
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate("/practice/full-test")}
                    className={`inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-medium shadow-sm transition-colors md:w-auto ${buttonToneClasses[index % buttonToneClasses.length]}`}
                  >
                    Browse full tests
                    <FaArrowRight className="text-xs" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
              <FaFileAlt className="text-4xl text-slate-300" />
              <p className="mt-4 text-sm font-medium text-slate-400">No recent full {type.toLowerCase()} tests yet</p>
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.98)_0%,_rgba(248,250,252,1)_48%,_rgba(236,242,255,1)_100%)]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 top-20 h-64 w-64 rounded-full bg-sky-200/30 blur-3xl" />
        <div className="absolute -right-20 top-56 h-72 w-72 rounded-full bg-emerald-200/25 blur-3xl" />
        <div className="absolute left-1/2 top-0 h-44 w-44 -translate-x-1/2 rounded-full bg-indigo-100/40 blur-3xl" />
        <div className="absolute -bottom-24 left-12 h-72 w-72 rounded-full border border-white/70 bg-white/20 blur-2xl" />
        <div className="absolute right-12 bottom-20 h-56 w-56 rounded-full border border-slate-200/50 bg-white/10 blur-2xl" />
      </div>

      <div className="relative z-10 w-full overflow-x-hidden">
      {!isAuthenticated && (
        <div className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="text-sm font-medium text-slate-700">
              Sign in to see the latest practice content.
            </div>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              Sign in
            </button>
          </div>
        </div>
      )}

      <section className="py-3 md:py-4">
        <div className="w-full max-w-none px-0">
          {!isAuthenticated ? (
            <Card className="border-dashed border-slate-200 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                <FaFileAlt className="text-2xl" />
              </div>
              <h3 className="mt-4 text-xl font-semibold text-slate-800">Content is waiting for you</h3>
              <p className="mx-auto mt-2 max-w-2xl text-slate-500">
                Sign in to see the newest single part exams, full tests and admin posts.
              </p>
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
              >
                Sign in now
                <FaArrowRight />
              </button>
            </Card>
          ) : (
            <div className="space-y-0">
              {/* Tạm ẩn lịch sử truy cập; giữ lại để bật lại khi cần.
              <SectionShell
                eyebrow="Lịch sử truy cập"
                tone="mint"
              >
                <div className="mt-4">
                  {isVisitLoading ? (
                    <VisitChartSkeleton />
                  ) : visitSeries.length ? (
                    <div className="overflow-x-auto">
                      <div className="relative mx-auto w-full max-w-[570px] overflow-hidden rounded-[28px] border border-slate-200 bg-white px-4 py-3 shadow-[0_12px_40px_rgba(15,23,42,0.05)]">
                        <div className="mb-2 flex items-center justify-between px-2">
                          <div>
                            <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-slate-400">
                              Xu hướng truy cập
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              30 ngày gần đây
                            </p>
                          </div>
                          <div className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-700">
                            Tháng này: {monthVisits}
                          </div>
                        </div>

                        <svg
                          viewBox={`0 0 ${graphWidth} ${graphHeight}`}
                          className="h-auto w-full"
                          onMouseMove={handleVisitChartMove}
                        >
                        <defs>
                          <linearGradient id="visitLine" x1="0" x2="1" y1="0" y2="0">
                            <stop offset="0%" stopColor="#86efac" />
                            <stop offset="100%" stopColor="#84cc16" />
                          </linearGradient>
                          <linearGradient id="visitFill" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="rgba(134, 239, 172, 0.28)" />
                            <stop offset="100%" stopColor="rgba(132, 204, 22, 0.02)" />
                          </linearGradient>
                        </defs>

                        {visitYAxisTicks.map((tickValue, index) => {
                          const y =
                            visitYAxisTicks.length > 1
                              ? paddingY + ((graphHeight - paddingY * 2) / (visitYAxisTicks.length - 1)) * index
                              : graphHeight - paddingY;
                          return (
                            <g key={index}>
                              <line
                                x1={paddingX}
                                y1={y}
                                x2={graphWidth - paddingX}
                                y2={y}
                                stroke="#e2e8f0"
                                strokeDasharray="4 8"
                              />
                              <text
                                x={14}
                                y={y + 4}
                                className="fill-slate-400 text-[11px]"
                              >
                                {tickValue}
                              </text>
                            </g>
                          );
                        })}

                        {areaPath && (
                          <path d={`M ${areaPath} Z`} fill="url(#visitFill)" opacity="1" />
                        )}

                        <polyline
                          fill="none"
                          stroke="url(#visitLine)"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={polylinePoints}
                        />

                        {chartPoints.map((point, index) => (
                          <g
                            key={index}
                            onMouseEnter={() => setHoveredVisitIndex(index)}
                            style={{ cursor: "pointer" }}
                          >
                            <circle cx={point.x} cy={point.y} r="4.2" fill="white" stroke="#84cc16" strokeWidth="1.5" />
                            <circle cx={point.x} cy={point.y} r="1.7" fill="#84cc16" />
                          </g>
                        ))}
                        {highlightedPoint && highlightedVisit && (
                          <>
                            <line
                              x1={highlightedPoint.x}
                              y1={paddingY}
                              x2={highlightedPoint.x}
                              y2={graphHeight - paddingY}
                              stroke="#22c55e"
                              strokeWidth="1.25"
                              strokeDasharray="6 8"
                            />
                            <circle cx={highlightedPoint.x} cy={highlightedPoint.y} r="5.8" fill="rgba(134,239,172,0.16)" />
                            <circle cx={highlightedPoint.x} cy={highlightedPoint.y} r="2.7" fill="#22c55e" />
                          </>
                        )}
                      </svg>

                        {highlightedPoint && highlightedVisit && (
                          <div
                            className="pointer-events-none absolute z-20 rounded-sm border border-slate-100 bg-white/85 px-1 py-0.5 shadow-sm backdrop-blur-sm"
                            style={{
                              left: `${Math.max(24, Math.min(highlightedPoint.x + 12, graphWidth - 112))}px`,
                              top: `${Math.max(20, Math.min(highlightedPoint.y - 26, graphHeight - 56))}px`,
                            }}
                          >
                            <p className="text-[7px] uppercase tracking-[0.08em] text-slate-400">
                              {formatShortDate(highlightedVisit.date)}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-slate-900">
                              {highlightedVisit.count}
                            </p>
                            <p className="text-[10px] text-slate-500">lượt truy cập</p>
                          </div>
                        )}

                        <div className="mt-2 grid grid-cols-7 gap-2 px-2 text-center text-[11px] text-slate-400">
                          {visitSeries
                            .filter((_, index) =>
                              index === 0 ||
                              index === visitSeries.length - 1 ||
                              index % Math.ceil(Math.max(visitSeries.length, 7) / 7) === 0
                            )
                            .map((point) => (
                            <div key={point.date} className="space-y-0.5">
                              <div className="font-medium text-slate-500">{formatShortDate(point.date)}</div>
                              <div className="text-slate-400">{point.count}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-52 items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 text-slate-500">
                      Visit data is loading...
                    </div>
                  )}
                </div>
              </SectionShell>
              */}

              <section
                aria-label="Practice shortcuts"
                className="home-shortcut-hero relative min-h-[calc(100vh-7.5rem)] w-full overflow-hidden rounded-[20px] border border-sky-100 bg-cover bg-[right_center] bg-no-repeat shadow-[0_18px_50px_rgba(72,125,180,0.16)]"
                style={{
                  backgroundImage:
                    `url(${(isHomeEditing ? homeDraftSettings : homeSettings).backgroundImageUrl || "https://huy-nguyen-ielts.com/public/imgs/slider1.png"})`,
                }}
              >
                {isAdmin && isAdminEditMode && (
                  <div className="home-background-controls absolute right-4 top-4 z-20 flex flex-wrap items-center justify-end gap-2">
                    <input
                      ref={homeImageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleHomeImageChange}
                    />
                    {!isHomeEditing ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHomeUploadError("");
                          setHomeDraftSettings(homeSettings);
                          setIsHomeEditing(true);
                        }}
                        className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/88 px-4 py-2 text-sm font-semibold text-sky-800 shadow-lg backdrop-blur transition hover:bg-white"
                      >
                        <Pencil className="h-4 w-4" />
                        Edit Home
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isHomeUploading || saveHomeSettings.isPending}
                          onClick={() => homeImageInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/88 px-4 py-2 text-sm font-semibold text-sky-800 shadow-lg backdrop-blur transition hover:bg-white disabled:cursor-wait disabled:opacity-70"
                        >
                          {isHomeUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                          {isHomeUploading ? "Uploading..." : "Choose image"}
                        </button>
                        <button
                          type="button"
                          disabled={!homeDraftSettings.backgroundImageUrl || isHomeUploading || saveHomeSettings.isPending}
                          onClick={() => saveHomeSettings.mutate(homeDraftSettings)}
                          className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-lg transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Check className="h-4 w-4" />
                          {saveHomeSettings.isPending ? "Applying..." : "Apply change"}
                        </button>
                        <button
                          type="button"
                          disabled={isHomeUploading || saveHomeSettings.isPending}
                          onClick={() => {
                            setHomeDraftSettings(homeSettings);
                            setHomeUploadError("");
                            setIsHomeEditing(false);
                          }}
                          className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/88 px-3 py-2 text-sm font-semibold text-slate-700 shadow-lg backdrop-blur transition hover:bg-white"
                        >
                          <RotateCcw className="h-4 w-4" />
                          Cancel
                        </button>
                      </>
                    )}
                    {homeUploadError && <span className="w-full rounded-lg bg-red-600/90 px-3 py-1.5 text-right text-xs font-medium text-white">{homeUploadError}</span>}
                  </div>
                )}
                <div className="home-welcome-copy absolute left-[5%] top-[10%] max-w-[48%] sm:top-[12%] sm:max-w-[42%] lg:top-[14%]">
                  <h1
                    aria-label={`Welcome back, ${user?.firstName || "Learner"}`}
                    className="text-3xl font-extrabold leading-[1.05] tracking-tight text-[#142d5d] drop-shadow-sm sm:text-5xl lg:text-[3.25rem]"
                  >
                    <span className="home-welcome-word" style={{ animationDelay: "80ms" }}>
                      Welcome
                    </span>{" "}
                    <span className="home-welcome-word" style={{ animationDelay: "260ms" }}>
                      back,
                    </span>
                    <span className="home-welcome-word mt-1 block bg-gradient-to-r from-[#4b9df2] to-[#2471d3] bg-clip-text text-transparent" style={{ animationDelay: "440ms" }}>
                      {user?.firstName || "Learner"}
                    </span>
                  </h1>
                  <div className="mt-4 h-1 w-14 rounded-full bg-gradient-to-r from-sky-500 to-sky-200 sm:mt-5 sm:h-1.5 sm:w-20" />
                </div>

                <div className="home-shortcut-grid absolute bottom-[3%] left-[2.5%] right-[2.5%] grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-6 lg:gap-2.5">
                  {HOME_SHORTCUTS.map(({ label, path, icon: Icon, accent }) => {
                    const cardClassName = "home-shortcut-card group flex min-h-[88px] min-w-0 flex-col items-start justify-between overflow-hidden rounded-[16px] border border-white/75 bg-white/[0.62] p-2.5 text-left shadow-[0_6px_18px_rgba(51,91,125,0.1)] backdrop-blur-sm outline-none transition duration-200 hover:-translate-y-1 hover:bg-white/85 hover:shadow-[0_12px_24px_rgba(51,91,125,0.18)] sm:min-h-[104px] sm:rounded-[18px] sm:p-3.5 lg:min-h-[112px] lg:p-4";

                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => navigate(path)}
                        className={cardClassName}
                      >
                        <Icon className={`home-shortcut-icon text-2xl drop-shadow-sm sm:text-3xl lg:text-[2rem] ${accent}`} />
                        <span className="home-shortcut-label mt-1 truncate text-xs font-semibold text-slate-800 sm:mt-2 sm:text-sm lg:text-base">
                          {label}
                        </span>
                        <span className="home-shortcut-arrow mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-100/90 text-sky-600 transition-colors sm:mt-2 sm:h-7 sm:w-7">
                          <FaArrowRight className="text-xs" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="hidden">
              {isLoading ? (
                <div className="space-y-8">
                  <SectionShell
                    eyebrow="Latest updates"
                    title="Newest single-part tests"
                    description="Fresh single-part exams are grouped by skill below."
                    tone="sky"
                  >
                    <div className="grid gap-6 xl:grid-cols-1">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <Card key={index} className="p-6 shadow-sm">
                        <Skeleton className="h-6 w-52" />
                        <div className="mt-6 space-y-4">
                          {Array.from({ length: 3 }).map((_, innerIndex) => (
                            <Skeleton key={innerIndex} className="h-24 w-full rounded-2xl" />
                          ))}
                        </div>
                      </Card>
                    ))}
                    </div>
                  </SectionShell>

                  <SectionShell
                    eyebrow="Full tests"
                    title="Recently updated full tests"
                    description="Full Reading and Full Listening tests added recently."
                    tone="cream"
                  >
                    <div className="grid gap-6 xl:grid-cols-1">
                    {Array.from({ length: 2 }).map((_, index) => (
                      <Card key={index} className="p-6 shadow-sm">
                        <Skeleton className="h-6 w-52" />
                        <div className="mt-6 space-y-4">
                          {Array.from({ length: 3 }).map((_, innerIndex) => (
                            <Skeleton key={innerIndex} className="h-24 w-full rounded-2xl" />
                          ))}
                        </div>
                      </Card>
                    ))}
                    </div>
                  </SectionShell>

                  <SectionShell
                    eyebrow="Reviews"
                    title="Latest reviews"
                    description="The newest reviews published."
                    tone="lavender"
                  >
                    <Skeleton className="h-6 w-40" />
                    <div className="mt-6 space-y-4">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Skeleton key={index} className="h-24 w-full rounded-2xl" />
                      ))}
                    </div>
                  </SectionShell>
                </div>
              ) : (
                <div className="space-y-8">
                  <SectionShell
                    eyebrow="Latest updates"
                    title="Newest single-part tests"
                    description="Grouped by skill for quick practice."
                  >
                    <div className="grid gap-6 xl:grid-cols-1">
                      {renderSingleCard("Listening")}
                      {renderSingleCard("Reading")}
                      {renderSingleCard("Writing")}
                      {renderSingleCard("Speaking")}
                    </div>
                  </SectionShell>

                  <SectionShell
                    eyebrow="Full tests"
                    title="Recently updated full tests"
                    description="Fresh full Reading and Listening tests."
                  >
                    <div className="grid gap-6 xl:grid-cols-1">
                      {renderFullCard("Listening")}
                      {renderFullCard("Reading")}
                    </div>
                  </SectionShell>

                  <SectionShell
                    eyebrow="Reviews"
                    title="Latest reviews"
                    description="The newest reviews published."
                  >
                    <div className="space-y-3">
                      {recentPosts.length ? (
                        recentPosts.map((post) => (
                          <div
                            key={post.id}
                            className={`rounded-2xl border p-4 transition-all hover:bg-white ${
                              getOverviewTheme(post.type) === "sky"
                                ? "border-sky-100 bg-[linear-gradient(135deg,rgba(239,246,255,0.92)_0%,rgba(255,255,255,0.95)_50%,rgba(224,242,254,0.86)_100%)] hover:border-sky-200"
                                : getOverviewTheme(post.type) === "emerald"
                                  ? "border-emerald-100 bg-[linear-gradient(135deg,rgba(236,253,245,0.92)_0%,rgba(255,255,255,0.95)_50%,rgba(220,252,231,0.86)_100%)] hover:border-emerald-200"
                                  : getOverviewTheme(post.type) === "slate"
                                    ? "border-slate-100 bg-[linear-gradient(135deg,rgba(248,250,252,0.94)_0%,rgba(255,255,255,0.98)_50%,rgba(241,245,249,0.9)_100%)] hover:border-slate-200"
                                    : "border-blue-100 bg-[linear-gradient(135deg,rgba(239,246,255,0.92)_0%,rgba(255,255,255,0.95)_50%,rgba(219,234,254,0.88)_100%)] hover:border-blue-200"
                            }`}
                          >
                            <div className="min-w-0">
                              <h4
                                className={`truncate text-base font-medium ${
                                  getOverviewTheme(post.type) === "sky"
                                    ? "text-sky-950"
                                    : getOverviewTheme(post.type) === "emerald"
                                      ? "text-emerald-950"
                                      : getOverviewTheme(post.type) === "slate"
                                        ? "text-slate-900"
                                        : "text-blue-950"
                                }`}
                              >
                                {post.title}
                              </h4>
                              <div
                                className={`mt-3 flex items-center gap-2 text-xs ${
                                  getOverviewTheme(post.type) === "sky"
                                    ? "text-sky-800/75"
                                    : getOverviewTheme(post.type) === "emerald"
                                      ? "text-emerald-800/75"
                                      : getOverviewTheme(post.type) === "slate"
                                        ? "text-slate-600"
                                        : "text-blue-800/75"
                                }`}
                              >
                                <FaCalendarAlt />
                                <span>{formatDate(post.created_at)}</span>
                              </div>
                            </div>
                            <div className="mt-4 flex justify-end">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => navigate("/practice/reports")}
                                className="inline-flex items-center gap-2 rounded-full border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              >
                                <span>Open reviews</span>
                                <FaArrowRight className="text-xs" />
                              </Button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="flex min-h-56 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
                          <FaFileAlt className="text-4xl text-slate-300" />
                          <p className="mt-4 text-lg font-medium text-slate-500">No reviews yet</p>
                          <p className="mt-2 max-w-md text-sm text-slate-400">
                            The latest reviews will appear here once they are published.
                          </p>
                          <Button
                            type="button"
                            onClick={() => navigate("/practice/reports")}
                            className="mt-5 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                          >
                            <span>Go to reviews</span>
                            <FaArrowRight className="text-xs" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </SectionShell>
                </div>
              )}
              </div>
            </div>
          )}
        </div>
      </section>
      </div>
    </div>
  );
};

export default Home;
