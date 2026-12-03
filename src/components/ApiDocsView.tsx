import React, { useMemo, useState } from "react";
import { Check, Copy, Loader2, Play, Terminal } from "lucide-react";
import { StudioProject } from "../types/studio";

interface ApiDocsViewProps {
  project: StudioProject;
}

type SnippetLang = "curl" | "fetch" | "python" | "node";

export const ApiDocsView: React.FC<ApiDocsViewProps> = ({ project }) => {
  const [lang, setLang] = useState<SnippetLang>("curl");
  const [copied, setCopied] = useState(false);

  const [testText, setTestText] = useState(
    "Hello from VoxForge Studio. Our API delivers crisp native English speech in milliseconds."
  );
  const [testFormat, setTestFormat] = useState<"json" | "wav">("json");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    status: number;
    latencyMs: number;
    model?: string;
    audioUrl?: string;
    previewJson?: string;
    error?: string;
  } | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const payloadObj = useMemo(
    () => ({
      text: testText,
      voiceName: project.voiceConfig.baseVoice,
      model: project.voiceConfig.model,
      accent: project.voiceConfig.accent,
      tone: project.voiceConfig.tone,
      style: project.voiceConfig.customStyle,
      responseFormat: testFormat,
    }),
    [testText, testFormat, project.voiceConfig]
  );

  const codeSnippet = useMemo(() => {
    const jsonPretty = JSON.stringify(payloadObj, null, 2);
    if (lang === "curl") {
      return `curl -X POST "${origin}/api/v1/tts" \\
  -H "Content-Type: application/json" \\
  -d '${jsonPretty}'${testFormat === "wav" ? " \\\n  --output voice-output.wav" : ""}`;
    }
    if (lang === "fetch") {
      return `const response = await fetch("${origin}/api/v1/tts", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(${jsonPretty})
});

${
  testFormat === "wav"
    ? `const wavBlob = await response.blob();
const audioUrl = URL.createObjectURL(wavBlob);
new Audio(audioUrl).play();`
    : `const data = await response.json();
// data.audioBase64 adalah file WAV 24kHz 16-bit lengkap
new Audio(\`data:audio/wav;base64,\${data.audioBase64}\`).play();`
}`;
    }
    if (lang === "python") {
      return `import base64
import requests

url = "${origin}/api/v1/tts"
payload = ${jsonPretty.replace(/"responseFormat": "json"/, '"responseFormat": "wav"')}

res = requests.post(url, json=payload, timeout=60)
res.raise_for_status()

with open("output.wav", "wb") as f:
    f.write(res.content)
print("Saved output.wav")`;
    }
    return `import fs from "node:fs/promises";

const res = await fetch("${origin}/api/v1/tts", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(${JSON.stringify({ ...payloadObj, responseFormat: "wav" }, null, 2)})
});

const arrayBuffer = await res.arrayBuffer();
await fs.writeFile("output.wav", Buffer.from(arrayBuffer));`;
  }, [lang, origin, payloadObj, testFormat]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codeSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRunTest = async () => {
    setTesting(true);
    setTestResult(null);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/v1/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadObj),
      });
      const latencyMs = Math.round(performance.now() - t0);

      if (!res.ok) {
        const errText = await res.text();
        let msg = `HTTP ${res.status}`;
        try {
          const errObj = JSON.parse(errText);
          if (errObj?.error) msg = errObj.error;
        } catch {
          if (errText) msg = `HTTP ${res.status}: ${errText.slice(0, 120)}`;
        }
        setTestResult({
          status: res.status,
          latencyMs,
          error: msg,
        });
        return;
      }

      if (testFormat === "wav") {
        const blob = await res.blob();
        const audioUrl = URL.createObjectURL(blob);
        setTestResult({
          status: res.status,
          latencyMs,
          model: res.headers.get("X-TTS-Model") || project.voiceConfig.model,
          audioUrl,
          previewJson: `Binary audio/wav (${blob.size.toLocaleString("id-ID")} bytes)`,
        });
      } else {
        const raw = await res.text();
        const data = JSON.parse(raw);
        const audioUrl = `data:audio/wav;base64,${data.audioBase64}`;
        setTestResult({
          status: res.status,
          latencyMs,
          model: data.model,
          audioUrl,
          previewJson: JSON.stringify(
            {
              mimeType: data.mimeType,
              sampleRate: data.sampleRate,
              bitDepth: data.bitDepth,
              channels: data.channels,
              model: data.model,
              audioBase64: `${String(data.audioBase64 || "").slice(0, 48)}... (${String(
                data.audioBase64 || ""
              ).length.toLocaleString("id-ID")} chars)`,
            },
            null,
            2
          ),
        });
      }
    } catch (err) {
      setTestResult({
        status: 0,
        latencyMs: Math.round(performance.now() - t0),
        error: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      {/* Endpoints Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Integrasi REST API Siap Pakai
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Hubungkan aplikasi, bot, atau pipeline otomasi Anda langsung ke endpoint suara native Inggris tanpa konfigurasi rumit.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <EndpointRow
            method="POST"
            path="/api/v1/tts"
            desc="Sintesis suara tunggal atau dialog 2 pembicara (output JSON base64 atau binary WAV)."
          />
          <EndpointRow
            method="POST"
            path="/api/v1/tts/stream"
            desc="Streaming SSE low-latency chunk PCM 24kHz real-time."
          />
          <EndpointRow
            method="POST"
            path="/api/v1/tts/batch"
            desc="Konversi hingga 25 baris paralel dalam 1 panggilan HTTP."
          />
          <EndpointRow
            method="GET"
            path="/api/v1/voices"
            desc="Daftar lengkap persona aksen native Inggris, model, dan format."
          />
        </div>
      </div>

      {/* Interactive Playground + Code Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Tester */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Terminal className="h-4 w-4 text-indigo-600" />
            <span>Uji Endpoint Langsung</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Teks Uji (Bahasa Inggris)
            </label>
            <textarea
              rows={3}
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Format Respons
              </label>
              <select
                value={testFormat}
                onChange={(e) =>
                  setTestFormat(e.target.value as "json" | "wav")
                }
                className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="json">JSON (audioBase64)</option>
                <option value="wav">Binary WAV (audio/wav)</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={handleRunTest}
                disabled={testing || !testText.trim()}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-40"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{testing ? "Memanggil..." : "Kirim Request"}</span>
              </button>
            </div>
          </div>

          {testResult && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span
                  className={`font-semibold ${
                    testResult.status >= 200 && testResult.status < 300
                      ? "text-emerald-700"
                      : "text-red-600"
                  }`}
                >
                  HTTP {testResult.status}
                </span>
                <span className="font-mono text-slate-500">
                  {testResult.latencyMs} ms
                </span>
              </div>

              {testResult.error ? (
                <div className="text-xs text-red-600">{testResult.error}</div>
              ) : (
                <>
                  {testResult.audioUrl && (
                    <audio
                      controls
                      src={testResult.audioUrl}
                      className="w-full h-9"
                    />
                  )}
                  <pre className="p-2.5 rounded bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto">
                    {testResult.previewJson}
                  </pre>
                </>
              )}
            </div>
          )}
        </div>

        {/* Code Snippets */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: "curl", label: "cURL" },
                  { id: "fetch", label: "JavaScript" },
                  { id: "python", label: "Python" },
                  { id: "node", label: "Node.js" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLang(item.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    lang === item.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Salin Kode</span>
                </>
              )}
            </button>
          </div>

          <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto">
            <code>{codeSnippet}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};

const EndpointRow: React.FC<{ method: string; path: string; desc: string }> = ({
  method,
  path,
  desc,
}) => (
  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
    <div className="flex items-center gap-2 font-mono">
      <span className="font-semibold text-indigo-700">{method}</span>
      <span className="text-slate-900 font-medium">{path}</span>
    </div>
    <p className="mt-1 text-slate-600">{desc}</p>
  </div>
);
