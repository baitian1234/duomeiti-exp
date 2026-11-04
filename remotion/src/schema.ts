import Ajv2020 from 'ajv/dist/2020';
import jsonSchema from '../schema/storyboard.schema.json';

export type Asset = {
  id: string;
  type: 'image' | 'video' | 'audio';
  path: string;
  source_id: string;
  source_clip_id: string;
  source_start_s: number;
  source_end_s?: number | null;
  duration_s?: number | null;
};
export type Scene = {
  id: string;
  narration: string;
  visual_description: string;
  animation_description: string;
  asset_ids: string[];
  primary_asset_id: string;
  source_clip_ids: string[];
  duration_s: number;
  start_frame: number;
  duration_frames: number;
  layout: 'title' | 'image' | 'video' | 'split' | 'quote';
  animation: 'fade' | 'slide' | 'zoom' | 'none';
  narration_audio_id?: string | null;
};
export type Storyboard = {
  schema_version: '1.0';
  title: string;
  target_duration_s: number;
  actual_duration_s: number;
  fps: number;
  width: number;
  height: number;
  provenance: 'model' | 'fixture';
  sources: {
    id: string;
    path: string;
    sha256: string;
    duration_s: number;
    width: number;
    height: number;
    fps: number;
    has_audio: boolean;
  }[];
  clips: {
    id: string;
    source_id: string;
    start_s: number;
    end_s: number;
    sentence_ids: string[];
    transcript: string;
    reason: string;
    importance: number;
    video_path: string;
  }[];
  assets: Asset[];
  scenes: Scene[];
};

const validateShape = new Ajv2020({ strict: false, allErrors: true }).compile(jsonSchema);
export const roundedFrames = (value: number) => {
  const integer = Math.floor(value);
  return value - integer === 0.5 ? integer + (integer % 2) : Math.round(value);
};

export function validateStoryboard(value: unknown): Storyboard {
  if (!validateShape(value))
    throw new Error(`分镜格式无效: ${JSON.stringify(validateShape.errors)}`);
  const board = value as Storyboard;
  for (const group of [board.sources, board.clips, board.assets, board.scenes]) {
    if (new Set(group.map((x) => x.id)).size !== group.length)
      throw new Error('分镜、素材和来源 ID 必须唯一');
  }
  const sourceIds = new Map(board.sources.map((s) => [s.id, s]));
  const clips = new Map(board.clips.map((c) => [c.id, c]));
  const assets = new Map(board.assets.map((a) => [a.id, a]));
  for (const clip of board.clips) {
    const source = sourceIds.get(clip.source_id);
    if (!source || clip.start_s >= clip.end_s || clip.end_s > source.duration_s + 0.05)
      throw new Error('片段时间或来源无效');
  }
  for (const asset of board.assets) {
    if (
      !asset.path ||
      asset.path.startsWith('/') ||
      asset.path.includes('\\') ||
      asset.path.includes(':') ||
      asset.path.split('/').includes('..')
    )
      throw new Error('不安全的素材路径');
    const clip = clips.get(asset.source_clip_id);
    if (
      !clip ||
      asset.source_id !== clip.source_id ||
      asset.source_start_s < clip.start_s - 0.05 ||
      asset.source_start_s > clip.end_s + 0.05
    )
      throw new Error('素材来源无效');
    if (
      asset.source_end_s != null &&
      (asset.source_end_s < asset.source_start_s || asset.source_end_s > clip.end_s + 0.05)
    )
      throw new Error('素材结束时间无效');
    if (asset.type !== 'image' && !asset.duration_s) throw new Error('音视频缺少时长');
  }
  let cursor = 0;
  for (const scene of board.scenes) {
    if (
      scene.start_frame !== cursor ||
      Math.abs(scene.duration_s - scene.duration_frames / board.fps) > 0.001
    )
      throw new Error('分镜时间不连续');
    if (!scene.asset_ids.includes(scene.primary_asset_id) || !assets.has(scene.primary_asset_id))
      throw new Error('主要素材引用无效');
    if (assets.get(scene.primary_asset_id)?.type === 'audio') throw new Error('主要画面不能是音频');
    for (const id of scene.source_clip_ids) if (!clips.has(id)) throw new Error('未知来源片段');
    for (const id of scene.asset_ids) {
      const asset = assets.get(id);
      if (!asset || !scene.source_clip_ids.includes(asset.source_clip_id))
        throw new Error('未知素材或来源不对应');
    }
    if (scene.narration_audio_id) {
      const audio = assets.get(scene.narration_audio_id);
      if (
        !audio ||
        audio.type !== 'audio' ||
        !scene.asset_ids.includes(audio.id) ||
        Math.abs((audio.duration_s ?? 0) - scene.duration_s) > 1 / board.fps
      )
        throw new Error('旁白音频引用或时长无效');
    }
    const units =
      (scene.narration.match(/[\u3400-\u9fff]/g)?.length ?? 0) +
      1.6 * (scene.narration.match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g)?.length ?? 0);
    if (units > scene.duration_s * 4.8) throw new Error('旁白过长');
    cursor += scene.duration_frames;
  }
  if (
    cursor !== roundedFrames(board.target_duration_s * board.fps) ||
    Math.abs(cursor / board.fps - board.actual_duration_s) > 0.001
  )
    throw new Error('成片总时长不符合目标');
  return board;
}

export const activeSceneAt = (board: Storyboard, frame: number) =>
  board.scenes.find((s) => frame >= s.start_frame && frame < s.start_frame + s.duration_frames);
export const primaryAsset = (board: Storyboard, scene: Scene): Asset => {
  const asset = board.assets.find((a) => a.id === scene.primary_asset_id);
  if (!asset) throw new Error('素材不存在');
  return asset;
};

export function narrationPages(text: string, capacity: number): string[] {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Invalid caption capacity');
  const characters = Array.from(text);
  const pages: string[] = [];
  for (let start = 0; start < characters.length; ) {
    let end = Math.min(start + capacity, characters.length);
    if (end < characters.length) {
      for (let candidate = end; candidate >= start + Math.floor(capacity / 2); candidate--) {
        if (/[。！？；.!?;\s]/.test(characters[candidate - 1])) {
          end = candidate;
          break;
        }
      }
    }
    pages.push(characters.slice(start, end).join(''));
    start = end;
  }
  return pages.length ? pages : [''];
}
