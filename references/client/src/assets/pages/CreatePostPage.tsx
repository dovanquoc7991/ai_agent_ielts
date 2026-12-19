import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRoute } from "wouter";
import { Button } from "@components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Input } from "@components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/assets/ui/select";
import { Textarea } from "@components/ui/textarea";
import ImageUpload from "../components/Image-upload";
import { useToast } from "@hooks/use-toast";
import { api } from "../lib/api";
import { queryClient } from "../lib/queryClient";

const childCardSchema = z.object({
  title: z.string().min(1, "Child card title is required"),
  image: z.string().min(1, "Child card image is required").url("Please enter a valid image URL"),
  content: z.string().min(1, "Child card content is required"),
});

const postFormSchema = z.object({
  title: z.string().min(1, "Post title is required"),
  coverImageUrl: z.string().default(""),
  cards: z.array(childCardSchema).length(1, "Only one card is allowed"),
});

type PostFormData = z.infer<typeof postFormSchema>;
type PostType = "reading" | "listening" | "writing" | "speaking";

const postTypeOptions: Array<{ value: PostType; label: string}> = [
  {
    value: "reading",
    label: "Reading",
  },
  {
    value: "listening",
    label: "Listening",
  },
  {
    value: "writing",
    label: "Writing",
  },
  {
    value: "speaking",
    label: "Speaking",
  },
];

const postTypeTheme: Record<PostType, string> = {
  reading: "from-rose-400 to-orange-300",
  listening: "from-amber-300 to-yellow-200",
  writing: "from-emerald-400 to-teal-300",
  speaking: "from-sky-400 to-cyan-300",
};

type PostRecord = {
  id: number;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  content: string;
  type: string;
  audio_url?: string | null;
};

const emptyCard = () => ({
  title: "",
  image: "",
  content: "",
});

const normalizePostType = (type?: string): PostType => {
  if (!type) return "reading";
  const lower = type.toLowerCase();
  if (lower === "reading" || lower === "listening" || lower === "writing" || lower === "speaking") {
    return lower as PostType;
  }
  if (lower === "rl") return "reading";
  if (lower === "ws") return "writing";
  return "reading";
};

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const textToHtml = (value: string) =>
  escapeHtml(value)
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `<p>${line}</p>` : "<p><br /></p>"))
    .join("");

const buildPostContentHtml = (title: string, cards: PostFormData["cards"]) => {
  const card = cards[0] ?? emptyCard();
  const imageHtml = card.image
    ? `<img src="${escapeHtml(card.image)}" alt="${escapeHtml(title)}" style="width:100%;height:180px;object-fit:cover;border-radius:16px;display:block;" />`
    : `<div style="width:100%;height:180px;border-radius:16px;background:#f3f4f6;"></div>`;

  return `
    <section data-post-layout="story-cards">
      <article data-post-card="true" style="display:flex;gap:18px;align-items:flex-start;padding:18px;border:1px solid #e5e7eb;border-radius:20px;background:#ffffff;">
        <div style="flex:0 0 220px;max-width:220px;">
          ${imageHtml}
        </div>
        <div style="flex:1;min-width:0;">
          <h3>${escapeHtml(title)}</h3>
          <div class="post-card-content">${textToHtml(card.content)}</div>
        </div>
      </article>
    </section>
  `;
};

const parseCardsFromContent = (content: string, fallbackTitle: string) => {
  if (!content) return [emptyCard()];

  try {
    const doc = new DOMParser().parseFromString(content, "text/html");
    const cards = Array.from(doc.querySelectorAll('[data-post-card="true"]')).map((article) => {
      const title = article.querySelector("h3")?.textContent?.trim() || "";
      const image = article.querySelector("img")?.getAttribute("src") || "";
      const contentNode = article.querySelector(".post-card-content");
      const text = Array.from(contentNode?.querySelectorAll("p") ?? [])
        .map((p) => p.textContent?.trim() || "")
        .join("\n")
        .trim() || contentNode?.textContent?.trim() || "";
      return { title, image, content: text };
    });

    if (cards.length > 0) return [cards[0]];

    const rawText = doc.body.textContent?.trim() || "";
    return [
      {
        title: fallbackTitle || "",
        image: "",
        content: rawText,
      },
    ];
  } catch {
    return [emptyCard()];
  }
};

