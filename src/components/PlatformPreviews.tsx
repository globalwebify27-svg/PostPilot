'use client';

import { useEffect, useState } from 'react';
import { Globe, Heart, MessageCircle, Share2, ThumbsUp, Tv } from 'lucide-react';
import { PlatformIcon } from './PlatformIcon';
import type { AspectRatioOption, ChannelKey } from './ThumbnailGenerator';

interface PlatformPreviewsProps {
  title: string;
  caption: string;
  mediaType: 'video' | 'image';
  mediaPreviewUrl: string | null;
  thumbnailsByRatio: Partial<Record<AspectRatioOption, File>>;
  fallbackThumbnailFile: File | null;
  channelRatios: Record<ChannelKey, AspectRatioOption>;
  selectedPlatforms: Record<ChannelKey, boolean>;
}

function getAspectClass(ratio: AspectRatioOption): string {
  if (ratio === '9:16') return 'aspect-[9/16] w-full';
  if (ratio === '4:5') return 'aspect-[4/5] w-full';
  return 'aspect-video w-full';
}

export function PlatformPreviews({
  title,
  caption,
  mediaType,
  mediaPreviewUrl,
  thumbnailsByRatio,
  fallbackThumbnailFile,
  channelRatios,
  selectedPlatforms,
}: PlatformPreviewsProps) {
  const [thumbUrls, setThumbUrls] = useState<Partial<Record<AspectRatioOption, string>>>({});
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);

  useEffect(() => {
    const created: string[] = [];
    const next: Partial<Record<AspectRatioOption, string>> = {};
    (['16:9', '9:16', '4:5'] as AspectRatioOption[]).forEach((r) => {
      const f = thumbnailsByRatio[r];
      if (f) {
        const u = URL.createObjectURL(f);
        created.push(u);
        next[r] = u;
      }
    });
    setThumbUrls(next);
    return () => {
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [thumbnailsByRatio]);

  useEffect(() => {
    if (!fallbackThumbnailFile) {
      setFallbackUrl(null);
      return;
    }
    const u = URL.createObjectURL(fallbackThumbnailFile);
    setFallbackUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [fallbackThumbnailFile]);

  const showYoutube = selectedPlatforms.youtube && mediaType === 'video';
  const showFacebook = selectedPlatforms.facebook;
  const showInstagram = selectedPlatforms.instagram;

  if (!showYoutube && !showFacebook && !showInstagram) {
    return null;
  }

  const displayTitle = title.trim() || 'Breaking News Headline Will Appear Here';
  const displayCaption =
    caption.trim() || 'Your post caption and hashtags will appear here when published.';

  function renderMediaSurface(ratio: AspectRatioOption, badgeText: string) {
    const src = thumbUrls[ratio] || fallbackUrl || (mediaType === 'image' ? mediaPreviewUrl : null);
    const aspectClass = getAspectClass(ratio);

    return (
      <div
        className={`relative overflow-hidden rounded-xl bg-slate-900 ${aspectClass} flex items-center justify-center`}
      >
        {src ? (
          <img
            src={src}
            alt={`${badgeText} preview`}
            className="h-full w-full object-contain"
          />
        ) : mediaPreviewUrl && mediaType === 'video' ? (
          <video
            src={mediaPreviewUrl}
            muted
            playsInline
            className="h-full w-full object-cover opacity-85"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-slate-400">
            <Tv className="h-6 w-6" />
            <span className="text-[11px]">No thumbnail selected</span>
          </div>
        )}
        <span className="absolute top-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          {ratio}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">
          Live Platform Preview
        </h3>
        <p className="text-xs text-slate-500">
          Real-time preview of your thumbnail and post on each channel
        </p>
      </div>

      <div className="space-y-3">
        {showYoutube && (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <PlatformIcon platform="youtube" className="h-4 w-4" />
                  YouTube
                </div>
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                  {channelRatios.youtube}
                </span>
              </div>

              <div className="relative">
                {renderMediaSurface(channelRatios.youtube, 'YouTube')}
                <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  01:30
                </span>
              </div>

              <div className="flex gap-2.5 pt-0.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-600 text-[11px] font-bold text-white">
                  GA
                </div>
                <div className="min-w-0">
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-slate-900">
                    {displayTitle}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    GlobalAwaaz • 0 views • Just now
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {(showFacebook || showInstagram) && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {showFacebook && (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <PlatformIcon platform="facebook" className="h-4 w-4" />
                  Facebook
                </div>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-600">
                  {channelRatios.facebook === '9:16' ? '9:16 Reels' : channelRatios.facebook}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                  GA
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">Global Awaaz</p>
                  <p className="flex items-center gap-1 text-[10px] text-slate-500">
                    Just now · <Globe className="h-2.5 w-2.5" />
                  </p>
                </div>
              </div>

              <p className="line-clamp-2 text-[11px] leading-snug text-slate-700">
                {displayTitle}
              </p>

              {renderMediaSurface(channelRatios.facebook, 'Facebook')}

              <div className="flex items-center justify-around border-t border-slate-100 pt-2 text-[11px] font-medium text-slate-500">
                <span className="flex items-center gap-1">
                  <ThumbsUp className="h-3.5 w-3.5" /> Like
                </span>
                <span className="flex items-center gap-1">
                  <MessageCircle className="h-3.5 w-3.5" /> Comment
                </span>
                <span className="flex items-center gap-1">
                  <Share2 className="h-3.5 w-3.5" /> Share
                </span>
              </div>
            </div>
          </div>
        )}

        {showInstagram && (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <PlatformIcon platform="instagram" className="h-4 w-4" />
                  Instagram
                </div>
                <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-600">
                  {channelRatios.instagram === '9:16' ? '9:16 Reels' : channelRatios.instagram}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-[10px] font-bold text-white">
                  GA
                </div>
                <p className="truncate text-xs font-semibold text-slate-900">globalawaaz</p>
              </div>

              {renderMediaSurface(channelRatios.instagram, 'Instagram')}

              <div className="space-y-1">
                <div className="flex items-center gap-3 text-slate-700">
                  <Heart className="h-4 w-4" />
                  <MessageCircle className="h-4 w-4" />
                  <Share2 className="h-4 w-4" />
                </div>
                <p className="line-clamp-2 text-[11px] leading-snug text-slate-700">
                  <span className="font-semibold text-slate-900">globalawaaz</span>{' '}
                  {displayCaption}
                </p>
              </div>
            </div>
          </div>
        )}
          </div>
        )}
      </div>
    </div>
  );
}
