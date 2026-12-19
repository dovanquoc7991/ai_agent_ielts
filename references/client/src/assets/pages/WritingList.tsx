import React, { useState, useMemo, useEffect } from "react";
import { Button } from "@/assets/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/assets/ui/select";
import { usePartListByType } from "@/assets/hooks/use-user";
import { CalendarDays, Play, Shuffle } from "lucide-react";
import { navigate } from "wouter/use-browser-location";
import PracticeListLayout from "../components/PracticeListLayout";
import { sanitizeContent } from "../lib/utils";

const partOptions = [
  { value: 1, label: "Part 1" },
  { value: 2, label: "Part 2" },
];

const sortOptions = [
  { value: "az", label: "A → Z" },
  { value: "za", label: "Z → A" },
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
];

export default function WritingList() {
  const [selectedPart, setSelectedPart] = useState<number>(1);
  const [search, setSearch] = useState("");
  const [sortType, setSortType] = useState<string>("az");

  const { data: wPartList, isLoading } = usePartListByType("Writing");

  // Filter by part
  const filteredByPart = useMemo(() => {
    if (!wPartList) return [];
    return wPartList.sections.filter(
      (item: any) => item.part_number === selectedPart
    );
  }, [wPartList, selectedPart]);

  // Filter by search
  const filteredItems = useMemo(() => {
    return filteredByPart.filter((item: any) =>
      item.title?.toLowerCase().includes(search.toLowerCase())
    );
  }, [filteredByPart, search]);

  // Sort
  const sortedItems = useMemo(() => {
    let arr = [...filteredItems];
    if (sortType === "az") {
      arr.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortType === "za") {
      arr.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortType === "newest") {
      arr.sort(
        (a, b) =>
          new Date(b.created_at).getTime() -
          new Date(a.created_at).getTime()
      );
    } else if (sortType === "oldest") {
      arr.sort(
        (a, b) =>
          new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime()
      );
    }
    return arr;
  }, [filteredItems, sortType]);

  const filterNode = (
    <div>
        <label className="mb-1 block text-xs font-medium text-[#667085]">
        Part
      </label>
      <Select
        value={selectedPart.toString()}
        onValueChange={(value) => setSelectedPart(Number(value))}
      >
        <SelectTrigger className="w-full rounded-xl border-[#D9E2F0] bg-white text-[#263348]">
          <SelectValue placeholder="Select part" />
        </SelectTrigger>
        <SelectContent>
          {partOptions.map((opt) => (
            <SelectItem key={opt.value} value={opt.value.toString()}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const renderContent = (selectedItem: any) => {

    return (
      <div className="w-full max-w-none">
        <div className="border-b border-[#D9E2F0] pb-5">
          <h2 className="practice-preview-title line-clamp-2 text-lg font-bold tracking-tight text-[#263348] min-[1440px]:text-xl">
            {selectedItem.title}
          </h2>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-[#98A2B3]">
            <CalendarDays size={14} />
            Added on {new Date(selectedItem.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </p>
        </div>

        <div className="practice-preview-surface mt-5 max-w-none rounded-[18px] border border-[#D9E2F0] bg-white p-5 shadow-[0_8px_30px_rgba(60,80,120,0.06)] tinymce-content">
          <div className="mb-5 flex items-center gap-3 text-sm font-semibold text-[#3B6EDB]">
            <span>Preview</span>
            <div className="h-px flex-1 bg-[#D9E2F0]" />
          </div>
          <div className="practice-preview-body text-sm text-[#263348]" dangerouslySetInnerHTML={{
            __html: sanitizeContent(selectedItem.examContent) || "No content available",
          }} />
        </div>
      </div>
    );
  };

  return (
    <PracticeListLayout
      pageTitle="IELTS Writing Tests"
      pageDescription="Practice your writing skills with these tests"
      items={sortedItems}
      isLoading={isLoading}
      searchProps={{ value: search, onChange: (e) => setSearch(e.target.value), placeholder: "Search tests..." }}
      sortProps={{ value: sortType, onValueChange: setSortType, options: sortOptions }}
      filterNode={filterNode}
      disablePagination
      renderContent={renderContent}
      noItemsFoundText={{
        title: "No tests found",
        description: "No tests available for this part",
        searchDescription: "Try a different search term"
      }}
      selectItemText={{
        title: "Select a test",
        description: "Choose a writing test from the list to view its content and practice your writing skills."
      }}
      listItemVariant="code-grid"
      getListItemLabel={(item, index) => {
        const code = item.title?.match(/^\s*(\[[^\]]+\])/)?.[1];
        return code ?? `[${item.part_number}-part ${String(index + 1).padStart(2, "0")}]`;
      }}
      renderPreviewActions={(selectedItem, availableItems) => {
        const startTest = (item: any) => {
          if (item) navigate(`/practice/Writing/${selectedPart}/${item.id}`);
        };

        return (
          <>
            <Button
              variant="outline"
              className="h-8 gap-1.5 border-[#BFD0EA] bg-white px-3 text-xs text-[#3B6EDB] hover:bg-[#F0F5FF]"
              disabled={availableItems.length === 0}
              onClick={() => {
                const randomItem = availableItems[Math.floor(Math.random() * availableItems.length)];
                startTest(randomItem);
              }}
            >
              <Shuffle size={14} />
              Random
            </Button>
            <Button
              className="h-8 gap-1.5 bg-[linear-gradient(135deg,#3B6EDB,#6557D9)] px-3 text-xs text-white shadow-[0_5px_14px_rgba(59,110,219,0.18)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(59,110,219,0.25)]"
              disabled={!selectedItem}
              onClick={() => startTest(selectedItem)}
            >
              <Play size={14} />
              Start
            </Button>
          </>
        );
      }}
    />
  );
}
