export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'big5' | 'gb18030';

export interface EncodingGuess {
  encoding: Encoding;
  /** 是否有把握（BOM 或 UTF-8 嚴格解碼成功）。 */
  confident: boolean;
}

function hasBom(b: Uint8Array, sig: number[]): boolean {
  return sig.every((x, i) => b[i] === x);
}

/** 計算解碼後字串中的 U+FFFD（替換字元）數量，作為亂碼分數。 */
function replacementCount(bytes: Uint8Array, encoding: string): number {
  try {
    const text = new TextDecoder(encoding).decode(bytes);
    let count = 0;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 0xfffd) count++;
    }
    return count;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * 偵測文字檔編碼。流程：BOM → UTF-8 嚴格解碼 → Big5/GB18030 以替換字元數評分。
 * 本專案僅支援 UTF-8 CSV：非 UTF-8（confident===false 或非 utf-8）在匯入階段會被拒絕，
 * 並提示使用者另存為 UTF-8。
 */
export function detectEncoding(head: Uint8Array): EncodingGuess {
  if (hasBom(head, [0xef, 0xbb, 0xbf])) return { encoding: 'utf-8', confident: true };
  if (hasBom(head, [0xff, 0xfe])) return { encoding: 'utf-16le', confident: true };
  if (hasBom(head, [0xfe, 0xff])) return { encoding: 'utf-16be', confident: true };

  // UTF-8 嚴格解碼成功即可確定。
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(head);
    return { encoding: 'utf-8', confident: true };
  } catch {
    // 落到下方猜測。
  }

  const big5 = replacementCount(head, 'big5');
  const gb = replacementCount(head, 'gb18030');
  // 台灣情境以 Big5 為主；分數接近時偏好 Big5。
  if (big5 <= gb) return { encoding: 'big5', confident: false };
  return { encoding: 'gb18030', confident: false };
}
