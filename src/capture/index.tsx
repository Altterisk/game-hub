import { useEffect, useRef, useState } from 'react';
import { saveBlob } from '../persist.js';
import { canRecordCanvas, startCanvasVideo, type VideoRecording } from '../spine.js';
import { Button, Flex, HStack, Select, Spinner, Text } from '../ui/index.js';
import {
  ANIM_EXT, STILL_FORMATS, VIDEO_FORMATS, startLiveCapture,
  type AnimFormat, type LiveCapture, type StillCrop, type StillFormat, type VideoFormat, type VideoLength,
} from './encode.js';

export * from './encode.js';

export type CaptureProgress = (done: number, total: number) => void;

export interface CaptureLabels {
  unsupported: string;
  withAudio: string;
  visualOnly: string;
}

export interface CanvasCaptureOptions {
  app: () => any | null;
  // Renderer resolution while capturing; `live` is an animated-format recording.
  resolution: (kind: 'video' | 'live') => number;
  // Animated-format file name without extension.
  fileStem: () => string;
  // WebM file name without extension; defaults to fileStem.
  videoName?: () => string;
  audioTracks?: () => readonly MediaStreamTrack[];
  // WebM drops alpha, so a transparent stage records over an opaque backdrop.
  opaque?: boolean;
  // One-loop export of an animated format; without it every animated recording is live.
  loop?: (format: AnimFormat, progress: CaptureProgress) => Promise<void>;
  labels: CaptureLabels;
}

export interface CanvasCapture {
  videoFormat: VideoFormat;
  setVideoFormat: (format: VideoFormat) => void;
  videoLength: VideoLength;
  setVideoLength: (length: VideoLength) => void;
  stillFormat: StillFormat;
  setStillFormat: (format: StillFormat) => void;
  stillCrop: StillCrop;
  setStillCrop: (crop: StillCrop) => void;
  recording: boolean;
  exporting: boolean;
  status: string;
  setStatus: (status: string) => void;
  canLoop: boolean;
  record: () => void;
  run: (job: () => Promise<void>) => Promise<void>;
  cancelLive: () => void;
  cancel: () => void;
}

// Record/save state for a Pixi canvas viewer: WebM via MediaRecorder, animated formats live or as one loop.
export function useCanvasCapture(options: CanvasCaptureOptions): CanvasCapture {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [videoFormat, setVideoFormat] = useState<VideoFormat>('webm');
  const [videoLength, setVideoLength] = useState<VideoLength>('record');
  const [stillFormat, setStillFormat] = useState<StillFormat>('png');
  const [stillCrop, setStillCrop] = useState<StillCrop>('bounds');
  const [recording, setRecording] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState('');
  const exportingRef = useRef(false);
  const videoRef = useRef<VideoRecording | null>(null);
  const liveRef = useRef<LiveCapture | null>(null);

  const run = async (job: () => Promise<void>) => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      await job();
      setStatus('');
    } catch (reason: any) {
      setStatus(String(reason?.message ?? reason));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const progress: CaptureProgress = (done, total) => setStatus(`${done}/${total}`);

  const stopLive = () => {
    const capture = liveRef.current;
    if (!capture) return;
    liveRef.current = null;
    setRecording(false);
    const fileName = `${optionsRef.current.fileStem()}.${ANIM_EXT[videoFormat as AnimFormat]}`;
    void run(async () => {
      const blob = await capture.stop();
      if (blob) saveBlob(blob, fileName);
    });
  };

  const cancelLive = () => {
    if (!liveRef.current) return;
    liveRef.current.cancel();
    liveRef.current = null;
    setRecording(false);
  };

  const cancel = () => {
    const video = videoRef.current;
    videoRef.current = null;
    video?.cancel();
    cancelLive();
    setRecording(false);
  };

  const record = () => {
    if (videoRef.current) {
      videoRef.current.stop();
      return;
    }
    if (liveRef.current) {
      stopLive();
      return;
    }
    const opts = optionsRef.current;
    const app = opts.app();
    const { labels } = opts;
    if (videoFormat !== 'webm') {
      const format = videoFormat;
      if (opts.loop && videoLength === 'loop') {
        const loop = opts.loop;
        void run(() => loop(format, progress));
        return;
      }
      if (!app) return;
      const capture = startLiveCapture({
        app, format, resolution: opts.resolution('live'), onLimit: () => stopLive(), progress,
      });
      liveRef.current = capture;
      setStatus(`${capture.width}×${capture.height}`);
      setRecording(true);
      return;
    }
    const canvas = app?.canvas ?? app?.renderer?.canvas;
    if (!app || !canvas || !canRecordCanvas()) {
      setStatus(labels.unsupported);
      return;
    }
    const restore = app.renderer.resolution;
    const restoreAlpha = app.renderer.background.alpha;
    app.renderer.resolution = opts.resolution('video');
    if (opts.opaque) app.renderer.background.alpha = 1;
    const reset = () => {
      app.renderer.resolution = restore;
      if (opts.opaque) app.renderer.background.alpha = restoreAlpha;
    };
    let video: VideoRecording | null = null;
    try {
      video = startCanvasVideo({
        canvas,
        fileName: (opts.videoName ?? opts.fileStem)(),
        audioTracks: opts.audioTracks?.() ?? [],
        onStop: () => {
          if (optionsRef.current.app() === app) reset();
          if (videoRef.current !== video) return;
          videoRef.current = null;
          setRecording(false);
        },
      });
    } catch {
      video = null;
    }
    if (!video) {
      reset();
      setStatus(labels.unsupported);
      return;
    }
    videoRef.current = video;
    setStatus(`${video.audio ? labels.withAudio : labels.visualOnly} ${video.width}×${video.height}`);
    setRecording(true);
  };

  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => () => cancelRef.current(), []);

  return {
    videoFormat, setVideoFormat, videoLength, setVideoLength, stillFormat, setStillFormat, stillCrop, setStillCrop,
    recording, exporting, status, setStatus, canLoop: !!options.loop, record, run, cancelLive, cancel,
  };
}

