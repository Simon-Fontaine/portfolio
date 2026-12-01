/**
 * Dependency-free ZIP writer & reader built on Node's `node:zlib` (`crc32`,
 * `deflateRawSync`, `inflateRawSync`). Used for `.xlsx`, Forem proof bundles,
 * and full Hub ZIP backups.
 */
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  data: Buffer;
}

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

export function createZip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  // Fixed MS-DOS timestamp (2026-01-01 00:00) for deterministic archives.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const normalizedName = entry.name.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBuf = Buffer.from(normalizedName, "utf8");
    const packed = deflateRawSync(entry.data);
    const crc = crc32(entry.data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, nameBuf, packed);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + packed.length;
  }

  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, directory, eocd]);
}

/**
 * Parse a standard ZIP archive with CRC-32 verification and path-traversal rejection.
 */
export function readZip(zipBuf: Buffer): Map<string, Buffer> {
  // Find End of Central Directory record scanning backwards (max 64KB comment).
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (zipBuf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP archive: End of Central Directory not found");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const centralOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  const files = new Map<string, Buffer>();
  let cursor = centralOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (zipBuf.readUInt32LE(cursor) !== CENTRAL_SIG) {
      throw new Error("Invalid ZIP archive: corrupt central directory header");
    }
    const method = zipBuf.readUInt16LE(cursor + 10);
    const expectedCrc = zipBuf.readUInt32LE(cursor + 16);
    const compressedSize = zipBuf.readUInt32LE(cursor + 20);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localOffset = zipBuf.readUInt32LE(cursor + 42);

    const name = zipBuf
      .subarray(cursor + 46, cursor + 46 + nameLen)
      .toString("utf8");
    cursor += 46 + nameLen + extraLen + commentLen;

    if (
      name.includes("..") ||
      name.startsWith("/") ||
      name.includes("\\") ||
      /^[A-Za-z]:/.test(name)
    ) {
      throw new Error(`Unsafe ZIP entry path rejected: ${name}`);
    }
    if (name.endsWith("/")) continue;

    if (zipBuf.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawData = zipBuf.subarray(dataStart, dataStart + compressedSize);

    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(rawData);
    } else if (method === 8) {
      data = inflateRawSync(rawData);
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${method} for ${name}`,
      );
    }

    const actualCrc = crc32(data) >>> 0;
    if (actualCrc !== expectedCrc) {
      throw new Error(`ZIP CRC-32 mismatch for ${name}`);
    }
    files.set(name, data);
  }

  return files;
}
