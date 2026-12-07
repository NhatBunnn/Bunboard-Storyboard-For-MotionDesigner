import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface PromptField {
  key: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  type?: 'text' | 'number' | 'url';
  multiline?: boolean;
}

export interface PromptModalConfig {
  title: string;
  fields: PromptField[];
  confirmLabel?: string;
  onConfirm: (values: Record<string, string>) => void | Promise<void>;
}

interface PromptModalProps {
  config: PromptModalConfig | null;
  onClose: () => void;
}

/**
 * In-app modal replacement for window.prompt(), which is unsupported in Electron.
 */
export const PromptModal: React.FC<PromptModalProps> = ({ config, onClose }) => {
  const [values, setValues] = useState<Record<string, string>>({});
  const firstInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!config) return;
    const initial: Record<string, string> = {};
    for (const f of config.fields) {
      initial[f.key] = f.defaultValue ?? '';
    }
    setValues(initial);
    const id = requestAnimationFrame(() => {
      firstInputRef.current?.focus();
      firstInputRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [config]);

  if (!config) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClose();
    void config.onConfirm(values);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg border border-zinc-700 bg-[#181b22] shadow-2xl p-4 text-zinc-100"
      >
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">{config.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {config.fields.map((field, idx) => (
            <label key={field.key} className="block">
              <span className="block text-xs text-zinc-400 mb-1">{field.label}</span>
              {field.multiline ? (
                <textarea
                  ref={
                    idx === 0
                      ? (el) => {
                          firstInputRef.current = el;
                        }
                      : undefined
                  }
                  rows={4}
                  value={values[field.key] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      onClose();
                      void config.onConfirm(values);
                    }
                  }}
                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500 resize-y"
                />
              ) : (
                <input
                  ref={
                    idx === 0
                      ? (el) => {
                          firstInputRef.current = el;
                        }
                      : undefined
                  }
                  type={field.type ?? 'text'}
                  value={values[field.key] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              )}
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-3 py-1.5 rounded text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            {config.confirmLabel ?? 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
};
