import { FormEvent, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, LoaderCircle, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@components/ui/card";
import { api } from "@/assets/lib/api";
import { me } from "@/assets/hooks/use-user";
import { apiRequest } from "@/assets/lib/queryClient";

type ProviderId = "gemini" | "openai";

type ManagedApiKey = {
  id: string;
  masked: string;
};

type ProviderStatus = {
  provider: ProviderId;
  label: string;
  source: "website" | "environment" | "none";
  keyCount: number;
  model: string;
  keys: ManagedApiKey[];
};

type ProviderResponse = {
  providers: ProviderStatus[];
};

type ModelOption = {
  id: string;
  name: string;
};

type ModelsResponse = {
  models: ModelOption[];
};

type TranslationResponse = {
  translation: string;
};

function isProviderResponse(value: unknown): value is ProviderResponse {
  if (!value || typeof value !== "object" || !("providers" in value) || !Array.isArray(value.providers)) {
    return false;
  }

  return value.providers.every((provider) =>
    provider
    && typeof provider === "object"
    && "provider" in provider
    && (provider.provider === "gemini" || provider.provider === "openai")
    && "model" in provider
    && typeof provider.model === "string"
  );
}

const providerDescriptions: Record<ProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function AiApiKeysPage() {
  const { data: user, isLoading: isUserLoading } = me();
  const queryClient = useQueryClient();
  const [providerId, setProviderId] = useState<ProviderId>("gemini");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [testText, setTestText] = useState("Hello everyone, let's review the project timeline for next week.");
  const [translation, setTranslation] = useState("");
  const [notice, setNotice] = useState("");

  const providersQuery = useQuery<ProviderResponse>({
    queryKey: [api.getAiApiKeys()],
    queryFn: async () => {
      const response: unknown = await apiRequest("GET", api.getAiApiKeys());
      if (!isProviderResponse(response)) {
        throw new Error("The server returned an invalid AI settings response. Ensure the API server is updated.");
      }
      return response;
    },
    enabled: user?.role === "admin",
    refetchOnMount: "always",
  });

  const currentProvider = (Array.isArray(providersQuery.data?.providers) ? providersQuery.data.providers : [])
    .find((item) => item.provider === providerId);
  const modelsQuery = useQuery<ModelsResponse>({
    queryKey: [api.getAiApiModels(providerId)],
    enabled: false,
  });

  useEffect(() => {
    setSelectedModel(currentProvider?.model ?? "");
    setApiKeyInput("");
    setTranslation("");
  }, [providerId, currentProvider?.model]);

  const addKeyMutation = useMutation({
    mutationFn: (key: string) => api.addAiApiKey(providerId, key),
    onSuccess: async () => {
      setApiKeyInput("");
      setNotice("API key saved securely.");
      await queryClient.invalidateQueries({ queryKey: [api.getAiApiKeys()] });
    },
    onError: (error) => setNotice(getErrorMessage(error)),
  });

  const deleteKeyMutation = useMutation({
    mutationFn: (id: string) => api.deleteAiApiKey(providerId, id),
    onSuccess: async () => {
      setNotice("API key removed.");
      await queryClient.invalidateQueries({ queryKey: [api.getAiApiKeys()] });
    },
    onError: (error) => setNotice(getErrorMessage(error)),
  });

  const saveModelMutation = useMutation({
    mutationFn: (model: string) => api.saveAiApiModel(providerId, model),
    onSuccess: async () => {
      setNotice("Model selection saved.");
      await queryClient.invalidateQueries({ queryKey: [api.getAiApiKeys()] });
    },
    onError: (error) => setNotice(getErrorMessage(error)),
  });

  const testMutation = useMutation<TranslationResponse, Error, void>({
    mutationFn: () => api.testAiApiModel(providerId, { model: selectedModel, text: testText }),
    onSuccess: (result) => {
      setTranslation(result.translation);
      setNotice("Model test completed.");
    },
    onError: (error) => {
      setTranslation("");
      setNotice(getErrorMessage(error));
    },
  });

  const handleAddKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const key = apiKeyInput.trim();
    if (!key) return;
    setNotice("");
    addKeyMutation.mutate(key);
  };

  const loadModels = async () => {
    setNotice("");
    const result = await modelsQuery.refetch();
    if (result.error) {
      setNotice(getErrorMessage(result.error));
      return;
    }

    const models = result.data?.models ?? [];
    setNotice(models.length ? `Loaded ${models.length} models from ${providerDescriptions[providerId]}.` : "No supported models were returned.");
  };

  if (isUserLoading || (user?.role === "admin" && providersQuery.isLoading)) {
    return (
      <div className="mx-auto max-w-5xl p-8 text-center text-slate-600">
        <LoaderCircle className="mx-auto mb-3 h-6 w-6 animate-spin" />
        Loading AI provider settings...
      </div>
    );
  }

  if (user?.role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Card>
          <CardContent className="p-8 text-center">
            <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-rose-600" />
            <h1 className="text-xl font-semibold text-slate-900">Administrator access required</h1>
            <p className="mt-2 text-sm text-slate-600">You do not have permission to manage AI API keys.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (providersQuery.isError) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <Card>
          <CardContent className="p-8 text-center">
            <p className="font-semibold text-rose-700">Could not load AI provider settings.</p>
            <p className="mt-2 text-sm text-slate-600">{getErrorMessage(providersQuery.error)}</p>
            <Button className="mt-4" variant="outline" onClick={() => providersQuery.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const models = modelsQuery.data?.models ?? [];
  const modelOptions = selectedModel && !models.some((model) => model.id === selectedModel)
    ? [{ id: selectedModel, name: selectedModel }, ...models]
    : models;
  const isMutating = addKeyMutation.isPending || deleteKeyMutation.isPending;

  return (
    <div className="mx-auto min-h-screen max-w-5xl space-y-6 p-4 pb-12 sm:p-8">
      <header className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-900 p-6 text-white shadow-xl sm:p-8">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-white/10 p-3">
            <KeyRound className="h-7 w-7" />
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-200">Administration</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">AI Provider Settings</h1>
            <p className="mt-2 max-w-2xl text-sm text-indigo-100">
              Configure API keys, choose a model, and verify it with a translation request.
            </p>
          </div>
        </div>
      </header>

      <div className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <p>
          API keys are encrypted on the server and never shown again in full. Website keys override environment
          keys. Removing every website key restores the environment fallback.
        </p>
      </div>

      {notice && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          {notice}
        </p>
      )}

      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-lg text-slate-900">Provider and API key</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 p-5">
          <div className="grid gap-2 sm:grid-cols-[150px_1fr] sm:items-center">
            <label htmlFor="ai-provider" className="text-sm font-medium text-slate-700">AI provider</label>
            <select
              id="ai-provider"
              value={providerId}
              onChange={(event) => {
                setProviderId(event.target.value as ProviderId);
                setNotice("");
              }}
              className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            >
              <option value="gemini">Gemini (Google)</option>
              <option value="openai">OpenAI</option>
            </select>
          </div>

          <div className="grid gap-2 sm:grid-cols-[150px_1fr] sm:items-start">
            <label htmlFor="ai-api-key" className="pt-3 text-sm font-medium text-slate-700">
              {providerId === "gemini" ? "Gemini API key" : "OpenAI API key"}
            </label>
            <div className="space-y-3">
              <form onSubmit={handleAddKey} className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="ai-api-key"
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  value={apiKeyInput}
                  onChange={(event) => setApiKeyInput(event.target.value)}
                  placeholder="Paste a new API key"
                  maxLength={4096}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
                <Button type="submit" disabled={!apiKeyInput.trim() || isMutating} className="bg-indigo-700 text-white hover:bg-indigo-800">
                  {addKeyMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                  Save key
                </Button>
              </form>

              {currentProvider?.source === "website" ? (
                <ul className="space-y-2" aria-label={`${providerDescriptions[providerId]} API keys`}>
                  {currentProvider.keys.map((key, index) => (
                    <li key={key.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <span className="min-w-0 text-sm text-slate-700">
                        Saved key {index + 1}: <code className="break-all">{key.masked}</code>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove saved key ${index + 1}`}
                        disabled={isMutating}
                        onClick={() => {
                          if (window.confirm("Remove this API key?")) {
                            setNotice("");
                            deleteKeyMutation.mutate(key.id);
                          }
                        }}
                      >
                        {deleteKeyMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4 text-rose-600" />}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  {currentProvider?.source === "environment"
                    ? `${currentProvider.keyCount} environment key${currentProvider.keyCount === 1 ? "" : "s"} active. Adding a website key will override them.`
                    : "No API key configured."}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-lg text-slate-900">Model</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          <div className="grid gap-2 sm:grid-cols-[150px_1fr_auto] sm:items-center">
            <label htmlFor="ai-model" className="text-sm font-medium text-slate-700">Selected model</label>
            <select
              id="ai-model"
              value={selectedModel}
              onChange={(event) => setSelectedModel(event.target.value)}
              className="h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            >
              {!selectedModel && <option value="">Load models or select a model</option>}
              {modelOptions.map((model) => (
                <option key={model.id} value={model.id}>{model.name}</option>
              ))}
            </select>
            <Button type="button" variant="outline" onClick={loadModels} disabled={modelsQuery.isFetching}>
              {modelsQuery.isFetching ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Refresh models
            </Button>
          </div>

          <div className="flex flex-col justify-end gap-2 sm:flex-row">
            <p className="mr-auto self-center text-xs text-slate-500">
              {models.length ? `${models.length} model${models.length === 1 ? "" : "s"} loaded from provider.` : "Load the provider's available models using the active API key."}
            </p>
            <Button
              type="button"
              disabled={!selectedModel || saveModelMutation.isPending}
              onClick={() => {
                setNotice("");
                saveModelMutation.mutate(selectedModel);
              }}
              className="bg-indigo-700 text-white hover:bg-indigo-800"
            >
              {saveModelMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              Save model
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="text-lg text-slate-900">Test translation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              value={testText}
              onChange={(event) => setTestText(event.target.value)}
              maxLength={3000}
              rows={2}
              aria-label="Text to translate"
              className="min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
            <Button
              type="button"
              disabled={!selectedModel || !testText.trim() || testMutation.isPending}
              onClick={() => {
                setNotice("");
                setTranslation("");
                testMutation.mutate();
              }}
              className="bg-slate-900 text-white hover:bg-slate-800"
            >
              {testMutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              Test model
            </Button>
          </div>
          {translation && (
            <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-800">
              {translation}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
