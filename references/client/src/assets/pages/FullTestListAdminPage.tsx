import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Button } from "@components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@components/ui/card";
import { Badge } from "@components/ui/badge";
import { Skeleton } from "@components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@components/ui/dropdown-menu";
import { toast, useToast } from "@hooks/use-toast";
import { api } from "../lib/api";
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
  FaImage,
  FaBook,
  FaEdit,
  FaTrash,
  FaPlus
} from "react-icons/fa";
import { Loader2 } from "lucide-react";
import { formatDate } from "../lib/utils";

interface TestPart {
  id: number;
  title: string;
}

interface FullTest {
  id: number;
  title: string;
  backgroundImageURL: string
  type: 'Reading' | 'Listening';
  parts: TestPart[];
  created_at: string;
}

/* --------------------------------------------------------------
   COMPONENT: Test Thumbnail
---------------------------------------------------------------- */
const TestImage: React.FC<{
  imageUrl?: string;
  testTitle: string;
  className?: string;
  overlayTitle?: boolean;
}> = ({ imageUrl, testTitle, className = "", overlayTitle = false }) => {
  const [imageError, setImageError] = useState(false);

  if (!imageUrl || imageError) {
    return (
      <div
        className={`bg-gradient-to-br from-blue-100 to-blue-200 rounded-lg flex items-center justify-center ${className}`}
      >
        <div className="text-center text-blue-600">
          <FaImage size={22} className="mx-auto mb-1" />
          <span className="text-[10px] font-medium">
            {testTitle.substring(0, 18)}...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-lg ${className}`}>
      <img
        src={imageUrl}
        alt={testTitle}
        className="h-full w-full object-cover object-left-top"
        onError={() => setImageError(true)}
      />
      {overlayTitle && (
        <>
          <div className="absolute inset-0 bg-gradient-to-r from-[#4a68d6]/55 via-[#7d79e4]/20 to-[#ef7bc9]/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
            <div className="absolute left-0 top-0 p-3 sm:p-4">
            <div className="max-w-[90%] sm:max-w-[82%]">
              <div className="line-clamp-2 break-normal whitespace-normal hyphens-none text-[13px] font-black uppercase leading-[1.02] tracking-[0.01em] text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.45)] sm:text-[22px] sm:tracking-[0.04em]">
                {testTitle.toUpperCase()}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default function FullTestListAdminPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const storedType = typeof window !== "undefined"
    ? (window.localStorage.getItem("full-test-admin-selected-type") as 'Reading' | 'Listening' | null)
    : null;
  const [selectedType, setSelectedType] = useState<'Reading' | 'Listening'>(storedType === 'Listening' ? 'Listening' : 'Reading');
  const [imagesReady, setImagesReady] = useState(false);

  const { data: readingData, isLoading: isLoadingReading } = useQuery<{ full_tests: FullTest[] }>({
    queryKey: ["full-reading-tests"],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest("GET", api.getFullReadingTests());
    },
  });

  const { data: listeningData, isLoading: isLoadingListening } = useQuery<{ full_tests: FullTest[] }>({
    queryKey: ["full-listening-tests"],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest("GET", api.getFullListeningTests());
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, type }: { id: number, type: 'Reading' | 'Listening' }) => api.deleteFullTest(id),
    onSuccess: (_, variables) => {
      // Invalidate the query for the specific type that was deleted
      const queryKey = [`full-${variables.type.toLowerCase()}-tests`];
      queryClient.invalidateQueries({ queryKey });
      toast({
        title: "Success",
        description: "Full test deleted successfully.",
        duration: 3000,
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete full test.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const handleDelete = (id: number, type: 'Reading' | 'Listening') => {
    deleteMutation.mutate({ id, type });
  };

  const isLoading = isLoadingReading || isLoadingListening;
  const tests = selectedType === 'Reading' ? readingData?.full_tests : listeningData?.full_tests;

  const imagePreloadKey = useMemo(() => {
    return (tests || [])
      .map((test) => `${test.id}:${test.backgroundImageURL || ""}`)
      .join("|");
  }, [tests]);

  useEffect(() => {
    let cancelled = false;

    if (isLoading) {
      setImagesReady(false);
      return;
    }

    if (!tests || tests.length === 0) {
      setImagesReady(true);
      return;
    }

    setImagesReady(false);

    const preloadImages = async () => {
      try {
        await Promise.all(
          tests.map((test) => {
            const imageUrl = test.backgroundImageURL;
            if (!imageUrl) return Promise.resolve();

            return new Promise<void>((resolve) => {
              const img = new window.Image();
              img.onload = async () => {
                try {
                  if (typeof img.decode === "function") {
                    await img.decode();
                  }
                } catch {
                  // Ignore decode issues and keep rendering.
                }
                resolve();
              };
              img.onerror = () => resolve();
              img.src = imageUrl;
            });
          })
        );
      } finally {
        if (!cancelled) {
          setImagesReady(true);
        }
      }
    };

    void preloadImages();

    return () => {
      cancelled = true;
    };
  }, [isLoading, imagePreloadKey]);

  useEffect(() => {
    window.localStorage.setItem("full-test-admin-selected-type", selectedType);
  }, [selectedType]);

  if (isLoading) {
    return (
      <div className="container mx-auto py-10 flex items-center justify-center min-h-96">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
          <p className="text-lg text-gray-600">Loading tests...</p>
        </div>
      </div>
    );
  }

  // console.log("tests " + JSON.stringify(tests));
  return (
    <div className="container mx-auto py-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Full Test Management
          </h1>
          <p className="text-gray-600 mt-2">
            Manage and organize your full Reading & Listening tests
          </p>
        </div>
        <Button asChild className="bg-blue-600 hover:bg-blue-700">
          <Link to="/admin/create-full-test" className="flex items-center gap-2">
            <FaPlus className="w-3 h-3" />
            Create New Test
          </Link>
        </Button>
      </div>

      {/* Type Selector */}
      <div className="flex items-center space-x-2 p-1 bg-gray-100 rounded-lg mb-5 w-fit">
        <Button
          onClick={() => setSelectedType("Reading")}
          variant={selectedType === "Reading" ? "default" : "ghost"}
          size="sm"
        >
          Reading
        </Button>
        <Button
          onClick={() => setSelectedType("Listening")}
          variant={selectedType === "Listening" ? "default" : "ghost"}
          size="sm"
        >
          Listening
        </Button>
      </div>

      {/* Tests Grid */}
      {(!tests || tests.length === 0) ? (
        <Card className="text-center py-10 border-dashed">
          <CardContent>
            <FaBook className="w-14 h-14 text-gray-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-gray-600 mb-2">
              No {selectedType.toLowerCase()} tests created yet
            </h3>
            <p className="text-sm text-gray-500 mb-4">
              Get started by creating your first full {selectedType.toLowerCase()} test
            </p>
            <Button asChild className="bg-blue-600 hover:bg-blue-700">
              <Link to="/admin/create-full-test" className="flex items-center gap-2">
                <FaPlus className="w-3 h-3" />
                Create Your First Test
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : !imagesReady ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Card key={i} className="border border-gray-200">
              <Skeleton animated={false} className="w-full h-32 rounded-t-lg bg-slate-200/80" />
              <CardContent className="p-3">
                <Skeleton animated={false} className="h-5 w-3/4 mb-2 bg-slate-200/80" />
                <Skeleton animated={false} className="h-3.5 w-24 mb-2 bg-slate-200/80" />
                <Skeleton animated={false} className="h-16 w-full mb-2 bg-slate-200/80" />
                <Skeleton animated={false} className="h-8 w-full rounded-lg bg-slate-200/80" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tests?.map((test) => (
            <AlertDialog key={test.id}>
              <Card className="hover:shadow-lg transition-all duration-300 h-full flex flex-col border border-gray-200 overflow-hidden">
                <CardHeader className="p-0 pb-1.5 relative">
                  <TestImage
                    imageUrl={test.backgroundImageURL}
                    testTitle={test.title}
                    className="w-full h-32 rounded-t-lg"
                    overlayTitle
                  />
                  <div className="absolute top-1.5 right-1.5 bg-white/90 backdrop-blur-sm px-2 py-0.5 rounded text-[10px] font-medium shadow-sm text-gray-600">
                    {formatDate(test.created_at)}
                  </div>
                </CardHeader>

                <CardContent className="p-3 pt-2 flex flex-col flex-grow">
                  <div className="flex items-center gap-2 mb-2 text-[11px] text-gray-500">
                    <FaBook size={10} className="text-blue-500" />
                    <span>{test.parts?.length || 0} parts</span>
                  </div>

                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1.5 mb-3 flex-grow">
                    {[...(test.parts || [])]
                      .sort((a, b) => a.title.localeCompare(b.title))
                      .map((part, idx) => (
                        <div
                          key={part.id}
                          className="flex items-center gap-2 p-1.5 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors"
                        >
                          <div className="w-4 h-4 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-[10px] font-bold">
                            {idx + 1}
                          </div>
                          <span
                            className="text-[11px] text-gray-700 flex-1 line-clamp-1"
                            title={part.title}
                          >
                            {part.title}
                          </span>
                        </div>
                      ))}
                  </div>

                  <div className="flex gap-2 mt-auto pt-2 border-t">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setLocation(`/admin/create-full-test/${test.id}`)}
                      className="flex-1 h-8 text-xs"
                    >
                      <FaEdit className="mr-1.5 h-3 w-3" /> Edit
                    </Button>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" className="flex-1 h-8 text-xs">
                        <FaTrash className="mr-1.5 h-3 w-3" /> Delete
                      </Button>
                    </AlertDialogTrigger>
                  </div>
                </CardContent>
              </Card>

              {/* Delete Confirmation Dialog */}
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2 text-red-600">
                    <FaTrash className="w-5 h-5" />
                    Delete Test
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Are you sure you want to delete "<strong>{test.title}</strong>"?
                    This action cannot be undone and will permanently remove the test and all its parts.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => handleDelete(test.id, test.type)}
                    className="bg-red-600 hover:bg-red-700"
                  >
                    {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete Test"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ))}
        </div>
      )}
    </div>
  );
}
