import { Link, useLocation, useSearch } from "wouter";
import type { CSSProperties } from "react";
import { cn } from "@lib/utils";
import "../css/UserSidebar.css";

import {
  BookOpen,
  Headphones,
  Mic,
  Pencil,
  Megaphone,
  ChevronLeft,
  ChevronRight,
  HomeIcon,
  LayoutDashboard,
  FileText,
  Users,
  User,
  BookPlus,
  FilePenLine,
  FilePlus,
  FileStack,
  CopyPlus,
  MessageSquare,
  ClipboardList,
  Layers,
  Languages,
  BookOpenCheck,
  GraduationCap,
  Image as ImageIcon,
  ChartNoAxesColumn,
  Route,
  ChartLine,
  KeyRound,
} from "lucide-react";
import { LineChart } from "lucide-react";
import { Check, RotateCcw } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/assets/lib/api";
import { apiRequest } from "@/assets/lib/queryClient";
import { me } from "@/assets/hooks/use-user";

const userMenuItems = [
  { label: "Home", href: "/home", icon: HomeIcon },
  { label: "Study Track", href: "/progress", icon: ChartLine },
  // { label: "Analysis", href: "/analysis", icon: LineChart },
  { label: "Reading (file lẻ)", href: "/practice/reading?type=normal", icon: BookOpen },
  // { label: "Reading (đoạn văn ngắn)", href: "/practice/reading?type=basic", icon: BookOpen },
  { label: "Listening (file lẻ)", href: "/practice/listening", icon: Headphones },
  { label: "Speaking", href: "/practice/speaking", icon: Mic },
  { label: "Writing", href: "/practice/writing", icon: Pencil },
  { label: "Full Tests (L + R)", href: "/practice/full-test", icon: FileStack },
  { label: "Flashcards", href: "/flashcards", icon: Layers },
  { label: "Vocabulary", href: "/vocabulary", icon: Languages },
  // { label: "Writing (Homework)", href: "/classroom", icon: ClipboardList },
  { label: "Reviews (4 skills)", href: "/practice/reports", icon: Megaphone },
];

// Custom menu names are saved by position. Older saves predate some items, so
// insert those items' default names at their index to keep the other names aligned.
const READING_BASIC_INDEX = 3; // "Reading (đoạn văn ngắn)" was added after the first saves
const VOCABULARY_INDEX = userMenuItems.findIndex((item) => item.href === "/vocabulary");

function getUserMenuLabels(labels?: string[]) {
  const defaultLabels = userMenuItems.map((item) => item.label);
  if (!labels) return defaultLabels;
  let result = labels;
  if (result.length === defaultLabels.length - 2) {
    result = [...result.slice(0, READING_BASIC_INDEX), defaultLabels[READING_BASIC_INDEX], ...result.slice(READING_BASIC_INDEX)];
  }
  if (result.length === defaultLabels.length - 1 && VOCABULARY_INDEX >= 0) {
    result = [...result.slice(0, VOCABULARY_INDEX), defaultLabels[VOCABULARY_INDEX], ...result.slice(VOCABULARY_INDEX)];
  }
  return result;
}

type HomeSettings = {
  backgroundImageUrl: string;
  sidebarLabels: string[];
};

const adminMenuItems = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/tests", label: "All Tests", icon: FileText },
  { href: "/admin/create-reading-test", label: "Create Reading", icon: BookPlus },
  { href: "/admin/create-listening-test", label: "Create Listening", icon: Headphones },
  { href: "/admin/create-writing-test", label: "Create Writing", icon: FilePlus },
  { href: "/admin/create-speaking-test", label: "Create Speaking", icon: Mic },
  { href: "/admin/create-full-test", label: "Create Full Test", icon: CopyPlus },
  { href: "/admin/full-test-list", label: "Full Test List", icon: BookOpenCheck },
  { href: "/admin/full-test-background-images", label: "Test Images", icon: ImageIcon },
  { href: "/admin/create-stories", label: "Create Reviews (4 Skills)", icon: FilePenLine },
  { href: "/admin/posts", label: "All Reviews", icon: FileStack },
  { href: "/admin/users", label: "User Management", icon: Users },
  { href: "/admin/feedback", label: "User Feedback", icon: MessageSquare },
  { href: "/admin/ai-api-keys", label: "AI API Keys", icon: KeyRound },
  { href: "/admin/vocabulary", label: "Vocabulary", icon: Languages },
  { href: "/home", label: "Back to User View", icon: User },
];

