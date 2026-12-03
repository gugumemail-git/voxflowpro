import express from "express";
import type { Request, Response, Router } from "express";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim();
}

function getClients() {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        "GEMINI_API_KEY belum terbaca di server. Pastikan sudah disimpan di Vercel Environment Variables (Production & Preview) lalu Redeploy."
      ),
      { status: 500 }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  // speechMetadata and speechConfig require v1beta on SDK >= 3.0.0
  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  return { ai, ttsAi };
}

const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_MODELS = new Set([
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
]);

interface VoiceCatalogItem {
  id: string;
  name: string;
  baseVoice: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  accent: string;
  gender: string;
  tone: string;
  recommendedModel: "gemini-3.8-flash-lite-tts" | "gemini-3.8-flash-tts";
  stylePrompt: string;
  sampleLine: string;
}

const VOICE_CATALOG: VoiceCatalogItem[] = [
  {
    id: "uk-rp-oxford",
    name: "Arthur — British RP Documentary",
    baseVoice: "Charon",
    accent: "British RP (London)",
    gender: "Male",
    tone: "Authoritative & Cinematic",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native British Received Pronunciation speaker from London, warm authoritative baritone, crisp articulation, calm documentary pacing",
    sampleLine:
      "Across the misty valleys of the northern highlands, ancient stone monuments still whisper stories of a forgotten maritime empire.",
  },
  {
    id: "us-ny-anchor",
    name: "Claire — American Broadcast Anchor",
    baseVoice: "Kore",
    accent: "General American (New York)",
    gender: "Female",
    tone: "Crisp & Professional",
    recommendedModel: "gemini-3.8-flash-lite-tts",
    stylePrompt:
      "Native American English broadcast journalist from New York, clear poised diction, confident studio cadence, zero hesitation",
    sampleLine:
      "Good evening. Tonight we examine how next-generation acoustic synthesis is transforming global storytelling and independent media production.",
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
      "Hey everyone, welcome back! Today we are breaking down three practical workflows that will cut your audio production time in half.",
  },
  {
    id: "uk-london-literary",
    name: "Eleanor — Oxford Literary Storyteller",
    baseVoice: "Zephyr",
    accent: "British English (Oxford)",
    gender: "Female",
    tone: "Intimate & Expressive",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native British English audiobook narrator from Oxford, lyrical intonation, gentle emotional nuance, unhurried literary rhythm",
    sampleLine:
      "She paused by the rain-streaked window, listening to the distant chime of midnight echoing across the quiet cobblestone square.",
  },
  {
    id: "us-executive-bass",
    name: "Marcus — Boston Executive Keynote",
    baseVoice: "Fenrir",
    accent: "General American (East Coast)",
    gender: "Male",
    tone: "Deep & Persuasive",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native American English executive speaker, rich resonant timbre, deliberate pauses, persuasive keynote delivery",
    sampleLine:
      "Precision is never accidental. Every breakthrough starts with disciplined engineering and a relentless focus on the people who rely on it.",
  },
  {
    id: "au-sydney-modern",
    name: "Chloe — Australian Lifestyle Host",
    baseVoice: "Kore",
    accent: "Australian English (Sydney)",
    gender: "Female",
    tone: "Bright & Engaging",
    recommendedModel: "gemini-3.8-flash-tts",
    stylePrompt:
      "Native Australian English speaker from Sydney, bright authentic vowel inflection, approachable and energetic lifestyle narrator",
    sampleLine:
      "Right along the sunlit coastline, small independent studios are reimagining how digital creators produce studio-grade audio from anywhere.",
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
  },
];

function sanitizeVoice(voice: unknown): string {
  if (typeof voice === "string" && ALLOWED_VOICES.has(voice)) {
    return voice;
  }
  return "Kore";
}

function sanitizeModel(model: unknown, forceFlashTts = false): string {
  if (forceFlashTts) return "gemini-3.8-flash-tts";
  if (typeof model === "string" && ALLOWED_MODELS.has(model)) {
    return model;
  }
  return "gemini-3.8-flash-lite-tts";
}

function parseGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; message?: string };
  const rawMessage = anyErr?.message || "Terjadi kesalahan saat memproses suara.";
  let status = typeof anyErr?.status === "number" ? anyErr.status : 500;

  if (rawMessage.includes("429") || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    status = 429;
  } else if (
    rawMessage.includes("403") ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID")
  ) {
    status = 403;
  } else if (rawMessage.includes("400") || rawMessage.includes("INVALID_ARGUMENT")) {
    status = 400;
  }

  return { status, message: rawMessage };
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const { status } = parseGeminiError(err);
      const retryable = status === 429 || status >= 500;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }
      const delayMs =
        600 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function buildStylePrompt(params: {
  style?: string;
  accent?: string;
  tone?: string;
  emotionIntensity?: string;
}): string {
  const parts: string[] = [];
  if (params.accent && params.accent.trim()) {
    parts.push(`Accent: ${params.accent.trim()}`);
  }
  if (params.tone && params.tone.trim()) {
    parts.push(`Delivery tone: ${params.tone.trim()}`);
  }
  if (params.emotionIntensity && params.emotionIntensity.trim()) {
    parts.push(`Expressiveness: ${params.emotionIntensity.trim()}`);
  }
  if (params.style && params.style.trim()) {
    parts.push(params.style.trim());
  }
  if (parts.length === 0) {
    return "Natural native English speaker, clear studio articulation";
  }
  return parts.join(". ");
}

function sanitizeTtsText(raw: string): string {
  return raw
    .replace(
      /[\u200B-\u200D\uFEFF\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,
      ""
    )
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function ensureWavBase64(base64Audio: string): string {
  const buf = Buffer.from(base64Audio, "base64");
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return base64Audio;
  }
  const dataSize = buf.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, buf]).toString("base64");
}

interface SingleSynthesisParams {
  text: string;
  voiceName: string;
  model: string;
  style: string;
}

async function callSingleModel(
  model: string,
  text: string,
  voiceName: string,
  style: string
): Promise<string> {
  const { ttsAi } = getClients();
  const response = await withRetry(() =>
    ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text,
              speechMetadata: {
                style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    })
  );

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Model tidak mengembalikan data audio.");
  }
  return ensureWavBase64(base64Audio);
}

async function synthesizeSingle(params: SingleSynthesisParams): Promise<string> {
  const cleanText = sanitizeTtsText(params.text);
  if (!cleanText) {
    throw Object.assign(new Error("Teks kosong setelah dibersihkan."), {
      status: 400,
    });
  }

  try {
    return await callSingleModel(
      params.model,
      cleanText,
      params.voiceName,
      params.style
    );
  } catch (primaryErr) {
    const parsed = parseGeminiError(primaryErr);
    const canFallback =
      params.model === "gemini-3.8-flash-tts" && parsed.status !== 403;
    if (!canFallback) {
      throw primaryErr;
    }
    const strippedText = cleanText
      .replace(/<(breath|laugh|gasp)>/gi, "")
      .replace(/\|(yeah|mhm)\|/gi, "$1")
      .trim();
    return await callSingleModel(
      "gemini-3.8-flash-lite-tts",
      strippedText || cleanText,
      params.voiceName,
      params.style
    );
  }
}

interface DialogueTurn {
  speaker: string;
  text: string;
  style?: string;
}

interface MultiSpeakerConfigItem {
  speaker: string;
  voiceName: string;
  style?: string;
}

async function synthesizeMultiSpeaker(params: {
  turns: DialogueTurn[];
  speakers: [MultiSpeakerConfigItem, MultiSpeakerConfigItem];
}): Promise<string> {
  const { ttsAi } = getClients();

  const speakerMap = new Map(
    params.speakers.map((s) => [s.speaker.toLowerCase(), s])
  );

  const parts = params.turns.map((turn) => {
    const matched =
      speakerMap.get(turn.speaker.toLowerCase()) || params.speakers[0];
    return {
      text: `${matched.speaker}: ${sanitizeTtsText(turn.text)}`,
      speechMetadata: {
        speaker: matched.speaker,
        style:
          turn.style ||
          matched.style ||
          "Natural native English conversational speaker",
      },
    };
  });

  const response = await withRetry(() =>
    ttsAi.models.generateContent({
      model: "gemini-3.8-flash-tts",
      contents: [
        {
          role: "user",
          parts,
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: params.speakers[0].speaker,
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: sanitizeVoice(params.speakers[0].voiceName),
                  },
                },
              },
              {
                speaker: params.speakers[1].speaker,
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: sanitizeVoice(params.speakers[1].voiceName),
                  },
                },
              },
            ],
          },
        },
      },
    })
  );

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Model dialog tidak mengembalikan data audio.");
  }
  return ensureWavBase64(base64Audio);
}

