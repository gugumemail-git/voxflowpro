import React, { useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import { BASE_VOICES } from "../data/voices";
import {
  BatchLineItem,
  BatchLineStatus,
  BaseVoiceName,
  StudioProject,
} from "../types/studio";
import {
  base64ToArrayBuffer,
  getSharedAudioContext,
  processAudioWithAcoustics,
} from "../utils/audioEngine";
import { safeParseJsonResponse } from "../utils/apiClient";
import { loadAudioBuffer, saveAudioBuffer } from "../utils/storage";

interface BatchStudioViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onGoToExport: () => void;
}

const PAGE_SIZE = 50;

function parseUploadedScript(raw: string, filename: string): string[] {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".srt") || lower.endsWith(".vtt")) {
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          l !== "WEBVTT" &&
          !/^\d+$/.test(l) &&
          !/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(l)
      );
  }
  if (lower.endsWith(".csv")) {
    return raw
      .split(/\r?\n/)
      .map((l) => {
        const cleaned = l.replace(/^"|"$/g, "").trim();
        // If two columns, take the last or second column if first looks like ID
        const parts = cleaned.split(",");
        if (parts.length > 1 && /^\d+$/.test(parts[0].trim())) {
          return parts.slice(1).join(",").replace(/^"|"$/g, "").trim();
        }
        return cleaned;
      })
      .filter(Boolean);
  }
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export const BatchStudioView: React.FC<BatchStudioViewProps> = ({
  project,
  onUpdateProject,
  onGoToExport,
}) => {
  const [bulkInput, setBulkInput] = useState("");
  const [showImporter, setShowImporter] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BatchLineStatus>(
    "all"
  );
  const [page, setPage] = useState(1);
  const [concurrency, setConcurrency] = useState(4);
  const [isRunning, setIsRunning] = useState(false);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);
  const [batchStatusMsg, setBatchStatusMsg] = useState<string | null>(null);
  const [rateStats, setRateStats] = useState<{
    linesPerMin: number;
    etaSec: number;
  } | null>(null);

  const abortRef = useRef(false);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => {
    let pending = 0;
    let processing = 0;
    let done = 0;
    let error = 0;
    let totalDuration = 0;
    for (const l of project.lines) {
      if (l.status === "pending") pending++;
      else if (l.status === "processing") processing++;
      else if (l.status === "done") {
        done++;
        totalDuration += l.durationSec || 0;
      } else if (l.status === "error") error++;
    }
    return {
      total: project.lines.length,
      pending,
      processing,
      done,
      error,
      totalDuration,
    };
  }, [project.lines]);

  const filteredLines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return project.lines.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (q && !l.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [project.lines, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLines.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageLines = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLines.slice(start, start + PAGE_SIZE);
  }, [filteredLines, safePage]);

  const appendLines = (texts: string[]) => {
    if (texts.length === 0) return;
    const now = Date.now();
    onUpdateProject((prev) => {
      const startIndex = prev.lines.length + 1;
      const newItems: BatchLineItem[] = texts.map((text, i) => ({
        id: `line_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        index: startIndex + i,
        text,
        status: "pending",
        updatedAt: now,
      }));
      return {
        ...prev,
        updatedAt: now,
        lines: [...prev.lines, ...newItems],
      };
    });
    setBatchStatusMsg(`${texts.length.toLocaleString("id-ID")} baris ditambahkan ke antrean.`);
  };

  const handleAddBulkText = () => {
    const parsed = bulkInput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (parsed.length === 0) return;
    appendLines(parsed);
    setBulkInput("");
    setShowImporter(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseUploadedScript(text, file.name);
    appendLines(parsed);
    e.target.value = "";
    setShowImporter(false);
  };

  const handleGenerateStressBenchmark = (count: number) => {
    const templates = [
      "Welcome to lesson segment number",
      "Let us practice clear British and American articulation for item",
      "Please listen carefully to the natural cadence of sentence",
      "Financial markets responded calmly during quarterly briefing part",
      "Take a brief pause and observe the steady intonation in line",
    ];
    const generated: string[] = [];
    for (let i = 1; i <= count; i++) {
      const tpl = templates[(i - 1) % templates.length];
      generated.push(`${tpl} ${i}.`);
    }
    appendLines(generated);
  };

  const runBatchConversion = async (retryOnlyErrors = false) => {
    const targets = project.lines.filter((l) =>
      retryOnlyErrors
        ? l.status === "error"
        : l.status === "pending" || l.status === "error"
    );

    if (targets.length === 0) {
      setBatchStatusMsg("Tidak ada baris yang menunggu untuk dikonversi.");
      return;
    }

    abortRef.current = false;
    setIsRunning(true);
    setBatchStatusMsg(`Memproses ${targets.length.toLocaleString("id-ID")} baris dengan ${concurrency} jalur paralel...`);

    const startedAt = Date.now();
    let completedInRun = 0;

    // Build instant cache lookup from already-completed lines in this project
    const cacheBySignature = new Map<
      string,
      { audioKey: string; durationSec: number }
    >();
    for (const existing of project.lines) {
      if (existing.status === "done" && existing.audioKey) {
        const sig = `${existing.text.trim()}::${
          existing.voiceOverride || project.voiceConfig.baseVoice
        }::${existing.styleOverride || project.voiceConfig.customStyle}`;
        cacheBySignature.set(sig, {
          audioKey: existing.audioKey,
          durationSec: existing.durationSec || 0,
        });
      }
    }

    const uncachedTargets: BatchLineItem[] = [];
    const cachedUpdates = new Map<
      string,
      { audioKey: string; durationSec: number }
    >();
    for (const item of targets) {
      const sig = `${item.text.trim()}::${
        item.voiceOverride || project.voiceConfig.baseVoice
      }::${item.styleOverride || project.voiceConfig.customStyle}`;
      const hit = cacheBySignature.get(sig);
      if (hit) {
        cachedUpdates.set(item.id, hit);
      } else {
        uncachedTargets.push(item);
      }
    }

    if (cachedUpdates.size > 0) {
      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        lines: prev.lines.map((l) => {
          const hit = cachedUpdates.get(l.id);
          if (!hit) return l;
          return {
            ...l,
            status: "done",
            audioKey: hit.audioKey,
            durationSec: hit.durationSec,
            error: undefined,
            updatedAt: Date.now(),
          };
        }),
      }));
      completedInRun += cachedUpdates.size;
    }

    const failedInPass: BatchLineItem[] = [];

    const processChunk = async (
      chunk: BatchLineItem[],
      workerCount: number,
      collectFailures: boolean
    ) => {
      const chunkIds = new Set(chunk.map((c) => c.id));
      onUpdateProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          chunkIds.has(l.id) ? { ...l, status: "processing", error: undefined } : l
        ),
      }));

      try {
        const res = await fetch("/api/v1/tts/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: chunk.map((c) => ({
              id: c.id,
              text: c.text,
              voiceName: c.voiceOverride || project.voiceConfig.baseVoice,
              style: c.styleOverride || project.voiceConfig.customStyle,
            })),
            defaultVoiceName: project.voiceConfig.baseVoice,
            defaultStyle: project.voiceConfig.customStyle,
            accent: project.voiceConfig.accent,
            tone: project.voiceConfig.tone,
            model: "gemini-3.8-flash-lite-tts",
            concurrency: workerCount,
          }),
        });

        const data = await safeParseJsonResponse<{
          results?: Array<{
            id: string;
            ok: boolean;
            audioBase64?: string;
            error?: string;
          }>;
        }>(res);

        const resultsMap = new Map<
          string,
          { ok: boolean; audioBase64?: string; error?: string }
        >();
        for (const r of data.results || []) {
          resultsMap.set(r.id, r);
        }

        const ctx = getSharedAudioContext();
        const updates = new Map<
          string,
          {
            status: BatchLineStatus;
            audioKey?: string;
            durationSec?: number;
            error?: string;
          }
        >();

        for (const item of chunk) {
          const r = resultsMap.get(item.id);
          if (r?.ok && r.audioBase64) {
            const wavBuf = base64ToArrayBuffer(r.audioBase64);
            const audioKey = `audio_${project.id}_${item.id}`;
            await saveAudioBuffer(audioKey, wavBuf);
            let durationSec = 0;
            try {
              const decoded = await ctx.decodeAudioData(wavBuf.slice(0));
              durationSec = decoded.duration;
            } catch {
              durationSec = Math.max(0.5, (wavBuf.byteLength - 44) / 48000);
            }
            updates.set(item.id, {
              status: "done",
              audioKey,
              durationSec,
            });
          } else {
            if (collectFailures) failedInPass.push(item);
            updates.set(item.id, {
              status: "error",
              error: r?.error || "Gagal memproses baris.",
            });
          }
        }

        onUpdateProject((prev) => ({
          ...prev,
          updatedAt: Date.now(),
          lines: prev.lines.map((l) => {
            const u = updates.get(l.id);
            if (!u) return l;
            return {
              ...l,
              status: u.status,
              audioKey: u.audioKey ?? l.audioKey,
              durationSec: u.durationSec ?? l.durationSec,
              error: u.error,
              updatedAt: Date.now(),
            };
          }),
        }));

        completedInRun += chunk.length;
        const elapsedMin = Math.max(0.01, (Date.now() - startedAt) / 60000);
        const linesPerMin = Math.round(completedInRun / elapsedMin);
        const remaining = Math.max(0, targets.length - completedInRun);
        const etaSec = linesPerMin > 0 ? Math.round((remaining / linesPerMin) * 60) : 0;
        setRateStats({ linesPerMin, etaSec });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Batch chunk error";
        if (collectFailures) failedInPass.push(...chunk);
        onUpdateProject((prev) => ({
          ...prev,
          lines: prev.lines.map((l) =>
            chunkIds.has(l.id) ? { ...l, status: "error", error: msg } : l
          ),
        }));
      }
    };

    const CHUNK_SIZE = 15;
    for (let offset = 0; offset < uncachedTargets.length; offset += CHUNK_SIZE) {
      if (abortRef.current) break;
      const chunk = uncachedTargets.slice(offset, offset + CHUNK_SIZE);
      await processChunk(chunk, concurrency, true);
    }

    // Automatic self-healing retry pass for any transient failures
    if (!abortRef.current && failedInPass.length > 0) {
      setBatchStatusMsg(
        `Mengulang otomatis ${failedInPass.length} baris yang terkendala...`
      );
      for (let offset = 0; offset < failedInPass.length; offset += 8) {
        if (abortRef.current) break;
        const retryChunk = failedInPass.slice(offset, offset + 8);
        await processChunk(retryChunk, 2, false);
      }
    }

    setIsRunning(false);
    setBatchStatusMsg(
      abortRef.current
        ? "Pemrosesan dijeda oleh pengguna."
        : "Antrean batch selesai diproses."
    );
  };

  const handleStopBatch = () => {
    abortRef.current = true;
    setBatchStatusMsg("Menghentikan setelah batch berjalan selesai...");
  };

  const handleRegenerateLine = async (line: BatchLineItem) => {
    onUpdateProject((prev) => ({
      ...prev,
      lines: prev.lines.map((l) =>
        l.id === line.id ? { ...l, status: "processing", error: undefined } : l
      ),
    }));

    try {
      const res = await fetch("/api/v1/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: line.text,
          voiceName: line.voiceOverride || project.voiceConfig.baseVoice,
          model: project.voiceConfig.model,
          accent: project.voiceConfig.accent,
          tone: project.voiceConfig.tone,
          style: line.styleOverride || project.voiceConfig.customStyle,
        }),
      });
      const data = await safeParseJsonResponse<{ audioBase64: string }>(res);

      const wavBuf = base64ToArrayBuffer(data.audioBase64);
      const audioKey = `audio_${project.id}_${line.id}`;
      await saveAudioBuffer(audioKey, wavBuf);
      const ctx = getSharedAudioContext();
      const decoded = await ctx.decodeAudioData(wavBuf.slice(0));

      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        lines: prev.lines.map((l) =>
          l.id === line.id
            ? {
                ...l,
                status: "done",
                audioKey,
                durationSec: decoded.duration,
                error: undefined,
                updatedAt: Date.now(),
              }
            : l
        ),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error";
      onUpdateProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          l.id === line.id ? { ...l, status: "error", error: msg } : l
        ),
      }));
    }
  };

  const handlePlayLine = async (line: BatchLineItem) => {
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
      } catch {
        // ignore
      }
      activeSourceRef.current = null;
    }

    if (playingLineId === line.id) {
      setPlayingLineId(null);
      return;
    }

    if (!line.audioKey) return;
    const raw = await loadAudioBuffer(line.audioKey);
    if (!raw) return;

    const { samples, sampleRate } = await processAudioWithAcoustics(
      raw,
      project.acoustics,
      24000
    );
    const ctx = getSharedAudioContext();
    if (ctx.state === "suspended") await ctx.resume();

    const buf = ctx.createBuffer(1, samples.length, sampleRate);
    buf.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => {
      if (activeSourceRef.current === src) {
        setPlayingLineId(null);
        activeSourceRef.current = null;
      }
    };
    activeSourceRef.current = src;
    setPlayingLineId(line.id);
    src.start(0);
  };

  const progressPct =
    stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Top Batch Summary & Control Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Antrean Konversi Massal (Dukungan Ribuan Baris)
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span>Total: {stats.total.toLocaleString("id-ID")} baris</span>
              <span aria-hidden="true">·</span>
              <span>Selesai: {stats.done.toLocaleString("id-ID")}</span>
              <span aria-hidden="true">·</span>
              <span>Menunggu: {stats.pending.toLocaleString("id-ID")}</span>
              <span aria-hidden="true">·</span>
              <span>Gagal: {stats.error.toLocaleString("id-ID")}</span>
              <span aria-hidden="true">·</span>
              <span>Total durasi: {stats.totalDuration.toFixed(1)} dtk</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImporter((v) => !v)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Ribuan Baris</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.srt,.vtt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Impor .TXT / .CSV / .SRT</span>
            </button>

            {stats.done > 0 && (
              <button
                type="button"
                onClick={onGoToExport}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Ekspor Massal ({stats.done})</span>
              </button>
            )}
          </div>
        </div>

        {/* Importer Panel */}
        {showImporter && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Tempel Naskah Massal (1 Baris = 1 File Audio)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerateStressBenchmark(50)}
                  className="text-xs text-indigo-600 hover:underline font-medium"
                >
                  + Uji 50 Baris
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => handleGenerateStressBenchmark(1000)}
                  className="text-xs text-indigo-600 hover:underline font-medium"
                >
                  + Uji 1.000 Baris
                </button>
              </div>
            </div>
            <textarea
              rows={6}
              value={bulkInput}
              onChange={(e) => setBulkInput(e.target.value)}
              placeholder="Tempel ratusan atau ribuan baris teks bahasa Inggris di sini..."
              className="w-full p-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImporter(false)}
                className="h-8 px-3 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleAddBulkText}
                disabled={!bulkInput.trim()}
                className="h-8 px-4 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-40"
              >
                Tambahkan ke Antrean
              </button>
            </div>
          </div>
        )}

        {/* Runner & Progress Bar */}
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span>Jalur Paralel:</span>
              <select
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
                disabled={isRunning}
                className="h-8 px-2 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium text-slate-800"
              >
                <option value={1}>1 Worker (Hemat Kuota)</option>
                <option value={2}>2 Worker</option>
                <option value={3}>3 Worker</option>
                <option value={4}>4 Worker (Rekomendasi)</option>
                <option value={5}>5 Worker (Cepat)</option>
                <option value={6}>6 Worker (Ultra Cepat)</option>
              </select>
            </label>

            {isRunning ? (
              <button
                type="button"
                onClick={handleStopBatch}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Hentikan Antrean</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => runBatchConversion(false)}
                disabled={stats.pending + stats.error === 0}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-40 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>
                  Konversi Semua ({(stats.pending + stats.error).toLocaleString("id-ID")})
                </span>
              </button>
            )}

            {stats.error > 0 && !isRunning && (
              <button
                type="button"
                onClick={() => runBatchConversion(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Ulangi yang Gagal ({stats.error})</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
            {rateStats && isRunning && (
              <span>
                Kecepatan: {rateStats.linesPerMin} baris/mnt · Estimasi sisa:{" "}
                {rateStats.etaSec} dtk
              </span>
            )}
            <span className="font-mono font-semibold text-slate-900">
              {progressPct}%
            </span>
          </div>
        </div>

        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {batchStatusMsg && (
          <div className="text-xs text-slate-600">{batchStatusMsg}</div>
        )}
      </div>

      {/* Filter & Paginated High-Density Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: "all", label: `Semua (${stats.total})` },
                { id: "pending", label: `Menunggu (${stats.pending})` },
                { id: "done", label: `Selesai (${stats.done})` },
                { id: "error", label: `Gagal (${stats.error})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari baris naskah..."
                className="h-8 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
              />
            </div>

            {project.lines.length > 0 && !isRunning && (
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    lines: [],
                    updatedAt: Date.now(),
                  }))
                }
                className="h-8 px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Kosongkan Antrean
              </button>
            )}
          </div>
        </div>

        {pageLines.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <Layers className="h-8 w-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-700">
              Belum ada baris pada tampilan ini
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Tempel ribuan baris teks atau unggah file .txt, .csv, atau .srt untuk mulai memproses audio massal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4 w-16 tabular-nums">#</th>
                  <th className="py-2.5 px-4">Naskah Bahasa Inggris</th>
                  <th className="py-2.5 px-4 w-32">Suara</th>
                  <th className="py-2.5 px-4 w-28">Status</th>
                  <th className="py-2.5 px-4 w-24 text-right tabular-nums">
                    Durasi
                  </th>
                  <th className="py-2.5 px-4 w-36 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pageLines.map((line) => (
                  <tr
                    key={line.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                      {String(line.index).padStart(4, "0")}
                    </td>
                    <td className="py-2 px-4">
                      <input
                        type="text"
                        value={line.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateProject((prev) => ({
                            ...prev,
                            lines: prev.lines.map((l) =>
                              l.id === line.id
                                ? { ...l, text: val, status: "pending" }
                                : l
                            ),
                          }));
                        }}
                        className="w-full bg-transparent text-slate-800 focus:bg-white focus:px-2 focus:py-1 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                      {line.error && (
                        <div className="text-[11px] text-red-600 mt-0.5">
                          {line.error}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-4">
                      <select
                        value={line.voiceOverride || ""}
                        onChange={(e) => {
                          const v = e.target.value as BaseVoiceName | "";
                          onUpdateProject((prev) => ({
                            ...prev,
                            lines: prev.lines.map((l) =>
                              l.id === line.id
                                ? {
                                    ...l,
                                    voiceOverride: v || undefined,
                                    status: "pending",
                                  }
                                : l
                            ),
                          }));
                        }}
                        className="h-7 px-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700"
                      >
                        <option value="">Default ({project.voiceConfig.baseVoice})</option>
                        {BASE_VOICES.map((bv) => (
                          <option key={bv.id} value={bv.id}>
                            {bv.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {line.status === "done" && (
                        <span className="text-emerald-700 font-medium">
                          Selesai
                        </span>
                      )}
                      {line.status === "pending" && (
                        <span className="text-slate-500">Menunggu</span>
                      )}
                      {line.status === "processing" && (
                        <span className="inline-flex items-center gap-1 text-indigo-600 font-medium">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Proses
                        </span>
                      )}
                      {line.status === "error" && (
                        <span className="text-red-600 font-medium">Gagal</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {line.durationSec ? `${line.durationSec.toFixed(2)}s` : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {line.status === "done" && line.audioKey && (
                          <button
                            type="button"
                            onClick={() => handlePlayLine(line)}
                            title="Putar baris ini"
                            className="p-1.5 rounded-md text-indigo-600 hover:bg-indigo-50"
                          >
                            {playingLineId === line.id ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRegenerateLine(line)}
                          title="Konversi ulang baris ini"
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              lines: prev.lines
                                .filter((l) => l.id !== line.id)
                                .map((l, idx) => ({ ...l, index: idx + 1 })),
                            }))
                          }
                          title="Hapus baris"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <div>
              Halaman {safePage} dari {totalPages} · Menampilkan{" "}
              {pageLines.length} dari {filteredLines.length.toLocaleString("id-ID")}{" "}
              baris
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 h-8 px-2.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Sebelumnya</span>
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 h-8 px-2.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
