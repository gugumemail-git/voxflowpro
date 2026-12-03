import React, { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw } from "lucide-react";
import { FORMAT_META } from "../data/voices";
import { AcousticSettings, AudioExportFormat } from "../types/studio";
import {
  exportFormattedAudio,
  extractWaveformPeaks,
  getSharedAudioContext,
  processAudioWithAcoustics,
  triggerBlobDownload,
} from "../utils/audioEngine";

interface WaveformPlayerProps {
  rawBuffer: ArrayBuffer | null;
  acoustics: AcousticSettings;
  title: string;
  filenameBase?: string;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00.0";
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  rawBuffer,
  acoustics,
  title,
  filenameBase = "voxforge-master",
}) => {
  const [peaks, setPeaks] = useState<number[]>(() => new Array(88).fill(0.12));
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportFormat, setExportFormat] =
    useState<AudioExportFormat>("wav-48k-24bit");
  const [downloading, setDownloading] = useState(false);

  const processedSamplesRef = useRef<{
    samples: Float32Array;
    sampleRate: number;
  } | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtRef = useRef<number>(0);
  const offsetSecRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  const stopPlayback = (resetOffset = false) => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
      } catch {
        // ignore if already stopped
      }
      sourceNodeRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
    if (resetOffset) {
      offsetSecRef.current = 0;
      setCurrentTime(0);
    }
  };

  useEffect(() => {
    stopPlayback(true);
    if (!rawBuffer) {
      processedSamplesRef.current = null;
      setPeaks(new Array(88).fill(0.1));
      setDuration(0);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await processAudioWithAcoustics(rawBuffer, acoustics, 24000);
        if (cancelled) return;
        processedSamplesRef.current = {
          samples: res.samples,
          sampleRate: res.sampleRate,
        };
        setPeaks(extractWaveformPeaks(res.samples, 88));
        setDuration(res.durationSec);
      } catch (err) {
        console.error("Failed to process waveform:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawBuffer, acoustics]);

  useEffect(() => {
    return () => {
      stopPlayback(false);
    };
  }, []);

  const startFromOffset = async (offset: number) => {
    const processed = processedSamplesRef.current;
    if (!processed) return;

    stopPlayback(false);

    const ctx = getSharedAudioContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    const audioBuffer = ctx.createBuffer(
      1,
      processed.samples.length,
      processed.sampleRate
    );
    audioBuffer.getChannelData(0).set(processed.samples);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const safeOffset = Math.max(0, Math.min(offset, audioBuffer.duration - 0.02));
    offsetSecRef.current = safeOffset;
    startedAtRef.current = ctx.currentTime - safeOffset;

    source.onended = () => {
      if (sourceNodeRef.current === source) {
        stopPlayback(true);
      }
    };

    source.start(0, safeOffset);
    sourceNodeRef.current = source;
    setIsPlaying(true);

    const tick = () => {
      if (!sourceNodeRef.current) return;
      const elapsed = ctx.currentTime - startedAtRef.current;
      if (elapsed >= audioBuffer.duration) {
        stopPlayback(true);
        return;
      }
      offsetSecRef.current = elapsed;
      setCurrentTime(elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const togglePlay = () => {
    if (!rawBuffer || !processedSamplesRef.current) return;
    if (isPlaying) {
      stopPlayback(false);
    } else {
      startFromOffset(offsetSecRef.current);
    }
  };

  const handleBarSeek = (ratio: number) => {
    if (!duration) return;
    const target = Math.max(0, Math.min(duration, ratio * duration));
    offsetSecRef.current = target;
    setCurrentTime(target);
    if (isPlaying) {
      startFromOffset(target);
    }
  };

  const handleDownload = async () => {
    if (!rawBuffer) return;
    setDownloading(true);
    try {
      const { blob, ext } = await exportFormattedAudio(
        rawBuffer,
        acoustics,
        exportFormat
      );
      triggerBlobDownload(blob, `${filenameBase}.${ext}`);
    } finally {
      setDownloading(false);
    }
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 truncate">
            {title}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {rawBuffer
              ? `${FORMAT_META[exportFormat].badge} · DSP Aktif · Durasi ${duration.toFixed(2)} dtk`
              : "Belum ada audio yang dihasilkan"}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as AudioExportFormat)}
            disabled={!rawBuffer}
            className="h-9 px-3 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
          >
            <option value="wav-48k-24bit">WAV 48kHz · 24-bit Studio</option>
            <option value="wav-24k-16bit">WAV 24kHz · 16-bit Standard</option>
            <option value="wav-48k-32f">WAV 48kHz · 32-bit Float</option>
            <option value="pcm-24k-16bit">Raw PCM 24kHz · 16-bit</option>
            <option value="webm-opus">WebM Opus (Compressed)</option>
          </select>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!rawBuffer || downloading}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloading ? "Memproses..." : "Unduh Audio"}</span>
          </button>
        </div>
      </div>

      {/* Waveform Visualizer */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!rawBuffer}
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors disabled:opacity-40"
            aria-label={isPlaying ? "Jeda audio" : "Putar audio"}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => stopPlayback(true)}
            disabled={!rawBuffer}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-40"
            aria-label="Ulang dari awal"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        <div
          className="flex-1 h-14 flex items-center gap-[2px] cursor-pointer select-none px-1"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            handleBarSeek(ratio);
          }}
          role="slider"
          aria-label="Posisi pemutaran audio"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
        >
          {peaks.map((amp, i) => {
            const barRatio = i / peaks.length;
            const passed = barRatio <= progressRatio;
            return (
              <div
                key={i}
                style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                className={`flex-1 rounded-sm transition-colors ${
                  !rawBuffer
                    ? "bg-slate-200"
                    : passed
                    ? "bg-indigo-600"
                    : "bg-slate-300 hover:bg-slate-400"
                }`}
              />
            );
          })}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-600 shrink-0 w-[108px] text-right">
          {formatTime(currentTime)} / {formatTime(duration)}
        </div>
      </div>
    </div>
  );
};
