import React, { useCallback, useRef } from 'react';
import { importFile } from '../../import/importText';
import { useUIStore } from '../../stores/uiStore';

/** The hidden file input the Import dialog's "Choose a file" uses. (Files dropped: Canvas.tsx.) */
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

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".mavisdraw,.excalidraw,.drawio,.svg,.png,.json,.xml,.mmd,.mermaid,.md,.txt,.csv,.tsv"
        onChange={handleFileChange}
        className="hidden"
        id="import-file-input"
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
