import { Storyboard } from './schema';

export type Caption = { start_frame: number; end_frame: number; text: string };
export type Shot = {
  asset_id: string;
  start_frame: number;
  duration_frames: number;
  source_offset_frames: number;
  label: string;
};
export type ProductionScene = {
  scene_id: string;
  title: string;
  eyebrow: string;
  notes: string[];
  diagram: 'none' | 'mass' | 'slope' | 'comparison';
  shots: Shot[];
  captions: Caption[];
};
export type ProductionEdit = {
  credit: string;
  license: string;
  source_url: string;
  scenes: ProductionScene[];
};

const integer = (x: unknown) => Number.isInteger(x) && Number(x) >= 0;
const text = (x: unknown) => typeof x === 'string' && x.trim().length > 0;

export function validateProduction(value: unknown, board: Storyboard): ProductionEdit {
  if (!value || typeof value !== 'object') throw new Error('缺少制作数据');
  const edit = value as ProductionEdit;
  if (
    !text(edit.credit) ||
    !text(edit.license) ||
    !text(edit.source_url) ||
    !/^https?:\/\//.test(edit.source_url)
  )
    throw new Error('缺少素材署名');
  if (
    !Array.isArray(edit.scenes) ||
    edit.scenes.length !== board.scenes.length ||
    new Set(edit.scenes.map((s) => s.scene_id)).size !== board.scenes.length
  )
    throw new Error('制作分镜不匹配');
  const assets = new Map(board.assets.map((a) => [a.id, a]));
  for (const scene of board.scenes) {
    const item = edit.scenes.find((s) => s.scene_id === scene.id);
    if (
      !item ||
      !text(item.title) ||
      !text(item.eyebrow) ||
      !Array.isArray(item.notes) ||
      item.notes.length > 4 ||
      !item.notes.every(text) ||
      !['none', 'mass', 'slope', 'comparison'].includes(item.diagram)
    )
      throw new Error('制作分镜内容无效');
    if (!Array.isArray(item.shots) || !item.shots.length) throw new Error('镜头必须覆盖分镜');
    let cursor = 0;
    for (const shot of item.shots) {
      const asset = assets.get(shot.asset_id);
      if (!asset || asset.type === 'audio' || !scene.asset_ids.includes(shot.asset_id))
        throw new Error('镜头素材引用无效');
      if (
        !integer(shot.start_frame) ||
        !integer(shot.duration_frames) ||
        !integer(shot.source_offset_frames) ||
        shot.duration_frames < 1 ||
        shot.start_frame !== cursor ||
        !text(shot.label)
      )
        throw new Error('镜头必须连续覆盖分镜');
      if (
        asset.type === 'video' &&
        shot.source_offset_frames + shot.duration_frames >
          Math.floor((asset.duration_s ?? 0) * board.fps + 0.001)
      )
        throw new Error('镜头超过视频素材时长');
      cursor += shot.duration_frames;
    }
    if (cursor !== scene.duration_frames) throw new Error('镜头未完整覆盖分镜');
    if (!Array.isArray(item.captions) || !item.captions.length) throw new Error('缺少字幕');
    let previous = 0;
    for (const caption of item.captions) {
      if (
        !integer(caption.start_frame) ||
        !integer(caption.end_frame) ||
        caption.start_frame < previous ||
        caption.end_frame <= caption.start_frame ||
        caption.end_frame > scene.duration_frames ||
        !text(caption.text) ||
        Array.from(caption.text).length > 40
      )
        throw new Error('字幕时间或长度无效');
      previous = caption.end_frame;
    }
  }
  return edit;
}

export const captionAt = (scene: ProductionScene, frame: number) =>
  scene.captions.find((c) => frame >= c.start_frame && frame < c.end_frame);
