import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { FaArrowRight, FaBook, FaCheckCircle, FaCloud, FaLink } from "react-icons/fa";
import { navigate } from "wouter/use-browser-location";

import { api } from "@/assets/lib/api";
import { apiRequest } from "@/assets/lib/queryClient";
import { useAuth } from "@/assets/hooks/use-auth";
import { useToast } from "@/assets/hooks/use-toast";
import { Button } from "@/assets/ui/button";
import { Card } from "@/assets/ui/card";
import { Skeleton } from "@/assets/ui/skeleton";

type GoogleClassroomStatusResponse = {
  connected: boolean;
  connection?: {
    connected_at?: string;
    last_synced_at?: string | null;
  } | null;
};

type GoogleClassroomCourse = {
  id: string;
  name: string;
  section?: string | null;
  descriptionHeading?: string | null;
  room?: string | null;
  courseState?: string | null;
  enrollmentCode?: string | null;
  alternateLink?: string | null;
  updateTime?: string | null;
};

type GoogleClassroomCoursesResponse = {
  courses: GoogleClassroomCourse[];
};

type GoogleClassroomCourseWork = {
  id: string;
  title: string;
  description?: string | null;
  state?: string | null;
  maxPoints?: number | null;
  dueDate?: { year?: number; month?: number; day?: number } | null;
  dueTime?: { hours?: number; minutes?: number; seconds?: number } | null;
  updateTime?: string | null;
  alternateLink?: string | null;
  materials?: unknown[];
};

type GoogleClassroomCourseWorkResponse = {
  courseWork: GoogleClassroomCourseWork[];
};

type GoogleClassroomStudentSubmission = {
  id: string;
  state?: string | null;
  late?: boolean | null;
  updateTime?: string | null;
  alternateLink?: string | null;
};

type GoogleClassroomStudentSubmissionsResponse = {
  studentSubmissions: GoogleClassroomStudentSubmission[];
};

const formatDate = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

