import { AcousticSettings, AudioExportFormat } from "../types/studio";

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

let sharedAudioCtx: AudioContext | null = null;
export function getSharedAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function decodeAudioDataSafe(
  rawWavBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  const ctx = getSharedAudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  return await ctx.decodeAudioData(rawWavBuffer.slice(0));
}

function createStudioImpulseBuffer(
  ctx: BaseAudioContext,
  durationSec = 0.28
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = impulse.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const decay = Math.pow(1 - i / length, 2.8);
    data[i] = (Math.random() * 2 - 1) * decay * 0.25;
  }
  return impulse;
}

export function isNeutralAcoustics(acoustics: AcousticSettings): boolean {
  return (
    Math.abs(acoustics.pitchSemitones) < 0.01 &&
    Math.abs(acoustics.speed - 1.0) < 0.01 &&
    Math.abs(acoustics.warmthDb) < 0.05 &&
    Math.abs(acoustics.clarityDb) < 0.05 &&
    Math.abs(acoustics.airDb) < 0.05 &&
    !acoustics.compressor &&
    acoustics.roomMix < 0.01
  );
}

export async function processAudioWithAcoustics(
  rawWavBuffer: ArrayBuffer,
  acoustics: AcousticSettings,
  targetSampleRate: 24000 | 48000
): Promise<{ samples: Float32Array; sampleRate: number; durationSec: number }> {
  const decoded = await decodeAudioDataSafe(rawWavBuffer);

  const pitchFactor = Math.pow(2, acoustics.pitchSemitones / 12);
  const effectiveRate = Math.max(0.4, Math.min(2.2, acoustics.speed * pitchFactor));
  const tailSec = acoustics.roomMix > 0.01 ? 0.25 : 0.04;
  const outputDuration = decoded.duration / effectiveRate + tailSec;
  const frameCount = Math.max(1, Math.ceil(outputDuration * targetSampleRate));

  const offlineCtx = new OfflineAudioContext(1, frameCount, targetSampleRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value = acoustics.speed;
  source.detune.value = acoustics.pitchSemitones * 100;

  let headNode: AudioNode = source;

  // Low-shelf Warmth EQ (260 Hz)
  if (Math.abs(acoustics.warmthDb) >= 0.05) {
    const lowShelf = offlineCtx.createBiquadFilter();
    lowShelf.type = "lowshelf";
    lowShelf.frequency.value = 260;
    lowShelf.gain.value = acoustics.warmthDb;
    headNode.connect(lowShelf);
    headNode = lowShelf;
  }

  // Presence / Clarity Peaking EQ (2.8 kHz)
  if (Math.abs(acoustics.clarityDb) >= 0.05) {
    const clarityFilter = offlineCtx.createBiquadFilter();
    clarityFilter.type = "peaking";
    clarityFilter.frequency.value = 2800;
    clarityFilter.Q.value = 1.1;
    clarityFilter.gain.value = acoustics.clarityDb;
    headNode.connect(clarityFilter);
    headNode = clarityFilter;
  }

  // High-shelf Air EQ (6.5 kHz)
  if (Math.abs(acoustics.airDb) >= 0.05) {
    const highShelf = offlineCtx.createBiquadFilter();
    highShelf.type = "highshelf";
    highShelf.frequency.value = 6500;
    highShelf.gain.value = acoustics.airDb;
    headNode.connect(highShelf);
    headNode = highShelf;
  }

  // Broadcast Compressor & Makeup Gain
  if (acoustics.compressor) {
    const comp = offlineCtx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    const makeup = offlineCtx.createGain();
    makeup.gain.value = 1.38;
    headNode.connect(comp);
    comp.connect(makeup);
    headNode = makeup;
  }

  // Subtle Studio Room Ambience
  if (acoustics.roomMix > 0.01) {
    const dryGain = offlineCtx.createGain();
    dryGain.gain.value = 1 - acoustics.roomMix * 0.4;
    const wetGain = offlineCtx.createGain();
    wetGain.gain.value = acoustics.roomMix;

    const convolver = offlineCtx.createConvolver();
    convolver.buffer = createStudioImpulseBuffer(offlineCtx, 0.28);

    const mixBus = offlineCtx.createGain();
    headNode.connect(dryGain);
    headNode.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(mixBus);
    wetGain.connect(mixBus);
    mixBus.connect(offlineCtx.destination);
  } else {
    headNode.connect(offlineCtx.destination);
  }

  source.start(0);
  const rendered = await offlineCtx.startRendering();
  const rawSamples = rendered.getChannelData(0);

  // Trim trailing silence beyond actual playback + minimal decay
  const targetTrimmedLen = Math.min(
    rawSamples.length,
    Math.ceil((decoded.duration / effectiveRate + (acoustics.roomMix > 0.01 ? 0.15 : 0.01)) * targetSampleRate)
  );
  const samples = new Float32Array(rawSamples.subarray(0, targetTrimmedLen));

  if (acoustics.normalize) {
    normalizeSamplesInPlace(samples, 0.91);
  }

  return {
    samples,
    sampleRate: targetSampleRate,
    durationSec: samples.length / targetSampleRate,
  };
}

export function normalizeSamplesInPlace(
  samples: Float32Array,
  targetPeak = 0.91
): void {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs > 0.0001) {
    const scale = targetPeak / maxAbs;
    if (scale < 1.0 || maxAbs < 0.75) {
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.max(-1, Math.min(1, samples[i] * scale));
      }
    }
  }
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodeWav16Bit(
  samples: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

export function encodeWav24Bit(
  samples: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 3;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 24, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    const intVal = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
    bytes[offset] = intVal & 0xff;
    bytes[offset + 1] = (intVal >> 8) & 0xff;
    bytes[offset + 2] = (intVal >> 16) & 0xff;
    offset += 3;
  }
  return buffer;
}

