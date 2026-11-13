import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';

import { ThemeBScene1 } from './scenes/themeB/ThemeBScene1';
import { ThemeBScene2 } from './scenes/themeB/ThemeBScene2';
import { ThemeBScene3 } from './scenes/themeB/ThemeBScene3';
import { ThemeBScene4 } from './scenes/themeB/ThemeBScene4';
import { ThemeBScene5 } from './scenes/themeB/ThemeBScene5';
import { ThemeBScene6 } from './scenes/themeB/ThemeBScene6';

export const LaunchVideoThemeB = () => {
  const frame = useCurrentFrame();

  // Master fade envelope: 25f in, 35f out at end (1765 - 1800)
  const masterFade = interpolate(frame, [0, 25, 1765, 1800], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Dynamic Audio Ducking: Bed lowered during speech, elevated in transitions
  const isSpeechActive =
    (frame >= 0 && frame <= 235) ||
    (frame >= 295 && frame <= 615) ||
    (frame >= 610 && frame <= 870) ||
    (frame >= 875 && frame <= 1145) ||
    (frame >= 1175 && frame <= 1420) ||
    (frame >= 1440 && frame <= 1705);

  const targetVol = isSpeechActive ? 0.08 : 0.16;
  const musicVolume = targetVol * masterFade;

  return (
    <AbsoluteFill style={{ backgroundColor: '#050711' }}>
      {/* 1. Ambient Tech Music Bed (Pure Music, ZERO Foreign Voices) */}
      <Audio
        src={staticFile('audio/music-bed-60s.wav')}
        volume={musicVolume}
      />

      {/* 2. Andrew Multilingual Neural Voiceover Stems (6 Scenes) */}
      {/* Scene 1: 0 - 235f (dur: 230f) */}
      <Sequence from={0} durationInFrames={280}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene1.wav')} volume={0.85} />
      </Sequence>

      {/* Scene 2: 295 - 615f (dur: 315f) */}
      <Sequence from={295} durationInFrames={325}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene2.wav')} volume={0.85} />
      </Sequence>

      {/* Scene 3: 610 - 870f (dur: 256f) */}
      <Sequence from={610} durationInFrames={275}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene3.wav')} volume={0.85} />
      </Sequence>

      {/* Scene 4: 875 - 1145f (dur: 267f) */}
      <Sequence from={875} durationInFrames={300}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene4.wav')} volume={0.85} />
      </Sequence>

      {/* Scene 5: 1175 - 1420f (dur: 241f) */}
      <Sequence from={1175} durationInFrames={275}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene5.wav')} volume={0.85} />
      </Sequence>

      {/* Scene 6: 1440 - 1705f (dur: 259f) */}
      <Sequence from={1440} durationInFrames={350}>
        <Audio src={staticFile('audio/vo_themeB/vo-themeB-scene6.wav')} volume={0.85} />
      </Sequence>

      {/* 3. Synchronized Tactile Sound Effects (< 2 frame sync delta) */}
      {/* SCENE 1 SFX */}
      <Sequence from={6} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_low_whoosh.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={24} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/pop_sweet_ui_open.wav')} volume={0.48} />
      </Sequence>
      <Sequence from={159} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.52} />
      </Sequence>

      {/* SCENE 2 SFX */}
      <Sequence from={298} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_smooth_like_a_butter_whoosh.wav')} volume={0.50} />
      </Sequence>
      <Sequence from={365} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.48} />
      </Sequence>
      <Sequence from={430} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/pop_premium_and_smooth_pop.wav')} volume={0.55} />
      </Sequence>

      {/* SCENE 3 SFX */}
      <Sequence from={615} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_low_whoosh.wav')} volume={0.42} />
      </Sequence>
      <Sequence from={670} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/pop_sweet_ui_open.wav')} volume={0.46} />
      </Sequence>
      <Sequence from={740} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/money_cinematic_money_2.wav')} volume={0.45} />
      </Sequence>

      {/* SCENE 4 SFX */}
      <Sequence from={880} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_smooth_like_a_butter_whoosh.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={1015} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.52} />
      </Sequence>

      {/* SCENE 5 SFX */}
      <Sequence from={1180} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx_curated/whooshes_cinematic_low_whoosh.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={1261} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/pop_sweet_ui_open.wav')} volume={0.52} />
      </Sequence>

      {/* SCENE 6 SFX */}
      <Sequence from={1445} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx_curated/risers_premium_riser.wav')} volume={0.48} />
      </Sequence>
      <Sequence from={1603} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx_curated/money_cinematic_money_2.wav')} volume={0.55} />
      </Sequence>
      <Sequence from={1680} durationInFrames={35}>
        <Audio src={staticFile('audio/sfx_curated/clicks_cinematic_click.wav')} volume={0.52} />
      </Sequence>

      {/* 4. Full 60-Second Studio Transition Series (Exactly 1,800 Net Frames) */}
      <TransitionSeries>
        {/* Scene 1: DOS CRT vs Modern Multi-Tenant Cloud Billing (310 frames) */}
        <TransitionSeries.Sequence durationInFrames={310}>
          <ThemeBScene1 />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 2: 12-Column Tax Invoice, 3-Way Formats & A5 Capacity Warning (330 frames) */}
        <TransitionSeries.Sequence durationInFrames={330}>
          <ThemeBScene2 />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 3: Customer Khata Paisa Ledger & Cashier Daily Closeout (280 frames) */}
        <TransitionSeries.Sequence durationInFrames={280}>
          <ThemeBScene3 />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 4: FIFO Batch Auto-Split, Expiry Radars & GST Slab Reports (315 frames) */}
        <TransitionSeries.Sequence durationInFrames={315}>
          <ThemeBScene4 />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 5: Super Admin Control Plane, Diagnostic Session & Multi-Branch Sync (280 frames) */}
        <TransitionSeries.Sequence durationInFrames={280}>
          <ThemeBScene5 />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 6: TallyPrime vs Bharat Enterprise Transparent Pricing Climax (360 frames) */}
        <TransitionSeries.Sequence durationInFrames={360}>
          <ThemeBScene6 />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
