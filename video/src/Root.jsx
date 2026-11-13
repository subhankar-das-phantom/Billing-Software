import React from 'react';
import { Composition } from 'remotion';
import { LaunchVideoThemeB } from './LaunchVideoThemeB';
import { LaunchVideoThemeBVertical } from './LaunchVideoThemeBVertical';
import { LaunchVideoRefMatch } from './LaunchVideoRefMatch';
import { LaunchVideo } from './LaunchVideo';

export const RemotionRoot = () => {
  return (
    <>
      {/* Primary 60-Second Studio Master Film — Theme B (1920×1080, 1,800 frames) */}
      <Composition
        id="LaunchVideoThemeB"
        component={LaunchVideoThemeB}
        durationInFrames={1800}
        fps={30}
        width={1920}
        height={1080}
      />

      {/* Vertical 9:16 Mobile Cut for Reels / Shorts / TikTok (1080×1920, 1,800 frames) */}
      <Composition
        id="LaunchVideoThemeBVertical"
        component={LaunchVideoThemeBVertical}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
      />

      {/* 34.00s Reference Match Composition */}
      <Composition
        id="LaunchVideoRefMatch"
        component={LaunchVideoRefMatch}
        durationInFrames={1020}
        fps={30}
        width={1920}
        height={1080}
      />

      {/* Original 60.00s Composition */}
      <Composition
        id="LaunchVideo"
        component={LaunchVideo}
        durationInFrames={1800}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
