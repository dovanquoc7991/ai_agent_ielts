import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "./use-toast";
import { apiRequest } from "../lib/queryClient";

export const useFlashcard = () => {
  const [isFlashcardOpen, setIsFlashcardOpen] = useState(false);
  const [flashcardWord, setFlashcardWord] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const handleDialogToast = (title: string, description: string, type: 'success' | 'error' | 'warning' | 'info') => {
    toast({
        title,
        description,
        variant: type === 'error' ? 'destructive' : 'default',
    });
  };

  const addFlashcardMutation = useMutation({
    mutationFn: async (data: { word: string; definition?: string; example?: string }) => {
        return apiRequest("POST", "/api/flashcards", data);
    },
    onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ['flashcards', 'my'] });
        setIsFlashcardOpen(false);
        handleDialogToast("Flashcard Added", `"${variables.word}" has been added to your collection`, 'success');
    },
    onError: () => {
        handleDialogToast("Failed to Add", "Failed to generate flashcard. Please try again.", 'error');
    }
  });

  const handleAddFlashcard = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
        setFlashcardWord(selection.toString().trim());
        setIsFlashcardOpen(true);
    }
  };

  return {
    isFlashcardOpen,
    setIsFlashcardOpen,
    flashcardWord,
    handleAddFlashcard,
    addFlashcardMutation,
    handleDialogToast
  };
};