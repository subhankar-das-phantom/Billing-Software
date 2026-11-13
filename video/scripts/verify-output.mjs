/**
 * Bharat Enterprise — Launch Video Verification & Quality Assurance Suite
 * Agent 5 (Independent QA & Technical Verification Auditor)
 *
 * Verifies Remotion MP4 renders against strict broadcast & studio specifications:
 * 1. Video Stream: 1920x1080 resolution, 30.0 fps, exactly 1,800 frames (+/- 0), H.264 codec.
 * 2. Audio Stream: 48,000 Hz, stereo (2 channels), AAC codec, True Peak <= -0.5 dBFS (zero clipping).
 * 3. Visual Quality: Pixel-accurate black frame detection (0 unexpected black frames outside opening/closing fades).
 * 4. Cryptographic Integrity: SHA-256 checksum & file size metrics.
 */

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const VIDEO_DIR = path.resolve(__dirname, '..');

// ─── Binary Resolution (Portable Remotion & System Fallback) ─────────────
function resolveBinaries() {
  const remotionDir = path.resolve(
    VIDEO_DIR,
    'node_modules/@remotion/compositor-win32-x64-msvc'
  );
  const localRemotionFfmpeg = path.join(remotionDir, 'ffmpeg.exe');
  const localRemotionFfprobe = path.join(remotionDir, 'ffprobe.exe');

  let ffmpegPath = null;
  let ffprobePath = null;

  // 1. Check local remotion bundled compositor binaries first
  if (fs.existsSync(localRemotionFfmpeg) && fs.existsSync(localRemotionFfprobe)) {
    ffmpegPath = localRemotionFfmpeg;
    ffprobePath = localRemotionFfprobe;
  } else {
    // 2. Check PATH
    try {
      const checkFfprobe = spawnSync('ffprobe', ['-version']);
      if (checkFfprobe.status === 0) ffprobePath = 'ffprobe';
    } catch {}

    try {
      const checkFfmpeg = spawnSync('ffmpeg', ['-version']);
      if (checkFfmpeg.status === 0) ffmpegPath = 'ffmpeg';
    } catch {}

    // 3. Check Playwright fallback
    if (!ffmpegPath && process.env.LOCALAPPDATA) {
      const pwFfmpeg = path.join(
        process.env.LOCALAPPDATA,
        'ms-playwright/ffmpeg-1011/ffmpeg-win64.exe'
      );
      if (fs.existsSync(pwFfmpeg)) ffmpegPath = pwFfmpeg;
    }
  }

  if (!ffmpegPath || !ffprobePath) {
    throw new Error(
      `FFmpeg/FFprobe binaries not located. Looked in Remotion compositor: ${remotionDir}`
    );
  }

  return { ffmpegPath, ffprobePath };
}

// ─── Target Resolution ───────────────────────────────────────────────────
function resolveTargetVideo(cliArg) {
  if (cliArg && !cliArg.startsWith('-')) {
    return path.resolve(process.cwd(), cliArg);
  }

  const candidate1 = path.resolve(VIDEO_DIR, 'out/bharat-enterprise-launch-60s.mp4');
  const candidate2 = path.resolve(VIDEO_DIR, 'out/video.mp4');

  if (fs.existsSync(candidate1)) return candidate1;
  if (fs.existsSync(candidate2)) return candidate2;
  return candidate1; // Will report file missing
}

// ─── Probing & Analysis ──────────────────────────────────────────────────
function probeMedia(targetPath, ffprobePath) {
  const res = spawnSync(ffprobePath, [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    targetPath
  ], { encoding: 'utf8' });

  if (res.status !== 0 || !res.stdout) {
    throw new Error(`FFprobe failed to inspect ${targetPath}: ${res.stderr}`);
  }

  return JSON.parse(res.stdout);
}

function analyzeAudioPeak(targetPath, ffmpegPath) {
  // Uses EBU R128 loudnorm filter to compute true peak level in dBFS and integrated loudness
  const res = spawnSync(ffmpegPath, [
    '-i', targetPath,
    '-vn',
    '-af', 'loudnorm=print_format=json',
    '-f', 'null',
    '-'
  ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });

  const stderr = res.stderr || '';
  const match = stderr.match(/\{\s*"input_i"\s*:[\s\S]*?\}/);

  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      return {
        integratedLUFS: parseFloat(parsed.input_i),
        truePeakDBFS: parseFloat(parsed.input_tp),
        lraLU: parseFloat(parsed.input_lra),
        raw: parsed
      };
    } catch {
      // Fallback
    }
  }

  return {
    integratedLUFS: null,
    truePeakDBFS: null,
    lraLU: null,
    raw: null
  };
}

