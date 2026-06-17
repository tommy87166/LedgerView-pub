import { describe, expect, it } from 'vitest';
import iconv from 'iconv-lite';
import { detectEncoding } from './encoding';

const utf8 = (s: string) => new TextEncoder().encode(s);
const big5 = (s: string) => new Uint8Array(iconv.encode(s, 'big5'));
const gb = (s: string) => new Uint8Array(iconv.encode(s, 'gb18030'));

describe('detectEncoding', () => {
  it('UTF-8 BOM', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('科目,金額')]);
    expect(detectEncoding(bytes)).toEqual({ encoding: 'utf-8', confident: true });
  });

  it('UTF-16 LE BOM', () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x01, 0x00]);
    expect(detectEncoding(bytes).encoding).toBe('utf-16le');
  });

  it('純 UTF-8 中文（無 BOM）嚴格解碼成功', () => {
    const g = detectEncoding(utf8('傳票日期,會計科目,金額\n2024-01-01,現金,1000'));
    expect(g).toEqual({ encoding: 'utf-8', confident: true });
  });

  it('Big5 明細帳偵測為 big5', () => {
    const content =
      '傳票日期,會計科目,部門,金額\n' +
      '2024-01-01,銀行存款,台北分公司,123456\n' +
      '2024-01-02,應收帳款,台中分公司,789012';
    const g = detectEncoding(big5(content));
    expect(g.encoding).toBe('big5');
    expect(g.confident).toBe(false);
  });

  it('GB18030 四位元組字（Big5 無法解碼）偵測為 gb18030', () => {
    // U+20000 等擴充字在 GB18030 為 4 位元組，其中含 ASCII 數字位元組，
    // 對 Big5 而言是非法尾位元組 → Big5 解碼出現替換字元，據此判為 gb18030。
    const content = '科目𠀀𠀁𠀂金額𪜀𪜁';
    const g = detectEncoding(gb(content));
    expect(g.encoding).toBe('gb18030');
  });

  it('Big5 與 GB18030 皆可解碼時，偏好 Big5（台灣情境，使用者可覆寫）', () => {
    const content = '会计科目,银行存款';
    expect(detectEncoding(gb(content)).encoding).toBe('big5');
  });

  it('純 ASCII 視為 UTF-8', () => {
    expect(detectEncoding(utf8('id,name,amount\n1,cash,1000')).encoding).toBe('utf-8');
  });
});