export default function UserSidebar({
  className,
  onToggle,
  menuType = "user",
  isAdminEditMode = false,
}: {
  className?: string;
  onToggle?: (isCollapsed: boolean) => void;
  menuType?: "user" | "admin";
  isAdminEditMode?: boolean;
}) {
  const [location] = useLocation();
  const search = useSearch();
  const { data: user } = me();
  const queryClient = useQueryClient();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const [isEditingLabels, setIsEditingLabels] = useState(false);
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const [draftLabels, setDraftLabels] = useState<string[]>([]);
  const { data: homeSettings } = useQuery<HomeSettings>({
    queryKey: [api.getHomeSettings()],
    queryFn: () => apiRequest("GET", api.getHomeSettings()),
    enabled: menuType === "user",
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (homeSettings?.sidebarLabels?.length) {
      setDraftLabels(homeSettings.sidebarLabels);
    }
  }, [homeSettings]);

  useEffect(() => {
    if (!isAdminEditMode) {
      setIsEditingLabels(false);
      setDraftLabels(getUserMenuLabels(homeSettings?.sidebarLabels));
    }
  }, [isAdminEditMode, homeSettings?.sidebarLabels]);

  const updateSidebarLabels = useMutation({
    mutationFn: (labels: string[]) => api.updateHomeSettings({
      backgroundImageUrl: homeSettings?.backgroundImageUrl || "",
      sidebarLabels: labels,
    }),
    onSuccess: (data: HomeSettings) => {
      setDraftLabels(data.sidebarLabels);
      queryClient.setQueryData([api.getHomeSettings()], data);
      setIsEditingLabels(false);
    },
  });
  const isEditFromAllTests =
    typeof window !== "undefined" &&
    location.startsWith("/admin/create-") &&
    new URLSearchParams(window.location.search).get("from") === "all-tests";

  const menuItems = menuType === "admin" ? adminMenuItems : userMenuItems;

  const activeIndex = useMemo(() => {
    const isBasicReading = new URLSearchParams(search).get("type") === "basic";
    const matchScores = menuItems.map((item) => {
      if (item.href === "/practice/reading?type=basic" && !isBasicReading) {
        return 0;
      }
      if (item.href === "/practice/reading?type=normal" && isBasicReading) {
        return 0;
      }
      const itemPath = item.href.split("?")[0];
      if (isEditFromAllTests && item.href.startsWith("/admin/create-")) {
        return 0;
      }
      if (item.href === "/admin/tests" && isEditFromAllTests) {
        return item.href.length + 1;
      }
      if (item.href === "/admin" && location !== "/admin") {
        return 0;
      }
      if (location.startsWith(itemPath)) {
        return location === itemPath ? itemPath.length + 1 : itemPath.length;
      }
      return 0;
    });

    const maxScore = Math.max(...matchScores);
    return maxScore > 0 ? matchScores.indexOf(maxScore) : -1;
  }, [isEditFromAllTests, location, menuItems, search]);

  useEffect(() => {
    const checkScreenSize = () => {
      const width = window.innerWidth;
      const mobile = width < 768;
      const tablet = width >= 768 && width < 1024;

      setIsMobile(mobile);
      setIsTablet(tablet);

      if (mobile) {
        setIsCollapsed(true);
        onToggle?.(true);
      } else if (tablet) {
        setIsCollapsed(true);
        onToggle?.(true);
      }
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, [onToggle]);

  const canCollapse = !isMobile && !isTablet;

  // Collapsed rail: show our own tooltip (fixed, so the scrolling list cannot clip it).
  const showTip = (el: HTMLElement, label: string) => {
    if (!isCollapsed || isMobile) return;
    const rect = el.getBoundingClientRect();
    setTip({ label, top: rect.top + rect.height / 2 });
  };

  const toggleSidebar = () => {
    if (!canCollapse) return;
    const newState = !isCollapsed;
    setIsCollapsed(newState);
    onToggle?.(newState);
  };

  return (
    <aside
      className={cn(
        "app-sidebar-surface fixed left-0 top-[76px] z-30 flex h-[calc(100vh-112px)] flex-col border-r border-sky-200/80 shadow-md backdrop-blur transition-all duration-300",
        isCollapsed ? "w-20" : "w-64",
        isMobile ? "mobile-sidebar" : "",
        className
      )}
    >
      {canCollapse && (
        <button
          onClick={toggleSidebar}
          className="sb-toggle absolute -right-3 top-4 z-40 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      )}

      <div className="sb-list flex-1 overflow-y-auto py-3" onScroll={() => setTip(null)}>
        {menuItems.map((item, index) => {
          const Icon = item.icon;
          const isActive = index === activeIndex;
          const savedLabels = getUserMenuLabels(homeSettings?.sidebarLabels);
          const displayLabel = menuType === "user"
            ? ((isEditingLabels ? draftLabels : savedLabels)?.[index] || item.label)
            : item.label;
          const isIconOnly = isCollapsed || isMobile;
          const navContent = (
            <div
              className={cn("sb-item", isIconOnly && "sb-item--icon-only", isActive && "sb-item--active")}
              style={{ "--i": index } as CSSProperties}
              title={isMobile ? displayLabel : undefined}
              aria-current={isActive ? "page" : undefined}
              onMouseEnter={(event) => showTip(event.currentTarget, displayLabel)}
              onMouseLeave={() => setTip(null)}
            >
              <span className="sb-item__icon">
                <Icon size={isIconOnly ? 22 : 18} strokeWidth={isActive ? 2.25 : 2} />
              </span>
              <span className={cn("sb-item__label", isIconOnly && "sb-item__label--hidden")}>
                {isEditingLabels && menuType === "user" && !isCollapsed ? (
                  <input
                    value={displayLabel}
                    maxLength={40}
                    aria-label={`Edit ${item.label} menu name`}
                    onChange={(event) => setDraftLabels((current) => {
                      const next = [...getUserMenuLabels(current)];
                      next[index] = event.target.value;
                      return next;
                    })}
                    onClick={(event) => event.preventDefault()}
                    className="w-full min-w-0 rounded-md border border-sky-300 bg-white/80 px-2 py-0.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
                  />
                ) : displayLabel}
              </span>
              {!isIconOnly && !isEditingLabels && <ChevronRight className="sb-item__chev" size={15} aria-hidden="true" />}
            </div>
          );

          return (
            isEditingLabels && menuType === "user" ? (
              <div key={item.href} className="sb-link">{navContent}</div>
            ) : (
              <Link key={item.href} href={item.href} className="sb-link">{navContent}</Link>
            )
          );
        })}
      </div>

      {menuType === "user" && user?.role === "admin" && isAdminEditMode && !isCollapsed && (
        <div className="border-t border-sky-200/70 bg-white/35 p-3">
          {!isEditingLabels ? (
            <button
              type="button"
              onClick={() => {
                setDraftLabels(getUserMenuLabels(homeSettings?.sidebarLabels));
                setIsEditingLabels(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white/75 px-3 py-2 text-xs font-semibold text-sky-800 shadow-sm hover:bg-white"
            >
              <Pencil size={14} /> Edit menu names
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={updateSidebarLabels.isPending}
                onClick={() => {
                  setDraftLabels(getUserMenuLabels(homeSettings?.sidebarLabels));
                  setIsEditingLabels(false);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white/80 px-2 py-2 text-xs font-semibold text-slate-600 hover:bg-white"
              >
                <RotateCcw size={13} /> Cancel
              </button>
              <button
                type="button"
                disabled={updateSidebarLabels.isPending}
                onClick={() => updateSidebarLabels.mutate(draftLabels)}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-2 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <Check size={13} /> {updateSidebarLabels.isPending ? "Saving" : "Apply"}
              </button>
            </div>
          )}
        </div>
      )}
      {tip && isCollapsed && !isMobile && (
        <div className="sb-tooltip" role="tooltip" style={{ top: tip.top }}>
          {tip.label}
        </div>
      )}
    </aside>
  );
}
