const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

function detectWebm(buffer) {
  if (buffer.length < 12 || !buffer.subarray(0, 4).equals(WEBM_MAGIC)) return false;
  // EBML header contains a DocType element; checking it avoids treating arbitrary
  // EBML documents such as encrypted or unrelated Matroska files as WebM audio.
  const header = buffer.subarray(4, Math.min(buffer.length, 512)).toString('latin1');
  return header.includes('webm');
}

function detectIsoBmff(buffer) {
  if (buffer.length < 16 || buffer.toString('ascii', 4, 8) !== 'ftyp') return false;
  const boxSize = buffer.readUInt32BE(0);
  if (boxSize < 16 || boxSize > buffer.length) return false;
  const brands = [buffer.toString('ascii', 8, 12)];
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) brands.push(buffer.toString('ascii', offset, offset + 4));
  return brands.some(brand => /^(?:isom|iso[2-9]|mp4[12]|M4A |M4B |M4V |avc1|3gp[4-9]|3g2a)$/.test(brand));
}

function detectMp3(buffer) {
  if (buffer.length < 4) return false;
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') return true;
  return buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
}

function detectAac(buffer) {
  return buffer.length >= 7 && buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
}

/** Detect supported media from its container signature; client MIME and filename are hints only. */
export function detectMediaFormat(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  if (!buffer.length) return null;

  if (detectWebm(buffer)) return { mimeType: 'video/webm', extension: 'webm', container: 'WebM' };
  if (detectIsoBmff(buffer)) return { mimeType: 'video/mp4', extension: 'mp4', container: 'ISO Base Media' };
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') {
    return { mimeType: 'audio/wav', extension: 'wav', container: 'WAVE' };
  }
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return { mimeType: 'audio/ogg', extension: 'ogg', container: 'Ogg' };
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC') return { mimeType: 'audio/flac', extension: 'flac', container: 'FLAC' };
  if (detectAac(buffer)) return { mimeType: 'audio/aac', extension: 'aac', container: 'AAC' };
  if (detectMp3(buffer)) return { mimeType: 'audio/mpeg', extension: 'mp3', container: 'MPEG audio' };
  return null;
}
