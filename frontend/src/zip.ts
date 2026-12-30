/** 最小的 zip 打包（仅存储、不压缩），够下载代码和图标用。 */

export interface ZipEntry {
  path: string;
  data: string | Uint8Array;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** 小端定长记录：`[字节数, 值]` 依次写入。 */
function record(fields: [2 | 4, number][]): Uint8Array {
  const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    offset += size;
  }
  return bytes;
}

export function makeZip(entries: ZipEntry[]): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  const UTF8 = 0x0800;
  const DATE_1980 = 0x21;
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.path);
    const data = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
    const crc = crc32(data);
    const header = record([
      [4, 0x04034b50], [2, 20], [2, UTF8], [2, 0], [2, 0], [2, DATE_1980],
      [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0],
    ]);
    parts.push(header, name, data);
    directory.push(
      record([
        [4, 0x02014b50], [2, 20], [2, 20], [2, UTF8], [2, 0], [2, 0], [2, DATE_1980],
        [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0], [2, 0],
        [2, 0], [2, 0], [4, 0], [4, offset],
      ]),
      name
    );
    offset += header.length + name.length + data.length;
  }

  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = record([
    [4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length],
    [4, size], [4, offset], [2, 0],
  ]);
  return new Blob([...parts, ...directory, end] as BlobPart[], { type: 'application/zip' });
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
