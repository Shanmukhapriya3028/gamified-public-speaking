import { Injectable } from '@angular/core';

export interface PreparedSpeechAudio {
  blob: Blob;
  durationSeconds: number;
  speechDetected: boolean;
  peakRms: number;
  activeRatio: number;
  voicedLikeRatio: number;
}

const TARGET_RATE = 16000;
const FRAME_SECONDS = 0.02;

@Injectable({ providedIn: 'root' })
export class SpeechAudioAnalysisService {
  async prepare(recording: Blob): Promise<PreparedSpeechAudio> {
    const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextConstructor) throw new Error('This browser cannot analyze recorded audio. Try a current version of Chrome, Edge, or Firefox.');

    let context: AudioContext;
    try {
      context = new AudioContextConstructor({ sampleRate: TARGET_RATE });
    } catch {
      context = new AudioContextConstructor();
    }

    try {
      const decoded = await context.decodeAudioData(await recording.arrayBuffer());
      const mono = this.resampleToMono(decoded, TARGET_RATE);
      if (!mono.length) throw new Error('No audio samples were found in the recording. Please record again.');
      const analysis = this.analyzeSamples(mono, TARGET_RATE);
      return { blob: new Blob([this.encodeWav(mono, TARGET_RATE)], { type: 'audio/wav' }), ...analysis };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('No audio samples')) throw error;
      throw new Error('The recording audio could not be decoded for speech validation. Please record again using a supported browser.');
    } finally {
      await context.close().catch(() => undefined);
    }
  }

  private resampleToMono(audio: AudioBuffer, sampleRate: number): Float32Array {
    const frames = Math.max(1, Math.floor(audio.duration * sampleRate));
    const output = new Float32Array(frames);
    const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
    const ratio = audio.sampleRate / sampleRate;
    for (let i = 0; i < frames; i++) {
      const sourcePosition = i * ratio;
      const left = Math.floor(sourcePosition);
      const blend = sourcePosition - left;
      let value = 0;
      for (const channel of channels) {
        const a = channel[Math.min(left, channel.length - 1)] || 0;
        const b = channel[Math.min(left + 1, channel.length - 1)] || 0;
        value += a + (b - a) * blend;
      }
      output[i] = value / Math.max(channels.length, 1);
    }
    return output;
  }

  private analyzeSamples(samples: Float32Array, sampleRate: number): Omit<PreparedSpeechAudio, 'blob'> {
    const frameSize = Math.max(1, Math.round(sampleRate * FRAME_SECONDS));
    const frames = Math.ceil(samples.length / frameSize);
    let peakRms = 0;
    let activeFrames = 0;
    let voicedLikeFrames = 0;
    for (let start = 0; start < samples.length; start += frameSize) {
      const end = Math.min(samples.length, start + frameSize);
      let sumSquares = 0;
      let crossings = 0;
      for (let i = start; i < end; i++) {
        const value = samples[i];
        sumSquares += value * value;
        if (i > start && ((value >= 0) !== (samples[i - 1] >= 0))) crossings++;
      }
      const rms = Math.sqrt(sumSquares / Math.max(end - start, 1));
      const zcr = crossings / Math.max(end - start - 1, 1);
      peakRms = Math.max(peakRms, rms);
      if (rms >= 0.008) activeFrames++;
      if (rms >= 0.012 && zcr >= 0.015 && zcr <= 0.45) voicedLikeFrames++;
    }
    const activeRatio = frames ? activeFrames / frames : 0;
    const voicedLikeRatio = frames ? voicedLikeFrames / frames : 0;
    const durationSeconds = samples.length / sampleRate;
    return {
      durationSeconds: Number(durationSeconds.toFixed(3)),
      speechDetected: durationSeconds >= 0.25 && peakRms >= 0.018 && activeRatio >= 0.08 && voicedLikeRatio >= 0.04,
      peakRms: Number(peakRms.toFixed(5)),
      activeRatio: Number(activeRatio.toFixed(4)),
      voicedLikeRatio: Number(voicedLikeRatio.toFixed(4))
    };
  }

  private encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const text = (offset: number, value: string) => Array.from(value).forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); text(8, 'WAVE');
    text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const value = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, value < 0 ? value * 32768 : value * 32767, true);
    }
    return buffer;
  }
}
