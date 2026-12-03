import {
  AcousticSettings,
  BaseVoiceName,
  SpeakerPairConfig,
  VoiceConfigState,
  VoicePersona,
} from "../types/studio";

export const DEFAULT_ACOUSTICS: AcousticSettings = {
  pitchSemitones: 0,
  speed: 1.0,
  warmthDb: 1.0,
  clarityDb: 1.5,
  airDb: 1.0,
  compressor: true,
  normalize: true,
  roomMix: 0,
  pauseBetweenLinesMs: 320,
};

export const BASE_VOICES: Array<{
  id: BaseVoiceName;
  label: string;
  timbre: string;
}> = [
  { id: "Kore", label: "Kore", timbre: "Jernih, artikulasi studio seimbang" },
  { id: "Puck", label: "Puck", timbre: "Energik, kasual, modern" },
  { id: "Charon", label: "Charon", timbre: "Bariton hangat, otoritatif" },
  { id: "Fenrir", label: "Fenrir", timbre: "Dalam, berwibawa, resonansi rendah" },
  { id: "Zephyr", label: "Zephyr", timbre: "Lembut, ekspresif, naratif" },
];

export const ACCENT_OPTIONS = [
  "General American (Standard)",
  "British RP (London)",
  "British English (Oxford)",
  "American East Coast (New York)",
  "American West Coast (California)",
  "Australian English (Sydney)",
  "Scottish Inflected (Edinburgh)",
  "Transatlantic Cinema Classic",
];

export const TONE_OPTIONS = [
  "Warm DIY & Craft Instructor",
  "Playful Toy Maker Tutorial",
  "Warm & Documentary",
  "Crisp Broadcast Anchor",
  "Friendly & Conversational",
  "Authoritative Executive",
  "Intimate Audiobook",
  "High-Energy Promo",
  "Calm Educational Explainer",
];

export const EMOTION_OPTIONS = [
  "Natural Balanced",
  "Subtle Expressive",
  "Dynamic Storytelling",
  "Measured & Deliberate",
  "Upbeat & Enthusiastic",
];

export const VOICE_PERSONAS: VoicePersona[] = [
  {
    id: "uk-rp-oxford",
    name: "Arthur — British RP Documentary",
    baseVoice: "Charon",
    accent: "British RP (London)",
    gender: "Male",
    tone: "Warm & Documentary",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native British Received Pronunciation speaker from London, warm authoritative baritone, crisp articulation, calm documentary pacing",
    sampleLine:
      "Across the misty northern hills, quiet stone pathways trace centuries of engineering history and coastal heritage.",
    defaultAcoustics: { pitchSemitones: -0.5, warmthDb: 2.0, clarityDb: 1.5, airDb: 0.5 },
  },
  {
    id: "us-ny-anchor",
    name: "Claire — American Broadcast Anchor",
    baseVoice: "Kore",
    accent: "American East Coast (New York)",
    gender: "Female",
    tone: "Crisp Broadcast Anchor",
    recommendedModel: "gemini-3.8-flash-lite-tts",
    stylePrompt:
      "Native American English broadcast journalist from New York, clear poised diction, confident studio cadence, zero hesitation",
    sampleLine:
      "Good evening. Tonight we examine how modern speech synthesis is helping independent creators produce studio audio at scale.",
    defaultAcoustics: { pitchSemitones: 0, warmthDb: 0.5, clarityDb: 2.5, airDb: 1.5 },
  },
  {
    id: "us-ca-conversational",
    name: "Leo — California Warm Narrator",
    baseVoice: "Puck",
    accent: "American West Coast (California)",
    gender: "Male",
    tone: "Friendly & Conversational",
    recommendedModel: "gemini-3.8-flash-lite-tts",
    stylePrompt:
      "Native American English speaker from California, natural conversational warmth, upbeat modern podcast energy, effortless phrasing",
    sampleLine:
      "Hey everyone, welcome back to the studio! Today we are exploring a faster workflow for producing clean English voiceovers.",
    defaultAcoustics: { pitchSemitones: 0, warmthDb: 1.0, clarityDb: 1.5, airDb: 1.5 },
  },
  {
    id: "uk-london-literary",
    name: "Eleanor — Oxford Literary Storyteller",
    baseVoice: "Zephyr",
    accent: "British English (Oxford)",
    gender: "Female",
    tone: "Intimate Audiobook",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native British English audiobook narrator from Oxford, lyrical intonation, gentle emotional nuance, unhurried literary rhythm",
    sampleLine:
      "She paused near the quiet harbor, watching morning light ripple across the water before opening her travel journal.",
    defaultAcoustics: { pitchSemitones: 0, warmthDb: 1.5, clarityDb: 1.0, airDb: 2.0 },
  },
  {
    id: "us-executive-bass",
    name: "Marcus — Boston Executive Keynote",
    baseVoice: "Fenrir",
    accent: "General American (Standard)",
    gender: "Male",
    tone: "Authoritative Executive",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native American English executive speaker, rich resonant timbre, deliberate pauses, persuasive keynote delivery",
    sampleLine:
      "Consistency builds trust. Every enduring product begins with careful design and respect for the people who use it daily.",
    defaultAcoustics: { pitchSemitones: -1.0, warmthDb: 3.0, clarityDb: 2.0, airDb: 0 },
  },
  {
    id: "au-sydney-modern",
    name: "Chloe — Australian Lifestyle Host",
    baseVoice: "Kore",
    accent: "Australian English (Sydney)",
    gender: "Female",
    tone: "High-Energy Promo",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native Australian English speaker from Sydney, bright authentic vowel inflection, approachable and energetic lifestyle narrator",
    sampleLine:
      "Right along the sunlit coast, small creative teams are discovering how easy it is to publish global English lessons.",
    defaultAcoustics: { pitchSemitones: 0.5, warmthDb: 0, clarityDb: 2.0, airDb: 2.5 },
  },
  {
    id: "diy-craft-male",
    name: "Oliver — DIY Woodcraft & Toy Maker (Laki-laki)",
    baseVoice: "Puck",
    accent: "General American (Standard)",
    gender: "Male",
    tone: "Warm DIY & Craft Instructor",
    recommendedModel: "gemini-3.8-flash-lite-tts",
    stylePrompt:
      "Friendly native American English woodworker and DIY toy maker, warm hands-on workshop energy, patient step-by-step instructional pacing, clear tool and measurement pronunciation, upbeat creative satisfaction",
    sampleLine:
      "First, take a scrap piece of pine wood and sand the edges smooth. Now watch how two recycled bottle caps become sturdy wheels for this wooden toy car.",
    defaultAcoustics: {
      pitchSemitones: -0.5,
      speed: 1.0,
      warmthDb: 2.0,
      clarityDb: 2.5,
      airDb: 1.0,
      compressor: true,
      normalize: true,
    },
  },
  {
    id: "diy-craft-female",
    name: "Hannah — Upcycle & Craft Studio (Perempuan)",
    baseVoice: "Zephyr",
    accent: "General American (Standard)",
    gender: "Female",
    tone: "Warm DIY & Craft Instructor",
    recommendedModel: "gemini-3.8-flash-lite-tts",
    stylePrompt:
      "Warm encouraging native English craft creator, clear gentle step-by-step tutorial delivery, joyful curiosity for turning scrap wood and everyday recycled items into handmade toys and practical home decor",
    sampleLine:
      "Don't throw away those leftover cardboard tubes and wooden dowels. With a bit of wood glue and patience, we can turn them into a charming desk organizer in minutes.",
    defaultAcoustics: {
      pitchSemitones: 0,
      speed: 1.0,
      warmthDb: 1.5,
      clarityDb: 2.5,
      airDb: 1.5,
      compressor: true,
      normalize: true,
    },
  },
];

