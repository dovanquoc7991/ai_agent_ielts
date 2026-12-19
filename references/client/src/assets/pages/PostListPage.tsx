import { useState, useEffect } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import { Skeleton } from "@components/ui/skeleton";
import { Input } from "@components/ui/input";
import { useToast } from "@hooks/use-toast";
import { queryClient } from "@lib/queryClient";
import { api } from "../lib/api";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@components/ui/alert-dialog";
import { Pagination } from "@components/pagination";
import { FaFileAlt, FaFileAudio, FaRegClock } from "react-icons/fa";
import type { IconType } from "react-icons";
import { FaFileWord, FaPlus, FaSearch } from "react-icons/fa";
import ReviewExportDialog from "../components/ReviewExportDialog";

interface Post {
  id: number;
  title: string;
  content: string;
  type: "rl" | "ws" | "reading" | "listening" | "writing" | "speaking";
  created_at: string;
  updated_at: string;
}

const ITEMS_PER_PAGE = 10;
const POST_TYPES = ["rl", "ws"] as const;

type PostGroup = (typeof POST_TYPES)[number];

const normalizePostType = (type: Post["type"]) => {
  const lower = type.toLowerCase();
  if (lower === "reading" || lower === "listening" || lower === "rl") return "rl" as const;
  return "ws" as const;
};

const groupLabel = (group: PostGroup) =>
  group === "rl" ? "Reading & Listening" : "Writing & Speaking";

const POST_TYPE_CONFIG: Record<PostGroup, {
  title: string;
  Icon: IconType;
  shellClass: string;
  cardClass: string;
  cardStripeClass: string;
  colorClasses: { bg: string; text: string };
  createLink: string;
  editLink: string;
}> = {
  rl: {
    title: "Review: Reading & Listening",
    Icon: FaFileAlt,
    shellClass: "from-sky-50 via-white to-cyan-50",
    cardClass: "border-sky-100 bg-gradient-to-br from-sky-50/80 via-white to-cyan-50/60",
    cardStripeClass: "from-sky-500 via-cyan-400 to-sky-300",
    colorClasses: {
      bg: "bg-sky-100",
      text: "text-sky-700",
    },
    createLink: "/admin/create-stories",
    editLink: "/admin/create-stories",
  },
  ws: {
    title: "Review: Writing & Speaking",
    Icon: FaFileAudio,
    shellClass: "from-violet-50 via-white to-fuchsia-50",
    cardClass: "border-violet-100 bg-gradient-to-br from-violet-50/80 via-white to-fuchsia-50/60",
    cardStripeClass: "from-violet-500 via-fuchsia-400 to-violet-300",
    colorClasses: {
      bg: "bg-violet-100",
      text: "text-violet-700",
    },
    createLink: "/admin/create-stories",
    editLink: "/admin/create-stories",
  },
};

