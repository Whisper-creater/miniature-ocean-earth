import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny";

// The encoder accepts a snapshot with a timestamp from the render loop.
// A slow encoder can skip a frame without slowing playback or the simulation.
export async function createClip(canvas, encodersReady) {
  const { width, height } = canvas;
  const settings = {
    quality: new Quality({ bitrate: 10500000 }),
    latencyMode: "realtime",
    hardwareAcceleration: encodersReady ? "no-preference" : "prefer-software",
  };
  const avc = await canEncodeVideo("avc", { width, height, frameRate: 30, ...settings });
  const format = avc ? new Mp4OutputFormat() : new WebMOutputFormat();
  const target = new BufferTarget();
  const output = new Output({ format, target });
  const source = new CanvasSource(canvas, { codec: avc ? "avc" : "vp9", ...settings });
  output.addVideoTrack(source, { frameRate: 30 });
  await output.start();
  return {
    add: (index) => source.add(index / 30, 1 / 30),
    async finish() {
      await output.finalize();
      return new Blob([target.buffer], { type: avc ? "video/mp4" : "video/webm" });
    },
    abort: () => output.cancel(),
  };
}
