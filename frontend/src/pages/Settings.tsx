import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Alert, Button, Card, Input, PageScroll } from "../components/ui";

// Come le restituisce il server: la chiave non torna mai, solo se c'è e gli ultimi caratteri.
interface AssistantSettings {
  provider: string;
  base_url: string;
  model: string;
  has_key: boolean;
  api_key_hint: string;
}

// Quello che si invia: api_key vuota vuol dire "tieni quella già salvata";
// per toglierla serve clear_key.
interface AssistantForm {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
  clear_key?: boolean;
}

type Provider = "anthropic" | "openai" | "google";

const DEFAULT_BASE_URLS: Record<Provider, string> = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
};

export default function Settings() {
  const [form, setForm] = useState<AssistantForm>({
    provider: "anthropic",
    api_key: "",
    base_url: DEFAULT_BASE_URLS.anthropic,
    model: "",
  });
  const [keyHint, setKeyHint] = useState("");
  const [hasKey, setHasKey] = useState(false);
  // ultime impostazioni salvate: "Rimuovi chiave" non deve salvare anche le modifiche
  // ancora in corso nel form
  const [saved, setSaved] = useState<AssistantForm | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Salva");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AssistantSettings>("/settings/assistant").then((s) => {
      setForm({ provider: s.provider, api_key: "", base_url: s.base_url, model: s.model });
      applySaved(s);
    });
  }, []);

  const applySaved = (s: AssistantSettings) => {
    setKeyHint(s.api_key_hint);
    setHasKey(s.has_key);
    setSaved({ provider: s.provider, api_key: "", base_url: s.base_url, model: s.model });
  };

  const put = (body: AssistantForm) =>
    api<AssistantSettings>("/settings/assistant", {
      method: "PUT",
      body: JSON.stringify(body),
    });

  const save = async () => {
    setError(null);
    try {
      applySaved(await put(form));
      setForm((f) => ({ ...f, api_key: "" }));
      setSaveLabel("Salvato ✓");
      setTimeout(() => setSaveLabel("Salva"), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const clearKey = async () => {
    setError(null);
    try {
      applySaved(await put({ ...(saved ?? form), api_key: "", clear_key: true }));
      setForm((f) => ({ ...f, api_key: "" }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const providerCard = (
    key: Provider,
    title: string,
    sub: string,
  ) => {
    const on = form.provider === key;
    return (
      <button
        type="button"
        onClick={() => {
          // Sostituisce il base URL solo se è vuoto o è il default di un altro provider:
          // un URL personalizzato (proxy, endpoint compatibile) resta com'è.
          const isDefault =
            !form.base_url ||
            Object.values(DEFAULT_BASE_URLS).includes(form.base_url);
          setForm({
            ...form,
            provider: key,
            base_url: isDefault ? DEFAULT_BASE_URLS[key] : form.base_url,
          });
        }}
        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
          on
            ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600"
            : "border-neutral-300 bg-surface hover:border-neutral-400"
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
          Provider e credenziali di Frank, l&apos;assistente AI
        </p>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <Card className="max-w-[560px]">
        <div className="space-y-4">
          <div>
            <div className="mb-2 text-sm font-medium text-neutral-700">Provider</div>
            <div className="grid gap-2 sm:grid-cols-3">
              {providerCard("anthropic", "Anthropic", "Claude · consigliato")}
              {providerCard("openai", "OpenAI", "o endpoint compatibile")}
              {providerCard("google", "Google", "Gemini")}
            </div>
          </div>
          <label className="block text-sm text-neutral-700">
            API key
            <div className="mt-1 flex gap-2">
              <Input
                type={showKey ? "text" : "password"}
                className="flex-1"
                placeholder={keyHint ? `${keyHint} (salvata)` : "Incolla la API key"}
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
              {hasKey && (
                <Button variant="danger" type="button" onClick={clearKey}>
                  Rimuovi chiave
                </Button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              Salvata in chiaro nel database locale dell&apos;app e mai rimandata al
              browser. Lascia vuoto per tenere quella già salvata; con
              &laquo;Rimuovi chiave&raquo; la cancelli e Frank smette di funzionare.
            </p>
          </label>
          <label className="block text-sm text-neutral-700">
            Base URL
            <Input
              className="mt-1"
              placeholder={DEFAULT_BASE_URLS[form.provider as Provider]}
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
