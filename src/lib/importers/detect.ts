export type FileFormat = 'csv' | 'parquet' | 'xlsx' | 'xls' | 'unknown';

function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  return sig.every((b, i) => bytes[i] === b);
}

/**
 * 以副檔名 + magic bytes 雙重判斷檔案格式。
 * @param name 檔名
 * @param head 檔案開頭位元組（至少 8 bytes 即可）
 */
export function detectFormat(name: string, head: Uint8Array): FileFormat {
  const ext = extOf(name);

  // PAR1 = Parquet
  if (startsWith(head, [0x50, 0x41, 0x52, 0x31])) return 'parquet';
  // D0 CF 11 E0 = OLE 複合文件（舊版 .xls）
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0])) return 'xls';
  // PK\x03\x04 = ZIP 容器；.xlsx/.xlsm 皆為 zip，SheetJS 一律當 xlsx 解析。
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return 'xlsx';

  // 純文字類靠副檔名。
  switch (ext) {
    case 'csv':
    case 'tsv':
    case 'txt':
      return 'csv';
    case 'parquet':
      return 'parquet';
    case 'xlsx':
    case 'xlsm':
      return 'xlsx';
    case 'xls':
      return 'xls';
    default:
      return 'unknown';
  }
}

/** 讀取檔案開頭位元組（預設 4KB），供格式偵測與編碼偵測使用。 */
export async function readHead(file: File, bytes = 4096): Promise<Uint8Array> {
  const slice = file.slice(0, Math.min(bytes, file.size));
  return new Uint8Array(await slice.arrayBuffer());
}
