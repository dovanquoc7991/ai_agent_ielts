import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { Button } from "@components/ui/button";
import { parseImportedTests, type ExportedTest, type JsonTestType } from "../lib/test-json";

interface Props {
  type: JsonTestType;
  onImported: (test: ExportedTest) => void;
}

/** Fills the create form from a JSON file produced by "Export" in the admin test list. */
export default function JsonImportCard({ type, onImported }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setMessage("");
    try {
      const tests = parseImportedTests(await file.text());
      const test = tests[0];
      if (test.type !== type) {
        throw new Error(`This file is a ${test.type} test, but this page creates ${type} tests`);
      }
      onImported(test);
      setMessage(
        tests.length > 1
          ? `Loaded "${test.title}" (first of ${tests.length} tests in file). Review it, then publish.`
          : `Loaded "${test.title}". Review it, then publish.`
      );
    } catch (err: any) {
      setError(err?.message || "Cannot read JSON file");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <i className="fas fa-file-code text-blue-600 mr-3"></i>
          Import from JSON
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-gray-600">
          Upload a .json file exported from the test list to fill in this form. Nothing is saved until you publish.
        </p>
        <input ref={inputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleFile} />
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
          <i className="fas fa-upload mr-2"></i>
          Choose JSON file
        </Button>
        {message && <p className="text-sm text-green-700">{message}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </CardContent>
    </Card>
  );
}