async function detectBlackFrames(targetPath, ffmpegPath, totalExpectedFrames = 1800) {
  return new Promise((resolve, reject) => {
    // Scales to 16x9 raw RGB (432 bytes per frame) for streaming luminance inspection
    const proc = spawn(ffmpegPath, [
      '-i', targetPath,
      '-vf', 'scale=16:9',
      '-f', 'image2pipe',
      '-vcodec', 'rawvideo',
      '-pix_fmt', 'rgb24',
      '-'
    ], { stdio: ['ignore', 'pipe', 'ignore'] });

    const FRAME_SIZE = 16 * 9 * 3; // 432 bytes
    let chunkBuf = Buffer.alloc(0);
    let frameIndex = 0;
    const allBlackFrames = [];
    const middleBlackFrames = []; // Frames outside opening (0-45) and closing (1755-1800)
    let minLuminance = 255;
    let maxLuminance = 0;

    proc.stdout.on('data', (chunk) => {
      chunkBuf = Buffer.concat([chunkBuf, chunk]);
      while (chunkBuf.length >= FRAME_SIZE) {
        const frameData = chunkBuf.subarray(0, FRAME_SIZE);
        chunkBuf = chunkBuf.subarray(FRAME_SIZE);

        let sumLum = 0;
        let maxPixel = 0;

        for (let i = 0; i < FRAME_SIZE; i += 3) {
          const r = frameData[i];
          const g = frameData[i + 1];
          const b = frameData[i + 2];
          // Rec.709 Luminance Formula
          const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          sumLum += y;
          if (r > maxPixel) maxPixel = r;
          if (g > maxPixel) maxPixel = g;
          if (b > maxPixel) maxPixel = b;
        }

        const avgLum = sumLum / (16 * 9);
        if (avgLum < minLuminance) minLuminance = avgLum;
        if (avgLum > maxLuminance) maxLuminance = avgLum;

        // Strict black threshold: average luminance < 1.0 (out of 255) and peak pixel < 5
        const isBlack = avgLum < 1.0 && maxPixel < 5;
        if (isBlack) {
          allBlackFrames.push(frameIndex);
          // Intentional fades: opening 0-45 frames, closing last 45 frames
          if (frameIndex > 45 && frameIndex < (totalExpectedFrames - 45)) {
            middleBlackFrames.push(frameIndex);
          }
        }

        frameIndex++;
      }
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      resolve({
        totalFramesSampled: frameIndex,
        minLuminance,
        maxLuminance,
        allBlackFrames,
        middleBlackFrames,
        clean: middleBlackFrames.length === 0
      });
    });
  });
}

function computeFileHash(targetPath) {
  const fileBuffer = fs.readFileSync(targetPath);
  const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  const stat = fs.statSync(targetPath);
  return {
    sha256: hash,
    sizeBytes: stat.size,
    sizeMB: (stat.size / (1024 * 1024)).toFixed(2)
  };
}

