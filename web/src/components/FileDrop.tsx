"use client";

import { useLayoutEffect, useRef, useState, type DragEvent } from "react";

export const FILE_ACCEPT =
  ".pdf,.xlsx,.xls,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel";

export function isFileDragEvent(e: DragEvent) {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

export function isChatImageFile(file: File) {
  const type = file.type.toLowerCase();
  if (type === "image/png" || type === "image/jpeg") return true;
  const name = file.name.toLowerCase();
  return name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg");
}

export function useFileDrop(
  enabled: boolean,
  onFiles: (files: File[]) => void,
) {
  const [dragOver, setDragOver] = useState(false);
  const depthRef = useRef(0);
  const onFilesRef = useRef(onFiles);
  useLayoutEffect(() => {
    onFilesRef.current = onFiles;
  });

  function reset() {
    depthRef.current = 0;
    setDragOver(false);
  }

  return {
    dragOver,
    dropProps: {
      onDragEnter(e: DragEvent) {
        if (!enabled || !isFileDragEvent(e)) return;
        e.preventDefault();
        e.stopPropagation();
        depthRef.current += 1;
        setDragOver(true);
      },
      onDragOver(e: DragEvent) {
        if (!enabled || !isFileDragEvent(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
      },
      onDragLeave(e: DragEvent) {
        if (!enabled) return;
        e.preventDefault();
        e.stopPropagation();
        depthRef.current -= 1;
        if (depthRef.current <= 0) reset();
      },
      onDrop(e: DragEvent) {
        if (!enabled) return;
        e.preventDefault();
        e.stopPropagation();
        const files = Array.from(e.dataTransfer.files);
        reset();
        if (files.length) onFilesRef.current(files);
      },
    },
  };
}
