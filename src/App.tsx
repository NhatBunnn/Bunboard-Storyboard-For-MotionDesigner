import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Columns2,
  Download,
  Film,
  FolderOpen,
  FolderPlus,
  Globe,
  History,
  LayoutGrid,
  Monitor,
  Package,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { getDesktopBridge, type MediaFolderItem } from './bridge/desktopBridge';
import type {
  ActiveWorkspace,
  Asset,
  AudioClip,
  AudioTrack,
  BackupRecord,
  CanvasObject,
  Frame,
  ImageCanvasObject,
  LinkCanvasObject,
  MediaCardCanvasObject,
  Project,
  ProjectWorkspaceState,
  Scene,
  Sequence,
  WorkspaceMode,
  WorkspaceViewport,
} from './core/models/domain';
import { createAppServices, type AppServices } from './core/services/createAppServices';
import { HistoryStack } from './core/services/HistoryStack';
import { createSyncMeta, nowIso } from './core/services/ProjectService';
import { createDefaultWorkspaceState } from './core/services/WorkspaceStateService';
import { createStorageAdapter } from './core/storage/createStorageAdapter';
import {
  detectLinkProvider,
  getDefaultLinkDimensions,
  isVideoLinkProvider,
} from './core/utils/videoEmbed';
import { AudioEngine } from './engines/audio/AudioEngine';
import { CanvasBoard, type BoardTool, type CanvasBoardHandle } from './engines/canvas/CanvasBoard';
import { TimelinePanel } from './engines/timeline/TimelinePanel';
import { AdobeToolDock } from './ui/AdobeToolDock';
import { AssetManagerModal } from './ui/AssetManagerModal';
import { MediaBinPanel, type MediaBinDragPayload } from './ui/MediaBinPanel';
import { PromptModal, type PromptModalConfig } from './ui/PromptModal';
import { buildResetObject, PropertiesInspector } from './ui/PropertiesInspector';
import { ReferenceWorkspacePane } from './ui/ReferenceWorkspacePane';
import { StoryboardSidebar } from './ui/StoryboardSidebar';
import { WorkspaceOptionsBar } from './ui/WorkspaceOptionsBar';

function readImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 400, height: 300 });
    };
    img.src = url;
  });
}

interface ContextMenuState {
  workspace: ActiveWorkspace;
  clientX: number;
  clientY: number;
  objectIds: string[];
}

