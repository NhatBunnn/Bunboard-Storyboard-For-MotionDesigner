import type { CanvasObject } from '../models/domain';

export interface HistorySnapshot {
  objects: CanvasObject[];
}

export class HistoryStack {
  private past: HistorySnapshot[] = [];
  private future: HistorySnapshot[] = [];
  private readonly maxDepth: number;

  constructor(maxDepth = 40) {
    this.maxDepth = maxDepth;
  }

  push(objects: CanvasObject[]): void {
    this.past.push({ objects: structuredClone(objects) });
    if (this.past.length > this.maxDepth) {
      this.past.shift();
    }
    this.future = [];
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(current: CanvasObject[]): CanvasObject[] | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push({ objects: structuredClone(current) });
    return structuredClone(prev.objects);
  }

  redo(current: CanvasObject[]): CanvasObject[] | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push({ objects: structuredClone(current) });
    return structuredClone(next.objects);
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
