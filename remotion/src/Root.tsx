import React from 'react';
import { Composition } from 'remotion';
import { RemakeVideo } from './Video';
import { validateStoryboard } from './schema';
import sample from './sample.json';
import { ProductionVideo } from './ProductionVideo';
import { ProductionEdit, validateProduction } from './production';
import { CartoonVideo, CartoonProps } from './CartoonVideo';
import { validateCartoonTiming } from './cartoon/motion';

const example = validateStoryboard(sample);
const productionExample: ProductionEdit = {
  credit: 'NYCU OCW',
  license: 'CC BY-NC-SA 3.0',
  source_url: 'https://ocw.nycu.edu.tw/',
  scenes: example.scenes.map((scene) => ({
    scene_id: scene.id,
    title: '实验步骤',
    eyebrow: '实验浓缩',
    notes: ['按分镜加载实际素材'],
    diagram: 'none',
    shots: [
      {
        asset_id: scene.primary_asset_id,
        start_frame: 0,
        duration_frames: scene.duration_frames,
        source_offset_frames: 0,
        label: '示例画面',
      },
    ],
    captions: [{ start_frame: 0, end_frame: scene.duration_frames, text: '制作预览' }],
  })),
};
let cartoonCursor = 0;
const cartoonExample = {
  ...example,
  target_duration_s: 90,
  actual_duration_s: 90,
  scenes: [14, 14, 16, 14, 18, 14].map((seconds, i) => {
    const scene = {
      ...example.scenes[i % 2],
      id: `chapter_${String(i + 1).padStart(2, '0')}`,
      start_frame: cartoonCursor,
      duration_frames: seconds * 30,
      duration_s: seconds,
    };
    cartoonCursor += scene.duration_frames;
    return scene;
  }),
};
const cartoonEdit: ProductionEdit = {
  ...productionExample,
  scenes: cartoonExample.scenes.map((scene, i) => ({
    ...productionExample.scenes[i % 2],
    scene_id: scene.id,
    shots: [
      { ...productionExample.scenes[i % 2].shots[0], duration_frames: scene.duration_frames },
    ],
    captions: [{ start_frame: 0, end_frame: scene.duration_frames, text: '动画布局预览' }],
  })),
};
const cartoonDefault: CartoonProps = {
  storyboard: cartoonExample,
  production: cartoonEdit,
  cartoon: { version: 1, style: '2d-cartoon' },
};
export const Root: React.FC = () => (
  <>
    <Composition
      id="VideoRemake"
      component={RemakeVideo}
      durationInFrames={360}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ storyboard: example }}
      calculateMetadata={({ props }) => {
        const board = validateStoryboard(props.storyboard);
        return {
          durationInFrames: board.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0),
          fps: board.fps,
          width: board.width,
          height: board.height,
        };
      }}
    />
    <Composition
      id="NewtonProduction"
      component={ProductionVideo}
      durationInFrames={360}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{ storyboard: example, production: productionExample }}
      calculateMetadata={({ props }) => {
        const board = validateStoryboard(props.storyboard);
        validateProduction(props.production, board);
        return {
          durationInFrames: board.scenes.reduce((sum, scene) => sum + scene.duration_frames, 0),
          fps: board.fps,
          width: board.width,
          height: board.height,
        };
      }}
    />
    <Composition
      id="NewtonCartoon"
      component={CartoonVideo}
      durationInFrames={2700}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={cartoonDefault}
      calculateMetadata={({ props }) => {
        const board = validateStoryboard(props.storyboard);
        validateProduction(props.production, board);
        return {
          durationInFrames: validateCartoonTiming(board.scenes, board.fps),
          fps: board.fps,
          width: board.width,
          height: board.height,
        };
      }}
    />
  </>
);
