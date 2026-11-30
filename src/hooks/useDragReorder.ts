import React, { useEffect, useRef, useState } from 'react';
import { moveItemInList } from '../lib/reorderHelpers';

interface UseDragReorderOptions<T> {
  items: T[];
  getId: (item: T) => string;
  enabled: boolean;
  onCommit: (orderedIds: string[]) => void;
}

/**
 * Reusable HTML5 Drag-and-Drop reordering hook for both table rows (`<tr>`) and grid cards (`<div>`).
 * Provides instant optimistic preview on drop and clean visual drag/over indicators without altering
 * table column widths or breaking links/inputs inside draggable rows.
 */
export function useDragReorder<T>({
  items,
  getId,
  enabled,
  onCommit,
}: UseDragReorderOptions<T>) {
  const [optimisticItems, setOptimisticItems] = useState<T[] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);

  // Clear optimistic override once fresh server items arrive (including renumbered IDs with swapped internalId/qrTokenId)
  const itemKeySignature = items
    .map((item) => {
      const rec = item as Record<string, unknown>;
      const identity = typeof rec.internalId === 'string' ? rec.internalId : '';
      const qr = typeof rec.qrTokenId === 'string' ? rec.qrTokenId : '';
      const updated = typeof rec.updatedAt === 'string' ? rec.updatedAt : '';
      return `${getId(item)}:${identity}:${qr}:${updated}`;
    })
    .join('|');
  useEffect(() => {
    setOptimisticItems(null);
  }, [itemKeySignature]);

  const orderedItems = optimisticItems ?? items;

  const commitMove = (fromId: string, toId: string) => {
    if (!enabled || !fromId || !toId || fromId === toId) return;
    const next = moveItemInList(orderedItems, fromId, toId, getId);
    const nextIds = next.map(getId);
    const currentIds = orderedItems.map(getId);
    if (nextIds.join('|') === currentIds.join('|')) return;

    setOptimisticItems(next);
    onCommit(nextIds);
  };

  const getDragProps = (id: string) => {
    if (!enabled) return {};
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        // Avoid interfering if user is selecting text inside an input/select/textarea
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'SELECT', 'TEXTAREA', 'OPTION'].includes(target.tagName)) {
          e.preventDefault();
          return;
        }
        draggingIdRef.current = id;
        setDraggingId(id);
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', id);
        } catch {
          // Ignore environments that restrict setData
        }
      },
      onDragOver: (e: React.DragEvent) => {
        if (!draggingIdRef.current) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverId !== id) {
          setDragOverId(id);
        }
      },
      onDragEnter: (e: React.DragEvent) => {
        if (!draggingIdRef.current) return;
        e.preventDefault();
        if (dragOverId !== id) {
          setDragOverId(id);
        }
      },
      onDragLeave: (e: React.DragEvent) => {
        const currentTarget = e.currentTarget as HTMLElement;
        const related = e.relatedTarget as Node | null;
        if (related && currentTarget.contains(related)) return;
        if (dragOverId === id) {
          setDragOverId(null);
        }
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const fromId =
          draggingIdRef.current ||
          (() => {
            try {
              return e.dataTransfer.getData('text/plain');
            } catch {
              return '';
            }
          })();
        draggingIdRef.current = null;
        setDraggingId(null);
        setDragOverId(null);
        if (fromId && fromId !== id) {
          commitMove(fromId, id);
        }
      },
      onDragEnd: () => {
        draggingIdRef.current = null;
        setDraggingId(null);
        setDragOverId(null);
      },
    };
  };

  const moveByOffset = (id: string, offset: -1 | 1) => {
    if (!enabled) return;
    const idx = orderedItems.findIndex((item) => getId(item) === id);
    const targetIdx = idx + offset;
    if (idx === -1 || targetIdx < 0 || targetIdx >= orderedItems.length) return;
    commitMove(id, getId(orderedItems[targetIdx]));
  };

  return {
    orderedItems,
    draggingId,
    dragOverId,
    isDragging: (id: string) => draggingId === id,
    isDragOver: (id: string) => dragOverId === id && draggingId !== id,
    getDragProps,
    moveByOffset,
    resetOptimistic: () => setOptimisticItems(null),
  };
}
