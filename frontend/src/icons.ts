/** 应用图标：拼 SVG、栅格化成 PNG、生成各平台需要的整套尺寸。 */
import type { IconAsset } from '../types';
import type { ZipEntry } from './zip';

export interface IconDesign {
  glyph: string;
  from: string;
  to: string;
  color: string;
  /** 圆角，占边长的百分比 0-50。 */
  radius: number;
  /** 字形大小，占边长的百分比。 */
  size: number;
}

export const ICON_PRESETS: [string, string][] = [
  ['#3C8CE0', '#155BB0'],
  ['#FF7A45', '#B83A0A'],
  ['#1BAF7A', '#0F766E'],
  ['#7C5CD6', '#3F2A8C'],
  ['#F5A524', '#D9541E'],
  ['#2D3748', '#111827'],
];

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildIconSvg(design: IconDesign): string {
  const radius = Math.round((design.radius / 100) * 1024);
  const fontSize = Math.round((design.size / 100) * 1024);
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">',
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
    `<stop offset="0" stop-color="${escapeXml(design.from)}"/>`,
    `<stop offset="1" stop-color="${escapeXml(design.to)}"/>`,
    '</linearGradient></defs>',
    `<rect data-af-background="1" width="1024" height="1024" rx="${radius}" fill="url(#g)"/>`,
    `<text x="512" y="512" dy="0.35em" text-anchor="middle" font-size="${fontSize}" font-weight="700"`,
    ` font-family="Segoe UI, PingFang SC, Microsoft YaHei, sans-serif" fill="${escapeXml(design.color)}">`,
    `${escapeXml(design.glyph)}</text></svg>`,
  ].join('');
}

export const svgDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export const iconSource = (icon: IconAsset) =>
  icon.kind === 'svg' ? svgDataUrl(icon.svg) : icon.image_url;

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图标图片加载失败'));
    image.src = source;
  });
}

/** 居中裁成正方形画到 `size`×`size`。`opaque` 时先铺白底（iOS 图标不允许透明）。 */
export async function rasterize(source: string, size: number, opaque = false): Promise<Uint8Array> {
  const image = await loadImage(source);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持画布');
  if (opaque) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
  }
  const width = image.naturalWidth || size;
  const height = image.naturalHeight || size;
  const side = Math.min(width, height);
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('导出 PNG 失败（跨域图片无法导出，请改用本地存储的图标）');
  return new Uint8Array(await blob.arrayBuffer());
}

const ANDROID_SIZES: [string, number][] = [
  ['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192],
];

/** [idiom, 点尺寸, 倍率] */
const IOS_SIZES: [string, number, number][] = [
  ['iphone', 20, 2], ['iphone', 20, 3], ['iphone', 29, 1], ['iphone', 29, 2], ['iphone', 29, 3],
  ['iphone', 40, 2], ['iphone', 40, 3], ['iphone', 60, 2], ['iphone', 60, 3],
  ['ipad', 20, 1], ['ipad', 20, 2], ['ipad', 29, 1], ['ipad', 29, 2], ['ipad', 40, 1],
  ['ipad', 40, 2], ['ipad', 76, 1], ['ipad', 76, 2], ['ipad', 83.5, 2],
  ['ios-marketing', 1024, 1],
];

/** 按 Flutter 工程的目录结构生成 Android / iOS / Web 图标。 */
export async function launcherIcons(icon: IconAsset): Promise<ZipEntry[]> {
  const source = iconSource(icon);
  // iOS 自己会加圆角：自制图标去掉背景圆角，其他图片铺白底。
  const squareSource =
    icon.kind === 'svg'
      ? svgDataUrl(
          icon.svg.replace(
            /(data-af-background="1"[^>]*?\srx=")\d+(")/,
            (_match, before: string, after: string) => `${before}0${after}`
          )
        )
      : source;
  const entries: ZipEntry[] = [];

  for (const [density, size] of ANDROID_SIZES) {
    entries.push({
      path: `android/app/src/main/res/mipmap-${density}/ic_launcher.png`,
      data: await rasterize(source, size),
    });
  }

  const iosRoot = 'ios/Runner/Assets.xcassets/AppIcon.appiconset';
  const images = [];
  const drawn = new Set<string>();
  for (const [idiom, points, scale] of IOS_SIZES) {
    const pixels = Math.round(points * scale);
    const filename = `icon-${pixels}.png`;
    images.push({ idiom, size: `${points}x${points}`, scale: `${scale}x`, filename });
    if (drawn.has(filename)) continue;
    drawn.add(filename);
    entries.push({ path: `${iosRoot}/${filename}`, data: await rasterize(squareSource, pixels, true) });
  }
  entries.push({
    path: `${iosRoot}/Contents.json`,
    data: JSON.stringify({ images, info: { version: 1, author: 'app-factory' } }, null, 2),
  });

  entries.push({ path: 'web/favicon.png', data: await rasterize(source, 32) });
  entries.push({ path: 'web/icons/Icon-192.png', data: await rasterize(source, 192) });
  entries.push({ path: 'web/icons/Icon-512.png', data: await rasterize(source, 512) });
  return entries;
}
