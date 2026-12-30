export interface HandRecord {
  text: string;
  line: number;
}

const HAND_HEADER = /^PokerStars .*?(?:Hand|Game) #\d+/;

/**
 * Splits a file into records at each PokerStars hand header. Text before the
 * first header becomes a record of its own so that it is reported, not dropped.
 */
export function splitHands(content: string): HandRecord[] {
  const lines = content.replace(/\uFEFF/g, '').split(/\r?\n/);
  const records: HandRecord[] = [];
  let current: string[] = [];
  let startLine = 1;

  const flush = () => {
    const text = current.join('\n').trim();
    if (text) records.push({ text, line: startLine + current.findIndex((l) => l.trim() !== '') });
  };

  lines.forEach((line, i) => {
    if (HAND_HEADER.test(line)) {
      flush();
      current = [];
      startLine = i + 1;
    }
    current.push(line);
  });
  flush();
  return records;
}

/** PokerStars writes UTF-8 with a byte order mark. UTF-16 is accepted for exported files. */
export function decodeFile(bytes: Uint8Array): string {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes);
}
