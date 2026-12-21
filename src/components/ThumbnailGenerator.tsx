'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Eye, Sparkles, X } from 'lucide-react';

export type AspectRatioOption = '16:9' | '9:16' | '4:5';
export type ChannelKey = 'youtube' | 'facebook' | 'instagram' | 'linkedin' | 'twitter';

export interface ThumbnailGeneratorProps {
  mediaType: 'video' | 'image';
  mediaPreviewUrl: string | null;
  defaultHeadline: string;
  defaultSubheadline: string;
  aspectRatio: AspectRatioOption;
  onAspectRatioChange: (ratio: AspectRatioOption) => void;
  channelRatios: Record<ChannelKey, AspectRatioOption>;
  onChannelRatioChange: (channel: ChannelKey, ratio: AspectRatioOption) => void;
  onSelectThumbnail: (
    filesByRatio: Partial<Record<AspectRatioOption, File>>,
    primaryFile: File | null
  ) => void;
}

const TEMPLATES = [
  { id: 0, name: 'Split Breaking (Navy & Red)' },
  { id: 1, name: 'Top-Bottom News Frame' },
  { id: 2, name: 'Lower-Third Ticker' },
  { id: 5, name: 'Yellow & Black Dual Bar' },
  { id: 8, name: 'Red Tag & Yellow Bold' },
  { id: 9, name: 'ABP Red Pill Card' },
] as const;

