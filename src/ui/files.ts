/** Download di un file e richiesta di conferma, con i meccanismi standard del browser. */

export async function saveFile(name: string, data: BlobPart, mime: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function confirmAction(message: string): Promise<boolean> {
  return window.confirm(message);
}
