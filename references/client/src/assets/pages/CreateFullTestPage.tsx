import React, { useMemo, useState, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRoute, useLocation } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import { Badge } from "@components/ui/badge";
import { useToast } from "@hooks/use-toast";
import { usePartListByType } from '@hooks/use-user';
import { api } from '../lib/api';
import { queryClient, apiRequest } from '../lib/queryClient';
import { Skeleton } from '@components/ui/skeleton';
import ImageUpload from '../components/Image-upload';
import { 
  BookOpen, 
  Headphones,
  CheckCircle,
  AlertCircle,
  Plus,
  Edit,
  Image as ImageIcon,
  Sparkles,
  Palette,
} from 'lucide-react';

interface ReadingPart {
    id: number;
    title: string;
    part_number: number;
}

type TestType = 'Reading' | 'Listening';
type ImageMode = 'default' | 'library' | 'custom';

interface BackgroundImageItem {
    id: number;
    name: string;
    url: string;
    created_at?: string;
}

export default function CreateFullTestPage() {
    const { toast } = useToast();
    const [, setLocation] = useLocation();
    const [, params] = useRoute("/admin/create-full-test/:id");
    const testId = params?.id ? parseInt(params.id) : null;
    const isEditing = !!testId;

    const [selectedType, setSelectedType] = useState<TestType>('Reading');
    const [title, setTitle] = useState('');
    const [selectedParts, setSelectedParts] = useState<Record<number, string | undefined>>({});
    const [imageMode, setImageMode] = useState<ImageMode>('default');
    const [customImageURL, setCustomImageURL] = useState('');
    const [selectedLibraryImageUrl, setSelectedLibraryImageUrl] = useState('');
    const [selectedLibraryImageId, setSelectedLibraryImageId] = useState<number | null>(null);

    // Fetch parts based on selected type
    const { data: partList, isLoading } = usePartListByType(selectedType);
    const { data: defaultImageData } = useQuery<{ value?: string }>({
        queryKey: ['full-test-default-image', selectedType],
        queryFn: () => apiRequest('GET', api.getFullTestDefaultImage(selectedType)),
    });
    const { data: backgroundImagesData, isLoading: isLoadingBackgroundImages } = useQuery<{ images: BackgroundImageItem[] }>({
        queryKey: ['full-test-background-images'],
        queryFn: () => apiRequest('GET', api.getFullTestBackgroundImages()),
    });

    const partGroups = useMemo(() => {
        const allParts: ReadingPart[] = partList?.sections || [];
        const groups: Record<number, ReadingPart[]> = {};
        allParts.forEach(p => {
            if (!groups[p.part_number]) {
                groups[p.part_number] = [];
            }
            groups[p.part_number].push(p);
        });
        return groups;
    }, [partList]);

    const numberOfParts = selectedType === 'Reading' ? 3 : 4;

    // Fetch full test data if editing
    const { data: fullTestData, isLoading: isLoadingTest } = useQuery({
        queryKey: ['full-test', testId],
        queryFn: () => apiRequest("GET", `/api/full-tests/${testId}`),
        enabled: isEditing
    });

    // Populate form when editing
    useEffect(() => {
            if (fullTestData) {
            setTitle(fullTestData.title);
            if (fullTestData.type) {
                setSelectedType(fullTestData.type as TestType);
            }
            if (fullTestData.backgroundImageURL) {
                const matchedLibraryImage = backgroundImagesData?.images?.find(
                    (image) => image.url === fullTestData.backgroundImageURL
                );

                if (matchedLibraryImage) {
                    setImageMode('library');
                    setSelectedLibraryImageId(matchedLibraryImage.id);
                    setSelectedLibraryImageUrl(matchedLibraryImage.url);
                    setCustomImageURL('');
                } else {
                    setImageMode('custom');
                    setCustomImageURL(fullTestData.backgroundImageURL);
                    setSelectedLibraryImageId(null);
                    setSelectedLibraryImageUrl('');
                }
            } else {
                setImageMode('default');
                setCustomImageURL('');
                setSelectedLibraryImageId(null);
                setSelectedLibraryImageUrl('');
            }
            
            if (fullTestData.parts && Array.isArray(fullTestData.parts)) {
                const partsMap: Record<number, string> = {};
                fullTestData.parts.forEach((part: any, index: number) => {
                    const pNum = part.part_number || (index + 1);
                    partsMap[pNum] = String(part.id);
                });
                setSelectedParts(partsMap);
            }
        }
    }, [fullTestData, backgroundImagesData]);

    // Reset form when type changes
    useEffect(() => {
        if (!isEditing) {
            setTitle('');
            setSelectedParts({});
            setImageMode('default');
            setCustomImageURL('');
            setSelectedLibraryImageId(null);
            setSelectedLibraryImageUrl('');
        }
    }, [selectedType, isEditing]);

    // Mutation for creating full test
    const createFullTestMutation = useMutation({
        mutationFn: (payload: { title: string; backgroundImageURL: string; part_ids: number[] }) => {
            if (isEditing) {
                return apiRequest("PUT", `/api/full-tests/${testId}`, payload);
            }
            if (selectedType === 'Reading') {
                return api.createFullReadingTest(payload);
            } else {
                return api.createFullListeningTest(payload);
            }
        },
        onSuccess: () => {
            toast({
                title: isEditing ? "Test Updated Successfully" : "Test Created Successfully",
                description: `Your full ${selectedType} test has been ${isEditing ? 'updated' : 'created'}.`,
            });
            if (!isEditing) {
                setTitle('');
                setSelectedParts({});
            }
            queryClient.invalidateQueries({ queryKey: [`full-${selectedType.toLowerCase()}-tests`] });
            if (isEditing && testId) {
                queryClient.invalidateQueries({ queryKey: ['full-test', testId] });
            }
            if (isEditing) {
                setLocation('/admin/full-test-list');
            }
        },
        onError: (error: any) => {
            toast({
                title: isEditing ? "Update Failed" : "Creation Failed",
                description: error.message || `Failed to ${isEditing ? 'update' : 'create'} full ${selectedType} test.`,
                variant: "destructive",
            });
        },
    });

    const handlePartSelection = (partNumber: number, value: string) => {
        setSelectedParts(prev => ({ ...prev, [partNumber]: value }));
    };

    const handleSelectLibraryImage = (image: BackgroundImageItem) => {
        setImageMode('library');
        setSelectedLibraryImageId(image.id);
        setSelectedLibraryImageUrl(image.url);
        setCustomImageURL('');
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        const partIds = Object.values(selectedParts).filter(Boolean) as string[];

        if (!title || partIds.length !== numberOfParts) {
            toast({
                title: "Incomplete Form",
                description: `Please provide a title and select one section for each of the ${numberOfParts} parts.`,
                variant: "destructive",
            });
            return;
        }

        const payload = {
            title,
            backgroundImageURL:
                imageMode === 'library'
                    ? selectedLibraryImageUrl.trim()
                    : imageMode === 'custom'
                        ? customImageURL.trim()
                        : collectionDefaultImageURL,
            part_ids: partIds.map(Number),
        };

        createFullTestMutation.mutate(payload);
    };

    const isFormValid = title
        && Object.values(selectedParts).filter(Boolean).length === numberOfParts
        && (imageMode !== 'library' || !!selectedLibraryImageUrl.trim())
    const selectedPartsCount = Object.values(selectedParts).filter(Boolean).length;
    const libraryImages = backgroundImagesData?.images || [];
    const collectionDefaultImageURL = libraryImages[0]?.url?.trim() || defaultImageData?.value?.trim() || '';
    const activeImageURL = imageMode === 'library'
        ? selectedLibraryImageUrl.trim()
        : imageMode === 'custom'
            ? customImageURL.trim()
            : collectionDefaultImageURL;

    const renderSelect = (
        parts: ReadingPart[],
        selectedValue: string | undefined,
        onValueChange: (value: string) => void,
        partNumber: number
    ) => (
        <Card className="border">
            <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <div className="w-6 h-6 bg-gray-600 text-white rounded flex items-center justify-center text-xs">
                        {partNumber}
                    </div>
                    Part {partNumber}
                </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
                {isLoading ? (
                    <div className="space-y-2">
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-9 w-full" />
                    </div>
                ) : (
                    <Select value={selectedValue || ""} onValueChange={onValueChange}>
                        <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select section..." />
                        </SelectTrigger>
                        <SelectContent>
                            {parts.length > 0 ? (
                                parts.map(part => (
                                    <SelectItem key={part.id} value={String(part.id)}>
                                        <span className="text-sm truncate block max-w-[220px] sm:max-w-[300px] text-left" title={part.title}>
                                            {part.title}
                                        </span>
                                    </SelectItem>
                                ))
                            ) : (
                                <div className="p-2 text-center text-gray-500 text-sm">
                                    No sections available
                                </div>
                            )}
                        </SelectContent>
                    </Select>
                )}
            </CardContent>
        </Card>
    );

    if (isEditing && isLoadingTest) {
    return (
        <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_48%,_#f8fafc_100%)] px-4">
            <div className="flex flex-col items-center gap-4 rounded-3xl border border-white/70 bg-white/80 px-8 py-10 shadow-xl backdrop-blur-xl">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-sky-500 border-t-transparent" />
                <p className="text-sm font-medium text-slate-600">Loading test details...</p>
            </div>
        </div>
    );
}

    return (
        <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.18),_transparent_26%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.12),_transparent_24%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.10),_transparent_24%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_48%,_#f8fafc_100%)]">
            <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
            <div className="pointer-events-none absolute right-0 top-36 h-80 w-80 rounded-full bg-violet-300/15 blur-3xl" />
            <div className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />

            <header className="relative z-10 border-b border-white/70 bg-white/75 px-6 py-8 shadow-sm backdrop-blur-xl sm:px-8">
                <div className="mx-auto flex max-w-7xl flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-slate-200/80 bg-white/85 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-600 shadow-sm">
                                Full Test Builder
                            </span>
                            <span className={`rounded-full bg-gradient-to-r ${selectedType === "Reading" ? "from-sky-400 to-cyan-300" : "from-violet-400 to-fuchsia-300"} px-3 py-1 text-xs font-semibold text-white shadow-sm`}>
                                {selectedType}
                            </span>
                        </div>
                        <h1 className="text-3xl font-black tracking-tight text-slate-700 sm:text-4xl">
                            {isEditing ? `Edit ${selectedType} Test` : `Create New ${selectedType} Test`}
                        </h1>
                       
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:min-w-[520px]">
                        <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-lg backdrop-blur-xl">
                            <div className="h-1 bg-gradient-to-r from-sky-400 to-cyan-300" />
                            <div className="px-4 py-3">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Mode</div>
                                <div className="mt-1 text-lg font-bold text-slate-700">{isEditing ? "Editing" : "Creating"}</div>
                            </div>
                        </div>
                        <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-lg backdrop-blur-xl">
                            <div className="h-1 bg-gradient-to-r from-violet-400 to-fuchsia-300" />
                            <div className="px-4 py-3">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Parts</div>
                                <div className="mt-1 text-lg font-bold text-slate-700">{numberOfParts}</div>
                            </div>
                        </div>
                        <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-lg backdrop-blur-xl">
                            <div className="h-1 bg-gradient-to-r from-emerald-400 to-teal-300" />
                            <div className="px-4 py-3">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Selected</div>
                                <div className="mt-1 text-lg font-bold text-slate-700">{selectedPartsCount}</div>
                            </div>
                        </div>
                        <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/85 shadow-lg backdrop-blur-xl">
                            <div className="h-1 bg-gradient-to-r from-amber-300 to-orange-300" />
                            <div className="px-4 py-3">
                                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Status</div>
                                <div className="mt-1 text-lg font-bold text-slate-700">{isFormValid ? "Ready" : "Draft"}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Left Column - Form */}
                    <div className="space-y-6 lg:col-span-8">
                        <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
                            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-sky-50/40">
                                <CardTitle className="text-lg font-semibold text-slate-700">Test Configuration</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-6 p-4 pt-6 sm:p-6">
                                {/* Test Type Selection */}
                                <div>
                                    <label className="mb-3 block text-sm font-medium text-slate-700">
                                        Test Type
                                    </label>
                                    <div className="rounded-2xl border border-slate-200 bg-slate-100 p-1 shadow-sm">
                                        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                                            <Button
                                                type="button"
                                                onClick={() => setSelectedType("Reading")}
                                                variant="ghost"
                                                disabled={isEditing}
                                            className={`flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-all ${
                                                selectedType === "Reading"
                                                    ? "bg-sky-600 text-white shadow-md shadow-sky-200 ring-1 ring-sky-500/20"
                                                    : "bg-white/85 text-slate-600 shadow-sm ring-1 ring-slate-200 hover:-translate-y-0.5 hover:bg-slate-50 hover:text-slate-700 hover:shadow-md hover:shadow-sky-100"
                                            }`}
                                        >
                                                <BookOpen className="h-4 w-4" />
                                                <span>Reading</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                onClick={() => setSelectedType("Listening")}
                                                variant="ghost"
                                                disabled={isEditing}
                                            className={`flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-all ${
                                                selectedType === "Listening"
                                                    ? "bg-violet-600 text-white shadow-md shadow-violet-200 ring-1 ring-violet-500/20"
                                                    : "bg-white/85 text-slate-600 shadow-sm ring-1 ring-slate-200 hover:-translate-y-0.5 hover:bg-slate-50 hover:text-slate-700 hover:shadow-md hover:shadow-violet-100"
                                            }`}
                                        >
                                                <Headphones className="h-4 w-4" />
                                                <span>Listening</span>
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                            {/* Test Title */}
                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">
                                    Test Name
                                </label>
                                <Input
                                    type="text"
                                    placeholder="Enter test name..."
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="h-11 rounded-xl border-slate-200 bg-white/90 text-slate-700 shadow-sm placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                                />
                            </div>

                            <div>
                                <div className="mb-3 flex items-center justify-between gap-3">
                                    <label className="block text-sm font-medium text-slate-700">
                                        Display Image
                                    </label>
                                    <Badge variant="secondary" className="bg-slate-100 text-slate-600 shadow-sm">
                                        Optional
                                    </Badge>
                                </div>

                                <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
                                    <div className="flex flex-wrap gap-2">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setImageMode('default')}
                                            className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-all ${
                                                imageMode === 'default'
                                                    ? 'border-sky-500 bg-sky-600 text-white shadow-md shadow-sky-200'
                                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            <Sparkles className="h-4 w-4" />
                                            Default
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setImageMode('library')}
                                            className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-all ${
                                                imageMode === 'library'
                                                    ? 'border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-200'
                                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            <ImageIcon className="h-4 w-4" />
                                            Collection
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setImageMode('custom')}
                                            className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-all ${
                                                imageMode === 'custom'
                                                    ? 'border-violet-500 bg-violet-600 text-white shadow-md shadow-violet-200'
                                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            <Palette className="h-4 w-4" />
                                            Custom
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setLocation('/admin/full-test-background-images')}
                                            className="ml-auto h-11 rounded-xl border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        >
                                            Manage collection
                                        </Button>
                                    </div>

                                    <p className="text-xs leading-5 text-slate-500">
                                        {imageMode === 'default'
                                            ? 'Use the first image in the collection for this test type.'
                                            : imageMode === 'library'
                                                ? 'Choose one image from the shared collection below.'
                                                : 'Upload or paste a custom image URL for this test.'}
                                    </p>

                                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
                                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                            {activeImageURL ? (
                                                <img
                                                    src={activeImageURL}
                                                    alt={`${selectedType} cover preview`}
                                                    className="h-56 w-full object-cover"
                                                />
                                            ) : (
                                                <div className="flex h-56 items-center justify-center bg-gradient-to-br from-sky-50 via-white to-violet-50 text-center">
                                                    <div className="space-y-2 px-6">
                                                        <ImageIcon className="mx-auto h-9 w-9 text-slate-300" />
                                                        <p className="text-sm font-medium text-slate-600">
                                                            No image selected yet
                                                        </p>
                                                        <p className="text-xs text-slate-500">
                                                            Pick a default image, choose one from the collection, or upload a custom cover.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                            {activeImageURL && (
                                                <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                                                    Previewing the current {imageMode} image.
                                                </div>
                                            )}
                                        </div>

                                        <div className="space-y-3">
                                            {imageMode === 'library' ? (
                                                <div className="space-y-3">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div>
                                                            <h4 className="text-sm font-semibold text-slate-700">Image Collection</h4>
                                                            <p className="text-xs text-slate-500">Choose a reusable background image.</p>
                                                        </div>
                                                        <Badge className="bg-emerald-50 text-emerald-700 shadow-none">
                                                            {libraryImages.length} items
                                                        </Badge>
                                                    </div>

                                                    <div className="max-h-[320px] space-y-3 overflow-y-auto pr-1">
                                                        {isLoadingBackgroundImages ? (
                                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
                                                                {[...Array(4)].map((_, index) => (
                                                                    <div key={index} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
                                                                ))}
                                                            </div>
                                                        ) : libraryImages.length > 0 ? (
                                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
                                                                {libraryImages.map((image) => {
                                                                    const isSelected = selectedLibraryImageId === image.id;
                                                                    return (
                                                                        <button
                                                                            key={image.id}
                                                                            type="button"
                                                                            onClick={() => handleSelectLibraryImage(image)}
                                                                            className={`group relative overflow-hidden rounded-2xl border text-left transition-all hover:-translate-y-0.5 ${
                                                                                isSelected
                                                                                    ? 'border-emerald-500 ring-2 ring-emerald-200'
                                                                                    : 'border-slate-200 hover:border-slate-300'
                                                                            }`}
                                                                        >
                                                                            <img
                                                                                src={image.url}
                                                                                alt={image.name}
                                                                                className="h-24 w-full object-cover"
                                                                            />
                                                                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                                                                            <div className="absolute left-3 right-3 bottom-3">
                                                                                <p className="truncate text-sm font-semibold text-white">{image.name}</p>
                                                                            </div>
                                                                            <span className={`absolute right-2 top-2 rounded-full px-2 py-1 text-[10px] font-semibold ${
                                                                                isSelected ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-700'
                                                                            }`}>
                                                                                {isSelected ? 'Selected' : 'Use'}
                                                                            </span>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        ) : (
                                                            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                                                                <ImageIcon className="mx-auto h-8 w-8 text-slate-300" />
                                                                <p className="mt-2 text-sm font-medium text-slate-600">No collection images yet</p>
                                                                <p className="mt-1 text-xs text-slate-500">Open Manage collection to add the first image.</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : imageMode === 'custom' ? (
                                                <div className="space-y-3">
                                                    <ImageUpload
                                                        title="Upload Custom Cover"
                                                        description="This image will be shown on the full test card."
                                                        currentImageUrl={customImageURL}
                                                        onUploadSuccess={(url) => setCustomImageURL(url)}
                                                        onUploadError={(error) =>
                                                            toast({
                                                                title: "Upload Error",
                                                                description: error,
                                                                variant: "destructive",
                                                            })
                                                        }
                                                    />

                                                    <div className="space-y-2">
                                                        <label className="block text-sm font-medium text-slate-700">
                                                            Or paste image URL
                                                        </label>
                                                        <Input
                                                            type="url"
                                                            placeholder="https://..."
                                                            value={customImageURL}
                                                            onChange={(e) => setCustomImageURL(e.target.value)}
                                                            className="h-11 rounded-xl border-slate-200 bg-white/90 text-slate-700 shadow-sm placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
                                                        />
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
                                                    The first image in the collection will be used for this test type.
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Parts Selection */}
                            <div>
                                <div className="mb-4 flex items-center justify-between gap-3">
                                    <label className="block text-sm font-medium text-slate-700">
                                        Test Sections
                                    </label>
                                    <Badge variant="secondary" className="bg-slate-100 text-slate-600 shadow-sm">
                                        {selectedPartsCount} of {numberOfParts} selected
                                    </Badge>
                                </div>
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    {Array.from({ length: numberOfParts }, (_, i) => i + 1).map(partNum => (
                                        renderSelect(
                                            partGroups[partNum] || [],
                                            selectedParts[partNum],
                                            (value) => handlePartSelection(partNum, value),
                                            partNum
                                        )
                                    ))}
                                </div>
                            </div>
                        </CardContent>
                        </Card>

                        {/* Validation Status */}
                        {!isFormValid && (
                            <Card className="border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 shadow-sm">
                                <CardContent className="p-5">
                                    <div className="flex items-center gap-3">
                                        <AlertCircle className="w-5 h-5 text-amber-600" />
                                        <div>
                                            <p className="font-medium text-amber-800">Complete the form</p>
                                            <p className="text-sm text-amber-700">
                                                Please provide a test name and select all {numberOfParts} parts.
                                            </p>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        )}
                    </div>

                    {/* Right Column - Validation Status */}
                    <div className="space-y-6 lg:sticky lg:top-6 lg:col-span-4 lg:self-start">
                        <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
                            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-violet-50/40">
                                <CardTitle className="text-lg font-semibold text-slate-700">Validation Status</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4 p-5">
                                <div className="flex items-center gap-2">
                                    {title ? (
                                        <CheckCircle className="w-4 h-4 text-green-600" />
                                    ) : (
                                        <div className="h-2 w-2 rounded-full bg-slate-300" />
                                    )}
                                    <span className={`text-sm ${title ? 'text-slate-700' : 'text-slate-500'}`}>
                                        Title provided
                                    </span>
                                </div>
                                {Array.from({ length: numberOfParts }, (_, i) => i + 1).map(partNum => (
                                    <div key={partNum} className="flex items-center gap-2">
                                        {selectedParts[partNum] ? (
                                            <CheckCircle className="w-4 h-4 text-green-600" />
                                        ) : (
                                            <div className="h-2 w-2 rounded-full bg-slate-300" />
                                        )}
                                        <span className={`text-sm ${selectedParts[partNum] ? 'text-slate-700' : 'text-slate-500'}`}>
                                            Part {partNum} selected
                                        </span>
                                    </div>
                                ))}
                                <div className="flex items-center gap-2">
                                    {isFormValid ? (
                                        <CheckCircle className="w-4 h-4 text-green-600" />
                                    ) : (
                                        <div className="h-2 w-2 rounded-full bg-slate-300" />
                                    )}
                                    <span className={`text-sm ${isFormValid ? 'text-slate-700' : 'text-slate-500'}`}>
                                        {imageMode === 'default'
                                            ? 'Using default image'
                                            : imageMode === 'library'
                                                ? selectedLibraryImageUrl.trim()
                                                    ? 'Library image selected'
                                                    : 'Select a library image'
                                                : customImageURL.trim()
                                                    ? 'Custom image selected'
                                                    : 'Custom image not selected yet'}
                                    </span>
                                </div>
                            </CardContent>
                        </Card>

                        <Button
                            onClick={handleSubmit}
                            disabled={!isFormValid || createFullTestMutation.isPending}
                            className={`w-full rounded-3xl border border-white/70 px-6 py-6 text-base font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5 ${
                                selectedType === "Reading"
                                    ? "bg-sky-600 hover:bg-sky-700"
                                    : "bg-violet-600 hover:bg-violet-700"
                            }`}
                            size="lg"
                        >
                            {createFullTestMutation.isPending ? (
                                <>
                                    <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                    {isEditing ? 'Updating Test...' : 'Creating Test...'}
                                </>
                            ) : (
                                <>
                                    {isEditing ? <Edit className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}
                                    {isEditing ? 'Update Test' : 'Create Test'}
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </main>
        </div>
    );
}
