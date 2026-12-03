export type BaseVoiceName = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";

export type TtsModelId = "gemini-3.8-flash-lite-tts" | "gemini-3.8-flash-tts";

export type AudioExportFormat =
  | "wav-48k-24bit"
  | "wav-24k-16bit"
  | "wav-48k-32f"
  | "pcm-24k-16bit"
  | "webm-opus";

export interface AcousticSettings {
  pitchSemitones: number; // -6 to +6
  speed: number; // 0.65 to 1.65
  warmthDb: number; // -8 to +8 (lowshelf 260Hz)
  clarityDb: number; // -8 to +8 (peaking 2.8kHz)
  airDb: number; // -8 to +8 (highshelf 6.5kHz)
  compressor: boolean;
  normalize: boolean;
  roomMix: number; // 0 to 0.35
  pauseBetweenLinesMs: number; // 0 to 1500
}

export interface VoiceConfigState {
  personaId: string;
  baseVoice: BaseVoiceName;
  model: TtsModelId;
  accent: string;
  tone: string;
  emotionIntensity: string;
  customStyle: string;
  useVoiceDesign: boolean;
}

export interface SpeakerPairConfig {
  speaker1Name: string;
  speaker1Voice: BaseVoiceName;
  speaker1Style: string;
  speaker2Name: string;
  speaker2Voice: BaseVoiceName;
  speaker2Style: string;
}

export interface VoicePersona {
  id: string;
  name: string;
  baseVoice: BaseVoiceName;
  accent: string;
  gender: "Male" | "Female";
  tone: string;
  recommendedModel: TtsModelId;
  stylePrompt: string;
  sampleLine: string;
  defaultAcoustics: Partial<AcousticSettings>;
}

export type BatchLineStatus = "pending" | "processing" | "done" | "error";

export interface BatchLineItem {
  id: string;
  index: number;
  text: string;
  speakerLabel?: string;
  voiceOverride?: BaseVoiceName;
  styleOverride?: string;
  status: BatchLineStatus;
  error?: string;
  durationSec?: number;
  audioKey?: string;
  updatedAt: number;
}

export interface StudioProject {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  singleText: string;
  dialogueText: string;
  isDialogueMode: boolean;
  singleAudioKey?: string;
  singleDurationSec?: number;
  voiceConfig: VoiceConfigState;
  speakerPair: SpeakerPairConfig;
  acoustics: AcousticSettings;
  lines: BatchLineItem[];
}

export type WorkspaceTab = "studio" | "batch" | "export" | "api";
