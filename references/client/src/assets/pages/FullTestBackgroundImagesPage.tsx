import React, { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Input } from "@components/ui/input";
import { Badge } from "@components/ui/badge";
import { Skeleton } from "@components/ui/skeleton";
import ImageUpload from "../components/Image-upload";
import { api } from "../lib/api";
import { apiRequest, queryClient } from "../lib/queryClient";
import { useToast } from "@hooks/use-toast";
import { ArrowLeft, Image as ImageIcon, Loader2, Plus, Trash2 } from "lucide-react";

interface BackgroundImageItem {
  id: number;
  name: string;
  url: string;
  created_at?: string;
}

export default function FullTestBackgroundImagesPage() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [draftName, setDraftName] = useState("");
  const [pendingImageUrl, setPendingImageUrl] = useState("");
  const [uploadKey, setUploadKey] = useState(0);

  const { data, isLoading } = useQuery<{ images: BackgroundImageItem[] }>({
    queryKey: ["full-test-background-images"],
    queryFn: () => apiRequest("GET", api.getFullTestBackgroundImages()),
  });

  const images = data?.images || [];

  const addMutation = useMutation({
    mutationFn: (payload: { name: string; url: string }) =>
      api.createFullTestBackgroundImage(payload),
    onSuccess: () => {
      toast({
        title: "Image added",
        description: "The background image was saved to the collection.",
      });
      setDraftName("");
      setPendingImageUrl("");
      setUploadKey((current) => current + 1);
      queryClient.invalidateQueries({ queryKey: ["full-test-background-images"] });
    },
    onError: (error: any) => {
      toast({
        title: "Add failed",
        description: error.message || "Failed to add background image.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteFullTestBackgroundImage(id),
    onSuccess: () => {
      toast({
        title: "Image deleted",
        description: "The background image was removed from the collection.",
      });
      queryClient.invalidateQueries({ queryKey: ["full-test-background-images"] });
    },
    onError: (error: any) => {
      toast({
        title: "Delete failed",
        description: error.message || "Failed to delete background image.",
        variant: "destructive",
      });
    },
  });

  const sortedImages = useMemo(() => [...images].sort((a, b) => b.id - a.id), [images]);

  const handleAdd = () => {
    const name = draftName.trim();
    const url = pendingImageUrl.trim();

    if (!name || !url) {
      toast({
        title: "Missing info",
        description: "Please upload an image and enter a name.",
        variant: "destructive",
      });
      return;
    }

    addMutation.mutate({ name, url });
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.14),_transparent_26%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_48%,_#f8fafc_100%)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col gap-4 rounded-3xl border border-white/70 bg-white/80 p-5 shadow-xl backdrop-blur-xl sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-xl border-slate-200 bg-white text-slate-600"
                onClick={() => setLocation("/admin/create-full-test")}
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
              <Badge className="bg-emerald-50 text-emerald-700 shadow-none">{sortedImages.length} images</Badge>
            </div>
            <h1 className="text-3xl font-black tracking-tight text-slate-700">Full Test Image Collection</h1>
            <p className="text-sm text-slate-500">
              Manage reusable background images for all full test cards.
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-emerald-50/40">
              <CardTitle className="text-lg font-semibold text-slate-700">Add New Image</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <ImageUpload
                key={uploadKey}
                title="Upload image"
                description="Upload a background image, then save it into the collection."
                currentImageUrl={pendingImageUrl}
                onUploadSuccess={(url) => setPendingImageUrl(url)}
                onUploadError={(error) =>
                  toast({
                    title: "Upload error",
                    description: error,
                    variant: "destructive",
                  })
                }
                />

              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">Image name</label>
                <Input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Mountain landscape"
                  className="h-11 rounded-xl border-slate-200 bg-white text-slate-700 shadow-sm placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <Button
                type="button"
                onClick={handleAdd}
                disabled={addMutation.isPending}
                className="h-11 w-full rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-200 hover:bg-emerald-700"
              >
                {addMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                Add to collection
              </Button>
            </CardContent>
          </Card>

          <Card className="border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-sky-50/40">
              <CardTitle className="text-lg font-semibold text-slate-700">Saved Images</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              {isLoading ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {[...Array(6)].map((_, index) => (
                    <div key={index} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                      <Skeleton animated={false} className="h-36 rounded-xl bg-slate-200/80" />
                      <Skeleton animated={false} className="h-4 w-3/4 bg-slate-200/80" />
                      <Skeleton animated={false} className="h-3 w-1/2 bg-slate-200/80" />
                    </div>
                  ))}
                </div>
              ) : sortedImages.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {sortedImages.map((image) => (
                    <div key={image.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                      <div className="relative h-40 overflow-hidden">
                        <img src={image.url} alt={image.name} className="h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                        <div className="absolute left-3 right-12 bottom-3">
                          <p className="truncate text-base font-semibold text-white">{image.name}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Delete "${image.name}" from the collection?`)) {
                              deleteMutation.mutate(image.id);
                            }
                          }}
                          className="absolute right-3 top-3 rounded-full bg-white/95 p-2 text-rose-600 shadow-sm transition hover:bg-white"
                          aria-label={`Delete ${image.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
                        <span className="text-xs text-slate-500">ID #{image.id}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 rounded-lg border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          onClick={() => setLocation("/admin/create-full-test")}
                        >
                          Use in test
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
                  <ImageIcon className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-600">No images yet</p>
                  <p className="mt-1 text-xs text-slate-500">Upload your first background image from the panel on the left.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
