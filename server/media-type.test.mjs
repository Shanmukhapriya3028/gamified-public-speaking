import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMediaFormat } from './media-type.mjs';

test('recognizes supported recording containers from their signatures', () => {
  const webm = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.from([0x42, 0x82, 0x84]), Buffer.from('webm'), Buffer.from([0x00])]);
  const mp4 = Buffer.alloc(24);
  mp4.writeUInt32BE(24, 0); mp4.write('ftyp', 4, 'ascii'); mp4.write('isom', 8, 'ascii');
  const wav = Buffer.alloc(16);
  wav.write('RIFF', 0, 'ascii'); wav.write('WAVE', 8, 'ascii');

  assert.equal(detectMediaFormat(webm)?.mimeType, 'video/webm');
  assert.equal(detectMediaFormat(mp4)?.extension, 'mp4');
  assert.equal(detectMediaFormat(wav)?.mimeType, 'audio/wav');
  assert.equal(detectMediaFormat(Buffer.from('OggSxxxx'))?.extension, 'ogg');
  assert.equal(detectMediaFormat(Buffer.from('fLaCxxxx'))?.mimeType, 'audio/flac');
  assert.equal(detectMediaFormat(Buffer.from('ID3xxxx'))?.extension, 'mp3');
  assert.equal(detectMediaFormat(Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x00, 0x1f, 0xfc]))?.mimeType, 'audio/aac');
});

test('rejects empty, truncated, and arbitrary bytes even if browser metadata claims a media type', () => {
  assert.equal(detectMediaFormat(Buffer.alloc(0)), null);
  assert.equal(detectMediaFormat(Buffer.from('1a45dfa3', 'hex')), null);
  assert.equal(detectMediaFormat(Buffer.from('<html>video/webm</html>')), null);
});
