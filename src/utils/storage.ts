import {
  DEFAULT_ACOUSTICS,
  DEFAULT_SPEAKER_PAIR,
  DEFAULT_VOICE_CONFIG,
  SAMPLE_BATCH_LINES,
} from "../data/voices";
import { StudioProject } from "../types/studio";

const DB_NAME = "voxforge_studio_db";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_AUDIO = "audio_buffers";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAudioBuffer(
  key: string,
  buffer: ArrayBuffer
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, "readwrite");
    tx.objectStore(STORE_AUDIO).put(buffer, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAudioBuffer(
  key: string
): Promise<ArrayBuffer | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, "readonly");
    const req = tx.objectStore(STORE_AUDIO).get(key);
    req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAudioBuffers(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, "readwrite");
    const store = tx.objectStore(STORE_AUDIO);
    for (const key of keys) {
      store.delete(key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveProject(project: StudioProject): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    tx.objectStore(STORE_PROJECTS).put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllProjects(): Promise<StudioProject[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const list = (req.result as StudioProject[]) || [];
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProjectFromDb(project: StudioProject): Promise<void> {
  const audioKeys: string[] = [];
  if (project.singleAudioKey) audioKeys.push(project.singleAudioKey);
  for (const line of project.lines) {
    if (line.audioKey) audioKeys.push(line.audioKey);
  }
  await deleteAudioBuffers(audioKeys);

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    tx.objectStore(STORE_PROJECTS).delete(project.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createDefaultProject(
  name = "Documentary Narration — Episode 01",
  description = "Narasi dokumenter bahasa Inggris British RP dengan mastering studio 48kHz."
): StudioProject {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    description,
    createdAt: now,
    updatedAt: now,
    isDialogueMode: false,
    singleText:
      "Across the misty northern hills, quiet stone pathways trace centuries of engineering history. <breath> Every arch and viaduct reminds us how patient craftsmanship endures across generations.",
    dialogueText:
      "Alex: Welcome back to the studio! <breath> Today we are testing dual-speaker native English synthesis.\nSam: |yeah| What really stands out is how natural the pacing and breath cues sound together.",
    voiceConfig: { ...DEFAULT_VOICE_CONFIG },
    speakerPair: { ...DEFAULT_SPEAKER_PAIR },
    acoustics: { ...DEFAULT_ACOUSTICS },
    lines: SAMPLE_BATCH_LINES.map((text, idx) => ({
      id: `line_${now}_${idx}`,
      index: idx + 1,
      text,
      status: "pending",
      updatedAt: now,
    })),
  };
}
