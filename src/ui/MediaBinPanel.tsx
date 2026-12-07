import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { MediaFolderItem } from '../bridge/desktopBridge';
import type { Asset, AssetKind } from '../core/models/domain';

export type MediaBinDragPayload =
  | { source: 'folder'; item: MediaFolderItem }
  | { source: 'asset'; asset: Asset };

interface MediaBinPanelProps {
  isOpen: boolean;
  isDesktop: boolean;
  projectFolder: string | null;
  mediaFolders: string[];
  mediaItems: MediaFolderItem[];
  assets: Asset[];
  usageCounts: Record<string, { reference: number; storyboard: number; timeline: number }>;
  onClose: () => void;
  onRefresh: () => void;
  onOpenMediaFolder: (subpath?: string) => void;
  onCreateBin: (binPath: string) => void;
  onImportToMediaFolder: (targetSubfolder?: string) => void;
  onWebImportFiles: (files: FileList) => void;
  onPlaceFolderItem: (item: MediaFolderItem, target: 'reference' | 'storyboard' | 'timeline') => void;
  onPlaceAsset: (asset: Asset, target: 'reference' | 'storyboard' | 'timeline') => void;
  onStartMediaDrag: (payload: MediaBinDragPayload) => void;
  onEndMediaDrag: () => void;
  readMediaFolderFile?: (relativePath: string) => Promise<{ mimeType: string; data: ArrayBuffer } | null>;
  resolveAssetUrl: (assetId: string) => Promise<string | null>;
}