export default function CreatePostPage() {
  const [, params] = useRoute("/admin/create-stories/:id");
  const postId = params?.id ? Number(params.id) : null;
  const isEditing = Number.isFinite(postId) && !!postId;
  const { toast } = useToast();
  const [postType, setPostType] = useState<PostType>("reading");

  const form = useForm<PostFormData>({
    resolver: zodResolver(postFormSchema),
    defaultValues: {
      title: "",
      coverImageUrl: "",
      cards: [emptyCard()],
    },
  });

  const { fields, replace } = useFieldArray({
    control: form.control,
    name: "cards",
  });
  const postTitleValue = form.watch("title");

  const { data: postData, isLoading: isLoadingPost } = useQuery<PostRecord>({
    queryKey: ["post", postId],
    queryFn: () => api.getPostDetail(postId!),
    enabled: isEditing,
  });

  useEffect(() => {
    if (!postData) return;

    setPostType(normalizePostType(postData.type));

    const cards = parseCardsFromContent(postData.content, postData.title);
    const nextCards = [cards[0] || emptyCard()];

    form.reset({
      title: postData.title || "",
      coverImageUrl: postData.cover_image_url || "",
      cards: nextCards,
    });
    replace(nextCards);
  }, [form, postData, replace]);

  useEffect(() => {
    form.setValue("cards.0.title", postTitleValue || "", {
      shouldDirty: false,
      shouldValidate: true,
    });
  }, [form, postTitleValue]);

  const createPostMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      description: string;
      cover_image_url: string | null;
      type: PostType;
      content: string;
      audio_url: null;
    }) => api.createPost(payload),
    onSuccess: async (createdPost) => {
      // Update the cached list immediately, then revalidate it from the API.
      queryClient.setQueryData<any[]>(["posts"], (currentPosts = []) => [
        createdPost,
        ...currentPosts.filter((post) => post.id !== createdPost.id),
      ]);
      await queryClient.invalidateQueries({ queryKey: ["posts"] });
      toast({
        title: "Success",
      description: "Post created successfully",
      });
      form.reset({ title: "", cards: [emptyCard()] });
      setPostType("reading");
      replace([emptyCard()]);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create post",
        variant: "destructive",
      });
    },
  });

  const updatePostMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      description: string;
      cover_image_url: string | null;
      type: PostType;
      content: string;
      audio_url: null;
    }) => api.updatePost(postId!, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["posts"] });
      queryClient.invalidateQueries({ queryKey: ["post", postId] });
      toast({
        title: "Success",
        description: "Post updated successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update post",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: PostFormData) => {
    const content = buildPostContentHtml(data.title.trim(), data.cards);
    const payload = {
      title: data.title.trim(),
      description: data.title.trim(),
      cover_image_url: data.coverImageUrl || null,
      type: postType,
      content,
      audio_url: null,
    };

    if (isEditing) {
      updatePostMutation.mutate(payload);
      return;
    }

    createPostMutation.mutate(payload);
  };

  const isSubmitting = createPostMutation.isPending || updatePostMutation.isPending;

  return (
    <>
      <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.18),_transparent_26%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.12),_transparent_24%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.10),_transparent_24%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_48%,_#f8fafc_100%)]">
        <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-36 h-80 w-80 rounded-full bg-violet-300/15 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />

      <header className="relative z-10 border-b border-white/70 bg-white/75 px-6 py-8 shadow-sm backdrop-blur-xl sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-200/80 bg-white/85 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-600 shadow-sm">
                Content Studio
              </span>
              <span className={`rounded-full bg-gradient-to-r ${postTypeTheme[postType]} px-3 py-1 text-xs font-semibold text-white shadow-sm`}>
                {postType.charAt(0).toUpperCase() + postType.slice(1)}
              </span>
            </div>
            <h2 className="text-3xl font-black tracking-tight text-slate-700 sm:text-4xl">
              {isEditing ? "Edit Post" : "Create Post"}
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[520px]">
            <div className="rounded-3xl border border-white/70 bg-white/85 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Mode</div>
              <div className="mt-1 text-lg font-bold text-slate-700">{isEditing ? "Editing" : "Creating"}</div>
            </div>
            <div className="rounded-3xl border border-white/70 bg-white/85 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Type</div>
              <div className="mt-1 text-lg font-bold text-slate-700">{postType.charAt(0).toUpperCase() + postType.slice(1)}</div>
            </div>
            <div className="rounded-3xl border border-white/70 bg-white/85 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Cards</div>
              <div className="mt-1 text-lg font-bold text-slate-700">1</div>
            </div>
            <div className="rounded-3xl border border-white/70 bg-white/85 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Status</div>
              <div className="mt-1 text-lg font-bold text-slate-700">Ready</div>
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 lg:col-span-9">
            <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
              <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-sky-50/40">
                <CardTitle className="text-lg text-slate-700">Main Post</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6 p-4 pt-6 sm:p-6">
                {isLoadingPost && isEditing ? (
                  <p className="text-sm text-slate-500">Loading post data...</p>
                ) : (
                  <>
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-slate-700">
                        Post Title
                      </label>
                      <Input
                        type="text"
                        placeholder="Enter the main post title..."
                        className="h-11 rounded-xl border-slate-200 bg-white/90 text-slate-700 placeholder:text-slate-400 shadow-sm focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                        {...form.register("title")}
                      />
                      {form.formState.errors.title && (
                        <p className="text-sm font-medium text-rose-600">
                          {form.formState.errors.title.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-slate-700">
                        Type
                      </label>
                      <Select value={postType} onValueChange={(value) => setPostType(value as PostType)}>
                        <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-white/90 text-slate-700 shadow-sm focus:ring-2 focus:ring-sky-100">
                          <SelectValue placeholder="Select post type" />
                        </SelectTrigger>
                        <SelectContent>
                          {postTypeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              <div className="flex items-center gap-3">
                                <span
                                  className={`h-3 w-3 rounded-full bg-gradient-to-r ${postTypeTheme[option.value]}`}
                                />
                                <div className="flex flex-col items-start">
                                  <span className="font-medium text-slate-700">{option.label}</span>
                                </div>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* <div className="space-y-2">
                      <ImageUpload
                        title="Upload Main Post Image"
                        description="This image will appear on the Review overview card."
                        currentImageUrl={form.watch("coverImageUrl")}
                        onUploadSuccess={(url) =>
                          form.setValue("coverImageUrl", url, {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                        onUploadError={(error) =>
                          toast({
                            title: "Upload Error",
                            description: error,
                            variant: "destructive",
                          })
                        }
                      />
                    </div> */}

                  </>
                )}
              </CardContent>
            </Card>

            <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
              <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-violet-50/40">
                <CardTitle className="text-lg text-slate-700">Review Card</CardTitle>
              </CardHeader>

              <CardContent className="space-y-6 p-4 pt-6 sm:p-6">
                {fields.map((field, index) => {
                  const imageValue = form.watch(`cards.${index}.image`);

                  return (
                    <div
                      key={field.id}
                      className="rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-white to-sky-50/40 p-5 shadow-sm sm:p-6"
                    >
                      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
                        <div className="space-y-2">
                          <ImageUpload
                            currentImageUrl={imageValue}
                            onUploadSuccess={(url) =>
                              form.setValue(`cards.${index}.image`, url, {
                                shouldDirty: true,
                                shouldValidate: true,
                              })
                            }
                            onUploadError={(error) =>
                              toast({
                                title: "Upload Error",
                                description: error,
                                variant: "destructive",
                              })
                            }
                          />
                          {form.formState.errors.cards?.[index]?.image && (
                            <p className="text-sm font-medium text-rose-600">
                              {form.formState.errors.cards[index]?.image?.message}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 pt-6 border-t border-slate-200/80">
                        <label className="block text-sm font-semibold text-slate-700">
                          Card Content
                        </label>
                        <Textarea
                          rows={18}
                          placeholder="Write the card content here..."
                          className="min-h-[280px] resize-none rounded-2xl border-slate-200 bg-white/90 text-base text-slate-700 shadow-sm placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                          {...form.register(`cards.${index}.content` as const)}
                        />
                        {form.formState.errors.cards?.[index]?.content && (
                          <p className="text-sm font-medium text-rose-600">
                            {form.formState.errors.cards[index]?.content?.message}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
              <Button
                type="submit"
                className="rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-8 py-3 text-base font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5 hover:from-emerald-600 hover:to-teal-600"
                disabled={isSubmitting}
              >
                {isEditing
                  ? isSubmitting
                    ? "Updating..."
                    : "Update Post"
                  : isSubmitting
                  ? "Publishing..."
                  : "Publish Post"}
              </Button>
            </div>
          </form>

          <aside className="space-y-6 lg:sticky lg:top-6 lg:col-span-3 lg:self-start">
            <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
              <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-violet-50/40">
                <CardTitle className="text-lg text-slate-700">Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Title</span>
                  <span className="font-medium text-slate-700">{form.watch("title") ? "Filled" : "Empty"}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Type</span>
                  <span className="font-medium text-slate-700">{postType.charAt(0).toUpperCase() + postType.slice(1)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Card image</span>
                  <span className="font-medium text-slate-700">{form.watch("cards.0.image") ? "Attached" : "Missing"}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Content</span>
                  <span className="font-medium text-slate-700">{form.watch("cards.0.content") ? "Written" : "Empty"}</span>
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>
      </div>
    </>
  );
}
