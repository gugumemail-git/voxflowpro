import React, { useMemo, useState } from "react";
import JSZip from "jszip";
import {
  Archive,
  CheckCircle2,
  FileAudio,
  Loader2,
  Subtitles,
} from "lucide-react";
import { DEFAULT_ACOUSTICS, FORMAT_META } from "../data/voices";
import { AudioExportFormat, StudioProject } from "../types/studio";
import {
  buildSrtContent,
  buildVttContent,
  concatSamplesWithPause,
  encodeSamplesToFormat,
  exportFormattedAudio,
  processAudioWithAcoustics,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { loadAudioBuffer } from "../utils/storage";

interface ExportHubViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
}

function slugifyLine(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

export const ExportHubView: React.FC<ExportHubViewProps> = ({
  project,
  onUpdateProject,
}) => {
  const [format, setFormat] = useState<AudioExportFormat>("wav-48k-24bit");
  const [applyDsp, setApplyDsp] = useState(true);
  const [includeSrt, setIncludeSrt] = useState(true);
  const [includeManifest, setIncludeManifest] = useState(true);
  const [namingStyle, setNamingStyle] = useState<"numbered_slug" | "line_num">(
    "numbered_slug"
  );
  const [exporting, setExporting] = useState<"zip" | "merge" | null>(null);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [doneNotice, setDoneNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const completedLines = useMemo(
    () => project.lines.filter((l) => l.status === "done" && l.audioKey),
    [project.lines]
  );

  const totalDurationSec = useMemo(
    () => completedLines.reduce((acc, l) => acc + (l.durationSec || 0), 0),
    [completedLines]
  );

  const activeAcoustics = applyDsp ? project.acoustics : DEFAULT_ACOUSTICS;
  const projectSlug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "voxforge-project";

  const handleBulkZipExport = async () => {
    if (completedLines.length === 0) return;
    setErrorMsg(null);
    setDoneNotice(null);
    setExporting("zip");
    setProgress({ current: 0, total: completedLines.length });

    try {
      const zip = new JSZip();
      const audioFolder = zip.folder("audio") || zip;
      const manifestItems: Array<{
        index: number;
        filename: string;
        text: string;
        durationSec: number;
      }> = [];
      const timings: Array<{
        index: number;
        text: string;
        startSec: number;
        endSec: number;
      }> = [];
      let cursorSec = 0;

      for (let i = 0; i < completedLines.length; i++) {
        const line = completedLines[i];
        const rawBuf = line.audioKey ? await loadAudioBuffer(line.audioKey) : undefined;
        if (!rawBuf) continue;

        const { blob, ext, durationSec } = await exportFormattedAudio(
          rawBuf,
          activeAcoustics,
          format
        );
        const padIndex = String(line.index).padStart(4, "0");
        const slug = slugifyLine(line.text) || "segment";
        const filename =
          namingStyle === "numbered_slug"
            ? `${padIndex}_${slug}.${ext}`
            : `line_${padIndex}.${ext}`;

        audioFolder.file(filename, blob);

        manifestItems.push({
          index: line.index,
          filename: `audio/${filename}`,
          text: line.text,
          durationSec: Number(durationSec.toFixed(3)),
        });

        timings.push({
          index: i + 1,
          text: line.text,
          startSec: cursorSec,
          endSec: cursorSec + durationSec,
        });
        cursorSec +=
          durationSec + project.acoustics.pauseBetweenLinesMs / 1000;

        setProgress({ current: i + 1, total: completedLines.length });
      }

      if (includeSrt && timings.length > 0) {
        zip.file("subtitles.srt", buildSrtContent(timings));
        zip.file("subtitles.vtt", buildVttContent(timings));
      }

      if (includeManifest) {
        zip.file(
          "manifest.json",
          JSON.stringify(
            {
              project: project.name,
              format,
              dspApplied: applyDsp,
              totalTracks: manifestItems.length,
              totalDurationSec: Number(cursorSec.toFixed(2)),
              tracks: manifestItems,
            },
            null,
            2
          )
        );
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(zipBlob, `${projectSlug}-bulk-audio.zip`);
      setDoneNotice(
        `Berhasil mengekspor ${manifestItems.length.toLocaleString("id-ID")} file audio ke arsip ZIP.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengekspor arsip ZIP."
      );
    } finally {
      setExporting(null);
    }
  };

  const handleMergedMasterExport = async () => {
    if (completedLines.length === 0) return;
    setErrorMsg(null);
    setDoneNotice(null);
    setExporting("merge");
    setProgress({ current: 0, total: completedLines.length });

    try {
      const targetRate: 24000 | 48000 =
        format === "wav-48k-24bit" || format === "wav-48k-32f" ? 48000 : 24000;

      const processedTracks: Array<{ samples: Float32Array; text: string }> = [];

      for (let i = 0; i < completedLines.length; i++) {
        const line = completedLines[i];
        const rawBuf = line.audioKey ? await loadAudioBuffer(line.audioKey) : undefined;
        if (!rawBuf) continue;

        const { samples } = await processAudioWithAcoustics(
          rawBuf,
          activeAcoustics,
          targetRate
        );
        processedTracks.push({ samples, text: line.text });
        setProgress({ current: i + 1, total: completedLines.length });
      }

      const { merged, timings } = concatSamplesWithPause(
        processedTracks,
        targetRate,
        project.acoustics.pauseBetweenLinesMs
      );

      const { blob, ext } = await encodeSamplesToFormat(
        merged,
        targetRate,
        format
      );
      triggerBlobDownload(blob, `${projectSlug}-master.${ext}`);

      if (includeSrt && timings.length > 0) {
        const srtBlob = new Blob([buildSrtContent(timings)], {
          type: "text/plain;charset=utf-8",
        });
        triggerBlobDownload(srtBlob, `${projectSlug}-master.srt`);
      }

      setDoneNotice(
        `Master audio gabungan (${(merged.length / targetRate).toFixed(1)} dtk) berhasil diunduh.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menggabungkan master audio."
      );
    } finally {
      setExporting(null);
    }
  };

  const pct =
    progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Pusat Ekspor Massal & Mastering Studio
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Render seluruh baris audio dengan profil akustik Anda ke format resolusi studio secara massal atau gabungkan menjadi satu track utuh.
        </p>

        <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500">Baris Siap Ekspor</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {completedLines.length.toLocaleString("id-ID")}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Total Durasi Ucapan</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {totalDurationSec.toFixed(1)} dtk
            </div>
          </div>
          <div>
            <div className="text-slate-500">Jeda Antar Baris</div>
            <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
              {project.acoustics.pauseBetweenLinesMs} ms
            </div>
          </div>
          <div>
            <div className="text-slate-500">Profil Mastering</div>
            <div className="mt-1 text-sm font-semibold text-slate-900 truncate">
              {applyDsp ? "DSP Aktif (EQ + Limiter)" : "Raw Lossless Asli"}
            </div>
          </div>
        </div>
      </div>

      {/* Format & Mastering Options */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="font-display text-sm font-semibold text-slate-900">
          1. Pilih Format Audio Berkualitas Tinggi
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(FORMAT_META) as AudioExportFormat[]).map((key) => {
            const meta = FORMAT_META[key];
            const selected = format === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFormat(key)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/40"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="text-xs font-mono font-semibold text-indigo-700">
                  {meta.badge}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {meta.label.split("(")[0].trim()}
                </div>
                <div className="mt-1 text-xs text-slate-500 leading-relaxed">
                  {meta.detail}
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Opsi Penamaan & Pemrosesan
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Pola Nama File
              </label>
              <select
                value={namingStyle}
                onChange={(e) =>
                  setNamingStyle(
                    e.target.value as "numbered_slug" | "line_num"
                  )
                }
                className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="numbered_slug">
                  0001_potongan_teks.wav (Terurut + Slug)
                </option>
                <option value="line_num">line_0001.wav (Nomor Baris)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-600">
                  Jeda Antar Kalimat (Untuk Audio Gabungan)
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {project.acoustics.pauseBetweenLinesMs} ms
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1500}
                step={40}
                value={project.acoustics.pauseBetweenLinesMs}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    acoustics: {
                      ...prev.acoustics,
                      pauseBetweenLinesMs: Number(e.target.value),
                    },
                  }))
                }
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Paket Tambahan & Akustik
            </div>
            <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-medium text-slate-700">
                Terapkan Pitch, Tempo, EQ & Normalisasi DSP
              </span>
              <input
                type="checkbox"
                checked={applyDsp}
                onChange={(e) => setApplyDsp(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Subtitles className="h-3.5 w-3.5 text-slate-500" />
                Sertakan Subtitle Otomatis (.SRT & .VTT)
              </span>
              <input
                type="checkbox"
                checked={includeSrt}
                onChange={(e) => setIncludeSrt(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-medium text-slate-700">
                Sertakan File Indeks JSON (manifest.json)
              </span>
              <input
                type="checkbox"
                checked={includeManifest}
                onChange={(e) => setIncludeManifest(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Export Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Archive className="h-4 w-4 text-indigo-600" />
              <span>Ekspor Massal Arsip ZIP</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Unduh seluruh file audio per baris dalam satu paket ZIP rapi lengkap dengan subtitle .SRT/.VTT dan manifest.json.
            </p>
          </div>

          <button
            type="button"
            onClick={handleBulkZipExport}
            disabled={completedLines.length === 0 || exporting !== null}
            className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-40"
          >
            {exporting === "zip" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            <span>
              {exporting === "zip"
                ? `Mengemas (${progress.current}/${progress.total})...`
                : `Unduh Paket ZIP (${completedLines.length} File)`}
            </span>
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileAudio className="h-4 w-4 text-slate-800" />
              <span>Gabungkan Jadi 1 Track Master</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Sambungkan seluruh baris selesai menjadi satu file audio panjang yang mulus dengan jeda antar kalimat yang presisi.
            </p>
          </div>

          <button
            type="button"
            onClick={handleMergedMasterExport}
            disabled={completedLines.length === 0 || exporting !== null}
            className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-40"
          >
            {exporting === "merge" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileAudio className="h-4 w-4" />
            )}
            <span>
              {exporting === "merge"
                ? `Menggabungkan (${progress.current}/${progress.total})...`
                : "Unduh Master Audio Gabungan"}
            </span>
          </button>
        </div>
      </div>

      {exporting && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex justify-between text-xs text-slate-600 tabular-nums">
            <span>Merender track studio...</span>
            <span className="font-mono font-semibold">{pct}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      {doneNotice && (
        <div className="flex items-center gap-2 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{doneNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {errorMsg}
        </div>
      )}
    </div>
  );
};
