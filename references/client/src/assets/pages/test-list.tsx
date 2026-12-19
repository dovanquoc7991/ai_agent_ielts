import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Link } from "wouter";
import { Button } from "@components/ui/button";
import { Card, CardContent } from "@components/ui/card";
import { Badge } from "@components/ui/badge";
import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { Skeleton } from "@components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@components/ui/alert-dialog";
import {
  FaBookOpen,
  FaClock,
  FaEdit,
  FaFilter,
  FaHeadphones,
  FaLayerGroup,
  FaMicrophone,
  FaPlus,
  FaSearch,
  FaTrash,
  FaPenFancy,
  FaFileExport,
  FaFileImport,
} from "react-icons/fa";

import { Pagination } from "../components/pagination";
import { useDeleteExam, usePartListByType } from "../hooks/use-user";
import { queryClient } from "@lib/queryClient";
import { useToast } from "@hooks/use-toast";
import {
  downloadJson,
  fetchExportedTest,
  importTest,
  parseImportedTests,
  safeFileName,
} from "@lib/test-json";

const ITEMS_PER_PAGE = 30;

type TestType = "Reading" | "Listening" | "Writing" | "Speaking";
type PartFilterValue = "all" | string;
type ContentStatusFilter =
  | "all"
  | "has_explanation"
  | "missing_explanation"
  | "has_script"
  | "missing_script";

type TestTypeConfig = {
  title: string;
  description: string;
  Icon: ComponentType<{ className?: string }>;
  shellClass: string;
  iconClass: string;
  cardClass: string;
  cardStripeClass: string;
  buttonClass: string;
  createLink: string;
  editLinkBase: string;
};

const TEST_TYPE_CONFIG: Record<TestType, TestTypeConfig> = {
  Reading: {
    title: "Reading Tests",
    description: "",
    Icon: FaBookOpen,
    shellClass: "from-sky-50 via-white to-cyan-50",
    iconClass: "bg-sky-100 text-sky-700",
    cardClass: "border-sky-100 bg-gradient-to-br from-sky-50/80 via-white to-cyan-50/60",
    cardStripeClass: "from-sky-500 via-cyan-400 to-sky-300",
    buttonClass: "bg-sky-600 hover:bg-sky-700",
    createLink: "/admin/create-reading-test",
    editLinkBase: "/admin/create-reading-test",
  },
  Listening: {
    title: "Listening Tests",
    description: "",
    Icon: FaHeadphones,
    shellClass: "from-emerald-50 via-white to-teal-50",
    iconClass: "bg-emerald-100 text-emerald-700",
    cardClass: "border-emerald-100 bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/60",
    cardStripeClass: "from-emerald-500 via-teal-400 to-emerald-300",
    buttonClass: "bg-emerald-600 hover:bg-emerald-700",
    createLink: "/admin/create-listening-test",
    editLinkBase: "/admin/create-listening-test",
  },
  Writing: {
    title: "Writing Tests",
    description: "",
    Icon: FaPenFancy,
    shellClass: "from-violet-50 via-white to-fuchsia-50",
    iconClass: "bg-violet-100 text-violet-700",
    cardClass: "border-violet-100 bg-gradient-to-br from-violet-50/80 via-white to-fuchsia-50/60",
    cardStripeClass: "from-violet-500 via-fuchsia-400 to-violet-300",
    buttonClass: "bg-violet-600 hover:bg-violet-700",
    createLink: "/admin/create-writing-test",
    editLinkBase: "/admin/create-writing-test",
  },
  Speaking: {
    title: "Speaking Tests",
    description: "",
    Icon: FaMicrophone,
    shellClass: "from-orange-50 via-white to-amber-50",
    iconClass: "bg-orange-100 text-orange-700",
    cardClass: "border-orange-100 bg-gradient-to-br from-orange-50/80 via-white to-amber-50/60",
    cardStripeClass: "from-orange-500 via-amber-400 to-orange-300",
    buttonClass: "bg-orange-600 hover:bg-orange-700",
    createLink: "/admin/create-speaking-test",
    editLinkBase: "/admin/create-speaking-test",
  },
};

const AVAILABLE_TEST_TYPES = ["Reading", "Listening", "Writing", "Speaking"] as const;

