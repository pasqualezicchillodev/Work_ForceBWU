import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Alert, Button, Card, Input, Select } from "../components/ui";

interface AssistantSettings {
  provider: string;
  api_key: string;
  base_url: string;
  model: string;
}

export default function Settings() {
  const [form, setForm] = useState<AssistantSettings>({
    provider: "anthropic", api_key: "", base_url: "", model: "" });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api<AssistantSettings>("/settings/assistant").then(setForm); }, []);

  const save = async () => {
    setError(null);
    try {
      await api("/settings/assistant", { method: "PUT", body: JSON.stringify(form) });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-4 max-w-md">
      <h2 className="text-lg font-semibold">Impostazioni assistente AI</h2>
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <div className="space-y-3">
          <label className="block text-sm text-neutral-700">
            Provider
            <Select className="mt-1" value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value })}>
              <option value="anthropic">Anthropic</option>
              <option value="openai">OpenAI / compatibile</option>
            </Select>
          </label>
          <label className="block text-sm text-neutral-700">
            API key
            <Input type="password" className="mt-1" value={form.api_key}
              onChange={(e) => setForm({ ...form, api_key: e.target.value })} />
          </label>
          <label className="block text-sm text-neutral-700">
            Base URL (opzionale)
            <Input className="mt-1" placeholder="default del provider"
              value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />
          </label>
          <label className="block text-sm text-neutral-700">
            Modello (opzionale)
            <Input className="mt-1" placeholder="default del provider"
              value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          </label>
          <div className="flex items-center gap-2">
            <Button onClick={save}>Salva</Button>
            {saved && <span className="text-success-700">Salvato ✓</span>}
          </div>
        </div>
      </Card>
    </div>
  );
}
