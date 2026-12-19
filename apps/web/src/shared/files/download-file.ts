interface DownloadedFile {
  readonly fileName: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly type: string;
}

export const downloadFile = ({ fileName, bytes, type }: DownloadedFile) => {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
