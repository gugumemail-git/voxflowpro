import React, { useRef, useState } from "react";
import {
  ArrowRight,
  Loader2,
  Mic,
  Radio,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import { BASE_VOICES } from "../data/voices";
import {
  AcousticSettings,
  BaseVoiceName,
  SpeakerPairConfig,
  StudioProject,
  VoiceConfigState,
} from "../types/studio";
import {
  base64ToArrayBuffer,
  concatSamplesWithPause,
  decodeAudioDataSafe,
  encodeWav16Bit,
  getSharedAudioContext,
} from "../utils/audioEngine";
import { safeParseJsonResponse } from "../utils/apiClient";
import { VoiceInspector } from "./VoiceInspector";
import { WaveformPlayer } from "./WaveformPlayer";

interface SingleStudioViewProps {
  project: StudioProject;
  rawAudioBuffer: ArrayBuffer | null;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onSaveSingleAudio: (buffer: ArrayBuffer, durationSec: number) => Promise<void>;
  onSendLinesToBatch: (lines: string[]) => void;
}

const VOCAL_CUES = [
  { token: "<breath>", label: "Napas (<breath>)" },
  { token: "<laugh>", label: "Tawa (<laugh>)" },
  { token: "<gasp>", label: "Kaget (<gasp>)" },
  { token: "|yeah|", label: "Respon |yeah|" },
  { token: "|mhm|", label: "Respon |mhm|" },
];

export const SingleStudioView: React.FC<SingleStudioViewProps> = ({
  project,
  rawAudioBuffer,
  onUpdateProject,
  onSaveSingleAudio,
  onSendLinesToBatch,
}) => {
  const [generating, setGenerating] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeText = project.isDialogueMode
    ? project.dialogueText
    : project.singleText;

  const setActiveText = (val: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      ...(prev.isDialogueMode ? { dialogueText: val } : { singleText: val }),
    }));
  };

  const insertCueAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setActiveText(`${activeText} ${token}`);
      return;
    }
    const start = el.selectionStart ?? activeText.length;
    const end = el.selectionEnd ?? activeText.length;
    const prefix = activeText.slice(0, start);
    const suffix = activeText.slice(end);
    const padLeft = prefix.length > 0 && !prefix.endsWith(" ") && !prefix.endsWith("\n") ? " " : "";
    const padRight = suffix.length > 0 && !suffix.startsWith(" ") && !suffix.startsWith("\n") ? " " : "";
    const next = `${prefix}${padLeft}${token}${padRight}${suffix}`;
    setActiveText(next);
    setTimeout(() => {
      el.focus();
      const pos = start + padLeft.length + token.length + padRight.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const splitIntoNaturalChunks = (raw: string, maxChars = 680): string[] => {
    const clean = raw.trim();
    if (clean.length <= maxChars) return [clean];
    const sentences = clean
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const chunks: string[] = [];
    let current = "";
    for (const sentence of sentences) {
      if (sentence.length > maxChars) {
        if (current) {
          chunks.push(current);
          current = "";
        }
        // Fallback split on commas/spaces for unusually long run-on sentences
        let rest = sentence;
        while (rest.length > maxChars) {
          let cut = rest.lastIndexOf(" ", maxChars);
          if (cut < 100) cut = maxChars;
          chunks.push(rest.slice(0, cut).trim());
          rest = rest.slice(cut).trim();
        }
        if (rest) current = rest;
      } else if ((current ? current.length + 1 : 0) + sentence.length <= maxChars) {
        current = current ? `${current} ${sentence}` : sentence;
      } else {
        if (current) chunks.push(current);
        current = sentence;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  };

  const handleSynthesize = async () => {
    if (!activeText.trim()) {
      setErrorMsg("Masukkan naskah bahasa Inggris terlebih dahulu.");
      return;
    }
    setErrorMsg(null);
    setStatusNote(null);
    setGenerating(true);

    try {
      if (project.isDialogueMode || activeText.trim().length <= 850) {
        const payload = project.isDialogueMode
          ? {
              text: activeText,
              multiSpeaker: true,
              speakers: [
                {
                  speaker: project.speakerPair.speaker1Name || "Alex",
                  voiceName: project.speakerPair.speaker1Voice,
                  style: project.speakerPair.speaker1Style,
                },
                {
                  speaker: project.speakerPair.speaker2Name || "Sam",
                  voiceName: project.speakerPair.speaker2Voice,
                  style: project.speakerPair.speaker2Style,
                },
              ],
            }
          : {
              text: activeText,
              voiceName: project.voiceConfig.baseVoice,
              model: project.voiceConfig.model,
              accent: project.voiceConfig.accent,
              tone: project.voiceConfig.tone,
              emotionIntensity: project.voiceConfig.emotionIntensity,
              style: project.voiceConfig.customStyle,
              useVoiceDesign: project.voiceConfig.useVoiceDesign,
            };

        const res = await fetch("/api/v1/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await safeParseJsonResponse<{
          audioBase64: string;
          model: string;
        }>(res);

        const wavBuf = base64ToArrayBuffer(data.audioBase64);
        const decoded = await decodeAudioDataSafe(wavBuf);
        await onSaveSingleAudio(wavBuf, decoded.duration);
        setStatusNote(
          `Audio selesai dibuat (${decoded.duration.toFixed(2)} dtk · ${data.model})`
        );
      } else {
        // Smart parallel chunking for long scripts (fast & Vercel timeout-safe)
        const chunks = splitIntoNaturalChunks(activeText, 680);
        const buffers: Array<ArrayBuffer | null> = new Array(chunks.length).fill(null);
        let doneCount = 0;
        let cursor = 0;
        let usedModel: string = project.voiceConfig.model;

        setStatusNote(`Memproses naskah panjang (${chunks.length} segmen paralel)...`);

        const worker = async () => {
          while (cursor < chunks.length) {
            const idx = cursor++;
            const res = await fetch("/api/v1/tts", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: chunks[idx],
                voiceName: project.voiceConfig.baseVoice,
                model: project.voiceConfig.model,
                accent: project.voiceConfig.accent,
                tone: project.voiceConfig.tone,
                emotionIntensity: project.voiceConfig.emotionIntensity,
                style: project.voiceConfig.customStyle,
                useVoiceDesign: project.voiceConfig.useVoiceDesign,
              }),
            });
            const data = await safeParseJsonResponse<{
              audioBase64: string;
              model: string;
            }>(res);
            usedModel = data.model || usedModel;
            buffers[idx] = base64ToArrayBuffer(data.audioBase64);
            doneCount++;
            setStatusNote(
              `Memproses segmen ${doneCount}/${chunks.length}...`
            );
          }
        };

        await Promise.all(
          Array.from({ length: Math.min(3, chunks.length) }, () => worker())
        );

        const decodedTracks: Array<{ samples: Float32Array; text: string }> = [];
        let sampleRate = 24000;
        for (let i = 0; i < buffers.length; i++) {
          const buf = buffers[i];
          if (!buf) continue;
          const decoded = await decodeAudioDataSafe(buf);
          sampleRate = decoded.sampleRate;
          decodedTracks.push({
            samples: new Float32Array(decoded.getChannelData(0)),
            text: chunks[i],
          });
        }

        const { merged } = concatSamplesWithPause(decodedTracks, sampleRate, 220);
        const finalWav = encodeWav16Bit(merged, sampleRate);
        const totalDuration = merged.length / sampleRate;
        await onSaveSingleAudio(finalWav, totalDuration);
        setStatusNote(
          `Audio selesai digabungkan dari ${chunks.length} segmen (${totalDuration.toFixed(
            2
          )} dtk · ${usedModel})`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setGenerating(false);
    }
  };

  const handleStreamSynthesize = async () => {
    if (project.isDialogueMode) {
      await handleSynthesize();
      return;
    }
    if (!activeText.trim()) {
      setErrorMsg("Masukkan naskah bahasa Inggris terlebih dahulu.");
      return;
    }

    setErrorMsg(null);
    setStatusNote("Menghubungkan stream PCM 24kHz...");
    setStreaming(true);

    try {
      const res = await fetch("/api/v1/tts/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: activeText,
          voiceName: project.voiceConfig.baseVoice,
          model: project.voiceConfig.model,
          accent: project.voiceConfig.accent,
          tone: project.voiceConfig.tone,
          emotionIntensity: project.voiceConfig.emotionIntensity,
          style: project.voiceConfig.customStyle,
        }),
      });

      if (!res.ok || !res.body) {
        await safeParseJsonResponse(res);
        throw new Error("Gagal memulai streaming audio.");
      }

      const ctx = getSharedAudioContext();
      if (ctx.state === "suspended") await ctx.resume();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let nextPlayTime = ctx.currentTime + 0.05;
      const pcmFloatChunks: Float32Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        const events = sseBuffer.split("\n\n");
        sseBuffer = events.pop() || "";

        for (const event of events) {
          const line = event
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          if (payload.error) {
            throw new Error(payload.error);
          }
          if (payload.chunk) {
            const rawBuf = base64ToArrayBuffer(payload.chunk);
            const int16 = new Int16Array(rawBuf);
            const floats = new Float32Array(int16.length);
            for (let i = 0; i < int16.length; i++) {
              floats[i] = int16[i] / 32768;
            }
            pcmFloatChunks.push(floats);

            const audioBuf = ctx.createBuffer(1, floats.length, 24000);
            audioBuf.getChannelData(0).set(floats);
            const src = ctx.createBufferSource();
            src.buffer = audioBuf;
            src.connect(ctx.destination);
            const startAt = Math.max(ctx.currentTime, nextPlayTime);
            src.start(startAt);
            nextPlayTime = startAt + audioBuf.duration;
            setStatusNote("Memutar audio stream real-time...");
          }
        }
      }

      const totalLen = pcmFloatChunks.reduce((acc, c) => acc + c.length, 0);
      if (totalLen > 0) {
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of pcmFloatChunks) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        const wavBuf = encodeWav16Bit(merged, 24000);
        const durationSec = merged.length / 24000;
        await onSaveSingleAudio(wavBuf, durationSec);
        setStatusNote(`Streaming selesai (${durationSec.toFixed(2)} dtk tersimpan)`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Streaming gagal.");
    } finally {
      setStreaming(false);
    }
  };

  const handleEnhanceScript = async () => {
    if (!activeText.trim()) return;
    setEnhancing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/script/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: activeText,
          mode: project.isDialogueMode ? "dialogue" : "narration",
        }),
      });
      const data = await safeParseJsonResponse<{ lines?: string[] }>(res);
      if (Array.isArray(data.lines) && data.lines.length > 0) {
        setActiveText(data.lines.join("\n"));
        setStatusNote("Naskah dioptimalkan untuk ritme pengucapan native Inggris.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memproses naskah.");
    } finally {
      setEnhancing(false);
    }
  };

  const handlePushToBatch = () => {
    const splitLines = activeText
      .split(/\r?\n|(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (splitLines.length === 0) return;
    onSendLinesToBatch(splitLines);
  };

  const wordCount = activeText.trim()
    ? activeText.trim().split(/\s+/).length
    : 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left / Primary Studio Workbench */}
      <div className="xl:col-span-8 space-y-5">
        {/* Mode & Cue Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((p) => ({
                    ...p,
                    isDialogueMode: false,
                    updatedAt: Date.now(),
                  }))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !project.isDialogueMode
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Narasi Tunggal</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((p) => ({
                    ...p,
                    isDialogueMode: true,
                    updatedAt: Date.now(),
                  }))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  project.isDialogueMode
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Dialog Dua Pembicara</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleEnhanceScript}
                disabled={enhancing || !activeText.trim()}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {enhancing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
                )}
                <span>Rapikan Naskah</span>
              </button>

              <button
                type="button"
                onClick={handlePushToBatch}
                disabled={!activeText.trim()}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-indigo-700 bg-indigo-50 rounded-lg hover:bg-indigo-100 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <span>Kirim ke Antrean Massal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Dual Speaker Configuration if Dialogue Mode */}
          {project.isDialogueMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <SpeakerBox
                label="Pembicara 1"
                name={project.speakerPair.speaker1Name}
                voice={project.speakerPair.speaker1Voice}
                style={project.speakerPair.speaker1Style}
                onChange={(name, voice, style) =>
                  onUpdateProject((p) => ({
                    ...p,
                    speakerPair: {
                      ...p.speakerPair,
                      speaker1Name: name,
                      speaker1Voice: voice,
                      speaker1Style: style,
                    },
                  }))
                }
              />
              <SpeakerBox
                label="Pembicara 2"
                name={project.speakerPair.speaker2Name}
                voice={project.speakerPair.speaker2Voice}
                style={project.speakerPair.speaker2Style}
                onChange={(name, voice, style) =>
                  onUpdateProject((p) => ({
                    ...p,
                    speakerPair: {
                      ...p.speakerPair,
                      speaker2Name: name,
                      speaker2Voice: voice,
                      speaker2Style: style,
                    },
                  }))
                }
              />
            </div>
          )}

          {/* Script Textarea */}
          <div>
            <textarea
              ref={textareaRef}
              rows={8}
              value={activeText}
              onChange={(e) => setActiveText(e.target.value)}
              placeholder={
                project.isDialogueMode
                  ? "Alex: Welcome back to the podcast!\nSam: |yeah| Thanks for having me today."
                  : "Tulis atau tempel naskah bahasa Inggris native di sini..."
              }
              className="w-full p-4 text-[15px] leading-relaxed text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-colors"
            />
          </div>

          {/* Expressive Vocal Cues + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">Sisipkan ekspresi:</span>
              {VOCAL_CUES.map((cue) => (
                <button
                  key={cue.token}
                  type="button"
                  onClick={() => insertCueAtCursor(cue.token)}
                  className="px-2 py-1 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                >
                  {cue.token}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-500 tabular-nums">
              {wordCount} kata · {activeText.length.toLocaleString("id-ID")} karakter
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}
          {statusNote && !errorMsg && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              {statusNote}
            </div>
          )}

          {/* Primary Synthesize Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <div className="text-xs text-slate-500">
              {project.isDialogueMode
                ? "Menggunakan Gemini 3.8 Flash TTS untuk dialog dua pembicara."
                : `Model aktif: ${project.voiceConfig.model} · Suara: ${project.voiceConfig.baseVoice}`}
            </div>

            <div className="flex items-center gap-2.5">
              {!project.isDialogueMode && (
                <button
                  type="button"
                  onClick={handleStreamSynthesize}
                  disabled={generating || streaming || !activeText.trim()}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  {streaming ? (
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  ) : (
                    <Radio className="h-4 w-4 text-indigo-600" />
                  )}
                  <span>{streaming ? "Streaming..." : "Putar Live Stream"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSynthesize}
                disabled={generating || streaming || !activeText.trim()}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {generating ? "Mensintesis Suara..." : "Hasilkan Suara Native"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Waveform & Master Output Player */}
        <WaveformPlayer
          rawBuffer={rawAudioBuffer}
          acoustics={project.acoustics}
          title={`Master Output — ${project.name}`}
          filenameBase={project.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "")}
        />
      </div>

      {/* Right Column: Deep Voice & Acoustic Inspector */}
      <div className="xl:col-span-4">
        <VoiceInspector
          voiceConfig={project.voiceConfig}
          acoustics={project.acoustics}
          onChangeVoice={(next: VoiceConfigState) =>
            onUpdateProject((p) => ({
              ...p,
              voiceConfig: next,
              updatedAt: Date.now(),
            }))
          }
          onChangeAcoustics={(next: AcousticSettings) =>
            onUpdateProject((p) => ({
              ...p,
              acoustics: next,
              updatedAt: Date.now(),
            }))
          }
          onApplyPersonaSample={(sample) => {
            onUpdateProject((p) => ({
              ...p,
              isDialogueMode: false,
              singleText: sample,
              updatedAt: Date.now(),
            }));
          }}
        />
      </div>
    </div>
  );
};

interface SpeakerBoxProps {
  label: string;
  name: string;
  voice: BaseVoiceName;
  style: string;
  onChange: (name: string, voice: BaseVoiceName, style: string) => void;
}

const SpeakerBox: React.FC<SpeakerBoxProps> = ({
  label,
  name,
  voice,
  style,
  onChange,
}) => (
  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
    <div className="text-xs font-semibold text-slate-700">{label}</div>
    <div className="grid grid-cols-2 gap-2">
      <input
        type="text"
        value={name}
        onChange={(e) => onChange(e.target.value, voice, style)}
        placeholder="Nama pembicara"
        className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
      <select
        value={voice}
        onChange={(e) =>
          onChange(name, e.target.value as BaseVoiceName, style)
        }
        className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
      >
        {BASE_VOICES.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
    </div>
    <input
      type="text"
      value={style}
      onChange={(e) => onChange(name, voice, e.target.value)}
      placeholder="Karakter gaya bicara..."
      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
    />
  </div>
);