export interface ExportControlsLabels {
  record: string;
  stop: string;
  save: string;
  videoFormat: string;
  videoLength: string;
  lengthRecord: string;
  lengthLoop: string;
  stillFormat: string;
  stillCrop: string;
  cropBounds: string;
  cropView: string;
}

// Video format, length, record, still format, crop and save, wrapping on narrow screens.
export function ExportControls({ capture, ready, onSave, labels }: {
  capture: CanvasCapture;
  ready: boolean;
  onSave: () => void;
  labels: ExportControlsLabels;
}) {
  const { recording, exporting } = capture;
  const locked = recording || exporting;
  return (
    <Flex align="center" gap={2} wrap="wrap">
      <HStack gap={2}>
        <Select size="sm" w="8.5rem" value={capture.videoFormat} aria-label={labels.videoFormat} isDisabled={locked}
          onChange={(e) => capture.setVideoFormat(e.target.value as VideoFormat)}>
          {VIDEO_FORMATS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        {capture.canLoop && capture.videoFormat !== 'webm' && (
          <Select size="sm" w="7.5rem" value={capture.videoLength} aria-label={labels.videoLength} isDisabled={locked}
            onChange={(e) => capture.setVideoLength(e.target.value as VideoLength)}>
            <option value="record">{labels.lengthRecord}</option>
            <option value="loop">{labels.lengthLoop}</option>
          </Select>
        )}
        <Button size="sm" variant={recording ? 'solid' : 'outline'} colorScheme={recording ? 'red' : undefined}
          isDisabled={!ready || exporting} onClick={capture.record}>
          {recording ? labels.stop : labels.record}
        </Button>
      </HStack>
      <HStack gap={2}>
        <Select size="sm" w="6rem" value={capture.stillFormat} aria-label={labels.stillFormat}
          onChange={(e) => capture.setStillFormat(e.target.value as StillFormat)}>
          {STILL_FORMATS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <Select size="sm" w="7rem" value={capture.stillCrop} aria-label={labels.stillCrop}
          onChange={(e) => capture.setStillCrop(e.target.value as StillCrop)}>
          <option value="bounds">{labels.cropBounds}</option>
          <option value="view">{labels.cropView}</option>
        </Select>
        <Button size="sm" variant="outline" isDisabled={!ready || locked} onClick={onSave}>{labels.save}</Button>
      </HStack>
      {exporting && <Spinner size="xs" />}
      {capture.status && <Text fontSize="xs" color="gray.500">{capture.status}</Text>}
    </Flex>
  );
}
