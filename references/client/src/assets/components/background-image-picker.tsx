import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Image as ImageIcon, Loader2, X } from "lucide-react";
import { Button } from "@components/ui/button";
import { Skeleton } from "@components/ui/skeleton";
import { apiRequest } from "@lib/queryClient";
import { api } from "@lib/api";
import ImageUpload from "./Image-upload";

export interface BackgroundImageItem {
  id: number;
  name: string;
  url: string;
  created_at?: string;
}

type BackgroundImagePickerProps = {
  value?: string;
  onChange: (value: string) => void;
  title?: string;
  helperText?: string;
  emptyText?: string;
  showClear?: boolean;
};

export default function BackgroundImagePicker({
  value = "",
  onChange,
  title = "Background image",
  helperText = "Choose from the shared full test image collection.",
  emptyText = "No background images have been added yet.",
  showClear = true,
}: BackgroundImagePickerProps) {
  const { data, isLoading, isFetching } = useQuery<{ images: BackgroundImageItem[] }>({
    queryKey: ["full-test-background-images"],
    queryFn: () => apiRequest("GET", api.getFullTestBackgroundImages()),
  });

  const images = data?.images || [];
  const sortedImages = useMemo(() => [...images].sort((a, b) => b.id - a.id), [images]);

  const selectedCollectionImage = sortedImages.find((image) => image.url === value);
  const selectedSource = selectedCollectionImage ? "Collection image" : value ? "Uploaded image" : "No image selected";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="text-sm font-semibold text-slate-700">{title}</div>
            {isFetching && !isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          </div>
          <p className="text-xs text-slate-500">{helperText}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
        <ImageUpload
          currentImageUrl={value}
          title="Upload from device"
          description="Drag and drop or choose a file. The uploaded image will be applied immediately."
          onUploadSuccess={(url) => onChange(url)}
          onUploadError={(error) => console.error("Failed to upload background image:", error)}
        />
      </div>
      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[...Array(6)].map((_, index) => (
            <div key={index} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <Skeleton animated={false} className="h-28 rounded-none bg-slate-200/80" />
              <div className="space-y-2 p-3">
                <Skeleton animated={false} className="h-4 w-3/4 bg-slate-200/80" />
                <Skeleton animated={false} className="h-3 w-1/2 bg-slate-200/80" />
              </div>
            </div>
          ))}
        </div>
      ) : sortedImages.length > 0 ? (
        <div className="max-h-[380px] overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sortedImages.map((image) => {
            const selected = value === image.url;
            return (
              <button
                key={image.id}
                type="button"
                onClick={() => onChange(image.url)}
                className={`group overflow-hidden rounded-2xl border text-left transition-all duration-200 ${
                  selected
                    ? "border-sky-400 ring-2 ring-sky-100 shadow-[0_10px_24px_rgba(59,130,246,0.16)]"
                    : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_18px_rgba(15,23,42,0.08)]"
                }`}
                >
                <div className="relative h-32 overflow-hidden">
                  <img src={image.url} alt={image.name} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />
                  <div className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
                    ID #{image.id}
                  </div>
                  {selected && (
                    <div className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-sky-500 text-white shadow-md shadow-sky-200">
                      <Check className="h-4 w-4" />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-700">{image.name}</div>
                    <div className="truncate text-[11px] text-slate-500">
                      {selected ? "Selected from collection" : "Click to use this collection image"}
                    </div>
                  </div>
                  <ImageIcon className={`h-4 w-4 shrink-0 ${selected ? "text-sky-500" : "text-slate-300"}`} />
                </div>
              </button>
            );
          })}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-5 py-8 text-center">
          <ImageIcon className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-600">{emptyText}</p>
        </div>
      )}
    </div>
  );
}
