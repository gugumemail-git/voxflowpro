import React, { useState } from "react";
import {
  AudioLines,
  Code2,
  Copy,
  Download,
  FolderPlus,
  Layers,
  Mic2,
  Pencil,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { StudioProject, WorkspaceTab } from "../types/studio";

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  projects: StudioProject[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "studio", label: "Studio Suara", icon: Mic2 },
  { id: "batch", label: "Antrean Ribuan Baris", icon: Layers },
  { id: "export", label: "Ekspor Massal", icon: Download },
  { id: "api", label: "Integrasi API", icon: Code2 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  mobileOpen,
  onCloseMobile,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateProject(trimmed);
    setNewName("");
    setCreating(false);
  };

  const handleRenameSubmit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (trimmed) {
      onRenameProject(id, trimmed);
    }
    setEditingId(null);
  };

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-[268px]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <AudioLines className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            VoxForge Studio
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="Tutup menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="px-3 py-4 space-y-1 border-b border-slate-200">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? "text-indigo-600" : "text-slate-400"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Projects Section */}
      <div className="flex-1 flex flex-col min-h-0 px-3 py-4">
        <div className="flex items-center justify-between px-2 mb-2.5">
          <span className="text-xs font-semibold text-slate-500">
            Proyek Audio ({projects.length})
          </span>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2 py-1 rounded-md hover:bg-indigo-50 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Baru</span>
          </button>
        </div>

        {creating && (
          <form onSubmit={handleCreateSubmit} className="mb-3 px-1">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nama proyek baru..."
                autoFocus
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                className="p-1.5 bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                aria-label="Simpan proyek"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto space-y-1 pr-1">
          {projects.map((proj) => {
            const isCurrent = proj.id === activeProjectId;
            const doneCount = proj.lines.filter((l) => l.status === "done").length;

            if (editingId === proj.id) {
              return (
                <form
                  key={proj.id}
                  onSubmit={(e) => handleRenameSubmit(e, proj.id)}
                  className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    autoFocus
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    className="p-1 text-indigo-600 hover:bg-indigo-50 rounded"
                    aria-label="Simpan nama"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={proj.id}
                className={`group rounded-lg p-2.5 transition-colors border ${
                  isCurrent
                    ? "bg-slate-50 border-slate-200"
                    : "bg-transparent border-transparent hover:bg-slate-50/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectProject(proj.id);
                    onCloseMobile();
                  }}
                  className="w-full text-left"
                >
                  <div
                    className={`text-sm font-medium truncate ${
                      isCurrent ? "text-slate-900" : "text-slate-700"
                    }`}
                  >
                    {proj.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                    <span>{proj.voiceConfig.accent.split(" ")[0]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {doneCount}/{proj.lines.length} baris
                    </span>
                  </div>
                </button>

                <div className="mt-1.5 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(proj.id);
                      setEditName(proj.name);
                    }}
                    title="Ubah nama proyek"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/60"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProject(proj.id)}
                    title="Duplikasi proyek"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200/60"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      title="Hapus proyek"
                      className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer Info */}
      <div className="px-5 py-3.5 border-t border-slate-200 text-xs text-slate-500">
        <div>Native English Studio · 24-bit DSP</div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 h-full">{content}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