const formatDate = (value?: string | null) => {
  if (!value) return "Unknown date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

export default function TestList() {
  const { toast } = useToast();
  const deleteExamMutation = useDeleteExam();

  const [selectedType, setSelectedType] = useState<TestType>(() => {
    const typeFromQuery =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("type")
        : null;
    const normalizedType = typeFromQuery
      ? ((typeFromQuery.charAt(0).toUpperCase() + typeFromQuery.slice(1).toLowerCase()) as TestType)
      : null;

    return normalizedType && AVAILABLE_TEST_TYPES.includes(normalizedType)
      ? normalizedType
      : "Reading";
  });
  const [selectedPart, setSelectedPart] = useState<PartFilterValue>(() => {
    if (typeof window === "undefined") return "all";
    const partFromQuery = new URLSearchParams(window.location.search).get("part");
    return partFromQuery && /^\d+$/.test(partFromQuery) ? partFromQuery : "all";
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [contentStatus, setContentStatus] = useState<ContentStatusFilter>("all");

  const { data: partList, isLoading } = usePartListByType(selectedType, { lite: true });
  const config = TEST_TYPE_CONFIG[selectedType];

  const rawTests = useMemo(
    () => (Array.isArray(partList?.sections) ? partList.sections : []),
    [partList?.sections]
  );

  const availableParts = useMemo(() => {
    return [...new Set(rawTests.map((test) => test.part_number))]
      .filter((partNumber) => Number.isFinite(partNumber))
      .sort((a, b) => a - b);
  }, [rawTests]);

  const supportsExplanationStatus = selectedType === "Reading" || selectedType === "Listening";
  const supportsScriptStatus = selectedType === "Listening";

  const hasContent = (value?: string | null) => Boolean(String(value ?? "").trim());
  const hasExplanation = (test: any) =>
    typeof test?.has_explanation === "boolean"
      ? test.has_explanation
      : hasContent(test.explanation);
  const hasScript = (test: any) =>
    typeof test?.has_script === "boolean"
      ? test.has_script
      : hasContent(test.passage);

  const selectedPartNumber = selectedPart === "all" ? null : Number(selectedPart);

  const filteredTests = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();

    return rawTests.filter((test) => {
      const matchesPart = selectedPartNumber === null || test.part_number === selectedPartNumber;
      const matchesSearch = !keyword || test.title?.toLowerCase().includes(keyword);
      const matchesContentStatus =
        contentStatus === "all"
          ? true
          : contentStatus === "has_explanation"
            ? hasExplanation(test)
            : contentStatus === "missing_explanation"
              ? !hasExplanation(test)
              : contentStatus === "has_script"
                ? hasScript(test)
                : contentStatus === "missing_script"
                  ? !hasScript(test)
                  : true;

      return matchesPart && matchesSearch && matchesContentStatus;
    });
  }, [rawTests, searchQuery, selectedPartNumber, contentStatus]);

  const sortedTests = useMemo(() => {
    return [...filteredTests].sort((a, b) => {
      if (a.part_number !== b.part_number) return a.part_number - b.part_number;
      const titleCompare = a.title.localeCompare(b.title, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      if (titleCompare !== 0) return titleCompare;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [filteredTests]);

  const totalPages = Math.ceil(sortedTests.length / ITEMS_PER_PAGE);
  const paginatedTests = sortedTests.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const hasActiveFilters = Boolean(searchQuery.trim()) || selectedPart !== "all" || contentStatus !== "all";

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedType, selectedPart]);

  useEffect(() => {
    if (selectedType === "Writing" || selectedType === "Speaking") {
      setContentStatus("all");
      return;
    }

    if (selectedType === "Reading" && (contentStatus === "has_script" || contentStatus === "missing_script")) {
      setContentStatus("all");
    }
  }, [selectedType, contentStatus]);

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedPart("all");
    setContentStatus("all");
  };

  const handleDeleteTest = async (id: number) => {
    deleteExamMutation.mutate(id, {
      onSuccess: () => {
        toast({
          title: "Success",
          description: "Test deleted successfully",
          duration: 3000,
        });
        queryClient.invalidateQueries({ queryKey: ["part-list-by-type", selectedType] });
      },
      onError: () => {
        toast({
          title: "Error",
          description: "Failed to delete test",
          variant: "destructive",
          duration: 3000,
        });
      },
    });
  };

  const supportsJson = selectedType === "Reading" || selectedType === "Listening";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonBusy, setJsonBusy] = useState(false);

  const handleExportOne = async (test: any) => {
    if (!supportsJson) return;
    setJsonBusy(true);
    try {
      const data = await fetchExportedTest(test.id, selectedType as "Reading" | "Listening");
      downloadJson(data, `${selectedType.toLowerCase()}-part${data.part_number}-${safeFileName(data.title)}.json`);
    } catch {
      toast({ title: "Error", description: "Failed to export test", variant: "destructive", duration: 3000 });
    } finally {
      setJsonBusy(false);
    }
  };

  const handleExportAll = async () => {
    if (!supportsJson || sortedTests.length === 0) return;
    setJsonBusy(true);
    try {
      const tests = [];
      for (const test of sortedTests) {
        tests.push(await fetchExportedTest(test.id, selectedType as "Reading" | "Listening"));
      }
      downloadJson({ tests }, `${selectedType.toLowerCase()}-tests-${tests.length}.json`);
      toast({ title: "Success", description: `Exported ${tests.length} tests`, duration: 3000 });
    } catch {
      toast({ title: "Error", description: "Failed to export tests", variant: "destructive", duration: 3000 });
    } finally {
      setJsonBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setJsonBusy(true);
    try {
      const tests = parseImportedTests(await file.text());
      let done = 0;
      for (const t of tests) {
        try {
          await importTest(t);
          done++;
        } catch {
          toast({ title: "Import failed", description: `"${t.title}" could not be created`, variant: "destructive", duration: 4000 });
        }
      }
      queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Reading"] });
      queryClient.invalidateQueries({ queryKey: ["part-list-by-type", "Listening"] });
      if (done > 0) {
        toast({ title: "Success", description: `Imported ${done}/${tests.length} test(s)`, duration: 3000 });
      }
    } catch (err: any) {
      toast({ title: "Invalid file", description: err?.message || "Cannot read JSON file", variant: "destructive", duration: 4000 });
    } finally {
      setJsonBusy(false);
    }
  };

  const totalTests = rawTests.length;
  const visibleTests = sortedTests.length;
  const activePartLabel = selectedPart === "all" ? "All parts" : `Part ${selectedPart}`;
  const contentStatusLabel =
    contentStatus === "all"
      ? "All content statuses"
      : contentStatus === "has_explanation"
        ? "Has explanation"
        : contentStatus === "missing_explanation"
          ? "Missing explanation"
          : contentStatus === "has_script"
            ? "Has script"
            : "Missing script";

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(14,165,233,0.14),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.12),_transparent_25%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.10),_transparent_26%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_45%,_#f8fafc_100%)]">
      <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
      <div className="pointer-events-none absolute right-0 top-40 h-80 w-80 rounded-full bg-violet-300/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />

      <header className={`relative z-10 border-b border-white/70 bg-gradient-to-r ${config.shellClass} px-6 py-6 shadow-sm backdrop-blur-xl sm:px-8`}>
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className={`absolute -right-16 top-0 h-40 w-40 rounded-full bg-gradient-to-br ${config.cardStripeClass} opacity-15 blur-3xl`} />
          <div className="absolute -left-12 bottom-0 h-32 w-32 rounded-full bg-white/40 blur-3xl" />
        </div>

        <div className="relative mx-auto flex max-w-7xl flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="border-white/70 bg-white/80 text-slate-700 shadow-sm">
                All Tests
              </Badge>
              <Badge className={`border-0 bg-slate-900 text-white shadow-sm ${config.buttonClass}`}>
                {selectedType}
              </Badge>
            </div>
            <div className="max-w-2xl space-y-2">
              <h2 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">{config.title}</h2>
              <p className="text-sm leading-6 text-slate-600 sm:text-base">{config.description}</p>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:min-w-[520px]">
          {supportsJson ? (
            <div className="flex flex-wrap justify-end gap-2">
              <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
              <Button type="button" variant="outline" disabled={jsonBusy} onClick={() => fileInputRef.current?.click()} className="bg-white/80">
                <FaFileImport className="mr-2" />
                Import JSON
              </Button>
              <Button type="button" variant="outline" disabled={jsonBusy || sortedTests.length === 0} onClick={handleExportAll} className="bg-white/80">
                <FaFileExport className="mr-2" />
                Export shown ({sortedTests.length})
              </Button>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
              <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
              <div className="px-4 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Total</div>
                <div className="mt-1 text-3xl font-black tracking-tight text-slate-900">{totalTests}</div>
              </div>
            </div>
            <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
              <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
              <div className="px-4 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Showing</div>
                <div className="mt-1 text-3xl font-black tracking-tight text-slate-900">{visibleTests}</div>
              </div>
            </div>
            <div className={`overflow-hidden rounded-3xl border shadow-lg backdrop-blur-xl ${config.cardClass}`}>
              <div className={`h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
              <div className="px-4 py-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Parts</div>
                <div className="mt-1 text-3xl font-black tracking-tight text-slate-900">{availableParts.length}</div>
              </div>
            </div>
            <Link href={config.createLink} className="block">
              <Button className={`h-full w-full rounded-3xl border border-white/70 text-white shadow-lg transition-transform hover:-translate-y-0.5 ${config.buttonClass}`}>
                <FaPlus className="mr-2" />
                Create
              </Button>
            </Link>
          </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Card className="border-white/70 bg-white/80 shadow-lg backdrop-blur-xl">
          <CardContent className="p-4 sm:p-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-5">
                <label className="mb-2 block text-sm font-medium text-slate-700">Search</label>
                <div className="relative">
                  <FaSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="text"
                    placeholder="Search test title..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-11 pl-10"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="mb-2 block text-sm font-medium text-slate-700">Skill</label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <Select
                    value={selectedType}
                    onValueChange={(value) => setSelectedType(value as TestType)}
                  >
                    <SelectTrigger className="h-11 border-0 bg-transparent shadow-none focus:ring-0">
                      <SelectValue placeholder="Select skill" />
                    </SelectTrigger>
                    <SelectContent>
                      {AVAILABLE_TEST_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="lg:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">Part</label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <Select value={selectedPart} onValueChange={setSelectedPart}>
                    <SelectTrigger className="h-11 border-0 bg-transparent shadow-none focus:ring-0">
                      <SelectValue placeholder="Filter by part" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All parts</SelectItem>
                      {availableParts.map((partNumber) => (
                        <SelectItem key={partNumber} value={String(partNumber)}>
                          Part {partNumber}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="lg:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">Content</label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <Select value={contentStatus} onValueChange={(value) => setContentStatus(value as ContentStatusFilter)}>
                    <SelectTrigger className="h-11 border-0 bg-transparent shadow-none focus:ring-0">
                      <SelectValue placeholder="Filter content" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All content</SelectItem>
                      {supportsExplanationStatus ? (
                        <>
                          <SelectItem value="has_explanation">Has explanation</SelectItem>
                          <SelectItem value="missing_explanation">Missing explanation</SelectItem>
                        </>
                      ) : null}
                      {supportsScriptStatus ? (
                        <>
                          <SelectItem value="has_script">Has script</SelectItem>
                          <SelectItem value="missing_script">Missing script</SelectItem>
                        </>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex lg:col-span-2 lg:h-full lg:items-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearFilters}
                  disabled={!hasActiveFilters}
                  className="h-11 w-full whitespace-nowrap"
                >
                  <FaFilter className="mr-2" />
                  Reset
                </Button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Badge variant="outline" className="border-slate-200 bg-white">
                {activePartLabel}
              </Badge>
              {searchQuery.trim() ? (
                <Badge variant="outline" className="border-slate-200 bg-white">
                  Search: {searchQuery.trim()}
                </Badge>
              ) : null}
              {contentStatus !== "all" ? (
                <Badge variant="outline" className="border-slate-200 bg-white">
                  {contentStatusLabel}
                </Badge>
              ) : null}
              <span>
                Showing <strong className="text-slate-900">{visibleTests}</strong> of{" "}
                <strong className="text-slate-900">{totalTests}</strong> tests
              </span>
            </div>
          </CardContent>
        </Card>

        <section className="mt-6">
          {isLoading ? (
            <div className="space-y-4">
              {[...Array(6)].map((_, index) => (
                <Card key={index} className="border-slate-200 shadow-sm">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-4">
                      <Skeleton className="h-14 w-14 rounded-2xl" />
                      <div className="min-w-0 flex-1 space-y-3">
                        <Skeleton className="h-5 w-2/3" />
                        <Skeleton className="h-4 w-1/2" />
                        <div className="flex flex-wrap gap-2">
                          <Skeleton className="h-6 w-20 rounded-full" />
                          <Skeleton className="h-6 w-24 rounded-full" />
                          <Skeleton className="h-6 w-24 rounded-full" />
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : rawTests.length === 0 ? (
            <Card className="border-dashed border-slate-200 bg-white/75 shadow-sm backdrop-blur-sm">
              <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${config.iconClass}`}>
                  <config.Icon className="h-7 w-7" />
                </div>
                <h3 className="text-xl font-semibold text-slate-900">No {selectedType.toLowerCase()} tests yet</h3>
                <p className="mt-2 max-w-md text-sm text-slate-600">
                  Create your first {selectedType.toLowerCase()} test to start organizing sections by part and make the list usable for your team.
                </p>
                <div className="mt-6">
                  <Link href={config.createLink}>
                    <Button className={`${config.buttonClass} text-white`}>
                      <FaPlus className="mr-2" />
                      Create {selectedType} Test
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : paginatedTests.length === 0 ? (
            <Card className="border-dashed border-slate-200 bg-white/75 shadow-sm backdrop-blur-sm">
              <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                  <FaSearch className="h-7 w-7" />
                </div>
                <h3 className="text-xl font-semibold text-slate-900">No tests match your filters</h3>
                <p className="mt-2 max-w-md text-sm text-slate-600">
                  Try another part, clear the search term, or reset everything to see the full list again.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button variant="outline" onClick={clearFilters}>
                    Reset filters
                  </Button>
                  <Link href={config.createLink}>
                    <Button className={`${config.buttonClass} text-white`}>
                      <FaPlus className="mr-2" />
                      Create new test
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-4">
                {paginatedTests.map((test) => (
                  <Card
                    key={test.id}
                    className={`group relative overflow-hidden border shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg ${config.cardClass}`}
                  >
                    <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${config.cardStripeClass}`} />
                    <CardContent className="p-5">
                      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                        <div className="flex min-w-0 gap-4">
                          <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ring-1 ring-white/70 shadow-sm ${config.iconClass}`}>
                            <config.Icon className="h-6 w-6" />
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="truncate text-lg font-semibold text-slate-900">{test.title}</h4>
                              <Badge variant="outline" className="border-white/70 bg-white/80 text-slate-700 shadow-sm">
                                Part {test.part_number}
                              </Badge>
                              {test.locked ? (
                                <Badge variant="destructive" className="shadow-sm">Locked</Badge>
                              ) : null}
                              {test.isBasic ? (
                                <Badge variant="secondary" className="bg-amber-100 text-amber-800 shadow-sm">
                                  Basic
                                </Badge>
                              ) : null}
                              {supportsExplanationStatus ? (
                                hasExplanation(test) ? (
                                  <Badge variant="secondary" className="bg-emerald-100 text-emerald-800 shadow-sm">
                                    Explanation yes
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive" className="shadow-sm">
                                    Explanation missing
                                  </Badge>
                                )
                              ) : null}
                              {supportsScriptStatus ? (
                                hasScript(test) ? (
                                  <Badge variant="secondary" className="bg-sky-100 text-sky-800 shadow-sm">
                                    Script yes
                                  </Badge>
                                ) : (
                                  <Badge variant="destructive" className="shadow-sm">
                                    Script missing
                                  </Badge>
                                )
                              ) : null}
                            </div>

                            <div className="mt-4 flex flex-wrap gap-2">
                              <Badge variant="outline" className="border-white/70 bg-white/80 text-slate-700 shadow-sm">
                                <FaLayerGroup className="mr-1.5" />
                                {test.questions_count} questions
                              </Badge>
                              <Badge variant="outline" className="border-white/70 bg-white/80 text-slate-700 shadow-sm">
                                <FaClock className="mr-1.5" />
                                {test.time} min
                              </Badge>
                              <Badge variant="outline" className="border-white/70 bg-white/80 text-slate-700 shadow-sm">
                                Updated {formatDate(test.created_at)}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 xl:shrink-0 xl:justify-end">
                          <Link href={`${config.editLinkBase}/${test.id}?from=all-tests&type=${selectedType.toLowerCase()}`}>
                            <Button variant="outline" className="min-w-[110px]">
                              <FaEdit className="mr-2" />
                              Edit
                            </Button>
                          </Link>

                          {supportsJson ? (
                            <Button
                              variant="outline"
                              disabled={jsonBusy}
                              onClick={() => handleExportOne(test)}
                              className="min-w-[110px]"
                            >
                              <FaFileExport className="mr-2" />
                              Export
                            </Button>
                          ) : null}

                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="outline"
                                className="min-w-[110px] border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                              >
                                <FaTrash className="mr-2" />
                                Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete this test?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently remove "{test.title}" from the list.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteTest(test.exam_id)}
                                  className="bg-red-600 hover:bg-red-700"
                                >
                                  Continue
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </>
          )}
        </section>
      </main>
    </div>
  );
}
