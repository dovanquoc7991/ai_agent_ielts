// import React, { useMemo, useState } from 'react';
// import { useMutation } from '@tanstack/react-query';
// import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
// import { Button } from "@components/ui/button";
// import { Input } from "@components/ui/input";
// import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
// import { useToast } from "@hooks/use-toast";
// import { usePartListByType } from '../hooks/use-user';
// import { api } from '../lib/api';
// import { queryClient } from '../lib/queryClient';
// import { Skeleton } from '@components/ui/skeleton';
// import { Link } from 'lucide-react';

// interface ReadingPart {
//     id: number;
//     title: string;
//     part_number: number;
// }

// export default function CreateFullReadingTest() {
//     const { toast } = useToast();

//     // State để lưu trữ ID của các part được chọn
//     const [title, setTitle] = useState('');
//     const [backgroundImageURL, setBackgroundImageURL] = useState('');
//     const [selectedPart1, setSelectedPart1] = useState<string | undefined>();
//     const [selectedPart2, setSelectedPart2] = useState<string | undefined>();
//     const [selectedPart3, setSelectedPart3] = useState<string | undefined>();

//     // Fetch tất cả các reading part
//     const { data: partList, isLoading } = usePartListByType("Reading");

//     // Phân loại các part vào đúng nhóm
//     const { part1s, part2s, part3s } = useMemo(() => {
//         const allParts: ReadingPart[] = partList?.sections || [];
//         return {
//             part1s: allParts.filter(p => p.part_number === 1),
//             part2s: allParts.filter(p => p.part_number === 2),
//             part3s: allParts.filter(p => p.part_number === 3),
//         };
//     }, [partList]);

//     // Mutation để tạo full test
//     const createFullTestMutation = useMutation({
//         mutationFn: (payload: { title: string; backgroundImageURL:string; part_ids: number[] }) => api.createFullReadingTest(payload),
//         onSuccess: () => {
//             toast({
//                 title: "Success",
//                 description: "Full Reading Test created successfully!",
//             });
//             // Reset form
//             setTitle('');
//             setSelectedPart1(undefined);
//             setSelectedPart2(undefined);
//             setSelectedPart3(undefined);
//             // Invalidate query để danh sách full test được cập nhật (nếu có)
//             queryClient.invalidateQueries({ queryKey: ["full-tests"] });
//         },
//         onError: (error: any) => {
//             toast({
//                 title: "Error",
//                 description: error.message || "Failed to create full test.",
//                 variant: "destructive",
//             });
//         },
//     });

//     const handleSubmit = (e: React.FormEvent) => {
//         e.preventDefault();
//         if (!title || !selectedPart1 || !selectedPart2 || !selectedPart3) {
//             toast({
//                 title: "Incomplete Form",
//                 description: "Please provide a title and select one section for each part.",
//                 variant: "destructive",
//             });
//             return;
//         }

//         const payload = {
//             title,
//             backgroundImageURL,
//             part_ids: [Number(selectedPart1), Number(selectedPart2), Number(selectedPart3)],
//         };

//         createFullTestMutation.mutate(payload);
//     };

//     const isFormValid = title && selectedPart1 && selectedPart2 && selectedPart3;

//     const renderSelect = (
//         label: string,
//         parts: ReadingPart[],
//         selectedValue: string | undefined,
//         onValueChange: (value: string) => void
//     ) => (
//         <div>
//             <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
//             {isLoading ? (
//                 <Skeleton className="h-10 w-full" />
//             ) : (
//                 <Select value={selectedValue} onValueChange={onValueChange}>
//                     <SelectTrigger>
//                         <SelectValue placeholder={`Select a ${label}...`} />
//                     </SelectTrigger>
//                     <SelectContent>
//                         {parts.length > 0 ? (
//                             parts.map(part => (
//                                 <SelectItem key={part.id} value={String(part.id)}>
//                                     {part.title}
//                                 </SelectItem>
//                             ))
//                         ) : (
//                             <div className="p-4 text-sm text-gray-500">No sections available.</div>
//                         )}
//                     </SelectContent>
//                 </Select>
//             )}
//         </div>
//     );

//     return (
//         <>
//             <header className="bg-white shadow-sm border-b border-gray-200 px-8 py-6">
//                 <div className="flex items-center justify-between">
//                     <div>
//                         <h2 className="text-2xl font-bold text-gray-900">Create Full Reading Test</h2>
//                         <p className="text-gray-600 mt-1">Assemble a full test by picking sections from each part.</p>
//                     </div>
//                     <Button
//                         onClick={handleSubmit}
//                         disabled={!isFormValid || createFullTestMutation.isPending}
//                     >
//                         {createFullTestMutation.isPending ? "Creating..." : "Create Full Test"}
//                     </Button>
//                 </div>
//             </header>

//             <div className="p-8">
//                 <Card className="max-w-4xl mx-auto">
//                     <CardHeader>
//                         <CardTitle className="flex items-center">
//                             <Link className="mr-2 h-5 w-5" />
//                             Test Composition
//                         </CardTitle>
//                     </CardHeader>
//                     <CardContent>
//                         <form onSubmit={handleSubmit} className="space-y-6">
//                             <div>
//                                 <label htmlFor="fullTestTitle" className="block text-sm font-medium text-gray-700 mb-1">
//                                     Full Test Title
//                                 </label>
//                                 <Input
//                                     id="fullTestTitle"
//                                     type="text"
//                                     placeholder="e.g., Cambridge 18 - Test 1"
//                                     value={title}
//                                     onChange={(e) => setTitle(e.target.value)}
//                                     required
//                                 />
//                             </div>

//                             <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t">
//                                 {renderSelect("Part 1", part1s, selectedPart1, setSelectedPart1)}
//                                 {renderSelect("Part 2", part2s, selectedPart2, setSelectedPart2)}
//                                 {renderSelect("Part 3", part3s, selectedPart3, setSelectedPart3)}
//                             </div>

//                             {isFormValid && (
//                                 <div className="pt-6 border-t">
//                                     <h4 className="font-medium mb-2">Summary:</h4>
//                                     <ul className="list-disc list-inside text-sm text-gray-600 space-y-1">
//                                         <li><b>Part 1:</b> {part1s.find(p => p.id === Number(selectedPart1))?.title}</li>
//                                         <li><b>Part 2:</b> {part2s.find(p => p.id === Number(selectedPart2))?.title}</li>
//                                         <li><b>Part 3:</b> {part3s.find(p => p.id === Number(selectedPart3))?.title}</li>
//                                     </ul>
//                                 </div>
//                             )}
//                         </form>
//                     </CardContent>
//                 </Card>
//             </div>
//         </>
//     );
// }