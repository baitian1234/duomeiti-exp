import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Freeze,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  Asset,
  narrationPages,
  primaryAsset,
  Scene,
  Storyboard,
  validateStoryboard,
} from './schema';

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
const fontFamily = 'PingFang SC, Noto Sans CJK SC, Microsoft YaHei, sans-serif';

const Visual: React.FC<{ asset: Asset; scene: Scene }> = ({ asset, scene }) => {
  const { fps } = useVideoConfig();
  const style: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' };
  if (asset.type === 'image') return <Img src={staticFile(asset.path)} style={style} />;
  const playFrames = Math.min(
    scene.duration_frames,
    Math.max(1, Math.floor((asset.duration_s ?? 1) * fps)),
  );
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={playFrames} layout="none">
        <OffthreadVideo muted src={staticFile(asset.path)} style={style} />
      </Sequence>
      {playFrames < scene.duration_frames && (
        <Sequence from={playFrames} layout="none">
          <Freeze frame={playFrames - 1}>
            <OffthreadVideo muted src={staticFile(asset.path)} style={style} />
          </Freeze>
        </Sequence>
      )}
    </AbsoluteFill>
  );
};

const SceneView: React.FC<{ board: Storyboard; scene: Scene; index: number }> = ({
  board,
  scene,
  index,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const scale = width / 1920;
  const asset = primaryAsset(board, scene);
  const enter = interpolate(
    frame,
    [0, Math.min(18, Math.max(1, scene.duration_frames / 3))],
    [0, 1],
    { extrapolateRight: 'clamp' },
  );
  const opacity = scene.animation === 'none' ? 1 : enter;
  const translate = scene.animation === 'slide' ? (1 - enter) * 70 : 0;
  const zoom =
    scene.animation === 'zoom'
      ? interpolate(frame, [0, Math.max(1, scene.duration_frames - 1)], [1, 1.045])
      : 1;
  const split = scene.layout === 'split' || scene.layout === 'title' || scene.layout === 'quote';
  const pages = narrationPages(scene.narration.replace(/\s+/g, ' '), split ? 48 : 42);
  const narration =
    pages[Math.min(pages.length - 1, Math.floor((frame * pages.length) / scene.duration_frames))];
  const narrationAudio = board.assets.find((a) => a.id === scene.narration_audio_id);
  return (
    <AbsoluteFill style={{ background: '#f2f3ef', color: '#17272c', fontFamily }}>
      <div
        style={{
          position: 'absolute',
          left: 90 * scale,
          right: 90 * scale,
          top: 62 * scale,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ fontSize: 25 * scale, color: '#28776b', letterSpacing: 3 * scale }}>
          浓缩笔记 / {String(index + 1).padStart(2, '0')}
        </div>
        <div style={{ fontSize: 23 * scale, color: '#526462' }}>
          {board.provenance === 'fixture' ? '离线流程演示' : '来源可追溯'}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          top: 138 * scale,
          left: 90 * scale,
          right: 90 * scale,
          fontSize: 48 * scale,
          lineHeight: 1.3,
          fontWeight: 650,
          letterSpacing: -1 * scale,
        }}
      >
        {board.title}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 90 * scale,
          top: 250 * scale,
          width: (split ? 1110 : 1740) * scale,
          height: (split ? 625 : 610) * scale,
          borderRadius: 18 * scale,
          overflow: 'hidden',
          background: '#14232e',
          opacity,
          transform: `translateX(${translate * scale}px)`,
        }}
      >
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <Visual asset={asset} scene={scene} />
        </AbsoluteFill>
      </div>
      <div
        style={
          split
            ? {
                position: 'absolute',
                left: 1280 * scale,
                right: 90 * scale,
                top: 310 * scale,
                opacity,
                transform: `translateY(${(1 - enter) * 15 * scale}px)`,
              }
            : {
                position: 'absolute',
                left: 110 * scale,
                right: 110 * scale,
                top: 895 * scale,
                opacity,
              }
        }
      >
        {split && (
          <div
            style={{
              width: 54 * scale,
              height: 6 * scale,
              background: '#269e87',
              marginBottom: 40 * scale,
            }}
          />
        )}
        <div
          style={{
            fontSize: (split ? 49 : 36) * scale,
            lineHeight: 1.7,
            fontWeight: 550,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {narration}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 55 * scale,
          left: 90 * scale,
          right: 90 * scale,
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 22 * scale,
          color: '#5c706c',
        }}
      >
        <span>
          原视频 {clock(asset.source_start_s)}
          {asset.source_end_s != null ? ` — ${clock(asset.source_end_s)}` : ''}
        </span>
        <span>
          {index + 1} / {board.scenes.length}
        </span>
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          height: 7 * scale,
          background: '#299c86',
          width: `${(100 * (scene.start_frame + frame + 1)) / Math.round(board.actual_duration_s * board.fps)}%`,
        }}
      />
      {narrationAudio && <Audio src={staticFile(narrationAudio.path)} />}
    </AbsoluteFill>
  );
};

export const RemakeVideo: React.FC<{ storyboard: Storyboard }> = ({ storyboard }) => {
  const board = validateStoryboard(storyboard);
  return (
    <AbsoluteFill>
      {board.scenes.map((scene, index) => (
        <Sequence key={scene.id} from={scene.start_frame} durationInFrames={scene.duration_frames}>
          <SceneView board={board} scene={scene} index={index} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