const FONT_STYLES = [
  { id: 'sans', label: 'Modern Sans', family: 'system-ui, -apple-system, sans-serif' },
  { id: 'impact', label: 'News Impact', family: 'Impact, "Arial Black", sans-serif' },
  { id: 'black', label: 'Headline Black', family: '"Arial Black", Gadget, sans-serif' },
  { id: 'serif', label: 'Editorial Serif', family: 'Georgia, "Times New Roman", serif' },
  { id: 'hindi', label: 'Hindi / Devanagari', family: '"Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif' },
  { id: 'condensed', label: 'Bold Condensed', family: '"Trebuchet MS", "Arial Narrow", sans-serif' },
  { id: 'futura', label: 'Geometric Futura', family: 'Futura, "Century Gothic", sans-serif' },
  { id: 'helvetica', label: 'Clean Helvetica', family: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  { id: 'times', label: 'Classic Times', family: '"Times New Roman", Times, serif' },
  { id: 'palatino', label: 'Elegant Palatino', family: '"Palatino Linotype", Palatino, serif' },
  { id: 'rounded', label: 'Rounded Friendly', family: '"SF Pro Rounded", Verdana, sans-serif' },
  { id: 'mono', label: 'Tech Mono', family: '"SF Mono", "Courier New", monospace' },
] as const;

const RATIO_DIMENSIONS: Record<AspectRatioOption, { w: number; h: number; label: string }> = {
  '16:9': { w: 1280, h: 720, label: '16:9 (YouTube)' },
  '9:16': { w: 1080, h: 1920, label: '9:16 (Reels / Shorts)' },
  '4:5': { w: 1080, h: 1350, label: '4:5 (IG / FB Feed)' },
};

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
) {
  if (!text.trim()) return;
  const words = text.split(/\s+/);
  let line = '';
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, y + lineCount * lineHeight);
      line = words[i];
      lineCount++;
      if (lineCount >= maxLines - 1) {
        const remaining = [line, ...words.slice(i + 1)].join(' ');
        let clipped = remaining;
        while (ctx.measureText(`${clipped}...`).width > maxWidth && clipped.length > 0) {
          clipped = clipped.slice(0, -1);
        }
        ctx.fillText(clipped === remaining ? remaining : `${clipped}...`, x, y + lineCount * lineHeight);
        return;
      }
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lineCount * lineHeight);
  }
}

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
) {
  ctx.save();
  ctx.textAlign = 'center';
  drawWrappedText(ctx, text, centerX, y, maxWidth, lineHeight, maxLines);
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  imgW: number,
  imgH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  if (!imgW || !imgH) return;
  const scale = Math.max(dw / imgW, dh / imgH);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (imgW - sw) / 2;
  // Bias slightly toward upper-center so faces/subjects stay framed with zero gaps
  const sy = (imgH - sh) * 0.2;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function renderTemplate(
  canvas: HTMLCanvasElement,
  templateId: number,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  aspectRatio: AspectRatioOption,
  opts: {
    location: string;
    badge: string;
    headline: string;
    subheadline: string;
    website: string;
    fontFamily: string;
    logoImg: HTMLImageElement | null;
  }
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { w: WIDTH, h: HEIGHT } = RATIO_DIMENSIONS[aspectRatio];
  const FF = opts.fontFamily;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  const headline = opts.headline.trim();
  const sub = opts.subheadline.trim();
  const loc = opts.location.trim();
  const badge = opts.badge.trim();
  const site = opts.website.trim();

  const drawLogoBadge = (x: number, y: number, size: number) => {
    if (!opts.logoImg) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();
    // Fit entire uploaded logo cleanly inside the circular badge
    const scale = Math.min((size - 8) / opts.logoImg.width, (size - 8) / opts.logoImg.height);
    const lw = opts.logoImg.width * scale;
    const lh = opts.logoImg.height * scale;
    ctx.drawImage(
      opts.logoImg,
      x + (size - lw) / 2,
      y + (size - lh) / 2,
      lw,
      lh
    );
    ctx.restore();
  };

  const drawPinIcon = (cx: number, cy: number, size: number) => {
    ctx.save();
    ctx.fillStyle = '#e11d2a';
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.15, size * 0.42, Math.PI, 0);
    ctx.lineTo(cx, cy + size * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#091d42';
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.15, size * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e11d2a';
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.62, size * 0.34, size * 0.1, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  // Template 1: Global Awaaz Signature (exact match to 9:16, 4:5, and 16:9 references)
  if (templateId === 0) {
    if (aspectRatio !== '16:9') {
      const hasHeader = Boolean(badge || loc || opts.logoImg);
      const headerH = !hasHeader
        ? 0
        : badge && loc
        ? Math.round(HEIGHT * 0.145)
        : Math.round(HEIGHT * 0.1);
      const headlineH = headline ? Math.round(HEIGHT * 0.088) : 0;
      const subH = sub ? Math.round(HEIGHT * (aspectRatio === '9:16' ? 0.115 : 0.105)) : 0;
      const siteH = site ? Math.round(HEIGHT * 0.062) : 0;
      const footerH = headlineH + subH + siteH;
      const mediaY = headerH;
      const mediaH = HEIGHT - headerH - footerH;

      drawCoverImage(ctx, source, srcW, srcH, 0, mediaY, WIDTH, mediaH);

      if (headerH > 0) {
        ctx.fillStyle = '#091d42';
        ctx.fillRect(0, 0, WIDTH, headerH);

        // Two-tone slanted BREAKING | NEWS ribbon
        if (badge) {
          const words = badge.trim().split(/\s+/);
          const part1 = (words[0] || '').toUpperCase();
          const part2 = words.slice(1).join(' ').toUpperCase();
          const ribY = Math.round(headerH * 0.14);
          const ribH = badge && loc ? Math.round(headerH * 0.42) : Math.round(headerH * 0.56);
          const fontSize = Math.round(ribH * 0.68);

          ctx.save();
          ctx.font = `italic 900 ${fontSize}px ` + FF;
          const p1W = ctx.measureText(part1).width + 44;
          const p2W = part2 ? ctx.measureText(part2).width + 48 : 0;

          // Red slanted first part
          ctx.fillStyle = '#dc0018';
          ctx.beginPath();
          ctx.moveTo(0, ribY);
          ctx.lineTo(p1W + 18, ribY);
          ctx.lineTo(p1W, ribY + ribH);
          ctx.lineTo(0, ribY + ribH);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.fillText(part1, 18, ribY + Math.round(ribH * 0.74));

          // Steel-blue slanted second part (e.g. NEWS)
          if (part2) {
            ctx.fillStyle = '#0f4c75';
            ctx.beginPath();
            ctx.moveTo(p1W + 18, ribY);
            ctx.lineTo(p1W + p2W + 24, ribY);
            ctx.lineTo(p1W + p2W + 6, ribY + ribH);
            ctx.lineTo(p1W, ribY + ribH);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.fillText(part2, p1W + 24, ribY + Math.round(ribH * 0.74));
          }
          ctx.restore();
        }

        if (loc) {
          const locY = badge ? Math.round(headerH * 0.78) : Math.round(headerH * 0.54);
          drawPinIcon(52, locY - 12, 46);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 44px ' + FF;
          ctx.fillText(loc, 94, locY + 4);
        }

        // Top-right rounded-square white logo card
        if (opts.logoImg) {
          const lSize = Math.min(Math.round(headerH * 0.88), 230);
          const lx = WIDTH - lSize - 20;
          const ly = Math.round((headerH - lSize) / 2);
          ctx.save();
          drawRoundedRectPath(ctx, lx, ly, lSize, lSize, 22);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.clip();
          const sc = Math.min((lSize - 10) / opts.logoImg.width, (lSize - 10) / opts.logoImg.height);
          const lw = opts.logoImg.width * sc;
          const lh = opts.logoImg.height * sc;
          ctx.drawImage(opts.logoImg, lx + (lSize - lw) / 2, ly + (lSize - lh) / 2, lw, lh);
          ctx.restore();
        }
      }

      let curY = HEIGHT - footerH;

      // Red headline bar with slanted navy left accent + thin white bottom divider
      if (headline && headlineH > 0) {
        ctx.fillStyle = '#dc0018';
        ctx.fillRect(0, curY, WIDTH, headlineH);

        ctx.fillStyle = '#091d42';
        ctx.beginPath();
        ctx.moveTo(0, curY);
        ctx.lineTo(36, curY);
        ctx.lineTo(90, curY + headlineH);
        ctx.lineTo(0, curY + headlineH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(headlineH * 0.56)}px ` + FF;
        drawCenteredText(
          ctx,
          headline,
          WIDTH / 2 + 12,
          curY + Math.round(headlineH * 0.68),
          WIDTH - 140,
          Math.round(headlineH * 0.64),
          1
        );

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, curY + headlineH - 4, WIDTH, 4);
        curY += headlineH;
      }

      // Navy sub-headline bar
      if (sub && subH > 0) {
        ctx.fillStyle = '#091d42';
        ctx.fillRect(0, curY, WIDTH, subH);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 38px ' + FF;
        drawCenteredText(
          ctx,
          sub,
          WIDTH / 2,
          curY + Math.round(subH * 0.36),
          WIDTH - 64,
          48,
          aspectRatio === '9:16' ? 3 : 2
        );
        curY += subH;
      }

      // Red website footer bar
      if (site && siteH > 0) {
        ctx.fillStyle = '#dc0018';
        ctx.fillRect(0, curY, WIDTH, siteH);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 44px Georgia, "Times New Roman", serif';
        drawCenteredText(ctx, site, WIDTH / 2, curY + Math.round(siteH * 0.68), WIDTH - 60, 48, 1);
      }
      return;
    }

    // 16:9 Landscape Global Awaaz Signature
    drawCoverImage(ctx, source, srcW, srcH, 520, 0, 760, HEIGHT);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(760, 0);
    ctx.lineTo(620, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    const navyGrad = ctx.createRadialGradient(340, 380, 40, 340, 380, 520);
    navyGrad.addColorStop(0, '#0f2c64');
    navyGrad.addColorStop(1, '#04122c');
    ctx.fillStyle = navyGrad;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#dc0018';
    ctx.stroke();
    ctx.restore();

    drawLogoBadge(590, 14, 134);

    if (loc) {
      drawPinIcon(64, 82, 76);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 58px ' + FF;
      ctx.fillText(loc, 118, 98);
    }

    let nextY = loc ? 142 : 48;

    if (badge) {
      const words = badge.trim().split(/\s+/);
      const line1 = (words[0] || '').toUpperCase();
      const line2 = words.slice(1).join(' ').toUpperCase();

      ctx.fillStyle = '#e11d1d';
      ctx.beginPath();
      ctx.moveTo(0, nextY);
      ctx.lineTo(676, nextY);
      ctx.lineTo(656, nextY + 104);
      ctx.lineTo(0, nextY + 104);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 78px ' + FF;
      ctx.fillText(line1, 38, nextY + 80);
      nextY += 104;

      if (line2) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 84px ' + FF;
        ctx.fillText(line2, 38, nextY + 80);
        nextY += 96;
      } else {
        nextY += 16;
      }
    }

    // Torn / brush-stroke red headline banner
    if (headline) {
      const bx = 28;
      const bw = 590;
      const bh = 96;
      const by = Math.max(nextY + 8, 356);
      ctx.save();
      ctx.fillStyle = '#c80815';
      ctx.beginPath();
      ctx.moveTo(bx + 14, by);
      ctx.lineTo(bx + bw - 10, by);
      ctx.lineTo(bx + bw + 6, by + 18);
      ctx.lineTo(bx + bw - 14, by + 34);
      ctx.lineTo(bx + bw + 4, by + 54);
      ctx.lineTo(bx + bw - 16, by + 74);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + 10, by + bh);
      ctx.lineTo(bx - 6, by + 76);
      ctx.lineTo(bx + 12, by + 54);
      ctx.lineTo(bx - 8, by + 32);
      ctx.lineTo(bx + 10, by + 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px ' + FF;
      drawCenteredText(ctx, headline, bx + bw / 2, by + 67, bw - 36, 58, 1);
      nextY = by + bh + 18;
    }

    if (sub) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 28px ' + FF;
      drawWrappedText(ctx, sub, 38, Math.max(nextY + 26, 512), 540, 38, 2);
    }

    if (site) {
      ctx.fillStyle = '#e11d1d';
      ctx.beginPath();
      ctx.moveTo(0, 646);
      ctx.lineTo(540, 646);
      ctx.lineTo(516, 704);
      ctx.lineTo(0, 704);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 36px Georgia, "Times New Roman", serif';
      ctx.fillText(site, 38, 687);
    }
    return;
  }

  // Template 10: ABP Red Pill Card (works natively across 9:16, 4:5, and 16:9)
  if (templateId === 9) {
    // Light studio grey background with subtle geometric accents
    ctx.fillStyle = '#edf0f3';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 4;
    for (let i = -HEIGHT; i < WIDTH + HEIGHT; i += 34) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 120, 120);
      ctx.stroke();
    }
    ctx.restore();

    const isPortrait = aspectRatio !== '16:9';
    const padX = isPortrait ? 44 : 48;
    const topLogoY = isPortrait ? 26 : 18;
    const topHeaderH = opts.logoImg || badge || loc ? (isPortrait ? 126 : 90) : 24;

    // Centered top logo + LIVE / badge pill
    if (opts.logoImg || badge || loc) {
      const centerX = WIDTH / 2;
      if (opts.logoImg && (badge || loc)) {
        const lSize = isPortrait ? 96 : 70;
        const pillW = isPortrait ? 310 : 280;
        const pillBoxH = isPortrait ? 58 : 44;
        const totalW = lSize + 18 + pillW;
        const startX = centerX - totalW / 2;
        drawLogoBadge(startX, topLogoY, lSize);
        const pillText = (badge || loc).toUpperCase();
        const pillX = startX + lSize + 18;
        const pillBoxY = topLogoY + (lSize - pillBoxH) / 2;
        ctx.fillStyle = '#dc0018';
        drawRoundedRectPath(ctx, pillX, pillBoxY, pillW, pillBoxH, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${isPortrait ? 28 : 23}px ` + FF;
        drawCenteredText(
          ctx,
          pillText,
          pillX + pillW / 2,
          pillBoxY + (isPortrait ? 39 : 30),
          pillW - 24,
          30,
          1
        );
      } else if (opts.logoImg) {
        const lSize = isPortrait ? 98 : 72;
        drawLogoBadge(centerX - lSize / 2, topLogoY, lSize);
      } else if (badge || loc) {
        const pillText = [loc, badge].filter(Boolean).join(' • ').toUpperCase();
        const pillW = isPortrait ? 420 : 380;
        const pillBoxH = isPortrait ? 58 : 46;
        ctx.fillStyle = '#dc0018';
        drawRoundedRectPath(ctx, centerX - pillW / 2, topLogoY + 8, pillW, pillBoxH, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${isPortrait ? 28 : 24}px ` + FF;
        drawCenteredText(ctx, pillText, centerX, topLogoY + (isPortrait ? 47 : 39), pillW - 28, 32, 1);
      }
    }

    const headlineText = headline || sub;
    const pillH = headlineText ? (isPortrait ? Math.round(HEIGHT * 0.19) : 138) : 0;
    const pillY = topHeaderH;

    if (headlineText && pillH > 0) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#dc0018';
      drawRoundedRectPath(ctx, padX, pillY, WIDTH - padX * 2, pillH, 28);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${isPortrait ? 52 : 44}px ` + FF;
      drawCenteredText(
        ctx,
        headlineText,
        WIDTH / 2,
        pillY + (isPortrait ? Math.round(pillH * 0.36) : 58),
        WIDTH - padX * 2 - 48,
        isPortrait ? 64 : 52,
        isPortrait ? 3 : 2
      );
    }

    const footerH = site ? (isPortrait ? 56 : 44) : 28;
    const mediaY = pillY + pillH + (pillH > 0 ? 22 : 8);
    const mediaH = HEIGHT - mediaY - footerH;
    const mediaW = WIDTH - padX * 2;

    if (mediaH > 80) {
      ctx.save();
      drawRoundedRectPath(ctx, padX, mediaY, mediaW, mediaH, 28);
      ctx.clip();
      drawCoverImage(ctx, source, srcW, srcH, padX, mediaY, mediaW, mediaH);
      ctx.restore();

      ctx.strokeStyle = '#dc0018';
      ctx.lineWidth = 6;
      drawRoundedRectPath(ctx, padX, mediaY, mediaW, mediaH, 28);
      ctx.stroke();
    }

    if (site) {
      ctx.fillStyle = '#475569';
      ctx.font = `bold ${isPortrait ? 24 : 20}px ` + FF;
      drawCenteredText(ctx, site, WIDTH / 2, HEIGHT - 16, WIDTH - 80, 26, 1);
    }
    return;
  }

  // Vertical layout for 9:16 and 4:5 (matches the vertical Breaking News reference)
  if (aspectRatio !== '16:9') {
    const hasHeader = Boolean(badge || loc || opts.logoImg);
    const headerH = !hasHeader ? 0 : loc && badge ? Math.round(HEIGHT * 0.13) : Math.round(HEIGHT * 0.09);
    const headlineH = headline ? Math.round(HEIGHT * 0.085) : 0;
    const subH = sub ? Math.round(HEIGHT * (aspectRatio === '9:16' ? 0.11 : 0.1)) : 0;
    const siteH = site ? Math.round(HEIGHT * 0.055) : 0;
    const footerH = headlineH + subH + siteH;
    const mediaY = headerH;
    const mediaH = HEIGHT - headerH - footerH;

    drawCoverImage(ctx, source, srcW, srcH, 0, mediaY, WIDTH, mediaH);

    // Header bar
    const headerColors = [
      '#0a1936',
      '#0a1936',
      '#111827',
      '#7f1d1d',
      '#0b132b',
      '#111827',
      '#991b1b',
      '#dc2626',
      '#18181b',
    ];
    const accentColors = [
      '#dc2626',
      '#dc2626',
      '#facc15',
      '#b91c1c',
      '#d97706',
      '#facc15',
      '#ffffff',
      '#111827',
      '#dc2626',
    ];
    const headerBg = headerColors[templateId] ?? '#0a1936';
    const accent = accentColors[templateId] ?? '#dc2626';

    if (headerH > 0) {
      ctx.fillStyle = headerBg;
      ctx.fillRect(0, 0, WIDTH, headerH);

      if (badge) {
        const badgeH = loc ? Math.round(headerH * 0.42) : Math.round(headerH * 0.62);
        const badgeY = loc ? Math.round(headerH * 0.14) : Math.round((headerH - badgeH) / 2);
        ctx.fillStyle = accent;
        ctx.fillRect(36, badgeY, 540, badgeH);
        ctx.fillStyle =
          templateId === 2 || templateId === 5 ? '#0a1936' : templateId === 6 ? '#991b1b' : '#ffffff';
        ctx.font = '900 42px ' + FF;
        ctx.fillText(badge.toUpperCase(), 56, badgeY + Math.round(badgeH * 0.68));
      }

      if (loc) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 36px ' + FF;
        ctx.fillText(`📍 ${loc}`, 40, badge ? Math.round(headerH * 0.84) : Math.round(headerH * 0.62));
      }

      const logoSize = Math.min(156, headerH - 14);
      drawLogoBadge(WIDTH - logoSize - 22, Math.round((headerH - logoSize) / 2), logoSize);
    }

    // Bottom banner (collapses unused sections so there is zero empty gap)
    const bannerY = HEIGHT - footerH;

    if (headline && headlineH > 0) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, bannerY, WIDTH, headlineH);
      ctx.fillStyle = templateId === 2 || templateId === 5 ? '#0a1936' : templateId === 6 ? '#991b1b' : '#ffffff';
      ctx.font = '900 48px ' + FF;
      drawWrappedText(ctx, headline, 42, bannerY + Math.round(headlineH * 0.66), WIDTH - 84, 54, 1);
    }

    if (sub && subH > 0) {
      ctx.fillStyle = headerBg;
      ctx.fillRect(0, bannerY + headlineH, WIDTH, subH);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 34px ' + FF;
      drawWrappedText(
        ctx,
        sub,
        42,
        bannerY + headlineH + 54,
        WIDTH - 84,
        44,
        aspectRatio === '9:16' ? 3 : 2
      );
    }

    if (site && siteH > 0) {
      ctx.fillStyle = sub ? accent : headerBg;
      ctx.fillRect(0, HEIGHT - siteH, WIDTH, siteH);
      ctx.fillStyle = !sub || templateId !== 2 ? '#ffffff' : '#0a1936';
      ctx.font = 'bold 32px ' + FF;
      ctx.fillText(site, 42, HEIGHT - Math.round(siteH * 0.34));
    }
    return;
  }

  if (templateId === 0) {
    // Template 1: Split Breaking (Navy & Red, angled divider — matches reference 1)
    drawCoverImage(ctx, source, srcW, srcH, 520, 0, 760, HEIGHT);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(740, 0);
    ctx.lineTo(620, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = '#0a1936';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();
    ctx.restore();

    // Location
    if (loc) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(62, 62, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 40px ' + FF;
      ctx.fillText(loc, 92, 76);
    }

    // Badge
    if (badge) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(44, 118, 490, 74);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px ' + FF;
      ctx.fillText(badge.toUpperCase(), 62, 171);
    }

    // Headline box
    if (headline) {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(44, 224, 520, 128);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px ' + FF;
      drawWrappedText(ctx, headline, 62, 282, 484, 54, 2);
    }

    // Subheadline
    if (sub) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 30px ' + FF;
      drawWrappedText(ctx, sub, 48, 412, 520, 42, 4);
    }

    // Website bar
    if (site) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(44, 628, 480, 56);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px ' + FF;
      ctx.fillText(site, 64, 667);
    }

    drawLogoBadge(590, 24, 108);
  } else if (templateId === 1) {
    // Template 2: Top-Bottom News Frame (inspired by reference 2)
    drawCoverImage(ctx, source, srcW, srcH, 0, 100, WIDTH, 440);

    // Top bar
    ctx.fillStyle = '#0a1936';
    ctx.fillRect(0, 0, WIDTH, 110);
    if (badge) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(36, 20, 390, 68);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px ' + FF;
      ctx.fillText(badge.toUpperCase(), 54, 67);
    }

    if (loc) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 36px ' + FF;
      ctx.fillText(`📍 ${loc}`, badge ? 455 : 44, 67);
    }
    drawLogoBadge(1144, 6, 98);

    // Bottom red headline bar (only if headline is present)
    if (headline) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 500, WIDTH, 105);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 50px ' + FF;
      drawWrappedText(ctx, headline, 44, 568, 1190, 54, 1);
    }

    // Bottom navy summary + footer
    if (sub || site) {
      ctx.fillStyle = '#0a1936';
      ctx.fillRect(0, 605, WIDTH, 115);
      if (sub) {
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '600 28px ' + FF;
        drawWrappedText(ctx, sub, 44, 650, 860, 36, 2);
      }
      if (site) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(920, 628, 326, 54);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px ' + FF;
        ctx.fillText(site, 940, 663);
      }
    }
  } else if (templateId === 2) {
    // Template 3: Lower-Third News Ticker
    drawCoverImage(ctx, source, srcW, srcH, 0, 0, WIDTH, HEIGHT);

    const grad = ctx.createLinearGradient(0, 320, 0, HEIGHT);
    grad.addColorStop(0, 'rgba(10, 25, 54, 0)');
    grad.addColorStop(0.55, 'rgba(10, 25, 54, 0.86)');
    grad.addColorStop(1, 'rgba(10, 25, 54, 0.98)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 300, WIDTH, 420);

    drawLogoBadge(1124, 22, 124);

    // Badge + Location pill
    if (badge) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(48, 408, 320, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 30px ' + FF;
      ctx.fillText(badge.toUpperCase(), 66, 445);
    }

    if (loc) {
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 30px ' + FF;
      ctx.fillText(`📍 ${loc}`, badge ? 390 : 48, 445);
    }

    if (headline) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px ' + FF;
      drawWrappedText(ctx, headline, 48, 524, 1180, 62, 2);
    }

    // Yellow/Red ticker bar
    if (sub || site) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 656, WIDTH, 64);
      ctx.fillStyle = '#0a1936';
      ctx.font = 'bold 28px ' + FF;
      ctx.fillText([sub, site].filter(Boolean).join('  •  '), 48, 698);
    }
  } else if (templateId === 3) {
    // Template 4: Bold Red Alert
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawCoverImage(ctx, source, srcW, srcH, 540, 36, 704, 648);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(540, 36, 704, 648);

    if (badge) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(40, 44, 340, 60);
      ctx.fillStyle = '#b91c1c';
      ctx.font = '900 32px ' + FF;
      ctx.fillText(badge.toUpperCase(), 58, 85);
    }

    if (loc) {
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 34px ' + FF;
      ctx.fillText(`📍 ${loc}`, 44, 152);
    }

    if (headline) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px ' + FF;
      drawWrappedText(ctx, headline, 44, 232, 468, 64, 4);
    }

    if (sub) {
      ctx.fillStyle = '#fecaca';
      ctx.font = '600 28px ' + FF;
      drawWrappedText(ctx, sub, 44, 510, 468, 38, 3);
    }

    if (site) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(40, 634, 460, 50);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px ' + FF;
      ctx.fillText(site, 58, 668);
    }

    drawLogoBadge(1130, 52, 92);
  } else if (templateId === 4) {
    // Template 5: Navy & Gold Editorial
    ctx.fillStyle = '#0b132b';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawCoverImage(ctx, source, srcW, srcH, 42, 42, 720, 636);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, 720, 636);

    drawLogoBadge(1130, 38, 106);

    const topLabel = [loc, badge.toUpperCase()].filter(Boolean).join(' • ');
    if (topLabel) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(800, 170, 420, 6);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 30px ' + FF;
      ctx.fillText(topLabel, 800, 148);
    }

    if (headline) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 50px ' + FF;
      drawWrappedText(ctx, headline, 800, 244, 440, 60, 4);
    }

    if (sub) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 28px ' + FF;
      drawWrappedText(ctx, sub, 800, 505, 440, 38, 3);
    }

    if (site) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(800, 624, 440, 52);
      ctx.fillStyle = '#0b132b';
      ctx.font = '900 26px ' + FF;
      ctx.fillText(site, 820, 659);
    }
  } else if (templateId === 5) {
    // Template 6: Yellow & Black Dual Bar (Aaj Tak style)
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const yellowText = [loc, badge].filter(Boolean).join(': ');
    const yellowH = yellowText ? 114 : 0;
    const blackH = headline ? 124 : 0;
    const topUsed = yellowH + blackH;

    drawCoverImage(ctx, source, srcW, srcH, 0, topUsed, WIDTH, HEIGHT - topUsed);

    if (yellowText) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, WIDTH, yellowH);
      ctx.fillStyle = '#09090b';
      ctx.font = '900 58px ' + FF;
      drawCenteredText(ctx, yellowText, WIDTH / 2 - 40, 78, WIDTH - 180, 62, 1);
    }

    if (headline) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, yellowH, WIDTH, blackH);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 52px ' + FF;
      drawCenteredText(ctx, headline, WIDTH / 2 - 40, yellowH + 60, WIDTH - 180, 56, 2);
    }

    drawLogoBadge(1134, 12, 122);

    if (site) {
      ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
      ctx.fillRect(28, HEIGHT - 56, 360, 40);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 22px ' + FF;
      ctx.fillText(site, 44, HEIGHT - 28);
    }
  } else if (templateId === 6) {
    // Template 7: Crimson Super Exclusive (Studio Glow + Centered White Banner)
    const grad = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 80, WIDTH / 2, HEIGHT / 2, 780);
    grad.addColorStop(0, '#b91c1c');
    grad.addColorStop(1, '#450a0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Framed media box at top center
    drawCoverImage(ctx, source, srcW, srcH, 160, 26, 960, 360);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(160, 26, 960, 360);

    drawLogoBadge(1136, 20, 118);

    // Centered yellow headline above white banner
    if (headline) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 46px ' + FF;
      drawCenteredText(ctx, headline, WIDTH / 2, 448, WIDTH - 140, 52, 2);
      ctx.restore();
    }

    // Bold centered white banner
    if (badge) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(140, 540, WIDTH - 280, 102);
      ctx.fillStyle = '#991b1b';
      ctx.font = '900 58px ' + FF;
      drawCenteredText(ctx, badge.toUpperCase(), WIDTH / 2, 610, WIDTH - 320, 60, 1);
    }

    const footerMeta = [loc, site].filter(Boolean).join('  •  ');
    if (footerMeta) {
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 24px ' + FF;
      drawCenteredText(ctx, footerMeta, WIDTH / 2, 686, WIDTH - 200, 28, 1);
    }
  } else if (templateId === 7) {
    // Template 8: White & Red News Card
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Bold diagonal red accent on top-left
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(460, 0);
    ctx.lineTo(200, 390);
    ctx.lineTo(0, 390);
    ctx.closePath();
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.restore();

    // Framed media on top
    drawCoverImage(ctx, source, srcW, srcH, 170, 24, 940, 365);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 8;
    ctx.strokeRect(170, 24, 940, 365);

    drawLogoBadge(1148, 26, 96);

    // Centered bold black headline
    if (headline) {
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 56px ' + FF;
      drawCenteredText(ctx, headline, WIDTH / 2, 468, WIDTH - 120, 64, 2);
    }

    // Centered bold red sub-headline / badge
    const redLine = sub || badge;
    if (redLine) {
      ctx.fillStyle = '#dc2626';
      ctx.font = '900 46px ' + FF;
      drawCenteredText(ctx, redLine, WIDTH / 2, 618, WIDTH - 120, 52, 1);
    }

    const cardFooter = [loc, site].filter(Boolean).join(' • ');
    if (cardFooter) {
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 24px ' + FF;
      drawCenteredText(ctx, cardFooter, WIDTH / 2, 684, WIDTH - 200, 28, 1);
    }
  } else {
    // Template 9: Red Tag & Yellow Bold (Split Broadcast)
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawCoverImage(ctx, source, srcW, srcH, 0, 0, 580, HEIGHT);

    const fade = ctx.createLinearGradient(420, 0, 600, 0);
    fade.addColorStop(0, 'rgba(9,9,11,0)');
    fade.addColorStop(1, 'rgba(9,9,11,1)');
    ctx.fillStyle = fade;
    ctx.fillRect(420, 0, 180, HEIGHT);

    drawLogoBadge(1136, 20, 118);

    // Red tag box on top-right
    const tagText = [loc, badge].filter(Boolean).join(' • ');
    if (tagText) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(580, 48, 530, 84);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 44px ' + FF;
      drawCenteredText(ctx, tagText, 845, 105, 490, 48, 1);
    }

    // Large bright yellow headline with shadow
    if (headline) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#facc15';
      ctx.font = '900 62px ' + FF;
      drawWrappedText(ctx, headline, 580, 224, 650, 74, 4);
      ctx.restore();
    }

    if (site) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(580, 594, 380, 68);
      ctx.fillStyle = '#09090b';
      ctx.font = '900 26px ' + FF;
      ctx.fillText(site, 602, 637);
    }
  }
}