export function encodeWav32Float(
  samples: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 4;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true); // IEEE Float
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 32, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    view.setFloat32(offset, samples[i], true);
    offset += 4;
  }
  return buffer;
}

export function encodeRawPcm16(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

async function encodeWebmOpus(
  samples: Float32Array,
  sampleRate: number
): Promise<Blob> {
  if (
    typeof MediaRecorder === "undefined" ||
    !MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
  ) {
    // Clean lossless fallback if MediaRecorder Opus is unavailable
    return new Blob([encodeWav16Bit(samples, sampleRate)], {
      type: "audio/wav",
    });
  }

  const ctx = getSharedAudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  const buf = ctx.createBuffer(1, samples.length, sampleRate);
  buf.getChannelData(0).set(samples);

  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(dest);

  return await new Promise<Blob>((resolve, reject) => {
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(dest.stream, {
      mimeType: "audio/webm;codecs=opus",
      audioBitsPerSecond: 192000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: "audio/webm;codecs=opus" }));
    };
    recorder.onerror = () => reject(new Error("Gagal melakukan encoding WebM Opus."));
    recorder.start();
    src.start(0);
    src.onended = () => {
      setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, 60);
    };
  });
}

export async function exportFormattedAudio(
  rawWavBuffer: ArrayBuffer,
  acoustics: AcousticSettings,
  format: AudioExportFormat
): Promise<{ blob: Blob; ext: string; durationSec: number }> {
  const targetRate: 24000 | 48000 =
    format === "wav-48k-24bit" || format === "wav-48k-32f" ? 48000 : 24000;

  // Fast path if untouched 24kHz 16-bit WAV
  if (format === "wav-24k-16bit" && isNeutralAcoustics(acoustics)) {
    const decoded = await decodeAudioDataSafe(rawWavBuffer);
    return {
      blob: new Blob([rawWavBuffer], { type: "audio/wav" }),
      ext: "wav",
      durationSec: decoded.duration,
    };
  }

  const { samples, sampleRate, durationSec } = await processAudioWithAcoustics(
    rawWavBuffer,
    acoustics,
    targetRate
  );

  switch (format) {
    case "wav-48k-24bit":
      return {
        blob: new Blob([encodeWav24Bit(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
        durationSec,
      };
    case "wav-48k-32f":
      return {
        blob: new Blob([encodeWav32Float(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
        durationSec,
      };
    case "pcm-24k-16bit":
      return {
        blob: new Blob([encodeRawPcm16(samples)], { type: "audio/L16" }),
        ext: "pcm",
        durationSec,
      };
    case "webm-opus": {
      const opusBlob = await encodeWebmOpus(samples, sampleRate);
      return {
        blob: opusBlob,
        ext: opusBlob.type.includes("webm") ? "webm" : "wav",
        durationSec,
      };
    }
    case "wav-24k-16bit":
    default:
      return {
        blob: new Blob([encodeWav16Bit(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
        durationSec,
      };
  }
}

export async function encodeSamplesToFormat(
  samples: Float32Array,
  sampleRate: 24000 | 48000,
  format: AudioExportFormat
): Promise<{ blob: Blob; ext: string }> {
  switch (format) {
    case "wav-48k-24bit":
      return {
        blob: new Blob([encodeWav24Bit(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
      };
    case "wav-48k-32f":
      return {
        blob: new Blob([encodeWav32Float(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
      };
    case "pcm-24k-16bit":
      return {
        blob: new Blob([encodeRawPcm16(samples)], { type: "audio/L16" }),
        ext: "pcm",
      };
    case "webm-opus": {
      const opusBlob = await encodeWebmOpus(samples, sampleRate);
      return {
        blob: opusBlob,
        ext: opusBlob.type.includes("webm") ? "webm" : "wav",
      };
    }
    case "wav-24k-16bit":
    default:
      return {
        blob: new Blob([encodeWav16Bit(samples, sampleRate)], { type: "audio/wav" }),
        ext: "wav",
      };
  }
}

export function concatSamplesWithPause(
  tracks: Array<{ samples: Float32Array; text: string }>,
  sampleRate: number,
  pauseMs: number
): {
  merged: Float32Array;
  timings: Array<{ index: number; text: string; startSec: number; endSec: number }>;
} {
  const pauseSamples = Math.max(0, Math.round((pauseMs / 1000) * sampleRate));
  const totalLen = tracks.reduce(
    (acc, t, idx) => acc + t.samples.length + (idx < tracks.length - 1 ? pauseSamples : 0),
    0
  );

  const merged = new Float32Array(totalLen);
  const timings: Array<{
    index: number;
    text: string;
    startSec: number;
    endSec: number;
  }> = [];

  let cursor = 0;
  tracks.forEach((track, i) => {
    const startSec = cursor / sampleRate;
    merged.set(track.samples, cursor);
    cursor += track.samples.length;
    const endSec = cursor / sampleRate;
    timings.push({
      index: i + 1,
      text: track.text,
      startSec,
      endSec,
    });
    if (i < tracks.length - 1) {
      cursor += pauseSamples;
    }
  });

  return { merged, timings };
}

function formatSrtTime(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(
    2,
    "0"
  )},${String(ms).padStart(3, "0")}`;
}

export function buildSrtContent(
  timings: Array<{ index: number; text: string; startSec: number; endSec: number }>
): string {
  return timings
    .map(
      (t) =>
        `${t.index}\n${formatSrtTime(t.startSec)} --> ${formatSrtTime(t.endSec)}\n${t.text}\n`
    )
    .join("\n");
}

export function buildVttContent(
  timings: Array<{ index: number; text: string; startSec: number; endSec: number }>
): string {
  const body = timings
    .map(
      (t) =>
        `${formatSrtTime(t.startSec).replace(",", ".")} --> ${formatSrtTime(t.endSec).replace(
          ",",
          "."
        )}\n${t.text}\n`
    )
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function extractWaveformPeaks(
  samples: Float32Array,
  bucketCount = 96
): number[] {
  if (samples.length === 0) return new Array(bucketCount).fill(0.08);
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(samples.length / bucketCount));
  for (let i = 0; i < bucketCount; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks.push(Math.max(0.06, Math.min(1, maxVal)));
  }
  return peaks;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
