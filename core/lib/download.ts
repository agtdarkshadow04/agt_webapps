/** Saves `blob` as a file named `fileName` through a temporary link. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking right after click() can cancel a large download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
