import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Skeleton } from "@components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/assets/ui/tabs";
import "@fortawesome/fontawesome-free/css/all.min.css";
import { Toaster } from "../components/ui/toaster";
import { api } from "@/assets/lib/api";
import { usePartListByType } from "../hooks/use-user";

type AdminVisitRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  total_visits: number;
  today_visits: number;
  month_visits: number;
  last_visit_date: string | null;
};

type AdminVisitsSummaryResponse = {
  summary: {
    users_count: number;
    total_visits: number;
    today_visits: number;
    month_visits: number;
  };
  users: AdminVisitRow[];
};

type VisitSeriesPoint = {
  date: string;
  count: number;
};

type AdminUserVisitsResponse = {
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  series: VisitSeriesPoint[];
  total_visits: number;
  today_visits: number;
};

const formatDate = (value?: string | null) => {
  if (!value) return "Never";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
};

const formatShortDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));

function StatCard({
  title,
  value,
  icon,
  colorClass,
  loading,
}: {
  title: string;
  value: number;
  icon: string;
  colorClass: string;
  loading?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <i className={`${icon} ${colorClass}`}></i>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{loading ? <Skeleton className="h-8 w-12" /> : value}</div>
      </CardContent>
    </Card>
  );
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<"overview" | "visits">("overview");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const { data: rPartList, isLoading: isLoadingReading } = usePartListByType("Reading");
  const { data: lPartList, isLoading: isLoadingListening } = usePartListByType("Listening");
  const { data: wPartList, isLoading: isLoadingWriting } = usePartListByType("Writing");
  const { data: sPartList, isLoading: isLoadingSpeaking } = usePartListByType("Speaking");

  const { data: visitSummaryData, isLoading: isVisitSummaryLoading } = useQuery<AdminVisitsSummaryResponse>({
    queryKey: [api.getAdminHomeVisits()],
    enabled: activeTab === "visits",
    refetchOnMount: "always",
  });

  useEffect(() => {
    if (!selectedUserId && visitSummaryData?.users.length) {
      setSelectedUserId(visitSummaryData.users[0]!.id);
    }
  }, [selectedUserId, visitSummaryData?.users]);

  const selectedUserQuery = useQuery<AdminUserVisitsResponse>({
    queryKey: [api.getAdminHomeVisitsByUser(selectedUserId ?? 0)],
    enabled: activeTab === "visits" && Boolean(selectedUserId),
    refetchOnMount: "always",
  });

  const totalReadingTests = Array.isArray(rPartList?.sections) ? rPartList.sections.length : 0;
  const totalListeningTests = Array.isArray(lPartList?.sections) ? lPartList.sections.length : 0;
  const totalWritingTests = Array.isArray(wPartList?.sections) ? wPartList.sections.length : 0;
  const totalSpeakingTests = Array.isArray(sPartList?.sections) ? sPartList.sections.length : 0;

  const visitSummary = visitSummaryData?.summary ?? {
    users_count: 0,
    total_visits: 0,
    today_visits: 0,
    month_visits: 0,
  };

  const selectedUser = selectedUserQuery.data?.user ?? null;
  const visitSeries = selectedUserQuery.data?.series ?? [];

  return (
    <>
      <Toaster />

      <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.20),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.18),_transparent_26%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.14),_transparent_30%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_48%,_#f8fafc_100%)]">
        <div className="pointer-events-none absolute -left-24 top-24 h-72 w-72 rounded-full bg-sky-300/25 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-48 h-80 w-80 rounded-full bg-violet-300/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-96 w-96 rounded-full bg-emerald-300/20 blur-3xl" />

        <header className="relative z-10 border-b border-white/60 bg-white/75 px-8 py-6 shadow-sm backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Dashboard</h2>
              <p className="mt-1 text-slate-600">Overview of your IELTS test management system</p>
            </div>
            <Link href="/admin/create-reading-test">
              <Button className="bg-sky-600 text-white hover:bg-sky-700">
                <i className="fas fa-plus mr-2"></i>
                Create New Test
              </Button>
            </Link>
          </div>
        </header>

        <div className="relative z-10 p-8">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as "overview" | "visits")}
            className="space-y-8"
          >
            <TabsList className="grid h-12 w-full max-w-md grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 bg-white/80 p-1.5 shadow-lg shadow-sky-100/50 backdrop-blur-xl">
              <TabsTrigger
                value="overview"
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition-all data-[state=active]:border data-[state=active]:border-emerald-200 data-[state=active]:bg-emerald-100 data-[state=active]:text-emerald-900 data-[state=active]:shadow-md"
              >
                Overview
              </TabsTrigger>
              <TabsTrigger
                value="visits"
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 transition-all data-[state=active]:border data-[state=active]:border-sky-200 data-[state=active]:bg-sky-600 data-[state=active]:text-white data-[state=active]:shadow-md"
              >
                User Visits
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-8">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
                <StatCard title="Reading Tests" value={totalReadingTests} icon="fas fa-book-reader" colorClass="text-emerald-600" loading={isLoadingReading} />
                <StatCard title="Listening Tests" value={totalListeningTests} icon="fas fa-headphones" colorClass="text-sky-600" loading={isLoadingListening} />
                <StatCard title="Speaking Tests" value={totalSpeakingTests} icon="fas fa-microphone" colorClass="text-violet-600" loading={isLoadingSpeaking} />
                <StatCard title="Writing Tests" value={totalWritingTests} icon="fas fa-pen-fancy" colorClass="text-orange-600" loading={isLoadingWriting} />
              </div>
            </TabsContent>

            <TabsContent value="visits" className="space-y-8">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
                <StatCard title="All Users" value={visitSummary.users_count} icon="fas fa-users" colorClass="text-slate-600" loading={isVisitSummaryLoading} />
                <StatCard title="Total Visits" value={visitSummary.total_visits} icon="fas fa-chart-line" colorClass="text-emerald-600" loading={isVisitSummaryLoading} />
                <StatCard title="Today Visits" value={visitSummary.today_visits} icon="fas fa-calendar-day" colorClass="text-sky-600" loading={isVisitSummaryLoading} />
                <StatCard title="30 Days Visits" value={visitSummary.month_visits} icon="fas fa-calendar-alt" colorClass="text-indigo-600" loading={isVisitSummaryLoading} />
              </div>

              <Card className="overflow-hidden border-white/70 bg-white/80 shadow-lg backdrop-blur-xl">
                <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle>User access line graph</CardTitle>
                  <select
                    className="min-w-[220px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                    value={selectedUserId ?? ""}
                    onChange={(e) => setSelectedUserId(Number(e.target.value))}
                    disabled={!visitSummaryData?.users.length}
                  >
                    {visitSummaryData?.users.length ? (
                      visitSummaryData.users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                        </option>
                      ))
                    ) : (
                      <option value="">No users available</option>
                    )}
                  </select>
                </CardHeader>
                <CardContent className="p-0">
                  {selectedUserQuery.isLoading ? (
                    <div className="p-6">
                      <Skeleton className="h-[360px] w-full rounded-2xl" />
                    </div>
                  ) : selectedUser && visitSeries.length ? (
                    <div className="p-6">
                      <div className="h-[360px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={visitSeries} margin={{ top: 16, right: 24, left: 8, bottom: 24 }}>
                            <CartesianGrid strokeDasharray="4 8" stroke="#e2e8f0" />
                            <XAxis
                              dataKey="date"
                              tickLine={false}
                              axisLine={false}
                              tickFormatter={formatShortDate}
                              tick={{ fill: "#64748b", fontSize: 11 }}
                            />
                            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 11 }} />
                            <Tooltip
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;

                                const point = payload[0]?.payload as VisitSeriesPoint | undefined;
                                if (!point) return null;

                                return (
                                  <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 shadow-lg">
                                    <p className="text-sm font-semibold text-slate-900">{formatShortDate(point.date)}</p>
                                    <p className="mt-1 text-xs text-slate-500">Visits: {point.count}</p>
                                  </div>
                                );
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="count"
                              name="Visits"
                              stroke="#0f766e"
                              strokeWidth={3}
                              dot={{ r: 3, fill: "#ffffff", stroke: "#0f766e", strokeWidth: 2 }}
                              activeDot={{ r: 5 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-[360px] items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
                      No visit data available yet.
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </>
  );
}