export const DEFAULT_VOICE_CONFIG: VoiceConfigState = {
  personaId: "uk-rp-oxford",
  baseVoice: "Charon",
  model: "gemini-3.8-flash-tts",
  accent: "British RP (London)",
  tone: "Warm & Documentary",
  emotionIntensity: "Natural Balanced",
  customStyle:
    "Native British Received Pronunciation speaker from London, warm authoritative baritone, crisp articulation, calm documentary pacing",
  useVoiceDesign: true,
};

export const DEFAULT_SPEAKER_PAIR: SpeakerPairConfig = {
  speaker1Name: "Alex",
  speaker1Voice: "Puck",
  speaker1Style: "Enthusiastic native American tech podcast host, bright clear delivery",
  speaker2Name: "Sam",
  speaker2Voice: "Kore",
  speaker2Style: "Thoughtful native British co-host, articulate and warm conversational style",
};

export const FORMAT_META: Record<
  string,
  { label: string; ext: string; mime: string; badge: string; detail: string }
> = {
  "wav-48k-24bit": {
    label: "Studio Master WAV (48 kHz / 24-bit)",
    ext: "wav",
    mime: "audio/wav",
    badge: "48kHz · 24-bit",
    detail: "Lossless resolusi tinggi untuk editing video, film, & mastering.",
  },
  "wav-24k-16bit": {
    label: "Broadcast Standard WAV (24 kHz / 16-bit)",
    ext: "wav",
    mime: "audio/wav",
    badge: "24kHz · 16-bit",
    detail: "Format native optimal dengan ukuran file seimbang & jernih.",
  },
  "wav-48k-32f": {
    label: "DAW Float WAV (48 kHz / 32-bit Float)",
    ext: "wav",
    mime: "audio/wav",
    badge: "48kHz · 32f",
    detail: "Rentang dinamis penuh untuk Adobe Audition, Logic, & Pro Tools.",
  },
  "pcm-24k-16bit": {
    label: "Raw L16 PCM (24 kHz / Headerless)",
    ext: "pcm",
    mime: "audio/L16",
    badge: "Raw PCM",
    detail: "Stream byte murni tanpa header RIFF untuk sistem telephony & pipeline.",
  },
  "webm-opus": {
    label: "WebM Opus (High-Bitrate Compressed)",
    ext: "webm",
    mime: "audio/webm",
    badge: "Opus",
    detail: "Ukuran ultra-ringkas untuk distribusi web dan aplikasi mobile.",
  },
};

export const SAMPLE_BATCH_LINES = [
  "Welcome to module one of our global business communication series.",
  "Today, we will focus on clear pronunciation and confident pacing in everyday meetings.",
  "Notice how lowering your pitch slightly at the end of a statement conveys certainty.",
  "Let us practice a short transition phrase: Before we move forward, let us review the metrics.",
  "Great work. Take a brief breath and repeat that sentence at a comfortable, steady rhythm.",
];
