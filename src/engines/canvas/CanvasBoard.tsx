import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Arrow as KonvaArrow,
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Star as KonvaStar,
  Text,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import type {
  ArrowCanvasObject,
  CanvasObject,
  ImageCanvasObject,
  LinkCanvasObject,
  MediaCardCanvasObject,
  RectCanvasObject,
  SectionCanvasObject,
  ShapeCanvasObject,
  ShapeKind,
  StickyNoteCanvasObject,
  StrokeCanvasObject,
  TextCanvasObject,
  WorkspaceViewport,
} from '../../core/models/domain';
import { createSyncMeta, nowIso } from '../../core/services/ProjectService';
import { getVideoEmbedUrl, isVideoLinkProvider } from '../../core/utils/videoEmbed';
import {
  getApproxSize,
  getObjectBounds,
  isObjectInsideSection,
} from '../../core/utils/canvasGeometry';
import { PromptModal, type PromptModalConfig } from '../../ui/PromptModal';

export type BoardTool =
  | 'select'
  | 'marquee'
  | 'pan'
  | 'section'
  | 'paper'
  | 'pen'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'text'
  | 'sticky';

export interface CanvasBoardHandle {
  zoomToFit: () => void;
  zoomToSelection: () => void;
  resetView: () => void;
}

interface GuideLine {
  orientation: 'V' | 'H';
  position: number;
}

interface CanvasBoardProps {
  mode: 'infinite' | 'frame';
  projectId: string;
  frameId: string;
  frameWidth?: number;
  frameHeight?: number;
  frameBackground?: string;
  showFrameBorder?: boolean;
  onFrameResize?: (width: number, height: number) => void;
  objects: CanvasObject[];
  selectedIds: string[];
  tool: BoardTool;
  strokeColor: string;
  strokeWidth: number;
  viewport: WorkspaceViewport;
  snapToGrid: boolean;
  smartGuides: boolean;
  onViewportChange: (vp: WorkspaceViewport) => void;
  onSelectIds: (ids: string[]) => void;
  onSaveObject: (obj: CanvasObject) => void;
  onSaveObjectsBatch: (objs: CanvasObject[]) => void;
  onContextMenu?: (e: { clientX: number; clientY: number; objectIds: string[] }) => void;
  resolveImageUrl: (assetId: string) => Promise<string | null>;
}

const GRID_SIZE = 16;

function snapValue(val: number, enabled: boolean): number {
  if (!enabled) return val;
  return Math.round(val / GRID_SIZE) * GRID_SIZE;
}

const LoadedKonvaImage: React.FC<{
  obj: ImageCanvasObject;
  resolveImageUrl: (assetId: string) => Promise<string | null>;
  commonProps: Record<string, unknown>;
}> = ({ obj, resolveImageUrl, commonProps }) => {
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let active = true;
    void resolveImageUrl(obj.assetId).then((url) => {
      if (!active || !url) return;
      const img = new window.Image();
      img.onload = () => {
        if (active) setImageEl(img);
      };
      img.src = url;
    });
    return () => {
      active = false;
    };
  }, [obj.assetId, resolveImageUrl]);

  if (!imageEl) {
    return (
      <Rect
        {...commonProps}
        width={obj.width}
        height={obj.height}
        fill="#27272a"
        stroke="#52525b"
        strokeWidth={1}
      />
    );
  }

  return (
    <KonvaImage
      {...commonProps}
      image={imageEl}
      width={obj.width}
      height={obj.height}
    />
  );
};