const formatDueDate = (dueDate?: GoogleClassroomCourseWork["dueDate"], dueTime?: GoogleClassroomCourseWork["dueTime"]) => {
  if (!dueDate) return "No due date";
  const year = dueDate.year ?? new Date().getFullYear();
  const month = (dueDate.month ?? 1) - 1;
  const day = dueDate.day ?? 1;
  const hours = dueTime?.hours ?? 0;
  const minutes = dueTime?.minutes ?? 0;
  const seconds = dueTime?.seconds ?? 0;
  const date = new Date(year, month, day, hours, minutes, seconds);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

const getCourseWorkDueDate = (work: GoogleClassroomCourseWork) => {
  if (!work.dueDate) return null;

  const year = work.dueDate.year ?? new Date().getFullYear();
  const month = (work.dueDate.month ?? 1) - 1;
  const day = work.dueDate.day ?? 1;
  const hours = work.dueTime?.hours ?? 23;
  const minutes = work.dueTime?.minutes ?? 59;
  const seconds = work.dueTime?.seconds ?? 59;

  return new Date(year, month, day, hours, minutes, seconds);
};

const normalizeSubmissionState = (submission?: GoogleClassroomStudentSubmission | null) => {
  const state = submission?.state?.toUpperCase();
  if (state === "TURNED_IN" || state === "RETURNED") {
    return "submitted";
  }

  return "not_submitted";
};

type AssignmentTab = "todo" | "submitted" | "overdue";

export default function GoogleClassroomPage() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [isConnectingClassroom, setIsConnectingClassroom] = useState(false);
  const [isDisconnectingClassroom, setIsDisconnectingClassroom] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeAssignmentTab, setActiveAssignmentTab] = useState<AssignmentTab>("todo");
  const requestedCourseIdRef = useRef<string | null>(null);
  const classroomAutoRefreshMs = 60_000;
  const classroomSyncIntervalMs = 5 * 60_000;

  useEffect(() => {
    requestedCourseIdRef.current = new URLSearchParams(window.location.search).get("courseId");
  }, []);

  const { data: classroomStatus, isLoading: isClassroomStatusLoading, refetch: refetchClassroomStatus } = useQuery<GoogleClassroomStatusResponse>({
    queryKey: [api.getGoogleClassroomStatus()],
    queryFn: async () => apiRequest("GET", api.getGoogleClassroomStatus()),
    enabled: isAuthenticated,
    refetchOnMount: "always",
    refetchInterval: classroomAutoRefreshMs,
    refetchIntervalInBackground: true,
  });

  const { data: classroomCourses, isLoading: isClassroomCoursesLoading, refetch: refetchClassroomCourses } = useQuery<GoogleClassroomCoursesResponse>({
    queryKey: [api.getGoogleClassroomCourses()],
    queryFn: async () => apiRequest("GET", api.getGoogleClassroomCourses()),
    enabled: isAuthenticated && Boolean(classroomStatus?.connected),
    refetchOnMount: "always",
    refetchInterval: classroomStatus?.connected ? classroomAutoRefreshMs : false,
    refetchIntervalInBackground: true,
  });

  const selectedCourse = useMemo(
    () => classroomCourses?.courses?.find((course) => course.id === selectedCourseId) ?? null,
    [classroomCourses?.courses, selectedCourseId]
  );
  const selectedCourseLink = selectedCourse?.alternateLink ?? undefined;

  const { data: courseWorkData, isLoading: isCourseWorkLoading, error: courseWorkError } = useQuery<GoogleClassroomCourseWorkResponse>({
    queryKey: [api.getGoogleClassroomCourseWork(selectedCourseId ?? "")],
    queryFn: async () => apiRequest("GET", api.getGoogleClassroomCourseWork(selectedCourseId ?? "")),
    enabled: isAuthenticated && Boolean(classroomStatus?.connected && selectedCourseId),
    refetchOnMount: "always",
    refetchInterval: classroomStatus?.connected && selectedCourseId ? classroomAutoRefreshMs : false,
    refetchIntervalInBackground: true,
  });

  const courseWorkItems = courseWorkData?.courseWork ?? [];

  const submissionQueries = useQueries({
    queries: courseWorkItems.map((work) => ({
      queryKey: [api.getGoogleClassroomSubmissions(selectedCourseId ?? "", work.id)],
      queryFn: async () =>
        apiRequest("GET", api.getGoogleClassroomSubmissions(selectedCourseId ?? "", work.id)),
      enabled: isAuthenticated && Boolean(classroomStatus?.connected && selectedCourseId),
      refetchOnMount: "always" as const,
      refetchInterval: classroomStatus?.connected && selectedCourseId ? classroomAutoRefreshMs : false,
      refetchIntervalInBackground: true,
      retry: false,
    })),
  });

  const courseWorkWithStatus = useMemo(() => {
    const now = Date.now();

    return courseWorkItems.map((work, index) => {
      const submissionData = submissionQueries[index]?.data as GoogleClassroomStudentSubmissionsResponse | undefined;
      const submission = submissionData?.studentSubmissions?.[0] ?? null;
      const submissionState = normalizeSubmissionState(submission);
      const dueDate = getCourseWorkDueDate(work);
      const isOverdue = submissionState !== "submitted" && !!dueDate && dueDate.getTime() < now;
      const category: AssignmentTab = submissionState === "submitted" ? "submitted" : isOverdue ? "overdue" : "todo";

      return {
        ...work,
        category,
        submissionState,
      };
    });
  }, [courseWorkItems, submissionQueries]);

  const assignmentTabCounts = useMemo(
    () =>
      courseWorkWithStatus.reduce(
        (acc, work) => {
          acc[work.category] += 1;
          return acc;
        },
        { todo: 0, submitted: 0, overdue: 0 } as Record<AssignmentTab, number>
      ),
    [courseWorkWithStatus]
  );

  const filteredCourseWorkItems = useMemo(
    () => courseWorkWithStatus.filter((work) => work.category === activeAssignmentTab),
    [activeAssignmentTab, courseWorkWithStatus]
  );

  useEffect(() => {
    if (!classroomStatus?.connected) {
      setSelectedCourseId(null);
      return;
    }

    const courses = classroomCourses?.courses ?? [];
    if (!courses.length) return;

    if (selectedCourseId && courses.some((course) => course.id === selectedCourseId)) {
      return;
    }

    const requestedCourseId = requestedCourseIdRef.current;
    const requestedCourse = requestedCourseId ? courses.find((course) => course.id === requestedCourseId) : null;
    setSelectedCourseId(requestedCourse?.id ?? courses[0].id);
  }, [classroomCourses?.courses, classroomStatus?.connected, selectedCourseId]);

  const handleConnectClassroom = async () => {
    setIsConnectingClassroom(true);
    try {
      const response = await api.connectGoogleClassroom();
      const authUrl = (response as { auth_url?: string } | undefined)?.auth_url;
      if (!authUrl) throw new Error("Missing Google Classroom auth URL.");
      window.location.assign(authUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again later.";
      toast({
        title: "Could not start Google Classroom connection",
        description: message,
        variant: "destructive",
      });
      setIsConnectingClassroom(false);
    }
  };

  const handleDisconnectClassroom = async () => {
    setIsDisconnectingClassroom(true);
    try {
      await api.disconnectGoogleClassroom();
      toast({
        title: "Google Classroom disconnected",
        description: "The Classroom integration has been removed from your account.",
      });
      await Promise.all([refetchClassroomStatus(), refetchClassroomCourses()]);
      setSelectedCourseId(null);
    } catch {
      toast({
        title: "Could not disconnect Google Classroom",
        description: "Please try again later.",
        variant: "destructive",
      });
    } finally {
      setIsDisconnectingClassroom(false);
    }
  };

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    navigate(`/classroom?courseId=${encodeURIComponent(courseId)}`, { replace: true });
  };

  useEffect(() => {
    if (!classroomStatus?.connected) return;

    let cancelled = false;

    const syncClassroom = async () => {
      try {
        await api.syncGoogleClassroom();
        if (cancelled) return;
        await Promise.all([refetchClassroomStatus(), refetchClassroomCourses()]);
      } catch {
        // Keep the sync silent so the page feels automatic.
      }
    };

    syncClassroom();

    const interval = window.setInterval(syncClassroom, classroomSyncIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [classroomStatus?.connected, refetchClassroomCourses, refetchClassroomStatus]);

  return (
    <div className="space-y-6 rounded-[32px] bg-[radial-gradient(circle_at_top_right,_rgba(14,165,233,0.12),_transparent_34%),radial-gradient(circle_at_left,_rgba(59,130,246,0.08),_transparent_28%),linear-gradient(180deg,_rgba(248,252,255,0.98)_0%,_rgba(255,255,255,1)_26%)] p-1">
      <section className="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/90 shadow-[0_20px_60px_rgba(15,23,42,0.08)] backdrop-blur">
        <div className="border-b border-slate-100 bg-gradient-to-r from-sky-50/80 via-white to-indigo-50/50 px-6 py-5">
          <div className="inline-flex rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-700 shadow-sm">
            Classroom
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">Google Classroom</h1>
          <p className="mt-2 max-w-2xl text-slate-600">
            View your classes and coursework directly inside this website.
          </p>
        </div>

        <div className="px-6 py-6">
          <div className="flex flex-col gap-4 rounded-3xl border border-sky-100/80 bg-[linear-gradient(135deg,rgba(255,255,255,0.95)_0%,rgba(239,246,255,0.86)_100%)] p-5 shadow-[0_10px_30px_rgba(14,165,233,0.08)] transition-transform hover:-translate-y-0.5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-100 to-cyan-200 text-sky-700 shadow-sm">
                <FaCloud className="text-xl" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">Classroom sync</h2>
                  {isClassroomStatusLoading ? (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500 shadow-sm">
                      Checking status...
                    </span>
                  ) : classroomStatus?.connected ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 shadow-sm">
                      <FaCheckCircle className="text-[10px]" />
                      Connected
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-700 shadow-sm">
                      Not connected
                    </span>
                  )}
                </div>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                  Sync courses, coursework, and student submissions from Google Classroom.
                </p>
                {classroomStatus?.connection?.connected_at && (
                  <p className="mt-2 text-xs text-slate-500">
                    Connected at {new Date(classroomStatus.connection.connected_at).toLocaleString()}
                  </p>
                )}
                {classroomStatus?.connection?.last_synced_at && (
                  <p className="mt-1 text-xs text-slate-500">
                    Last synced at {new Date(classroomStatus.connection.last_synced_at).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              {classroomStatus?.connected ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDisconnectClassroom}
                    disabled={isDisconnectingClassroom}
                    className="rounded-xl border-sky-200/80 bg-white text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-50"
                    >
                    {isDisconnectingClassroom ? "Disconnecting..." : "Disconnect"}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  onClick={handleConnectClassroom}
                  disabled={isConnectingClassroom}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-600 text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-700"
                >
                  <FaLink />
                  {isConnectingClassroom ? "Opening..." : "Connect Classroom"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {classroomStatus?.connected ? (
        <section className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/90 shadow-[0_16px_48px_rgba(15,23,42,0.07)] backdrop-blur">
            <div className="border-b border-slate-100 bg-gradient-to-b from-white to-slate-50/70 px-6 py-5">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">Classes</h2>
              <p className="mt-1 text-sm text-slate-600">
                {isClassroomCoursesLoading
                  ? "Loading classes..."
                  : `${classroomCourses?.courses?.length ?? 0} class${(classroomCourses?.courses?.length ?? 0) === 1 ? "" : "es"} found.`}
              </p>
            </div>

            <div className="max-h-[70vh] space-y-3 overflow-y-auto p-4">
              {isClassroomCoursesLoading ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="rounded-2xl border border-slate-100 bg-gradient-to-br from-slate-50 to-white p-4 shadow-sm">
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="mt-3 h-4 w-1/2" />
                    <Skeleton className="mt-2 h-4 w-2/3" />
                  </div>
                ))
              ) : classroomCourses?.courses?.length ? (
                classroomCourses.courses.map((course) => {
                  const isActive = selectedCourseId === course.id;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => handleSelectCourse(course.id)}
                      className={`group w-full rounded-2xl border p-4 text-left transition duration-200 ${
                        isActive
                          ? "border-sky-300 bg-gradient-to-br from-sky-50 to-white shadow-md shadow-sky-100"
                          : "border-slate-100 bg-white hover:-translate-y-0.5 hover:border-sky-200 hover:bg-sky-50/40 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <div className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-gradient-to-br from-sky-100 to-cyan-200 text-sky-700 shadow-sm transition group-hover:scale-105">
                              <FaBook className="text-sm" />
                            </div>
                            <h3 className="truncate text-sm font-semibold text-slate-900">{course.name}</h3>
                          </div>
                          {course.section && <p className="mt-2 text-xs text-slate-500">Section: {course.section}</p>}
                        </div>
                        {course.courseState && (
                          <span className="rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-500 shadow-sm">
                            {course.courseState}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-500">
                        <span>{course.room ? `Room ${course.room}` : "Classroom course"}</span>
                        <span className="inline-flex items-center gap-1 font-medium text-sky-700 transition group-hover:translate-x-0.5">
                          Open
                          <FaArrowRight className="text-[10px]" />
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/70 px-4 py-8 text-center text-sm text-slate-500">
                  No Google Classroom classes found yet.
                </div>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/90 shadow-[0_16px_48px_rgba(15,23,42,0.07)] backdrop-blur">
            <div className="border-b border-slate-100 bg-gradient-to-b from-white to-slate-50/70 px-6 py-5">
              <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight text-slate-900">
                    {selectedCourse?.name ?? "Select a class"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {selectedCourse
                      ? "Assignments and coursework for the selected class."
                      : "Click a class on the left to see its assignments."}
                  </p>
                </div>
                {selectedCourseLink && (
                  <button
                    type="button"
                    onClick={() => window.open(selectedCourseLink, "_blank", "noreferrer")}
                    className="inline-flex items-center gap-2 rounded-full border border-sky-200/80 bg-white px-4 py-2 text-sm font-medium text-sky-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-50"
                  >
                    Open in Classroom
                  </button>
                )}
              </div>
              {selectedCourse && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                  {selectedCourse.section && <span>Section: {selectedCourse.section}</span>}
                  {selectedCourse.room && <span>Room: {selectedCourse.room}</span>}
                  {selectedCourse.updateTime && <span>Updated: {formatDate(selectedCourse.updateTime)}</span>}
                </div>
              )}
            </div>

            <div className="px-6 py-6">
              {isCourseWorkLoading ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="rounded-2xl border border-slate-100 bg-gradient-to-br from-slate-50 to-white p-4 shadow-sm">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="mt-3 h-4 w-1/2" />
                      <Skeleton className="mt-4 h-16 w-full" />
                    </div>
                  ))}
                </div>
              ) : courseWorkError ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-5 text-sm text-rose-700 shadow-sm">
                  Could not load coursework for this class.{" "}
                  {courseWorkError instanceof Error ? courseWorkError.message : ""}
                </div>
              ) : courseWorkData?.courseWork?.length ? (
                <>
                  <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-2">
                    {[
                      { key: "todo", label: "Cần làm", tone: "bg-amber-500 text-white", count: assignmentTabCounts.todo },
                      { key: "submitted", label: "Đã nộp", tone: "bg-emerald-500 text-white", count: assignmentTabCounts.submitted },
                      { key: "overdue", label: "Hết hạn", tone: "bg-rose-500 text-white", count: assignmentTabCounts.overdue },
                    ].map((tab) => {
                      const isActive = activeAssignmentTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setActiveAssignmentTab(tab.key as AssignmentTab)}
                          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                            isActive
                              ? `${tab.tone} shadow-sm`
                              : "bg-white text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {filteredCourseWorkItems.length ? (
                      filteredCourseWorkItems.map((work) => {
                        const workLink = work.alternateLink ?? undefined;
                        const statusLabel =
                          work.category === "submitted"
                            ? "Đã nộp"
                            : work.category === "overdue"
                              ? "Hết hạn"
                              : "Cần làm";
                        const statusClass =
                          work.category === "submitted"
                            ? "bg-emerald-100 text-emerald-700"
                            : work.category === "overdue"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-700";

                        return (
                          <div
                            key={work.id}
                            className="rounded-2xl border border-sky-100/80 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(239,246,255,0.72)_100%)] p-4 shadow-[0_10px_30px_rgba(14,165,233,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(14,165,233,0.12)]"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-semibold text-slate-900">{work.title}</h3>
                                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusClass}`}>
                                    {statusLabel}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs text-slate-500">
                                  {work.state ?? "PUBLISHED"}
                                  {typeof work.maxPoints === "number" ? ` · ${work.maxPoints} points` : ""}
                                </p>
                              </div>

                              {workLink && (
                                <button
                                  type="button"
                                  onClick={() => window.open(workLink, "_blank", "noreferrer")}
                                  className="inline-flex items-center gap-1 rounded-full border border-sky-100 bg-white px-3 py-1.5 text-xs font-medium text-sky-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-50"
                                >
                                  Open
                                </button>
                              )}
                            </div>

                            {work.description && (
                              <p className="mt-3 line-clamp-4 text-sm leading-6 text-slate-600">
                                {work.description}
                              </p>
                            )}

                            <div className="mt-4 flex flex-wrap gap-2 text-xs">
                              <span className="rounded-full bg-white px-2.5 py-1 text-slate-500 shadow-sm">
                                Due: {formatDueDate(work.dueDate, work.dueTime)}
                              </span>
                              {work.materials?.length ? (
                                <span className="rounded-full bg-sky-100 px-2.5 py-1 font-medium text-sky-700 shadow-sm">
                                  {work.materials.length} material{work.materials.length === 1 ? "" : "s"}
                                </span>
                              ) : null}
                            </div>

                            {work.updateTime && (
                              <p className="mt-3 text-xs text-slate-500">Updated {formatDate(work.updateTime)}</p>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="md:col-span-2 flex min-h-60 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
                        <FaBook className="text-4xl text-slate-300" />
                        <p className="mt-4 text-lg font-medium text-slate-500">
                          {activeAssignmentTab === "submitted"
                            ? "No submitted assignments"
                            : activeAssignmentTab === "overdue"
                              ? "No overdue assignments"
                              : "No assignments to do"}
                        </p>
                        <p className="mt-2 max-w-md text-sm text-slate-400">
                          {activeAssignmentTab === "submitted"
                            ? "Assignments you have turned in will show up here."
                            : activeAssignmentTab === "overdue"
                              ? "Late assignments will appear here once the due date has passed."
                              : "Assignments that are still open will appear here."}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex min-h-60 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-10 text-center">
                  <FaBook className="text-4xl text-slate-300" />
                  <p className="mt-4 text-lg font-medium text-slate-500">No coursework in this class</p>
                  <p className="mt-2 max-w-md text-sm text-slate-400">
                    If the class has assignments, they will appear here after syncing.
                  </p>
                </div>
              )}
            </div>
          </Card>
        </section>
      ) : (
        <Card className="rounded-[28px] border border-dashed border-slate-200 bg-white/90 p-6 shadow-sm">
          <div className="flex min-h-72 flex-col items-center justify-center text-center">
            <FaCloud className="text-5xl text-sky-300" />
            <h2 className="mt-4 text-xl font-semibold text-slate-800">Connect Google Classroom first</h2>
            <p className="mt-2 max-w-xl text-sm text-slate-500">
              Once connected, you can browse classes and assignments directly on this page.
            </p>
            <Button
              type="button"
              onClick={handleConnectClassroom}
              disabled={isConnectingClassroom}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sky-600 text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-sky-700"
            >
              <FaLink />
              {isConnectingClassroom ? "Opening..." : "Connect Classroom"}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
