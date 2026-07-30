import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Alert, Button, Card, Input, PageScroll } from "../components/ui";

interface AssistantSettings {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
}

export default function Settings() {
  const [form, setForm] = useState<AssistantSettings>({
    provider: "anthropic",
    api_key: "",
    base_url: "",
    model: "",
  });
  const [showKey, setShowKey] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Salva");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AssistantSettings>("/settings/assistant").then(setForm);
  }, []);

  const save = async () => {
    setError(null);
    try {
      await api("/settings/assistant", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setSaveLabel("Salvato ✓");
      setTimeout(() => setSaveLabel("Salva"), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const providerCard = (
    key: "anthropic" | "openai",
    title: string,
    sub: string,
  ) => {
    const on = form.provider === key;
    return (
      <button
        type="button"
        onClick={() => setForm({ ...form, provider: key })}
        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
          on
            ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600"
            : "border-neutral-300 bg-white hover:border-neutral-400"
        }`}
      >
        <span
          className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
            on ? "border-brand-600 bg-brand-600" : "border-neutral-300"
          }`}
        />
        <span>
          <span
            className={`block text-sm font-semibold ${
              on ? "text-brand-800" : "text-neutral-700"
            }`}
          >
            {title}
          </span>
          <span className="text-xs text-neutral-500">{sub}</span>
        </span>
      </button>
    );
  };

  return (
    <PageScroll className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Impostazioni</h1>
        <p className="mt-0.5 text-sm text-neutral-500">
          Provider e credenziali dell&apos;assistente AI
        </p>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <Card className="max-w-[560px]">
        <div className="space-y-4">
          <div>
            <div className="mb-2 text-sm font-medium text-neutral-700">Provider</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {providerCard("anthropic", "Anthropic", "Claude · consigliato")}
              {providerCard("openai", "OpenAI", "o endpoint compatibile")}
            </div>
          </div>
          <label className="block text-sm text-neutral-700">
            API key
            <div className="mt-1 flex gap-2">
              <Input
                type={showKey ? "text" : "password"}
                className="flex-1"
                value={form.api_key}
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
              />
              <Button
                variant="secondary"
                type="button"
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? "Nascondi" : "Mostra"}
              </Button>
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              Salvata cifrata sul server
            </p>
          </label>
          <label className="block text-sm text-neutral-700">
            Base URL (opzionale)
            <Input
              className="mt-1"
              placeholder="default del provider"
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
            />
          </label>
          <label className="block text-sm text-neutral-700">
            Modello (opzionale)
            <Input
              className="mt-1"
              placeholder="default del provider"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />
          </label>
          <Button onClick={save}>{saveLabel}</Button>
        </div>
      </Card>
    </PageScroll>
  );
}