export const CanvasBoard = React.forwardRef<CanvasBoardHandle, CanvasBoardProps>(
  (
    {
      mode,
      projectId,
      frameId,
      frameWidth = 1280,
      frameHeight = 720,
      frameBackground = '#181b22',
      showFrameBorder = false,
      onFrameResize,
      objects,
      selectedIds,
      tool,
      strokeColor,
      strokeWidth,
      viewport,
      snapToGrid,
      smartGuides,
      onViewportChange,
      onSelectIds,
      onSaveObject,
      onSaveObjectsBatch,
      onContextMenu,
      resolveImageUrl,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<Konva.Stage | null>(null);
    const transformerRef = useRef<Konva.Transformer | null>(null);

    const [stageSize, setStageSize] = useState({ width: 640, height: 480 });
    const [spacePressed, setSpacePressed] = useState(false);
    const [promptConfig, setPromptConfig] = useState<PromptModalConfig | null>(null);
    const [draftStroke, setDraftStroke] = useState<StrokeCanvasObject | null>(null);
    const [draftArrow, setDraftArrow] = useState<ArrowCanvasObject | null>(null);
    const [draftBox, setDraftBox] = useState<{
      kind: 'section' | 'paper' | 'rect' | ShapeKind;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
    } | null>(null);
    const [sectionVideoOffsets, setSectionVideoOffsets] = useState<
      Record<string, { dx: number; dy: number }>
    >({});
    const sectionDragRef = useRef<{
      section: SectionCanvasObject;
      startX: number;
      startY: number;
      children: Array<{ obj: CanvasObject; origX: number; origY: number }>;
    } | null>(null);
    const multiDragRef = useRef<{
      leadId: string;
      startX: number;
      startY: number;
      peers: Array<{ obj: CanvasObject; origX: number; origY: number }>;
      konvaDraggingIds: Set<string>;
      pendingEndIds: Set<string>;
      batchSaved: boolean;
    } | null>(null);
    const [marquee, setMarquee] = useState<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      additive: boolean;
    } | null>(null);
    const [guides, setGuides] = useState<GuideLine[]>([]);
    const [resizingFrameSize, setResizingFrameSize] = useState<{
      width: number;
      height: number;
    } | null>(null);
    const [videoCardDrag, setVideoCardDrag] = useState<{
      obj: LinkCanvasObject;
      mode: 'move' | 'resize';
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      previewX: number;
      previewY: number;
      previewW: number;
      previewH: number;
    } | null>(null);

    useEffect(() => {
      if (!videoCardDrag) return;
      const onMove = (e: MouseEvent) => {
        const dx = (e.clientX - videoCardDrag.startClientX) / viewport.zoom;
        const dy = (e.clientY - videoCardDrag.startClientY) / viewport.zoom;
        if (videoCardDrag.mode === 'move') {
          setVideoCardDrag((prev) =>
            prev
              ? { ...prev, previewX: prev.origX + dx, previewY: prev.origY + dy }
              : null,
          );
        } else {
          setVideoCardDrag((prev) =>
            prev
              ? {
                  ...prev,
                  previewW: Math.max(200, prev.origW + dx),
                  previewH: Math.max(140, prev.origH + dy),
                }
              : null,
          );
        }
      };
      const onUp = () => {
        if (videoCardDrag.mode === 'move') {
          const finalX = snapValue(videoCardDrag.previewX, snapToGrid);
          const finalY = snapValue(videoCardDrag.previewY, snapToGrid);
          if (finalX !== videoCardDrag.origX || finalY !== videoCardDrag.origY) {
            onSaveObject({ ...videoCardDrag.obj, x: finalX, y: finalY });
          }
        } else {
          const finalW = Math.round(videoCardDrag.previewW);
          const finalH = Math.round(videoCardDrag.previewH);
          if (finalW !== videoCardDrag.origW || finalH !== videoCardDrag.origH) {
            onSaveObject({
              ...videoCardDrag.obj,
              width: finalW,
              height: finalH,
              scaleX: 1,
              scaleY: 1,
            });
          }
        }
        setVideoCardDrag(null);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
    }, [videoCardDrag, viewport.zoom, snapToGrid, onSaveObject]);

    const activeFrameW = resizingFrameSize?.width ?? frameWidth;
    const activeFrameH = resizingFrameSize?.height ?? frameHeight;

    const isDrawingRef = useRef(false);
    const isPanningRef = useRef(false);
    const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        setStageSize({
          width: Math.max(200, el.clientWidth),
          height: Math.max(200, el.clientHeight),
        });
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Spacebar pan listener
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (
          e.code === 'Space' &&
          document.activeElement?.tagName !== 'INPUT' &&
          document.activeElement?.tagName !== 'TEXTAREA'
        ) {
          setSpacePressed(true);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') setSpacePressed(false);
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, []);

    // Sync Transformer nodes
    useEffect(() => {
      const tr = transformerRef.current;
      const stage = stageRef.current;
      if (!tr || !stage) return;

      if ((tool !== 'select' && tool !== 'marquee') || selectedIds.length === 0) {
        tr.nodes([]);
        tr.getLayer()?.batchDraw();
        return;
      }

      const nodes = selectedIds
        .map((id) => stage.findOne(`#${id}`))
        .filter((n): n is Konva.Node => Boolean(n));
      tr.nodes(nodes);
      tr.getLayer()?.batchDraw();
    }, [selectedIds, objects, tool]);

    const fitBox = (minX: number, minY: number, maxX: number, maxY: number) => {
      const w = Math.max(100, maxX - minX);
      const h = Math.max(100, maxY - minY);
      const pad = 48;
      const zoom = Math.max(
        0.15,
        Math.min(
          2.5,
          Math.min((stageSize.width - pad) / w, (stageSize.height - pad) / h),
        ),
      );
      const panX = stageSize.width / 2 - ((minX + maxX) / 2) * zoom;
      const panY = stageSize.height / 2 - ((minY + maxY) / 2) * zoom;
      onViewportChange({ zoom, panX, panY });
    };

    useImperativeHandle(ref, () => ({
      zoomToFit: () => {
        if (mode === 'frame') {
          fitBox(0, 0, frameWidth, frameHeight);
          return;
        }
        if (objects.length === 0) {
          onViewportChange({ zoom: 1, panX: 0, panY: 0 });
          return;
        }
        const xs = objects.map((o) => o.x);
        const ys = objects.map((o) => o.y);
        const maxXs = objects.map((o) => o.x + getApproxSize(o).width);
        const maxYs = objects.map((o) => o.y + getApproxSize(o).height);
        fitBox(Math.min(...xs), Math.min(...ys), Math.max(...maxXs), Math.max(...maxYs));
      },
      zoomToSelection: () => {
        const targets = objects.filter((o) => selectedIds.includes(o.id));
        if (targets.length === 0) return;
        const xs = targets.map((o) => o.x);
        const ys = targets.map((o) => o.y);
        const maxXs = targets.map((o) => o.x + getApproxSize(o).width);
        const maxYs = targets.map((o) => o.y + getApproxSize(o).height);
        fitBox(Math.min(...xs), Math.min(...ys), Math.max(...maxXs), Math.max(...maxYs));
      },
      resetView: () => {
        if (mode === 'frame') {
          fitBox(0, 0, frameWidth, frameHeight);
        } else {
          onViewportChange({ zoom: 1, panX: 0, panY: 0 });
        }
      },
    }));

    const getLogicalPointer = (): { x: number; y: number } | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const pos = stage.getPointerPosition();
      if (!pos) return null;
      return {
        x: (pos.x - viewport.panX) / viewport.zoom,
        y: (pos.y - viewport.panY) / viewport.zoom,
      };
    };

    const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const scaleBy = 1.08;
      const oldZoom = viewport.zoom;
      const newZoom = Math.max(
        0.15,
        Math.min(4, e.evt.deltaY < 0 ? oldZoom * scaleBy : oldZoom / scaleBy),
      );
      const mousePointTo = {
        x: (pointer.x - viewport.panX) / oldZoom,
        y: (pointer.y - viewport.panY) / oldZoom,
      };
      onViewportChange({
        zoom: newZoom,
        panX: pointer.x - mousePointTo.x * newZoom,
        panY: pointer.y - mousePointTo.y * newZoom,
      });
    };

    const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button === 1 || spacePressed || tool === 'pan') {
        isPanningRef.current = true;
        panStartRef.current = {
          clientX: e.evt.clientX,
          clientY: e.evt.clientY,
          panX: viewport.panX,
          panY: viewport.panY,
        };
        return;
      }

      if (e.evt.button === 2) return;

      const clickedOnEmpty =
        e.target === e.target.getStage() || e.target.name() === 'frame-bg';

      const pt = getLogicalPointer();
      if (!pt) return;

      if (tool === 'marquee') {
        if (!e.evt.shiftKey) {
          let cur: Konva.Node | null = e.target;
          let hitSelected = false;
          while (cur && cur !== e.target.getStage()) {
            const nodeId = cur.id();
            if (nodeId && selectedIds.includes(nodeId)) {
              hitSelected = true;
              break;
            }
            cur = cur.getParent();
          }
          if (hitSelected) return;
          onSelectIds([]);
        }
        setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, additive: e.evt.shiftKey });
        return;
      }

      if (tool === 'select') {
        if (clickedOnEmpty) {
          if (!e.evt.shiftKey) onSelectIds([]);
          setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, additive: e.evt.shiftKey });
        }
        return;
      }

      const timestamp = nowIso();
      const nextZ = objects.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;

      if (tool === 'pen') {
        isDrawingRef.current = true;
        setDraftStroke({
          id: crypto.randomUUID(),
          projectId,
          frameId,
          type: 'stroke',
          points: [pt.x, pt.y],
          stroke: strokeColor,
          strokeWidth,
          tension: 0.4,
          x: 0,
          y: 0,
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
        });
        return;
      }

      if (tool === 'arrow') {
        isDrawingRef.current = true;
        setDraftArrow({
          id: crypto.randomUUID(),
          projectId,
          frameId,
          type: 'arrow',
          points: [pt.x, pt.y, pt.x + 2, pt.y + 2],
          stroke: strokeColor,
          strokeWidth: Math.max(2, strokeWidth),
          pointerLength: 12,
          pointerWidth: 10,
          x: 0,
          y: 0,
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
        });
        return;
      }

      if (
        tool === 'section' ||
        tool === 'paper' ||
        tool === 'rect' ||
        tool === 'circle' ||
        tool === 'triangle' ||
        tool === 'diamond' ||
        tool === 'star' ||
        tool === 'line'
      ) {
        isDrawingRef.current = true;
        setDraftBox({
          kind: tool,
          startX: pt.x,
          startY: pt.y,
          endX: pt.x,
          endY: pt.y,
        });
        return;
      }

      if (tool === 'text') {
        const textX = snapValue(pt.x, snapToGrid);
        const textY = snapValue(pt.y, snapToGrid);
        setPromptConfig({
          title: 'Add Text',
          confirmLabel: 'Add',
          fields: [
            {
              key: 'text',
              label: 'Text',
              defaultValue: 'Note',
              multiline: true,
            },
          ],
          onConfirm: (values) => {
            const val = values.text;
            if (!val || !val.trim()) return;
            const textObj: TextCanvasObject = {
              id: crypto.randomUUID(),
              projectId,
              frameId,
              type: 'text',
              x: textX,
              y: textY,
              text: val,
              fontSize: 24,
              fontFamily: 'Inter, system-ui, sans-serif',
              fill: strokeColor,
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
            onSaveObject(textObj);
            onSelectIds([textObj.id]);
          },
        });
        return;
      }

      if (tool === 'sticky') {
        const stickyX = snapValue(pt.x - 90, snapToGrid);
        const stickyY = snapValue(pt.y - 60, snapToGrid);
        setPromptConfig({
          title: 'Add Sticky Note',
          confirmLabel: 'Add',
          fields: [
            {
              key: 'text',
              label: 'Sticky note text',
              defaultValue: 'Idea / Reference note',
              multiline: true,
            },
          ],
          onConfirm: (values) => {
            const val = values.text;
            if (!val || !val.trim()) return;
            const sticky: StickyNoteCanvasObject = {
              id: crypto.randomUUID(),
              projectId,
              frameId,
              type: 'sticky',
              x: stickyX,
              y: stickyY,
              width: 180,
              height: 120,
              text: val,
              backgroundColor: '#fef08a',
              textColor: '#18181b',
              fontSize: 14,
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
            onSaveObject(sticky);
            onSelectIds([sticky.id]);
          },
        });
      }
    };

    const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (isPanningRef.current && panStartRef.current) {
        const dx = e.evt.clientX - panStartRef.current.clientX;
        const dy = e.evt.clientY - panStartRef.current.clientY;
        onViewportChange({
          ...viewport,
          panX: panStartRef.current.panX + dx,
          panY: panStartRef.current.panY + dy,
        });
        return;
      }

      const pt = getLogicalPointer();
      if (!pt) return;

      if (marquee) {
        setMarquee((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
        return;
      }

      if (isDrawingRef.current && draftStroke) {
        setDraftStroke((prev) =>
          prev ? { ...prev, points: [...prev.points, pt.x, pt.y] } : null,
        );
        return;
      }

      if (isDrawingRef.current && draftArrow) {
        setDraftArrow((prev) =>
          prev
            ? { ...prev, points: [prev.points[0], prev.points[1], pt.x, pt.y] }
            : null,
        );
        return;
      }

      if (isDrawingRef.current && draftBox) {
        setDraftBox((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
      }
    };

    const handleMouseUp = () => {
      if (isPanningRef.current) {
        isPanningRef.current = false;
        panStartRef.current = null;
        return;
      }

      if (marquee) {
        const minX = Math.min(marquee.x1, marquee.x2);
        const maxX = Math.max(marquee.x1, marquee.x2);
        const minY = Math.min(marquee.y1, marquee.y2);
        const maxY = Math.max(marquee.y1, marquee.y2);
        if (maxX - minX > 4 && maxY - minY > 4) {
          const hit = objects
            .filter((o) => {
              if (!o.visible || o.locked) return false;
              const b = getObjectBounds(o);
              return (
                b.minX <= maxX &&
                b.maxX >= minX &&
                b.minY <= maxY &&
                b.maxY >= minY
              );
            })
            .map((o) => o.id);
          onSelectIds(
            marquee.additive ? Array.from(new Set([...selectedIds, ...hit])) : hit,
          );
        }
        setMarquee(null);
        return;
      }

      if (isDrawingRef.current && draftStroke) {
        isDrawingRef.current = false;
        if (draftStroke.points.length >= 4) {
          onSaveObject(draftStroke);
        }
        setDraftStroke(null);
        return;
      }

      if (isDrawingRef.current && draftArrow) {
        isDrawingRef.current = false;
        onSaveObject(draftArrow);
        setDraftArrow(null);
        return;
      }

      if (isDrawingRef.current && draftBox) {
        isDrawingRef.current = false;
        const timestamp = nowIso();
        const nextZ = objects.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;
        const minZ = objects.reduce((min, o) => Math.min(min, o.zIndex), 1);
        const rawW = Math.abs(draftBox.endX - draftBox.startX);
        const rawH = Math.abs(draftBox.endY - draftBox.startY);
        const isClick = rawW < 12 && rawH < 12;

        if (draftBox.kind === 'section' || draftBox.kind === 'paper') {
          const isPaper = draftBox.kind === 'paper';
          const w = isClick ? (isPaper ? 560 : 380) : Math.max(80, Math.round(rawW));
          const h = isClick ? (isPaper ? 400 : 260) : Math.max(60, Math.round(rawH));
          const x = snapValue(
            isClick && isPaper ? draftBox.startX - w / 2 : Math.min(draftBox.startX, draftBox.endX),
            snapToGrid,
          );
          const y = snapValue(
            isClick && isPaper ? draftBox.startY - h / 2 : Math.min(draftBox.startY, draftBox.endY),
            snapToGrid,
          );
          const sameKindCount = objects.filter(
            (o) => o.type === 'section' && (isPaper ? o.variant === 'paper' : o.variant !== 'paper'),
          ).length;
          const section: SectionCanvasObject = {
            id: crypto.randomUUID(),
            projectId,
            frameId,
            type: 'section',
            variant: isPaper ? 'paper' : 'region',
            title: isPaper ? `Sketch ${sameKindCount + 1}` : `Region ${sameKindCount + 1}`,
            x,
            y,
            width: w,
            height: h,
            fill: isPaper ? '#faf9f5' : 'rgba(99, 102, 241, 0.06)',
            stroke: isPaper ? '#94a3b8' : '#818cf8',
            strokeWidth: isPaper ? 1.5 : 2,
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
          onSaveObject(section);
          onSelectIds([section.id]);
        } else if (draftBox.kind === 'rect') {
          const w = isClick ? 160 : Math.max(20, Math.round(rawW));
          const h = isClick ? 100 : Math.max(20, Math.round(rawH));
          const x = snapValue(
            isClick ? draftBox.startX - w / 2 : Math.min(draftBox.startX, draftBox.endX),
            snapToGrid,
          );
          const y = snapValue(
            isClick ? draftBox.startY - h / 2 : Math.min(draftBox.startY, draftBox.endY),
            snapToGrid,
          );
          const rect: RectCanvasObject = {
            id: crypto.randomUUID(),
            projectId,
            frameId,
            type: 'rect',
            x,
            y,
            width: w,
            height: h,
            fill: 'rgba(99, 102, 241, 0.14)',
            stroke: strokeColor,
            strokeWidth: Math.max(2, strokeWidth),
            cornerRadius: 6,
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
          onSaveObject(rect);
          onSelectIds([rect.id]);
        } else if (draftBox.kind === 'line') {
          const x1 = draftBox.startX;
          const y1 = draftBox.startY;
          const x2 = isClick ? x1 + 160 : draftBox.endX;
          const y2 = isClick ? y1 : draftBox.endY;
          const minX = Math.min(x1, x2);
          const minY = Math.min(y1, y2);
          const lineObj: ShapeCanvasObject = {
            id: crypto.randomUUID(),
            projectId,
            frameId,
            type: 'shape',
            shapeKind: 'line',
            x: snapValue(minX, snapToGrid),
            y: snapValue(minY, snapToGrid),
            width: Math.max(20, Math.abs(x2 - x1)),
            height: Math.max(4, Math.abs(y2 - y1)),
            points: [x1 - minX, y1 - minY, x2 - minX, y2 - minY],
            fill: 'transparent',
            stroke: strokeColor,
            strokeWidth: Math.max(2, strokeWidth),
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
          onSaveObject(lineObj);
          onSelectIds([lineObj.id]);
        } else {
          const w = isClick ? 120 : Math.max(24, Math.round(rawW));
          const h = isClick ? 120 : Math.max(24, Math.round(rawH));
          const x = snapValue(
            isClick ? draftBox.startX - w / 2 : Math.min(draftBox.startX, draftBox.endX),
            snapToGrid,
          );
          const y = snapValue(
            isClick ? draftBox.startY - h / 2 : Math.min(draftBox.startY, draftBox.endY),
            snapToGrid,
          );
          const shapeObj: ShapeCanvasObject = {
            id: crypto.randomUUID(),
            projectId,
            frameId,
            type: 'shape',
            shapeKind: draftBox.kind,
            x,
            y,
            width: w,
            height: h,
            fill: 'rgba(99, 102, 241, 0.14)',
            stroke: strokeColor,
            strokeWidth: Math.max(2, strokeWidth),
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
          onSaveObject(shapeObj);
          onSelectIds([shapeObj.id]);
        }
        setDraftBox(null);
      }
    };

    const handleDragStart = (obj: CanvasObject) => {
      // If Konva Transformer is already dragging multiple nodes in this gesture,
      // register this node without overwriting the lead node.
      if (multiDragRef.current && !multiDragRef.current.batchSaved) {
        multiDragRef.current.konvaDraggingIds.add(obj.id);
        multiDragRef.current.pendingEndIds.add(obj.id);
        return;
      }

      if (obj.type === 'section') {
        const children = objects
          .filter((o) => o.id !== obj.id && !o.locked && isObjectInsideSection(o, obj))
          .map((o) => ({ obj: o, origX: o.x, origY: o.y }));
        sectionDragRef.current = {
          section: obj,
          startX: obj.x,
          startY: obj.y,
          children,
        };
      } else {
        sectionDragRef.current = null;
      }

      if (selectedIds.includes(obj.id) && selectedIds.length > 1) {
        const sectionChildIds = new Set(
          sectionDragRef.current?.children.map((c) => c.obj.id) ?? [],
        );
        const peers = objects
          .filter(
            (o) =>
              o.id !== obj.id &&
              selectedIds.includes(o.id) &&
              !o.locked &&
              !sectionChildIds.has(o.id),
          )
          .map((o) => ({ obj: o, origX: o.x, origY: o.y }));
        multiDragRef.current =
          peers.length > 0
            ? {
                leadId: obj.id,
                startX: obj.x,
                startY: obj.y,
                peers,
                konvaDraggingIds: new Set([obj.id]),
                pendingEndIds: new Set([obj.id]),
                batchSaved: false,
              }
            : null;
      } else {
        multiDragRef.current = null;
      }
    };

    const handleDragMoveGuides = (draggedObj: CanvasObject, node: Konva.Node) => {
      if (multiDragRef.current && multiDragRef.current.leadId !== draggedObj.id) {
        return;
      }

      if (smartGuides) {
        const nextGuides: GuideLine[] = [];
        const threshold = 6;
        const nx = node.x();
        const ny = node.y();
        const childIds =
          draggedObj.type === 'section' && sectionDragRef.current
            ? new Set(sectionDragRef.current.children.map((c) => c.obj.id))
            : null;

        for (const other of objects) {
          if (
            other.id === draggedObj.id ||
            selectedIds.includes(other.id) ||
            childIds?.has(other.id) ||
            !other.visible
          ) {
            continue;
          }
          // When moving a Section / Sketch Paper, don't snap to individual pen strokes
          if (draggedObj.type === 'section' && (other.type === 'stroke' || other.type === 'arrow')) {
            continue;
          }
          if (Math.abs(nx - other.x) < threshold) {
            node.x(other.x);
            nextGuides.push({ orientation: 'V', position: other.x });
          }
          if (Math.abs(ny - other.y) < threshold) {
            node.y(other.y);
            nextGuides.push({ orientation: 'H', position: other.y });
          }
        }
        setGuides(nextGuides);
      } else {
        setGuides([]);
      }

      const videoOffsets: Record<string, { dx: number; dy: number }> = {};

      if (draggedObj.type === 'section' && sectionDragRef.current) {
        const dx = node.x() - sectionDragRef.current.startX;
        const dy = node.y() - sectionDragRef.current.startY;
        const stage = stageRef.current;
        for (const child of sectionDragRef.current.children) {
          const childNode = stage?.findOne(`#${child.obj.id}`);
          if (childNode) {
            childNode.x(child.origX + dx);
            childNode.y(child.origY + dy);
          }
          if (child.obj.type === 'link' && isVideoLinkProvider(child.obj.provider)) {
            videoOffsets[child.obj.id] = { dx, dy };
          }
        }
      }

      if (multiDragRef.current && multiDragRef.current.leadId === draggedObj.id) {
        const dx = node.x() - multiDragRef.current.startX;
        const dy = node.y() - multiDragRef.current.startY;
        const stage = stageRef.current;
        for (const peer of multiDragRef.current.peers) {
          if (!multiDragRef.current.konvaDraggingIds.has(peer.obj.id)) {
            const peerNode = stage?.findOne(`#${peer.obj.id}`);
            if (peerNode) {
              peerNode.x(peer.origX + dx);
              peerNode.y(peer.origY + dy);
            }
          }
          if (peer.obj.type === 'link' && isVideoLinkProvider(peer.obj.provider)) {
            videoOffsets[peer.obj.id] = { dx, dy };
          }
        }
      }

      if (Object.keys(videoOffsets).length > 0) {
        setSectionVideoOffsets(videoOffsets);
      }
    };

    const handleSelectClick = (obj: CanvasObject, e: Konva.KonvaEventObject<MouseEvent>) => {
      if (tool !== 'select') return;
      const groupMembers = obj.groupId
        ? objects.filter((o) => o.groupId === obj.groupId).map((o) => o.id)
        : [obj.id];

      if (e.evt.shiftKey) {
        const exists = groupMembers.every((id) => selectedIds.includes(id));
        if (exists) {
          onSelectIds(selectedIds.filter((id) => !groupMembers.includes(id)));
        } else {
          onSelectIds(Array.from(new Set([...selectedIds, ...groupMembers])));
        }
      } else {
        onSelectIds(groupMembers);
      }
    };

    const handleDragEnd = (obj: CanvasObject, node: Konva.Node) => {
      setGuides([]);
      const multi = multiDragRef.current;
      if (multi) {
        multi.pendingEndIds.delete(obj.id);
        if (multi.leadId !== obj.id) {
          if (multi.pendingEndIds.size === 0) {
            multiDragRef.current = null;
          }
          return;
        }
      }

      const x = snapValue(node.x(), snapToGrid);
      const y = snapValue(node.y(), snapToGrid);
      node.x(x);
      node.y(y);

      const activeMulti = multi && multi.leadId === obj.id ? multi : null;
      if (activeMulti) {
        activeMulti.batchSaved = true;
        if (activeMulti.pendingEndIds.size === 0) {
          multiDragRef.current = null;
        }
      }

      if (obj.type === 'section' && sectionDragRef.current) {
        const { startX, startY, children } = sectionDragRef.current;
        const dx = x - startX;
        const dy = y - startY;
        sectionDragRef.current = null;
        setSectionVideoOffsets({});
        const updatedSection: SectionCanvasObject = {
          ...obj,
          x,
          y,
          rotation: node.rotation(),
          scaleX: node.scaleX(),
          scaleY: node.scaleY(),
        };
        const extraPeers =
          activeMulti && (dx !== 0 || dy !== 0)
            ? activeMulti.peers.map((p) => ({
                ...p.obj,
                x: p.origX + dx,
                y: p.origY + dy,
              }))
            : [];
        if ((children.length > 0 || extraPeers.length > 0) && (dx !== 0 || dy !== 0)) {
          const updatedChildren = children.map((c) => ({
            ...c.obj,
            x: c.origX + dx,
            y: c.origY + dy,
          }));
          onSaveObjectsBatch([updatedSection, ...updatedChildren, ...extraPeers]);
          return;
        }
        onSaveObject(updatedSection);
        return;
      }

      const updatedLead: CanvasObject = {
        ...obj,
        x,
        y,
        rotation: node.rotation(),
        scaleX: node.scaleX(),
        scaleY: node.scaleY(),
      };

      if (activeMulti) {
        const dx = x - activeMulti.startX;
        const dy = y - activeMulti.startY;
        setSectionVideoOffsets({});
        if (dx !== 0 || dy !== 0) {
          const updatedPeers = activeMulti.peers.map((p) => ({
            ...p.obj,
            x: p.origX + dx,
            y: p.origY + dy,
          }));
          onSaveObjectsBatch([updatedLead, ...updatedPeers]);
          return;
        }
      }

      onSaveObject(updatedLead);
    };

    const handleTransformEnd = () => {
      const tr = transformerRef.current;
      if (!tr) return;
      const nodes = tr.nodes();
      const updated: CanvasObject[] = [];
      for (const node of nodes) {
        const orig = objects.find((o) => o.id === node.id());
        if (!orig) continue;
        updated.push({
          ...orig,
          x: node.x(),
          y: node.y(),
          rotation: node.rotation(),
          scaleX: node.scaleX(),
          scaleY: node.scaleY(),
        });
      }
      if (updated.length > 0) {
        onSaveObjectsBatch(updated);
      }
    };

    const sortedObjects = [...objects].sort((a, b) => {
      if (a.type === 'section' && b.type !== 'section') return -1;
      if (a.type !== 'section' && b.type === 'section') return 1;
      return a.zIndex - b.zIndex;
    });
    const allObjects: CanvasObject[] = [
      ...sortedObjects,
      ...(draftStroke ? [draftStroke] : []),
      ...(draftArrow ? [draftArrow] : []),
    ];

    return (
      <div
        ref={containerRef}
        className="flex-1 relative overflow-hidden bg-[#0b0d11] select-none"
        onContextMenu={(e) => {
          e.preventDefault();
          onContextMenu?.({
            clientX: e.clientX,
            clientY: e.clientY,
            objectIds: selectedIds,
          });
        }}
      >
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          scaleX={viewport.zoom}
          scaleY={viewport.zoom}
          x={viewport.panX}
          y={viewport.panY}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          style={{
            cursor:
              spacePressed || tool === 'pan'
                ? 'grab'
                : tool === 'select'
                  ? 'default'
                  : 'crosshair',
          }}
        >
          <Layer>
            {(mode === 'frame' || showFrameBorder) && (
              <KonvaGroup>
                <Rect
                  name={mode === 'frame' ? 'frame-bg' : 'frame-border-guide'}
                  x={0}
                  y={0}
                  width={activeFrameW}
                  height={activeFrameH}
                  fill={mode === 'frame' ? frameBackground : 'transparent'}
                  stroke="#6366f1"
                  strokeWidth={2 / viewport.zoom}
                  dash={mode === 'frame' ? undefined : [8 / viewport.zoom, 6 / viewport.zoom]}
                  listening={mode === 'frame'}
                />
                <Rect
                  x={0}
                  y={-22 / viewport.zoom}
                  width={120 / viewport.zoom}
                  height={18 / viewport.zoom}
                  fill="#4f46e5"
                  cornerRadius={4 / viewport.zoom}
                  listening={false}
                />
                <Text
                  x={6 / viewport.zoom}
                  y={-19 / viewport.zoom}
                  text={`${activeFrameW} × ${activeFrameH}`}
                  fontSize={11 / viewport.zoom}
                  fontStyle="bold"
                  fill="#ffffff"
                  listening={false}
                />
                {onFrameResize && (
                  <Rect
                    x={activeFrameW - 7 / viewport.zoom}
                    y={activeFrameH - 7 / viewport.zoom}
                    width={14 / viewport.zoom}
                    height={14 / viewport.zoom}
                    fill="#818cf8"
                    stroke="#ffffff"
                    strokeWidth={1.5 / viewport.zoom}
                    cornerRadius={3 / viewport.zoom}
                    draggable
                    onMouseEnter={(e) => {
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = 'nwse-resize';
                    }}
                    onMouseLeave={(e) => {
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = 'default';
                    }}
                    onDragMove={(e) => {
                      const nextW = Math.max(
                        320,
                        Math.min(7680, Math.round((e.target.x() + 7 / viewport.zoom) / 10) * 10),
                      );
                      const nextH = Math.max(
                        240,
                        Math.min(4320, Math.round((e.target.y() + 7 / viewport.zoom) / 10) * 10),
                      );
                      setResizingFrameSize({ width: nextW, height: nextH });
                    }}
                    onDragEnd={(e) => {
                      const nextW = Math.max(
                        320,
                        Math.min(7680, Math.round((e.target.x() + 7 / viewport.zoom) / 10) * 10),
                      );
                      const nextH = Math.max(
                        240,
                        Math.min(4320, Math.round((e.target.y() + 7 / viewport.zoom) / 10) * 10),
                      );
                      setResizingFrameSize(null);
                      onFrameResize(nextW, nextH);
                    }}
                  />
                )}
              </KonvaGroup>
            )}

            {allObjects.map((obj) => {
              if (!obj.visible) return null;
              const isSelectable =
                (tool === 'select' ||
                  (tool === 'marquee' && selectedIds.includes(obj.id))) &&
                !obj.locked &&
                !spacePressed;
              const commonProps = {
                id: obj.id,
                x: obj.x,
                y: obj.y,
                rotation: obj.rotation,
                scaleX: obj.scaleX,
                scaleY: obj.scaleY,
                opacity: obj.opacity,
                draggable: isSelectable,
                onClick: (e: Konva.KonvaEventObject<MouseEvent>) =>
                  handleSelectClick(obj, e),
                onDragStart: () => handleDragStart(obj),
                onDragMove: (e: Konva.KonvaEventObject<DragEvent>) =>
                  handleDragMoveGuides(obj, e.target),
                onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
                  handleDragEnd(obj, e.target),
                onTransformEnd: handleTransformEnd,
              };

              if (obj.type === 'stroke') {
                return (
                  <Line
                    key={obj.id}
                    {...commonProps}
                    points={obj.points}
                    stroke={obj.stroke}
                    strokeWidth={obj.strokeWidth}
                    tension={obj.tension ?? 0.4}
                    lineCap="round"
                    lineJoin="round"
                  />
                );
              }

              if (obj.type === 'arrow') {
                return (
                  <KonvaArrow
                    key={obj.id}
                    {...commonProps}
                    points={obj.points}
                    stroke={obj.stroke}
                    fill={obj.stroke}
                    strokeWidth={obj.strokeWidth}
                    pointerLength={obj.pointerLength ?? 12}
                    pointerWidth={obj.pointerWidth ?? 10}
                  />
                );
              }

              if (obj.type === 'rect') {
                return (
                  <Rect
                    key={obj.id}
                    {...commonProps}
                    width={obj.width}
                    height={obj.height}
                    fill={obj.fill}
                    stroke={obj.stroke}
                    strokeWidth={obj.strokeWidth}
                    cornerRadius={obj.cornerRadius ?? 0}
                  />
                );
              }

              if (obj.type === 'text') {
                return (
                  <Text
                    key={obj.id}
                    {...commonProps}
                    text={obj.text}
                    fontSize={obj.fontSize}
                    fontFamily={obj.fontFamily}
                    fill={obj.fill}
                    width={obj.width}
                    onDblClick={() => {
                      setPromptConfig({
                        title: 'Edit Text',
                        confirmLabel: 'Save',
                        fields: [
                          {
                            key: 'text',
                            label: 'Text',
                            defaultValue: obj.text,
                            multiline: true,
                          },
                        ],
                        onConfirm: (values) => {
                          const next = values.text;
                          if (next !== undefined) onSaveObject({ ...obj, text: next });
                        },
                      });
                    }}
                  />
                );
              }

              if (obj.type === 'sticky') {
                return (
                  <KonvaGroup
                    key={obj.id}
                    {...commonProps}
                    onDblClick={() => {
                      setPromptConfig({
                        title: 'Edit Sticky Note',
                        confirmLabel: 'Save',
                        fields: [
                          {
                            key: 'text',
                            label: 'Sticky note text',
                            defaultValue: obj.text,
                            multiline: true,
                          },
                        ],
                        onConfirm: (values) => {
                          const next = values.text;
                          if (next !== undefined) onSaveObject({ ...obj, text: next });
                        },
                      });
                    }}
                  >
                    <Rect
                      width={obj.width}
                      height={obj.height}
                      fill={obj.backgroundColor}
                      cornerRadius={6}
                      shadowColor="#000"
                      shadowBlur={8}
                      shadowOpacity={0.35}
                    />
                    <Text
                      x={10}
                      y={10}
                      width={obj.width - 20}
                      height={obj.height - 20}
                      text={obj.text}
                      fontSize={obj.fontSize}
                      fill={obj.textColor}
                      fontFamily="Inter, system-ui, sans-serif"
                    />
                  </KonvaGroup>
                );
              }

              if (obj.type === 'link') {
                const l = obj as LinkCanvasObject;
                const badgeColor =
                  l.provider === 'youtube'
                    ? '#ef4444'
                    : l.provider === 'tiktok'
                      ? '#ec4899'
                      : l.provider === 'facebook'
                        ? '#3b82f6'
                        : '#6366f1';
                return (
                  <KonvaGroup
                    key={obj.id}
                    {...commonProps}
                    onDblClick={() => window.open(l.url, '_blank', 'noopener,noreferrer')}
                  >
                    <Rect
                      width={l.width}
                      height={l.height}
                      fill="#181c26"
                      stroke={badgeColor}
                      strokeWidth={1.5}
                      cornerRadius={8}
                    />
                    <Rect x={10} y={10} width={76} height={18} fill={badgeColor} cornerRadius={4} />
                    <Text
                      x={10}
                      y={13}
                      width={76}
                      align="center"
                      text={l.provider.toUpperCase()}
                      fontSize={10}
                      fontStyle="bold"
                      fill="#ffffff"
                    />
                    <Text
                      x={10}
                      y={36}
                      width={l.width - 20}
                      text={l.title}
                      fontSize={13}
                      fontStyle="bold"
                      fill="#f4f4f5"
                      ellipsis
                    />
                    <Text
                      x={10}
                      y={56}
                      width={l.width - 20}
                      text={l.url}
                      fontSize={11}
                      fill="#94a3b8"
                      ellipsis
                    />
                  </KonvaGroup>
                );
              }

              if (obj.type === 'media') {
                const m = obj as MediaCardCanvasObject;
                return (
                  <KonvaGroup key={obj.id} {...commonProps}>
                    <Rect
                      width={m.width}
                      height={m.height}
                      fill="#171b24"
                      stroke="#475569"
                      strokeWidth={1.5}
                      cornerRadius={8}
                    />
                    <Text
                      x={12}
                      y={12}
                      text={m.mediaKind.toUpperCase()}
                      fontSize={10}
                      fontStyle="bold"
                      fill="#38bdf8"
                    />
                    <Text
                      x={12}
                      y={32}
                      width={m.width - 24}
                      text={m.title}
                      fontSize={13}
                      fill="#e4e4e7"
                      ellipsis
                    />
                    <Text
                      x={12}
                      y={54}
                      width={m.width - 24}
                      text={m.mimeType}
                      fontSize={11}
                      fill="#71717a"
                      ellipsis
                    />
                  </KonvaGroup>
                );
              }

              if (obj.type === 'section') {
                const isPaper = obj.variant === 'paper';
                return (
                  <KonvaGroup
                    key={obj.id}
                    {...commonProps}
                    onDblClick={() => {
                      setPromptConfig({
                        title: isPaper ? 'Rename Sketch Paper' : 'Rename Region / Section',
                        confirmLabel: 'Rename',
                        fields: [
                          {
                            key: 'title',
                            label: 'Title',
                            defaultValue: obj.title,
                          },
                        ],
                        onConfirm: (values) => {
                          const next = values.title?.trim();
                          if (next) onSaveObject({ ...obj, title: next });
                        },
                      });
                    }}
                  >
                    <Rect
                      width={obj.width}
                      height={obj.height}
                      fill={obj.fill}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      cornerRadius={isPaper ? 4 : 8}
                      dash={isPaper ? undefined : [8, 6]}
                      shadowColor={isPaper ? 'rgba(0,0,0,0.45)' : undefined}
                      shadowBlur={isPaper ? 18 : 0}
                      shadowOffsetY={isPaper ? 6 : 0}
                    />
                    <Rect
                      x={0}
                      y={-22}
                      width={Math.max(92, Math.min(obj.width, obj.title.length * 8 + 20))}
                      height={20}
                      fill={isPaper ? '#334155' : obj.stroke}
                      cornerRadius={[5, 5, 0, 0]}
                    />
                    <Text
                      x={8}
                      y={-17}
                      text={obj.title}
                      fontSize={11}
                      fontStyle="bold"
                      fill="#ffffff"
                    />
                  </KonvaGroup>
                );
              }

              if (obj.type === 'shape') {
                if (obj.shapeKind === 'circle') {
                  return (
                    <KonvaEllipse
                      key={obj.id}
                      {...commonProps}
                      x={obj.x + obj.width / 2}
                      y={obj.y + obj.height / 2}
                      radiusX={obj.width / 2}
                      radiusY={obj.height / 2}
                      offsetX={0}
                      offsetY={0}
                      fill={obj.fill}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      onDragEnd={(e: Konva.KonvaEventObject<DragEvent>) => {
                        setGuides([]);
                        const nx = snapValue(e.target.x() - obj.width / 2, snapToGrid);
                        const ny = snapValue(e.target.y() - obj.height / 2, snapToGrid);
                        e.target.x(nx + obj.width / 2);
                        e.target.y(ny + obj.height / 2);
                        onSaveObject({
                          ...obj,
                          x: nx,
                          y: ny,
                          rotation: e.target.rotation(),
                          scaleX: e.target.scaleX(),
                          scaleY: e.target.scaleY(),
                        });
                      }}
                    />
                  );
                }
                if (obj.shapeKind === 'triangle') {
                  return (
                    <Line
                      key={obj.id}
                      {...commonProps}
                      points={[
                        obj.width / 2,
                        0,
                        obj.width,
                        obj.height,
                        0,
                        obj.height,
                      ]}
                      closed
                      fill={obj.fill}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      lineJoin="round"
                    />
                  );
                }
                if (obj.shapeKind === 'diamond') {
                  return (
                    <Line
                      key={obj.id}
                      {...commonProps}
                      points={[
                        obj.width / 2,
                        0,
                        obj.width,
                        obj.height / 2,
                        obj.width / 2,
                        obj.height,
                        0,
                        obj.height / 2,
                      ]}
                      closed
                      fill={obj.fill}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      lineJoin="round"
                    />
                  );
                }
                if (obj.shapeKind === 'star') {
                  const outerR = Math.min(obj.width, obj.height) / 2;
                  return (
                    <KonvaStar
                      key={obj.id}
                      {...commonProps}
                      x={obj.x + obj.width / 2}
                      y={obj.y + obj.height / 2}
                      numPoints={5}
                      innerRadius={outerR * 0.45}
                      outerRadius={outerR}
                      fill={obj.fill}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      onDragEnd={(e: Konva.KonvaEventObject<DragEvent>) => {
                        setGuides([]);
                        const nx = snapValue(e.target.x() - obj.width / 2, snapToGrid);
                        const ny = snapValue(e.target.y() - obj.height / 2, snapToGrid);
                        e.target.x(nx + obj.width / 2);
                        e.target.y(ny + obj.height / 2);
                        onSaveObject({
                          ...obj,
                          x: nx,
                          y: ny,
                          rotation: e.target.rotation(),
                          scaleX: e.target.scaleX(),
                          scaleY: e.target.scaleY(),
                        });
                      }}
                    />
                  );
                }
                if (obj.shapeKind === 'line') {
                  return (
                    <Line
                      key={obj.id}
                      {...commonProps}
                      points={obj.points ?? [0, 0, obj.width, 0]}
                      stroke={obj.stroke}
                      strokeWidth={obj.strokeWidth}
                      lineCap="round"
                    />
                  );
                }
              }

              if (obj.type === 'image') {
                return (
                  <LoadedKonvaImage
                    key={obj.id}
                    obj={obj}
                    resolveImageUrl={resolveImageUrl}
                    commonProps={commonProps}
                  />
                );
              }

              return null;
            })}

            {/* Smart Alignment Guides */}
            {guides.map((g, idx) =>
              g.orientation === 'V' ? (
                <Line
                  key={`g-${idx}`}
                  points={[g.position, -5000, g.position, 5000]}
                  stroke="#38bdf8"
                  strokeWidth={1 / viewport.zoom}
                  dash={[4, 4]}
                />
              ) : (
                <Line
                  key={`g-${idx}`}
                  points={[-5000, g.position, 5000, g.position]}
                  stroke="#38bdf8"
                  strokeWidth={1 / viewport.zoom}
                  dash={[4, 4]}
                />
              ),
            )}

            {/* Draft Box Preview (Section or Shape) */}
            {draftBox && (
              <Rect
                x={Math.min(draftBox.startX, draftBox.endX)}
                y={Math.min(draftBox.startY, draftBox.endY)}
                width={Math.max(4, Math.abs(draftBox.endX - draftBox.startX))}
                height={Math.max(4, Math.abs(draftBox.endY - draftBox.startY))}
                fill={
                  draftBox.kind === 'paper'
                    ? 'rgba(250, 249, 245, 0.88)'
                    : draftBox.kind === 'section'
                      ? 'rgba(99, 102, 241, 0.08)'
                      : 'rgba(99, 102, 241, 0.16)'
                }
                stroke={
                  draftBox.kind === 'paper'
                    ? '#94a3b8'
                    : draftBox.kind === 'section'
                      ? '#818cf8'
                      : strokeColor
                }
                strokeWidth={2 / viewport.zoom}
                dash={draftBox.kind === 'paper' ? undefined : [6, 4]}
              />
            )}

            {/* Marquee / Lasso Box */}
            {marquee && (
              <Rect
                x={Math.min(marquee.x1, marquee.x2)}
                y={Math.min(marquee.y1, marquee.y2)}
                width={Math.abs(marquee.x2 - marquee.x1)}
                height={Math.abs(marquee.y2 - marquee.y1)}
                fill="rgba(99, 102, 241, 0.14)"
                stroke="#818cf8"
                strokeWidth={1 / viewport.zoom}
                dash={[4, 4]}
              />
            )}

            <Transformer
              ref={transformerRef}
              rotateEnabled
              borderStroke="#6366f1"
              anchorStroke="#6366f1"
              anchorFill="#eef2ff"
              anchorSize={8}
            />
          </Layer>
        </Stage>

        {/* Playable Video Link Overlays (YouTube, Facebook, TikTok) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          {objects
            .filter(
              (obj): obj is LinkCanvasObject =>
                obj.visible && obj.type === 'link' && isVideoLinkProvider(obj.provider),
            )
            .map((linkObj) => {
              const embedUrl = getVideoEmbedUrl(linkObj.url, linkObj.provider);
              const isDraggingThis = videoCardDrag?.obj.id === linkObj.id;
              const secOff = sectionVideoOffsets[linkObj.id];
              const effX = (isDraggingThis ? videoCardDrag.previewX : linkObj.x) + (secOff?.dx ?? 0);
              const effY = (isDraggingThis ? videoCardDrag.previewY : linkObj.y) + (secOff?.dy ?? 0);
              const effW = isDraggingThis ? videoCardDrag.previewW : linkObj.width * linkObj.scaleX;
              const effH = isDraggingThis ? videoCardDrag.previewH : linkObj.height * linkObj.scaleY;
              const screenX = viewport.panX + effX * viewport.zoom;
              const screenY = viewport.panY + effY * viewport.zoom;
              const screenW = Math.max(120, effW * viewport.zoom);
              const screenH = Math.max(90, effH * viewport.zoom);
              const isSelected = selectedIds.includes(linkObj.id);
              const interactive = tool === 'select' && !spacePressed;
              const badgeColor =
                linkObj.provider === 'youtube'
                  ? 'bg-red-600'
                  : linkObj.provider === 'tiktok'
                    ? 'bg-pink-600'
                    : 'bg-blue-600';

              return (
                <div
                  key={`video-${linkObj.id}`}
                  style={{
                    left: screenX,
                    top: screenY,
                    width: screenW,
                    height: screenH,
                    transform: `rotate(${linkObj.rotation}deg)`,
                    transformOrigin: 'top left',
                    opacity: linkObj.opacity,
                  }}
                  className={`absolute rounded-lg overflow-hidden border bg-[#12161f] shadow-xl flex flex-col ${
                    isSelected ? 'border-indigo-400 ring-2 ring-indigo-500/40' : 'border-zinc-700'
                  } ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
                >
                  <div
                    onMouseDown={(e) => {
                      if (!interactive || linkObj.locked) return;
                      if ((e.target as HTMLElement).closest('button')) return;
                      e.stopPropagation();
                      e.preventDefault();
                      onSelectIds([linkObj.id]);
                      setVideoCardDrag({
                        obj: linkObj,
                        mode: 'move',
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: linkObj.x,
                        origY: linkObj.y,
                        origW: linkObj.width * linkObj.scaleX,
                        origH: linkObj.height * linkObj.scaleY,
                        previewX: linkObj.x,
                        previewY: linkObj.y,
                        previewW: linkObj.width * linkObj.scaleX,
                        previewH: linkObj.height * linkObj.scaleY,
                      });
                    }}
                    className="h-7 px-2 bg-[#171c26] border-b border-zinc-800 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing shrink-0 select-none"
                    title="Drag here to move video card"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-white shrink-0 ${badgeColor}`}
                      >
                        {linkObj.provider}
                      </span>
                      <span className="text-[11px] text-zinc-200 truncate font-medium">
                        {linkObj.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.open(linkObj.url, '_blank', 'noopener,noreferrer');
                      }}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 shrink-0"
                      title="Open original link"
                    >
                      Open
                    </button>
                  </div>
                  <div className="flex-1 bg-black relative min-h-0">
                    {embedUrl ? (
                      <iframe
                        src={embedUrl}
                        title={linkObj.title}
                        className={`w-full h-full border-0 ${videoCardDrag ? 'pointer-events-none' : ''}`}
                        referrerPolicy="strict-origin-when-cross-origin"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center gap-2">
                        <span className="text-[11px] text-zinc-400 break-all line-clamp-2">
                          {linkObj.url}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            window.open(linkObj.url, '_blank', 'noopener,noreferrer')
                          }
                          className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                        >
                          Play in Browser
                        </button>
                      </div>
                    )}
                    {interactive && !linkObj.locked && (
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          onSelectIds([linkObj.id]);
                          setVideoCardDrag({
                            obj: linkObj,
                            mode: 'resize',
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: linkObj.x,
                            origY: linkObj.y,
                            origW: linkObj.width * linkObj.scaleX,
                            origH: linkObj.height * linkObj.scaleY,
                            previewX: linkObj.x,
                            previewY: linkObj.y,
                            previewW: linkObj.width * linkObj.scaleX,
                            previewH: linkObj.height * linkObj.scaleY,
                          });
                        }}
                        className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize bg-indigo-500/70 hover:bg-indigo-400 rounded-tl"
                        title="Drag to resize video"
                      />
                    )}
                  </div>
                </div>
              );
            })}
        </div>
        <PromptModal
          config={promptConfig}
          onClose={() => setPromptConfig(null)}
        />
      </div>
    );
  },
);

CanvasBoard.displayName = 'CanvasBoard';
