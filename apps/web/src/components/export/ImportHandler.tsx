import React, { useCallback, useRef } from 'react';
import { importFile } from '../../import/importText';
import { useUIStore } from '../../stores/uiStore';

/** The hidden file input the Import dialog's "Choose a file" uses, and dropping files on the canvas. */
export default function ImportHandler() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImport = useCallback(async (file: File) => {
    await importFile(file);
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleImport(file);
      // Reset input so the same file can be re-imported
      e.target.value = '';
    },
    [handleImport],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const file = e.dataTransfer.files[0];
      if (file) handleImport(file);
    },
    [handleImport],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return (
    <>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mavisdraw,.excalidraw,.drawio,.png,.json,.xml,.mmd,.mermaid,.md,.txt"
        onChange={handleFileChange}
        className="hidden"
        id="import-file-input"
      />
      {/* Drop zone overlay (covers the canvas area) */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        className="absolute inset-0 pointer-events-none"
        style={{ pointerEvents: 'none' }}
      />
    </>
  );
}

/** Open the Import dialog: paste text, or choose a file. */
export function openImportDialog() {
  useUIStore.getState().setShowImportDialog(true);
}

/** Open the file picker programmatically. */
export function chooseImportFile() {
  const input = document.getElementById('import-file-input') as HTMLInputElement;
  if (input) input.click();
}