type TypeFilter = 'all' | AssetKind;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MediaBinPanel: React.FC<MediaBinPanelProps> = ({
  isOpen,
  isDesktop,
  projectFolder,
  mediaFolders,
  mediaItems,
  assets,
  usageCounts,
  onClose,
  onRefresh,
  onOpenMediaFolder,
  onCreateBin,
  onImportToMediaFolder,
  onWebImportFiles,
  onPlaceFolderItem,
  onPlaceAsset,
  onStartMediaDrag,
  onEndMediaDrag,
  readMediaFolderFile,
  resolveAssetUrl,
}) => {
  const [selectedBin, setSelectedBin] = useState<string>('__all__');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [folderThumbs, setFolderThumbs] = useState<Record<string, string>>({});
  const [assetThumbs, setAssetThumbs] = useState<Record<string, string>>({});
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [creatingBin, setCreatingBin] = useState(false);
  const [newBinName, setNewBinName] = useState('');
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const webFileInputRef = useRef<HTMLInputElement>(null);

  // Cleanup audio preview on close or unmount
  useEffect(() => {
    if (!isOpen && audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      setPlayingKey(null);
    }
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
    };
  }, [isOpen]);

  // Load image thumbnails for folder items
  useEffect(() => {
    if (!isOpen || !readMediaFolderFile) return;
    let active = true;
    const createdUrls: string[] = [];

    const load = async () => {
      const next: Record<string, string> = {};
      const imageItems = mediaItems.filter((item) => item.kind === 'image').slice(0, 60);
      for (const item of imageItems) {
        if (folderThumbs[item.relativePath]) {
          next[item.relativePath] = folderThumbs[item.relativePath];
          continue;
        }
        try {
          const res = await readMediaFolderFile(item.relativePath);
          if (!res || !active) continue;
          const url = URL.createObjectURL(new Blob([res.data], { type: res.mimeType }));
          createdUrls.push(url);
          next[item.relativePath] = url;
        } catch {
          // Ignore unreadable thumbnails
        }
      }
      if (active) setFolderThumbs((prev) => ({ ...prev, ...next }));
    };

    void load();
    return () => {
      active = false;
      for (const url of createdUrls) {
        // Keep cached URLs until unmount? Actually revoke only if not stored.
        void url;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mediaItems, readMediaFolderFile]);

  // Load image thumbnails for project assets
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      const next: Record<string, string> = {};
      for (const a of assets) {
        if (a.kind === 'image') {
          const url = await resolveAssetUrl(a.id);
          if (url && active) next[a.id] = url;
        }
      }
      if (active) setAssetThumbs(next);
    };
    void load();
    return () => {
      active = false;
    };
  }, [isOpen, assets, resolveAssetUrl]);

  const assetByNameAndSize = useMemo(() => {
    const map = new Map<string, Asset>();
    for (const a of assets) {
      map.set(`${a.name}::${a.sizeBytes}`, a);
    }
    return map;
  }, [assets]);

  const filteredFolderItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mediaItems.filter((item) => {
      if (selectedBin !== '__all__' && selectedBin !== '__imported__') {
        if (item.folder !== selectedBin && !item.folder.startsWith(`${selectedBin}/`)) {
          return false;
        }
      }
      if (typeFilter !== 'all' && item.kind !== typeFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.relativePath.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [mediaItems, selectedBin, typeFilter, searchQuery]);

  // Assets not already represented in media folder (e.g. pasted screenshots or web mode)
  const extraAssets = useMemo(() => {
    const folderKeys = new Set(mediaItems.map((i) => `${i.name}::${i.sizeBytes}`));
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (selectedBin !== '__all__' && selectedBin !== '__imported__') return false;
      if (selectedBin === '__all__' && folderKeys.has(`${a.name}::${a.sizeBytes}`)) {
        return false;
      }
      if (typeFilter !== 'all' && a.kind !== typeFilter) return false;
      if (q && !a.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assets, mediaItems, selectedBin, typeFilter, searchQuery]);

  const handleToggleAudioPreview = async (
    key: string,
    getBlob: () => Promise<Blob | null>,
  ) => {
    if (playingKey === key) {
      audioPreviewRef.current?.pause();
      setPlayingKey(null);
      return;
    }
    const blob = await getBlob();
    if (!blob) return;
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audioPreviewRef.current = audio;
    setPlayingKey(key);
    audio.onended = () => {
      setPlayingKey(null);
      URL.revokeObjectURL(url);
    };
    void audio.play();
  };

  if (!isOpen) return null;

  const profileName = projectFolder
    ? projectFolder.split(/[\\/]/).filter(Boolean).pop() ?? projectFolder
    : 'Browser Workspace';

  return (
    <aside className="w-72 shrink-0 h-full bg-[#131720] border-r border-zinc-800 flex flex-col select-none">
      <input
        ref={webFileInputRef}
        type="file"
        multiple
        accept="image/*,audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onWebImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Premiere-style Panel Header */}
      <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between gap-2 bg-[#161b26]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="text-xs font-semibold text-zinc-100 truncate">Media Bin</span>
          </div>
          <div
            className="text-[10px] text-zinc-400 truncate mt-0.5"
            title={projectFolder ?? 'Web Storage'}
          >
            {profileName}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isDesktop && (
            <>
              <button
                type="button"
                onClick={() =>
                  onOpenMediaFolder(
                    selectedBin !== '__all__' && selectedBin !== '__imported__'
                      ? selectedBin
                      : undefined,
                  )
                }
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Open Media Folder in Explorer (drop downloaded files here)"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingBin((v) => !v);
                  setNewBinName('');
                }}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="New Bin (Subfolder)"
              >
                <FolderPlus className="w-3.5 h-3.5 text-sky-400" />
              </button>
              <button
                type="button"
                onClick={onRefresh}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-300"
                title="Refresh Media Folder"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (isDesktop) {
                onImportToMediaFolder(
                  selectedBin !== '__all__' && selectedBin !== '__imported__'
                    ? selectedBin
                    : undefined,
                );
              } else {
                webFileInputRef.current?.click();
              }
            }}
            className="p-1 rounded bg-indigo-600/80 hover:bg-indigo-500 text-white"
            title="Add Media Files"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
            title="Close Media Bin"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {creatingBin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = newBinName.trim().replace(/[<>:"/\\|?*]/g, '_');
            if (!clean) return;
            const target =
              selectedBin !== '__all__' && selectedBin !== '__imported__'
                ? `${selectedBin}/${clean}`
                : clean;
            onCreateBin(target);
            setCreatingBin(false);
            setNewBinName('');
          }}
          className="px-2 py-1.5 border-b border-zinc-800 bg-zinc-900/70 flex items-center gap-1"
        >
          <input
            type="text"
            autoFocus
            value={newBinName}
            onChange={(e) => setNewBinName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreatingBin(false);
                setNewBinName('');
              }
            }}
            placeholder="New bin name..."
            className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-medium text-white shrink-0"
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingBin(false);
              setNewBinName('');
            }}
            className="px-1.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 shrink-0"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Search & Type Filters */}
      <div className="p-2 border-b border-zinc-800 space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search media..."
            className="w-full bg-zinc-900 border border-zinc-800 rounded pl-7 pr-2 py-1 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'image', label: 'Image' },
              { id: 'audio', label: 'Audio' },
              { id: 'video', label: 'Video' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`flex-1 py-0.5 rounded text-[10px] font-medium transition ${
                typeFilter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bins (Folder Tree) */}
      {isDesktop && (
        <div className="px-2 py-1.5 border-b border-zinc-800 flex flex-wrap gap-1 bg-[#11141c]">
          <button
            type="button"
            onClick={() => setSelectedBin('__all__')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] ${
              selectedBin === '__all__'
                ? 'bg-zinc-700 text-zinc-100 font-medium'
                : 'text-zinc-400 hover:bg-zinc-800'
            }`}
          >
            All ({mediaItems.length})
          </button>
          {mediaFolders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setSelectedBin(folder)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] ${
                selectedBin === folder
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-medium'
                  : 'text-zinc-400 hover:bg-zinc-800'
              }`}
              title={`media/${folder}`}
            >
              <Folder className="w-2.5 h-2.5" />
              {folder}
            </button>
          ))}
          {assets.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedBin('__imported__')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] ${
                selectedBin === '__imported__'
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 font-medium'
                  : 'text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              In Project ({assets.length})
            </button>
          )}
        </div>
      )}

      {/* Media List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {selectedBin !== '__imported__' &&
          filteredFolderItems.map((item) => {
            const matchedAsset = assetByNameAndSize.get(`${item.name}::${item.sizeBytes}`);
            const usage = matchedAsset
              ? usageCounts[matchedAsset.id]
              : undefined;
            const totalUse = usage
              ? usage.reference + usage.storyboard + usage.timeline
              : 0;
            const thumb = folderThumbs[item.relativePath];
            const isPlayingThis = playingKey === `folder:${item.relativePath}`;

            return (
              <div
                key={item.relativePath}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-bunboard-media',
                    JSON.stringify({ source: 'folder', relativePath: item.relativePath }),
                  );
                  onStartMediaDrag({ source: 'folder', item });
                }}
                onDragEnd={onEndMediaDrag}
                className="group p-1.5 rounded border border-zinc-800/90 bg-[#181c26] hover:border-indigo-500/60 cursor-grab active:cursor-grabbing flex items-center gap-2"
                title={`${item.relativePath} — Drag to Reference, Storyboard, or Timeline`}
              >
                {/* Thumbnail / Icon */}
                <div className="w-10 h-10 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0 relative">
                  {item.kind === 'image' && thumb ? (
                    <img src={thumb} alt={item.name} className="w-full h-full object-cover" />
                  ) : item.kind === 'audio' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!readMediaFolderFile) return;
                        void handleToggleAudioPreview(`folder:${item.relativePath}`, async () => {
                          const res = await readMediaFolderFile(item.relativePath);
                          return res ? new Blob([res.data], { type: res.mimeType }) : null;
                        });
                      }}
                      className="w-full h-full flex items-center justify-center hover:bg-amber-500/20 text-amber-400"
                      title={isPlayingThis ? 'Stop preview' : 'Preview audio'}
                    >
                      {isPlayingThis ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                  ) : item.kind === 'video' ? (
                    <Film className="w-4 h-4 text-sky-400" />
                  ) : item.kind === 'image' ? (
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <FileText className="w-4 h-4 text-zinc-400" />
                  )}
                </div>

                {/* Metadata & Quick Actions */}
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-medium text-zinc-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[10px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                    <span>{formatBytes(item.sizeBytes)}</span>
                    {item.folder && (
                      <span className="px-1 rounded bg-zinc-800 text-zinc-300 truncate max-w-[80px]">
                        {item.folder}
                      </span>
                    )}
                    {totalUse > 0 && (
                      <span className="text-emerald-400 font-medium">• {totalUse} used</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onPlaceFolderItem(item, 'reference')}
                      className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-amber-300"
                      title="Add to Reference Board"
                    >
                      + Ref
                    </button>
                    {item.kind !== 'audio' && (
                      <button
                        type="button"
                        onClick={() => onPlaceFolderItem(item, 'storyboard')}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-indigo-300"
                        title="Add to Active Storyboard Frame"
                      >
                        + SB
                      </button>
                    )}
                    {(item.kind === 'audio' || item.kind === 'video') && (
                      <button
                        type="button"
                        onClick={() => onPlaceFolderItem(item, 'timeline')}
                        className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-emerald-300"
                        title="Add to Timeline"
                      >
                        + TL
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

        {extraAssets.map((asset) => {
          const usage = usageCounts[asset.id] ?? { reference: 0, storyboard: 0, timeline: 0 };
          const totalUse = usage.reference + usage.storyboard + usage.timeline;
          const thumb = assetThumbs[asset.id];
          const isPlayingThis = playingKey === `asset:${asset.id}`;

          return (
            <div
              key={asset.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  'application/x-bunboard-media',
                  JSON.stringify({ source: 'asset', assetId: asset.id }),
                );
                onStartMediaDrag({ source: 'asset', asset });
              }}
              onDragEnd={onEndMediaDrag}
              className="group p-1.5 rounded border border-zinc-800/90 bg-[#181c26] hover:border-indigo-500/60 cursor-grab active:cursor-grabbing flex items-center gap-2"
              title={`${asset.name} — Drag to Reference, Storyboard, or Timeline`}
            >
              <div className="w-10 h-10 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                {asset.kind === 'image' && thumb ? (
                  <img src={thumb} alt={asset.name} className="w-full h-full object-cover" />
                ) : asset.kind === 'audio' ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleAudioPreview(`asset:${asset.id}`, async () => {
                        const url = await resolveAssetUrl(asset.id);
                        if (!url) return null;
                        const resp = await fetch(url);
                        return resp.blob();
                      });
                    }}
                    className="w-full h-full flex items-center justify-center hover:bg-amber-500/20 text-amber-400"
                  >
                    {isPlayingThis ? <Pause className="w-4 h-4" /> : <Music className="w-4 h-4" />}
                  </button>
                ) : asset.kind === 'video' ? (
                  <Film className="w-4 h-4 text-sky-400" />
                ) : asset.kind === 'image' ? (
                  <ImageIcon className="w-4 h-4 text-emerald-400" />
                ) : (
                  <FileText className="w-4 h-4 text-zinc-400" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-medium text-zinc-100 truncate">{asset.name}</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  {formatBytes(asset.sizeBytes)}
                  {totalUse > 0 && ` • ${totalUse} used`}
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onPlaceAsset(asset, 'reference')}
                    className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-amber-300"
                  >
                    + Ref
                  </button>
                  {asset.kind !== 'audio' && (
                    <button
                      type="button"
                      onClick={() => onPlaceAsset(asset, 'storyboard')}
                      className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-indigo-300"
                    >
                      + SB
                    </button>
                  )}
                  {(asset.kind === 'audio' || asset.kind === 'video') && (
                    <button
                      type="button"
                      onClick={() => onPlaceAsset(asset, 'timeline')}
                      className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[9px] text-emerald-300"
                      title="Add to Timeline"
                    >
                      + TL
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filteredFolderItems.length === 0 && extraAssets.length === 0 && (
          <div className="py-10 px-3 text-center text-[11px] text-zinc-500 space-y-2">
            <p>No media files here yet.</p>
            {isDesktop && (
              <p className="text-[10px] text-zinc-600">
                Click the yellow folder icon above to open the <code className="text-zinc-400">media/</code> folder and drop your downloaded music, images, or videos inside.
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
