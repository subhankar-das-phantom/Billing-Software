import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';

import { RefScene1SignalWave } from './scenes/ref/RefScene1SignalWave';
import { RefScene2RadialWheel } from './scenes/ref/RefScene2RadialWheel';
import { RefScene3PromptFlow } from './scenes/ref/RefScene3PromptFlow';
import { RefScene4TelemetryVoxel } from './scenes/ref/RefScene4TelemetryVoxel';
import { RefScene5GrowthTree } from './scenes/ref/RefScene5GrowthTree';
import { RefScene6SkyClimax } from './scenes/ref/RefScene6SkyClimax';

export const LaunchVideoRefMatch = () => {
  const frame = useCurrentFrame();

  // Master fade envelope: 20f fade-in, 30f fade-out at end (990-1020)
  const masterFade = interpolate(frame, [0, 20, 990, 1020], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const musicVolume = 0.40 * masterFade;

  return (
    <AbsoluteFill style={{ backgroundColor: '#07090e' }}>
      {/* 1. Underlying Kinetic Electronic Soundtrack Bed */}
      <Audio
        src={staticFile('audio/reference-track.wav')}
        volume={musicVolume}
      />

      {/* 2. Curated Broadcast-Standard Sound Effects (96 Curated WAV Assets) */}
      {/* SCENE 1 SFX (Timeline: 0 - 210) */}
      <Sequence from={15} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_low_whoosh.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={80} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_glitch_click.wav')} volume={0.50} />
      </Sequence>
      <Sequence from={168} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/pop_sweet_ui_open.wav')} volume={0.52} />
      </Sequence>

      {/* SCENE 2 SFX (Timeline: 195 - 405) */}
      <Sequence from={198} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_smooth_like_a_butter_whoosh.wav')} volume={0.50} />
      </Sequence>
      <Sequence from={222} durationInFrames={90}>
        <Audio src={staticFile('audio/sfx_curated/gear_smooth_and_premium_gear.wav')} volume={0.40} />
      </Sequence>
      <Sequence from={375} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.48} />
      </Sequence>

      {/* SCENE 3 SFX (Timeline: 390 - 580) */}
      <Sequence from={395} durationInFrames={50}>
        <Audio src={staticFile('audio/sfx_curated/risers_smooth_riser.wav')} volume={0.38} />
      </Sequence>
      <Sequence from={402} durationInFrames={55}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_typing.wav')} volume={0.32} />
      </Sequence>
      <Sequence from={455} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_enter.wav')} volume={0.52} />
      </Sequence>
      <Sequence from={462} durationInFrames={50}>
        <Audio src={staticFile('audio/sfx_curated/money_cinematic_money_2.wav')} volume={0.42} />
      </Sequence>

      {/* SCENE 4 SFX (Timeline: 565 - 755) */}
      <Sequence from={568} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_fast_whoosh.wav')} volume={0.45} />
      </Sequence>
      {/* 5 Sequential Micro Ticks for Pipeline Stages */}
      <Sequence from={580} durationInFrames={20}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_click_digital_03.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={610} durationInFrames={20}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_click_digital_03.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={640} durationInFrames={20}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_click_digital_03.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={670} durationInFrames={20}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_click_digital_03.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={700} durationInFrames={20}>
        <Audio src={staticFile('audio/sfx_curated/ui sound effects_ui_click_digital_03.wav')} volume={0.35} />
      </Sequence>
      <Sequence from={625} durationInFrames={60}>
        <Audio src={staticFile('audio/sfx_curated/data collect_cinematic_data.wav')} volume={0.38} />
      </Sequence>

      {/* SCENE 5 SFX (Timeline: 740 - 900) */}
      <Sequence from={745} durationInFrames={55}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_long_whoosh.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={775} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx_curated/pop_premium_and_smooth_pop.wav')} volume={0.40} />
      </Sequence>
      <Sequence from={800} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx_curated/pop_premium_and_smooth_pop.wav')} volume={0.40} />
      </Sequence>
      <Sequence from={825} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx_curated/pop_premium_and_smooth_pop.wav')} volume={0.40} />
      </Sequence>

      {/* SCENE 6 SFX (Timeline: 885 - 1020) */}
      <Sequence from={890} durationInFrames={60}>
        <Audio src={staticFile('audio/sfx_curated/risers_premium_riser.wav')} volume={0.50} />
      </Sequence>
      <Sequence from={920} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.55} />
      </Sequence>

      {/* 3. The 6-Scene Transition Series (Exactly 1,020 Net Frames = 34.00s @ 30 FPS) */}
      <TransitionSeries>
        {/* Scene 1: Signal Wave & Coordinate Grid (210 frames) */}
        <TransitionSeries.Sequence durationInFrames={210}>
          <RefScene1SignalWave />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 2: 3D Kinetic Radial Operating Wheel (210 frames) */}
        <TransitionSeries.Sequence durationInFrames={210}>
          <RefScene2RadialWheel />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 3: High-Key Horizon & Prompt Bar Flow (190 frames) */}
        <TransitionSeries.Sequence durationInFrames={190}>
          <RefScene3PromptFlow />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 4: Enterprise Telemetry Inspector & 3D Voxel Cube (190 frames) */}
        <TransitionSeries.Sequence durationInFrames={190}>
          <RefScene4TelemetryVoxel />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 5: Organic Enterprise Growth Tree (160 frames) */}
        <TransitionSeries.Sequence durationInFrames={160}>
          <RefScene5GrowthTree />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 6: Azure Sky & Floral Climax (135 frames) */}
        <TransitionSeries.Sequence durationInFrames={135}>
          <RefScene6SkyClimax />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