export default function PostListPage() {
  const { toast } = useToast();
  const [selectedType, setSelectedType] = useState<PostGroup>("rl");
  const [currentPage, setCurrentPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [exportOpen, setExportOpen] = useState(false);

  const { data: posts = [], isLoading } = useQuery<Post[]>({
    queryKey: ["posts"],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token = sessionStorage.getItem("auth_token") || localStorage.getItem("auth_token");
      return apiRequest("GET", api.getPosts(), undefined, token);
    },
  });

  const deletePostMutation = useMutation({
    mutationFn: (id: number) => api.deletePost(id),
    onSuccess: () => {
      toast({ title: "Success", description: "Review deleted successfully", duration: 3000 });
      queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to delete review", variant: "destructive", duration: 3000 });
    },
  });

  const filteredPosts = posts
    .filter((post) => normalizePostType(post.type) === selectedType)
    .filter((post) => post.title.toLowerCase().includes(searchQuery.toLowerCase()));

  const totalPages = Math.ceil(filteredPosts.length / ITEMS_PER_PAGE);
  const paginatedPosts = filteredPosts.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedType]);

  const handleDeletePost = (id: number) => {
    deletePostMutation.mutate(id);
  };

  const config = POST_TYPE_CONFIG[selectedType];
  const totalPosts = posts.filter((post) => normalizePostType(post.type) === selectedType).length;
  const visiblePosts = filteredPosts.length;

  return (
    <>
      <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(14,165,233,0.14),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.12),_transparent_25%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.10),_transparent_26%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_45%,_#f8fafc_100%)]">
        <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-40 h-80 w-80 rounded-full bg-violet-300/15 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />

        <header className={`relative z-10 border-b border-white/70 bg-gradient-to-r ${config.shellClass} px-8 py-6 shadow-sm backdrop-blur-xl`}>
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className={`absolute -right-16 top-0 h-40 w-40 rounded-full bg-gradient-to-br ${config.cardStripeClass} opacity-15 blur-3xl`} />
            <div className="absolute -left-12 bottom-0 h-32 w-32 rounded-full bg-white/40 blur-3xl" />
          </div>

          <div className="relative mx-auto flex max-w-7xl flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-full border border-white/70 bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-700 shadow-sm">
                  All Reviews
                </div>
                <div className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200/80">
                  {groupLabel(selectedType)}
                </div>
              </div>
              <div className="max-w-2xl space-y-2">
                <h2 className="text-3xl font-black tracking-tight text-slate-700 sm:text-4xl">{config.title}</h2>
                {/* <p className="text-sm leading-6 text-slate-500 sm:text-base">
                  Manage and organize your reviews with a softer, more airy layout.
                </p> */}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[520px]">
              <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
                <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Total</div>
                  <div className="mt-1 text-3xl font-black tracking-tight text-slate-700">{totalPosts}</div>
                </div>
              </div>
              <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
                <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Showing</div>
                  <div className="mt-1 text-3xl font-black tracking-tight text-slate-700">{visiblePosts}</div>
                </div>
              </div>
              <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
                <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
                <div className="px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Type</div>
                  <div className="mt-1 text-lg font-bold tracking-tight text-slate-700">{groupLabel(selectedType)}</div>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Link href={config.createLink} className="block">
                  <Button
                    className={`h-full min-h-[44px] w-full rounded-3xl border shadow-lg transition-transform hover:-translate-y-0.5 ${
                      selectedType === "rl"
                        ? "border-sky-200 bg-white/90 text-sky-700 hover:bg-sky-50"
                        : "border-violet-200 bg-white/90 text-violet-700 hover:bg-violet-50"
                    }`}
                  >
                    <FaPlus className="mr-2" />
                    Create
                  </Button>
                </Link>
                <Button
                  type="button"
                  onClick={() => setExportOpen(true)}
                  disabled={isLoading || posts.length === 0}
                  className="min-h-[44px] w-full rounded-3xl border border-blue-200 bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-lg transition-transform hover:-translate-y-0.5 hover:from-sky-600 hover:to-blue-700"
                  title="Export reviews to a Word document"
                >
                  <FaFileWord className="mr-2" />
                  Export Word
                </Button>
              </div>
            </div>
          </div>
        </header>

        <div className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Card className="border-white/70 bg-white/80 shadow-lg backdrop-blur-xl">
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
                <div className="lg:col-span-5">
                  <label className="mb-2 block text-sm font-medium text-slate-700">Search</label>
                  <div className="relative">
                    <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="text"
                      placeholder="Search by review title..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-11 pl-10"
                    />
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <label className="mb-2 block text-sm font-medium text-slate-700">Review Type</label>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {POST_TYPES.map((type) => (
                        <Button
                          key={type}
                          onClick={() => setSelectedType(type)}
                          variant={selectedType === type ? "default" : "ghost"}
                          className={`flex-1 min-w-[160px] rounded-xl capitalize ${
                            selectedType === type
                              ? selectedType === "rl"
                                ? "bg-sky-600 text-white hover:bg-sky-700"
                                : "bg-violet-600 text-white hover:bg-violet-700"
                              : "text-slate-700 hover:bg-white"
                          }`}
                        >
                          {groupLabel(type)}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="mt-6 overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-sky-50/40">
              <CardTitle className="text-slate-700">{config.title}</CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              {isLoading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/70 p-4 shadow-sm">
                      <div className="flex items-center space-x-4">
                        <Skeleton className="h-12 w-12 rounded-2xl" />
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-48" />
                          <Skeleton className="h-3 w-32" />
                        </div>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Skeleton className="h-8 w-16" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredPosts.length === 0 ? (
                <div className="py-12 text-center">
                  <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${config.colorClasses.bg} shadow-sm`}>
                    <config.Icon className={`text-2xl ${config.colorClasses.text}`} />
                  </div>
                  <h3 className="mb-2 text-xl font-semibold text-slate-700">
                    No {groupLabel(selectedType)} reviews found
                  </h3>
                  <p className="mb-6 text-slate-600">
                    Create your first {groupLabel(selectedType)} review to get started
                  </p>
                  <Link href={config.createLink}>
                    <Button className={selectedType === "rl" ? "bg-sky-600 text-white hover:bg-sky-700" : "bg-violet-600 text-white hover:bg-violet-700"}>
                      <FaPlus className="mr-2" />
                      Create Review
                    </Button>
                  </Link>
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    {paginatedPosts.map((post, idx) => (
                      <div
                        key={post.id}
                        className={`flex items-center justify-between gap-4 rounded-2xl border p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                          idx % 2 === 0
                            ? "border-slate-200/80 bg-white/85"
                            : `border-slate-200/80 ${selectedType === "rl" ? "bg-sky-50/45" : "bg-violet-50/45"}`
                        }`}
                      >
                        <div className="flex min-w-0 items-center space-x-4">
                          <div className={`flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm ring-1 ring-white/80 ${config.colorClasses.bg}`}>
                            <config.Icon className={config.colorClasses.text} />
                          </div>
                          <div className="min-w-0">
                          <h4 className="truncate text-[15px] font-semibold text-slate-700">{post.title}</h4>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1">
                                <FaRegClock className="shrink-0" />
                                Created on {new Date(post.created_at).toLocaleDateString()}
                              </span>
                              <span className="rounded-full bg-white/80 px-2 py-1 ring-1 ring-slate-200/80">
                                ID #{post.id}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <Link href={`${config.editLink}/${post.id}`}>
                            <Button variant="outline" size="sm" className="border-slate-200 bg-white/80">
                              <i className="fas fa-edit mr-2"></i>Edit
                            </Button>
                          </Link>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="outline" size="sm" className="border-red-200 bg-white/80 text-red-600 hover:bg-red-50 hover:text-red-700">
                                <i className="fas fa-trash mr-2"></i>Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently delete the review "{post.title}".
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeletePost(post.id)} className="bg-red-600 hover:bg-red-700">
                                  Continue
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} className="mt-6" />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <ReviewExportDialog open={exportOpen} onClose={() => setExportOpen(false)} posts={posts} />
    </>
  );
}
