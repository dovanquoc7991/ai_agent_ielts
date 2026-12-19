import React, { useState, useEffect } from 'react';
import { X, Plus, Loader2 } from 'lucide-react';
import { Button } from '@/assets/ui/button';
import { Input } from '@/assets/ui/input';
import { Card } from '@/assets/ui/card';
import { Label } from '@/assets/ui/label';
import { Textarea } from '@/assets/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/assets/ui/tabs';

interface AddFlashcardDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onAdd: (data: { word: string; definition?: string; example?: string }) => void;
    isAdding: boolean;
    onToast: (title: string, description: string, type: 'success' | 'error' | 'warning' | 'info') => void;
    initialWord?: string;
}

export default function AddFlashcardDialog({ isOpen, onClose, onAdd, isAdding, onToast, initialWord }: AddFlashcardDialogProps) {
    const [newWord, setNewWord] = useState(initialWord || "");
    const [newDefinition, setNewDefinition] = useState("");
    const [newExample, setNewExample] = useState("");
    const [addMode, setAddMode] = useState<'ai' | 'manual'>('ai');
    const [isValidating, setIsValidating] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setAddMode('manual');
            if (initialWord) {
                setNewWord(initialWord);
            }
        }
    }, [isOpen, initialWord]);

    const handleAddSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const word = newWord.trim();
        if (!word) return;

        if (addMode === 'manual') {
            if (!newDefinition.trim() || !newExample.trim()) {
                onToast(
                    "Missing Information",
                    "Please provide both definition and example for manual mode.",
                    'warning'
                );
                return;
            }
            onAdd({ word, definition: newDefinition, example: newExample });
            return;
        }

        setIsValidating(true);
        try {
            const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
            if (response.ok) {
                onAdd({ word });
            } else {
                onToast(
                    "Invalid Word",
                    `"${word}" was not found in the dictionary.`,
                    'warning'
                );
            }
        } catch (error) {
            onToast(
                "Verification Failed",
                "Could not verify word existence. Please check your connection.",
                'error'
            );
        } finally {
            setIsValidating(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/40 backdrop-blur-sm p-3 sm:p-6 animate-in fade-in duration-200">
            <Card className="relative w-full max-w-[520px] max-h-[85vh] overflow-hidden rounded-2xl border border-blue-100 !bg-white text-slate-900 shadow-2xl">
                <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-400 px-5 py-4 text-white">
                    <div className="flex items-center gap-3 !bg-transparent">
                        <div className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                            <Plus className="h-5 w-5" />
                        </div>
                        <div className="!bg-transparent">
                            <h2 className="!bg-transparent text-lg font-semibold !text-white">Add Flashcard</h2>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 rounded-full border border-white/70 !bg-white/15 !text-white !opacity-100 shadow-sm hover:!bg-white/30 hover:!text-white"
                        onClick={onClose}
                    >
                        <X className="h-5 w-5 text-white" strokeWidth={3} />
                    </Button>
                </div>

                <div className="max-h-[calc(85vh-64px)] overflow-y-auto !bg-white px-5 py-4 sm:px-6 sm:py-5">
                    <Tabs value={addMode} onValueChange={(v) => setAddMode(v as 'ai' | 'manual')} className="w-full mb-4">
                        <TabsList className="grid w-full grid-cols-2 rounded-xl bg-slate-100/80 p-1">
                        <TabsTrigger value="manual" className="rounded-lg font-medium text-slate-600 transition-all data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow">
                            Manual Input
                        </TabsTrigger>
                        <TabsTrigger value="ai" className="rounded-lg font-medium text-slate-600 transition-all data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow">
                            AI Auto-Generate
                        </TabsTrigger>
                    </TabsList>
                    </Tabs>

                    <form onSubmit={handleAddSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="word" className="text-[13px] font-medium tracking-[0.01em] text-slate-600">
                                Word
                            </Label>
                            <Input
                                id="word"
                                placeholder="e.g., teacher, student, etc."
                                value={newWord}
                                onChange={(e) => setNewWord(e.target.value)}
                                autoFocus
                                disabled={isAdding}
                                className="h-11 rounded-xl border-slate-200 !bg-white text-base !text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                            />
                        </div>

                        {addMode === 'manual' && (
                            <>
                                <div className="space-y-2">
                                    <Label htmlFor="definition" className="text-[13px] font-medium tracking-[0.01em] text-slate-600">
                                        Definition
                                    </Label>
                                    <Textarea
                                        id="definition"
                                        placeholder="Enter the definition..."
                                        value={newDefinition}
                                        onChange={(e) => setNewDefinition(e.target.value)}
                                        disabled={isAdding}
                                        className="min-h-[80px] rounded-xl border-slate-200 !bg-white !text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="example" className="text-[13px] font-medium tracking-[0.01em] text-slate-600">
                                        Example Sentence
                                    </Label>
                                    <Textarea
                                        id="example"
                                        placeholder="Enter an example sentence..."
                                        value={newExample}
                                        onChange={(e) => setNewExample(e.target.value)}
                                        disabled={isAdding}
                                        className="min-h-[80px] rounded-xl border-slate-200 !bg-white !text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
                                    />
                                </div>
                            </>
                        )}

                        {addMode === 'ai' && (
                            <div className="rounded-xl border border-cyan-100 bg-cyan-50/80 p-4">
                                <div className="flex items-start gap-3">
                                    <div className="mt-0.5">
                                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-100">
                                            <span className="text-[11px] font-semibold text-cyan-700">AI</span>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-slate-700">AI-Powered Generation</p>
                                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                                            We will generate a clear definition and a natural example sentence.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        <Button
                            type="submit"
                            className="w-full h-11 text-base font-medium bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500 hover:from-cyan-600 hover:via-blue-600 hover:to-indigo-600 shadow-lg"
                            disabled={isAdding || !newWord.trim() || (addMode === 'ai' && isValidating)}
                        >
                            {isAdding || (addMode === 'ai' && isValidating) ? (
                                <>
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                    {isValidating ? "Verifying..." : (addMode === 'ai' ? "Generating Flashcard..." : "Adding Flashcard...")}
                                </>
                            ) : (
                                <>
                                    <Plus className="mr-2 h-5 w-5" />
                                    Add to Collection
                                </>
                            )}
                        </Button>
                    </form>
                </div>
            </Card>
        </div>
    );
}
