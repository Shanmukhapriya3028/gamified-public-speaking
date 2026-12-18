const PCM_FORMAT = 1;

/** Inspect PCM WAV data supplied by the browser's decoded recording audio. */
export function analyzePcmWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    return { valid: false, speechDetected: false, durationSeconds: 0, reason: 'invalid_wav' };
  }

  let format = null;
  let dataStart = -1;
  let dataLength = 0;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > buffer.length) return { valid: false, speechDetected: false, durationSeconds: 0, reason: 'truncated_wav' };
    if (id === 'fmt ' && size >= 16) {
      format = {
        encoding: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bitsPerSample: buffer.readUInt16LE(start + 14)
      };
    } else if (id === 'data') {
      dataStart = start;
      dataLength = size;
    }
    offset = start + size + (size & 1);
  }

  if (!format || dataStart < 0 || format.encoding !== PCM_FORMAT || format.bitsPerSample !== 16 ||
      format.channels < 1 || format.channels > 2 || format.sampleRate < 8000 || dataLength === 0) {
    return { valid: false, speechDetected: false, durationSeconds: 0, reason: 'unsupported_wav_encoding' };
  }

  const bytesPerFrame = format.channels * 2;
  const frameCount = Math.floor(dataLength / bytesPerFrame);
  const durationSeconds = frameCount / format.sampleRate;
  const frameSize = Math.max(1, Math.round(format.sampleRate * 0.02)); // 20 ms VAD windows
  let peakRms = 0;
  let activeFrames = 0;
  let voicedLikeFrames = 0;
  const frameTotal = Math.ceil(frameCount / frameSize);

  for (let frameStart = 0; frameStart < frameCount; frameStart += frameSize) {
    const frameEnd = Math.min(frameCount, frameStart + frameSize);
    let sumSquares = 0;
    let crossings = 0;
    let count = 0;
    let previous = 0;
    for (let frame = frameStart; frame < frameEnd; frame++) {
      let sample = 0;
      for (let channel = 0; channel < format.channels; channel++) {
        sample += buffer.readInt16LE(dataStart + (frame * format.channels + channel) * 2) / 32768;
      }
      sample /= format.channels;
      sumSquares += sample * sample;
      if (count > 0 && ((sample >= 0) !== (previous >= 0))) crossings++;
      previous = sample;
      count++;
    }
    const rms = Math.sqrt(sumSquares / Math.max(count, 1));
    const zeroCrossingRate = crossings / Math.max(count - 1, 1);
    peakRms = Math.max(peakRms, rms);
    if (rms >= 0.008) activeFrames++;
    if (rms >= 0.012 && zeroCrossingRate >= 0.015 && zeroCrossingRate <= 0.45) voicedLikeFrames++;
  }

  const activeRatio = frameTotal ? activeFrames / frameTotal : 0;
  const voicedLikeRatio = frameTotal ? voicedLikeFrames / frameTotal : 0;
  const speechDetected = durationSeconds >= 0.25 && peakRms >= 0.018 && activeRatio >= 0.08 && voicedLikeRatio >= 0.04;
  return {
    valid: true,
    speechDetected,
    durationSeconds: Number(durationSeconds.toFixed(3)),
    peakRms: Number(peakRms.toFixed(5)),
    activeRatio: Number(activeRatio.toFixed(4)),
    voicedLikeRatio: Number(voicedLikeRatio.toFixed(4)),
    speechActivitySeconds: Number((voicedLikeFrames * 0.02).toFixed(3)),
    reason: speechDetected ? null : 'silence_or_low_speech_activity'
  };
}
