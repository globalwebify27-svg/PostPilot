'use client';

export const VIDEO_COMPRESS_THRESHOLD_BYTES = 95 * 1024 * 1024; // 95 MB
const MAX_CLOUDINARY_BYTES = 99 * 1024 * 1024; // 99 MB safety ceiling

let ffmpegInstance: import('@ffmpeg/ffmpeg').FFmpeg | null = null;
let ffmpegLoading: Promise<import('@ffmpeg/ffmpeg').FFmpeg> | null = null;

async function getFFmpeg(): Promise<import('@ffmpeg/ffmpeg').FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (ffmpegLoading) return ffmpegLoading;

  ffmpegLoading = (async () => {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const { toBlobURL } = await import('@ffmpeg/util');

    const ffmpeg = new FFmpeg();
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';

    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });

    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  return ffmpegLoading;
}

export function shouldCompressVideo(file: File): boolean {
  return file.size > VIDEO_COMPRESS_THRESHOLD_BYTES;
}

/**
 * Compresses a video > 95 MB in the browser using single-threaded FFmpeg.wasm
 * so it fits under Cloudinary's 100 MB Free-plan upload limit with minimal quality loss.
 */
export async function compressVideoInBrowser(
  file: File,
  onProgress?: (pct: number, stage: string) => void
): Promise<File> {
  onProgress?.(0, 'Loading video compressor...');
  const ffmpeg = await getFFmpeg();
  const { fetchFile } = await import('@ffmpeg/util');

  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
  const inputName = `input_${Date.now()}.${ext}`;
  const outputName = `output_${Date.now()}.mp4`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
    onProgress?.(pct, `Compressing video (${pct}%)...`);
  };

  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.(2, 'Preparing video for compression...');
    await ffmpeg.writeFile(inputName, await fetchFile(file));

    // Pass 1: Fast 720p H.264 (ultrafast + CRF 23) — ~6-8x faster in WASM while keeping crisp social quality
    await ffmpeg.exec([
      '-i',
      inputName,
      '-vf',
      "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outputName,
    ]);

    let data = await ffmpeg.readFile(outputName);
    let bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));

    // Pass 2 fallback if still > 99 MB (e.g. very long video): 540p CRF 28
    if (bytes.byteLength > MAX_CLOUDINARY_BYTES) {
      await ffmpeg.deleteFile(outputName);
      onProgress?.(5, 'Still over 99 MB, applying stronger compression...');
      await ffmpeg.exec([
        '-i',
        inputName,
        '-vf',
        "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '28',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-movflags',
        '+faststart',
        outputName,
      ]);
      data = await ffmpeg.readFile(outputName);
      bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    }

    if (bytes.byteLength > MAX_CLOUDINARY_BYTES) {
      throw new Error(
        `Video is still ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB after compression, which exceeds Cloudinary's 100 MB Free-plan limit.`
      );
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const outBuffer = bytes.slice().buffer;
    onProgress?.(100, 'Compression complete!');
    return new File([outBuffer], `${baseName}-compressed.mp4`, { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', progressHandler);
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}
