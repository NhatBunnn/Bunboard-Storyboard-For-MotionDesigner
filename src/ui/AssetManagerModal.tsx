import React, { useEffect, useState } from 'react';
import { FileText, Film, Image, Music, Plus, Trash2, X } from 'lucide-react';
import type { Asset } from '../core/models/domain';

interface AssetManagerModalProps {
  isOpen: boolean;
  assets: Asset[];
  usageCounts: Record<string, { reference: number; storyboard: number; timeline: number }>;
  onClose: () => void;
  onPlaceInReference: (asset: Asset) => void;
  onPlaceInStoryboard: (asset: Asset) => void;
  onDeleteAsset: (assetId: string) => void;
  resolveImageUrl: (assetId: string) => Promise<string | null>;
}

export const AssetManagerModal: React.FC<AssetManagerModalProps> = ({
  isOpen,
  assets,
  usageCounts,
  onClose,
  onPlaceInReference,
  onPlaceInStoryboard,
  onDeleteAsset,
  resolveImageUrl,
}) => {
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      const next: Record<string, string> = {};
      for (const a of assets) {
        if (a.kind === 'image') {
          const url = await resolveImageUrl(a.id);
          if (url) next[a.id] = url;
        }
      }
      if (active) setPreviews(next);
    };
    void load();
    return () => {
      active = false;
    };
  }, [isOpen, assets, resolveImageUrl]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6">
      <div className="w-full max-w-3xl max-h-[80vh] bg-[#141821] border border-zinc-700 rounded-lg shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Shared Asset Manager</h2>
            <p className="text-xs text-zinc-400">
              Assets are stored once and shared across Reference, Storyboard, and Timeline.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {assets.length === 0 ? (
            <div className="col-span-2 py-12 text-center text-xs text-zinc-500">
              No assets imported yet.
            </div>
          ) : (
            assets.map((asset) => {
              const usage = usageCounts[asset.id] ?? {
                reference: 0,
                storyboard: 0,
                timeline: 0,
              };
              const totalUses = usage.reference + usage.storyboard + usage.timeline;
              return (
                <div
                  key={asset.id}
                  className="p-2.5 rounded border border-zinc-800 bg-[#181c26] flex items-center gap-3"
                >
                  <div className="w-14 h-14 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                    {asset.kind === 'image' && previews[asset.id] ? (
                      <img
                        src={previews[asset.id]}
                        alt={asset.name}
                        className="w-full h-full object-cover"
                      />
                    ) : asset.kind === 'audio' ? (
                      <Music className="w-5 h-5 text-amber-400" />
                    ) : asset.kind === 'video' ? (
                      <Film className="w-5 h-5 text-sky-400" />
                    ) : asset.kind === 'image' ? (
                      <Image className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <FileText className="w-5 h-5 text-zinc-400" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-zinc-100 truncate">
                      {asset.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {(asset.sizeBytes / 1024).toFixed(1)} KB • Ref: {usage.reference} • SB:{' '}
                      {usage.storyboard} • TL: {usage.timeline}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {asset.kind !== 'audio' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPlaceInReference(asset)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] text-amber-300"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            Reference
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlaceInStoryboard(asset)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] text-indigo-300"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            Storyboard
                          </button>
                        </>
                      )}
                      {totalUses === 0 && (
                        <button
                          type="button"
                          onClick={() => onDeleteAsset(asset.id)}
                          className="ml-auto p-1 text-zinc-500 hover:text-rose-400"
                          title="Delete unused asset"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
