import type { CanvasObject, SectionCanvasObject } from '../models/domain';

export function getApproxSize(obj: CanvasObject): { width: number; height: number } {
  if (
    'width' in obj &&
    'height' in obj &&
    typeof obj.width === 'number' &&
    typeof obj.height === 'number'
  ) {
    return { width: obj.width * obj.scaleX, height: obj.height * obj.scaleY };
  }
  if (obj.type === 'text') {
    return {
      width: (obj.width ?? 180) * obj.scaleX,
      height: obj.fontSize * 1.4 * obj.scaleY,
    };
  }
  if ((obj.type === 'stroke' || obj.type === 'arrow') && obj.points.length >= 2) {
    const xs = obj.points.filter((_, i) => i % 2 === 0);
    const ys = obj.points.filter((_, i) => i % 2 === 1);
    return {
      width: Math.max(20, (Math.max(...xs) - Math.min(...xs)) * obj.scaleX),
      height: Math.max(20, (Math.max(...ys) - Math.min(...ys)) * obj.scaleY),
    };
  }
  return { width: 120, height: 80 };
}

export function getObjectBounds(obj: CanvasObject): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if ((obj.type === 'stroke' || obj.type === 'arrow') && obj.points.length >= 2) {
    const xs = obj.points.filter((_, i) => i % 2 === 0);
    const ys = obj.points.filter((_, i) => i % 2 === 1);
    return {
      minX: obj.x + Math.min(...xs) * obj.scaleX,
      maxX: obj.x + Math.max(...xs) * obj.scaleX,
      minY: obj.y + Math.min(...ys) * obj.scaleY,
      maxY: obj.y + Math.max(...ys) * obj.scaleY,
    };
  }
  const sz = getApproxSize(obj);
  return {
    minX: obj.x,
    minY: obj.y,
    maxX: obj.x + sz.width,
    maxY: obj.y + sz.height,
  };
}

export function getObjectCenter(obj: CanvasObject): { cx: number; cy: number } {
  if ((obj.type === 'stroke' || obj.type === 'arrow') && obj.points.length >= 2) {
    const xs = obj.points.filter((_, i) => i % 2 === 0);
    const ys = obj.points.filter((_, i) => i % 2 === 1);
    return {
      cx: obj.x + ((Math.min(...xs) + Math.max(...xs)) / 2) * obj.scaleX,
      cy: obj.y + ((Math.min(...ys) + Math.max(...ys)) / 2) * obj.scaleY,
    };
  }
  const sz = getApproxSize(obj);
  return { cx: obj.x + sz.width / 2, cy: obj.y + sz.height / 2 };
}

export function isObjectInsideSection(
  obj: CanvasObject,
  section: SectionCanvasObject,
): boolean {
  if (obj.id === section.id || !obj.visible) return false;
  if (obj.type === 'section') return false;
  if (obj.zIndex < section.zIndex) return false;
  const { cx, cy } = getObjectCenter(obj);
  const sw = section.width * section.scaleX;
  const sh = section.height * section.scaleY;
  return (
    cx >= section.x &&
    cx <= section.x + sw &&
    cy >= section.y &&
    cy <= section.y + sh
  );
}