export function App() {
  const [services, setServices] = useState<AppServices | null>(null);
  const audioEngineRef = useRef<AudioEngine | null>(null);
  if (!audioEngineRef.current) audioEngineRef.current = new AudioEngine();

  const refHistoryRef = useRef(new HistoryStack(40));
  const sbHistoryRef = useRef(new HistoryStack(40));
  const sbBoardRef = useRef<CanvasBoardHandle | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [wsState, setWsState] = useState<ProjectWorkspaceState | null>(null);

  // Reference Workspace State
  const [refObjects, setRefObjects] = useState<CanvasObject[]>([]);
  const [refSelectedIds, setRefSelectedIds] = useState<string[]>([]);
  const [refTool, setRefTool] = useState<BoardTool>('select');

  // Storyboard Workspace State
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [activeSequenceId, setActiveSequenceId] = useState<string | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [activeFrameId, setActiveFrameId] = useState<string | null>(null);
  const [selectedFrameIds, setSelectedFrameIds] = useState<string[]>([]);
  const [sbObjects, setSbObjects] = useState<CanvasObject[]>([]);
  const [sbSelectedIds, setSbSelectedIds] = useState<string[]>([]);
  const [sbTool, setSbTool] = useState<BoardTool>('pen');

  // Shared Styling & Clipboard
  const [strokeColor, setStrokeColor] = useState('#f8fafc');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [internalClipboard, setInternalClipboard] = useState<CanvasObject[]>([]);
  const [crossDragSource, setCrossDragSource] = useState<ActiveWorkspace | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Timeline, Assets & Backups
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [clips, setClips] = useState<AudioClip[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetUsage, setAssetUsage] = useState<
    Record<string, { reference: number; storyboard: number; timeline: number }>
  >({});
  const [showAssetManager, setShowAssetManager] = useState(false);
  const [showMediaBin, setShowMediaBin] = useState(true);
  const [mediaFolders, setMediaFolders] = useState<string[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaFolderItem[]>([]);
  const [mediaBinDrag, setMediaBinDrag] = useState<MediaBinDragPayload | null>(null);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [showBackups, setShowBackups] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [statusText, setStatusText] = useState('Initializing Bunboard...');
  const [projectFolder, setProjectFolder] = useState<string | null>(null);
  const [propertiesOpen, setPropertiesOpen] = useState(true);
  const [showRefFrameBorder, setShowRefFrameBorder] = useState(false);
  const [promptConfig, setPromptConfig] = useState<PromptModalConfig | null>(null);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isResizingDividerRef = useRef(false);
  const [isResizingDivider, setIsResizingDivider] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const refMediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const bundleInputRef = useRef<HTMLInputElement | null>(null);
  const wsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistWorkspaceState = useCallback(
    (next: ProjectWorkspaceState) => {
      setWsState(next);
      if (!services) return;
      if (wsSaveTimerRef.current) clearTimeout(wsSaveTimerRef.current);
      wsSaveTimerRef.current = setTimeout(() => {
        void services.workspaceState.save(next);
      }, 250);
    },
    [services],
  );

  const updateWsState = useCallback(
    (patch: Partial<ProjectWorkspaceState>) => {
      setWsState((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        if (services) {
          if (wsSaveTimerRef.current) clearTimeout(wsSaveTimerRef.current);
          wsSaveTimerRef.current = setTimeout(() => {
            void services.workspaceState.save(next);
          }, 250);
        }
        return next;
      });
    },
    [services],
  );

  const refreshAssets = useCallback(
    async (svc: AppServices, projectId: string) => {
      const [assetList, usage] = await Promise.all([
        svc.assets.listAssets(projectId),
        svc.assets.getAssetUsageCounts(projectId),
      ]);
      setAssets(assetList);
      setAssetUsage(usage);
    },
    [],
  );

  const loadProjectData = useCallback(
    async (svc: AppServices, project: Project) => {
      refHistoryRef.current.clear();
      sbHistoryRef.current.clear();

      const [
        loadedWs,
        seqList,
        sceneList,
        refList,
        trackList,
        clipList,
        backupList,
      ] = await Promise.all([
        svc.workspaceState.getOrCreate(project.id),
        svc.storyboard.listSequences(project.id),
        svc.storyboard.listScenes(project.id),
        svc.reference.listObjects(project.id),
        svc.timeline.listTracks(project.id),
        svc.timeline.listClips(project.id),
        svc.autosave.listBackups(project.id),
      ]);

      // Ensure at least one Sequence exists for legacy v1 projects
      let finalSeqs = seqList;
      if (finalSeqs.length === 0) {
        const defaultSeq = await svc.storyboard.createSequence(project.id, 'Sequence 1');
        finalSeqs = [defaultSeq];
      }

      setActiveProject(project);
      setWsState(loadedWs);
      setSequences(finalSeqs);
      setScenes(sceneList);
      setRefObjects(refList);
      setRefSelectedIds([]);
      setTracks(trackList);
      setClips(clipList);
      setBackups(backupList);

      const targetSeqId =
        (loadedWs.selectedSequenceId &&
        finalSeqs.some((s) => s.id === loadedWs.selectedSequenceId)
          ? loadedWs.selectedSequenceId
          : finalSeqs[0]?.id) ?? null;
      setActiveSequenceId(targetSeqId);

      const targetSceneId =
        (loadedWs.selectedSceneId &&
        sceneList.some((s) => s.id === loadedWs.selectedSceneId)
          ? loadedWs.selectedSceneId
          : project.activeSceneId && sceneList.some((s) => s.id === project.activeSceneId)
            ? project.activeSceneId
            : sceneList[0]?.id) ?? null;
      setActiveSceneId(targetSceneId);

      if (targetSceneId) {
        const frameList = await svc.storyboard.listFrames(project.id, targetSceneId);
        setFrames(frameList);
        const targetFrameId =
          (loadedWs.selectedFrameId &&
          frameList.some((f) => f.id === loadedWs.selectedFrameId)
            ? loadedWs.selectedFrameId
            : frameList[0]?.id) ?? null;
        setActiveFrameId(targetFrameId);
        setSelectedFrameIds(targetFrameId ? [targetFrameId] : []);
        setSbObjects(targetFrameId ? await svc.canvas.listObjects(targetFrameId) : []);
      } else {
        setFrames([]);
        setActiveFrameId(null);
        setSelectedFrameIds([]);
        setSbObjects([]);
      }
      setSbSelectedIds([]);
      setPlayheadMs(0);
      await refreshAssets(svc, project.id);
    },
    [refreshAssets],
  );

  const refreshMediaBin = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    try {
      const listing = await bridge.listMediaFolderFiles();
      setMediaFolders(listing.folders);
      setMediaItems(listing.items);
    } catch {
      // Ignore if media folder is not ready yet
    }
  }, []);

  useEffect(() => {
    void refreshMediaBin();
    const bridge = getDesktopBridge();
    if (!bridge) return;
    const unsub = bridge.onMediaFolderChanged(() => {
      void refreshMediaBin();
    });
    return unsub;
  }, [refreshMediaBin, projectFolder]);

  // Boot storage and initial project
  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      const adapter = createStorageAdapter();
      await adapter.initialize();
      const svc = createAppServices(adapter);

      const bridge = getDesktopBridge();
      if (bridge) {
        const folder = await bridge.getProjectFolder();
        if (mounted) setProjectFolder(folder);
      }

      let existing = await svc.projects.listProjects();
      if (existing.length === 0) {
        await svc.projects.createProject({ name: 'Demo Dual Project' });
        existing = await svc.projects.listProjects();
      }

      if (!mounted) return;
      setServices(svc);
      setProjects(existing);
      await loadProjectData(svc, existing[0]);
      setStatusText(
        adapter.capabilities.runtime === 'electron'
          ? 'Desktop SQLite + FS'
          : 'Browser Local (IndexedDB + OPFS)',
      );
    };

    void boot();
    return () => {
      mounted = false;
      audioEngineRef.current?.dispose();
    };
  }, [loadProjectData]);

  // Resizable divider drag handlers
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isResizingDividerRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0.22, Math.min(0.78, (e.clientX - rect.left) / rect.width));
      updateWsState({ dividerRatio: ratio });
    };
    const onUp = () => {
      if (isResizingDividerRef.current) {
        isResizingDividerRef.current = false;
        setIsResizingDivider(false);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [updateWsState]);

  const scheduleAutosave = useCallback(
    (projectId: string) => {
      if (!services) return;
      services.autosave.scheduleBackup(projectId, 15000, (record) => {
        setBackups((prev) => [record, ...prev]);
        setStatusText(`Autosaved ${new Date(record.createdAt).toLocaleTimeString()}`);
      });
    },
    [services],
  );

  // Scene & Frame selection
  const handleSelectScene = useCallback(
    async (sceneId: string) => {
      if (!services || !activeProject) return;
      setActiveSceneId(sceneId);
      const frameList = await services.storyboard.listFrames(activeProject.id, sceneId);
      setFrames(frameList);
      const firstId = frameList[0]?.id ?? null;
      setActiveFrameId(firstId);
      setSelectedFrameIds(firstId ? [firstId] : []);
      setSbSelectedIds([]);
      sbHistoryRef.current.clear();
      setSbObjects(firstId ? await services.canvas.listObjects(firstId) : []);
      updateWsState({ selectedSceneId: sceneId, selectedFrameId: firstId ?? undefined });
      await services.projects.updateProject(activeProject, { activeSceneId: sceneId });
    },
    [services, activeProject, updateWsState],
  );

  const handleSelectFrame = useCallback(
    async (frameId: string, multi = false) => {
      if (!services) return;
      if (multi) {
        setSelectedFrameIds((prev) =>
          prev.includes(frameId) ? prev.filter((id) => id !== frameId) : [...prev, frameId],
        );
      } else {
        setSelectedFrameIds([frameId]);
      }
      setActiveFrameId(frameId);
      setSbSelectedIds([]);
      sbHistoryRef.current.clear();
      setSbObjects(await services.canvas.listObjects(frameId));
      updateWsState({ selectedFrameId: frameId });
    },
    [services, updateWsState],
  );

  // Reference Object CRUD + History
  const handleSaveRefObject = useCallback(
    async (obj: CanvasObject) => {
      if (!services || !activeProject) return;
      refHistoryRef.current.push(refObjects);
      const saved = await services.reference.saveObject(obj);
      setRefObjects((prev) => {
        const exists = prev.some((o) => o.id === saved.id);
        const next = exists
          ? prev.map((o) => (o.id === saved.id ? saved : o))
          : [...prev, saved];
        return next.sort((a, b) => a.zIndex - b.zIndex);
      });
      scheduleAutosave(activeProject.id);
    },
    [services, activeProject, refObjects, scheduleAutosave],
  );

  const handleSaveRefBatch = useCallback(
    async (objs: CanvasObject[]) => {
      if (!services || !activeProject || objs.length === 0) return;
      refHistoryRef.current.push(refObjects);
      const savedList = await services.reference.saveObjectsBatch(objs);
      const savedMap = new Map(savedList.map((o) => [o.id, o]));
      setRefObjects((prev) =>
        prev.map((o) => savedMap.get(o.id) ?? o).sort((a, b) => a.zIndex - b.zIndex),
      );
      scheduleAutosave(activeProject.id);
    },
    [services, activeProject, refObjects, scheduleAutosave],
  );

  // Storyboard Object CRUD + History
  const handleSaveSbObject = useCallback(
    async (obj: CanvasObject) => {
      if (!services || !activeProject) return;
      sbHistoryRef.current.push(sbObjects);
      const saved = await services.canvas.saveObject(obj);
      setSbObjects((prev) => {
        const exists = prev.some((o) => o.id === saved.id);
        const next = exists
          ? prev.map((o) => (o.id === saved.id ? saved : o))
          : [...prev, saved];
        return next.sort((a, b) => a.zIndex - b.zIndex);
      });
      scheduleAutosave(activeProject.id);
    },
    [services, activeProject, sbObjects, scheduleAutosave],
  );

  const handleSaveSbBatch = useCallback(
    async (objs: CanvasObject[]) => {
      if (!services || !activeProject || objs.length === 0) return;
      sbHistoryRef.current.push(sbObjects);
      const savedList = await services.canvas.saveObjectsBatch(objs);
      const savedMap = new Map(savedList.map((o) => [o.id, o]));
      setSbObjects((prev) =>
        prev.map((o) => savedMap.get(o.id) ?? o).sort((a, b) => a.zIndex - b.zIndex),
      );
      scheduleAutosave(activeProject.id);
    },
    [services, activeProject, sbObjects, scheduleAutosave],
  );

  // Undo / Redo for active workspace
  const handleUndo = useCallback(async () => {
    if (!services || !wsState) return;
    if (wsState.activeWorkspace === 'reference') {
      const prev = refHistoryRef.current.undo(refObjects);
      if (!prev) return;
      for (const o of refObjects) {
        if (!prev.some((p) => p.id === o.id)) await services.reference.deleteObject(o.id);
      }
      await services.reference.saveObjectsBatch(prev);
      setRefObjects(prev);
    } else {
      const prev = sbHistoryRef.current.undo(sbObjects);
      if (!prev) return;
      for (const o of sbObjects) {
        if (!prev.some((p) => p.id === o.id)) await services.canvas.deleteObject(o.id);
      }
      await services.canvas.saveObjectsBatch(prev);
      setSbObjects(prev);
    }
  }, [services, wsState, refObjects, sbObjects]);

  const handleRedo = useCallback(async () => {
    if (!services || !wsState) return;
    if (wsState.activeWorkspace === 'reference') {
      const next = refHistoryRef.current.redo(refObjects);
      if (!next) return;
      for (const o of refObjects) {
        if (!next.some((n) => n.id === o.id)) await services.reference.deleteObject(o.id);
      }
      await services.reference.saveObjectsBatch(next);
      setRefObjects(next);
    } else {
      const next = sbHistoryRef.current.redo(sbObjects);
      if (!next) return;
      for (const o of sbObjects) {
        if (!next.some((n) => n.id === o.id)) await services.canvas.deleteObject(o.id);
      }
      await services.canvas.saveObjectsBatch(next);
      setSbObjects(next);
    }
  }, [services, wsState, refObjects, sbObjects]);

  // Delete selected in either workspace
  const deleteObjectsInWorkspace = useCallback(
    async (workspace: ActiveWorkspace, ids: string[]) => {
      if (!services || ids.length === 0) return;
      if (workspace === 'reference') {
        refHistoryRef.current.push(refObjects);
        for (const id of ids) await services.reference.deleteObject(id);
        setRefObjects((prev) => prev.filter((o) => !ids.includes(o.id)));
        setRefSelectedIds([]);
      } else {
        sbHistoryRef.current.push(sbObjects);
        for (const id of ids) await services.canvas.deleteObject(id);
        setSbObjects((prev) => prev.filter((o) => !ids.includes(o.id)));
        setSbSelectedIds([]);
      }
      if (activeProject) await refreshAssets(services, activeProject.id);
    },
    [services, refObjects, sbObjects, activeProject, refreshAssets],
  );

  // Group / Ungroup / Layer Order
  const mutateSelectedGroup = async (
    workspace: ActiveWorkspace,
    ids: string[],
    action: 'group' | 'ungroup' | 'front' | 'back' | 'lock',
  ) => {
    const list = workspace === 'reference' ? refObjects : sbObjects;
    const targets = list.filter((o) => ids.includes(o.id));
    if (targets.length === 0) return;

    const maxZ = list.reduce((m, o) => Math.max(m, o.zIndex), 0);
    const minZ = list.reduce((m, o) => Math.min(m, o.zIndex), 1);
    const newGroupId = action === 'group' ? crypto.randomUUID() : undefined;

    const updated = targets.map((o, idx) => {
      if (action === 'group') return { ...o, groupId: newGroupId };
      if (action === 'ungroup') return { ...o, groupId: undefined };
      if (action === 'front') return { ...o, zIndex: maxZ + 1 + idx };
      if (action === 'back') return { ...o, zIndex: minZ - targets.length + idx };
      return { ...o, locked: !o.locked };
    });

    if (workspace === 'reference') await handleSaveRefBatch(updated);
    else await handleSaveSbBatch(updated);
  };

  // Place existing Asset into Reference or Storyboard
  const placeAssetInWorkspace = useCallback(
    async (asset: Asset, workspace: ActiveWorkspace) => {
      if (!activeProject) return;
      const timestamp = nowIso();
      const targetList = workspace === 'reference' ? refObjects : sbObjects;
      const nextZ = targetList.reduce((m, o) => Math.max(m, o.zIndex), 0) + 1;

      if (asset.kind === 'image') {
        const w = Math.min(420, asset.width ?? 320);
        const ratio = (asset.height ?? 240) / Math.max(1, asset.width ?? 320);
        const h = Math.round(w * ratio);
        const imgObj: ImageCanvasObject = {
          id: crypto.randomUUID(),
          projectId: activeProject.id,
          frameId: workspace === 'reference' ? 'reference' : (activeFrameId ?? 'frame'),
          type: 'image',
          assetId: asset.id,
          name: asset.name,
          x: workspace === 'reference' ? 80 + (targetList.length % 5) * 40 : 120,
          y: workspace === 'reference' ? 80 + (targetList.length % 5) * 30 : 80,
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          zIndex: nextZ,
          locked: false,
          visible: true,
          createdAt: timestamp,
          updatedAt: timestamp,
          sync: createSyncMeta(),
        };
        if (workspace === 'reference') {
          await handleSaveRefObject(imgObj);
          setRefTool('select');
          setRefSelectedIds([imgObj.id]);
        } else if (activeFrameId) {
          await handleSaveSbObject(imgObj);
          setSbTool('select');
          setSbSelectedIds([imgObj.id]);
        }
      } else {
        const mediaObj: MediaCardCanvasObject = {
          id: crypto.randomUUID(),
          projectId: activeProject.id,
          frameId: workspace === 'reference' ? 'reference' : (activeFrameId ?? 'frame'),
          type: 'media',
          assetId: asset.id,
          mediaKind:
            asset.kind === 'video'
              ? 'video'
              : asset.kind === 'audio'
                ? 'audio'
                : 'document',
          title: asset.name,
          mimeType: asset.mimeType,
          x: 100 + (targetList.length % 4) * 35,
          y: 100 + (targetList.length % 4) * 35,
          width: 240,
          height: 84,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          zIndex: nextZ,
          locked: false,
          visible: true,
          createdAt: timestamp,
          updatedAt: timestamp,
          sync: createSyncMeta(),
        };
        if (workspace === 'reference') {
          await handleSaveRefObject(mediaObj);
          setRefTool('select');
          setRefSelectedIds([mediaObj.id]);
        }
      }
      if (services) await refreshAssets(services, activeProject.id);
    },
    [
      activeProject,
      activeFrameId,
      refObjects,
      sbObjects,
      handleSaveRefObject,
      handleSaveSbObject,
      services,
      refreshAssets,
    ],
  );

  // Import files into Reference or Storyboard
  const importFileToWorkspace = useCallback(
    async (
      name: string,
      mimeType: string,
      data: Blob | ArrayBuffer,
      workspace: ActiveWorkspace,
    ) => {
      if (!services || !activeProject) return;
      const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
      const isImage = mimeType.startsWith('image/');
      const isVideo = mimeType.startsWith('video/');
      const isAudio = mimeType.startsWith('audio/');
      const kind = isImage
        ? 'image'
        : isVideo
          ? 'video'
          : isAudio
            ? 'audio'
            : 'document';

      const dims = isImage ? await readImageDimensions(blob) : undefined;
      const asset = await services.assets.importAsset({
        projectId: activeProject.id,
        kind,
        name,
        mimeType,
        data: blob,
        width: dims?.width,
        height: dims?.height,
      });

      await placeAssetInWorkspace(asset, workspace);
      setStatusText(`Imported "${name}" into ${workspace}`);
    },
    [services, activeProject, placeAssetInWorkspace],
  );

  // Cross-Workspace Transfer: Reference <-> Storyboard
  const transferRefToStoryboard = useCallback(
    async (mode: 'copy' | 'move' | 'duplicate', targetFrameIds?: string[]) => {
      if (!services || !activeProject || refSelectedIds.length === 0) return;
      const targets = refObjects.filter((o) => refSelectedIds.includes(o.id));
      if (targets.length === 0) return;

      const frameIds =
        targetFrameIds && targetFrameIds.length > 0
          ? targetFrameIds
          : selectedFrameIds.length > 1 && mode === 'duplicate'
            ? selectedFrameIds
            : activeFrameId
              ? [activeFrameId]
              : [];

      if (frameIds.length === 0) return;
      const canvasSize = {
        width: activeProject.canvasWidth,
        height: activeProject.canvasHeight,
      };

      if (mode === 'move') {
        await services.crossWorkspace.moveToStoryboard(
          targets,
          activeProject.id,
          frameIds[0],
          canvasSize,
        );
        setRefObjects((prev) => prev.filter((o) => !refSelectedIds.includes(o.id)));
        setRefSelectedIds([]);
      } else if (mode === 'duplicate' && frameIds.length > 1) {
        await services.crossWorkspace.duplicateToFrames(
          targets,
          activeProject.id,
          frameIds,
          canvasSize,
        );
      } else {
        await services.crossWorkspace.copyToStoryboard(
          targets,
          activeProject.id,
          frameIds[0],
          canvasSize,
        );
      }

      if (activeFrameId && frameIds.includes(activeFrameId)) {
        setSbObjects(await services.canvas.listObjects(activeFrameId));
      }
      await refreshAssets(services, activeProject.id);
      setStatusText(
        `${mode === 'move' ? 'Moved' : 'Copied'} ${targets.length} object(s) to Storyboard`,
      );
    },
    [
      services,
      activeProject,
      refSelectedIds,
      refObjects,
      selectedFrameIds,
      activeFrameId,
      refreshAssets,
    ],
  );

  const transferSbToReference = useCallback(
    async (mode: 'copy' | 'move') => {
      if (!services || !activeProject || sbSelectedIds.length === 0) return;
      const targets = sbObjects.filter((o) => sbSelectedIds.includes(o.id));
      if (targets.length === 0) return;

      const anchor = {
        x: 100 + (refObjects.length % 5) * 40,
        y: 100 + (refObjects.length % 5) * 40,
      };

      const created =
        mode === 'move'
          ? await services.crossWorkspace.moveToReference(
              targets,
              activeProject.id,
              anchor,
            )
          : await services.crossWorkspace.copyToReference(
              targets,
              activeProject.id,
              anchor,
            );

      setRefObjects((prev) => [...prev, ...created]);
      setRefSelectedIds(created.map((c) => c.id));
      if (mode === 'move') {
        setSbObjects((prev) => prev.filter((o) => !sbSelectedIds.includes(o.id)));
        setSbSelectedIds([]);
      }
      await refreshAssets(services, activeProject.id);
      setStatusText(
        `${mode === 'move' ? 'Moved' : 'Copied'} ${targets.length} object(s) to Reference`,
      );
    },
    [
      services,
      activeProject,
      sbSelectedIds,
      sbObjects,
      refObjects.length,
      refreshAssets,
    ],
  );

  const handleUpdateFrameSize = useCallback(
    async (width: number, height: number) => {
      if (!services || !activeProject) return;
      const w = Math.max(320, Math.min(7680, Math.round(width)));
      const h = Math.max(240, Math.min(4320, Math.round(height)));
      const updated = await services.projects.updateProject(activeProject, {
        canvasWidth: w,
        canvasHeight: h,
      });
      setActiveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setStatusText(`Frame size set to ${w}×${h}`);
    },
    [services, activeProject],
  );

  const handleAddLinkToWorkspace = useCallback(
    async (workspace: ActiveWorkspace, urlInput?: string, titleInput?: string) => {
      if (!activeProject) return;
      if (!urlInput) {
        setPromptConfig({
          title: 'Add Link / Video Embed',
          confirmLabel: 'Add',
          fields: [
            {
              key: 'url',
              label: 'YouTube / Facebook / TikTok / Website URL',
              defaultValue: 'https://',
              type: 'url',
            },
            {
              key: 'title',
              label: 'Title (optional for video links)',
              defaultValue: '',
              placeholder: 'Leave blank for auto-title',
            },
          ],
          onConfirm: (values) => {
            const rawUrl = values.url?.trim();
            if (!rawUrl || rawUrl === 'https://') return;
            const rawTitle = values.title?.trim();
            void handleAddLinkToWorkspace(
              workspace,
              rawUrl,
              rawTitle || undefined,
            );
          },
        });
        return;
      }
      const cleanUrl = urlInput.trim();
      if (!cleanUrl || cleanUrl === 'https://') return;
      const provider = detectLinkProvider(cleanUrl);
      const dims = getDefaultLinkDimensions(provider);
      const title =
        titleInput ??
        (isVideoLinkProvider(provider)
          ? `${provider.toUpperCase()} Video`
          : cleanUrl);
      const ts = nowIso();
      const targetList = workspace === 'reference' ? refObjects : sbObjects;
      const linkObj: LinkCanvasObject = {
        id: crypto.randomUUID(),
        projectId: activeProject.id,
        frameId: workspace === 'reference' ? 'reference' : (activeFrameId ?? 'frame'),
        type: 'link',
        url: cleanUrl,
        title,
        provider,
        x: 120 + (targetList.length % 4) * 30,
        y: 120 + (targetList.length % 4) * 30,
        width: dims.width,
        height: dims.height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        zIndex: targetList.reduce((m, o) => Math.max(m, o.zIndex), 0) + 1,
        locked: false,
        visible: true,
        createdAt: ts,
        updatedAt: ts,
        sync: createSyncMeta(),
      };
      if (workspace === 'reference') {
        await handleSaveRefObject(linkObj);
        setRefTool('select');
        setRefSelectedIds([linkObj.id]);
      } else if (activeFrameId) {
        await handleSaveSbObject(linkObj);
        setSbTool('select');
        setSbSelectedIds([linkObj.id]);
      }
      setStatusText(`Added ${provider} link`);
    },
    [activeProject, activeFrameId, refObjects, sbObjects, handleSaveRefObject, handleSaveSbObject],
  );

  const handleResetObjects = useCallback(
    async (workspace: ActiveWorkspace, objs: CanvasObject[], mode: 'transform' | 'all') => {
      if (objs.length === 0) return;
      const resetList = objs.map((o) => buildResetObject(o, mode));
      if (workspace === 'reference') {
        await handleSaveRefBatch(resetList);
      } else {
        await handleSaveSbBatch(resetList);
      }
      setStatusText(
        mode === 'transform'
          ? `Reset transform for ${resetList.length} element(s)`
          : `Reset all properties for ${resetList.length} element(s)`,
      );
    },
    [handleSaveRefBatch, handleSaveSbBatch],
  );

  const resolveAssetBlob = useCallback(
    async (assetId: string) => {
      if (!services) return null;
      const asset = await services.assets.getAsset(assetId);
      if (!asset) return null;
      return services.assets.getAssetData(asset);
    },
    [services],
  );

  const toggleTimelinePlay = useCallback(async () => {
    if (isPlaying) {
      audioEngineRef.current?.stop();
      setIsPlaying(false);
      return;
    }
    setIsPlaying(true);
    await audioEngineRef.current?.playFrom(
      playheadMs,
      tracks,
      clips,
      resolveAssetBlob,
    );
  }, [isPlaying, playheadMs, tracks, clips, resolveAssetBlob]);

  // Keyboard shortcuts: Tools, Undo/Redo, Copy/Paste, Duplicate, Group, Play/Pause, Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void handleUndo();
        return;
      }
      if ((mod && key === 'y') || (mod && e.shiftKey && key === 'z')) {
        e.preventDefault();
        void handleRedo();
        return;
      }
      if (mod && key === 'c' && wsState) {
        const list = wsState.activeWorkspace === 'reference' ? refObjects : sbObjects;
        const ids = wsState.activeWorkspace === 'reference' ? refSelectedIds : sbSelectedIds;
        const picked = list.filter((o) => ids.includes(o.id));
        if (picked.length > 0) {
          setInternalClipboard(picked);
          setStatusText(`Copied ${picked.length} object(s)`);
        }
        return;
      }
      if (mod && key === 'd' && wsState && services && activeProject) {
        e.preventDefault();
        const isRef = wsState.activeWorkspace === 'reference';
        const list = isRef ? refObjects : sbObjects;
        const ids = isRef ? refSelectedIds : sbSelectedIds;
        const picked = list.filter((o) => ids.includes(o.id));
        if (picked.length > 0) {
          if (isRef) {
            void services.crossWorkspace
              .copyToReference(picked, activeProject.id, { x: 24, y: 24 })
              .then((created) => {
                setRefObjects((prev) => [...prev, ...created]);
                setRefSelectedIds(created.map((c) => c.id));
              });
          } else if (activeFrameId) {
            void services.crossWorkspace
              .copyToStoryboard(picked, activeProject.id, activeFrameId, {
                width: activeProject.canvasWidth,
                height: activeProject.canvasHeight,
              })
              .then((created) => {
                setSbObjects((prev) => [...prev, ...created]);
                setSbSelectedIds(created.map((c) => c.id));
              });
          }
        }
        return;
      }
      if (mod && key === 'g' && wsState) {
        e.preventDefault();
        const ids = wsState.activeWorkspace === 'reference' ? refSelectedIds : sbSelectedIds;
        void mutateSelectedGroup(
          wsState.activeWorkspace,
          ids,
          e.shiftKey ? 'ungroup' : 'group',
        );
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!wsState) return;
        const ids = wsState.activeWorkspace === 'reference' ? refSelectedIds : sbSelectedIds;
        if (ids.length > 0) {
          e.preventDefault();
          void deleteObjectsInWorkspace(wsState.activeWorkspace, ids);
        }
        return;
      }

      if (mod || e.altKey || !wsState) return;

      const setActiveTool = (t: BoardTool) => {
        if (wsState.activeWorkspace === 'reference') setRefTool(t);
        else setSbTool(t);
      };

      if (key === 'v') setActiveTool('select');
      else if (key === 'q') setActiveTool('marquee');
      else if (key === 'h') setActiveTool('pan');
      else if (key === 's') setActiveTool('section');
      else if (key === 'w') setActiveTool('paper');
      else if (key === 'p') setActiveTool('pen');
      else if (key === 'l') setActiveTool('line');
      else if (key === 'a') setActiveTool('arrow');
      else if (key === 'r') setActiveTool('rect');
      else if (key === 'c') setActiveTool('circle');
      else if (key === 't') setActiveTool('text');
      else if (key === 'n') setActiveTool('sticky');
      else if (key === 'g') updateWsState({ snapToGrid: !wsState.snapToGrid });
      else if (key === 'm' && e.shiftKey) updateWsState({ smartGuides: !wsState.smartGuides });
      else if (key === 'm' && !e.shiftKey) {
        const nextMarkers = [
          ...(wsState.markers ?? []),
          {
            id: crypto.randomUUID(),
            timeMs: playheadMs,
            label: `M${(wsState.markers?.length ?? 0) + 1}`,
            color: '#34d399',
          },
        ];
        updateWsState({ markers: nextMarkers });
        setStatusText(`Added marker at ${(playheadMs / 1000).toFixed(1)}s`);
      }
      else if (key === 'i') setPropertiesOpen((v) => !v);
      else if (key === 'f' && wsState.activeWorkspace === 'storyboard') {
        sbBoardRef.current?.zoomToFit();
      } else if (key === 'k') {
        void toggleTimelinePlay();
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        void toggleTimelinePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    wsState,
    services,
    activeProject,
    activeFrameId,
    refObjects,
    sbObjects,
    refSelectedIds,
    sbSelectedIds,
    handleUndo,
    handleRedo,
    deleteObjectsInWorkspace,
    updateWsState,
    toggleTimelinePlay,
    playheadMs,
  ]);

  // Global Paste: External Image OR Internal Cross-Workspace Objects
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      const targetWs = wsState?.activeWorkspace ?? 'reference';
      const pastedText = e.clipboardData?.getData('text/plain')?.trim();
      if (
        pastedText &&
        (pastedText.startsWith('http://') || pastedText.startsWith('https://')) &&
        isVideoLinkProvider(detectLinkProvider(pastedText))
      ) {
        e.preventDefault();
        void handleAddLinkToWorkspace(targetWs, pastedText);
        return;
      }
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void importFileToWorkspace(
                file.name || `screenshot-${Date.now()}.png`,
                file.type,
                file,
                targetWs,
              );
              return;
            }
          }
        }
      }

      if (internalClipboard.length > 0 && services && activeProject) {
        e.preventDefault();
        if (targetWs === 'reference') {
          void services.crossWorkspace
            .copyToReference(internalClipboard, activeProject.id, { x: 140, y: 140 })
            .then((created) => {
              setRefObjects((prev) => [...prev, ...created]);
              setRefSelectedIds(created.map((c) => c.id));
            });
        } else if (activeFrameId) {
          void services.crossWorkspace
            .copyToStoryboard(internalClipboard, activeProject.id, activeFrameId, {
              width: activeProject.canvasWidth,
              height: activeProject.canvasHeight,
            })
            .then((created) => {
              setSbObjects((prev) => [...prev, ...created]);
              setSbSelectedIds(created.map((c) => c.id));
            });
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    wsState,
    internalClipboard,
    services,
    activeProject,
    activeFrameId,
    importFileToWorkspace,
  ]);

  // Audio & Timeline helpers
  const addAudioToTimeline = useCallback(
    async (name: string, mimeType: string, data: Blob | ArrayBuffer) => {
      if (!services || !activeProject) return;
      const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
      let durationMs = 4000;
      try {
        durationMs = await audioEngineRef.current!.measureDurationMs(crypto.randomUUID(), blob);
      } catch {
        // fallback duration
      }

      const asset = await services.assets.importAsset({
        projectId: activeProject.id,
        kind: 'audio',
        name,
        mimeType,
        data: blob,
        durationMs,
      });

      let targetTrack = tracks[0];
      if (!targetTrack) {
        targetTrack = await services.timeline.createTrack(activeProject.id);
        setTracks([targetTrack]);
      }

      const clip = await services.timeline.createClip({
        projectId: activeProject.id,
        trackId: targetTrack.id,
        assetId: asset.id,
        name,
        startTimeMs: playheadMs,
        durationMs,
      });

      setClips((prev) => [...prev, clip]);
      await refreshAssets(services, activeProject.id);
      setStatusText(`Added audio "${name}"`);
    },
    [services, activeProject, tracks, playheadMs, refreshAssets],
  );

  const importOrReuseFolderItem = useCallback(
    async (item: MediaFolderItem): Promise<Asset | null> => {
      if (!services || !activeProject) return null;
      const existing = assets.find(
        (a) => a.name === item.name && a.sizeBytes === item.sizeBytes,
      );
      if (existing) return existing;

      const bridge = getDesktopBridge();
      if (!bridge) return null;
      const file = await bridge.readMediaFolderFile(item.relativePath);
      const blob = new Blob([file.data], { type: file.mimeType });
      const dims = item.kind === 'image' ? await readImageDimensions(blob) : undefined;
      let durationMs: number | undefined;
      if (item.kind === 'audio' || item.kind === 'video') {
        try {
          durationMs = await audioEngineRef.current?.measureDurationMs(
            crypto.randomUUID(),
            blob,
          );
        } catch {
          if (item.kind === 'video') {
            durationMs = await new Promise<number>((resolve) => {
              const url = URL.createObjectURL(blob);
              const vid = document.createElement('video');
              vid.preload = 'metadata';
              vid.onloadedmetadata = () => {
                URL.revokeObjectURL(url);
                resolve(
                  Number.isFinite(vid.duration) && vid.duration > 0
                    ? Math.round(vid.duration * 1000)
                    : 4000,
                );
              };
              vid.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(4000);
              };
              vid.src = url;
            });
          } else {
            durationMs = 4000;
          }
        }
      }
      const created = await services.assets.importAsset({
        projectId: activeProject.id,
        kind: item.kind,
        name: item.name,
        mimeType: file.mimeType,
        data: blob,
        width: dims?.width,
        height: dims?.height,
        durationMs,
      });
      await refreshAssets(services, activeProject.id);
      return created;
    },
    [services, activeProject, assets, refreshAssets],
  );

  const placeMediaBinItem = useCallback(
    async (
      payload: MediaBinDragPayload,
      target: 'reference' | 'storyboard' | 'timeline',
    ) => {
      if (!services || !activeProject) return;
      const asset =
        payload.source === 'asset'
          ? payload.asset
          : await importOrReuseFolderItem(payload.item);
      if (!asset) return;

      if (target === 'timeline') {
        if (asset.kind !== 'audio' && asset.kind !== 'video') {
          setStatusText('Only audio or video files can be placed on the Timeline');
          return;
        }
        let targetTrack = tracks[0];
        if (!targetTrack) {
          targetTrack = await services.timeline.createTrack(activeProject.id);
          setTracks([targetTrack]);
        }
        const clip = await services.timeline.createClip({
          projectId: activeProject.id,
          trackId: targetTrack.id,
          assetId: asset.id,
          name: asset.name,
          startTimeMs: playheadMs,
          durationMs: asset.durationMs ?? 4000,
        });
        setClips((prev) => [...prev, clip]);
        await refreshAssets(services, activeProject.id);
        setStatusText(`Added "${asset.name}" to Timeline`);
        return;
      }

      if (target === 'storyboard' && asset.kind === 'audio') {
        setStatusText('Audio files go to Timeline or Reference Board');
        return;
      }

      await placeAssetInWorkspace(asset, target);
      setStatusText(`Placed "${asset.name}" into ${target}`);
    },
    [
      services,
      activeProject,
      importOrReuseFolderItem,
      tracks,
      playheadMs,
      refreshAssets,
      placeAssetInWorkspace,
    ],
  );

  const resolveAssetUrl = useCallback(
    async (assetId: string) => {
      if (!services) return null;
      const asset = await services.assets.getAsset(assetId);
      if (!asset) return null;
      return services.assets.getAssetObjectUrl(asset);
    },
    [services],
  );

  const frameSpans = useMemo(
    () => (services ? services.timeline.computeFrameSpans(frames) : []),
    [services, frames],
  );

  const totalDurationMs = useMemo(
    () => (services ? services.timeline.computeTotalDurationMs(frames, clips) : 1000),
    [services, frames, clips],
  );

  useEffect(() => {
    if (!isPlaying || !services) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTs;
      lastTs = now;
      setPlayheadMs((prev) => {
        const next = prev + delta;
        if (next >= totalDurationMs) {
          audioEngineRef.current?.stop();
          setIsPlaying(false);
          return 0;
        }
        const target = services.timeline.findFrameAtTime(frameSpans, next);
        if (target && target.id !== activeFrameId) {
          void handleSelectFrame(target.id);
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, services, totalDurationMs, frameSpans, activeFrameId, handleSelectFrame]);

  if (!services || !activeProject || !wsState) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#0f1115] text-zinc-300 text-sm">
        {statusText}
      </div>
    );
  }

  const isDesktop = services.storage.capabilities.runtime === 'electron';
  const mode: WorkspaceMode = wsState.displayMode;
  const showRef = mode === 'dual' || mode === 'reference';
  const showSb = mode === 'dual' || mode === 'storyboard';
  const activeWs = wsState.activeWorkspace;
  const activeSelectedObjects =
    activeWs === 'reference'
      ? refObjects.filter((o) => refSelectedIds.includes(o.id))
      : sbObjects.filter((o) => sbSelectedIds.includes(o.id));
  const showPropertiesPanel = propertiesOpen;

  return (
    <div
      className="h-screen w-screen flex flex-col bg-[#0f1115] text-zinc-100 overflow-hidden"
      onClick={() => contextMenu && setContextMenu(null)}
    >
      {/* Hidden Browser File Inputs */}
      <input
        ref={refMediaInputRef}
        type="file"
        accept="image/*,video/*,audio/*,.pdf,.txt,.md"
        multiple
        className="hidden"
        onChange={async (e) => {
          for (const f of Array.from(e.target.files ?? [])) {
            await importFileToWorkspace(
              f.name,
              f.type || 'application/octet-stream',
              f,
              'reference',
            );
          }
          e.target.value = '';
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          for (const f of Array.from(e.target.files ?? [])) {
            await importFileToWorkspace(f.name, f.type || 'image/png', f, 'storyboard');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          for (const f of Array.from(e.target.files ?? [])) {
            await addAudioToTimeline(f.name, f.type || 'audio/mpeg', f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={bundleInputRef}
        type="file"
        accept=".bunboard,.zip"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const imported = await services.exportImport.importProjectBundle(file);
          setProjects(await services.projects.listProjects());
          await loadProjectData(services, imported);
          setStatusText(`Imported "${imported.name}"`);
          e.target.value = '';
        }}
      />

      {/* Global Top Bar */}
      <header className="h-11 px-3 border-b border-zinc-800 bg-[#141821] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-bold tracking-tight text-indigo-400 text-sm">Bunboard</span>
          <select
            value={activeProject.id}
            onChange={async (e) => {
              const p = projects.find((item) => item.id === e.target.value);
              if (p) await loadProjectData(services, p);
            }}
            className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100"
            aria-label="Select Project"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setPromptConfig({
                title: 'New Project',
                confirmLabel: 'Create',
                fields: [
                  {
                    key: 'name',
                    label: 'Project name',
                    defaultValue: `Project ${projects.length + 1}`,
                  },
                ],
                onConfirm: async (values) => {
                  const name = values.name?.trim();
                  if (!name) return;
                  const created = await services.projects.createProject({ name });
                  setProjects(await services.projects.listProjects());
                  await loadProjectData(services, created.project);
                },
              });
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        {/* Workspace Display Modes */}
        <div className="flex items-center gap-1 bg-zinc-900/90 p-0.5 rounded border border-zinc-800">
          {(
            [
              { id: 'reference', label: 'Reference', icon: PanelLeft },
              { id: 'dual', label: 'Dual View', icon: Columns2 },
              { id: 'storyboard', label: 'Storyboard', icon: PanelRight },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateWsState({ displayMode: m.id })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition ${
                  mode === m.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {m.label}
              </button>
            );
          })}
          {mode === 'dual' && (
            <button
              type="button"
              onClick={() =>
                persistWorkspaceState({
                  ...createDefaultWorkspaceState(activeProject.id),
                  displayMode: 'dual',
                })
              }
              className="p-1 rounded text-zinc-400 hover:text-zinc-200"
              title="Reset Dual Layout"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Project / Asset / Backup Actions */}
        <div className="flex items-center gap-1.5">
          {/* Canvas / Frame Size Presets (1920x1080, 1280x720, etc.) */}
          <div
            className="hidden lg:flex items-center gap-1 bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[11px]"
            title="Frame / Border Resolution"
          >
            <select
              aria-label="Frame Size Preset"
              value={`${activeProject.canvasWidth}x${activeProject.canvasHeight}`}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'custom') {
                  setPromptConfig({
                    title: 'Custom Frame Size',
                    confirmLabel: 'Apply',
                    fields: [
                      {
                        key: 'width',
                        label: 'Frame Width (px)',
                        defaultValue: String(activeProject.canvasWidth),
                        type: 'number',
                      },
                      {
                        key: 'height',
                        label: 'Frame Height (px)',
                        defaultValue: String(activeProject.canvasHeight),
                        type: 'number',
                      },
                    ],
                    onConfirm: (values) => {
                      const w = Number(values.width);
                      const h = Number(values.height);
                      if (w > 0 && h > 0) void handleUpdateFrameSize(w, h);
                    },
                  });
                  return;
                }
                const [w, h] = val.split('x').map(Number);
                if (w && h) void handleUpdateFrameSize(w, h);
              }}
              className="bg-transparent text-zinc-200 focus:outline-none cursor-pointer"
            >
              <option value="1920x1080" className="bg-zinc-900">1920×1080 (FHD)</option>
              <option value="1280x720" className="bg-zinc-900">1280×720 (HD)</option>
              <option value="1080x1920" className="bg-zinc-900">1080×1920 (9:16)</option>
              <option value="1080x1080" className="bg-zinc-900">1080×1080 (1:1)</option>
              <option value="2560x1440" className="bg-zinc-900">2560×1440 (2K)</option>
              {![
                '1920x1080',
                '1280x720',
                '1080x1920',
                '1080x1080',
                '2560x1440',
              ].includes(`${activeProject.canvasWidth}x${activeProject.canvasHeight}`) && (
                <option
                  value={`${activeProject.canvasWidth}x${activeProject.canvasHeight}`}
                  className="bg-zinc-900"
                >
                  {activeProject.canvasWidth}×{activeProject.canvasHeight}
                </option>
              )}
              <option value="custom" className="bg-zinc-900">Custom...</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => setShowMediaBin((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition ${
              showMediaBin
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
            }`}
            title="Toggle Premiere-style Media Bin"
          >
            <Film className="w-3.5 h-3.5" />
            Media Bin
          </button>
          <button
            type="button"
            onClick={() => setShowAssetManager(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
          >
            <Package className="w-3.5 h-3.5 text-sky-400" />
            Assets ({assets.length})
          </button>
          <button
            type="button"
            onClick={async () => {
              const bridge = getDesktopBridge();
              if (bridge) {
                const img = await bridge.readClipboardImage();
                if (img) {
                  await importFileToWorkspace(
                    img.name,
                    img.mimeType,
                    img.data,
                    wsState.activeWorkspace,
                  );
                }
                return;
              }
              if (navigator.clipboard?.read) {
                try {
                  const items = await navigator.clipboard.read();
                  for (const item of items) {
                    const imgType = item.types.find((t) => t.startsWith('image/'));
                    if (imgType) {
                      const blob = await item.getType(imgType);
                      await importFileToWorkspace(
                        `clipboard-${Date.now()}.png`,
                        imgType,
                        blob,
                        wsState.activeWorkspace,
                      );
                      return;
                    }
                  }
                } catch {
                  setStatusText('Use Ctrl+V to paste screenshot');
                }
              }
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
            title="Paste Screenshot (Ctrl+V)"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-amber-400" />
            Paste
          </button>
          <button
            type="button"
            onClick={async () => {
              const { fileName, blob } = await services.exportImport.exportProjectBundle(
                activeProject.id,
              );
              const bridge = getDesktopBridge();
              if (bridge) {
                await bridge.saveProjectBundle(fileName, await blob.arrayBuffer());
                return;
              }
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = fileName;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={async () => {
              const bridge = getDesktopBridge();
              if (bridge) {
                const file = await bridge.openProjectBundle();
                if (!file) return;
                const imported = await services.exportImport.importProjectBundle(file.data);
                setProjects(await services.projects.listProjects());
                await loadProjectData(services, imported);
                return;
              }
              bundleInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            type="button"
            onClick={async () => {
              const rec = await services.autosave.createManualBackup(
                activeProject.id,
                'Manual Snapshot',
              );
              setBackups((prev) => [rec, ...prev]);
              setStatusText('Backup saved');
            }}
            className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
            title="Save Backup"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowBackups((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
            title="Backups"
          >
            <History className="w-3.5 h-3.5" />
            {backups.length}
          </button>
          {services.storage.capabilities.supportsProjectFolders && (
            <>
              <button
                type="button"
                onClick={async () => {
                  const bridge = getDesktopBridge();
                  if (!bridge) return;
                  const folder = await bridge.selectProjectFolder();
                  if (folder) {
                    setProjectFolder(folder);
                    const list = await services.projects.listProjects();
                    setProjects(list);
                    if (list[0]) await loadProjectData(services, list[0]);
                    await refreshMediaBin();
                    setStatusText(`Opened profile folder "${folder}"`);
                  }
                }}
                className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
                title={projectFolder ?? 'Open Profile Folder'}
              >
                <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  const bridge = getDesktopBridge();
                  if (!bridge) return;
                  const folder = await bridge.saveProfileAs(activeProject.name);
                  if (folder) {
                    setProjectFolder(folder);
                    const list = await services.projects.listProjects();
                    setProjects(list);
                    if (list[0]) await loadProjectData(services, list[0]);
                    await refreshMediaBin();
                    setStatusText(`Saved profile folder to "${folder}"`);
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs"
                title="Profile Save As (Create dedicated project folder with media/)"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                Save As
              </button>
            </>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
              isDesktop
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300'
            }`}
          >
            {isDesktop ? <Monitor className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
            {isDesktop ? 'Electron' : 'Web'}
          </span>
        </div>
      </header>

      {showBackups && (
        <div className="bg-[#171b24] border-b border-zinc-800 px-4 py-1.5 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 overflow-x-auto">
            <span className="font-semibold text-zinc-300">Backups:</span>
            {backups.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={async () => {
                  const restored = await services.autosave.restoreBackup(b.id);
                  await loadProjectData(services, restored);
                  setShowBackups(false);
                }}
                className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-indigo-600 text-zinc-200 shrink-0"
              >
                {b.label} ({new Date(b.createdAt).toLocaleTimeString()})
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowBackups(false)}
            className="text-zinc-400 hover:text-zinc-200"
          >
            Close
          </button>
        </div>
      )}

      {/* Dual Workspace Split Container + Media Bin + Properties Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <MediaBinPanel
          isOpen={showMediaBin}
          isDesktop={isDesktop}
          projectFolder={projectFolder}
          mediaFolders={mediaFolders}
          mediaItems={mediaItems}
          assets={assets}
          usageCounts={assetUsage}
          onClose={() => setShowMediaBin(false)}
          onRefresh={() => void refreshMediaBin()}
          onOpenMediaFolder={(subpath) => {
            const bridge = getDesktopBridge();
            if (bridge) void bridge.openMediaFolder(subpath);
          }}
          onCreateBin={(binPath) => {
            const bridge = getDesktopBridge();
            if (bridge) {
              void bridge.createMediaSubfolder(binPath).then(() => refreshMediaBin());
            }
          }}
          onImportToMediaFolder={(targetSubfolder) => {
            const bridge = getDesktopBridge();
            if (bridge) {
              void bridge
                .importFilesToMediaFolder(targetSubfolder)
                .then((added) => {
                  if (added.length > 0) {
                    setStatusText(`Added ${added.length} file(s) to media folder`);
                    void refreshMediaBin();
                  }
                });
            }
          }}
          onWebImportFiles={async (fileList) => {
            for (const f of Array.from(fileList)) {
              if (f.type.startsWith('audio/')) {
                await addAudioToTimeline(f.name, f.type || 'audio/mpeg', f);
              } else {
                await importFileToWorkspace(
                  f.name,
                  f.type || 'image/png',
                  f,
                  wsState.activeWorkspace,
                );
              }
            }
          }}
          onPlaceFolderItem={(item, target) =>
            void placeMediaBinItem({ source: 'folder', item }, target)
          }
          onPlaceAsset={(asset, target) =>
            void placeMediaBinItem({ source: 'asset', asset }, target)
          }
          onStartMediaDrag={(payload) => setMediaBinDrag(payload)}
          onEndMediaDrag={() => setMediaBinDrag(null)}
          readMediaFolderFile={
            isDesktop
              ? (relPath) => getDesktopBridge()!.readMediaFolderFile(relPath)
              : undefined
          }
          resolveAssetUrl={resolveAssetUrl}
        />
        <div ref={splitContainerRef} className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {/* LEFT: Reference Workspace */}
          {showRef && (
            <div
              style={{
                width: mode === 'dual' ? `calc(${wsState.dividerRatio * 100}% - 3px)` : '100%',
              }}
              onMouseDown={() => updateWsState({ activeWorkspace: 'reference' })}
              onDragOver={(e) => {
                if (mediaBinDrag) e.preventDefault();
              }}
              onDrop={(e) => {
                if (mediaBinDrag) {
                  e.preventDefault();
                  void placeMediaBinItem(mediaBinDrag, 'reference');
                  setMediaBinDrag(null);
                }
              }}
              className={`h-full flex flex-col min-w-0 shrink-0 ${
                wsState.activeWorkspace === 'reference' && mode === 'dual'
                  ? 'ring-1 ring-inset ring-amber-500/30'
                  : ''
              } ${mediaBinDrag ? 'ring-2 ring-inset ring-amber-400/50' : ''}`}
            >
            <ReferenceWorkspacePane
              projectId={activeProject.id}
              objects={refObjects}
              selectedIds={refSelectedIds}
              tool={refTool}
              strokeColor={strokeColor}
              strokeWidth={strokeWidth}
              viewport={wsState.referenceViewport}
              snapToGrid={wsState.snapToGrid}
              smartGuides={wsState.smartGuides}
              showFrameBorder={showRefFrameBorder}
              frameWidth={activeProject.canvasWidth}
              frameHeight={activeProject.canvasHeight}
              showProperties={propertiesOpen}
              isDropTargetActive={crossDragSource === 'storyboard'}
              onToolChange={setRefTool}
              onStrokeColorChange={setStrokeColor}
              onStrokeWidthChange={setStrokeWidth}
              onUndo={() => void handleUndo()}
              onRedo={() => void handleRedo()}
              onViewportChange={(vp: WorkspaceViewport) =>
                updateWsState({ referenceViewport: vp })
              }
              onToggleSnapToGrid={() => updateWsState({ snapToGrid: !wsState.snapToGrid })}
              onToggleSmartGuides={() =>
                updateWsState({ smartGuides: !wsState.smartGuides })
              }
              onToggleFrameBorder={() => setShowRefFrameBorder((v) => !v)}
              onFrameResize={(w, h) => void handleUpdateFrameSize(w, h)}
              onToggleProperties={() => setPropertiesOpen((v) => !v)}
              onSelectIds={setRefSelectedIds}
              onSaveObject={(obj) => void handleSaveRefObject(obj)}
              onSaveObjectsBatch={(objs) => void handleSaveRefBatch(objs)}
              onDeleteSelected={() =>
                void deleteObjectsInWorkspace('reference', refSelectedIds)
              }
              onGroupSelected={() =>
                void mutateSelectedGroup('reference', refSelectedIds, 'group')
              }
              onUngroupSelected={() =>
                void mutateSelectedGroup('reference', refSelectedIds, 'ungroup')
              }
              onBringToFront={() =>
                void mutateSelectedGroup('reference', refSelectedIds, 'front')
              }
              onSendToBack={() =>
                void mutateSelectedGroup('reference', refSelectedIds, 'back')
              }
              onImportMediaClick={() => refMediaInputRef.current?.click()}
              onAddLinkClick={() => void handleAddLinkToWorkspace('reference')}
              onCopyToStoryboard={() => void transferRefToStoryboard('copy')}
              onStartCrossDrag={() => setCrossDragSource('reference')}
              onEndCrossDrag={() => setCrossDragSource(null)}
              onDropFromStoryboard={() => {
                void transferSbToReference('copy');
                setCrossDragSource(null);
              }}
              onContextMenu={(e) =>
                setContextMenu({
                  workspace: 'reference',
                  clientX: e.clientX,
                  clientY: e.clientY,
                  objectIds: e.objectIds,
                })
              }
              resolveImageUrl={resolveAssetUrl}
            />
          </div>
        )}

        {/* Draggable Divider */}
        {mode === 'dual' && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              isResizingDividerRef.current = true;
              setIsResizingDivider(true);
            }}
            className={`w-1.5 cursor-col-resize transition-colors shrink-0 ${
              isResizingDivider ? 'bg-indigo-500' : 'bg-zinc-800 hover:bg-indigo-500'
            }`}
            title="Drag to resize workspaces"
          />
        )}

        {/* RIGHT: Storyboard Workspace */}
        {showSb && (
          <div
            onMouseDown={() => updateWsState({ activeWorkspace: 'storyboard' })}
            className={`flex-1 h-full flex flex-col min-w-0 ${
              wsState.activeWorkspace === 'storyboard' && mode === 'dual'
                ? 'ring-1 ring-inset ring-indigo-500/30'
                : ''
            }`}
          >
            <div className="flex-1 flex min-h-0">
              <StoryboardSidebar
                sequences={sequences}
                activeSequenceId={activeSequenceId}
                scenes={scenes}
                activeSceneId={activeSceneId}
                frames={frames}
                activeFrameId={activeFrameId}
                selectedFrameIds={selectedFrameIds}
                isCrossDragActive={crossDragSource === 'reference'}
                onSelectSequence={async (seqId) => {
                  setActiveSequenceId(seqId);
                  updateWsState({ selectedSequenceId: seqId });
                }}
                onCreateSequence={async () => {
                  const seq = await services.storyboard.createSequence(activeProject.id);
                  setSequences((prev) => [...prev, seq]);
                  setActiveSequenceId(seq.id);
                }}
                onSelectScene={(id) => void handleSelectScene(id)}
                onCreateScene={async () => {
                  const scene = await services.storyboard.createScene(
                    activeProject.id,
                    undefined,
                    activeSequenceId ?? undefined,
                  );
                  const frame = await services.storyboard.createFrame(
                    activeProject.id,
                    scene.id,
                  );
                  setScenes((prev) => [...prev, scene]);
                  setActiveSceneId(scene.id);
                  setFrames([frame]);
                  setActiveFrameId(frame.id);
                  setSelectedFrameIds([frame.id]);
                  setSbObjects([]);
                }}
                onUpdateScene={async (scene, patch) => {
                  const saved = await services.storyboard.updateScene(scene, patch);
                  setScenes((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
                }}
                onSelectFrame={(id, multi) => void handleSelectFrame(id, multi)}
                onCreateFrame={async () => {
                  if (!activeSceneId) return;
                  const frame = await services.storyboard.createFrame(
                    activeProject.id,
                    activeSceneId,
                  );
                  setFrames((prev) => [...prev, frame]);
                  setActiveFrameId(frame.id);
                  setSelectedFrameIds([frame.id]);
                  setSbObjects([]);
                }}
                onDuplicateFrame={async (frame) => {
                  const dup = await services.storyboard.duplicateFrame(frame);
                  setFrames((prev) => [...prev, dup]);
                  await handleSelectFrame(dup.id);
                }}
                onDeleteFrame={async (frameId) => {
                  if (frames.length <= 1) return;
                  await services.storyboard.deleteFrame(frameId);
                  const next = frames.filter((f) => f.id !== frameId);
                  setFrames(next);
                  if (activeFrameId === frameId && next[0]) {
                    await handleSelectFrame(next[0].id);
                  }
                }}
                onMoveFrame={async (frameId, dir) => {
                  const idx = frames.findIndex((f) => f.id === frameId);
                  if (idx < 0) return;
                  const targetIdx = idx + dir;
                  if (targetIdx < 0 || targetIdx >= frames.length) return;
                  const copy = [...frames];
                  const [item] = copy.splice(idx, 1);
                  copy.splice(targetIdx, 0, item);
                  setFrames(await services.storyboard.reorderFrames(copy));
                }}
                onUpdateFrameDuration={async (frame, durationMs) => {
                  const saved = await services.storyboard.updateFrame(frame, { durationMs });
                  setFrames((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
                }}
                onDropToFrame={(frameId) => {
                  void transferRefToStoryboard('copy', [frameId]);
                  setCrossDragSource(null);
                }}
              />

              {/* Storyboard Canvas Area */}
              <div
                className={`flex-1 flex flex-col min-w-0 ${
                  crossDragSource === 'reference' || mediaBinDrag
                    ? 'ring-2 ring-inset ring-emerald-400'
                    : ''
                }`}
                onDragOver={(e) => {
                  if (crossDragSource === 'reference' || mediaBinDrag) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (mediaBinDrag) {
                    e.preventDefault();
                    void placeMediaBinItem(mediaBinDrag, 'storyboard');
                    setMediaBinDrag(null);
                    return;
                  }
                  if (crossDragSource === 'reference') {
                    e.preventDefault();
                    void transferRefToStoryboard('copy');
                    setCrossDragSource(null);
                  }
                }}
              >
                {/* Storyboard Options Bar (Adobe Control Bar) */}
                <WorkspaceOptionsBar
                  workspace="storyboard"
                  strokeColor={strokeColor}
                  strokeWidth={strokeWidth}
                  selectedCount={sbSelectedIds.length}
                  zoom={wsState.storyboardViewport.zoom}
                  snapToGrid={wsState.snapToGrid}
                  smartGuides={wsState.smartGuides}
                  showProperties={propertiesOpen}
                  onStrokeColorChange={setStrokeColor}
                  onStrokeWidthChange={setStrokeWidth}
                  onUndo={() => void handleUndo()}
                  onRedo={() => void handleRedo()}
                  onTransferSelected={() => void transferSbToReference('copy')}
                  onStartCrossDrag={() => setCrossDragSource('storyboard')}
                  onEndCrossDrag={() => setCrossDragSource(null)}
                  onGroupSelected={() =>
                    void mutateSelectedGroup('storyboard', sbSelectedIds, 'group')
                  }
                  onUngroupSelected={() =>
                    void mutateSelectedGroup('storyboard', sbSelectedIds, 'ungroup')
                  }
                  onBringToFront={() =>
                    void mutateSelectedGroup('storyboard', sbSelectedIds, 'front')
                  }
                  onSendToBack={() =>
                    void mutateSelectedGroup('storyboard', sbSelectedIds, 'back')
                  }
                  onDeleteSelected={() =>
                    void deleteObjectsInWorkspace('storyboard', sbSelectedIds)
                  }
                  onToggleSnapToGrid={() => updateWsState({ snapToGrid: !wsState.snapToGrid })}
                  onToggleSmartGuides={() => updateWsState({ smartGuides: !wsState.smartGuides })}
                  onZoomToFit={() => sbBoardRef.current?.zoomToFit()}
                  onToggleProperties={() => setPropertiesOpen((v) => !v)}
                />

                {/* Left Vertical Tool Dock + Storyboard Canvas */}
                <div className="flex-1 flex min-h-0 relative">
                  <AdobeToolDock
                    accent="indigo"
                    tool={sbTool}
                    strokeColor={strokeColor}
                    strokeWidth={strokeWidth}
                    onToolChange={setSbTool}
                    onStrokeColorChange={setStrokeColor}
                    onImportMediaClick={() => imageInputRef.current?.click()}
                    onAddLinkClick={() => void handleAddLinkToWorkspace('storyboard')}
                    onImportAudioClick={() => audioInputRef.current?.click()}
                  />

                  {activeFrameId ? (
                    <CanvasBoard
                      ref={sbBoardRef}
                      mode="frame"
                      projectId={activeProject.id}
                      frameId={activeFrameId}
                      frameWidth={activeProject.canvasWidth}
                      frameHeight={activeProject.canvasHeight}
                      frameBackground={
                        frames.find((f) => f.id === activeFrameId)?.backgroundColor ?? '#181b22'
                      }
                      onFrameResize={(w, h) => void handleUpdateFrameSize(w, h)}
                      objects={sbObjects}
                      selectedIds={sbSelectedIds}
                      tool={sbTool}
                      strokeColor={strokeColor}
                      strokeWidth={strokeWidth}
                      viewport={wsState.storyboardViewport}
                      snapToGrid={wsState.snapToGrid}
                      smartGuides={wsState.smartGuides}
                      onViewportChange={(vp) => updateWsState({ storyboardViewport: vp })}
                      onSelectIds={setSbSelectedIds}
                      onSaveObject={(obj) => void handleSaveSbObject(obj)}
                      onSaveObjectsBatch={(objs) => void handleSaveSbBatch(objs)}
                      onContextMenu={(e) =>
                        setContextMenu({
                          workspace: 'storyboard',
                          clientX: e.clientX,
                          clientY: e.clientY,
                          objectIds: e.objectIds,
                        })
                      }
                      resolveImageUrl={resolveAssetUrl}
                    />
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                      Create or select a Shot to edit.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Storyboard Timeline */}
            <div
              onDragOver={(e) => {
                if (mediaBinDrag) e.preventDefault();
              }}
              onDrop={(e) => {
                if (mediaBinDrag) {
                  e.preventDefault();
                  void placeMediaBinItem(mediaBinDrag, 'timeline');
                  setMediaBinDrag(null);
                }
              }}
              className={mediaBinDrag ? 'ring-2 ring-inset ring-emerald-400/60' : ''}
            >
            <TimelinePanel
              frames={frames}
              frameSpans={frameSpans}
              activeFrameId={activeFrameId}
              tracks={tracks}
              clips={clips}
              markers={wsState.markers ?? []}
              playheadMs={playheadMs}
              totalDurationMs={totalDurationMs}
              isPlaying={isPlaying}
              timelineZoom={wsState.timelineZoom}
              onTimelineZoomChange={(z) => updateWsState({ timelineZoom: z })}
              onAddMarker={(timeMs, label) => {
                const current = wsState.markers ?? [];
                const next = [
                  ...current,
                  {
                    id: crypto.randomUUID(),
                    timeMs: Math.max(0, Math.round(timeMs)),
                    label: label ?? `M${current.length + 1}`,
                    color: '#34d399',
                  },
                ];
                updateWsState({ markers: next });
                setStatusText(`Added marker at ${(timeMs / 1000).toFixed(1)}s`);
              }}
              onUpdateMarker={(marker, patch) => {
                const next = (wsState.markers ?? []).map((m) =>
                  m.id === marker.id ? { ...m, ...patch } : m,
                );
                updateWsState({ markers: next });
              }}
              onDeleteMarker={(markerId) => {
                const next = (wsState.markers ?? []).filter((m) => m.id !== markerId);
                updateWsState({ markers: next });
              }}
              onTogglePlay={() => void toggleTimelinePlay()}
              onStop={() => {
                audioEngineRef.current?.stop();
                setIsPlaying(false);
                setPlayheadMs(0);
                if (frames[0]) void handleSelectFrame(frames[0].id);
              }}
              onSeek={(ms) => {
                setPlayheadMs(ms);
                const target = services.timeline.findFrameAtTime(frameSpans, ms);
                if (target && target.id !== activeFrameId) void handleSelectFrame(target.id);
                if (isPlaying) {
                  void audioEngineRef.current?.playFrom(ms, tracks, clips, resolveAssetBlob);
                }
              }}
              onSelectFrame={(id) => void handleSelectFrame(id)}
              onReorderFrames={async (orderedIds) => {
                const map = new Map(frames.map((f) => [f.id, f]));
                const ordered = orderedIds
                  .map((id) => map.get(id))
                  .filter((f): f is Frame => Boolean(f));
                if (ordered.length === frames.length) {
                  setFrames(await services.storyboard.reorderFrames(ordered));
                }
              }}
              onUpdateFrameDuration={async (frame, durationMs) => {
                const saved = await services.storyboard.updateFrame(frame, { durationMs });
                setFrames((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
              }}
              onCreateTrack={async () => {
                const track = await services.timeline.createTrack(activeProject.id);
                setTracks((prev) => [...prev, track]);
              }}
              onToggleTrackMute={async (track) => {
                const saved = await services.timeline.updateTrack(track, {
                  muted: !track.muted,
                });
                setTracks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
              }}
              onToggleTrackSolo={async (track) => {
                const saved = await services.timeline.updateTrack(track, {
                  solo: !track.solo,
                });
                setTracks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
              }}
              onDeleteClip={async (clipId) => {
                await services.timeline.deleteClip(clipId);
                setClips((prev) => prev.filter((c) => c.id !== clipId));
                await refreshAssets(services, activeProject.id);
              }}
              onNudgeClip={async (clip, deltaMs) => {
                const saved = await services.timeline.updateClip(clip, {
                  startTimeMs: Math.max(0, clip.startTimeMs + deltaMs),
                });
                setClips((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
              }}
              onUpdateClip={async (clip, patch) => {
                const saved = await services.timeline.updateClip(clip, patch);
                setClips((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
              }}
              resolveAudioUrl={resolveAssetUrl}
            />
            </div>
          </div>
        )}
        </div>

        {/* Properties & Reset Inspector Sidebar */}
        {showPropertiesPanel && (
          <PropertiesInspector
            workspaceLabel={activeWs === 'reference' ? 'Reference' : 'Storyboard'}
            activeTool={activeWs === 'reference' ? refTool : sbTool}
            strokeColor={strokeColor}
            strokeWidth={strokeWidth}
            snapToGrid={wsState.snapToGrid}
            smartGuides={wsState.smartGuides}
            selectedObjects={activeSelectedObjects}
            onStrokeColorChange={setStrokeColor}
            onStrokeWidthChange={setStrokeWidth}
            onToggleSnapToGrid={() => updateWsState({ snapToGrid: !wsState.snapToGrid })}
            onToggleSmartGuides={() => updateWsState({ smartGuides: !wsState.smartGuides })}
            onCreateSketchPaper={(w, h) => {
              const targetList = activeWs === 'reference' ? refObjects : sbObjects;
              const minZ = targetList.reduce((acc, o) => Math.min(acc, o.zIndex), 0);
              const paperCount = targetList.filter(
                (o) => o.type === 'section' && o.variant === 'paper',
              ).length;
              const timestamp = nowIso();
              const paperObj = {
                id: crypto.randomUUID(),
                projectId: activeProject.id,
                frameId: activeWs === 'reference' ? 'reference' : (activeFrameId ?? 'frame'),
                type: 'section' as const,
                variant: 'paper' as const,
                title: `Sketch ${paperCount + 1}`,
                x: 120 + (paperCount % 4) * 30,
                y: 100 + (paperCount % 4) * 30,
                width: w,
                height: h,
                fill: '#faf9f5',
                stroke: '#94a3b8',
                strokeWidth: 1.5,
                rotation: 0,
                scaleX: 1,
                scaleY: 1,
                opacity: 1,
                zIndex: minZ - 1,
                locked: false,
                visible: true,
                createdAt: timestamp,
                updatedAt: timestamp,
                sync: createSyncMeta(),
              };
              if (activeWs === 'reference') {
                void handleSaveRefObject(paperObj);
                setRefSelectedIds([paperObj.id]);
              } else if (activeFrameId) {
                void handleSaveSbObject(paperObj);
                setSbSelectedIds([paperObj.id]);
              }
              setStatusText(`Inserted Sketch Paper (${w}×${h})`);
            }}
            onUpdateObject={(obj) => {
              if (activeWs === 'reference') void handleSaveRefObject(obj);
              else void handleSaveSbObject(obj);
            }}
            onUpdateBatch={(objs) => {
              if (activeWs === 'reference') void handleSaveRefBatch(objs);
              else void handleSaveSbBatch(objs);
            }}
            onResetObjects={(objs, resetMode) =>
              void handleResetObjects(activeWs, objs, resetMode)
            }
            onClose={() => setPropertiesOpen(false)}
          />
        )}
      </div>

      {/* Transparent drag overlay so iframes/canvases don't steal mousemove during divider resize */}
      {isResizingDivider && (
        <div className="fixed inset-0 z-50 cursor-col-resize select-none" />
      )}

      {/* Right-Click Context Menu */}
      {contextMenu && contextMenu.objectIds.length > 0 && (
        <div
          style={{ left: contextMenu.clientX, top: contextMenu.clientY }}
          className="fixed z-50 w-52 rounded-md border border-zinc-700 bg-[#181c26] shadow-2xl py-1 text-xs text-zinc-200"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.workspace === 'reference' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void transferRefToStoryboard('copy');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-indigo-600/30 flex items-center gap-2"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-indigo-400" />
                Copy to Active Frame
              </button>
              <button
                type="button"
                onClick={() => {
                  void transferRefToStoryboard('move');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-indigo-600/30 flex items-center gap-2"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
                Move to Active Frame
              </button>
              {selectedFrameIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    void transferRefToStoryboard('duplicate', selectedFrameIds);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-indigo-600/30 flex items-center gap-2"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-amber-400" />
                  Duplicate to {selectedFrameIds.length} Frames
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  void transferSbToReference('copy');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-amber-500/20"
              >
                Copy to Reference Board
              </button>
              <button
                type="button"
                onClick={() => {
                  void transferSbToReference('move');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-amber-500/20"
              >
                Move to Reference Board
              </button>
            </>
          )}
          <div className="my-1 border-t border-zinc-800" />
          <button
            type="button"
            onClick={() => {
              void mutateSelectedGroup(
                contextMenu.workspace,
                contextMenu.objectIds,
                'group',
              );
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-zinc-800"
          >
            Group Selected
          </button>
          <button
            type="button"
            onClick={() => {
              void mutateSelectedGroup(
                contextMenu.workspace,
                contextMenu.objectIds,
                'front',
              );
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-zinc-800"
          >
            Bring to Front
          </button>
          <button
            type="button"
            onClick={() => {
              void mutateSelectedGroup(
                contextMenu.workspace,
                contextMenu.objectIds,
                'back',
              );
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-zinc-800"
          >
            Send to Back
          </button>
          <button
            type="button"
            onClick={() => {
              void mutateSelectedGroup(
                contextMenu.workspace,
                contextMenu.objectIds,
                'lock',
              );
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-zinc-800"
          >
            Toggle Lock
          </button>
          <button
            type="button"
            onClick={() => {
              const list = contextMenu.workspace === 'reference' ? refObjects : sbObjects;
              const targets = list.filter((o) => contextMenu.objectIds.includes(o.id));
              void handleResetObjects(contextMenu.workspace, targets, 'transform');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-zinc-800 text-indigo-300"
          >
            Reset Transform
          </button>
          <div className="my-1 border-t border-zinc-800" />
          <button
            type="button"
            onClick={() => {
              void deleteObjectsInWorkspace(
                contextMenu.workspace,
                contextMenu.objectIds,
              );
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-rose-400 hover:bg-rose-500/20"
          >
            Delete
          </button>
        </div>
      )}

      {/* Shared Asset Manager Modal */}
      <AssetManagerModal
        isOpen={showAssetManager}
        assets={assets}
        usageCounts={assetUsage}
        onClose={() => setShowAssetManager(false)}
        onPlaceInReference={(asset) => {
          void placeAssetInWorkspace(asset, 'reference');
          setShowAssetManager(false);
        }}
        onPlaceInStoryboard={(asset) => {
          void placeAssetInWorkspace(asset, 'storyboard');
          setShowAssetManager(false);
        }}
        onDeleteAsset={async (assetId) => {
          await services.assets.deleteAsset(assetId);
          await refreshAssets(services, activeProject.id);
        }}
        resolveImageUrl={resolveAssetUrl}
      />

      <PromptModal
        config={promptConfig}
        onClose={() => setPromptConfig(null)}
      />
    </div>
  );
}

export default App;
