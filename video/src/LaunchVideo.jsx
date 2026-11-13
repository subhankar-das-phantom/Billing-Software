import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';

import { theme } from './theme';
import { Scene1LegacyVsCloud } from './scenes/Scene1LegacyVsCloud';
import { Scene2InvoicingPrinting } from './scenes/Scene2InvoicingPrinting';
import { Scene3KhataPaisaParity } from './scenes/Scene3KhataPaisaParity';
import { Scene4BatchInventory } from './scenes/Scene4BatchInventory';
import { Scene5SuperAdminPlane } from './scenes/Scene5SuperAdminPlane';
import { Scene6UnfairAdvantageCTA } from './scenes/Scene6UnfairAdvantageCTA';

export const LaunchVideo = () => {
  const frame = useCurrentFrame();

  // Dynamic Audio Ducking: Bed is lowered (0.07) during speech, elevated (0.14) in transitions
  // Smooth master fade-in first 30 frames, smooth fade-out last 45 frames (1755-1800)
  const masterFade = interpolate(frame, [0, 30, 1755, 1800], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Ducking envelope based on speech activity
  const isSpeechActive =
    (frame >= 0 && frame <= 295) ||
    (frame >= 305 && frame <= 650) ||
    (frame >= 655 && frame <= 935) ||
    (frame >= 945 && frame <= 1195) ||
    (frame >= 1215 && frame <= 1495) ||
    (frame >= 1505 && frame <= 1785);

  const targetVol = isSpeechActive ? 0.07 : 0.14;
  const musicVolume = targetVol * masterFade;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.colors.canvas }}>
      {/* 1. 60-Second Ambient Tech Music Bed */}
      <Audio
        src={staticFile('audio/music-bed-60s.wav')}
        volume={musicVolume}
      />

      {/* 2. Neural Voiceover Stems (Edge-TTS en-IN-PrabhatNeural) */}
      {/* Scene 1: 0 - 315 */}
      <Sequence from={0} durationInFrames={315}>
        <Audio src={staticFile('audio/vo/vo-scene1.wav')} volume={0.78} />
      </Sequence>

      {/* Scene 2: 300 - 665 */}
      <Sequence from={300} durationInFrames={365}>
        <Audio src={staticFile('audio/vo/vo-scene2.wav')} volume={0.78} />
      </Sequence>

      {/* Scene 3: 650 - 955 */}
      <Sequence from={650} durationInFrames={305}>
        <Audio src={staticFile('audio/vo/vo-scene3.wav')} volume={0.78} />
      </Sequence>

      {/* Scene 4: 940 - 1225 */}
      <Sequence from={940} durationInFrames={285}>
        <Audio src={staticFile('audio/vo/vo-scene4.wav')} volume={0.78} />
      </Sequence>

      {/* Scene 5: 1210 - 1515 */}
      <Sequence from={1210} durationInFrames={305}>
        <Audio src={staticFile('audio/vo/vo-scene5.wav')} volume={0.78} />
      </Sequence>

      {/* Scene 6: 1500 - 1800 */}
      <Sequence from={1500} durationInFrames={300}>
        <Audio src={staticFile('audio/vo/vo-scene6.wav')} volume={0.78} />
      </Sequence>

      {/* 3. Real CC0 Tactile Sound Effects (Synced Frame-Accurately) */}
      {/* Scene 1 SFX */}
      <Sequence from={5} durationInFrames={40}>
        <Audio src={staticFile('audio/sfx/sub-bass.wav')} volume={0.45} />
      </Sequence>
      <Sequence from={82} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx/whoosh-light.wav')} volume={0.38} />
      </Sequence>
      <Sequence from={228} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx/chime-success.wav')} volume={0.45} />
      </Sequence>

      {/* Transition 1 -> 2 */}
      <Sequence from={300} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/whoosh-light.wav')} volume={0.38} />
      </Sequence>

      {/* Scene 2 SFX */}
      <Sequence from={345} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/ui-click.wav')} volume={0.38} />
      </Sequence>
      <Sequence from={450} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx/chime-success.wav')} volume={0.45} />
      </Sequence>

      {/* Transition 2 -> 3 */}
      <Sequence from={650} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/whoosh-light.wav')} volume={0.38} />
      </Sequence>

      {/* Scene 3 SFX */}
      <Sequence from={825} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx/chime-success.wav')} volume={0.45} />
      </Sequence>

      {/* Transition 3 -> 4 */}
      <Sequence from={940} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/whoosh-light.wav')} volume={0.38} />
      </Sequence>

      {/* Scene 4 SFX */}
      <Sequence from={990} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/ui-click.wav')} volume={0.38} />
      </Sequence>

      {/* Transition 4 -> 5 */}
      <Sequence from={1210} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/whoosh-light.wav')} volume={0.38} />
      </Sequence>

      {/* Scene 5 SFX */}
      <Sequence from={1370} durationInFrames={25}>
        <Audio src={staticFile('audio/sfx/switch-flip.wav')} volume={0.40} />
      </Sequence>

      {/* Transition 5 -> 6 */}
      <Sequence from={1500} durationInFrames={30}>
        <Audio src={staticFile('audio/sfx/whoosh-heavy.wav')} volume={0.45} />
      </Sequence>

      {/* Scene 6 SFX */}
      <Sequence from={1635} durationInFrames={45}>
        <Audio src={staticFile('audio/sfx/sub-bass.wav')} volume={0.45} />
      </Sequence>

      {/* 4. Studio 6-Scene Transition Series (1,800 Net Frames = 60.00s @ 30 FPS) */}
      <TransitionSeries>
        {/* Scene 1: Legacy Bottleneck vs Modern Cloud Breakthrough (315 frames) */}
        <TransitionSeries.Sequence durationInFrames={315}>
          <Scene1LegacyVsCloud />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={slide({ direction: 'from-right' })}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 2: 15-Second Invoicing & Universal Format-Aware Printing (365 frames) */}
        <TransitionSeries.Sequence durationInFrames={365}>
          <Scene2InvoicingPrinting />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 3: Real-Time Customer Khata & 100% Paisa Parity (305 frames) */}
        <TransitionSeries.Sequence durationInFrames={305}>
          <Scene3KhataPaisaParity />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={slide({ direction: 'from-right' })}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 4: Automated FIFO Batch Tracking & 6 Expiry Radars (285 frames) */}
        <TransitionSeries.Sequence durationInFrames={285}>
          <Scene4BatchInventory />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 5: Zero-Trust Super Admin Control Plane & 256-Bit Tokens (305 frames) */}
        <TransitionSeries.Sequence durationInFrames={305}>
          <Scene5SuperAdminPlane />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={slide({ direction: 'from-right' })}
          timing={linearTiming({ durationInFrames: 15 })}
        />

        {/* Scene 6: The Unfair Advantage & Final Call to Action (300 frames) */}
        <TransitionSeries.Sequence durationInFrames={300}>
          <Scene6UnfairAdvantageCTA />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
