export interface HealthInfo {
  status: string;
  mode: "full" | "cpu";
  tools: Record<string, boolean>;
  has_cuda: boolean;
  has_http_vlm: boolean;
  host: string;
  port: number;
  local_url: string;
  lan_urls: string[];
  upload_urls: string[];
  uploads_count: number;
  queue?: {
    running: number;
    queued: number;
    max_workers: number;
    max_pending: number;
  };
}

export interface RunSummary {
  id: string;
  label: string;
  kind: "showcase" | "snapshot" | "local";
  title: string;
  provenance: "model" | "fixture";
  source_duration_s: number;
  actual_duration_s: number;
  target_duration_s: number;
  compression_pct: number;
  fps: number;
  width: number;
  height: number;
  clip_count: number;
  scene_count: number;
  has_source_video: boolean;
  has_remade_video: boolean;
  has_cartoon_video: boolean;
  has_frames: boolean;
  has_audio: boolean;
  coverage_before: number | null;
  coverage_after: number | null;
}

export interface AudioMetrics {
  sample_rate: number;
  channels: number;
  duration_s: number;
  peak: number;
  rms_db: number;
}

export interface SceneItem {
  id: string;
  index: number;
  start_frame: number;
  duration_frames: number;
  start_s: number;
  end_s: number;
  duration_s: number;
  source_start_s: number;
  source_end_s: number;
  narration: string;
  spoken: string;
  visual_description: string;
  animation_description: string;
  layout: string;
  animation: string;
  primary_asset_id: string;
  source_clip_ids: string[];
  primary_image_url: string | null;
  remade_frame_url: string | null;
  cartoon_frame_url: string | null;
  audio_url: string | null;
  audio_metrics: AudioMetrics | null;
  generated_audio_end_s: number | null;
}

export interface KeyframeItem {
  id: string;
  clip_id: string;
  path: string;
  source_time_s: number;
  clip_time_s: number;
  image_url: string | null;
}

export interface VerifiedDetail {
  readings: string[];
  axes: string[];
  variables: string[];
  corrections: string[];
}

export interface ClipItem {
  id: string;
  index: number;
  start_s: number;
  end_s: number;
  duration_s: number;
  sentence_ids: string[];
  transcript: string;
  reason: string;
  importance: number;
  is_silent_gap: boolean;
  summary: string;
  visual_description: string;
  topics: string[];
  keyframes: KeyframeItem[];
  verified_details: VerifiedDetail | null;
  needs_verification: boolean;
}

export interface TranscriptSentence {
  id: string;
  start_s: number;
  end_s: number;
  text: string;
}

export interface TranscriptData {
  source_id: string;
  duration_s: number;
  backend: string;
  sentences: TranscriptSentence[];
}

export interface VerificationGap {
  start_s: number;
  end_s: number;
  duration_s: number;
  visual_change: number;
  recovered: boolean;
}

export interface VerificationData {
  verified_at: string;
  silent_gap_recovery: {
    gaps_evaluated: VerificationGap[];
    clips_before: number;
    covered_seconds_before: number;
    coverage_ratio_before: number;
    clips_after: number;
    covered_seconds_after: number;
    coverage_ratio_after: number;
  };
  chronology_guard: {
    original_order_valid: boolean;
    detected_inversion: string;
    reordered_valid: boolean;
    reordered_clip_sequence: string[];
  };
  detail_verification_guard: {
    triggered_clips_count: number;
    total_clips: number;
    triggered_clip_ids: string[];
    audited_error_clips_covered: Record<string, boolean>;
  };
  spoken_normalization: {
    scene_0006_before: string;
    scene_0006_after: string;
  };
}

export interface DeliverableItem {
  title: string;
  filename: string;
  kind: string;
  size_bytes: number;
  url: string;
}

export interface RunDetail {
  summary: RunSummary;
  media: {
    source_video_url: string | null;
    remade_video_url: string | null;
    cartoon_video_url: string | null;
  };
  scenes: SceneItem[];
  clips: ClipItem[];
  transcript: TranscriptData | null;
  narration: {
    model: string;
    sample_rate: number;
    reference: {
      source_id: string;
      start_s: number;
      end_s: number;
      text: string;
    };
  } | null;
  verification: VerificationData | null;
  script_markdown: string;
  deliverables: DeliverableItem[];
}

export interface BenchmarkData {
  duration_bars: {
    before_s: number;
    after_s: number;
    source_s: number;
  };
  retest: Array<{
    item: string;
    before: string;
    after: string;
  }>;
  snapshots: Array<{
    id: string;
    name: string;
    sentences: string;
    clips: string;
    frames: string;
    scenes: string;
    audio: string;
    note: string;
  }>;
  tests: Array<{
    scope: string;
    count: number;
    note: string;
  }>;
  team: Array<{
    member: string;
    role: string;
  }>;
  boundaries: Array<{
    component: string;
    category: string;
    boundary: string;
  }>;
}

export interface UploadItem {
  id: string;
  original_name: string;
  filename: string;
  size_bytes: number;
  uploaded_at: number;
  duration_s: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  has_audio: boolean | null;
  video_url: string;
}

export interface JobItem {
  id: string;
  kind: string;
  label: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  stage: string;
  queue_position?: number;
  ahead_count?: number;
  running_count?: number;
  created_at: number;
  finished_at: number | null;
  output_run_id: string | null;
  preview_video_url?: string | null;
  result_summary?: Record<string, unknown> | null;
  error: string | null;
  logs: string[];
}

export interface ChronologyResult {
  valid: boolean;
  message: string;
  proposed: Array<{
    id: string;
    order: number;
    start_s: number;
    duration_s: number;
    source_start_s: number;
    source_end_s: number;
    narration: string;
  }>;
  reordered: Array<{
    id: string;
    order: number;
    start_s: number;
    duration_s: number;
    source_start_s: number;
    source_end_s: number;
    narration: string;
  }>;
  auto_fixed: boolean;
}

export interface SpokenResult {
  original: string;
  spoken: string;
  changed: boolean;
  speech_units: number;
  recommended_min_s: number;
}

export interface SilentGapResult {
  source: string;
  duration_s: number;
  threshold: number;
  live_computed: boolean;
  gaps: VerificationGap[];
}
