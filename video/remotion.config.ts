import { Config } from '@remotion/cli/config';

// 1920x1080 Full HD Render Profile
Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setCodec('h264');
Config.setCrf(17);

// Hardware Acceleration for AMD Radeon Graphics (DirectX 11 via ANGLE)
// Routes WebGL, SVG rasterization, CSS transforms & filters through the GPU
Config.setChromiumOpenGlRenderer('angle');
Config.setChromiumFlags({
  'enable-gpu-rasterization': true,
  'enable-zero-copy': true,
  'use-gl': 'angle',
  'use-angle': 'd3d11',
  'ignore-gpu-blocklist': true,
});
