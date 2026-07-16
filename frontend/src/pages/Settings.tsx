import { useEffect, useState } from "react";
import { api } from "../api/client";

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
      {error && <div className="rounded border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">{error}</div>}
      <label className="block">Provider
        <select className="border rounded px-2 py-1 w-full" value={form.provider}
          onChange={(e) => setForm({ ...form, provider: e.target.value })}>
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI / compatibile</option>
        </select>
      </label>
      <label className="block">API key
        <input type="password" className="border rounded px-2 py-1 w-full" value={form.api_key}
          onChange={(e) => setForm({ ...form, api_key: e.target.value })} />
      </label>
      <label className="block">Base URL (opzionale)
        <input className="border rounded px-2 py-1 w-full" placeholder="default del provider"
          value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />
      </label>
      <label className="block">Modello (opzionale)
        <input className="border rounded px-2 py-1 w-full" placeholder="default del provider"
          value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
      </label>
      <button className="rounded bg-blue-600 text-white px-3 py-1" onClick={save}>Salva</button>
      {saved && <span className="text-green-700 ml-2">Salvato ✓</span>}
    </div>
  );
}
