import React, { useEffect, useRef, useState } from 'react';
import {
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import type {
  CanvasObject,
  Frame,
  ImageCanvasObject,
  RectCanvasObject,
  StrokeCanvasObject,
  TextCanvasObject,
} from '../../core/models/domain';
import { createSyncMeta, nowIso } from '../../core/services/ProjectService';
import { PromptModal, type PromptModalConfig } from '../../ui/PromptModal';

export type CanvasTool = 'select' | 'pen' | 'rect' | 'text';

interface StoryboardCanvasProps {
  projectId: string;
  frame: Frame | null;
  canvasWidth: number;
  canvasHeight: number;
  objects: CanvasObject[];
  tool: CanvasTool;
  strokeColor: string;
  strokeWidth: number;
  selectedObjectId: string | null;
  onSelectObject: (objectId: string | null) => void;
  onSaveObject: (obj: CanvasObject) => void;
  resolveImageUrl: (assetId: string) => Promise<string | null>;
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

export const StoryboardCanvas: React.FC<StoryboardCanvasProps> = ({
  projectId,
  frame,
  canvasWidth,
  canvasHeight,
  objects,
  tool,
  strokeColor,
  strokeWidth,
  selectedObjectId,
  onSelectObject,
  onSaveObject,
  resolveImageUrl,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);

  const [viewport, setViewport] = useState({ width: 900, height: 520 });
  const [draftStroke, setDraftStroke] = useState<StrokeCanvasObject | null>(null);
  const [promptConfig, setPromptConfig] = useState<PromptModalConfig | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewport({
        width: Math.max(320, el.clientWidth - 32),
        height: Math.max(240, el.clientHeight - 32),
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const tr = transformerRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;

    if (tool !== 'select' || !selectedObjectId) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }

    const node = stage.findOne(`#${selectedObjectId}`);
    if (node) {
      tr.nodes([node]);
    } else {
      tr.nodes([]);
    }
    tr.getLayer()?.batchDraw();
  }, [selectedObjectId, objects, tool]);

  const scale = Math.min(
    viewport.width / canvasWidth,
    viewport.height / canvasHeight,
    1,
  );

  const stageWidth = Math.round(canvasWidth * scale);
  const stageHeight = Math.round(canvasHeight * scale);

  const getLogicalPointer = (): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return { x: pos.x / scale, y: pos.y / scale };
  };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!frame) return;
    const clickedOnEmpty = e.target === e.target.getStage() || e.target.name() === 'frame-bg';

    if (tool === 'select') {
      if (clickedOnEmpty) {
        onSelectObject(null);
      }
      return;
    }

    const pt = getLogicalPointer();
    if (!pt) return;
    const timestamp = nowIso();
    const nextZ = objects.reduce((max, o) => Math.max(max, o.zIndex), 0) + 1;

    if (tool === 'pen') {
      isDrawingRef.current = true;
      setDraftStroke({
        id: crypto.randomUUID(),
        projectId,
        frameId: frame.id,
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

    if (tool === 'rect') {
      const rect: RectCanvasObject = {
        id: crypto.randomUUID(),
        projectId,
        frameId: frame.id,
        type: 'rect',
        x: pt.x - 80,
        y: pt.y - 50,
        width: 160,
        height: 100,
        fill: 'rgba(99, 102, 241, 0.16)',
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
      onSelectObject(rect.id);
      return;
    }

    if (tool === 'text') {
      const textX = pt.x;
      const textY = pt.y;
      setPromptConfig({
        title: 'Add Storyboard Note',
        confirmLabel: 'Add',
        fields: [
          {
            key: 'text',
            label: 'Storyboard note or dialogue',
            defaultValue: 'Shot Note',
            multiline: true,
          },
        ],
        onConfirm: (values) => {
          const textVal = values.text;
          if (!textVal || !textVal.trim()) return;
          const textObj: TextCanvasObject = {
            id: crypto.randomUUID(),
            projectId,
            frameId: frame.id,
            type: 'text',
            x: textX,
            y: textY,
            text: textVal,
            fontSize: 28,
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
          onSelectObject(textObj.id);
        },
      });
    }
  };

  const handleStageMouseMove = () => {
    if (!isDrawingRef.current || !draftStroke) return;
    const pt = getLogicalPointer();
    if (!pt) return;
    setDraftStroke((prev) =>
      prev
        ? {
            ...prev,
            points: [...prev.points, pt.x, pt.y],
          }
        : null,
    );
  };

  const handleStageMouseUp = () => {
    if (!isDrawingRef.current || !draftStroke) return;
    isDrawingRef.current = false;
    if (draftStroke.points.length >= 4) {
      onSaveObject(draftStroke);
    }
    setDraftStroke(null);
  };

  const handleTransformOrDragEnd = (obj: CanvasObject, node: Konva.Node) => {
    onSaveObject({
      ...obj,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      scaleX: node.scaleX(),
      scaleY: node.scaleY(),
    });
  };

  if (!frame) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#0b0d11] text-zinc-500 text-sm">
        Select or create a storyboard frame to begin drawing.
      </div>
    );
  }

  const allObjects = draftStroke ? [...objects, draftStroke] : objects;

  return (
    <div
      ref={containerRef}
      className="flex-1 flex flex-col items-center justify-center bg-[#0b0d11] overflow-hidden relative p-4"
    >
      <div className="rounded-lg shadow-2xl ring-1 ring-zinc-800 overflow-hidden bg-zinc-950">
        <Stage
          ref={stageRef}
          width={stageWidth}
          height={stageHeight}
          scaleX={scale}
          scaleY={scale}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          onTouchStart={handleStageMouseDown}
          onTouchMove={handleStageMouseMove}
          onTouchEnd={handleStageMouseUp}
          style={{
            cursor: tool === 'pen' ? 'crosshair' : tool === 'select' ? 'default' : 'cell',
          }}
        >
          <Layer>
            <Rect
              name="frame-bg"
              x={0}
              y={0}
              width={canvasWidth}
              height={canvasHeight}
              fill={frame.backgroundColor}
            />

            {allObjects.map((obj) => {
              if (!obj.visible) return null;
              const isSelectable = tool === 'select' && !obj.locked;
              const commonProps = {
                id: obj.id,
                x: obj.x,
                y: obj.y,
                rotation: obj.rotation,
                scaleX: obj.scaleX,
                scaleY: obj.scaleY,
                opacity: obj.opacity,
                draggable: isSelectable,
                onClick: () => {
                  if (tool === 'select') onSelectObject(obj.id);
                },
                onTap: () => {
                  if (tool === 'select') onSelectObject(obj.id);
                },
                onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
                  handleTransformOrDragEnd(obj, e.target),
                onTransformEnd: (e: Konva.KonvaEventObject<Event>) =>
                  handleTransformOrDragEnd(obj, e.target),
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
                  />
                );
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
      </div>

      <div className="mt-2 text-xs text-zinc-500 flex items-center gap-4">
        <span>
          {frame.name} • {canvasWidth}×{canvasHeight}
        </span>
        <span>Zoom: {Math.round(scale * 100)}%</span>
        <span>Objects: {objects.length}</span>
      </div>
      <PromptModal
        config={promptConfig}
        onClose={() => setPromptConfig(null)}
      />
    </div>
  );
};
