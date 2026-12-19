import {
  BookOpen,
  FileStack,
  ClipboardList,
  GraduationCap,
  Headphones,
  HomeIcon,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Mic,
  Pencil,
  Bell,
  UserPlus,
  LineChart,
  Megaphone,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
import { Button } from "@/assets/ui/button";
import { me } from "@/assets/hooks/use-user";
import { useAuth } from "@/assets/hooks/use-auth";
import { api } from "@/assets/lib/api";
import { apiRequest } from "@/assets/lib/queryClient";
import { Link, useLocation } from "wouter";
import { TOKEN_KEY } from "../lib/queryClient";
import { COMPANY_NAME } from "../Constants";
import { useEffect, useMemo, useRef, useState } from "react";
import { MdLockReset } from "react-icons/md";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/assets/ui/dropdown-menu";

type NotificationItem = {
  id: number;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  read_at?: string | null;
  created_at: string;
  metadata?: Record<string, unknown> | null;
};

type NotificationResponse = {
  notifications: NotificationItem[];
  unread_count: number;
};

// Temporarily hidden: the site is locked to light mode (see forcedTheme in App.tsx).
const SHOW_THEME_TOGGLE = false;

export default function Header({
  isAdminEditMode = false,
  onAdminEditModeChange,
}: {
  isAdminEditMode?: boolean;
  onAdminEditModeChange?: (enabled: boolean) => void;
}) {
  const { setTheme, theme, resolvedTheme } = useTheme();
  const { data: user } = me();
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notificationBadgeDismissed, setNotificationBadgeDismissed] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const knownNotificationIdsRef = useRef<Set<number>>(new Set());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isLoggingOutRef = useRef(false);

  const { data: notificationData } = useQuery<NotificationResponse>({
    queryKey: [api.getNotifications(), user?.id],
    queryFn: async () => apiRequest("GET", api.getNotifications()),
    enabled: !!user,
    refetchOnMount: "always",
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

  const notifications = useMemo(() => notificationData?.notifications ?? [], [notificationData?.notifications]);
  const unreadCount = notificationData?.unread_count ?? 0;
  const displayedUnreadCount = notificationBadgeDismissed ? 0 : unreadCount;
  const notificationsQueryKey = [api.getNotifications(), user?.id];

  useEffect(() => {
    knownNotificationIdsRef.current = new Set();
    setNotificationBadgeDismissed(false);
    setNotificationOpen(false);
  }, [user?.id]);

  useEffect(() => {
    if (!notificationData) return;

    const knownIds = knownNotificationIdsRef.current;
    const hasLoadedNotifications = knownIds.size > 0;
    const hasNewNotification = hasLoadedNotifications
      && notifications.some((notification) => !knownIds.has(notification.id));

    if (hasNewNotification) {
      setNotificationBadgeDismissed(false);
    }

    notifications.forEach((notification) => knownIds.add(notification.id));
  }, [notificationData, notifications]);

  const markNotificationAsReadMutation = useMutation({
    mutationFn: (id: number) => api.markNotificationAsRead(id),
    onMutate: async (id: number) => {
      await queryClient.cancelQueries({ queryKey: notificationsQueryKey });
      const previous = queryClient.getQueryData<NotificationResponse>(notificationsQueryKey);
      const notification = previous?.notifications.find((item) => item.id === id);

      if (previous && notification && !notification.read_at) {
        queryClient.setQueryData<NotificationResponse>(notificationsQueryKey, {
          ...previous,
          unread_count: Math.max(0, previous.unread_count - 1),
          notifications: previous.notifications.filter((item) => item.id !== id),
        });
      }

      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(notificationsQueryKey, context.previous);
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: () => api.markAllNotificationsAsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationsQueryKey });
      const previous = queryClient.getQueryData<NotificationResponse>(notificationsQueryKey);

      if (previous) {
        queryClient.setQueryData<NotificationResponse>(notificationsQueryKey, {
          ...previous,
          unread_count: 0,
          notifications: [],
        });
      }

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(notificationsQueryKey, context.previous);
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });

  const menuItems = [
    { label: "Home", href: "/home", icon: HomeIcon },
    // { label: "Analysis", href: "/analysis", icon: LineChart },
    { label: "Reading Tests (file lẻ)", href: "/practice/reading", icon: BookOpen },
    { label: "Listening Tests (file lẻ)", href: "/practice/listening", icon: Headphones },
    { label: "Speaking Tests (Q + A)", href: "/practice/speaking", icon: Mic },
    { label: "Writing Tests (Q + A)", href: "/practice/writing", icon: Pencil },
    { label: "Full Tests (L + R)", href: "/practice/full-test", icon: FileStack },
    { label: "Flashcards", href: "/flashcards", icon: Layers },
    { label: "Writing (Homework)", href: "/classroom", icon: ClipboardList },
    { label: "Reviews (4 skills)", href: "/practice/reports", icon: Megaphone },
  ];

  const accountItems = [
    { label: "Change Password", href: "/change-password", icon: MdLockReset },
    ...(user?.role === "admin"
      ? [
          { label: "Add User", href: "/register", icon: UserPlus },
          { label: "Admin Dashboard", href: "/admin", icon: LayoutDashboard },
        ]
      : []),
  ];

  const handleLogout = async () => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;

    try {
      const savedToken = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
      await queryClient.cancelQueries();
      await logout(savedToken);
    } catch (error: any) {
      // Ignore logout failures and continue navigating away.
    }

    setMobileMenuOpen(false);
    setLocation("/");
  };

  const openNotificationLink = (notification: NotificationItem) => {
    if (!notification.link) return;

    if (/^https?:\/\//i.test(notification.link)) {
      window.open(notification.link, "_blank", "noreferrer");
      return;
    }

    const targetUrl = new URL(notification.link, window.location.origin);
    const sectionId = Number(notification.metadata?.section_id);
    const partNumber = Number(notification.metadata?.part_number);

    if (Number.isFinite(sectionId) && sectionId > 0 && notification.type.endsWith(".section.created")) {
      targetUrl.searchParams.set("focusTest", String(sectionId));
      if (Number.isFinite(partNumber) && partNumber > 0) {
        targetUrl.searchParams.set("part", String(partNumber));
      }
    }

    setLocation(`${targetUrl.pathname}${targetUrl.search}`);
  };

  const handleNotificationClick = async (notification: NotificationItem) => {
    try {
      await markNotificationAsReadMutation.mutateAsync(notification.id);
    } finally {
      setNotificationOpen(false);
      openNotificationLink(notification);
    }
  };

  const handleNotificationToggle = () => {
    setNotificationOpen((open) => {
      if (!open) {
        setNotificationBadgeDismissed(true);
      }
      return !open;
    });
    setMenuOpen(false);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    if (menuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setNotificationOpen(false);
      }
    }

    if (notificationOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [notificationOpen]);

  return (
    <header className="app-chrome app-header-surface fixed left-2 right-2 top-2 z-50 h-[60px] overflow-visible rounded-[20px] border border-white/80 shadow-[0_8px_28px_rgba(58,105,151,0.16)] backdrop-blur">
      <div className="flex h-full items-center justify-between px-4 sm:px-5">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <GraduationCap className="text-[#194987]" size={30} strokeWidth={2.4} />
            <Link href="/">
              <span className="cursor-pointer text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {COMPANY_NAME}
              </span>
            </Link>
          </div>
        </div>

        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-3">
            {SHOW_THEME_TOGGLE && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 w-9 rounded-full p-0 text-slate-700 hover:bg-sky-100/70"
                    aria-label="Choose theme"
                    title="Choose theme"
                  >
                    {resolvedTheme === "dark" ? <Moon size={19} /> : <Sun size={19} />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuLabel>Theme mode</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
                    <DropdownMenuRadioItem value="light">
                      <Sun className="mr-2 h-4 w-4" />
                      Light
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">
                      <Moon className="mr-2 h-4 w-4" />
                      Dark
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system">
                      <Monitor className="mr-2 h-4 w-4" />
                      System
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <div className="relative" ref={notificationRef}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="relative h-9 w-9 rounded-full p-0 text-slate-900 hover:bg-transparent"
                onClick={handleNotificationToggle}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={20} strokeWidth={2} className="relative z-10" />
                {displayedUnreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm ring-2 ring-white">
                    {displayedUnreadCount > 99 ? "99+" : displayedUnreadCount}
                  </span>
                )}
              </Button>

              {notificationOpen && (
                <div className="notification-panel absolute right-0 z-[100] mt-2 w-[360px] max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Notifications</p>
                      <p className="text-xs text-slate-500">
                        {unreadCount ? `${unreadCount} unread` : "No unread notifications"}
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="text-xs font-medium text-sky-600 hover:text-sky-700"
                        onClick={() => markAllAsReadMutation.mutate()}
                      >
                        Mark all as read
                      </button>
                    )}
                  </div>

                  <div className="max-h-[60vh] overflow-y-auto">
                    {notifications.length ? (
                      notifications.map((notification) => (
                        <button
                          key={notification.id}
                          type="button"
                          onClick={() => handleNotificationClick(notification)}
                          className={`flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left transition hover:bg-slate-50 last:border-b-0 ${
                            notification.read_at ? "bg-white" : "bg-sky-50/60"
                          }`}
                        >
                          <div
                            className={`mt-1 h-2.5 w-2.5 flex-none rounded-full ${
                              notification.read_at ? "bg-slate-200" : "bg-sky-500"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900">
                                {notification.title}
                              </p>
                              <span className="flex-none text-[11px] text-slate-400">
                                {new Date(notification.created_at).toLocaleDateString()}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                              {notification.message}
                            </p>
                          </div>
                        </button>
                      ))
                    ) : (
                      <div className="px-4 py-8 text-center text-sm text-slate-500">
                        You are all caught up.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={avatarRef}>
              <div
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#274f9f] shadow-sm"
                onClick={() => {
                  setMenuOpen((open) => !open);
                  setNotificationOpen(false);
                }}
              >
                <span className="text-xs font-semibold tracking-wide text-white">
                  {user?.firstName?.[0]?.toUpperCase()}
                  {user?.lastName?.[0]?.toUpperCase()}
                </span>
              </div>

              {menuOpen && (
                <div className="absolute right-0 z-50 mt-2 w-40 rounded border border-slate-200 bg-white shadow-lg">
                  <button
                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                    onClick={() => setLocation("/change-password")}
                  >
                    <MdLockReset size={18} className="text-slate-700" />
                    Change Password
                  </button>

                  {user?.role === "admin" && (
                    <button
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 hover:bg-sky-50"
                      onClick={() => {
                        onAdminEditModeChange?.(!isAdminEditMode);
                        setMenuOpen(false);
                      }}
                    >
                      <Pencil size={16} className="text-sky-700" />
                      {isAdminEditMode ? "Exit edit mode" : "Edit mode"}
                    </button>
                  )}

                  {user?.role === "admin" && (
                    <Link
                      href="/register"
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                      onClick={() => setMenuOpen(false)}
                    >
                      <UserPlus size={16} className="text-slate-700" />
                      Add User
                    </Link>
                  )}

                  {user?.role === "admin" && (
                    <Link
                      href="/admin"
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                      onClick={() => setMenuOpen(false)}
                    >
                      <LayoutDashboard size={16} className="text-slate-700" />
                      Admin Dashboard
                    </Link>
                  )}
                </div>
              )}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="hidden h-9 w-9 p-0 text-slate-700 md:inline-flex"
              title="Logout"
            >
              <LogOut size={20} className="text-slate-700" />
            </Button>

            <div className="block md:hidden">
              <Menu
                size={28}
                className="cursor-pointer text-slate-700"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
              />
            </div>
          </div>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/45"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="h-[100dvh] w-64 max-w-[85vw] overflow-y-auto overscroll-contain bg-white p-4 pb-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-4">
              <div>
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Navigation
                </p>
                <div className="flex flex-col gap-1">
                  {menuItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <div className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-3 text-slate-700 hover:bg-slate-100">
                        <item.icon size={18} />
                        <span>{item.label}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3">
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Account
                </p>
                <div className="flex flex-col gap-1">
                  {accountItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <div className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-3 text-slate-700 hover:bg-slate-100">
                        <item.icon size={18} className="text-slate-700" />
                        <span>{item.label}</span>
                      </div>
                    </Link>
                  ))}

                  <button
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-3 text-slate-700 hover:bg-slate-100"
                    onClick={handleLogout}
                  >
                    <LogOut size={18} className="text-slate-700" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
