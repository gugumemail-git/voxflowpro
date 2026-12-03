import React from "react";
import { RotateCcw, Sliders } from "lucide-react";
import {
  ACCENT_OPTIONS,
  BASE_VOICES,
  DEFAULT_ACOUSTICS,
  EMOTION_OPTIONS,
  TONE_OPTIONS,
  VOICE_PERSONAS,
} from "../data/voices";
import {
  AcousticSettings,
  BaseVoiceName,
  TtsModelId,
  VoiceConfigState,
} from "../types/studio";

interface VoiceInspectorProps {
  voiceConfig: VoiceConfigState;
  acoustics: AcousticSettings;
  onChangeVoice: (next: VoiceConfigState) => void;
  onChangeAcoustics: (next: AcousticSettings) => void;
  onApplyPersonaSample?: (sampleText: string) => void;
}

export const VoiceInspector: React.FC<VoiceInspectorProps> = ({
  voiceConfig,
  acoustics,
  onChangeVoice,
  onChangeAcoustics,
  onApplyPersonaSample,
}) => {
  const handleSelectPersona = (personaId: string) => {
    const persona = VOICE_PERSONAS.find((p) => p.id === personaId);
    if (!persona) return;
    onChangeVoice({
      ...voiceConfig,
      personaId: persona.id,
      baseVoice: persona.baseVoice,
      accent: persona.accent,
      tone: persona.tone,
      model: persona.recommendedModel,
      customStyle: persona.stylePrompt,
      useVoiceDesign: persona.recommendedModel === "gemini-3.8-flash-tts",
    });
    if (persona.defaultAcoustics) {
      onChangeAcoustics({
        ...acoustics,
        ...persona.defaultAcoustics,
      });
    }
  };

  const resetAcoustics = () => {
    onChangeAcoustics({ ...DEFAULT_ACOUSTICS });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-indigo-600" />
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Kontrol Suara & Akustik Mendalam
          </h2>
        </div>
        <button
          type="button"
          onClick={resetAcoustics}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset DSP</span>
        </button>
      </div>

      {/* Persona Preset */}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Persona Native Inggris
          </label>
          <select
            value={voiceConfig.personaId}
            onChange={(e) => handleSelectPersona(e.target.value)}
            className="w-full h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {VOICE_PERSONAS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {onApplyPersonaSample && (
            <button
              type="button"
              onClick={() => {
                const p = VOICE_PERSONAS.find(
                  (item) => item.id === voiceConfig.personaId
                );
                if (p) onApplyPersonaSample(p.sampleLine);
              }}
              className="mt-1.5 text-xs text-indigo-600 hover:underline font-medium"
            >
              Muat contoh naskah untuk persona ini
            </button>
          )}

          <div className="mt-2.5 pt-2.5 border-t border-slate-100">
            <div className="text-[11px] font-medium text-slate-500 mb-1.5">
              Khusus Video Kerajinan Kayu & Barang Bekas:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectPersona("diy-craft-male")}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors truncate ${
                  voiceConfig.personaId === "diy-craft-male"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Oliver (Laki-laki)
              </button>
              <button
                type="button"
                onClick={() => handleSelectPersona("diy-craft-female")}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors truncate ${
                  voiceConfig.personaId === "diy-craft-female"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Hannah (Perempuan)
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Karakter Dasar
            </label>
            <select
              value={voiceConfig.baseVoice}
              onChange={(e) =>
                onChangeVoice({
                  ...voiceConfig,
                  baseVoice: e.target.value as BaseVoiceName,
                })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {BASE_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.timbre.split(",")[0]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Model Neural TTS
            </label>
            <select
              value={voiceConfig.model}
              onChange={(e) =>
                onChangeVoice({
                  ...voiceConfig,
                  model: e.target.value as TtsModelId,
                  useVoiceDesign: e.target.value === "gemini-3.8-flash-tts",
                })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="gemini-3.8-flash-tts">
                3.8 Flash TTS (Voice Design)
              </option>
              <option value="gemini-3.8-flash-lite-tts">
                3.8 Flash Lite (Batch Cepat)
              </option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Dialek & Aksen
            </label>
            <select
              value={voiceConfig.accent}
              onChange={(e) =>
                onChangeVoice({ ...voiceConfig, accent: e.target.value })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {ACCENT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Gaya Penyampaian
            </label>
            <select
              value={voiceConfig.tone}
              onChange={(e) =>
                onChangeVoice({ ...voiceConfig, tone: e.target.value })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {TONE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Intensitas Ekspresi
          </label>
          <select
            value={voiceConfig.emotionIntensity}
            onChange={(e) =>
              onChangeVoice({ ...voiceConfig, emotionIntensity: e.target.value })
            }
            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {EMOTION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Instruksi Voice Design Kustom
          </label>
          <textarea
            rows={2}
            value={voiceConfig.customStyle}
            onChange={(e) =>
              onChangeVoice({ ...voiceConfig, customStyle: e.target.value })
            }
            placeholder="Contoh: Soft British narrator, gentle micro-pauses, studio proximity warmth..."
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          />
        </div>
      </div>

      {/* Acoustic DSP Sliders */}
      <div className="pt-4 border-t border-slate-200 space-y-4">
        <div className="text-xs font-semibold text-slate-900">
          Penalaan Nada & EQ Studio (Real-Time + Ekspor)
        </div>

        <SliderRow
          label="Nada Suara (Pitch Trim)"
          valueText={`${acoustics.pitchSemitones >= 0 ? "+" : ""}${acoustics.pitchSemitones.toFixed(1)} st`}
          min={-6}
          max={6}
          step={0.5}
          value={acoustics.pitchSemitones}
          onChange={(v) =>
            onChangeAcoustics({ ...acoustics, pitchSemitones: v })
          }
        />

        <SliderRow
          label="Kecepatan Bicara (Tempo)"
          valueText={`${acoustics.speed.toFixed(2)}x`}
          min={0.65}
          max={1.65}
          step={0.05}
          value={acoustics.speed}
          onChange={(v) => onChangeAcoustics({ ...acoustics, speed: v })}
        />

        <SliderRow
          label="Kehangatan Vokal (Low 260Hz)"
          valueText={`${acoustics.warmthDb >= 0 ? "+" : ""}${acoustics.warmthDb.toFixed(1)} dB`}
          min={-8}
          max={8}
          step={0.5}
          value={acoustics.warmthDb}
          onChange={(v) => onChangeAcoustics({ ...acoustics, warmthDb: v })}
        />

        <SliderRow
          label="Kejelasan Artikulasi (2.8kHz)"
          valueText={`${acoustics.clarityDb >= 0 ? "+" : ""}${acoustics.clarityDb.toFixed(1)} dB`}
          min={-8}
          max={8}
          step={0.5}
          value={acoustics.clarityDb}
          onChange={(v) => onChangeAcoustics({ ...acoustics, clarityDb: v })}
        />

        <SliderRow
          label="Udara & Brilliance (6.5kHz)"
          valueText={`${acoustics.airDb >= 0 ? "+" : ""}${acoustics.airDb.toFixed(1)} dB`}
          min={-8}
          max={8}
          step={0.5}
          value={acoustics.airDb}
          onChange={(v) => onChangeAcoustics({ ...acoustics, airDb: v })}
        />

        <SliderRow
          label="Ambience Ruangan Studio"
          valueText={`${Math.round(acoustics.roomMix * 100)}%`}
          min={0}
          max={0.35}
          step={0.02}
          value={acoustics.roomMix}
          onChange={(v) => onChangeAcoustics({ ...acoustics, roomMix: v })}
        />

        <div className="pt-2 space-y-2.5">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-slate-700 font-medium">
              Kompresor Broadcast & Limiter
            </span>
            <input
              type="checkbox"
              checked={acoustics.compressor}
              onChange={(e) =>
                onChangeAcoustics({
                  ...acoustics,
                  compressor: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs text-slate-700 font-medium">
              Normalisasi Puncak (-0.8 dBFS)
            </span>
            <input
              type="checkbox"
              checked={acoustics.normalize}
              onChange={(e) =>
                onChangeAcoustics({
                  ...acoustics,
                  normalize: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>
        </div>
      </div>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1">
      <span className="text-slate-600">{label}</span>
      <span className="font-mono tabular-nums font-medium text-slate-900">
        {valueText}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer"
    />
  </div>
);