// ─── Screenshot Surface Luminance Audit Helper ────────────────────────────
export function auditScreenshotLuminance(imagePath, ffmpegPath) {
  if (!fs.existsSync(imagePath)) {
    return { exists: false, luminanceY: 0, pass: false };
  }

  const res = spawnSync(ffmpegPath, [
    '-i', imagePath,
    '-vf', 'scale=64:36',
    '-f', 'image2pipe',
    '-vcodec', 'rawvideo',
    '-pix_fmt', 'rgb24',
    '-'
  ], { maxBuffer: 10 * 1024 * 1024 });

  const buf = res.stdout;
  if (!buf || buf.length === 0) {
    return { exists: true, luminanceY: 0, pass: false };
  }

  let sumY = 0;
  const pixels = buf.length / 3;
  for (let i = 0; i < buf.length; i += 3) {
    const r = buf[i] / 255;
    const g = buf[i + 1] / 255;
    const b = buf[i + 2] / 255;
    sumY += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const avgY = sumY / pixels;
  return {
    exists: true,
    luminanceY: avgY,
    pass: avgY >= 0.60
  };
}

// ─── Main Verification Runner ─────────────────────────────────────────────
async function runVerification() {
  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const auditAssets = args.includes('--audit-assets');
  const framesArg = args.find(a => a.startsWith('--expected-frames='));
  const targetPath = resolveTargetVideo(args[0]);
  const expectedFrames = framesArg
    ? parseInt(framesArg.split('=')[1], 10)
    : (targetPath && targetPath.includes('reference-match') ? 1020 : 1800);

  if (!isJson) {
    console.log('========================================================================');
    console.log(' Bharat Enterprise — Studio Launch Video Quality Verification Suite');
    console.log(' Agent 5: Independent QA & Technical Verification Auditor');
    console.log('========================================================================');
    console.log(`[Target Video] ${targetPath}`);
  }

  if (!fs.existsSync(targetPath)) {
    console.error(`\n[FATAL] Target video file does not exist: ${targetPath}`);
    process.exit(1);
  }

  const { ffmpegPath, ffprobePath } = resolveBinaries();
  if (!isJson) {
    console.log(`[FFprobe]      ${ffprobePath}`);
    console.log(`[FFmpeg]       ${ffmpegPath}`);
    console.log('------------------------------------------------------------------------');
  }

  // 1. File Hash & Size
  const hashInfo = computeFileHash(targetPath);

  // 2. Stream Probe
  const probeData = probeMedia(targetPath, ffprobePath);
  const videoStream = probeData.streams.find((s) => s.codec_type === 'video');
  const audioStream = probeData.streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    console.error('[FATAL] No video stream found in target container.');
    process.exit(1);
  }
  if (!audioStream) {
    console.error('[FATAL] No audio stream found in target container.');
    process.exit(1);
  }

  // Parse Video Specs
  const width = videoStream.width;
  const height = videoStream.height;
  const videoCodec = videoStream.codec_name;
  let fps = 0;
  if (videoStream.avg_frame_rate) {
    const parts = videoStream.avg_frame_rate.split('/');
    fps = parts.length === 2 && parseFloat(parts[1]) > 0
      ? parseFloat(parts[0]) / parseFloat(parts[1])
      : parseFloat(videoStream.avg_frame_rate);
  } else if (videoStream.r_frame_rate) {
    const parts = videoStream.r_frame_rate.split('/');
    fps = parts.length === 2 && parseFloat(parts[1]) > 0
      ? parseFloat(parts[0]) / parseFloat(parts[1])
      : parseFloat(videoStream.r_frame_rate);
  }

  const nbFrames = videoStream.nb_frames
    ? parseInt(videoStream.nb_frames, 10)
    : Math.round(parseFloat(videoStream.duration || probeData.format.duration) * fps);

  // Parse Audio Specs
  const audioCodec = audioStream.codec_name;
  const sampleRate = parseInt(audioStream.sample_rate, 10);
  const channels = audioStream.channels;

  // 3. Audio Loudness & Peak Analysis
  const audioAnalysis = analyzeAudioPeak(targetPath, ffmpegPath);

  // 4. Black Frame Detection
  const blackFrameAnalysis = await detectBlackFrames(targetPath, ffmpegPath, expectedFrames);

  // ─── Assertions Evaluation ──────────────────────────────────────────────
  const assertions = [
    {
      domain: 'Video',
      parameter: 'Resolution',
      expected: '1920x1080',
      actual: `${width}x${height}`,
      passed: width === 1920 && height === 1080
    },
    {
      domain: 'Video',
      parameter: 'Frame Rate',
      expected: '30.0 fps',
      actual: `${fps.toFixed(2)} fps`,
      passed: Math.abs(fps - 30.0) < 0.05
    },
    {
      domain: 'Video',
      parameter: 'Frame Count',
      expected: `${expectedFrames.toLocaleString()} frames (${(expectedFrames / 30).toFixed(2)}s)`,
      actual: `${nbFrames} frames (${(nbFrames / fps).toFixed(2)}s)`,
      passed: nbFrames === expectedFrames
    },
    {
      domain: 'Video',
      parameter: 'Video Codec',
      expected: 'h264 (AVC)',
      actual: videoCodec,
      passed: videoCodec.toLowerCase() === 'h264'
    },
    {
      domain: 'Audio',
      parameter: 'Audio Codec',
      expected: 'aac',
      actual: audioCodec,
      passed: audioCodec.toLowerCase() === 'aac'
    },
    {
      domain: 'Audio',
      parameter: 'Sample Rate',
      expected: '48000 Hz',
      actual: `${sampleRate} Hz`,
      passed: sampleRate === 48000
    },
    {
      domain: 'Audio',
      parameter: 'Channels',
      expected: 'Stereo (2 channels)',
      actual: `${channels} channels`,
      passed: channels === 2
    },
    {
      domain: 'Audio',
      parameter: 'True Peak Level',
      expected: '<= -0.5 dBFS (Zero Clipping)',
      actual: audioAnalysis.truePeakDBFS !== null
        ? `${audioAnalysis.truePeakDBFS.toFixed(2)} dBFS`
        : 'N/A',
      passed: audioAnalysis.truePeakDBFS !== null && audioAnalysis.truePeakDBFS <= -0.5
    },
    {
      domain: 'Visual Quality',
      parameter: 'Black Frame Glitches',
      expected: '0 unexpected frames outside fades',
      actual: `${blackFrameAnalysis.middleBlackFrames.length} glitch frames detected`,
      passed: blackFrameAnalysis.clean
    }
  ];

  const allPassed = assertions.every((a) => a.passed);

  if (isJson) {
    console.log(JSON.stringify({
      targetPath,
      sha256: hashInfo.sha256,
      sizeBytes: hashInfo.sizeBytes,
      sizeMB: hashInfo.sizeMB,
      allPassed,
      assertions,
      audioAnalysis,
      blackFrameAnalysis
    }, null, 2));
    process.exit(allPassed ? 0 : 1);
  }

  // Formatted Console Report
  console.log('\n[SPECIFICATION COMPLIANCE CHECKLIST]');
  console.log('------------------------------------------------------------------------');
  for (const a of assertions) {
    const status = a.passed ? '✓ PASS' : '✗ FAIL';
    const tag = a.passed ? '\x1b[32m' + status + '\x1b[0m' : '\x1b[31m' + status + '\x1b[0m';
    console.log(
      `${tag.padEnd(16)} | ${a.domain.padEnd(14)} | ${a.parameter.padEnd(20)} | Expected: ${a.expected.padEnd(25)} | Actual: ${a.actual}`
    );
  }
  console.log('------------------------------------------------------------------------');

  console.log('\n[CRYPTOGRAPHIC AUDIT & METRICS]');
  console.log(`  SHA-256 Hash:         ${hashInfo.sha256}`);
  console.log(`  File Size:            ${hashInfo.sizeMB} MB (${hashInfo.sizeBytes.toLocaleString()} bytes)`);
  if (audioAnalysis.integratedLUFS !== null) {
    console.log(`  Integrated Loudness:  ${audioAnalysis.integratedLUFS.toFixed(2)} LUFS`);
    console.log(`  Loudness Range (LRA): ${audioAnalysis.lraLU.toFixed(2)} LU`);
    console.log(`  True Peak Level:      ${audioAnalysis.truePeakDBFS.toFixed(2)} dBFS`);
  }
  console.log(`  Min Scene Luminance:  ${blackFrameAnalysis.minLuminance.toFixed(2)} / 255`);
  console.log(`  Max Scene Luminance:  ${blackFrameAnalysis.maxLuminance.toFixed(2)} / 255`);

  // Optional Assets Pre-Audit
  if (auditAssets) {
    console.log('\n------------------------------------------------------------------------');
    console.log('[ASSETS PRE-AUDIT: 7 SHOWCASE SCREENSHOTS]');
    console.log('------------------------------------------------------------------------');
    const screenshots = [
      'dashboard-fresh.png',
      'invoice-create-fresh.png',
      'invoice-view-fresh.png',
      'customer-khata-fresh.png',
      'inventory-expiry-fresh.png',
      'purchase-receipt-fresh.png',
      'gst-report-fresh.png'
    ];

    for (const name of screenshots) {
      let scPath = path.resolve(VIDEO_DIR, 'public/screenshots', name);
      if (!fs.existsSync(scPath)) {
        scPath = path.resolve(VIDEO_DIR, 'public', name);
      }
      const scRes = auditScreenshotLuminance(scPath, ffmpegPath);
      const scStatus = scRes.pass ? '\x1b[32m✓ PASS (Light Mode)\x1b[0m' : '\x1b[31m✗ FAIL (Dark/Underexposed)\x1b[0m';
      console.log(
        `  ${name.padEnd(32)}: Y=${scRes.luminanceY.toFixed(4)} (Threshold: >=0.60) -> ${scStatus}`
      );
    }
  }

  console.log('========================================================================');
  if (allPassed) {
    console.log('\x1b[32m>>> AUDIT RESULT: FULL STUDIO-GRADE PASS (0 VIOLATIONS) <<<\x1b[0m');
    console.log('========================================================================\n');
    process.exit(0);
  } else {
    console.log('\x1b[31m>>> AUDIT RESULT: COMPLIANCE FAILURES DETECTED <<<\x1b[0m');
    console.log('========================================================================\n');
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('\n[FATAL RUNNER ERROR]', err);
  process.exit(1);
});
