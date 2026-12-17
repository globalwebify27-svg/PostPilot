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
  { id: 3, name: 'Bold Red Alert' },
  { id: 4, name: 'Navy & Gold Editorial' },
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

  const headline = opts.headline.trim() || 'BREAKING NEWS';
  const sub = opts.subheadline.trim();
  const loc = opts.location.trim();
  const badge = opts.badge.trim() || 'BREAKING NEWS';
  const site = opts.website.trim() || 'www.globalawaaz.com';

  const drawLogoBadge = (x: number, y: number, size: number) => {
    if (!opts.logoImg) return;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();
    // Fit entire uploaded logo cleanly inside the circular badge
    const scale = Math.min((size - 14) / opts.logoImg.width, (size - 14) / opts.logoImg.height);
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

  // Vertical layout for 9:16 and 4:5 (matches the vertical Breaking News reference)
  if (aspectRatio !== '16:9') {
    const headerH = loc ? Math.round(HEIGHT * 0.13) : Math.round(HEIGHT * 0.09);
    const headlineH = Math.round(HEIGHT * 0.085);
    const subH = sub ? Math.round(HEIGHT * (aspectRatio === '9:16' ? 0.11 : 0.1)) : 0;
    const siteH = site ? Math.round(HEIGHT * 0.055) : 0;
    const footerH = headlineH + subH + siteH;
    const mediaY = headerH;
    const mediaH = HEIGHT - headerH - footerH;

    drawCoverImage(ctx, source, srcW, srcH, 0, mediaY, WIDTH, mediaH);

    // Header bar
    const headerColors = ['#0a1936', '#0a1936', '#111827', '#7f1d1d', '#0b132b'];
    const accentColors = ['#dc2626', '#dc2626', '#facc15', '#b91c1c', '#d97706'];
    const headerBg = headerColors[templateId] ?? '#0a1936';
    const accent = accentColors[templateId] ?? '#dc2626';

    ctx.fillStyle = headerBg;
    ctx.fillRect(0, 0, WIDTH, headerH);

    const badgeH = loc ? Math.round(headerH * 0.42) : Math.round(headerH * 0.62);
    const badgeY = loc ? Math.round(headerH * 0.14) : Math.round((headerH - badgeH) / 2);
    ctx.fillStyle = accent;
    ctx.fillRect(36, badgeY, 540, badgeH);
    ctx.fillStyle = templateId === 2 ? '#0a1936' : '#ffffff';
    ctx.font = '900 42px ' + FF;
    ctx.fillText(badge.toUpperCase(), 56, badgeY + Math.round(badgeH * 0.68));

    if (loc) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px ' + FF;
      ctx.fillText(`📍 ${loc}`, 40, Math.round(headerH * 0.84));
    }

    const logoSize = Math.min(108, headerH - 20);
    drawLogoBadge(WIDTH - logoSize - 28, Math.round((headerH - logoSize) / 2), logoSize);

    // Bottom banner (collapses unused sections so there is zero empty gap)
    const bannerY = HEIGHT - footerH;

    ctx.fillStyle = accent;
    ctx.fillRect(0, bannerY, WIDTH, headlineH);
    ctx.fillStyle = templateId === 2 ? '#0a1936' : '#ffffff';
    ctx.font = '900 48px ' + FF;
    drawWrappedText(ctx, headline, 42, bannerY + Math.round(headlineH * 0.66), WIDTH - 84, 54, 1);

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
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(44, 118, 490, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px ' + FF;
    ctx.fillText(badge.toUpperCase(), 62, 171);

    // Headline box
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(44, 224, 520, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px ' + FF;
    drawWrappedText(ctx, headline, 62, 282, 484, 54, 2);

    // Subheadline
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 30px ' + FF;
    drawWrappedText(ctx, sub, 48, 412, 520, 42, 4);

    // Website bar
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(44, 628, 480, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px ' + FF;
    ctx.fillText(site, 64, 667);

    drawLogoBadge(590, 24, 108);
  } else if (templateId === 1) {
    // Template 2: Top-Bottom News Frame (inspired by reference 2)
    drawCoverImage(ctx, source, srcW, srcH, 0, 100, WIDTH, 440);

    // Top bar
    ctx.fillStyle = '#0a1936';
    ctx.fillRect(0, 0, WIDTH, 110);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(36, 20, 390, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px ' + FF;
    ctx.fillText(badge.toUpperCase(), 54, 67);

    if (loc) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 36px ' + FF;
      ctx.fillText(`📍 ${loc}`, 455, 67);
    }
    drawLogoBadge(1150, 12, 86);

    // Bottom red headline bar
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 500, WIDTH, 105);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 50px ' + FF;
    drawWrappedText(ctx, headline, 44, 568, 1190, 54, 1);

    // Bottom navy summary + footer
    ctx.fillStyle = '#0a1936';
    ctx.fillRect(0, 605, WIDTH, 115);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 28px ' + FF;
    drawWrappedText(ctx, sub || site, 44, 650, 860, 36, 2);

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(920, 628, 326, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px ' + FF;
    ctx.fillText(site, 940, 663);
  } else if (templateId === 2) {
    // Template 3: Lower-Third News Ticker
    drawCoverImage(ctx, source, srcW, srcH, 0, 0, WIDTH, HEIGHT);

    const grad = ctx.createLinearGradient(0, 320, 0, HEIGHT);
    grad.addColorStop(0, 'rgba(10, 25, 54, 0)');
    grad.addColorStop(0.55, 'rgba(10, 25, 54, 0.86)');
    grad.addColorStop(1, 'rgba(10, 25, 54, 0.98)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 300, WIDTH, 420);

    drawLogoBadge(1140, 28, 104);

    // Badge + Location pill
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(48, 408, 320, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px ' + FF;
    ctx.fillText(badge.toUpperCase(), 66, 445);

    if (loc) {
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 30px ' + FF;
      ctx.fillText(`📍 ${loc}`, 390, 445);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px ' + FF;
    drawWrappedText(ctx, headline, 48, 524, 1180, 62, 2);

    // Yellow/Red ticker bar
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 656, WIDTH, 64);
    ctx.fillStyle = '#0a1936';
    ctx.font = 'bold 28px ' + FF;
    ctx.fillText(`${sub ? `${sub}  •  ` : ''}${site}`, 48, 698);
  } else if (templateId === 3) {
    // Template 4: Bold Red Alert
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawCoverImage(ctx, source, srcW, srcH, 540, 36, 704, 648);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(540, 36, 704, 648);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 44, 340, 60);
    ctx.fillStyle = '#b91c1c';
    ctx.font = '900 32px ' + FF;
    ctx.fillText(badge.toUpperCase(), 58, 85);

    if (loc) {
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 34px ' + FF;
      ctx.fillText(`📍 ${loc}`, 44, 152);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px ' + FF;
    drawWrappedText(ctx, headline, 44, 232, 468, 64, 4);

    ctx.fillStyle = '#fecaca';
    ctx.font = '600 28px ' + FF;
    drawWrappedText(ctx, sub, 44, 510, 468, 38, 3);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(40, 634, 460, 50);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px ' + FF;
    ctx.fillText(site, 58, 668);

    drawLogoBadge(1130, 52, 92);
  } else {
    // Template 5: Navy & Gold Editorial
    ctx.fillStyle = '#0b132b';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawCoverImage(ctx, source, srcW, srcH, 42, 42, 720, 636);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 6;
    ctx.strokeRect(42, 42, 720, 636);

    drawLogoBadge(1130, 38, 106);

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(800, 170, 420, 6);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 30px ' + FF;
    ctx.fillText((loc ? `${loc} • ` : '') + badge.toUpperCase(), 800, 148);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 50px ' + FF;
    drawWrappedText(ctx, headline, 800, 244, 440, 60, 4);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 28px ' + FF;
    drawWrappedText(ctx, sub, 800, 505, 440, 38, 3);

    ctx.fillStyle = '#d97706';
    ctx.fillRect(800, 624, 440, 52);
    ctx.fillStyle = '#0b132b';
    ctx.font = '900 26px ' + FF;
    ctx.fillText(site, 820, 659);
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
    img.src = savedLogo || '/logo.jpg';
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
        headline: headline || defaultHeadline || 'BREAKING NEWS',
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

  useEffect(() => {
    if (sourceRef.current) {
      renderAll();
    }
  }, [renderAll]);

  async function handleChoose(idx: number) {
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      setCustomThumbPreview(null);
      onSelectThumbnail({}, null);
      return;
    }
    setSelectedIdx(idx);
    setCustomThumbPreview(null);
    const src = sourceRef.current;
    if (!src) return;

    const fontFamily = FONT_STYLES.find((f) => f.id === fontId)?.family ?? FONT_STYLES[0].family;
    const neededRatios = Array.from(new Set([aspectRatio, ...Object.values(channelRatios)]));
    const filesByRatio: Partial<Record<AspectRatioOption, File>> = {};
    const offscreen = document.createElement('canvas');

    for (const ratio of neededRatios) {
      renderTemplate(offscreen, idx, src.el, src.w, src.h, ratio, {
        location,
        badge,
        headline: headline || defaultHeadline || 'BREAKING NEWS',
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

    onSelectThumbnail(filesByRatio, filesByRatio[aspectRatio] ?? null);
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
      <div className="grid gap-2.5 text-xs sm:grid-cols-3">
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Location (e.g. Ranchi / गुमला)"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
        />
        <input
          type="text"
          value={badge}
          onChange={(e) => setBadge(e.target.value)}
          placeholder="Badge (BREAKING NEWS)"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
        />
        <input
          type="text"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="Website (www.globalawaaz.com)"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
        />
        <input
          type="text"
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          placeholder="Thumbnail headline (defaults to title)"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900 sm:col-span-2"
        />
        <input
          type="text"
          value={subheadline}
          onChange={(e) => setSubheadline(e.target.value)}
          placeholder="Sub-headline"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
        />
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 hover:border-indigo-400 sm:col-span-3">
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
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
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
