"use client";
/**
 * Offline, frame-by-frame video encoding. The caller gives a renderFrame(t) that draws the exact state at time t
 * on a canvas and resolves once that frame is complete (tiles loaded, images decoded). Each frame is then encoded
 * with its exact timestamp, so the export can run faster or slower than real time and never drops a frame.
 *
 * WebCodecs (VideoEncoder, H.264) + mp4-muxer is the main path. Without WebCodecs, MediaRecorder records the same
 * frames: it is paused while a frame is prepared and runs for exactly one frame's time after it is drawn.
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { frameCount, frameDurationUs, frameTime, frameTimestampUs, isKeyframe, VIDEO_FPS, videoBitrate } from "./timeline";

export type EncodeProgress = { frame: number; total: number; elapsedMs: number };

export type EncodeOptions = {
  width: number;
  height: number;
  seconds: number;
  fps?: number;
  /** Draws the frame at `t` seconds onto `ctx` (the canvas is width × height) and resolves when it is complete. */
  renderFrame: (ctx: CanvasRenderingContext2D, t: number, index: number) => Promise<void> | void;
  onProgress?: (p: EncodeProgress) => void;
  signal: AbortSignal;
};

export type EncodedVideo = { blob: Blob; ext: "mp4" | "webm"; mime: string };

export const abortError = () => new DOMException("Export cancelled", "AbortError");

/** H.264 profiles to try, best first. Level 4.0 covers 1080 × 1920 at 30 fps. */
const AVC_CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.42001f"];

async function pickEncoderConfig(width: number, height: number, fps: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const codec of AVC_CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, bitrate: videoBitrate(width, height), framerate: fps, latencyMode: "quality", avc: { format: "avc" } };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return config;
    } catch {
      // Try the next profile.
    }
  }
  return null;
}

/** MediaRecorder formats for the fallback, best first. */
function pickRecorderFormat(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    { mime: "video/mp4;codecs=avc1.640028", ext: "mp4" },
    { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm;codecs=vp8", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ] as const;
  return candidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? null;
}

export type VideoSupport = { mode: "webcodecs" | "recorder"; label: "MP4" | "WebM" } | null;

/** How this browser will export video at this size: WebCodecs MP4, the MediaRecorder fallback, or not at all. */
export async function videoSupport(width = 1080, height = 1920): Promise<VideoSupport> {
  if (await pickEncoderConfig(width, height, VIDEO_FPS)) return { mode: "webcodecs", label: "MP4" };
  const rec = pickRecorderFormat();
  return rec ? { mode: "recorder", label: rec.ext === "mp4" ? "MP4" : "WebM" } : null;
}

export const FALLBACK_NOTE = "Your browser doesn't support high-quality export; the video may be less smooth.";

function makeCanvas(width: number, height: number) {
  // Detached from the page: it renders at the chosen size, whatever the window's size.
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser can't draw the video.");
  return { canvas, ctx };
}

/** Renders and encodes every frame. Rejects with an AbortError when `signal` aborts. */
export async function encodeVideo(o: EncodeOptions): Promise<EncodedVideo> {
  const fps = o.fps ?? VIDEO_FPS;
  const config = await pickEncoderConfig(o.width, o.height, fps);
  if (config) return encodeWithWebCodecs(o, fps, config);
  const rec = pickRecorderFormat();
  if (!rec) throw new Error("This browser can't export video. Try Chrome, Edge or Safari.");
  return encodeWithRecorder(o, fps, rec);
}

async function encodeWithWebCodecs(o: EncodeOptions, fps: number, config: VideoEncoderConfig): Promise<EncodedVideo> {
  const total = frameCount(o.seconds, fps);
  const { canvas, ctx } = makeCanvas(o.width, o.height);
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: o.width, height: o.height, frameRate: fps }, fastStart: "in-memory" });
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure(config);
  // Wait while the encoder has a backlog, so memory stays flat on slow machines.
  const drain = () =>
    new Promise<void>((resolve) => {
      if (encoder.encodeQueueSize <= 4) return resolve();
      const onDequeue = () => {
        if (encoder.encodeQueueSize > 4) return;
        encoder.removeEventListener("dequeue", onDequeue);
        resolve();
      };
      encoder.addEventListener("dequeue", onDequeue);
    });
  const start = performance.now();
  try {
    for (let i = 0; i < total; i++) {
      if (o.signal.aborted) throw abortError();
      if (failure) throw failure;
      await o.renderFrame(ctx, frameTime(i, fps), i);
      if (o.signal.aborted) throw abortError();
      const frame = new VideoFrame(canvas, { timestamp: frameTimestampUs(i, fps), duration: frameDurationUs(i, fps) });
      try {
        encoder.encode(frame, { keyFrame: isKeyframe(i, fps) });
      } finally {
        frame.close();
      }
      await drain();
      o.onProgress?.({ frame: i + 1, total, elapsedMs: performance.now() - start });
    }
    await encoder.flush();
    if (failure) throw failure;
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", mime: "video/mp4" };
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function encodeWithRecorder(o: EncodeOptions, fps: number, format: { mime: string; ext: "mp4" | "webm" }): Promise<EncodedVideo> {
  const total = frameCount(o.seconds, fps);
  const { canvas, ctx } = makeCanvas(o.width, o.height);
  // Frame rate 0: a frame goes into the stream only when requestFrame() is called.
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
  const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: videoBitrate(o.width, o.height) });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => recorder.addEventListener("stop", () => resolve(), { once: true }));
  const start = performance.now();
  const step = 1000 / fps;
  try {
    for (let i = 0; i < total; i++) {
      if (o.signal.aborted) throw abortError();
      // Paused while the frame is prepared, so the time that takes doesn't end up in the video.
      await o.renderFrame(ctx, frameTime(i, fps), i);
      if (i === 0) recorder.start();
      else recorder.resume();
      track?.requestFrame();
      await sleep(step);
      recorder.pause();
      o.onProgress?.({ frame: i + 1, total, elapsedMs: performance.now() - start });
    }
    recorder.resume();
    recorder.stop();
    await stopped;
    const mime = format.mime.split(";")[0]!;
    return { blob: new Blob(chunks, { type: mime }), ext: format.ext, mime };
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
}

/** Loads and fully decodes images before frame 0, so no frame waits on one. */
export async function preloadImages(urls: string[], signal: AbortSignal): Promise<HTMLImageElement[]> {
  return Promise.all(
    urls.map(async (src) => {
      if (signal.aborted) throw abortError();
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = src;
      await img.decode();
      return img;
    }),
  );
}