export function ThumbnailGenerator({
  mediaType,
  mediaPreviewUrl,
  defaultHeadline,
  defaultSubheadline,
  aspectRatio,
  onAspectRatioChange,
  channelRatios,
  onChannelRatioChange,
  onSelectThumbnail,
}: ThumbnailGeneratorProps) {
  const [location, setLocation] = useState('Ranchi');
  const [badge, setBadge] = useState('BREAKING NEWS');
  const [headline, setHeadline] = useState(defaultHeadline);
  const [subheadline, setSubheadline] = useState(defaultSubheadline);
  const [website, setWebsite] = useState('www.globalawaaz.com');
  const [fontId, setFontId] = useState<string>('sans');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [previewModalIdx, setPreviewModalIdx] = useState<number | null>(null);
  const [customThumbPreview, setCustomThumbPreview] = useState<string | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [capturedFrames, setCapturedFrames] = useState<
    Array<{ dataUrl: string; img: HTMLImageElement; label: string }>
  >([]);
  const [selectedFrameIdx, setSelectedFrameIdx] = useState(0);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);

  const sourceRef = useRef<{ el: CanvasImageSource; w: number; h: number } | null>(null);

  useEffect(() => {
    if (defaultHeadline && !headline) setHeadline(defaultHeadline);
  }, [defaultHeadline, headline]);

  useEffect(() => {
    if (defaultSubheadline && !subheadline) setSubheadline(defaultSubheadline);
  }, [defaultSubheadline, subheadline]);

  useEffect(() => {
    const savedLogo = typeof window !== 'undefined' ? window.localStorage.getItem('postpilot_channel_logo') : null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setLogoImg(img);
    img.src = savedLogo || '/default-channel-logo.jpg';
  }, []);

  function handleLogoUpload(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      window.localStorage.setItem('postpilot_channel_logo', dataUrl);
      const img = new Image();
      img.onload = () => setLogoImg(img);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  const renderAll = useCallback(() => {
    const src = sourceRef.current;
    if (!src) return;
    const offscreen = document.createElement('canvas');
    const fontFamily = FONT_STYLES.find((f) => f.id === fontId)?.family ?? FONT_STYLES[0].family;
    const urls: string[] = [];
    for (const tpl of TEMPLATES) {
      renderTemplate(offscreen, tpl.id, src.el, src.w, src.h, aspectRatio, {
        location,
        badge,
        headline: headline || defaultHeadline,
        subheadline: subheadline || defaultSubheadline,
        website,
        fontFamily,
        logoImg,
      });
      urls.push(offscreen.toDataURL('image/jpeg', 0.9));
    }
    setPreviews(urls);
  }, [location, badge, headline, subheadline, website, fontId, defaultHeadline, defaultSubheadline, logoImg, aspectRatio]);

  useEffect(() => {
    if (!mediaPreviewUrl) {
      sourceRef.current = null;
      setPreviews([]);
      setCapturedFrames([]);
      setSelectedFrameIdx(0);
      setSelectedIdx(null);
      return;
    }

    let cancelled = false;
    if (mediaType === 'image') {
      setCapturedFrames([]);
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        sourceRef.current = { el: img, w: img.naturalWidth, h: img.naturalHeight };
        renderAll();
      };
      img.src = mediaPreviewUrl;
    } else {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = mediaPreviewUrl;
      const ratios = [0.15, 0.35, 0.6, 0.85];
      let step = 0;
      const frames: Array<{ dataUrl: string; img: HTMLImageElement; label: string }> = [];

      const seekToStep = () => {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
        video.currentTime = Math.min(dur - 0.1, Math.max(0.2, dur * ratios[step]));
      };

      video.onloadedmetadata = () => {
        seekToStep();
      };

      video.onseeked = () => {
        if (cancelled) return;
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;

        const snap = document.createElement('canvas');
        snap.width = w;
        snap.height = h;
        const sctx = snap.getContext('2d');
        if (sctx) {
          sctx.drawImage(video, 0, 0, w, h);
          const dataUrl = snap.toDataURL('image/jpeg', 0.88);
          const frameImg = new Image();
          const sec = Math.round(video.currentTime);
          const label = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
          frameImg.onload = () => {
            if (cancelled) return;
            frames.push({ dataUrl, img: frameImg, label });
            if (frames.length === 1) {
              sourceRef.current = { el: frameImg, w, h };
              setSelectedFrameIdx(0);
              renderAll();
            }
            step++;
            if (step < ratios.length) {
              seekToStep();
            } else {
              setCapturedFrames([...frames]);
            }
          };
          frameImg.src = dataUrl;
        }
      };
    }

    return () => {
      cancelled = true;
    };
  }, [mediaPreviewUrl, mediaType, renderAll]);

  const onSelectRef = useRef(onSelectThumbnail);
  onSelectRef.current = onSelectThumbnail;

  const generateFilesForIndex = useCallback(
    async (idx: number) => {
      const src = sourceRef.current;
      if (!src) return;

      const fontFamily = FONT_STYLES.find((f) => f.id === fontId)?.family ?? FONT_STYLES[0].family;
      const neededRatios = Array.from(new Set([aspectRatio, ...Object.values(channelRatios)]));
      const filesByRatio: Partial<Record<AspectRatioOption, File>> = {};
      const offscreen = document.createElement('canvas');

      for (const ratio of neededRatios) {
        const tplId = TEMPLATES[idx]?.id ?? 0;
        renderTemplate(offscreen, tplId, src.el, src.w, src.h, ratio, {
          location,
          badge,
          headline: headline || defaultHeadline,
          subheadline: subheadline || defaultSubheadline,
          website,
          fontFamily,
          logoImg,
        });
        const blob = await new Promise<Blob | null>((resolve) =>
          offscreen.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
        );
        if (blob) {
          filesByRatio[ratio] = new File(
            [blob],
            `thumbnail-style-${idx + 1}-${ratio.replace(':', 'x')}.jpg`,
            { type: 'image/jpeg' }
          );
        }
      }

      onSelectRef.current(filesByRatio, filesByRatio[aspectRatio] ?? null);
    },
    [
      aspectRatio,
      channelRatios,
      location,
      badge,
      headline,
      defaultHeadline,
      subheadline,
      defaultSubheadline,
      website,
      fontId,
      logoImg,
    ]
  );

  useEffect(() => {
    if (sourceRef.current) {
      renderAll();
    }
  }, [renderAll]);

  // Real-time sync: whenever text, title, font, logo, frame, or channel size changes,
  // re-render the selected template so Live Platform Preview updates immediately.
  useEffect(() => {
    if (selectedIdx === null || customThumbPreview || !sourceRef.current) return;
    const timer = setTimeout(() => {
      void generateFilesForIndex(selectedIdx);
    }, 120);
    return () => clearTimeout(timer);
  }, [selectedIdx, customThumbPreview, selectedFrameIdx, generateFilesForIndex]);

  async function handleChoose(idx: number) {
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      setCustomThumbPreview(null);
      onSelectThumbnail({}, null);
      return;
    }
    setSelectedIdx(idx);
    setCustomThumbPreview(null);
    await generateFilesForIndex(idx);
  }

  function handleCustomThumbnailUpload(file: File | null) {
    if (!file) return;
    setSelectedIdx(null);
    const url = URL.createObjectURL(file);
    setCustomThumbPreview(url);
    onSelectThumbnail({}, file);
  }

  if (!mediaPreviewUrl) return null;

  return (
    <div className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          Auto-Generated Thumbnails <span className="text-xs font-normal text-slate-500">(Optional)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIdx !== null && (
            <button
              type="button"
              onClick={() => {
                setSelectedIdx(null);
                onSelectThumbnail({}, null);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Clear Selection
            </button>
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400">
            Upload Own Thumbnail
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleCustomThumbnailUpload(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>
          {selectedIdx !== null && previews[selectedIdx] && (
            <a
              href={previews[selectedIdx]}
              download={`postpilot-thumbnail-${selectedIdx + 1}.jpg`}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              <Download className="h-3.5 w-3.5" /> Download Selected
            </a>
          )}
        </div>
      </div>

      {customThumbPreview && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <img
              src={customThumbPreview}
              alt="Custom thumbnail"
              className="h-12 w-20 rounded-lg object-cover"
            />
            <span className="font-semibold text-emerald-800">
              Custom thumbnail selected (will be used for upload)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setCustomThumbPreview(null);
              onSelectThumbnail({}, null);
            }}
            className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-100"
          >
            Remove
          </button>
        </div>
      )}

      {/* Size & Font Style Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Size:</span>
          {(['16:9', '9:16', '4:5'] as AspectRatioOption[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                aspectRatio === ratio
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
              }`}
            >
              {RATIO_DIMENSIONS[ratio].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Font:</span>
          <select
            value={fontId}
            onChange={(e) => setFontId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            {FONT_STYLES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Per-Channel Thumbnail Size Selectors */}
      <div className="grid gap-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs sm:grid-cols-5">
        {(['youtube', 'facebook', 'instagram', 'linkedin', 'twitter'] as ChannelKey[]).map(
          (ch) => (
            <div key={ch} className="flex flex-col gap-1">
              <span className="font-semibold capitalize text-slate-600">
                {ch === 'twitter' ? 'Twitter (X)' : ch} Size
              </span>
              <select
                value={channelRatios[ch]}
                onChange={(e) => onChannelRatioChange(ch, e.target.value as AspectRatioOption)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-medium text-slate-800"
              >
                <option value="16:9">16:9</option>
                <option value="9:16">9:16</option>
                <option value="4:5">4:5</option>
              </select>
            </div>
          )
        )}
      </div>

      {/* Editable text fields for thumbnail */}
      <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-700">
            Edit Thumbnail Text (clear any field to hide it)
          </span>
          <button
            type="button"
            onClick={() => {
              setLocation('');
              setBadge('');
              setWebsite('');
              setHeadline('');
              setSubheadline('');
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
          >
            Clear All Text
          </button>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-500">Location</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Ranchi / धनबाद"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-500">Tag / Badge</span>
            <input
              type="text"
              value={badge}
              onChange={(e) => setBadge(e.target.value)}
              placeholder="e.g. BREAKING NEWS"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-500">Website / Channel</span>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="e.g. www.globalawaaz.com"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="font-medium text-slate-500">Thumbnail Headline</span>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Main headline text (defaults to post title)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-500">Sub-headline</span>
            <input
              type="text"
              value={subheadline}
              onChange={(e) => setSubheadline(e.target.value)}
              placeholder="Optional second line"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
            />
          </label>
        </div>
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 hover:border-indigo-400">
          <span className="font-medium">Channel Logo (replaces PostPilot logo on thumbnails)</span>
          <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
            Upload Logo
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => handleLogoUpload(e.target.files?.[0] ?? null)}
            className="hidden"
          />
        </label>
      </div>

      {/* 4 Captured Video Screenshots */}
      {mediaType === 'video' && capturedFrames.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">
            Pick Video Screenshot ({capturedFrames.length} moments captured)
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            {capturedFrames.map((frame, i) => (
              <button
                key={frame.label + i}
                type="button"
                onClick={() => {
                  setSelectedFrameIdx(i);
                  sourceRef.current = {
                    el: frame.img,
                    w: frame.img.naturalWidth || 1280,
                    h: frame.img.naturalHeight || 720,
                  };
                  renderAll();
                }}
                className={`relative overflow-hidden rounded-xl border transition ${
                  selectedFrameIdx === i
                    ? 'border-indigo-600 ring-2 ring-indigo-600/30'
                    : 'border-slate-200 hover:border-indigo-300'
                }`}
              >
                <img src={frame.dataUrl} alt={`Frame ${frame.label}`} className="aspect-video w-full object-cover" />
                <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {frame.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5 Thumbnail Option Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {TEMPLATES.map((tpl, idx) => {
          const url = previews[idx];
          const isSelected = selectedIdx === idx;
          return (
            <div
              key={tpl.id}
              onClick={() => void handleChoose(idx)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') void handleChoose(idx);
              }}
              className={`group relative cursor-pointer overflow-hidden rounded-xl border text-left transition ${
                isSelected
                  ? 'border-indigo-600 ring-2 ring-indigo-600/30'
                  : 'border-slate-200 bg-white hover:border-indigo-300'
              }`}
            >
              {url ? (
                <img
                  src={url}
                  alt={tpl.name}
                  className={`w-full object-cover ${
                    aspectRatio === '9:16'
                      ? 'aspect-[9/16]'
                      : aspectRatio === '4:5'
                      ? 'aspect-[4/5]'
                      : 'aspect-video'
                  }`}
                />
              ) : (
                <div
                  className={`w-full animate-pulse bg-slate-200 ${
                    aspectRatio === '9:16'
                      ? 'aspect-[9/16]'
                      : aspectRatio === '4:5'
                      ? 'aspect-[4/5]'
                      : 'aspect-video'
                  }`}
                />
              )}
              <div className="flex items-center justify-between gap-1 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                <span className="truncate">{tpl.name}</span>
                <div className="flex shrink-0 items-center gap-1">
                  {url && (
                    <>
                      <button
                        type="button"
                        title="Preview full size"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewModalIdx(idx);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={url}
                        download={`postpilot-thumbnail-${idx + 1}-${aspectRatio.replace(':', 'x')}.jpg`}
                        title="Download thumbnail"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    </>
                  )}
                  {isSelected && <Check className="h-3.5 w-3.5 text-indigo-600" />}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Size Thumbnail Preview Modal */}
      {previewModalIdx !== null && previews[previewModalIdx] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
          onClick={() => setPreviewModalIdx(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                {TEMPLATES[previewModalIdx].name} ({aspectRatio})
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={previews[previewModalIdx]}
                  download={`postpilot-thumbnail-${previewModalIdx + 1}-${aspectRatio.replace(':', 'x')}.jpg`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewModalIdx(null)}
                  className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={previews[previewModalIdx]}
              alt="Full thumbnail preview"
              className="max-h-[75vh] w-full rounded-2xl border border-slate-100 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
