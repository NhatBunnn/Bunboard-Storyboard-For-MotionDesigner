import { beforeEach, describe, expect, it } from 'vitest';
import { BrowserStorageAdapter } from '../core/storage/BrowserStorageAdapter';
import { ElectronStorageAdapter } from '../core/storage/ElectronStorageAdapter';
import { createStorageAdapter } from '../core/storage/createStorageAdapter';
import { createAppServices } from '../core/services/createAppServices';
import { createSyncMeta, nowIso } from '../core/services/ProjectService';
import type { ImageCanvasObject, StrokeCanvasObject } from '../core/models/domain';
import type { BunboardDesktopBridge } from '../bridge/desktopBridge';
import { HistoryStack } from '../core/services/HistoryStack';

describe('Bunboard Cross-Platform Storage & Services', () => {
  beforeEach(() => {
    delete window.bunboardDesktop;
  });

  it('selects BrowserStorageAdapter when running without Electron bridge', () => {
    const adapter = createStorageAdapter();
    expect(adapter).toBeInstanceOf(BrowserStorageAdapter);
    expect(adapter.capabilities.runtime).toBe('browser');
    expect(adapter.capabilities.supportsNativeDialogs).toBe(false);
  });

  it('selects ElectronStorageAdapter when desktop preload bridge is present', () => {
    window.bunboardDesktop = {
      isDesktop: true,
      platform: 'win32',
    } as unknown as BunboardDesktopBridge;

    const adapter = createStorageAdapter();
    expect(adapter).toBeInstanceOf(ElectronStorageAdapter);
    expect(adapter.capabilities.runtime).toBe('electron');
    expect(adapter.capabilities.supportsNativeDialogs).toBe(true);
    expect(adapter.capabilities.supportsProjectFolders).toBe(true);
  });

  it('creates projects, scenes, frames, objects, assets, and exports/imports .bunboard bundles', async () => {
    const storage = new BrowserStorageAdapter();
    await storage.initialize();
    const services = createAppServices(storage);

    const { project, scene, frame, track } = await services.projects.createProject({
      name: 'Pilot Episode',
    });

    expect(project.name).toBe('Pilot Episode');
    expect(scene.projectId).toBe(project.id);
    expect(frame.sceneId).toBe(scene.id);
    expect(track.projectId).toBe(project.id);

    // Save a stroke object
    const ts = nowIso();
    const stroke: StrokeCanvasObject = {
      id: crypto.randomUUID(),
      projectId: project.id,
      frameId: frame.id,
      type: 'stroke',
      points: [10, 10, 100, 120],
      stroke: '#ffffff',
      strokeWidth: 3,
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      zIndex: 1,
      locked: false,
      visible: true,
      createdAt: ts,
      updatedAt: ts,
      sync: createSyncMeta(),
    };
    await services.canvas.saveObject(stroke);

    // Import binary image asset
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
    const asset = await services.assets.importAsset({
      projectId: project.id,
      kind: 'image',
      name: 'ref.png',
      mimeType: 'image/png',
      data: pngBytes,
      width: 100,
      height: 100,
    });

    // Create audio clip
    const clip = await services.timeline.createClip({
      projectId: project.id,
      trackId: track.id,
      assetId: asset.id,
      name: 'Voiceover',
      startTimeMs: 500,
      durationMs: 2000,
    });
    expect(clip.startTimeMs).toBe(500);

    // Create backup
    const backup = await services.autosave.createManualBackup(project.id, 'Before Export');
    expect(backup.projectId).toBe(project.id);

    // Export bundle
    const { fileName, blob } = await services.exportImport.exportProjectBundle(project.id);
    expect(fileName).toBe('pilot-episode.bunboard');
    expect(blob.size).toBeGreaterThan(0);

    // Delete project and verify cleanup
    await services.projects.deleteProject(project.id);
    expect(await services.projects.getProject(project.id)).toBeNull();

    // Re-import bundle
    const restored = await services.exportImport.importProjectBundle(blob);
    expect(restored.id).toBe(project.id);
    expect(restored.name).toBe('Pilot Episode');

    const restoredObjects = await services.canvas.listObjects(frame.id);
    expect(restoredObjects).toHaveLength(1);

    const restoredAsset = await services.assets.getAsset(asset.id);
    expect(restoredAsset?.name).toBe('ref.png');
    const restoredBlob = await services.assets.getAssetData(restoredAsset!);
    expect(restoredBlob?.size).toBe(8);
  });

  it('computes frame spans and resolves active frame at playhead time', async () => {
    const storage = new BrowserStorageAdapter();
    await storage.initialize();
    const services = createAppServices(storage);

    const { project, scene, frame: frame1 } = await services.projects.createProject({
      name: 'Timing Test',
    });
    const frame2 = await services.storyboard.createFrame(project.id, scene.id, {
      name: 'Shot 2',
      durationMs: 1500,
    });

    const spans = services.timeline.computeFrameSpans([frame1, frame2]);
    expect(spans).toHaveLength(2);
    expect(spans[0].startMs).toBe(0);
    expect(spans[0].endMs).toBe(2500);
    expect(spans[1].startMs).toBe(2500);
    expect(spans[1].endMs).toBe(4000);

    expect(services.timeline.findFrameAtTime(spans, 1200)?.id).toBe(frame1.id);
    expect(services.timeline.findFrameAtTime(spans, 3000)?.id).toBe(frame2.id);
  });

  it('persists independent dual workspace states and performs cross-workspace copy, duplicate, and move with asset reuse', async () => {
    const storage = new BrowserStorageAdapter();
    await storage.initialize();
    const services = createAppServices(storage);

    const { project, scene, frame: frame1 } = await services.projects.createProject({
      name: 'Dual Workflow Test',
    });
    const frame2 = await services.storyboard.createFrame(project.id, scene.id, {
      name: 'Shot 2',
    });

    // Save workspace state
    const ws = await services.workspaceState.getOrCreate(project.id);
    await services.workspaceState.save({
      ...ws,
      displayMode: 'reference',
      dividerRatio: 0.55,
      referenceViewport: { zoom: 1.4, panX: -120, panY: 45 },
      storyboardViewport: { zoom: 0.85, panX: 30, panY: 20 },
      timelineZoom: 120,
      selectedSceneId: scene.id,
      selectedFrameId: frame2.id,
    });

    const reloadedWs = await services.workspaceState.getOrCreate(project.id);
    expect(reloadedWs.displayMode).toBe('reference');
    expect(reloadedWs.dividerRatio).toBe(0.55);
    expect(reloadedWs.referenceViewport.zoom).toBe(1.4);
    expect(reloadedWs.storyboardViewport.zoom).toBe(0.85);
    expect(reloadedWs.timelineZoom).toBe(120);

    // Import shared image asset and place on Reference board
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
    const asset = await services.assets.importAsset({
      projectId: project.id,
      kind: 'image',
      name: 'hero-ref.png',
      mimeType: 'image/png',
      data: pngBytes,
      width: 640,
      height: 360,
    });

    const ts = nowIso();
    const refImg: ImageCanvasObject = {
      id: crypto.randomUUID(),
      projectId: project.id,
      frameId: 'reference',
      type: 'image',
      assetId: asset.id,
      x: 200,
      y: 150,
      width: 320,
      height: 180,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      zIndex: 1,
      locked: false,
      visible: true,
      createdAt: ts,
      updatedAt: ts,
      sync: createSyncMeta(),
    };
    await services.reference.saveObject(refImg);

    // Copy & duplicate into Storyboard frames
    const copiedToF1 = await services.crossWorkspace.copyToStoryboard(
      [refImg],
      project.id,
      frame1.id,
      { width: 1280, height: 720 },
    );
    expect(copiedToF1).toHaveLength(1);
    expect((copiedToF1[0] as ImageCanvasObject).assetId).toBe(asset.id);
    expect(copiedToF1[0].id).not.toBe(refImg.id);

    // Edit copy independently
    await services.canvas.saveObject({ ...copiedToF1[0], x: 500 });
    const refAfter = await services.reference.listObjects(project.id);
    expect(refAfter[0].x).toBe(200);

    // Duplicate to multiple frames
    await services.crossWorkspace.duplicateToFrames(
      [refImg],
      project.id,
      [frame1.id, frame2.id],
      { width: 1280, height: 720 },
    );

    const usage = await services.assets.getAssetUsageCounts(project.id);
    expect(usage[asset.id].reference).toBe(1);
    expect(usage[asset.id].storyboard).toBe(3);

    // Move one storyboard object back to Reference
    await services.crossWorkspace.moveToReference([copiedToF1[0]], project.id, {
      x: 600,
      y: 300,
    });
    const refAfterMove = await services.reference.listObjects(project.id);
    expect(refAfterMove).toHaveLength(2);
    const f1Objects = await services.canvas.listObjects(frame1.id);
    expect(f1Objects.some((o) => o.id === copiedToF1[0].id)).toBe(false);
  });

  it('supports undo and redo via HistoryStack', () => {
    const history = new HistoryStack(10);
    const state1: StrokeCanvasObject[] = [];
    const ts = nowIso();
    const stroke: StrokeCanvasObject = {
      id: 's1',
      projectId: 'p1',
      frameId: 'f1',
      type: 'stroke',
      points: [0, 0, 10, 10],
      stroke: '#fff',
      strokeWidth: 2,
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      zIndex: 1,
      locked: false,
      visible: true,
      createdAt: ts,
      updatedAt: ts,
    };

    history.push(state1);
    const undone = history.undo([stroke]);
    expect(undone).toEqual([]);
    const redone = history.redo(undone!);
    expect(redone).toHaveLength(1);
    expect(redone![0].id).toBe('s1');
  });
});
