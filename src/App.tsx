import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Menu } from "lucide-react";
import { ApiDocsView } from "./components/ApiDocsView";
import { BatchStudioView } from "./components/BatchStudioView";
import { ExportHubView } from "./components/ExportHubView";
import { Sidebar } from "./components/Sidebar";
import { SingleStudioView } from "./components/SingleStudioView";
import { BatchLineItem, StudioProject, WorkspaceTab } from "./types/studio";
import {
  createDefaultProject,
  deleteProjectFromDb,
  loadAllProjects,
  loadAudioBuffer,
  saveAudioBuffer,
  saveProject,
} from "./utils/storage";

const TAB_LABELS: Record<WorkspaceTab, string> = {
  studio: "Studio Suara",
  batch: "Antrean Ribuan Baris",
  export: "Ekspor Massal",
  api: "Integrasi API",
};

export default function App() {
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [rawSingleAudio, setRawSingleAudio] = useState<ArrayBuffer | null>(null);
  const [loadingDb, setLoadingDb] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        let list = await loadAllProjects();
        if (list.length === 0) {
          const initial = createDefaultProject();
          await saveProject(initial);
          list = [initial];
        }
        if (!mounted) return;
        setProjects(list);
        setActiveProjectId(list[0].id);
      } catch (err) {
        console.error("Failed loading projects from IndexedDB:", err);
        const fallback = createDefaultProject();
        if (mounted) {
          setProjects([fallback]);
          setActiveProjectId(fallback.id);
        }
      } finally {
        if (mounted) setLoadingDb(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  // Load single audio buffer whenever active project changes
  useEffect(() => {
    let cancelled = false;
    if (!activeProject?.singleAudioKey) {
      setRawSingleAudio(null);
      return;
    }
    loadAudioBuffer(activeProject.singleAudioKey)
      .then((buf) => {
        if (!cancelled) setRawSingleAudio(buf ?? null);
      })
      .catch(() => {
        if (!cancelled) setRawSingleAudio(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProject?.id, activeProject?.singleAudioKey]);

  const scheduleSave = useCallback((projectToSave: StudioProject) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveProject(projectToSave).catch((err) =>
        console.error("Project save error:", err)
      );
    }, 220);
  }, []);

  const updateActiveProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject) => {
      setProjects((prevList) =>
        prevList.map((proj) => {
          if (proj.id !== activeProjectId) return proj;
          const updated = updater(proj);
          scheduleSave(updated);
          return updated;
        })
      );
    },
    [activeProjectId, scheduleSave]
  );

  const handleSaveSingleAudio = async (
    buffer: ArrayBuffer,
    durationSec: number
  ) => {
    if (!activeProject) return;
    const key = `single_${activeProject.id}`;
    await saveAudioBuffer(key, buffer);
    setRawSingleAudio(buffer);
    updateActiveProject((prev) => ({
      ...prev,
      singleAudioKey: key,
      singleDurationSec: durationSec,
      updatedAt: Date.now(),
    }));
  };

  const handleCreateProject = async (name: string) => {
    const created = createDefaultProject(name, "Proyek audio native Inggris baru.");
    await saveProject(created);
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActiveTab("studio");
  };

  const handleRenameProject = (id: string, name: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, name, updatedAt: Date.now() };
        saveProject(next).catch(() => {});
        return next;
      })
    );
  };

  const handleDuplicateProject = async (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const now = Date.now();
    const copy: StudioProject = {
      ...src,
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} (Salinan)`,
      createdAt: now,
      updatedAt: now,
      singleAudioKey: undefined,
      lines: src.lines.map((l, idx) => ({
        ...l,
        id: `line_${now}_${idx}`,
        status: "pending",
        audioKey: undefined,
        durationSec: undefined,
      })),
    };
    await saveProject(copy);
    setProjects((prev) => [copy, ...prev]);
    setActiveProjectId(copy.id);
  };

  const handleDeleteProject = async (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target || projects.length <= 1) return;
    await deleteProjectFromDb(target);
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (activeProjectId === id && remaining.length > 0) {
      setActiveProjectId(remaining[0].id);
    }
  };

  const handleSendLinesToBatch = (linesText: string[]) => {
    const now = Date.now();
    updateActiveProject((prev) => {
      const startIndex = prev.lines.length + 1;
      const added: BatchLineItem[] = linesText.map((text, idx) => ({
        id: `line_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        index: startIndex + idx,
        text,
        status: "pending",
        updatedAt: now,
      }));
      return {
        ...prev,
        updatedAt: now,
        lines: [...prev.lines, ...added],
      };
    });
    setActiveTab("batch");
  };

  if (loadingDb || !activeProject) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm font-medium text-slate-600">
          Memuat ruang kerja audio...
        </div>
      </div>
    );
  }

  const completedCount = activeProject.lines.filter(
    (l) => l.status === "done"
  ).length;

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        projects={projects}
        activeProjectId={activeProject.id}
        onSelectProject={setActiveProjectId}
        onCreateProject={handleCreateProject}
        onRenameProject={handleRenameProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar Contract: Breadcrumb trail left + 1 primary action right */}
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline">Proyek</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-slate-700 truncate max-w-[220px]">
                {activeProject.name}
              </span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                {TAB_LABELS[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("export")}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor Massal ({completedCount})</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1380px] mx-auto">
            {activeTab === "studio" && (
              <SingleStudioView
                project={activeProject}
                rawAudioBuffer={rawSingleAudio}
                onUpdateProject={updateActiveProject}
                onSaveSingleAudio={handleSaveSingleAudio}
                onSendLinesToBatch={handleSendLinesToBatch}
              />
            )}

            {activeTab === "batch" && (
              <BatchStudioView
                project={activeProject}
                onUpdateProject={updateActiveProject}
                onGoToExport={() => setActiveTab("export")}
              />
            )}

            {activeTab === "export" && (
              <ExportHubView
                project={activeProject}
                onUpdateProject={updateActiveProject}
              />
            )}

            {activeTab === "api" && <ApiDocsView project={activeProject} />}
          </div>
        </main>
      </div>
    </div>
  );
}
