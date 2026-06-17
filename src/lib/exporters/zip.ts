import { zip, type Zippable } from 'fflate';

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

/** 以 fflate 將多個檔案打包成 ZIP Blob（CSV 壓縮收益高，level 1 求快）。 */
export function makeZip(entries: ZipEntry[]): Promise<Blob> {
  const files: Zippable = {};
  for (const e of entries) {
    files[e.name] = [e.bytes, { level: 1 }];
  }
  return new Promise((resolve, reject) => {
    zip(files, (err, data) => {
      if (err) reject(err);
      else resolve(new Blob([data], { type: 'application/zip' }));
    });
  });
}