function createApiRouter(): Router {
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      engine: "gemini-3.8-tts",
      hasApiKey: Boolean(getApiKey()),
      runtime: process.env.VERCEL ? "vercel-serverless" : "node-server",
    });
  });

  router.get("/v1/voices", (_req, res) => {
    res.json({
      voices: VOICE_CATALOG,
      baseVoices: Array.from(ALLOWED_VOICES),
      models: [
        {
          id: "gemini-3.8-flash-lite-tts",
          label: "Gemini 3.8 Flash Lite TTS",
          description: "Kecepatan tinggi dan optimal untuk ribuan baris batch.",
        },
        {
          id: "gemini-3.8-flash-tts",
          label: "Gemini 3.8 Flash TTS",
          description:
            "Voice Design mendalam, dialog 2 pembicara, serta efek napas dan ekspresi vokal.",
        },
      ],
      formats: [
        "wav-24k-16bit",
        "wav-48k-24bit",
        "wav-48k-32f",
        "pcm-24k-16bit",
        "webm-opus",
      ],
    });
  });

  router.post("/v1/tts", async (req, res) => {
    try {
      const {
        text,
        voiceName,
        model,
        style,
        accent,
        tone,
        emotionIntensity,
        useVoiceDesign,
        multiSpeaker,
        speakers,
        responseFormat,
      } = req.body ?? {};

      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Parameter 'text' wajib diisi." });
      }
      if (text.length > 15000) {
        return res.status(400).json({
          error:
            "Panjang teks per panggilan API maksimal 15.000 karakter. Gunakan mode batch untuk naskah lebih besar.",
        });
      }

      let base64Audio: string;
      let usedModel: string;

      if (multiSpeaker && Array.isArray(speakers) && speakers.length === 2) {
        const s1: MultiSpeakerConfigItem = {
          speaker: String(speakers[0]?.speaker || "Alex").slice(0, 40),
          voiceName: sanitizeVoice(speakers[0]?.voiceName),
          style:
            typeof speakers[0]?.style === "string"
              ? speakers[0].style
              : undefined,
        };
        const s2: MultiSpeakerConfigItem = {
          speaker: String(speakers[1]?.speaker || "Sam").slice(0, 40),
          voiceName: sanitizeVoice(speakers[1]?.voiceName),
          style:
            typeof speakers[1]?.style === "string"
              ? speakers[1].style
              : undefined,
        };

        const rawLines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        const turns: DialogueTurn[] = rawLines.map((line, index) => {
          const colonIdx = line.indexOf(":");
          if (colonIdx > 0 && colonIdx < 32) {
            const candidateSpeaker = line.slice(0, colonIdx).trim();
            const spoken = line.slice(colonIdx + 1).trim();
            if (
              candidateSpeaker.toLowerCase() === s1.speaker.toLowerCase() ||
              candidateSpeaker.toLowerCase() === s2.speaker.toLowerCase()
            ) {
              return { speaker: candidateSpeaker, text: spoken };
            }
          }
          return {
            speaker: index % 2 === 0 ? s1.speaker : s2.speaker,
            text: line,
          };
        });

        usedModel = "gemini-3.8-flash-tts";
        base64Audio = await synthesizeMultiSpeaker({
          turns,
          speakers: [s1, s2],
        });
      } else {
        const cleanVoice = sanitizeVoice(voiceName);
        const hasVocalCues = /<(breath|laugh|gasp)>|\|(yeah|mhm)\|/i.test(text);
        usedModel = sanitizeModel(
          model,
          Boolean(useVoiceDesign) || hasVocalCues
        );
        const combinedStyle = buildStylePrompt({
          style,
          accent,
          tone,
          emotionIntensity,
        });

        base64Audio = await synthesizeSingle({
          text: text.trim(),
          voiceName: cleanVoice,
          model: usedModel,
          style: combinedStyle,
        });
      }

      if (responseFormat === "wav") {
        const wavBuffer = Buffer.from(base64Audio, "base64");
        res.setHeader("Content-Type", "audio/wav");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="voxforge-output.wav"'
        );
        res.setHeader("X-TTS-Model", usedModel);
        return res.send(wavBuffer);
      }

      return res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        sampleRate: 24000,
        bitDepth: 16,
        channels: 1,
        model: usedModel,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  router.post("/v1/tts/stream", async (req, res) => {
    try {
      const { text, voiceName, model, style, accent, tone, emotionIntensity } =
        req.body ?? {};

      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Parameter 'text' wajib diisi." });
      }
      const { ttsAi } = getClients();

      const cleanVoice = sanitizeVoice(voiceName);
      const usedModel = sanitizeModel(model, false);
      const combinedStyle = buildStylePrompt({
        style,
        accent,
        tone,
        emotionIntensity,
      });

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      const responseStream = await ttsAi.models.generateContentStream({
        model: usedModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: sanitizeTtsText(text),
                speechMetadata: { style: combinedStyle },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: cleanVoice },
            },
          },
        },
      });

      for await (const chunk of responseStream) {
        const data =
          chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          res.write(`data: ${JSON.stringify({ chunk: data })}\n\n`);
        }
      }

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      return res.end();
    } catch (err) {
      const parsed = parseGeminiError(err);
      if (!res.headersSent) {
        return res.status(parsed.status).json({ error: parsed.message });
      }
      res.write(`data: ${JSON.stringify({ error: parsed.message })}\n\n`);
      return res.end();
    }
  });

  router.post("/v1/tts/batch", async (req, res) => {
    try {
      const {
        items,
        defaultVoiceName,
        defaultStyle,
        accent,
        tone,
        model,
        concurrency = 3,
      } = req.body ?? {};

      if (!Array.isArray(items) || items.length === 0) {
        return res
          .status(400)
          .json({ error: "Parameter 'items' harus berupa array non-kosong." });
      }
      if (items.length > 25) {
        return res.status(400).json({
          error:
            "Maksimal 25 item per panggilan /api/v1/tts/batch. Pecah menjadi beberapa chunk untuk ribuan baris.",
        });
      }

      const maxConcurrency = Math.min(Math.max(Number(concurrency) || 3, 1), 6);
      const baseModel = sanitizeModel(model, false);
      const fallbackVoice = sanitizeVoice(defaultVoiceName);
      const fallbackStyle = buildStylePrompt({
        style: defaultStyle,
        accent,
        tone,
      });

      const results: Array<{
        id: string;
        ok: boolean;
        audioBase64?: string;
        error?: string;
      }> = new Array(items.length);

      let cursor = 0;
      async function worker() {
        while (cursor < items.length) {
          const idx = cursor++;
          const item = items[idx] || {};
          const itemId = String(item.id ?? idx);
          const itemText =
            typeof item.text === "string" ? item.text.trim() : "";

          if (!itemText) {
            results[idx] = { id: itemId, ok: false, error: "Teks kosong" };
            continue;
          }

          try {
            const voice = sanitizeVoice(item.voiceName || fallbackVoice);
            const itemStyle = item.style
              ? buildStylePrompt({ style: item.style, accent, tone })
              : fallbackStyle;
            const hasCues = /<(breath|laugh|gasp)>|\|(yeah|mhm)\|/i.test(
              itemText
            );
            const itemModel = hasCues ? "gemini-3.8-flash-tts" : baseModel;

            const audioBase64 = await synthesizeSingle({
              text: itemText,
              voiceName: voice,
              model: itemModel,
              style: itemStyle,
            });
            results[idx] = { id: itemId, ok: true, audioBase64 };
          } catch (err) {
            const parsed = parseGeminiError(err);
            results[idx] = { id: itemId, ok: false, error: parsed.message };
          }
        }
      }

      await Promise.all(
        Array.from(
          { length: Math.min(maxConcurrency, items.length) },
          () => worker()
        )
      );

      return res.json({ results });
    } catch (err) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  router.post("/v1/script/enhance", async (req, res) => {
    try {
      const { text, mode = "narration" } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Teks naskah wajib diisi." });
      }
      const { ai } = getClients();

      const instruction =
        mode === "dialogue"
          ? "Rewrite or format the provided text into natural native English two-speaker dialogue lines using speakers 'Alex' and 'Sam'. Add subtle natural spoken cues like <breath> or |yeah| sparingly where realistic. Return an array of clean spoken lines prefixed with 'Alex:' or 'Sam:'."
          : "Split and refine the provided text into natural, well-paced native English voice-over sentences optimized for speech synthesis. Fix awkward punctuation while preserving all meaning. Add subtle <breath> cues only on major dramatic pauses if appropriate. Return an array of strings.";

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: text.slice(0, 12000),
          config: {
            systemInstruction: instruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                lines: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "Clean voice-over lines ready for TTS synthesis.",
                },
              },
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? "{}").trim());
      return res.json({
        lines: Array.isArray(parsed.lines) ? parsed.lines : [],
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      return res.status(parsed.status).json({ error: parsed.message });
    }
  });

  return router;
}

export function createApiApp(mountRootFallback = false) {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  const router = createApiRouter();
  app.use("/api", router);
  if (mountRootFallback) {
    app.use("/", router);
  }

  app.use((err: unknown, _req: Request, res: Response, _next: unknown) => {
    const msg = err instanceof Error ? err.message : "Internal server error";
    if (!res.headersSent) {
      res.status(500).json({ error: msg });
    }
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Endpoint API tidak ditemukan." });
  });

  return app;
}

const vercelApp = createApiApp(true);

export default function handler(req: Request, res: Response) {
  try {
    return vercelApp(req, res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      res.status(500).json({ error: `Serverless invocation error: ${msg}` });
    }
  }
}
