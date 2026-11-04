import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Storyboard, Scene, validateStoryboard } from './schema';
import { ProductionEdit, captionAt, validateProduction } from './production';
import { ANIMATED_SCENES } from './cartoon/Scenes';
import { C } from './cartoon/Artwork';
import { ease, validateCartoonTiming } from './cartoon/motion';

export type CartoonConfig = { version: 1; style: '2d-cartoon'; sfx_asset_id?: string };
export type CartoonProps = {
  storyboard: Storyboard;
  production: ProductionEdit;
  cartoon: CartoonConfig;
};

const Chapter: React.FC<{
  board: Storyboard;
  edit: ProductionEdit;
  scene: Scene;
  index: number;
}> = ({ board, edit, scene, index }) => {
  const frame = useCurrentFrame(),
    t = frame / board.fps;
  const AnimatedScene = ANIMATED_SCENES[index];
  const entry = edit.scenes.find((s) => s.scene_id === scene.id)!;
  const caption = captionAt(entry, frame);
  const audio = board.assets.find((a) => a.id === scene.narration_audio_id);
  const wipe = 1 - ease(t, 0, 0.38);
  return (
    <AbsoluteFill
      style={{ background: C.cream, fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif' }}
    >
      <svg width="1920" height="1080" viewBox="0 0 1920 1080" style={{ position: 'absolute' }}>
        <AnimatedScene t={t} />
      </svg>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 150,
          background: 'linear-gradient(transparent, rgba(255,248,229,.94) 68%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 100,
          right: 100,
          bottom: 62,
          textAlign: 'center',
          fontSize: 43,
          fontWeight: 650,
          lineHeight: 1.4,
          color: C.ink,
          textShadow: '0 2px 0 #fff9e9',
        }}
      >
        {caption?.text ?? ''}
      </div>
      <div
        style={{
          position: 'absolute',
          right: 39,
          top: 25,
          fontSize: 19,
          color: '#597c78',
          letterSpacing: 2,
        }}
      >
        动画示意
      </div>
      <div style={{ position: 'absolute', left: 42, bottom: 19, fontSize: 17, color: '#627673' }}>
        依据 NYCU OCW 实验讲解改编 · CC BY-NC-SA 3.0
      </div>
      {index === 5 && t > 10.7 && (
        <div
          style={{ position: 'absolute', right: 42, bottom: 19, fontSize: 17, color: '#627673' }}
        >
          原课程：電子物理系普物教學小組
        </div>
      )}
      {index > 0 && wipe > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${wipe * 2100}px`,
            height: '100%',
            background: C.pale,
            borderRadius: '0 55% 55% 0',
            transform: 'translateX(-40px)',
          }}
        />
      )}
      {audio && <Audio src={staticFile(audio.path)} />}
    </AbsoluteFill>
  );
};

export const CartoonVideo: React.FC<CartoonProps> = ({ storyboard, production, cartoon }) => {
  const board = validateStoryboard(storyboard),
    edit = validateProduction(production, board);
  validateCartoonTiming(board.scenes, board.fps);
  if (
    cartoon.version !== 1 ||
    cartoon.style !== '2d-cartoon' ||
    board.width !== 1920 ||
    board.height !== 1080
  )
    throw new Error('不支持的动画配置');
  const fx = board.assets.find((a) => a.id === cartoon.sfx_asset_id);
  if (
    cartoon.sfx_asset_id &&
    (!fx || fx.type !== 'audio' || Math.abs((fx.duration_s ?? 0) - 90) > 0.001)
  )
    throw new Error('动画音效轨无效');
  return (
    <AbsoluteFill>
      {board.scenes.map((scene, index) => (
        <Sequence key={scene.id} from={scene.start_frame} durationInFrames={scene.duration_frames}>
          <Chapter board={board} edit={edit} scene={scene} index={index} />
        </Sequence>
      ))}
      {fx && <Audio src={staticFile(fx.path)} />}
    </AbsoluteFill>
  );
};
