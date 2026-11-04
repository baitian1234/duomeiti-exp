import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { Storyboard, Scene, validateStoryboard } from './schema';
import { ProductionEdit, ProductionScene, Shot, captionAt, validateProduction } from './production';

const ink = '#152b38',
  accent = '#c9ec75',
  muted = '#62727b';
const fontFamily = 'PingFang SC, Noto Sans CJK SC, Microsoft YaHei, sans-serif';
const clock = (s: number) =>
  `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(s % 60)
    .toString()
    .padStart(2, '0')}`;

const Diagram: React.FC<{ kind: ProductionScene['diagram']; frame: number }> = ({
  kind,
  frame,
}) => {
  const p = interpolate(frame, [15, 90], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  if (kind === 'none') return null;
  if (kind === 'mass')
    return (
      <div style={{ marginTop: 36, paddingTop: 28, borderTop: '1px solid #ffffff33' }}>
        <div style={{ fontSize: 22, opacity: 0.65, marginBottom: 22 }}>本实验的质量修正</div>
        <div style={{ fontSize: 44, letterSpacing: 1 }}>M = m₁ + m₂ + mₑ</div>
        <div style={{ fontSize: 27, color: accent, marginTop: 24 }}>mₑ = 4.5 g</div>
      </div>
    );
  if (kind === 'comparison')
    return (
      <div style={{ marginTop: 34, borderTop: '1px solid #ffffff33', paddingTop: 24 }}>
        <div style={{ fontSize: 25, color: accent }}>两组实验，各测五次</div>
        <div style={{ fontSize: 34, marginTop: 20 }}>固定 F → 作 1/a–M 图</div>
        <div style={{ fontSize: 34, marginTop: 20 }}>固定 M → 作 a–m₂ 图</div>
      </div>
    );
  return (
    <div style={{ marginTop: 20 }}>
      <svg width="390" height="215" viewBox="0 0 390 215">
        <path d="M40 16V178H365" stroke="#ffffff88" strokeWidth="2" fill="none" />
        <path
          d="M64 152L340 36"
          pathLength="1"
          stroke={accent}
          strokeWidth="5"
          strokeDasharray="1"
          strokeDashoffset={1 - p}
          fill="none"
        />
        <text x="15" y="32" fill="white" fontSize="24">
          v
        </text>
        <text x="354" y="207" fill="white" fontSize="24">
          t
        </text>
        <text x="182" y="136" fill={accent} fontSize="25">
          斜率 = a
        </text>
      </svg>
      <div style={{ fontSize: 18, opacity: 0.55 }}>关系示意 · 非实验测量值</div>
    </div>
  );
};

const Footage: React.FC<{ board: Storyboard; shot: Shot }> = ({ board, shot }) => {
  const frame = useCurrentFrame();
  const asset = board.assets.find((a) => a.id === shot.asset_id)!;
  const opacity = interpolate(frame, [0, 8], [0.65, 1], { extrapolateRight: 'clamp' });
  const style: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' };
  return (
    <AbsoluteFill style={{ opacity }}>
      {asset.type === 'image' ? (
        <Img src={staticFile(asset.path)} style={style} />
      ) : (
        <OffthreadVideo
          muted
          src={staticFile(asset.path)}
          startFrom={shot.source_offset_frames}
          style={style}
        />
      )}
    </AbsoluteFill>
  );
};

const Chapter: React.FC<{
  board: Storyboard;
  edit: ProductionEdit;
  scene: Scene;
  item: ProductionScene;
  index: number;
}> = ({ board, edit, scene, item, index }) => {
  const frame = useCurrentFrame();
  const caption = captionAt(item, frame);
  const enter = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const audio = board.assets.find((a) => a.id === scene.narration_audio_id);
  const currentShot = item.shots.find(
    (s) => frame >= s.start_frame && frame < s.start_frame + s.duration_frames,
  )!;
  const currentAsset = board.assets.find((a) => a.id === currentShot.asset_id)!;
  return (
    <AbsoluteFill style={{ background: '#f6f7f2', color: ink, fontFamily }}>
      <div
        style={{
          position: 'absolute',
          left: 64,
          top: 43,
          fontSize: 23,
          letterSpacing: 3,
          color: muted,
        }}
      >
        PHYSICS / 实验浓缩
      </div>
      <div style={{ position: 'absolute', right: 64, top: 43, fontSize: 23, color: muted }}>
        牛顿第二运动定律 · 90 秒
      </div>
      <div
        style={{
          position: 'absolute',
          left: 64,
          top: 101,
          fontSize: 64,
          fontWeight: 650,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 12}px)`,
        }}
      >
        {item.title}
      </div>
      <div style={{ position: 'absolute', left: 66, top: 184, fontSize: 18, color: muted }}>
        {currentShot.label} · 原片{' '}
        {clock(currentAsset.source_start_s + currentShot.source_offset_frames / board.fps)}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 64,
          top: 215,
          width: 1200,
          height: 675,
          background: '#fff',
          overflow: 'hidden',
          border: '1px solid #d8dfdf',
        }}
      >
        {item.shots.map((shot, i) => (
          <Sequence key={i} from={shot.start_frame} durationInFrames={shot.duration_frames}>
            <Footage board={board} shot={shot} />
          </Sequence>
        ))}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 1298,
          right: 64,
          top: 215,
          height: 675,
          padding: '38px 36px',
          boxSizing: 'border-box',
          color: '#f4f6ef',
          background: ink,
        }}
      >
        <div style={{ fontSize: 21, letterSpacing: 2, color: accent }}>{item.eyebrow}</div>
        <div
          style={{
            fontSize: 98,
            lineHeight: 1,
            opacity: 0.13,
            position: 'absolute',
            right: 26,
            top: 28,
            fontWeight: 700,
          }}
        >
          {String(index + 1).padStart(2, '0')}
        </div>
        <div style={{ marginTop: 62 }}>
          {item.notes.map((note, i) => (
            <div
              key={note}
              style={{
                display: 'flex',
                gap: 18,
                alignItems: 'baseline',
                marginTop: 23,
                opacity: interpolate(frame, [8 + i * 7, 24 + i * 7], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                }),
              }}
            >
              <span style={{ fontSize: 21, color: accent, flexShrink: 0 }}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <span
                style={{
                  fontSize: item.diagram === 'none' ? 33 : 29,
                  lineHeight: 1.55,
                  minWidth: 0,
                  flex: 1,
                  overflowWrap: 'anywhere',
                }}
              >
                {note}
              </span>
            </div>
          ))}
        </div>
        <Diagram kind={item.diagram} frame={frame} />
        {index === board.scenes.length - 1 && (
          <div
            style={{
              position: 'absolute',
              bottom: 28,
              left: 36,
              right: 36,
              fontSize: 18,
              opacity: 0.7,
              lineHeight: 1.6,
            }}
          >
            原片浓缩与配音改编
            <br />
            {edit.license}
          </div>
        )}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 80,
          right: 80,
          top: 923,
          textAlign: 'center',
          height: 65,
          fontSize: 44,
          fontWeight: 550,
          letterSpacing: 0.4,
        }}
      >
        {caption?.text ?? ''}
      </div>
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 64,
          bottom: 39,
          display: 'flex',
          justifyContent: 'space-between',
          color: muted,
          fontSize: 19,
        }}
      >
        <span>
          素材：{edit.credit} · {edit.license}
        </span>
        <span>重新剪辑 / 中文合成旁白</span>
      </div>
      <div
        style={{ position: 'absolute', bottom: 0, left: 0, width: '100%', display: 'flex', gap: 4 }}
      >
        {board.scenes.map((s, i) => {
          const progress = i < index ? 1 : i === index ? (frame + 1) / scene.duration_frames : 0;
          return (
            <div key={s.id} style={{ flex: s.duration_frames, height: 7, background: '#e0e5db' }}>
              <div style={{ width: `${progress * 100}%`, height: '100%', background: '#658b31' }} />
            </div>
          );
        })}
      </div>
      {audio && <Audio src={staticFile(audio.path)} />}
    </AbsoluteFill>
  );
};

export const ProductionVideo: React.FC<{ storyboard: Storyboard; production: ProductionEdit }> = ({
  storyboard,
  production,
}) => {
  const board = validateStoryboard(storyboard);
  const edit = validateProduction(production, board);
  return (
    <AbsoluteFill>
      {board.scenes.map((scene, index) => (
        <Sequence key={scene.id} from={scene.start_frame} durationInFrames={scene.duration_frames}>
          <Chapter
            board={board}
            edit={edit}
            scene={scene}
            item={edit.scenes.find((s) => s.scene_id === scene.id)!}
            index={index}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
